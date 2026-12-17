/**
 * ATLAS-E3 (LC-D57d engine E3, CAP-CREDENTIALS-RESOURCES-COMMISSIONS): engine changes EC1-EC9.
 *
 * Each block pins one engine change from packet Claude-RSCH-20261217-E3-r3 spec.engineChanges,
 * including the probe cases the packet recorded against the engine before the change
 * (P2-P6, C1-C7): an unparseable expiry, a credential expiring later the same day, unverified
 * records, two valid records, out-of-range tier rates, per-slice rounding and fractional inputs.
 * Pure functions: no database, no network.
 */
import { describe, it, expect } from 'vitest';
import {
  evaluateStaffCredentials,
  filterCredentialedWorkers,
  computeCommissionSplit,
  reverseCommissionSplit,
  selectResourceSet,
  localDayNumber,
  CommissionInputError,
  type StaffCredentialRecord,
  type SchedulableResource,
  type ResourceBusyInterval,
} from '@keyflow/shared';

const AS_OF = new Date('2026-12-14T00:00:00Z');
const rec = (over: Partial<StaffCredentialRecord>): StaffCredentialRecord => ({
  staffId: 's1',
  credentialCode: 'lic',
  verified: true,
  ...over,
});

/** Small deterministic PRNG (mulberry32) so the property sweeps replay exactly. */
function prng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('E3 engine: credential gate (EC1-EC4)', () => {
  it('EC1 (probe P6): an unparseable expiry is INVALID_DATE and blocks (was VALID)', () => {
    const res = evaluateStaffCredentials('s1', [rec({ expiresAt: 'not-a-date' })], ['lic'], AS_OF);
    expect(res.eligible).toBe(false);
    expect(res.checks[0].status).toBe('INVALID_DATE');
    expect(res.blockingCodes).toEqual(['lic']);
    // A calendar date that rolls over is unparseable too.
    expect(evaluateStaffCredentials('s1', [rec({ expiresAt: '2027-02-30' })], ['lic'], AS_OF).checks[0].status).toBe('INVALID_DATE');
  });

  it('EC2 (probes P2, P5): verified must be true; unverified-only records are UNVERIFIED and block', () => {
    const undef = evaluateStaffCredentials('s1', [rec({ verified: undefined, expiresAt: '2027-12-31' })], ['lic'], AS_OF);
    expect(undef.eligible).toBe(false);
    expect(undef.checks[0].status).toBe('UNVERIFIED');
    const both = evaluateStaffCredentials(
      's1',
      [rec({ verified: false, expiresAt: '2027-12-31' }), rec({ verified: undefined })],
      ['lic'],
      AS_OF,
    );
    expect(both.checks[0]).toEqual({ staffId: 's1', credentialCode: 'lic', status: 'UNVERIFIED', daysUntilExpiry: null });
    // A verified record next to an unverified one counts.
    expect(
      evaluateStaffCredentials('s1', [rec({ verified: false }), rec({ expiresAt: '2027-12-31' })], ['lic'], AS_OF).eligible,
    ).toBe(true);
  });

  it('EC3 (probe P3): a credential expiring later today is still valid today, and expired tomorrow', () => {
    const in12h = new Date(AS_OF.getTime() + 12 * 3_600_000);
    const today = evaluateStaffCredentials('s1', [rec({ expiresAt: in12h })], ['lic'], AS_OF);
    expect(today.eligible).toBe(true);
    expect(today.checks[0]).toMatchObject({ status: 'EXPIRING_SOON', daysUntilExpiry: 0 });

    // AC2 at engine level: expiry day D allows D and refuses D+1.
    const d = [rec({ expiresAt: '2026-12-20' })];
    expect(evaluateStaffCredentials('s1', d, ['lic'], new Date('2026-12-20T23:30:00Z')).eligible).toBe(true);
    expect(evaluateStaffCredentials('s1', d, ['lic'], new Date('2026-12-21T00:00:00Z')).eligible).toBe(false);
  });

  it('EC3: the calendar day is the business time zone (west and east of UTC)', () => {
    const d = [rec({ expiresAt: '2026-12-14' })];
    // 02:00Z on the 15th is still the 14th in Port of Spain (UTC-4): allowed there, refused in UTC.
    const lateEvening = new Date('2026-12-15T02:00:00Z');
    expect(evaluateStaffCredentials('s1', d, ['lic'], lateEvening, 30, 'America/Port_of_Spain').eligible).toBe(true);
    expect(evaluateStaffCredentials('s1', d, ['lic'], lateEvening).eligible).toBe(false);
    // 20:00Z on the 14th is already the 15th in Auckland (UTC+13 in December): refused there, allowed in UTC.
    const evening = new Date('2026-12-14T20:00:00Z');
    expect(evaluateStaffCredentials('s1', d, ['lic'], evening, 30, 'Pacific/Auckland').eligible).toBe(false);
    expect(evaluateStaffCredentials('s1', d, ['lic'], evening).eligible).toBe(true);
    expect(localDayNumber(evening, 'Pacific/Auckland') - localDayNumber(evening)).toBe(1);
    // An unknown zone is refused, not silently replaced by another clock.
    expect(() => evaluateStaffCredentials('s1', d, ['lic'], evening, 30, 'Not/AZone')).toThrow(RangeError);
  });

  it('EC4 (probe P4): status and days come from the latest-expiring valid record, in any order', () => {
    const a = rec({ expiresAt: '2027-10-10' });
    const b = rec({ expiresAt: '2027-02-11' });
    for (const creds of [[a, b], [b, a]]) {
      const res = evaluateStaffCredentials('s1', creds, ['lic'], AS_OF);
      expect(res.checks[0]).toMatchObject({ status: 'VALID', daysUntilExpiry: 300 });
    }
    // No expiry beats any date.
    expect(evaluateStaffCredentials('s1', [b, rec({ expiresAt: null })], ['lic'], AS_OF).checks[0]).toMatchObject({
      status: 'VALID',
      daysUntilExpiry: null,
    });
    // An expired record never hides a valid one.
    expect(evaluateStaffCredentials('s1', [rec({ expiresAt: '2026-01-01' }), b], ['lic'], AS_OF).eligible).toBe(true);
  });

  it('MISSING and EXPIRED still block; codes are matched trimmed and case-insensitively; other staff never count', () => {
    const res = evaluateStaffCredentials(
      's1',
      [rec({ credentialCode: ' LIC ', expiresAt: '2026-12-13' }), rec({ staffId: 's2', credentialCode: 'cpr', expiresAt: null })],
      ['lic', 'cpr'],
      AS_OF,
    );
    expect(res.checks.map((c) => c.status)).toEqual(['EXPIRED', 'MISSING']);
    expect(res.blockingCodes).toEqual(['lic', 'cpr']);
  });

  it('filterCredentialedWorkers excludes the same workers the gate refuses', () => {
    const workers = [
      { id: 's1', skills: [], territories: [], availability: [], maxJobs: 1 },
      { id: 's2', skills: [], territories: [], availability: [], maxJobs: 1 },
    ];
    const out = filterCredentialedWorkers(
      workers,
      [rec({ expiresAt: '2027-01-01' }), rec({ staffId: 's2', verified: undefined })],
      ['lic'],
      AS_OF,
    );
    expect(out.eligibleWorkers.map((w) => w.id)).toEqual(['s1']);
    expect(out.excluded).toEqual([{ workerId: 's2', blockingCodes: ['lic'] }]);
  });
});

describe('E3 engine: commission split (EC5-EC7)', () => {
  it('EC5 (probes C1-C4): out-of-range rates, unsorted tiers and non-integer amounts throw instead of clamping or truncating', () => {
    const bad = [
      { grossAmountMinor: 10_000, flatRateBps: 15_000 },
      { grossAmountMinor: 10_000, flatRateBps: -5_000 },
      { grossAmountMinor: 10_000, flatRateBps: 45.5 },
      { grossAmountMinor: 10_000, tiers: [{ fromMinor: 0, rateBps: 15_000 }] },
      { grossAmountMinor: 10_000, flatRateBps: 15_000, tiers: [{ fromMinor: 0, rateBps: 4_500 }] },
      { grossAmountMinor: 10_000, tiers: [{ fromMinor: 0, rateBps: -5_000 }] },
      { grossAmountMinor: 10_000, tiers: [{ fromMinor: 500, rateBps: 100 }, { fromMinor: 0, rateBps: 100 }] },
      { grossAmountMinor: 10_000, tiers: [{ fromMinor: 0, rateBps: 100 }, { fromMinor: 0, rateBps: 200 }] },
      { grossAmountMinor: 100.5, flatRateBps: 4_500 },
      { grossAmountMinor: 10_000, deductionMinor: 0.25, flatRateBps: 4_500 },
      { grossAmountMinor: 10_000, priorPeriodNetMinor: 1.5, tiers: [{ fromMinor: 0, rateBps: 100 }] },
      { grossAmountMinor: -100, flatRateBps: 4_500 },
      { grossAmountMinor: Number.MAX_SAFE_INTEGER + 2, flatRateBps: 4_500 },
    ];
    for (const input of bad) {
      expect(() => computeCommissionSplit(input), JSON.stringify(input)).toThrow(CommissionInputError);
    }
  });

  it('EC6 (probe C6): one rounding over all tier slices, so splitting a flat rate into tiers pays the same', () => {
    const tiered = computeCommissionSplit({
      grossAmountMinor: 3,
      tiers: [
        { fromMinor: 0, rateBps: 5_000 },
        { fromMinor: 1, rateBps: 5_000 },
        { fromMinor: 2, rateBps: 5_000 },
      ],
    });
    const flat = computeCommissionSplit({ grossAmountMinor: 3, flatRateBps: 5_000 });
    expect(tiered.providerPayoutMinor).toBe(2);
    expect(flat.providerPayoutMinor).toBe(2);
    expect(tiered.houseShareMinor).toBe(1);
  });

  it('EC6: hand-computed tier table with period-to-date carry (AC8 engine level)', () => {
    const tiers = [
      { fromMinor: 0, rateBps: 4_000 },
      { fromMinor: 100_000, rateBps: 5_000 },
      { fromMinor: 250_000, rateBps: 6_000 },
    ];
    // Prior 90,000; this line 200,000 => 10,000 @40% + 150,000 @50% + 40,000 @60% = 4,000 + 75,000 + 24,000.
    const r = computeCommissionSplit({ grossAmountMinor: 200_000, tiers, priorPeriodNetMinor: 90_000 });
    expect(r.providerPayoutMinor).toBe(103_000);
    expect(r.houseShareMinor).toBe(97_000);
    // Odd cent: 333 @ 45% = 149.85 => payout 150, house 183.
    const odd = computeCommissionSplit({ grossAmountMinor: 333, flatRateBps: 4_500 });
    expect([odd.providerPayoutMinor, odd.houseShareMinor]).toEqual([150, 183]);
    // Existing salon example keeps its result.
    const salon = computeCommissionSplit({
      grossAmountMinor: 25_000,
      deductionMinor: 1_500,
      tiers: [
        { fromMinor: 0, rateBps: 4_500 },
        { fromMinor: 20_000, rateBps: 5_500 },
      ],
    });
    expect(salon.providerPayoutMinor).toBe(10_925);
  });

  it('property: payout + house + deduction = gross, all non-negative, over random integer inputs', () => {
    const rnd = prng(20261217);
    for (let i = 0; i < 5_000; i++) {
      const gross = Math.floor(rnd() * 10_000_000);
      const deduction = Math.floor(rnd() * 1_000_000);
      const prior = Math.floor(rnd() * 500_000);
      const useTiers = rnd() < 0.5;
      const input = useTiers
        ? {
            grossAmountMinor: gross,
            deductionMinor: deduction,
            priorPeriodNetMinor: prior,
            tiers: [
              { fromMinor: 0, rateBps: Math.floor(rnd() * 10_001) },
              { fromMinor: 1 + Math.floor(rnd() * 100_000), rateBps: Math.floor(rnd() * 10_001) },
              { fromMinor: 200_001 + Math.floor(rnd() * 100_000), rateBps: Math.floor(rnd() * 10_001) },
            ],
          }
        : { grossAmountMinor: gross, deductionMinor: deduction, flatRateBps: Math.floor(rnd() * 10_001) };
      const r = computeCommissionSplit(input);
      expect(r.providerPayoutMinor + r.houseShareMinor + r.deductionMinor).toBe(gross);
      expect(r.providerPayoutMinor).toBeGreaterThanOrEqual(0);
      expect(r.houseShareMinor).toBeGreaterThanOrEqual(0);
      expect(Number.isSafeInteger(r.providerPayoutMinor)).toBe(true);
    }
  });

  it('EC7: a reversal negates the accrual exactly; accrual + reversal is zero in every amount', () => {
    const rnd = prng(7);
    for (let i = 0; i < 500; i++) {
      const accrual = computeCommissionSplit({
        grossAmountMinor: Math.floor(rnd() * 5_000_000),
        deductionMinor: Math.floor(rnd() * 50_000),
        flatRateBps: Math.floor(rnd() * 10_001),
      });
      const reversal = reverseCommissionSplit(accrual);
      expect(accrual.grossAmountMinor + reversal.grossAmountMinor).toBe(0);
      expect(accrual.deductionMinor + reversal.deductionMinor).toBe(0);
      expect(accrual.commissionableMinor + reversal.commissionableMinor).toBe(0);
      expect(accrual.providerPayoutMinor + reversal.providerPayoutMinor).toBe(0);
      expect(accrual.houseShareMinor + reversal.houseShareMinor).toBe(0);
      expect(reversal.effectiveRateBps).toBe(accrual.effectiveRateBps);
    }
    // The split itself never goes negative; an unbalanced record is refused.
    expect(() => computeCommissionSplit({ grossAmountMinor: -1, flatRateBps: 1 })).toThrow(CommissionInputError);
    expect(() =>
      reverseCommissionSplit({
        grossAmountMinor: 100,
        deductionMinor: 0,
        commissionableMinor: 100,
        providerPayoutMinor: 60,
        houseShareMinor: 30,
        effectiveRateBps: 6_000,
      }),
    ).toThrow(CommissionInputError);
  });
});

describe('E3 engine: resource-set selection (EC8)', () => {
  const resources: SchedulableResource[] = [
    { id: 'booth-b', kind: 'booth' },
    { id: 'booth-a', kind: 'Booth' },
    { id: 'booth-c', kind: 'booth', active: false },
    { id: 'van-1', kind: 'van' },
  ];
  const window = { start: '2026-12-14T10:00:00Z', end: '2026-12-14T11:00:00Z' };

  it('picks one free active resource per kind: lowest load, then id', () => {
    const busy: ResourceBusyInterval[] = [
      { resourceId: 'booth-a', start: '2026-12-14T08:00:00Z', end: '2026-12-14T09:00:00Z' },
    ];
    const r = selectResourceSet(['booth', 'van'], resources, busy, window);
    expect(r.ok).toBe(true);
    expect(r.assignments).toEqual([
      { kind: 'booth', resourceId: 'booth-b' },
      { kind: 'van', resourceId: 'van-1' },
    ]);
    expect(selectResourceSet(['booth'], resources, [], window).assignments[0].resourceId).toBe('booth-a');
  });

  it('reports a reason per missing kind; overlapping and unreadable busy intervals block; inactive never chosen', () => {
    const busy: ResourceBusyInterval[] = [
      { resourceId: 'booth-a', start: '2026-12-14T10:30:00Z', end: '2026-12-14T11:30:00Z' },
      { resourceId: 'booth-b', start: 'garbage', end: '2026-12-14T09:00:00Z' },
    ];
    const r = selectResourceSet(['booth', 'chair'], resources, busy, window);
    expect(r.ok).toBe(false);
    expect(r.assignments).toEqual([]);
    expect(r.missing).toEqual([
      { kind: 'booth', reason: 'ALL_BUSY' },
      { kind: 'chair', reason: 'NO_RESOURCE_OF_KIND' },
    ]);
    // Back-to-back is not an overlap.
    const adjacent = selectResourceSet(['van'], resources, [{ resourceId: 'van-1', start: '2026-12-14T09:00:00Z', end: '2026-12-14T10:00:00Z' }], window);
    expect(adjacent.ok).toBe(true);
    // A kind listed twice needs two distinct resources.
    expect(selectResourceSet(['booth', 'booth'], resources, [], window).assignments.map((a) => a.resourceId)).toEqual(['booth-a', 'booth-b']);
    expect(selectResourceSet(['booth', 'booth', 'booth'], resources, [], window).missing).toEqual([{ kind: 'booth', reason: 'ALL_BUSY' }]);
    expect(() => selectResourceSet(['van'], resources, [], { start: window.end, end: window.start })).toThrow(RangeError);
  });

  it('is deterministic for shuffled resources and busy lists', () => {
    const many: SchedulableResource[] = Array.from({ length: 12 }, (_, i) => ({ id: `r${String(i).padStart(2, '0')}`, kind: i % 2 ? 'chair' : 'room' }));
    const busy: ResourceBusyInterval[] = [
      { resourceId: 'r00', start: '2026-12-14T07:00:00Z', end: '2026-12-14T08:00:00Z' },
      { resourceId: 'r01', start: '2026-12-14T10:15:00Z', end: '2026-12-14T10:45:00Z' },
      { resourceId: 'r02', start: '2026-12-14T12:00:00Z', end: '2026-12-14T13:00:00Z' },
    ];
    const expected = selectResourceSet(['room', 'chair', 'room'], many, busy, window);
    const rnd = prng(42);
    const shuffle = <T,>(xs: T[]) => {
      const a = [...xs];
      for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(rnd() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
      }
      return a;
    };
    for (let i = 0; i < 50; i++) {
      expect(selectResourceSet(['room', 'chair', 'room'], shuffle(many), shuffle(busy), window)).toEqual(expected);
    }
    expect(expected.assignments).toEqual([
      { kind: 'room', resourceId: 'r04' },
      { kind: 'chair', resourceId: 'r03' },
      { kind: 'room', resourceId: 'r06' },
    ]);
  });
});
