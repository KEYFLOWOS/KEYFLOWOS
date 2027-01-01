import { ForbiddenException, NotFoundException, BadRequestException, ConflictException } from '@nestjs/common';
import { InvoiceCreatedPayload } from '../../../core/event-bus/events.types';
import { Service, Prisma, Payment } from '@keyflow/db';
import { CREDITED_STATUSES, InvoiceStatus, appliedCreditsOf, balanceOfStoredRows, creditAwareBalance, isCreditAwareShareableInvoiceStatus, ownTenantPayments, roundMoney } from '../invoice-workflow.service';
import { visibleVatNumber } from '../invoice-email.types';
import { computeDocumentAmounts, fromCents, lineAmount, sumMoney, toCents } from '../money';
import { assertDiscountAuthorizedByPolicy } from '../commerce-policy-authority';
import { assembleInvoiceTimelineEntries, assertCommerceInvoiceAmounts, validateCommerceTaxAndDiscount } from '../commerce-validation-and-timeline.helpers';
import { computeServiceDeposit as computeServiceDepositRule } from '../service-deposit';
import { D13_CURRENCIES, normalizeCurrency } from '../../finance/posting.service';
import { assertValidLineQuantity, STOCK_TRACKED_WHOLE_UNITS_MESSAGE } from '../dto/document-line-item.dto';
import { isStockTracked, ownStockRows } from '../../../core/inventory/inventory-mode';
import { allocateDocumentNumber, isDocumentNumberConflict, isSequenceNumber, retryDocumentNumber } from '../document-number';
import { PATCHABLE_INVOICE_STATUSES, type PatchableInvoiceStatus } from '../dto/update-invoice.dto';
import { LEVEL_RANK, defaultScopesForRole, rankOf } from '../../../core/authority/module-vocabulary';
import type { CommerceService } from '../commerce.service';
import { OPERATOR_INVOICE_INCLUDE, withLegacySubtotal, type CreateKind, type PrismaTx, type CreateClaim, createClaim, createActorMaterial, createLinesMaterial, createDateMaterial, CreateSlotTaken, createEventClaims, idempotencyKeyReused, idempotencyKeySpent, lineProductIds, serializePayment, serializeInvoiceItem, serializeInvoice } from './commerce-service.helpers';

export class CommerceInvoicesCrudDelegate {
  constructor(private readonly host: CommerceService) {}

  // R0-D3: invalid input is a 400, not a 500. A plain Error here reached the
  // global filter as INTERNAL_SERVER_ERROR on every invoice/quote create and
  // update route.
   validateTaxAndDiscount(taxRate?: number, discountValue?: number, discountType?: string) {
    validateCommerceTaxAndDiscount(taxRate, discountValue, discountType);
  }

  /**
   * R0-27 review (ST-27-3, ST-27-4 / R27-CR-1): the server-computed amounts of
   * an invoice must be storable and postable, checked before anything is
   * written.
   */
   assertInvoiceAmounts(amounts: {
    subtotal: number;
    total: number;
    discountType?: string | null;
    discountValue?: number | null;
  }) {
    assertCommerceInvoiceAmounts(amounts);
  }

  /**
   * V1-37-DM-CURRENCY (CF-38, P0-7; owner ruling D-13: one currency per
   * business, documents default to it; TTD and USD supported): the currency a
   * new or edited invoice or quote is written in.
   *
   *   - none named: the business currency (createInvoice, createQuote and
   *     createInvoiceForService wrote the literal 'TTD', so a USD business's
   *     invoices were TTD);
   *   - named: it wins, upper-cased ('ttd' was stored as given), when it is a
   *     D-13 currency or the business's own;
   *   - anything else (EUR on a TTD business) is refused with 400 before
   *     anything is written: the ledger door would refuse to post it
   *     (PostingService, resolvePostingCurrency), so it could never be issued
   *     on accrual or paid (IV-P04).
   */
   async documentCurrency(businessId: string, requested?: string | null): Promise<string> {
    const business = await this.host.prisma.client.business.findUnique({
      where: { id: businessId },
      select: { currency: true },
    });
    const home = normalizeCurrency(business?.currency) || 'TTD';
    const currency = normalizeCurrency(requested);
    if (!currency) return home;
    if (currency !== home && !D13_CURRENCIES.includes(currency)) {
      throw new BadRequestException(
        `Unsupported currency ${currency}: use the business currency ${home} or one of ${D13_CURRENCIES.join(', ')}`,
      );
    }
    return currency;
  }

  /**
   * P108 (V1-64 / DECIMALS-SERVER, D-166): validate every line's quantity
   * (positive finite number, up to 2 decimal places, <= MAX_LINE_QUANTITY),
   * verify every referenced productId belongs to `businessId` (404 otherwise),
   * and enforce whole units on stock-tracked products using the canonical
   * `isStockTracked(inventoryMode, ownStockCount > 0)` rule (ownStockRows).
   */
   async assertDocumentLineItems(
    items: ReadonlyArray<{ quantity: number; productId?: string | null }>,
    businessId: string,
    client: Prisma.TransactionClient = this.host.prisma.client as unknown as Prisma.TransactionClient,
    heldProductIds?: ReadonlySet<string>,
  ): Promise<void> {
    for (let i = 0; i < items.length; i++) {
      assertValidLineQuantity(items[i]?.quantity, `items.${i}.quantity`);
      const pid = items[i]?.productId;
      if (pid !== undefined && pid !== null && typeof pid !== 'string') {
        throw new BadRequestException('productId must be a string');
      }
    }
    const productIds = lineProductIds(items);
    if (productIds.length === 0) return;
    const products = await client.product.findMany({
      where: { id: { in: productIds }, businessId },
      select: {
        id: true,
        inventoryMode: true,
        _count: { select: { inventoryStocks: { where: ownStockRows(businessId) } } },
      },
    });
    if (products.length !== productIds.length) {
      // FU-QUOTE-EDIT-SAVE (B1): an id the live read did not find is refused,
      // unless the document already holds it (`heldProductIds`, quote edit
      // only). Those lines are held to the stored-line rule convert applies:
      // the tenant on the raw row, so the business's own product archived
      // since it was quoted passes and another tenant's still answers 404.
      const live = new Set(products.map((p) => p.id));
      const missing = new Set(productIds.filter((id) => !live.has(id)));
      for (const id of missing) {
        if (!heldProductIds?.has(id)) throw new NotFoundException('Product not found');
      }
      await this.host.assertStoredLineProductsInBusiness(
        items
          .filter((item) => typeof item.productId === 'string' && missing.has(item.productId))
          .map((item) => ({ productId: item.productId as string, quantity: item.quantity })),
        businessId,
      );
    }
    const trackedIds = new Set(
      products
        .filter((p) => isStockTracked(p.inventoryMode, p._count.inventoryStocks > 0))
        .map((p) => p.id),
    );
    for (const item of items) {
      if (item.productId && trackedIds.has(item.productId) && !Number.isInteger(item.quantity)) {
        throw new BadRequestException(STOCK_TRACKED_WHOLE_UNITS_MESSAGE);
      }
    }
  }

  /**
   * V1-45: take the create's slot, first thing inside its transaction. The
   * insert skips a duplicate (ON CONFLICT DO NOTHING) instead of failing: a
   * slot another create committed answers 0 rows at once, and one another
   * create holds uncommitted makes this insert wait on the unique index until
   * that create commits (0 rows) or rolls back (this create takes the slot).
   * 0 rows throws CreateSlotTaken, which rolls this create back.
   */
   async claimCreateSlot(tx: PrismaTx, businessId: string, claim: CreateClaim): Promise<void> {
    const { count } = await tx.idempotencyKey.createMany({
      data: [{ businessId, idempotencyKey: claim.slot, status: 'pending', requestHash: claim.requestHash }],
      skipDuplicates: true,
    });
    if (count !== 1) throw new CreateSlotTaken();
  }

  /** V1-45: record the created document on the slot, in the same transaction (no 'pending' row is ever committed). */
   async settleCreateSlot(
    tx: PrismaTx,
    businessId: string,
    claim: CreateClaim,
    response: { invoiceId: string } | { quoteId: string },
  ): Promise<void> {
    await tx.idempotencyKey.updateMany({
      where: { businessId, idempotencyKey: claim.slot, status: 'pending' },
      data: { status: 'completed', response },
    });
  }

  /**
   * V1-45: the document a used slot answers with, or null when the slot is
   * free. A different request under the key is a 409 (idempotency_key_reused);
   * a slot whose document was deleted since answers 409 too
   * (idempotency_key_spent), never a second document.
   *
   * W3-V1-45c-EVENT-REPLAY: the document it answers carries its slot's
   * business event claim (createEventClaim), on both doors that reach here: a
   * retry that finds the slot used, and a concurrent create that lost it
   * (takenCreateSlot).
   */
   async usedCreateSlot<D extends object>(
    businessId: string,
    kind: CreateKind,
    claim: CreateClaim,
    load: (id: string) => Promise<D | null>,
  ): Promise<D | null> {
    const row = await this.host.prisma.client.idempotencyKey.findUnique({
      where: { businessId_idempotencyKey: { businessId, idempotencyKey: claim.slot } },
    });
    if (!row) return null;
    if (row.requestHash !== claim.requestHash) throw idempotencyKeyReused(kind);
    const id = (row.response as Record<string, unknown> | null)?.[kind === 'invoice' ? 'invoiceId' : 'quoteId'];
    const document = typeof id === 'string' ? await load(id) : null;
    if (!document) throw idempotencyKeySpent(kind);
    return this.withCreateEventClaim(document, businessId, claim);
  }

  /**
   * W3-V1-45c-EVENT-REPLAY review CR-V45c-1 (D-15): bind the document a keyed
   * create answers to its slot's business event claim (createEventClaim). The
   * claim marks the slot's idempotency_keys row (`response.businessEvent`) in
   * one conditional UPDATE, so of every request answered with the document,
   * concurrent or later, exactly one wins it: a concurrent UPDATE waits on the
   * row lock and then finds the mark. A request that never reaches the audit
   * (it failed after the document committed) never claims, so its retry, or a
   * loser of its burst, still writes the event. The slot's invoiceId / quoteId
   * are kept; nothing else reads the mark.
   */
   withCreateEventClaim<D extends object>(document: D, businessId: string, claim: CreateClaim): D {
    createEventClaims.set(document, async () => {
      const won = await this.host.prisma.client.$executeRaw`
        UPDATE idempotency_keys
           SET response = COALESCE(response, '{}'::jsonb) || jsonb_build_object('businessEvent', true),
               updated_at = now()
         WHERE business_id = ${businessId}
           AND idempotency_key = ${claim.slot}
           AND status = 'completed'
           AND (response -> 'businessEvent') IS NULL`;
      return won === 1;
    });
    return document;
  }

  async createInvoiceForService(
    businessId: string,
    contactId: string,
    service: Service,
    options?: { kind?: 'FULL' | 'DEPOSIT'; amountOverride?: number; descriptionSuffix?: string },
  ) {
    const kind = options?.kind ?? 'FULL';
    // V1-22 (D-13): the one amount this invoice stores, in cents.
    const total = roundMoney(options?.amountOverride ?? Number(service.price));
    const description =
      kind === 'DEPOSIT'
        ? `Deposit — ${service.name}${options?.descriptionSuffix ?? ''}`
        : `${service.name}${options?.descriptionSuffix ?? ''}`;
    // V1-37 (CF-38, D-13): the business currency, not the literal 'TTD'.
    const currency = await this.documentCurrency(businessId);
    // V1-43 (D-15): the business's next number, in this create's own
    // transaction; a collision is retried with the following number. Booking
    // invoices (deposit, booking-time, completion) are all drawn up here.
    return retryDocumentNumber('invoice', () => this.host.prisma.client.$transaction(async (tx) => tx.invoice.create({
      data: {
        businessId,
        contactId,
        invoiceNumber: await allocateDocumentNumber(tx, businessId, 'invoice'),
        status: 'DRAFT',
        issueDate: new Date(),
        subtotal: total,
        total,
        currency,
        notes: kind === 'DEPOSIT' ? `Deposit for service "${service.name}"` : null,
        items: {
          create: [
            {
              description,
              quantity: 1,
              unitPrice: total,
              total,
            },
          ],
        },
      },
      include: { items: true, contact: true },
    }))).then(serializeInvoice);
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
    // V1-45 (M22): a retry with a used key is answered before anything else runs.
    const claim = createClaim('invoice', input.idempotencyKey, {
      contactId: input.contactId ?? null,
      items: createLinesMaterial(input.items),
      currency: input.currency ?? null,
      dueDate: createDateMaterial(input.dueDate),
      taxRate: input.taxRate ?? null,
      discountType: input.discountType ?? null,
      discountValue: input.discountValue ?? null,
      notes: input.notes ?? null,
      invoiceNumber: input.invoiceNumber ?? null,
      subtotal: input.subtotal ?? null,
      taxAmount: input.taxAmount ?? null,
      total: input.total ?? null,
      ...createActorMaterial(input.actorUserId),
    });
    const loadCreated = (id: string) =>
      this.host.prisma.client.invoice.findFirst({ where: { id, businessId: input.businessId }, include: { items: true, contact: true } }).then((r) => (r ? serializeInvoice(r) : null));
    const prior = claim ? await this.usedCreateSlot(input.businessId, 'invoice', claim, loadCreated) : null;
    if (prior) return prior;

    this.validateTaxAndDiscount(input.taxRate, input.discountValue, input.discountType);
    // P108 (V1-64 / DECIMALS-SERVER, D-166): validate quantities (<= 2 decimals),
    // verify referenced productIds belong to this tenant (404), and enforce
    // whole units for stock-tracked products (400) before any DB write.
    await this.assertDocumentLineItems(input.items, input.businessId);
    const taxRate = input.taxRate ?? 0;
    // V1-22-DM-MONEY-CENTS (M23, D-13): every amount is computed and stored in
    // integer cents. The float form stored items 0.1 + 0.2 at 12.5% tax as
    // subtotal 0.30000000000000004 and total 0.3375, and posted 0.3375.
    const calculated = computeDocumentAmounts({
      lines: input.items.map((item) => lineAmount(item.quantity, item.unitPrice)),
      taxRate,
      discountType: input.discountType,
      discountValue: input.discountValue,
    });
    const discountAmount = calculated.discountAmount;
    this.assertInvoiceAmounts({
      subtotal: calculated.subtotal,
      total: calculated.total,
      discountType: input.discountType,
      discountValue: input.discountValue,
    });
    // U03 (Engine E03): enforce server-authoritative discount policy ceiling.
    await assertDiscountAuthorizedByPolicy(this.host.prisma.client, {
      businessId: input.businessId,
      actorUserId: input.actorUserId,
      discountType: input.discountType,
      discountValue: input.discountValue,
      subtotal: calculated.subtotal,
      discountAmount,
    });
    // V1-37 (D-13): the business currency unless one is named; checked before any write.
    const currency = await this.documentCurrency(input.businessId, input.currency);
    // The internal callers' overrides (document intelligence) are stored in cents too.
    const subtotal = input.subtotal != null ? roundMoney(input.subtotal) : calculated.subtotal;
    const taxAmount = input.taxAmount != null ? roundMoney(input.taxAmount) : calculated.taxAmount;
    const total = input.total != null ? roundMoney(input.total) : calculated.total;
    const data: any = {
      businessId: input.businessId,
      status: 'DRAFT',
      issueDate: new Date(),
      dueDate: input.dueDate ? new Date(input.dueDate) : null,
      subtotal,
      taxRate,
      taxAmount,
      discountType: input.discountType ?? null,
      discountValue: input.discountValue ?? null,
      discountAmount,
      total,
      currency,
      notes: input.notes ?? null,
      items: {
        create: input.items.map((item, i) => ({
          description: item.description,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          total: item.total != null ? roundMoney(item.total) : calculated.lineTotals[i],
          productId: item.productId || null,
        })),
      },
    };
    // R0-27 (M19 / CF-37): the contact was bound with no tenant check, so bizA's
    // contactId under bizB's path created bizB's invoice linked to (and
    // echoing) bizA's contact. Every caller passes through here: the HTTP
    // route, invoice-from-time, KEY and the intake flows.
    // W3-D64-COMMERCE-CREATE (D-64, D-88): and one the acting member may open.
    if (input.contactId !== undefined) {
      const memberClause = await this.host.memberContactClause(input.businessId, input.actorUserId);
      data.contactId = await this.host.assertContactInBusiness(input.contactId, input.businessId, memberClause);
    }
    // V1-43 (D-15): a number the caller names (document intake) is kept as
    // given; otherwise the business's next number is drawn in this create's
    // own transaction, and a collision is retried with the following number.
    // Review CR43-1: a named number in the sequence's own form (a scanned
    // INV-0002) that the business already holds meets its own numbering, which
    // the base's INV-<timestamp> never did; that create takes the business's
    // next number instead of failing. A taken number of any other form still
    // fails as it did at the base.
    // V1-45: with a key, its slot is taken first in the same transaction, so
    // the invoice and its idempotency_keys row commit together; a create that
    // finds the slot taken writes nothing and answers the invoice that took it.
    const create = (invoiceNumber?: string) => this.host.prisma.client.$transaction(async (tx) => {
      if (claim) await this.claimCreateSlot(tx, input.businessId, claim);
      const created = await tx.invoice.create({
        data: { ...data, invoiceNumber: invoiceNumber ?? (await allocateDocumentNumber(tx, input.businessId, 'invoice')) },
        include: { items: true, contact: true },
      });
      if (claim) await this.settleCreateSlot(tx, input.businessId, claim, { invoiceId: created.id });
      return serializeInvoice(created);
    });
    const allocated = () => retryDocumentNumber('invoice', () => create());
    const named = input.invoiceNumber;
    let invoice: Awaited<ReturnType<typeof create>>;
    try {
      invoice = named == null
        ? await allocated()
        : await create(named).catch((err: unknown) => {
            if (isSequenceNumber(named, 'invoice') && isDocumentNumberConflict(err, 'invoice')) return allocated();
            throw err;
          });
    } catch (err) {
      if (claim && err instanceof CreateSlotTaken) return this.host.takenCreateSlot(input.businessId, 'invoice', claim, loadCreated);
      throw err;
    }
    // W3-V1-45c-EVENT-REPLAY review CR-V45c-1: the create that wrote it claims its one event too.
    if (claim) this.withCreateEventClaim(invoice, input.businessId, claim);
    this.host.events.emit('invoice.created', {
      invoice,
      businessId: input.businessId,
      source: 'manual',
      quoteId: null,
    } as unknown as InvoiceCreatedPayload);
    this.host.statsCache.invalidateCache(input.businessId);
    return invoice;
  }

  /**
   * @param filter.contactId SWEEP-P0-SCOPES (browser sweep BUG-030): only that contact's invoices,
   *   in this business (a contact's Money and Quotes & Invoices tabs); omitted: every invoice.
   */
  async listInvoices(businessId: string, page = 1, pageSize = 50, filter: { contactId?: string } = {}) {
    page = Math.max(page, 1);
    pageSize = Math.min(Math.max(pageSize, 1), 100);
    const where = { businessId, deletedAt: null, ...(filter.contactId ? { contactId: filter.contactId } : {}) };
    const [rows, total] = await Promise.all([
      this.host.prisma.client.invoice.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        // DEP-R3-OWN-ROW-READS (D-75): the list row's payments are the invoice's
        // own tenant's (the web reads its paid share from them, M31).
        include: { contact: true, quote: true, payments: { where: { businessId } }, items: true },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.host.prisma.client.invoice.count({ where }),
    ]);

    const creditedIds = rows
      .filter((r) => CREDITED_STATUSES.has(r.status as InvoiceStatus))
      .map((r) => r.id);
    const creditedByInvoice = new Map<string, number>();
    if (creditedIds.length > 0) {
      // FU-LIST-CREDIT-AWARE-REMAINING (D-75 / D-256): one batched own-tenant
      // APPLIED credit-note sum for credited rows on the page (no N+1).
      const groups = await this.host.prisma.client.creditNote.groupBy({
        by: ['invoiceId'],
        where: { businessId, invoiceId: { in: creditedIds }, status: 'APPLIED' },
        _sum: { amount: true },
      });
      for (const g of groups) {
        creditedByInvoice.set(
          g.invoiceId,
          fromCents(Math.max(0, toCents(Number(g._sum.amount ?? 0) || 0))),
        );
      }
    }

    const data = rows.map((row) => {
      const ownPayments = ownTenantPayments(row);
      const credited = creditedByInvoice.get(row.id) ?? 0;
      return {
        ...serializeInvoice(row),
        payments: ownPayments.map(serializePayment),
        ...(this.host.constructor as typeof CommerceService).computeInvoiceMoneySummary({ ...row, payments: ownPayments }, credited),
      };
    });

    return { data, total, page, pageSize, totalPages: Math.ceil(total / pageSize) };
  }

  /**
   * FOLLOW3-B6 (owner ruling D-66): only a DRAFT or a VOID invoice may be
   * deleted; an issued invoice is voided first (the void reverses its
   * recognition). The guard was PAID / PARTIALLY_PAID alone, and a delete
   * reverses nothing, while every reader (listInvoices, receivables, aging)
   * drops a deleted invoice: an ACCRUAL invoice of 100 sent and deleted left
   * AR 100 in the trial balance for an invoice nothing listed, and an OVERDUE
   * or FAILED invoice with 40 received left that cash (and AR 60, or CASH
   * income 40) against a deleted document. The refusal (409, nothing written,
   * no invoice.deleted) names the status and the remedy (invoiceDeleteRefusal).
   */
  async deleteInvoice(invoiceId: string, businessId: string) {
    const outcome = await this.softDeleteInvoiceRow(invoiceId, businessId, { liveOnly: false });
    if (outcome.kind === 'missing') {
      throw new NotFoundException('Invoice not found');
    }
    if (outcome.kind === 'refused') {
      // R0-D3: a state guard is a 409, not a 500.
      throw new ConflictException(outcome.reason);
    }
    this.host.events.emit('invoice.deleted', { businessId, invoiceId });
    this.host.statsCache.invalidateCache(businessId);
    return outcome.row;
  }

  /**
   * FOLLOW3-B6 (owner ruling D-66): the bulk and KEY delete deletes only what
   * the single DELETE deletes, row by row through the same locked check
   * (softDeleteInvoiceRow): a DRAFT or VOID invoice that holds no money
   * received and no issued recognition. It was one updateMany over
   * `status notIn [PAID, PARTIALLY_PAID]`, so a SENT invoice with its
   * receivable posted, or an OVERDUE one with money received, was soft-deleted
   * with both left in the books. Each refused row is listed in `skipped` with
   * its status and the single route's reason, as bulk quote delete lists its
   * own; ids of another business, unknown or already deleted are left out, as
   * before, and no invoice.deleted is emitted, as before.
   */
   async bulkDeleteInvoices(businessId: string, ids: string[]) {
    const candidates = await this.host.prisma.client.invoice.findMany({
      where: { id: { in: ids }, businessId, deletedAt: null },
      select: { id: true },
    });
    let updated = 0;
    const skipped: Array<{ id: string; invoiceStatus: string; reason: string }> = [];
    for (const row of candidates) {
      const outcome = await this.softDeleteInvoiceRow(row.id, businessId, { liveOnly: true });
      if (outcome.kind === 'deleted') updated++;
      else if (outcome.kind === 'refused') skipped.push({ id: row.id, invoiceStatus: outcome.status, reason: outcome.reason });
    }
    this.host.statsCache.invalidateCache(businessId);
    return { updated, action: 'delete' as const, skipped, skippedCount: skipped.length };
  }

  /**
   * FOLLOW3-B6 (D-66): the soft delete of one invoice, shared by the single
   * DELETE (deleteInvoice), the bulk / KEY delete (bulkUpdateInvoices) and the
   * AI undo of a DRAFT (undoInvoice, review SEC-B6-1). One
   * transaction that first takes the invoice row lock every money door takes
   * (lockInvoiceForPayment) and decides on the row and its payments as they
   * stand under it, so a payment, a Send or a void that commits meanwhile is
   * either seen or waits for the delete. `liveOnly` (bulk) leaves an invoice
   * already deleted alone; the single route re-stamps one, as before. Emits
   * nothing: the caller does, after the commit.
   */
   async softDeleteInvoiceRow(invoiceId: string, businessId: string, opts: { liveOnly: boolean }) {
    return this.host.prisma.client.$transaction(async (tx) => {
      const txClient = tx as unknown as Prisma.TransactionClient;
      const locked = await (this.host.constructor as typeof CommerceService).lockInvoiceForPayment(txClient, invoiceId);
      if (!locked || locked.businessId !== businessId) return { kind: 'missing' as const };
      const invoice = await tx.invoice.findFirst({
        where: { id: invoiceId, businessId, ...(opts.liveOnly ? { deletedAt: null } : {}) },
      });
      if (!invoice) return { kind: 'missing' as const };
      const reason = await (this.host.constructor as typeof CommerceService).invoiceDeleteRefusal(txClient, invoice);
      if (reason) return { kind: 'refused' as const, status: invoice.status, reason };
      const row = await tx.invoice.update({ where: { id: invoiceId }, data: { deletedAt: new Date() } });
      return { kind: 'deleted' as const, row: serializeInvoice(row) };
    });
  }

  /**
   * Undo an AI-created invoice. If it is still a draft, soft-delete it;
   * otherwise revert it to DRAFT so a human can review.
   *
   * V1-42-DM-LIFECYCLE-OWNER-CAS (CF-39): the status move goes through the
   * workflow, compare-and-set (InvoiceWorkflowService.returnToDraftOnUndo),
   * not a raw write. VOID is terminal: undoing it is a 409.
   *
   * V1-42 review (SEC-V42-1, CR-V42-3): the undo stays non-terminal. It does
   * not void an issued invoice: VOID cannot be undone, and the routes that
   * reach this (agent undo, plan-step undo) check no revenue scope and do not
   * bind the undo's tenant to the route's, and a status alone does not say
   * whether money is on the invoice (an OVERDUE or FAILED invoice may carry a
   * payment). The invoice's payments and its accrual recognition are left as
   * they are; re-issuing it posts nothing twice.
   *
   * FOLLOW3-B6 review SEC-B6-1 (D-66): the undo of a DRAFT is a delete, so it
   * takes the delete's locked check (softDeleteInvoiceRow). A DRAFT an earlier
   * undo returned from an issued status still holds its recognition or the
   * money received on it, and is refused 409 as the DELETE route refuses it;
   * it soft-deleted any DRAFT, leaving that AR, income and cash in the books.
   */
  async undoInvoice(invoiceId: string, businessId: string) {
    const invoice = await this.host.prisma.client.invoice.findFirst({
      where: { id: invoiceId, businessId },
      select: { id: true, status: true },
    });
    if (!invoice) {
      throw new NotFoundException('Invoice not found');
    }
    if (invoice.status === 'DRAFT') {
      const outcome = await this.softDeleteInvoiceRow(invoiceId, businessId, { liveOnly: false });
      if (outcome.kind === 'missing') throw new NotFoundException('Invoice not found');
      if (outcome.kind === 'refused') throw new ConflictException(outcome.reason);
      return { id: invoiceId, status: 'deleted' };
    }
    const reverted = await this.host.invoiceWorkflow.returnToDraftOnUndo(invoiceId);
    this.host.statsCache.invalidateCache(businessId);
    return { id: invoiceId, status: 'reverted_to_draft', invoice: reverted ? serializeInvoice(reverted) : reverted };
  }

  /**
   * DEP-R3-OWN-ROW-READS (D-75): the one read of OPERATOR_INVOICE_INCLUDE,
   * shared by `getInvoiceWithBusiness` and `getInvoiceForBusiness`. Its
   * payment rows are the invoice's own tenant's (ownTenantPayments, the
   * contract the reconcile and getBalance read by): Payment sits outside the
   * tenant extension and has no FK to Business (M31), so a row carrying
   * another businessId is not this invoice's money. Served, it showed a SENT
   * invoice nothing was received on as paid to the operator (paidAmount,
   * the Payment Summary the pages draw from the rows) and in every email
   * built from this read.
   *
   * Review SEC-OR-1 / CR-1: fails closed on an absent id. This is a findFirst,
   * and Prisma drops an `id: undefined` key, so a missing id would read the
   * first invoice in scope (any tenant's outside a request: the KEY
   * get_invoice command passes `parameters.invoiceId` unchecked) where the
   * findUnique it replaced threw. A non-string id (a filter object) is refused
   * the same way.
   */
   async readOperatorInvoice(invoiceId: string, scope: Prisma.InvoiceWhereInput = {}) {
    if (typeof invoiceId !== 'string' || invoiceId.length === 0) return null;
    const invoice = await this.host.prisma.client.invoice.findFirst({
      where: { ...scope, id: invoiceId },
      include: OPERATOR_INVOICE_INCLUDE,
    });
    if (!invoice) return null;
    return serializeInvoice({ ...invoice, payments: ownTenantPayments(invoice).map(serializePayment) });
  }

  async getInvoiceWithBusiness(invoiceId: string, requireShareable = false) {
    const invoice = await this.readOperatorInvoice(invoiceId);

    if (!invoice) return null;

    if (requireShareable) {
      // W4-CREDIT-AWARE-READERS (CR-V44-1, D-78): the credit-aware share gate.
      // Its share readers (the token view with getPaymentLinkBalance, and the
      // operator-viewer branch, which serves no amount due) net the APPLIED
      // credit notes, so a PARTIALLY_CREDITED invoice is shown; FULLY_CREDITED
      // is not (nothing is owed).
      if (!isCreditAwareShareableInvoiceStatus(invoice.status)) {
        return null;
      }
    }

    return withLegacySubtotal(invoice);
  }

  /**
   * R0-QI-01 — the operator app's invoice detail and edit pages read this
   * instead of the public bare-id route (`getInvoiceForViewer`). Same operator
   * shape as `getInvoiceWithBusiness`, bound to the tenant the guards
   * admitted: a cross-tenant id, an unknown id and a soft-deleted row all read
   * as absent, which the controller turns into one 404. No shareable gate —
   * the operator opens DRAFT and VOID. `paidAmount`/`remaining` are the same
   * payments-derived figures `listPayments` serves, so the pages' Payment
   * Summary needs no second call.
   */
  async getInvoiceForBusiness(invoiceId: string, businessId: string) {
    const invoice = await this.readOperatorInvoice(invoiceId, { businessId, deletedAt: null });
    if (!invoice) return null;
    // V1-22: summed and subtracted in cents (the float sum read 0.01 + 33.33 x 3 as 99.99999999999999).
    // CR-V22-1: remaining is 0 once the paid sum settles the stored total.
    // V1-29 (CF-17): computeBalance's net and remaining, so a refund row counts;
    // a row flipped before V1-29 is read as its payment plus its refund (CR-V29-4).
    // FU-INVOICE-REMAINING-CREDITS (P65): net own-tenant APPLIED credit notes
    // (same credit-aware contract as getInvoicePublicView / payment reconcile)
    // and clamp VOID & FULLY_CREDITED remaining to 0.
    const credited = await appliedCreditsOf(this.host.prisma.client as unknown as Prisma.TransactionClient, invoice);
    const summary = (this.host.constructor as typeof CommerceService).computeInvoiceMoneySummary(invoice, credited);
    return {
      ...withLegacySubtotal(invoice),
      ...summary,
    };
  }

  /**
   * KF-REVENUE-AUTH-PROJECTION-001 review (RCR-01) — `GET /commerce/invoices/:id`
   * serves the operator, and only the operator. The operator app's invoice
   * pages loaded this route with the operator's bearer token and read what a
   * public projection withholds: the payment rows behind the Payment Summary,
   * the customer's email for the reminder composer, and `contactId` for the
   * edit form.
   *
   * The viewer gets the full operator shape only when they could pass the
   * tenant routes for this invoice's business: SUPER_ADMIN, or a member whose
   * revenue scope is at least `read` — the answer ModuleScopeGuard gives,
   * evaluated here because this route carries neither guard
   * (`isBareIdAccessOpen`). A membership carrying `revenue: none` is anonymous
   * for revenue purposes (RA-G7-04), and so is a member of another tenant.
   *
   * The shareable gate is unchanged: the route answers null for DRAFT/VOID to
   * everyone.
   *
   * D-379 (V1-AR-ACCESS-2a; clarifies D-374, D-07: token links only): an
   * anonymous or non-member caller gets null, so the same 404 as an unknown
   * id, whether or not the invoice has a live payment link. The id alone
   * opens nothing; the customer reads the invoice through the link's token
   * (`getPayPageByToken`, which serves the public projection).
   */
  async getInvoiceForViewer(invoiceId: string, viewer?: { id?: string; role?: string } | null) {
    if (!(await this.host.isBareIdAccessOpen(invoiceId, viewer))) return null;
    return this.host.getInvoiceWithBusiness(invoiceId, true);
  }

  /**
   * D-379 (V1-AR-ACCESS-2a; clarifies D-374, AR-04) — the gate every bare-id
   * invoice route without a tenant guard passes: the id-based read
   * (GET /commerce/invoices/:id), the status poll and gateway list of
   * payments.controller.ts, and the generic checkout's invoice payables.
   *
   * An invoice id alone never opens or pays an invoice for an anonymous or
   * non-member caller, whether or not the invoice has a live payment link:
   * only the link's token does, on the token routes
   * (public/invoice-link/:token/...). So this is open only to a viewer who
   * could pass the tenant routes for the invoice's business
   * (`viewerMayReadRevenueOf`), and closed (false) for everyone else, an
   * unknown invoice included for a non-SUPER_ADMIN. A server flow that needs
   * a customer page for an invoice mints its link the normal way
   * (createPaymentLink / publicInvoiceUrl).
   */
  async isBareIdAccessOpen(invoiceId: string, viewer?: { id?: string; role?: string } | null): Promise<boolean> {
    return (await this.host.bareIdInvoiceRevenueLevel(invoiceId, viewer)) !== null;
  }

  /**
   * D-382 (CHECKOUT-BY-ID-HARDENING / FU-L-017): returns the viewer's effective
   * revenue level for `invoiceId` when the invoice exists, is not soft-deleted,
   * and the caller has at least `revenue:read`; otherwise returns `null`.
   *
   * Returning `null` for anonymous, non-member, and `revenue:none` callers keeps
   * D-379's unknown-id answer (zero existence oracle), while returning `'read'`
   * lets checkout-by-id refuse read-only members with HTTP 403.
   */
  async bareIdInvoiceRevenueLevel(
    invoiceId: string,
    viewer?: { id?: string; role?: string } | null,
  ): Promise<string | null> {
    if (!viewer?.id) return null;
    if (typeof invoiceId !== 'string' || invoiceId.length === 0) return null;
    const invoice = await this.host.prisma.client.invoice.findUnique({
      where: { id: invoiceId },
      select: { businessId: true, deletedAt: true },
    });
    if (!invoice || invoice.deletedAt != null) return null;
    const level = await this.host.viewerRevenueLevelOf(invoice.businessId, viewer);
    return rankOf(level) >= LEVEL_RANK.read ? level : null;
  }

  /**
   * Mirrors ModuleScopeGuard's legacy answer for `revenue` — an explicit scope
   * map, else the role defaults, SUPER_ADMIN unconditionally ('admin') — for
   * routes that cannot carry the guard. Returns 'none' for anonymous or
   * non-member callers.
   */
  async viewerRevenueLevelOf(
    businessId: string,
    viewer?: { id?: string; role?: string } | null,
  ): Promise<string> {
    if (!viewer?.id) return 'none';
    if (viewer.role === 'SUPER_ADMIN') return 'admin';
    const membership = await this.host.prisma.client.membership.findUnique({
      where: { userId_businessId: { userId: viewer.id, businessId } },
    });
    if (!membership) return 'none';
    const scopes: Record<string, string> =
      membership.permissionScopes && typeof membership.permissionScopes === 'object'
        ? (membership.permissionScopes as Record<string, string>)
        : defaultScopesForRole(membership.role);
    return scopes.revenue || 'none';
  }

  /**
   * Mirrors ModuleScopeGuard's legacy answer for `revenue >= read` — an
   * explicit scope map, else the role defaults, SUPER_ADMIN unconditionally —
   * for the routes that cannot carry the guard. It is not a new authority
   * model: it is the guard's rule, restated once, for the operator reader.
   * Keyed by the business so a payable that reaches its invoice through
   * another row (the generic checkout's event ticket) asks the same question.
   */
  async viewerMayReadRevenueOf(businessId: string, viewer?: { id?: string; role?: string } | null): Promise<boolean> {
    return rankOf(await this.host.viewerRevenueLevelOf(businessId, viewer)) >= LEVEL_RANK.read;
  }

  /**
   * FOLLOW3-A1-D46-COMMERCE-WRITES review (SEC-A1-1): the authority check of a
   * human actor on the bare-id writes (markInvoicePaid,
   * markInvoicePaymentFailed, updateInvoiceStatus, updateQuoteStatus). Their
   * routes carry no :businessId and ModuleScopeGuard admits SUPER_ADMIN without
   * a scope, so this is that role's only barrier there and on ai-execute. It
   * used to require only that a Membership exist, so a SUPER_ADMIN member whose
   * revenue level was read or none marked invoices paid, voided them and moved
   * quote status, where every guarded twin refused it (FOLLOW3-A2: a membership
   * alone is not enough). It is now ModuleScopeGuard's legacy rule, restated as
   * payment-evidence.service.ts and CommerceController do: the Membership in
   * `businessId` (the document's own) whose scope map, or without one the role
   * defaults, holds revenue:write. No membership keeps its answer ('Not
   * authorized to update this invoice' / '... quote'); one below write gets the
   * guard's message. Every other human caller already passed the guard's
   * revenue:write check on the same business, so its outcome is unchanged.
   * The lookup stays findFirst on (businessId, userId), as before.
   */
   async assertActorMayWriteRevenue(businessId: string, actorId: string, subject: 'invoice' | 'quote'): Promise<void> {
    const membership = await this.host.prisma.client.membership.findFirst({
      where: { businessId, userId: actorId },
    });
    if (!membership) {
      throw new ForbiddenException(`Not authorized to update this ${subject}`);
    }
    const scopes: Record<string, string> =
      membership.permissionScopes && typeof membership.permissionScopes === 'object'
        ? (membership.permissionScopes as Record<string, string>)
        : defaultScopesForRole(membership.role);
    const level = scopes.revenue || 'none';
    if (rankOf(level) < LEVEL_RANK.write) {
      throw new ForbiddenException(`Insufficient permissions: revenue requires write access (you have ${level})`);
    }
  }

  /**
   * KF-REVENUE-AUTH-PROJECTION-001 (G5) — the public, unauthenticated view of
   * an invoice for the id-based pay page (`GET /commerce/invoices/:id`).
   *
   * `getInvoiceWithBusiness` above is the full operator shape: every payment
   * row (reference, notes, evidence URL, who recorded it), the customer's
   * email and the business's document templates. Five server-side callers
   * depend on that shape (the email paths, the receipt listener, the token
   * route, the KEY adapter) and it is unchanged. The public route used to
   * return it to anyone holding an invoice id; it now returns this projection,
   * which is the shape the token route already hand-builds as its public-safe
   * contract, plus the fields the pay page (pay/[invoiceId]/page.tsx) reads
   * beyond that shape: the invoice's own arithmetic (subtotal, tax, discount —
   * printed on the invoice), the tenant key for its presence tracker,
   * `paid`/`remaining` from the canonical balance so the page can show
   * progress without seeing a single row, and the business's public profile.
   *
   * The business block is the profile the storefront and presence routes
   * already serve to anyone (site.service.ts, presence.service.ts): name,
   * logo, colours, contact details, address and social handles — the pay page
   * renders all of them (header gradient, address under the name, the cash
   * block, the footer links). Withholding them bought no confidentiality and
   * blanked those sections for every customer (review RCR-02). What stays
   * private is what no public route serves: the document template choices,
   * `metaData` (bank details), the customer's email and the payment rows.
   *
   * Same shareable-status gate as the token route; null otherwise, which the
   * controller turns into the same 404 as an unknown id.
   *
   * V1-46: the bare-id pay page is retired (D-07); the customer pay page at
   * /pay/link/[token] reads this same projection, less the invoice id,
   * through `getPayPageByToken`. D-379: that token read is its only route;
   * the bare-id route serves the operator shape to an operator and nothing to
   * anyone else (getInvoiceForViewer), and widgets/pay/[invoiceId] no longer
   * reads it (retired).
   */
  async getInvoicePublicView(invoiceId: string) {
    const invoice = await this.host.prisma.client.invoice.findUnique({
      where: { id: invoiceId },
      select: {
        id: true,
        businessId: true,
        invoiceNumber: true,
        status: true,
        subtotal: true,
        taxRate: true,
        taxAmount: true,
        discountType: true,
        discountValue: true,
        discountAmount: true,
        total: true,
        currency: true,
        issueDate: true,
        dueDate: true,
        notes: true,
        items: { select: { id: true, description: true, quantity: true, unitPrice: true, total: true } },
        payments: { select: { amount: true, status: true, businessId: true } },
        contact: { select: { firstName: true, lastName: true } },
        business: {
          select: {
            name: true,
            logoUrl: true,
            primaryColor: true,
            secondaryColor: true,
            email: true,
            phone: true,
            address: true,
            city: true,
            country: true,
            website: true,
            facebook: true,
            instagram: true,
            twitter: true,
            whatsapp: true,
            vatNumber: true,
          },
        },
      },
    });
    if (!invoice) return null;

    // W4-CREDIT-AWARE-READERS (CR-V44-1, D-78): PARTIALLY_CREDITED is shown,
    // with `remaining` net of its APPLIED credit notes (below).
    if (!isCreditAwareShareableInvoiceStatus(invoice.status)) return null;

    // DEP-R3-OWN-ROW-READS (D-75): paid/remaining from the invoice's own-tenant
    // rows, as the intent this page posts decides from them (trial-N round 2
    // F1): a row of another business (M31) showed the customer nothing due on
    // an invoice the business has received nothing on (RC2-DEP-1).
    // W4-CREDIT-AWARE-READERS (CR-V44-1; D-13, D-75): `remaining` is also net
    // of the invoice's own APPLIED credit notes (appliedCreditsOf, as the
    // payment reconcile and the intent read them), so a part-credited invoice
    // shows what it still owes, not the credited part again. `paid` is the
    // money received, unchanged.
    const credited = await appliedCreditsOf(this.host.prisma.client as unknown as Prisma.TransactionClient, invoice);
    const balance = creditAwareBalance(
      balanceOfStoredRows(Number(invoice.total), ownTenantPayments(invoice), invoice.currency),
      credited,
    );
    // Same legacy-row fallback as getInvoiceWithBusiness: older invoices stored
    // subtotal 0 with priced items.
    const subtotal =
      (!Number(invoice.subtotal) || Number(invoice.subtotal) === 0) && invoice.items.length > 0
        ? invoice.items.reduce((sum, item) => sum + Number(item.total ?? 0), 0)
        : Number(invoice.subtotal);
    const taxAmount =
      (!Number(invoice.subtotal) || Number(invoice.subtotal) === 0) && invoice.items.length > 0
        ? (invoice.taxAmount != null ? Number(invoice.taxAmount) : (invoice.taxRate ? subtotal * (invoice.taxRate / 100) : 0))
        : (invoice.taxAmount != null ? Number(invoice.taxAmount) : null);
    const vat = visibleVatNumber(invoice.business?.vatNumber, taxAmount);

    return {
      id: invoice.id,
      // The tenant key is already public-facing (public product and gateway
      // routes are keyed by it); the pay page's presence tracker reads it.
      businessId: invoice.businessId,
      invoiceNumber: invoice.invoiceNumber,
      status: invoice.status,
      total: Number(invoice.total),
      currency: invoice.currency,
      issueDate: invoice.issueDate,
      dueDate: invoice.dueDate,
      notes: invoice.notes,
      subtotal,
      taxRate: invoice.taxRate,
      taxAmount,
      discountType: invoice.discountType,
      discountValue: invoice.discountValue != null ? Number(invoice.discountValue) : null,
      discountAmount: invoice.discountAmount != null ? Number(invoice.discountAmount) : null,
      items: invoice.items.map(serializeInvoiceItem),
      contact: invoice.contact ? { firstName: invoice.contact.firstName, lastName: invoice.contact.lastName } : null,
      business: invoice.business
        ? {
            name: invoice.business.name,
            logoUrl: invoice.business.logoUrl,
            primaryColor: invoice.business.primaryColor,
            secondaryColor: invoice.business.secondaryColor,
            email: invoice.business.email,
            phone: invoice.business.phone,
            address: invoice.business.address,
            city: invoice.business.city,
            country: invoice.business.country,
            website: invoice.business.website,
            facebook: invoice.business.facebook,
            instagram: invoice.business.instagram,
            twitter: invoice.business.twitter,
            whatsapp: invoice.business.whatsapp,
            ...(vat ? { vatNumber: vat } : {}),
          }
        : null,
      // FOLLOW3-A4-PUBLIC-PAID-NET (CR-29b-1): the net received, max(0, net),
      // the figure the public receipt states. It was the gross `paid`, so a
      // refunded payment still read as paid on the customer's pay page.
      paid: Math.max(0, balance.net),
      remaining: balance.remaining,
    };
  }

  // ========== UPDATE INVOICE ==========

  /**
   * @param actorId Who makes a status change (R0-CMF1-INVOICE-PATCH-ACTOR, R0-11
   *   review ST-R011-1). It is recorded as Payment.recordedBy, the posting's
   *   createdById and the timeline actor, and checked by markInvoicePaid /
   *   updateInvoiceStatus exactly as on their own routes (a human needs a
   *   Membership; KEY needs the tenant, which `input.businessId` is). The HTTP
   *   PATCH passes the authenticated user; KEY's flow tool executor
   *   (`commerce_update_invoice` in ai/flow-orchestrator.service.ts) passes
   *   KEY_SYSTEM_ACTOR_ID. It used to be hard-coded to KEY_SYSTEM_ACTOR_ID for
   *   every caller, so a person's PATCH {status:'PAID'} was recorded as KEY's
   *   payment.
   *   W7-INVOICE-ACTOR-RULES (R0-CMF1 review SEC-CMF1-3, owner ruling D-88):
   *   an omitted actor then still meant KEY. Every caller now names one (the
   *   HTTP PATCH its member, KEY's tool KEY_SYSTEM_ACTOR_ID), and a status
   *   change with none (omitted, null or empty) is refused 403 before anything
   *   is read or written. An edit that changes no status records no actor and
   *   still needs none (D-88: a call naming no member keeps the OWNER's view
   *   of a new contactId).
   * @param options.initiatedBy W7-INVOICE-ACTOR-RULES review (SEC-W7IAR-2,
   *   D-88, D-90): the member KEY's tool ran for (D-88 hands the tool that
   *   member, `input.actorUserId`). KEY stays the actor and recorder (PA-16i);
   *   the member is kept beside it as data.initiatedBy on the payment's FINANCE
   *   row and the invoice.* entries, as KEY's process_payment keeps it
   *   (PA-19c). Audit data, never authority: KEY's authority on this path is
   *   still the tenant, and the member's revenue scope is not checked here
   *   (that needs an owner ruling). Ignored unless the actor is KEY. An option,
   *   never part of `input`, so a request body can not name it.
   */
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
    // R0-CMF1 review SEC-CMF1-1: the DTO's @IsIn does not protect this path.
    // KEY's commerce_update_invoice calls this with the model's raw
    // args.status, so a SENT invoice was moved to PARTIALLY_PAID, PENDING or
    // FAILED with no payment behind it (the transition committed, then the
    // timeline refused the event type and the tool reported a failure). Every
    // caller is held to the HTTP contract, with its message, before anything
    // is read or written.
    if (
      input.status !== undefined &&
      input.status !== null &&
      !(PATCHABLE_INVOICE_STATUSES as readonly unknown[]).includes(input.status)
    ) {
      throw new BadRequestException(`status must be one of the following values: ${PATCHABLE_INVOICE_STATUSES.join(', ')}`);
    }
    // W7-INVOICE-ACTOR-RULES (SEC-CMF1-3, D-88): a status change names who
    // makes it. With no actor it is refused here, before anything is read or
    // written, as an empty actor already was; it is never recorded as KEY.
    const statusActor = input.status !== undefined && input.status !== null ? actorId : undefined;
    if (input.status !== undefined && input.status !== null && !statusActor) {
      throw new ForbiddenException('Not authorized to update this invoice');
    }
    const invoice = await this.host.prisma.client.invoice.findFirst({
      where: { id: input.invoiceId, businessId: input.businessId },
    });
    if (!invoice) {
      throw new NotFoundException('Invoice not found');
    }
    this.validateTaxAndDiscount(input.taxRate, input.discountValue ?? undefined, input.discountType ?? undefined);
    if (invoice.status === 'PAID' || invoice.status === 'PARTIALLY_PAID') {
      // R0-D3: a state guard is a 409, not a 500.
      throw new ConflictException('Cannot edit a paid or partially paid invoice');
    }

    if (input.status && input.status !== invoice.status) {
      // input.businessId was in scope the whole time and was never passed.
      //
      // Both callees validate the actor, and 'key_ai' resolves to no Membership
      // — so every status change through updateInvoice threw "Not authorized",
      // which means commerce_update_invoice failed on 100% of status changes
      // from the day it shipped. It is also the tenant proof the system actor
      // now requires: KEY's authority is the scope its caller established, and
      // this caller had established it and thrown it away.
      //
      // R0-CMF1: the actor is the caller's, never assumed (see @param actorId).
      // W7-INVOICE-ACTOR-RULES (D-88): an omitted one no longer means KEY; a
      // missing actor was refused above, before the read.
      const actor = statusActor;
      if (!actor) {
        throw new ForbiddenException('Not authorized to update this invoice');
      }
      // W7-INVOICE-ACTOR-RULES review (SEC-W7IAR-2, D-90): the member KEY acted
      // for, beside KEY only; a caller naming none makes the same call as before.
      const initiatedBy = (this.host.constructor as typeof CommerceService).keyInitiatedBy(actor, options.initiatedBy);
      if (input.status === 'PAID') {
        return initiatedBy
          ? this.host.invokeMarkInvoicePaidFor(input.invoiceId, actor, input.businessId, { initiatedBy })
          : this.host.markInvoicePaid(input.invoiceId, actor, input.businessId);
      }
      return this.host.updateInvoiceStatus({
        invoiceId: input.invoiceId,
        status: input.status as 'SENT' | 'OVERDUE' | 'VOID',
        actorId: actor,
        businessId: input.businessId,
        dueDate: input.dueDate,
        ...(initiatedBy ? { initiatedBy } : {}),
      });
    }

    // R0-D3 review (ST-D3-1): the id is bound to the row and the row is
    // returned with `include: { contact: true }`, so an id from another
    // tenant both bound a foreign reference and disclosed that tenant's
    // contact (email, phone, notes, every field). Resolve it inside the
    // caller's tenant first; a foreign, deleted or unknown id answers like
    // a missing one, and nothing is written.
    // W3-D64-COMMERCE-CREATE (D-64; review CR-D6-1 restored): a new contact
    // must be one the editing member may open. The stored one is not
    // re-judged (review CR-D6-2, as updateQuote): the web edit flows send it
    // back, and the same PATCH without contactId is allowed.
    const memberClause =
      typeof input.contactId !== 'string' || input.contactId === invoice.contactId
        ? undefined
        : await this.host.memberContactClause(input.businessId, input.actorUserId ?? actorId);
    const contactId =
      input.contactId !== undefined ? await this.host.assertContactInBusiness(input.contactId, input.businessId, memberClause) : undefined;
    // V1-37 (D-13): a named currency is held to the create rule, upper-cased.
    const currency = input.currency !== undefined ? await this.documentCurrency(input.businessId, input.currency) : undefined;

    // FOLLOW3-B2 review (SEC-B2-2, B2-CR-2): the edit is one transaction that
    // first takes the invoice row lock every money door takes (SELECT ... FOR
    // NO KEY UPDATE, lockInvoiceForPayment) and re-reads the invoice under it,
    // and every guard below decides on that row, not on the read above. The
    // edit used to decide "DRAFT" on that earlier read, then delete the lines
    // and write the new lines and total by id alone, so a Send that committed
    // in between (a double submit, a second member, KEY sending while a person
    // edits) left a SENT invoice whose total was not the receivable the Send
    // had posted. Now a Send's status write (InvoiceWorkflowService.transition)
    // waits for the edit to commit and posts the edited total, and an edit
    // that waited for a Send reads SENT and is held to D-60 below.
    const { result, previousDueDate } = await this.host.prisma.client.$transaction(async (tx) => {
      const txClient = tx as unknown as Prisma.TransactionClient;
      const locked = await (this.host.constructor as typeof CommerceService).lockInvoiceForPayment(txClient, input.invoiceId);
      if (!locked || locked.businessId !== input.businessId) {
        throw new NotFoundException('Invoice not found');
      }
      const current = await tx.invoice.findFirst({ where: { id: input.invoiceId, businessId: input.businessId } });
      if (!current) {
        throw new NotFoundException('Invoice not found');
      }
      if (current.status === 'PAID' || current.status === 'PARTIALLY_PAID') {
        throw new ConflictException('Cannot edit a paid or partially paid invoice');
      }
      // FOLLOW3-B2 review (SEC-B2-1, B2-CR-1): an invoice is issued when it
      // has left DRAFT, or when it is a DRAFT whose issued total the ledger or
      // a credit note still holds (holdsIssuedMoney): the AI undo returns an
      // issued invoice to DRAFT and leaves its recognition in place. That is
      // read only when the edit names the currency or the amounts.
      const touchesMoney =
        currency !== undefined ||
        input.items !== undefined ||
        input.taxRate !== undefined ||
        input.discountType !== undefined ||
        input.discountValue !== undefined;
      const issued =
        current.status !== 'DRAFT' || (touchesMoney && (await (this.host.constructor as typeof CommerceService).holdsIssuedMoney(txClient, current)));
      const issuedAs = current.status === 'DRAFT' ? 'an issued invoice returned to DRAFT' : `a ${current.status} invoice`;

      const updateData: any = {};
      if (contactId !== undefined) updateData.contactId = contactId;
      if (currency !== undefined) {
        // V1-37 review (ST-V37-1): the currency is fixed once the invoice is
        // issued. Issuing posts accounts receivable in the invoice's currency
        // (accrual), and that posting is idempotent on its key, so a SENT USD
        // invoice switched to TTD took its payment in TTD while the USD
        // receivable stayed open for ever. Restating the stored currency is
        // not a change (an edit form sends the whole document) and stays
        // allowed.
        if (currency !== normalizeCurrency(current.currency) && issued) {
          throw new ConflictException(`Cannot change the currency of ${issuedAs}: the currency is fixed once the invoice is issued`);
        }
        // W3-A10b (review SEC-A10-1, D-59 as built per D-91): nor may a DRAFT
        // switch away from the other half of a booking's deposit/final pair.
        if (currency !== normalizeCurrency(current.currency)) {
          await (this.host.constructor as typeof CommerceService).assertDepositPairKeepsCurrency(tx, current, currency);
        }
        updateData.currency = currency;
      }
      if (input.dueDate !== undefined) {
        updateData.dueDate = input.dueDate ? new Date(input.dueDate) : null;
      }
      if (input.notes !== undefined) updateData.notes = input.notes;

      // FOLLOW3-B2 (owner ruling D-60): once the invoice is issued its lines,
      // tax and discount are fixed, as its currency is (ST-V37-1 above).
      // Issuing posted its receivable (accrual) at the stored total,
      // idempotently, and the payment reconcile settles against that total: an
      // edit rewrote the lines and total of a SENT, OVERDUE, FAILED, PENDING or
      // VOID invoice and neither re-posted nor reconciled, so an ACCRUAL
      // receivable of 100 edited to 80 and paid stayed at 20, and a CASH
      // invoice paid 60 and edited to 50 stayed OVERDUE. A change is refused
      // (409) before anything is written; a correction is a void-and-reissue
      // or a credit note (D-28). Restating the stored lines and terms (an edit
      // form sends the whole document) is not a change: it passes, and neither
      // branch below runs, so the stored lines (their productIds included,
      // which the web form omits) and every amount are left exactly as they
      // are.
      if (issued) await this.assertIssuedInvoiceAmountsRestated(txClient, current, issuedAs, input);

      if (input.items && !issued) {
        // R0-D3 review (ST-D3-2) & P108 (D-166): validate line quantities
        // (<= 2 decimals), resolve every referenced productId inside the
        // caller's tenant (404), and enforce whole units on stock-tracked
        // products (400) before the existing items are deleted below.
        await this.assertDocumentLineItems(input.items, input.businessId, txClient);
        const taxRate = input.taxRate ?? current.taxRate ?? 0;
        const discountType = input.discountType !== undefined ? input.discountType : current.discountType;
        const discountValue = input.discountValue !== undefined ? input.discountValue : (current.discountValue != null ? Number(current.discountValue) : null);
        // V1-22 (D-13): in integer cents, the same rules as create.
        const amounts = computeDocumentAmounts({
          lines: input.items.map((item) => lineAmount(item.quantity, item.unitPrice)),
          taxRate,
          discountType,
          discountValue,
        });
        const { subtotal, taxAmount, discountAmount, total } = amounts;
        // R0-27 review (ST-27-3): the same amount rules as create, checked before
        // the existing items are deleted, so a refused edit writes nothing.
        this.assertInvoiceAmounts({ subtotal, total, discountType, discountValue });
        if (input.discountType !== undefined || input.discountValue !== undefined) {
          // U03 (Engine E03): enforce server-authoritative discount policy ceiling.
          await assertDiscountAuthorizedByPolicy(txClient, {
            businessId: input.businessId,
            actorUserId: input.actorUserId ?? options.initiatedBy ?? actorId,
            discountType,
            discountValue,
            subtotal,
            discountAmount,
          });
        }
        // W3-D89-OVERPAID-EDIT (D-89): nor below the money it holds.
        await (this.host.constructor as typeof CommerceService).assertTotalCoversHeldMoney(txClient, current, total);
        await tx.invoiceItem.deleteMany({ where: { invoiceId: input.invoiceId } });

        updateData.subtotal = subtotal;
        updateData.taxRate = taxRate;
        updateData.taxAmount = taxAmount;
        updateData.discountType = discountType;
        updateData.discountValue = discountValue;
        updateData.discountAmount = discountAmount;
        updateData.total = total;
        updateData.items = {
          create: input.items.map((item, i) => ({
            description: item.description,
            quantity: item.quantity,
            unitPrice: item.unitPrice,
            total: amounts.lineTotals[i],
            productId: item.productId || null,
          })),
        };
      } else if (!issued && (input.taxRate !== undefined || input.discountType !== undefined || input.discountValue !== undefined)) {
        const taxRate = input.taxRate ?? current.taxRate ?? 0;
        const discountType = input.discountType !== undefined ? input.discountType : current.discountType;
        const discountValue = input.discountValue !== undefined ? input.discountValue : (current.discountValue != null ? Number(current.discountValue) : null);
        // V1-22 (D-13): recomputed in cents from the stored subtotal (a legacy
        // row may hold the raw float sum; it is rewritten in cents with the rest).
        const { subtotal, taxAmount, discountAmount, total } = computeDocumentAmounts({
          lines: [Number(current.subtotal)],
          taxRate,
          discountType,
          discountValue,
        });
        // R0-27 review (ST-27-3): a FIXED discount above the stored subtotal is refused.
        this.assertInvoiceAmounts({ subtotal, total, discountType, discountValue });
        if (input.discountType !== undefined || input.discountValue !== undefined) {
          // U03 (Engine E03): enforce server-authoritative discount policy ceiling.
          await assertDiscountAuthorizedByPolicy(txClient, {
            businessId: input.businessId,
            actorUserId: input.actorUserId ?? options.initiatedBy ?? actorId,
            discountType,
            discountValue,
            subtotal,
            discountAmount,
          });
        }
        // W3-D89-OVERPAID-EDIT (D-89): nor a total below the money it holds.
        await (this.host.constructor as typeof CommerceService).assertTotalCoversHeldMoney(txClient, current, total);
        updateData.subtotal = subtotal;
        updateData.taxRate = taxRate;
        updateData.taxAmount = taxAmount;
        updateData.discountType = discountType;
        updateData.discountValue = discountValue;
        updateData.discountAmount = discountAmount;
        updateData.total = total;
      }

      const updated = await tx.invoice.update({
        where: { id: input.invoiceId },
        data: updateData,
        include: { items: true, contact: true },
      });
      return { result: serializeInvoice(updated), previousDueDate: current.dueDate };
    });
    // Events and the cache follow the commit, so no listener reads a refused
    // or rolled-back edit.
    const prevDue = previousDueDate ? new Date(previousDueDate).getTime() : null;
    const newDue = result.dueDate ? new Date(result.dueDate).getTime() : null;
    if (input.dueDate !== undefined && prevDue !== newDue) {
      this.host.events.emit('invoice.due_date_changed', {
        invoice: result,
        businessId: input.businessId,
        previousDueDate: previousDueDate ?? null,
      });
    }
    this.host.events.emit('invoice.updated', { invoice: result, businessId: input.businessId });
    this.host.statsCache.invalidateCache(input.businessId);
    return result;
  }

  /**
   * FOLLOW3-B2 (owner ruling D-60): an edit of an issued invoice (one that
   * left DRAFT, or a DRAFT whose issued total is still held: holdsIssuedMoney)
   * may restate its lines, tax and discount but not change them. `issuedAs`
   * names it in the refusal ("a SENT invoice", "an issued invoice returned to
   * DRAFT"). Throws 409 unless:
   *  - the effective tax rate (a sent one, else the stored one, as the edit
   *    applies it) equals the stored one;
   *  - the effective discount equals the stored one, where "no discount" is
   *    any type other than PERCENT / FIXED or a zero/absent value, as
   *    computeDocumentAmounts prices it (the web form sends {null, null} for
   *    "none" whatever type is stored);
   *  - when lines are sent, they are the stored lines: as many, each matching
   *    one stored line on description, quantity and unitPrice, and on
   *    productId when it names one (an omitted or empty productId keeps the
   *    stored one). Lines are matched in any order: invoice reads return them
   *    unordered, and an edit form sends them back in the order it read.
   * Read-only: it runs before any write, on the edit's transaction (the stored
   * lines are read under the invoice row lock).
   */
   async assertIssuedInvoiceAmountsRestated(
    tx: Prisma.TransactionClient,
    invoice: { id: string; taxRate: number | null; discountType: string | null; discountValue: number | { toNumber(): number } | null },
    issuedAs: string,
    input: {
      items?: { description: string; quantity: number; unitPrice: number; productId?: string }[];
      taxRate?: number;
      discountType?: 'PERCENT' | 'FIXED' | null;
      discountValue?: number | null;
    },
  ): Promise<void> {
    const changed = () =>
      new ConflictException(
        `Cannot change the amounts of ${issuedAs}: its lines, tax and discount are fixed once it is issued; ` +
          'correct it by voiding it and issuing a new invoice, or with a credit note',
      );
    if (Number(input.taxRate ?? invoice.taxRate ?? 0) !== Number(invoice.taxRate ?? 0)) throw changed();
    const discount = (type: string | null | undefined, value: number | null | undefined) =>
      (type === 'PERCENT' || type === 'FIXED') && value ? `${type}:${Number(value)}` : 'none';
    const discountType = input.discountType !== undefined ? input.discountType : invoice.discountType;
    const discountValue = input.discountValue !== undefined ? input.discountValue : (invoice.discountValue != null ? Number(invoice.discountValue) : null);
    if (discount(discountType, discountValue) !== discount(invoice.discountType, invoice.discountValue != null ? Number(invoice.discountValue) : null)) throw changed();

    if (!input.items) return;
    const stored = await tx.invoiceItem.findMany({
      where: { invoiceId: invoice.id },
      select: { description: true, quantity: true, unitPrice: true, productId: true },
    });
    if (input.items.length !== stored.length) throw changed();
    // Lines naming a product are matched first, so an unnamed line (which
    // matches any product) never takes the stored line a named one needs.
    const names = (item: { productId?: string }) => typeof item.productId === 'string' && item.productId.length > 0;
    const unmatched = [...stored];
    for (const item of [...input.items.filter(names), ...input.items.filter((i) => !names(i))]) {
      const at = unmatched.findIndex(
        (line) =>
          line.description === item.description &&
          Number(line.quantity) === Number(item.quantity) &&
          Number(line.unitPrice) === Number(item.unitPrice) &&
          (!names(item) || line.productId === item.productId),
      );
      if (at < 0) throw changed();
      unmatched.splice(at, 1);
    }
  }

  /**
   * Logs a `invoice.receipt_sent` event (called by the controller after
   * rendering & emailing the receipt). Centralised so both the auto-on-paid
   * listener and the manual "Resend receipt" path use the same log shape.
   */
  async recordReceiptSent(input: {
    invoiceId: string;
    businessId: string;
    channel: 'email' | 'manual';
    recipientEmail?: string | null;
    messageId?: string | null;
    actorId?: string | null;
  }) {
    const invoice = await this.host.prisma.client.invoice.findFirst({
      where: { id: input.invoiceId, businessId: input.businessId },
      select: { id: true, contactId: true, businessId: true },
    });
    if (!invoice || !invoice.contactId) return;
    await this.host.crm.logContactEvent({
      businessId: invoice.businessId,
      contactId: invoice.contactId,
      type: 'invoice.receipt_sent',
      data: {
        invoiceId: invoice.id,
        channel: input.channel,
        recipientEmail: input.recipientEmail ?? null,
        messageId: input.messageId ?? null,
      },
      actorType: input.actorId ? 'USER' : 'SYSTEM',
      actorId: input.actorId ?? undefined,
      source: 'commerce',
    });
  }

  /**
   * Returns a unified, time-ordered invoice activity timeline assembled from
   * payments, the invoice's own status timestamps, and matching ContactEvent
   * rows. Used by the invoice detail drawer to show created/sent/viewed/
   * partial-payment/paid/reminder/receipt entries.
   */
  async getInvoiceTimeline(invoiceId: string, businessId: string) {
    const invoice = await this.host.prisma.client.invoice.findFirst({
      where: { id: invoiceId, businessId, deletedAt: null },
      // DEP-R3-OWN-ROW-READS (D-75): the invoice's own-tenant payment rows (M31).
      include: { payments: { where: { businessId }, orderBy: { createdAt: 'asc' } } },
    });
    if (!invoice) throw new NotFoundException('Invoice not found');

    const contactEvents = invoice.contactId
      ? await this.host.prisma.client.contactEvent.findMany({
          where: {
            businessId,
            contactId: invoice.contactId,
            type: {
              in: [
                'invoice.viewed',
                'invoice.payment_reminder_sent',
                'invoice.receipt_sent',
                'invoice.overdue',
                'invoice.void',
              ],
            },
          },
          orderBy: { createdAt: 'asc' },
        })
      : [];

    return {
      invoiceId,
      entries: assembleInvoiceTimelineEntries({ invoice, contactEvents }),
    };
  }

  /**
   * Records a one-shot `invoice.viewed` ContactEvent the first time a
   * client opens the public payment-link page. Subsequent views within the
   * same calendar day are coalesced so we don't spam the timeline.
   */
  async recordInvoiceView(invoiceId: string, businessId: string, contactId: string) {
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const recent = await this.host.prisma.client.contactEvent.findFirst({
      where: {
        businessId,
        contactId,
        type: 'invoice.viewed',
        createdAt: { gte: since },
      },
    });
    if (recent) {
      const data = (recent.data as Record<string, unknown>) ?? {};
      if (data.invoiceId === invoiceId) return;
    }
    await this.host.crm.logContactEvent({
      businessId,
      contactId,
      type: 'invoice.viewed',
      data: { invoiceId, channel: 'public_link' },
      actorType: 'SYSTEM',
      source: 'commerce',
    });
  }

  /**
   * FU-REMINDER-HONESTY: re-read the invoice's status, contactId, and own-tenant
   * payments from Postgres right before delivering a reminder so a concurrent
   * payment, refund, void, credit, soft-delete, or contact reassignment cannot
   * slip through between the initial read/link creation and email delivery.
   */
   async assertRemindableAtSend(
    invoiceId: string,
    businessId: string,
    expectedContactId?: string | null,
  ): Promise<{
    status: import('@prisma/client').Invoice['status'];
    payments: import('@prisma/client').Payment[];
  }> {
    const current = await this.host.prisma.client.invoice.findFirst({
      where: { id: invoiceId, businessId, deletedAt: null },
      select: {
        id: true,
        status: true,
        contactId: true,
        payments: { where: { businessId } },
      },
    });
    if (!current) throw new NotFoundException('Invoice not found');
    if (!(this.host.constructor as typeof CommerceService).REMINDABLE_INVOICE_STATUSES.has(current.status)) {
      throw new ConflictException(
        `A reminder can only be sent for a SENT, OVERDUE or PARTIALLY_PAID invoice; this invoice is ${current.status}`,
      );
    }
    if (expectedContactId !== undefined && current.contactId !== expectedContactId) {
      throw new ConflictException('Invoice contact changed before reminder could be sent');
    }
    return { status: current.status, payments: current.payments };
  }

  /**
   * @deprecated Use CatalogService.listProducts directly. This pass-through
   * remains so the existing /commerce/businesses/:id/products endpoint keeps
   * working; it will be removed once Commerce callers migrate (see S2).
   */
  async listProducts(businessId: string, page = 1, pageSize = 50) {
    return this.host.catalog.listProducts(businessId, page, pageSize);
  }

  /** @deprecated Use CatalogService.listPublicProducts. */
  async listPublicProducts(businessId: string) {
    return this.host.catalog.listPublicProducts(businessId);
  }

  /** @deprecated Use CatalogService.createProduct. */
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
    const result = await this.host.catalog.createProduct(input);
    this.host.statsCache.invalidateCache(input.businessId);
    return result;
  }

  /** @deprecated Use CatalogService.updateProduct. */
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
    const result = await this.host.catalog.updateProduct(input);
    this.host.statsCache.invalidateCache(input.businessId);
    return result;
  }

  /** @deprecated Use CatalogService.deleteProduct. */
  async deleteProduct(businessId: string, productId: string) {
    const result = await this.host.catalog.deleteProduct(businessId, productId);
    this.host.statsCache.invalidateCache(businessId);
    return result;
  }

  /** @deprecated Use CatalogService.bulkUpdateProducts. */
  async bulkUpdateProducts(businessId: string, ids: string[], action: 'activate' | 'deactivate' | 'delete') {
    const result = await this.host.catalog.bulkUpdateProducts(businessId, ids, action);
    this.host.statsCache.invalidateCache(businessId);
    return result;
  }

  /**
   * Compute the deposit amount for a service using its deposit config.
   * Returns 0 when deposit is not required or value is invalid. The rule lives in ./service-deposit, which the
   * public booking page's depositDue reads too (PUBLIC-BOOKING-SERVICE-INFO).
   */
  computeServiceDeposit(service: { price: number | { toNumber(): number }; depositRequired?: boolean | null; depositType?: string | null; depositValue?: number | { toNumber(): number } | null }): number {
    return computeServiceDepositRule(service);
  }

  async listPayments(invoiceId: string, businessId: string) {
    const invoice = await this.host.prisma.client.invoice.findFirst({
      where: { id: invoiceId, businessId, deletedAt: null },
    });
    if (!invoice) {
      // A cross-tenant read answered 500 here (plain Error); it is a 404.
      throw new NotFoundException('Invoice not found');
    }
    // DEP-R3-OWN-ROW-READS (D-75): the invoice's own-tenant rows (M31): a row
    // of another business was listed as this invoice's money and counted in
    // paidAmount (trial-N round 2, F2).
    const payments = await this.host.prisma.client.payment.findMany({
      where: { invoiceId, businessId },
      orderBy: { createdAt: 'desc' },
    });
    // V1-22: summed and subtracted in cents (the float sum read 0.01 + 33.33 x 3 as 99.99999999999999).
    // CR-V22-1: remaining is 0 once the paid sum settles the stored total.
    // V1-29 (CF-17): computeBalance's net and remaining, the figures the
    // reconcile derives the status from, so a refund row counts here too
    // (summing SUCCESSFUL rows alone read a refunded invoice as still paid).
    const balance = balanceOfStoredRows(Number(invoice.total), payments, invoice.currency);
    return {
      // V1-41b (V1-41 review CR-V41-4): a confirmed extracted row (status
      // CONFIRMED, PaymentEvidenceService.CONFIRMED_EXTRACTED_PAYMENT_STATUS)
      // keeps its full amount beside the SUCCESSFUL payment the member
      // recorded from it, so listing it showed the same money twice. It is
      // not money (the balance above ignores it, and it is read over every
      // row as before) and is not listed; the row itself is kept. The literal
      // avoids importing payment-evidence.service, which imports this one.
      payments: payments.filter((p) => p.status !== 'CONFIRMED').map(serializePayment),
      paidAmount: balance.net,
      remaining: balance.remaining,
      invoiceTotal: Number(invoice.total),
    };
  }

  /**
   * List every payment row for a business, with rich filtering.
   *
   * V1-41c-MONEY-ROW-COUNTERS (V1-41b residual): a confirmed extracted row
   * (status CONFIRMED, PaymentEvidenceService.CONFIRMED_EXTRACTED_PAYMENT_STATUS)
   * is not listed, as listPayments leaves it out since V1-41b: it keeps its
   * full amount beside the SUCCESSFUL payment the member recorded from it, so
   * the payments page showed the same money twice. A status filter cannot
   * bring it back. PENDING, FAILED and refund rows stay listed under their own
   * status.
   *
   * Payment sits outside the tenant extension with no FK to Business (M31), so
   * a row carrying this businessId can name another business's invoice. That
   * row is this business's own and is listed, but without the invoice: never
   * that invoice's number, total or customer (review SEC-OR-2, D-75, below).
   * No invoice balance or counter of this business counts it (ownTenantPayments).
   */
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
    const where: Prisma.PaymentWhereInput = {
      businessId,
      // The literal avoids importing payment-evidence.service (see listPayments).
      NOT: { status: 'CONFIRMED' },
    };
    if (filters.status) where.status = filters.status;
    if (filters.method) where.method = filters.method;
    if (filters.provider) where.provider = filters.provider;
    if (filters.minAmount != null || filters.maxAmount != null) {
      const amount: Prisma.DecimalFilter = {};
      if (filters.minAmount != null) amount.gte = filters.minAmount;
      if (filters.maxAmount != null) amount.lte = filters.maxAmount;
      where.amount = amount;
    }
    if (filters.from || filters.to) {
      const createdAt: Prisma.DateTimeFilter = {};
      if (filters.from) createdAt.gte = new Date(filters.from);
      if (filters.to) createdAt.lte = new Date(filters.to);
      where.createdAt = createdAt;
    }
    if (filters.contactId) {
      // Review SEC-OR-2 (M31): the contact filter matches this business's own
      // invoices only, so another tenant's customer id finds nothing here.
      where.invoice = { is: { contactId: filters.contactId, businessId } };
    }

    const payments = await this.host.prisma.client.payment.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 500,
      include: {
        invoice: {
          select: {
            id: true,
            businessId: true,
            invoiceNumber: true,
            status: true,
            currency: true,
            total: true,
            dueDate: true,
            issueDate: true,
            receiptSentAt: true,
            contactId: true,
            contact: { select: { id: true, firstName: true, lastName: true, email: true } },
          },
        },
      },
    });
    // Review SEC-OR-2 (M31, the payment side of D-75): Payment sits outside the
    // tenant extension and has no FK to Business, so this business's row can
    // name another business's invoice. The row is this business's and is
    // listed; the invoice is not, so its number, total and customer (name,
    // email) are not served with it. The relation include is not narrowed by
    // the tenant extension, hence the check here.
    return payments.map((payment) =>
      serializePayment(
        payment.invoice && payment.invoice.businessId !== businessId
          ? { ...payment, invoice: null }
          : payment.invoice
            ? { ...payment, invoice: serializeInvoice(payment.invoice) }
            : payment,
      ),
    );
  }

  /**
   * V1-37 (CF-38): campaign revenue per currency. It added every invoice's
   * total whatever its currency and labelled the sum with the first row's
   * currency. `byCurrency` holds each currency's figures; the top-level
   * figures are the business currency's, named by `currency`; invoiceCount
   * stays the campaign's whole count. Cents-safe (sumMoney).
   */
  async getCampaignRevenue(businessId: string, campaignId: string) {
    const [invoices, business] = await Promise.all([
      this.host.prisma.client.invoice.findMany({
        where: {
          businessId,
          campaignId,
          deletedAt: null,
          status: { in: ['PAID', 'PARTIALLY_PAID', 'SENT', 'OVERDUE'] },
        },
        select: { id: true, total: true, status: true, currency: true },
      }),
      this.host.prisma.client.business.findUnique({ where: { id: businessId }, select: { currency: true } }),
    ]);
    const currency = normalizeCurrency(business?.currency) || 'TTD';
    const byCurrency: Record<string, { totalRevenue: number; pipelineRevenue: number; invoiceCount: number }> = {};
    const codes = new Set<string>([...D13_CURRENCIES, currency, ...invoices.map((i) => normalizeCurrency(i.currency))]);
    codes.delete('');
    for (const code of [...codes].sort()) {
      const rows = invoices.filter((i) => normalizeCurrency(i.currency) === code);
      byCurrency[code] = {
        totalRevenue: sumMoney(rows.filter((i) => i.status === 'PAID').map((i) => Number(i.total ?? 0))),
        pipelineRevenue: sumMoney(rows.filter((i) => i.status !== 'PAID').map((i) => Number(i.total ?? 0))),
        invoiceCount: rows.length,
      };
    }
    return {
      totalRevenue: byCurrency[currency].totalRevenue,
      pipelineRevenue: byCurrency[currency].pipelineRevenue,
      invoiceCount: invoices.length,
      currency,
      byCurrency,
    };
  }
}
