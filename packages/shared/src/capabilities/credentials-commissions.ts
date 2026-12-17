/**
 * CAP-CREDENTIALS-RESOURCES-COMMISSIONS (LC-D57d engine E3 / D-388 — Reusable Zero-AI Engine).
 *
 * Pure, horizontal functions shared across regulated practices, field-service teams,
 * studios/salons, schools and brokerages. No I/O; callers load and save.
 *   1. Staff credential / licence expiry gate (`evaluateStaffCredentials`,
 *      `filterCredentialedWorkers`): fail closed — a missing, expired, unverified or
 *      unparseable credential is not eligible.
 *   2. Resource-set selection (`selectResourceSet`): one free, active resource per
 *      required kind (the kind is data, never code), deterministic.
 *   3. Exact minor-unit commission split (`computeCommissionSplit`) and its exact
 *      reversal (`reverseCommissionSplit`): integer minor units only, one rounding.
 */
import type { DispatchWorker } from '../deterministic/constraint-scheduler';

/**
 * VALID and EXPIRING_SOON are eligible; every other status blocks.
 * INVALID_DATE: a verified record whose expiry cannot be read (EC1).
 * UNVERIFIED: records exist for the code but none is verified (EC2).
 */
export type CredentialStatus =
  | 'VALID'
  | 'EXPIRING_SOON'
  | 'EXPIRED'
  | 'INVALID_DATE'
  | 'UNVERIFIED'
  | 'MISSING';

export interface StaffCredentialRecord {
  staffId: string;
  credentialCode: string;
  issuedAt?: string | Date | null;
  /**
   * The last calendar day the credential is valid (EC3). A `YYYY-MM-DD` string is that
   * day; a Date or a timestamp string is read by its UTC calendar date (how a Postgres
   * DATE column arrives). null/undefined = no expiry.
   */
  expiresAt?: string | Date | null;
  /** Must be `true` to count (EC2): undefined is unverified. */
  verified?: boolean;
}

export interface CredentialCheckItem {
  staffId: string;
  credentialCode: string;
  status: CredentialStatus;
  /** Whole local days from asOf's calendar day to the expiry day (0 = expires today). */
  daysUntilExpiry: number | null;
}

export interface CredentialGateResult {
  eligible: boolean;
  checks: CredentialCheckItem[];
  blockingCodes: string[];
  warningCodes: string[];
}

const MS_PER_DAY = 86_400_000;
const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;
const INVALID = 'INVALID' as const;

/** Normalised credential / resource-kind key: trimmed, lower-case. */
export function normalizeCapabilityCode(code: string): string {
  return code.trim().toLowerCase();
}

/** Day number (days since 1970-01-01) of the expiry's calendar date; null = no expiry. */
function expiryDayOf(value: string | Date | null | undefined): number | null | typeof INVALID {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) {
    const ms = value.getTime();
    return Number.isFinite(ms) ? Math.floor(ms / MS_PER_DAY) : INVALID;
  }
  if (typeof value !== 'string' || value.trim() === '') return INVALID;
  const s = value.trim();
  const m = DATE_ONLY.exec(s);
  if (m) {
    const y = Number(m[1]);
    const mo = Number(m[2]);
    const d = Number(m[3]);
    const ms = Date.UTC(y, mo - 1, d);
    const back = new Date(ms);
    // Refuse a date that rolls over (2027-02-30).
    if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d) return INVALID;
    return Math.floor(ms / MS_PER_DAY);
  }
  const ms = Date.parse(s);
  return Number.isFinite(ms) ? Math.floor(ms / MS_PER_DAY) : INVALID;
}

/**
 * Day number of `asOf`'s calendar date in `timeZone` (IANA; default UTC). An unknown
 * zone throws (RangeError) rather than silently using another clock.
 */
export function localDayNumber(asOf: Date, timeZone?: string): number {
  const ms = asOf.getTime();
  if (!Number.isFinite(ms)) throw new RangeError('asOf must be a valid Date');
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timeZone || 'UTC',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(asOf);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return Math.floor(Date.UTC(get('year'), get('month') - 1, get('day')) / MS_PER_DAY);
}

/**
 * Evaluate whether a staff member holds valid credentials for all `requiredCodes` on
 * `asOf`'s calendar day in `timeZone` (EC1-EC4). A credential expiring on day D is
 * valid through the end of D, local time.
 */
export function evaluateStaffCredentials(
  staffId: string,
  credentials: readonly StaffCredentialRecord[],
  requiredCodes: readonly string[],
  asOf: Date = new Date(),
  warningDays = 30,
  timeZone?: string,
): CredentialGateResult {
  const today = localDayNumber(asOf, timeZone);
  const byCode = new Map<string, StaffCredentialRecord[]>();
  for (const c of credentials) {
    if (!c || c.staffId !== staffId || typeof c.credentialCode !== 'string') continue;
    const key = normalizeCapabilityCode(c.credentialCode);
    if (!key) continue;
    if (!byCode.has(key)) byCode.set(key, []);
    byCode.get(key)!.push(c);
  }

  const checks: CredentialCheckItem[] = [];
  const blockingCodes: string[] = [];
  const warningCodes: string[] = [];

  for (const rawCode of requiredCodes) {
    const code = normalizeCapabilityCode(rawCode);
    const matches = byCode.get(code) ?? [];
    if (matches.length === 0) {
      checks.push({ staffId, credentialCode: rawCode, status: 'MISSING', daysUntilExpiry: null });
      blockingCodes.push(rawCode);
      continue;
    }

    // EC4: the best (latest-expiring) eligible record decides; no expiry beats any date.
    let eligibleFound = false;
    let eligibleDays: number | null = null;
    let expiredFound = false;
    let expiredDays: number | null = null;
    let invalidFound = false;

    for (const rec of matches) {
      if (rec.verified !== true) continue; // EC2
      const exp = expiryDayOf(rec.expiresAt);
      if (exp === INVALID) {
        invalidFound = true; // EC1
        continue;
      }
      if (exp === null) {
        eligibleFound = true;
        eligibleDays = null;
        continue;
      }
      const days = exp - today; // EC3: whole local days; 0 = last valid day
      if (days < 0) {
        if (!expiredFound || (expiredDays !== null && days > expiredDays)) expiredDays = days;
        expiredFound = true;
      } else if (!eligibleFound || (eligibleDays !== null && days > eligibleDays)) {
        eligibleFound = true;
        eligibleDays = days;
      }
    }

    let status: CredentialStatus;
    let daysUntilExpiry: number | null;
    if (eligibleFound) {
      status = eligibleDays === null || eligibleDays > warningDays ? 'VALID' : 'EXPIRING_SOON';
      daysUntilExpiry = eligibleDays;
    } else if (expiredFound) {
      status = 'EXPIRED';
      daysUntilExpiry = expiredDays;
    } else if (invalidFound) {
      status = 'INVALID_DATE';
      daysUntilExpiry = null;
    } else {
      status = 'UNVERIFIED';
      daysUntilExpiry = null;
    }

    checks.push({ staffId, credentialCode: rawCode, status, daysUntilExpiry });
    if (status === 'EXPIRING_SOON') warningCodes.push(rawCode);
    else if (status !== 'VALID') blockingCodes.push(rawCode);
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
 * excluding any worker whose required credentials are not eligible.
 */
export function filterCredentialedWorkers(
  workers: readonly DispatchWorker[],
  credentials: readonly StaffCredentialRecord[],
  requiredCodes: readonly string[],
  asOf: Date = new Date(),
  timeZone?: string,
): { eligibleWorkers: DispatchWorker[]; excluded: Array<{ workerId: string; blockingCodes: string[] }> } {
  const eligibleWorkers: DispatchWorker[] = [];
  const excluded: Array<{ workerId: string; blockingCodes: string[] }> = [];

  for (const w of workers) {
    const res = evaluateStaffCredentials(w.id, credentials, requiredCodes, asOf, 30, timeZone);
    if (res.eligible) {
      eligibleWorkers.push(w);
    } else {
      excluded.push({ workerId: w.id, blockingCodes: res.blockingCodes });
    }
  }

  return { eligibleWorkers, excluded };
}

// ---------------------------------------------------------------------------
// Resource-set selection (EC8)
// ---------------------------------------------------------------------------

export interface SchedulableResource {
  id: string;
  /** Short key from data (pack terminology or owner), never from code. */
  kind: string;
  /** Inactive resources are never chosen; undefined = active. */
  active?: boolean;
}

export interface ResourceBusyInterval {
  resourceId: string;
  start: Date | string | number;
  end: Date | string | number;
}

export interface ResourceWindow {
  start: Date | string | number;
  end: Date | string | number;
}

export type ResourceShortfallReason = 'NO_RESOURCE_OF_KIND' | 'ALL_BUSY';

export interface ResourceSetResult {
  ok: boolean;
  /** One entry per required kind (in the order given) that could be filled. */
  assignments: Array<{ kind: string; resourceId: string }>;
  /** One entry per required kind that could not be filled. */
  missing: Array<{ kind: string; reason: ResourceShortfallReason }>;
}

function toMs(v: Date | string | number): number {
  if (v instanceof Date) return v.getTime();
  if (typeof v === 'number') return v;
  return Date.parse(v);
}

/**
 * Choose one free, active resource for each required kind (a kind listed twice needs two
 * distinct resources). Among free candidates the one with the fewest busy intervals in
 * `busy` wins, then the lowest id, so the answer does not depend on input order. A busy
 * interval whose times cannot be read counts as overlapping (fail closed).
 */
export function selectResourceSet(
  requiredKinds: readonly string[],
  resources: readonly SchedulableResource[],
  busy: readonly ResourceBusyInterval[],
  window: ResourceWindow,
): ResourceSetResult {
  const winStart = toMs(window.start);
  const winEnd = toMs(window.end);
  if (!Number.isFinite(winStart) || !Number.isFinite(winEnd) || winEnd <= winStart) {
    throw new RangeError('window must have a valid start before its end');
  }

  const load = new Map<string, number>();
  const blocked = new Set<string>();
  for (const b of busy) {
    load.set(b.resourceId, (load.get(b.resourceId) ?? 0) + 1);
    const s = toMs(b.start);
    const e = toMs(b.end);
    if (!Number.isFinite(s) || !Number.isFinite(e) || (s < winEnd && e > winStart)) {
      blocked.add(b.resourceId);
    }
  }

  const byKind = new Map<string, SchedulableResource[]>();
  for (const r of resources) {
    if (!r || typeof r.kind !== 'string' || typeof r.id !== 'string') continue;
    const kind = normalizeCapabilityCode(r.kind);
    if (!byKind.has(kind)) byKind.set(kind, []);
    byKind.get(kind)!.push(r);
  }

  const taken = new Set<string>();
  const assignments: ResourceSetResult['assignments'] = [];
  const missing: ResourceSetResult['missing'] = [];

  for (const rawKind of requiredKinds) {
    const kind = normalizeCapabilityCode(rawKind);
    const ofKind = (byKind.get(kind) ?? []).filter((r) => r.active !== false);
    if (ofKind.length === 0) {
      missing.push({ kind, reason: 'NO_RESOURCE_OF_KIND' });
      continue;
    }
    const free = ofKind
      .filter((r) => !blocked.has(r.id) && !taken.has(r.id))
      .sort((a, b) => {
        const la = load.get(a.id) ?? 0;
        const lb = load.get(b.id) ?? 0;
        if (la !== lb) return la - lb;
        return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
      });
    if (free.length === 0) {
      missing.push({ kind, reason: 'ALL_BUSY' });
      continue;
    }
    taken.add(free[0].id);
    assignments.push({ kind, resourceId: free[0].id });
  }

  return { ok: missing.length === 0, assignments, missing };
}

// ---------------------------------------------------------------------------
// Exact Minor-Unit Commission & Chair/Service Split Calculator
// ---------------------------------------------------------------------------

export interface CommissionTier {
  /** Inclusive lower bound in minor currency units (e.g. cents). */
  fromMinor: number;
  /** Rate in basis points (100 bps = 1%, 4500 bps = 45.00%), integer 0..10000. */
  rateBps: number;
}

export interface CommissionSplitInput {
  /** Gross service/sale amount in minor currency units (non-negative safe integer). */
  grossAmountMinor: number;
  /** Optional product/supply/chair fee deducted before split (non-negative safe integer). */
  deductionMinor?: number;
  /** Flat rate in basis points, integer 0..10000 (used when `tiers` is omitted or empty). */
  flatRateBps?: number;
  /** Progressive tiers, strictly ascending by fromMinor (evaluated over commissionable units). */
  tiers?: readonly CommissionTier[];
  /** Prior period-to-date commissionable revenue in minor units (for progressive tiers). */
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

/** Thrown for any commission input that is not exact integer minor units / valid bps (EC5). */
export class CommissionInputError extends RangeError {
  constructor(message: string) {
    super(message);
    this.name = 'CommissionInputError';
  }
}

function assertMinor(name: string, value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    throw new CommissionInputError(`${name} must be a non-negative integer number of minor units`);
  }
  return value;
}

function assertBps(name: string, value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 10_000) {
    throw new CommissionInputError(`${name} must be an integer between 0 and 10000 basis points`);
  }
  return value;
}

const BIG_10000 = BigInt(10_000);
const BIG_HALF = BigInt(5_000);

/** Validate tiers (EC5): integer bounds and rates, strictly ascending fromMinor. */
export function validateCommissionTiers(tiers: readonly CommissionTier[]): void {
  let prev = -1;
  tiers.forEach((t, i) => {
    const from = assertMinor(`tiers[${i}].fromMinor`, t?.fromMinor);
    assertBps(`tiers[${i}].rateBps`, t?.rateBps);
    if (from <= prev) {
      throw new CommissionInputError('tiers must be strictly ascending by fromMinor');
    }
    prev = from;
  });
}

/**
 * Exact integer minor-unit commission split (EC5, EC6).
 * Inputs are validated, never truncated. Every tier slice contributes slice x bps to one
 * integer numerator, rounded half-up once; the odd unit goes to the house.
 * Guarantees `providerPayoutMinor + houseShareMinor + deductionMinor === grossAmountMinor`.
 */
export function computeCommissionSplit(input: CommissionSplitInput): CommissionSplitResult {
  const gross = assertMinor('grossAmountMinor', input.grossAmountMinor);
  const deductionIn = assertMinor('deductionMinor', input.deductionMinor ?? 0);
  const prior = assertMinor('priorPeriodNetMinor', input.priorPeriodNetMinor ?? 0);
  const tiers = input.tiers && input.tiers.length > 0 ? input.tiers : null;
  if (tiers) validateCommissionTiers(tiers);
  // A flat rate is checked even when tiers decide the split, so a bad value is never stored quietly.
  const flatIn = assertBps('flatRateBps', input.flatRateBps ?? 0);
  const flatBps = tiers ? 0 : flatIn;

  const deduction = Math.min(gross, deductionIn);
  const commissionable = gross - deduction;
  if (commissionable === 0) {
    return {
      grossAmountMinor: gross,
      deductionMinor: deduction,
      commissionableMinor: 0,
      providerPayoutMinor: 0,
      houseShareMinor: 0,
      effectiveRateBps: 0,
    };
  }

  let numerator = BigInt(0);
  if (tiers) {
    const endBase = prior + commissionable;
    if (!Number.isSafeInteger(endBase)) {
      throw new CommissionInputError('priorPeriodNetMinor + commissionable amount is too large');
    }
    for (let i = 0; i < tiers.length; i++) {
      const sliceStart = Math.max(prior, tiers[i].fromMinor);
      const sliceEnd = i + 1 < tiers.length ? Math.min(endBase, tiers[i + 1].fromMinor) : endBase;
      if (sliceEnd > sliceStart) {
        numerator += BigInt(sliceEnd - sliceStart) * BigInt(tiers[i].rateBps);
      }
    }
  } else {
    numerator = BigInt(commissionable) * BigInt(flatBps);
  }

  const payout = Math.min(commissionable, Number((numerator + BIG_HALF) / BIG_10000));
  const houseShare = commissionable - payout;
  const bigCommissionable = BigInt(commissionable);
  const effectiveRateBps = Number(
    (BigInt(payout) * BIG_10000 + bigCommissionable / BigInt(2)) / bigCommissionable,
  );

  return {
    grossAmountMinor: gross,
    deductionMinor: deduction,
    commissionableMinor: commissionable,
    providerPayoutMinor: payout,
    houseShareMinor: houseShare,
    effectiveRateBps,
  };
}

/**
 * The exact reversal of a stored split (EC7): every amount negated, the rate kept, so an
 * accrual and its reversal sum to zero in every column. The split itself stays non-negative.
 */
export function reverseCommissionSplit(accrual: CommissionSplitResult): CommissionSplitResult {
  const neg = (name: string, v: unknown): number => {
    if (typeof v !== 'number' || !Number.isSafeInteger(v)) {
      throw new CommissionInputError(`${name} must be an integer number of minor units`);
    }
    return v === 0 ? 0 : -v;
  };
  const gross = neg('grossAmountMinor', accrual.grossAmountMinor);
  const deduction = neg('deductionMinor', accrual.deductionMinor);
  const commissionable = neg('commissionableMinor', accrual.commissionableMinor);
  const payout = neg('providerPayoutMinor', accrual.providerPayoutMinor);
  const house = neg('houseShareMinor', accrual.houseShareMinor);
  if (payout + house + deduction !== gross || payout + house !== commissionable) {
    throw new CommissionInputError('accrual does not balance: payout + house + deduction must equal gross');
  }
  return {
    grossAmountMinor: gross,
    deductionMinor: deduction,
    commissionableMinor: commissionable,
    providerPayoutMinor: payout,
    houseShareMinor: house,
    effectiveRateBps: accrual.effectiveRateBps,
  };
}
