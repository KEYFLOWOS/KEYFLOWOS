import { BadRequestException, ConflictException, NotFoundException, Logger } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PrismaService } from '../../../core/prisma/prisma.service';
import { ORDER_STATUS_CHANGED_DURING_EDIT, assertStatusEditTransition, statusEditMayTransition } from '../../marketplace/fulfillment-routing.service';
import { SITE_FULFILMENT_STATUSES, STOCK_NOT_DECREMENTED_NOTIFICATION, PROVIDER_LABEL, FULFILMENT_ORDER_SELECT, redactOrderMetadataForFulfilment, type QuickSaleCheckoutInput, type StockHeldElsewhereLine, type StockShortfallLine } from '../store-order.service';

export interface StoreOrderManagementHost {
  readonly prisma: PrismaService;
  cancelReleasingFulfilment(businessId: string, orderId: string): any;
  serializeOrder<T extends Record<string, any>>(order: T): T;
  readonly events: EventEmitter2;
  bookShippingExpenseOnce(businessId: string, orderId: string, actorId: string | null): Promise<void>;
  completeCheckout(input: {
    orderId: string;
    paymentRef?: string;
    /** W1F-STORE-STRIPE-R0: related provider reference (e.g. Stripe payment_intent / charge id) stashed on Payment.reference so later refund webhooks correlate to the settlement payment. */
    providerReference?: string;
    provider?: string;
    method?: string;
    paidAmount?: number;
    /** V1-33: the operator who recorded an offline payment (Payment.recordedBy, the posting's createdById). */
    actorId?: string | null;
    /**
     * Trial-N review (SEC-V33-5): the offline completion only. Inside the
     * transaction the order row is locked FOR UPDATE and a cancelled or
     * refunded order is refused (409), so a cancel that landed after the
     * caller's guard read is not revived. A provider settlement does not set
     * it: the provider has taken the money and it is recorded.
     */
    refuseClosedOrder?: boolean;
    /**
     * G6PUB-R3-STORE-ORDER-DOORS (D-77): the status a paid order not yet past
     * CONFIRMED takes, in its own vocabulary. A STANDARD (marketplace) order
     * created paid is 'paid', the state its fulfilment transitions start from;
     * the storefront's is CONFIRMED (the default).
     */
    paidStatus?: string;
    /**
     * D-77: a STANDARD order's stock moves through its fulfilment routes
     * (reserved when routed, decremented when shipped), so the paid door does
     * not decrement it again here.
     */
    stockMovesOnFulfilment?: boolean;
    /**
     * W11-CHECKOUT-PAIR-SCOPE review (CPS-SEC-1, CPS-COR-2; D-137, the D-76
     * pattern): a provider settlement (updatePaymentStatus: the WiPay
     * callback, the Stripe and PayPal webhooks). The provider has taken the
     * customer's money, so a tracked line whose (product, default warehouse)
     * pair is held by another business's stock row (a planted row D-137 leaves
     * for an operator) does not refuse it: the money is recorded, no stock is
     * taken for that line (the other business's row is never written), and the
     * business is told ('store_order.stock_not_decremented'). Refused, the
     * settlement recorded nothing and the callback released its claim, so every
     * redelivery was refused the same way. Every other stock refusal stands,
     * and the offline completion (no provider holds the money) is refused for
     * such a line as for a missing own row.
     */
    providerSettlement?: boolean;
    /**
     * V1-66 (QUICK-SALE-SERVER, P83, Journey L): atomic counter-sale mode.
     * Creates the QUICK_SALE MarketplaceOrder, optional shared Walk-in customer
     * contact (under per-business pg_advisory_xact_lock), PAID invoice, canonical
     * Payment + ledger posting, stock decrement under lock order + routing claim,
     * COGS posting, receipt PaymentLink token, and IdempotencyKey in ONE transaction.
     */
    quickSale?: QuickSaleCheckoutInput;
  }): Promise<any>;
  readonly logger: Logger;
  listOrders(businessId: string, filters?: {
      status?: string;
      dateFrom?: string;
      dateTo?: string;
      search?: string;
      page?: number;
      pageSize?: number;
    }): Promise<any>;
  buildOrderListWhere(businessId: string, filters?: {
      status?: string;
      dateFrom?: string;
      dateTo?: string;
      search?: string;
    }): any;
}

export class StoreOrderManagementDelegate {
  constructor(private readonly host: StoreOrderManagementHost) {}

  async getPublicOrder(orderId: string, email: string) {
    // V1-AR-ACCESS-1 (D-373): the route is unauthenticated and keyed by the order id and the customer's email
    // together; a missing, empty or non-string email answers the same 404 an unknown order does, before any read.
    if (typeof email !== 'string' || email.trim() === '') {
      throw new NotFoundException('Order not found');
    }
    const order = await this.host.prisma.client.marketplaceOrder.findFirst({
      where: { id: orderId, customerEmail: email },
      include: { items: true },
    });
    if (!order) throw new NotFoundException('Order not found');

    return {
      id: order.id,
      orderNumber: order.orderNumber,
      status: order.status,
      paymentStatus: order.paymentStatus,
      subtotal: Number(order.subtotal),
      shippingFee: Number(order.shippingFee),
      taxAmount: Number(order.taxAmount),
      discountAmount: Number(order.discountAmount),
      total: Number(order.total),
      currency: order.currency,
      items: order.items.map((item) => ({
        name: item.name,
        quantity: item.quantity,
        unitPrice: Number(item.unitPrice),
        total: Number(item.total),
      })),
      createdAt: order.createdAt,
    };
  }

  async updateOrderStatus(
    orderId: string,
    status: string,
    businessId: string,
    body?: Record<string, unknown> | null,
    actorId: string | null = null,
  ) {
    const paymentFields = ['paymentStatus', 'paymentMethod', 'paymentRef'].filter((field) => body?.[field] !== undefined);
    if (paymentFields.length > 0) {
      throw new BadRequestException(
        `An order's payment fields (${paymentFields.join(', ')}) are not written here: this route moves its fulfilment status only. ` +
          'It is paid through its checkout (its payment provider, or POST .../orders/:orderId/complete-offline) and refunded with ' +
          'POST .../orders/:orderId/refund',
      );
    }
    const normalized = typeof status === 'string' ? status.trim().toUpperCase() : '';
    if (!SITE_FULFILMENT_STATUSES.has(normalized)) {
      throw new BadRequestException(
        `An order's status here is one of ${[...SITE_FULFILMENT_STATUSES].join(', ')}. It is paid through its checkout ` +
          '(its payment provider, or POST .../orders/:orderId/complete-offline) and refunded with POST .../orders/:orderId/refund',
      );
    }
    const existing = await this.host.prisma.client.marketplaceOrder.findFirst({
      where: { id: orderId, businessId },
    });
    if (!existing) throw new NotFoundException('Order not found');
    if ((existing.type ?? '').toUpperCase() === 'QUICK_SALE') {
      throw new BadRequestException(
        'A quick sale is already completed at checkout and cannot change fulfilment status; refund it through the refund door instead',
      );
    }

    let order;
    if (normalized === 'CANCELLED') {
      order = await this.host.cancelReleasingFulfilment(businessId, orderId);
    } else {
      // W1F-ORDER-TRANSITIONS (D-198 `orderstatus`, SEC-W11OCR-2): refuse backwards moves from SHIPPED, DELIVERED, or
      // COMPLETED, and refuse reopening terminal CANCELLED/REFUNDED orders.
      assertStatusEditTransition(existing.status, normalized);
      // W1F-ORDER-TRANSITIONS (D-198, reverse race): compare-and-set on the status read above so a concurrent cancel,
      // delivery, or ship is never overwritten by a stale status edit. Idempotent concurrent same-status PATCHes
      // retry CAS against the committed same status when still permitted.
      let { count } = await this.host.prisma.client.marketplaceOrder.updateMany({
        where: { id: orderId, businessId, status: existing.status },
        data: { status: normalized },
      });
      if (count === 0) {
        const now = await this.host.prisma.client.marketplaceOrder.findFirst({
          where: { id: orderId, businessId },
          select: { status: true },
        });
        if (now && now.status === normalized && statusEditMayTransition(now.status, normalized)) {
          const retry = await this.host.prisma.client.marketplaceOrder.updateMany({
            where: { id: orderId, businessId, status: now.status },
            data: { status: normalized },
          });
          count = retry.count;
        }
        if (count === 0) throw new ConflictException(ORDER_STATUS_CHANGED_DURING_EDIT);
      }
      order = await this.host.prisma.client.marketplaceOrder.findFirstOrThrow({
        where: { id: orderId, businessId },
        include: { items: true },
      });
    }

    // CONFIRMED is the merchant's fulfilment status, not money (V1-18, CF-45).
    // `store_order.paid` is emitted only by completeCheckout, after the
    // invoice, the payment and its posting commit, and it carries that
    // invoiceId. Mapping CONFIRMED to it told every paid listener that an
    // UNPAID order had been paid.
    const eventMap: Record<string, string> = {
      CONFIRMED: 'store_order.confirmed',
      SHIPPED: 'store_order.shipped',
      DELIVERED: 'store_order.delivered',
      CANCELLED: 'store_order.cancelled',
    };

    const serialized = this.host.serializeOrder(order);
    const eventName = eventMap[normalized];
    if (eventName) {
      this.host.events.emit(eventName, { order: serialized, businessId: order.businessId });
    }

    // W11-SHIPPING-EXPENSE-ONCE (D-126): after the SHIPPED write has committed; store_order.shipped books nothing.
    if (normalized === 'SHIPPED') await this.host.bookShippingExpenseOnce(businessId, orderId, actorId);

    return serialized;
  }

  /**
   * @param provider The provider that settled the order (wipay, stripe,
   *   paypal). Trial-N review (G6ML-3): it is the payment's provider and
   *   method, so the posting's deposit leg is PAYMENT_PROCESSOR; recorded as
   *   'unknown' it went to CASH and the row did not say who took the money.
   */
  async updatePaymentStatus(
    orderId: string,
    paymentStatus: string,
    paymentRef?: string,
    provider?: string,
    providerReference?: string,
  ) {
    if (paymentStatus === 'PAID') {
      // Route through completeCheckout so Invoice + Payment + stock decrement
      // + RevenueAttribution all land in one transaction.
      // W11-CHECKOUT-PAIR-SCOPE review (CPS-SEC-1): a provider settlement (the
      // WiPay callback, the Stripe and PayPal webhooks): the provider has taken
      // the money (completeCheckout, providerSettlement).
      return this.host.completeCheckout({
        orderId,
        paymentRef,
        providerReference,
        provider: provider ?? 'unknown',
        method: provider ?? 'unknown',
        providerSettlement: true,
      });
    }

    const order = await this.host.prisma.client.marketplaceOrder.update({
      where: { id: orderId },
      data: {
        paymentStatus,
        ...(paymentRef && { paymentRef }),
      },
      include: { items: true },
    });
    return this.host.serializeOrder(order);
  }

  /**
   * W11-CHECKOUT-PAIR-SCOPE review (CPS-SEC-1, CPS-COR-2; the D-76 pattern of
   * PaymentsService.refuseWipayCurrency): after a provider settlement that took
   * no stock for a line whose (product, default warehouse) pair another
   * business's stock row holds (a planted row D-137 leaves for an operator),
   * the business is told once (the settlement commits once: a settled order is
   * answered as it stands) by a STOCK_NOT_DECREMENTED_NOTIFICATION naming the
   * order, each such product and its quantity, and the warehouse, never the
   * other business; and the operator log names the order for the planted-row
   * repair (W11-PLANTED-STOCK-CENSUS). Best effort: the money is recorded, so
   * a failure here is logged and the settlement stands.
   */
  async tellStockHeldElsewhere(
    order: { id: string; businessId: string; orderNumber: string },
    warehouse: { id: string; name: string },
    provider: string,
    lines: StockHeldElsewhereLine[],
  ): Promise<void> {
    const label = PROVIDER_LABEL[provider] ?? provider;
    this.host.logger.error(
      `[store-order] order ${order.id} of business ${order.businessId} settled by ${provider} with no stock taken for ` +
        `${lines.map((l) => `${l.productId} x${l.quantity}`).join(', ')} in warehouse ${warehouse.id}: the (product, warehouse) ` +
        'stock row is another business\'s (D-137 planted row); repair it with the planted-row census, then adjust the stock',
    );
    try {
      const named = lines.map((l) => `${l.name} x ${l.quantity}`).join(', ');
      await this.host.prisma.client.notification.create({
        data: {
          businessId: order.businessId,
          type: STOCK_NOT_DECREMENTED_NOTIFICATION,
          title: 'Paid order: stock not taken',
          body:
            `Order ${order.orderNumber} was paid through ${label} and the payment is recorded, but no stock was taken ` +
            `from ${warehouse.name} for ${named}: the stock row for ${lines.length === 1 ? 'that product' : 'those products'} ` +
            'in that warehouse is held by another record. Ask an operator to repair it, then adjust your stock by hand.',
          data: {
            orderId: order.id,
            orderNumber: order.orderNumber,
            provider,
            warehouseId: warehouse.id,
            products: lines.map((l) => ({ productId: l.productId, quantity: l.quantity })),
            reason: 'stock_row_held_elsewhere',
          },
        },
      });
    } catch (err: unknown) {
      this.host.logger.error(
        `[store-order] could not tell business ${order.businessId} of order ${order.id}'s stock not taken: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  /**
   * V1-70 (W1F-SETTLE-NO-STOCK; owner ruling D-199 `paidnostock`, CPS-COR-2
   * class): after a provider online settlement that recorded the payment and
   * kept the order despite genuinely missing or insufficient own stock (or no
   * active warehouse), alert the business once to restock or refund. Best
   * effort: the customer's payment is already recorded, so a failure here is
   * logged and the settlement stands.
   */
  async tellStockShortfall(
    order: { id: string; businessId: string; orderNumber: string },
    warehouse: { id: string; name: string } | null,
    provider: string,
    lines: StockShortfallLine[],
  ): Promise<void> {
    const label = PROVIDER_LABEL[provider] ?? provider;
    this.host.logger.warn(
      `[store-order] order ${order.id} of business ${order.businessId} settled by ${provider} with missing/insufficient stock for ` +
        `${lines.map((l) => `${l.productId} (need ${l.quantity}, have ${l.available}, ${l.reason})`).join(', ')}: ` +
        'payment recorded and order kept (D-199 paidnostock); business alerted to restock or refund',
    );
    try {
      const named = lines
        .map((l) => `${l.name} (ordered ${l.quantity}, available ${l.available})`)
        .join(', ');
      const reason = lines.every((l) => l.reason === lines[0].reason)
        ? lines[0].reason
        : 'insufficient_stock';
      await this.host.prisma.client.notification.create({
        data: {
          businessId: order.businessId,
          type: STOCK_NOT_DECREMENTED_NOTIFICATION,
          title: 'Paid order out of stock — restock or refund',
          body:
            `Order ${order.orderNumber} was paid through ${label} and the payment is recorded, ` +
            `but there was not enough stock to fulfil ${named}. ` +
            'Please restock this item to fulfil the order or refund the customer.',
          data: {
            orderId: order.id,
            orderNumber: order.orderNumber,
            provider,
            warehouseId: warehouse?.id ?? null,
            products: lines.map((l) => ({
              productId: l.productId,
              quantity: l.quantity,
              available: l.available,
              reason: l.reason,
            })),
            reason,
            action: 'restock_or_refund',
          },
        },
      });
    } catch (err: unknown) {
      this.host.logger.error(
        `[store-order] could not alert business ${order.businessId} of order ${order.id}'s stock shortfall: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  buildOrderListWhere(
    businessId: string,
    filters?: {
      status?: string;
      dateFrom?: string;
      dateTo?: string;
      search?: string;
    },
  ) {
    const where: any = { businessId };

    if (filters?.status) {
      where.status = filters.status;
    }
    if (filters?.dateFrom || filters?.dateTo) {
      where.createdAt = {};
      if (filters.dateFrom) where.createdAt.gte = new Date(filters.dateFrom);
      if (filters.dateTo) where.createdAt.lte = new Date(filters.dateTo);
    }
    if (filters?.search) {
      where.OR = [
        { customerName: { contains: filters.search, mode: 'insensitive' } },
        { customerEmail: { contains: filters.search, mode: 'insensitive' } },
        { orderNumber: { contains: filters.search, mode: 'insensitive' } },
      ];
    }
    return where;
  }

  /**
   * FU-STORE-ORDERS-MONEY-SCOPE (owner rulings D-100, D-234): order list as
   * the member asking may see it. Below `revenue: read`, every money column,
   * payment/discount field, item price, and non-fulfilment metadata key is
   * omitted; list count and pagination metadata are preserved.
   */
  async listOrdersForReader(
    businessId: string,
    readsRevenue: boolean,
    filters?: {
      status?: string;
      dateFrom?: string;
      dateTo?: string;
      search?: string;
      page?: number;
      pageSize?: number;
    },
  ) {
    if (readsRevenue) return this.host.listOrders(businessId, filters);

    const page = Math.max(filters?.page ?? 1, 1);
    const pageSize = Math.min(Math.max(filters?.pageSize ?? 20, 1), 100);
    const where = this.host.buildOrderListWhere(businessId, filters);

    const [rows, total] = await Promise.all([
      this.host.prisma.client.marketplaceOrder.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        select: FULFILMENT_ORDER_SELECT,
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.host.prisma.client.marketplaceOrder.count({ where }),
    ]);

    const data = rows.map((row) => ({
      ...row,
      metadata: redactOrderMetadataForFulfilment(row.metadata),
    }));

    return { data, total, page, pageSize, totalPages: Math.ceil(total / pageSize) };
  }

  async listOrders(
    businessId: string,
    filters?: {
      status?: string;
      dateFrom?: string;
      dateTo?: string;
      search?: string;
      page?: number;
      pageSize?: number;
    },
  ) {
    const page = Math.max(filters?.page ?? 1, 1);
    const pageSize = Math.min(Math.max(filters?.pageSize ?? 20, 1), 100);
    const where = this.host.buildOrderListWhere(businessId, filters);

    const [data, total] = await Promise.all([
      this.host.prisma.client.marketplaceOrder.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        include: { items: true },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.host.prisma.client.marketplaceOrder.count({ where }),
    ]);

    return { data: data.map((o) => this.host.serializeOrder(o)), total, page, pageSize, totalPages: Math.ceil(total / pageSize) };
  }

  /** The full order summary, money included: for a caller that has required revenue read (getOrderSummaryForReader). */
  async getOrderSummary(businessId: string) {
    const [totalOrders, pendingOrders, confirmedOrders, shippedOrders, completedOrders, cancelledOrders, revenueResult] =
      await Promise.all([
        this.host.prisma.client.marketplaceOrder.count({ where: { businessId } }),
        this.host.prisma.client.marketplaceOrder.count({ where: { businessId, status: 'PENDING' } }),
        this.host.prisma.client.marketplaceOrder.count({ where: { businessId, status: 'CONFIRMED' } }),
        this.host.prisma.client.marketplaceOrder.count({ where: { businessId, status: 'SHIPPED' } }),
        this.host.prisma.client.marketplaceOrder.count({ where: { businessId, status: { in: ['COMPLETED', 'DELIVERED'] } } }),
        this.host.prisma.client.marketplaceOrder.count({ where: { businessId, status: 'CANCELLED' } }),
        this.host.prisma.client.marketplaceOrder.findMany({
          where: { businessId, paymentStatus: 'PAID' },
          select: { total: true },
        }),
      ]);

    const totalRevenue = revenueResult.reduce((sum, o) => sum + Number(o.total), 0);

    return {
      totalOrders,
      pendingOrders,
      confirmedOrders,
      shippedOrders,
      completedOrders,
      cancelledOrders,
      totalRevenue,
    };
  }
}
