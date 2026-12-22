import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { verifyInferenceNode } from '../../inference/verify-node.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const INFRA_DIR = path.join(ROOT, 'infrastructure', 'inference-node');
const VALID_TOKEN = 'kf-test-token-0123456789abcdef0123456789abcdef';

/**
 * Starts an ephemeral local HTTP server on 127.0.0.1:0 simulating either a
 * compliant zero-trust inference node or a sabotaged adversarial node.
 */
async function startMockNodeServer(mode = 'compliant') {
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const bodyText = Buffer.concat(chunks).toString('utf8');

    const url = req.url || '/';
    const tokenHeader = req.headers['x-kf-node-token'];
    const authHeader = req.headers.authorization;
    const isAuthed =
      tokenHeader === VALID_TOKEN || authHeader === `Bearer ${VALID_TOKEN}`;

    // Admin mutation routes
    if (url.startsWith('/api/delete') || url.startsWith('/api/pull')) {
      if (mode === 'exposed-admin') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ status: 'deleted' }));
        return;
      }
      res.writeHead(403, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'KF_ADMIN_ROUTE_FORBIDDEN' }));
      return;
    }

    // Auth enforcement
    if (mode !== 'missing-auth' && !isAuthed) {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'KF_NODE_UNAUTHORIZED' }));
      return;
    }

    if (url === '/v1/models') {
      const models =
        mode === 'missing-model'
          ? [{ id: 'other-model:3b', object: 'model' }]
          : [{ id: 'qwen2.5:7b-instruct-q4_K_M', object: 'model' }];
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ object: 'list', data: models }));
      return;
    }

    if (url === '/v1/chat/completions') {
      const parsed = JSON.parse(bodyText || '{}');
      assert.equal(parsed.store, false, 'probe must send store=false');
      assert.equal(parsed.cache_prompt, false, 'probe must send cache_prompt=false');
      if (isAuthed) {
        assert.equal(parsed.response_format?.type, 'json_schema', 'probe must request strict json_schema');
      }

      const headers = { 'Content-Type': 'application/json' };
      if (mode === 'shared-kv-leak') {
        headers['x-kf-cache-shared'] = 'true';
      }

      const content =
        mode === 'bad-json'
          ? 'Sure! Here is your plain-text prose instead of JSON.'
          : JSON.stringify({ action: 'probe_ack', confidence: 0.99, deterministic_ok: true });

      res.writeHead(200, headers);
      res.end(
        JSON.stringify({
          id: 'chatcmpl-probe',
          object: 'chat.completion',
          model: parsed.model,
          choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }],
          usage: { prompt_tokens: 24, completion_tokens: 18, total_tokens: 42 },
        }),
      );
      return;
    }

    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'NOT_FOUND' }));
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  return {
    baseUrl,
    close: () =>
      new Promise((resolve) => {
        server.closeAllConnections?.();
        server.close(resolve);
      }),
  };
}

describe('FED-INF-02: Repeatable 3-Minute Node Onboarding Kit & 5-Check Admission Probe', () => {
  it('admits a compliant zero-trust node with VERIFIED_READY and measures TTFT + TPS', async () => {
    const mock = await startMockNodeServer('compliant');
    try {
      const report = await verifyInferenceNode({
        endpointUrl: mock.baseUrl,
        authToken: VALID_TOKEN,
        model: 'qwen2.5:7b-instruct-q4_K_M',
        minTps: 1,
      });
      assert.equal(report.status, 'VERIFIED_READY');
      assert.equal(report.passedChecks, 5);
      assert.deepEqual(report.failedChecks, []);
      assert.equal(report.checks.AUTH_ENFORCED_401.passed, true);
      assert.equal(report.checks.ADMIN_ROUTES_BLOCKED.passed, true);
      assert.equal(report.checks.MODEL_AVAILABLE.passed, true);
      assert.equal(report.checks.JSON_SCHEMA_KV_ISOLATION.passed, true);
      assert.equal(report.checks.LATENCY_TPS_BENCHMARK.passed, true);
      assert.ok(report.metrics.ttftMs >= 0);
      assert.ok(report.metrics.tokensPerSecond > 1);
    } finally {
      await mock.close();
    }
  });

  it('negative control 1: REJECTS unauthenticated node exposing /v1/models without 401/403', async () => {
    const mock = await startMockNodeServer('missing-auth');
    try {
      const report = await verifyInferenceNode({
        endpointUrl: mock.baseUrl,
        authToken: VALID_TOKEN,
        model: 'qwen2.5:7b-instruct-q4_K_M',
      });
      assert.equal(report.status, 'REJECTED');
      assert.ok(report.failedChecks.includes('AUTH_ENFORCED_401'));
    } finally {
      await mock.close();
    }
  });

  it('negative control 2: REJECTS node exposing Ollama /api/delete or /api/pull admin mutation routes', async () => {
    const mock = await startMockNodeServer('exposed-admin');
    try {
      const report = await verifyInferenceNode({
        endpointUrl: mock.baseUrl,
        authToken: VALID_TOKEN,
        model: 'qwen2.5:7b-instruct-q4_K_M',
      });
      assert.equal(report.status, 'REJECTED');
      assert.ok(report.failedChecks.includes('ADMIN_ROUTES_BLOCKED'));
    } finally {
      await mock.close();
    }
  });

  it('negative control 3: REJECTS node that ignores strict JSON-Schema grammar and returns prose', async () => {
    const mock = await startMockNodeServer('bad-json');
    try {
      const report = await verifyInferenceNode({
        endpointUrl: mock.baseUrl,
        authToken: VALID_TOKEN,
        model: 'qwen2.5:7b-instruct-q4_K_M',
      });
      assert.equal(report.status, 'REJECTED');
      assert.ok(report.failedChecks.includes('JSON_SCHEMA_KV_ISOLATION'));
      assert.equal(report.checks.JSON_SCHEMA_KV_ISOLATION.reason, 'RESPONSE_NOT_JSON_OBJECT');
    } finally {
      await mock.close();
    }
  });

  it('negative control 4: REJECTS missing model, shared cross-tenant KV cache header, or weak auth token', async () => {
    const missingModelMock = await startMockNodeServer('missing-model');
    try {
      const missingRes = await verifyInferenceNode({
        endpointUrl: missingModelMock.baseUrl,
        authToken: VALID_TOKEN,
        model: 'qwen2.5:7b-instruct-q4_K_M',
      });
      assert.equal(missingRes.status, 'REJECTED');
      assert.ok(missingRes.failedChecks.includes('MODEL_AVAILABLE'));
    } finally {
      await missingModelMock.close();
    }

    const kvLeakMock = await startMockNodeServer('shared-kv-leak');
    try {
      const leakRes = await verifyInferenceNode({
        endpointUrl: kvLeakMock.baseUrl,
        authToken: VALID_TOKEN,
        model: 'qwen2.5:7b-instruct-q4_K_M',
      });
      assert.equal(leakRes.status, 'REJECTED');
      assert.ok(leakRes.failedChecks.includes('JSON_SCHEMA_KV_ISOLATION'));
      assert.equal(
        leakRes.checks.JSON_SCHEMA_KV_ISOLATION.reason,
        'CROSS_TENANT_KV_CACHE_SHARED_HEADER_DETECTED',
      );
    } finally {
      await kvLeakMock.close();
    }

    const weakTokenRes = await verifyInferenceNode({
      endpointUrl: 'http://127.0.0.1:1',
      authToken: 'short',
    });
    assert.equal(weakTokenRes.status, 'REJECTED');
    assert.ok(weakTokenRes.failedChecks.includes('AUTH_TOKEN_FORMAT'));
  });

  it('enforces hardened security invariants across Caddyfile, docker-compose.{ollama,vllm}.yml, and node.manifest.example.json', () => {
    const caddy = fs.readFileSync(path.join(INFRA_DIR, 'Caddyfile'), 'utf8');
    for (const blocked of ['/api/pull', '/api/delete', '/api/create', '/api/push', '/api/copy']) {
      assert.ok(caddy.includes(blocked), `Caddyfile must explicitly block ${blocked}`);
    }
    assert.ok(caddy.includes('X-KF-Node-Token'), 'Caddyfile must require X-KF-Node-Token');
    assert.ok(caddy.includes('output discard'), 'Caddyfile must disable prompt logging to disk');
    assert.ok(caddy.includes('no-store'), 'Caddyfile must set Cache-Control: no-store');
    assert.ok(caddy.includes('-Server'), 'Caddyfile must strip Server header');

    for (const composeFile of ['docker-compose.ollama.yml', 'docker-compose.vllm.yml']) {
      const yaml = fs.readFileSync(path.join(INFRA_DIR, composeFile), 'utf8');
      assert.ok(yaml.includes('read_only: true'), `${composeFile} must enforce read_only: true`);
      assert.ok(yaml.includes('no-new-privileges:true'), `${composeFile} must enforce no-new-privileges:true`);
      assert.ok(yaml.includes('cap_drop:'), `${composeFile} must drop Linux capabilities`);
      assert.ok(yaml.includes('internal: true'), `${composeFile} must isolate inference on an internal Docker network`);
      assert.ok(yaml.includes('- tailscale'), `${composeFile} must support Tailscale/Headscale outbound tunnel profile`);
      assert.ok(yaml.includes('- cloudflare'), `${composeFile} must support Cloudflare Tunnel outbound profile`);
      assert.ok(!/ports:\s*\n\s*-\s*["']?(0\.0\.0\.0:)?(11434|8000|8443):/m.test(yaml), `${composeFile} must never publish host ports directly`);
      assert.ok(!/-\s+\/:/.test(yaml), `${composeFile} must never bind-mount host root /`);
    }

    const vllmYaml = fs.readFileSync(path.join(INFRA_DIR, 'docker-compose.vllm.yml'), 'utf8');
    assert.ok(vllmYaml.includes('--disable-log-requests'), 'vLLM compose must disable prompt request logging');
    assert.ok(vllmYaml.includes('xgrammar'), 'vLLM compose must enable XGrammar guided decoding');

    const manifest = JSON.parse(fs.readFileSync(path.join(INFRA_DIR, 'node.manifest.example.json'), 'utf8'));
    assert.equal(manifest.schema, 'keyflowos.federated-inference-manifest.v1');
    assert.equal(manifest.overflowPolicies.strictZeroDollar.overflowPolicy, 'LOCAL_ONLY_FAIL_CLOSED');
    assert.equal(manifest.overflowPolicies.boundedHybrid.overflowPolicy, 'BOUNDED_CLOUD_OVERFLOW');
    assert.ok(manifest.nodes.length >= 4, 'manifest example must cover laptop, GPU rig, Mac cluster, and independent API');
    for (const node of manifest.nodes) {
      assert.equal(node.allowPhi, false, `${node.id} must default allowPhi=false (D-393)`);
      assert.equal(node.kvCachePolicy, 'TENANT_ISOLATED_NO_CROSS_SHARING');
      assert.ok(node.endpointUrl.startsWith('https://'), `${node.id} must use encrypted https://`);
    }
  });
});
