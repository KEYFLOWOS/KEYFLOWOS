import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  NODE_MANIFEST_SCHEMA,
  REQUIRED_KV_CACHE_POLICY,
  VtcFairScheduler,
  validateNodeManifest,
  selectFederatedNode,
  buildIsolatedInferencePayload,
  computeJainFairnessIndex,
  verifyNodeTokenDigest,
  isPrivateOrOverlayHost,
} from '../../inference/federated-router-core.mjs';

function makeManifest(overrides = {}) {
  return {
    schema: NODE_MANIFEST_SCHEMA,
    nodeId: 'tt-founder-laptop-01',
    owner: 'founder',
    engine: 'ollama',
    trustTier: 'PERSONAL_LAPTOP',
    phiAllowed: false,
    transport: 'tailscale-wireguard',
    endpointUrl: 'http://100.64.12.8:11434',
    costPer1kInputUsd: 0,
    costPer1kOutputUsd: 0,
    maxConcurrent: 2,
    kvCachePolicy: REQUIRED_KV_CACHE_POLICY,
    models: [
      {
        id: 'qwen2.5:14b-instruct-q4_K_M',
        tier: 'REASONING',
        contextWindow: 32768,
        supportsJsonSchema: true,
        supportsTools: true,
      },
      {
        id: 'qwen2.5:7b-instruct-q4_K_M',
        tier: 'FAST',
        contextWindow: 32768,
        supportsJsonSchema: true,
        supportsTools: true,
      },
    ],
    ...overrides,
  };
}

function makeNodeEntry(manifestOverrides = {}, runtimeOverrides = {}) {
  return {
    manifest: makeManifest(manifestOverrides),
    verified: true,
    hasAuthToken: true,
    circuitState: 'CLOSED',
    inFlight: 0,
    ewmaTtftMs: 180,
    measuredTps: 42,
    ...runtimeOverrides,
  };
}

describe('FED-INF-01: Federated Zero-Dollar Local & Multi-Node Inference Router (RD-DOSSIER-005)', () => {
  it('validates all zero-trust transports and rejects insecure public HTTP or PHI on personal hardware', () => {
    assert.equal(validateNodeManifest(makeManifest()).ok, true);
    assert.equal(
      validateNodeManifest(
        makeManifest({
          nodeId: 'tt-office-gpu-01',
          engine: 'vllm',
          trustTier: 'DEDICATED_OFFICE_GPU',
          transport: 'headscale-wireguard',
          endpointUrl: 'http://100.88.1.5:8000',
          maxConcurrent: 16,
        }),
      ).ok,
      true,
    );
    assert.equal(
      validateNodeManifest(
        makeManifest({
          nodeId: 'tt-cf-tunnel-01',
          transport: 'cloudflare-tunnel',
          endpointUrl: 'https://infer-01.keyflow-private.example',
        }),
      ).ok,
      true,
    );
    assert.equal(
      validateNodeManifest(
        makeManifest({
          nodeId: 'tt-mac-exo-cluster',
          engine: 'exo',
          trustTier: 'DEDICATED_OFFICE_GPU',
          transport: 'loopback-dev',
          endpointUrl: 'http://127.0.0.1:52415',
        }),
      ).ok,
      true,
    );

    // Reject public unencrypted HTTP
    const publicHttp = validateNodeManifest(
      makeManifest({ endpointUrl: 'http://203.0.113.42:11434' }),
    );
    assert.equal(publicHttp.ok, false);
    assert.ok(publicHttp.errors.some((e) => e.includes('INSECURE_PUBLIC_HTTP_FORBIDDEN')));

    // Reject HTTP over cloudflare-tunnel
    const cfHttp = validateNodeManifest(
      makeManifest({
        transport: 'cloudflare-tunnel',
        endpointUrl: 'http://100.64.12.8:11434',
      }),
    );
    assert.equal(cfHttp.ok, false);
    assert.ok(cfHttp.errors.some((e) => e.includes('CLOUDFLARE_TUNNEL_REQUIRES_HTTPS')));

    // Reject PHI on personal laptop or office GPU
    const phiLaptop = validateNodeManifest(makeManifest({ phiAllowed: true }));
    assert.equal(phiLaptop.ok, false);
    assert.ok(phiLaptop.errors.some((e) => e.includes('D393_PHI_TRUST_VIOLATION')));

    assert.equal(isPrivateOrOverlayHost('100.64.0.1'), true);
    assert.equal(isPrivateOrOverlayHost('100.128.0.1'), false);
    assert.equal(isPrivateOrOverlayHost('8.8.8.8'), false);
  });

  it('NC-INF-01 (PHI Fence): refuses dispatching phiSensitive request to personal laptop or office GPU (D-393)', () => {
    const laptop = makeNodeEntry({ nodeId: 'laptop-1', trustTier: 'PERSONAL_LAPTOP', phiAllowed: false });
    const officeRig = makeNodeEntry({ nodeId: 'office-rtx', engine: 'vllm', trustTier: 'DEDICATED_OFFICE_GPU', phiAllowed: false });

    const refused = selectFederatedNode(
      { businessId: 'biz_med_domain', taskClass: 'SHORT_SUMMARY', phiSensitive: true },
      [laptop, officeRig],
    );
    assert.equal(refused.selected, false);
    assert.equal(refused.code, 'KF_NODE_TRUST_VIOLATION');

    const vpcNode = makeNodeEntry({
      nodeId: 'vpc-gpu-phi-01',
      engine: 'vllm',
      trustTier: 'COUNSEL_APPROVED_VPC',
      phiAllowed: true,
      transport: 'mtls-private-vpc',
      endpointUrl: 'https://vllm.vpc.internal:8443',
    });
    const allowed = selectFederatedNode(
      { businessId: 'biz_med_domain', taskClass: 'SHORT_SUMMARY', phiSensitive: true },
      [laptop, officeRig, vpcNode],
    );
    assert.equal(allowed.selected, true);
    assert.equal(allowed.node.nodeId, 'vpc-gpu-phi-01');
  });

  it('NC-INF-02 (VTC Starvation Immunity): heavy tenant flooding cannot starve a light tenant (OSDI 24 VTC)', () => {
    const vtc = new VtcFairScheduler({
      inputTokenWeight: 1,
      outputTokenWeight: 2,
      maxInFlightPerBusiness: 2,
      maxTotalInFlight: 4,
    });

    // Heavy business A consumes 4,000 weighted tokens
    vtc.enqueue({ requestId: 'a1', businessId: 'biz_heavy' });
    const adm1 = vtc.admitNext();
    assert.equal(adm1.admitted, true);
    vtc.complete({ businessId: 'biz_heavy', inputTokens: 2000, outputTokens: 1000 });

    // Heavy business A queues 5 more heavy jobs; then light business B arrives
    for (let i = 2; i <= 6; i += 1) {
      vtc.enqueue({ requestId: `a${i}`, businessId: 'biz_heavy' });
    }
    // Business B had prior smaller usage (or arrives fresh while A is active with high clock)
    vtc.virtualClock.set('biz_light', 200);
    vtc.queues.set('biz_light', [{ requestId: 'b1', businessId: 'biz_light', weight: 1, enqueuedSeq: 99, payload: null }]);

    const next = vtc.admitNext();
    assert.equal(next.admitted, true);
    assert.equal(next.request.businessId, 'biz_light');
    assert.equal(next.request.requestId, 'b1');

    // Enforces per-business in-flight cap (RR-LLM-ADMISSION-CONTROL)
    const a2 = vtc.admitNext();
    const a3 = vtc.admitNext();
    const a4 = vtc.admitNext();
    assert.equal(a2.admitted, true);
    assert.equal(a3.admitted, true);
    assert.equal(a4.admitted, false);
    assert.equal(a4.reason, 'KF_ADMISSION_PER_BUSINESS_CAP_REACHED');

    assert.equal(computeJainFairnessIndex([100, 100, 100]), 1);
    assert.ok(computeJainFairnessIndex([1000, 1, 1]) < 0.4);
  });

  it('NC-INF-03 (Laptop Sleep / Instant Failover & Both Overflow Policies): respects circuit breaker, $0-first ladder, and D-400 daily budget cap', () => {
    const sleepingLaptop = makeNodeEntry({ nodeId: 'laptop-01' }, { circuitState: 'OPEN' });
    const strongerDesktop = makeNodeEntry(
      { nodeId: 'office-rtx-5090', engine: 'vllm', trustTier: 'DEDICATED_OFFICE_GPU', maxConcurrent: 16 },
      { ewmaTtftMs: 90, measuredTps: 140 },
    );
    const paidCloud = makeNodeEntry(
      {
        nodeId: 'openrouter-overflow',
        engine: 'openai-compat-api',
        trustTier: 'COUNSEL_APPROVED_VPC',
        transport: 'mtls-private-vpc',
        endpointUrl: 'https://openrouter.ai/api/v1',
        costPer1kInputUsd: 0.0002,
        costPer1kOutputUsd: 0.0006,
      },
      { ewmaTtftMs: 50, measuredTps: 200 },
    );

    // Failover from sleeping laptop straight to stronger $0 desktop ahead of faster paid cloud
    const zeroCostPick = selectFederatedNode(
      {
        businessId: 'biz_1',
        taskClass: 'TOOL_DISPATCH',
        overflowPolicy: 'BOUNDED_CLOUD_OVERFLOW',
        remainingDailyBudgetUsd: 1.0,
      },
      [sleepingLaptop, paidCloud, strongerDesktop],
    );
    assert.equal(zeroCostPick.selected, true);
    assert.equal(zeroCostPick.code, 'ROUTED_ZERO_COST_LOCAL');
    assert.equal(zeroCostPick.node.nodeId, 'office-rtx-5090');

    // When ALL local nodes are offline: LOCAL_ONLY_FAIL_CLOSED refuses paid cloud
    const strictLocal = selectFederatedNode(
      {
        businessId: 'biz_1',
        taskClass: 'TOOL_DISPATCH',
        overflowPolicy: 'LOCAL_ONLY_FAIL_CLOSED',
      },
      [sleepingLaptop, paidCloud],
    );
    assert.equal(strictLocal.selected, false);
    assert.equal(strictLocal.code, 'KF_NO_ELIGIBLE_INFERENCE_NODE');

    // When ALL local nodes are offline: BOUNDED_CLOUD_OVERFLOW uses cloud inside D-400 budget, refuses when exhausted
    const overflowOk = selectFederatedNode(
      {
        businessId: 'biz_1',
        taskClass: 'TOOL_DISPATCH',
        overflowPolicy: 'BOUNDED_CLOUD_OVERFLOW',
        remainingDailyBudgetUsd: 0.5,
        estimatedOverflowCostUsd: 0.01,
      },
      [sleepingLaptop, paidCloud],
    );
    assert.equal(overflowOk.selected, true);
    assert.equal(overflowOk.code, 'ROUTED_BOUNDED_OVERFLOW');
    assert.equal(overflowOk.node.nodeId, 'openrouter-overflow');

    const budgetExhausted = selectFederatedNode(
      {
        businessId: 'biz_1',
        taskClass: 'TOOL_DISPATCH',
        overflowPolicy: 'BOUNDED_CLOUD_OVERFLOW',
        remainingDailyBudgetUsd: 0.001,
        estimatedOverflowCostUsd: 0.05,
      },
      [sleepingLaptop, paidCloud],
    );
    assert.equal(budgetExhausted.selected, false);
    assert.ok(budgetExhausted.rejections.some((r) => r.reason === 'D400_DAILY_SPEND_CAP_EXCEEDED'));
  });

  it('NC-INF-04 (Auth & Kill-Switches): refuses missing auth token, LLM_DISABLED=1, and KEY_SAFE_MODE=1', () => {
    const validNode = makeNodeEntry();
    assert.equal(
      selectFederatedNode({ businessId: 'b1', taskClass: 'INTENT_CLASSIFY', llmDisabled: true }, [validNode]).code,
      'KF_LLM_DISABLED',
    );
    assert.equal(
      selectFederatedNode({ businessId: 'b1', taskClass: 'INTENT_CLASSIFY', keySafeMode: true }, [validNode]).code,
      'KF_KEY_SAFE_MODE_ACTIVE',
    );
    const noAuth = selectFederatedNode(
      { businessId: 'b1', taskClass: 'INTENT_CLASSIFY' },
      [makeNodeEntry({}, { hasAuthToken: false })],
    );
    assert.equal(noAuth.selected, false);
    assert.ok(noAuth.rejections.some((r) => r.reason === 'NODE_AUTH_TOKEN_MISSING'));

    const secret = 'kf_node_secret_9a8b7c6d5e4f3a2b1c';
    const digest = crypto.createHash('sha256').update(secret, 'utf8').digest('hex');
    assert.equal(verifyNodeTokenDigest(secret, digest), true);
    assert.equal(verifyNodeTokenDigest(`${secret}x`, digest), false);
    assert.equal(verifyNodeTokenDigest('short', digest), false);
  });

  it('NC-INF-05 & NC-INF-06 (KV-Cache Isolation & Grammar-Constrained JSON): enforces cache_prompt=false / HMAC partition and strict json_schema', () => {
    const salt = '0123456789abcdef0123456789abcdef';
    const ollamaManifest = makeManifest({ engine: 'ollama' });
    const vllmManifest = makeManifest({ engine: 'vllm' });

    const { payload: ollamaPayload } = buildIsolatedInferencePayload(
      {
        businessId: 'biz_alpha',
        modelId: 'qwen2.5:14b-instruct-q4_K_M',
        messages: [{ role: 'user', content: 'Plan event budget' }],
        responseSchema: { name: 'event_plan', schema: { type: 'object', properties: { budget: { type: 'number' } } } },
      },
      ollamaManifest,
      salt,
    );
    assert.equal(ollamaPayload.cache_prompt, false);
    assert.equal(ollamaPayload.store, false);
    assert.equal(ollamaPayload.response_format.type, 'json_schema');
    assert.equal(ollamaPayload.response_format.json_schema.strict, true);

    const { payload: vllmA, tenantPartitionTag: tagA } = buildIsolatedInferencePayload(
      { businessId: 'biz_alpha', modelId: 'Qwen3-32B', messages: [{ role: 'user', content: 'Hi' }] },
      vllmManifest,
      salt,
    );
    const { tenantPartitionTag: tagB } = buildIsolatedInferencePayload(
      { businessId: 'biz_beta', modelId: 'Qwen3-32B', messages: [{ role: 'user', content: 'Hi' }] },
      vllmManifest,
      salt,
    );
    assert.notEqual(tagA, tagB);
    assert.equal(vllmA.extra_body.kv_tenant_partition, tagA);

    assert.throws(
      () =>
        buildIsolatedInferencePayload(
          { businessId: 'biz_alpha', modelId: 'x', messages: [] },
          { engine: 'ollama', kvCachePolicy: 'GLOBAL_SHARED' },
          salt,
        ),
      /KV_CACHE_ISOLATION_POLICY_VIOLATION/,
    );
  });

  it('NC-INF-07 & NC-INF-08 (Unverified Node Refusal & Privacy-Safe Routing Telemetry): rejects unverified nodes and emits zero caller-linked sensitive metadata', () => {
    const unverified = makeNodeEntry({ nodeId: 'unverified-pc' }, { verified: false });
    const res = selectFederatedNode({ businessId: 'biz_1', taskClass: 'SHORT_SUMMARY' }, [unverified]);
    assert.equal(res.selected, false);
    assert.ok(res.rejections.some((r) => r.reason === 'NODE_NOT_VERIFIED'));

    const ok = selectFederatedNode(
      { businessId: 'biz_secret_123', taskClass: 'TOOL_DISPATCH', requiresJsonSchema: true, requiresTools: true },
      [makeNodeEntry()],
    );
    assert.equal(ok.selected, true);
    assert.equal(ok.privacySafeTelemetry.costTier, 'ZERO_COST_SELF_HOSTED');
    assert.equal('businessId' in ok.privacySafeTelemetry, false);
    assert.equal('topic' in ok.privacySafeTelemetry, false);
  });
});
