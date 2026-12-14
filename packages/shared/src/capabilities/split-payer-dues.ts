/**
 * CAP-SPLIT-PAYER-AND-DUES (LC-D57d / D-388 — Reusable Zero-AI Engine).
 *
 * Two horizontal financial & organizational primitives:
 *   1. Exact Minor-Unit Split-Payer Invoice Allocator (Insurer/Corporate/Warranty/Grant
 *      primary share + Client/Patient/Member co-pay with deductible, co-insurance %,
 *      coverage cap, and guaranteed penny-exact sum).
 *   2. Association Membership Standing, Dues Cycles & Continuing Education (CE/CME)
 *      Credit Attainment Evaluator.
 */

export interface SplitPayerRule {
  primaryPayerId: string;
  primaryPayerLabel: string;
  secondaryPayerId: string;
  secondaryPayerLabel: string;
  /** Coverage percentage paid by primary payer in basis points (e.g. 8000 = 80%). */
  primaryCoverageBps: number;
  /** Remaining deductible paid first by secondary payer (integer minor units). */
  deductibleRemainingMinor?: number;
  /** Optional maximum amount primary payer will cover for this invoice (integer minor units). */
  primaryCapMinor?: number | null;
}

export interface SplitPayerAllocation {
  totalMinor: number;
  deductibleAppliedMinor: number;
  primaryShareMinor: number;
  secondaryShareMinor: number;
  lines: [
    { payerId: string; payerLabel: string; role: 'PRIMARY'; amountMinor: number },
    { payerId: string; payerLabel: string; role: 'SECONDARY_COPAY'; amountMinor: number },
  ];
}

/**
 * Deterministically split an invoice total (integer minor currency units) between
 * a primary payer (insurer/corporate/warranty/sponsor) and a secondary co-payer.
 * Invariant: `primaryShareMinor + secondaryShareMinor === totalMinor`.
 */
export function computeSplitPayerAllocation(
  totalMinor: number,
  rule: SplitPayerRule,
): SplitPayerAllocation {
  const total = Math.trunc(totalMinor);
  if (!Number.isFinite(total) || total < 0) {
    throw new Error('totalMinor must be a non-negative integer');
  }
  const bps = Math.max(0, Math.min(10_000, Math.trunc(rule.primaryCoverageBps)));
  const deductibleAvail = Math.max(0, Math.trunc(rule.deductibleRemainingMinor ?? 0));
  const deductibleApplied = Math.min(total, deductibleAvail);
  const coveredBase = total - deductibleApplied;

  let primaryShare = Math.round((coveredBase * bps) / 10_000);
  if (typeof rule.primaryCapMinor === 'number' && Number.isFinite(rule.primaryCapMinor)) {
    primaryShare = Math.min(primaryShare, Math.max(0, Math.trunc(rule.primaryCapMinor)));
  }
  primaryShare = Math.max(0, Math.min(total, primaryShare));
  const secondaryShare = total - primaryShare;

  return {
    totalMinor: total,
    deductibleAppliedMinor: deductibleApplied,
    primaryShareMinor: primaryShare,
    secondaryShareMinor: secondaryShare,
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
// Association Membership Standing & CE/CME Credit Attainment
// ---------------------------------------------------------------------------

export type MembershipStanding = 'ACTIVE' | 'GRACE_PERIOD' | 'LAPSED' | 'SUSPENDED';

export interface AssociationMemberRecord {
  memberId: string;
  tierCode: string;
  duesPaidThrough?: string | Date | null;
  suspended?: boolean;
  committees?: readonly string[];
}

export interface MembershipStandingResult {
  memberId: string;
  tierCode: string;
  standing: MembershipStanding;
  daysRemaining: number | null;
  votingEligible: boolean;
}

export interface ContinuingEdRecord {
  memberId: string;
  eventId: string;
  credits: number;
  completedAt: string | Date;
  category?: string;
}

export interface ContinuingEdSummary {
  memberId: string;
  cycleStart: string;
  cycleEnd: string;
  requiredCredits: number;
  earnedCredits: number;
  shortfallCredits: number;
  compliant: boolean;
  eventsCounted: number;
}

function toMs(d?: string | Date | null): number | null {
  if (d === null || d === undefined) return null;
  const ms = d instanceof Date ? d.getTime() : Date.parse(d);
  return Number.isFinite(ms) ? ms : null;
}

/**
 * Evaluate a member's dues standing & voting eligibility deterministically.
 */
export function evaluateMembershipStanding(
  member: AssociationMemberRecord,
  asOf: Date = new Date(),
  graceDays = 30,
): MembershipStandingResult {
  if (member.suspended) {
    return {
      memberId: member.memberId,
      tierCode: member.tierCode,
      standing: 'SUSPENDED',
      daysRemaining: null,
      votingEligible: false,
    };
  }
  const paidThroughMs = toMs(member.duesPaidThrough);
  if (paidThroughMs === null) {
    return {
      memberId: member.memberId,
      tierCode: member.tierCode,
      standing: 'LAPSED',
      daysRemaining: null,
      votingEligible: false,
    };
  }
  const daysRemaining = Math.floor((paidThroughMs - asOf.getTime()) / 86_400_000);
  if (daysRemaining >= 0) {
    return {
      memberId: member.memberId,
      tierCode: member.tierCode,
      standing: 'ACTIVE',
      daysRemaining,
      votingEligible: true,
    };
  }
  if (daysRemaining >= -Math.max(0, graceDays)) {
    return {
      memberId: member.memberId,
      tierCode: member.tierCode,
      standing: 'GRACE_PERIOD',
      daysRemaining,
      votingEligible: false,
    };
  }
  return {
    memberId: member.memberId,
    tierCode: member.tierCode,
    standing: 'LAPSED',
    daysRemaining,
    votingEligible: false,
  };
}

/**
 * Deterministically aggregate continuing-education (CE/CME) credits earned by a
 * member inside `[cycleStart, cycleEnd]` against `requiredCredits`.
 */
export function summarizeContinuingEducation(
  memberId: string,
  records: readonly ContinuingEdRecord[],
  cycleStart: Date,
  cycleEnd: Date,
  requiredCredits: number,
): ContinuingEdSummary {
  const startMs = cycleStart.getTime();
  const endMs = cycleEnd.getTime();
  const seenEvents = new Set<string>();
  let earned = 0;

  for (const r of records) {
    if (r.memberId !== memberId) continue;
    const ms = toMs(r.completedAt);
    if (ms === null || ms < startMs || ms > endMs) continue;
    if (seenEvents.has(r.eventId)) continue;
    if (!Number.isFinite(r.credits) || r.credits <= 0) continue;
    seenEvents.add(r.eventId);
    earned += r.credits;
  }

  const earnedRounded = Number(earned.toFixed(2));
  const req = Math.max(0, Number(requiredCredits.toFixed(2)));
  const shortfall = Math.max(0, Number((req - earnedRounded).toFixed(2)));

  return {
    memberId,
    cycleStart: cycleStart.toISOString(),
    cycleEnd: cycleEnd.toISOString(),
    requiredCredits: req,
    earnedCredits: earnedRounded,
    shortfallCredits: shortfall,
    compliant: shortfall === 0,
    eventsCounted: seenEvents.size,
  };
}
