import { describe, it, expect, afterEach } from 'vitest';
import * as http from 'node:http';
import { FederatedInferenceAdapter } from './federated-inference.adapter';

const SECRET_TOKEN = 'kf-nestjs-node-secret-0123456789abcdef0123456789';

interface MockNodeHandle {
  endpointUrl: string;
  received: Array<{ headers: http.IncomingHttpHeaders; payload: Record<string, any> }>;
  close: () => Promise<void>;
}

async function startMockNode(
  model: string,
  replyObj: Record<string, unknown>,
): Promise<MockNodeHandle> {
  const received: MockNodeHandle['received'] = [];
  const server = http.createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(Buffer.from(c));
    const body = Buffer.concat(chunks).toString('utf8');

    if (req.headers['x-kf-node-token'] !== SECRET_TOKEN) {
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
      const payload = JSON.parse(body || '{}');
      received.push({ headers: req.headers, payload });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          id: 'chatcmpl-nest',
          object: 'chat.completion',
          model,
          choices: [
            {
              index: 0,
              message: { role: 'assistant', content: JSON.stringify(replyObj) },
              finish_reason: 'stop',
            },
          ],
          usage: { prompt_tokens: 40, completion_tokens: 25, total_tokens: 65 },
        }),
      );
      return;
    }

    res.writeHead(404);
    res.end();
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address() as { port: number };
  return {
    endpointUrl: `http://127.0.0.1:${addr.port}`,
    received,
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections?.();
        server.close(() => resolve());
      }),
  };
}

describe('FED-INF-03A: NestJS FederatedInferenceAdapter (RD-DOSSIER-005)', () => {
  const handles: MockNodeHandle[] = [];

  afterEach(async () => {
    while (handles.length > 0) {
      const h = handles.pop();
      if (h) await h.close();
    }
  });

  it('dispatches $0 to laptop Ollama with cache_prompt=false + strict json_schema and transparently fails over to $0 desktop vLLM on laptop sleep', async () => {
    const laptop = await startMockNode('qwen2.5:7b-instruct', { ok: true, from: 'laptop' });
    const desktop = await startMockNode('qwen2.5:7b-instruct', { ok: true, from: 'desktop' });
    handles.push(laptop, desktop);

    const adapter = new FederatedInferenceAdapter();
    adapter.configure({
      overflowPolicy: 'LOCAL_ONLY_FAIL_CLOSED',
      kvPartitionSecret: 'nestjs-test-kv-hmac-secret',
      nodes: [
        {
          id: 'laptop-01',
          engine: 'ollama',
          hardwareTier: 'PERSONAL_LAPTOP',
          transport: 'loopback-dev',
          endpointUrl: laptop.endpointUrl,
          authToken: SECRET_TOKEN,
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
          endpointUrl: desktop.endpointUrl,
          authToken: SECRET_TOKEN,
          models: ['qwen2.5:7b-instruct'],
          costPer1MTokensUsd: 0,
          initialLatencyMs: 5_000,
          allowPhi: false,
        },
      ],
    });

    const first = await adapter.dispatch({
      businessId: 'biz-alpha',
      model: 'qwen2.5:7b-instruct',
      messages: [{ role: 'user', content: 'Draft invoice summary' }],
      responseSchema: {
        name: 'invoice_summary',
        schema: { type: 'object', required: ['ok', 'from'] },
      },
    });

    expect(first.ok).toBe(true);
    expect(first.nodeId).toBe('laptop-01');
    expect(first.costUsd).toBe(0);
    expect(first.parsedJson).toEqual({ ok: true, from: 'laptop' });
    expect(laptop.received[0].payload.store).toBe(false);
    expect(laptop.received[0].payload.cache_prompt).toBe(false);
    expect(laptop.received[0].payload.response_format?.type).toBe('json_schema');

    // Simulate laptop lid closing mid-flight
    await laptop.close();

    const second = await adapter.dispatch({
      businessId: 'biz-alpha',
      model: 'qwen2.5:7b-instruct',
      messages: [{ role: 'user', content: 'Update cashflow forecast' }],
      responseSchema: {
        name: 'cashflow_update',
        schema: { type: 'object', required: ['ok', 'from'] },
      },
    });

    expect(second.ok).toBe(true);
    expect(second.nodeId).toBe('desktop-vllm-01');
    expect(second.costUsd).toBe(0);
    expect(second.attempts).toBe(2);
    expect(second.failovers).toEqual(['laptop-01']);
    expect(desktop.received[0].payload.store).toBe(false);
    expect(desktop.received[0].payload.kv_tenant_partition).toMatch(/^[a-f0-9]{32}$/);
    expect(JSON.stringify(desktop.received[0].payload)).not.toContain('biz-alpha');
    expect(adapter.getVirtualTokenCounter('biz-alpha')).toBeGreaterThan(0);
  });

  it('supports BOTH overflow policies (LOCAL_ONLY_FAIL_CLOSED and BOUNDED_CLOUD_OVERFLOW with D-400 daily USD ceiling)', async () => {
    const cloud = await startMockNode('qwen2.5:7b-instruct', { ok: true, from: 'cloud' });
    handles.push(cloud);

    const strict = new FederatedInferenceAdapter();
    strict.configure({
      overflowPolicy: 'LOCAL_ONLY_FAIL_CLOSED',
      dailyCloudBudgetUsd: 0,
      requestTimeoutMs: 1_000,
      nodes: [
        {
          id: 'offline-laptop',
          engine: 'ollama',
          hardwareTier: 'PERSONAL_LAPTOP',
          transport: 'loopback-dev',
          endpointUrl: 'http://127.0.0.1:1',
          authToken: SECRET_TOKEN,
          models: ['qwen2.5:7b-instruct'],
          costPer1MTokensUsd: 0,
          allowPhi: false,
        },
        {
          id: 'cloud-backup',
          engine: 'openai-compat-api',
          hardwareTier: 'MANAGED_PRIVATE_CLOUD',
          transport: 'loopback-dev',
          endpointUrl: cloud.endpointUrl,
          authToken: SECRET_TOKEN,
          models: ['qwen2.5:7b-instruct'],
          costPer1MTokensUsd: 0.5,
          allowPhi: false,
        },
      ],
    });

    const strictRes = await strict.dispatch({
      businessId: 'biz-strict',
      model: 'qwen2.5:7b-instruct',
      messages: [{ role: 'user', content: 'Hello' }],
      estimatedCloudCostUsd: 0.02,
    });
    expect(strictRes.ok).toBe(false);
    expect(strictRes.reason).toBe('NO_ELIGIBLE_LOCAL_NODE_FAIL_CLOSED');
    expect(cloud.received.length).toBe(0);

    const hybrid = new FederatedInferenceAdapter();
    hybrid.configure({
      overflowPolicy: 'BOUNDED_CLOUD_OVERFLOW',
      dailyCloudBudgetUsd: 0.03,
      requestTimeoutMs: 1_000,
      nodes: [
        {
          id: 'offline-laptop',
          engine: 'ollama',
          hardwareTier: 'PERSONAL_LAPTOP',
          transport: 'loopback-dev',
          endpointUrl: 'http://127.0.0.1:1',
          authToken: SECRET_TOKEN,
          models: ['qwen2.5:7b-instruct'],
          costPer1MTokensUsd: 0,
          allowPhi: false,
        },
        {
          id: 'cloud-backup',
          engine: 'openai-compat-api',
          hardwareTier: 'MANAGED_PRIVATE_CLOUD',
          transport: 'loopback-dev',
          endpointUrl: cloud.endpointUrl,
          authToken: SECRET_TOKEN,
          models: ['qwen2.5:7b-instruct'],
          costPer1MTokensUsd: 0.5,
          allowPhi: false,
        },
      ],
    });

    const allowed = await hybrid.dispatch({
      businessId: 'biz-hybrid',
      model: 'qwen2.5:7b-instruct',
      messages: [{ role: 'user', content: 'Need summary' }],
      estimatedCloudCostUsd: 0.02,
    });
    expect(allowed.ok).toBe(true);
    expect(allowed.nodeId).toBe('cloud-backup');
    expect(allowed.costUsd).toBe(0.02);

    const capped = await hybrid.dispatch({
      businessId: 'biz-hybrid',
      model: 'qwen2.5:7b-instruct',
      messages: [{ role: 'user', content: 'Over cap' }],
      estimatedCloudCostUsd: 0.02,
    });
    expect(capped.ok).toBe(false);
    expect(capped.reason).toBe('KF_CLOUD_BUDGET_EXCEEDED');
  });

  it('enforces D-393 PHI hardware fence (zero bytes sent to personal/office hardware), cleartext HTTP rejection, kill-switches, and privacy-safe snapshots', async () => {
    const laptop = await startMockNode('qwen2.5:7b-instruct', { ok: true });
    handles.push(laptop);

    const adapter = new FederatedInferenceAdapter();
    expect(() =>
      adapter.registerNode({
        id: 'insecure-public',
        engine: 'ollama',
        hardwareTier: 'PERSONAL_LAPTOP',
        transport: 'tailscale-wireguard',
        endpointUrl: 'http://203.0.113.5:11434',
        authToken: SECRET_TOKEN,
        models: ['qwen2.5:7b-instruct'],
        costPer1MTokensUsd: 0,
      }),
    ).toThrow(/cleartext http/i);

    expect(() =>
      adapter.registerNode({
        id: 'illegal-phi-laptop',
        engine: 'ollama',
        hardwareTier: 'PERSONAL_LAPTOP',
        transport: 'loopback-dev',
        endpointUrl: laptop.endpointUrl,
        authToken: SECRET_TOKEN,
        models: ['qwen2.5:7b-instruct'],
        costPer1MTokensUsd: 0,
        allowPhi: true,
      }),
    ).toThrow(/D-393/);

    adapter.configure({
      overflowPolicy: 'LOCAL_ONLY_FAIL_CLOSED',
      nodes: [
        {
          id: 'laptop-safe',
          engine: 'ollama',
          hardwareTier: 'PERSONAL_LAPTOP',
          transport: 'loopback-dev',
          endpointUrl: laptop.endpointUrl,
          authToken: SECRET_TOKEN,
          models: ['qwen2.5:7b-instruct'],
          costPer1MTokensUsd: 0,
          allowPhi: false,
        },
      ],
    });

    const phiBlocked = await adapter.dispatch({
      businessId: 'biz-clinic-secret-42',
      model: 'qwen2.5:7b-instruct',
      phiSensitive: true,
      dataClassification: 'PHI_CLINICAL',
      messages: [{ role: 'user', content: 'Sensitive clinical chart' }],
    });
    expect(phiBlocked.ok).toBe(false);
    expect(phiBlocked.reason).toBe('KF_NODE_TRUST_VIOLATION');
    expect(laptop.received.length).toBe(0);

    const snapshot = JSON.stringify(adapter.getPrivacySafeSnapshot());
    expect(snapshot).not.toContain('biz-clinic-secret-42');
    expect(snapshot).not.toContain(SECRET_TOKEN);
    expect(snapshot).not.toContain('Sensitive clinical chart');

    adapter.configure({ llmDisabled: true });
    expect((await adapter.dispatch({ businessId: 'b', messages: [] })).reason).toBe(
      'LLM_DISABLED_KILL_SWITCH',
    );

    adapter.configure({ keySafeMode: true });
    expect((await adapter.dispatch({ businessId: 'b', messages: [] })).reason).toBe(
      'KEY_SAFE_MODE_ACTIVE',
    );
  });
});
