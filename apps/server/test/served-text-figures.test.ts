/**
 * FU-SERVER-TEST-TS-FIGURES-SWEEP round 1 (correctness review MAJOR; security LOW-2).
 *
 *   PO-04 (pending-owed-server.integration.test.ts) checked `JSON.stringify(fc)` does not contain '999', the DRAFT
 *   invoice's total, but RevenueForecastService.compute stamps `generatedAt: now.toISOString()`: a run at `….999Z`
 *   failed with no figure served. Now the check reads the forecast without generatedAt (asserted an ISO time on its
 *   own), and every other '999', at any depth, is still caught.
 *   KAG (key-action-genome-projection.integration.test.ts): FIGURES caught `31.7%` only, so a bare
 *   `"grossMarginPercent":31.7` (the evoFin proposal's patch) passed. Now 31.7 is also matched alone (figure-alone.js).
 */
import { describe, it, expect } from 'vitest';
import { withoutFields } from './helpers/without-fields.js';
import { FIGURES as KAG_FIGURES } from './helpers/key-action-genome-figures.js';

/** A forecast shaped as RevenueForecastService.compute returns it, with no DRAFT figure in it. */
const forecast = (generatedAt: string, extra: Record<string, unknown> = {}) => ({
  businessId: 'v86a_biz', currency: 'TTD', generatedAt, horizonDays: 90, totalExpected: 750, totalBest: 750, totalWorst: 500,
  buckets: [{ date: '2026-12-05', expected: 750, best: 750, worst: 500, fromInvoices: 750, fromQuotes: 0, fromRecurring: 0 }],
  inputs: { openInvoices: 2, openInvoiceTotal: 750, acceptedQuotes: 0, acceptedQuoteTotal: 0, activeRecurring: 0, monthlyRecurringEstimate: 0, avgPaymentDays: 30, paymentDayStdev: 0 },
  ...extra,
});

describe('PO-04: the forecast is checked for 999 without its clock', () => {
  it('CONTROL: the check before this packet fails on a forecast stamped ….999Z with no 999 figure in it', () => {
    expect(JSON.stringify(forecast('2026-12-05T17:51:54.999Z'))).toContain('999');
  });

  it('a forecast stamped ….999Z (or 19:59:59.999) carries no 999 once its clock is left out', () => {
    for (const at of ['2026-12-05T17:51:54.999Z', '2026-12-05T19:59:59.999Z', '1999-12-31T23:59:59.999Z']) {
      expect(withoutFields(forecast(at), ['generatedAt']), at).not.toContain('999');
    }
  });

  it('every real 999, at any depth and in any field but the clock, is still caught', () => {
    const at = '2026-12-05T17:51:54.338Z';
    expect(withoutFields(forecast(at, { totalExpected: 999 }), ['generatedAt'])).toContain('999');
    expect(withoutFields(forecast(at, { totalExpected: 1749.999 }), ['generatedAt'])).toContain('999');
    const bucketLeak = forecast(at);
    bucketLeak.buckets[0].fromInvoices = 1749;
    bucketLeak.buckets.push({ date: '2026-12-06', expected: 999, best: 999, worst: 999, fromInvoices: 999, fromQuotes: 0, fromRecurring: 0 });
    expect(withoutFields(bucketLeak, ['generatedAt'])).toContain('999');
    expect(withoutFields(forecast(at, { inputs: { openInvoiceTotal: 1749, draft: '999' } }), ['generatedAt'])).toContain('999');
    // A figure in a nested field named like the clock is a figure: only the top-level clock is left out.
    expect(withoutFields(forecast(at, { inputs: { generatedAt: 999 } }), ['generatedAt'])).toContain('999');
  });

  it('nothing but the named fields is left out', () => {
    const fc = forecast('2026-12-05T17:51:54.338Z');
    const { generatedAt: _g, ...rest } = fc;
    void _g;
    expect(JSON.parse(withoutFields(fc, ['generatedAt']))).toEqual(rest);
  });
});

describe('KAG FIGURES: 31.7 as a bare JSON value is a leak (security LOW-2)', () => {
  it('CONTROL: the pattern before this packet misses "grossMarginPercent":31.7', () => {
    expect(JSON.stringify({ grossMarginPercent: 31.7 })).not.toMatch(/8,?765\.43|31\.7%|4,?500\.25|TTD 912/);
  });

  it('catches the evoFin patch, 31.7 in text and every earlier figure', () => {
    for (const leak of [
      JSON.stringify({ grossMarginPercent: 31.7, pricingModel: 'retainer' }), JSON.stringify([31.7]), '{"m":"31.70"}',
      'Gross margin moved to 31.7%', 'TTD 8,765.43', '8765.43', '4,500.25', '4500.25', 'Maria owes TTD 912',
    ]) expect(leak).toMatch(KAG_FIGURES);
  });

  it('never matches a clock or a longer number', () => {
    for (const at of ['2026-12-05T17:51:31.700Z', '2026-12-05T17:51:31.7Z', '2026-12-05 17:51:31.7+00']) {
      expect(JSON.stringify({ createdAt: at, updatedAt: at }), at).not.toMatch(KAG_FIGURES);
    }
    expect(JSON.stringify({ a: 131.7, b: 31.75 })).not.toMatch(KAG_FIGURES);
  });
});
