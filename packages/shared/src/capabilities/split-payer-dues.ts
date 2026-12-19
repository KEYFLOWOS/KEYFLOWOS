/**
 * CAP-SPLIT-PAYER-AND-DUES (LC-D57d E4 / D-388 — Reusable Zero-AI Engine).
 *
 * Two horizontal financial & organizational primitives:
 *   1. Exact Minor-Unit Split-Payer Invoice Allocator (Insurer/Corporate/Warranty/Grant
 *      primary share + Client/Member co-pay with deductible, fixed co-pay, co-insurance %,
 *      per-invoice and per-period caps, and guaranteed penny-exact sum).
 *   2. Association Membership Standing, Dues Cycles & Continuing Education (CE/CME)
 *      Credit Attainment Evaluator, plus deterministic certificate numbering.
 *
 * ATLAS-E4 (packet Claude-RSCH-20261217-E4-r2 spec.engineChanges, LC-D63d):
 *   - invalid inputs are refused with a typed error instead of being truncated or clamped;
 *   - the half-unit remainder direction is configurable (default PRIMARY = the old Math.round);
 *   - membership standing compares calendar dates (a member paid through D is ACTIVE on D),
 *     in the business time zone when one is given;
 *   - CE credits are summed in integer hundredths; the latest record per (member, activity)
 *     counts; per-category minimums report shortfalls.
 * Pure: no I/O, no clock reads except the documented `new Date()` default.
 */

// ---------------------------------------------------------------------------
// Typed input errors
// ---------------------------------------------------------------------------

/** Base class of every input refusal this engine raises. The message never echoes input text. */
export class SplitPayerDuesInputError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = 'SplitPayerDuesInputError';
    this.code = code;
  }
}

export type SplitPayerInputErrorCode =
  | 'TOTAL_INVALID'
  | 'BPS_INVALID'
  | 'DEDUCTIBLE_INVALID'
  | 'CAP_INVALID'
  | 'PERIOD_CAP_INVALID'
  | 'COPAY_INVALID'
  | 'REMAINDER_INVALID'
  | 'RULE_INVALID';

/** Refusal of a split-payer input (AC-2). */
export class SplitPayerInputError extends SplitPayerDuesInputError {
  constructor(code: SplitPayerInputErrorCode, message: string) {
    super(code, message);
    this.name = 'SplitPayerInputError';
  }
}

export type MembershipInputErrorCode =
  | 'GRACE_DAYS_INVALID'
  | 'AS_OF_INVALID'
  | 'TIME_ZONE_INVALID'
  | 'CYCLE_INVALID'
  | 'REQUIRED_CREDITS_INVALID'
  | 'CATEGORY_MINIMUM_INVALID'
  | 'CERTIFICATE_INPUT_INVALID';

/** Refusal of a membership, CE or certificate input. */
export class MembershipInputError extends SplitPayerDuesInputError {
  constructor(code: MembershipInputErrorCode, message: string) {
    super(code, message);
    this.name = 'MembershipInputError';
  }
}

function isSafeNonNegativeInteger(v: unknown): v is number {
  return typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
}

/** null/undefined -> undefined; otherwise a safe non-negative integer or a refusal. */
function optionalMinor(
  v: unknown,
  code: SplitPayerInputErrorCode,
  field: string,
): number | undefined {
  if (v === undefined || v === null) return undefined;
  if (!isSafeNonNegativeInteger(v)) {
    throw new SplitPayerInputError(code, `${field} must be a non-negative safe integer (minor units)`);
  }
  return v;
}

// ---------------------------------------------------------------------------
// Split-payer allocation
// ---------------------------------------------------------------------------

/** Which side receives an exact half minor unit when the percentage share is not whole. */
export type SplitPayerRemainderTo = 'PRIMARY' | 'SECONDARY';

export interface SplitPayerRule {
  primaryPayerId: string;
  primaryPayerLabel: string;
  secondaryPayerId: string;
  secondaryPayerLabel: string;
  /** Coverage percentage paid by primary payer in basis points (integer 0..10000; 8000 = 80%). */
  primaryCoverageBps: number;
  /** Remaining deductible paid first by secondary payer (integer minor units). */
  deductibleRemainingMinor?: number | null;
  /** Fixed co-pay charged to the secondary payer after the deductible and before the percentage. */
  copayFixedMinor?: number | null;
  /** Optional maximum amount primary payer will cover for this invoice (integer minor units). */
  primaryCapMinor?: number | null;
  /** Optional amount left under the payer's period cap (integer minor units); min with primaryCapMinor. */
  periodCapRemainingMinor?: number | null;
  /** Half-unit rounding direction; default 'PRIMARY' (the historical Math.round behaviour). */
  remainderTo?: SplitPayerRemainderTo;
}

export interface SplitPayerAllocation {
  totalMinor: number;
  deductibleAppliedMinor: number;
  /** Fixed co-pay charged to the secondary payer. */
  copayAppliedMinor: number;
  /** How much the per-invoice / period cap removed from the primary share (0 when not reached). */
  capAppliedMinor: number;
  primaryShareMinor: number;
  secondaryShareMinor: number;
  remainderTo: SplitPayerRemainderTo;
  lines: [
    { payerId: string; payerLabel: string; role: 'PRIMARY'; amountMinor: number },
    { payerId: string; payerLabel: string; role: 'SECONDARY_COPAY'; amountMinor: number },
  ];
}

/**
 * Exact share of `base * bps / 10000` with an exact half unit going to `remainderTo`.
 * BigInt arithmetic, so totals up to Number.MAX_SAFE_INTEGER stay exact.
 */
function percentShare(base: number, bps: number, remainderTo: SplitPayerRemainderTo): number {
  const product = BigInt(base) * BigInt(bps);
  let quotient = product / BigInt(10_000);
  const twiceRemainder = (product % BigInt(10_000)) * BigInt(2);
  if (twiceRemainder > BigInt(10_000) || (twiceRemainder === BigInt(10_000) && remainderTo === 'PRIMARY')) {
    quotient += BigInt(1);
  }
  return Number(quotient);
}

/**
 * Deterministically split an invoice total (integer minor currency units) between
 * a primary payer (insurer/corporate/warranty/sponsor) and a secondary co-payer.
 *
 * Order: deductible (secondary) -> fixed co-pay (secondary) -> coverage % of the rest
 * (primary, exact half unit to `remainderTo`) -> per-invoice / period cap on the primary share.
 * Invariant: `primaryShareMinor + secondaryShareMinor === totalMinor`.
 * Throws SplitPayerInputError for any amount that is not a safe non-negative integer, or a
 * coverage that is not an integer in 0..10000.
 */
export function computeSplitPayerAllocation(
  totalMinor: number,
  rule: SplitPayerRule,
): SplitPayerAllocation {
  if (!isSafeNonNegativeInteger(totalMinor)) {
    throw new SplitPayerInputError('TOTAL_INVALID', 'totalMinor must be a non-negative safe integer');
  }
  if (!rule || typeof rule !== 'object') {
    throw new SplitPayerInputError('RULE_INVALID', 'rule must be an object');
  }
  const bps: unknown = rule.primaryCoverageBps;
  if (typeof bps !== 'number' || !Number.isInteger(bps) || bps < 0 || bps > 10_000) {
    throw new SplitPayerInputError('BPS_INVALID', 'primaryCoverageBps must be an integer from 0 to 10000');
  }
  const deductible =
    optionalMinor(rule.deductibleRemainingMinor, 'DEDUCTIBLE_INVALID', 'deductibleRemainingMinor') ?? 0;
  const copay = optionalMinor(rule.copayFixedMinor, 'COPAY_INVALID', 'copayFixedMinor') ?? 0;
  const invoiceCap = optionalMinor(rule.primaryCapMinor, 'CAP_INVALID', 'primaryCapMinor');
  const periodCap = optionalMinor(rule.periodCapRemainingMinor, 'PERIOD_CAP_INVALID', 'periodCapRemainingMinor');
  const remainderRaw: unknown = rule.remainderTo ?? 'PRIMARY';
  if (remainderRaw !== 'PRIMARY' && remainderRaw !== 'SECONDARY') {
    throw new SplitPayerInputError('REMAINDER_INVALID', "remainderTo must be 'PRIMARY' or 'SECONDARY'");
  }
  const remainderTo: SplitPayerRemainderTo = remainderRaw === 'SECONDARY' ? 'SECONDARY' : 'PRIMARY';

  const total = totalMinor;
  const deductibleApplied = Math.min(total, deductible);
  const copayApplied = Math.min(total - deductibleApplied, copay);
  const coveredBase = total - deductibleApplied - copayApplied;

  const uncapped = percentShare(coveredBase, bps, remainderTo);
  let cap: number | undefined = invoiceCap;
  if (periodCap !== undefined) cap = cap === undefined ? periodCap : Math.min(cap, periodCap);
  const primaryShare = cap === undefined ? uncapped : Math.min(uncapped, cap);
  const capApplied = uncapped - primaryShare;
  const secondaryShare = total - primaryShare;

  return {
    totalMinor: total,
    deductibleAppliedMinor: deductibleApplied,
    copayAppliedMinor: copayApplied,
    capAppliedMinor: capApplied,
    primaryShareMinor: primaryShare,
    secondaryShareMinor: secondaryShare,
    remainderTo,
    lines: [
      {
        payerId: rule.primaryPayerId,
        payerLabel: rule.primaryPayerLabel,
        role: 'PRIMARY',
        amountMinor: primaryShare,
      },
      {
        payerId: rule.secondaryPayerId,
        payerLabel: rule.secondaryPayerLabel,
        role: 'SECONDARY_COPAY',
        amountMinor: secondaryShare,
      },
    ],
  };
}

// ---------------------------------------------------------------------------
// Calendar dates (YYYY-MM-DD) in a business time zone
// ---------------------------------------------------------------------------

const CALENDAR_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Day number (days since 1970-01-01) of a valid YYYY-MM-DD, else null. */
function calendarDayNumber(date: string): number | null {
  const m = CALENDAR_DATE.exec(date);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const ms = Date.UTC(y, mo - 1, d);
  const check = new Date(ms);
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) return null;
  return Math.round(ms / 86_400_000);
}

/** True for a real calendar date written YYYY-MM-DD. */
export function isCalendarDate(value: unknown): value is string {
  return typeof value === 'string' && calendarDayNumber(value) !== null;
}

/**
 * The calendar date (YYYY-MM-DD) of an instant in an IANA time zone (default UTC).
 * Throws MembershipInputError for an invalid instant or time zone.
 */
export function calendarDateInZone(instant: Date, timeZone = 'UTC'): string {
  if (!(instant instanceof Date) || !Number.isFinite(instant.getTime())) {
    throw new MembershipInputError('AS_OF_INVALID', 'asOf must be a valid date');
  }
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(instant);
  } catch {
    throw new MembershipInputError('TIME_ZONE_INVALID', 'timeZone must be a valid IANA time zone');
  }
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/** Whole days from calendar date `from` to calendar date `to` (negative when `to` is earlier). */
export function calendarDaysBetween(from: string, to: string): number {
  const a = calendarDayNumber(from);
  const b = calendarDayNumber(to);
  if (a === null || b === null) {
    throw new MembershipInputError('AS_OF_INVALID', 'dates must be YYYY-MM-DD calendar dates');
  }
  return b - a;
}

/** Add whole months to a calendar date, clamping the day to the month's end (Jan 31 + 1 -> Feb 28/29). */
export function addCalendarMonths(date: string, months: number): string {
  const m = CALENDAR_DATE.exec(date);
  if (!m || calendarDayNumber(date) === null || !Number.isSafeInteger(months)) {
    throw new MembershipInputError('AS_OF_INVALID', 'date must be YYYY-MM-DD and months an integer');
  }
  const y = Number(m[1]);
  const mo = Number(m[2]) - 1 + months;
  const targetYear = y + Math.floor(mo / 12);
  const targetMonth = ((mo % 12) + 12) % 12;
  const lastDay = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  const day = Math.min(Number(m[3]), lastDay);
  return `${String(targetYear).padStart(4, '0')}-${String(targetMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * A paid-through value as a calendar date: a YYYY-MM-DD string is taken as written; a Date or
 * an ISO date-time is read in `timeZone`. Unreadable values give null (treated as unpaid).
 */
function paidThroughDate(value: string | Date | null | undefined, timeZone: string): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string' && isCalendarDate(value)) return value;
  const instant = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(instant.getTime())) return null;
  return calendarDateInZone(instant, timeZone);
}

// ---------------------------------------------------------------------------
// Association Membership Standing & CE/CME Credit Attainment
// ---------------------------------------------------------------------------

export type MembershipStanding = 'ACTIVE' | 'GRACE_PERIOD' | 'LAPSED' | 'SUSPENDED';

export interface AssociationMemberRecord {
  memberId: string;
  tierCode: string;
  /** Last paid calendar day (YYYY-MM-DD), or a Date / ISO date-time read in the business time zone. */
  duesPaidThrough?: string | Date | null;
  suspended?: boolean;
  committees?: readonly string[];
}

export interface MembershipStandingResult {
  memberId: string;
  tierCode: string;
  standing: MembershipStanding;
  /** Calendar days from asOf to paid-through (0 on the last paid day, negative after it). */
  daysRemaining: number | null;
  votingEligible: boolean;
}

export interface MembershipStandingOptions {
  /** IANA time zone of the business (Business.timezone); default UTC. */
  timeZone?: string;
}

/**
 * Evaluate a member's dues standing & voting eligibility deterministically on calendar dates.
 *
 * `asOf` is either a Date (read as a calendar date in `options.timeZone`, default UTC) or a
 * YYYY-MM-DD calendar date. A member paid through D is ACTIVE (and may vote) on D, in grace for
 * `graceDays` days after it, then LAPSED. SUSPENDED wins over any date. graceDays must be a
 * non-negative integer.
 */
export function evaluateMembershipStanding(
  member: AssociationMemberRecord,
  asOf: Date | string = new Date(),
  graceDays = 30,
  options: MembershipStandingOptions = {},
): MembershipStandingResult {
  if (typeof graceDays !== 'number' || !Number.isSafeInteger(graceDays) || graceDays < 0) {
    throw new MembershipInputError('GRACE_DAYS_INVALID', 'graceDays must be a non-negative integer');
  }
  const timeZone = options.timeZone ?? 'UTC';
  let asOfDate: string;
  if (typeof asOf === 'string') {
    if (!isCalendarDate(asOf)) {
      throw new MembershipInputError('AS_OF_INVALID', 'asOf must be a YYYY-MM-DD calendar date or a Date');
    }
    asOfDate = asOf;
  } else {
    asOfDate = calendarDateInZone(asOf, timeZone);
  }

  const base = { memberId: member.memberId, tierCode: member.tierCode };
  if (member.suspended) {
    return { ...base, standing: 'SUSPENDED', daysRemaining: null, votingEligible: false };
  }
  const paidThrough = paidThroughDate(member.duesPaidThrough, timeZone);
  if (paidThrough === null) {
    return { ...base, standing: 'LAPSED', daysRemaining: null, votingEligible: false };
  }
  const daysRemaining = calendarDaysBetween(asOfDate, paidThrough);
  if (daysRemaining >= 0) {
    return { ...base, standing: 'ACTIVE', daysRemaining, votingEligible: true };
  }
  if (daysRemaining >= -graceDays) {
    return { ...base, standing: 'GRACE_PERIOD', daysRemaining, votingEligible: false };
  }
  return { ...base, standing: 'LAPSED', daysRemaining, votingEligible: false };
}

export interface ContinuingEdRecord {
  memberId: string;
  /** Legacy activity key; `activityId` wins when both are given. */
  eventId: string;
  activityId?: string;
  /** Credits as a decimal number (converted to hundredths, half away from zero). */
  credits: number;
  /** Credits in integer hundredths; wins over `credits` when given. */
  creditsHundredths?: number;
  completedAt: string | Date;
  /** When this record was written; the latest per (member, activity) counts. Defaults to completedAt. */
  recordedAt?: string | Date;
  category?: string;
}

export interface ContinuingEdCategoryShortfall {
  category: string;
  requiredHundredths: number;
  earnedHundredths: number;
  shortfallHundredths: number;
}

export interface ContinuingEdSummary {
  memberId: string;
  cycleStart: string;
  cycleEnd: string;
  requiredCredits: number;
  earnedCredits: number;
  shortfallCredits: number;
  requiredHundredths: number;
  earnedHundredths: number;
  shortfallHundredths: number;
  /** One entry per configured category minimum, sorted by category. */
  categoryShortfalls: ContinuingEdCategoryShortfall[];
  compliant: boolean;
  eventsCounted: number;
}

export interface ContinuingEdOptions {
  /** Minimum hundredths per category, e.g. { ethics: 200 } = 2.00 credits of ethics. */
  categoryMinimumsHundredths?: Readonly<Record<string, number>>;
}

function toMs(d?: string | Date | null): number | null {
  if (d === null || d === undefined) return null;
  const ms = d instanceof Date ? d.getTime() : Date.parse(d);
  return Number.isFinite(ms) ? ms : null;
}

/** A record's credits as integer hundredths, or null when not a positive finite amount. */
function recordHundredths(r: ContinuingEdRecord): number | null {
  if (r.creditsHundredths !== undefined && r.creditsHundredths !== null) {
    return Number.isSafeInteger(r.creditsHundredths) && r.creditsHundredths > 0 ? r.creditsHundredths : null;
  }
  if (typeof r.credits !== 'number' || !Number.isFinite(r.credits) || r.credits <= 0) return null;
  const h = Math.round(r.credits * 100);
  return h > 0 && Number.isSafeInteger(h) ? h : null;
}

/** Hundredths as a fixed two-decimal credit string: 30 -> '0.30'. */
export function formatCreditsHundredths(hundredths: number): string {
  if (!Number.isSafeInteger(hundredths)) {
    throw new MembershipInputError('REQUIRED_CREDITS_INVALID', 'hundredths must be a safe integer');
  }
  const sign = hundredths < 0 ? '-' : '';
  const abs = Math.abs(hundredths);
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
}

/**
 * Deterministically aggregate continuing-education (CE/CME) credits earned by a member
 * inside `[cycleStart, cycleEnd]` (inclusive) against `requiredCredits`.
 *
 * Credits are summed as integer hundredths. For each (member, activity) only the record with
 * the latest `recordedAt` (else `completedAt`) counts, so a correction replaces the original;
 * on an exact tie the later record in the input wins. Category minimums, when given, are each
 * reported and must all be met for `compliant`.
 */
export function summarizeContinuingEducation(
  memberId: string,
  records: readonly ContinuingEdRecord[],
  cycleStart: Date,
  cycleEnd: Date,
  requiredCredits: number,
  options: ContinuingEdOptions = {},
): ContinuingEdSummary {
  const startMs = cycleStart instanceof Date ? cycleStart.getTime() : Number.NaN;
  const endMs = cycleEnd instanceof Date ? cycleEnd.getTime() : Number.NaN;
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs < startMs) {
    throw new MembershipInputError('CYCLE_INVALID', 'cycleStart and cycleEnd must be valid dates, start <= end');
  }
  if (typeof requiredCredits !== 'number' || !Number.isFinite(requiredCredits) || requiredCredits < 0) {
    throw new MembershipInputError('REQUIRED_CREDITS_INVALID', 'requiredCredits must be a non-negative number');
  }
  const requiredHundredths = Math.round(requiredCredits * 100);
  const minimums: Array<[string, number]> = [];
  for (const [category, value] of Object.entries(options.categoryMinimumsHundredths ?? {})) {
    if (!isSafeNonNegativeInteger(value)) {
      throw new MembershipInputError(
        'CATEGORY_MINIMUM_INVALID',
        'category minimums must be non-negative integer hundredths',
      );
    }
    minimums.push([category, value]);
  }
  minimums.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));

  // The latest record per activity for this member.
  const latest = new Map<string, { rec: ContinuingEdRecord; at: number }>();
  for (const r of Array.isArray(records) ? records : []) {
    if (!r || r.memberId !== memberId) continue;
    const key = r.activityId ?? r.eventId;
    if (typeof key !== 'string' || key === '') continue;
    const at = toMs(r.recordedAt ?? r.completedAt) ?? Number.NEGATIVE_INFINITY;
    const prev = latest.get(key);
    if (!prev || at >= prev.at) latest.set(key, { rec: r, at });
  }

  let earned = 0;
  let counted = 0;
  const byCategory = new Map<string, number>();
  for (const { rec } of latest.values()) {
    const ms = toMs(rec.completedAt);
    if (ms === null || ms < startMs || ms > endMs) continue;
    const h = recordHundredths(rec);
    if (h === null) continue;
    earned += h;
    counted += 1;
    if (typeof rec.category === 'string' && rec.category !== '') {
      byCategory.set(rec.category, (byCategory.get(rec.category) ?? 0) + h);
    }
  }

  const shortfall = Math.max(0, requiredHundredths - earned);
  const categoryShortfalls: ContinuingEdCategoryShortfall[] = minimums.map(([category, required]) => {
    const got = byCategory.get(category) ?? 0;
    return {
      category,
      requiredHundredths: required,
      earnedHundredths: got,
      shortfallHundredths: Math.max(0, required - got),
    };
  });

  return {
    memberId,
    cycleStart: cycleStart.toISOString(),
    cycleEnd: cycleEnd.toISOString(),
    requiredCredits: requiredHundredths / 100,
    earnedCredits: earned / 100,
    shortfallCredits: shortfall / 100,
    requiredHundredths,
    earnedHundredths: earned,
    shortfallHundredths: shortfall,
    categoryShortfalls,
    compliant: shortfall === 0 && categoryShortfalls.every((c) => c.shortfallHundredths === 0),
    eventsCounted: counted,
  };
}

// ---------------------------------------------------------------------------
// Certificate numbering
// ---------------------------------------------------------------------------

const CERT_PREFIX = /^[A-Z0-9]{1,12}$/;

/**
 * Deterministic certificate number text: PREFIX-YYYY-NNNNN (sequence zero-padded to 5 digits,
 * longer when needed). The sequence itself is allocated server-side (row-locked per business
 * and year); the same inputs always give the same text.
 */
export function buildCertificateNumber(prefix: string, year: number, sequence: number): string {
  if (typeof prefix !== 'string' || !CERT_PREFIX.test(prefix)) {
    throw new MembershipInputError('CERTIFICATE_INPUT_INVALID', 'prefix must be 1-12 upper-case letters or digits');
  }
  if (!Number.isInteger(year) || year < 1900 || year > 9999) {
    throw new MembershipInputError('CERTIFICATE_INPUT_INVALID', 'year must be an integer from 1900 to 9999');
  }
  if (!Number.isSafeInteger(sequence) || sequence < 1) {
    throw new MembershipInputError('CERTIFICATE_INPUT_INVALID', 'sequence must be a positive integer');
  }
  return `${prefix}-${year}-${String(sequence).padStart(5, '0')}`;
}
