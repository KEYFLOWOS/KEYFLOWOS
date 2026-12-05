/**
 * FU-SERVER-TEST-TS-FIGURES-SWEEP: the figure patterns books-read-scope.integration.test.ts uses to prove a refused
 * Books read served no revenue or cash figure, and the shared rule they and genome-leak-figures.js now use.
 *
 * Before this packet the patterns matched `54\.33` and `12\.34` anywhere, so a 403 body stamped
 * `…T17:51:54.338Z` failed BRS-02 with no figure in it (the #492 merge-queue run, server shard 3/4, 2026-12-05):
 * a false red by the wall clock. `12\.34` had the same flaw (`…T12:12:12.341Z`), so far worked around by
 * servedFigures dropping the envelope's timestamp. Now each figure, with any trailing zeros, is matched only where it is
 * not part of a longer number and does not stand right after a clock's `HH:MM:` (test/helpers/figure-alone.js).
 */
import { describe, it, expect } from 'vitest';
import { alone } from './helpers/figure-alone.js';
import {
  FIGURES,
  ADJUSTED_FIGURES,
  REFUSED_READ_TEXT,
  SIBLING_TEXT,
  OWNER_TEXT,
} from './helpers/books-read-figures.js';

const ALL = { FIGURES, ADJUSTED_FIGURES, REFUSED_READ_TEXT, SIBLING_TEXT, OWNER_TEXT };
/** The 403 envelope of the incident: no figure, a timestamp whose seconds read like one. */
const refusal = (at: string) =>
  JSON.stringify({ statusCode: 403, code: 'FORBIDDEN', message: 'Insufficient permissions: revenue requires read access (you have none)', timestamp: at, path: '/api/finance/biz/trial-balance/account/acc', correlationId: 'c0ffee' });

describe('books read figures: match a figure, never a clock', () => {
  it('a timestamp whose seconds read like a figure is not a leak (ISO with any millis, Postgres text)', () => {
    for (const at of [
      '2026-12-05T17:51:54.338Z', '2026-12-05T17:51:54.330Z', '2026-12-05T17:51:54.33Z', '2026-12-05T12:12:12.341Z',
      '2026-12-05T12:12:12.340Z', '2026-12-05 17:51:54.33+00', '2026-12-05 12:12:12.34+00', '12:12:12.34',
    ]) {
      for (const [name, re] of Object.entries(ALL)) expect(refusal(at), `${at} ${name}`).not.toMatch(re);
    }
  });

  it('each fixture figure is caught where JSON or text puts it, with or without trailing zeros', () => {
    for (const [name, re] of Object.entries(ALL)) {
      expect(JSON.stringify({ total: 54.33 }), name).toMatch(re);
      expect(JSON.stringify({ total: 345.67, x: 1 }), name).toMatch(re);
      expect(JSON.stringify({ balance: '-345.67' }), name).toMatch(re);
      expect(JSON.stringify([54.33]), name).toMatch(re);
      expect('{"total":"54.330"}', name).toMatch(re);
      expect('could add TTD 54.33 this week', name).toMatch(re);
      expect('TTD 345.670', name).toMatch(re);
    }
    for (const [name, re] of Object.entries({ ADJUSTED_FIGURES, SIBLING_TEXT, OWNER_TEXT })) {
      expect(JSON.stringify({ adjustment: 12.34 }), name).toMatch(re);
      expect('{"net":"12.340"}', name).toMatch(re);
    }
  });

  it('the non-figure alternatives are kept', () => {
    for (const key of ['"rows"', '"balance"', '"totals"', '"cashBalance"', '"revenueThisMonth"', '"invoicedTotal"']) expect(`{${key}:[]}`).toMatch(REFUSED_READ_TEXT);
    for (const key of ['"items"', '"entries"', 'could add']) expect(`{${key}:[]}`).toMatch(SIBLING_TEXT);
    expect('{"items":[]}').toMatch(OWNER_TEXT);
  });

  it('a longer number that only contains a figure is not that figure', () => {
    for (const [name, re] of Object.entries(ALL)) {
      expect(JSON.stringify({ n: 154.33, m: 54.331, k: 1345.67, j: 345.675, a: 112.34, b: 12.345 }), name).not.toMatch(re);
    }
  });

  it('alone() keeps the rule genome-leak-figures.js pinned', () => {
    expect(alone('54\\.33')).toBe('(?<![0-9])(?<![0-9]{2}:[0-9]{2}:)54\\.330*(?![0-9])');
  });

  it('CONTROL: the patterns before this packet fail on the incident body (deterministic false red)', () => {
    const incident = refusal('2026-12-05T17:51:54.338Z');
    expect(incident).toMatch(/345\.67|54\.33|"rows"|"balance"|"totals"|"cashBalance"|"revenueThisMonth"|"invoicedTotal"/);
    expect(incident).toMatch(/345\.67|54\.33/);
    expect(refusal('2026-12-05T12:12:12.341Z')).toMatch(/345\.67|54\.33|12\.34/);
    expect(incident).not.toMatch(REFUSED_READ_TEXT);
  });
});
