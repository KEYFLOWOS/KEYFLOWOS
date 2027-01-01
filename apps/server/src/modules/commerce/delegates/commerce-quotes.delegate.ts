import { NotFoundException, BadRequestException, ConflictException } from '@nestjs/common';
import { QuoteCreatedPayload, QuoteSentPayload, QuoteViewedPayload, QuoteAcceptedPayload, QuoteRejectedPayload, QuoteStalePayload, QuoteConvertedPayload, InvoiceCreatedPayload } from '../../../core/event-bus/events.types';
import { Prisma } from '@keyflow/db';
import { roundMoney } from '../invoice-workflow.service';
import { visibleVatNumber } from '../invoice-email.types';
import { computeDocumentAmounts, lineAmount } from '../money';
import { assertDiscountAuthorizedByPolicy } from '../commerce-policy-authority';
import { assertValidLineQuantity, MAX_DOCUMENT_AMOUNT, STOCK_TRACKED_WHOLE_UNITS_MESSAGE } from '../dto/document-line-item.dto';
import { isStockTracked, ownStockRows } from '../../../core/inventory/inventory-mode';
import { allocateDocumentNumber, retryDocumentNumber } from '../document-number';
import { decideQuoteBulkMove, decideQuoteTransition, isConvertedQuote, mintQuoteViewToken, needsViewTokenRepair, quoteBulkRefusalCode, quoteBulkTarget, quoteTermsChanged, quoteTermsVersion, quoteTermsVersionRequired, quoteTransitionRefusal, requireQuoteBulkRequest, requireQuoteStatusTarget, type QuoteStatus, type QuoteStatusTarget, type QuoteTermsSubject } from '../quote-workflow';
import { getTenantContext } from '../../../core/tenant/tenant-context';
import { appUrl } from '../../../core/config/runtime-urls';
import type { CommerceService } from '../commerce.service';
import { OPERATOR_QUOTE_CONTACT_JOIN, OPERATOR_QUOTE_INCLUDE, hasForeignContact, withTenantContact, forQuoteEvent, type QuoteWithContactRow, type QuoteMoveSubject, toOperatorQuote, withoutViewToken, quoteAlreadyConverted, quoteAlreadyAccepted, quoteNotFound, quoteNotAccepted, quoteConvertedNotDeletable, quoteNumberTaken, createClaim, createActorMaterial, createLinesMaterial, createDateMaterial, CreateSlotTaken, CONVERTED_QUOTE_STATUSES, QuoteEditRaceLost, QuoteConvertRaceLost, lineProductIds, quotePricedDiscountType, type SerializedQuote, serializeQuote, serializeInvoice } from './commerce-service.helpers';

export class CommerceQuotesDelegate {
  constructor(private readonly host: CommerceService) {}

  /**
   * V1-53: the lines a quote create or edit is about to write, checked before
   * anything is written. CreateQuoteDto and UpdateQuoteDto hold the HTTP
   * routes to the line rules; this holds every caller (KEY's create_quote
   * passes the model's items) to the two the database cannot express:
   *  - at least one line (an empty list wrote a quote of 0, and an edit with
   *    one wiped the quote's lines);
   *  - a line's productId resolves inside the tenant. QuoteItem.productId is an
   *    FK to Product with no tenant condition, so a foreign id bound another
   *    tenant's product (and convert copies it onto the invoice lines), and an
   *    unknown id failed the FK (500). Both answer the same 404 as invoice edit
   *    (R0-D3 review ST-D3-2). An empty productId is "no product".
   *  - P108 (D-166): valid line quantities (<= 2 decimals) and whole units for
   *    stock-tracked products.
   */
   async assertQuoteLines(
    items: ReadonlyArray<{ quantity: number; productId?: string | null }> | undefined,
    businessId: string,
    heldProductIds?: ReadonlySet<string>,
  ): Promise<void> {
    if (!Array.isArray(items) || items.length === 0) {
      throw new BadRequestException('items must contain at least 1 elements');
    }
    await this.host.assertDocumentLineItems(items, businessId, undefined, heldProductIds);
  }

  /**
   * V1-53 review (SEC-V53-3): the productIds a stored quote's lines carry,
   * checked inside the tenant before convert copies them onto the invoice
   * lines. assertQuoteLines holds new lines (create, edit) to this; a quote
   * written before it, or edited without `items`, can still hold a line bound
   * to another tenant's product, which convert turned into this tenant's
   * invoice line bound to that product (as the stored contactId is refused
   * here, assertContactInBusiness). Only the tenant is checked: the row is read
   * raw because the soft-delete extension hides an archived product, and a
   * product of this tenant archived after it was quoted is still its own.
   * Same 404 as quote and invoice create.
   *
   * P108 (D-166): also re-validates stored line quantities and refuses
   * fractional quantities on stock-tracked products (e.g. if a product became
   * tracked after the quote was created).
   */
   async assertStoredLineProductsInBusiness(
    items: ReadonlyArray<{ productId: string | null; quantity: number }>,
    businessId: string,
  ): Promise<void> {
    for (let i = 0; i < items.length; i++) {
      assertValidLineQuantity(items[i]?.quantity, `items.${i}.quantity`);
    }
    const productIds = lineProductIds(items);
    if (productIds.length === 0) return;
    const owned = await this.host.prisma.client.$queryRaw<Array<{ id: string; inventoryMode: string | null }>>`
      SELECT id, inventory_mode AS "inventoryMode" FROM products WHERE business_id = ${businessId} AND id IN (${Prisma.join(productIds)})`;
    if (owned.length !== productIds.length) {
      throw new NotFoundException('Product not found');
    }
    const stockRows = await this.host.prisma.client.inventoryStock.findMany({
      where: { ...ownStockRows(businessId), productId: { in: productIds } },
      select: { productId: true },
      distinct: ['productId'],
    });
    const hasStock = new Set(stockRows.map((r) => r.productId));
    const trackedIds = new Set(
      owned
        .filter((p) => isStockTracked(p.inventoryMode, hasStock.has(p.id)))
        .map((p) => p.id),
    );
    for (const item of items) {
      if (item.productId && trackedIds.has(item.productId) && !Number.isInteger(item.quantity)) {
        throw new BadRequestException(STOCK_TRACKED_WHOLE_UNITS_MESSAGE);
      }
    }
  }

  /**
   * V1-53: a quote's computed subtotal and total obey the bound an invoice's
   * do (assertInvoiceAmounts): finite and no larger than MAX_DOCUMENT_AMOUNT.
   * A bounded quantity times a bounded price can still exceed it (2.1e23), and
   * a NaN price from an internal caller made the total NaN; such a quote could
   * be sent and accepted but never converted.
   */
   assertQuoteAmounts(subtotal: number, total: number): void {
    for (const amount of [subtotal, total]) {
      if (!Number.isFinite(amount) || amount > MAX_DOCUMENT_AMOUNT) {
        throw new BadRequestException(`Quote amount cannot exceed ${MAX_DOCUMENT_AMOUNT}`);
      }
    }
  }

  /**
   * V1-50: `send` and `reject` go through the quote transition table
   * (quote-workflow.ts), row by row, with the same compare-and-set move as the
   * status route (moveQuoteStatus), so a bulk send mints a DRAFT's view token
   * only when it has none and a bulk reject stamps rejectedAt (it used to
   * leave rejectedAt empty). A row already in the target status is left as it
   * is; a row the table refuses (decided, converted), or that the bulk action
   * does not move from (bulk reject moves only a quote whose link is out, as
   * before V1-50: see decideQuoteBulkMove), is left as it is and listed in
   * `skipped`. `delete` is not a status move and keeps its rule.
   *
   * V1-50 review:
   * - SEC-V50-1, SEC-V50-2, CR-V150-1: the body is checked before any read or
   *   write (requireQuoteBulkRequest). An unknown or missing action is a 400
   *   (it fell through to `reject`, which is final), and so are missing or
   *   empty ids (Prisma drops `id: { in: undefined }`, which reached every
   *   quote of the tenant).
   * - SEC-V50-3: each bulk move is recorded as the status route records it. A
   *   bulk reject emits quote.rejected (source internal, so no customer or
   *   owner email) with the tenant-checked contact; a bulk send keeps its
   *   minimal quote.sent ({ id, status, sentAt, viewToken }, no contact, so
   *   flow.listener emails no customer, as before). Both write the contact
   *   timeline entry naming the actor: `actorId`, else the authenticated user
   *   the request runs as (TenantInterceptor's context, for this tenant only;
   *   the controller, outside the V1-50 write set, forwards none), else SYSTEM.
   */
  async bulkUpdateQuotes(businessId: string, ids: unknown, action: unknown, actorId?: string | null) {
    const request = requireQuoteBulkRequest(ids, action);
    const where = { id: { in: request.ids }, businessId, deletedAt: null };
    if (request.action === 'delete') {
      // V1-QUOTE-CHAIN-finish (review SEC-4 / CR-W10-1): bulk delete refuses
      // what the single DELETE refuses (V1-53, 409 quote_converted): a quote
      // converted to an invoice, whatever its stored status. It filtered on
      // the status only, so a converted quote stored SENT (a legacy row, or one
      // the old ai-execute send_quote re-opened) was soft-deleted with its
      // invoice still linked. Each refused row is listed in `skipped`, as the
      // status actions list theirs; the write carries the same conditions, so
      // a quote converted after this read is not deleted either.
      const deletable = new Set(['DRAFT', 'SENT', 'REJECTED', 'EXPIRED']);
      const rows = await this.host.prisma.client.quote.findMany({ where, select: { id: true, status: true, invoiceId: true } });
      const skipped: Array<{ id: string; quoteStatus: string; code: string }> = [];
      const eligible: string[] = [];
      for (const row of rows) {
        if (isConvertedQuote(row)) skipped.push({ id: row.id, quoteStatus: row.status, code: 'quote_converted' });
        else if (!deletable.has(row.status)) skipped.push({ id: row.id, quoteStatus: row.status, code: 'quote_bulk_not_eligible' });
        else eligible.push(row.id);
      }
      const result = eligible.length
        ? await this.host.prisma.client.quote.updateMany({
            where: {
              id: { in: eligible },
              businessId,
              deletedAt: null,
              invoiceId: null,
              status: { in: [...deletable] as QuoteStatus[] },
            },
            data: { deletedAt: new Date() },
          })
        : { count: 0 };
      this.host.statsCache.invalidateCache(businessId);
      return { updated: result.count, action: request.action, skipped, skippedCount: skipped.length };
    }
    const bulkAction = request.action;
    const target = quoteBulkTarget(bulkAction);
    const ambient = getTenantContext();
    const actor = actorId ?? (ambient?.businessId === businessId ? ambient.userId : undefined);
    const rows = await this.host.prisma.client.quote.findMany({
      where,
      select: { id: true, status: true, viewToken: true, invoiceId: true },
    });
    let updated = 0;
    const skipped: Array<{ id: string; quoteStatus: string; code: string }> = [];
    for (const row of rows) {
      const decision = decideQuoteBulkMove(row, bulkAction);
      if (decision.kind === 'noop') continue;
      if (decision.kind === 'refuse') {
        skipped.push({ id: row.id, quoteStatus: row.status, code: quoteBulkRefusalCode(decision.reason) });
        continue;
      }
      const now = new Date();
      let moved: Awaited<ReturnType<CommerceQuotesDelegate['moveQuoteStatus']>>;
      try {
        moved = await this.moveQuoteStatus(row, target, now);
      } catch (err) {
        if (err instanceof NotFoundException) continue; // deleted meanwhile
        if (!(err instanceof ConflictException)) throw err;
        const body = err.getResponse() as { code?: string; quoteStatus?: string };
        skipped.push({ id: row.id, quoteStatus: body.quoteStatus ?? row.status, code: body.code ?? 'quote_status_changed' });
        continue;
      }
      if (!moved.moved) continue;
      updated++;
      const eventQuote = forQuoteEvent(moved.row, withTenantContact(moved.row));
      if (target === 'SENT') {
        const { id, status, sentAt, viewToken } = moved.row;
        this.host.events.emit('quote.sent', { quote: { id, status, sentAt, viewToken }, businessId } as QuoteSentPayload);
      } else {
        this.host.events.emit('quote.rejected', {
          quote: eventQuote,
          businessId,
          rejectedAt: now,
          source: 'internal',
          reason: null,
        } as QuoteRejectedPayload);
      }
      await this.logQuoteMoveOnTimeline(eventQuote, target, { actorId: actor, source: 'internal' });
    }
    this.host.statsCache.invalidateCache(businessId);
    return { updated, action: bulkAction, skipped, skippedCount: skipped.length };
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
    // V1-50: the route forwards its path segment upper-cased but unchecked. A
    // value that is not one of the four targets used to reach Prisma: a 500,
    // or (`/status/converted`) a write of that enum value. It is a 400 now.
    const target = requireQuoteStatusTarget(params.status);
    const termsBound = params.termsVersion !== undefined;
    const existingQuote: (QuoteMoveSubject & QuoteTermsSubject & { businessId: string }) | null = termsBound
      ? await this.host.prisma.client.quote.findUnique({ where: { id: params.quoteId }, include: { items: true } })
      : await this.host.prisma.client.quote.findUnique({
          where: { id: params.quoteId },
          select: { id: true, businessId: true, status: true, viewToken: true, invoiceId: true },
        });
    // R0-28: unknown, soft-deleted and foreign ids answer the same 404 (they
    // were plain Errors, so 500s): a different answer for "exists but is not
    // yours" would confirm the id belongs to someone. V1-50: this stays ahead
    // of the transition table, so a 409 never describes a foreign quote.
    if (!existingQuote) {
      throw new NotFoundException('Quote not found');
    }
    if (params.businessId && existingQuote.businessId !== params.businessId) {
      throw new NotFoundException('Quote not found');
    }
    if (params.actorId) {
      // SEC-A1-1: a Membership holding revenue:write, not a Membership alone.
      await this.host.assertActorMayWriteRevenue(existingQuote.businessId, params.actorId, 'quote');
    }
    const now = new Date();
    // R0-CMF3 review (ST-CMF3-1, CR-CMF3-1): the status route, send-email and
    // the public accept/reject all land here. A legacy quote can still point
    // at another tenant's contact: the returned quote reads contact null, and
    // the events and the timeline write carry neither that contact nor its id.
    let row: QuoteWithContactRow;
    // The status the move was made from: the compare-and-set proved it.
    let priorStatus: string;
    if (params.ifStatus) {
      // R0-CMF4: with ifStatus the move is a compare-and-set on that status
      // (and, with `viewToken`, on no token or that one). V1-50: it must be a
      // move the table allows from ifStatus, on an unconverted quote.
      const decision = decideQuoteTransition({ status: params.ifStatus, invoiceId: existingQuote.invoiceId }, target);
      if (decision.kind !== 'move') {
        throw quoteTransitionRefusal(existingQuote, target, decision.kind === 'refuse' ? decision.reason : 'not_allowed');
      }
      const data: Prisma.QuoteUpdateManyMutationInput = { status: target };
      if (target === 'SENT') {
        data.sentAt = now;
        // The token the email carried; without one (no caller today), the quote's one mint.
        if (params.viewToken) data.viewToken = params.viewToken;
        else if (!existingQuote.viewToken) data.viewToken = mintQuoteViewToken();
      } else if (target === 'ACCEPTED') {
        data.acceptedAt = now;
      } else if (target === 'REJECTED') {
        data.rejectedAt = now;
      }
      const moved = await this.host.prisma.client.quote.updateMany({
        where: {
          id: params.quoteId,
          status: params.ifStatus,
          invoiceId: null,
          ...(params.viewToken ? { OR: [{ viewToken: null }, { viewToken: params.viewToken }] } : {}),
        },
        data,
      });
      if (moved.count === 0) {
        const current = await this.host.prisma.client.quote.findUnique({
          where: { id: params.quoteId },
          include: { contact: true },
        });
        if (!current) throw new NotFoundException('Quote not found');
        if (current.status === target && (!params.viewToken || current.viewToken === params.viewToken)) {
          return serializeQuote(withTenantContact(current));
        }
        throw new ConflictException({
          code: 'quote_status_changed',
          message: `The quote is ${current.status}, not ${params.ifStatus}: it was not moved to ${target}.`,
          quoteStatus: current.status,
        });
      }
      row = await this.host.prisma.client.quote.findUniqueOrThrow({ where: { id: params.quoteId }, include: { contact: true } });
      priorStatus = params.ifStatus;
    } else {
      // V1-50: the transition table decides. An illegal move, or any move on a
      // converted quote, is a 409 and nothing is written. Asking for the status
      // the quote already has answers the quote as it is: no write, no second
      // token, no sentAt bump, no event, no timeline entry.
      const decision = decideQuoteTransition(existingQuote, target);
      if (decision.kind === 'refuse') throw quoteTransitionRefusal(existingQuote, target, decision.reason);
      // V1-QUOTE-CHAIN-finish (SEC-5): the terms the customer saw, checked
      // before a move and before a no-op answer alike.
      if (termsBound && quoteTermsVersion(existingQuote) !== params.termsVersion) throw quoteTermsChanged();
      if (decision.kind === 'noop') {
        // V1-50 review CR-V150-2: the one exception. A SENT quote written
        // without a view token (a legacy row: the ai-execute send_quote action
        // wrote one until V1-QUOTE-CHAIN-finish routed it through here)
        // has no public link; `sent` on it mints the quote's one token,
        // compare-and-set on no token, so overlapping requests store one.
        // The status does not change, so nothing is emitted or logged.
        if (target === 'SENT' && needsViewTokenRepair(existingQuote)) {
          await this.repairSentQuoteViewToken(params.quoteId);
        }
        const current = await this.host.prisma.client.quote.findUnique({ where: { id: params.quoteId }, include: { contact: true } });
        if (!current) throw new NotFoundException('Quote not found');
        return serializeQuote(withTenantContact(current));
      }
      const moved = await this.moveQuoteStatus(
        existingQuote,
        target,
        now,
        termsBound ? { termsVersion: params.termsVersion as string } : undefined,
      );
      if (!moved.moved) return serializeQuote(withTenantContact(moved.row));
      row = moved.row;
      priorStatus = existingQuote.status;
    }
    const quote = serializeQuote(withTenantContact(row));
    const eventQuote = forQuoteEvent(row, quote);
    const source = params.source ?? 'internal';
    if (target === 'SENT' && priorStatus !== 'SENT') {
      this.host.events.emit('quote.sent', { quote: eventQuote, businessId: quote.businessId } as unknown as QuoteSentPayload);
    }
    if (target === 'ACCEPTED' && priorStatus !== 'ACCEPTED') {
      this.host.events.emit('quote.accepted', {
        quote: eventQuote,
        businessId: quote.businessId,
        acceptedAt: now,
        source,
      } as unknown as QuoteAcceptedPayload);
    }
    if (target === 'REJECTED' && priorStatus !== 'REJECTED') {
      this.host.events.emit('quote.rejected', {
        quote: eventQuote,
        businessId: quote.businessId,
        rejectedAt: now,
        source,
        reason: params.reason ?? null,
      } as unknown as QuoteRejectedPayload);
    }
    await this.logQuoteMoveOnTimeline(eventQuote, target, { actorId: params.actorId, source, reason: params.reason });
    this.host.statsCache.invalidateCache(existingQuote.businessId);
    return quote;
  }

  /**
   * V1-50 review CR-V150-2: mint the one view token of a SENT quote written
   * without one (needsViewTokenRepair), as a compare-and-set on "SENT, no
   * token, not converted, not deleted", so overlapping callers store a single
   * token. Used by the status route's `sent` no-op and by the public-link
   * route (V1-52). Writes nothing else: no status, sentAt, event or timeline.
   */
   async repairSentQuoteViewToken(quoteId: string): Promise<void> {
    await this.host.prisma.client.quote.updateMany({
      where: { id: quoteId, status: 'SENT', viewToken: null, invoiceId: null, deletedAt: null },
      data: { viewToken: mintQuoteViewToken() },
    });
  }

  /**
   * V1-52-QUOTE-PUBLIC-LINK (CF-16): the customer link of a quote, for the
   * operator to copy or share by any channel, with no mail provider. The quote's
   * viewToken used to reach a customer only inside the Gmail send-email
   * message, so a business with no mailbox connected had no handoff at all.
   *
   * Bound to the path tenant the guards admitted: an unknown, soft-deleted or
   * foreign id is one 404. The link is the quote's existing token (the single
   * mint of V1-50) and `${appUrl()}/quote/<token>`, the page that reads
   * GET /commerce/public/quotes/:token and the URL quote-notifications.listener
   * builds. It is idempotent: an existing token is returned as stored and the
   * row is not written. The one write is the CR-V150-2 repair of a SENT quote
   * that has no token (repairSentQuoteViewToken). Nothing is emitted, logged or
   * posted: creating a link is not a send (no sentAt, no quote.sent) and no
   * ledger row is involved. The route opts out of the global business-event
   * audit (V1-52 review CR-V152-1), which would store the url in plain text.
   * The revenue:read list, stale and detail reads serve no token
   * (withoutViewToken, SEC-V52-1), so a member without revenue:write cannot
   * obtain the link from them either.
   *
   * Refusals, before any write:
   * - converted (invoiceId set, or INVOICED/PAID/CONVERTED): 400 quote_converted,
   *   as the public accept/reject answers it; the customer's document is the invoice;
   * - expired (stored EXPIRED, or an open SENT/VIEWED offer past its expiryDate,
   *   the rule respondToQuoteByToken applies): 400 quote_expired;
   * - DRAFT: 409 quote_not_sent. The public routes refuse a DRAFT, and a token
   *   send-email reserved on one belongs to the message Gmail has (R0-CMF4), so
   *   it is never disclosed here;
   * - a decided quote that was never sent (ACCEPTED or REJECTED with no token,
   *   an operator-recorded decision): 409 quote_link_unavailable.
   */
  async getQuotePublicLink(quoteId: string, businessId: string): Promise<{ token: string; url: string }> {
    const quote = await this.host.prisma.client.quote.findFirst({
      where: { id: quoteId, businessId, deletedAt: null },
      select: { id: true, status: true, viewToken: true, invoiceId: true, expiryDate: true },
    });
    if (!quote) throw new NotFoundException('Quote not found');
    if (isConvertedQuote(quote)) {
      throw new BadRequestException({
        code: 'quote_converted',
        message: 'This quote has been converted to an invoice; share the invoice instead.',
      });
    }
    const openOffer = quote.status === 'SENT' || quote.status === 'VIEWED';
    if (quote.status === 'EXPIRED' || (openOffer && !!quote.expiryDate && new Date(quote.expiryDate).getTime() < Date.now())) {
      throw new BadRequestException({
        code: 'quote_expired',
        message: 'This quote has expired; extend its expiry date before sharing it.',
      });
    }
    if (quote.status === 'DRAFT') {
      throw new ConflictException({
        code: 'quote_not_sent',
        message: 'This quote is a draft: send it first, then share its link.',
      });
    }
    let token = quote.viewToken;
    if (!token && needsViewTokenRepair(quote)) {
      await this.repairSentQuoteViewToken(quote.id);
      token = (await this.host.prisma.client.quote.findFirst({ where: { id: quote.id, businessId }, select: { viewToken: true } }))?.viewToken ?? null;
    }
    if (!token) {
      throw new ConflictException({
        code: 'quote_link_unavailable',
        message: 'This quote was never sent, so it has no customer link.',
      });
    }
    return { token, url: `${appUrl()}/quote/${encodeURIComponent(token)}` };
  }

  /**
   * The contact timeline entry of a quote status move, naming who made it:
   * the status route, send-email and the public accept/reject
   * (updateQuoteStatus), and bulkUpdateQuotes (V1-50 review SEC-V50-3).
   * `eventQuote` is the forQuoteEvent shape, so a foreign contact (a legacy
   * row) is never logged against.
   */
   async logQuoteMoveOnTimeline(
    eventQuote: { id: string; businessId: string; contactId: string | null; total: unknown; currency: string | null },
    target: QuoteStatusTarget,
    opts: { actorId?: string | null; source: 'public' | 'internal'; reason?: string | null },
  ): Promise<void> {
    if (!eventQuote.contactId) return;
    await this.host.crm.logContactEvent({
      businessId: eventQuote.businessId,
      contactId: eventQuote.contactId,
      type: `quote.${target.toLowerCase()}`,
      data: {
        quoteId: eventQuote.id,
        total: eventQuote.total != null ? Number(eventQuote.total) : undefined,
        currency: eventQuote.currency,
        source: opts.source,
        reason: opts.reason ?? undefined,
      },
      actorType: opts.actorId ? 'USER' : 'SYSTEM',
      actorId: opts.actorId ?? undefined,
      source: 'commerce',
    });
  }

  /**
   * V1-50: the one write of a quote status move (the status route, the public
   * accept/reject and bulkUpdateQuotes), made after decideQuoteTransition said
   * "move". It is a compare-and-set on what the caller decided from: the
   * status, an unconverted and undeleted row, and for SENT the view token. A
   * DRAFT -> SENT move keeps a stored token (one send-email reserved) and
   * otherwise mints the quote's one token here, so two overlapping moves cannot
   * each mint one. When the row changed after it was read:
   * - it now has the requested status: nothing is written (`moved: false`);
   * - only its token changed (send-email reserved one meanwhile): the move is
   *   made once more on the fresh row, keeping that token;
   * - the table now refuses the move: that 409;
   * - otherwise 409 quote_status_changed (the caller decided from a status the
   *   quote no longer has).
   *
   * V1-QUOTE-CHAIN-finish (review SEC-5): with `terms` (the public accept) the
   * compare-and-set also holds the updatedAt of the row whose terms matched
   * the customer's version, so an edit committed after that read (every edit
   * writes the quote row, updateQuote) makes the write miss; the fresh row's
   * terms are then checked again (409 quote_terms_changed when they moved),
   * and a write that only touched something else is retried on the fresh row.
   */
   async moveQuoteStatus(
    seen: QuoteMoveSubject,
    target: QuoteStatusTarget,
    now: Date,
    terms?: { termsVersion: string },
  ): Promise<{ moved: boolean; row: QuoteWithContactRow }> {
    let current = seen;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const data: Prisma.QuoteUpdateInput = { status: target };
      if (target === 'SENT') {
        data.sentAt = now;
        data.viewToken = current.viewToken ?? mintQuoteViewToken();
      } else if (target === 'ACCEPTED') {
        data.acceptedAt = now;
      } else if (target === 'REJECTED') {
        data.rejectedAt = now;
      }
      try {
        const row = await this.host.prisma.client.quote.update({
          where: {
            id: current.id,
            status: current.status as QuoteStatus,
            deletedAt: null,
            ...(terms ? { updatedAt: current.updatedAt } : {}),
            AND: [{ invoiceId: null }, ...(target === 'SENT' ? [{ viewToken: current.viewToken }] : [])],
          },
          data,
          include: { contact: true },
        });
        return { moved: true, row };
      } catch (err) {
        // P2025: no row matched the compare-and-set.
        if ((err as { code?: unknown } | null)?.code !== 'P2025') throw err;
      }
      const fresh = terms
        ? await this.host.prisma.client.quote.findUnique({ where: { id: current.id }, include: { contact: true, items: true } })
        : await this.host.prisma.client.quote.findUnique({ where: { id: current.id }, include: { contact: true } });
      if (!fresh) throw new NotFoundException('Quote not found');
      if (terms && quoteTermsVersion(fresh) !== terms.termsVersion) throw quoteTermsChanged();
      const decision = decideQuoteTransition(fresh, target);
      if (decision.kind === 'noop') return { moved: false, row: fresh };
      if (decision.kind === 'refuse') throw quoteTransitionRefusal(fresh, target, decision.reason);
      if (fresh.status !== current.status) {
        throw new ConflictException({
          code: 'quote_status_changed',
          message: `The quote is ${fresh.status}, not ${current.status}: it was not moved to ${target}.`,
          quoteStatus: fresh.status,
        });
      }
      current = fresh;
    }
    throw new ConflictException({
      code: 'quote_status_changed',
      message: `The quote changed while it was being moved to ${target}; it was not moved.`,
      quoteStatus: current.status,
    });
  }

  /**
   * R0-CMF4-SEND-EMAIL-ORDER (COST-LEDGER-001 section 7 item 2) and its
   * review (SEC-CMF4-1, SEC-CMF4-2, CR-CMF4-1): the operator's quote
   * send-email. `send` gets the view token to put in the accept/reject link
   * and resolves once Gmail accepted the message.
   *
   * - A quote with a view token sends that one. A non-DRAFT quote with none
   *   cannot be sent ('Quote view token missing').
   * - A DRAFT with none reserves one first: a compare-and-set on
   *   (DRAFT, no token), so of two overlapping sends one writes it and the
   *   other mails the same token, and a "mark sent" made meanwhile keeps it
   *   (updateQuoteStatus keeps a stored token). The public accept/reject
   *   routes refuse a DRAFT, and only the message being sent carries it.
   * - A send Gmail did not accept (503, transport error, Gmail's refusal)
   *   clears the token it reserved while the quote is still that DRAFT, so
   *   the DRAFT is left with no token (R2), no sentAt and no event.
   * - An accepted send moves the DRAFT to SENT with that token as a
   *   compare-and-set (updateQuoteStatus ifStatus). A quote another request
   *   moved to SENT with the same token is left as it is (one quote.sent);
   *   a quote rejected, accepted or given another token meanwhile is not
   *   overwritten, and the route answers 409 quote_changed_during_send,
   *   saying the email went out.
   */
  async sendQuoteWithViewToken<T>(quoteId: string, send: (viewToken: string) => Promise<T>): Promise<T> {
    const quote = await this.host.prisma.client.quote.findUnique({
      where: { id: quoteId },
      select: { status: true, viewToken: true },
    });
    if (!quote) throw new NotFoundException('Quote not found');
    let viewToken = quote.viewToken;
    let reserved = false;
    if (!viewToken && quote.status === 'DRAFT') {
      const token = mintQuoteViewToken();
      const won = await this.host.prisma.client.quote.updateMany({
        where: { id: quoteId, status: 'DRAFT', viewToken: null },
        data: { viewToken: token },
      });
      reserved = won.count === 1;
      viewToken = reserved
        ? token
        : ((await this.host.prisma.client.quote.findUnique({ where: { id: quoteId }, select: { viewToken: true } }))?.viewToken ?? null);
    }
    if (!viewToken) {
      throw new Error('Quote view token missing — cannot send email.');
    }

    let result: T;
    try {
      result = await send(viewToken);
    } catch (err) {
      if (reserved) {
        await this.host.prisma.client.quote.updateMany({
          where: { id: quoteId, status: 'DRAFT', viewToken },
          data: { viewToken: null },
        });
      }
      throw err;
    }
    if (quote.status !== 'DRAFT') return result;
    try {
      await this.host.updateQuoteStatus({ quoteId, status: 'SENT', actorId: undefined, ifStatus: 'DRAFT', viewToken });
    } catch (err) {
      if (!(err instanceof ConflictException)) throw err;
      const quoteStatus = (err.getResponse() as { quoteStatus?: string }).quoteStatus ?? null;
      throw new ConflictException({
        code: 'quote_changed_during_send',
        message: `The email was sent, but the quote changed while it was with Gmail (it is ${quoteStatus ?? 'gone'} now), so this send left it as it is.`,
        emailSent: true,
        quoteStatus,
      });
    }
    return result;
  }

  isStaleQuote(quote: {
    status: string;
    sentAt?: Date | null;
    viewedAt?: Date | null;
    acceptedAt?: Date | null;
    rejectedAt?: Date | null;
    lastFollowUpAt?: Date | null;
  }, now: Date = new Date()): boolean {
    if (quote.status !== 'SENT') return false;
    if (quote.viewedAt || quote.acceptedAt || quote.rejectedAt) return false;
    if (!quote.sentAt) return false;
    // R3: a recent follow-up reminder clears the stale state until the
    // quote ages another QUOTE_STALE_DAYS without progress.
    const reference = quote.lastFollowUpAt && new Date(quote.lastFollowUpAt) > new Date(quote.sentAt)
      ? new Date(quote.lastFollowUpAt)
      : new Date(quote.sentAt);
    const daysSinceReference = (now.getTime() - reference.getTime()) / (1000 * 60 * 60 * 24);
    return daysSinceReference >= (this.host.constructor as typeof CommerceService).QUOTE_STALE_DAYS;
  }

  decorateQuote<T extends {
    status: string;
    expiryDate?: Date | null;
    sentAt?: Date | null;
    viewedAt?: Date | null;
    acceptedAt?: Date | null;
    rejectedAt?: Date | null;
    invoiceId?: string | null;
    invoice?: { status?: string | null } | null;
    subtotal?: unknown;
    taxAmount?: unknown;
    discountValue?: unknown;
    discountAmount?: unknown;
    total?: unknown;
    items?: Array<{ unitPrice?: unknown; total?: unknown }>;
  }>(quote: T, now: Date = new Date()): SerializedQuote<T & { isStale: boolean; isExpired: boolean; lifecycleStep: string }> {
    const isExpired =
      !!quote.expiryDate &&
      new Date(quote.expiryDate).getTime() < now.getTime() &&
      quote.status !== 'ACCEPTED' &&
      !quote.invoiceId;
    let lifecycleStep: string = 'DRAFT';
    if (quote.invoice?.status === 'PAID') lifecycleStep = 'PAID';
    else if (quote.invoiceId) lifecycleStep = 'INVOICED';
    else if (quote.status === 'ACCEPTED') lifecycleStep = 'ACCEPTED';
    else if (quote.status === 'REJECTED') lifecycleStep = 'REJECTED';
    else if (quote.viewedAt && quote.status === 'SENT') lifecycleStep = 'VIEWED';
    else if (quote.status === 'SENT') lifecycleStep = 'SENT';
    return serializeQuote({
      ...quote,
      isStale: this.isStaleQuote(quote, now),
      isExpired,
      lifecycleStep,
    });
  }

  // ========== QUOTES ==========

  /** @param filter.contactId SWEEP-P0-SCOPES (BUG-030): only that contact's quotes, in this business. */
  async listQuotes(businessId: string, page = 1, pageSize = 50, filter: { contactId?: string } = {}) {
    page = Math.max(page, 1);
    pageSize = Math.min(Math.max(pageSize, 1), 100);
    const where = { businessId, deletedAt: null, ...(filter.contactId ? { contactId: filter.contactId } : {}) };
    const [data, total] = await Promise.all([
      this.host.prisma.client.quote.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        include: { contact: true, items: true, invoice: true },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.host.prisma.client.quote.count({ where }),
    ]);
    const now = new Date();
    return {
      // R0-CMF3 review (ST-CMF3-3): a legacy row's foreign contact reads null.
      // V1-52 review (SEC-V52-1): no row carries its viewToken (withoutViewToken).
      data: data.map((q) => withoutViewToken(this.decorateQuote(withTenantContact(q), now))),
      total,
      page,
      pageSize,
      totalPages: Math.ceil(total / pageSize),
    };
  }

  /**
   * R2: returns SENT quotes that have been sitting `daysThreshold` days
   * without a view/accept/reject. R3 consumes this for the Action Queue.
   */
  async getStaleQuotes(businessId: string, daysThreshold = (this.host.constructor as typeof CommerceService).QUOTE_STALE_DAYS) {
    const now = new Date();
    const cutoff = new Date(now.getTime() - daysThreshold * 24 * 60 * 60 * 1000);
    const candidates = await this.host.prisma.client.quote.findMany({
      where: {
        businessId,
        deletedAt: null,
        status: 'SENT',
        viewedAt: null,
        acceptedAt: null,
        rejectedAt: null,
        sentAt: { lte: cutoff },
      },
      include: { contact: true, items: true, invoice: true },
      orderBy: { sentAt: 'asc' },
    });
    // R3: filter out quotes that were nudged within the last
    // QUOTE_STALE_DAYS so we don't keep re-surfacing the same row in
    // the Action Queue every day.
    const stale = candidates.filter((q) => {
      if (!q.lastFollowUpAt) return true;
      const lastFollowUp = new Date(q.lastFollowUpAt);
      return lastFollowUp.getTime() <= cutoff.getTime();
    });
    // R0-CMF3 review (ST-CMF3-3): a legacy row's foreign contact reads null,
    // and its quote.stale event carries neither that contact nor its id.
    const decoratedRows = stale.map((q) => {
      const decorated = this.decorateQuote(withTenantContact(q), now);
      const reference = q.lastFollowUpAt && new Date(q.lastFollowUpAt) > new Date(q.sentAt!)
        ? new Date(q.lastFollowUpAt)
        : new Date(q.sentAt!);
      const daysSinceSent = Math.floor((now.getTime() - reference.getTime()) / (1000 * 60 * 60 * 24));
      const served = { ...decorated, daysSinceSent };
      return { served, event: forQuoteEvent(q, served) };
    });
    // Emit one canonical quote.stale event per stale row so the Action
    // Queue / notification consumers can pick them up. Idempotency is
    // delegated to the caller (typically a once-per-day scheduled scan)
    // so we never silently swallow events here.
    for (const { event } of decoratedRows) {
      this.host.events.emit('quote.stale', {
        quote: event,
        businessId,
        sentAt: event.sentAt ?? now,
        daysSinceSent: event.daysSinceSent,
      } as unknown as QuoteStalePayload);
    }
    // V1-52 review (SEC-V52-1): the revenue:read stale list serves no viewToken;
    // the quote.stale events above keep the quote as before.
    return decoratedRows.map(({ served }) => withoutViewToken(served));
  }

  /**
   * R3: stamp a follow-up timestamp on a quote so it's no longer
   * considered stale until it ages another QUOTE_STALE_DAYS without
   * progress. Returns the updated quote.
   */
  async markQuoteFollowedUp(params: {
    quoteId: string;
    businessId: string;
    actorId?: string | null;
  }) {
    const existing = await this.host.prisma.client.quote.findFirst({
      where: { id: params.quoteId, businessId: params.businessId, deletedAt: null },
      select: { id: true, status: true, contactId: true },
    });
    if (!existing) throw new NotFoundException('Quote not found');
    if (existing.status !== 'SENT') {
      throw new BadRequestException(`Quote is ${existing.status} — only SENT quotes can be followed up`);
    }
    const now = new Date();
    const updated = await this.host.prisma.client.quote.update({
      where: { id: params.quoteId },
      data: { lastFollowUpAt: now },
      include: { contact: true, items: true, invoice: true },
    });
    // R0-CMF3 review (ST-CMF3-3): a legacy row's foreign contact reads null,
    // and nothing is logged against it under this tenant.
    const contactId = hasForeignContact(updated) ? null : existing.contactId;
    if (contactId) {
      await this.host.crm.logContactEvent({
        businessId: params.businessId,
        contactId,
        type: 'quote.follow_up_sent',
        data: { quoteId: params.quoteId, followUpAt: now.toISOString() },
        actorType: params.actorId ? 'USER' : 'SYSTEM',
        actorId: params.actorId ?? undefined,
        source: 'commerce',
      }).catch(() => undefined);
    }
    return this.decorateQuote(withTenantContact(updated), now);
  }

  /**
   * Server-side read by id alone. NOT tenant-bound: it returns any tenant's
   * quote in the full operator shape, DRAFT included, so a caller holding a
   * tenant must read `getQuoteForBusiness` below instead. No HTTP route serves it as
   * a read any more: the bare-id GET /commerce/quotes/:quoteId answers 404 for
   * every id (R0-PC-01). Remaining callers: the controller's sendQuoteEmail
   * (compares businessId after the read) and the KEY commerce adapter's
   * getQuoteStatus, which does not bind input.businessId yet (ST-PC01-1,
   * follow-up packet: that file is outside the R0-PC-01 write set).
   */
  async getQuote(quoteId: string) {
    const quote = await this.host.prisma.client.quote.findUnique({
      where: { id: quoteId },
      include: OPERATOR_QUOTE_INCLUDE,
    });
    if (!quote) return null;
    return this.decorateQuote(toOperatorQuote(quote));
  }

  /**
   * R0-PC-01 — the operator quote detail read behind
   * GET /commerce/businesses/:businessId/quotes/:quoteId. Same operator shape
   * as `getQuote`, bound to the tenant the guards admitted: a cross-tenant id,
   * an unknown id and a soft-deleted row all read as absent, which the
   * controller turns into one 404. No status gate — the operator opens DRAFT.
   * A read stamps nothing (no viewedAt, no event): only the signed-token
   * route records a customer view. It serves no viewToken (V1-52 review
   * SEC-V52-1, withoutViewToken): the route is revenue:read, and the KEY
   * adapter's getQuoteStatus hands this shape to the assistant.
   */
  async getQuoteForBusiness(quoteId: string, businessId: string) {
    const quote = await this.host.prisma.client.quote.findFirst({
      where: { id: quoteId, businessId, deletedAt: null },
      include: OPERATOR_QUOTE_INCLUDE,
    });
    if (!quote) return null;
    return withoutViewToken(this.decorateQuote(toOperatorQuote(quote)));
  }

  // ----- R2: public quote-view + accept/reject by signed token -----

  // R0-CMF3 review (ST-CMF3-2): the token holder reads the same customer fields
  // as before, joined with the contact's businessId so that a legacy quote
  // pointing at another tenant's contact reads contact null.
  async getQuoteByToken(token: string) {
    if (!token) return null;
    const quote = await this.host.prisma.client.quote.findUnique({
      where: { viewToken: token },
      include: {
        contact: { select: OPERATOR_QUOTE_CONTACT_JOIN },
        items: true,
        invoice: { select: { id: true, invoiceNumber: true, status: true, total: true } },
        business: {
          select: {
            id: true,
            name: true,
            logoUrl: true,
            address: true,
            phone: true,
            email: true,
            website: true,
            primaryColor: true,
            vatNumber: true,
          },
        },
      },
    });
    if (!quote || quote.deletedAt) return null;
    const vat = visibleVatNumber(quote.business?.vatNumber, quote.taxAmount);
    const business = quote.business
      ? {
          id: quote.business.id,
          name: quote.business.name,
          logoUrl: quote.business.logoUrl,
          address: quote.business.address,
          phone: quote.business.phone,
          email: quote.business.email,
          website: quote.business.website,
          primaryColor: quote.business.primaryColor,
          ...(vat ? { vatNumber: vat } : {}),
        }
      : null;
    // V1-QUOTE-CHAIN-finish (review SEC-5): the version of the terms this view
    // shows; the customer's accept sends it back (respondToQuoteByToken).
    return {
      ...this.decorateQuote(toOperatorQuote({ ...quote, business })),
      termsVersion: quoteTermsVersion(quote),
    };
  }

  async markQuoteViewedByToken(token: string, visitorId?: string | null) {
    const quote = await this.host.prisma.client.quote.findUnique({
      where: { viewToken: token },
      select: {
        id: true,
        businessId: true,
        status: true,
        viewedAt: true,
        deletedAt: true,
        contactId: true,
      },
    });
    if (!quote || quote.deletedAt) return null;
    // Only flip the first time someone views it; later visits are no-ops
    // so we never spam quote.viewed events.
    if (quote.viewedAt || quote.status !== 'SENT') {
      return this.host.getQuoteByToken(token);
    }
    const now = new Date();
    const updated = await this.host.prisma.client.quote.update({
      where: { id: quote.id },
      data: { viewedAt: now },
      include: { contact: true },
    });
    // R0-CMF3 review (CR-CMF3-1): a legacy quote pointing at another tenant's
    // contact emits quote.viewed without that contact or its id, and nothing
    // is logged or attached to it under this tenant.
    const eventQuote = forQuoteEvent(updated, withTenantContact(updated));
    this.host.events.emit('quote.viewed', {
      quote: eventQuote,
      businessId: quote.businessId,
      viewedAt: now,
      source: 'public',
    } as QuoteViewedPayload);
    if (eventQuote.contactId) {
      await this.host.crm.logContactEvent({
        businessId: quote.businessId,
        contactId: eventQuote.contactId,
        type: 'quote.viewed',
        data: { quoteId: quote.id, source: 'public' },
        actorType: 'SYSTEM',
        source: 'commerce',
      });
      if (visitorId) {
        await this.host.publicEvents
          .attachVisitorToContact({
            businessId: quote.businessId,
            contactId: eventQuote.contactId,
            visitorId,
            sourceDetail: `quote:${quote.id}`,
          })
          .catch(() => undefined);
      }
    }
    this.host.statsCache.invalidateCache(quote.businessId);
    return this.host.getQuoteByToken(token);
  }

  /**
   * The customer's decision through the signed link. V1-QUOTE-CHAIN-finish
   * (review SEC-5): an accept must carry `termsVersion`, the quoteTermsVersion
   * the signed-token view served (400 quote_terms_version_required without
   * one), and is recorded only while the quote's terms are still those (409
   * quote_terms_changed otherwise, nothing written): acceptance means agreement
   * to the stored terms, which convert {} then invoices (V1-51). A reject
   * needs no version: refusing an offer binds the customer to nothing.
   */
  async respondToQuoteByToken(
    token: string,
    decision: 'accept' | 'reject',
    reason?: string,
    visitorId?: string | null,
    termsVersion?: unknown,
  ) {
    const quote = await this.host.prisma.client.quote.findUnique({
      where: { viewToken: token },
      select: {
        id: true,
        businessId: true,
        status: true,
        invoiceId: true,
        deletedAt: true,
        expiryDate: true,
        contactId: true,
      },
    });
    if (!quote || quote.deletedAt) {
      throw new NotFoundException('Quote not found');
    }
    if (quote.invoiceId) {
      throw new BadRequestException('This quote has already been converted to an invoice.');
    }
    // Only quotes the business has explicitly sent can be acted on via
    // the public link — a draft (or already-decided) quote must not be
    // accepted/rejected by a token holder.
    if (quote.status !== 'SENT') {
      if (quote.status === 'ACCEPTED' || quote.status === 'REJECTED') {
        throw new BadRequestException(`This quote has already been ${quote.status.toLowerCase()}.`);
      }
      throw new BadRequestException('This quote is not available for a response yet.');
    }
    if (quote.expiryDate && new Date(quote.expiryDate).getTime() < Date.now()) {
      throw new BadRequestException('This quote has expired and can no longer be responded to.');
    }
    if (decision === 'accept' && (typeof termsVersion !== 'string' || termsVersion.length === 0)) {
      throw quoteTermsVersionRequired();
    }
    const target: 'ACCEPTED' | 'REJECTED' = decision === 'accept' ? 'ACCEPTED' : 'REJECTED';
    const result = await this.host.updateQuoteStatus({
      quoteId: quote.id,
      status: target,
      source: 'public',
      reason: reason ?? null,
      ...(decision === 'accept' ? { termsVersion: termsVersion as string } : {}),
    });
    // Stitch the public visitor cookie onto the quote's contact so first-touch
    // attribution (firstSource / utmMedium / utmCampaign / firstReferrer /
    // firstLandingPath) lands on the Contact even though it was originally
    // created internally without a visitorId. R0-CMF3 review (ST-CMF3-2):
    // updateQuoteStatus reads a foreign contact (a legacy row) as null, and no
    // visitor is attached to it under this tenant.
    if (visitorId && quote.contactId && result.contact) {
      await this.host.publicEvents
        .attachVisitorToContact({
          businessId: quote.businessId,
          contactId: quote.contactId,
          visitorId,
          sourceDetail: `quote:${quote.id}`,
        })
        .catch(() => undefined);
    }
    // R0-CMF3 review (ST-CMF3-2): the anonymous token holder received the
    // whole Contact row (phone, internal notes, owner, visibility). The answer
    // now carries the customer fields the signed-token view serves (name and
    // email), and null for a foreign contact.
    return toOperatorQuote(result);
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
    // V1-45 (M22): a retry with a used key is answered before anything else runs.
    const claim = createClaim('quote', input.idempotencyKey, {
      contactId: input.contactId ?? null,
      items: createLinesMaterial(input.items),
      currency: input.currency ?? null,
      expiryDate: createDateMaterial(input.expiryDate),
      taxRate: input.taxRate ?? null,
      discountType: input.discountType ?? null,
      discountValue: input.discountValue ?? null,
      notes: input.notes ?? null,
      quoteNumber: input.quoteNumber ?? null,
      ...createActorMaterial(input.actorUserId),
    });
    const loadCreated = async (id: string) => {
      const row = await this.host.prisma.client.quote.findFirst({
        where: { id, businessId: input.businessId },
        include: { items: true, contact: true },
      });
      return row ? serializeQuote(row) : null;
    };
    const prior = claim ? await this.host.usedCreateSlot(input.businessId, 'quote', claim, loadCreated) : null;
    if (prior) return prior;

    // V1-51 review (SEC-V51-1): the discount is checked as it is priced below
    // (no type = a percentage). A typeless discountValue 150 passed the check,
    // which caps only an explicit PERCENT, and stored a quote of -50.
    this.host.validateTaxAndDiscount(input.taxRate, input.discountValue, quotePricedDiscountType(input.discountType));
    // R0-27 review (ST-27-2): the contact was bound with no tenant check, so
    // bizA's contactId under bizB's path created bizB's quote linked to (and
    // echoing) bizA's contact, and converting it created an Invoice bound to
    // that contact. Resolve it inside the tenant before anything is written.
    // W3-D64-COMMERCE-CREATE (D-64, D-88): and one the acting member may open.
    const memberClause = await this.host.memberContactClause(input.businessId, input.actorUserId);
    const contactId = await this.host.assertContactInBusiness(input.contactId, input.businessId, memberClause);
    // V1-53: at least one line, each product inside the tenant (404).
    await this.assertQuoteLines(input.items, input.businessId);
    const taxRate = input.taxRate ?? 0;
    const discountValue = input.discountValue ?? 0;
    // V1-22 (D-13): in integer cents. A discount type other than FIXED is a
    // percentage here, as it was.
    const amounts = computeDocumentAmounts({
      lines: input.items.map((item) => lineAmount(item.quantity, item.unitPrice)),
      taxRate,
      discountType: input.discountType === 'FIXED' ? 'FIXED' : 'PERCENT',
      discountValue,
    });
    const { subtotal, taxAmount, discountAmount, total } = amounts;
    this.assertQuoteAmounts(subtotal, total);
    // U03 (Engine E03): enforce server-authoritative discount policy ceiling.
    await assertDiscountAuthorizedByPolicy(this.host.prisma.client, {
      businessId: input.businessId,
      actorUserId: input.actorUserId,
      discountType: input.discountType === 'FIXED' ? 'FIXED' : 'PERCENT',
      discountValue,
      subtotal,
      discountAmount,
    });
    // V1-37 (D-13): the business currency unless one is named; checked before any write.
    const currency = await this.host.documentCurrency(input.businessId, input.currency);

    // R2: viewToken is intentionally NOT generated at draft time. The
    // public accept/reject URL is minted only when the quote is sent so
    // pre-send drafts can never be acted on via a leaked link.
    // V1-53: the only unique index a new quote can hit is
    // (businessId, quoteNumber): its P2002 is a 409, not a 500.
    // V1-43 (D-15): a number the caller names is kept as given (and a taken
    // one is that 409); otherwise the business's next number is drawn in this
    // create's own transaction, and a collision is retried with the following.
    // V1-45: with a key, its slot is taken first in the same transaction (see createInvoice).
    const create = () => this.host.prisma.client.$transaction(async (tx) => {
      if (claim) await this.host.claimCreateSlot(tx, input.businessId, claim);
      const created = await tx.quote.create({
        data: {
          businessId: input.businessId,
          contactId,
          quoteNumber: input.quoteNumber ?? (await allocateDocumentNumber(tx, input.businessId, 'quote')),
          status: 'DRAFT',
          issueDate: new Date(),
          expiryDate: input.expiryDate ? new Date(input.expiryDate) : null,
          subtotal,
          taxRate,
          taxAmount,
          discountType: input.discountType ?? null,
          discountValue,
          discountAmount,
          total,
          currency,
          notes: input.notes ?? null,
          items: {
            create: input.items.map((item, i) => ({
              description: item.description,
              quantity: item.quantity,
              unitPrice: item.unitPrice,
              total: item.total != null ? roundMoney(item.total) : amounts.lineTotals[i],
              productId: item.productId || null,
            })),
          },
        },
        include: { items: true, contact: true },
      });
      if (claim) await this.host.settleCreateSlot(tx, input.businessId, claim, { quoteId: created.id });
      return created;
    });
    let quote: Awaited<ReturnType<typeof create>>;
    try {
      quote = await (input.quoteNumber != null ? create() : retryDocumentNumber('quote', create)).catch((err: unknown) => {
        if ((err as { code?: string } | null)?.code === 'P2002') throw quoteNumberTaken();
        throw err;
      });
    } catch (err) {
      if (claim && err instanceof CreateSlotTaken) return this.host.takenCreateSlot(input.businessId, 'quote', claim, loadCreated);
      throw err;
    }
    const serialized = serializeQuote(quote);
    // W3-V1-45c-EVENT-REPLAY review CR-V45c-1: the create that wrote it claims its one event too.
    if (claim) this.host.withCreateEventClaim(serialized, input.businessId, claim);
    this.host.events.emit('quote.created', { quote: serialized, businessId: input.businessId } as unknown as QuoteCreatedPayload);
    if (input.contactId) {
      await this.host.crm.logContactEvent({
        businessId: input.businessId,
        contactId: input.contactId,
        type: 'quote.created',
        data: { quoteId: serialized.id, total: serialized.total, currency: serialized.currency },
        actorType: 'SYSTEM',
        source: 'commerce',
      });
    }
    this.host.statsCache.invalidateCache(input.businessId);
    return serialized;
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
    const quote = await this.host.prisma.client.quote.findFirst({
      where: { id: input.quoteId, businessId: input.businessId },
    });
    if (!quote) {
      throw quoteNotFound();
    }
    this.host.validateTaxAndDiscount(input.taxRate, input.discountValue, input.discountType);
    // V1-51 review (SEC-V51-2): a converted quote, and an accepted one, are
    // final (409, nothing written). Only ACCEPTED with an invoice was refused
    // (as a plain Error, 500), so an operator could change an accepted quote's
    // tax or discount and convert {} invoiced terms the customer never saw.
    if (isConvertedQuote(quote)) {
      throw quoteAlreadyConverted();
    }
    if (quote.status === 'ACCEPTED') {
      throw quoteAlreadyAccepted();
    }

    const updateData: any = {};
    // R0-27 review (ST-27-2): same tenant check as quote create, before any write.
    if (input.contactId) {
      // FOLLOW3-D6 (D-64): a new contact must be one the editing member may
      // open. The stored one is not re-judged (review CR-D6-2): every web edit
      // (Extend expiry, the composer) sends it back, and refusing it would
      // block a notes or dates edit of a quote already bound to a contact the
      // member cannot open, which the same PATCH without contactId allows.
      const memberClause =
        input.contactId === quote.contactId ? undefined : await this.host.memberContactClause(input.businessId, input.actorUserId);
      updateData.contactId = await this.host.assertContactInBusiness(input.contactId, input.businessId, memberClause);
    }
    // V1-37 (D-13): a named currency is held to the create rule, upper-cased.
    if (input.currency) updateData.currency = await this.host.documentCurrency(input.businessId, input.currency);
    if (input.expiryDate !== undefined) {
      updateData.expiryDate = input.expiryDate ? new Date(input.expiryDate) : null;
    }
    if (input.notes !== undefined) updateData.notes = input.notes;
    // V1-53: replacement lines obey the create rules (at least one, each
    // product inside the tenant), checked before anything is written.
    // FU-QUOTE-EDIT-SAVE (B1): the editor sends every line back, so a line that
    // keeps a product this quote already holds is not refused because the
    // product was archived since; a new or changed productId is checked as on
    // create.
    const storedItems = await this.host.prisma.client.quoteItem.findMany({ where: { quoteId: input.quoteId } });
    if (input.items !== undefined) {
      await this.assertQuoteLines(input.items, input.businessId, new Set(lineProductIds(storedItems)));
    }

    // Get items for recalculating totals
    const currentItems = input.items ?? storedItems;
    // V1-22 (D-13): each line is quantity x unitPrice in cents, as stored below.
    const lineTotals = currentItems.map((item) => lineAmount(item.quantity, Number(item.unitPrice)));

    // Handle tax/discount updates
    const taxRate = input.taxRate ?? quote.taxRate ?? 0;
    const discountType = input.discountType ?? quote.discountType;
    const discountValue = input.discountValue ?? (quote.discountValue != null ? Number(quote.discountValue) : 0);
    // V1-51 review (CR51-1): the resolved values are checked as they are priced,
    // before anything is written. A PATCH of { discountType: 'PERCENT' } alone
    // turned a stored FIXED 150 into an uncapped PERCENT 150 (a negative quote).
    this.host.validateTaxAndDiscount(taxRate, discountValue, quotePricedDiscountType(discountType));

    const { subtotal, taxAmount, discountAmount, total } = computeDocumentAmounts({
      lines: lineTotals,
      taxRate,
      discountType: discountType === 'FIXED' ? 'FIXED' : 'PERCENT',
      discountValue,
    });
    this.assertQuoteAmounts(subtotal, total);
    if (input.discountType !== undefined || input.discountValue !== undefined) {
      // U03 (Engine E03): enforce server-authoritative discount policy ceiling on discount edits.
      await assertDiscountAuthorizedByPolicy(this.host.prisma.client, {
        businessId: input.businessId,
        actorUserId: input.actorUserId,
        discountType: discountType === 'FIXED' ? 'FIXED' : 'PERCENT',
        discountValue,
        subtotal,
        discountAmount,
      });
    }

    updateData.subtotal = subtotal;
    updateData.taxRate = taxRate;
    updateData.taxAmount = taxAmount;
    updateData.discountType = discountType;
    updateData.discountValue = discountValue;
    updateData.discountAmount = discountAmount;
    updateData.total = total;
    // Every edit writes the quote row, so its updatedAt moves with any change
    // to its terms, lines included (the public accept compares it, SEC-5).
    updateData.updatedAt = new Date();

    // V1-QUOTE-CHAIN-finish (review SEC-1): the write is a compare-and-set on
    // the quote as read above. It was by id alone, so an edit that read a SENT
    // quote overwrote the price, tax and lines of a quote the customer accepted
    // (or the operator converted) in between, and convert {} then invoiced
    // terms nobody accepted. The quote row is written first, conditional on
    // the status, no invoice, not deleted and the updatedAt it was read with:
    // an UPDATE that waits on a concurrent accept, convert or delete re-reads
    // the row once that commits and matches nothing, and the transaction
    // writes no line. The lines are replaced in the same transaction, while
    // the row lock is held (V1-53: never a quote left with no lines), and the
    // answer for a miss is read from the quote as it now stands.
    // R0-04 review (ST-R004-1): a legacy quote can still point at another
    // tenant's contact; the response never carries that row, and the events
    // carry neither the row nor its id (R0-CMF3 review).
    const row = await this.host.prisma.client
      .$transaction(async (tx) => {
        const won = await tx.quote.updateMany({
          where: {
            id: input.quoteId,
            businessId: input.businessId,
            status: quote.status,
            invoiceId: null,
            deletedAt: null,
            updatedAt: quote.updatedAt,
          },
          data: updateData as Prisma.QuoteUncheckedUpdateManyInput,
        });
        if (won.count !== 1) throw new QuoteEditRaceLost();
        if (input.items) {
          await tx.quoteItem.deleteMany({ where: { quoteId: input.quoteId } });
          await tx.quoteItem.createMany({
            data: input.items.map((item, i) => ({
              quoteId: input.quoteId,
              description: item.description,
              quantity: item.quantity,
              unitPrice: item.unitPrice,
              // V1-22 (D-13): the line in cents, as priced above.
              total: lineTotals[i],
              productId: item.productId || null,
            })),
          });
        }
        return tx.quote.findUniqueOrThrow({ where: { id: input.quoteId }, include: { items: true, contact: true } });
      })
      .catch(async (err: unknown) => {
        if (!(err instanceof QuoteEditRaceLost)) throw err;
        const now = await this.host.prisma.client.quote.findFirst({ where: { id: input.quoteId, businessId: input.businessId } });
        if (!now) throw quoteNotFound();
        if (isConvertedQuote(now)) throw quoteAlreadyConverted();
        if (now.status === 'ACCEPTED') throw quoteAlreadyAccepted();
        throw new ConflictException({
          code: 'quote_changed',
          message: 'The quote changed while it was being edited. Reload it and edit it again.',
          quoteStatus: now.status,
        });
      });
    const updated = serializeQuote(withTenantContact(row));
    const eventQuote = forQuoteEvent(row, updated);
    const prevExp = quote.expiryDate ? new Date(quote.expiryDate).getTime() : null;
    const newExp = updated.expiryDate ? new Date(updated.expiryDate).getTime() : null;
    if (input.expiryDate !== undefined && prevExp !== newExp) {
      this.host.events.emit('quote.expiry_changed', {
        quote: eventQuote,
        businessId: input.businessId,
        previousExpiryDate: quote.expiryDate ?? null,
      });
    }
    this.host.events.emit('quote.updated', { quote: eventQuote, businessId: input.businessId });
    this.host.statsCache.invalidateCache(input.businessId);
    return updated;
  }

  async deleteQuote(quoteId: string, businessId: string) {
    const quote = await this.host.prisma.client.quote.findFirst({
      where: { id: quoteId, businessId },
    });
    if (!quote) {
      throw quoteNotFound();
    }
    // V1-53: a converted quote is a 409 (it was a plain Error, 500). Converted
    // as V1-50 reads it: an invoice linked, or a converted status.
    if (isConvertedQuote(quote)) {
      throw quoteConvertedNotDeletable();
    }
    // V1-53 review (SEC-V53-2): the write carries the checks above as its own
    // condition. It was by id alone, so a delete that read the quote before a
    // concurrent convert linked its invoice soft-deleted a converted quote
    // (both answered success, and quote.deleted was emitted for it). The
    // UPDATE re-reads the row once a concurrent writer commits: a row that
    // no longer matches (linked, given a converted status, or deleted) is not
    // written, and the answer is read from the row as it now stands.
    const result = await this.host.prisma.client.quote
      .update({
        // (invoiceId is a unique field, so its null condition goes in AND.)
        where: {
          id: quoteId,
          AND: [{ businessId, deletedAt: null, invoiceId: null, status: { notIn: CONVERTED_QUOTE_STATUSES } }],
        },
        data: { deletedAt: new Date() },
      })
      .catch(async (err: unknown) => {
        if ((err as { code?: string } | null)?.code !== 'P2025') throw err;
        const now = await this.host.prisma.client.quote.findFirst({ where: { id: quoteId, businessId } });
        if (now && isConvertedQuote(now)) throw quoteConvertedNotDeletable();
        throw quoteNotFound();
      });
    this.host.events.emit('quote.deleted', { businessId, quoteId });
    this.host.statsCache.invalidateCache(businessId);
    return serializeQuote(result);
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
    const quote = await this.host.prisma.client.quote.findFirst({
      where: { id: input.quoteId, businessId: input.businessId, deletedAt: null },
      include: { items: true },
    });
    if (!quote) {
      throw quoteNotFound();
    }
    if (isConvertedQuote(quote)) {
      // V1-51: a repeated convert is a conflict with the stored state (409),
      // not a server error; same code as the status route's refusal (V1-50).
      // V1-53: checked first, so a converted quote stored with a converted
      // status (INVOICED, PAID, CONVERTED) answers this, not quote_not_accepted.
      throw quoteAlreadyConverted();
    }
    if (quote.status !== 'ACCEPTED') {
      // V1-53: a state conflict (409), not a server error (500).
      throw quoteNotAccepted(quote.status);
    }

    this.host.validateTaxAndDiscount(input.taxRate, input.discountValue, input.discountType);
    // V1-51 (M20, IV-P08): by default the invoice carries the tax and the
    // discount of the quote the customer accepted. The rate used to be
    // `input.taxRate ?? 0` and the discount came from the body only, so an
    // empty body (KEY's commerce_convert_quote, any API caller) invoiced an
    // accepted 112.50 (100 + 12.5%) at 100.00. A body value still overrides:
    // taxRate on its own (an explicit 0 is honoured), the discount as a pair
    // (a body that names either discountType or discountValue replaces the
    // quote's discount; discountValue 0 clears it). The quote's discount is
    // read as createQuote/updateQuote priced it: FIXED, else a percentage.
    // V1-53 review (CR-V53-4): a body discountValue with no type (null, which
    // the DTO's IsOptional lets through, or omitted) is priced as a percentage,
    // like the quote's own (quotePricedDiscountType), and so checked with the
    // 100% cap below. It was written as a typeless discount, uncapped and not
    // applied (discountAmount 0), which an invoice edit that later named a type
    // turned into a negative total.
    const taxRate = input.taxRate ?? quote.taxRate ?? 0;
    const bodyDiscount = input.discountType !== undefined || input.discountValue !== undefined;
    const discountValue = bodyDiscount ? input.discountValue ?? null : (quote.discountValue != null ? Number(quote.discountValue) : null);
    const discountType: 'PERCENT' | 'FIXED' | null = bodyDiscount
      ? discountValue
        ? quotePricedDiscountType(input.discountType)
        : input.discountType ?? null
      : discountValue
        ? quotePricedDiscountType(quote.discountType)
        : null;
    // V1-51 review (SEC-V51-1 / CR51-1): the values carried from the quote are
    // checked like the body's. A stored discount with no type (priced as an
    // uncapped percentage before the repair) reached the invoice as PERCENT 150,
    // a negative total that issues with no AR (RR27-DISC, ST-27-3).
    this.host.validateTaxAndDiscount(taxRate, discountValue ?? undefined, discountType ?? undefined);
    // D-13 / V1-22, merged with V1-51 (CR51-2): the invoice is priced with the
    // formula every quote and invoice is priced with (computeDocumentAmounts:
    // lines in cents, tax and discount each rounded to cents, total their sum),
    // from the carried tax and discount above. A quote priced by createQuote or
    // updateQuote therefore converts to its accepted total to the cent, and
    // subtotal + tax - discount = total exactly. The quote's stored line totals
    // (legacy rows may hold the raw float product) are read in cents.
    const amounts = computeDocumentAmounts({
      lines: quote.items.map((item) => Number(item.total)),
      taxRate,
      discountType,
      discountValue,
    });
    const { subtotal, taxAmount, discountAmount, total } = amounts;
    // R0-27 review (ST-27-3): the converted invoice obeys the same amount rules
    // as a created one (no FIXED discount above the subtotal, no amount the
    // ledger cannot hold).
    this.host.assertInvoiceAmounts({ subtotal, total, discountType, discountValue });
    // V1-51 review (SEC-V51-1): no invoice total is negative. RevenuePostingService
    // posts no AR for a total that is not positive, so a negative invoice could
    // be issued with no ledger entry. A stored quote can still sum below zero
    // (quote lines carry no price floor).
    if (total < 0) {
      throw new BadRequestException('Invoice total cannot be negative');
    }
    // R0-27 review (ST-27-2): the invoice inherits the quote's contact. A quote
    // written before quote create/update checked the tenant can still hold a
    // foreign (or since deleted) contact; it must not become an Invoice bound
    // to it. Same 404 as invoice create, and nothing is written.
    // W3-D64-COMMERCE-CREATE (D-64, D-88): nor become one for a member who
    // cannot open that contact (the invoice answers it, projected).
    const memberClause = await this.host.memberContactClause(input.businessId, input.actorUserId);
    await this.host.assertContactInBusiness(quote.contactId, input.businessId, memberClause);
    // V1-53 review (SEC-V53-3): so is a stored line's product (404, nothing written).
    await this.assertStoredLineProductsInBusiness(quote.items, input.businessId);

    // R2: do the invoice insert + the quote.invoiceId backlink in a single
    // transaction so we never end up with a quote that thinks it was
    // converted but no invoice (or an invoice that has no parent quote).
    // V1-51: two concurrent converts both pass the invoiceId check above; the
    // loser's insert hits the unique Invoice.quoteId once the winner commits,
    // and answers the same 409 as a sequential repeat.
    // V1-43 (D-15): the invoice takes the business's next number inside this
    // transaction; a number collision reruns the whole transaction.
    const invoice = await retryDocumentNumber('invoice', () => this.host.prisma.client.$transaction(async (tx) => {
      const created = await tx.invoice.create({
        data: {
          businessId: quote.businessId,
          contactId: quote.contactId,
          invoiceNumber: await allocateDocumentNumber(tx, quote.businessId, 'invoice'),
          status: 'DRAFT',
          issueDate: new Date(),
          dueDate: input.dueDate ? new Date(input.dueDate) : null,
          subtotal,
          taxRate,
          taxAmount,
          discountType,
          discountValue,
          discountAmount,
          total,
          currency: quote.currency,
          notes: input.notes ?? null,
          quoteId: quote.id,
          items: {
            create: quote.items.map((item, i) => ({
              description: item.description,
              quantity: item.quantity,
              unitPrice: Number(item.unitPrice),
              total: amounts.lineTotals[i],
              productId: item.productId ?? null,
            })),
          },
        },
        include: { items: true, contact: true },
      });
      // V1-53 review (SEC-V53-2): the backlink is written only to a quote that
      // is still live and unlinked. It was by id alone, so a convert that read
      // the quote before a concurrent delete committed linked an invoice to a
      // soft-deleted quote (both answered success). This UPDATE waits for that
      // delete and then matches no row; the invoice is rolled back.
      const linked = await tx.quote.updateMany({
        where: { id: quote.id, businessId: input.businessId, deletedAt: null, invoiceId: null },
        data: { invoiceId: created.id },
      });
      if (linked.count !== 1) throw new QuoteConvertRaceLost();
      return serializeInvoice(created);
    })).catch(async (err: unknown) => {
      if (err instanceof QuoteConvertRaceLost || (err as { code?: string } | null)?.code === 'P2002') {
        // The quote as it now stands (the read hides a deleted one).
        const now = await this.host.prisma.client.quote.findFirst({
          where: { id: quote.id, businessId: input.businessId },
          select: { invoiceId: true },
        });
        if (now?.invoiceId) throw quoteAlreadyConverted();
        if (!now) throw quoteNotFound();
      }
      throw err;
    });

    this.host.events.emit('quote.converted', { quote, invoice, businessId: quote.businessId } as unknown as QuoteConvertedPayload);
    this.host.events.emit('invoice.created', {
      invoice,
      businessId: quote.businessId,
      source: 'quote',
      quoteId: quote.id,
    } as unknown as InvoiceCreatedPayload);

    if (quote.contactId) {
      await this.host.crm.logContactEvent({
        businessId: quote.businessId,
        contactId: quote.contactId,
        type: 'invoice.created',
        data: { invoiceId: invoice.id, quoteId: quote.id, total: invoice.total },
        actorType: 'SYSTEM',
        source: 'commerce',
      });
    }

    this.host.statsCache.invalidateCache(input.businessId);
    return invoice;
  }
}
