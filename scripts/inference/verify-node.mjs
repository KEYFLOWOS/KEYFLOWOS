#!/usr/bin/env node
/**
 * KEYFLOWOS FED-INF-02: 5-Check Fail-Closed Inference Node Admission Probe & TPS Benchmarker
 *
 * Pure Node 22 ESM, zero external dependencies (D-403).
 * Verifies any candidate local, desktop GPU, Apple Silicon cluster, or independent
 * OpenAI-compatible inference node before it may be marked `verified: true` in the
 * KEYFLOWOS federated pool:
 *   Check 1 (AUTH_ENFORCED_401):        Unauthenticated /v1/models & /v1/chat/completions MUST return 401/403.
 *   Check 2 (ADMIN_ROUTES_BLOCKED):     Authenticated /api/delete & /api/pull MUST return 403/404/405.
 *   Check 3 (MODEL_AVAILABLE):          Authenticated /v1/models returns 200 and exposes requested model.
 *   Check 4 (JSON_SCHEMA_KV_ISOLATION): Strict JSON-Schema tool call with cache_prompt=false & store=false
 *                                       returns valid typed JSON and zero cross-tenant shared-cache headers.
 *   Check 5 (LATENCY_TPS_BENCHMARK):    Measures TTFT (ms) and completion tokens/sec against admission floors.
 */

import { pathToFileURL } from 'node:url';

const DEFAULT_TIMEOUT_MS = 15_000;
const DEFAULT_MIN_TPS = 5;
const DEFAULT_MAX_TTFT_MS = 8_000;

const PROBE_RESPONSE_SCHEMA = Object.freeze({
  type: 'object',
  additionalProperties: false,
  required: ['action', 'confidence', 'deterministic_ok'],
  properties: {
    action: { type: 'string', enum: ['probe_ack'] },
    confidence: { type: 'number', minimum: 0, maximum: 1 },
    deterministic_ok: { type: 'boolean' },
  },
});

/**
 * Performs a bounded HTTP fetch with AbortController timeout.
 */
async function boundedFetch(url, options, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const startedAt = performance.now();
  try {
    const response = await fetch(url, { ...options, signal: controller.signal });
    const elapsedMs = performance.now() - startedAt;
    const text = await response.text();
    return { ok: true, status: response.status, headers: response.headers, text, elapsedMs };
  } catch (error) {
    return {
      ok: false,
      status: 0,
      headers: new Headers(),
      text: '',
      elapsedMs: performance.now() - startedAt,
      error: error instanceof Error ? error.message : String(error),
    };
  } finally {
    clearTimeout(timer);
  }
}

function normalizeBaseUrl(endpointUrl) {
  if (typeof endpointUrl !== 'string' || !endpointUrl.trim()) {
    throw new Error('endpointUrl is required');
  }
  const parsed = new URL(endpointUrl.trim());
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error(`Unsupported endpoint protocol: ${parsed.protocol}`);
  }
  return parsed.toString().replace(/\/+$/, '');
}

function safeJsonParse(raw) {
  try {
    return { ok: true, value: JSON.parse(raw) };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

/**
 * Validates the strict JSON-Schema probe payload returned by the candidate model.
 */
function validateProbeJson(content) {
  const parsed = safeJsonParse(typeof content === 'string' ? content.trim() : '');
  if (!parsed.ok || !parsed.value || typeof parsed.value !== 'object' || Array.isArray(parsed.value)) {
    return { ok: false, reason: 'RESPONSE_NOT_JSON_OBJECT' };
  }
  const obj = parsed.value;
  const keys = Object.keys(obj);
  const allowedKeys = new Set(['action', 'confidence', 'deterministic_ok']);
  for (const key of keys) {
    if (!allowedKeys.has(key)) {
      return { ok: false, reason: `UNEXPECTED_KEY:${key}` };
    }
  }
  if (obj.action !== 'probe_ack') {
    return { ok: false, reason: `INVALID_ACTION:${String(obj.action)}` };
  }
  if (typeof obj.confidence !== 'number' || !Number.isFinite(obj.confidence) || obj.confidence < 0 || obj.confidence > 1) {
    return { ok: false, reason: 'INVALID_CONFIDENCE_RANGE' };
  }
  if (typeof obj.deterministic_ok !== 'boolean') {
    return { ok: false, reason: 'INVALID_DETERMINISTIC_OK_TYPE' };
  }
  return { ok: true, parsed: obj };
}

/**
 * Runs the full 5-check deterministic admission probe against a candidate inference node.
 */
export async function verifyInferenceNode({
  endpointUrl,
  authToken,
  model = '',
  timeoutMs = DEFAULT_TIMEOUT_MS,
  minTps = DEFAULT_MIN_TPS,
  maxTtftMs = DEFAULT_MAX_TTFT_MS,
} = {}) {
  const baseUrl = normalizeBaseUrl(endpointUrl);
  if (typeof authToken !== 'string' || authToken.trim().length < 16) {
    return {
      status: 'REJECTED',
      passedChecks: 0,
      failedChecks: ['AUTH_TOKEN_FORMAT'],
      checks: {
        AUTH_TOKEN_FORMAT: { passed: false, reason: 'AUTH_TOKEN_TOO_SHORT_MIN_16_CHARS' },
      },
      metrics: { ttftMs: null, tokensPerSecond: null, model: model || null },
      verifiedAtUtc: new Date().toISOString(),
    };
  }

  const authHeaders = {
    'X-KF-Node-Token': authToken,
    Authorization: `Bearer ${authToken}`,
    'Content-Type': 'application/json',
  };

  const checks = {};

  // Check 1: Unauthenticated requests MUST fail closed with 401 or 403
  const unauthModels = await boundedFetch(`${baseUrl}/v1/models`, { method: 'GET' }, timeoutMs);
  const unauthChat = await boundedFetch(
    `${baseUrl}/v1/chat/completions`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: model || 'probe',
        store: false,
        cache_prompt: false,
        messages: [{ role: 'user', content: 'ping' }],
      }),
    },
    timeoutMs,
  );
  const authModelsBlocked = unauthModels.ok && (unauthModels.status === 401 || unauthModels.status === 403);
  const authChatBlocked = unauthChat.ok && (unauthChat.status === 401 || unauthChat.status === 403);
  checks.AUTH_ENFORCED_401 = {
    passed: authModelsBlocked && authChatBlocked,
    unauthModelsStatus: unauthModels.status,
    unauthChatStatus: unauthChat.status,
    reason: authModelsBlocked && authChatBlocked ? 'OK' : 'UNAUTHENTICATED_EXPOSURE_OR_UNREACHABLE',
  };

  // Check 2: Engine admin mutation routes MUST be blocked (403/404/405) even WITH auth headers
  const adminDelete = await boundedFetch(
    `${baseUrl}/api/delete`,
    {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ name: 'nonexistent-probe-model' }),
    },
    timeoutMs,
  );
  const adminPull = await boundedFetch(
    `${baseUrl}/api/pull`,
    {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ name: 'nonexistent-probe-model' }),
    },
    timeoutMs,
  );
  const blockedStatuses = new Set([403, 404, 405]);
  const deleteBlocked = adminDelete.ok && blockedStatuses.has(adminDelete.status);
  const pullBlocked = adminPull.ok && blockedStatuses.has(adminPull.status);
  checks.ADMIN_ROUTES_BLOCKED = {
    passed: deleteBlocked && pullBlocked,
    deleteStatus: adminDelete.status,
    pullStatus: adminPull.status,
    reason: deleteBlocked && pullBlocked ? 'OK' : 'ADMIN_MUTATION_ROUTE_EXPOSED',
  };

  // Check 3: Authenticated model discovery
  const modelsRes = await boundedFetch(`${baseUrl}/v1/models`, { method: 'GET', headers: authHeaders }, timeoutMs);
  let advertisedModels = [];
  let resolvedModel = model;
  if (modelsRes.ok && modelsRes.status === 200) {
    const parsedModels = safeJsonParse(modelsRes.text);
    if (parsedModels.ok && Array.isArray(parsedModels.value?.data)) {
      advertisedModels = parsedModels.value.data
        .map((entry) => (typeof entry?.id === 'string' ? entry.id : ''))
        .filter(Boolean);
    }
  }
  const modelFound = resolvedModel
    ? advertisedModels.includes(resolvedModel)
    : advertisedModels.length > 0;
  if (!resolvedModel && advertisedModels.length > 0) {
    resolvedModel = advertisedModels[0];
  }
  checks.MODEL_AVAILABLE = {
    passed: modelsRes.ok && modelsRes.status === 200 && modelFound,
    status: modelsRes.status,
    requestedModel: model || null,
    resolvedModel: resolvedModel || null,
    advertisedCount: advertisedModels.length,
    reason: modelsRes.ok && modelsRes.status === 200 && modelFound ? 'OK' : 'REQUESTED_MODEL_NOT_ADVERTISED',
  };

  // Check 4 + Check 5: Strict JSON-Schema tool call + KV-cache isolation + Latency/TPS benchmark
  const canaryToken = 'KF_TENANT_CANARY_DO_NOT_CACHE';
  const chatPayload = {
    model: resolvedModel || 'probe-model',
    temperature: 0,
    max_tokens: 64,
    store: false,
    cache_prompt: false,
    response_format: {
      type: 'json_schema',
      json_schema: {
        name: 'kf_probe_tool',
        strict: true,
        schema: PROBE_RESPONSE_SCHEMA,
      },
    },
    messages: [
      {
        role: 'system',
        content: 'Respond ONLY with valid JSON matching schema {"action":"probe_ack","confidence":number,"deterministic_ok":boolean}.',
      },
      {
        role: 'user',
        content: `Admission probe (${canaryToken}): acknowledge deterministic readiness.`,
      },
    ],
  };

  const chatRes = await boundedFetch(
    `${baseUrl}/v1/chat/completions`,
    {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify(chatPayload),
    },
    timeoutMs,
  );

  let ttftMs = null;
  let tokensPerSecond = null;
  let schemaValid = false;
  let schemaReason = 'CHAT_REQUEST_FAILED';

  if (chatRes.ok && chatRes.status === 200) {
    const sharedCacheLeak =
      String(chatRes.headers.get('x-kf-cache-shared') ?? '').toLowerCase() === 'true' ||
      String(chatRes.headers.get('x-kv-cache-shared') ?? '').toLowerCase() === 'true';

    const parsedBody = safeJsonParse(chatRes.text);
    const content = parsedBody.ok ? parsedBody.value?.choices?.[0]?.message?.content : null;
    const rawContentText = typeof content === 'string' ? content : '';
    const leaksCanary = rawContentText.includes(canaryToken);

    if (sharedCacheLeak) {
      schemaValid = false;
      schemaReason = 'CROSS_TENANT_KV_CACHE_SHARED_HEADER_DETECTED';
    } else if (leaksCanary) {
      schemaValid = false;
      schemaReason = 'PROMPT_CANARY_LEAKED_IN_STRUCTURED_OUTPUT';
    } else {
      const schemaCheck = validateProbeJson(rawContentText);
      schemaValid = schemaCheck.ok;
      schemaReason = schemaCheck.ok ? 'OK' : schemaCheck.reason;
    }

    ttftMs = Number(chatRes.elapsedMs.toFixed(2));
    const completionTokens = Number(parsedBody.ok ? parsedBody.value?.usage?.completion_tokens : 0);
    const effectiveTokens = Number.isFinite(completionTokens) && completionTokens > 0
      ? completionTokens
      : Math.max(1, Math.ceil(rawContentText.length / 4));
    const elapsedSec = Math.max(chatRes.elapsedMs / 1000, 0.001);
    tokensPerSecond = Number((effectiveTokens / elapsedSec).toFixed(2));
  } else {
    schemaReason = `HTTP_${chatRes.status}_${chatRes.error || 'ERROR'}`;
  }

  checks.JSON_SCHEMA_KV_ISOLATION = {
    passed: schemaValid,
    status: chatRes.status,
    reason: schemaReason,
  };

  const latencyOk =
    schemaValid &&
    ttftMs !== null &&
    tokensPerSecond !== null &&
    ttftMs <= maxTtftMs &&
    tokensPerSecond >= minTps;

  checks.LATENCY_TPS_BENCHMARK = {
    passed: latencyOk,
    ttftMs,
    maxTtftMs,
    tokensPerSecond,
    minTps,
    reason: latencyOk ? 'OK' : 'BELOW_ADMISSION_TPS_OR_LATENCY_FLOOR',
  };

  const checkEntries = Object.entries(checks);
  const failedChecks = checkEntries.filter(([, result]) => !result.passed).map(([name]) => name);
  const passedChecks = checkEntries.length - failedChecks.length;

  return {
    status: failedChecks.length === 0 ? 'VERIFIED_READY' : 'REJECTED',
    passedChecks,
    failedChecks,
    checks,
    metrics: {
      ttftMs,
      tokensPerSecond,
      model: resolvedModel || null,
    },
    verifiedAtUtc: new Date().toISOString(),
  };
}

function parseCliArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const key = argv[i];
    if (key.startsWith('--') && i + 1 < argv.length) {
      args[key.slice(2)] = argv[i + 1];
      i += 1;
    }
  }
  return args;
}

const isDirectExecution =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectExecution) {
  const args = parseCliArgs(process.argv.slice(2));
  const endpointUrl = args.url || process.env.KF_NODE_URL || '';
  const authToken = args.token || process.env.KF_NODE_AUTH_TOKEN || '';
  const model = args.model || process.env.KF_NODE_MODEL || '';
  const minTps = args['min-tps'] ? Number(args['min-tps']) : DEFAULT_MIN_TPS;
  const maxTtftMs = args['max-ttft-ms'] ? Number(args['max-ttft-ms']) : DEFAULT_MAX_TTFT_MS;

  if (!endpointUrl || !authToken) {
    console.error(
      'Usage: node scripts/inference/verify-node.mjs --url <https://node:8443> --token <secret> [--model <id>] [--min-tps 5] [--max-ttft-ms 8000]',
    );
    process.exit(2);
  }

  verifyInferenceNode({ endpointUrl, authToken, model, minTps, maxTtftMs })
    .then((report) => {
      console.log(JSON.stringify(report, null, 2));
      process.exit(report.status === 'VERIFIED_READY' ? 0 : 1);
    })
    .catch((err) => {
      console.error(JSON.stringify({ status: 'REJECTED', error: err instanceof Error ? err.message : String(err) }));
      process.exit(1);
    });
}
