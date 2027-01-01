import { ForbiddenException, Inject, Injectable, NotFoundException, BadRequestException, ConflictException, Logger } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { randomBytes } from 'crypto';
import { PrismaService } from '../../core/prisma/prisma.service';
import { Service, Prisma, Payment } from '@keyflow/db';
import { CrmService } from '../crm/crm.service';
import { SubscriptionsService } from '../subscriptions/subscriptions.service';
import { CommerceStatsService } from './commerce-stats.service';
import { InvoiceWorkflowService, InvoiceStatus, appliedCreditsOf, balanceOfStoredRows, computeBalance, creditAwareBalance, roundMoney } from './invoice-workflow.service';
import { fromCents, moneyEquals, overpaidMoney, remainingMoney, subtractMoney, toCents } from './money';
import { assertRefundAuthorizedByPolicy } from './commerce-policy-authority';
import { normalizeCommerceOptionalEmail } from './commerce-validation-and-timeline.helpers';
import { CatalogService } from '../catalog/catalog.service';
import { PublicEventsService } from '../public-events/public-events.service';
import { RevenuePostingService } from '../finance/revenue-posting.service';
import { type PatchableInvoiceStatus } from './dto/update-invoice.dto';
import { resolveCrmAccess, visibilityClause } from '../crm/crm-permissions.helper';
import { isSystemActor } from '../../core/auth/system-actor';
import { appUrl } from '../../core/config/runtime-urls';
import { type SettlementInvoice } from './booking-deposit-position';
import { type CreateKind, type PrismaTx, type CreateClaim, GATEWAY_PROVIDER_IDS, API_REFUNDABLE_GATEWAY_PROVIDERS, idempotencyKeySpent, RECORD_PAYMENT_TX_OPTIONS, serializePayment, serializeInvoice, _static_computeInvoiceMoneySummary, _static_requireInvoiceBulkIds, _static_invoiceDeleteRefusal, _static_markPaidRemaining, _static_manualProviderPaymentId, _static_lockInvoiceForPayment, _static_refundedAgainst, _static_refundableOf, _static_providerReportedRefundOf, _static_assertDepositPairKeepsCurrency, _static_readPairedInvoice, _static_holdsIssuedMoney, _static_assertTotalCoversHeldMoney, _static_keyInitiatedBy, _static_newPaymentLinkToken, _static_paymentLinkExpiry, _static_liveLinkWhere } from './delegates/commerce-service.helpers';
import { CommerceQuotesDelegate } from './delegates/commerce-quotes.delegate';
import { CommerceInvoicesCrudDelegate } from './delegates/commerce-invoices-crud.delegate';
import { CommerceSettlementLinksDelegate } from './delegates/commerce-settlement-links.delegate';

export { OPERATOR_INVOICE_CONTACT_SELECT, OPERATOR_QUOTE_CONTACT_SELECT, createEventClaim } from './delegates/commerce-service.helpers';

@Injectable()
export class CommerceService {
  private readonly logger = new Logger(CommerceService.name);

  constructor(
    @Inject(PrismaService) public readonly prisma: PrismaService,
    @Inject(EventEmitter2) public readonly events: EventEmitter2,
    @Inject(CrmService) public readonly crm: CrmService,
    @Inject(SubscriptionsService) private readonly subscriptions: SubscriptionsService,
    @Inject(CommerceStatsService) public readonly statsCache: CommerceStatsService,
    @Inject(InvoiceWorkflowService) public readonly invoiceWorkflow: InvoiceWorkflowService,
    @Inject(CatalogService) public readonly catalog: CatalogService,
    @Inject(PublicEventsService) public readonly publicEvents: PublicEventsService,
    @Inject(RevenuePostingService) private readonly revenuePosting: RevenuePostingService,
  ) {}

  private _quotesDelegate?: CommerceQuotesDelegate;
  private _invoicesCrudDelegate?: CommerceInvoicesCrudDelegate;
  private _settlementLinksDelegate?: CommerceSettlementLinksDelegate;

  async listProducts(businessId: string, page = 1, pageSize = 50) {
    if (!this._invoicesCrudDelegate) this._invoicesCrudDelegate = new CommerceInvoicesCrudDelegate(this);
    return this._invoicesCrudDelegate.listProducts(businessId, page, pageSize);
  }

  async listPublicProducts(businessId: string) {
    if (!this._invoicesCrudDelegate) this._invoicesCrudDelegate = new CommerceInvoicesCrudDelegate(this);
    return this._invoicesCrudDelegate.listPublicProducts(businessId);
  }

  async createProduct(input: {
    businessId: string;
    name: string;
    price: number;
    currency?: string;
    description?: string | null;
    category?: string;
    duration?: number | null;
    imageUrl?: string | null;
    sku?: string | null;
    isActive?: boolean;
  }) {
    if (!this._invoicesCrudDelegate) this._invoicesCrudDelegate = new CommerceInvoicesCrudDelegate(this);
    return this._invoicesCrudDelegate.createProduct(input);
  }

  async updateProduct(input: {
    businessId: string;
    productId: string;
    name?: string;
    price?: number;
    currency?: string;
    description?: string | null;
    category?: string;
    duration?: number | null;
    imageUrl?: string | null;
    sku?: string | null;
    isActive?: boolean;
  }) {
    if (!this._invoicesCrudDelegate) this._invoicesCrudDelegate = new CommerceInvoicesCrudDelegate(this);
    return this._invoicesCrudDelegate.updateProduct(input);
  }

  async deleteProduct(businessId: string, productId: string) {
    if (!this._invoicesCrudDelegate) this._invoicesCrudDelegate = new CommerceInvoicesCrudDelegate(this);
    return this._invoicesCrudDelegate.deleteProduct(businessId, productId);
  }

  async bulkUpdateProducts(businessId: string, ids: string[], action: 'activate' | 'deactivate' | 'delete') {
    if (!this._invoicesCrudDelegate) this._invoicesCrudDelegate = new CommerceInvoicesCrudDelegate(this);
    return this._invoicesCrudDelegate.bulkUpdateProducts(businessId, ids, action);
  }

  async createInvoiceForService(businessId: string, contactId: string, service: Service, options?: { kind?: 'FULL' | 'DEPOSIT'; amountOverride?: number; descriptionSuffix?: string }) {
    if (!this._invoicesCrudDelegate) this._invoicesCrudDelegate = new CommerceInvoicesCrudDelegate(this);
    return this._invoicesCrudDelegate.createInvoiceForService(businessId, contactId, service, options);
  }

  computeServiceDeposit(service: { price: number | { toNumber(): number }; depositRequired?: boolean | null; depositType?: string | null; depositValue?: number | { toNumber(): number } | null }): number {
    if (!this._invoicesCrudDelegate) this._invoicesCrudDelegate = new CommerceInvoicesCrudDelegate(this);
    return this._invoicesCrudDelegate.computeServiceDeposit(service);
  }

  validateTaxAndDiscount(taxRate?: number, discountValue?: number, discountType?: string) {
    if (!this._invoicesCrudDelegate) this._invoicesCrudDelegate = new CommerceInvoicesCrudDelegate(this);
    return this._invoicesCrudDelegate.validateTaxAndDiscount(taxRate, discountValue, discountType);
  }

  assertInvoiceAmounts(amounts: {
    subtotal: number;
    total: number;
    discountType?: string | null;
    discountValue?: number | null;
  }) {
    if (!this._invoicesCrudDelegate) this._invoicesCrudDelegate = new CommerceInvoicesCrudDelegate(this);
    return this._invoicesCrudDelegate.assertInvoiceAmounts(amounts);
  }

  async documentCurrency(businessId: string, requested?: string | null): Promise<string> {
    if (!this._invoicesCrudDelegate) this._invoicesCrudDelegate = new CommerceInvoicesCrudDelegate(this);
    return this._invoicesCrudDelegate.documentCurrency(businessId, requested);
  }

  /**
   * Resolve a contact id inside the caller's tenant before it is bound to an
   * invoice or a quote. The row is returned with `include: { contact: true }`,
   * so a foreign id would both bind another tenant's contact and disclose its
   * row. A foreign, soft-deleted or unknown id answers the same 404, and the
   * caller writes nothing. R0-D3 review (ST-D3-1) for invoice update; R0-27 for
   * invoice create; R0-27 review (ST-27-2) for quote create, quote update and
   * quote convert, the second path by which a contact reaches an Invoice.
   *
   * FOLLOW3-D6 (D-64): `memberClause` (memberContactClause) narrows the lookup
   * to the contacts the acting member may open; a hidden contact then answers
   * exactly the 404 of an unknown one. Without it the check is the tenant's.
   */
  public async assertContactInBusiness(
    contactId: unknown,
    businessId: string,
    memberClause?: Prisma.ContactWhereInput,
  ): Promise<string> {
    if (typeof contactId !== 'string' || contactId.length === 0) {
      throw new BadRequestException('contactId must be a non-empty string');
    }
    const where: Prisma.ContactWhereInput = { id: contactId, businessId };
    if (memberClause) where.AND = [memberClause];
    const contact = await this.prisma.client.contact.findFirst({
      where,
      select: { id: true },
    });
    if (!contact) {
      throw new NotFoundException('Contact not found');
    }
    return contactId;
  }

  /**
   * FOLLOW3-D6 (owner ruling D-64; R0-27 review ST-27-5): the contacts the
   * acting member may open, by the rule GET contacts/:id applies
   * (resolveCrmAccess + visibilityClause), as bookings create does since V1-06.
   * Undefined when there is no member actor (KEY's system actors included) or
   * the member sees every contact (OWNER, SUPER_ADMIN). resolveCrmAccess refuses a
   * non-member 403 first.
   *
   * W3-D64-COMMERCE-CREATE (D-64, D-88): every bind applies it (createInvoice,
   * createQuote, updateQuote, updateInvoice and the convert re-check of the
   * quote's stored contact). KEY acts as the member (D-88): the flow dispatcher
   * hands commerce_create_invoice, commerce_create_quote, commerce_convert_quote
   * and commerce_update_invoice the member its command runs for, and the
   * KEY-cortex commerce adapter the command's member.
   *
   * Review SEC-W3D64-1/-3, CR-D64C-2: "the member its command runs for" is
   * FlowOrchestratorService.contactBindMember: the surface's principal; else
   * the member a principal-less surface runs for (an approved proposal's
   * executor, a KEY-cortex turn's member on the efferent bridge, an
   * execute_custom_logic snippet's caller); else, on the plan queue, the
   * stored plan's member (D-73). Undefined here, the OWNER's view, only for a
   * run with no member: an inbound conversation, a KEY-cortex plan no member
   * created (SYSTEM_PLAN_ACTOR), document intake and events. NOT covered: the
   * staff bridge (a position's WhatsApp/SMS turn) runs the dispatcher with a
   * job-role envelope and no member, so it binds with the OWNER's view (open,
   * outside this packet: withhold the tools from positions or carry the
   * position's member).
   */
  public async memberContactClause(businessId: string, actorUserId?: string): Promise<Prisma.ContactWhereInput | undefined> {
    if (!actorUserId || isSystemActor(actorUserId)) return undefined;
    const access = await resolveCrmAccess(this.prisma, businessId, actorUserId);
    return (visibilityClause(access, actorUserId) as Prisma.ContactWhereInput | null) ?? undefined;
  }

  async assertDocumentLineItems(items: ReadonlyArray<{ quantity: number; productId?: string | null }>, businessId: string, client: Prisma.TransactionClient = this.prisma.client as unknown as Prisma.TransactionClient, heldProductIds?: ReadonlySet<string>): Promise<void> {
    if (!this._invoicesCrudDelegate) this._invoicesCrudDelegate = new CommerceInvoicesCrudDelegate(this);
    return this._invoicesCrudDelegate.assertDocumentLineItems(items, businessId, client, heldProductIds);
  }

  async assertStoredLineProductsInBusiness(items: ReadonlyArray<{ productId: string | null; quantity: number }>, businessId: string): Promise<void> {
    if (!this._quotesDelegate) this._quotesDelegate = new CommerceQuotesDelegate(this);
    return this._quotesDelegate.assertStoredLineProductsInBusiness(items, businessId);
  }

  async claimCreateSlot(tx: PrismaTx, businessId: string, claim: CreateClaim): Promise<void> {
    if (!this._invoicesCrudDelegate) this._invoicesCrudDelegate = new CommerceInvoicesCrudDelegate(this);
    return this._invoicesCrudDelegate.claimCreateSlot(tx, businessId, claim);
  }

  async settleCreateSlot(tx: PrismaTx, businessId: string, claim: CreateClaim, response: { invoiceId: string } | { quoteId: string }): Promise<void> {
    if (!this._invoicesCrudDelegate) this._invoicesCrudDelegate = new CommerceInvoicesCrudDelegate(this);
    return this._invoicesCrudDelegate.settleCreateSlot(tx, businessId, claim, response);
  }

  async usedCreateSlot<D extends object>(businessId: string, kind: CreateKind, claim: CreateClaim, load: (id: string) => Promise<D | null>): Promise<D | null> {
    if (!this._invoicesCrudDelegate) this._invoicesCrudDelegate = new CommerceInvoicesCrudDelegate(this);
    return this._invoicesCrudDelegate.usedCreateSlot(businessId, kind, claim, load);
  }

  withCreateEventClaim<D extends object>(document: D, businessId: string, claim: CreateClaim): D {
    if (!this._invoicesCrudDelegate) this._invoicesCrudDelegate = new CommerceInvoicesCrudDelegate(this);
    return this._invoicesCrudDelegate.withCreateEventClaim(document, businessId, claim);
  }

  /** V1-45: a create that lost its slot to a concurrent one answers with the winner's document. */
  public async takenCreateSlot<D extends object>(
    businessId: string,
    kind: CreateKind,
    claim: CreateClaim,
    load: (id: string) => Promise<D | null>,
  ): Promise<D> {
    const winner = await this.usedCreateSlot(businessId, kind, claim, load);
    if (!winner) throw idempotencyKeySpent(kind);
    return winner;
  }

  async createInvoice(input: {
    businessId: string;
    contactId?: string;
    items: { description: string; quantity: number; unitPrice: number; productId?: string; total?: number }[];
    currency?: string;
    dueDate?: Date | string;
    taxRate?: number;
    discountType?: 'PERCENT' | 'FIXED';
    discountValue?: number;
    notes?: string;
    invoiceNumber?: string;
    subtotal?: number;
    taxAmount?: number;
    total?: number;
    /** V1-45 (D-15): the client's Idempotency-Key. The same key and request answer the invoice it created. */
    idempotencyKey?: string;
    /**
     * V1-45b (SEC-V45-3): the member who sent the request; part of the key's
     * request hash. W3-D64-COMMERCE-CREATE (D-64, D-88): the contact must be one
     * this member may open (memberContactClause). The HTTP routes forward it
     * with or without a key; KEY passes the member its command runs for. None
     * (intake, events, a KEY run with no member): the tenant check alone.
     */
    actorUserId?: string;
  }) {
    if (!this._invoicesCrudDelegate) this._invoicesCrudDelegate = new CommerceInvoicesCrudDelegate(this);
    return this._invoicesCrudDelegate.createInvoice(input);
  }

  static computeInvoiceMoneySummary(invoice: { total: unknown; status: string; currency?: string | null; payments: ReadonlyArray<{ amount: number | string | { toNumber(): number }; status: string }> }, credited: number) {
    return _static_computeInvoiceMoneySummary(invoice, credited);
  }

  async listInvoices(businessId: string, page = 1, pageSize = 50, filter: { contactId?: string } = {}) {
    if (!this._invoicesCrudDelegate) this._invoicesCrudDelegate = new CommerceInvoicesCrudDelegate(this);
    return this._invoicesCrudDelegate.listInvoices(businessId, page, pageSize, filter);
  }

  /**
   * @param actorId W7-INVOICE-ACTOR-RULES review (SEC-W7IAR-1, D-88): who sends
   *   or voids: the authenticated member over PATCH .../invoices/bulk,
   *   KEY_SYSTEM_ACTOR_ID from KEY's bulk status tool and the KEY-cortex
   *   send_invoice. Recorded as createdById on the ACCRUAL invoice_finalized
   *   posting each Send writes and on the reversal each Void writes (they named
   *   no one). Audit only: the route's guards and KEY's tenant are the
   *   authority, as before. Omitted: null, as before.
   */
  async bulkUpdateInvoices(businessId: string, rawIds: unknown, action: 'send' | 'void' | 'delete', actorId?: string | null) {
    // FOLLOW3-B6 review SEC-B6-2: checked before any read (requireInvoiceBulkIds).
    const ids = CommerceService.requireInvoiceBulkIds(rawIds);
    if (action === 'delete') {
      // Delete is not a state transition (FOLLOW3-B6, D-66: bulkDeleteInvoices).
      return this.bulkDeleteInvoices(businessId, ids);
    }
    // 'send' / 'void' route through the workflow so the state machine is
    // enforced per-row; illegal transitions silently no-op (the bulk caller
    // does not want a single bad row to fail the whole batch).
    const target: InvoiceStatus = action === 'send' ? 'SENT' : 'VOID';
    const candidates = await this.prisma.client.invoice.findMany({
      where: { id: { in: ids }, businessId, deletedAt: null },
      select: { id: true, status: true },
    });
    let updated = 0;
    // Failures are COLLECTED, not swallowed. `updated` was always honest, but a
    // run where every row failed returned { updated: 0 } with no reason
    // attached — so KEY could only report "nothing happened" and the owner had
    // no way to learn that all ten invoices were already paid, or already void.
    const failed: Array<{ id: string; reason: string }> = [];
    for (const row of candidates) {
      try {
        // W7-INVOICE-ACTOR-RULES review (SEC-W7IAR-1, D-88): the actor reaches the
        // ACCRUAL posting and its reversal, as on the status route (PA-16o).
        await this.invoiceWorkflow.transition(
          row.id,
          target,
          target === 'SENT' ? { sentAt: new Date(), actorId: actorId ?? null } : { actorId: actorId ?? null },
        );
        updated++;
      } catch (err: any) {
        const reason = err instanceof Error ? err.message : String(err);
        this.logger.warn(`bulk ${action}: skipping ${row.id}: ${reason}`);
        failed.push({ id: row.id, reason });
      }
    }
    this.statsCache.invalidateCache(businessId);
    return { updated, action, failed, failedCount: failed.length };
  }

  async bulkUpdateQuotes(businessId: string, ids: unknown, action: unknown, actorId?: string | null) {
    if (!this._quotesDelegate) this._quotesDelegate = new CommerceQuotesDelegate(this);
    return this._quotesDelegate.bulkUpdateQuotes(businessId, ids, action, actorId);
  }

  async deleteInvoice(invoiceId: string, businessId: string) {
    if (!this._invoicesCrudDelegate) this._invoicesCrudDelegate = new CommerceInvoicesCrudDelegate(this);
    return this._invoicesCrudDelegate.deleteInvoice(invoiceId, businessId);
  }

  async bulkDeleteInvoices(businessId: string, ids: string[]) {
    if (!this._invoicesCrudDelegate) this._invoicesCrudDelegate = new CommerceInvoicesCrudDelegate(this);
    return this._invoicesCrudDelegate.bulkDeleteInvoices(businessId, ids);
  }

  static requireInvoiceBulkIds(ids: unknown): string[] {
    return _static_requireInvoiceBulkIds(ids);
  }

  static async invoiceDeleteRefusal(tx: Prisma.TransactionClient, invoice: { id: string; businessId: string; status: string; total: number | { toNumber(): number }; currency: string | null }): Promise<string | null> {
    return _static_invoiceDeleteRefusal(tx, invoice);
  }

  async undoInvoice(invoiceId: string, businessId: string) {
    if (!this._invoicesCrudDelegate) this._invoicesCrudDelegate = new CommerceInvoicesCrudDelegate(this);
    return this._invoicesCrudDelegate.undoInvoice(invoiceId, businessId);
  }

  async getInvoiceWithBusiness(invoiceId: string, requireShareable = false) {
    if (!this._invoicesCrudDelegate) this._invoicesCrudDelegate = new CommerceInvoicesCrudDelegate(this);
    return this._invoicesCrudDelegate.getInvoiceWithBusiness(invoiceId, requireShareable);
  }

  async getInvoiceForBusiness(invoiceId: string, businessId: string) {
    if (!this._invoicesCrudDelegate) this._invoicesCrudDelegate = new CommerceInvoicesCrudDelegate(this);
    return this._invoicesCrudDelegate.getInvoiceForBusiness(invoiceId, businessId);
  }

  async getInvoiceForViewer(invoiceId: string, viewer?: { id?: string; role?: string } | null) {
    if (!this._invoicesCrudDelegate) this._invoicesCrudDelegate = new CommerceInvoicesCrudDelegate(this);
    return this._invoicesCrudDelegate.getInvoiceForViewer(invoiceId, viewer);
  }

  async isBareIdAccessOpen(invoiceId: string, viewer?: { id?: string; role?: string } | null): Promise<boolean> {
    if (!this._invoicesCrudDelegate) this._invoicesCrudDelegate = new CommerceInvoicesCrudDelegate(this);
    return this._invoicesCrudDelegate.isBareIdAccessOpen(invoiceId, viewer);
  }

  async bareIdInvoiceRevenueLevel(invoiceId: string, viewer?: { id?: string; role?: string } | null): Promise<string | null> {
    if (!this._invoicesCrudDelegate) this._invoicesCrudDelegate = new CommerceInvoicesCrudDelegate(this);
    return this._invoicesCrudDelegate.bareIdInvoiceRevenueLevel(invoiceId, viewer);
  }

  async viewerRevenueLevelOf(businessId: string, viewer?: { id?: string; role?: string } | null): Promise<string> {
    if (!this._invoicesCrudDelegate) this._invoicesCrudDelegate = new CommerceInvoicesCrudDelegate(this);
    return this._invoicesCrudDelegate.viewerRevenueLevelOf(businessId, viewer);
  }

  async viewerMayReadRevenueOf(businessId: string, viewer?: { id?: string; role?: string } | null): Promise<boolean> {
    if (!this._invoicesCrudDelegate) this._invoicesCrudDelegate = new CommerceInvoicesCrudDelegate(this);
    return this._invoicesCrudDelegate.viewerMayReadRevenueOf(businessId, viewer);
  }

  async assertActorMayWriteRevenue(businessId: string, actorId: string, subject: 'invoice' | 'quote'): Promise<void> {
    if (!this._invoicesCrudDelegate) this._invoicesCrudDelegate = new CommerceInvoicesCrudDelegate(this);
    return this._invoicesCrudDelegate.assertActorMayWriteRevenue(businessId, actorId, subject);
  }

  async getInvoicePublicView(invoiceId: string) {
    if (!this._invoicesCrudDelegate) this._invoicesCrudDelegate = new CommerceInvoicesCrudDelegate(this);
    return this._invoicesCrudDelegate.getInvoicePublicView(invoiceId);
  }

  static keyInitiatedBy(actorId: string | null | undefined, initiatedBy: string | null | undefined): string | null {
    return _static_keyInitiatedBy(actorId, initiatedBy);
  }

  /**
   * @param businessId Tenant the caller believes this invoice belongs to.
   *   Optional for existing callers that reach this behind a BusinessGuard, and
   *   ENFORCED whenever supplied — the lookup below is by primary key alone, so
   *   a guard establishes who is asking without constraining what is touched.
   *   REQUIRED when the actor is KEY: a system actor's authority comes from the
   *   tenant scope its caller established, and there is nothing else to check.
   *   REQUIRED when there is no actor either (W10-MARKPAID-ACTOR-REQUIRED,
   *   D-05; RA-G16-01 service half): a call naming neither is refused (403).
   * @param options.initiatedBy W8-KEY-REVENUE-GATE (review SEC-W7KMP-1; D-88,
   *   D-90): the member KEY's commerce_mark_invoice_paid or bulk PAID ran for,
   *   kept beside KEY exactly as markInvoicePaidFor keeps it for
   *   commerce_update_invoice (SEC-W7IAR-2). Audit data, never authority;
   *   ignored unless the actor is KEY. Omitted, the call is the three-argument
   *   one it always was (RA-G16-01's census).
   */
  async markInvoicePaid(invoiceId: string, actorId?: string | null, businessId?: string, options: { initiatedBy?: string | null } = {}) {
    return this.markInvoicePaidFor(invoiceId, actorId, businessId, { initiatedBy: options.initiatedBy });
  }

  /**
   * markInvoicePaid's body. W7-INVOICE-ACTOR-RULES review (SEC-W7IAR-2, D-90):
   * `options.initiatedBy` is the member KEY's commerce_update_invoice ran for,
   * kept as data.initiatedBy on the payment's FINANCE row and its
   * invoice.payment_recorded entry (recordPayment's rule, PL07-ST-3) and on the
   * invoice.paid entry. Audit data, never authority; ignored unless the actor is
   * KEY, and never KEY itself. Private, so markInvoicePaid keeps its public
   * (invoice, actor, tenant) shape (RA-G16-01's census), with only the same
   * options beside it since W8-KEY-REVENUE-GATE (SEC-W7KMP-1); its only other
   * caller is updateInvoice, which always names the tenant.
   */
  public invokeMarkInvoicePaidFor(
    invoiceId: string,
    actorId: string | null | undefined,
    businessId?: string,
    options: { initiatedBy?: string | null } = {},
  ) {
    return this.markInvoicePaidFor(invoiceId, actorId, businessId, options);
  }

  private async markInvoicePaidFor(
    invoiceId: string,
    actorId: string | null | undefined,
    businessId: string | undefined,
    options: { initiatedBy?: string | null },
  ) {
    // W10-MARKPAID-ACTOR-REQUIRED (D-05; RA-G16-01 service half): a call that
    // names neither an actor nor a tenant has nothing to check (no Membership)
    // and nothing to bind the by-id lookup below to, so it could mark any
    // invoice in any business paid. Refused here, before anything is read or
    // written, as KEY without a tenant is. No production caller passes that
    // shape (RA-G16-01 census: each names a tenant), and the legacy POST
    // /webhooks/stripe never calls this (it records through the Stripe ledger
    // door, R0-20b), so naming either one still reaches the lookup unchanged.
    if (!actorId && !businessId) {
      throw new ForbiddenException('Not authorized to update this invoice');
    }
    const initiatedBy = CommerceService.keyInitiatedBy(actorId, options.initiatedBy);
    const existingInvoice = await this.prisma.client.invoice.findUnique({
      where: { id: invoiceId },
      select: { businessId: true, status: true, total: true, currency: true },
    });
    // KF-REVENUE-AUTH-PROJECTION-001: these were plain `Error` throws, which the
    // global filter reports as 500 "Internal server error" — so a cross-tenant
    // attempt and a crash were indistinguishable to the caller and to the
    // error registry. They are HTTP errors now; the not-found/not-yours
    // collapse below is unchanged.
    if (!existingInvoice) {
      throw new NotFoundException('Invoice not found');
    }
    if (businessId && existingInvoice.businessId !== businessId) {
      // Indistinguishable from "no such invoice" on purpose: a different error
      // for "exists but is not yours" confirms the id belongs to someone.
      throw new NotFoundException('Invoice not found');
    }
    if (isSystemActor(actorId)) {
      // KEY has no Membership by design — see core/auth/system-actor.ts. Its
      // authority is the tenant scope the caller proved, so demand that proof
      // rather than accepting the actor on its own word. Without this the
      // membership check below was the ONLY barrier on this path, and skipping
      // it for KEY would turn a tool that always failed into one that could
      // mark any invoice in any business paid.
      if (!businessId) {
        throw new ForbiddenException('Not authorized to update this invoice');
      }
    } else if (actorId) {
      // SEC-A1-1: a Membership holding revenue:write, not a Membership alone.
      await this.assertActorMayWriteRevenue(existingInvoice.businessId, actorId, 'invoice');
    }
    const reload = () =>
      this.prisma.client.invoice.findUnique({
        where: { id: invoiceId },
        include: { items: true, contact: true, booking: true },
      });
    // Idempotent: an invoice that is already PAID is returned as it is, and
    // nothing is written (no payment, posting, event or timeline entry).
    if (existingInvoice.status === 'PAID') {
      const paid = await reload();
      if (!paid) throw new NotFoundException('Invoice not found');
      return paid;
    }
    // W4-CREDIT-AWARE-READERS (CR-V44-1, D-28): a FULLY_CREDITED invoice owes
    // nothing and is never PAID (only credit notes move it): refused before
    // anything is written, as the payment reconcile refuses any money on it.
    if (existingInvoice.status === 'FULLY_CREDITED') {
      throw new ConflictException('Cannot mark a FULLY_CREDITED invoice paid: its credit notes leave nothing owing');
    }

    // R0-PL-04 (G2, PL-F05): the remaining balance is recorded as a payment
    // through recordPayment, so the payment row, its ledger posting, the
    // reconcile to PAID (paidAt, COGS) and invoice.paid commit together or not
    // at all (R0-PL-03), instead of a status flip plus a synthetic, unposted
    // payment row. A partially paid invoice gets one balancing payment, so a
    // later reconcile from the rows keeps it PAID. recordPayment owns the state
    // guard (DRAFT / VOID -> 409) and records the actor (R0-PL-07). The tenant
    // is the invoice's own, exactly as the synthetic row used; the authority
    // checks above are unchanged.
    // Trial-N round 2 (RC-DEP-2): the invoice's own-tenant rows (M31), as the
    // reconcile reads them (ownTenantPayments): a row of another business is
    // not money received, so it neither shrinks the payment recorded here nor
    // lets the status move to PAID with nothing recorded.
    const rows = await this.prisma.client.payment.findMany({
      where: { invoiceId, businessId: existingInvoice.businessId },
      select: { amount: true, status: true },
    });
    // W4-CREDIT-AWARE-READERS (V1-44 review CR-V44-1, reader half; D-13, D-75,
    // D-78): a PARTIALLY_CREDITED invoice owes what its own APPLIED credit
    // notes leave (appliedCreditsOf; 0 for any other status, whose reconcile
    // reads its payment rows alone). Mark-paid records exactly that, and the
    // invoice stays PARTIALLY_CREDITED (D-78: no credited invoice is PAID).
    const credited = await appliedCreditsOf(this.prisma.client as unknown as Prisma.TransactionClient, {
      id: invoiceId,
      businessId: existingInvoice.businessId,
      status: existingInvoice.status,
    });
    const balance = creditAwareBalance(computeBalance(Number(existingInvoice.total), rows, existingInvoice.currency), credited);
    if (balance.remaining > 0) {
      // R0-PL-04 review (CR-PL04-1): a balance mark-paid can not settle
      // truthfully (a manual refund on the invoice) is refused here, before
      // anything is written (see markPaidRemaining).
      const amount = CommerceService.markPaidRemaining(Number(existingInvoice.total), rows, existingInvoice.currency, credited);
      try {
        await this.recordPayment(
          invoiceId,
          existingInvoice.businessId,
          { amount, method: 'MANUAL' },
          {
            actorId: actorId ?? null,
            // W7-INVOICE-ACTOR-RULES review (SEC-W7IAR-2, D-90): the member KEY acted for.
            ...(initiatedBy ? { initiatedBy } : {}),
            provider: 'manual',
            expectRemaining: amount,
            // R0-PL-04 review (ST-PL04-1 / ST-PL04-2): a slot of mark-paid's
            // own, random and built here. No client idempotency key or
            // reference maps to it (those slots are manual_<inv>_key_ /
            // manual_<inv>_ref_), and nobody can predict it, so no client row
            // and no row the public WiPay callback writes can occupy it ahead
            // of this call. It keys no replay: two concurrent mark-paids are
            // serialized by the invoice lock, and the second finds the invoice
            // PAID (the 409 handled below) or its remaining changed.
            providerPaymentId: `manual_${invoiceId}_markpaid_${randomBytes(16).toString('hex')}`,
          },
        );
      } catch (err) {
        // A payment that settled the invoice committed while this one waited
        // for the invoice lock: the invoice is PAID, which is what was asked,
        // and this call wrote nothing. Any other refusal is the answer.
        // W4-CREDIT-AWARE-READERS (D-78): a part-credited invoice is settled
        // while PARTIALLY_CREDITED with nothing left owing.
        if (err instanceof ConflictException) {
          const now = await reload();
          if (now?.status === 'PAID') return serializeInvoice(now);
          if (now && (await this.isSettledPartiallyCredited(now))) return serializeInvoice(now);
        }
        throw err;
      }
    } else if (existingInvoice.status === 'PARTIALLY_CREDITED') {
      // W4-CREDIT-AWARE-READERS (CR-V44-1, D-78): its payments and APPLIED
      // credit notes already cover the total. There is no PAID to move to (a
      // credited invoice leaves its state only by a credit note), so it is
      // returned as it is: nothing written, no invoice.paid entry.
      // W4-CREDIT-AWARE-READERS review SEC-CAR-1 (D-78; ST-PL04-1 / CR-PL04-2):
      // that decision came from the unlocked read above. A credit-note void
      // that committed since can leave the reloaded invoice owing again
      // (PARTIALLY_PAID), so the reloaded row is checked as the other two
      // paths check it: 200 only for an invoice settled now (PAID, or
      // PARTIALLY_CREDITED with nothing owing); anything else is the 409.
      const settled = await reload();
      if (!settled) throw new NotFoundException('Invoice not found');
      if (settled.status === 'PAID' || (await this.isSettledPartiallyCredited(settled))) return serializeInvoice(settled);
      throw new ConflictException(`Invoice is ${settled.status}, not PAID; reload it and try again`);
    } else {
      // Nothing left to collect (a zero-total invoice, or payment rows that
      // already cover the total): no payment is invented; only the status moves.
      try {
        await this.invoiceWorkflow.transition(invoiceId, 'PAID');
      } catch (err) {
        // V1-42 review (CR-V42-2): as the recordPayment branch above. Another
        // mark-paid won the compare-and-set while this one was in flight: the
        // invoice is PAID, which is what was asked, and this call wrote
        // nothing. Any other refusal is the answer.
        if (err instanceof ConflictException) {
          const now = await reload();
          if (now?.status === 'PAID') return serializeInvoice(now);
        }
        throw err;
      }
    }
    const invoice = await reload();
    if (!invoice) throw new NotFoundException('Invoice not found');
    // W4-CREDIT-AWARE-READERS (CR-V44-1, D-78): the remainder of a
    // part-credited invoice was recorded and it stays PARTIALLY_CREDITED with
    // nothing owing. That is a 200; it is not PAID, so no invoice.paid entry
    // (the payment's own invoice.payment_recorded entry stands).
    if (await this.isSettledPartiallyCredited(invoice)) {
      return serializeInvoice(invoice);
    }
    // R0-PL-04 review (ST-PL04-1 / CR-PL04-2): mark-paid answers 200 and logs
    // invoice.paid only for an invoice that is PAID now. Anything else (the
    // write left a balance, or a refund reopened the invoice before this read)
    // is a 409, never a success with a false invoice.paid timeline entry.
    if (invoice.status !== 'PAID') {
      throw new ConflictException(`Invoice is ${invoice.status}, not PAID; reload it and try again`);
    }

    if (invoice.contactId) {
      await this.crm.logContactEvent({
        businessId: invoice.businessId,
        contactId: invoice.contactId,
        type: 'invoice.paid',
        data: {
          invoiceId: invoice.id,
          total: Number(invoice.total),
          currency: invoice.currency,
          paidAt: invoice.paidAt,
          bookingId: invoice.booking?.id,
          // W7-INVOICE-ACTOR-RULES review (SEC-W7IAR-2, D-90): beside KEY only.
          ...(initiatedBy ? { initiatedBy } : {}),
        },
        // R0-CMF1 review SEC-CMF1-4: KEY is a SYSTEM actor here as on
        // invoice.payment_recorded; it was labelled USER, so an audit that
        // filters actorType USER counted KEY's mark-paid as a person's.
        actorType: actorId && !isSystemActor(actorId) ? 'USER' : 'SYSTEM',
        actorId: actorId ?? undefined,
        source: 'commerce',
      });
    }
    
    return serializeInvoice(invoice);
  }

  async markInvoicePaymentFailed(invoiceId: string, actorId?: string | null, reason?: string, businessId?: string) {
    if (!this._settlementLinksDelegate) this._settlementLinksDelegate = new CommerceSettlementLinksDelegate(this);
    return this._settlementLinksDelegate.markInvoicePaymentFailed(invoiceId, actorId, reason, businessId);
  }

  async updateQuoteStatus(params: {
    quoteId: string;
    status: 'DRAFT' | 'SENT' | 'ACCEPTED' | 'REJECTED';
    actorId?: string | null;
    source?: 'public' | 'internal';
    reason?: string | null;
    /**
     * R0-28: the tenant the caller was admitted to. Optional for the callers
     * that resolve the quote themselves (the public token response, the
     * tenant-checked send-email route), but ENFORCED whenever supplied: the
     * lookup below is by primary key alone, and a guard proves which tenant is
     * asking, not which quote it may touch.
     */
    businessId?: string;
    /**
     * R0-CMF4 review (SEC-CMF4-1): a compare-and-set. The move is written only
     * while the quote is still in this status (and, with `viewToken`, has no
     * view token or that one). Otherwise nothing is written: a quote another
     * request already moved to the same status with the same token is
     * returned as it is, with no event, and any other state is a 409
     * `quote_status_changed`. Without it the move overwrites whatever the
     * quote became meanwhile.
     */
    ifStatus?: 'DRAFT';
    /**
     * R0-CMF4: with `ifStatus`, the view token the send-email route put in
     * the message Gmail accepted (sendQuoteWithViewToken). The move stores it.
     */
    viewToken?: string;
    /**
     * V1-QUOTE-CHAIN-finish (review SEC-5): the quoteTermsVersion of the terms
     * the customer saw (the public accept). The quote is read with its lines
     * and a different version is a 409 quote_terms_changed; the move is then a
     * compare-and-set on that read's updatedAt, so terms edited after the read
     * are re-checked rather than accepted (moveQuoteStatus).
     */
    termsVersion?: string;
  }) {
    if (!this._quotesDelegate) this._quotesDelegate = new CommerceQuotesDelegate(this);
    return this._quotesDelegate.updateQuoteStatus(params);
  }

  async getQuotePublicLink(quoteId: string, businessId: string): Promise<{ token: string; url: string }> {
    if (!this._quotesDelegate) this._quotesDelegate = new CommerceQuotesDelegate(this);
    return this._quotesDelegate.getQuotePublicLink(quoteId, businessId);
  }

  // R2: how many days a SENT quote can sit without a view/accept before
  // we surface it as a stale-quote candidate for the Action Queue.
  static readonly QUOTE_STALE_DAYS = 7;

  async sendQuoteWithViewToken<T>(quoteId: string, send: (viewToken: string) => Promise<T>): Promise<T> {
    if (!this._quotesDelegate) this._quotesDelegate = new CommerceQuotesDelegate(this);
    return this._quotesDelegate.sendQuoteWithViewToken(quoteId, send);
  }

  async updateInvoiceStatus(params: {
    invoiceId: string;
    status: 'SENT' | 'OVERDUE' | 'VOID';
    actorId?: string | null;
    /**
     * W7-INVOICE-ACTOR-RULES review (SEC-W7IAR-2, D-90): the member KEY's
     * commerce_update_invoice ran for, kept as data.initiatedBy on the
     * invoice.sent / .overdue / .void entry. Audit data, never authority;
     * ignored unless the actor is KEY, and never KEY itself.
     */
    initiatedBy?: string | null;
    sentAt?: Date | string;
    dueDate?: Date | string | null;
    /**
     * Tenant the caller believes this invoice belongs to.
     *
     * Optional for compatibility with existing callers that reach this behind a
     * BusinessGuard, but ENFORCED whenever supplied. A guard establishes which
     * tenant is asking; it does not constrain what a query touches, and the
     * lookup below is by primary key alone.
     *
     * This exists because the compensation handlers call this with an invoice id
     * lifted out of a saga payload and no tenant at all — so any id reaching
     * that path would void that invoice regardless of who owns it. Callers that
     * know the tenant should always pass it.
     */
    businessId?: string;
  }) {
    if (!this._settlementLinksDelegate) this._settlementLinksDelegate = new CommerceSettlementLinksDelegate(this);
    return this._settlementLinksDelegate.updateInvoiceStatus(params);
  }

  async listQuotes(businessId: string, page = 1, pageSize = 50, filter: { contactId?: string } = {}) {
    if (!this._quotesDelegate) this._quotesDelegate = new CommerceQuotesDelegate(this);
    return this._quotesDelegate.listQuotes(businessId, page, pageSize, filter);
  }

  async getStaleQuotes(businessId: string, daysThreshold = CommerceService.QUOTE_STALE_DAYS) {
    if (!this._quotesDelegate) this._quotesDelegate = new CommerceQuotesDelegate(this);
    return this._quotesDelegate.getStaleQuotes(businessId, daysThreshold);
  }

  async markQuoteFollowedUp(params: {
    quoteId: string;
    businessId: string;
    actorId?: string | null;
  }) {
    if (!this._quotesDelegate) this._quotesDelegate = new CommerceQuotesDelegate(this);
    return this._quotesDelegate.markQuoteFollowedUp(params);
  }

  async getQuote(quoteId: string) {
    if (!this._quotesDelegate) this._quotesDelegate = new CommerceQuotesDelegate(this);
    return this._quotesDelegate.getQuote(quoteId);
  }

  async getQuoteForBusiness(quoteId: string, businessId: string) {
    if (!this._quotesDelegate) this._quotesDelegate = new CommerceQuotesDelegate(this);
    return this._quotesDelegate.getQuoteForBusiness(quoteId, businessId);
  }

  async getQuoteByToken(token: string) {
    if (!this._quotesDelegate) this._quotesDelegate = new CommerceQuotesDelegate(this);
    return this._quotesDelegate.getQuoteByToken(token);
  }

  async markQuoteViewedByToken(token: string, visitorId?: string | null) {
    if (!this._quotesDelegate) this._quotesDelegate = new CommerceQuotesDelegate(this);
    return this._quotesDelegate.markQuoteViewedByToken(token, visitorId);
  }

  async respondToQuoteByToken(token: string, decision: 'accept' | 'reject', reason?: string, visitorId?: string | null, termsVersion?: unknown) {
    if (!this._quotesDelegate) this._quotesDelegate = new CommerceQuotesDelegate(this);
    return this._quotesDelegate.respondToQuoteByToken(token, decision, reason, visitorId, termsVersion);
  }

  async createQuote(input: {
    businessId: string;
    contactId: string;
    items: { description: string; quantity: number; unitPrice: number; productId?: string; total?: number }[];
    currency?: string;
    expiryDate?: Date | string;
    taxRate?: number;
    discountType?: 'PERCENT' | 'FIXED';
    discountValue?: number;
    notes?: string;
    quoteNumber?: string;
    /** V1-45 (D-15): the client's Idempotency-Key. The same key and request answer the quote it created. */
    idempotencyKey?: string;
    /**
     * V1-45b (SEC-V45-3): the member who sent the request; part of the key's
     * request hash. W3-D64-COMMERCE-CREATE (D-64, D-88): the contact must be one
     * this member may open, as on invoice create.
     */
    actorUserId?: string;
  }) {
    if (!this._quotesDelegate) this._quotesDelegate = new CommerceQuotesDelegate(this);
    return this._quotesDelegate.createQuote(input);
  }

  async updateQuote(input: {
    quoteId: string;
    businessId: string;
    contactId?: string;
    items?: { description: string; quantity: number; unitPrice: number; productId?: string }[];
    currency?: string;
    expiryDate?: Date | string | null;
    taxRate?: number;
    discountType?: 'PERCENT' | 'FIXED';
    discountValue?: number;
    notes?: string;
    /**
     * FOLLOW3-D6 (D-64): the member who edits; a contactId other than the
     * stored one must be one they may open (memberContactClause). None, or
     * KEY's system actor: the tenant check alone.
     */
    actorUserId?: string;
  }) {
    if (!this._quotesDelegate) this._quotesDelegate = new CommerceQuotesDelegate(this);
    return this._quotesDelegate.updateQuote(input);
  }

  async deleteQuote(quoteId: string, businessId: string) {
    if (!this._quotesDelegate) this._quotesDelegate = new CommerceQuotesDelegate(this);
    return this._quotesDelegate.deleteQuote(quoteId, businessId);
  }

  async convertQuoteToInvoice(input: {
    quoteId: string;
    businessId: string;
    taxRate?: number;
    discountType?: 'PERCENT' | 'FIXED';
    discountValue?: number;
    notes?: string;
    dueDate?: Date | string;
    /**
     * W3-D64-COMMERCE-CREATE (D-64, D-88): the member who converts; the quote's
     * contact must be one they may open (memberContactClause). The HTTP route
     * forwards the authenticated member, KEY the member its command runs for.
     * None (a KEY run with no member): the tenant check alone.
     */
    actorUserId?: string;
  }) {
    if (!this._quotesDelegate) this._quotesDelegate = new CommerceQuotesDelegate(this);
    return this._quotesDelegate.convertQuoteToInvoice(input);
  }

  // ========== PARTIAL PAYMENTS ==========

  async recordPayment(invoiceId: string, businessId: string, input: {
    amount: number;
    method: string;
    reference?: string;
    notes?: string;
    evidenceUrl?: string;
    evidenceMimeType?: string;
    /** R0-D2: client idempotency key, scoped to the invoice (see RecordPaymentDto). */
    idempotencyKey?: string;
  }, options: {
    /**
     * R0-D2 review (CR-1): without a key, treat the same non-empty
     * `reference` for the same amount on this invoice as the same payment.
     * Only the HTTP route sets this, where `reference` is the operator's
     * payment reference (the journey's duplicate slip). Internal callers
     * (PaymentEvidenceService, DriveIntakeOrchestrator, the Key cortex
     * adapter) pass a document-derived reference such as the invoice number,
     * which is not a payment identity: for them a reference never keys the
     * row and every call records its own payment, as before this packet.
     * They may pass `idempotencyKey` derived from their own identity
     * (evidence URL, drive file id, tool-call id) to opt in;
     * DriveIntakeOrchestrator passes `drive:<intakeFileId>:<actionIndex>`
     * (R0-CMF2 review SEC-CMF2-2).
     */
    dedupeByReference?: boolean;
    /**
     * R0-PL-07: who records this payment. The HTTP route passes the
     * authenticated user (req.user.id); the Key cortex adapter and
     * PaymentEvidenceService pass KEY_SYSTEM_ACTOR_ID. It is written to
     * Payment.recordedBy, the posting's FinancialTransaction.createdById and
     * the contact timeline event. It is an option, never part of `input`, so a
     * client body can not name the recorder. Drive intake passes the approving
     * user (R0-CMF2). Absent (a caller with no human, e.g. an auto-executed
     * intake plan) records null. A replay returns the original row and never
     * rewrites its recorder.
     */
    actorId?: string | null;
    /**
     * R0-PL-07 review (PL07-ST-3): the person on whose behalf a SYSTEM
     * recorder (KEY) acted, e.g. the member who uploaded the receipt on the
     * from-evidence route or the user KEY's tool call ran for. The recorder
     * stays the system actor; this only keeps the human on the audit trail
     * (contact event data.initiatedBy). Audit data, never authority. Ignored
     * unless the recorder is the system actor, and never the system actor
     * itself. Like actorId it is an option, never part of `input`.
     */
    initiatedBy?: string | null;
    /**
     * R0-PL-04: Payment.provider when it is not the method. markInvoicePaid
     * keeps its historical row shape (provider 'manual', method 'MANUAL').
     * Internal: an option, never part of `input`. Default: the method, except
     * that a gateway id ('stripe', 'paypal', 'wipay' exactly) is stored as
     * 'manual' (D-55, GATEWAY_PROVIDER_IDS).
     */
    provider?: string;
    /**
     * R0-PL-04 (G2): internal, markInvoicePaid only. `amount` is the remaining
     * balance the caller read before this transaction. Under the invoice lock
     * the remaining balance is read again from the payment rows; if a payment
     * or refund committed in between it no longer matches, and the stale
     * amount is refused (409) rather than recorded as an over- or
     * under-payment. Nothing is written.
     */
    expectRemaining?: number;
    /**
     * R0-PL-04 review (ST-PL04-1 / ST-PL04-2): internal, markInvoicePaid
     * only. A providerPaymentId the server built (random, never derived from
     * a client key or reference). It replaces the manualProviderPaymentId
     * slot and keys no replay: no idempotency lookup runs for it, so no row
     * another caller wrote can be answered in its place. An option, never part
     * of `input`.
     */
    providerPaymentId?: string;
    /**
     * CLAIM-LOOP (V1-65, P76): internal, confirmPaymentClaim only. Under the
     * invoice lock, verifies this offline claim row is still PENDING (refusing
     * concurrent dismiss/confirm with 409) and retires all PENDING offline
     * intent rows for the invoice to CONFIRMED in the same transaction as the
     * payment, ledger posting, and invoice reconcile.
     */
    claimId?: string;
  } = {}) {
    const actorId = options.actorId ?? null;
    const initiatedBy =
      isSystemActor(actorId) && options.initiatedBy && !isSystemActor(options.initiatedBy)
        ? options.initiatedBy
        : null;
    const invoice = await this.prisma.client.invoice.findFirst({
      where: { id: invoiceId, businessId, deletedAt: null },
    });
    if (!invoice) {
      throw new NotFoundException('Invoice not found');
    }
    // R0-D3 review (ST-D3-3): RecordPaymentDto only whitelists these fields
    // (it does not validate them), so a missing, string or object amount or a
    // missing method would still reach tx.payment.create and surface as a
    // PrismaClientValidationError 500 on the exact route this packet pins.
    // R0-D2 runs these before the state guard: the replay lookup below needs
    // a well-formed amount and must itself come before that guard.
    if (typeof input.amount !== 'number' || !Number.isFinite(input.amount)) {
      throw new BadRequestException('Payment amount must be a number');
    }
    // V1-22 (D-13): the amount is stored in cents, so it must be at least one
    // cent once rounded; a sub-cent amount (0.004) would be stored as 0.
    if (toCents(input.amount) <= 0) {
      throw new BadRequestException('Payment amount must be positive');
    }
    if (typeof input.method !== 'string' || input.method.trim().length === 0) {
      throw new BadRequestException('Payment method is required');
    }
    // R0-D2: RecordPaymentDto declares @IsString() on the key, which the
    // ValidationPipe enforces on the built app; this keeps the same 400 where
    // decorator metadata is absent (vitest/esbuild), as ST-D3-3 did above.
    if (input.idempotencyKey != null && typeof input.idempotencyKey !== 'string') {
      throw new BadRequestException('Idempotency key must be a string');
    }

    // R0-D2: a duplicate submit must return the payment the first submit
    // recorded, never double-credit. providerPaymentId is derived from the
    // client key (or, without one, from reference + amount) so the row itself
    // is the idempotency record and Payment.providerPaymentId @unique makes
    // the create-or-return race-safe. This runs before the state guard: the
    // first submit may have settled the invoice to PAID, and the client that
    // lost that response still deserves the same answer.
    const providerPaymentId: { value: string; keyedOn: 'key' | 'reference' | null } = options.providerPaymentId
      ? { value: options.providerPaymentId, keyedOn: null }
      : CommerceService.manualProviderPaymentId(invoiceId, input, options.dedupeByReference === true);
    if (providerPaymentId.keyedOn) {
      const existing = await this.findRecordedPayment(providerPaymentId.value, businessId, invoiceId);
      if (existing) {
        return this.replayRecordedPayment(existing, invoiceId, input.amount, providerPaymentId.keyedOn);
      }
    }

    // R0-PL-03 (G3): a DRAFT invoice has not been issued, and DRAFT ->
    // PARTIALLY_PAID / PAID is not a legal transition. Refuse it here, before
    // anything is written, rather than commit the payment and then fail the
    // reconcile. This is the fast path; the same guard runs again under the
    // invoice lock inside the transaction below (ST-PL03-1).
    CommerceService.assertInvoiceAcceptsPayment(invoice.status);

    // Allow over-payment: store the actual amount the operator received so the
    // ledger stays truthful. The UI presents an explicit confirm + warning
    // toast when amount > remaining and prompts the operator to issue a refund
    // from the Payments tab to settle the over-paid balance.
    // V1-22 (D-13): stored, posted and compared in cents.
    const paymentAmount = roundMoney(input.amount);

    // FIN2 — record the payment row and post the deposit-side ledger
    // entries in a single transaction so a posting failure rolls back the
    // payment row (preserves invariant: every SUCCESSFUL payment has a
    // matching ledger transaction unless basis is CASH and posting silently
    // skipped — also fine, idempotent on replay).
    //
    // R0-PL-03 (G3, PL-P10): the invoice reconcile runs inside the same
    // transaction, so the payment row, its posting, the status change and the
    // COGS posting commit or roll back together. invoice.paid /
    // invoice.payment_recorded are buffered and emitted only after commit; a
    // rolled-back attempt (including the R0-D2 P2002 race below) emits nothing.
    const pendingEvents: Array<{ name: string; payload: unknown }> = [];
    const keyedOn = providerPaymentId.keyedOn;
    type Outcome =
      | { kind: 'replay'; existing: Payment; keyedOn: 'key' | 'reference' }
      | {
          kind: 'recorded';
          payment: Payment;
          reconciled: Awaited<ReturnType<InvoiceWorkflowService['reconcileFromPayments']>>;
        };
    let outcome: Outcome;
    try {
      outcome = await this.prisma.client.$transaction(async (tx): Promise<Outcome> => {
        const txClient = tx as unknown as Prisma.TransactionClient;
        // R0-PL-03 review (ST-PL03-1): the guards above ran on a read taken
        // before this transaction. Re-run them on the row as it stands under
        // the lock, in the same order (not found, replay, state guard), so a
        // concurrent void / undo / soft-delete, or a concurrent payment that
        // settled the invoice, refuses this one instead of being bypassed.
        const locked = await CommerceService.lockInvoiceForPayment(txClient, invoiceId);
        if (!locked || locked.businessId !== businessId || locked.deletedAt) {
          throw new NotFoundException('Invoice not found');
        }
        if (keyedOn) {
          // R0-D2: a concurrent duplicate submit that committed while we
          // waited for the lock (and may have settled the invoice) is a
          // replay, not a refusal.
          const winner = await tx.payment.findFirst({
            where: { providerPaymentId: providerPaymentId.value, businessId, invoiceId },
          });
          if (winner) return { kind: 'replay', existing: winner, keyedOn };
        }
        CommerceService.assertInvoiceAcceptsPayment(locked.status);
        if (options.claimId) {
          const freshClaim = await tx.payment.findFirst({
            where: { id: options.claimId, businessId, invoiceId },
            select: { status: true, provider: true, providerPaymentId: true },
          });
          if (
            !freshClaim ||
            !CommerceService.isOfflineClaimRow({
              invoiceId,
              provider: freshClaim.provider,
              providerPaymentId: freshClaim.providerPaymentId,
            })
          ) {
            throw new NotFoundException('Payment claim not found');
          }
          if (freshClaim.status !== 'PENDING') {
            throw new ConflictException(`This payment claim was already ${freshClaim.status.toLowerCase()}`);
          }
          const current = await tx.invoice.findUnique({
            where: { id: invoiceId },
            select: { total: true, currency: true, payments: { where: { businessId }, select: { amount: true, status: true } } },
          });
          const credited = await appliedCreditsOf(txClient, { id: invoiceId, businessId, status: locked.status });
          const balance = creditAwareBalance(
            balanceOfStoredRows(Number(current?.total ?? 0), current?.payments ?? [], current?.currency),
            credited,
          );
          const remaining = Math.min(balance.remaining, balance.total);
          if (remaining <= 0) {
            throw new ConflictException('Invoice is already paid');
          }
          if (paymentAmount > remaining) {
            throw new BadRequestException(
              `Confirmed amount (${paymentAmount.toFixed(2)}) cannot exceed remaining balance (${remaining.toFixed(2)})`,
            );
          }
        }
        if (options.expectRemaining != null) {
          const current = await tx.invoice.findUnique({
            where: { id: invoiceId },
            // Trial-N round 2 (RC-DEP-2): own-tenant rows, as markInvoicePaid read them.
            select: { total: true, currency: true, payments: { where: { businessId }, select: { amount: true, status: true } } },
          });
          // R0-PL-04 review (CR-PL04-1): the refund guard runs again on the
          // rows under the lock, so a manual refund that committed in the gap
          // refuses this call rather than being counted twice.
          // W4-CREDIT-AWARE-READERS (CR-V44-1): net of the APPLIED credit
          // notes as they stand under the lock, as markInvoicePaid read them.
          const credited = await appliedCreditsOf(txClient, { id: invoiceId, businessId, status: locked.status });
          const remaining = CommerceService.markPaidRemaining(Number(current?.total ?? 0), current?.payments ?? [], current?.currency, credited);
          if (!moneyEquals(remaining, options.expectRemaining)) {
            throw new ConflictException('The invoice balance changed while it was being marked paid; reload it and try again');
          }
        }
        const created = await tx.payment.create({
          data: {
            amount: paymentAmount,
            currency: invoice.currency,
            status: 'SUCCESSFUL',
            // D-55: a hand-recorded gateway method is never a gateway row.
            provider: options.provider ?? (GATEWAY_PROVIDER_IDS.has(input.method) ? 'manual' : input.method),
            method: input.method,
            providerPaymentId: providerPaymentId.value,
            reference: input.reference ?? null,
            notes: input.notes ?? null,
            evidenceUrl: input.evidenceUrl ?? null,
            evidenceMimeType: input.evidenceMimeType ?? null,
            recordedBy: actorId,
            businessId,
            invoiceId,
          },
        });
        await this.revenuePosting.onPaymentRecorded(created.id, {
          tx: txClient,
          createdById: actorId,
          // W3-V1-55c review (SEC-V55C-4, D-90): the payment's FINANCE feed
          // row keeps the human KEY acted for, as this payment's contact event does.
          initiatedBy,
        });
        // Single source of truth: workflow recomputes status from payment rows
        // and queues the appropriate event (invoice.paid / invoice.payment_recorded).
        const r = await this.invoiceWorkflow.reconcileFromPayments(invoiceId, {
          tx: txClient,
          eventBuffer: pendingEvents,
        });
        if (options.claimId) {
          // CLAIM-LOOP (V1-65, P76): retire all pending offline customer intent
          // rows for this invoice to CONFIRMED inside the same transaction.
          await tx.payment.updateMany({
            where: {
              invoiceId,
              businessId,
              status: 'PENDING',
              provider: { in: [...CommerceService.OFFLINE_CLAIM_METHODS] },
              providerPaymentId: { startsWith: `manual_${invoiceId}_intent_` },
            },
            data: { status: 'CONFIRMED' },
          });
        }
        return { kind: 'recorded', payment: created, reconciled: r };
      }, RECORD_PAYMENT_TX_OPTIONS);
    } catch (err: unknown) {
      // R0-D2 race: a concurrent duplicate submit won the insert between our
      // lookup and our create. Prisma raises P2002 on the unique index, the
      // transaction (payment row + posting) has rolled back, and the winner's
      // row is the answer. A P2002 on any other index is rethrown.
      if (providerPaymentId.keyedOn && CommerceService.isProviderPaymentIdConflict(err)) {
        const existing = await this.findRecordedPayment(providerPaymentId.value, businessId, invoiceId);
        if (existing) {
          return this.replayRecordedPayment(existing, invoiceId, input.amount, providerPaymentId.keyedOn);
        }
        // R0-D2 review (ST-D2-1): the slot is held by a row outside this
        // tenant/invoice (providerPaymentId is client-chosen on other
        // surfaces). It is never this caller's replay: say so, write nothing.
        throw new ConflictException('Payment identifier already in use; use a new idempotency key or reference');
      }
      throw err;
    }

    if (outcome.kind === 'replay') {
      return this.replayRecordedPayment(outcome.existing, invoiceId, input.amount, outcome.keyedOn);
    }
    const { payment, reconciled } = outcome;

    // Committed: now listeners may see the payment and the new status.
    for (const evt of pendingEvents) {
      this.events.emit(evt.name, evt.payload);
    }
    // R0-PL-03 review (ST-PL03-2): the totals in the audit event and the
    // response come from the payment rows the in-transaction reconcile read
    // under the invoice lock (this payment included), the same read that
    // derived newStatus. A total computed from the pre-transaction read would
    // miss a payment committed while this one waited for the lock: the audit
    // would contradict newStatus and never flag an overpayment. V1-29 (CF-17):
    // the total paid is computeBalance's net (SUCCESSFUL rows less refund
    // rows), the figure the status was derived from and the one the replay,
    // listPayments and the operator invoice read serve; the gross SUCCESSFUL
    // sum would ignore a refund row and understate `remaining`.
    const newPaidTotal = reconciled.balance.net;
    // V1-22: in cents (the remaining after 33.33 x 3 on 100.00 read 0.010000000000005116).
    // CR-V22-1: against the stored total (the one the audit reports), so a
    // legacy sub-cent total is settled and overpaid by the same rule as the
    // reconcile (readTotalCents); a payment never changes the total.
    const invoiceTotal = Number(invoice.total);
    const overPaid = overpaidMoney(invoiceTotal, newPaidTotal);
    const newStatus = reconciled.status;
    // DEP-R3-OWN-ROW-READS (D-75): the invoice answered carries its own-tenant
    // rows, the ones paidAmount above was reconciled from (M31).
    const updatedInvoice = await this.prisma.client.invoice.findUnique({
      where: { id: invoiceId },
      include: { payments: { where: { businessId } }, contact: true, items: true },
    });

    if (invoice.contactId) {
      await this.crm.logContactEvent({
        businessId,
        contactId: invoice.contactId,
        type: 'invoice.payment_recorded',
        data: {
          invoiceId,
          amount: paymentAmount,
          method: input.method,
          reference: input.reference,
          totalPaid: newPaidTotal,
          invoiceTotal: Number(invoice.total),
          newStatus,
          overPaid,
          recordedBy: actorId,
          ...(initiatedBy ? { initiatedBy } : {}),
        },
        // R0-PL-07: KEY (adapter, evidence extraction) is a SYSTEM actor; a
        // person is USER. Without an actor the type stays USER, as before.
        actorType: isSystemActor(actorId) ? 'SYSTEM' : 'USER',
        actorId: actorId ?? undefined,
        source: 'commerce',
        // W4-FEED-COPY-COMPLETE (owner ruling D-90, on D-08; V55-07b): the
        // payment's one feed row is the FINANCE payment_recorded row
        // RevenuePostingService wrote with it above, naming who recorded it
        // (W3-V1-55c). This ContactEvent stays on the contact's timeline; it
        // gets no Activity copy.
        feedCopy: false,
      });
    }

    this.statsCache.invalidateCache(businessId);

    return {
      payment: serializePayment(payment),
      invoice: updatedInvoice ? serializeInvoice({ ...updatedInvoice, payments: updatedInvoice.payments.map(serializePayment) }) : updatedInvoice,
      paidAmount: newPaidTotal,
      remaining: remainingMoney(invoiceTotal, newPaidTotal),
    };
  }

  /**
   * The recordPayment state guard (R0-D3: a 409, not a 500). A PAID or VOID
   * invoice takes no further payment; a DRAFT one has not been issued
   * (R0-PL-03, G3). Run on the pre-transaction read and again under the
   * invoice lock (ST-PL03-1).
   */
  private static assertInvoiceAcceptsPayment(status: string): void {
    if (status === 'PAID' || status === 'VOID' || status === 'DRAFT') {
      throw new ConflictException(`Cannot record payment on a ${status} invoice`);
    }
  }

  async isSettledPartiallyCredited(invoice: { id: string; businessId: string; status: string; total: number | { toNumber(): number }; currency: string }): Promise<boolean> {
    if (!this._settlementLinksDelegate) this._settlementLinksDelegate = new CommerceSettlementLinksDelegate(this);
    return this._settlementLinksDelegate.isSettledPartiallyCredited(invoice);
  }

  static markPaidRemaining(total: number, rows: Array<{ amount: number | { toNumber(): number }; status: string }>, currency?: string | null, credited = 0): number {
    return _static_markPaidRemaining(total, rows, currency, credited);
  }

  static manualProviderPaymentId(invoiceId: string, input: { amount: number; reference?: string; idempotencyKey?: string }, dedupeByReference: boolean): { value: string; keyedOn: 'key' | 'reference' | null } {
    return _static_manualProviderPaymentId(invoiceId, input, dedupeByReference);
  }

  static async lockInvoiceForPayment(tx: Prisma.TransactionClient, invoiceId: string): Promise<{ status: string; businessId: string; deletedAt: Date | null } | null> {
    return _static_lockInvoiceForPayment(tx, invoiceId);
  }

  /**
   * R0-D2 review (ST-D2-1): the idempotency record is looked up inside the
   * caller's tenant AND invoice. Payment.providerPaymentId is unique
   * table-wide but client-chosen on other surfaces (the public WiPay
   * callback), so a row from another tenant or invoice occupying this slot
   * is never handed back as this caller's replay.
   */
  public findRecordedPayment(providerPaymentId: string, businessId: string, invoiceId: string) {
    return this.prisma.client.payment.findFirst({ where: { providerPaymentId, businessId, invoiceId } });
  }

  /** Prisma P2002 raised by the Payment.providerPaymentId unique index (not by another index inside the same transaction). */
  private static isProviderPaymentIdConflict(err: unknown): boolean {
    const e = err as { code?: string; meta?: { target?: unknown } } | null;
    if (e?.code !== 'P2002') return false;
    const target = e.meta?.target;
    if (target == null) return true;
    const fields = Array.isArray(target) ? target.map(String) : [String(target)];
    return fields.some((f) => /provider_?payment_?id/i.test(f));
  }

  async replayRecordedPayment(existing: Payment, invoiceId: string, amount: number, keyedOn: 'key' | 'reference') {
    if (!this._settlementLinksDelegate) this._settlementLinksDelegate = new CommerceSettlementLinksDelegate(this);
    return this._settlementLinksDelegate.replayRecordedPayment(existing, invoiceId, amount, keyedOn);
  }

  async listAllPayments(businessId: string, filters: {
    status?: string;
    method?: string;
    provider?: string;
    contactId?: string;
    minAmount?: number;
    maxAmount?: number;
    from?: string | Date;
    to?: string | Date;
  } = {}) {
    if (!this._invoicesCrudDelegate) this._invoicesCrudDelegate = new CommerceInvoicesCrudDelegate(this);
    return this._invoicesCrudDelegate.listAllPayments(businessId, filters);
  }

  static async refundedAgainst(db: Prisma.TransactionClient, payment: { businessId: string; invoiceId: string; providerPaymentId: string }): Promise<number> {
    return _static_refundedAgainst(db, payment);
  }

  static refundableOf(payment: { amount: number | { toNumber(): number }; provider: string; providerPaymentId: string; reference: string | null }, rows: ReadonlyArray<{ amount: number | { toNumber(): number }; status: string; provider: string; providerPaymentId: string; reference: string | null }>): { amount: number; refusal: string | null } {
    return _static_refundableOf(payment, rows);
  }

  /**
   * Refund a payment (no provider call — local bookkeeping only).
   *
   * V1-29-DM-REFUND-CONVENTION (M28, CF-11, D-14): the refund is a separate
   * negative REFUNDED Payment row, the convention the provider refunds already
   * use: the SUCCESSFUL original is kept as it was, and the refund row carries
   * `-amount`, the original's currency, provider and method, `reference` =
   * the original's providerPaymentId (the link), the reason in its notes and
   * the refunder in `recordedBy`. computeBalance then counts the money once
   * in `paid` and once in `refunded`. The base flipped the original to
   * REFUNDED instead, which computeBalance subtracted twice (a full refund of
   * 100 read net -100, remaining 200, status still PAID). What is refunded is
   * what is left of the payment after its earlier refunds (a provider partial
   * refund included, also one that does not link to it, and never more than
   * the invoice's net received: refundableOf); a payment with nothing left
   * answers 409 "already refunded" and writes nothing, which makes a replay
   * of the same refund a no-op. The original's payment_recorded posting is reversed once
   * (RevenuePostingService.onPaymentRefunded, idempotent), and the reconcile
   * reopens the invoice: PARTIALLY_PAID while something net is still
   * received, SENT with paidAt cleared once nothing is (D-14). The response
   * is the refund row, plus `refundOfPaymentId`, the reconciled
   * `invoiceStatus` and its `balance`, so a status the reconcile kept (see
   * onIllegalTransition below) is visible to the caller.
   *
   * R0-PL-07: `actorId` (the refunding user) is written to the reversal
   * FinancialTransaction.createdById and, since V1-29, to the refund row's
   * recordedBy. The original's recordedBy keeps the original recorder.
   *
   * R0-PL-07 review (PL07-ST-1): only a SUCCESSFUL payment can be refunded.
   * A PENDING / FAILED payment, a refund row, or a row flipped to REFUNDED
   * before V1-29 answers 409 and changes nothing. The checks run again under
   * the invoice lock, so two concurrent refunds of the same payment produce
   * one refund and one 409.
   *
   * R0-CMF2-PAYMENT-ACTOR-GAPS (ST-R011-2): every refund, posted or not,
   * writes one FINANCE payment_refunded activity row naming the refunder
   * (actorId; KEY is SYSTEM). A payment with no payment_recorded posting (a
   * mark-paid row written before R0-PL-04) used to name its refunder nowhere.
   * The row is written inside the refund transaction (R0-CMF2 review
   * SEC-CMF2-1 / CR-CMF2-1): a committed refund always has it, a refund that
   * rolls back leaves none, and a failed insert fails the refund rather than
   * committing a refund that names nobody.
   *
   * W11-PARTIAL-REFUND-DOOR (owner ruling D-121): `amount` (currency units,
   * whole cents) refunds that much of the payment instead of all that is
   * left: checked under the invoice lock against what is left (refundableOf),
   * so of refunds racing on one payment none takes more than was paid; one
   * above what is left is 400 and writes nothing. Its posting is the partial
   * refund posting of that amount, or, when it refunds what is left, the
   * reversal of the recording and its partials (onPaymentRefunded). Omitted,
   * the refund is all that is left, as before.
   *
   * W11-PARTIAL-REFUND-DOOR review (SEC-PRD-1, D-121): `once` names a partial
   * refund so that a replay of it (a client retry, a double submit) is not
   * recorded twice. Its refund row is written with `once.providerPaymentId`
   * (built by the caller from the payment and what identifies the refund,
   * never a client value as such), and a refund already holding that
   * identifier is refused 409 with `once.refusal`, checked under the invoice
   * lock, so of identical refunds racing one is recorded; nothing else is
   * written. The unique index on providerPaymentId backs it (P2002 is the
   * same 409). A full refund needs none: a second one finds nothing left.
   *
   * PR210-PAYPAL-STORE-REFUND review (COR-PR210-2, D-121): `once.reported`
   * refuses the partial refund (409 with that text, nothing written) when the
   * payment's provider already reported a refund of the same amount of it
   * (its own refund row, linked to the payment, not a hand-recorded one):
   * that is the refund the owner made in the provider, already recorded from
   * its notice (PaymentsService.processPaypalRefund), and recording it by hand
   * as well took it twice. Checked under the invoice lock, where the
   * provider's notice pairs with a hand-recorded refund in the other order, so
   * the two racing record one refund.
   */
  async markPaymentRefunded(
    paymentId: string,
    businessId: string,
    reason?: string,
    actorId?: string | null,
    amount?: number,
    once?: { providerPaymentId: string; refusal: string; reported?: string },
    options?: { allowApiGatewayBookkeeping?: boolean },
  ) {
    if (amount !== undefined && !(Number.isFinite(amount) && toCents(amount) > 0 && fromCents(toCents(amount)) === amount)) {
      throw new BadRequestException('A refund amount is a number above 0 in whole cents');
    }
    if (once !== undefined && !(typeof once.providerPaymentId === 'string' && once.providerPaymentId.startsWith(`manual_refund_${paymentId}_`))) {
      throw new BadRequestException('A refund identifier names the payment it refunds');
    }
    const payment = await this.prisma.client.payment.findFirst({
      where: { id: paymentId, businessId },
    });
    if (!payment) throw new NotFoundException('Payment not found');
    const preInvoice = await this.prisma.client.invoice.findFirst({
      where: { id: payment.invoiceId, businessId },
      select: { id: true },
    });
    if (!preInvoice) throw new NotFoundException('Invoice not found');
    const refusal = (row: { status: string; amount: number | { toNumber(): number } }) =>
      new ConflictException(
        row.status !== 'REFUNDED'
          ? `Only a successful payment can be refunded (this payment is ${row.status})`
          : Number(row.amount) < 0
            ? 'A refund cannot itself be refunded'
            : 'Payment is already refunded',
      );
    const gatewayRefusal = (row: { provider: string | null | undefined; providerPaymentId?: string | null }) => {
      if (options?.allowApiGatewayBookkeeping) return null;
      // R1-COR-1 / D-55: hand-recorded payments (`recordPayment`, web-form `'PayPal'`,
      // evidence `'PAYPAL'`, pre-D-55 manual rows) always carry a `manual_` providerPaymentId
      // and have no provider charge/capture to refund at `/payments/businesses/:b/refunds`.
      if ((row.providerPaymentId ?? '').startsWith('manual_')) return null;
      const normalized = (row.provider ?? '').trim().toLowerCase();
      if (!API_REFUNDABLE_GATEWAY_PROVIDERS.has(normalized)) return null;
      return new ConflictException(
        `This payment was settled through ${normalized}; use the gateway refund endpoint (POST /payments/businesses/${businessId}/refunds) so the customer is refunded at the provider.`,
      );
    };
    if (payment.status !== 'SUCCESSFUL') throw refusal(payment);
    const preGatewayErr = gatewayRefusal(payment);
    if (preGatewayErr) throw preGatewayErr;
    // FIN2 — write the refund row + reverse the original posting in one tx so
    // the refund and the offsetting ledger entries commit together.
    //
    // R0-PL-03 (G12): the invoice reconcile runs in the same transaction. A
    // reconcile error is not swallowed: it rolls the refund back and is the
    // caller's response, so the payment rows, the ledger and the invoice
    // status never disagree. Invoice events are emitted after commit.
    const pendingEvents: Array<{ name: string; payload: unknown }> = [];
    const { refund, reconciled } = await this.prisma.client.$transaction(async (tx) => {
      const txClient = tx as unknown as Prisma.TransactionClient;
      // Serialized with payments and other refunds of this invoice
      // (R0-PL-03): the reads below see every refund committed before ours.
      const locked = await CommerceService.lockInvoiceForPayment(txClient, payment.invoiceId);
      if (!locked || locked.businessId !== businessId) {
        throw new NotFoundException('Invoice not found');
      }
      const current = await tx.payment.findFirst({ where: { id: paymentId, businessId } });
      if (!current) throw new NotFoundException('Payment not found');
      if (current.invoiceId !== payment.invoiceId) {
        const curInv = await tx.invoice.findFirst({
          where: { id: current.invoiceId, businessId },
          select: { id: true },
        });
        if (!curInv) throw new NotFoundException('Invoice not found');
      }
      if (current.status !== 'SUCCESSFUL') throw refusal(current);
      const lockedGatewayErr = gatewayRefusal(current);
      if (lockedGatewayErr) throw lockedGatewayErr;
      // W11-PARTIAL-REFUND-DOOR review (SEC-PRD-1, D-121): this refund, already recorded (read under the lock), is
      // not recorded again; it is the more specific answer than what is left, so it is given first.
      if (once && (await tx.payment.findFirst({ where: { providerPaymentId: once.providerPaymentId, businessId }, select: { id: true } }))) {
        throw new ConflictException(once.refusal);
      }
      // What is left of the payment after its earlier refunds, linked or not,
      // capped at the invoice's net received (V1-29 review SEC-V29-1 / CR-V29-5).
      const invoiceRows = await tx.payment.findMany({
        where: { businessId, invoiceId: current.invoiceId },
        select: { amount: true, status: true, provider: true, providerPaymentId: true, reference: true },
      });
      // PR210 review (COR-PR210-2, D-121): the provider's own refund of this amount is recorded already (read under the lock).
      if (once?.reported && amount !== undefined && CommerceService.providerReportedRefundOf(current, invoiceRows, toCents(amount))) {
        throw new ConflictException(once.reported);
      }
      const left = CommerceService.refundableOf(current, invoiceRows);
      if (left.refusal) throw new ConflictException(left.refusal);
      // W11-PARTIAL-REFUND-DOOR (D-121): a partial refund, never more than is left (read under the lock).
      if (amount !== undefined && toCents(amount) > toCents(left.amount)) {
        throw new BadRequestException(
          `A refund of this payment is at most what is left of it (${fromCents(toCents(left.amount)).toFixed(2)} ${current.currency}); got ${amount.toFixed(2)}`,
        );
      }
      const refundable = amount ?? left.amount;
      // U03 (Engine E03): enforce server-authoritative refund policy inside the
      // locked transaction before creating the reversal payment or ledger entries.
      await assertRefundAuthorizedByPolicy(txClient, {
        businessId,
        actorId,
        amount: refundable,
        allowApiGatewayBookkeeping: options?.allowApiGatewayBookkeeping,
      });
      const created = await tx.payment.create({
        data: {
          amount: subtractMoney(0, refundable),
          currency: current.currency,
          status: 'REFUNDED',
          provider: current.provider,
          method: current.method,
          // Unique and server-built; the link to the original is `reference`. A named partial refund's (SEC-PRD-1)
          // identifies it, so the unique index refuses its replay.
          providerPaymentId: once?.providerPaymentId ?? `manual_refund_${current.id}_${randomBytes(8).toString('hex')}`,
          reference: current.providerPaymentId,
          notes: reason ? `Refunded: ${reason}` : null,
          recordedBy: actorId ?? null,
          businessId,
          invoiceId: current.invoiceId,
        },
      });
      await this.revenuePosting.onPaymentRefunded(current.id, {
        tx: txClient,
        createdById: actorId ?? null,
        // The refund's audit row (posted or not) names the refunder and
        // commits or rolls back with the refund.
        auditInTransaction: true,
        // W11-PARTIAL-REFUND-DOOR (D-121): the row this refund wrote and its amount, named rather than read back as the
        // newest linked row: a refund that waited on the lock has a createdAt (its transaction's start) older than the
        // refund committed before it, so the newest row was that one and this refund would be posted as its replay.
        refund: { paymentId: created.id, amount: refundable },
      });
      const r = await this.invoiceWorkflow.reconcileFromPayments(current.invoiceId, {
        tx: txClient,
        eventBuffer: pendingEvents,
        // R0-PL-03 review (ST-PL03-3 / CR-1): reversing money must not be
        // blocked by invoice status bookkeeping. When the status the rows
        // now imply is not reachable from the current one (a DRAFT invoice
        // holding payments, e.g. after undoInvoice or from pre-G3 data, or
        // a credit-note status outside the transition map), the status is
        // left as it is and the refund commits; the response says so.
        // Any other reconcile failure still rolls the refund back (G12).
        onIllegalTransition: 'keep',
      });
      return { refund: created, reconciled: r };
    }).catch((err: unknown) => {
      // SEC-PRD-1: the named refund's identifier taken (the transaction has rolled back): the same 409.
      if (once && CommerceService.isProviderPaymentIdConflict(err)) throw new ConflictException(once.refusal);
      throw err;
    });
    for (const evt of pendingEvents) {
      this.events.emit(evt.name, evt.payload);
    }
    this.statsCache.invalidateCache(businessId);
    return {
      ...serializePayment(refund),
      refundOfPaymentId: payment.id,
      invoiceStatus: reconciled.status,
      balance: reconciled.balance,
    };
  }

  static providerReportedRefundOf(payment: { provider: string; providerPaymentId: string }, rows: ReadonlyArray<{ amount: number | { toNumber(): number }; status: string; provider: string; providerPaymentId: string; reference: string | null }>, cents: number): string | null {
    return _static_providerReportedRefundOf(payment, rows, cents);
  }

  /** Retry a failed payment by flipping it to PENDING and emitting an event. */
  async retryPayment(paymentId: string, businessId: string) {
    const payment = await this.prisma.client.payment.findFirst({
      where: { id: paymentId, businessId },
      include: { invoice: { select: { contactId: true } } },
    });
    if (!payment) throw new NotFoundException('Payment not found');
    if (payment.status !== 'FAILED') {
      throw new BadRequestException('Only failed payments can be retried');
    }
    const updated = await this.prisma.client.payment.update({
      where: { id: paymentId },
      data: { status: 'PENDING' },
    });
    if (payment.invoice?.contactId && payment.invoiceId) {
      await this.crm.logContactEvent({
        businessId,
        contactId: payment.invoice.contactId,
        type: 'invoice.payment_retry_initiated',
        data: { paymentId, invoiceId: payment.invoiceId, amount: Number(payment.amount) },
        actorType: 'USER',
        source: 'commerce',
      });
    }
    return serializePayment(updated);
  }

  async markReceiptSent(invoiceId: string, businessId: string) {
    if (!this._settlementLinksDelegate) this._settlementLinksDelegate = new CommerceSettlementLinksDelegate(this);
    return this._settlementLinksDelegate.markReceiptSent(invoiceId, businessId);
  }

  async getInvoiceTimeline(invoiceId: string, businessId: string) {
    if (!this._invoicesCrudDelegate) this._invoicesCrudDelegate = new CommerceInvoicesCrudDelegate(this);
    return this._invoicesCrudDelegate.getInvoiceTimeline(invoiceId, businessId);
  }

  /** The statuses a reminder may be sent for (fail closed: every other status is refused). */
  public static readonly REMINDABLE_INVOICE_STATUSES: ReadonlySet<string> = new Set(['SENT', 'OVERDUE', 'PARTIALLY_PAID']);

  private static readonly REMINDER_CHANNELS: ReadonlySet<string> = new Set(['email', 'whatsapp', 'manual']);

  private static normalizeOptionalEmail(raw: unknown): string | null {
    return normalizeCommerceOptionalEmail(raw);
  }

  async assertRemindableAtSend(invoiceId: string, businessId: string, expectedContactId?: string | null): Promise<{
    status: import('@prisma/client').Invoice['status'];
    payments: import('@prisma/client').Payment[];
  }> {
    if (!this._invoicesCrudDelegate) this._invoicesCrudDelegate = new CommerceInvoicesCrudDelegate(this);
    return this._invoicesCrudDelegate.assertRemindableAtSend(invoiceId, businessId, expectedContactId);
  }

  /**
   * Sends a payment reminder for the given invoice via Gmail (if connected)
   * and persists the canonical `invoice.payment_reminder_sent` ContactEvent
   * (the PAYMENT_REMINDER_SENT spec event from R2). Returns success metadata
   * even when Gmail isn't connected so the UI can fall back to a local copy.
   */
  async sendInvoiceReminder(input: {
    invoiceId: string;
    businessId: string;
    actorId?: string;
    recipientEmail?: string | null;
    customMessage?: string;
    channel?: 'email' | 'whatsapp' | 'manual';
    deliver: (params: {
      invoice: import('@prisma/client').Invoice & {
        contact: import('@prisma/client').Contact | null;
        items: import('@prisma/client').InvoiceItem[];
        payments: import('@prisma/client').Payment[];
        business: import('@prisma/client').Business | null;
      };
      recipientEmail: string | null;
      paymentUrl: string | null;
      channel: 'email' | 'whatsapp' | 'manual';
    }) => Promise<{ delivered: boolean; messageId?: string; recipientEmail?: string | null }>;
  }) {
    if (input.channel !== undefined && !CommerceService.REMINDER_CHANNELS.has(input.channel)) {
      throw new BadRequestException('channel must be email, whatsapp, or manual');
    }
    const requestedRecipient = CommerceService.normalizeOptionalEmail(input.recipientEmail);

    const invoice = await this.prisma.client.invoice.findFirst({
      where: { id: input.invoiceId, businessId: input.businessId, deletedAt: null },
      include: { contact: true, items: true, payments: true, business: true },
    });
    if (!invoice) throw new NotFoundException('Invoice not found');
    // FU-SEND-REMINDER-SERVER-GATE: only an invoice the customer has been sent and still owes is
    // reminded (the web's canRemind set; D-256 keeps reminder lists apart from owed figures). Any
    // other status, including one added later, is refused here, before a pay link is looked up,
    // rotated or minted, an email is sent, or an event or timeline entry is written. The answer
    // names the status only, never the invoice's contents.
    if (!CommerceService.REMINDABLE_INVOICE_STATUSES.has(invoice.status)) {
      throw new ConflictException(
        `A reminder can only be sent for a SENT, OVERDUE or PARTIALLY_PAID invoice; this invoice is ${invoice.status}`,
      );
    }

    const contactEmail =
      typeof invoice.contact?.email === 'string' ? invoice.contact.email.trim() || null : null;
    const targetRecipientEmail = requestedRecipient ?? contactEmail;
    const channel: 'email' | 'whatsapp' | 'manual' =
      input.channel ?? (targetRecipientEmail ? 'email' : 'manual');
    const emailRecipient =
      channel === 'email'
        ? CommerceService.normalizeOptionalEmail(
            requestedRecipient !== null ? requestedRecipient : invoice.contact?.email ?? null,
          )
        : null;

    // Always provide a pay CTA in the reminder. Reuse the active link if one
    // already exists, otherwise create one — `createPaymentLink` itself
    // returns the existing active row when present, so this is idempotent.
    let paymentUrl: string | null = null;
    let link = await this.prisma.client.paymentLink.findFirst({
      // V1-48: an active link past its expiry is not reused (it would put a dead link in the reminder).
      where: { invoiceId: invoice.id, businessId: input.businessId, ...CommerceService.liveLinkWhere() },
    });
    // ST-V48-1: a live pre-V1-48 cuid token is rotated before it goes into the reminder.
    if (link) link = await this.reissueLink(link);
    if (!link) {
      try {
        link = await this.createPaymentLink(invoice.id, input.businessId);
      } catch (err: any) {
        // FU-REMINDER-HONESTY: if the invoice became paid, voided, credited, or
        // deleted concurrently before link creation, never degrade to a CTA-less
        // reminder — re-read and surface the canonical 404/409 refusal.
        const msg = err instanceof Error ? err.message : String(err);
        if (/paid or voided/i.test(msg)) {
          await this.assertRemindableAtSend(invoice.id, input.businessId, invoice.contactId);
        }
        throw err;
      }
    }
    if (link) {
      const { appUrl } = await import('../../core/config/runtime-urls');
      paymentUrl = `${appUrl()}/public/invoice/${link.token}`;
    }

    // FU-REMINDER-HONESTY: re-check status, contactId & own-tenant payments right
    // before delivery to close the TOCTOU window opened by link lookup/rotation/creation.
    const current = await this.assertRemindableAtSend(invoice.id, input.businessId, invoice.contactId);
    const freshInvoice = { ...invoice, status: current.status, payments: current.payments };

    let delivered: boolean;
    let messageId: string | undefined;
    let recordedRecipientEmail: string | null;
    try {
      const result = await input.deliver({
        invoice: freshInvoice,
        recipientEmail: emailRecipient,
        paymentUrl,
        channel,
      });
      delivered = result.delivered;
      messageId = result.messageId;
      recordedRecipientEmail =
        channel === 'email' && delivered
          ? result.recipientEmail !== undefined
            ? CommerceService.normalizeOptionalEmail(result.recipientEmail)
            : emailRecipient
          : null;
    } catch (err: any) {
      // Persist the event regardless so the timeline shows the operator's
      // intent even when delivery fails — but surface the error to the UI.
      this.events.emit('invoice.reminder_failed', {
        invoice: freshInvoice,
        businessId: freshInvoice.businessId,
        reason: (err as Error).message,
      });
      throw err;
    }

    if (freshInvoice.contactId) {
      await this.crm.logContactEvent({
        businessId: freshInvoice.businessId,
        contactId: freshInvoice.contactId,
        type: 'invoice.payment_reminder_sent',
        data: {
          invoiceId: freshInvoice.id,
          channel,
          messageId: messageId ?? null,
          recipientEmail: recordedRecipientEmail,
          status: current.status,
        },
        actorType: input.actorId ? 'USER' : 'SYSTEM',
        actorId: input.actorId,
        source: 'commerce',
      });
    }

    this.events.emit('invoice.payment_reminder_sent', {
      invoice: freshInvoice,
      businessId: freshInvoice.businessId,
      channel,
      recipientEmail: recordedRecipientEmail,
      eventName: 'invoice.payment_reminder_sent',
    });

    return { delivered, channel, messageId, paymentUrl, recipientEmail: recordedRecipientEmail };
  }

  async recordReceiptSent(input: {
    invoiceId: string;
    businessId: string;
    channel: 'email' | 'manual';
    recipientEmail?: string | null;
    messageId?: string | null;
    actorId?: string | null;
  }) {
    if (!this._invoicesCrudDelegate) this._invoicesCrudDelegate = new CommerceInvoicesCrudDelegate(this);
    return this._invoicesCrudDelegate.recordReceiptSent(input);
  }

  async recordInvoiceView(invoiceId: string, businessId: string, contactId: string) {
    if (!this._invoicesCrudDelegate) this._invoicesCrudDelegate = new CommerceInvoicesCrudDelegate(this);
    return this._invoicesCrudDelegate.recordInvoiceView(invoiceId, businessId, contactId);
  }

  async listPayments(invoiceId: string, businessId: string) {
    if (!this._invoicesCrudDelegate) this._invoicesCrudDelegate = new CommerceInvoicesCrudDelegate(this);
    return this._invoicesCrudDelegate.listPayments(invoiceId, businessId);
  }

  async updateInvoice(input: {
    invoiceId: string;
    businessId: string;
    contactId?: string | null;
    items?: { description: string; quantity: number; unitPrice: number; productId?: string }[];
    currency?: string;
    dueDate?: Date | string | null;
    taxRate?: number;
    discountType?: 'PERCENT' | 'FIXED' | null;
    discountValue?: number | null;
    notes?: string | null;
    status?: PatchableInvoiceStatus;
    /**
     * W3-D64-COMMERCE-CREATE (D-88): the member a KEY command runs for, whose
     * CRM view judges a new contactId (D-64). KEY's status changes stay KEY's
     * (`actorId` KEY_SYSTEM_ACTOR_ID; W7-INVOICE-ACTOR-RULES), with this member
     * kept beside KEY through `options.initiatedBy` (SEC-W7IAR-2). Over HTTP
     * the acting member is `actorId` itself.
     */
    actorUserId?: string;
  }, actorId?: string, options: { initiatedBy?: string | null } = {}) {
    if (!this._invoicesCrudDelegate) this._invoicesCrudDelegate = new CommerceInvoicesCrudDelegate(this);
    return this._invoicesCrudDelegate.updateInvoice(input, actorId, options);
  }

  static async assertDepositPairKeepsCurrency(tx: PrismaTx, invoice: { id: string; businessId: string }, currency: string): Promise<void> {
    return _static_assertDepositPairKeepsCurrency(tx, invoice, currency);
  }

  static async readPairedInvoice(tx: PrismaTx, businessId: string, invoiceId: string | null): Promise<SettlementInvoice | null> {
    return _static_readPairedInvoice(tx, businessId, invoiceId);
  }

  static async holdsIssuedMoney(tx: Prisma.TransactionClient, invoice: { id: string; businessId: string }): Promise<boolean> {
    return _static_holdsIssuedMoney(tx, invoice);
  }

  static async assertTotalCoversHeldMoney(tx: Prisma.TransactionClient, invoice: { id: string; businessId: string; currency: string | null; total: number | { toNumber(): number } }, newTotal: number): Promise<void> {
    return _static_assertTotalCoversHeldMoney(tx, invoice, newTotal);
  }

  async getCampaignRevenue(businessId: string, campaignId: string) {
    if (!this._invoicesCrudDelegate) this._invoicesCrudDelegate = new CommerceInvoicesCrudDelegate(this);
    return this._invoicesCrudDelegate.getCampaignRevenue(businessId, campaignId);
  }

  async findAnyPaymentLink(invoiceId: string, businessId: string) {
    if (!this._settlementLinksDelegate) this._settlementLinksDelegate = new CommerceSettlementLinksDelegate(this);
    return this._settlementLinksDelegate.findAnyPaymentLink(invoiceId, businessId);
  }

  async issuePublicBookingDeposit(businessId: string, bookingId: string): Promise<boolean> {
    if (!this._settlementLinksDelegate) this._settlementLinksDelegate = new CommerceSettlementLinksDelegate(this);
    return this._settlementLinksDelegate.issuePublicBookingDeposit(businessId, bookingId);
  }

  async publicInvoiceUrl(invoiceId: string, businessId: string): Promise<string | null> {
    if (!this._settlementLinksDelegate) this._settlementLinksDelegate = new CommerceSettlementLinksDelegate(this);
    return this._settlementLinksDelegate.publicInvoiceUrl(invoiceId, businessId);
  }

  async automatedInvoiceUrl(invoiceId: string, businessId: string): Promise<string | null> {
    if (!this._settlementLinksDelegate) this._settlementLinksDelegate = new CommerceSettlementLinksDelegate(this);
    return this._settlementLinksDelegate.automatedInvoiceUrl(invoiceId, businessId);
  }

  async sendWithPublicInvoiceUrl<T>(invoiceId: string, businessId: string, send: (paymentUrl: string | null) => Promise<T>): Promise<T> {
    if (!this._settlementLinksDelegate) this._settlementLinksDelegate = new CommerceSettlementLinksDelegate(this);
    return this._settlementLinksDelegate.sendWithPublicInvoiceUrl(invoiceId, businessId, send);
  }

  /**
   * R0-CMF4 review (SEC-CMF4-3): the expiry of a pay link sendWithPublicInvoiceUrl
   * wrote for a send that is still with the provider. It is in the future, so
   * the link is live and every other caller hands out this one; a value no
   * expiresInDays produces, so reissueLink knows the row is still only that
   * send's to remove. The send, or the first other caller to hand the link
   * out, sets it back to null (no expiry).
   */
  public static readonly PENDING_SEND_EXPIRY = new Date('9999-12-31T23:59:59.999Z');

  static newPaymentLinkToken(): string {
    return _static_newPaymentLinkToken();
  }

  /** The shape the cuid() column default gave every token before V1-48: 'c' and 24 lowercase base36. */
  public static readonly LEGACY_LINK_TOKEN = /^c[a-z0-9]{24}$/;

  async reissueLink<T extends { id: string; token: string; active: boolean; expiresAt: Date | null }>(link: T, expiresAt?: Date) {
    if (!this._settlementLinksDelegate) this._settlementLinksDelegate = new CommerceSettlementLinksDelegate(this);
    return this._settlementLinksDelegate.reissueLink(link, expiresAt);
  }

  static paymentLinkExpiry(expiresInDays: unknown): Date | undefined {
    return _static_paymentLinkExpiry(expiresInDays);
  }

  async createPaymentLink(invoiceId: string, businessId: string, expiresInDays?: number) {
    if (!this._settlementLinksDelegate) this._settlementLinksDelegate = new CommerceSettlementLinksDelegate(this);
    return this._settlementLinksDelegate.createPaymentLink(invoiceId, businessId, expiresInDays);
  }

  async issueReceiptLink(invoiceId: string, businessId: string): Promise<{ token: string; expiresAt: Date | null }> {
    if (!this._settlementLinksDelegate) this._settlementLinksDelegate = new CommerceSettlementLinksDelegate(this);
    return this._settlementLinksDelegate.issueReceiptLink(invoiceId, businessId);
  }

  static liveLinkWhere(): Prisma.PaymentLinkWhereInput {
    return _static_liveLinkWhere();
  }

  async getPaymentLinkBalance(invoiceId: string, businessId: string) {
    if (!this._settlementLinksDelegate) this._settlementLinksDelegate = new CommerceSettlementLinksDelegate(this);
    return this._settlementLinksDelegate.getPaymentLinkBalance(invoiceId, businessId);
  }

  async getPaymentLinkByToken(token: string) {
    if (!this._settlementLinksDelegate) this._settlementLinksDelegate = new CommerceSettlementLinksDelegate(this);
    return this._settlementLinksDelegate.getPaymentLinkByToken(token);
  }

  async getPayPageByToken(token: string) {
    if (!this._settlementLinksDelegate) this._settlementLinksDelegate = new CommerceSettlementLinksDelegate(this);
    return this._settlementLinksDelegate.getPayPageByToken(token);
  }

  async recordPaymentIntentByToken(token: string, method: string, amount?: unknown) {
    if (!this._settlementLinksDelegate) this._settlementLinksDelegate = new CommerceSettlementLinksDelegate(this);
    return this._settlementLinksDelegate.recordPaymentIntentByToken(token, method, amount);
  }

  async listPaymentLinks(businessId: string) {
    if (!this._settlementLinksDelegate) this._settlementLinksDelegate = new CommerceSettlementLinksDelegate(this);
    return this._settlementLinksDelegate.listPaymentLinks(businessId);
  }

  async deactivatePaymentLink(id: string, businessId: string) {
    if (!this._settlementLinksDelegate) this._settlementLinksDelegate = new CommerceSettlementLinksDelegate(this);
    return this._settlementLinksDelegate.deactivatePaymentLink(id, businessId);
  }

  /**
   * The statuses a customer may record a payment intent against: shareable
   * and not settled. PAID answers 409; every other status (DRAFT, VOID,
   * FAILED, PENDING), a soft-deleted invoice and an unknown id answer the same
   * 404, because the public pay page cannot show them either.
   *
   * W4-CREDIT-AWARE-READERS (CR-V44-1, D-78): PARTIALLY_CREDITED too, as the
   * pay page shows it (isCreditAwareShareableInvoiceStatus); the cap is what
   * its APPLIED credit notes leave owing. FULLY_CREDITED owes nothing and is
   * not shown, so it answers the 404.
   */
  public static readonly INTENT_PAYABLE_STATUSES: ReadonlySet<string> = new Set(['SENT', 'OVERDUE', 'PARTIALLY_PAID', 'PARTIALLY_CREDITED']);

  /**
   * FU-PAY-LINK-STATUS-GATE: the pay-link gate (issuePaymentLink,
   * sendWithPublicInvoiceUrl). A link may be issued for the statuses above, and,
   * when `issuing` (the invoice is handed to the customer as it is issued), a
   * DRAFT. PAID and VOID never reach this gate: issuePaymentLink refuses them
   * first with their own text, sendWithPublicInvoiceUrl hands them to
   * publicInvoiceUrl (the most recent link, or none), and KEY's send passes
   * PAID over it as before. Public for KEY's commerce_send_invoice (flow-orchestrator),
   * which refuses through it before its email, as send-email does (D-248).
   */
  static assertPayLinkStatus(status: string, issuing: boolean): void {
    if (CommerceService.INTENT_PAYABLE_STATUSES.has(status) || (issuing && status === 'DRAFT')) return;
    throw new ConflictException(
      `A pay link can only be issued for an invoice in ${[...CommerceService.INTENT_PAYABLE_STATUSES].join(', ')}; this invoice is ${status}`,
    );
  }

  /**
   * A customer's anonymous "I will pay by <method>" from the public pay page.
   * V1-46: reached only through `recordPaymentIntentByToken` (POST
   * /commerce/public/invoice-link/:token/payment-intent); the bare-id route
   * POST /commerce/invoices/:invoiceId/payment-intent is retired (D-07).
   *
   * R0-22-PUBLIC-INTENT-HARDEN (CF-12): the caller holds only a bare invoice
   * id, so this writes nothing but one PENDING Payment row on the invoice's
   * own tenant. It no longer moves the invoice to PENDING: PENDING is not a
   * shareable status, so the customer's own pay link answered 404 after they
   * confirmed an offline payment, and anyone holding an id could hide another
   * tenant's SENT invoice. PENDING rows are ignored by computeBalance and post
   * nothing to the ledger; the operator records the money via recordPayment().
   *
   * - One PENDING intent per invoice and method. A repeat answers the same
   *   success; it writes nothing when it states the same amount, and otherwise
   *   updates that one row to what the latest intent states (capped at the
   *   balance as it is now), so neither an earlier anonymous writer nor a stale
   *   amount from before an operator part payment sticks. The lookup runs
   *   under the invoice row lock, so concurrent repeats serialize instead of
   *   racing, and the row id is random, so two intents in one millisecond no
   *   longer collide on the providerPaymentId unique index (the old
   *   manual_<id>_<Date.now()> key answered 500).
   * - Payable-state gate: see INTENT_PAYABLE_STATUSES; PAID, or nothing left to
   *   pay, answers 409.
   * - The amount, when given, must be a finite number of at least 0.01 once
   *   rounded to cents (400 otherwise); it is stored rounded and capped at the
   *   remaining balance. When absent (the pay page never sends one) it is
   *   stored as 0, as at the base: the customer declared no amount, and
   *   several readers (open payables, the overdue-invoice scan, the money
   *   health score) sum Payment.amount whatever its status, so a defaulted
   *   balance would read as money paid.
   */
  public static readonly OFFLINE_CLAIM_METHODS = ['bank_transfer', 'cash', 'check', 'other', 'google_pay'] as const;

  public static isOfflineClaimRow(row: { invoiceId: string; provider: string; providerPaymentId: string }): boolean {
    return (
      (CommerceService.OFFLINE_CLAIM_METHODS as readonly string[]).includes(row.provider) &&
      row.providerPaymentId.startsWith(`manual_${row.invoiceId}_intent_`)
    );
  }

  async recordPublicPaymentIntent(invoiceId: string, method: string, amount?: unknown) {
    if (!(CommerceService.OFFLINE_CLAIM_METHODS as readonly string[]).includes(method)) {
      throw new BadRequestException('Invalid offline payment method');
    }
    // Validated before the invoice is read, so a 400 says nothing about the id.
    let declared: number | undefined;
    if (amount !== undefined) {
      if (typeof amount !== 'number' || !Number.isFinite(amount)) {
        throw new BadRequestException('Payment amount must be a number');
      }
      if (amount <= 0) {
        throw new BadRequestException('Payment amount must be positive');
      }
      // Stored in cents, like every other money value; a sub-cent amount
      // (1e-9) would otherwise be stored as given and claim the method's slot.
      declared = roundMoney(amount);
      if (declared < 0.01) {
        throw new BadRequestException('Payment amount must be at least 0.01');
      }
    }

    const notFound = () => new NotFoundException('Invoice not found');
    const invoice = await this.prisma.client.invoice.findUnique({
      where: { id: invoiceId },
      select: { businessId: true, invoiceNumber: true, currency: true },
    });
    if (!invoice) throw notFound();

    type OpenedClaim = {
      claimId: string;
      amount: number;
      currency: string;
      invoiceTotal: number;
      contact: { firstName: string | null; lastName: string | null } | null;
      customerName: string | null;
    };

    const openedClaim = await this.prisma.client.$transaction(async (tx): Promise<OpenedClaim | null> => {
      const locked = await CommerceService.lockInvoiceForPayment(tx as unknown as Prisma.TransactionClient, invoiceId);
      if (!locked || locked.deletedAt || locked.businessId !== invoice.businessId) throw notFound();
      if (locked.status === 'PAID') throw new ConflictException('Invoice is already paid');
      if (!CommerceService.INTENT_PAYABLE_STATUSES.has(locked.status)) throw notFound();

      // Trial-N round 2 (recheck F1): what is still owed is read from the
      // invoice's own-tenant rows (M31, as reconcileIn and recordPayment read
      // them, RC-DEP-2): a row of another business is not money received or
      // returned, so it neither answers 'already paid' nor moves the cap.
      const current = await tx.invoice.findFirst({
        where: { id: invoiceId },
        select: {
          total: true,
          currency: true,
          contact: { select: { firstName: true, lastName: true } },
          payments: { where: { businessId: invoice.businessId }, select: { amount: true, status: true } },
        },
      });
      // A row the manual refund flipped to REFUNDED before V1-29 is read as
      // its payment plus its refund (balanceOfStoredRows, V1-29 review
      // CR-V29-4), so `remaining` no longer exceeds the total for it; an
      // intent still never asks for more than either.
      // W4-CREDIT-AWARE-READERS (CR-V44-1; D-13, D-75): and net of the
      // invoice's own APPLIED credit notes, read under the lock (a credited
      // invoice owes total - credited - net, as its reconcile accepts).
      const credited = await appliedCreditsOf(tx as unknown as Prisma.TransactionClient, {
        id: invoiceId,
        businessId: invoice.businessId,
        status: locked.status,
      });
      const balance = creditAwareBalance(
        balanceOfStoredRows(Number(current?.total ?? 0), current?.payments ?? [], current?.currency),
        credited,
      );
      const remaining = Math.min(balance.remaining, balance.total);
      if (remaining <= 0) throw new ConflictException('Invoice is already paid');

      // What this intent states: the declared amount capped at what is still
      // owed now, or 0 when none was declared (see the method comment).
      const intentAmount = declared === undefined ? 0 : Math.min(declared, remaining);

      // CLAIM-LOOP (V1-65, P76): one open invoice-level claim at a time.
      // Only emit `invoice.payment_claimed` when this call opens a new pending
      // claim on an invoice that had no active customer offline intent row.
      const activeClaimBefore = await tx.payment.findFirst({
        where: {
          invoiceId,
          businessId: invoice.businessId,
          status: 'PENDING',
          provider: { in: [...CommerceService.OFFLINE_CLAIM_METHODS] },
          providerPaymentId: { startsWith: `manual_${invoiceId}_intent_` },
        },
        select: { id: true },
      });

      const existing = await tx.payment.findFirst({
        where: { invoiceId, businessId: invoice.businessId, status: 'PENDING', method, provider: method },
        select: { id: true, amount: true },
        orderBy: { createdAt: 'desc' },
      });
      if (existing) {
        // The latest intent for a method is the one that stands: refresh the
        // row when it states a different amount; an identical repeat writes nothing.
        if (Number(existing.amount) !== intentAmount) {
          await tx.payment.update({ where: { id: existing.id }, data: { amount: intentAmount } });
        }
        return null;
      }

      // PENDING — customer-asserted intent, no money yet, so no FIN2 posting
      // until the operator records the actual receipt via recordPayment().
      const created = await tx.payment.create({
        data: {
          invoiceId,
          businessId: invoice.businessId,
          amount: intentAmount,
          currency: invoice.currency || 'TTD',
          status: 'PENDING',
          provider: method,
          providerPaymentId: `manual_${invoiceId}_intent_${randomBytes(16).toString('hex')}`,
          method,
          reference: `Intent: ${invoice.invoiceNumber}`,
          notes: `Customer indicated ${method} payment via public payment page`,
        },
        select: { id: true },
      });

      if (activeClaimBefore) {
        return null;
      }

      const customerName =
        [current?.contact?.firstName, current?.contact?.lastName].filter(Boolean).join(' ').trim() || null;
      return {
        claimId: created.id,
        amount: intentAmount > 0 ? intentAmount : remaining,
        currency: invoice.currency || current?.currency || 'TTD',
        invoiceTotal: Number(current?.total ?? 0),
        contact: current?.contact ?? null,
        customerName,
      };
    });

    // CLAIM-LOOP (V1-65, P76): emit after commit so a rolled-back intent never alerts the owner.
    if (openedClaim) {
      this.events.emit('invoice.payment_claimed', {
        businessId: invoice.businessId,
        invoiceId,
        claimId: openedClaim.claimId,
        method,
        amount: openedClaim.amount,
        currency: openedClaim.currency,
        reference: `Intent: ${invoice.invoiceNumber}`,
        customerName: openedClaim.customerName,
        invoice: {
          id: invoiceId,
          businessId: invoice.businessId,
          invoiceNumber: invoice.invoiceNumber,
          total: openedClaim.invoiceTotal,
          currency: openedClaim.currency,
          contact: openedClaim.contact,
        },
      });
    }

    return { success: true, method, invoiceNumber: invoice.invoiceNumber };
  }

  async listPaymentClaims(businessId: string) {
    if (!this._settlementLinksDelegate) this._settlementLinksDelegate = new CommerceSettlementLinksDelegate(this);
    return this._settlementLinksDelegate.listPaymentClaims(businessId);
  }

  async confirmPaymentClaim(claimId: string, businessId: string, actorId: string | null, input: { amount?: unknown; reference?: string; notes?: string } = {}) {
    if (!this._settlementLinksDelegate) this._settlementLinksDelegate = new CommerceSettlementLinksDelegate(this);
    return this._settlementLinksDelegate.confirmPaymentClaim(claimId, businessId, actorId, input);
  }

  /**
   * CLAIM-LOOP (V1-65, P76): dismiss ("Not yet") a pending customer payment
   * claim without touching the invoice status or writing any ledger rows.
   * Subsequent customer intents on the invoice will open a fresh claim.
   */
  async dismissPaymentClaim(claimId: string, businessId: string) {
    const claim = await this.prisma.client.payment.findFirst({
      where: { id: claimId, businessId },
      select: {
        id: true,
        invoiceId: true,
        businessId: true,
        status: true,
        provider: true,
        providerPaymentId: true,
      },
    });
    if (!claim || !CommerceService.isOfflineClaimRow(claim)) {
      throw new NotFoundException('Payment claim not found');
    }

    await this.prisma.client.$transaction(async (tx) => {
      const locked = await CommerceService.lockInvoiceForPayment(tx as unknown as Prisma.TransactionClient, claim.invoiceId);
      if (!locked || locked.businessId !== businessId || locked.deletedAt) {
        throw new NotFoundException('Invoice not found');
      }
      const fresh = await tx.payment.findFirst({
        where: { id: claimId, businessId },
        select: { status: true },
      });
      if (!fresh) throw new NotFoundException('Payment claim not found');
      if (fresh.status === 'CONFIRMED') {
        throw new ConflictException('This payment claim was already confirmed');
      }
      if (fresh.status === 'DISMISSED') {
        return;
      }
      await tx.payment.updateMany({
        where: {
          invoiceId: claim.invoiceId,
          businessId,
          status: 'PENDING',
          provider: { in: [...CommerceService.OFFLINE_CLAIM_METHODS] },
          providerPaymentId: { startsWith: `manual_${claim.invoiceId}_intent_` },
        },
        data: { status: 'DISMISSED' },
      });
    });

    return { dismissed: true, claimId: claim.id, invoiceId: claim.invoiceId };
  }
}
