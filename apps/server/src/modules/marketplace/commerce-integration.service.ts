import { Injectable, Inject, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { randomBytes } from 'crypto';
import { PrismaService } from '../../core/prisma/prisma.service';
import { runForTenant } from '../../core/tenant/tenant-context';
import { mergeOrderMetadataObject, removeOrderMetadataKeyIf, replaceOrderMetadataKeyIf, setOrderMetadataKeyOnce } from './order-metadata';
import { memberMayRecordPayments } from '../../core/domain/store-order-access';
import { roundMoney } from '../commerce/money';
import { CrmService } from '../crm/crm.service';
import { ExpensesService } from '../expenses/expenses.service';
import { TransactionalEmailService } from '../notifications/transactional-email.service';
import type { Prisma, SocialPost } from '@keyflow/db';
import { StoreOrderCreatedPayload, StoreOrderPaidPayload, StoreOrderShippedPayload, StoreOrderDeliveredPayload, StoreOrderCancelledPayload, StoreOrderRefundedPayload, InventoryLowPayload, InventoryOutPayload, PurchaseOrderReceivedPayload, PreorderDelayedPayload } from '../../core/event-bus/events.types';
import {
  CommerceIntegrationLifecycleDelegate,
  type CommerceIntegrationLifecycleHost,
  type LifecycleOrderLike,
  type PostPurchaseEmailPayload,
} from './delegates/commerce-integration-lifecycle.delegate';

interface OrderResolveContactLike {
  metadata?: unknown;
  customerEmail?: string | null;
  customerPhone?: string | null;
}

interface OrderRevenueItemLike {
  name?: string | null;
  product?: { name?: string | null } | null;
  unitPrice?: Prisma.Decimal | number | string | null;
  quantity?: number | null;
  total?: Prisma.Decimal | number | string | null;
}

interface OrderRevenueInputLike extends OrderResolveContactLike {
  id: string;
  orderNumber?: string | null;
  items?: OrderRevenueItemLike[];
  taxAmount?: Prisma.Decimal | number | string | null;
  discountAmount?: Prisma.Decimal | number | string | null;
  total?: Prisma.Decimal | number | string | null;
  currency?: string | null;
}

/** MarketplaceOrder.type of an order placed through the public storefront (StoreOrderService.createOrder). */
const STOREFRONT_ORDER_TYPE = 'STOREFRONT';

/**
 * R1-SEC-05 (P120): order statuses that are closed/reversed and must never
 * trigger revenue record creation or paid side effects on `store_order.paid`.
 */
const CLOSED_ORDER_STATUSES: ReadonlySet<string> = new Set(['CANCELLED', 'REFUNDED', 'VOID', 'VOIDED']);

/**
 * W11-SHIPPING-EXPENSE-ONCE (owner ruling D-126): the order metadata key that claims its shipping Expense, once per
 * order: { claim, at } while it is booked, then { claim, at, expenseId }.
 */
export const SHIPPING_EXPENSE_METADATA_KEY = 'shippingExpense';

/**
 * W11-SHIPPING-EXPENSE-ONCE (D-126; review SEC-SEO-1): a shipping Expense claim with no expenseId older than this was
 * left by a call that never finished (it died, or its booking failed and the claim could not be taken back), and the
 * next qualifying ship takes it over. A call that is alive is done well within it: its reads are single queries and
 * createExpense posts in one interactive transaction (Prisma's default 2 s wait for a connection and 5 s timeout).
 */
export const SHIPPING_EXPENSE_CLAIM_STALE_MS = 10 * 60_000;

/** The value of metadata.shippingExpense while a call books it; expenseId is added when it is recorded. */
type ShippingExpenseClaim = { claim: string; at: string };

/**
 * V1-85 (FU-MARKETPLACE-PAID-PAYMENT-ROW, P120; D-249/D-75): deterministic
 * Payment.providerPaymentId for a marketplace order paid revenue record,
 * scoped to businessId and orderId so retries/replays never duplicate rows.
 */
export function marketplaceOrderProviderPaymentId(businessId: string, orderId: string): string {
  return `marketplace_order_paid:${businessId}:${orderId}`;
}

/**
 * Derive a normalized lowercase Payment.method from a marketplace order's
 * stored paymentMethod, falling back cleanly to 'manual' when absent or blank
 * (including punctuation-only strings like '---').
 */
function deriveMarketplacePaymentMethod(raw: unknown): string {
  if (typeof raw !== 'string') return 'manual';
  const normalized = raw
    .trim()
    .toLowerCase()
    .replace(/[\s/-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return normalized || 'manual';
}

@Injectable()
export class CommerceIntegrationService {
  private readonly logger = new Logger(CommerceIntegrationService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(CrmService) private readonly crm: CrmService,
    @Inject(ExpensesService) private readonly expenses: ExpensesService,
    @Inject(TransactionalEmailService) private readonly emailService: TransactionalEmailService,
  ) {}

  private _lifecycleDelegate?: CommerceIntegrationLifecycleDelegate;
  private get lifecycleDelegate(): CommerceIntegrationLifecycleDelegate {
    return (this._lifecycleDelegate ??= new CommerceIntegrationLifecycleDelegate(this as unknown as CommerceIntegrationLifecycleHost));
  }

  /**
   * Resolve a contactId for an order using metadata links first, then falling
   * back to an email/phone lookup against the business's contacts.
   */
  private async resolveContactId(businessId: string, order: OrderResolveContactLike): Promise<string | null> {
    const meta = (order.metadata as Record<string, unknown> | null) ?? {};
    const metaContactId = (meta.links as Record<string, unknown> | undefined)?.contactId as string | undefined;
    if (metaContactId) return metaContactId;

    if (order.customerEmail) {
      const contact = await this.prisma.client.contact.findFirst({
        where: { businessId, emailNormalized: order.customerEmail.toLowerCase(), deletedAt: null },
        select: { id: true },
      });
      if (contact) return contact.id;
    }

    if (order.customerPhone) {
      const contact = await this.prisma.client.contact.findFirst({
        where: { businessId, phone: order.customerPhone, deletedAt: null },
        select: { id: true },
      });
      if (contact) return contact.id;
    }

    return null;
  }

  private async linkContactToOrder(businessId: string, orderId: string, contactId: string): Promise<void> {
    const order = await this.prisma.client.marketplaceOrder.findFirst({
      where: { id: orderId, businessId },
      select: { metadata: true },
    });
    if (!order) return;

    const meta = (order.metadata as Record<string, unknown>) ?? {};
    const links = (meta.links as Record<string, unknown>) ?? {};
    if (links.contactId === contactId) return;

    // W10-SOP-FIX (SOP-V4): links.contactId is written in one statement (order-metadata.ts). This listener runs on the
    // paid door's store_order.paid beside the routing listener and mark_paid's autoRouteOrder, and its copy of the
    // metadata, written back whole, undid the routing steps they appended meanwhile (and theirs undid this link).
    await mergeOrderMetadataObject(this.prisma.client, businessId, orderId, 'links', { contactId });
  }

  private async linkProjectToOrder(businessId: string, orderId: string, projectId: string): Promise<void> {
    const order = await this.prisma.client.marketplaceOrder.findFirst({
      where: { id: orderId, businessId },
      select: { metadata: true },
    });
    if (!order) return;

    const meta = (order.metadata as Record<string, unknown>) ?? {};
    const links = (meta.links as Record<string, unknown>) ?? {};
    if (links.projectId === projectId) return;

    // W10-SOP-FIX (SOP-V4): links.projectId in one statement, as linkContactToOrder writes links.contactId.
    await mergeOrderMetadataObject(this.prisma.client, businessId, orderId, 'links', { projectId });
  }

  private async createNotification(input: {
    businessId: string;
    type: string;
    title: string;
    body?: string;
    data?: Record<string, unknown>;
  }) {
    return this.prisma.client.notification.create({
      data: {
        businessId: input.businessId,
        type: input.type,
        title: input.title,
        body: input.body,
        data: input.data ?? undefined,
      },
    }).catch((e) => this.logger.error(`Failed to create notification: ${(e as Error).message}`));
  }

  @OnEvent('store_order.created')
  async handleOrderCreated(payload: StoreOrderCreatedPayload) {
    if (!payload?.businessId) return;
    return runForTenant(payload.businessId, async () => {
    try {
      const order = payload.order;
      if (!order.customerEmail && !order.customerPhone) return;

      const contact = await this.crm.findOrCreateContact(payload.businessId, {
        firstName: order.customerName?.split(' ')[0] ?? null,
        lastName: order.customerName?.split(' ').slice(1).join(' ') || null,
        email: order.customerEmail ?? null,
        phone: order.customerPhone ?? null,
        source: 'store_order',
        sourceDetail: `Order ${order.orderNumber ?? order.id}`,
        tags: ['customer', 'store-order'],
      });

      if (contact?.id) {
        await this.crm.logContactEvent({
          businessId: payload.businessId,
          contactId: contact.id,
          type: 'store_order.created',
          data: {
            orderId: order.id,
            orderNumber: order.orderNumber,
            total: Number(order.total),
            currency: order.currency,
            status: order.status,
          },
          actorType: 'SYSTEM',
          source: 'commerce',
        });

        await this.linkContactToOrder(payload.businessId, order.id, contact.id);
      }

      await this.createNotification({
        businessId: payload.businessId,
        type: 'store_order.created',
        title: 'New Store Order',
        body: `Order ${order.orderNumber ?? order.id} placed by ${order.customerName ?? 'Customer'} for ${order.currency} ${Number(order.total ?? 0).toFixed(2)}`,
        data: { orderId: order.id, orderNumber: order.orderNumber, total: Number(order.total) },
      });
    } catch (e) {
      this.logger.error(`[CommerceIntegration] store_order.created handler failed: ${(e as Error).message}`);
    }
    });
  }

  /**
   * `store_order.paid` says money arrived. For a storefront order that is
   * true only once StoreOrderService.completeCheckout has committed the
   * invoice, the SUCCESSFUL payment and its posting and set the order PAID;
   * that emission carries `invoiceId`. The stored order is read, not the
   * payload: a paid event for an order of another business, for a
   * storefront order that is not PAID (what CONFIRMED emitted before V1-18,
   * a queued copy of it, or a forged one), or for a storefront order set
   * PAID without completeCheckout's invoice (the marketplace fulfillOrder
   * 'mark_paid' and PATCH .../status 'paid' routes, which record no invoice
   * and no payment) writes nothing, so no invoice, no 'paid' tag, no paid
   * timeline event and no "payment received" notification follow from it.
   * W10-STORE-ORDER-PAID (V18-T2b, D-112): nor does one for an order of any
   * type that is not stored PAID.
   *
   * W10-STORE-ORDER-PAID review (SEC-SOP-3): a stored PAID alone is not a
   * recorded payment. Since D-112 the marketplace routes mark a STANDARD order
   * PAID only through the paid door (MarketplaceService.
   * recordPaymentThroughDoor), but a STANDARD order can still be stored PAID
   * with no checkout invoice: the Shopify sync writes PAID for an order paid
   * at Shopify, and rows written before D-112 exist. Such an order's paid
   * event is no longer emitted: store_order.paid comes from the paid door
   * only (completeCheckout, with its invoice), and the marketplace status
   * route, which emitted it on every PATCH 'paid' (any member) and so
   * replayed this handler's invoice, notification and timeline event, emits
   * it no more (MarketplaceService.emitOrderLifecycleEvent).
   */
  @OnEvent('store_order.paid')
  async handleOrderPaid(payload: StoreOrderPaidPayload & { invoiceId?: string | null }) {
    if (!payload?.businessId) return;
    return runForTenant(payload.businessId, async () => {
    try {
      const order = payload.order;
      if (!order?.id) return;

      const stored = await this.prisma.client.marketplaceOrder.findFirst({
        where: { id: order.id, businessId: payload.businessId },
        select: {
          type: true,
          status: true,
          paymentStatus: true,
          orderNumber: true,
          paymentMethod: true,
          paymentRef: true,
          currency: true,
          total: true,
          subtotal: true,
          taxAmount: true,
          discountAmount: true,
        },
      });
      if (!stored) {
        this.logger.warn(`[CommerceIntegration] store_order.paid names order ${order.id}, not found in business ${payload.businessId}; ignored`);
        return;
      }
      // W10-STORE-ORDER-PAID (V18-T2b, review STL-SEC-2 / CR-W9SPL-1; D-112): every order type is acted on only when
      // stored PAID. PATCH .../status 'paid' alone (a fulfilment status change, open to any member) emitted
      // store_order.paid for a STANDARD order stored UNPAID (it no longer does, review SEC-SOP-2; a copy can still be
      // queued or forged), and this STANDARD branch wrote its contact timeline event, its "Order Payment Received"
      // notification and a raw PAID INV-ORD invoice with no payment.
      if ((stored.paymentStatus ?? '').toUpperCase() !== 'PAID') {
        this.logger.warn(
          `[CommerceIntegration] store_order.paid for ${stored.type} order ${order.id} whose payment status is ${stored.paymentStatus}; ignored (an order is paid through the paid door)`,
        );
        return;
      }
      if (CLOSED_ORDER_STATUSES.has(String(stored.status ?? '').trim().toUpperCase())) {
        this.logger.warn(
          `[CommerceIntegration] store_order.paid for ${stored.type} order ${order.id} whose status is ${stored.status}; ignored`,
        );
        return;
      }
      if (stored.type === STOREFRONT_ORDER_TYPE || stored.type === 'QUICK_SALE') {
        // Settled means completeCheckout's invoice for THIS order exists in
        // this business (and is the one the event names, when it names one).
        const settled = await this.prisma.client.invoice.findFirst({
          where: {
            businessId: payload.businessId,
            invoiceNumber: `INV-${stored.orderNumber}`,
            ...(payload.invoiceId ? { id: payload.invoiceId } : {}),
          },
          select: { id: true },
        });
        if (!settled) {
          this.logger.warn(
            `[CommerceIntegration] store_order.paid for storefront order ${order.id} with no completeCheckout invoice INV-${stored.orderNumber}${payload.invoiceId ? ` matching ${payload.invoiceId}` : ''}; ignored (set PAID outside completeCheckout: no invoice, no payment recorded)`,
          );
          return;
        }
      }

      await this.createRevenueRecord(payload.businessId, order, stored, payload.invoiceId ?? null);

      let contactId: string | null = null;
      if (order.customerEmail || order.customerPhone) {
        const contact = await this.crm.findOrCreateContact(payload.businessId, {
          firstName: order.customerName?.split(' ')[0] ?? null,
          lastName: order.customerName?.split(' ').slice(1).join(' ') || null,
          email: order.customerEmail ?? null,
          phone: order.customerPhone ?? null,
          source: 'store_order',
          sourceDetail: `Order ${order.orderNumber ?? order.id}`,
          tags: ['customer', 'store-order', 'paid'],
        });
        contactId = contact?.id ?? null;

        if (contactId) {
          await this.crm.logContactEvent({
            businessId: payload.businessId,
            contactId,
            type: 'store_order.paid',
            data: {
              orderId: order.id,
              orderNumber: order.orderNumber,
              total: Number(order.total),
              currency: order.currency,
            },
            actorType: 'SYSTEM',
            source: 'commerce',
          });

          await this.linkContactToOrder(payload.businessId, order.id, contactId);
        }
      }

      await this.createNotification({
        businessId: payload.businessId,
        type: 'store_order.paid',
        title: 'Order Payment Received',
        body: `Order ${order.orderNumber ?? order.id} paid — ${order.currency} ${Number(order.total ?? 0).toFixed(2)}`,
        data: { orderId: order.id, orderNumber: order.orderNumber, total: Number(order.total), contactId },
      });
    } catch (e) {
      this.logger.error(`[CommerceIntegration] store_order.paid handler failed: ${(e as Error).message}`);
    }
    });
  }

  /**
   * The invoice behind a paid order (F206; V1-85 / FU-MARKETPLACE-PAID-PAYMENT-ROW, D-249/D-75).
   * Before V1-18 this deduplicated on `notes contains order:<id>` alone.
   * completeCheckout's invoice is INV-<orderNumber> with the notes "Storefront
   * order <orderNumber>", so it was never found, and every checkout got a
   * second, raw PAID invoice INV-ORD-<orderNumber> with no payment and no
   * posting.
   *
   *   1. The event names its invoice (completeCheckout): resolve it in this
   *      business and write nothing, whether or not it is found.
   *   2. A storefront or quick-sale order is invoiced only by completeCheckout,
   *      in one transaction with its payment and posting: a paid event without
   *      an invoiceId (the legacy shape, a replay) writes nothing.
   *   3. Any other order with an invoice already (INV-<orderNumber>,
   *      INV-ORD-<orderNumber> or the notes marker): nothing.
   *   4. Otherwise (a marketplace order stored PAID outside completeCheckout):
   *      in ONE `$transaction` (serialized per business+order via 2-arg advisory
   *      lock), check both existing invoice and existing `providerPaymentId`
   *      BEFORE creating the PAID invoice, then create the PAID invoice and —
   *      when rounded `total > 0` — exactly one own-tenant `SUCCESSFUL` `Payment`
   *      row matching the invoice's normalized currency and rounded amount, with
   *      method/reference derived strictly from the stored order.
   */
  private async createRevenueRecord(
    businessId: string,
    order: OrderRevenueInputLike,
    stored: {
      type: string;
      status: string;
      orderNumber: string | null;
      paymentMethod: string | null;
      paymentRef: string | null;
      currency: string;
      total: number | { toNumber(): number };
      subtotal: number | { toNumber(): number };
      taxAmount: number | { toNumber(): number };
      discountAmount: number | { toNumber(): number };
    },
    invoiceId: string | null,
  ) {
    try {
      if (invoiceId) {
        const settled = await this.prisma.client.invoice.findFirst({
          where: { id: invoiceId, businessId },
          select: { id: true },
        });
        if (!settled) {
          this.logger.warn(
            `[CommerceIntegration] store_order.paid for order ${order.id} names invoice ${invoiceId}, not found in business ${businessId}; no invoice written`,
          );
        }
        return;
      }
      if (stored.type === STOREFRONT_ORDER_TYPE || stored.type === 'QUICK_SALE') return;

      const orderNumber = stored.orderNumber ?? order.orderNumber ?? null;
      const numbers: string[] = orderNumber ? [`INV-${orderNumber}`, `INV-ORD-${orderNumber}`] : [];
      const existing = await this.prisma.client.invoice.findFirst({
        where: {
          businessId,
          OR: [...numbers.map((invoiceNumber) => ({ invoiceNumber })), { notes: { contains: `order:${order.id}` } }],
        },
        select: { id: true },
      });
      if (existing) return;

      const items = (order.items ?? []).map((item: OrderRevenueItemLike) => {
        const unitPrice = Number(item.unitPrice ?? 0);
        const qty = item.quantity ?? 1;
        return {
          description: item.name ?? item.product?.name ?? 'Product',
          quantity: qty,
          unitPrice,
          total: item.total != null ? Number(item.total) : qty * unitPrice,
        };
      });

      const computedSubtotal = items.reduce((s, i) => s + i.total, 0);
      const rawSubtotal = items.length > 0 ? computedSubtotal : Number(stored.subtotal ?? 0);
      const rawTaxAmount = Number(stored.taxAmount ?? order.taxAmount ?? 0);
      const rawDiscountAmount = Number(stored.discountAmount ?? order.discountAmount ?? 0);
      const rawInvoiceTotal = Number(stored.total ?? order.total ?? rawSubtotal);

      if (!Number.isFinite(rawInvoiceTotal) || rawInvoiceTotal < 0) {
        this.logger.warn(
          `[CommerceIntegration] Refusing to create revenue record for order ${order.id}: invalid total (${rawInvoiceTotal})`,
        );
        return;
      }

      const subtotal = Number.isFinite(rawSubtotal) ? roundMoney(rawSubtotal) : 0;
      const taxAmount = Number.isFinite(rawTaxAmount) ? roundMoney(rawTaxAmount) : 0;
      const discountAmount = Number.isFinite(rawDiscountAmount) ? roundMoney(rawDiscountAmount) : 0;
      const invoiceTotal = roundMoney(rawInvoiceTotal);
      if (!Number.isFinite(invoiceTotal) || invoiceTotal < 0) {
        this.logger.warn(
          `[CommerceIntegration] Refusing to create revenue record for order ${order.id}: invalid rounded total (${invoiceTotal})`,
        );
        return;
      }

      const currency = String(stored.currency ?? order.currency ?? 'TTD').trim().toUpperCase() || 'TTD';
      // R1-SEC-04: derive paymentMethod & paymentRef strictly from the stored order row.
      const method = deriveMarketplacePaymentMethod(stored.paymentMethod);
      const paymentRef =
        typeof stored.paymentRef === 'string' && stored.paymentRef.trim() ? stored.paymentRef.trim() : null;
      const providerPaymentId = marketplaceOrderProviderPaymentId(businessId, order.id);

      const contactId = await this.resolveContactId(businessId, order);
      if (!contactId) throw new Error(`Cannot create invoice: no contact resolved for order ${order.id}`);

      const created = await this.prisma.client.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('marketplace-order-revenue'), hashtext(${`${businessId}:${order.id}`}))`;

        const existingInTx = await tx.invoice.findFirst({
          where: {
            businessId,
            OR: [...numbers.map((invoiceNumber) => ({ invoiceNumber })), { notes: { contains: `order:${order.id}` } }],
          },
          select: { id: true },
        });
        if (existingInTx) return false;

        // R1-COR-03: verify providerPaymentId is unused BEFORE creating the PAID invoice
        // so we can never commit a rowless PAID invoice if the payment key already exists.
        if (Number.isFinite(invoiceTotal) && invoiceTotal > 0) {
          const existingPaymentByKey = await tx.payment.findFirst({
            where: { providerPaymentId },
            select: { id: true },
          });
          if (existingPaymentByKey) {
            this.logger.warn(
              `[CommerceIntegration] Payment with providerPaymentId ${providerPaymentId} already exists; skipping invoice/payment creation for order ${order.id}`,
            );
            return false;
          }
        }

        const now = new Date();
        const invoice = await tx.invoice.create({
          data: {
            businessId,
            contactId,
            invoiceNumber: `INV-ORD-${orderNumber ?? order.id.slice(-8).toUpperCase()}`,
            status: 'PAID',
            issueDate: now,
            paidAt: now,
            subtotal,
            taxAmount,
            discountAmount,
            total: invoiceTotal,
            currency,
            notes: `Auto-generated from store order ${orderNumber ?? order.id}. order:${order.id}`,
            items: {
              create: items,
            },
          },
        });

        if (Number.isFinite(invoiceTotal) && invoiceTotal > 0) {
          await tx.payment.create({
            data: {
              businessId,
              invoiceId: invoice.id,
              amount: invoiceTotal,
              currency,
              status: 'SUCCESSFUL',
              provider: 'marketplace',
              method,
              providerPaymentId,
              reference: paymentRef,
              notes: `Auto-generated from marketplace order ${orderNumber ?? order.id}. order:${order.id}`,
              createdAt: now,
            },
          });
        }

        return true;
      });

      if (created) {
        this.logger.log(`[CommerceIntegration] Revenue record created for order ${orderNumber ?? order.id}`);
      }
    } catch (e) {
      this.logger.error(`[CommerceIntegration] Failed to create revenue record: ${(e as Error).message}`);
    }
  }

  @OnEvent('store_order.shipped')
  async handleOrderShipped(payload: StoreOrderShippedPayload) {
    return this.lifecycleDelegate.handleOrderShipped(payload);
  }

  /**
   * W11-SHIPPING-EXPENSE-ONCE (owner ruling D-126; F-24): books the order's shipping fee as a PAID shipping Expense
   * (Dr expense / Cr cash, ExpensesService.createExpense), once per order, for the first shipped marking made by a
   * member with revenue write on any order route (MarketplaceService.updateOrderStatus and fulfillOrder 'ship',
   * StoreOrderService.updateOrderStatus SHIPPED), called by the route after its status write has committed.
   *
   * - `actorId` must be a member of the business with revenue write (memberMayRecordPayments: no SUPER_ADMIN bypass,
   *   D-46). Anyone else's ship books nothing and is not refused: the status change stays open to every member
   *   (D-112).
   * - The fee, currency and number are the order as stored in the business, never an event payload. A fee of 0 or
   *   less books nothing.
   * - The order is claimed in one statement (setOrderMetadataKeyOnce on metadata.shippingExpense), so repeated and
   *   concurrent markings, on any route, book once.
   * - An Expense booked for the order before D-126 (notes `order:<id>`, tag 'shipping', not deleted) is recorded in
   *   the claim and nothing more is booked.
   * - Review CR-W11SE-1: if any step after the claim fails (that read, the booking, recording its id) the claim is
   *   taken back (only while it is still this call's), so the next qualifying ship books it; an Expense that committed
   *   before the failure is found there by the check above. The failure is logged, never thrown: the status change
   *   has committed.
   * - Review SEC-SEO-1: a claim that never got an expenseId (its call died, or failed and could not take it back) and
   *   is older than SHIPPING_EXPENSE_CLAIM_STALE_MS is taken over by the next qualifying ship, logged, and that ship
   *   goes through the check above, so an Expense the old call committed is recorded rather than booked again.
   */
  async bookShippingExpenseOnce(businessId: string, orderId: string, actorId: string | null | undefined): Promise<void> {
    if (!(await memberMayRecordPayments(this.prisma, businessId, actorId))) return;
    const order = await this.prisma.client.marketplaceOrder.findFirst({
      where: { id: orderId, businessId },
      select: { id: true, orderNumber: true, shippingFee: true, currency: true },
    });
    const fee = Number(order?.shippingFee ?? 0);
    if (!order || !Number.isFinite(fee) || fee <= 0) return;

    const claim: ShippingExpenseClaim = { claim: randomBytes(16).toString('hex'), at: new Date().toISOString() };
    if (!(await this.claimShippingExpense(businessId, orderId, claim))) return;

    try {
      // getOrderCrossLinks reads an order's Expenses by these notes.
      const notes = `order:${order.id}`;
      const booked = await this.prisma.client.expense.findFirst({
        where: { businessId, deletedAt: null, notes, tags: { has: 'shipping' } },
        select: { id: true },
        orderBy: { createdAt: 'asc' },
      });
      const expenseId =
        booked?.id ??
        (
          await this.expenses.createExpense({
            businessId,
            description: `Shipping cost for order ${order.orderNumber ?? order.id}`,
            amount: fee,
            currency: order.currency ?? 'TTD',
            date: new Date(),
            vendor: 'Shipping Carrier',
            tags: ['shipping', 'order-expense'],
            notes,
          })
        )?.id ??
        null;
      // Recorded only while the claim is still this call's: one taken over meanwhile (SEC-SEO-1) is left to its taker.
      const recorded = await replaceOrderMetadataKeyIf(this.prisma.client, businessId, orderId, SHIPPING_EXPENSE_METADATA_KEY, claim, {
        ...claim,
        expenseId,
      });
      if (!recorded) {
        this.logger.warn(
          `[CommerceIntegration] Shipping Expense ${expenseId} of order ${orderId} not recorded on the order: its claim was taken over meanwhile`,
        );
      }
    } catch (e) {
      await removeOrderMetadataKeyIf(this.prisma.client, businessId, orderId, SHIPPING_EXPENSE_METADATA_KEY, claim.claim).catch((undoErr) =>
        this.logger.error(
          `[CommerceIntegration] Could not release the shipping Expense claim of order ${orderId}: ${(undoErr as Error).message}; ` +
            `the first qualifying ship after ${SHIPPING_EXPENSE_CLAIM_STALE_MS / 60_000} minutes takes it over`,
        ),
      );
      this.logger.error(`[CommerceIntegration] Shipping Expense for order ${orderId} not booked: ${(e as Error).message}`);
    }
  }

  /**
   * W11-SHIPPING-EXPENSE-ONCE (D-126): takes the order's shipping Expense claim for `claim`. True when the key was
   * empty (setOrderMetadataKeyOnce), or held a claim left without an expenseId and older than
   * SHIPPING_EXPENSE_CLAIM_STALE_MS, replaced in one statement only while it is still the value read (review
   * SEC-SEO-1), so of two ships meeting it one takes it. False when the order is booked (an expenseId), a younger
   * claim may still be booking, or another call took it first.
   */
  private async claimShippingExpense(businessId: string, orderId: string, claim: ShippingExpenseClaim): Promise<boolean> {
    const client = this.prisma.client;
    if (await setOrderMetadataKeyOnce(client, businessId, orderId, SHIPPING_EXPENSE_METADATA_KEY, claim)) return true;

    const row = await client.marketplaceOrder.findFirst({ where: { id: orderId, businessId }, select: { metadata: true } });
    const metadata = row?.metadata;
    const held =
      metadata && typeof metadata === 'object' && !Array.isArray(metadata)
        ? (metadata as Record<string, unknown>)[SHIPPING_EXPENSE_METADATA_KEY]
        : undefined;
    // Taken back since the claim above: claim it now (false again if another call is first).
    if (held === undefined || held === null) {
      return setOrderMetadataKeyOnce(client, businessId, orderId, SHIPPING_EXPENSE_METADATA_KEY, claim);
    }
    const heldObject = typeof held === 'object' && !Array.isArray(held) ? (held as Record<string, unknown>) : null;
    if (heldObject?.expenseId) return false;
    const heldAt = typeof heldObject?.at === 'string' ? Date.parse(heldObject.at) : Number.NaN;
    // A claim made within SHIPPING_EXPENSE_CLAIM_STALE_MS (either way: clocks of two instances differ) may still be booking.
    if (Number.isFinite(heldAt) && Math.abs(Date.now() - heldAt) < SHIPPING_EXPENSE_CLAIM_STALE_MS) return false;

    const taken = await replaceOrderMetadataKeyIf(client, businessId, orderId, SHIPPING_EXPENSE_METADATA_KEY, held, claim);
    if (taken) {
      this.logger.warn(
        `[CommerceIntegration] Order ${orderId}: took over a shipping Expense claim left without an Expense ` +
          `(made ${typeof heldObject?.at === 'string' ? heldObject.at : 'at an unknown time'}); booking it now`,
      );
    }
    return taken;
  }

  @OnEvent('store_order.delivered')
  async handleOrderDelivered(payload: StoreOrderDeliveredPayload) {
    return this.lifecycleDelegate.handleOrderDelivered(payload);
  }

  private async scheduleReorderPrompt(businessId: string, order: LifecycleOrderLike, contactId: string | null) {
    return this.lifecycleDelegate.scheduleReorderPrompt(businessId, order, contactId);
  }

  private async scheduleReviewRequest(businessId: string, order: LifecycleOrderLike, contactId: string | null) {
    return this.lifecycleDelegate.scheduleReviewRequest(businessId, order, contactId);
  }

  @OnEvent('store_order.cancelled')
  async handleOrderCancelled(payload: StoreOrderCancelledPayload) {
    return this.lifecycleDelegate.handleOrderCancelled(payload);
  }

  @OnEvent('store_order.refunded')
  async handleOrderRefunded(payload: StoreOrderRefundedPayload) {
    return this.lifecycleDelegate.handleOrderRefunded(payload);
  }

  @OnEvent('inventory.low')
  async handleInventoryLow(payload: InventoryLowPayload) {
    return this.lifecycleDelegate.handleInventoryLow(payload);
  }

  @OnEvent('inventory.out')
  async handleInventoryOut(payload: InventoryOutPayload) {
    return this.lifecycleDelegate.handleInventoryOut(payload);
  }

  @OnEvent('purchaseOrder.received')
  async handlePurchaseOrderReceived(payload: PurchaseOrderReceivedPayload) {
    return this.lifecycleDelegate.handlePurchaseOrderReceived(payload);
  }

  @OnEvent('preorder.delayed')
  async handlePreorderDelayed(payload: PreorderDelayedPayload) {
    return this.lifecycleDelegate.handlePreorderDelayed(payload);
  }

  private async sendPreorderDelayNotice(payload: PreorderDelayedPayload) {
    return this.lifecycleDelegate.sendPreorderDelayNotice(payload);
  }

  async promoteProductToContent(businessId: string, productId: string): Promise<{ post: SocialPost; message: string }> {
    return this.lifecycleDelegate.promoteProductToContent(businessId, productId);
  }

  async createProjectForBundleOrder(businessId: string, orderId: string, options?: { name?: string; description?: string; contactId?: string }) {
    return this.lifecycleDelegate.createProjectForBundleOrder(businessId, orderId, options);
  }

  async getOrderCrossLinks(businessId: string, orderId: string) {
    return this.lifecycleDelegate.getOrderCrossLinks(businessId, orderId);
  }

  async getContactOrderHistory(businessId: string, contactId: string) {
    return this.lifecycleDelegate.getContactOrderHistory(businessId, contactId);
  }

  /**
   * V1-84 (FOLLOW3-D17-JOB-RUNNER-CLAIMS): the V1-35 claim, unchanged. These
   * job types are also run by the cross-module poller, and this runner is
   * reachable by any member (POST marketplace/businesses/:b/post-purchase/process),
   * so each job is claimed before any effect by a compare-and-set on the version
   * read (this business, PENDING, same updatedAt, still due; count === 1). A
   * failed execution marks the row FAILED only while it is still this claim's.
   * A claim that throws leaves the row PENDING and ends the call. `processed`
   * counts the jobs this call claimed.
   */
  async processPostPurchaseJobs(businessId: string) {
    return this.lifecycleDelegate.processPostPurchaseJobs(businessId);
  }

  private async addCrmTaskIfAbsent(businessId: string, contactId: string, _dedupeKey: string, title: string) {
    return this.lifecycleDelegate.addCrmTaskIfAbsent(businessId, contactId, _dedupeKey, title);
  }

  private async sendReviewRequestEmail(businessId: string, p: PostPurchaseEmailPayload) {
    return this.lifecycleDelegate.sendReviewRequestEmail(businessId, p);
  }

  private async sendReorderPromptEmail(businessId: string, p: PostPurchaseEmailPayload) {
    return this.lifecycleDelegate.sendReorderPromptEmail(businessId, p);
  }
}
