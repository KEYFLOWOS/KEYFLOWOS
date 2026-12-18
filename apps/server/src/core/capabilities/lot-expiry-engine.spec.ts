/**
 * ATLAS-E5 (packet Claude-RSCH-20261217-E5-r2, LC-D63d): the integer, date-exact lot engine
 * (packages/shared/src/capabilities/lot-expiry-uom.ts, allocateStockLotsFefo and friends).
 *
 * Built to the packet's recommended answers: Q1 = A (whole base units), Q2 = A (expired
 * stock refused; the engine also offers OVERRIDABLE), Q4 = A (sellable through the end of
 * the expiry date in the business time zone).
 *
 *   AC-1  FEFO order, expired lot skipped, non-expiring lot untouched (and under OVERRIDABLE).
 *   AC-2  the date rule in the business time zone; alerts and allocation agree.
 *   AC-3  bad input throws LotEngineError with a code and no input text.
 *   AC-4  units convert by one integer multiplication; remainder split; UNIT_NOT_WHOLE.
 *   testPlan[0]  seeded property test (conservation, never expired/recalled, FEFO order),
 *                time-zone tests in a DST-observing and a non-DST zone.
 */
import { describe, it, expect } from 'vitest';
import {
  allocateStockLotsFefo,
  scanStockLotExpiry,
  stockLotExpirySeverity,
  businessLocalDate,
  daysBetweenDates,
  isValidExpiryDate,
  isValidLotNumber,
  isValidUnitCode,
  isValidUnitLabel,
  normalizeLotNumberKey,
  assertProductUnits,
  toBaseQuantity,
  fromBaseQuantity,
  LotEngineError,
  type StockLot,
  type LotEngineErrorCode,
} from '@keyflow/shared';

const RECEIVED = '2026-11-01T12:00:00.000Z';

function lot(id: string, expiresOn: string | null, quantity: number, extra: Partial<StockLot> = {}): StockLot {
  return { id, lotNumberKey: id.toUpperCase(), expiresOn, receivedAt: RECEIVED, quantity, status: 'AVAILABLE', ...extra };
}

/** Runs `fn`, expects a LotEngineError with `code`, and that its message carries none of `inputs`. */
function expectEngineError(fn: () => unknown, code: LotEngineErrorCode, inputs: readonly string[] = []): void {
  let caught: unknown;
  try {
    fn();
  } catch (e) {
    caught = e;
  }
  expect(caught, `expected LotEngineError ${code}`).toBeInstanceOf(LotEngineError);
  const err = caught as LotEngineError;
  expect(err.code).toBe(code);
  for (const text of inputs) {
    expect(err.message.includes(text), `message must not echo ${JSON.stringify(text)}`).toBe(false);
  }
}

const AC1_LOTS: StockLot[] = [
  lot('A', '2027-01-10', 10),
  lot('B', '2026-12-20', 5),
  lot('C', null, 50),
  lot('D', '2026-12-16', 8),
];

describe('ATLAS-E5 AC-1: FEFO over stored lots', () => {
  it('takes B then A, skips expired D, leaves non-expiring C (expiredPolicy REFUSE, the default)', () => {
    const r = allocateStockLotsFefo(AC1_LOTS, 12, { asOfDate: '2026-12-17' });
    expect(r.allocations).toEqual([
      { lotId: 'B', quantity: 5 },
      { lotId: 'A', quantity: 7 },
    ]);
    expect(r.skipped).toEqual([{ lotId: 'D', reason: 'EXPIRED' }]);
    expect(r.fulfilled).toBe(true);
    expect(r.allocated).toBe(12);
    expect(r.shortfall).toBe(0);
    expect(r.overridableExpired).toEqual([]);
  });

  it('under OVERRIDABLE lists D as overridable and allocates the same B 5, A 7', () => {
    const r = allocateStockLotsFefo(AC1_LOTS, 12, { asOfDate: '2026-12-17', expiredPolicy: 'OVERRIDABLE' });
    expect(r.allocations).toEqual([
      { lotId: 'B', quantity: 5 },
      { lotId: 'A', quantity: 7 },
    ]);
    expect(r.overridableExpired).toEqual(['D']);
    expect(r.skipped).toEqual([]);
  });

  it('takes an expired lot only when the caller names it under OVERRIDABLE', () => {
    const r = allocateStockLotsFefo(AC1_LOTS, 12, {
      asOfDate: '2026-12-17',
      expiredPolicy: 'OVERRIDABLE',
      allowExpiredLotIds: ['D'],
    });
    expect(r.allocations).toEqual([
      { lotId: 'D', quantity: 8 },
      { lotId: 'B', quantity: 4 },
    ]);
    // allowExpiredLotIds means nothing under REFUSE.
    const refused = allocateStockLotsFefo(AC1_LOTS, 12, { asOfDate: '2026-12-17', allowExpiredLotIds: ['D'] });
    expect(refused.allocations.map((a) => a.lotId)).toEqual(['B', 'A']);
  });

  it('reports a shortfall when sellable lots run out, and never takes reserved units', () => {
    const r = allocateStockLotsFefo(
      [lot('X', '2027-02-01', 6, { reserved: 4 }), lot('Y', '2026-12-01', 9)],
      5,
      { asOfDate: '2026-12-17' },
    );
    expect(r.allocations).toEqual([{ lotId: 'X', quantity: 2 }]);
    expect(r.shortfall).toBe(3);
    expect(r.fulfilled).toBe(false);
  });

  it('never allocates a RECALLED, QUARANTINED or WRITTEN_OFF lot (AC-10 engine side)', () => {
    const r = allocateStockLotsFefo(
      [
        lot('R', '2026-12-18', 10, { status: 'RECALLED' }),
        lot('Q', '2026-12-19', 10, { status: 'QUARANTINED' }),
        lot('W', '2026-12-19', 0, { status: 'WRITTEN_OFF' }),
        lot('OK', '2027-06-01', 10),
      ],
      4,
      { asOfDate: '2026-12-17' },
    );
    expect(r.allocations).toEqual([{ lotId: 'OK', quantity: 4 }]);
    expect(r.skipped).toEqual([
      { lotId: 'Q', reason: 'NOT_AVAILABLE' },
      { lotId: 'R', reason: 'NOT_AVAILABLE' },
    ]);
  });

  it('skips a lot inside the minimum remaining shelf life as SHORT_DATED', () => {
    const r = allocateStockLotsFefo(AC1_LOTS, 3, { asOfDate: '2026-12-17', minRemainingShelfLifeDays: 5 });
    expect(r.skipped).toEqual([
      { lotId: 'B', reason: 'SHORT_DATED' },
      { lotId: 'D', reason: 'EXPIRED' },
    ]);
    expect(r.allocations).toEqual([{ lotId: 'A', quantity: 3 }]);
  });

  it('breaks expiry ties by receivedAt, then lot number key, then id', () => {
    const r = allocateStockLotsFefo(
      [
        lot('z2', '2027-01-01', 1, { lotNumberKey: 'B', receivedAt: '2026-10-01T00:00:00Z' }),
        lot('z1', '2027-01-01', 1, { lotNumberKey: 'B', receivedAt: '2026-10-01T00:00:00Z' }),
        lot('a9', '2027-01-01', 1, { lotNumberKey: 'A', receivedAt: '2026-10-01T00:00:00Z' }),
        lot('old', '2027-01-01', 1, { lotNumberKey: 'Z', receivedAt: '2026-09-01T00:00:00Z' }),
      ],
      4,
      { asOfDate: '2026-12-17' },
    );
    expect(r.allocations.map((a) => a.lotId)).toEqual(['old', 'a9', 'z1', 'z2']);
  });
});

describe('ATLAS-E5 AC-2: one date rule, business time zone', () => {
  const zone = 'America/Port_of_Spain';
  const lots = [lot('E', '2026-12-17', 3)];

  it('a lot expiring 2026-12-17 is sellable at 23:30 local on that day', () => {
    const at = new Date('2026-12-18T03:30:00.000Z'); // 23:30 on 17 Dec, UTC-4
    const asOfDate = businessLocalDate(at, zone);
    expect(asOfDate).toBe('2026-12-17');
    expect(allocateStockLotsFefo(lots, 1, { asOfDate }).allocations).toEqual([{ lotId: 'E', quantity: 1 }]);
    const alert = scanStockLotExpiry(lots, { asOfDate });
    expect(alert).toEqual([{ lotId: 'E', expiresOn: '2026-12-17', daysLeft: 0, severity: 'CRITICAL' }]);
  });

  it('and EXPIRED from 00:00 local on 2026-12-18, in both the allocator and the alerts', () => {
    const at = new Date('2026-12-18T04:00:00.000Z'); // 00:00 on 18 Dec, UTC-4
    const asOfDate = businessLocalDate(at, zone);
    expect(asOfDate).toBe('2026-12-18');
    const r = allocateStockLotsFefo(lots, 1, { asOfDate });
    expect(r.allocations).toEqual([]);
    expect(r.skipped).toEqual([{ lotId: 'E', reason: 'EXPIRED' }]);
    expect(scanStockLotExpiry(lots, { asOfDate })).toEqual([
      { lotId: 'E', expiresOn: '2026-12-17', daysLeft: -1, severity: 'EXPIRED' },
    ]);
  });

  it('a date-only expiry is not read as UTC midnight (the old engine expired it at 20:00 local the day before)', () => {
    const at = new Date('2026-12-17T02:00:00.000Z'); // 22:00 on 16 Dec local
    expect(businessLocalDate(at, zone)).toBe('2026-12-16');
    expect(allocateStockLotsFefo(lots, 1, { asOfDate: businessLocalDate(at, zone) }).fulfilled).toBe(true);
  });

  it('follows a DST-observing zone across its change (America/New_York, 8 Mar 2026)', () => {
    const ny = 'America/New_York';
    expect(businessLocalDate(new Date('2026-03-08T04:59:00.000Z'), ny)).toBe('2026-03-07'); // 23:59 EST
    expect(businessLocalDate(new Date('2026-03-08T05:00:00.000Z'), ny)).toBe('2026-03-08'); // 00:00 EST
    expect(businessLocalDate(new Date('2026-03-09T03:59:00.000Z'), ny)).toBe('2026-03-08'); // 23:59 EDT
    expect(businessLocalDate(new Date('2026-03-09T04:00:00.000Z'), ny)).toBe('2026-03-09'); // 00:00 EDT
    const exp = [lot('N', '2026-03-08', 1)];
    expect(allocateStockLotsFefo(exp, 1, { asOfDate: businessLocalDate(new Date('2026-03-09T03:59:00.000Z'), ny) }).fulfilled).toBe(true);
    expect(allocateStockLotsFefo(exp, 1, { asOfDate: businessLocalDate(new Date('2026-03-09T04:00:00.000Z'), ny) }).fulfilled).toBe(false);
  });

  it('an unknown time zone is BAD_OPTIONS without echoing it', () => {
    expectEngineError(() => businessLocalDate(new Date(), 'Mars/Olympus_Mons'), 'BAD_OPTIONS', ['Mars', 'Olympus']);
  });

  it('severity windows: WARNING, CRITICAL, OK, and none for a non-expiring lot', () => {
    expect(stockLotExpirySeverity('2027-01-31', '2026-12-17', { warningDays: 60, criticalDays: 14 })).toEqual({ daysLeft: 45, severity: 'WARNING' });
    expect(stockLotExpirySeverity('2026-12-31', '2026-12-17', { warningDays: 60, criticalDays: 14 })).toEqual({ daysLeft: 14, severity: 'CRITICAL' });
    expect(stockLotExpirySeverity('2027-06-01', '2026-12-17')).toEqual({ daysLeft: 166, severity: 'OK' });
    expect(stockLotExpirySeverity(null, '2026-12-17')).toBeNull();
    expect(daysBetweenDates('2026-12-17', '2027-12-17')).toBe(365);
  });
});

describe('ATLAS-E5 AC-3: input errors carry a code and no input text', () => {
  const ok = { asOfDate: '2026-12-17' };

  it('expiresOn 31/12/2025 is BAD_DATE, never "non-expiring"', () => {
    expectEngineError(() => allocateStockLotsFefo([lot('a', '31/12/2025', 5)], 1, ok), 'BAD_DATE', ['31/12/2025', '2025']);
    expectEngineError(() => scanStockLotExpiry([lot('a', '31/12/2025', 5)], ok), 'BAD_DATE', ['31/12/2025']);
    expectEngineError(() => allocateStockLotsFefo([lot('a', '2026-02-30', 5)], 1, ok), 'BAD_DATE', ['2026-02-30']);
    expectEngineError(() => allocateStockLotsFefo([lot('a', '1999-12-31', 5)], 1, ok), 'BAD_DATE', ['1999']);
  });

  it("quantity '7', NaN, -1 and 1.5 base units are BAD_QUANTITY", () => {
    expectEngineError(() => allocateStockLotsFefo([lot('a', null, '7' as unknown as number)], 1, ok), 'BAD_QUANTITY', ['7']);
    expectEngineError(() => allocateStockLotsFefo([lot('a', null, Number.NaN)], 1, ok), 'BAD_QUANTITY', ['NaN']);
    expectEngineError(() => allocateStockLotsFefo([lot('a', null, -1)], 1, ok), 'BAD_QUANTITY', ['-1']);
    expectEngineError(() => allocateStockLotsFefo([lot('a', null, 1.5)], 1, ok), 'BAD_QUANTITY', ['1.5']);
    expectEngineError(() => allocateStockLotsFefo([lot('a', null, 5)], 1.5, ok), 'BAD_QUANTITY', ['1.5']);
    expectEngineError(() => toBaseQuantity(1.5, 'each', [{ code: 'each', baseMultiple: 1 }]), 'BAD_QUANTITY', ['1.5']);
  });

  it('duplicate lot ids are DUPLICATE_LOT (the old engine allocated them twice)', () => {
    expectEngineError(() => allocateStockLotsFefo([lot('dup-lot-77', null, 5), lot('dup-lot-77', null, 5)], 1, ok), 'DUPLICATE_LOT', ['dup-lot-77']);
  });

  it('criticalDays above warningDays is BAD_OPTIONS', () => {
    expectEngineError(() => scanStockLotExpiry([], { asOfDate: '2026-12-17', warningDays: 10, criticalDays: 30 }), 'BAD_OPTIONS', ['30']);
    expectEngineError(() => stockLotExpirySeverity('2027-01-01', '2026-12-17', { warningDays: 5, criticalDays: 6 }), 'BAD_OPTIONS');
  });

  it('a bad asOfDate, policy or status is refused with a code', () => {
    expectEngineError(() => allocateStockLotsFefo([], 1, { asOfDate: 'yesterday' }), 'BAD_DATE', ['yesterday']);
    expectEngineError(() => allocateStockLotsFefo([], 1, { asOfDate: '2026-12-17', expiredPolicy: 'SELL' as 'REFUSE' }), 'BAD_OPTIONS', ['SELL']);
    expectEngineError(() => allocateStockLotsFefo([lot('a', null, 1, { status: 'GONE' as 'AVAILABLE' })], 1, ok), 'BAD_STATUS', ['GONE']);
  });
});

describe('ATLAS-E5 AC-4: units are exact integer multiples of the base unit', () => {
  const units = [
    { code: 'each', baseMultiple: 1 },
    { code: 'box', baseMultiple: 24 },
    { code: 'case', baseMultiple: 288 },
  ];

  it('receive 2 case + 3 box = 648 each; sell 1 box leaves 624', () => {
    assertProductUnits('each', units);
    const received = toBaseQuantity(2, 'case', units) + toBaseQuantity(3, 'box', units);
    expect(received).toBe(648);
    expect(received - toBaseQuantity(1, 'box', units)).toBe(624);
  });

  it('fromBase(300, case) with remainder is 1 case + 12 each; without it UNIT_NOT_WHOLE', () => {
    expect(fromBaseQuantity(300, 'case', units, { remainder: true })).toEqual([
      { unitCode: 'case', quantity: 1 },
      { unitCode: 'each', quantity: 12 },
    ]);
    expectEngineError(() => fromBaseQuantity(300, 'case', units), 'UNIT_NOT_WHOLE', ['300', 'case']);
    expect(fromBaseQuantity(576, 'case', units)).toEqual([{ unitCode: 'case', quantity: 2 }]);
    expect(fromBaseQuantity(12, 'case', units, { remainder: true })).toEqual([{ unitCode: 'each', quantity: 12 }]);
  });

  it('round trips are exact (the old float engine returned 0.999996)', () => {
    for (const q of [1, 7, 12, 288, 10_000]) {
      expect(fromBaseQuantity(toBaseQuantity(q, 'case', units), 'case', units)).toEqual([{ unitCode: 'case', quantity: q }]);
    }
  });

  it('a unit not on the product is UNIT_UNKNOWN without echoing it', () => {
    expectEngineError(() => toBaseQuantity(1, 'icd-10: h90.3', units), 'UNIT_UNKNOWN', ['icd', 'h90']);
  });

  it('refuses an inconsistent unit list: two base units, base code mismatch, zero or fractional multiples, duplicates', () => {
    expectEngineError(() => assertProductUnits('each', [{ code: 'each', baseMultiple: 1 }, { code: 'pc', baseMultiple: 1 }]), 'UNIT_MISMATCH');
    expectEngineError(() => assertProductUnits('each', [{ code: 'g', baseMultiple: 1 }]), 'UNIT_MISMATCH');
    expectEngineError(() => assertProductUnits('each', [{ code: 'each', baseMultiple: 1 }, { code: 'box', baseMultiple: 0 }]), 'BAD_UNITS');
    expectEngineError(() => assertProductUnits('each', [{ code: 'each', baseMultiple: 1 }, { code: 'box', baseMultiple: 2.5 }]), 'BAD_UNITS');
    expectEngineError(() => assertProductUnits('each', [{ code: 'each', baseMultiple: 1 }, { code: 'each', baseMultiple: 4 }]), 'BAD_UNITS');
    expectEngineError(() => assertProductUnits('Each', [{ code: 'Each', baseMultiple: 1 }]), 'BAD_UNITS');
  });

  it('part units through a small base: 2.5 m of cable is 250 cm', () => {
    const cable = [{ code: 'cm', baseMultiple: 1 }, { code: 'm', baseMultiple: 100 }];
    assertProductUnits('cm', cable);
    expect(toBaseQuantity(2, 'm', cable) + toBaseQuantity(50, 'cm', cable)).toBe(250);
    expect(fromBaseQuantity(250, 'm', cable, { remainder: true })).toEqual([
      { unitCode: 'm', quantity: 2 },
      { unitCode: 'cm', quantity: 50 },
    ]);
  });
});

describe('ATLAS-E5 validation patterns (spec.validation)', () => {
  it('lot numbers: 1-40 of [A-Za-z0-9./_-]; "ICD-10: H90.3" is refused', () => {
    expect(isValidLotNumber('LOT-2026/12.A_1')).toBe(true);
    expect(isValidLotNumber('ICD-10: H90.3')).toBe(false);
    expect(isValidLotNumber('a=b')).toBe(false);
    expect(isValidLotNumber('')).toBe(false);
    expect(isValidLotNumber('x'.repeat(41))).toBe(false);
    expect(normalizeLotNumberKey('  ab-12 ')).toBe('AB-12');
  });

  it('unit codes and labels', () => {
    expect(isValidUnitCode('case')).toBe(true);
    expect(isValidUnitCode('Case')).toBe(false);
    expect(isValidUnitCode('a'.repeat(17))).toBe(false);
    expect(isValidUnitLabel('Box (24)')).toBe(true);
    expect(isValidUnitLabel('   ')).toBe(false);
    expect(isValidUnitLabel('dx: H90.3')).toBe(false);
  });

  it('expiry dates are YYYY-MM-DD within 2000..2100', () => {
    expect(isValidExpiryDate('2026-12-17')).toBe(true);
    expect(isValidExpiryDate('2026-12-17T00:00:00Z')).toBe(false);
    expect(isValidExpiryDate('2101-01-01')).toBe(false);
  });
});

/** mulberry32: a small seeded generator so the property test replays exactly. */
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

describe('ATLAS-E5 testPlan[0]: seeded property test over random lots and requests', () => {
  it('conserves quantity, never takes expired/recalled/reserved units, and keeps FEFO order', () => {
    const rnd = seeded(20261217);
    const statuses = ['AVAILABLE', 'AVAILABLE', 'AVAILABLE', 'QUARANTINED', 'RECALLED', 'DEPLETED'] as const;
    const asOfDate = '2026-12-17';
    let runs = 0;
    for (let run = 0; run < 400; run += 1) {
      const n = Math.floor(rnd() * 8);
      const lots: StockLot[] = [];
      for (let i = 0; i < n; i += 1) {
        const quantity = Math.floor(rnd() * 30);
        const reserved = Math.floor(rnd() * (quantity + 1));
        const offset = Math.floor(rnd() * 120) - 30;
        const expiresOn =
          rnd() < 0.2 ? null : new Date(Date.UTC(2026, 11, 17 + offset)).toISOString().slice(0, 10);
        lots.push({
          id: `L${i}`,
          lotNumberKey: `K${Math.floor(rnd() * 4)}`,
          expiresOn,
          receivedAt: new Date(Date.UTC(2026, 0, 1 + Math.floor(rnd() * 300))).toISOString(),
          quantity,
          reserved,
          status: statuses[Math.floor(rnd() * statuses.length)],
        });
      }
      const request = Math.floor(rnd() * 80);
      const r = allocateStockLotsFefo(lots, request, { asOfDate });
      runs += 1;

      const taken = r.allocations.reduce((s, a) => s + a.quantity, 0);
      expect(taken + r.shortfall).toBe(request);
      expect(taken).toBe(r.allocated);

      const byId = new Map(lots.map((l) => [l.id, l] as const));
      let prevExpiry: string | null | undefined;
      for (const a of r.allocations) {
        const l = byId.get(a.lotId)!;
        expect(a.quantity).toBeGreaterThan(0);
        expect(Number.isSafeInteger(a.quantity)).toBe(true);
        expect(a.quantity).toBeLessThanOrEqual(l.quantity - (l.reserved ?? 0));
        expect(l.status).toBe('AVAILABLE');
        if (l.expiresOn !== null) expect(l.expiresOn >= asOfDate).toBe(true);
        // monotone in expiresOn, non-expiring last
        if (prevExpiry !== undefined) {
          if (prevExpiry === null) expect(l.expiresOn).toBeNull();
          else if (l.expiresOn !== null) expect(l.expiresOn >= prevExpiry).toBe(true);
        }
        prevExpiry = l.expiresOn;
      }
      // a shortfall means every sellable unit was taken
      if (r.shortfall > 0) {
        const sellable = lots
          .filter((l) => l.status === 'AVAILABLE' && (l.expiresOn === null || l.expiresOn >= asOfDate))
          .reduce((s, l) => s + l.quantity - (l.reserved ?? 0), 0);
        expect(taken).toBe(sellable);
      }
    }
    expect(runs).toBe(400);
  });
});
