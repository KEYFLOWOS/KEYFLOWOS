/**
 * The figures of books-read-scope.integration.test.ts's fixture, as patterns that prove a refused Books read served
 * no revenue or cash figure. Pinned by test/books-read-figures.test.ts.
 */

/** The paid invoice's revenue and cash (345.67) and the overdue invoice (54.33). */
export const FIGURES = /345\.67|54\.33/;
/** FIGURES and the manual adjustment (12.34). */
export const ADJUSTED_FIGURES = /345\.67|54\.33|12\.34/;
/** BRS-01..06: a refused read carries no figure and none of the reads' figure fields. */
export const REFUSED_READ_TEXT = /345\.67|54\.33|"rows"|"balance"|"totals"|"cashBalance"|"revenueThisMonth"|"invoicedTotal"/;
/** BRS-09: a refused sibling route carries no figure, ledger list or money-move text. */
export const SIBLING_TEXT = /345\.67|54\.33|12\.34|"items"|"entries"|could add/;
/** BRS-12: the distinguished owner without a Membership is served no figure or list. */
export const OWNER_TEXT = /345\.67|54\.33|12\.34|"items"/;
