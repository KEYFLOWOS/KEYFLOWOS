import { Prisma } from '@prisma/client';
import { exactRoundMoney, exactSubtractMoney, exactSumMoney } from '../../../core/finance/exact-money';
import { PrismaService } from '../../../core/prisma/prisma.service';
import { type AccountBalance } from '../../finance/ledger-balance.service';
import { ReceivablesService, AgingReport } from '../../finance/receivables.service';
import { CASH_KEYS, BOOKED_TRANSACTION_STATUSES, READ_PAGE, readAllPages, toNum, type ReportBasis, type PnlAccountLine, type PnlReport, type CashflowReport, type BalanceSheetLine, type BalanceSheetCurrencySheet } from '../ledger-reporting.service';

export interface LedgerReportingStatementsHost {
  readonly prisma: PrismaService;
  getCurrency(businessId: string): Promise<string>;
  computeCashBasisPnl(businessId: string, from: Date, to: Date): Promise<{
    income: PnlAccountLine[];
    cogs: PnlAccountLine[];
    expense: PnlAccountLine[];
    operatingCashByAccount: Array<{ accountId: string; name: string; systemKey: string | null; inflow: number; outflow: number; net: number }>;
    operatingCashIn: number;
    operatingCashOut: number;
  }>;
  getPnl(businessId: string, from: Date, to: Date, basis?: ReportBasis): Promise<PnlReport>;
  balanceMovement(businessId: string, from: Date, to: Date, systemKey: string, nature: 'asset' | 'liability'): Promise<number>;
  readonly receivables: ReceivablesService;
  getApAging(businessId: string, asOf?: Date): Promise<any>;
}

export class LedgerReportingStatementsDelegate {
  constructor(private readonly host: LedgerReportingStatementsHost) {}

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
  async computeCashBasisPnl(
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
    // Every cash transaction of the range, paged past the 1000-row read cap (review LC-3).
    const txns = await readAllPages((cursor) => this.host.prisma.client.financialTransaction.findMany({
      where: {
        businessId,
        // POSTED and REVERSED: a reversed original and its REVERSAL net to zero (V1-15 review CR-1).
        // Under AND because the hermetic ledger-reporting.service.spec.ts stub matches `status` by equality.
        AND: [{ status: { in: BOOKED_TRANSACTION_STATUSES } }],
        date: { gte: from, lte: to },
        entries: { some: { account: { systemKey: { in: Array.from(CASH_KEYS) } } } },
        ...(cursor ? { id: { gt: cursor } } : {}),
      },
      orderBy: { id: 'asc' },
      take: READ_PAGE,
      select: {
        id: true,
        type: true,
        sourceType: true,
        sourceId: true,
        reversalOfId: true,
        // V1-81: a REVERSAL of a partial REFUND cancels the refund, not the collection.
        reversalOf: { select: { type: true } },
        entries: {
          select: {
            accountId: true,
            debit: true,
            credit: true,
            account: { select: { id: true, name: true, type: true, systemKey: true } },
          },
        },
      },
    }));

    type Bucket = Map<string, { name: string; systemKey: string | null; amount: number }>;
    const income: Bucket = new Map();
    const cogs: Bucket = new Map();
    const expense: Bucket = new Map();
    type CashBucket = Map<string, { name: string; systemKey: string | null; inflow: number; outflow: number }>;
    const opCash: CashBucket = new Map();
    const addOpCash = (
      accountId: string,
      name: string,
      systemKey: string | null,
      delta: number,
      takesBackOutflow = false,
    ) => {
      const cur = opCash.get(accountId) ?? { name, systemKey, inflow: 0, outflow: 0 };
      // V1-81: a reversed refund takes its outflow back (cash in reduces the outflow).
      if (takesBackOutflow) cur.outflow -= delta;
      else if (delta > 0) cur.inflow += delta;
      else cur.outflow += -delta;
      opCash.set(accountId, cur);
    };
    const add = (
      m: Bucket,
      accountId: string,
      name: string,
      systemKey: string | null,
      amount: number,
    ) => {
      const cur = m.get(accountId) ?? { name, systemKey, amount: 0 };
      cur.amount += amount;
      m.set(accountId, cur);
    };

    // Pre-fetch source rows for tracing settlements. Both reads page past the
    // 1000-row read cap too (review LC-3): a range with more payments, or more
    // invoice / bill postings, than one read returns must trace them all.
    const paymentIds = Array.from(new Set(txns
      .filter((t) => t.sourceType === 'Payment' && !!t.sourceId)
      .map((t) => t.sourceId as string)));
    const billIds = Array.from(new Set(txns
      .filter((t) => t.sourceType === 'Expense' && !!t.sourceId)
      .map((t) => t.sourceId as string)));
    const payments = paymentIds.length
      ? await readAllPages((cursor) => this.host.prisma.client.payment.findMany({
          where: { id: cursor ? { in: paymentIds, gt: cursor } : { in: paymentIds } },
          orderBy: { id: 'asc' },
          take: READ_PAGE,
          select: { id: true, invoiceId: true },
        }))
      : [];
    const paymentToInvoice = new Map(payments.map((p) => [p.id, p.invoiceId]));
    const invoiceIds = Array.from(new Set(payments.map((p) => p.invoiceId).filter(Boolean) as string[]));

    type SourceTxn = { sourceType: string | null; sourceId: string | null; entries: typeof txns[number]['entries'] };
    const sourceTxns: SourceTxn[] = (invoiceIds.length || billIds.length)
      ? await readAllPages((cursor) => this.host.prisma.client.financialTransaction.findMany({
          where: {
            businessId,
            // The document's own composition: its reversals would net it to
            // zero and leave a reversed payment nothing to allocate against.
            reversalOfId: null,
            OR: [
              ...(invoiceIds.length ? [{ sourceType: 'Invoice', sourceId: { in: invoiceIds } }] : []),
              ...(billIds.length ? [{ sourceType: 'Expense', sourceId: { in: billIds } }] : []),
            ],
            ...(cursor ? { id: { gt: cursor } } : {}),
          },
          orderBy: { id: 'asc' },
          take: READ_PAGE,
          select: {
            id: true,
            sourceType: true,
            sourceId: true,
            entries: {
              select: {
                accountId: true,
                debit: true,
                credit: true,
                account: { select: { id: true, name: true, type: true, systemKey: true } },
              },
            },
          },
        }))
      : [];
    const sourceByKey = new Map<string, SourceTxn[]>();
    for (const st of sourceTxns) {
      const k = `${st.sourceType}:${st.sourceId}`;
      const arr = sourceByKey.get(k) ?? [];
      arr.push(st);
      sourceByKey.set(k, arr);
    }

    for (const t of txns) {
      let cashEffect = 0;
      const cashEntries: typeof t.entries = [];
      const directIncome: typeof t.entries = [];
      const directCogs: typeof t.entries = [];
      const directExpense: typeof t.entries = [];
      let touchesAR = false;
      let touchesAP = false;
      for (const e of t.entries) {
        const sk = e.account.systemKey;
        if (sk && CASH_KEYS.has(sk)) {
          cashEffect += toNum(e.debit) - toNum(e.credit);
          cashEntries.push(e);
          continue;
        }
        if (e.account.type === 'INCOME') directIncome.push(e);
        else if (e.account.type === 'COGS') directCogs.push(e);
        else if (e.account.type === 'EXPENSE') directExpense.push(e);
        if (sk === 'ACCOUNTS_RECEIVABLE') touchesAR = true;
        if (sk === 'ACCOUNTS_PAYABLE') touchesAP = true;
      }

      const recordOperatingCash = (takesBackOutflow = false) => {
        for (const ce of cashEntries) {
          const delta = toNum(ce.debit) - toNum(ce.credit);
          if (Math.abs(delta) < 0.005) continue;
          addOpCash(ce.accountId, ce.account.name, ce.account.systemKey, delta, takesBackOutflow);
        }
      };

      if (directIncome.length || directCogs.length || directExpense.length) {
        // Direct cash sale or direct paid expense.
        for (const e of directIncome) add(income, e.accountId, e.account.name, e.account.systemKey, toNum(e.credit) - toNum(e.debit));
        for (const e of directCogs) add(cogs, e.accountId, e.account.name, e.account.systemKey, toNum(e.debit) - toNum(e.credit));
        for (const e of directExpense) add(expense, e.accountId, e.account.name, e.account.systemKey, toNum(e.debit) - toNum(e.credit));
        recordOperatingCash();
        continue;
      }

      // A REVERSAL mirrors its original, so its cash moves the other way;
      // the allocations below are signed and offset the original's.
      const settlementSign = t.reversalOfId ? -1 : 1;
      // V1-81 (FOLLOW3-A7 item 8): on the AR side a partial REFUND of a
      // payment gives cash back (sign -1, like a reversed collection), and
      // the REVERSAL of such a REFUND cancels it (sign +1, the refund's
      // outflow taken back). The AP branch keeps settlementSign as it was.
      const refundOfPayment = t.type === 'REFUND' && !t.reversalOfId;
      const reversesRefund = !!t.reversalOfId && t.reversalOf?.type === 'REFUND';
      const arSign = reversesRefund ? 1 : refundOfPayment ? -1 : settlementSign;

      // Customer payment settling AR — trace to invoice and allocate.
      if (touchesAR && arSign * cashEffect > 0 && t.sourceType === 'Payment' && t.sourceId) {
        const invoiceId = paymentToInvoice.get(t.sourceId);
        if (!invoiceId) continue;
        const lines = (sourceByKey.get(`Invoice:${invoiceId}`) ?? [])
          .flatMap((s) => s.entries)
          .filter((e) => e.account.type === 'INCOME');
        const total = lines.reduce((s, e) => s + (toNum(e.credit) - toNum(e.debit)), 0);
        if (total <= 0) continue;
        for (const e of lines) {
          const lineAmt = toNum(e.credit) - toNum(e.debit);
          add(income, e.accountId, e.account.name, e.account.systemKey, cashEffect * (lineAmt / total));
        }
        recordOperatingCash(reversesRefund);
        continue;
      }

      // Vendor bill payment settling AP — trace to bill and allocate.
      if (touchesAP && settlementSign * cashEffect < 0 && t.sourceType === 'Expense' && t.sourceId) {
        const lines = (sourceByKey.get(`Expense:${t.sourceId}`) ?? [])
          .flatMap((s) => s.entries)
          .filter((e) => e.account.type === 'EXPENSE' || e.account.type === 'COGS');
        const total = lines.reduce((s, e) => s + (toNum(e.debit) - toNum(e.credit)), 0);
        if (total <= 0) continue;
        const cashOut = -cashEffect;
        for (const e of lines) {
          const lineAmt = toNum(e.debit) - toNum(e.credit);
          const dest = e.account.type === 'COGS' ? cogs : expense;
          add(dest, e.accountId, e.account.name, e.account.systemKey, cashOut * (lineAmt / total));
        }
        recordOperatingCash();
      }
      // Otherwise: pure asset swap, financing, opening balance — not
      // operating; skipped from both P&L and operating cash.
    }

    const toLines = (m: Bucket): PnlAccountLine[] =>
      Array.from(m.entries())
        .map(([id, v]) => ({ accountId: id, name: v.name, systemKey: v.systemKey, amount: exactRoundMoney(v.amount) }))
        .filter((r) => Math.abs(r.amount) >= 0.005);

    const operatingCashByAccount = Array.from(opCash.entries())
      .map(([id, v]) => {
        const inflow = exactRoundMoney(v.inflow);
        const outflow = exactRoundMoney(v.outflow);
        return {
          accountId: id,
          name: v.name,
          systemKey: v.systemKey,
          inflow,
          outflow,
          net: exactSubtractMoney(inflow, outflow),
        };
      })
      // Absolute: a reversed refund alone in a period reads as a negative outflow (V1-81).
      .filter((r) => Math.abs(r.inflow) >= 0.005 || Math.abs(r.outflow) >= 0.005);
    const operatingCashIn = exactSumMoney(operatingCashByAccount.map((r) => r.inflow));
    const operatingCashOut = exactSumMoney(operatingCashByAccount.map((r) => r.outflow));

    return {
      income: toLines(income),
      cogs: toLines(cogs),
      expense: toLines(expense),
      operatingCashByAccount,
      operatingCashIn,
      operatingCashOut,
    };
  }

  /**
   * Sum debit/credit per account in a period, optionally restricted by
   * a set of FinancialTransaction ids (used for cash-basis filtering).
   * Returns one row per account with its COA metadata.
   */
  async aggregateByAccount(
    businessId: string,
    from: Date,
    to: Date,
    types: string[],
    txIdFilter?: Set<string>,
  ): Promise<PnlAccountLine[]> {
    const where: Prisma.LedgerEntryWhereInput = {
      businessId,
      date: { gte: from, lte: to },
      account: { type: { in: types } },
    };
    if (txIdFilter) {
      if (txIdFilter.size === 0) return [];
      where.transactionId = { in: Array.from(txIdFilter) };
    }
    const rows = await this.host.prisma.client.ledgerEntry.groupBy({
      by: ['accountId'],
      where,
      _sum: { debit: true, credit: true },
    });
    if (rows.length === 0) return [];
    const accounts = await this.host.prisma.client.chartOfAccount.findMany({
      where: { id: { in: rows.map((r) => r.accountId) } },
      select: { id: true, name: true, type: true, systemKey: true },
    });
    const meta = new Map(accounts.map((a) => [a.id, a]));
    return rows.map((r) => {
      const m = meta.get(r.accountId);
      const debit = toNum(r._sum.debit);
      const credit = toNum(r._sum.credit);
      // Normal balance: INCOME/LIABILITY/EQUITY -> credit positive;
      // ASSET/EXPENSE/COGS -> debit positive.
      const isCreditNormal = m && ['INCOME', 'LIABILITY', 'EQUITY'].includes(m.type);
      const amount = isCreditNormal ? credit - debit : debit - credit;
      return {
        accountId: r.accountId,
        name: m?.name ?? '(unknown)',
        systemKey: m?.systemKey ?? null,
        amount: +amount.toFixed(2),
      };
    }).filter((r) => Math.abs(r.amount) >= 0.005);
  }

  // ---- Cashflow -------------------------------------------------------

  async getCashflow(
    businessId: string,
    from: Date,
    to: Date,
    basis: ReportBasis = 'accrual',
  ): Promise<CashflowReport> {
    const currency = await this.host.getCurrency(businessId);

    let byAccount: Array<{ accountId: string; systemKey: string | null; name: string; inflow: number; outflow: number; net: number }>;
    let cashIn: number;
    let cashOut: number;
    let accrualAdjustments: {
      netIncome: number; arChange: number; apChange: number; taxPayableChange: number; cashFromOperations: number;
    };

    if (basis === 'cash') {
      // Cash basis: report ONLY cash movements that represent operating
      // activity (cash sales, AR collections traced to invoice income,
      // AP payments traced to bill expenses, direct paid expenses).
      // Pure asset swaps (e.g. inventory purchase paid in cash) and
      // financing flows (owner contributions) are excluded.
      const cash = await this.host.computeCashBasisPnl(businessId, from, to);
      byAccount = cash.operatingCashByAccount;
      cashIn = cash.operatingCashIn;
      cashOut = cash.operatingCashOut;
      const netIncome = +(
        cash.income.reduce((s, r) => s + r.amount, 0)
        - cash.cogs.reduce((s, r) => s + r.amount, 0)
        - cash.expense.reduce((s, r) => s + r.amount, 0)
      ).toFixed(2);
      // Under cash basis CFO == NetIncome (no accrual bridge needed).
      accrualAdjustments = {
        netIncome,
        arChange: 0,
        apChange: 0,
        taxPayableChange: 0,
        cashFromOperations: netIncome,
      };
    } else {
      // Accrual basis: report all cash movements (including financing
      // and investing) and provide indirect-method accrual adjustments.
      const where: Prisma.LedgerEntryWhereInput = {
        businessId,
        date: { gte: from, lte: to },
        account: { systemKey: { in: Array.from(CASH_KEYS) } },
      };
      const rows = await this.host.prisma.client.ledgerEntry.groupBy({
        by: ['accountId'],
        where,
        _sum: { debit: true, credit: true },
      });
      const accounts = rows.length
        ? await this.host.prisma.client.chartOfAccount.findMany({
            where: { id: { in: rows.map((r) => r.accountId) } },
            select: { id: true, name: true, systemKey: true },
          })
        : [];
      const meta = new Map(accounts.map((a) => [a.id, a]));

      byAccount = rows.map((r) => {
        const inflow = toNum(r._sum.debit);
        const outflow = toNum(r._sum.credit);
        const m = meta.get(r.accountId);
        return {
          accountId: r.accountId,
          systemKey: m?.systemKey ?? null,
          name: m?.name ?? '(unknown)',
          inflow: +inflow.toFixed(2),
          outflow: +outflow.toFixed(2),
          net: +(inflow - outflow).toFixed(2),
        };
      });
      cashIn = +byAccount.reduce((s, r) => s + r.inflow, 0).toFixed(2);
      cashOut = +byAccount.reduce((s, r) => s + r.outflow, 0).toFixed(2);

      const pnl = await this.host.getPnl(businessId, from, to, 'accrual');
      const arChange = await this.host.balanceMovement(businessId, from, to, 'ACCOUNTS_RECEIVABLE', 'asset');
      const apChange = await this.host.balanceMovement(businessId, from, to, 'ACCOUNTS_PAYABLE', 'liability');
      const taxPayableChange = await this.host.balanceMovement(businessId, from, to, 'TAX_PAYABLE', 'liability');
      const cashFromOperations = +(pnl.netProfit - arChange + apChange + taxPayableChange).toFixed(2);
      accrualAdjustments = {
        netIncome: pnl.netProfit,
        arChange: +arChange.toFixed(2),
        apChange: +apChange.toFixed(2),
        taxPayableChange: +taxPayableChange.toFixed(2),
        cashFromOperations,
      };
    }
    const netMovement = +(cashIn - cashOut).toFixed(2);

    // Forward-looking: outstanding receivables/payables. Both come
    // from the same aging routines used by the dedicated A/R and A/P
    // aging reports (ledger-derived, FIN3-style). This guarantees
    // upcoming totals/counts match the standalone aging views and
    // exclude already-settled documents.
    const [aging, apAging] = await Promise.all([
      this.host.receivables.getAging(businessId, to).catch(() => null as AgingReport | null),
      this.host.getApAging(businessId, to).catch(() => null as Awaited<ReturnType<typeof this.host.getApAging>> | null),
    ]);

    return {
      basis,
      currency,
      period: { from: from.toISOString(), to: to.toISOString() },
      cashIn,
      cashOut,
      netMovement,
      byAccount,
      accrualAdjustments,
      upcomingReceivables: {
        total: aging?.totalOutstanding ?? 0,
        count: aging?.customers.length ?? 0,
      },
      upcomingPayables: {
        total: +(apAging?.total ?? 0).toFixed(2),
        count: apAging?.count ?? 0,
      },
    };
  }

  /**
   * Sum the net balance change of the system-keyed account over the
   * period (debit - credit normalised by account nature).
   */
  async balanceMovement(
    businessId: string,
    from: Date,
    to: Date,
    systemKey: string,
    nature: 'asset' | 'liability',
  ): Promise<number> {
    const coa = await this.host.prisma.client.chartOfAccount.findFirst({
      where: { businessId, systemKey },
      select: { id: true },
    });
    if (!coa) return 0;
    const agg = await this.host.prisma.client.ledgerEntry.aggregate({
      where: { businessId, accountId: coa.id, date: { gte: from, lte: to } },
      _sum: { debit: true, credit: true },
    });
    const debit = toNum(agg._sum.debit);
    const credit = toNum(agg._sum.credit);
    return nature === 'asset' ? debit - credit : credit - debit;
  }

  async balanceAt(
    businessId: string,
    asOf: Date,
    systemKey: string,
    nature: 'asset' | 'liability',
  ): Promise<number> {
    const coa = await this.host.prisma.client.chartOfAccount.findFirst({
      where: { businessId, systemKey },
      select: { id: true },
    });
    if (!coa) return 0;
    const agg = await this.host.prisma.client.ledgerEntry.aggregate({
      where: { businessId, accountId: coa.id, date: { lte: asOf } },
      _sum: { debit: true, credit: true },
    });
    const debit = toNum(agg._sum.debit);
    const credit = toNum(agg._sum.credit);
    return nature === 'asset' ? debit - credit : credit - debit;
  }

  /** The balance sheet of one currency's trial-balance rows. */
  balanceSheetOf(currency: string, asOf: Date, trial: AccountBalance[]): BalanceSheetCurrencySheet {
    type Bucket = { total: number; lines: BalanceSheetLine[] };
    const mk = (): Bucket => ({ total: 0, lines: [] });
    const assets = mk();
    const liabilities = mk();
    const equity = mk();
    let income = 0;
    let cogs = 0;
    let expense = 0;

    for (const a of trial) {
      const debit = toNum(a.debit);
      const credit = toNum(a.credit);
      const line: BalanceSheetLine = {
        accountId: a.accountId,
        systemKey: a.systemKey,
        name: a.name,
        amount: 0,
        currency,
      };
      switch (a.type) {
        case 'ASSET': {
          line.amount = +(debit - credit).toFixed(2);
          if (Math.abs(line.amount) < 0.005) continue;
          assets.lines.push(line);
          assets.total = +(assets.total + line.amount).toFixed(2);
          break;
        }
        case 'LIABILITY': {
          line.amount = +(credit - debit).toFixed(2);
          if (Math.abs(line.amount) < 0.005) continue;
          liabilities.lines.push(line);
          liabilities.total = +(liabilities.total + line.amount).toFixed(2);
          break;
        }
        case 'EQUITY': {
          line.amount = +(credit - debit).toFixed(2);
          if (Math.abs(line.amount) < 0.005) continue;
          equity.lines.push(line);
          equity.total = +(equity.total + line.amount).toFixed(2);
          break;
        }
        case 'INCOME':
          income += credit - debit;
          break;
        case 'COGS':
          cogs += debit - credit;
          break;
        case 'EXPENSE':
          expense += debit - credit;
          break;
      }
    }

    const netEquityFromIncome = +(income - cogs - expense).toFixed(2);
    const totalEquityWithRetained = +(equity.total + netEquityFromIncome).toFixed(2);
    const identityDelta = +(assets.total - liabilities.total - totalEquityWithRetained).toFixed(2);

    const findBy = (lines: BalanceSheetLine[], keys: string[]): number =>
      +lines.filter((l) => l.systemKey && keys.includes(l.systemKey)).reduce((s, l) => s + l.amount, 0).toFixed(2);

    return {
      asOf: asOf.toISOString(),
      currency,
      assets: {
        ...assets,
        cashAndBank: findBy(assets.lines, ['CASH', 'BANK', 'PAYMENT_PROCESSOR']),
        accountsReceivable: findBy(assets.lines, ['ACCOUNTS_RECEIVABLE']),
        inventory: findBy(assets.lines, ['INVENTORY_ASSET']),
      },
      liabilities: {
        ...liabilities,
        accountsPayable: findBy(liabilities.lines, ['ACCOUNTS_PAYABLE']),
        taxPayable: findBy(liabilities.lines, ['TAX_PAYABLE']),
        loans: findBy(liabilities.lines, ['LOAN_PAYABLE']),
      },
      equity: {
        ...equity,
        ownerEquity: findBy(equity.lines, ['OWNER_EQUITY', 'OWNER_DRAWINGS']),
        retainedEarnings: findBy(equity.lines, ['RETAINED_EARNINGS']),
      },
      netEquityFromIncome,
      identityHolds: Math.abs(identityDelta) < 0.05,
      identityDelta,
    };
  }
}
