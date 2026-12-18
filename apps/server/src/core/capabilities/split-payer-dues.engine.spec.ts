/**
 * ATLAS-E4 (packet Claude-RSCH-20261217-E4-r2, LC-D63d): the hardened split-payer and dues engine
 * (packages/shared/src/capabilities/split-payer-dues.ts).
 *
 *   AC-1  conservation and bounds over a seeded property run; today's results kept for valid inputs.
 *   AC-2  invalid totals / bps / deductible / caps throw SplitPayerInputError.
 *   AC-3  the exact half unit goes to remainderTo (PRIMARY 1/0, SECONDARY 0/1).
 *   AC-4  (engine part) 1,200.00 at 80% with 150.00 deductible and 1,000.00 cap -> 840.00 / 360.00.
 *   AC-8  standing on calendar dates in the business time zone (America/Port_of_Spain).
 *   AC-11 (engine part) hundredths, latest correction counts, per-category shortfalls.
 *   AC-12 (engine part) deterministic certificate number text.
 */
import { describe, it, expect } from 'vitest';
import {
  computeSplitPayerAllocation,
  evaluateMembershipStanding,
  summarizeContinuingEducation,
  buildCertificateNumber,
  formatCreditsHundredths,
  calendarDateInZone,
  calendarDaysBetween,
  addCalendarMonths,
  isCalendarDate,
  SplitPayerInputError,
  SplitPayerDuesInputError,
  MembershipInputError,
  type SplitPayerRule,
  type ContinuingEdRecord,
} from '@keyflow/shared';

const PAYERS = {
  primaryPayerId: 'payer-1',
  primaryPayerLabel: 'Corporate Plan',
  secondaryPayerId: 'client-1',
  secondaryPayerLabel: 'Client',
};

function rule(extra: Partial<SplitPayerRule> = {}): SplitPayerRule {
  return { ...PAYERS, primaryCoverageBps: 8000, ...extra };
}

/** mulberry32: a small seeded generator so every run checks the same inputs. */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function intBelow(rand: () => number, maxExclusive: number): number {
  return Math.floor(rand() * maxExclusive);
}

/** The pre-E4 formula, as the oracle for "results equal today's" on valid integer inputs. */
function legacyPrimary(total: number, bps: number, deductible: number, cap: number | null): number {
  const deductibleApplied = Math.min(total, deductible);
  let primary = Math.round(((total - deductibleApplied) * bps) / 10_000);
  if (cap !== null) primary = Math.min(primary, cap);
  return Math.max(0, Math.min(total, primary));
}

describe('ATLAS-E4 CAP-SPLIT-PAYER-AND-DUES engine', () => {
  describe('split-payer allocation', () => {
    it('AC-1: conserves the total with safe non-negative integer shares over a seeded property run', () => {
      const rand = seeded(20261217);
      let checked = 0;
      for (let i = 0; i < 5000; i += 1) {
        const total = intBelow(rand, 1_000_000_000_001); // 0..10^12
        const bps = intBelow(rand, 10_001);
        const deductible = rand() < 0.5 ? intBelow(rand, Math.max(1, total)) : 0;
        const copay = rand() < 0.3 ? intBelow(rand, 50_000) : undefined;
        const cap = rand() < 0.4 ? intBelow(rand, Math.max(1, total)) : null;
        const periodCap = rand() < 0.3 ? intBelow(rand, Math.max(1, total)) : undefined;
        const remainderTo = rand() < 0.5 ? 'PRIMARY' : 'SECONDARY';
        const out = computeSplitPayerAllocation(
          total,
          rule({
            primaryCoverageBps: bps,
            deductibleRemainingMinor: deductible,
            copayFixedMinor: copay,
            primaryCapMinor: cap,
            periodCapRemainingMinor: periodCap,
            remainderTo,
          }),
        );
        expect(out.primaryShareMinor + out.secondaryShareMinor).toBe(total);
        expect(Number.isSafeInteger(out.primaryShareMinor)).toBe(true);
        expect(Number.isSafeInteger(out.secondaryShareMinor)).toBe(true);
        expect(out.primaryShareMinor).toBeGreaterThanOrEqual(0);
        expect(out.secondaryShareMinor).toBeGreaterThanOrEqual(0);
        expect(out.secondaryShareMinor).toBeGreaterThanOrEqual(out.deductibleAppliedMinor + out.copayAppliedMinor);
        if (cap !== null) expect(out.primaryShareMinor).toBeLessThanOrEqual(cap);
        if (periodCap !== undefined) expect(out.primaryShareMinor).toBeLessThanOrEqual(periodCap);
        expect(out.lines[0].amountMinor).toBe(out.primaryShareMinor);
        expect(out.lines[1].amountMinor).toBe(out.secondaryShareMinor);
        checked += 1;
      }
      expect(checked).toBe(5000);
    });

    it('AC-1: equals the pre-E4 result for every valid integer input without the new fields', () => {
      const rand = seeded(57);
      for (let i = 0; i < 3000; i += 1) {
        // Products stay below 2^53, where the old float formula was exact.
        const total = intBelow(rand, 900_000_000_000);
        const bps = intBelow(rand, 10_001);
        const deductible = rand() < 0.5 ? intBelow(rand, Math.max(1, total)) : 0;
        const cap = rand() < 0.4 ? intBelow(rand, Math.max(1, total)) : null;
        const out = computeSplitPayerAllocation(
          total,
          rule({ primaryCoverageBps: bps, deductibleRemainingMinor: deductible, primaryCapMinor: cap }),
        );
        expect(out.primaryShareMinor).toBe(legacyPrimary(total, bps, deductible, cap));
      }
    });

    it('AC-1: keeps the existing spec values (reusable-engines, b06 benchmark, controller)', () => {
      const a = computeSplitPayerAllocation(
        100_000,
        rule({ deductibleRemainingMinor: 10_000, primaryCapMinor: 65_000 }),
      );
      expect([a.deductibleAppliedMinor, a.primaryShareMinor, a.secondaryShareMinor]).toEqual([10_000, 65_000, 35_000]);
      expect(a.capAppliedMinor).toBe(7_000);
      const b = computeSplitPayerAllocation(850_000, rule({ deductibleRemainingMinor: 50_000 }));
      expect([b.primaryShareMinor, b.secondaryShareMinor]).toEqual([640_000, 210_000]);
      const c = computeSplitPayerAllocation(50_000, rule());
      expect([c.primaryShareMinor, c.secondaryShareMinor]).toEqual([40_000, 10_000]);
    });

    it('AC-4 (engine): 1,200.00 at 80%, 150.00 deductible, 1,000.00 cap -> 840.00 payer, 360.00 client', () => {
      const out = computeSplitPayerAllocation(
        120_000,
        rule({ deductibleRemainingMinor: 15_000, primaryCapMinor: 100_000 }),
      );
      expect(out.primaryShareMinor).toBe(84_000);
      expect(out.secondaryShareMinor).toBe(36_000);
      expect(out.deductibleAppliedMinor).toBe(15_000);
      expect(out.capAppliedMinor).toBe(0);
    });

    it('charges the fixed co-pay before the percentage and takes the lower of invoice and period caps', () => {
      const out = computeSplitPayerAllocation(
        10_000,
        rule({ deductibleRemainingMinor: 1_000, copayFixedMinor: 500, primaryCapMinor: 7_000, periodCapRemainingMinor: 6_000 }),
      );
      // base 10,000 - 1,000 - 500 = 8,500; 80% = 6,800; capped at min(7,000, 6,000) = 6,000.
      expect(out.copayAppliedMinor).toBe(500);
      expect(out.primaryShareMinor).toBe(6_000);
      expect(out.capAppliedMinor).toBe(800);
      expect(out.secondaryShareMinor).toBe(4_000);
    });

    it('AC-3: the exact half unit goes to remainderTo', () => {
      const p = computeSplitPayerAllocation(1, rule({ primaryCoverageBps: 5000 }));
      expect([p.primaryShareMinor, p.secondaryShareMinor]).toEqual([1, 0]);
      const pe = computeSplitPayerAllocation(1, rule({ primaryCoverageBps: 5000, remainderTo: 'PRIMARY' }));
      expect([pe.primaryShareMinor, pe.secondaryShareMinor]).toEqual([1, 0]);
      const s = computeSplitPayerAllocation(1, rule({ primaryCoverageBps: 5000, remainderTo: 'SECONDARY' }));
      expect([s.primaryShareMinor, s.secondaryShareMinor]).toEqual([0, 1]);
      // Not a half: ordinary rounding whatever remainderTo says.
      const third = computeSplitPayerAllocation(2, rule({ primaryCoverageBps: 3333, remainderTo: 'SECONDARY' }));
      expect(third.primaryShareMinor).toBe(1);
    });

    it('stays exact at Number.MAX_SAFE_INTEGER', () => {
      const out = computeSplitPayerAllocation(Number.MAX_SAFE_INTEGER, rule({ primaryCoverageBps: 3333 }));
      const exact = (BigInt(Number.MAX_SAFE_INTEGER) * BigInt(3333) + BigInt(5000)) / BigInt(10_000);
      expect(BigInt(out.primaryShareMinor)).toBe(exact);
      expect(out.primaryShareMinor + out.secondaryShareMinor).toBe(Number.MAX_SAFE_INTEGER);
    });

    const badCases: Array<[string, number, Record<string, unknown>, string]> = [
      ['fractional total', 100.7, {}, 'TOTAL_INVALID'],
      ['NaN total', Number.NaN, {}, 'TOTAL_INVALID'],
      ['negative total', -1, {}, 'TOTAL_INVALID'],
      ['total above MAX_SAFE_INTEGER', Number.MAX_SAFE_INTEGER + 2, {}, 'TOTAL_INVALID'],
      ['NaN bps', 100, { primaryCoverageBps: Number.NaN }, 'BPS_INVALID'],
      ['string bps', 100, { primaryCoverageBps: '8000' }, 'BPS_INVALID'],
      ['negative bps', 100, { primaryCoverageBps: -1 }, 'BPS_INVALID'],
      ['bps above 10000', 100, { primaryCoverageBps: 10_001 }, 'BPS_INVALID'],
      ['fractional bps', 100, { primaryCoverageBps: 80.5 }, 'BPS_INVALID'],
      ['NaN deductible', 100, { deductibleRemainingMinor: Number.NaN }, 'DEDUCTIBLE_INVALID'],
      ['negative deductible', 100, { deductibleRemainingMinor: -5 }, 'DEDUCTIBLE_INVALID'],
      ['NaN cap', 100, { primaryCapMinor: Number.NaN }, 'CAP_INVALID'],
      ['NaN period cap', 100, { periodCapRemainingMinor: Number.NaN }, 'PERIOD_CAP_INVALID'],
      ['fractional co-pay', 100, { copayFixedMinor: 1.5 }, 'COPAY_INVALID'],
      ['unknown remainderTo', 100, { remainderTo: 'CLIENT' }, 'REMAINDER_INVALID'],
    ];
    it.each(badCases)('AC-2: refuses %s with SplitPayerInputError', (_label, total, extra, code) => {
      let caught: unknown = null;
      try {
        computeSplitPayerAllocation(total, { ...rule(), ...extra } as SplitPayerRule);
      } catch (err) {
        caught = err;
      }
      expect(caught).toBeInstanceOf(SplitPayerInputError);
      expect(caught).toBeInstanceOf(SplitPayerDuesInputError);
      expect((caught as SplitPayerInputError).code).toBe(code);
    });
  });

  describe('membership standing on calendar dates', () => {
    const TZ = 'America/Port_of_Spain'; // UTC-4, no daylight saving
    const member = { memberId: 'm-1', tierCode: 'FELLOW', duesPaidThrough: '2026-12-17' };

    it('AC-8: paid through 2026-12-17 is ACTIVE and voting on 2026-12-17 in the business zone', () => {
      // 23:59 local on the 17th is 03:59Z on the 18th.
      const s = evaluateMembershipStanding(member, new Date('2026-12-18T03:59:00Z'), 30, { timeZone: TZ });
      expect(s.standing).toBe('ACTIVE');
      expect(s.votingEligible).toBe(true);
      expect(s.daysRemaining).toBe(0);
      expect(evaluateMembershipStanding(member, '2026-12-17', 30).standing).toBe('ACTIVE');
    });

    it('AC-8: GRACE from 2026-12-18 through 2027-01-16, LAPSED on 2027-01-17', () => {
      const at = (iso: string) => evaluateMembershipStanding(member, new Date(iso), 30, { timeZone: TZ });
      expect(at('2026-12-18T04:00:00Z').standing).toBe('GRACE_PERIOD');
      expect(at('2026-12-18T04:00:00Z').votingEligible).toBe(false);
      expect(at('2027-01-17T03:59:00Z').standing).toBe('GRACE_PERIOD');
      expect(at('2027-01-17T04:00:00Z').standing).toBe('LAPSED');
      expect(evaluateMembershipStanding(member, '2027-01-16', 30).standing).toBe('GRACE_PERIOD');
      expect(evaluateMembershipStanding(member, '2027-01-17', 30).standing).toBe('LAPSED');
    });

    it('AC-8: suspended is SUSPENDED whatever the date; no paid-through is LAPSED', () => {
      for (const d of ['2000-01-01', '2026-12-17', '2099-12-31']) {
        expect(evaluateMembershipStanding({ ...member, suspended: true }, d, 30).standing).toBe('SUSPENDED');
      }
      expect(evaluateMembershipStanding({ memberId: 'x', tierCode: 'T' }, '2026-12-17', 30).standing).toBe('LAPSED');
      expect(
        evaluateMembershipStanding({ memberId: 'x', tierCode: 'T', duesPaidThrough: 'not a date' }, '2026-12-17', 30)
          .standing,
      ).toBe('LAPSED');
    });

    it('keeps the Date overload: the reusable-engines sample is still in grace', () => {
      const s = evaluateMembershipStanding(
        { memberId: 'mem-1', tierCode: 'FELLOW', duesPaidThrough: '2026-12-01T00:00:00Z' },
        new Date('2026-12-14T00:00:00Z'),
        30,
      );
      expect(s.standing).toBe('GRACE_PERIOD');
    });

    it('refuses NaN or negative grace days, a bad asOf and an unknown time zone', () => {
      expect(() => evaluateMembershipStanding(member, '2026-12-17', Number.NaN)).toThrow(MembershipInputError);
      expect(() => evaluateMembershipStanding(member, '2026-12-17', -1)).toThrow(MembershipInputError);
      expect(() => evaluateMembershipStanding(member, '2026-02-30', 30)).toThrow(MembershipInputError);
      expect(() => evaluateMembershipStanding(member, new Date('x'), 30)).toThrow(MembershipInputError);
      expect(() => evaluateMembershipStanding(member, new Date(), 30, { timeZone: 'Not/AZone' })).toThrow(
        MembershipInputError,
      );
    });

    it('calendar helpers: zone date, day difference, month addition with month-end clamp', () => {
      expect(calendarDateInZone(new Date('2026-12-18T03:59:00Z'), 'America/Port_of_Spain')).toBe('2026-12-17');
      expect(calendarDaysBetween('2026-12-17', '2027-01-17')).toBe(31);
      expect(addCalendarMonths('2026-01-31', 1)).toBe('2026-02-28');
      expect(addCalendarMonths('2024-01-31', 1)).toBe('2024-02-29');
      expect(addCalendarMonths('2026-12-17', 12)).toBe('2027-12-17');
      expect(isCalendarDate('2026-12-17')).toBe(true);
      expect(isCalendarDate('2026-13-01')).toBe(false);
    });
  });

  describe('continuing education in hundredths', () => {
    const START = new Date('2026-01-01T00:00:00Z');
    const END = new Date('2026-12-31T23:59:59Z');
    const rec = (eventId: string, credits: number, extra: Partial<ContinuingEdRecord> = {}): ContinuingEdRecord => ({
      memberId: 'm-1',
      eventId,
      credits,
      completedAt: '2026-05-10T00:00:00Z',
      ...extra,
    });

    it('AC-11: 0.1 + 0.2 sums to 30 hundredths and shows 0.30', () => {
      const s = summarizeContinuingEducation('m-1', [rec('a', 0.1), rec('b', 0.2)], START, END, 0);
      expect(s.earnedHundredths).toBe(30);
      expect(s.earnedCredits).toBe(0.3);
      expect(formatCreditsHundredths(s.earnedHundredths)).toBe('0.30');
    });

    it('AC-11: the latest corrected record per activity counts, not the first in array order', () => {
      const s = summarizeContinuingEducation(
        'm-1',
        [
          rec('e1', 5, { recordedAt: '2026-06-02T00:00:00Z' }),
          rec('e1', 0.1, { recordedAt: '2026-06-01T00:00:00Z' }),
        ],
        START,
        END,
        0,
      );
      expect(s.earnedHundredths).toBe(500);
      expect(s.eventsCounted).toBe(1);
      // Without recordedAt, a later record in the input is the correction.
      const tie = summarizeContinuingEducation('m-1', [rec('e1', 0.1), rec('e1', 5)], START, END, 0);
      expect(tie.earnedHundredths).toBe(500);
    });

    it('AC-11: reports per-category minimum shortfalls and is not compliant until all are met', () => {
      const s = summarizeContinuingEducation(
        'm-1',
        [rec('a', 10, { category: 'clinical' }), rec('b', 0.5, { category: 'ethics' })],
        START,
        END,
        10,
        { categoryMinimumsHundredths: { ethics: 200, clinical: 500 } },
      );
      expect(s.shortfallHundredths).toBe(0);
      expect(s.categoryShortfalls).toEqual([
        { category: 'clinical', requiredHundredths: 500, earnedHundredths: 1000, shortfallHundredths: 0 },
        { category: 'ethics', requiredHundredths: 200, earnedHundredths: 50, shortfallHundredths: 150 },
      ]);
      expect(s.compliant).toBe(false);
    });

    it('keeps the reusable-engines sample result (duplicate counted once, 20 credits, compliant)', () => {
      const s = summarizeContinuingEducation(
        'm-1',
        [rec('symp', 12.5), rec('symp', 12.5), rec('workshop', 7.5, { completedAt: '2026-10-02T00:00:00Z' })],
        START,
        END,
        20,
      );
      expect(s.earnedCredits).toBe(20);
      expect(s.eventsCounted).toBe(2);
      expect(s.compliant).toBe(true);
    });

    it('ignores other members and records outside the cycle; refuses bad cycles and requirements', () => {
      const s = summarizeContinuingEducation(
        'm-1',
        [rec('a', 1, { memberId: 'm-2' }), rec('b', 1, { completedAt: '2025-12-31T23:59:59Z' }), rec('c', 1)],
        START,
        END,
        0,
      );
      expect(s.earnedHundredths).toBe(100);
      expect(() => summarizeContinuingEducation('m-1', [], END, START, 0)).toThrow(MembershipInputError);
      expect(() => summarizeContinuingEducation('m-1', [], START, END, Number.NaN)).toThrow(MembershipInputError);
      expect(() =>
        summarizeContinuingEducation('m-1', [], START, END, 0, { categoryMinimumsHundredths: { ethics: 1.5 } }),
      ).toThrow(MembershipInputError);
    });
  });

  describe('certificate numbers', () => {
    it('AC-12 (engine): deterministic PREFIX-YYYY-NNNNN text; bad input refused', () => {
      expect(buildCertificateNumber('CME', 2026, 7)).toBe('CME-2026-00007');
      expect(buildCertificateNumber('CME', 2026, 7)).toBe(buildCertificateNumber('CME', 2026, 7));
      expect(buildCertificateNumber('A1', 2027, 123456)).toBe('A1-2027-123456');
      expect(() => buildCertificateNumber('cme', 2026, 1)).toThrow(MembershipInputError);
      expect(() => buildCertificateNumber('CME', 2026, 0)).toThrow(MembershipInputError);
      expect(() => buildCertificateNumber('CME', 26, 1)).toThrow(MembershipInputError);
    });
  });
});
