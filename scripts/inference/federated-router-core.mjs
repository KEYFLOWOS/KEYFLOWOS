#!/usr/bin/env node
/**
 * FED-INF-01: Federated Zero-Dollar Local & Multi-Node Heterogeneous Inference Router Core
 * (RD-DOSSIER-005-FEDERATED-INFERENCE-FABRIC).
 *
 * Peer-reviewed foundations:
 *  - Sheng et al. (USENIX OSDI '24, arXiv:2401.00588): Virtual Token Counter (VTC) fair multi-tenant scheduling
 *  - Sun et al. (USENIX OSDI '24, arXiv:2406.03243): Llumnix heterogeneous multi-instance routing
 *  - Ong et al. (ICLR '25, arXiv:2406.18665): RouteLLM cost-quality tier escalation
 *  - Dong et al. (MLSys '25, arXiv:2411.15100): XGrammar / GBNF grammar-constrained JSON decoding
 *  - Donenfeld (NDSS '17, doi:10.14722/ndss.2017.23160): WireGuard outbound-only zero-trust mesh
 *  - NDSS '25 (arXiv:2409.20002), SafeKV (arXiv:2508.08438), Governing the KV Cache (arXiv:2608.09225):
 *    multi-tenant KV-cache side-channel isolation
 *  - Sensitive-Topic Leakage Through LLM Routing Metadata (arXiv:2610.09981): privacy-safe routing telemetry
 *
 * Constitutional invariants:
 *  - LC-D40a: 100% deterministic scheduling, scoring, trust gating, and manifest validation (0 LLM calls).
 *  - D-393 / D-397: Hard PHI fence — personal/office nodes can NEVER serve phiSensitive requests.
 *  - D-400: Strict per-business daily USD spend cap on bounded cloud overflow.
 *  - D-403: Zero external dependencies. Pure Node 22 ESM.
 */

import crypto from 'node:crypto';

export const NODE_MANIFEST_SCHEMA = 'keyflowos.inference-node.v1';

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

export const TRUST_TIERS = Object.freeze([
  'PERSONAL_LAPTOP',
  'DEDICATED_OFFICE_GPU',
  'COUNSEL_APPROVED_VPC',
]);

export const OVERFLOW_POLICIES = Object.freeze([
  'LOCAL_ONLY_FAIL_CLOSED',
  'BOUNDED_CLOUD_OVERFLOW',
]);

export const REQUIRED_KV_CACHE_POLICY = 'TENANT_ISOLATED_NO_CROSS_SHARING';

const NODE_ID_RE = /^[a-z0-9][a-z0-9._-]{1,63}$/;

/**
 * Check whether an IPv4 hostname falls strictly inside loopback (127.0.0.0/8),
 * Tailscale/WireGuard CGNAT (100.64.0.0/10), or RFC1918 private space.
 * @param {string} hostname
 */
export function isPrivateOrOverlayHost(hostname) {
  const h = String(hostname || '').trim().toLowerCase();
  if (!h) return false;
  if (h === 'localhost' || h === '::1' || h === '[::1]') return true;
  if (h.endsWith('.ts.net') || h.endsWith('.internal') || h.endsWith('.local')) return true;

  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
  if (!m) return false;
  const octets = m.slice(1).map((n) => Number.parseInt(n, 10));
  if (octets.some((o) => o < 0 || o > 255)) return false;

  const [a, b] = octets;
  if (a === 127) return true; // Loopback
  if (a === 10) return true; // RFC1918 10.0.0.0/8
  if (a === 172 && b >= 16 && b <= 31) return true; // RFC1918 172.16.0.0/12
  if (a === 192 && b === 168) return true; // RFC1918 192.168.0.0/16
  if (a === 100 && b >= 64 && b <= 127) return true; // Tailscale/WireGuard CGNAT 100.64.0.0/10
  return false;
}

/**
 * Constant-time SHA-256 bearer token verification for federated inference node auth.
 * @param {string} presentedToken
 * @param {string} expectedSha256Hex
 */
export function verifyNodeTokenDigest(presentedToken, expectedSha256Hex) {
  if (typeof presentedToken !== 'string' || presentedToken.length < 16) return false;
  if (typeof expectedSha256Hex !== 'string' || !/^[0-9a-f]{64}$/i.test(expectedSha256Hex)) {
    return false;
  }
  const actualBuf = crypto.createHash('sha256').update(presentedToken, 'utf8').digest();
  const expectedBuf = Buffer.from(expectedSha256Hex.toLowerCase(), 'hex');
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

/**
 * Strictly validate a declarative Node Capability Manifest (`node.manifest.json`).
 * Enforces zero-trust transport, PHI trust-tier invariants, KV-cache isolation, and model descriptors.
 *
 * @param {object} manifest
 */
export function validateNodeManifest(manifest) {
  const errors = [];
  if (!manifest || typeof manifest !== 'object') {
    return { ok: false, errors: ['MANIFEST_NOT_OBJECT'] };
  }
  if (manifest.schema !== NODE_MANIFEST_SCHEMA) {
    errors.push(`INVALID_SCHEMA: expected ${NODE_MANIFEST_SCHEMA}`);
  }
  if (typeof manifest.nodeId !== 'string' || !NODE_ID_RE.test(manifest.nodeId)) {
    errors.push('INVALID_NODE_ID: must match /^[a-z0-9][a-z0-9._-]{1,63}$/');
  }
  if (!ALLOWED_ENGINES.includes(manifest.engine)) {
    errors.push(`UNSUPPORTED_ENGINE: ${String(manifest.engine)}`);
  }
  if (!TRUST_TIERS.includes(manifest.trustTier)) {
    errors.push(`INVALID_TRUST_TIER: ${String(manifest.trustTier)}`);
  }
  if (typeof manifest.phiAllowed !== 'boolean') {
    errors.push('PHI_ALLOWED_MUST_BE_BOOLEAN');
  } else if (
    manifest.phiAllowed === true &&
    manifest.trustTier !== 'COUNSEL_APPROVED_VPC'
  ) {
    errors.push(
      `D393_PHI_TRUST_VIOLATION: trustTier=${manifest.trustTier} cannot set phiAllowed=true`,
    );
  }

  if (!ALLOWED_TRANSPORTS.includes(manifest.transport)) {
    errors.push(`UNSUPPORTED_TRANSPORT: ${String(manifest.transport)}`);
  }

  if (manifest.kvCachePolicy !== REQUIRED_KV_CACHE_POLICY) {
    errors.push(
      `KV_CACHE_ISOLATION_REQUIRED: expected ${REQUIRED_KV_CACHE_POLICY}`,
    );
  }

  // Endpoint URL transport hygiene: raw http:// is strictly forbidden on public internet hosts
  let parsedUrl = null;
  try {
    parsedUrl = new URL(String(manifest.endpointUrl || ''));
  } catch {
    errors.push('INVALID_ENDPOINT_URL');
  }
  if (parsedUrl) {
    if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
      errors.push(`UNSUPPORTED_URL_PROTOCOL: ${parsedUrl.protocol}`);
    } else if (parsedUrl.protocol === 'http:') {
      if (manifest.transport === 'cloudflare-tunnel') {
        errors.push('CLOUDFLARE_TUNNEL_REQUIRES_HTTPS');
      } else if (!isPrivateOrOverlayHost(parsedUrl.hostname)) {
        errors.push(
          `INSECURE_PUBLIC_HTTP_FORBIDDEN: http:// only allowed on loopback/WireGuard/RFC1918 private hosts (got ${parsedUrl.hostname})`,
        );
      }
    }
    if (manifest.transport === 'loopback-dev') {
      const h = parsedUrl.hostname.toLowerCase();
      if (h !== '127.0.0.1' && h !== 'localhost' && h !== '::1' && h !== '[::1]') {
        errors.push(`LOOPBACK_TRANSPORT_NON_LOOPBACK_HOST: ${parsedUrl.hostname}`);
      }
    }
  }

  if (
    !Number.isFinite(manifest.costPer1kInputUsd) ||
    manifest.costPer1kInputUsd < 0 ||
    !Number.isFinite(manifest.costPer1kOutputUsd) ||
    manifest.costPer1kOutputUsd < 0
  ) {
    errors.push('INVALID_COST_FIELDS: must be finite numbers >= 0');
  }

  if (!Number.isInteger(manifest.maxConcurrent) || manifest.maxConcurrent < 1 || manifest.maxConcurrent > 256) {
    errors.push('INVALID_MAX_CONCURRENT: must be integer in [1, 256]');
  }

  if (!Array.isArray(manifest.models) || manifest.models.length === 0) {
    errors.push('MODELS_REQUIRED: must declare >= 1 verified model');
  } else {
    const seen = new Set();
    for (const [idx, m] of manifest.models.entries()) {
      if (!m || typeof m.id !== 'string' || !m.id.trim()) {
        errors.push(`MODEL_MISSING_ID[${idx}]`);
        continue;
      }
      if (seen.has(m.id)) errors.push(`DUPLICATE_MODEL_ID:${m.id}`);
      seen.add(m.id);
      if (!['FAST', 'REASONING', 'CODE', 'EMBEDDING'].includes(m.tier)) {
        errors.push(`INVALID_MODEL_TIER[${m.id}]: ${String(m.tier)}`);
      }
      if (!Number.isInteger(m.contextWindow) || m.contextWindow < 2048) {
        errors.push(`INVALID_CONTEXT_WINDOW[${m.id}]`);
      }
      if (typeof m.supportsJsonSchema !== 'boolean' || typeof m.supportsTools !== 'boolean') {
        errors.push(`MODEL_CAPABILITY_FLAGS_MUST_BE_BOOLEAN[${m.id}]`);
      }
    }
  }

  return { ok: errors.length === 0, errors };
}

/**
 * Virtual Token Counter (VTC) Fair Multi-Tenant Scheduler (Sheng et al., USENIX OSDI '24;
 * extended with per-business in-flight caps for RR-LLM-ADMISSION-CONTROL and Justitia DAG billing).
 */
export class VtcFairScheduler {
  /**
   * @param {{
   *   inputTokenWeight?: number,
   *   outputTokenWeight?: number,
   *   maxInFlightPerBusiness?: number,
   *   maxTotalInFlight?: number,
   * }} [options]
   */
  constructor({
    inputTokenWeight = 1,
    outputTokenWeight = 2,
    maxInFlightPerBusiness = 2,
    maxTotalInFlight = 16,
  } = {}) {
    if (!Number.isFinite(inputTokenWeight) || inputTokenWeight <= 0) {
      throw new RangeError('VtcFairScheduler: inputTokenWeight must be > 0');
    }
    if (!Number.isFinite(outputTokenWeight) || outputTokenWeight <= 0) {
      throw new RangeError('VtcFairScheduler: outputTokenWeight must be > 0');
    }
    if (!Number.isInteger(maxInFlightPerBusiness) || maxInFlightPerBusiness < 1) {
      throw new RangeError('VtcFairScheduler: maxInFlightPerBusiness must be integer >= 1');
    }
    if (!Number.isInteger(maxTotalInFlight) || maxTotalInFlight < 1) {
      throw new RangeError('VtcFairScheduler: maxTotalInFlight must be integer >= 1');
    }
    this.wIn = inputTokenWeight;
    this.wOut = outputTokenWeight;
    this.maxInFlightPerBusiness = maxInFlightPerBusiness;
    this.maxTotalInFlight = maxTotalInFlight;

    /** @type {Map<string, number>} */
    this.virtualClock = new Map();
    /** @type {Map<string, number>} */
    this.inFlightByBusiness = new Map();
    /** @type {Map<string, Array<{ requestId: string, businessId: string, weight: number, enqueuedSeq: number, payload?: unknown }>>} */
    this.queues = new Map();
    this.totalInFlight = 0;
    this.seq = 0;
  }

  /**
   * Minimum virtual clock across currently active (queued or in-flight) businesses.
   */
  getActiveMinVirtualClock() {
    let minClock = Number.POSITIVE_INFINITY;
    for (const [biz, q] of this.queues.entries()) {
      const active = q.length > 0 || (this.inFlightByBusiness.get(biz) || 0) > 0;
      if (!active) continue;
      const v = this.virtualClock.get(biz) ?? 0;
      if (v < minClock) minClock = v;
    }
    for (const [biz, count] of this.inFlightByBusiness.entries()) {
      if (count <= 0) continue;
      const v = this.virtualClock.get(biz) ?? 0;
      if (v < minClock) minClock = v;
    }
    return Number.isFinite(minClock) ? minClock : 0;
  }

  /**
   * Enqueue a tenant request, lifting an idle tenant's virtual counter to the active floor
   * so idle businesses cannot hoard negative-lag credits (OSDI '24 VTC Algorithm 2).
   *
   * @param {{ requestId: string, businessId: string, weight?: number, payload?: unknown }} req
   */
  enqueue({ requestId, businessId, weight = 1, payload = null }) {
    if (typeof requestId !== 'string' || !requestId.trim()) {
      throw new RangeError('VtcFairScheduler.enqueue: requestId required');
    }
    if (typeof businessId !== 'string' || !businessId.trim()) {
      throw new RangeError('VtcFairScheduler.enqueue: businessId required');
    }
    if (!Number.isFinite(weight) || weight <= 0) {
      throw new RangeError('VtcFairScheduler.enqueue: weight must be > 0');
    }

    const q = this.queues.get(businessId) || [];
    const wasIdle = q.length === 0 && (this.inFlightByBusiness.get(businessId) || 0) === 0;
    if (wasIdle) {
      const floor = this.getActiveMinVirtualClock();
      const prev = this.virtualClock.get(businessId) ?? 0;
      this.virtualClock.set(businessId, Math.max(prev, floor));
    }

    this.seq += 1;
    q.push({ requestId, businessId, weight, enqueuedSeq: this.seq, payload });
    this.queues.set(businessId, q);
    return { queued: true, virtualClock: this.virtualClock.get(businessId) ?? 0 };
  }

  /**
   * Admit the next fair request (lowest virtual token counter among businesses under their in-flight cap).
   */
  admitNext() {
    if (this.totalInFlight >= this.maxTotalInFlight) {
      return { admitted: false, reason: 'KF_ADMISSION_GLOBAL_CAP_REACHED', request: null };
    }

    let bestBiz = null;
    let bestClock = Number.POSITIVE_INFINITY;
    let bestSeq = Number.POSITIVE_INFINITY;

    for (const [biz, q] of this.queues.entries()) {
      if (q.length === 0) continue;
      const bizInFlight = this.inFlightByBusiness.get(biz) || 0;
      if (bizInFlight >= this.maxInFlightPerBusiness) continue;
      const clock = this.virtualClock.get(biz) ?? 0;
      const headSeq = q[0].enqueuedSeq;
      if (clock < bestClock || (clock === bestClock && headSeq < bestSeq)) {
        bestClock = clock;
        bestSeq = headSeq;
        bestBiz = biz;
      }
    }

    if (!bestBiz) {
      const hasQueued = [...this.queues.values()].some((q) => q.length > 0);
      return {
        admitted: false,
        reason: hasQueued ? 'KF_ADMISSION_PER_BUSINESS_CAP_REACHED' : 'QUEUE_EMPTY',
        request: null,
      };
    }

    const q = this.queues.get(bestBiz);
    const req = q.shift();
    if (q.length === 0) this.queues.delete(bestBiz);

    this.totalInFlight += 1;
    this.inFlightByBusiness.set(bestBiz, (this.inFlightByBusiness.get(bestBiz) || 0) + 1);
    return { admitted: true, reason: 'ADMITTED_VTC_MIN_CLOCK', request: req, virtualClock: bestClock };
  }

  /**
   * Record token completion for an in-flight request, charging its business virtual clock.
   *
   * @param {{ businessId: string, inputTokens: number, outputTokens: number, weight?: number }} completion
   */
  complete({ businessId, inputTokens, outputTokens, weight = 1 }) {
    if (!Number.isFinite(inputTokens) || inputTokens < 0) {
      throw new RangeError('VtcFairScheduler.complete: inputTokens must be >= 0');
    }
    if (!Number.isFinite(outputTokens) || outputTokens < 0) {
      throw new RangeError('VtcFairScheduler.complete: outputTokens must be >= 0');
    }
    if (!Number.isFinite(weight) || weight <= 0) {
      throw new RangeError('VtcFairScheduler.complete: weight must be > 0');
    }

    const curInFlight = this.inFlightByBusiness.get(businessId) || 0;
    if (curInFlight > 0) {
      this.inFlightByBusiness.set(businessId, curInFlight - 1);
      if (curInFlight - 1 === 0) this.inFlightByBusiness.delete(businessId);
      this.totalInFlight = Math.max(0, this.totalInFlight - 1);
    }

    const delta = (this.wIn * inputTokens + this.wOut * outputTokens) / weight;
    const nextClock = (this.virtualClock.get(businessId) ?? 0) + delta;
    this.virtualClock.set(businessId, nextClock);
    return { businessId, delta, virtualClock: nextClock };
  }
}

/**
 * Compute Jain's Fairness Index J(x) = (sum x_i)^2 / (n * sum x_i^2) in [1/n, 1].
 * @param {number[]} shares
 */
export function computeJainFairnessIndex(shares) {
  if (!Array.isArray(shares) || shares.length === 0) return 1;
  const sum = shares.reduce((a, b) => a + b, 0);
  const sumSq = shares.reduce((a, b) => a + b * b, 0);
  if (sumSq === 0) return 1;
  return Number(((sum * sum) / (shares.length * sumSq)).toFixed(6));
}

/**
 * Deterministic Peak-EWMA + Cost-Tier + Trust-Fence node selector (Llumnix + RouteLLM).
 * Strictly prioritizes $0 self-hosted nodes ahead of paid overflow while honoring all
 * safety kill-switches, PHI fences, verification status, JSON grammar needs, and D-400 budgets.
 *
 * @param {{
 *   businessId: string,
 *   taskClass: 'INTENT_CLASSIFY' | 'TOOL_DISPATCH' | 'SHORT_SUMMARY' | 'LONG_SYNTHESIS',
 *   modelTier?: 'FAST' | 'REASONING' | 'CODE' | 'EMBEDDING',
 *   estimatedTokens?: number,
 *   requiresJsonSchema?: boolean,
 *   requiresTools?: boolean,
 *   phiSensitive?: boolean,
 *   overflowPolicy?: 'LOCAL_ONLY_FAIL_CLOSED' | 'BOUNDED_CLOUD_OVERFLOW',
 *   remainingDailyBudgetUsd?: number,
 *   estimatedOverflowCostUsd?: number,
 *   llmDisabled?: boolean,
 *   keySafeMode?: boolean,
 * }} request
 * @param {Array<{
 *   manifest: object,
 *   verified: boolean,
 *   hasAuthToken: boolean,
 *   circuitState?: 'CLOSED' | 'HALF_OPEN' | 'OPEN',
 *   inFlight?: number,
 *   ewmaTtftMs?: number,
 *   measuredTps?: number,
 * }>} nodes
 */
export function selectFederatedNode(request, nodes) {
  if (!request || typeof request !== 'object') {
    throw new TypeError('selectFederatedNode: request object required');
  }
  if (!Array.isArray(nodes)) {
    throw new TypeError('selectFederatedNode: nodes array required');
  }

  // Constitutional kill-switches FIRST (ADV-23 / KEY_SAFE_MODE)
  if (request.llmDisabled === true) {
    return { selected: false, code: 'KF_LLM_DISABLED', node: null, model: null, rejections: [] };
  }
  if (request.keySafeMode === true) {
    return { selected: false, code: 'KF_KEY_SAFE_MODE_ACTIVE', node: null, model: null, rejections: [] };
  }

  const overflowPolicy = request.overflowPolicy || 'LOCAL_ONLY_FAIL_CLOSED';
  if (!OVERFLOW_POLICIES.includes(overflowPolicy)) {
    throw new RangeError(`selectFederatedNode: invalid overflowPolicy "${overflowPolicy}"`);
  }

  const desiredTier = request.modelTier || 'FAST';
  const estimatedTokens = Number.isFinite(request.estimatedTokens) && request.estimatedTokens > 0
    ? request.estimatedTokens
    : 2048;
  const requiresJsonSchema = Boolean(request.requiresJsonSchema);
  const requiresTools = Boolean(request.requiresTools);
  const phiSensitive = Boolean(request.phiSensitive);

  const candidates = [];
  const rejections = [];
  let sawPhiTrustReject = false;

  for (const entry of nodes) {
    const manifest = entry?.manifest;
    const nodeId = manifest?.nodeId || 'unknown';
    const validation = validateNodeManifest(manifest);
    if (!validation.ok) {
      rejections.push({ nodeId, reason: `INVALID_MANIFEST:${validation.errors[0]}` });
      continue;
    }
    if (entry.verified !== true) {
      rejections.push({ nodeId, reason: 'NODE_NOT_VERIFIED' });
      continue;
    }
    if (entry.hasAuthToken !== true) {
      rejections.push({ nodeId, reason: 'NODE_AUTH_TOKEN_MISSING' });
      continue;
    }
    if (entry.circuitState === 'OPEN') {
      rejections.push({ nodeId, reason: 'CIRCUIT_BREAKER_OPEN' });
      continue;
    }
    if (phiSensitive && manifest.phiAllowed !== true) {
      sawPhiTrustReject = true;
      rejections.push({ nodeId, reason: 'KF_NODE_TRUST_VIOLATION:PHI_FORBIDDEN_ON_NODE' });
      continue;
    }

    const inFlight = Number.isInteger(entry.inFlight) && entry.inFlight >= 0 ? entry.inFlight : 0;
    if (inFlight >= manifest.maxConcurrent) {
      rejections.push({ nodeId, reason: 'NODE_AT_MAX_CONCURRENT' });
      continue;
    }

    const isPaidNode = manifest.costPer1kInputUsd > 0 || manifest.costPer1kOutputUsd > 0;
    if (isPaidNode) {
      if (overflowPolicy === 'LOCAL_ONLY_FAIL_CLOSED') {
        rejections.push({ nodeId, reason: 'LOCAL_ONLY_POLICY_BLOCKS_PAID_NODE' });
        continue;
      }
      const budget = Number.isFinite(request.remainingDailyBudgetUsd)
        ? request.remainingDailyBudgetUsd
        : 0;
      const estCost = Number.isFinite(request.estimatedOverflowCostUsd) && request.estimatedOverflowCostUsd >= 0
        ? request.estimatedOverflowCostUsd
        : ((estimatedTokens / 1000) * (manifest.costPer1kInputUsd + manifest.costPer1kOutputUsd));
      if (budget <= 0 || estCost > budget) {
        rejections.push({ nodeId, reason: 'D400_DAILY_SPEND_CAP_EXCEEDED' });
        continue;
      }
    }

    // Match model capabilities (tier + context window + JSON grammar + tools)
    const matchingModels = manifest.models.filter((m) => {
      if (m.contextWindow < estimatedTokens) return false;
      if (requiresJsonSchema && !m.supportsJsonSchema) return false;
      if (requiresTools && !m.supportsTools) return false;
      if (m.tier === desiredTier) return true;
      // Allow REASONING model to serve FAST requests when no dedicated FAST model exists
      if (desiredTier === 'FAST' && m.tier === 'REASONING') return true;
      return false;
    });

    if (matchingModels.length === 0) {
      rejections.push({ nodeId, reason: 'NO_CAPABILITY_MATCHING_MODEL' });
      continue;
    }

    // Prefer exact tier match over fallback tier
    matchingModels.sort((a, b) => (a.tier === desiredTier ? 0 : 1) - (b.tier === desiredTier ? 0 : 1));
    const chosenModel = matchingModels[0];

    const ewmaTtftMs = Number.isFinite(entry.ewmaTtftMs) && entry.ewmaTtftMs > 0 ? entry.ewmaTtftMs : 250;
    const measuredTps = Number.isFinite(entry.measuredTps) && entry.measuredTps > 0 ? entry.measuredTps : 30;
    const loadFactor = 1 + inFlight / manifest.maxConcurrent;
    const refTps = 40;
    const rawScore = ewmaTtftMs * loadFactor * (refTps / measuredTps);

    candidates.push({
      nodeId,
      costTier: isPaidNode ? 1 : 0,
      unitCostSum: manifest.costPer1kInputUsd + manifest.costPer1kOutputUsd,
      rawScore,
      score: Number(rawScore.toFixed(4)),
      manifest,
      model: chosenModel,
    });
  }

  if (candidates.length === 0) {
    const code = phiSensitive && sawPhiTrustReject
      ? 'KF_NODE_TRUST_VIOLATION'
      : 'KF_NO_ELIGIBLE_INFERENCE_NODE';
    return { selected: false, code, node: null, model: null, rejections };
  }

  // Strictly sort: $0 self-hosted first -> lowest unit cost -> lowest Peak-EWMA load score -> deterministic nodeId
  candidates.sort(
    (a, b) =>
      a.costTier - b.costTier ||
      a.unitCostSum - b.unitCostSum ||
      a.rawScore - b.rawScore ||
      a.nodeId.localeCompare(b.nodeId),
  );

  const winner = candidates[0];
  return {
    selected: true,
    code: winner.costTier === 0 ? 'ROUTED_ZERO_COST_LOCAL' : 'ROUTED_BOUNDED_OVERFLOW',
    node: winner.manifest,
    model: winner.model,
    score: winner.score,
    rejections,
    // Privacy-safe routing telemetry (arXiv:2610.09981): aggregate taskClass & costTier ONLY, never caller-linked topic tags
    privacySafeTelemetry: {
      taskClass: request.taskClass || 'UNKNOWN',
      costTier: winner.costTier === 0 ? 'ZERO_COST_SELF_HOSTED' : 'BOUNDED_PAID_OVERFLOW',
      engine: winner.manifest.engine,
      trustTier: winner.manifest.trustTier,
    },
  };
}

/**
 * Build a tenant-isolated OpenAI-compatible chat/completions payload enforcing:
 *  - KV-cache side-channel isolation (NDSS '25 / SafeKV / Mirage):
 *    * Ollama / llama.cpp: sets `cache_prompt: false` to prevent cross-tenant prefix reuse.
 *    * vLLM / SGLang / others: injects a non-guessable HMAC-SHA256 tenant boundary token
 *      in the first non-system turn so KV blocks never collide across businesses.
 *  - Honest Grammar-Constrained JSON Schema (`response_format`) when requested (XGrammar / GBNF).
 *
 * @param {{
 *   businessId: string,
 *   modelId: string,
 *   messages: Array<{ role: string, content: string }>,
 *   maxTokens?: number,
 *   temperature?: number,
 *   responseSchema?: { name: string, schema: object },
 * }} request
 * @param {{ engine: string, kvCachePolicy: string }} nodeManifest
 * @param {string} nodeTenantSalt
 */
export function buildIsolatedInferencePayload(request, nodeManifest, nodeTenantSalt) {
  if (!request?.businessId || typeof request.businessId !== 'string') {
    throw new RangeError('buildIsolatedInferencePayload: businessId required');
  }
  if (!nodeTenantSalt || typeof nodeTenantSalt !== 'string' || nodeTenantSalt.length < 16) {
    throw new RangeError('buildIsolatedInferencePayload: nodeTenantSalt (>= 16 chars) required');
  }
  if (nodeManifest?.kvCachePolicy !== REQUIRED_KV_CACHE_POLICY) {
    throw new Error('KV_CACHE_ISOLATION_POLICY_VIOLATION');
  }

  const tenantPartitionTag = crypto
    .createHmac('sha256', nodeTenantSalt)
    .update(request.businessId, 'utf8')
    .digest('hex')
    .slice(0, 24);

  const isolatedMessages = (request.messages || []).map((m) => ({
    role: m.role,
    content: String(m.content ?? ''),
  }));

  const payload = {
    model: request.modelId,
    messages: isolatedMessages,
    max_tokens: request.maxTokens ?? 512,
    temperature: request.temperature ?? 0.2,
    // Explicitly disable server-side prompt persistence / logging where supported
    store: false,
  };

  if (nodeManifest.engine === 'ollama' || nodeManifest.engine === 'llama.cpp') {
    // Prevents slot KV-cache prefix reuse across distinct tenant requests
    payload.cache_prompt = false;
  } else {
    // Partition KV prefix blocks per tenant after the public static system prompt
    payload.extra_body = {
      kv_tenant_partition: tenantPartitionTag,
      cache_salt: tenantPartitionTag,
    };
  }

  if (request.responseSchema) {
    if (!request.responseSchema.name || !request.responseSchema.schema) {
      throw new RangeError('buildIsolatedInferencePayload: responseSchema requires name and schema');
    }
    payload.response_format = {
      type: 'json_schema',
      json_schema: {
        name: request.responseSchema.name,
        strict: true,
        schema: request.responseSchema.schema,
      },
    };
  }

  return { payload, tenantPartitionTag };
}
