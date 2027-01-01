import { Injectable, Inject, Logger } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';
import { AI_USAGE_PORT, type AiUsagePort } from '../../core/ports/ai-usage.port';
import { CommerceStatsService, OPEN_RECEIVABLE_STATUSES, OPEN_RECEIVABLE_STATUS_LIST } from './commerce-stats.service';
import { CommerceService } from './commerce.service';
import { readStoredPayments } from './invoice-workflow.service';
import { CatalogService } from '../catalog/catalog.service';
import { CommerceAiAnalyticsSearchDelegate } from './ai/commerce-ai-analytics-search.delegate';
import { CommerceAiCollectionsCommandsDelegate } from './ai/commerce-ai-collections-commands.delegate';
import type { CommerceAiAnalyticsSearchHost } from './ai/commerce-ai-analytics-search.delegate';
import type { CommerceAiCollectionsCommandsHost } from './ai/commerce-ai-collections-commands.delegate';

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
export const MONEY_ROW_WHERE = { status: { in: ['SUCCESSFUL', 'REFUNDED'] } } satisfies Prisma.PaymentWhereInput;

/**
 * V1-41c: how many payments the rows hold, i.e. the SUCCESSFUL entries
 * balanceOfStoredRows adds into `paid` (readStoredPayments). A refund row is
 * not a payment; a pre-V1-29 flipped original (a positive REFUNDED row) is the
 * payment it stood for plus its refund, so it counts once. A count, not an
 * amount: money itself is read through balanceOfStoredRows.
 */
export function paymentsReceived(rows: ReadonlyArray<{ amount: number | string | { toNumber(): number }; status: string }>): number {
  let count = 0;
  for (const entry of readStoredPayments(rows)) {
    if (entry.status === 'SUCCESSFUL') count += 1;
  }
  return count;
}

@Injectable()
export class CommerceAiService {
  private readonly logger = new Logger(CommerceAiService.name);
  readonly openReceivableStatuses = OPEN_RECEIVABLE_STATUSES;
  readonly openReceivableStatusList = OPEN_RECEIVABLE_STATUS_LIST;

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AI_USAGE_PORT) private readonly aiUsage: AiUsagePort,
    @Inject(CommerceStatsService) private readonly stats: CommerceStatsService,
    @Inject(CatalogService) private readonly catalog: CatalogService,
    // V1-QUOTE-CHAIN-finish (SEC-V50-4): the quote actions go through the
    // quote transition table (CommerceService.updateQuoteStatus).
    // V1-42-DM-LIFECYCLE-OWNER-CAS: invoice status commands go through the
    // operator paths (recordPayment, the workflow), never a raw status write.
    @Inject(CommerceService) private readonly commerce: CommerceService,
  ) {}

  private _analyticsSearchDelegate?: CommerceAiAnalyticsSearchDelegate;
  private get analyticsSearchDelegate(): CommerceAiAnalyticsSearchDelegate {
    return (this._analyticsSearchDelegate ??= new CommerceAiAnalyticsSearchDelegate(this as unknown as CommerceAiAnalyticsSearchHost));
  }

  private _collectionsCommandsDelegate?: CommerceAiCollectionsCommandsDelegate;
  private get collectionsCommandsDelegate(): CommerceAiCollectionsCommandsDelegate {
    return (this._collectionsCommandsDelegate ??= new CommerceAiCollectionsCommandsDelegate(this as unknown as CommerceAiCollectionsCommandsHost));
  }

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
    return this.analyticsSearchDelegate.analyzeRevenue(businessId);
  }

  async generateInvoiceReminder(businessId: string, invoiceId: string) {
    return this.analyticsSearchDelegate.generateInvoiceReminder(businessId, invoiceId);
  }

  async suggestPricing(businessId: string, productId: string) {
    return this.analyticsSearchDelegate.suggestPricing(businessId, productId);
  }

  async cashFlowForecast(businessId: string) {
    return this.analyticsSearchDelegate.cashFlowForecast(businessId);
  }

  async naturalLanguageSearch(businessId: string, query: string) {
    return this.analyticsSearchDelegate.naturalLanguageSearch(businessId, query);
  }

  private async executeNlSearch(businessId: string, parsed: any) {
    return this.analyticsSearchDelegate.executeNlSearch(businessId, parsed);
  }

  async productHealthScan(businessId: string) {
    return this.analyticsSearchDelegate.productHealthScan(businessId);
  }

  async clientPaymentIntelligence(businessId: string, contactId: string) {
    return this.collectionsCommandsDelegate.clientPaymentIntelligence(businessId, contactId);
  }

  async quoteWinAnalysis(businessId: string) {
    return this.collectionsCommandsDelegate.quoteWinAnalysis(businessId);
  }

  async interpretCommand(businessId: string, command: string) {
    return this.collectionsCommandsDelegate.interpretCommand(businessId, command);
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
    return this.collectionsCommandsDelegate.executeCommand(businessId, action, params, actorId);
  }

  async predictiveCollectionsScore(businessId: string) {
    return this.collectionsCommandsDelegate.predictiveCollectionsScore(businessId);
  }

  async suggestPaymentPlan(businessId: string, invoiceId: string) {
    return this.collectionsCommandsDelegate.suggestPaymentPlan(businessId, invoiceId);
  }

  async smartQuoteFollowUp(businessId: string, quoteId: string) {
    return this.collectionsCommandsDelegate.smartQuoteFollowUp(businessId, quoteId);
  }

  async churnRiskAlerts(businessId: string) {
    return this.collectionsCommandsDelegate.churnRiskAlerts(businessId);
  }

  async revenueJourney(businessId: string) {
    return this.collectionsCommandsDelegate.revenueJourney(businessId);
  }

  async quoteFromConversation(businessId: string, conversationText: string) {
    return this.collectionsCommandsDelegate.quoteFromConversation(businessId, conversationText);
  }
}
