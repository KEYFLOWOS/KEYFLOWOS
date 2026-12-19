import { PrismaService } from '../../../core/prisma/prisma.service';
import { READ_PAGE, readAllPages, toNum, type PnlAccountLine, type TaxSummaryReport, type DimensionRow } from '../ledger-reporting.service';

export interface LedgerReportingBreakdownsHost {
  getCurrency(businessId: string): Promise<string>;
  aggregateByAccount(businessId: string, from: Date, to: Date, types: string[], txIdFilter?: Set<string>): Promise<PnlAccountLine[]>;
  readonly prisma: PrismaService;
}

export class LedgerReportingBreakdownsDelegate {
  constructor(private readonly host: LedgerReportingBreakdownsHost) {}

  // ---- Tax Summary ----------------------------------------------------

  async getTaxSummary(businessId: string, from: Date, to: Date): Promise<TaxSummaryReport> {
    const currency = await this.host.getCurrency(businessId);

    // FIN4: derive tax figures from the ledger AND reconcile with
    // invoice tax fields. Net revenue (taxable sales) = INCOME credits
    // minus debits in the period. Tax collected = credits to
    // TAX_PAYABLE in the period. Tax paid on purchases = debits to
    // TAX_PAYABLE (input tax recovery). We then cross-check against the
    // sum of `Invoice.taxAmount` for invoices issued in the period —
    // any divergence (e.g. invoices not yet posted to the ledger) is
    // surfaced under `invoiceTaxes`.
    const [revenueLines, taxAgg, invoiceAgg] = await Promise.all([
      this.host.aggregateByAccount(businessId, from, to, ['INCOME']),
      (async () => {
        const taxPayableCoa = await this.host.prisma.client.chartOfAccount.findFirst({
          where: { businessId, systemKey: 'TAX_PAYABLE' },
          select: { id: true },
        });
        if (!taxPayableCoa) return { credit: 0, debit: 0 };
        const agg = await this.host.prisma.client.ledgerEntry.aggregate({
          where: { businessId, accountId: taxPayableCoa.id, date: { gte: from, lte: to } },
          _sum: { debit: true, credit: true },
        });
        return { credit: toNum(agg._sum.credit), debit: toNum(agg._sum.debit) };
      })(),
      this.host.prisma.client.invoice.aggregate({
        where: {
          businessId,
          deletedAt: null,
          status: { in: ['SENT', 'PAID', 'PARTIALLY_PAID', 'OVERDUE'] },
          issueDate: { gte: from, lte: to },
        },
        _sum: { taxAmount: true, subtotal: true },
      }),
    ]);

    const taxableSales = +revenueLines.reduce((s, l) => s + l.amount, 0).toFixed(2);
    const taxCollected = +taxAgg.credit.toFixed(2);
    const taxPaidOnPurchases = +taxAgg.debit.toFixed(2);
    const invoiceTaxAmount = +(toNum(invoiceAgg._sum.taxAmount) || 0).toFixed(2);
    const invoiceSubtotal = +(toNum(invoiceAgg._sum.subtotal) || 0).toFixed(2);

    const liabilities = await this.host.prisma.client.taxLiability.findMany({
      where: { businessId, periodEnd: { gte: from }, periodStart: { lte: to } },
      orderBy: { periodEnd: 'desc' },
      take: 24,
    });

    const estimatedDue = Math.max(0, +(taxCollected - taxPaidOnPurchases).toFixed(2));

    return {
      currency,
      period: { from: from.toISOString(), to: to.toISOString() },
      taxableSales,
      taxCollected,
      taxPaidOnPurchases,
      estimatedDue,
      invoiceTaxes: {
        taxAmount: invoiceTaxAmount,
        subtotal: invoiceSubtotal,
        ledgerToInvoiceDelta: +(taxCollected - invoiceTaxAmount).toFixed(2),
      },
      liabilities: liabilities.map((l) => ({
        id: l.id,
        type: l.type,
        periodStart: l.periodStart.toISOString(),
        periodEnd: l.periodEnd.toISOString(),
        taxableSales: toNum(l.taxableSales),
        taxCollected: toNum(l.taxCollected),
        taxPaid: toNum(l.taxPaid),
        amountDue: toNum(l.amountDue),
        status: l.status,
      })),
    };
  }

  // ---- Revenue & Expense by Dimension --------------------------------

  async getRevenueBy(
    businessId: string,
    dimension: 'customer' | 'product' | 'service' | 'source',
    from: Date,
    to: Date,
  ): Promise<DimensionRow[]> {
    if (dimension === 'customer') {
      // Every income entry of the range, paged past the 1000-row read cap (V1-15c, as LC-3).
      const grouped = await readAllPages((cursor) => this.host.prisma.client.ledgerEntry.findMany({
        where: {
          businessId,
          date: { gte: from, lte: to },
          account: { type: 'INCOME' },
          transaction: { contactId: { not: null } },
          ...(cursor ? { id: { gt: cursor } } : {}),
        },
        orderBy: { id: 'asc' },
        take: READ_PAGE,
        select: {
          id: true,
          credit: true,
          debit: true,
          transaction: { select: { contactId: true } },
        },
      }));
      const map = new Map<string, { total: number; count: number }>();
      for (const e of grouped) {
        const id = e.transaction?.contactId;
        if (!id) continue;
        const v = map.get(id) ?? { total: 0, count: 0 };
        v.total += toNum(e.credit) - toNum(e.debit);
        v.count += 1;
        map.set(id, v);
      }
      const ids = Array.from(map.keys());
      const contacts = ids.length
        ? await readAllPages((cursor) => this.host.prisma.client.contact.findMany({
            where: { id: cursor ? { in: ids, gt: cursor } : { in: ids } },
            orderBy: { id: 'asc' },
            take: READ_PAGE,
            select: { id: true, firstName: true, lastName: true, displayName: true, email: true },
          }))
        : [];
      const labels = new Map(
        contacts.map((c) => [
          c.id,
          c.displayName || `${c.firstName ?? ''} ${c.lastName ?? ''}`.trim() || c.email || c.id,
        ]),
      );
      return Array.from(map.entries())
        .map(([key, v]) => ({ key, label: labels.get(key) ?? 'Unknown', total: +v.total.toFixed(2), count: v.count }))
        .filter((r) => Math.abs(r.total) >= 0.005)
        .sort((a, b) => b.total - a.total);
    }

    if (dimension === 'product' || dimension === 'service') {
      // FIN4: ledger-derived. We sum ledger credit−debit on INCOME
      // accounts per FinancialTransaction (the authoritative figure),
      // then split that net per-txn revenue across invoice items
      // proportionally by `item.total / invoice.subtotal`. The ledger
      // remains the source of total amount; source rows are used only
      // for the dimension split (productId / category) which the
      // ledger does not carry.
      // Both reads page past the 1000-row read cap (V1-15c): the income entries, and the invoices they split over.
      const incomeEntries = await readAllPages((cursor) => this.host.prisma.client.ledgerEntry.findMany({
        where: { businessId, date: { gte: from, lte: to }, account: { type: 'INCOME' }, ...(cursor ? { id: { gt: cursor } } : {}) },
        orderBy: { id: 'asc' },
        take: READ_PAGE,
        select: { id: true, transactionId: true, debit: true, credit: true, transaction: { select: { sourceType: true, sourceId: true } } },
      }));
      const perTxn = new Map<string, { net: number; invoiceId?: string }>();
      for (const e of incomeEntries) {
        const cur = perTxn.get(e.transactionId) ?? { net: 0, invoiceId: undefined };
        cur.net += toNum(e.credit) - toNum(e.debit);
        if (e.transaction?.sourceType === 'Invoice' && e.transaction.sourceId) {
          cur.invoiceId = e.transaction.sourceId;
        }
        perTxn.set(e.transactionId, cur);
      }
      const invoiceIds = Array.from(new Set(Array.from(perTxn.values()).map((v) => v.invoiceId).filter(Boolean) as string[]));
      const invoices = invoiceIds.length
        ? await readAllPages((cursor) => this.host.prisma.client.invoice.findMany({
            where: { id: cursor ? { in: invoiceIds, gt: cursor } : { in: invoiceIds } },
            orderBy: { id: 'asc' },
            take: READ_PAGE,
            select: {
              id: true, subtotal: true,
              items: {
                where: dimension === 'service'
                  ? { product: { category: 'SERVICE' } }
                  : { product: { category: { in: ['PRODUCT', 'PACKAGE'] } } },
                select: { total: true, productId: true, description: true, product: { select: { name: true } } },
              },
            },
          }))
        : [];
      const invoiceById = new Map(invoices.map((i) => [i.id, i]));
      const map = new Map<string, { label: string; total: number; count: number }>();
      for (const v of perTxn.values()) {
        if (!v.invoiceId) continue;
        const inv = invoiceById.get(v.invoiceId);
        if (!inv) continue;
        const subtotal = Number(inv.subtotal ?? 0);
        if (subtotal <= 0) continue;
        for (const it of inv.items) {
          const share = Number(it.total) / subtotal;
          const allocated = v.net * share;
          if (!Number.isFinite(allocated) || Math.abs(allocated) < 0.005) continue;
          const k = it.productId ?? `desc:${it.description}`;
          const cur = map.get(k) ?? { label: it.product?.name ?? it.description ?? 'Unknown', total: 0, count: 0 };
          cur.total += allocated;
          cur.count += 1;
          map.set(k, cur);
        }
      }
      return Array.from(map.entries())
        .map(([key, v]) => ({ key, label: v.label, total: +v.total.toFixed(2), count: v.count }))
        .sort((a, b) => b.total - a.total);
    }

    // 'source' — group by Revenue COA systemKey.
    const lines = await this.host.aggregateByAccount(businessId, from, to, ['INCOME']);
    return lines
      .map((l) => ({ key: l.systemKey ?? l.accountId, label: l.name, total: l.amount, count: 1 }))
      .sort((a, b) => b.total - a.total);
  }

  async getExpenseBy(
    businessId: string,
    dimension: 'vendor' | 'category' | 'project',
    from: Date,
    to: Date,
  ): Promise<DimensionRow[]> {
    if (dimension === 'category') {
      const lines = await this.host.aggregateByAccount(businessId, from, to, ['EXPENSE', 'COGS']);
      return lines
        .map((l) => ({ key: l.systemKey ?? l.accountId, label: l.name, total: l.amount, count: 1 }))
        .sort((a, b) => b.total - a.total);
    }

    // FIN4: vendor + project — sum ledger debit-credit on EXPENSE/COGS
    // accounts grouped by FinancialTransaction; then group by the
    // dimension key looked up from the originating Expense source row
    // (ledger has no vendor/project columns, source is used only for
    // labelling, the amount comes straight from the ledger).
    // Every read here pages past the 1000-row read cap (V1-15c, as LC-3).
    const expEntries = await readAllPages((cursor) => this.host.prisma.client.ledgerEntry.findMany({
      where: {
        businessId,
        date: { gte: from, lte: to },
        account: { type: { in: ['EXPENSE', 'COGS'] } },
        ...(cursor ? { id: { gt: cursor } } : {}),
      },
      orderBy: { id: 'asc' },
      take: READ_PAGE,
      select: {
        id: true,
        transactionId: true,
        debit: true,
        credit: true,
        transaction: { select: { sourceType: true, sourceId: true, contactId: true } },
      },
    }));
    const perTxn = new Map<string, { net: number; sourceId?: string; contactId?: string }>();
    for (const e of expEntries) {
      const cur = perTxn.get(e.transactionId) ?? { net: 0, sourceId: undefined, contactId: undefined };
      cur.net += toNum(e.debit) - toNum(e.credit);
      if (e.transaction?.sourceType === 'Expense' && e.transaction.sourceId) cur.sourceId = e.transaction.sourceId;
      if (e.transaction?.contactId) cur.contactId = e.transaction.contactId;
      perTxn.set(e.transactionId, cur);
    }
    const expenseIds = Array.from(new Set(Array.from(perTxn.values()).map((v) => v.sourceId).filter(Boolean) as string[]));
    const expenseMeta = expenseIds.length
      ? await readAllPages((cursor) => this.host.prisma.client.expense.findMany({
          where: { id: cursor ? { in: expenseIds, gt: cursor } : { in: expenseIds } },
          orderBy: { id: 'asc' },
          take: READ_PAGE,
          select: { id: true, vendor: true, contactId: true, projectId: true },
        }))
      : [];
    const expenseById = new Map(expenseMeta.map((e) => [e.id, e]));

    if (dimension === 'vendor') {
      const contactIds = Array.from(new Set([
        ...Array.from(perTxn.values()).map((v) => v.contactId).filter(Boolean) as string[],
        ...expenseMeta.map((e) => e.contactId).filter(Boolean) as string[],
      ]));
      const contacts = contactIds.length
        ? await readAllPages((cursor) => this.host.prisma.client.contact.findMany({
            where: { id: cursor ? { in: contactIds, gt: cursor } : { in: contactIds } },
            orderBy: { id: 'asc' },
            take: READ_PAGE,
            select: { id: true, displayName: true, firstName: true, lastName: true },
          }))
        : [];
      const contactLabel = new Map(contacts.map((c) => [c.id, c.displayName || `${c.firstName ?? ''} ${c.lastName ?? ''}`.trim()]));
      const map = new Map<string, { label: string; total: number; count: number }>();
      for (const v of perTxn.values()) {
        if (Math.abs(v.net) < 0.005) continue;
        const exp = v.sourceId ? expenseById.get(v.sourceId) : undefined;
        const contactId = exp?.contactId ?? v.contactId ?? null;
        const vendor = exp?.vendor ?? null;
        const k = contactId ?? vendor ?? 'unknown';
        const label = (contactId && contactLabel.get(contactId)) || vendor || 'Unknown';
        const cur = map.get(k) ?? { label, total: 0, count: 0 };
        cur.total += v.net;
        cur.count += 1;
        map.set(k, cur);
      }
      return Array.from(map.entries())
        .map(([key, v]) => ({ key, label: v.label, total: +v.total.toFixed(2), count: v.count }))
        .sort((a, b) => b.total - a.total);
    }

    // project
    const projectIds = Array.from(new Set(expenseMeta.map((e) => e.projectId).filter(Boolean) as string[]));
    const projects = projectIds.length
      ? await readAllPages((cursor) => this.host.prisma.client.project.findMany({
          where: { id: cursor ? { in: projectIds, gt: cursor } : { in: projectIds } },
          orderBy: { id: 'asc' },
          take: READ_PAGE,
          select: { id: true, name: true },
        }))
      : [];
    const labels = new Map(projects.map((p) => [p.id, p.name]));
    const map = new Map<string, { label: string; total: number; count: number }>();
    for (const v of perTxn.values()) {
      if (Math.abs(v.net) < 0.005) continue;
      const exp = v.sourceId ? expenseById.get(v.sourceId) : undefined;
      const id = exp?.projectId;
      if (!id) continue;
      const cur = map.get(id) ?? { label: labels.get(id) ?? 'Unknown', total: 0, count: 0 };
      cur.total += v.net;
      cur.count += 1;
      map.set(id, cur);
    }
    return Array.from(map.entries())
      .map(([key, v]) => ({ key, label: v.label, total: +v.total.toFixed(2), count: v.count }))
      .sort((a, b) => b.total - a.total);
  }

  async getApAging(businessId: string, asOf: Date = new Date()) {
    const currency = await this.host.getCurrency(businessId);
    const apCoa = await this.host.prisma.client.chartOfAccount.findFirst({
      where: { businessId, systemKey: 'ACCOUNTS_PAYABLE' },
      select: { id: true },
    });

    const buckets = {
      current: { total: 0, count: 0 },
      d_1_30: { total: 0, count: 0 },
      d_31_60: { total: 0, count: 0 },
      d_61_90: { total: 0, count: 0 },
      d_over_90: { total: 0, count: 0 },
    };
    type Row = { key: string; label: string; total: number; current: number; d1to30: number; d31to60: number; d61to90: number; d90plus: number };
    const vendors = new Map<string, Row>();
    let total = 0;

    if (!apCoa) {
      return {
        asOf: asOf.toISOString(), currency, total: 0, count: 0, buckets, vendors: [],
      };
    }

    // FIN4: derive AP aging from the ledger by netting per economic
    // document (sourceType + sourceId), NOT per transaction. A bill
    // creation and its later payment are typically separate
    // FinancialTransactions sharing the same `sourceId`, so per-txn
    // netting would falsely leave settled bills "open". For each
    // (sourceType, sourceId) group, remaining liability = Σ credits −
    // Σ debits to AP across all member transactions. Groups with zero
    // remaining are fully settled and dropped. Orphan AP postings
    // without a sourceId are netted by transactionId as a fallback.
    // Every AP entry, and below every open bill, paged past the 1000-row read cap (V1-15c, as LC-3).
    const apEntries = await readAllPages((cursor) => this.host.prisma.client.ledgerEntry.findMany({
      where: { businessId, accountId: apCoa.id, date: { lte: asOf }, ...(cursor ? { id: { gt: cursor } } : {}) },
      orderBy: { id: 'asc' },
      take: READ_PAGE,
      select: {
        id: true,
        transactionId: true,
        debit: true,
        credit: true,
        transaction: { select: { sourceType: true, sourceId: true, contactId: true } },
      },
    }));
    type Group = { key: string; sourceType: string | null; sourceId: string | null; contactId: string | null; remaining: number };
    const groups = new Map<string, Group>();
    for (const e of apEntries) {
      const t = e.transaction;
      const sType = t?.sourceType ?? null;
      const sId = t?.sourceId ?? null;
      const key = sType && sId ? `${sType}:${sId}` : `txn:${e.transactionId}`;
      const g = groups.get(key) ?? { key, sourceType: sType, sourceId: sId, contactId: t?.contactId ?? null, remaining: 0 };
      g.remaining += toNum(e.credit) - toNum(e.debit);
      groups.set(key, g);
    }
    const openGroups = Array.from(groups.values()).filter((g) => g.remaining > 0.005);

    if (openGroups.length === 0) {
      return { asOf: asOf.toISOString(), currency, total: 0, count: 0, buckets, vendors: [] };
    }

    const expenseIds = openGroups
      .filter((g) => g.sourceType === 'Expense' && !!g.sourceId)
      .map((g) => g.sourceId as string);
    const expenseMeta = expenseIds.length
      ? await readAllPages((cursor) => this.host.prisma.client.expense.findMany({
          where: { id: cursor ? { in: expenseIds, gt: cursor } : { in: expenseIds } },
          orderBy: { id: 'asc' },
          take: READ_PAGE,
          select: { id: true, vendor: true, contactId: true, dueDate: true },
        }))
      : [];
    const expenseById = new Map(expenseMeta.map((e) => [e.id, e]));

    for (const g of openGroups) {
      const remaining = g.remaining;
      const meta = g.sourceType === 'Expense' && g.sourceId ? expenseById.get(g.sourceId) : undefined;
      const dueDate = meta?.dueDate ?? null;
      const vendor = meta?.vendor ?? null;
      const contactId = meta?.contactId ?? g.contactId ?? null;

      total += remaining;
      const days = dueDate ? Math.floor((asOf.getTime() - dueDate.getTime()) / 86400000) : 0;
      let bucket: keyof typeof buckets;
      let field: keyof Omit<Row, 'key' | 'label' | 'total'>;
      if (!dueDate || days <= 0) { bucket = 'current'; field = 'current'; }
      else if (days <= 30) { bucket = 'd_1_30'; field = 'd1to30'; }
      else if (days <= 60) { bucket = 'd_31_60'; field = 'd31to60'; }
      else if (days <= 90) { bucket = 'd_61_90'; field = 'd61to90'; }
      else { bucket = 'd_over_90'; field = 'd90plus'; }
      buckets[bucket].total += remaining;
      buckets[bucket].count += 1;

      const key = contactId ?? vendor ?? 'unspecified';
      const row = vendors.get(key) ?? {
        key,
        label: vendor ?? 'Unknown vendor',
        total: 0, current: 0, d1to30: 0, d31to60: 0, d61to90: 0, d90plus: 0,
      };
      row.total += remaining;
      row[field] += remaining;
      vendors.set(key, row);
    }

    // Round once at the end.
    const round = (n: number) => +n.toFixed(2);
    for (const k of Object.keys(buckets) as Array<keyof typeof buckets>) {
      buckets[k].total = round(buckets[k].total);
    }

    return {
      asOf: asOf.toISOString(),
      currency,
      total: round(total),
      count: vendors.size,
      buckets,
      vendors: Array.from(vendors.values()).map((v) => ({
        ...v,
        total: round(v.total),
        current: round(v.current),
        d1to30: round(v.d1to30),
        d31to60: round(v.d31to60),
        d61to90: round(v.d61to90),
        d90plus: round(v.d90plus),
      })).sort((a, b) => b.total - a.total),
    };
  }
}
