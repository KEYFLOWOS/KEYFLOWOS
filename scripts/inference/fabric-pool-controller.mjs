/**
 * KEYFLOWOS FED-INF-04: Live Multi-Node Federated Inference Pool Controller & Failover Engine
 *
 * Pure Node 22 ESM, zero external dependencies (D-403).
 * Operationalizes RD-DOSSIER-005 across heterogeneous $0 local/private nodes (laptop Ollama,
 * desktop GPU vLLM/SGLang, Apple Silicon exo, independent OpenAI-compatible APIs) plus optional
 * bounded cloud overflow:
 *   - Supports BOTH overflow policies: LOCAL_ONLY_FAIL_CLOSED and BOUNDED_CLOUD_OVERFLOW (D-400)
 *   - Supports ALL 5 zero-trust transports: tailscale-wireguard, headscale-wireguard,
 *     cloudflare-tunnel, mtls-private-vpc, loopback-dev
 *   - Hard D-393 PHI fence: never dispatches phiSensitive/PHI_CLINICAL/RESTRICTED requests to
 *     PERSONAL_LAPTOP or OFFICE_GPU_RIG sockets
 *   - Live per-node circuit breaker (CLOSED -> OPEN -> HALF_OPEN) + active health poller
 *   - Transparent mid-flight failover when a founder laptop sleeps or drops Wi-Fi
 *   - Peak-EWMA + $0-first cost ladder + per-business concurrency & VTC virtual token accounting
 *   - NDSS '25 KV-cache isolation (store=false, cache_prompt=false or HMAC-SHA256 kv_tenant_partition)
 *   - MLSys '25 XGrammar strict response_format json_schema attachment
 *   - Privacy-safe aggregate telemetry (arXiv:2610.09981: zero caller-linked sensitive metadata)
 */

import crypto from 'node:crypto';

export const ALLOWED_ENGINES = Object.freeze([
  'ollama',
  'llama.cpp',
  'vllm',
  'sglang',
  'exo',
  'openai-compat-api',
]);

export const ALLOWED_TRANSPORTS = Object.freeze([
  'tailscale-wireguard',
  'headscale-wireguard',
  'cloudflare-tunnel',
  'mtls-private-vpc',
  'loopback-dev',
]);

export const OVERFLOW_POLICIES = Object.freeze([
  'LOCAL_ONLY_FAIL_CLOSED',
  'BOUNDED_CLOUD_OVERFLOW',
]);

const NON_PHI_HARDWARE_TIERS = new Set(['PERSONAL_LAPTOP', 'OFFICE_GPU_RIG']);
const RESTRICTED_DATA_TIERS = new Set(['PHI_CLINICAL', 'RESTRICTED']);

function normalizeUrl(endpointUrl) {
  const parsed = new URL(endpointUrl);
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error(`Unsupported protocol: ${parsed.protocol}`);
  }
  const host = parsed.hostname.toLowerCase();
  const isLoopback = host === '127.0.0.1' || host === 'localhost' || host === '::1' || host === '[::1]';
  if (parsed.protocol === 'http:' && !isLoopback) {
    throw new Error(`Refusing cleartext http:// for non-loopback host ${host}`);
  }
  return parsed.toString().replace(/\/+$/, '');
}

function buildKvPartitionTag(businessId, secret) {
  return crypto
    .createHmac('sha256', secret)
    .update(`kf-kv-v1:${String(businessId || 'anonymous')}`)
    .digest('hex')
    .slice(0, 32);
}

function buildOutboundPayload({ node, model, messages, responseSchema, businessId, kvPartitionSecret }) {
  const payload = {
    model,
    messages,
    store: false,
  };

  if (node.engine === 'ollama' || node.engine === 'llama.cpp') {
    payload.cache_prompt = false;
  } else if (node.engine === 'vllm' || node.engine === 'sglang') {
    payload.kv_tenant_partition = buildKvPartitionTag(businessId, kvPartitionSecret);
    payload.extra_body = {
      kv_tenant_partition: payload.kv_tenant_partition,
      disable_cross_tenant_prefix_cache: true,
    };
  }

  if (responseSchema && typeof responseSchema === 'object') {
    payload.response_format = {
      type: 'json_schema',
      json_schema: {
        name: responseSchema.name || 'kf_structured_output',
        strict: true,
        schema: responseSchema.schema || responseSchema,
      },
    };
  }

  return payload;
}

async function boundedHttpJson(url, options, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const startedAt = performance.now();
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    const elapsedMs = performance.now() - startedAt;
    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
    return { ok: res.ok, status: res.status, elapsedMs, text, json };
  } catch (error) {
    return {
      ok: false,
      status: 0,
      elapsedMs: performance.now() - startedAt,
      text: '',
      json: null,
      error: error instanceof Error ? error.message : String(error),
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Creates a live multi-node federated inference pool controller.
 */
export function createFabricPoolController({
  nodes = [],
  overflowPolicy = 'LOCAL_ONLY_FAIL_CLOSED',
  dailyCloudBudgetUsd = 0,
  circuitFailureThreshold = 1,
  circuitCooldownMs = 30_000,
  requestTimeoutMs = 10_000,
  healthTimeoutMs = 3_000,
  maxInFlightPerBusiness = 4,
  kvPartitionSecret = crypto.randomBytes(32).toString('hex'),
  llmDisabled = false,
  keySafeMode = false,
  nowFn = () => Date.now(),
} = {}) {
  if (!OVERFLOW_POLICIES.includes(overflowPolicy)) {
    throw new Error(`Invalid overflowPolicy: ${overflowPolicy}`);
  }

  const runtimeNodes = new Map();
  const businessInFlight = new Map();
  const businessVirtualTokens = new Map();
  let dailyCloudSpendUsd = 0;
  let totalLocalSuccess = 0;
  let totalCloudSuccess = 0;
  let totalFailovers = 0;
  let totalPhiBlocks = 0;
  let pollTimer = null;

  function registerNode(rawNode) {
    if (!rawNode || typeof rawNode.id !== 'string' || !rawNode.id.trim()) {
      throw new Error('Node id is required');
    }
    if (!ALLOWED_ENGINES.includes(rawNode.engine)) {
      throw new Error(`Unsupported engine ${rawNode.engine} on node ${rawNode.id}`);
    }
    if (!ALLOWED_TRANSPORTS.includes(rawNode.transport)) {
      throw new Error(`Unsupported transport ${rawNode.transport} on node ${rawNode.id}`);
    }
    if (typeof rawNode.authToken !== 'string' || rawNode.authToken.trim().length < 16) {
      throw new Error(`Node ${rawNode.id} must provide an authToken (>=16 chars)`);
    }
    const baseUrl = normalizeUrl(rawNode.endpointUrl);
    if (NON_PHI_HARDWARE_TIERS.has(rawNode.hardwareTier) && rawNode.allowPhi === true) {
      throw new Error(`D-393 violation: node ${rawNode.id} (${rawNode.hardwareTier}) cannot allowPhi=true`);
    }

    runtimeNodes.set(rawNode.id, {
      id: rawNode.id,
      engine: rawNode.engine,
      hardwareTier: rawNode.hardwareTier || 'PERSONAL_LAPTOP',
      transport: rawNode.transport,
      baseUrl,
      authToken: rawNode.authToken,
      models: Array.isArray(rawNode.models) ? [...rawNode.models] : [],
      costPer1MTokensUsd: Number(rawNode.costPer1MTokensUsd ?? 0),
      maxConcurrency: Math.max(1, Number(rawNode.maxConcurrency ?? 2)),
      verified: rawNode.verified !== false,
      allowPhi: Boolean(rawNode.allowPhi && !NON_PHI_HARDWARE_TIERS.has(rawNode.hardwareTier)),
      circuitState: 'CLOSED',
      consecutiveFailures: 0,
      openUntilMs: 0,
      inFlight: 0,
      ewmaLatencyMs: Number(rawNode.initialLatencyMs ?? 120),
      lastHealthOkUtc: null,
      totalRequests: 0,
      totalFailures: 0,
    });
  }

  for (const node of nodes) {
    registerNode(node);
  }

  function refreshCircuitForNode(node) {
    if (node.circuitState === 'OPEN' && nowFn() >= node.openUntilMs) {
      node.circuitState = 'HALF_OPEN';
    }
  }

  function recordNodeSuccess(node, elapsedMs) {
    const alpha = 0.3;
    node.ewmaLatencyMs = Number(((1 - alpha) * node.ewmaLatencyMs + alpha * elapsedMs).toFixed(2));
    node.consecutiveFailures = 0;
    node.circuitState = 'CLOSED';
    node.openUntilMs = 0;
    node.totalRequests += 1;
    node.lastHealthOkUtc = new Date(nowFn()).toISOString();
  }

  function recordNodeFailure(node) {
    node.consecutiveFailures += 1;
    node.totalFailures += 1;
    if (node.consecutiveFailures >= circuitFailureThreshold || node.circuitState === 'HALF_OPEN') {
      node.circuitState = 'OPEN';
      node.openUntilMs = nowFn() + circuitCooldownMs;
    }
  }

  /**
   * Probes all registered nodes via authenticated GET /v1/models and updates circuit states.
   */
  async function probeAllNodes() {
    const results = [];
    const entries = [...runtimeNodes.values()];
    await Promise.all(
      entries.map(async (node) => {
        refreshCircuitForNode(node);
        const res = await boundedHttpJson(
          `${node.baseUrl}/v1/models`,
          {
            method: 'GET',
            headers: {
              'X-KF-Node-Token': node.authToken,
              Authorization: `Bearer ${node.authToken}`,
            },
          },
          healthTimeoutMs,
        );
        if (res.ok && res.status === 200) {
          recordNodeSuccess(node, res.elapsedMs);
          results.push({ nodeId: node.id, healthy: true, circuitState: node.circuitState, latencyMs: Number(res.elapsedMs.toFixed(2)) });
        } else {
          recordNodeFailure(node);
          results.push({ nodeId: node.id, healthy: false, circuitState: node.circuitState, status: res.status });
        }
      }),
    );
    return results;
  }

  function startHealthPolling(intervalMs = 15_000) {
    stopHealthPolling();
    pollTimer = setInterval(() => {
      probeAllNodes().catch(() => {});
    }, intervalMs);
    pollTimer.unref?.();
  }

  function stopHealthPolling() {
    if (pollTimer !== null) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
  }

  function rankEligibleNodes({ isPhi, requestedModel, estimatedCloudCostUsd }) {
    const localCandidates = [];
    const cloudCandidates = [];
    let phiBlockedCount = 0;
    let budgetExceeded = false;

    for (const node of runtimeNodes.values()) {
      refreshCircuitForNode(node);
      if (!node.verified) continue;
      if (node.circuitState === 'OPEN') continue;
      if (node.inFlight >= node.maxConcurrency) continue;
      if (requestedModel && node.models.length > 0 && !node.models.includes(requestedModel)) continue;

      if (isPhi && (!node.allowPhi || NON_PHI_HARDWARE_TIERS.has(node.hardwareTier))) {
        phiBlockedCount += 1;
        continue;
      }

      const peakScore = node.ewmaLatencyMs * (1 + node.inFlight);
      if (node.costPer1MTokensUsd === 0) {
        localCandidates.push({ node, score: peakScore });
      } else {
        cloudCandidates.push({ node, score: peakScore + node.costPer1MTokensUsd * 100 });
      }
    }

    localCandidates.sort((a, b) => a.score - b.score || a.node.id.localeCompare(b.node.id));
    cloudCandidates.sort((a, b) => a.score - b.score || a.node.id.localeCompare(b.node.id));

    const ordered = localCandidates.map((c) => c.node);

    if (overflowPolicy === 'BOUNDED_CLOUD_OVERFLOW' && cloudCandidates.length > 0) {
      if (dailyCloudSpendUsd + estimatedCloudCostUsd <= dailyCloudBudgetUsd) {
        ordered.push(...cloudCandidates.map((c) => c.node));
      } else {
        budgetExceeded = true;
      }
    }

    return { ordered, localCount: localCandidates.length, cloudCount: cloudCandidates.length, phiBlockedCount, budgetExceeded };
  }

  function updateVtcCounter(businessId, promptTokens, completionTokens) {
    const key = String(businessId || 'anonymous');
    const existingValues = [...businessVirtualTokens.values()];
    const minActive = existingValues.length > 0 ? Math.min(...existingValues) : 0;
    const current = businessVirtualTokens.has(key)
      ? Math.max(businessVirtualTokens.get(key), minActive)
      : minActive;
    const delta = Math.max(1, promptTokens) + 2 * Math.max(0, completionTokens);
    businessVirtualTokens.set(key, current + delta);
  }

  /**
   * Dispatches a single inference request across the federated pool with automatic failover.
   */
  async function dispatchInference({
    businessId,
    model = '',
    messages = [],
    responseSchema = null,
    phiSensitive = false,
    dataClassification = 'INTERNAL',
    estimatedCloudCostUsd = 0.01,
  } = {}) {
    if (llmDisabled) {
      return { ok: false, allowed: false, reason: 'LLM_DISABLED_KILL_SWITCH', attempts: 0, failovers: [] };
    }
    if (keySafeMode) {
      return { ok: false, allowed: false, reason: 'KEY_SAFE_MODE_ACTIVE', attempts: 0, failovers: [] };
    }

    const bizKey = String(businessId || 'anonymous');
    const currentBizInFlight = businessInFlight.get(bizKey) ?? 0;
    if (currentBizInFlight >= maxInFlightPerBusiness) {
      return { ok: false, allowed: false, reason: 'PER_BUSINESS_CONCURRENCY_CAP', attempts: 0, failovers: [] };
    }

    const isPhi = Boolean(phiSensitive || RESTRICTED_DATA_TIERS.has(dataClassification));
    const { ordered, phiBlockedCount, budgetExceeded } = rankEligibleNodes({
      isPhi,
      requestedModel: model,
      estimatedCloudCostUsd,
    });

    if (ordered.length === 0) {
      if (isPhi && phiBlockedCount > 0) {
        totalPhiBlocks += 1;
        return { ok: false, allowed: false, reason: 'KF_NODE_TRUST_VIOLATION', attempts: 0, failovers: [] };
      }
      if (budgetExceeded) {
        return { ok: false, allowed: false, reason: 'KF_CLOUD_BUDGET_EXCEEDED', attempts: 0, failovers: [] };
      }
      return {
        ok: false,
        allowed: false,
        reason:
          overflowPolicy === 'LOCAL_ONLY_FAIL_CLOSED'
            ? 'NO_ELIGIBLE_LOCAL_NODE_FAIL_CLOSED'
            : 'NO_ELIGIBLE_NODE_AVAILABLE',
        attempts: 0,
        failovers: [],
      };
    }

    businessInFlight.set(bizKey, currentBizInFlight + 1);
    const failovers = [];
    let attempts = 0;

    try {
      for (const node of ordered) {
        // Re-check D-400 budget right before touching any paid cloud node after local failover
        if (node.costPer1MTokensUsd > 0) {
          if (overflowPolicy !== 'BOUNDED_CLOUD_OVERFLOW') continue;
          if (dailyCloudSpendUsd + estimatedCloudCostUsd > dailyCloudBudgetUsd) {
            return {
              ok: false,
              allowed: false,
              reason: 'KF_CLOUD_BUDGET_EXCEEDED',
              attempts,
              failovers,
            };
          }
        }

        const resolvedModel = model || node.models[0] || 'default';
        const payload = buildOutboundPayload({
          node,
          model: resolvedModel,
          messages,
          responseSchema,
          businessId: bizKey,
          kvPartitionSecret,
        });

        node.inFlight += 1;
        attempts += 1;
        let res;
        try {
          res = await boundedHttpJson(
            `${node.baseUrl}/v1/chat/completions`,
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'X-KF-Node-Token': node.authToken,
                Authorization: `Bearer ${node.authToken}`,
              },
              body: JSON.stringify(payload),
            },
            requestTimeoutMs,
          );
        } finally {
          node.inFlight = Math.max(0, node.inFlight - 1);
        }

        if (res.ok && res.status === 200 && res.json?.choices?.[0]?.message) {
          recordNodeSuccess(node, res.elapsedMs);
          const content = String(res.json.choices[0].message.content ?? '');
          const promptTokens = Number(res.json.usage?.prompt_tokens ?? 16);
          const completionTokens = Number(res.json.usage?.completion_tokens ?? 16);
          updateVtcCounter(bizKey, promptTokens, completionTokens);

          if (node.costPer1MTokensUsd === 0) {
            totalLocalSuccess += 1;
          } else {
            totalCloudSuccess += 1;
            dailyCloudSpendUsd = Number((dailyCloudSpendUsd + estimatedCloudCostUsd).toFixed(6));
          }

          let parsedJson = null;
          if (responseSchema) {
            try {
              parsedJson = JSON.parse(content);
            } catch {
              parsedJson = null;
            }
          }

          // Privacy-safe telemetry (arXiv:2610.09981): zero businessId, userId, prompt, or auth token
          const telemetry = {
            nodeTier: node.costPer1MTokensUsd === 0 ? 'ZERO_DOLLAR_LOCAL_OR_PRIVATE' : 'BOUNDED_CLOUD_OVERFLOW',
            engine: node.engine,
            transport: node.transport,
            latencyMs: Number(res.elapsedMs.toFixed(2)),
            attempts,
            failoverCount: failovers.length,
          };

          return {
            ok: true,
            allowed: true,
            nodeId: node.id,
            model: resolvedModel,
            costUsd: node.costPer1MTokensUsd === 0 ? 0 : estimatedCloudCostUsd,
            attempts,
            failovers,
            content,
            parsedJson,
            telemetry,
          };
        }

        // Node failed (laptop sleep / timeout / 5xx): trip circuit & failover to next candidate
        recordNodeFailure(node);
        failovers.push(node.id);
        totalFailovers += 1;
      }

      return {
        ok: false,
        allowed: false,
        reason:
          overflowPolicy === 'LOCAL_ONLY_FAIL_CLOSED'
            ? 'NO_ELIGIBLE_LOCAL_NODE_FAIL_CLOSED'
            : 'ALL_CANDIDATE_NODES_FAILED',
        attempts,
        failovers,
      };
    } finally {
      const remaining = (businessInFlight.get(bizKey) ?? 1) - 1;
      if (remaining <= 0) businessInFlight.delete(bizKey);
      else businessInFlight.set(bizKey, remaining);
    }
  }

  /**
   * Returns a privacy-safe aggregate pool snapshot (no businessId, no prompt text, no auth tokens).
   */
  function getPoolSnapshot() {
    const nodesSnapshot = [...runtimeNodes.values()].map((n) => ({
      id: n.id,
      engine: n.engine,
      hardwareTier: n.hardwareTier,
      transport: n.transport,
      costPer1MTokensUsd: n.costPer1MTokensUsd,
      circuitState: n.circuitState,
      ewmaLatencyMs: n.ewmaLatencyMs,
      inFlight: n.inFlight,
      totalRequests: n.totalRequests,
      totalFailures: n.totalFailures,
      lastHealthOkUtc: n.lastHealthOkUtc,
    }));

    return {
      overflowPolicy,
      dailyCloudBudgetUsd,
      dailyCloudSpendUsd,
      aggregates: {
        totalLocalSuccess,
        totalCloudSuccess,
        totalFailovers,
        totalPhiBlocks,
        activeTenantsCount: businessVirtualTokens.size,
      },
      nodes: nodesSnapshot,
    };
  }

  return {
    registerNode,
    probeAllNodes,
    startHealthPolling,
    stopHealthPolling,
    dispatchInference,
    getPoolSnapshot,
  };
}
