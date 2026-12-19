import { Inject, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';
import { LedgerBalanceService, type AccountBalance } from '../finance/ledger-balance.service';
import { normalizeCurrency } from '../finance/posting.service';
import { ReceivablesService } from '../finance/receivables.service';
import { LedgerReportingStatementsDelegate, type LedgerReportingStatementsHost } from './delegates/ledger-reporting-statements.delegate';
import { LedgerReportingBreakdownsDelegate, type LedgerReportingBreakdownsHost } from './delegates/ledger-reporting-breakdowns.delegate';

export type ReportBasis = 'cash' | 'accrual';

export interface PnlAccountLine {
  accountId: string;
  systemKey: string | null;
  name: string;
  amount: number;
}

export interface PnlGroup {
  total: number;
  accounts: PnlAccountLine[];
}

export interface PnlReport {
  basis: ReportBasis;
  currency: string;
  period: { from: string; to: string };
  revenue: PnlGroup;
  discounts: PnlGroup;
  cogs: PnlGroup;
  grossProfit: number;
  operatingExpenses: PnlGroup;
  netProfit: number;
}

export interface CashflowReport {
  basis: ReportBasis;
  currency: string;
  period: { from: string; to: string };
  cashIn: number;
  cashOut: number;
  netMovement: number;
  byAccount: Array<{
    accountId: string;
    systemKey: string | null;
    name: string;
    inflow: number;
    outflow: number;
    net: number;
  }>;
  /**
   * Indirect-method working-capital adjustments. Populated only on
   * accrual basis: under accrual, the cashflow statement starts from
   * net income and adjusts for AR/AP/Tax movement, so cash-from-ops
   * differs from raw net cash movement. Under cash basis these are
   * always zero (raw cash movement IS cash from ops).
   */
  accrualAdjustments: {
    netIncome: number;
    arChange: number;
    apChange: number;
    taxPayableChange: number;
    cashFromOperations: number;
  };
  upcomingReceivables: { total: number; count: number };
  upcomingPayables: { total: number; count: number };
}

/** A balance-sheet line: one account in one currency (V1-37b). */
export interface BalanceSheetLine extends PnlAccountLine {
  currency: string;
}

/** The balance sheet of one currency's ledger rows. */
export interface BalanceSheetCurrencySheet {
  asOf: string;
  currency: string;
  assets: { total: number; lines: BalanceSheetLine[]; cashAndBank: number; accountsReceivable: number; inventory: number };
  liabilities: { total: number; lines: BalanceSheetLine[]; accountsPayable: number; taxPayable: number; loans: number };
  equity: { total: number; lines: BalanceSheetLine[]; ownerEquity: number; retainedEarnings: number };
  netEquityFromIncome: number;
  identityHolds: boolean;
  identityDelta: number;
}

/**
 * V1-37b (V1-37 review RV37-02): the top level is the business currency's
 * sheet; `byCurrency` holds one sheet per currency the books hold (the
 * business currency always among them). No figure adds two currencies.
 */
export interface BalanceSheetReport extends BalanceSheetCurrencySheet {
  byCurrency: Record<string, BalanceSheetCurrencySheet>;
}

export interface TaxSummaryReport {
  currency: string;
  period: { from: string; to: string };
  taxableSales: number;
  taxCollected: number;
  taxPaidOnPurchases: number;
  estimatedDue: number;
  invoiceTaxes: { taxAmount: number; subtotal: number; ledgerToInvoiceDelta: number };
  liabilities: Array<{
    id: string;
    type: string;
    periodStart: string;
    periodEnd: string;
    taxableSales: number;
    taxCollected: number;
    taxPaid: number;
    amountDue: number;
    status: string;
  }>;
}

export interface DimensionRow {
  key: string;
  label: string;
  total: number;
  count: number;
}

const D = Prisma.Decimal;

const ZERO = new D(0);

export const CASH_KEYS = new Set(['CASH', 'BANK', 'PAYMENT_PROCESSOR', 'CREDIT_CARD']);

/**
 * Transaction statuses that are in the books. PostingService.reverse never
 * edits an original: it marks it REVERSED and posts a mirrored REVERSAL, and
 * the two net to zero only when both are read (V1-15 review CR-1).
 */
export const BOOKED_TRANSACTION_STATUSES = ['POSTED', 'REVERSED'];

/**
 * packages/db's defaultTakeExtension caps every findMany at 1000 rows, so a
 * report read that can pass 1000 pages by id instead (V1-15b repair2, review
 * LC-3: past the 1000th cash transaction of a range, a REVERSAL was silently
 * dropped and the cash-basis P&L counted its original alone).
 */
export const READ_PAGE = 1000;

/**
 * Every row of a paged read. `page(cursor)` reads at most READ_PAGE rows in id
 * order, after `cursor` when it is set; a short page is the last one.
 */
export async function readAllPages<T extends { id: string }>(page: (cursor: string | undefined) => Promise<T[]>): Promise<T[]> {
  const rows: T[] = [];
  let cursor: string | undefined;
  for (;;) {
    const batch = await page(cursor);
    rows.push(...batch);
    if (batch.length < READ_PAGE) return rows;
    cursor = batch[batch.length - 1].id;
  }
}

export function toNum(d: Prisma.Decimal | number | string | null | undefined): number {
  if (d == null) return 0;
  return Number(typeof d === 'object' && 'toString' in d ? d.toString() : d);
}

/**
 * FIN4 — Read-only report query layer. Every figure traces back to
 * `LedgerEntry` via `FinancialTransaction`. The same business may be on
 * cash or accrual basis (per `Business.accountingBasis`), and the
 * `basis` query param overrides per-request for PnL/Cashflow.
 *
 * Cash basis filter: only count entries whose parent FinancialTransaction
 * also touched a Cash/Bank/Processor/Credit-Card account. This produces
 * the classic cash-only revenue/expense view from a single ledger.
 *
 * Reversals (V1-15 review CR-1): a reversed original stays in the books
 * beside its REVERSAL, which mirrors its entries and is dated when it was
 * made. Every reader here must see both so the pair nets to zero over a
 * range covering both, while each period keeps its own side. The
 * LedgerEntry aggregations (accrual P&L, cashflow, balance sheet, tax,
 * revenue/expense breakdowns, AP aging) carry no status filter, so they
 * already read both. computeCashBasisPnl is the one transaction-level
 * reader: it reads BOOKED_TRANSACTION_STATUSES and classifies a REVERSAL
 * as the mirror of its original.
 */
@Injectable()
export class LedgerReportingService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(LedgerBalanceService) private readonly balances: LedgerBalanceService,
    @Inject(ReceivablesService) private readonly receivables: ReceivablesService,
  ) {}

  private _statementsDelegate?: LedgerReportingStatementsDelegate;
  private get statementsDelegate(): LedgerReportingStatementsDelegate {
    return (this._statementsDelegate ??= new LedgerReportingStatementsDelegate(this as unknown as LedgerReportingStatementsHost));
  }

  private _breakdownsDelegate?: LedgerReportingBreakdownsDelegate;
  private get breakdownsDelegate(): LedgerReportingBreakdownsDelegate {
    return (this._breakdownsDelegate ??= new LedgerReportingBreakdownsDelegate(this as unknown as LedgerReportingBreakdownsHost));
  }

  // ---- helpers --------------------------------------------------------

  /**
   * The business currency every report is labelled with. V1-37c (VR-03):
   * normalized, as the door and the trial balance read it, so a business
   * stored as 'ttd' labels its reports TTD and its balance sheet's top level
   * is the sheet the door-posted TTD rows are in.
   */
  private async getCurrency(businessId: string): Promise<string> {
    const biz = await this.prisma.client.business.findUnique({
      where: { id: businessId },
      select: { currency: true },
    });
    return normalizeCurrency(biz?.currency) || 'TTD';
  }

  private async cashTouchingTxIds(businessId: string, from: Date, to: Date): Promise<Set<string>> {
    const ids = await this.prisma.client.ledgerEntry.findMany({
      where: {
        businessId,
        date: { gte: from, lte: to },
        account: { systemKey: { in: Array.from(CASH_KEYS) } },
      },
      select: { transactionId: true },
      distinct: ['transactionId'],
    });
    return new Set(ids.map((r) => r.transactionId));
  }

  /**
   * FIN4 — proper cash-basis P&L derivation.
   *
   * For every FinancialTransaction in the period that touches a cash
   * account, classify the cash movement against income/COGS/expense:
   *
   *  • Direct cash sale/expense (e.g. Cash↔Revenue, Expense↔Cash on the
   *    same txn): attribute amounts to the in-txn INCOME/COGS/EXPENSE
   *    line directly.
   *  • Customer payment (Cash↔AR, sourceType='Payment'): trace the
   *    payment back to its originating Invoice posting and allocate the
   *    cash collected proportionally across that invoice's INCOME line
   *    composition.
   *  • Vendor bill payment (AP↔Cash, sourceType='Expense' kind=
   *    bill_paid): trace to the sibling 'bill_created' posting (same
   *    sourceId) and allocate the cash paid across its EXPENSE/COGS
   *    composition.
   *  • Pure asset swaps (e.g. Cash↔Inventory) carry no income/expense
   *    leg under cash basis and are skipped.
   *  • A REVERSAL (reversalOfId set) mirrors its original's entries, so
   *    its cash moves the other way: it is classified as its original
   *    was (a refunded collection is negative income traced to the
   *    invoice, a reversed bill payment negative expense traced to the
   *    bill) and its signed amounts offset the original's. The traced
   *    composition is the document's own postings, never their
   *    reversals, so a voided bill still allocates its payment.
   *  • A partial refund (V1-81, FOLLOW3-A7 item 8): the REFUND transaction
   *    RevenuePostingService.onPaymentRefunded posts for a refund that
   *    leaves part of a payment (sourceType 'Payment', no reversalOfId;
   *    Dr AR / Cr cash on ACCRUAL) is a collection given back: its cash
   *    out is negative income traced to the invoice and an operating
   *    outflow. Its REVERSAL (the refund completed: the recording is
   *    reversed, and each partial with it) cancels it: income back, and
   *    the refund's outflow taken back rather than a new inflow, so the
   *    completed refund reads in = out = the payment (PRD-12) and each
   *    period keeps its own side. On CASH basis the REFUND is Dr REVENUE /
   *    Cr cash and takes the direct branch, as before.
   */
  private async computeCashBasisPnl(
    businessId: string,
    from: Date,
    to: Date,
  ): Promise<{
    income: PnlAccountLine[];
    cogs: PnlAccountLine[];
    expense: PnlAccountLine[];
    operatingCashByAccount: Array<{ accountId: string; name: string; systemKey: string | null; inflow: number; outflow: number; net: number }>;
    operatingCashIn: number;
    operatingCashOut: number;
  }> {
    return this.statementsDelegate.computeCashBasisPnl(businessId, from, to);
  }

  /**
   * Sum debit/credit per account in a period, optionally restricted by
   * a set of FinancialTransaction ids (used for cash-basis filtering).
   * Returns one row per account with its COA metadata.
   */
  private async aggregateByAccount(
    businessId: string,
    from: Date,
    to: Date,
    types: string[],
    txIdFilter?: Set<string>,
  ): Promise<PnlAccountLine[]> {
    return this.statementsDelegate.aggregateByAccount(businessId, from, to, types, txIdFilter);
  }

  // ---- PnL ------------------------------------------------------------

  async getPnl(
    businessId: string,
    from: Date,
    to: Date,
    basis: ReportBasis = 'accrual',
  ): Promise<PnlReport> {
    const currency = await this.getCurrency(businessId);

    let income: PnlAccountLine[];
    let cogsLines: PnlAccountLine[];
    let expenseLines: PnlAccountLine[];
    if (basis === 'cash') {
      const c = await this.computeCashBasisPnl(businessId, from, to);
      income = c.income;
      cogsLines = c.cogs;
      expenseLines = c.expense;
    } else {
      [income, cogsLines, expenseLines] = await Promise.all([
        this.aggregateByAccount(businessId, from, to, ['INCOME']),
        this.aggregateByAccount(businessId, from, to, ['COGS']),
        this.aggregateByAccount(businessId, from, to, ['EXPENSE']),
      ]);
    }

    const discountsLines = income.filter((l) => l.systemKey === 'DISCOUNTS_GIVEN');
    const revenueLines = income.filter((l) => l.systemKey !== 'DISCOUNTS_GIVEN');
    const sum = (rows: PnlAccountLine[]) => +rows.reduce((s, r) => s + r.amount, 0).toFixed(2);

    const revenueTotal = sum(revenueLines);
    const discountTotal = sum(discountsLines);
    const cogsTotal = sum(cogsLines);
    const opexTotal = sum(expenseLines);
    const grossProfit = +(revenueTotal - discountTotal - cogsTotal).toFixed(2);
    const netProfit = +(grossProfit - opexTotal).toFixed(2);

    return {
      basis,
      currency,
      period: { from: from.toISOString(), to: to.toISOString() },
      revenue: { total: revenueTotal, accounts: revenueLines.sort((a, b) => b.amount - a.amount) },
      discounts: { total: discountTotal, accounts: discountsLines },
      cogs: { total: cogsTotal, accounts: cogsLines.sort((a, b) => b.amount - a.amount) },
      grossProfit,
      operatingExpenses: { total: opexTotal, accounts: expenseLines.sort((a, b) => b.amount - a.amount) },
      netProfit,
    };
  }

  // ---- Cashflow -------------------------------------------------------

  async getCashflow(
    businessId: string,
    from: Date,
    to: Date,
    basis: ReportBasis = 'accrual',
  ): Promise<CashflowReport> {
    return this.statementsDelegate.getCashflow(businessId, from, to, basis);
  }

  /**
   * Sum the net balance change of the system-keyed account over the
   * period (debit - credit normalised by account nature).
   */
  private async balanceMovement(
    businessId: string,
    from: Date,
    to: Date,
    systemKey: string,
    nature: 'asset' | 'liability',
  ): Promise<number> {
    return this.statementsDelegate.balanceMovement(businessId, from, to, systemKey, nature);
  }

  private async balanceAt(
    businessId: string,
    asOf: Date,
    systemKey: string,
    nature: 'asset' | 'liability',
  ): Promise<number> {
    return this.statementsDelegate.balanceAt(businessId, asOf, systemKey, nature);
  }

  // ---- Balance Sheet --------------------------------------------------

  /**
   * V1-37b (V1-37 review RV37-02): the trial balance is one row per (account,
   * currency) since V1-37, and this summed every row into one sheet labelled
   * with the business currency: a TTD business's USD receivable was added to
   * its TTD assets and AR read as two unlabelled lines. The sheet is now built
   * per currency and never sums across currencies. The top level is the
   * business currency's sheet (every line labelled with it); `byCurrency` holds
   * one sheet per currency the books hold, each line labelled, each balancing
   * on its own (every posting balances in its one currency, PostingService).
   * Other currencies are shown beside the business currency, never converted.
   *
   * V1-37c (VR-03): keyed on the NORMALIZED code. Keyed on the raw row
   * currency, legacy 'ttd' rows made a separate 'ttd' sheet and the TTD sheet
   * dropped them. Rows of one account that normalize to one code are one line.
   */
  async getBalanceSheet(businessId: string, asOf: Date): Promise<BalanceSheetReport> {
    const currency = await this.getCurrency(businessId);
    const trial = await this.balances.getTrialBalance(businessId, asOf);

    // A row that names no currency (a reader older than V1-37) is the business currency's.
    const rowsByCurrency = new Map<string, AccountBalance[]>([[currency, []]]);
    for (const row of trial) {
      const code = normalizeCurrency(row.currency) || currency;
      const rows = rowsByCurrency.get(code) ?? [];
      const same = rows.find((r) => r.accountId === row.accountId);
      if (same) {
        const debit = new D(String(same.debit ?? 0)).add(new D(String(row.debit ?? 0)));
        const credit = new D(String(same.credit ?? 0)).add(new D(String(row.credit ?? 0)));
        rows[rows.indexOf(same)] = { ...same, debit, credit, net: debit.sub(credit) };
      } else {
        rows.push({ ...row, currency: code });
      }
      rowsByCurrency.set(code, rows);
    }

    const byCurrency: Record<string, BalanceSheetCurrencySheet> = {};
    for (const code of [...rowsByCurrency.keys()].sort()) {
      byCurrency[code] = this.balanceSheetOf(code, asOf, rowsByCurrency.get(code) ?? []);
    }
    return { ...byCurrency[currency], byCurrency };
  }

  /** The balance sheet of one currency's trial-balance rows. */
  private balanceSheetOf(currency: string, asOf: Date, trial: AccountBalance[]): BalanceSheetCurrencySheet {
    return this.statementsDelegate.balanceSheetOf(currency, asOf, trial);
  }

  // ---- Tax Summary ----------------------------------------------------

  async getTaxSummary(businessId: string, from: Date, to: Date): Promise<TaxSummaryReport> {
    return this.breakdownsDelegate.getTaxSummary(businessId, from, to);
  }

  // ---- Revenue & Expense by Dimension --------------------------------

  async getRevenueBy(
    businessId: string,
    dimension: 'customer' | 'product' | 'service' | 'source',
    from: Date,
    to: Date,
  ): Promise<DimensionRow[]> {
    return this.breakdownsDelegate.getRevenueBy(businessId, dimension, from, to);
  }

  async getExpenseBy(
    businessId: string,
    dimension: 'vendor' | 'category' | 'project',
    from: Date,
    to: Date,
  ): Promise<DimensionRow[]> {
    return this.breakdownsDelegate.getExpenseBy(businessId, dimension, from, to);
  }

  // ---- A/R + A/P aging passthroughs ---------------------------------

  async getArAging(businessId: string, asOf: Date) {
    return this.receivables.getAging(businessId, asOf);
  }

  async getApAging(businessId: string, asOf: Date = new Date()) {
    return this.breakdownsDelegate.getApAging(businessId, asOf);
  }
}
