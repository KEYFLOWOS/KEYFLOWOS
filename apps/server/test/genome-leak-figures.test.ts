/**
 * V1-FU-GENOME-TS-FIGURES: the figure patterns genome-surfaces-revenue.integration.test.ts uses to prove a money
 * figure did not leak to a member without revenue read.
 *
 * Before this packet two patterns were wrong (PR #487, server shard 2/4, 2026-12-05):
 *   - SR-01 matched `33.3` anywhere, so a response stamped `…T14:15:33.359Z` failed with no figure in it
 *     (a false red, about one run in a few hundred, by the wall clock);
 *   - the `31.7` patterns (c51321b6a) refuse any match after `:`, so they let a real leak such as
 *     `"runwayMonths":31.7` pass (a false green).
 * Now a figure, with any trailing zeros (`42.50`, `33.30%`), is matched only where it is not part of a longer number
 * and does not stand right after a clock's `HH:MM:` (an ISO time with any milliseconds, or Postgres text such as
 * `14:15:33.3+00`); a figure in JSON stands after `":` and before `,`, `}` or `]`.
 */
import { describe, it, expect } from 'vitest';
import { FIGURES, BLUEPRINT_FIGURES, RISK_ROW_TEXT, STAFF_TEXT } from './helpers/genome-leak-figures.js';

const stamped = (secs: string) => JSON.stringify({ updatedAt: `2026-12-05T14:15:${secs}Z`, lastGenomeSyncAt: `2026-12-05T14:15:${secs}Z` });

describe('genome leak figures: match a figure, never a clock', () => {
  it('a timestamp whose seconds read like a figure is not a leak', () => {
    for (const secs of ['33.359', '42.512', '31.700', '33.300']) {
      expect(stamped(secs)).not.toMatch(BLUEPRINT_FIGURES);
      expect(stamped(secs)).not.toMatch(FIGURES);
      expect(stamped(secs)).not.toMatch(RISK_ROW_TEXT);
      expect(stamped(secs)).not.toMatch(STAFF_TEXT);
    }
  });

  it('each fixture figure is caught where JSON puts it (after ":", before "," "}" or "]")', () => {
    expect(JSON.stringify({ expenseRatio: 42.5 })).toMatch(BLUEPRINT_FIGURES);
    expect(JSON.stringify({ quoteConversionRate: 33.3, x: 1 })).toMatch(BLUEPRINT_FIGURES);
    expect(JSON.stringify({ topProductCategories: ['Premium audits'] })).toMatch(BLUEPRINT_FIGURES);
    expect(JSON.stringify({ runwayMonths: 31.7 })).toMatch(FIGURES);
    expect(JSON.stringify([31.7])).toMatch(FIGURES);
    expect(JSON.stringify({ revenue: 4500.25 })).toMatch(FIGURES);
    expect('TTD 4,500.25 and TTD 8,765.43').toMatch(FIGURES);
    expect(JSON.stringify({ risk: 'runway 31.7 months' })).toMatch(RISK_ROW_TEXT);
    expect(JSON.stringify({ content: 'runway 31.7 months' })).toMatch(STAFF_TEXT);
    expect('Runway').toMatch(RISK_ROW_TEXT);
    expect('$72,000').toMatch(STAFF_TEXT);
  });

  it('round 1 (both reviews MINOR, RED at b0c892e8f): a figure written with trailing zeros is caught; no clock time matches, ISO with any millis or Postgres text', () => {
    expect(JSON.stringify({ expenseRatio: '42.50' })).toMatch(BLUEPRINT_FIGURES);
    expect('quote conversion 33.30%').toMatch(BLUEPRINT_FIGURES);
    expect('runway 31.70 months').toMatch(FIGURES);
    expect('runway 31.70 months').toMatch(RISK_ROW_TEXT);
    expect('runway 31.70 months').toMatch(STAFF_TEXT);
    for (const t of ['2026-12-05T14:15:42.500Z', '2026-12-05T14:15:33.300Z', '2026-12-05T14:15:31.700Z', '2026-12-05 14:15:33.3+00', '2026-12-05 14:15:42.5+00', '14:15:31.7']) {
      for (const re of [BLUEPRINT_FIGURES, FIGURES, RISK_ROW_TEXT, STAFF_TEXT]) expect(JSON.stringify({ at: t }), `${t} ${re}`).not.toMatch(re);
    }
  });

  it('a longer number that only contains a figure is not that figure', () => {
    expect(JSON.stringify({ n: 133.3, m: 42.55, k: 131.7 })).not.toMatch(BLUEPRINT_FIGURES);
    expect(JSON.stringify({ k: 131.7, j: 31.75 })).not.toMatch(FIGURES);
  });

  it('CONTROL: the patterns before this packet fail both ways', () => {
    const oldBlueprint = /Premium audits|42\.5|33\.3/;
    const oldFigures = /4,?500\.25|8,?765\.43|TTD 912|(?<![0-9:])31\.7(?![0-9])/;
    expect(stamped('33.359')).toMatch(oldBlueprint);
    expect(JSON.stringify({ runwayMonths: 31.7 })).not.toMatch(oldFigures);
  });
});
