/**
 * The figures of books-read-scope.integration.test.ts's fixture, as patterns that prove a refused Books read served
 * no revenue or cash figure. Pinned by test/books-read-figures.test.ts.
 *
 * Each figure is matched alone (figure-alone.js): with any trailing zeros, never inside a longer number and never as
 * a clock's seconds. The earlier bare `54\.33` matched the 403 body's own timestamp `…T17:51:54.338Z` (the #492
 * merge-queue run, BRS-02), and `12\.34` matches `…T12:12:12.341Z`.
 *
 * JavaScript on purpose, like sql-like.js: apps/server/tsconfig.json pins rootDir to ./src and includes test/**.
 */
import { alone } from './figure-alone.js';

const PAID = alone('345\\.67');
const OVERDUE = alone('54\\.33');
const ADJUSTMENT = alone('12\\.34');

/** The paid invoice's revenue and cash (345.67) and the overdue invoice (54.33). */
export const FIGURES = new RegExp(`${PAID}|${OVERDUE}`);
/** BRS-11: FIGURES and the manual adjustment (12.34), served to no non-member SUPER_ADMIN. */
export const ADJUSTED_FIGURES = new RegExp(`${PAID}|${OVERDUE}|${ADJUSTMENT}`);
/** BRS-01..06: a refused read carries no figure and none of the reads' figure fields. */
export const REFUSED_READ_TEXT = new RegExp(
  `${PAID}|${OVERDUE}|"rows"|"balance"|"totals"|"cashBalance"|"revenueThisMonth"|"invoicedTotal"`,
);
/** BRS-09: a refused sibling route carries no figure, ledger list or money-move text. */
export const SIBLING_TEXT = new RegExp(`${PAID}|${OVERDUE}|${ADJUSTMENT}|"items"|"entries"|could add`);
/** BRS-12: the distinguished owner without a Membership is served no figure or list. */
export const OWNER_TEXT = new RegExp(`${PAID}|${OVERDUE}|${ADJUSTMENT}|"items"`);
