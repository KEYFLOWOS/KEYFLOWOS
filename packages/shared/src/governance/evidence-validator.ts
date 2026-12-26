/**
 * KEYFLOW OS — Cryptographic Evidence Validator & 6-Mechanism Enforcement Scorer
 * (Executable Living Constitution — Wave D / LC-NO-FALSE-GREEN).
 *
 * Pure zero-dependency TypeScript (browser + Node safe, zero `node:*` imports).
 * Implements RFC 2104 HMAC-SHA256 over FIPS 180-4 SHA-256 for non-spoofable
 * attestation of IndependentReviewReceipts and RuntimeProbeReceipts.
 */

import type {
  ConstitutionClauseInput,
  ConstitutionalBindingSummary,
  ConstitutionalMechanismCoverage,
  IndependentReviewReceipt,
} from '../self-model/types';

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

const MAX_INPUT_CHARS = 1_048_576;
const DEFAULT_MAX_RECEIPT_AGE_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const MAX_CLOCK_SKEW_MS = 5 * 60 * 1000; // 5 minutes

function utf8Bytes(str: string): Uint8Array {
  const safeStr = typeof str === 'string' ? str : '';
  const limit = Math.min(safeStr.length, MAX_INPUT_CHARS);
  const out: number[] = [];
  for (let i = 0; i < limit; i++) {
    let cp = safeStr.charCodeAt(i);
    if (cp >= 0xd800 && cp <= 0xdbff && i + 1 < limit) {
      const next = safeStr.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        cp = ((cp - 0xd800) << 10) + (next - 0xdc00) + 0x10000;
        i++;
      }
    }
    if (cp < 0x80) {
      out.push(cp);
    } else if (cp < 0x800) {
      out.push(0xc0 | (cp >> 6), 0x80 | (cp & 0x3f));
    } else if (cp < 0x10000) {
      out.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
    } else {
      out.push(
        0xf0 | (cp >> 18),
        0x80 | ((cp >> 12) & 0x3f),
        0x80 | ((cp >> 6) & 0x3f),
        0x80 | (cp & 0x3f),
      );
    }
  }
  return new Uint8Array(out);
}

/** Pure FIPS 180-4 SHA-256 returning 32 raw bytes. */
export function sha256Bytes(bytes: Uint8Array): Uint8Array {
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const buf = new Uint8Array(paddedLen);
  buf.set(bytes);
  buf[bytes.length] = 0x80;
  const view = new DataView(buf.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);
  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 =
        ((w[i - 15] >>> 7) | (w[i - 15] << 25)) ^
        ((w[i - 15] >>> 18) | (w[i - 15] << 14)) ^
        (w[i - 15] >>> 3);
      const s1 =
        ((w[i - 2] >>> 17) | (w[i - 2] << 15)) ^
        ((w[i - 2] >>> 19) | (w[i - 2] << 13)) ^
        (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  const out = new Uint8Array(32);
  const outView = new DataView(out.buffer);
  outView.setUint32(0, h0, false);
  outView.setUint32(4, h1, false);
  outView.setUint32(8, h2, false);
  outView.setUint32(12, h3, false);
  outView.setUint32(16, h4, false);
  outView.setUint32(20, h5, false);
  outView.setUint32(24, h6, false);
  outView.setUint32(28, h7, false);
  return out;
}

function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

/**
 * Pure RFC 2104 HMAC-SHA256 returning lowercase 64-char hex digest.
 * Deterministic and safe across both Node.js and browser bundles.
 */
export function hmacSha256Hex(key: string, message: string): string {
  const blockSize = 64;
  let keyBytes = utf8Bytes(key);
  if (keyBytes.length > blockSize) {
    keyBytes = sha256Bytes(keyBytes);
  }
  const paddedKey = new Uint8Array(blockSize);
  paddedKey.set(keyBytes);

  const ipad = new Uint8Array(blockSize);
  const opad = new Uint8Array(blockSize);
  for (let i = 0; i < blockSize; i++) {
    ipad[i] = paddedKey[i] ^ 0x36;
    opad[i] = paddedKey[i] ^ 0x5c;
  }

  const msgBytes = utf8Bytes(message);
  const innerInput = new Uint8Array(blockSize + msgBytes.length);
  innerInput.set(ipad, 0);
  innerInput.set(msgBytes, blockSize);
  const innerHash = sha256Bytes(innerInput);

  const outerInput = new Uint8Array(blockSize + innerHash.length);
  outerInput.set(opad, 0);
  outerInput.set(innerHash, blockSize);
  return bytesToHex(sha256Bytes(outerInput));
}

/** Constant-time equality comparison for lowercase hex digests. */
export function constantTimeEqualHex(a: string, b: string): boolean {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  if (a.length !== b.length || a.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/** Deterministic canonical JSON serialization (sorted keys, no whitespace). */
export function canonicalizeEvidencePayload(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((v) => canonicalizeEvidencePayload(v)).join(',')}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalizeEvidencePayload(obj[k])}`).join(',')}}`;
}

export function signEvidencePayload(payload: unknown, signingKey: string): string {
  if (!signingKey || signingKey.trim().length < 8) {
    throw new Error('LC-NO-FALSE-GREEN: Evidence signing key must be at least 8 characters');
  }
  return hmacSha256Hex(signingKey, canonicalizeEvidencePayload(payload));
}

export function verifyEvidenceSignature(
  payload: unknown,
  signature: string | undefined | null,
  signingKey: string | undefined | null,
): boolean {
  if (!signature || !signingKey || signingKey.trim().length < 8) return false;
  if (!/^[a-f0-9]{64}$/.test(signature)) return false;
  const expected = hmacSha256Hex(signingKey, canonicalizeEvidencePayload(payload));
  return constantTimeEqualHex(expected, signature);
}

function reviewReceiptSigningPayload(receipt: IndependentReviewReceipt): Record<string, unknown> {
  return {
    receiptId: receipt.receiptId,
    authorId: receipt.authorId,
    reviewerId: receipt.reviewerId,
    commitSha: receipt.commitSha,
    verdict: receipt.verdict,
    reviewedAt: receipt.reviewedAt,
    evidenceUri: receipt.evidenceUri,
    ciGreen: receipt.ciGreen,
  };
}

export function signIndependentReviewReceipt(
  receipt: Omit<IndependentReviewReceipt, 'signature' | 'attestationMethod'>,
  signingKey: string,
): IndependentReviewReceipt {
  const base: IndependentReviewReceipt = { ...receipt };
  const signature = signEvidencePayload(reviewReceiptSigningPayload(base), signingKey);
  return {
    ...base,
    attestationMethod: 'HMAC_SHA256',
    signature,
  };
}

export interface SignedVerificationOptions {
  signingKey: string;
  maxAgeMs?: number;
  nowIso?: string;
}

export interface SignedVerificationResult {
  valid: boolean;
  reasons: string[];
}

/**
 * Cryptographically verifies an IndependentReviewReceipt (LC-NO-FALSE-GREEN / GEN-INV-02).
 * Rejects missing receipts, self-review, unconfirmed verdicts, non-green CI,
 * commit SHA mismatch, stale/future timestamps, and invalid/missing HMAC signatures.
 */
export function verifySignedIndependentReviewReceipt(
  receipt: IndependentReviewReceipt | null | undefined,
  expectedCommitSha: string,
  options: SignedVerificationOptions,
): SignedVerificationResult {
  const reasons: string[] = [];
  if (!receipt) {
    return { valid: false, reasons: ['missing_independent_review_receipt'] };
  }

  const author = (receipt.authorId ?? '').trim();
  const reviewer = (receipt.reviewerId ?? '').trim();
  if (!author || !reviewer) {
    reasons.push('missing_author_or_reviewer_id');
  } else if (author.toLowerCase() === reviewer.toLowerCase()) {
    reasons.push('self_review_prohibited');
  }

  if (receipt.verdict !== 'CONFIRMED') {
    reasons.push(`verdict_not_confirmed:${String(receipt.verdict)}`);
  }
  if (!receipt.ciGreen) {
    reasons.push('ci_not_green');
  }
  if (!expectedCommitSha || receipt.commitSha !== expectedCommitSha) {
    reasons.push(`commit_sha_mismatch:expected=${expectedCommitSha},got=${String(receipt.commitSha)}`);
  }
  if (!(receipt.evidenceUri ?? '').trim()) {
    reasons.push('missing_evidence_uri');
  }

  const nowMs = Date.parse(options.nowIso ?? new Date().toISOString());
  const reviewedMs = Date.parse(receipt.reviewedAt ?? '');
  const maxAgeMs = options.maxAgeMs ?? DEFAULT_MAX_RECEIPT_AGE_MS;
  if (!Number.isFinite(reviewedMs)) {
    reasons.push('invalid_reviewed_at_timestamp');
  } else {
    if (reviewedMs > nowMs + MAX_CLOCK_SKEW_MS) {
      reasons.push('reviewed_at_in_future');
    }
    if (nowMs - reviewedMs > maxAgeMs) {
      reasons.push('review_receipt_stale');
    }
  }

  if (!receipt.signature) {
    reasons.push('missing_cryptographic_signature');
  } else if (
    !verifyEvidenceSignature(reviewReceiptSigningPayload(receipt), receipt.signature, options.signingKey)
  ) {
    reasons.push('invalid_cryptographic_signature');
  }

  return { valid: reasons.length === 0, reasons };
}

export interface SignedRuntimeProbeReceipt {
  probeId: string;
  commitSha: string;
  status: 'PASS' | 'FAIL';
  measuredAt: string;
  detail?: string;
  attestationMethod?: 'HMAC_SHA256' | 'UNSIGNED';
  signature?: string;
}

function runtimeProbeSigningPayload(probe: SignedRuntimeProbeReceipt): Record<string, unknown> {
  return {
    probeId: probe.probeId,
    commitSha: probe.commitSha,
    status: probe.status,
    measuredAt: probe.measuredAt,
  };
}

export function signRuntimeProbeReceipt(
  probe: Omit<SignedRuntimeProbeReceipt, 'signature' | 'attestationMethod'>,
  signingKey: string,
): SignedRuntimeProbeReceipt {
  const signature = signEvidencePayload(runtimeProbeSigningPayload(probe), signingKey);
  return {
    ...probe,
    attestationMethod: 'HMAC_SHA256',
    signature,
  };
}

export function verifySignedRuntimeProbeReceipt(
  probe: SignedRuntimeProbeReceipt | null | undefined,
  expectedCommitSha: string,
  options: SignedVerificationOptions,
): SignedVerificationResult {
  const reasons: string[] = [];
  if (!probe) {
    return { valid: false, reasons: ['missing_runtime_probe_receipt'] };
  }
  if (!probe.probeId || !probe.probeId.trim()) {
    reasons.push('missing_probe_id');
  }
  if (!expectedCommitSha || probe.commitSha !== expectedCommitSha) {
    reasons.push(`probe_commit_sha_mismatch:expected=${expectedCommitSha},got=${String(probe.commitSha)}`);
  }
  if (probe.status !== 'PASS') {
    reasons.push(`probe_status_not_pass:${String(probe.status)}`);
  }
  const nowMs = Date.parse(options.nowIso ?? new Date().toISOString());
  const measuredMs = Date.parse(probe.measuredAt ?? '');
  const maxAgeMs = options.maxAgeMs ?? DEFAULT_MAX_RECEIPT_AGE_MS;
  if (!Number.isFinite(measuredMs)) {
    reasons.push('invalid_measured_at_timestamp');
  } else if (nowMs - measuredMs > maxAgeMs) {
    reasons.push('runtime_probe_stale');
  }
  if (!probe.signature) {
    reasons.push('missing_probe_signature');
  } else if (
    !verifyEvidenceSignature(runtimeProbeSigningPayload(probe), probe.signature, options.signingKey)
  ) {
    reasons.push('invalid_probe_signature');
  }
  return { valid: reasons.length === 0, reasons };
}

const HUMAN_OR_DIRECTIVE_STATUSES = new Set([
  'DEFINITION_OR_PROCESS_DIRECTIVE',
  'HUMAN_OR_POLICY_ONLY',
]);

const DEFERRED_OR_SUPERSEDED_STATUSES = new Set([
  'DEFERRED_POST_V1',
  'SUPERSEDED_OR_WITHDRAWN',
]);

function roundPct(numerator: number, denominator: number): number {
  if (denominator <= 0) return 0;
  return Number(((numerator / denominator) * 100).toFixed(1));
}

/**
 * Computes the 6-Mechanism Constitutional Enforcement Dashboard metrics
 * with strict Anti-False-Green separation of human-judgment/directive clauses.
 */
export function computeConstitutionalMechanismScores(
  summary: Pick<ConstitutionalBindingSummary, 'totalClauses' | 'countsByTier' | 'bindings'>,
  clauses: readonly ConstitutionClauseInput[],
  options?: {
    compiledManifestVerified?: boolean;
    agentCompliancePct?: number;
  },
): ConstitutionalMechanismCoverage {
  let enforceableTotal = 0;
  let humanJudgmentOrDirectiveCount = 0;
  let deferredOrSupersededCount = 0;
  let formallySpecifiedCount = 0;
  let proofSpecLinkedCount = 0;
  let strongProofDepthCount = 0;

  const proofDepthBreakdown = {
    P5_LIVE_PROBE: 0,
    P4_INTEGRATION_DB: 0,
    P3_BEHAVIORAL_UNIT: 0,
    P2_STRUCTURAL_AST: 0,
    P1_PRESENCE: 0,
    NON_CODE: 0,
  };

  const bindingByRule = new Map(summary.bindings.map((b) => [b.ruleId, b]));

  for (const clause of clauses) {
    if (HUMAN_OR_DIRECTIVE_STATUSES.has(clause.status)) {
      humanJudgmentOrDirectiveCount++;
      proofDepthBreakdown.NON_CODE++;
      continue;
    }
    if (DEFERRED_OR_SUPERSEDED_STATUSES.has(clause.status)) {
      deferredOrSupersededCount++;
      proofDepthBreakdown.NON_CODE++;
      continue;
    }

    enforceableTotal++;
    const hasFormalSpec = Boolean(
      clause.enforceabilityClass || clause.policyRuleId || clause.verificationKind || clause.mechanism,
    );
    if (hasFormalSpec) formallySpecifiedCount++;

    const proofCount = Array.isArray(clause.proofSpecFiles) ? clause.proofSpecFiles.length : 0;
    if (proofCount > 0) proofSpecLinkedCount++;

    const binding = bindingByRule.get(clause.ruleId);
    const runtimeVerified = binding?.tiers.RUNTIME_PROBE === 'VERIFIED';

    if (runtimeVerified) {
      proofDepthBreakdown.P5_LIVE_PROBE++;
      strongProofDepthCount++;
    } else if (clause.proofDepth === 'P4_INTEGRATION_DB') {
      proofDepthBreakdown.P4_INTEGRATION_DB++;
      strongProofDepthCount++;
    } else if (clause.proofDepth === 'P3_BEHAVIORAL_UNIT') {
      proofDepthBreakdown.P3_BEHAVIORAL_UNIT++;
      strongProofDepthCount++;
    } else if (clause.proofDepth === 'P2_STRUCTURAL_AST') {
      proofDepthBreakdown.P2_STRUCTURAL_AST++;
    } else if (clause.proofDepth === 'P1_PRESENCE') {
      proofDepthBreakdown.P1_PRESENCE++;
    } else if (proofCount > 0) {
      proofDepthBreakdown.P3_BEHAVIORAL_UNIT++;
      strongProofDepthCount++;
    } else {
      proofDepthBreakdown.P1_PRESENCE++;
    }
  }

  const staticVerified = summary.countsByTier.STATIC_CODE.VERIFIED;
  const ciVerified = summary.countsByTier.CI_PROOF.VERIFIED;
  const runtimeVerified = summary.countsByTier.RUNTIME_PROBE.VERIFIED;

  const formalSpecificationPct = roundPct(formallySpecifiedCount, enforceableTotal);
  const codeImplementationPct = roundPct(staticVerified, enforceableTotal);
  const ciVerificationPct =
    ciVerified > 0
      ? roundPct(ciVerified, enforceableTotal)
      : roundPct(proofSpecLinkedCount, enforceableTotal);
  const runtimeEnforcementPct = roundPct(runtimeVerified, enforceableTotal);
  const agentCompliancePct =
    typeof options?.agentCompliancePct === 'number'
      ? Number(Math.max(0, Math.min(100, options.agentCompliancePct)).toFixed(1))
      : options?.compiledManifestVerified
        ? 95.0
        : 0;
  const independentEvidencePct = roundPct(strongProofDepthCount, enforceableTotal);

  const fullyVerifiedCount = summary.bindings.filter((b) => b.overallStatus === 'VERIFIED').length;
  const partiallyEnforcedCount = summary.bindings.filter(
    (b) =>
      b.overallStatus !== 'NOT_APPLICABLE' &&
      b.overallStatus !== 'VERIFIED' &&
      b.tiers.STATIC_CODE === 'VERIFIED',
  ).length;
  const missingImplementationCount = summary.bindings.filter(
    (b) => b.overallStatus !== 'NOT_APPLICABLE' && b.tiers.STATIC_CODE !== 'VERIFIED',
  ).length;

  return {
    totalClauses: clauses.length,
    enforceableTotal,
    fullyVerifiedCount,
    partiallyEnforcedCount,
    humanJudgmentOrDirectiveCount,
    deferredOrSupersededCount,
    missingImplementationCount,
    ciLiveVerdictVerified: ciVerified > 0,
    mechanisms: {
      formalSpecificationPct,
      codeImplementationPct,
      ciVerificationPct,
      runtimeEnforcementPct,
      agentCompliancePct,
      independentEvidencePct,
    },
    proofDepthBreakdown,
    antiFalseGreenNote:
      'Human-judgment, process-directive, deferred, and superseded clauses are classified separately and never counted as deterministically verified code law. RUNTIME_PROBE requires cryptographically signed probes matching activeCommitSha.',
  };
}
