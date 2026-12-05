/**
 * V1-FU-GENOME-TS-FIGURES: the money figures of genome-surfaces-revenue.integration.test.ts's fixture, as patterns
 * that prove one did not reach a member without revenue read. Pinned by test/genome-leak-figures.test.ts.
 *
 * A figure is matched only where it is not part of a longer number, (?<![0-9])…(?![0-9]): the seconds of an ISO time
 * (`T14:15:33.359Z`) are always followed by milliseconds, so they never match, while a leaked figure in JSON
 * (`"quoteConversionRate":33.3,`) is followed by `,`, `}` or `]` and always does. The earlier bound, (?<![0-9:]),
 * also skipped every figure after `:`, which is where JSON puts a value.
 *
 * This file is JavaScript on purpose, like sql-like.js: apps/server/tsconfig.json pins rootDir to ./src and includes
 * test/**, relying on every TypeScript file under test/ being a *.test.ts or *.spec.ts.
 */

/** @param {string} source a figure as a regular-expression source, e.g. '31\\.7' */
const alone = (source) => `(?<![0-9])${source}(?![0-9])`;

/** Figures only the money columns and rows of the fixture carry. */
export const FIGURES = new RegExp(`4,?500\\.25|8,?765\\.43|TTD 912|${alone('31\\.7')}`);
/** SR-01: the blueprint's money section of the fixture (expenseRatio, quoteConversionRate, topProductCategories). */
export const BLUEPRINT_FIGURES = new RegExp(`Premium audits|${alone('42\\.5')}|${alone('33\\.3')}`);
/** The risk DNA rows a staff member reads: no financial risk, figure or runway. */
export const RISK_ROW_TEXT = new RegExp(`financialRisks|${alone('31\\.7')}|Runway`);
/** The genome chat a staff member without revenue read reads. */
export const STAFF_TEXT = new RegExp(
  `\\$72,000|monthly revenue|Executive Readiness|Genome Stage|REVENUE_ENGINE|financialRisks|${alone('31\\.7')}`,
);
