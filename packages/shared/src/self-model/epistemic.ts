/**
 * KEY GENESIS — Epistemic Four-Valued Logic (RD-023), Calibration (RD-025) &
 * Independent Review Verifier (RD-024 / GEN-INV-02).
 *
 * Pure deterministic TypeScript. Zero LLM calls. Zero external dependencies.
 */

import { canonicalJsonFingerprint } from '../deterministic/saga-outbox';
import { verifySignedIndependentReviewReceipt } from '../governance/evidence-validator';
import type {
  CalibrationMetrics,
  CalibrationObservation,
  EpistemicClaimRecord,
  IndependentReviewReceipt,
} from './types';

function clampProbability(value: number): number {
  if (!Number.isFinite(value)) return 0;
  if (value < 0) return 0;
  if (value > 1) return 1;
  return value;
}

/**
 * Reconciles raw evidence claims using Belnap four-valued epistemic logic
 * (TRUE, FALSE, UNKNOWN, CONFLICT).
 *
 * Guarantees:
 *   - Expired claims (expiresAt <= nowIso) degrade to UNKNOWN rather than staying TRUE/FALSE.
 *   - Contradictory active claims on the same (subjectKey, predicate) NEVER silently
 *     overwrite each other; they deterministically yield CONFLICT preserving every provenanceUri.
 */
export function reconcileEpistemicClaims(
  claims: readonly EpistemicClaimRecord[],
  nowIso: string = new Date().toISOString(),
): EpistemicClaimRecord[] {
  const nowMs = Date.parse(nowIso);
  const grouped = new Map<string, EpistemicClaimRecord[]>();

  for (const claim of claims) {
    const key = `${claim.subjectKey}::${claim.predicate}`;
    const list = grouped.get(key) ?? [];
    list.push(claim);
    grouped.set(key, list);
  }

  const reconciled: EpistemicClaimRecord[] = [];
  const sortedKeys = Array.from(grouped.keys()).sort();

  for (const key of sortedKeys) {
    const group = grouped.get(key) ?? [];
    const active = group.filter((c) => {
      if (!c.expiresAt) return true;
      const expMs = Date.parse(c.expiresAt);
      return Number.isFinite(expMs) && expMs > nowMs;
    });

    if (active.length === 0) {
      const latest = group[group.length - 1];
      reconciled.push({
        ...latest,
        truthValue: 'UNKNOWN',
        confidence: 0,
        conflictSources: [],
      });
      continue;
    }

    const explicitConflict = active.some((c) => c.truthValue === 'CONFLICT');
    const definite = active.filter((c) => c.truthValue === 'TRUE' || c.truthValue === 'FALSE');

    if (explicitConflict) {
      const sources = Array.from(new Set(active.map((c) => c.provenanceUri))).sort();
      const base = active[active.length - 1];
      reconciled.push({
        ...base,
        truthValue: 'CONFLICT',
        confidence: 0,
        conflictSources: sources,
      });
      continue;
    }

    if (definite.length === 0) {
      const base = active[active.length - 1];
      reconciled.push({
        ...base,
        truthValue: 'UNKNOWN',
        confidence: 0,
        conflictSources: [],
      });
      continue;
    }

    const distinctTruths = new Set(definite.map((c) => c.truthValue));
    const distinctValueFingerprints = new Set(
      definite.map((c) => canonicalJsonFingerprint(c.claimedValue ?? null)),
    );

    if (distinctTruths.size > 1 || distinctValueFingerprints.size > 1) {
      const sources = Array.from(new Set(definite.map((c) => c.provenanceUri))).sort();
      const base = definite[definite.length - 1];
      reconciled.push({
        ...base,
        truthValue: 'CONFLICT',
        confidence: 0,
        conflictSources: sources,
      });
      continue;
    }

    // All active definite claims agree on truthValue and canonical claimedValue.
    const agreed = definite[definite.length - 1];
    const avgConfidence =
      definite.reduce((sum, c) => sum + clampProbability(c.confidence), 0) / definite.length;
    reconciled.push({
      ...agreed,
      confidence: Number(avgConfidence.toFixed(4)),
      conflictSources: [],
    });
  }

  return reconciled;
}

/**
 * Fail-closed check: autonomous promotion is prohibited while any unresolved
 * CONFLICT claim exists in the target self-model snapshot.
 */
export function hasBlockingEpistemicConflicts(claims: readonly EpistemicClaimRecord[]): boolean {
  return claims.some((c) => c.truthValue === 'CONFLICT');
}

/**
 * Deterministic Brier Score & 10-bin Expected Calibration Error (ECE) (RD-025).
 *
 * When sampleCount >= minSamples and ECE > eceThreshold (default 0.08),
 * flags calibrationDriftDetected=true and lowers autonomyDampingFactor
 * proportionally in [0.25, 1.0].
 */
export function computeCalibrationMetrics(
  observations: readonly CalibrationObservation[],
  options?: { binCount?: number; eceThreshold?: number; minSamples?: number },
): CalibrationMetrics {
  const binCount = options?.binCount ?? 10;
  const eceThreshold = options?.eceThreshold ?? 0.08;
  const minSamples = options?.minSamples ?? 5;

  const valid = observations.filter(
    (o) => Number.isFinite(o.predictedProbability) && (o.actualOutcome === 0 || o.actualOutcome === 1),
  );

  if (valid.length === 0) {
    return {
      sampleCount: 0,
      brierScore: null,
      expectedCalibrationError: null,
      calibrationDriftDetected: false,
      autonomyDampingFactor: 1,
      bins: [],
    };
  }

  let brierSum = 0;
  const buckets: Array<{ confSum: number; accSum: number; count: number }> = Array.from(
    { length: binCount },
    () => ({ confSum: 0, accSum: 0, count: 0 }),
  );

  for (const obs of valid) {
    const p = clampProbability(obs.predictedProbability);
    const diff = p - obs.actualOutcome;
    brierSum += diff * diff;
    const rawIdx = Math.floor(p * binCount);
    const idx = Math.min(binCount - 1, Math.max(0, rawIdx));
    buckets[idx].confSum += p;
    buckets[idx].accSum += obs.actualOutcome;
    buckets[idx].count += 1;
  }

  const n = valid.length;
  const brierScore = Number((brierSum / n).toFixed(6));

  let ece = 0;
  const bins: CalibrationMetrics['bins'] = [];
  for (let i = 0; i < binCount; i++) {
    const b = buckets[i];
    if (b.count === 0) continue;
    const avgConfidence = b.confSum / b.count;
    const avgAccuracy = b.accSum / b.count;
    ece += (b.count / n) * Math.abs(avgAccuracy - avgConfidence);
    bins.push({
      binIndex: i,
      lowerBound: Number((i / binCount).toFixed(2)),
      upperBound: Number(((i + 1) / binCount).toFixed(2)),
      count: b.count,
      avgConfidence: Number(avgConfidence.toFixed(4)),
      avgAccuracy: Number(avgAccuracy.toFixed(4)),
    });
  }

  const expectedCalibrationError = Number(ece.toFixed(6));
  const calibrationDriftDetected = n >= minSamples && expectedCalibrationError > eceThreshold;
  const autonomyDampingFactor = calibrationDriftDetected
    ? Number(Math.max(0.25, 1 - expectedCalibrationError).toFixed(4))
    : 1;

  return {
    sampleCount: n,
    brierScore,
    expectedCalibrationError,
    calibrationDriftDetected,
    autonomyDampingFactor,
    bins,
  };
}

export interface ReviewVerificationOptions {
  signingKey?: string;
  requireSignature?: boolean;
  maxAgeMs?: number;
  nowIso?: string;
}

export interface ReviewVerificationResult {
  valid: boolean;
  reasons: string[];
}

/**
 * Independent Review Monotonicity Gate (GEN-INV-02 / RD-024 / LC-NO-FALSE-GREEN):
 * Refuses self-review, unconfirmed verdicts, non-green CI, or commit SHA mismatch.
 * When `options.requireSignature` or `options.signingKey` is supplied, also enforces
 * RFC 2104 HMAC-SHA256 cryptographic signature and receipt freshness.
 */
export function verifyIndependentReviewReceipt(
  receipt: IndependentReviewReceipt | null | undefined,
  expectedCommitSha: string,
  options?: ReviewVerificationOptions,
): ReviewVerificationResult {
  if (options?.requireSignature || options?.signingKey) {
    return verifySignedIndependentReviewReceipt(receipt, expectedCommitSha, {
      signingKey: options.signingKey ?? '',
      maxAgeMs: options.maxAgeMs,
      nowIso: options.nowIso,
    });
  }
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
    reasons.push(`verdict_not_confirmed:${receipt.verdict}`);
  }
  if (!receipt.ciGreen) {
    reasons.push('ci_not_green');
  }
  if (!expectedCommitSha || receipt.commitSha !== expectedCommitSha) {
    reasons.push(`commit_sha_mismatch:expected=${expectedCommitSha},got=${receipt.commitSha}`);
  }
  if (!(receipt.evidenceUri ?? '').trim()) {
    reasons.push('missing_evidence_uri');
  }
  return { valid: reasons.length === 0, reasons };
}
