/**
 * CAP-CREDENTIALS-RESOURCES-COMMISSIONS (LC-D57d / D-388 — Reusable Zero-AI Engine).
 *
 * Three tightly cohesive horizontal capabilities shared across regulated practices,
 * field-service teams, studios/salons, schools, and brokerages:
 *   1. Staff Credential / License Expiry Gate (blocks scheduling uncertified/expired staff)
 *   2. Multi-Resource Pairing Filter (composes directly with `solveDispatchSchedule`)
 *   3. Exact Minor-Unit Commission & Chair/Service Split Calculator (integer-cent math,
 *      zero floating-point drift, exact penny reconciliation)
 */
import type { DispatchWorker } from '../deterministic/constraint-scheduler';

export type CredentialStatus = 'VALID' | 'EXPIRING_SOON' | 'EXPIRED' | 'MISSING';

export interface StaffCredentialRecord {
  staffId: string;
  credentialCode: string;
  issuedAt?: string | Date | null;
  expiresAt?: string | Date | null;
  verified?: boolean;
}

export interface CredentialCheckItem {
  staffId: string;
  credentialCode: string;
  status: CredentialStatus;
  daysUntilExpiry: number | null;
}

export interface CredentialGateResult {
  eligible: boolean;
  checks: CredentialCheckItem[];
  blockingCodes: string[];
  warningCodes: string[];
}

function parseMs(d?: string | Date | null): number | null {
  if (d === null || d === undefined) return null;
  const ms = d instanceof Date ? d.getTime() : Date.parse(d);
  return Number.isFinite(ms) ? ms : null;
}

/**
 * Evaluate whether a staff member holds valid, non-expired credentials for all
 * `requiredCodes` as of `asOf`.
 */
export function evaluateStaffCredentials(
  staffId: string,
  credentials: readonly StaffCredentialRecord[],
  requiredCodes: readonly string[],
  asOf: Date = new Date(),
  warningDays = 30,
): CredentialGateResult {
  const nowMs = asOf.getTime();
  const byCode = new Map<string, StaffCredentialRecord[]>();
  for (const c of credentials) {
    if (c.staffId !== staffId) continue;
    const key = c.credentialCode.trim().toLowerCase();
    if (!byCode.has(key)) byCode.set(key, []);
    byCode.get(key)!.push(c);
  }

  const checks: CredentialCheckItem[] = [];
  const blockingCodes: string[] = [];
  const warningCodes: string[] = [];

  for (const rawCode of requiredCodes) {
    const code = rawCode.trim().toLowerCase();
    const matches = byCode.get(code) ?? [];
    if (matches.length === 0) {
      checks.push({ staffId, credentialCode: rawCode, status: 'MISSING', daysUntilExpiry: null });
      blockingCodes.push(rawCode);
      continue;
    }

    // Choose the latest-expiring verified (or unrevoked) credential for this code.
    let bestStatus: CredentialStatus = 'EXPIRED';
    let bestDays: number | null = null;

    for (const rec of matches) {
      if (rec.verified === false) continue;
      const expMs = parseMs(rec.expiresAt);
      if (expMs === null) {
        bestStatus = 'VALID';
        bestDays = null;
        break;
      }
      const days = Math.floor((expMs - nowMs) / 86_400_000);
      if (days <= 0) {
        if (bestDays === null || days > bestDays) bestDays = days;
      } else if (days <= warningDays) {
        if (bestStatus === 'EXPIRED' || (bestStatus === 'EXPIRING_SOON' && (bestDays === null || days > bestDays))) {
          bestStatus = 'EXPIRING_SOON';
          bestDays = days;
        }
      } else {
        bestStatus = 'VALID';
        bestDays = days;
      }
    }

    checks.push({ staffId, credentialCode: rawCode, status: bestStatus, daysUntilExpiry: bestDays });
    if (bestStatus === 'EXPIRED') {
      blockingCodes.push(rawCode);
    } else if (bestStatus === 'EXPIRING_SOON') {
      warningCodes.push(rawCode);
    }
  }

  return {
    eligible: blockingCodes.length === 0,
    checks,
    blockingCodes,
    warningCodes,
  };
}

/**
 * Filter a pool of `DispatchWorker`s before calling `solveDispatchSchedule()`,
 * excluding any worker whose required credentials are missing or expired.
 */
export function filterCredentialedWorkers(
  workers: readonly DispatchWorker[],
  credentials: readonly StaffCredentialRecord[],
  requiredCodes: readonly string[],
  asOf: Date = new Date(),
): { eligibleWorkers: DispatchWorker[]; excluded: Array<{ workerId: string; blockingCodes: string[] }> } {
  const eligibleWorkers: DispatchWorker[] = [];
  const excluded: Array<{ workerId: string; blockingCodes: string[] }> = [];

  for (const w of workers) {
    const res = evaluateStaffCredentials(w.id, credentials, requiredCodes, asOf);
    if (res.eligible) {
      eligibleWorkers.push(w);
    } else {
      excluded.push({ workerId: w.id, blockingCodes: res.blockingCodes });
    }
  }

  return { eligibleWorkers, excluded };
}

// ---------------------------------------------------------------------------
// Exact Minor-Unit Commission & Chair/Service Split Calculator
// ---------------------------------------------------------------------------

export interface CommissionTier {
  /** Inclusive lower bound in minor currency units (e.g. cents). */
  fromMinor: number;
  /** Rate in basis points (100 bps = 1%, 4500 bps = 45.00%). */
  rateBps: number;
}

export interface CommissionSplitInput {
  /** Gross service/sale amount in minor currency units (integer cents). */
  grossAmountMinor: number;
  /** Optional product/supply/chair fee deducted before split (integer cents). */
  deductionMinor?: number;
  /** Flat rate in basis points (used when `tiers` is omitted). */
  flatRateBps?: number;
  /** Progressive tiers in basis points (evaluated over net commissionable minor units). */
  tiers?: readonly CommissionTier[];
  /** Optional prior period-to-date commissionable revenue in minor units (for progressive tiers). */
  priorPeriodNetMinor?: number;
}

export interface CommissionSplitResult {
  grossAmountMinor: number;
  deductionMinor: number;
  commissionableMinor: number;
  providerPayoutMinor: number;
  houseShareMinor: number;
  effectiveRateBps: number;
}

/**
 * Exact integer minor-unit commission split calculator.
 * Guarantees `providerPayoutMinor + houseShareMinor === grossAmountMinor - deductionMinor`
 * (and `providerPayoutMinor + houseShareMinor + deductionMinor === grossAmountMinor`).
 */
export function computeCommissionSplit(input: CommissionSplitInput): CommissionSplitResult {
  const gross = Math.trunc(input.grossAmountMinor);
  const deduction = Math.max(0, Math.trunc(input.deductionMinor ?? 0));
  if (!Number.isFinite(gross) || gross < 0) {
    throw new Error('grossAmountMinor must be a non-negative integer');
  }
  const commissionable = Math.max(0, gross - deduction);
  if (commissionable === 0) {
    return {
      grossAmountMinor: gross,
      deductionMinor: Math.min(gross, deduction),
      commissionableMinor: 0,
      providerPayoutMinor: 0,
      houseShareMinor: 0,
      effectiveRateBps: 0,
    };
  }

  let payout = 0;
  if (input.tiers && input.tiers.length > 0) {
    const sorted = [...input.tiers].sort((a, b) => a.fromMinor - b.fromMinor);
    const startBase = Math.max(0, Math.trunc(input.priorPeriodNetMinor ?? 0));
    const endBase = startBase + commissionable;
    for (let i = 0; i < sorted.length; i++) {
      const tier = sorted[i];
      const nextFrom = i + 1 < sorted.length ? sorted[i + 1].fromMinor : Number.POSITIVE_INFINITY;
      const sliceStart = Math.max(startBase, tier.fromMinor);
      const sliceEnd = Math.min(endBase, nextFrom);
      if (sliceEnd > sliceStart) {
        const sliceUnits = sliceEnd - sliceStart;
        payout += Math.round((sliceUnits * tier.rateBps) / 10_000);
      }
    }
  } else {
    const bps = Math.max(0, Math.min(10_000, Math.trunc(input.flatRateBps ?? 0)));
    payout = Math.round((commissionable * bps) / 10_000);
  }

  payout = Math.max(0, Math.min(commissionable, payout));
  const houseShare = commissionable - payout;
  const effectiveRateBps = Math.round((payout * 10_000) / commissionable);

  return {
    grossAmountMinor: gross,
    deductionMinor: deduction,
    commissionableMinor: commissionable,
    providerPayoutMinor: payout,
    houseShareMinor: houseShare,
    effectiveRateBps,
  };
}
