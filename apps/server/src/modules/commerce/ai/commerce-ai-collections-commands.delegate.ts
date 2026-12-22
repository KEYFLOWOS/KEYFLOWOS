import { Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../core/prisma/prisma.service';
import { AiUsageService } from '../../ai/ai-usage.service';
import { CommerceStatsService, OPEN_RECEIVABLE_STATUSES, OPEN_RECEIVABLE_STATUS_LIST } from '../commerce-stats.service';
import { CommerceService } from '../commerce.service';
import { CatalogService } from '../../catalog/catalog.service';
import { buildCommerceCommandPrompt } from '../prompts/commerce-command.prompt';
import { buildCollectionsScoringPrompt, buildPaymentPlanPrompt, buildQuoteFollowUpPrompt, buildChurnRiskPrompt, buildRevenueJourneyPrompt } from '../prompts/innovation.prompt';
import { MONEY_ROW_WHERE, paymentsReceived } from '../commerce-ai.service';

export interface CommerceAiCollectionsCommandsHost {
  readonly logger: Logger;
  readonly prisma: PrismaService;
  readonly aiUsage: AiUsageService;
  readonly stats: CommerceStatsService;
  readonly catalog: CatalogService;
  readonly commerce: CommerceService;
  readonly db: PrismaService['client'];
  sanitizeAiInput(input: string, maxLen?: number): string;
  buildCommerceContext(businessId: string): Promise<string>;
  findInvoice(businessId: string, params: Record<string, any>): Promise<any>;
  findQuoteByNumber(businessId: string, params: Record<string, any>): Promise<any>;
  findProduct(businessId: string, params: Record<string, any>): Promise<any>;
  generateInvoiceReminder(businessId: string, invoiceId: string): Promise<any>;
}

export class CommerceAiCollectionsCommandsDelegate {
  constructor(private readonly host: CommerceAiCollectionsCommandsHost) {}

  async clientPaymentIntelligence(businessId: string, contactId: string) {
    const start = Date.now();
    const contact = await this.host.db.contact.findFirst({
      where: { id: contactId, businessId, deletedAt: null },
      select: { id: true, firstName: true, lastName: true, email: true, status: true, createdAt: true },
    });
    if (!contact) throw new NotFoundException('Contact not found');

    const [invoices, quotes, payments] = await Promise.all([
      this.host.db.invoice.findMany({
        where: { contactId, businessId, deletedAt: null },
        select: { id: true, invoiceNumber: true, status: true, total: true, currency: true, createdAt: true, dueDate: true, paidAt: true, sentAt: true },
        orderBy: { createdAt: 'desc' },
      }),
      this.host.db.quote.findMany({
        where: { contactId, businessId, deletedAt: null },
        select: { id: true, quoteNumber: true, status: true, total: true, createdAt: true },
        orderBy: { createdAt: 'desc' },
      }),
      // V1-41c: the money rows of this tenant only (MONEY_ROW_WHERE, paymentsReceived).
      this.host.db.payment.findMany({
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
    if (duration > 1000) this.host.logger.warn(`Client payment intelligence took ${duration}ms`);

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
    const quotes = await this.host.db.quote.findMany({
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
    if (duration > 1000) this.host.logger.warn(`Quote win analysis took ${duration}ms`);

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
    const sanitized = this.host.sanitizeAiInput(command, 500);
    const context = await this.host.buildCommerceContext(businessId);
    const prompt = buildCommerceCommandPrompt(context);

    const result = await this.host.aiUsage.callAi({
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
    } catch (err) { this.host.logger.warn(`[commerce-ai.service] non-fatal error: ${err instanceof Error ? err.message : String(err)}`);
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
    this.host.logger.log(`Executing commerce command: ${action} for business ${businessId}`);
    const start = Date.now();

    try {
      switch (action) {
        case 'mark_paid': {
          const { invoice, error } = await this.host.findInvoice(businessId, params);
          if (!invoice) return { success: false, error };
          await this.host.commerce.markInvoicePaid(invoice.id, actorId, businessId);
          this.host.stats.invalidateCache(businessId);
          return { success: true, message: `Invoice #${invoice.invoiceNumber} marked as paid`, invoiceId: invoice.id };
        }

        case 'void_invoice': {
          const { invoice, error } = await this.host.findInvoice(businessId, params);
          if (!invoice) return { success: false, error };
          await this.host.commerce.updateInvoiceStatus({ invoiceId: invoice.id, status: 'VOID', actorId, businessId });
          this.host.stats.invalidateCache(businessId);
          return { success: true, message: `Invoice #${invoice.invoiceNumber} voided`, invoiceId: invoice.id };
        }

        case 'send_reminder': {
          const { invoice, error } = await this.host.findInvoice(businessId, params);
          if (!invoice) return { success: false, error };
          const reminder = await this.host.generateInvoiceReminder(businessId, invoice.id);
          this.host.stats.invalidateCache(businessId);
          return { success: true, message: `Reminder drafted for Invoice #${invoice.invoiceNumber}`, invoiceId: invoice.id, reminder };
        }

        case 'convert_quote': {
          const found = await this.host.findQuoteByNumber(businessId, params.quoteNumber);
          if ('error' in found) return found.error;
          const quote = found.quote;
          // V1-QUOTE-CHAIN-finish (review SEC-3 / SEC-V50-4): this wrote
          // status ACCEPTED directly, so it marked a customer-REJECTED quote
          // (or a converted one) ACCEPTED with no event. It is now the status
          // route's operator-recorded acceptance: the transition table decides
          // (409 for a REJECTED, EXPIRED or converted quote), and the move
          // emits quote.accepted and names the member on the timeline.
          await this.host.commerce.updateQuoteStatus({ quoteId: quote.id, status: 'ACCEPTED', actorId, businessId });
          this.host.stats.invalidateCache(businessId);
          return { success: true, message: `Quote #${quote.quoteNumber} marked as accepted`, quoteId: quote.id };
        }

        case 'send_quote': {
          const found = await this.host.findQuoteByNumber(businessId, params.quoteNumber);
          if ('error' in found) return found.error;
          const quote = found.quote;
          // V1-QUOTE-CHAIN-finish (review SEC-3 / SEC-V50-4): this wrote
          // status SENT directly, with no view token and no event, and re-opened
          // a REJECTED or converted quote. It is now the status route's move:
          // DRAFT -> SENT mints the quote's one view token and emits quote.sent;
          // the table refuses anything else (409).
          await this.host.commerce.updateQuoteStatus({ quoteId: quote.id, status: 'SENT', actorId, businessId });
          this.host.stats.invalidateCache(businessId);
          return { success: true, message: `Quote #${quote.quoteNumber} marked as sent`, quoteId: quote.id };
        }

        case 'deactivate_product': {
          const product = await this.host.findProduct(businessId, params);
          if (!product) return { success: false, error: 'Product not found' };
          await this.host.catalog.deactivateProduct(businessId, product.id);
          this.host.stats.invalidateCache(businessId);
          return { success: true, message: `Product "${product.name}" deactivated`, productId: product.id };
        }

        case 'update_product': {
          const product = await this.host.findProduct(businessId, params);
          if (!product) return { success: false, error: 'Product not found' };
          const patch: Record<string, any> = { businessId, productId: product.id };
          if (params.price !== undefined) patch.price = Number(params.price);
          if (params.description !== undefined) patch.description = String(params.description);
          if (params.category !== undefined) patch.category = String(params.category);
          if (params.name !== undefined && params.name !== params.productName) patch.name = String(params.name);
          if (Object.keys(patch).length === 2) return { success: false, error: 'No fields to update' };
          const updated = await this.host.catalog.updateProduct(patch as any);
          this.host.stats.invalidateCache(businessId);
          return { success: true, message: `Product "${updated.name}" updated`, productId: updated.id };
        }

        case 'create_product': {
          if (!params.name || !params.price) return { success: false, error: 'Product name and price are required' };
          const product = await this.host.catalog.createProduct({
            businessId,
            name: params.name,
            price: Number(params.price),
            currency: 'TTD',
            category: params.category || 'SERVICE',
            description: params.description || null,
            isActive: true,
          });
          this.host.stats.invalidateCache(businessId);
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
      if (duration > 1000) this.host.logger.warn(`Command execution (${action}) took ${duration}ms`);
    }
  }

  async predictiveCollectionsScore(businessId: string) {
    const start = Date.now();
    const now = new Date();

    const overdueInvoices = await this.host.db.invoice.findMany({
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
    const paymentHistory = await this.host.db.invoice.findMany({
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

    const result = await this.host.aiUsage.callAi({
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
    if (duration > 1000) this.host.logger.warn(`Collections scoring took ${duration}ms`);

    try {
      return JSON.parse(result.content);
    } catch (err) { this.host.logger.warn(`[commerce-ai.service] non-fatal error: ${err instanceof Error ? err.message : String(err)}`);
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
    const invoice = await this.host.db.invoice.findFirst({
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
      const pastInvoices = await this.host.db.invoice.findMany({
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

    const result = await this.host.aiUsage.callAi({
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
    } catch (err) { this.host.logger.warn(`[commerce-ai.service] non-fatal error: ${err instanceof Error ? err.message : String(err)}`);
      return {
        plans: [],
        recommendation: result.content,
        customerProfile: { paymentReliability: 'unknown', averagePaymentDelay: 0, totalRelationshipValue: 0 },
      };
    }
  }

  async smartQuoteFollowUp(businessId: string, quoteId: string) {
    const quote = await this.host.db.quote.findFirst({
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
      const pastQuotes = await this.host.db.quote.findMany({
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

    const result = await this.host.aiUsage.callAi({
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
    } catch (err) { this.host.logger.warn(`[commerce-ai.service] non-fatal error: ${err instanceof Error ? err.message : String(err)}`);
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

    const recurringSchedules = await this.host.db.recurringInvoice.findMany({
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

    const invoices = await this.host.db.invoice.findMany({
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

    const result = await this.host.aiUsage.callAi({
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
    if (duration > 1000) this.host.logger.warn(`Churn risk analysis took ${duration}ms`);

    try {
      return JSON.parse(result.content);
    } catch (err) { this.host.logger.warn(`[commerce-ai.service] non-fatal error: ${err instanceof Error ? err.message : String(err)}`);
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
      this.host.db.contact.findMany({
        where: { businessId, deletedAt: null },
        select: { id: true, firstName: true, lastName: true, createdAt: true },
      }),
      this.host.db.quote.findMany({
        where: { businessId, deletedAt: null },
        select: { id: true, contactId: true, status: true, total: true, invoiceId: true, createdAt: true },
      }),
      this.host.db.invoice.findMany({
        where: { businessId, deletedAt: null },
        select: { id: true, contactId: true, status: true, total: true, createdAt: true, paidAt: true },
      }),
      // V1-41c: the money rows of this tenant only (MONEY_ROW_WHERE, paymentsReceived).
      this.host.db.payment.findMany({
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

    const result = await this.host.aiUsage.callAi({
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
    if (duration > 1000) this.host.logger.warn(`Revenue journey analysis took ${duration}ms`);

    try {
      const aiAnalysis = JSON.parse(result.content);
      return { ...aiAnalysis, funnel };
    } catch (err) { this.host.logger.warn(`[commerce-ai.service] non-fatal error: ${err instanceof Error ? err.message : String(err)}`);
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
    const sanitized = this.host.sanitizeAiInput(conversationText, 5000);
    if (!sanitized.trim()) {
      throw new Error('Conversation text is required');
    }

    const products = await this.host.db.product.findMany({
      where: { businessId, deletedAt: null, isActive: true },
      select: {
        id: true, name: true, price: true, category: true, currency: true,
        description: true, duration: true, executionModel: true, executionMeta: true,
      },
    });

    const contacts = await this.host.db.contact.findMany({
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

    const result = await this.host.aiUsage.callAi({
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
    if (duration > 1000) this.host.logger.warn(`Quote from conversation took ${duration}ms`);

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
    } catch (err) { this.host.logger.warn(`[commerce-ai.service] non-fatal error: ${err instanceof Error ? err.message : String(err)}`);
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
