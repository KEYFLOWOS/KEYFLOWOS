import { Injectable, Inject, Logger, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';
import { AiUsageService } from '../ai/ai-usage.service';
import { CommerceStatsService, OPEN_RECEIVABLE_STATUSES, OPEN_RECEIVABLE_STATUS_LIST } from './commerce-stats.service';
import { CommerceService } from './commerce.service';
import { readStoredPayments } from './invoice-workflow.service';
import { CatalogService } from '../catalog/catalog.service';
import { simulateCashflowRunway } from '@keyflow/shared';
import {
  buildCommerceCommandPrompt,
  buildInvoiceReminderPrompt,
} from './prompts/commerce-command.prompt';
import {
  buildCollectionsScoringPrompt,
  buildPaymentPlanPrompt,
  buildQuoteFollowUpPrompt,
  buildChurnRiskPrompt,
  buildRevenueJourneyPrompt,
} from './prompts/innovation.prompt';

/**
 * V1-41c-MONEY-ROW-COUNTERS (V1-41 deviation, V1-41b residual): the Payment
 * rows the balance contract reads as money, SUCCESSFUL and REFUNDED
 * (balanceOfStoredRows ignores every other row). A PENDING row (a customer's
 * offline intent, an extracted amount awaiting a member), a FAILED attempt and
 * a CONFIRMED extracted row (kept beside the SUCCESSFUL payment the member
 * recorded from it, V1-41b) are not payments; the counters below counted them.
 * Spread it beside a businessId filter: Payment sits outside the tenant
 * extension (M31), so a row carrying another tenant's id is not this tenant's.
 */
const MONEY_ROW_WHERE = { status: { in: ['SUCCESSFUL', 'REFUNDED'] } } satisfies Prisma.PaymentWhereInput;

/**
 * V1-41c: how many payments the rows hold, i.e. the SUCCESSFUL entries
 * balanceOfStoredRows adds into `paid` (readStoredPayments). A refund row is
 * not a payment; a pre-V1-29 flipped original (a positive REFUNDED row) is the
 * payment it stood for plus its refund, so it counts once. A count, not an
 * amount: money itself is read through balanceOfStoredRows.
 */
function paymentsReceived(rows: ReadonlyArray<{ amount: number | string | { toNumber(): number }; status: string }>): number {
  let count = 0;
  for (const entry of readStoredPayments(rows)) {
    if (entry.status === 'SUCCESSFUL') count += 1;
  }
  return count;
}

@Injectable()
export class CommerceAiService {
  private readonly logger = new Logger(CommerceAiService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AiUsageService) private readonly aiUsage: AiUsageService,
    @Inject(CommerceStatsService) private readonly stats: CommerceStatsService,
    @Inject(CatalogService) private readonly catalog: CatalogService,
    // V1-QUOTE-CHAIN-finish (SEC-V50-4): the quote actions go through the
    // quote transition table (CommerceService.updateQuoteStatus).
    // V1-42-DM-LIFECYCLE-OWNER-CAS: invoice status commands go through the
    // operator paths (recordPayment, the workflow), never a raw status write.
    @Inject(CommerceService) private readonly commerce: CommerceService,
  ) {}

  private get db() {
    return this.prisma.client;
  }

  sanitizeAiInput(input: string, maxLen = 500): string {
    let sanitized = input;
    const injectionPatterns = [
      /<\|system\|>/gi,
      /<\|user\|>/gi,
      /<\|assistant\|>/gi,
      /\[INST\]/gi,
      /\[\/INST\]/gi,
      /<<SYS>>/gi,
      /<<\/SYS>>/gi,
      /<\/s>/gi,
      /^Human:/gim,
      /^Assistant:/gim,
      /^System:/gim,
    ];
    for (const pattern of injectionPatterns) {
      sanitized = sanitized.replace(pattern, '');
    }
    // eslint-disable-next-line no-control-regex
    sanitized = sanitized.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');
    return sanitized.slice(0, maxLen);
  }

  private async buildCommerceContext(businessId: string): Promise<string> {
    const [products, invoices, quotes, contacts] = await Promise.all([
      this.db.product.findMany({
        where: { businessId, deletedAt: null },
        select: { id: true, name: true, price: true, category: true, isActive: true, currency: true },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
      this.db.invoice.findMany({
        where: { businessId, deletedAt: null },
        select: {
          id: true, invoiceNumber: true, status: true, total: true, currency: true,
          dueDate: true, paidAt: true, createdAt: true,
          contact: { select: { id: true, firstName: true, lastName: true, email: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
      this.db.quote.findMany({
        where: { businessId, deletedAt: null },
        select: {
          id: true, quoteNumber: true, status: true, total: true, currency: true,
          expiryDate: true, createdAt: true,
          contact: { select: { id: true, firstName: true, lastName: true, email: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 30,
      }),
      this.db.contact.findMany({
        where: { businessId, deletedAt: null },
        select: { id: true, firstName: true, lastName: true, email: true, status: true },
        orderBy: { createdAt: 'desc' },
        take: 100,
      }),
    ]);

    const now = new Date();
    const parts: string[] = [];

    parts.push(`Products (${products.length}):`);
    products.forEach((p) => {
      parts.push(`  - ${p.name} (${p.category}, $${p.price} ${p.currency}, ${p.isActive ? 'Active' : 'Inactive'})`);
    });

    parts.push(`\nInvoices (${invoices.length}):`);
    invoices.forEach((inv) => {
      const contactName = inv.contact
        ? `${inv.contact.firstName ?? ''} ${inv.contact.lastName ?? ''}`.trim() || inv.contact.email || 'Unknown'
        : 'No contact';
      const daysOverdue = inv.dueDate && inv.status !== 'PAID'
        ? Math.max(0, Math.floor((now.getTime() - new Date(inv.dueDate).getTime()) / 86400000))
        : 0;
      parts.push(`  - #${inv.invoiceNumber} | ${inv.status} | $${Number(inv.total)} ${inv.currency} | ${contactName}${daysOverdue > 0 ? ` | ${daysOverdue} days overdue` : ''}`);
    });

    parts.push(`\nQuotes (${quotes.length}):`);
    quotes.forEach((q) => {
      const contactName = q.contact
        ? `${q.contact.firstName ?? ''} ${q.contact.lastName ?? ''}`.trim() || q.contact.email || 'Unknown'
        : 'No contact';
      parts.push(`  - #${q.quoteNumber} | ${q.status} | $${Number(q.total)} ${q.currency} | ${contactName}`);
    });

    parts.push(`\nContacts (${contacts.length}):`);
    contacts.slice(0, 30).forEach((c) => {
      const name = `${c.firstName ?? ''} ${c.lastName ?? ''}`.trim() || c.email || 'Unknown';
      parts.push(`  - ${name} (${c.status}) [ID: ${c.id}]`);
    });

    return parts.join('\n');
  }

  /**
   * The invoice a command names, by id or by number, in this tenant.
   *
   * V1-42 review (SEC-V42-2): mark_paid records a real payment and its ledger
   * posting, and void_invoice reverses the receivable, on the invoice found
   * here. A number was matched with `contains` and findFirst (no order, no
   * exact match), so `INV-001` could pay `INV-0012`. The invoice whose number
   * is exactly the one given wins (numbers are unique per business). Failing
   * that, a partial number (the command prompt allows one) must match exactly
   * one invoice; one that matches more is refused, naming the ambiguity, and
   * nothing is touched.
   */
  private async findInvoice(
    businessId: string,
    params: Record<string, any>,
  ): Promise<{ invoice: { id: string; invoiceNumber: string } | null; error: string }> {
    const select = { id: true, invoiceNumber: true } as const;
    const notFound = { invoice: null, error: 'Invoice not found' };
    if (params.invoiceId) {
      const invoice = await this.db.invoice.findFirst({
        where: { id: String(params.invoiceId), businessId, deletedAt: null },
        select,
      });
      return invoice ? { invoice, error: '' } : notFound;
    }
    if (params.invoiceNumber) {
      const number = String(params.invoiceNumber);
      const exact = await this.db.invoice.findFirst({
        where: { businessId, invoiceNumber: number, deletedAt: null },
        select,
      });
      if (exact) return { invoice: exact, error: '' };
      const partial = await this.db.invoice.findMany({
        where: { businessId, invoiceNumber: { contains: number }, deletedAt: null },
        select,
        take: 2,
      });
      if (partial.length === 1) return { invoice: partial[0], error: '' };
      if (partial.length > 1) {
        return { invoice: null, error: `Invoice number "${number}" matches more than one invoice; give the full number` };
      }
    }
    return notFound;
  }

  /**
   * V1-53b-QUOTE-RESIDUALS: the quote a KEY quote action names by number, in
   * this business and not deleted. The lookup was `quoteNumber: { contains }`
   * with the first match taken, so "Q-1" acted on Q-10 or Q-11 and an absent
   * "Q-2" on Q-20. The number now matches exactly: the exact spelling first
   * ((businessId, quoteNumber) is unique), else the one quote equal to it
   * ignoring case. Prisma sends an insensitive `equals` to Postgres as ILIKE
   * with the value unescaped, so LIKE wildcards are escaped here and every
   * candidate is checked again in code. No match answers quote_not_found;
   * two quotes equal ignoring case, neither spelled as asked, answer
   * quote_ambiguous; neither acts on any quote.
   */
  private async findQuoteByNumber(
    businessId: string,
    raw: unknown,
  ): Promise<
    | { quote: { id: string; quoteNumber: string } }
    | { error: { success: false; error: string; code?: 'quote_not_found' | 'quote_ambiguous' } }
  > {
    const quoteNumber = typeof raw === 'string' || typeof raw === 'number' ? String(raw).trim() : '';
    if (!quoteNumber) return { error: { success: false, error: 'Quote number is required' } };
    const select = { id: true, quoteNumber: true } as const;
    const exact = await this.db.quote.findFirst({
      where: { businessId, quoteNumber, deletedAt: null },
      select,
    });
    if (exact) return { quote: exact };
    const lowered = quoteNumber.toLowerCase();
    const candidates = (
      await this.db.quote.findMany({
        where: {
          businessId,
          quoteNumber: { equals: quoteNumber.replace(/[\\%_]/g, '\\$&'), mode: 'insensitive' },
          deletedAt: null,
        },
        select,
        take: 5,
      })
    ).filter((q) => q.quoteNumber.toLowerCase() === lowered);
    if (candidates.length === 1) return { quote: candidates[0]! };
    if (candidates.length > 1) {
      const numbers = candidates.map((q) => q.quoteNumber).join(', ');
      return {
        error: {
          success: false,
          code: 'quote_ambiguous',
          error: `Quote "${quoteNumber}" is ambiguous: it matches more than one quote (${numbers}). Use the exact quote number.`,
        },
      };
    }
    return { error: { success: false, code: 'quote_not_found', error: `Quote "${quoteNumber}" not found` } };
  }

  private async findProduct(businessId: string, params: Record<string, any>) {
    if (params.productId) {
      return this.db.product.findFirst({
        where: { id: String(params.productId), businessId, deletedAt: null },
        select: { id: true, name: true },
      });
    }
    if (params.productName) {
      return this.db.product.findFirst({
        where: { businessId, name: { contains: String(params.productName), mode: 'insensitive' }, deletedAt: null },
        select: { id: true, name: true },
      });
    }
    return null;
  }

  private toMonthlyRunRate(amount: number, frequency: string | null | undefined): number {
    if (!Number.isFinite(amount) || amount <= 0) return 0;
    switch ((frequency ?? 'MONTHLY').toUpperCase()) {
      case 'WEEKLY':
        return amount * (52 / 12);
      case 'BIWEEKLY':
        return amount * (26 / 12);
      case 'QUARTERLY':
        return amount / 3;
      case 'YEARLY':
      case 'ANNUALLY':
        return amount / 12;
      case 'MONTHLY':
      default:
        return amount;
    }
  }

  private deterministicTenantSeed(businessId: string, periodKey: string): number {
    const input = `${businessId}:${periodKey}`;
    let h = 2166136261 >>> 0;
    for (let i = 0; i < input.length; i++) {
      h ^= input.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h || 1;
  }

  async analyzeRevenue(businessId: string) {
    interface CommerceStatsSnapshot {
      currency?: string;
      totalRevenue?: number;
      outstandingAmount?: number;
      overdueAmount?: number;
      monthlyPaid?: number;
      quoteConversionRate?: number;
      topProducts?: Array<{ name: string; revenue: number; count: number }>;
      revenueByMonth?: Array<{ month?: string; revenue?: number }>;
    }
    const [rawStats, paidInvoices] = await Promise.all([
      this.stats.getCommerceStats(businessId),
      typeof (this.db as any).invoice?.findMany === 'function'
        ? this.db.invoice.findMany({
            where: { businessId, deletedAt: null, status: 'PAID' },
            select: {
              total: true,
              contactId: true,
              contact: { select: { firstName: true, lastName: true, email: true } },
            },
            take: 500,
          })
        : Promise.resolve([] as Array<{ total: unknown; contactId: string | null; contact?: { firstName?: string | null; lastName?: string | null; email?: string | null } | null }>),
    ]);

    const statsData = rawStats as CommerceStatsSnapshot;
    const currency = statsData.currency ?? 'TTD';
    const totalRevenue = Number.isFinite(Number(statsData.totalRevenue)) ? Math.max(0, Number(statsData.totalRevenue)) : 0;
    const outstandingAmount = Number.isFinite(Number(statsData.outstandingAmount)) ? Math.max(0, Number(statsData.outstandingAmount)) : 0;
    const overdueAmount = Number.isFinite(Number(statsData.overdueAmount)) ? Math.max(0, Number(statsData.overdueAmount)) : 0;
    const monthlyPaid = Number.isFinite(Number(statsData.monthlyPaid)) ? Math.max(0, Number(statsData.monthlyPaid)) : 0;
    const quoteConversionRate = Number.isFinite(Number(statsData.quoteConversionRate)) ? Math.max(0, Number(statsData.quoteConversionRate)) : 0;
    const months = Array.isArray(statsData.revenueByMonth) ? statsData.revenueByMonth : [];

    const hasRevenueActivity = totalRevenue > 0 || outstandingAmount > 0 || overdueAmount > 0 || paidInvoices.length > 0;
    const overdueRatio = totalRevenue + outstandingAmount > 0 ? overdueAmount / (totalRevenue + outstandingAmount) : 0;
    const healthScore = hasRevenueActivity
      ? Math.min(100, Math.max(15, Math.round(70 + Math.min(20, quoteConversionRate * 0.25) - overdueRatio * 45)))
      : 0;
    const healthLabel = !hasRevenueActivity
      ? 'insufficient_data'
      : healthScore >= 80
        ? 'excellent'
        : healthScore >= 60
          ? 'good'
          : healthScore >= 40
            ? 'fair'
            : 'needs_attention';

    const clientMap = new Map<string, { name: string; revenue: number; invoices: number }>();
    for (const inv of paidInvoices) {
      if (!inv.contactId) continue;
      const existing = clientMap.get(inv.contactId) ?? {
        name: `${inv.contact?.firstName ?? ''} ${inv.contact?.lastName ?? ''}`.trim() || inv.contact?.email || 'Client',
        revenue: 0,
        invoices: 0,
      };
      existing.revenue += Number(inv.total ?? 0);
      existing.invoices += 1;
      clientMap.set(inv.contactId, existing);
    }
    const topClients = [...clientMap.values()]
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5)
      .map((c) => ({ name: c.name, revenue: Math.round(c.revenue * 100) / 100, invoices: c.invoices }));

    const trends = months.slice(-3).map((m) => ({
      period: m.month ?? 'recent',
      revenue: Number(m.revenue ?? 0),
    }));

    const recommendations: Array<{ title: string; description: string; priority: string }> = [];
    if (overdueAmount > 0) {
      recommendations.push({
        title: 'Prioritize overdue invoice collections',
        description: `${currency} ${overdueAmount.toFixed(2)} is currently overdue out of ${currency} ${outstandingAmount.toFixed(2)} outstanding.`,
        priority: 'high',
      });
    }
    if (hasRevenueActivity && quoteConversionRate < 40) {
      recommendations.push({
        title: 'Improve quote-to-invoice conversion',
        description: `Current conversion rate is ${quoteConversionRate.toFixed(1)}%. Follow up on sent quotes within 48 hours.`,
        priority: 'medium',
      });
    }

    return {
      summary: !hasRevenueActivity
        ? `Deterministic revenue analysis (Engine E05): no recorded revenue or receivables activity yet (${currency}).`
        : `Deterministic revenue analysis (Engine E05): ${currency} ${totalRevenue.toFixed(2)} total collected (${currency} ${monthlyPaid.toFixed(2)} this month), ${currency} ${overdueAmount.toFixed(2)} overdue.`,
      currency,
      totalRevenue,
      monthlyPaid,
      outstandingAmount,
      overdueAmount,
      trends,
      topClients,
      topProducts: statsData.topProducts ?? [],
      recommendations,
      healthScore,
      healthLabel,
      engine: 'E05',
    };
  }

  async generateInvoiceReminder(businessId: string, invoiceId: string) {
    const invoice = await this.db.invoice.findFirst({
      where: { id: invoiceId, businessId, deletedAt: null },
      include: {
        contact: { select: { firstName: true, lastName: true, email: true, phone: true } },
        business: { select: { name: true, email: true, phone: true } },
        items: true,
      },
    });
    if (!invoice) throw new NotFoundException('Invoice not found');

    const contactName = invoice.contact
      ? `${invoice.contact.firstName ?? ''} ${invoice.contact.lastName ?? ''}`.trim() || invoice.contact.email || 'Customer'
      : 'Customer';
    const now = new Date();
    const daysOverdue = invoice.dueDate
      ? Math.max(0, Math.floor((now.getTime() - new Date(invoice.dueDate).getTime()) / 86400000))
      : 0;

    const contextBlock = `Invoice #${invoice.invoiceNumber}
Amount: $${Number(invoice.total)} ${invoice.currency}
Status: ${invoice.status}
Due Date: ${invoice.dueDate ? new Date(invoice.dueDate).toLocaleDateString('en-TT') : 'Not set'}
Days Overdue: ${daysOverdue}
Contact: ${contactName}
Contact Email: ${invoice.contact?.email ?? 'N/A'}
Business Name: ${invoice.business?.name ?? 'My Business'}
Items: ${invoice.items.map((i: any) => `${i.description} ($${Number(i.total)})`).join(', ')}`;

    const result = await this.aiUsage.callAi({
      businessId,
      feature: 'commerce_invoice_reminder',
      messages: [
        { role: 'system', content: buildInvoiceReminderPrompt(contextBlock) },
        { role: 'user', content: `Draft a payment reminder for this ${daysOverdue > 14 ? 'significantly overdue' : daysOverdue > 0 ? 'overdue' : 'upcoming'} invoice.` },
      ],
      maxTokens: 1500,
      temperature: 0.5,
      outputCategory: 'messages',
    });

    try {
      return JSON.parse(result.content);
    } catch (err) { this.logger.warn(`[commerce-ai.service] non-fatal error: ${err instanceof Error ? err.message : String(err)}`);
      return { subject: `Payment Reminder - Invoice #${invoice.invoiceNumber}`, message: result.content, tone: 'firm', alternativeMessages: [] };
    }
  }

  async suggestPricing(businessId: string, productId: string) {
    const product = await this.db.product.findFirst({
      where: { id: productId, businessId, deletedAt: null },
    });
    if (!product) throw new NotFoundException('Product not found');

    const [relatedInvoices, allProducts] = await Promise.all([
      this.db.invoiceItem.findMany({
        where: {
          invoice: { businessId, deletedAt: null, status: { notIn: ['VOID', 'DRAFT', 'FAILED', 'FULLY_CREDITED'] } },
          productId,
        },
        select: { unitPrice: true, quantity: true, total: true },
        take: 200,
      }),
      this.db.product.findMany({
        where: { businessId, deletedAt: null, category: product.category },
        select: { name: true, price: true },
      }),
    ]);

    const currentPrice = Number.isFinite(Number(product.price)) ? Math.max(0, Number(product.price)) : 0;
    const peerPrices = allProducts
      .map((p) => Number(p.price))
      .filter((n) => Number.isFinite(n) && n > 0)
      .sort((a, b) => a - b);
    // Exact statistical median (average of middle pair when even)
    const medianPeer =
      peerPrices.length === 0
        ? currentPrice
        : peerPrices.length % 2 === 1
          ? peerPrices[Math.floor(peerPrices.length / 2)]!
          : (peerPrices[peerPrices.length / 2 - 1]! + peerPrices[peerPrices.length / 2]!) / 2;

    const validLines = relatedInvoices.filter(
      (i) => Number.isFinite(Number(i.quantity)) && Number(i.quantity) > 0 && Number.isFinite(Number(i.total)) && Number(i.total) >= 0,
    );
    const totalQty = validLines.reduce((sum, i) => sum + Number(i.quantity), 0);
    const totalSales = validLines.reduce((sum, i) => sum + Number(i.total), 0);
    const realizedAvg = totalQty > 0 ? totalSales / totalQty : currentPrice;

    let suggestedPrice: number;
    if (currentPrice <= 0) {
      const anchor = realizedAvg > 0 ? realizedAvg : medianPeer;
      suggestedPrice = Math.round(anchor * 100) / 100;
    } else {
      const blended = currentPrice * 0.5 + realizedAvg * 0.25 + medianPeer * 0.25;
      const bounded = Math.min(currentPrice * 1.15, Math.max(currentPrice * 0.9, blended));
      suggestedPrice = Math.round(bounded * 100) / 100;
    }

    return {
      currentPrice,
      suggestedPrice,
      currency: product.currency,
      sampleLineItems: validLines.length,
      peerCount: peerPrices.length,
      reasoning: `Deterministic pricing benchmark (Engine E05): compared current price (${currentPrice.toFixed(2)}), realized average across ${validLines.length} non-void invoice line items (${realizedAvg.toFixed(2)}), and ${peerPrices.length} category peers (exact median ${medianPeer.toFixed(2)}).`,
      factors: [
        `Realized weighted average unit price: ${realizedAvg.toFixed(2)} (${totalQty} units sold across ${validLines.length} lines)`,
        `Category exact median across ${peerPrices.length} products: ${medianPeer.toFixed(2)}`,
      ],
      strategies: [
        suggestedPrice > currentPrice
          ? `Test a gradual +${(((suggestedPrice - currentPrice) / Math.max(0.01, currentPrice)) * 100).toFixed(1)}% price step on new quotes`
          : 'Maintain current list price and protect margins via value bundling rather than discounting',
      ],
      engine: 'E05',
    };
  }

  async cashFlowForecast(businessId: string) {
    interface CashflowStatsSnapshot {
      currency?: string;
      totalRevenue?: number;
      monthlyPaid?: number;
      outstandingAmount?: number;
      overdueAmount?: number;
      revenueByMonth?: Array<{ month?: string; revenue?: number }>;
    }
    const now = new Date();
    const ninetyDaysAgo = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
    const periodKey = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;

    const [rawStats, recurringInvoices, overdueInvoices, recentExpenses, recurringExpenses] = await Promise.all([
      this.stats.getCommerceStats(businessId),
      this.db.recurringInvoice.findMany({
        where: { businessId, status: 'ACTIVE', deletedAt: null },
        select: { name: true, frequency: true, amount: true, nextRunDate: true },
        take: 50,
      }),
      this.db.invoice.findMany({
        where: { businessId, deletedAt: null, status: 'OVERDUE' },
        select: { id: true, invoiceNumber: true, total: true, dueDate: true },
        orderBy: { total: 'desc' },
        take: 10,
      }),
      typeof (this.db as any).expense?.findMany === 'function'
        ? this.db.expense.findMany({
            where: { businessId, deletedAt: null, status: { not: 'VOID' }, date: { gte: ninetyDaysAgo } },
            select: { amount: true, date: true, status: true },
            take: 1000,
          })
        : Promise.resolve([] as Array<{ amount: unknown; date: Date; status: string }>),
      typeof (this.db as any).recurringExpense?.findMany === 'function'
        ? this.db.recurringExpense.findMany({
            where: { businessId, isActive: true, cancelledAt: null },
            select: { amount: true, frequency: true },
            take: 100,
          })
        : Promise.resolve([] as Array<{ amount: unknown; frequency: string }>),
    ]);

    const statsData = rawStats as CashflowStatsSnapshot;
    const currency = statsData.currency ?? 'TTD';
    const months = Array.isArray(statsData.revenueByMonth)
      ? statsData.revenueByMonth.map((m) => Number(m.revenue ?? 0)).filter((v) => Number.isFinite(v) && v >= 0)
      : [];

    const recurringMonthlyInflow = recurringInvoices.reduce(
      (sum, r) => sum + this.toMonthlyRunRate(Number((r as any).amount ?? 0), r.frequency),
      0,
    );
    const historicalRevenueMean =
      months.length > 0
        ? months.reduce((a, b) => a + b, 0) / months.length
        : Math.max(0, Number(statsData.monthlyPaid ?? 0));
    const monthlyRevenueMean = Math.max(historicalRevenueMean, recurringMonthlyInflow);

    // Unbiased sample variance (n - 1) instead of population variance (n)
    const sampleVariance =
      months.length > 1
        ? months.reduce((acc, v) => acc + (v - historicalRevenueMean) ** 2, 0) / (months.length - 1)
        : 0;
    const revenueVolatility =
      months.length > 1 && historicalRevenueMean > 0
        ? Math.min(0.8, Math.max(0.05, Math.sqrt(sampleVariance) / historicalRevenueMean))
        : 0.25;

    // Real recorded expense monthly aggregation + active recurring expenses (NEVER fabricated 72% ratio)
    const expensesByMonth = new Map<string, number>();
    let totalRecordedExpenses90d = 0;
    for (const exp of recentExpenses) {
      const amt = Number(exp.amount ?? 0);
      if (!Number.isFinite(amt) || amt <= 0) continue;
      totalRecordedExpenses90d += amt;
      const d = new Date(exp.date);
      const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
      expensesByMonth.set(key, (expensesByMonth.get(key) ?? 0) + amt);
    }
    const expenseMonthValues = [...expensesByMonth.values()];
    const observedMonthlyExpenseMean =
      expenseMonthValues.length > 0 ? totalRecordedExpenses90d / Math.max(1, Math.min(3, expenseMonthValues.length)) : 0;
    const recurringMonthlyExpense = recurringExpenses.reduce(
      (sum, r) => sum + this.toMonthlyRunRate(Number(r.amount ?? 0), r.frequency),
      0,
    );
    const monthlyExpenseMean = Math.round(Math.max(observedMonthlyExpenseMean, recurringMonthlyExpense) * 100) / 100;
    const expenseBasis =
      expenseMonthValues.length > 0 && recurringMonthlyExpense > 0
        ? 'recorded_and_recurring_expenses'
        : expenseMonthValues.length > 0
          ? 'recorded_expenses_90d'
          : recurringMonthlyExpense > 0
            ? 'recurring_expenses'
            : 'no_recorded_expenses';

    const expenseVariance =
      expenseMonthValues.length > 1
        ? expenseMonthValues.reduce((acc, v) => acc + (v - observedMonthlyExpenseMean) ** 2, 0) /
          (expenseMonthValues.length - 1)
        : 0;
    const expenseVolatility =
      expenseMonthValues.length > 1 && observedMonthlyExpenseMean > 0
        ? Math.min(0.6, Math.max(0.05, Math.sqrt(expenseVariance) / observedMonthlyExpenseMean))
        : 0.1;

    // Honest net recorded cash basis (inflows minus recorded expenses over observed window, floored at 0 for runway input)
    const grossRecordedInflows = Number.isFinite(Number(statsData.totalRevenue))
      ? Math.max(0, Number(statsData.totalRevenue))
      : Math.max(0, Number(statsData.monthlyPaid ?? 0));
    const netRecordedCashPosition = Math.round((grossRecordedInflows - totalRecordedExpenses90d) * 100) / 100;
    const startingCash = Math.max(0, netRecordedCashPosition);
    const startingCashBasis =
      grossRecordedInflows > 0 || totalRecordedExpenses90d > 0
        ? 'net_recorded_inflows_minus_90d_expenses'
        : 'no_recorded_cash_history';

    const tenantSeed = this.deterministicTenantSeed(businessId, periodKey);

    // Seeded Engine E06 Monte Carlo simulation across 3-month (30/60/90 day) horizon
    const sim = simulateCashflowRunway({
      startingCash,
      monthlyRevenueMean: Math.round(monthlyRevenueMean * 100) / 100,
      monthlyRevenueVolatility: Number(revenueVolatility.toFixed(3)),
      monthlyExpenseMean,
      monthlyExpenseVolatility: Number(expenseVolatility.toFixed(3)),
      horizonMonths: 3,
      iterations: 2000,
      seed: tenantSeed,
    });

    const outstandingAmount = Number(statsData.outstandingAmount ?? 0);
    const overdueAmount = Number(statsData.overdueAmount ?? 0);
    const risks: string[] = [];
    if (overdueAmount > 0) {
      risks.push(`${currency} ${overdueAmount.toFixed(2)} in overdue receivables (${overdueInvoices.length} top overdue invoices)`);
    }
    if (expenseBasis === 'no_recorded_expenses') {
      risks.push('No expense records found in the last 90 days; forecast assumes zero recorded outflows until expenses are logged.');
    }
    if (months.length < 3) {
      risks.push(`Limited revenue history (${months.length} month(s)); volatility estimate has wider uncertainty.`);
    }

    return {
      summary: `Seeded Engine E06 Monte Carlo cashflow forecast (2,000 trials, expense basis: ${expenseBasis}): 90-day median ending cash ${currency} ${sim.endingCash.p50.toFixed(2)} (P10 ${sim.endingCash.p10.toFixed(2)}, P90 ${sim.endingCash.p90.toFixed(2)}), crunch probability ${(sim.cashCrunchProbability * 100).toFixed(1)}%.`,
      currency,
      inputBasis: {
        startingCashBasis,
        netRecordedCashPosition,
        expenseBasis,
        sampleRevenueMonths: months.length,
        monthlyRevenueMean: Math.round(monthlyRevenueMean * 100) / 100,
        monthlyExpenseMean,
        recurringMonthlyInflow: Math.round(recurringMonthlyInflow * 100) / 100,
        recurringMonthlyExpense: Math.round(recurringMonthlyExpense * 100) / 100,
        varianceMethod: 'sample_n_minus_1',
        simulationSeed: tenantSeed,
      },
      forecast: {
        day30: sim.monthlyMedianPath[0] ?? startingCash,
        day60: sim.monthlyMedianPath[1] ?? startingCash,
        day90: sim.monthlyMedianPath[2] ?? sim.endingCash.p50,
        p10: sim.endingCash.p10,
        p50: sim.endingCash.p50,
        p90: sim.endingCash.p90,
        cashCrunchProbability: sim.cashCrunchProbability,
        recommendedSafetyBuffer: sim.recommendedSafetyBuffer,
      },
      risks,
      opportunities: [
        `${recurringInvoices.length} active recurring billing schedules (${currency} ${recurringMonthlyInflow.toFixed(2)}/mo run rate)`,
        outstandingAmount > 0
          ? `Accelerating collection on ${currency} ${outstandingAmount.toFixed(2)} outstanding receivables improves 30-day runway`
          : 'Receivables are current; maintain reserve discipline',
      ],
      collectionPriority: overdueInvoices.map((inv) => ({
        invoiceId: inv.id,
        invoiceNumber: inv.invoiceNumber,
        amount: Number(inv.total),
        dueDate: inv.dueDate ? new Date(inv.dueDate).toISOString() : null,
      })),
      engine: 'E06',
    };
  }

  async naturalLanguageSearch(businessId: string, query: string) {
    const start = Date.now();
    const sanitized = this.sanitizeAiInput(query, 500);

    const [products, invoices, quotes] = await Promise.all([
      this.db.product.findMany({
        where: { businessId, deletedAt: null },
        select: { id: true, name: true, price: true, category: true, isActive: true, currency: true, sku: true },
        orderBy: { createdAt: 'desc' },
        take: 100,
      }),
      this.db.invoice.findMany({
        where: { businessId, deletedAt: null },
        select: {
          id: true, invoiceNumber: true, status: true, total: true, currency: true,
          dueDate: true, paidAt: true, createdAt: true,
          contact: { select: { id: true, firstName: true, lastName: true, email: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 100,
      }),
      this.db.quote.findMany({
        where: { businessId, deletedAt: null },
        select: {
          id: true, quoteNumber: true, status: true, total: true, currency: true,
          expiryDate: true, createdAt: true,
          contact: { select: { id: true, firstName: true, lastName: true, email: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
    ]);

    const knownStatuses = {
      invoices: [...new Set(invoices.map(i => i.status))],
      quotes: [...new Set(quotes.map(q => q.status))],
    };
    const knownCategories = [...new Set(products.map(p => p.category).filter(Boolean))];

    const prompt = `You are a Commerce search translator for a Caribbean service business (TTD currency, Trinidad & Tobago).
Convert a natural language query into structured Commerce filter parameters.

Available data types: products, invoices, quotes

Product filter fields:
- type: "products"
- search: text search across name, SKU
- category: product category (known: ${knownCategories.join(', ') || 'SERVICE, PRODUCT, PACKAGE'})
- isActive: boolean
- priceMin: minimum price
- priceMax: maximum price
- sortBy: name|price|newest|oldest

Invoice filter fields:
- type: "invoices"
- search: text search across invoice number, contact name
- status: invoice status (known: ${knownStatuses.invoices.join(', ') || 'DRAFT, SENT, PAID, OVERDUE, VOID'})
- totalMin: minimum total
- totalMax: maximum total
- overdue: boolean (only overdue invoices)
- dateFrom: ISO date string
- dateTo: ISO date string
- sortBy: newest|oldest|amount|dueDate

Quote filter fields:
- type: "quotes"
- search: text search across quote number, contact name
- status: quote status (known: ${knownStatuses.quotes.join(', ') || 'DRAFT, SENT, ACCEPTED, REJECTED'})
- totalMin: minimum total
- totalMax: maximum total
- expired: boolean
- sortBy: newest|oldest|amount|expiryDate

Respond in valid JSON:
{
  "type": "products|invoices|quotes",
  "filters": { ... relevant filters only ... },
  "interpretation": "What you understood the user wants",
  "confidence": 0.9
}

Only include filters relevant to the query. Set irrelevant filters to null.`;

    const result = await this.aiUsage.callAi({
      businessId,
      feature: 'commerce_nl_search',
      messages: [
        { role: 'system', content: prompt },
        { role: 'user', content: sanitized },
      ],
      maxTokens: 600,
      temperature: 0.2,
      outputCategory: 'general',
      responseMode: 'structured_json',
    });

    const duration = Date.now() - start;
    if (duration > 1000) this.logger.warn(`Commerce NL search took ${duration}ms`);

    try {
      const parsed = JSON.parse(result.content);
      const resultData = await this.executeNlSearch(businessId, parsed);
      return { ...parsed, results: resultData };
    } catch (err) { this.logger.warn(`[commerce-ai.service] non-fatal error: ${err instanceof Error ? err.message : String(err)}`);
      return { type: 'invoices', filters: {}, interpretation: result.content, confidence: 0, results: [] };
    }
  }

  private async executeNlSearch(businessId: string, parsed: any) {
    const { type, filters } = parsed;
    if (!filters) return [];

    if (type === 'products') {
      const where: any = { businessId, deletedAt: null };
      if (filters.search) where.name = { contains: filters.search, mode: 'insensitive' };
      if (filters.category) where.category = filters.category;
      if (filters.isActive !== undefined && filters.isActive !== null) where.isActive = filters.isActive;
      if (filters.priceMin || filters.priceMax) {
        where.price = {};
        if (filters.priceMin) where.price.gte = Number(filters.priceMin);
        if (filters.priceMax) where.price.lte = Number(filters.priceMax);
      }
      const orderBy: any = {};
      if (filters.sortBy === 'price') orderBy.price = 'asc';
      else if (filters.sortBy === 'oldest') orderBy.createdAt = 'asc';
      else orderBy.createdAt = 'desc';
      return this.db.product.findMany({ where, orderBy, take: 50 });
    }

    if (type === 'invoices') {
      const where: any = { businessId, deletedAt: null };
      if (filters.status) where.status = filters.status;
      if (filters.overdue) where.status = 'OVERDUE';
      if (filters.totalMin || filters.totalMax) {
        where.total = {};
        if (filters.totalMin) where.total.gte = Number(filters.totalMin);
        if (filters.totalMax) where.total.lte = Number(filters.totalMax);
      }
      if (filters.dateFrom || filters.dateTo) {
        where.createdAt = {};
        if (filters.dateFrom) where.createdAt.gte = new Date(filters.dateFrom);
        if (filters.dateTo) where.createdAt.lte = new Date(filters.dateTo);
      }
      const orderBy: any = {};
      if (filters.sortBy === 'oldest') orderBy.createdAt = 'asc';
      else if (filters.sortBy === 'amount') orderBy.total = 'desc';
      else if (filters.sortBy === 'dueDate') orderBy.dueDate = 'asc';
      else orderBy.createdAt = 'desc';
      const rows = await this.db.invoice.findMany({
        where, orderBy, take: 50,
        include: { contact: { select: { id: true, firstName: true, lastName: true, email: true } } },
      });
      return rows.map((inv) => ({
        ...inv,
        subtotal: Number(inv.subtotal),
        taxAmount: inv.taxAmount != null ? Number(inv.taxAmount) : null,
        discountValue: inv.discountValue != null ? Number(inv.discountValue) : null,
        discountAmount: inv.discountAmount != null ? Number(inv.discountAmount) : null,
        total: Number(inv.total),
      }));
    }

    if (type === 'quotes') {
      const where: any = { businessId, deletedAt: null };
      if (filters.status) where.status = filters.status;
      if (filters.expired) {
        where.expiryDate = { lt: new Date() };
        where.status = { not: 'ACCEPTED' };
      }
      if (filters.totalMin || filters.totalMax) {
        where.total = {};
        if (filters.totalMin) where.total.gte = Number(filters.totalMin);
        if (filters.totalMax) where.total.lte = Number(filters.totalMax);
      }
      const orderBy: any = {};
      if (filters.sortBy === 'oldest') orderBy.createdAt = 'asc';
      else if (filters.sortBy === 'amount') orderBy.total = 'desc';
      else if (filters.sortBy === 'expiryDate') orderBy.expiryDate = 'asc';
      else orderBy.createdAt = 'desc';
      const rows = await this.db.quote.findMany({
        where, orderBy, take: 50,
        include: { contact: { select: { id: true, firstName: true, lastName: true, email: true } } },
      });
      return rows.map((q) => ({
        ...q,
        subtotal: Number(q.subtotal),
        taxAmount: q.taxAmount != null ? Number(q.taxAmount) : null,
        discountValue: q.discountValue != null ? Number(q.discountValue) : null,
        discountAmount: q.discountAmount != null ? Number(q.discountAmount) : null,
        total: Number(q.total),
      }));
    }

    return [];
  }

  async productHealthScan(businessId: string) {
    const start = Date.now();
    const products = await this.db.product.findMany({
      where: { businessId, deletedAt: null },
      select: {
        id: true, name: true, price: true, category: true, isActive: true,
        currency: true, description: true, sku: true, imageUrl: true, createdAt: true, updatedAt: true,
      },
    });

    const invoiceItems = await this.db.invoiceItem.findMany({
      where: { invoice: { businessId, deletedAt: null }, productId: { not: null } },
      select: { productId: true, quantity: true, total: true },
    });

    const salesByProduct = new Map<string, { count: number; totalRevenue: number }>();
    invoiceItems.forEach((item) => {
      if (!item.productId) return;
      const existing = salesByProduct.get(item.productId) ?? { count: 0, totalRevenue: 0 };
      existing.count += item.quantity;
      existing.totalRevenue += Number(item.total);
      salesByProduct.set(item.productId, existing);
    });

    const issues: Array<{ productId: string; productName: string; issue: string; severity: 'high' | 'medium' | 'low'; suggestion: string }> = [];
    const now = new Date();

    for (const p of products) {
      const sales = salesByProduct.get(p.id);
      if (!p.description || p.description.trim().length < 10) {
        issues.push({ productId: p.id, productName: p.name, issue: 'Missing or short description', severity: 'medium', suggestion: 'Add a detailed description to improve client understanding and AI recommendations.' });
      }
      if (!p.imageUrl) {
        issues.push({ productId: p.id, productName: p.name, issue: 'No product image', severity: 'low', suggestion: 'Add an image to make the product more appealing in quotes and invoices.' });
      }
      if (!p.sku) {
        issues.push({ productId: p.id, productName: p.name, issue: 'No SKU assigned', severity: 'low', suggestion: 'Assign a SKU for better inventory tracking and searchability.' });
      }
      if (Number(p.price) <= 0) {
        issues.push({ productId: p.id, productName: p.name, issue: 'Zero or negative price', severity: 'high', suggestion: 'Set a valid price to enable invoicing.' });
      }
      if (!sales || sales.count === 0) {
        const daysSinceCreated = Math.floor((now.getTime() - new Date(p.createdAt).getTime()) / 86400000);
        if (daysSinceCreated > 30) {
          issues.push({ productId: p.id, productName: p.name, issue: `No sales in ${daysSinceCreated} days`, severity: 'high', suggestion: 'Consider promoting this product, adjusting pricing, or bundling it with popular items.' });
        }
      }
      if (!p.isActive) {
        issues.push({ productId: p.id, productName: p.name, issue: 'Product is inactive', severity: 'medium', suggestion: 'Reactivate if still offered, or archive if discontinued.' });
      }
      const daysSinceUpdate = Math.floor((now.getTime() - new Date(p.updatedAt).getTime()) / 86400000);
      if (daysSinceUpdate > 180) {
        issues.push({ productId: p.id, productName: p.name, issue: `Pricing not reviewed in ${daysSinceUpdate} days`, severity: 'medium', suggestion: 'Review pricing to account for inflation and market changes.' });
      }
    }

    const totalProducts = products.length;
    const activeProducts = products.filter(p => p.isActive).length;
    const productsWithSales = salesByProduct.size;
    const healthScore = totalProducts === 0 ? 100 : Math.max(0, Math.min(100,
      100 - (issues.filter(i => i.severity === 'high').length * 15)
          - (issues.filter(i => i.severity === 'medium').length * 5)
          - (issues.filter(i => i.severity === 'low').length * 2)
    ));

    const duration = Date.now() - start;
    if (duration > 1000) this.logger.warn(`Product health scan took ${duration}ms`);

    return {
      healthScore,
      healthLabel: healthScore >= 80 ? 'excellent' : healthScore >= 60 ? 'good' : healthScore >= 40 ? 'fair' : 'needs_attention',
      summary: {
        totalProducts,
        activeProducts,
        inactiveProducts: totalProducts - activeProducts,
        productsWithSales,
        productsWithoutSales: totalProducts - productsWithSales,
      },
      issues: issues.sort((a, b) => {
        const sev = { high: 0, medium: 1, low: 2 };
        return sev[a.severity] - sev[b.severity];
      }),
      issueCount: { high: issues.filter(i => i.severity === 'high').length, medium: issues.filter(i => i.severity === 'medium').length, low: issues.filter(i => i.severity === 'low').length },
    };
  }

  async clientPaymentIntelligence(businessId: string, contactId: string) {
    const start = Date.now();
    const contact = await this.db.contact.findFirst({
      where: { id: contactId, businessId, deletedAt: null },
      select: { id: true, firstName: true, lastName: true, email: true, status: true, createdAt: true },
    });
    if (!contact) throw new NotFoundException('Contact not found');

    const [invoices, quotes, payments] = await Promise.all([
      this.db.invoice.findMany({
        where: { contactId, businessId, deletedAt: null },
        select: { id: true, invoiceNumber: true, status: true, total: true, currency: true, createdAt: true, dueDate: true, paidAt: true, sentAt: true },
        orderBy: { createdAt: 'desc' },
      }),
      this.db.quote.findMany({
        where: { contactId, businessId, deletedAt: null },
        select: { id: true, quoteNumber: true, status: true, total: true, createdAt: true },
        orderBy: { createdAt: 'desc' },
      }),
      // V1-41c: the money rows of this tenant only (MONEY_ROW_WHERE, paymentsReceived).
      this.db.payment.findMany({
        where: { businessId, ...MONEY_ROW_WHERE, invoice: { contactId, businessId } },
        select: { amount: true, status: true, createdAt: true },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    const contactName = `${contact.firstName ?? ''} ${contact.lastName ?? ''}`.trim() || contact.email || 'Unknown';
    const now = new Date();
    const paidInvoices = invoices.filter(i => i.status === 'PAID');
    const overdueInvoices = invoices.filter(i => i.status === 'OVERDUE');
    const totalRevenue = paidInvoices.reduce((s, i) => s + Number(i.total), 0);
    const outstandingBalance = invoices.filter(i => OPEN_RECEIVABLE_STATUSES.has(i.status)).reduce((s, i) => s + Number(i.total), 0);

    const paymentDelays = paidInvoices
      .filter(i => i.dueDate && i.paidAt)
      .map(i => {
        const due = new Date(i.dueDate!).getTime();
        const paid = new Date(i.paidAt!).getTime();
        return Math.floor((paid - due) / 86400000);
      });
    const avgPaymentDelay = paymentDelays.length > 0 ? Math.round(paymentDelays.reduce((s, d) => s + d, 0) / paymentDelays.length) : 0;

    const reliabilityScore = (() => {
      if (invoices.length === 0) return 50;
      let score = 70;
      const paidRatio = paidInvoices.length / invoices.length;
      score += paidRatio * 20;
      if (avgPaymentDelay <= 0) score += 10;
      else if (avgPaymentDelay <= 7) score += 5;
      else if (avgPaymentDelay > 30) score -= 15;
      else if (avgPaymentDelay > 14) score -= 5;
      if (overdueInvoices.length > 0) score -= overdueInvoices.length * 5;
      return Math.max(0, Math.min(100, Math.round(score)));
    })();

    const acceptedQuotes = quotes.filter(q => q.status === 'ACCEPTED').length;
    const quoteConversionRate = quotes.length > 0 ? Math.round((acceptedQuotes / quotes.length) * 100) : 0;

    const daysSinceFirstInvoice = invoices.length > 0
      ? Math.floor((now.getTime() - new Date(invoices[invoices.length - 1].createdAt).getTime()) / 86400000)
      : 0;
    const monthsActive = Math.max(1, Math.ceil(daysSinceFirstInvoice / 30));
    const avgMonthlyRevenue = Math.round(totalRevenue / monthsActive);

    const duration = Date.now() - start;
    if (duration > 1000) this.logger.warn(`Client payment intelligence took ${duration}ms`);

    return {
      contactId,
      contactName,
      reliabilityScore,
      reliabilityLabel: reliabilityScore >= 80 ? 'excellent' : reliabilityScore >= 60 ? 'good' : reliabilityScore >= 40 ? 'fair' : 'risky',
      lifetimeValue: totalRevenue,
      outstandingBalance,
      avgPaymentDelay,
      paymentDelayLabel: avgPaymentDelay <= 0 ? 'pays_early' : avgPaymentDelay <= 7 ? 'on_time' : avgPaymentDelay <= 14 ? 'slightly_late' : 'frequently_late',
      invoiceSummary: {
        total: invoices.length,
        paid: paidInvoices.length,
        overdue: overdueInvoices.length,
        outstanding: invoices.filter(i => OPEN_RECEIVABLE_STATUSES.has(i.status)).length,
        void: invoices.filter(i => i.status === 'VOID').length,
      },
      quoteSummary: {
        total: quotes.length,
        accepted: acceptedQuotes,
        conversionRate: quoteConversionRate,
      },
      avgMonthlyRevenue,
      monthsActive,
      recentInvoices: invoices.slice(0, 5).map(i => ({
        id: i.id,
        invoiceNumber: i.invoiceNumber,
        status: i.status,
        total: Number(i.total),
        currency: i.currency,
        createdAt: i.createdAt,
        dueDate: i.dueDate,
        paidAt: i.paidAt,
      })),
      totalPayments: paymentsReceived(payments),
    };
  }

  async quoteWinAnalysis(businessId: string) {
    const start = Date.now();
    const quotes = await this.db.quote.findMany({
      where: { businessId, deletedAt: null },
      select: {
        id: true, quoteNumber: true, status: true, total: true, currency: true,
        createdAt: true, expiryDate: true,
        contact: { select: { id: true, firstName: true, lastName: true } },
        items: { select: { description: true, quantity: true, unitPrice: true, total: true } },
        invoiceId: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    const now = new Date();
    const totalQuotes = quotes.length;
    const accepted = quotes.filter(q => q.status === 'ACCEPTED');
    const rejected = quotes.filter(q => q.status === 'REJECTED');
    const sent = quotes.filter(q => q.status === 'SENT');
    const draft = quotes.filter(q => q.status === 'DRAFT');
    const expired = sent.filter(q => q.expiryDate && new Date(q.expiryDate) < now);
    const converted = quotes.filter(q => q.invoiceId);

    const conversionRate = totalQuotes > 0 ? Math.round((accepted.length / totalQuotes) * 100) : 0;
    const rejectionRate = totalQuotes > 0 ? Math.round((rejected.length / totalQuotes) * 100) : 0;

    const avgAcceptedValue = accepted.length > 0
      ? Math.round(accepted.reduce((s, q) => s + Number(q.total), 0) / accepted.length)
      : 0;
    const avgRejectedValue = rejected.length > 0
      ? Math.round(rejected.reduce((s, q) => s + Number(q.total), 0) / rejected.length)
      : 0;

    const pipelineValue = sent.reduce((s, q) => s + Number(q.total), 0) + draft.reduce((s, q) => s + Number(q.total), 0);

    const suggestions: string[] = [];
    if (conversionRate < 30 && totalQuotes > 5) suggestions.push('Your quote conversion rate is below 30%. Consider reviewing your pricing strategy or follow-up process.');
    if (expired.length > 0) suggestions.push(`You have ${expired.length} expired quote(s) still marked as sent. Follow up or close them.`);
    if (avgRejectedValue > avgAcceptedValue * 1.5 && rejected.length > 2) suggestions.push('Rejected quotes tend to be higher value. Consider breaking large proposals into phases.');
    if (draft.length > sent.length && draft.length > 3) suggestions.push(`You have ${draft.length} draft quotes not yet sent. Review and send them to keep your pipeline moving.`);
    if (totalQuotes === 0) suggestions.push('Start creating quotes to track your proposal-to-revenue pipeline.');

    const duration = Date.now() - start;
    if (duration > 1000) this.logger.warn(`Quote win analysis took ${duration}ms`);

    return {
      conversionRate,
      rejectionRate,
      summary: {
        total: totalQuotes,
        accepted: accepted.length,
        rejected: rejected.length,
        sent: sent.length,
        draft: draft.length,
        expired: expired.length,
        converted: converted.length,
      },
      values: {
        avgAcceptedValue,
        avgRejectedValue,
        pipelineValue,
        totalWonValue: accepted.reduce((s, q) => s + Number(q.total), 0),
        totalLostValue: rejected.reduce((s, q) => s + Number(q.total), 0),
      },
      suggestions,
      recentQuotes: quotes.slice(0, 10).map(q => ({
        id: q.id,
        quoteNumber: q.quoteNumber,
        status: q.status,
        total: Number(q.total),
        currency: q.currency,
        contactName: q.contact ? `${q.contact.firstName ?? ''} ${q.contact.lastName ?? ''}`.trim() || 'Unknown' : 'No contact',
        createdAt: q.createdAt,
        expiryDate: q.expiryDate,
        converted: !!q.invoiceId,
      })),
    };
  }

  async interpretCommand(businessId: string, command: string) {
    const sanitized = this.sanitizeAiInput(command, 500);
    const context = await this.buildCommerceContext(businessId);
    const prompt = buildCommerceCommandPrompt(context);

    const result = await this.aiUsage.callAi({
      businessId,
      feature: 'commerce_command',
      messages: [
        { role: 'system', content: prompt },
        { role: 'user', content: sanitized },
      ],
      maxTokens: 800,
      temperature: 0.2,
      outputCategory: 'general',
      responseMode: 'structured_json',
    });

    try {
      return JSON.parse(result.content);
    } catch (err) { this.logger.warn(`[commerce-ai.service] non-fatal error: ${err instanceof Error ? err.message : String(err)}`);
      return { isAction: false, action: null, params: {}, confirmation: result.content, confidence: 0 };
    }
  }

  /**
   * Runs an interpreted commerce command. `actorId` is the authenticated
   * member (the ai-execute route needs revenue:write); the quote actions are
   * moves of the quote transition table made as that member.
   *
   * @param actorId The authenticated caller (the route's `req.user.id`): the
   *   member the payment and the status change are recorded against.
   *
   * V1-42-DM-LIFECYCLE-OWNER-CAS (CF-39): mark_paid and void_invoice wrote the
   * status raw. mark_paid set PAID with no payment row and no posting (and on
   * any status, VOID included); void_invoice set VOID on any status (PAID
   * included) and left the accrual receivable open. They now take the
   * operator paths: mark_paid is CommerceService.markInvoicePaid (the
   * remaining balance recorded through recordPayment: one payment, its
   * posting, the reconcile to PAID, invoice.paid), and void_invoice is
   * CommerceService.updateInvoiceStatus (the workflow's compare-and-set VOID,
   * the AR reversal, invoice.void). A move the workflow refuses is the 409 it
   * answers.
   */
  async executeCommand(businessId: string, action: string, params: Record<string, any> = {}, actorId: string | null = null) {
    this.logger.log(`Executing commerce command: ${action} for business ${businessId}`);
    const start = Date.now();

    try {
      switch (action) {
        case 'mark_paid': {
          const { invoice, error } = await this.findInvoice(businessId, params);
          if (!invoice) return { success: false, error };
          await this.commerce.markInvoicePaid(invoice.id, actorId, businessId);
          this.stats.invalidateCache(businessId);
          return { success: true, message: `Invoice #${invoice.invoiceNumber} marked as paid`, invoiceId: invoice.id };
        }

        case 'void_invoice': {
          const { invoice, error } = await this.findInvoice(businessId, params);
          if (!invoice) return { success: false, error };
          await this.commerce.updateInvoiceStatus({ invoiceId: invoice.id, status: 'VOID', actorId, businessId });
          this.stats.invalidateCache(businessId);
          return { success: true, message: `Invoice #${invoice.invoiceNumber} voided`, invoiceId: invoice.id };
        }

        case 'send_reminder': {
          const { invoice, error } = await this.findInvoice(businessId, params);
          if (!invoice) return { success: false, error };
          const reminder = await this.generateInvoiceReminder(businessId, invoice.id);
          this.stats.invalidateCache(businessId);
          return { success: true, message: `Reminder drafted for Invoice #${invoice.invoiceNumber}`, invoiceId: invoice.id, reminder };
        }

        case 'convert_quote': {
          const found = await this.findQuoteByNumber(businessId, params.quoteNumber);
          if ('error' in found) return found.error;
          const quote = found.quote;
          // V1-QUOTE-CHAIN-finish (review SEC-3 / SEC-V50-4): this wrote
          // status ACCEPTED directly, so it marked a customer-REJECTED quote
          // (or a converted one) ACCEPTED with no event. It is now the status
          // route's operator-recorded acceptance: the transition table decides
          // (409 for a REJECTED, EXPIRED or converted quote), and the move
          // emits quote.accepted and names the member on the timeline.
          await this.commerce.updateQuoteStatus({ quoteId: quote.id, status: 'ACCEPTED', actorId, businessId });
          this.stats.invalidateCache(businessId);
          return { success: true, message: `Quote #${quote.quoteNumber} marked as accepted`, quoteId: quote.id };
        }

        case 'send_quote': {
          const found = await this.findQuoteByNumber(businessId, params.quoteNumber);
          if ('error' in found) return found.error;
          const quote = found.quote;
          // V1-QUOTE-CHAIN-finish (review SEC-3 / SEC-V50-4): this wrote
          // status SENT directly, with no view token and no event, and re-opened
          // a REJECTED or converted quote. It is now the status route's move:
          // DRAFT -> SENT mints the quote's one view token and emits quote.sent;
          // the table refuses anything else (409).
          await this.commerce.updateQuoteStatus({ quoteId: quote.id, status: 'SENT', actorId, businessId });
          this.stats.invalidateCache(businessId);
          return { success: true, message: `Quote #${quote.quoteNumber} marked as sent`, quoteId: quote.id };
        }

        case 'deactivate_product': {
          const product = await this.findProduct(businessId, params);
          if (!product) return { success: false, error: 'Product not found' };
          await this.catalog.deactivateProduct(businessId, product.id);
          this.stats.invalidateCache(businessId);
          return { success: true, message: `Product "${product.name}" deactivated`, productId: product.id };
        }

        case 'update_product': {
          const product = await this.findProduct(businessId, params);
          if (!product) return { success: false, error: 'Product not found' };
          const patch: Record<string, any> = { businessId, productId: product.id };
          if (params.price !== undefined) patch.price = Number(params.price);
          if (params.description !== undefined) patch.description = String(params.description);
          if (params.category !== undefined) patch.category = String(params.category);
          if (params.name !== undefined && params.name !== params.productName) patch.name = String(params.name);
          if (Object.keys(patch).length === 2) return { success: false, error: 'No fields to update' };
          const updated = await this.catalog.updateProduct(patch as any);
          this.stats.invalidateCache(businessId);
          return { success: true, message: `Product "${updated.name}" updated`, productId: updated.id };
        }

        case 'create_product': {
          if (!params.name || !params.price) return { success: false, error: 'Product name and price are required' };
          const product = await this.catalog.createProduct({
            businessId,
            name: params.name,
            price: Number(params.price),
            currency: 'TTD',
            category: params.category || 'SERVICE',
            description: params.description || null,
            isActive: true,
          });
          this.stats.invalidateCache(businessId);
          return { success: true, message: `Product "${product.name}" created at $${product.price} TTD`, productId: product.id };
        }

        case 'filter_invoices':
        case 'show_overdue':
        case 'switch_tab':
        case 'show_stats':
        case 'view_invoice':
          return { success: true, message: 'Navigation command — handled on frontend', action, params };

        case 'analyze_revenue':
        case 'cash_flow_forecast':
        case 'pricing_suggestion':
        case 'overdue_recovery':
        case 'pipeline_analysis':
          return { success: true, message: 'AI tool command — handled via AI Hub', action, params };

        default:
          return { success: false, error: `Unknown action: ${action}` };
      }
    } finally {
      const duration = Date.now() - start;
      if (duration > 1000) this.logger.warn(`Command execution (${action}) took ${duration}ms`);
    }
  }

  async predictiveCollectionsScore(businessId: string) {
    const start = Date.now();
    const now = new Date();

    const overdueInvoices = await this.db.invoice.findMany({
      where: {
        businessId,
        deletedAt: null,
        OR: [
          { status: 'OVERDUE' },
          { status: { in: OPEN_RECEIVABLE_STATUS_LIST }, dueDate: { lt: now } },
        ],
      },
      include: {
        contact: { select: { id: true, firstName: true, lastName: true, email: true } },
      },
      orderBy: { dueDate: 'asc' },
      take: 50,
    });

    if (overdueInvoices.length === 0) {
      return {
        scores: [],
        summary: { totalOverdue: 0, estimatedRecovery: 0, highPriorityCount: 0, averageRecoveryScore: 0 },
        strategy: 'No overdue invoices — great job staying on top of collections!',
      };
    }

    const contactIds = [...new Set(overdueInvoices.map(i => i.contactId).filter(Boolean))];
    const paymentHistory = await this.db.invoice.findMany({
      where: { businessId, deletedAt: null, contactId: { in: contactIds as string[] }, status: 'PAID' },
      select: { contactId: true, total: true, dueDate: true, paidAt: true },
    });

    const historyByContact = new Map<string, { paidCount: number; avgDelay: number; totalPaid: number }>();
    for (const cid of contactIds) {
      if (!cid) continue;
      const paid = paymentHistory.filter(p => p.contactId === cid);
      const delays = paid.filter(p => p.dueDate && p.paidAt).map(p => Math.floor((new Date(p.paidAt!).getTime() - new Date(p.dueDate!).getTime()) / 86400000));
      historyByContact.set(cid, {
        paidCount: paid.length,
        avgDelay: delays.length > 0 ? Math.round(delays.reduce((s, d) => s + d, 0) / delays.length) : 0,
        totalPaid: paid.reduce((s, p) => s + Number(p.total), 0),
      });
    }

    const contextBlock = overdueInvoices.map(inv => {
      const contactName = inv.contact ? `${inv.contact.firstName ?? ''} ${inv.contact.lastName ?? ''}`.trim() || 'Unknown' : 'Unknown';
      const contactId = inv.contact?.id ?? 'unknown';
      const daysOverdue = inv.dueDate ? Math.floor((now.getTime() - new Date(inv.dueDate).getTime()) / 86400000) : 0;
      const history = inv.contactId ? historyByContact.get(inv.contactId) : null;
      return `InvoiceID: ${inv.id} | Invoice #${inv.invoiceNumber} | $${Number(inv.total)} ${inv.currency} | ContactID: ${contactId} | ${contactName} | ${daysOverdue} days overdue | Contact history: ${history ? `${history.paidCount} paid, avg ${history.avgDelay}d delay, $${history.totalPaid} total` : 'no history'}`;
    }).join('\n');

    const result = await this.aiUsage.callAi({
      businessId,
      feature: 'commerce_collections_scoring',
      messages: [
        { role: 'system', content: buildCollectionsScoringPrompt(contextBlock) },
        { role: 'user', content: `Score these ${overdueInvoices.length} overdue invoices for recovery likelihood.` },
      ],
      maxTokens: 2000,
      temperature: 0.3,
      outputCategory: 'general',
    });

    const duration = Date.now() - start;
    if (duration > 1000) this.logger.warn(`Collections scoring took ${duration}ms`);

    try {
      return JSON.parse(result.content);
    } catch (err) { this.logger.warn(`[commerce-ai.service] non-fatal error: ${err instanceof Error ? err.message : String(err)}`);
      const totalOverdue = overdueInvoices.reduce((s, i) => s + Number(i.total), 0);
      return {
        scores: overdueInvoices.map(inv => ({
          invoiceId: inv.id,
          invoiceNumber: inv.invoiceNumber,
          contactName: inv.contact ? `${inv.contact.firstName ?? ''} ${inv.contact.lastName ?? ''}`.trim() : 'Unknown',
          amount: Number(inv.total),
          daysOverdue: inv.dueDate ? Math.floor((now.getTime() - new Date(inv.dueDate).getTime()) / 86400000) : 0,
          recoveryScore: 50,
          recoveryLabel: 'uncertain',
          recommendedChannel: 'email',
          recommendedTone: 'firm',
          reasoning: result.content,
          nextAction: inv.status === 'PENDING' ? 'Review and send invoice' : 'Send a follow-up reminder',
        })),
        summary: { totalOverdue, estimatedRecovery: totalOverdue * 0.6, highPriorityCount: 0, averageRecoveryScore: 50 },
        strategy: result.content,
      };
    }
  }

  async suggestPaymentPlan(businessId: string, invoiceId: string) {
    const invoice = await this.db.invoice.findFirst({
      where: { id: invoiceId, businessId, deletedAt: null },
      include: {
        contact: { select: { id: true, firstName: true, lastName: true, email: true } },
        items: true,
      },
    });
    if (!invoice) throw new NotFoundException('Invoice not found');

    const contactName = invoice.contact
      ? `${invoice.contact.firstName ?? ''} ${invoice.contact.lastName ?? ''}`.trim() || 'Customer'
      : 'Customer';

    let historyContext = '';
    if (invoice.contactId) {
      const pastInvoices = await this.db.invoice.findMany({
        where: { contactId: invoice.contactId, businessId, deletedAt: null, status: 'PAID' },
        select: { total: true, dueDate: true, paidAt: true },
        orderBy: { paidAt: 'desc' },
        take: 20,
      });
      const delays = pastInvoices.filter(i => i.dueDate && i.paidAt).map(i => Math.floor((new Date(i.paidAt!).getTime() - new Date(i.dueDate!).getTime()) / 86400000));
      historyContext = `\nPayment History: ${pastInvoices.length} paid invoices, avg delay: ${delays.length > 0 ? Math.round(delays.reduce((s, d) => s + d, 0) / delays.length) : 0} days, total paid: $${pastInvoices.reduce((s, i) => s + Number(i.total), 0)}`;
    }

    const now = new Date();
    const daysOverdue = invoice.dueDate
      ? Math.max(0, Math.floor((now.getTime() - new Date(invoice.dueDate).getTime()) / 86400000))
      : 0;

    const contextBlock = `Invoice #${invoice.invoiceNumber}
Amount: $${Number(invoice.total)} ${invoice.currency}
Status: ${invoice.status}
Days Overdue: ${daysOverdue}
Contact: ${contactName}
Items: ${invoice.items.map((i: any) => `${i.description} ($${Number(i.total)})`).join(', ')}${historyContext}`;

    const result = await this.aiUsage.callAi({
      businessId,
      feature: 'commerce_payment_plan',
      messages: [
        { role: 'system', content: buildPaymentPlanPrompt(contextBlock) },
        { role: 'user', content: `Suggest payment plan options for this $${Number(invoice.total)} invoice.` },
      ],
      maxTokens: 1500,
      temperature: 0.4,
      outputCategory: 'general',
    });

    try {
      return JSON.parse(result.content);
    } catch (err) { this.logger.warn(`[commerce-ai.service] non-fatal error: ${err instanceof Error ? err.message : String(err)}`);
      return {
        plans: [],
        recommendation: result.content,
        customerProfile: { paymentReliability: 'unknown', averagePaymentDelay: 0, totalRelationshipValue: 0 },
      };
    }
  }

  async smartQuoteFollowUp(businessId: string, quoteId: string) {
    const quote = await this.db.quote.findFirst({
      where: { id: quoteId, businessId, deletedAt: null },
      include: {
        contact: { select: { id: true, firstName: true, lastName: true, email: true } },
        items: { select: { description: true, quantity: true, unitPrice: true, total: true } },
      },
    });
    if (!quote) throw new NotFoundException('Quote not found');

    const contactName = quote.contact
      ? `${quote.contact.firstName ?? ''} ${quote.contact.lastName ?? ''}`.trim() || 'Customer'
      : 'Customer';

    let historyContext = '';
    if (quote.contactId) {
      const pastQuotes = await this.db.quote.findMany({
        where: { contactId: quote.contactId, businessId, deletedAt: null },
        select: { status: true, total: true, createdAt: true },
        orderBy: { createdAt: 'desc' },
        take: 10,
      });
      const accepted = pastQuotes.filter(q => q.status === 'ACCEPTED').length;
      historyContext = `\nQuote History: ${pastQuotes.length} quotes, ${accepted} accepted (${pastQuotes.length > 0 ? Math.round((accepted / pastQuotes.length) * 100) : 0}% conversion)`;
    }

    const now = new Date();
    const daysSinceCreated = Math.floor((now.getTime() - new Date(quote.createdAt).getTime()) / 86400000);
    const daysUntilExpiry = quote.expiryDate
      ? Math.floor((new Date(quote.expiryDate).getTime() - now.getTime()) / 86400000)
      : null;

    const contextBlock = `Quote #${quote.quoteNumber}
Amount: $${Number(quote.total)} ${quote.currency}
Status: ${quote.status}
Created: ${daysSinceCreated} days ago
Expiry: ${daysUntilExpiry !== null ? `${daysUntilExpiry} days ${daysUntilExpiry < 0 ? 'ago (expired)' : 'remaining'}` : 'No expiry set'}
Contact: ${contactName}
Items: ${(quote.items ?? []).map((i: any) => `${i.description} ($${Number(i.total)})`).join(', ')}${historyContext}`;

    const result = await this.aiUsage.callAi({
      businessId,
      feature: 'commerce_quote_followup',
      messages: [
        { role: 'system', content: buildQuoteFollowUpPrompt(contextBlock) },
        { role: 'user', content: `What's the best follow-up strategy for this $${Number(quote.total)} quote?` },
      ],
      maxTokens: 1500,
      temperature: 0.4,
      outputCategory: 'messages',
    });

    try {
      return { quoteId: quote.id, quoteNumber: quote.quoteNumber, ...JSON.parse(result.content) };
    } catch (err) { this.logger.warn(`[commerce-ai.service] non-fatal error: ${err instanceof Error ? err.message : String(err)}`);
      return {
        quoteId: quote.id,
        quoteNumber: quote.quoteNumber,
        closeProbability: 50,
        closeProbabilityLabel: 'moderate',
        followUpWindow: 'within_week',
        messagingApproach: { tone: 'consultative', keyPoints: [], openingLine: '', closingLine: '' },
        reasoning: result.content,
      };
    }
  }

  async churnRiskAlerts(businessId: string) {
    const start = Date.now();
    const now = new Date();

    const recurringSchedules = await this.db.recurringInvoice.findMany({
      where: { businessId, deletedAt: null },
      include: {
        contact: { select: { id: true, firstName: true, lastName: true, email: true, status: true } },
      },
    });

    const contactIds = [...new Set(recurringSchedules.map(r => r.contactId).filter(Boolean))];
    if (contactIds.length === 0) {
      return {
        alerts: [],
        summary: { totalAtRisk: 0, revenueAtRisk: 0, criticalCount: 0, highCount: 0 },
        retentionStrategies: ['Set up recurring billing schedules to start tracking churn risk.'],
      };
    }

    const invoices = await this.db.invoice.findMany({
      where: { businessId, deletedAt: null, contactId: { in: contactIds } },
      select: { contactId: true, status: true, total: true, createdAt: true, dueDate: true, paidAt: true },
      orderBy: { createdAt: 'desc' },
    });

    const contextParts: string[] = [];
    for (const schedule of recurringSchedules) {
      if (!schedule.contact) continue;
      const name = `${schedule.contact.firstName ?? ''} ${schedule.contact.lastName ?? ''}`.trim() || 'Unknown';
      const contactInvoices = invoices.filter(i => i.contactId === schedule.contactId);
      const paid = contactInvoices.filter(i => i.status === 'PAID');
      const overdue = contactInvoices.filter(i => i.status === 'OVERDUE');
      const lastPayment = paid.length > 0 ? paid[0].paidAt : null;
      const daysSinceLastPayment = lastPayment ? Math.floor((now.getTime() - new Date(lastPayment).getTime()) / 86400000) : null;

      contextParts.push(`ContactID: ${schedule.contact.id} | Contact: ${name} (${schedule.contact.status}) | Schedule: ${schedule.name} (${schedule.frequency}, ${schedule.status === 'ACTIVE' ? 'Active' : 'Paused'}) | Invoices: ${contactInvoices.length} total, ${paid.length} paid, ${overdue.length} overdue | Last payment: ${daysSinceLastPayment !== null ? `${daysSinceLastPayment} days ago` : 'never'} | Monthly value: ~$${Number(schedule.amount || 0)}`);
    }

    const result = await this.aiUsage.callAi({
      businessId,
      feature: 'commerce_churn_risk',
      messages: [
        { role: 'system', content: buildChurnRiskPrompt(contextParts.join('\n')) },
        { role: 'user', content: `Analyze these ${recurringSchedules.length} recurring customers for churn risk.` },
      ],
      maxTokens: 2000,
      temperature: 0.3,
      outputCategory: 'general',
    });

    const duration = Date.now() - start;
    if (duration > 1000) this.logger.warn(`Churn risk analysis took ${duration}ms`);

    try {
      return JSON.parse(result.content);
    } catch (err) { this.logger.warn(`[commerce-ai.service] non-fatal error: ${err instanceof Error ? err.message : String(err)}`);
      return {
        alerts: [],
        summary: { totalAtRisk: 0, revenueAtRisk: 0, criticalCount: 0, highCount: 0 },
        retentionStrategies: [result.content],
      };
    }
  }

  async revenueJourney(businessId: string) {
    const start = Date.now();

    const [contacts, quotes, invoices, payments] = await Promise.all([
      this.db.contact.findMany({
        where: { businessId, deletedAt: null },
        select: { id: true, firstName: true, lastName: true, createdAt: true },
      }),
      this.db.quote.findMany({
        where: { businessId, deletedAt: null },
        select: { id: true, contactId: true, status: true, total: true, invoiceId: true, createdAt: true },
      }),
      this.db.invoice.findMany({
        where: { businessId, deletedAt: null },
        select: { id: true, contactId: true, status: true, total: true, createdAt: true, paidAt: true },
      }),
      // V1-41c: the money rows of this tenant only (MONEY_ROW_WHERE, paymentsReceived).
      this.db.payment.findMany({
        where: { businessId, ...MONEY_ROW_WHERE, invoice: { businessId, deletedAt: null } },
        select: { id: true, amount: true, status: true, invoiceId: true, createdAt: true },
      }),
    ]);

    const totalContacts = contacts.length;
    const contactsWithQuotes = new Set(quotes.map(q => q.contactId).filter(Boolean)).size;
    const contactsWithInvoices = new Set(invoices.map(i => i.contactId).filter(Boolean)).size;
    const paidInvoices = invoices.filter(i => i.status === 'PAID');
    const contactsWithPayments = new Set(paidInvoices.map(i => i.contactId).filter(Boolean)).size;
    const quotesConvertedToInvoice = quotes.filter(q => q.invoiceId).length;

    const funnel = {
      totalContacts,
      contactsWithQuotes,
      quotesToInvoices: quotesConvertedToInvoice,
      invoicesToPayments: paidInvoices.length,
      contactToQuoteRate: totalContacts > 0 ? Math.round((contactsWithQuotes / totalContacts) * 100) : 0,
      quoteToInvoiceRate: quotes.length > 0 ? Math.round((quotesConvertedToInvoice / quotes.length) * 100) : 0,
      invoiceToPaymentRate: invoices.length > 0 ? Math.round((paidInvoices.length / invoices.length) * 100) : 0,
      overallConversionRate: totalContacts > 0 ? Math.round((contactsWithPayments / totalContacts) * 100) : 0,
    };

    const contextBlock = `Contacts: ${totalContacts}
Contacts with quotes: ${contactsWithQuotes}
Total quotes: ${quotes.length} (${quotes.filter(q => q.status === 'ACCEPTED').length} accepted, ${quotes.filter(q => q.status === 'REJECTED').length} rejected)
Quotes converted to invoices: ${quotesConvertedToInvoice}
Total invoices: ${invoices.length} (${paidInvoices.length} paid)
Total payments: ${paymentsReceived(payments)}
Total revenue: $${paidInvoices.reduce((s, i) => s + Number(i.total), 0)}
Funnel rates: Contact→Quote ${funnel.contactToQuoteRate}%, Quote→Invoice ${funnel.quoteToInvoiceRate}%, Invoice→Payment ${funnel.invoiceToPaymentRate}%`;

    const result = await this.aiUsage.callAi({
      businessId,
      feature: 'commerce_revenue_journey',
      messages: [
        { role: 'system', content: buildRevenueJourneyPrompt(contextBlock) },
        { role: 'user', content: 'Analyze the revenue journey funnel and identify drop-off points.' },
      ],
      maxTokens: 2000,
      temperature: 0.3,
      outputCategory: 'reports',
    });

    const duration = Date.now() - start;
    if (duration > 1000) this.logger.warn(`Revenue journey analysis took ${duration}ms`);

    try {
      const aiAnalysis = JSON.parse(result.content);
      return { ...aiAnalysis, funnel };
    } catch (err) { this.logger.warn(`[commerce-ai.service] non-fatal error: ${err instanceof Error ? err.message : String(err)}`);
      return {
        funnel,
        dropOffPoints: [],
        topPaths: [],
        insights: [result.content],
        recommendations: [],
      };
    }
  }

  async quoteFromConversation(businessId: string, conversationText: string) {
    const start = Date.now();
    const sanitized = this.sanitizeAiInput(conversationText, 5000);
    if (!sanitized.trim()) {
      throw new Error('Conversation text is required');
    }

    const products = await this.db.product.findMany({
      where: { businessId, deletedAt: null, isActive: true },
      select: {
        id: true, name: true, price: true, category: true, currency: true,
        description: true, duration: true, executionModel: true, executionMeta: true,
      },
    });

    const contacts = await this.db.contact.findMany({
      where: { businessId, deletedAt: null },
      select: { id: true, firstName: true, lastName: true, email: true },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });

    const productList = products.map(p =>
      `- ${p.name} (${p.category}, $${p.price} ${p.currency}${p.executionModel ? `, ${p.executionModel}` : ''}): ${p.description?.slice(0, 100) || 'No description'}`
    ).join('\n');

    const contactList = contacts.slice(0, 20).map(c =>
      `- ${c.firstName ?? ''} ${c.lastName ?? ''}`.trim() + ` (${c.email || 'no email'}) [ID: ${c.id}]`
    ).join('\n');

    const prompt = `You are a business intelligence assistant for a Caribbean service business. Analyze the following client conversation/message and extract structured information for creating a quote.

Available Products/Services:
${productList}

Known Contacts:
${contactList}

Analyze the conversation and return a JSON object with:
{
  "analysis": {
    "detectedNeeds": ["list of identified needs/services requested"],
    "budgetSignals": { "mentioned": true/false, "range": "low/medium/high/premium", "specificAmount": null or number, "currency": "TTD" },
    "urgency": "low/medium/high/critical",
    "objections": ["any hesitations or concerns mentioned"],
    "intent": "inquiry/ready_to_buy/comparing/negotiating",
    "sentiment": "positive/neutral/cautious/negative"
  },
  "matchedContact": { "id": "contact_id or null", "name": "detected name", "email": "detected email or null" },
  "draftQuote": {
    "items": [
      { "productId": "matched_product_id or null", "description": "line item description", "quantity": 1, "unitPrice": 0.00 }
    ],
    "currency": "TTD",
    "notes": "any special notes or conditions",
    "suggestedDiscount": { "type": "PERCENT or FIXED or null", "value": 0, "reason": "why this discount" },
    "expiryDays": 14
  },
  "followUpSuggestions": ["actionable next steps for the business owner"]
}

Only include items that directly match the conversation. Map to existing products when possible. If a need doesn't match an existing product, create a custom line item with a reasonable price estimate.`;

    const result = await this.aiUsage.callAi({
      businessId,
      feature: 'commerce_quote_from_conversation',
      messages: [
        { role: 'system', content: prompt },
        { role: 'user', content: `Analyze this conversation and generate a draft quote:\n\n${sanitized}` },
      ],
      maxTokens: 2000,
      temperature: 0.3,
      outputCategory: 'general',
      responseMode: 'structured_json',
    });

    const duration = Date.now() - start;
    if (duration > 1000) this.logger.warn(`Quote from conversation took ${duration}ms`);

    try {
      const parsed = JSON.parse(result.content);
      if (parsed.draftQuote?.items) {
        for (const item of parsed.draftQuote.items) {
          if (item.productId) {
            const product = products.find(p => p.id === item.productId);
            if (product && item.unitPrice === 0) {
              item.unitPrice = Number(product.price);
            }
          }
        }
      }
      return parsed;
    } catch (err) { this.logger.warn(`[commerce-ai.service] non-fatal error: ${err instanceof Error ? err.message : String(err)}`);
      return {
        analysis: {
          detectedNeeds: [],
          budgetSignals: { mentioned: false, range: 'medium', specificAmount: null, currency: 'TTD' },
          urgency: 'medium',
          objections: [],
          intent: 'inquiry',
          sentiment: 'neutral',
        },
        matchedContact: null,
        draftQuote: { items: [], currency: 'TTD', notes: result.content, suggestedDiscount: null, expiryDays: 14 },
        followUpSuggestions: ['Review the conversation manually and create a quote.'],
      };
    }
  }
}
