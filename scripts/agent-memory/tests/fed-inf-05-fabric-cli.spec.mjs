import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import {
  HARDWARE_PROFILES,
  initNodeKit,
  runDoctorOnManifest,
  benchmarkManifestNodes,
} from '../../inference/fabric-cli.mjs';

describe('FED-INF-05: Repeatable Multi-Node Operator CLI (init, doctor, benchmark)', () => {
  it('initializes all 4 hardware profiles with 0600 .env.node secrets and never leaks raw token in stdout summary', () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-fed-inf-05-'));
    try {
      for (const profile of Object.keys(HARDWARE_PROFILES)) {
        const outDir = path.join(tmpRoot, profile);
        const overflowPolicy = profile === 'gpu' ? 'BOUNDED_CLOUD_OVERFLOW' : 'LOCAL_ONLY_FAIL_CLOSED';
        const budget = profile === 'gpu' ? 5 : 0;
        const transport = profile === 'laptop' ? 'cloudflare-tunnel' : '';

        const result = initNodeKit({
          profile,
          transport,
          overflowPolicy,
          dailyCloudBudgetUsd: budget,
          outDir,
        });

        assert.equal(result.ok, true);
        assert.ok(fs.existsSync(result.envFile));
        assert.ok(fs.existsSync(result.manifestFile));

        // Verify strict 0600 permissions on .env.node
        const mode = fs.statSync(result.envFile).mode & 0o777;
        assert.equal(mode, 0o600, `${profile} .env.node must have 0600 permissions`);

        // Extract raw token and prove it NEVER appears in returned CLI output
        const envText = fs.readFileSync(result.envFile, 'utf8');
        const tokenMatch = envText.match(/KF_NODE_AUTH_TOKEN=([a-f0-9]{64})/);
        assert.ok(tokenMatch, 'must generate 32-byte hex token');
        const rawToken = tokenMatch[1];
        assert.ok(!JSON.stringify(result).includes(rawToken), 'CLI output must never print raw token');

        // Doctor MUST pass on every generated manifest
        const manifest = JSON.parse(fs.readFileSync(result.manifestFile, 'utf8'));
        const doctor = runDoctorOnManifest(manifest, {
          env: { [manifest.nodes[0].authTokenEnv]: rawToken },
          requireEnv: true,
        });
        assert.equal(doctor.ok, true, `${profile} generated manifest must pass doctor: ${doctor.errors.join(', ')}`);
      }
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  it('doctor fails closed on public cleartext HTTP, D-393 PHI on personal hardware, shared KV cache, and missing env tokens', () => {
    const sabotagedManifest = {
      schema: 'keyflowos.federated-inference-manifest.v1',
      overflowPolicy: 'LOCAL_ONLY_FAIL_CLOSED',
      nodes: [
        {
          id: 'bad-laptop',
          engine: 'ollama',
          hardwareTier: 'PERSONAL_LAPTOP',
          transport: 'tailscale-wireguard',
          endpointUrl: 'http://203.0.113.10:11434',
          authTokenEnv: 'MISSING_TOKEN_ENV',
          models: ['qwen2.5:7b'],
          costPer1MTokensUsd: 0,
          kvCachePolicy: 'SHARED_ACROSS_TENANTS',
          allowPhi: true,
        },
      ],
    };

    const report = runDoctorOnManifest(sabotagedManifest, { env: {}, requireEnv: true });
    assert.equal(report.ok, false);
    assert.ok(report.errors.includes('bad-laptop:CLEARTEXT_PUBLIC_HTTP_FORBIDDEN'));
    assert.ok(report.errors.includes('bad-laptop:D393_PHI_FORBIDDEN_ON_PERSONAL_LAPTOP'));
    assert.ok(report.errors.includes('bad-laptop:NDSS25_KV_CACHE_ISOLATION_REQUIRED'));
    assert.ok(report.errors.includes('bad-laptop:ENV_TOKEN_MISSING_OR_WEAK:MISSING_TOKEN_ENV'));
  });

  it('benchmarks live authenticated loopback node over real HTTP without leaking secrets', async () => {
    const secret = 'kf-bench-secret-token-99887766554433221100aabbccdd';
    const server = http.createServer((req, res) => {
      if (req.headers['x-kf-node-token'] !== secret) {
        res.writeHead(401);
        res.end();
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ object: 'list', data: [{ id: 'qwen2.5:7b' }, { id: 'llama3.1:8b' }] }));
    });

    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();

    try {
      const manifest = {
        schema: 'keyflowos.federated-inference-manifest.v1',
        overflowPolicy: 'LOCAL_ONLY_FAIL_CLOSED',
        nodes: [
          {
            id: 'local-loopback-01',
            engine: 'ollama',
            hardwareTier: 'PERSONAL_LAPTOP',
            transport: 'loopback-dev',
            endpointUrl: `http://127.0.0.1:${port}`,
            authTokenEnv: 'KF_BENCH_TOKEN',
            models: ['qwen2.5:7b'],
            costPer1MTokensUsd: 0,
            kvCachePolicy: 'TENANT_ISOLATED_NO_CROSS_SHARING',
            allowPhi: false,
          },
        ],
      };

      const bench = await benchmarkManifestNodes(manifest, {
        env: { KF_BENCH_TOKEN: secret },
        timeoutMs: 3_000,
      });
      assert.equal(bench.ok, true);
      assert.equal(bench.healthyCount, 1);
      assert.equal(bench.results[0].reachable, true);
      assert.equal(bench.results[0].advertisedModels, 2);
      assert.ok(!JSON.stringify(bench).includes(secret), 'Benchmark output must never leak auth secret');
    } finally {
      await new Promise((resolve) => {
        server.closeAllConnections?.();
        server.close(resolve);
      });
    }
  });
});
