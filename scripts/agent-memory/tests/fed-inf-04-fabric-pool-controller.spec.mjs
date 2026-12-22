import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createFabricPoolController } from '../../inference/fabric-pool-controller.mjs';

const NODE_TOKEN = 'kf-pool-secret-token-abcdef0123456789abcdef';

/**
 * Starts a real local TCP HTTP inference mock server on 127.0.0.1:0
 * recording every received request payload and header for strict assertions.
 */
async function startMockInferenceNode({ nodeLabel, model, replyJson }) {
  const received = [];
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const bodyText = Buffer.concat(chunks).toString('utf8');

    const token = req.headers['x-kf-node-token'];
    if (token !== NODE_TOKEN) {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'UNAUTHORIZED' }));
      return;
    }

    if (req.url === '/v1/models') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ object: 'list', data: [{ id: model, object: 'model' }] }));
      return;
    }

    if (req.url === '/v1/chat/completions') {
      const payload = JSON.parse(bodyText || '{}');
      received.push({ headers: req.headers, payload });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          id: `chatcmpl-${nodeLabel}`,
          object: 'chat.completion',
          model,
          choices: [
            {
              index: 0,
              message: { role: 'assistant', content: JSON.stringify(replyJson) },
              finish_reason: 'stop',
            },
          ],
          usage: { prompt_tokens: 30, completion_tokens: 20, total_tokens: 50 },
        }),
      );
      return;
    }

    res.writeHead(404);
    res.end();
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  return {
    port,
    endpointUrl: `http://127.0.0.1:${port}`,
    received,
    close: () =>
      new Promise((resolve) => {
        server.closeAllConnections?.();
        server.close(resolve);
      }),
  };
}

describe('FED-INF-04: Live Multi-Node Pool Controller, Laptop-Sleep Failover & Chaos Tests', () => {
  it('routes to fastest $0 laptop node, transparently fails over to $0 desktop GPU when laptop sleeps, and auto-recovers after cooldown', async () => {
    const laptop = await startMockInferenceNode({
      nodeLabel: 'laptop',
      model: 'qwen2.5:7b-instruct',
      replyJson: { plan: 'event-ok', source: 'laptop-ollama' },
    });
    const desktopGpu = await startMockInferenceNode({
      nodeLabel: 'desktop-gpu',
      model: 'qwen2.5:7b-instruct',
      replyJson: { plan: 'event-ok', source: 'desktop-vllm' },
    });

    let fakeNow = 1_000_000;
    const pool = createFabricPoolController({
      overflowPolicy: 'LOCAL_ONLY_FAIL_CLOSED',
      circuitFailureThreshold: 1,
      circuitCooldownMs: 5_000,
      requestTimeoutMs: 2_000,
      kvPartitionSecret: 'super-secret-kv-hmac-key-for-test-only',
      nowFn: () => fakeNow,
      nodes: [
        {
          id: 'laptop-ollama-01',
          engine: 'ollama',
          hardwareTier: 'PERSONAL_LAPTOP',
          transport: 'loopback-dev',
          endpointUrl: laptop.endpointUrl,
          authToken: NODE_TOKEN,
          models: ['qwen2.5:7b-instruct'],
          costPer1MTokensUsd: 0,
          initialLatencyMs: 10,
          allowPhi: false,
        },
        {
          id: 'desktop-vllm-01',
          engine: 'vllm',
          hardwareTier: 'OFFICE_GPU_RIG',
          transport: 'loopback-dev',
          endpointUrl: desktopGpu.endpointUrl,
          authToken: NODE_TOKEN,
          models: ['qwen2.5:7b-instruct'],
          costPer1MTokensUsd: 0,
          initialLatencyMs: 5_000,
          allowPhi: false,
        },
      ],
    });

    try {
      // 1. Normal $0 dispatch hits fastest laptop node with store=false, cache_prompt=false, strict json_schema
      const r1 = await pool.dispatchInference({
        businessId: 'biz-trinidad-001',
        model: 'qwen2.5:7b-instruct',
        messages: [{ role: 'user', content: 'Plan a company event budget' }],
        responseSchema: {
          name: 'event_plan',
          schema: { type: 'object', required: ['plan', 'source'] },
        },
      });
      assert.equal(r1.ok, true);
      assert.equal(r1.nodeId, 'laptop-ollama-01');
      assert.equal(r1.costUsd, 0);
      assert.equal(r1.parsedJson.source, 'laptop-ollama');
      assert.equal(laptop.received[0].payload.store, false);
      assert.equal(laptop.received[0].payload.cache_prompt, false);
      assert.equal(laptop.received[0].payload.response_format.type, 'json_schema');

      // 2. Simulate closing the founder laptop lid mid-flight!
      await laptop.close();

      // Request MUST transparently fail over to $0 desktop GPU with zero dropped response
      const r2 = await pool.dispatchInference({
        businessId: 'biz-trinidad-001',
        model: 'qwen2.5:7b-instruct',
        messages: [{ role: 'user', content: 'Calculate cashflow impact after quoting' }],
        responseSchema: {
          name: 'event_plan',
          schema: { type: 'object', required: ['plan', 'source'] },
        },
      });
      assert.equal(r2.ok, true);
      assert.equal(r2.nodeId, 'desktop-vllm-01');
      assert.equal(r2.costUsd, 0);
      assert.equal(r2.attempts, 2);
      assert.deepEqual(r2.failovers, ['laptop-ollama-01']);
      assert.equal(r2.parsedJson.source, 'desktop-vllm');

      // Assert vLLM received HMAC-SHA256 kv_tenant_partition and NEVER raw businessId
      const vllmPayload = desktopGpu.received[0].payload;
      assert.equal(vllmPayload.store, false);
      assert.match(vllmPayload.kv_tenant_partition, /^[a-f0-9]{32}$/);
      assert.ok(!JSON.stringify(vllmPayload).includes('biz-trinidad-001'));

      // Laptop circuit breaker must now be OPEN
      const snapAfterSleep = pool.getPoolSnapshot();
      const laptopState = snapAfterSleep.nodes.find((n) => n.id === 'laptop-ollama-01');
      assert.equal(laptopState.circuitState, 'OPEN');

      // 3. Re-register recovered laptop on new port, advance clock past cooldown, probeAllNodes() -> CLOSED
      const recoveredLaptop = await startMockInferenceNode({
        nodeLabel: 'laptop-recovered',
        model: 'qwen2.5:7b-instruct',
        replyJson: { plan: 'recovered', source: 'laptop-recovered' },
      });
      try {
        // Re-open with same id & simulate cooldown expiry
        pool.registerNode({
          id: 'laptop-ollama-01',
          engine: 'ollama',
          hardwareTier: 'PERSONAL_LAPTOP',
          transport: 'loopback-dev',
          endpointUrl: recoveredLaptop.endpointUrl,
          authToken: NODE_TOKEN,
          models: ['qwen2.5:7b-instruct'],
          costPer1MTokensUsd: 0,
          initialLatencyMs: 40,
          allowPhi: false,
        });
        fakeNow += 10_000;
        const probes = await pool.probeAllNodes();
        const lapProbe = probes.find((p) => p.nodeId === 'laptop-ollama-01');
        assert.equal(lapProbe.healthy, true);
        assert.equal(lapProbe.circuitState, 'CLOSED');
      } finally {
        await recoveredLaptop.close();
      }
    } finally {
      await desktopGpu.close();
    }
  });

  it('enforces BOTH overflow policies (LOCAL_ONLY_FAIL_CLOSED vs BOUNDED_CLOUD_OVERFLOW with D-400 daily cap)', async () => {
    const cloudNode = await startMockInferenceNode({
      nodeLabel: 'cloud-overflow',
      model: 'qwen2.5:7b-instruct',
      replyJson: { ok: true, source: 'cloud-overflow' },
    });

    try {
      // Policy A: LOCAL_ONLY_FAIL_CLOSED refuses paid cloud when $0 laptop is offline
      const strictPool = createFabricPoolController({
        overflowPolicy: 'LOCAL_ONLY_FAIL_CLOSED',
        dailyCloudBudgetUsd: 0,
        requestTimeoutMs: 1_000,
        nodes: [
          {
            id: 'dead-laptop',
            engine: 'ollama',
            hardwareTier: 'PERSONAL_LAPTOP',
            transport: 'loopback-dev',
            endpointUrl: 'http://127.0.0.1:1',
            authToken: NODE_TOKEN,
            models: ['qwen2.5:7b-instruct'],
            costPer1MTokensUsd: 0,
            allowPhi: false,
          },
          {
            id: 'paid-cloud',
            engine: 'openai-compat-api',
            hardwareTier: 'MANAGED_PRIVATE_CLOUD',
            transport: 'loopback-dev',
            endpointUrl: cloudNode.endpointUrl,
            authToken: NODE_TOKEN,
            models: ['qwen2.5:7b-instruct'],
            costPer1MTokensUsd: 0.6,
            allowPhi: false,
          },
        ],
      });

      const strictRes = await strictPool.dispatchInference({
        businessId: 'biz-strict',
        model: 'qwen2.5:7b-instruct',
        messages: [{ role: 'user', content: 'Hello' }],
        estimatedCloudCostUsd: 0.02,
      });
      assert.equal(strictRes.ok, false);
      assert.equal(strictRes.reason, 'NO_ELIGIBLE_LOCAL_NODE_FAIL_CLOSED');
      assert.equal(cloudNode.received.length, 0, 'LOCAL_ONLY_FAIL_CLOSED must never hit paid cloud');

      // Policy B: BOUNDED_CLOUD_OVERFLOW allows overflow under D-400 cap, then trips KF_CLOUD_BUDGET_EXCEEDED
      const hybridPool = createFabricPoolController({
        overflowPolicy: 'BOUNDED_CLOUD_OVERFLOW',
        dailyCloudBudgetUsd: 0.03,
        requestTimeoutMs: 1_000,
        nodes: [
          {
            id: 'dead-laptop',
            engine: 'ollama',
            hardwareTier: 'PERSONAL_LAPTOP',
            transport: 'loopback-dev',
            endpointUrl: 'http://127.0.0.1:1',
            authToken: NODE_TOKEN,
            models: ['qwen2.5:7b-instruct'],
            costPer1MTokensUsd: 0,
            allowPhi: false,
          },
          {
            id: 'paid-cloud',
            engine: 'openai-compat-api',
            hardwareTier: 'MANAGED_PRIVATE_CLOUD',
            transport: 'loopback-dev',
            endpointUrl: cloudNode.endpointUrl,
            authToken: NODE_TOKEN,
            models: ['qwen2.5:7b-instruct'],
            costPer1MTokensUsd: 0.6,
            allowPhi: false,
          },
        ],
      });

      const okOverflow = await hybridPool.dispatchInference({
        businessId: 'biz-hybrid',
        model: 'qwen2.5:7b-instruct',
        messages: [{ role: 'user', content: 'Invoice summary' }],
        estimatedCloudCostUsd: 0.02,
      });
      assert.equal(okOverflow.ok, true);
      assert.equal(okOverflow.nodeId, 'paid-cloud');
      assert.equal(okOverflow.costUsd, 0.02);

      // Next $0.02 call exceeds $0.03 daily D-400 cap -> MUST fail closed
      const overCap = await hybridPool.dispatchInference({
        businessId: 'biz-hybrid',
        model: 'qwen2.5:7b-instruct',
        messages: [{ role: 'user', content: 'Another summary' }],
        estimatedCloudCostUsd: 0.02,
      });
      assert.equal(overCap.ok, false);
      assert.equal(overCap.reason, 'KF_CLOUD_BUDGET_EXCEEDED');
    } finally {
      await cloudNode.close();
    }
  });

  it('hard-enforces D-393 PHI fence (0 bytes touch laptop/desktop sockets), kill-switches, and privacy-safe telemetry (arXiv:2610.09981)', async () => {
    const laptop = await startMockInferenceNode({
      nodeLabel: 'laptop-phi-guard',
      model: 'qwen2.5:7b-instruct',
      replyJson: { ok: true },
    });

    try {
      const pool = createFabricPoolController({
        overflowPolicy: 'LOCAL_ONLY_FAIL_CLOSED',
        nodes: [
          {
            id: 'laptop-01',
            engine: 'ollama',
            hardwareTier: 'PERSONAL_LAPTOP',
            transport: 'loopback-dev',
            endpointUrl: laptop.endpointUrl,
            authToken: NODE_TOKEN,
            models: ['qwen2.5:7b-instruct'],
            costPer1MTokensUsd: 0,
            allowPhi: false,
          },
        ],
      });

      const phiRes = await pool.dispatchInference({
        businessId: 'biz-clinic-sensitive-99',
        model: 'qwen2.5:7b-instruct',
        phiSensitive: true,
        dataClassification: 'PHI_CLINICAL',
        messages: [{ role: 'user', content: 'Patient diagnosis note' }],
      });
      assert.equal(phiRes.ok, false);
      assert.equal(phiRes.reason, 'KF_NODE_TRUST_VIOLATION');
      assert.equal(laptop.received.length, 0, 'Zero bytes may touch laptop socket for PHI request');

      // Kill switches
      const disabledPool = createFabricPoolController({ llmDisabled: true });
      const disabledRes = await disabledPool.dispatchInference({ businessId: 'biz-1' });
      assert.equal(disabledRes.reason, 'LLM_DISABLED_KILL_SWITCH');

      const safeModePool = createFabricPoolController({ keySafeMode: true });
      const safeRes = await safeModePool.dispatchInference({ businessId: 'biz-1' });
      assert.equal(safeRes.reason, 'KEY_SAFE_MODE_ACTIVE');

      // Telemetry privacy check (arXiv:2610.09981)
      const snapshotJson = JSON.stringify(pool.getPoolSnapshot());
      assert.ok(!snapshotJson.includes('biz-clinic-sensitive-99'), 'Snapshot must never leak businessId');
      assert.ok(!snapshotJson.includes(NODE_TOKEN), 'Snapshot must never leak authToken');
      assert.ok(!snapshotJson.includes('Patient diagnosis'), 'Snapshot must never leak prompt text');
    } finally {
      await laptop.close();
    }
  });
});
