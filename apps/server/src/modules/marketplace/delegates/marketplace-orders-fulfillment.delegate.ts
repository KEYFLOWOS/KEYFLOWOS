import { Logger, NotFoundException, BadRequestException, ConflictException } from '@nestjs/common';
import { randomBytes } from 'crypto';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PrismaService } from '../../../core/prisma/prisma.service';
import type { StoreOrderPort } from '../../../core/ports/store-order.port';
import { TransactionalEmailService, NotificationType } from '../../notifications/transactional-email.service';
import { FulfillmentRoutingService, ORDER_STATUS_CHANGED_DURING_CANCEL, ORDER_STATUS_CHANGED_DURING_EDIT, ROUTING_CLAIM_TX_OPTIONS, assertStatusEditTransition, canTransitionOrder, namedOrderStatus, releaseOrderFulfilmentForCancel, statusEditMayCancel, statusEditMayTransition } from '../fulfillment-routing.service';
import { appendOrderTimeline, publicOrderTimeline } from '../order-metadata';
import { StoreOrderCreatedPayload } from '../../../core/event-bus/events.types';
import { offlinePaymentMethod, normalisedPaymentStatus, marksPaymentPaid, ORDER_PAYMENT_FIELDS, ORDER_PAYMENT_STATUS_CHANGED, cancelsOrder, assertPlainField } from '../marketplace.service';

export interface MarketplaceOrdersFulfillmentHost {
  storeOrders(): StoreOrderPort;
  generateOrderNumber(): string;
  orderAmount(data: Record<string, unknown>, field: string): number;
  readonly prisma: PrismaService;
  sendSellerNewOrderNotification(businessId: string, order: any, items: any[]): Promise<any>;
  readonly logger: Logger;
  readonly events: EventEmitter2;
  autoRouteOrder(businessId: string, orderId: string, isPaid: boolean): void;
  serializeOrder<T extends Record<string, any>>(order: T): T;
  readonly emailService: TransactionalEmailService;
  assertPlainStatusBody(status: unknown, paymentData?: Record<string, unknown> | null): void;
  assertNotPaidAndCancelled(status: string, paymentStatus: string | undefined): void;
  assertNotRefundingThroughStatus(status?: string | null): void;
  moneyOnTheDoors(order: { businessId: string; type?: string | null; orderNumber: string }): Promise<boolean>;
  assertNotPayingDoorOrder(onDoors: boolean, status?: string | null, paymentStatus?: unknown): void;
  assertNoDoorPaymentFields(onDoors: boolean, paymentData?: Record<string, unknown> | null): void;
  assertWritablePaymentStatus(paymentStatus: string | undefined, storedPaymentStatus: string | null | undefined): void;
  recordPaymentThroughDoor(order: {
      id: string;
      businessId: string;
      total: number | { toNumber(): number };
      customerEmail: string | null;
      customerPhone: string | null;
    }, input: {
      actorId: string | null;
      paymentMethod?: unknown;
      paymentRef?: unknown;
      /** The request body: its customerEmail / customerPhone name the customer of an order that has none. */
      customer?: Record<string, unknown> | null;
      paidStatus: string;
      timelineEntry?: Record<string, unknown>;
    }): Promise<{ doorStatus: string | null }>;
  emitOrderLifecycleEvent(businessId: string, order: any, status: string, extra?: { refundAmount?: number }): any;
  bookShippingExpenseOnce(businessId: string, orderId: string, actorId: string | null): Promise<void>;
  refundThroughDoor(businessId: string, order: { id: string; orderNumber: string; total: number | { toNumber(): number }; currency: string; paymentStatus: string }, data: { refundAmount?: unknown; currency?: unknown; reason?: unknown; note?: unknown } | undefined, actorId: string | null): Promise<any>;
  expenseRefundAmount(order: { total: number | { toNumber(): number }; currency: string }, requested: unknown): number;
  sendFulfillmentNotification(businessId: string, order: any, status: string, data?: any): Promise<any>;
  readonly fulfillmentRoutingService: FulfillmentRoutingService;
}

export class MarketplaceOrdersFulfillmentDelegate {
  constructor(private readonly host: MarketplaceOrdersFulfillmentHost) {}

  /**
   * @param actorId the authenticated member (MarketplaceController). An order
   *   created paid (`paymentOnCreation`) records its payment through the paid
   *   door with this member as the recorder.
   *
   * G6PUB-R3-STORE-ORDER-DOORS (D-77, recheck G6PUB-RC1-5): an order created
   * paid goes through the paid door, StoreOrderService.completeCheckout: one
   * PAID invoice INV-<orderNumber>, one SUCCESSFUL payment of the order total
   * recorded by the member, its payment_recorded posting and the revenue
   * attribution, in one transaction, then the order paid / PAID and one
   * store_order.paid carrying the invoice. It used to be created 'paid' with
   * paymentStatus UNPAID, no invoice and no payment, and its store_order.paid
   * made the listener write a raw PAID invoice INV-ORD-<n> with no payment and
   * no posting. Recording a payment takes a member with revenue write (D-46:
   * 403 otherwise) and an invoice is made out to a customer (an email or a
   * phone; 400 otherwise); both are checked before anything is written. The
   * order's stock still moves through its fulfilment routes, and its COGS is
   * posted once the payment is recorded.
   */
  async createOrder(businessId: string, data: any, actorId: string | null = null) {
    const paidOnCreation = !!data.paymentOnCreation;
    if (paidOnCreation) {
      await this.host.storeOrders().assertMemberMayRecordPayments(businessId, actorId);
      if (!data.customerEmail && !data.customerPhone) {
        throw new BadRequestException(
          'An order created paid records an invoice for its customer: give the customer an email or a phone',
        );
      }
    }
    const orderNumber = this.host.generateOrderNumber();

    // G6PUB-R3-STORE-ORDER-DOORS review (SEC-R3-4): the order's figures are
    // checked before anything is read or written. A paid order records its
    // total as the invoice and the payment, so a negative quantity, fee, tax,
    // duty or discount (or a discount above the order) made a PAID invoice and
    // a SUCCESSFUL payment of a negative amount: a refund recorded through the
    // paid door, with no posting (onPaymentRecorded skips gross <= 0).
    const items: Array<{ productId?: unknown; quantity?: unknown }> = data.items || [];
    const quantities = items.map((item) => {
      const quantity = Number(item?.quantity);
      if (!Number.isInteger(quantity) || quantity <= 0) {
        throw new BadRequestException(`Each order line needs a whole quantity of 1 or more (got ${JSON.stringify(item?.quantity)})`);
      }
      return quantity;
    });
    const shippingFee = this.host.orderAmount(data, 'shippingFee');
    const taxAmount = this.host.orderAmount(data, 'taxAmount');
    const dutyAmount = this.host.orderAmount(data, 'dutyAmount');
    const discountAmount = this.host.orderAmount(data, 'discountAmount');

    let subtotal = 0;
    const orderItems: any[] = [];

    for (const [index, item] of items.entries()) {
      const product = await this.host.prisma.client.product.findFirst({
        where: { id: item.productId as string, businessId },
      });
      if (!product) throw new BadRequestException(`Product ${item.productId} not found`);

      const quantity = quantities[index];
      const unitPrice = Number(product.price);
      const total = unitPrice * quantity;
      subtotal += total;

      orderItems.push({
        productId: product.id,
        name: product.name,
        sku: product.sku,
        quantity,
        unitPrice,
        total,
        currency: data.currency || product.currency,
      });
    }

    const total = subtotal + shippingFee + taxAmount + dutyAmount - discountAmount;
    if (total < 0) {
      throw new BadRequestException(`The discount (${discountAmount}) is more than the order (${total + discountAmount})`);
    }
    if (paidOnCreation && !(total > 0)) {
      throw new BadRequestException(
        'An order created paid records a payment of its total, and this order totals 0: create it unpaid',
      );
    }

    const initialStatus = paidOnCreation ? 'paid' : 'placed';
    // D-77: an offline method only (the payment is recorded here, not taken by a provider).
    const offlineMethod = offlinePaymentMethod(data.paymentMethod);

    // D-77: the order is written placed; the paid door below moves it to paid / PAID with its books.
    const order = await this.host.prisma.client.$transaction(async (tx) => {
      const created = await tx.marketplaceOrder.create({
        data: {
          businessId,
          orderNumber,
          status: 'placed',
          ...(paidOnCreation ? { paymentMethod: offlineMethod.toUpperCase() } : {}),
          // Trial-N repair round 2 (G6RC-3, SEC-V18-3): the server decides the type. A STOREFRONT order is created
          // by the storefront checkout only (StoreOrderService.createOrder); body.type was copied verbatim, so any
          // member made a STOREFRONT order 'paid' with no invoice, payment or posting, and store_order.paid named it.
          type: 'STANDARD',
          customerName: data.customerName,
          customerEmail: data.customerEmail,
          customerPhone: data.customerPhone,
          customerCountry: data.customerCountry,
          shippingAddress: data.shippingAddress,
          billingAddress: data.billingAddress,
          subtotal,
          shippingFee,
          taxAmount,
          dutyAmount,
          discountAmount,
          total,
          currency: data.currency || 'TTD',
          notes: data.notes,
          items: { create: orderItems },
          metadata: {
            statusTimeline: [{ status: initialStatus, timestamp: new Date().toISOString(), note: 'Order placed' }],
          },
        },
        include: { items: { include: { product: true } }, shipments: true },
      });
      return created;
    });

    this.host.sendSellerNewOrderNotification(businessId, order, orderItems).catch((err) =>
      this.host.logger.error(`Failed to send seller new order notification: ${(err as Error).message}`),
    );

    this.host.events.emit('store_order.created', { order, businessId } as StoreOrderCreatedPayload);
    if (!paidOnCreation) {
      this.host.autoRouteOrder(businessId, order.id, false);
      return order;
    }

    // D-77: the paid door. It emits store_order.paid with the invoice once the
    // invoice, the payment and its posting have committed. A failure leaves the
    // order placed and unpaid, with nothing recorded, and is answered as it is.
    await this.host.storeOrders().completeCheckout({
      orderId: order.id,
      paymentRef: `marketplace_paid_${order.id}_${randomBytes(16).toString('hex')}`,
      provider: offlineMethod,
      method: offlineMethod,
      actorId,
      paidStatus: 'paid',
      stockMovesOnFulfilment: true,
    });
    // W11-CHECKOUT-COGS-TX (owner ruling D-127): the door posted the COGS leg in its own transaction.

    this.host.autoRouteOrder(businessId, order.id, true);

    const finalOrder = await this.host.prisma.client.marketplaceOrder.findFirstOrThrow({
      where: { id: order.id, businessId },
      include: { items: { include: { product: true } }, shipments: true },
    });
    return this.host.serializeOrder(finalOrder);
  }

  async sendSellerNewOrderNotification(businessId: string, order: any, items: any[]) {
    const business = await this.host.prisma.client.business.findFirst({
      where: { id: businessId },
      select: { email: true, name: true },
    });
    if (!business?.email) return;

    await this.host.emailService.send({
      businessId,
      type: 'seller_new_order',
      recipientEmail: business.email,
      recipientName: business.name ?? 'Store Owner',
      templateData: {
        orderNumber: order.orderNumber,
        customerName: order.customerName ?? 'Customer',
        customerEmail: order.customerEmail ?? '',
        items: items.map((i) => ({
          name: i.name,
          quantity: i.quantity,
          unitPrice: Number(i.unitPrice),
          total: Number(i.total),
        })),
        total: Number(order.total),
        currency: order.currency ?? 'TTD',
        businessName: business.name ?? 'Store',
      },
      dedupeKey: `seller-new-order-${order.id}`,
    });
  }

  /**
   * @param actorId the authenticated member (MarketplaceController). Marking
   *   the order PAID (paymentStatus PAID) takes revenue write and records its
   *   payment through the paid door with this member as the recorder (D-112).
   *   W10-STORE-ORDER-PAID review (SEC-SOP-4): so does writing any of its
   *   payment fields (paymentStatus, paymentMethod, paymentRef).
   *
   * W11-ORDER-CANCEL-RELEASE (F-35; D-136): a status that cancels the order
   * ('cancelled', any case, padded) releases its fulfilment under the order's
   * routing claim, as the fulfil 'cancel' action does (400 for an order that
   * can no longer be cancelled). Every other status is written as before.
   * Review repairs: the cancel is stored trimmed (SEC-W11OCR-1), an open
   * order in any spelling may be cancelled (OCR-COR-1), and the write is a
   * compare-and-set on the status read under the claim (OCR-COR-2: 409).
   */
  async updateOrderStatus(businessId: string, orderId: string, status: string, paymentData?: any, actorId: string | null = null) {
    this.host.assertPlainStatusBody(status, paymentData);
    // W1F-ORDER-TRANSITIONS review R1-SEC-01 (exact SEC-W11OCR-1 pattern): strip leading/trailing whitespace on every
    // status edit while preserving caller casing, so a padded status like ' shipped ' or ' delivered ' is never stored
    // with spaces (which previously missed FULFILMENT_PAST_CONFIRMED and emitOrderLifecycleEvent).
    const trimmedStatus = status.trim();
    // W11-ORDER-PAID-VALUES (D-117): the payment status as it is compared and written, trimmed and upper-cased.
    const paymentStatus = normalisedPaymentStatus(paymentData?.paymentStatus);
    this.host.assertNotPaidAndCancelled(trimmedStatus, paymentStatus);
    const order = await this.host.prisma.client.marketplaceOrder.findFirst({
      where: { id: orderId, businessId },
    });
    if (!order) throw new NotFoundException('Order not found');
    if ((order.type ?? '').toUpperCase() === 'QUICK_SALE') {
      throw new BadRequestException(
        'A quick sale is already completed at checkout and cannot change fulfilment status; refund it through the refund door instead',
      );
    }
    this.host.assertNotRefundingThroughStatus(trimmedStatus);
    const onDoors = await this.host.moneyOnTheDoors(order);
    this.host.assertNotPayingDoorOrder(onDoors, trimmedStatus, paymentStatus);
    this.host.assertNoDoorPaymentFields(onDoors, paymentData);

    // W10-STORE-ORDER-PAID (D-112, V18-T2c): paymentStatus PAID takes a member with revenue write (403 otherwise,
    // nothing written), and an order not paid yet is marked PAID only through the paid door. Its status alone (a
    // fulfilment change) stays open to every member.
    // Review (SEC-SOP-4; D-46): so does every other write of a payment field. Any member wrote a settled state as it
    // was sent (paymentStatus COMPLETED or REFUNDED takes the order off the open payables, and REFUNDED makes the paid
    // door refuse the owner, 409), and any method or reference.
    const writesPayment = ORDER_PAYMENT_FIELDS.some((field) => paymentData?.[field] !== undefined);
    if (writesPayment) await this.host.storeOrders().assertMemberMayRecordPayments(businessId, actorId);
    // W11-ORDER-PAID-VALUES (D-117): after the 403 (a member without revenue write is refused whatever the value), a
    // payment status outside PAID and the allow-list is refused with nothing written and no event (REFUNDED: review
    // SEC-W11OPV-1).
    this.host.assertWritablePaymentStatus(paymentStatus, order.paymentStatus);
    const include = { items: { include: { product: true } }, shipments: true } as const;
    if (marksPaymentPaid(paymentStatus) && (order.paymentStatus ?? '').toUpperCase() !== 'PAID') {
      // W1F-ORDER-TRANSITIONS (D-198): refuse backwards moves from shipped/delivered/completed BEFORE recording
      // payment. Cancelled/refunded orders fall through to completeCheckout (refuseClosedOrder: true) which refuses
      // them with 409 ('This order is cancelled and cannot be completed', V87-19).
      const fromNamed = namedOrderStatus(order.status);
      if (fromNamed !== 'cancelled' && fromNamed !== 'refunded') {
        assertStatusEditTransition(order.status, trimmedStatus);
      }
      const { doorStatus } = await this.host.recordPaymentThroughDoor(order, {
        actorId,
        paymentMethod: paymentData?.paymentMethod,
        paymentRef: paymentData?.paymentRef,
        customer: paymentData,
        paidStatus: trimmedStatus,
      });
      if (doorStatus === null) {
        // W10-SOP-FIX (SOP-V2; D-112): a concurrent marking recorded the payment and this one recorded nothing. Its
        // status was not written, so it announces nothing: it emitted its lifecycle event for the status it asked
        // for, e.g. store_order.shipped for an order stored paid (CommerceIntegrationService.handleOrderShipped's
        // notification, contact event, outbound webhook and PAID shipping Expense). Answered with the order as stored,
        // as the door answers a marking that met a paid order (200: a double submit is not an error).
        return this.host.prisma.client.marketplaceOrder.findFirstOrThrow({ where: { id: orderId, businessId }, include });
      }
      // The status asked for, where the door kept a fulfilment status already past it (completeCheckout does not
      // rewind one). Read from the door's own row (review CR-W10SOP-1): a read after its store_order.paid can already
      // show the routing listener's status, which is not undone here.
      let paid;
      if (doorStatus !== trimmedStatus) {
        assertStatusEditTransition(doorStatus, trimmedStatus);
        const { count } = await this.host.prisma.client.marketplaceOrder.updateMany({
          where: { id: orderId, businessId, status: doorStatus },
          data: { status: trimmedStatus },
        });
        if (count === 0) throw new ConflictException(ORDER_STATUS_CHANGED_DURING_EDIT);
        paid = await this.host.prisma.client.marketplaceOrder.findFirstOrThrow({ where: { id: orderId, businessId }, include });
      } else {
        paid = await this.host.prisma.client.marketplaceOrder.findFirstOrThrow({ where: { id: orderId, businessId }, include });
      }
      // The door has emitted store_order.paid with its invoice; any other status keeps its own lifecycle event.
      this.host.emitOrderLifecycleEvent(businessId, paid, trimmedStatus);
      // W11-SHIPPING-EXPENSE-ONCE (D-126): this marking recorded the payment and wrote shipped (V18-T2l: the losing
      // marking above returned with nothing booked).
      if (trimmedStatus.toLowerCase() === 'shipped') await this.host.bookShippingExpenseOnce(businessId, orderId, actorId);
      return paid;
    }

    const updateData: any = { status: trimmedStatus };
    if (paymentData) {
      // W11-ORDER-PAID-VALUES (D-117): the value is written upper-cased. PAID reaches here only for an order already
      // stored paid in any case (outside the door: the Shopify sync, a legacy row), REFUNDED only for one stored
      // REFUNDED. Review CR-W11OPV-1: the canonical spelling is written over a stored 'paid' or 'Paid' (what the base's
      // lowercase write left over a stored PAID), which the readers that filter paymentStatus 'PAID' do not count and
      // no other route makes canonical; over a stored 'PAID' it changes nothing.
      if (paymentStatus !== undefined) updateData.paymentStatus = paymentStatus;
      updateData.paymentMethod = paymentData.paymentMethod;
      updateData.paymentRef = paymentData.paymentRef;
    }

    if (cancelsOrder(trimmedStatus)) {
      // W11-ORDER-CANCEL-RELEASE (F-35; owner ruling D-136): a cancel is the fulfil 'cancel' action's, in one transaction
      // under the order's routing claim. releaseOrderFulfilmentForCancel waits for a router to commit, re-reads the
      // status (400 with nothing written for an order that can no longer be cancelled: shipped, delivered, completed,
      // cancelled, refunded), gives back what its LOCAL_STOCK routes reserved and cancels its routes; then the cancelled
      // step, and the status as sent with the payment fields the member may write (compare-and-set, as below). It wrote
      // the status alone: the order's routes stayed RESERVED and their stock reserved for good, an order being routed
      // got its routes and reservations after the cancel, and a shipped order was cancelled. A cancel records no refund
      // and keeps a paid order's payment. One store_order.cancelled once it has committed.
      // Review SEC-W11OCR-1: the status is stored trimmed, in the case sent (the web's CANCELLED unchanged). Stored
      // with its spaces (' cancelled '), it was released and announced cancelled, but isClosedStorefrontOrder (upper-
      // cased, not trimmed) did not read it as closed: the paid doors (PATCH paid, complete-offline, the public
      // checkout) then recorded a payment on the cancelled order.
      const cancelled = await this.host.prisma.client.$transaction(async (tx) => {
        // Review OCR-COR-1: the status read in any case, padded or not (statusEditMayCancel): an open order stored
        // 'processing' or 'on_hold' (this route writes any status as sent) was refused 400 by canTransitionOrder alone.
        const readStatus = await releaseOrderFulfilmentForCancel(tx, businessId, orderId, statusEditMayCancel);
        await appendOrderTimeline(tx, businessId, orderId, [
          { status: 'cancelled', timestamp: new Date().toISOString(), note: 'Order cancelled' },
        ]);
        // Review OCR-COR-2 (D-136): compare-and-set on the status read under the claim (and, with payment fields, on
        // the payment status read above, as below). A ship takes no claim, so one that committed while the release
        // waited for its stock rows had 'cancelled' written over it by id: 409 now, the transaction rolled back (the
        // release with it), nothing written and no event.
        const { count } = await tx.marketplaceOrder.updateMany({
          where: { id: orderId, businessId, status: readStatus, ...(writesPayment ? { paymentStatus: order.paymentStatus } : {}) },
          data: updateData,
        });
        if (count === 0) {
          const now = await tx.marketplaceOrder.findFirst({ where: { id: orderId, businessId }, select: { status: true, paymentStatus: true } });
          throw new ConflictException(
            writesPayment && now?.status === readStatus ? ORDER_PAYMENT_STATUS_CHANGED : ORDER_STATUS_CHANGED_DURING_CANCEL,
          );
        }
        return tx.marketplaceOrder.findFirstOrThrow({ where: { id: orderId, businessId }, include });
      }, ROUTING_CLAIM_TX_OPTIONS);
      this.host.emitOrderLifecycleEvent(businessId, cancelled, 'cancelled');
      return cancelled;
    }

    // W1F-ORDER-TRANSITIONS (D-198 `orderstatus`, SEC-W11OCR-2): refuse backwards moves from SHIPPED, DELIVERED, or
    // COMPLETED, and refuse reopening terminal CANCELLED/REFUNDED orders.
    // D-117 (SEC-W11OPV-1, V18-T2o2): keep canonicalizing paymentStatus REFUNDED on an already-REFUNDED order when
    // closing its status to 'completed' (terminal, no lifecycle event, no reopening).
    const canonicalizingRefundedToCompleted =
      namedOrderStatus(order.status) === 'refunded' &&
      normalisedPaymentStatus(order.paymentStatus) === 'REFUNDED' &&
      paymentStatus === 'REFUNDED' &&
      namedOrderStatus(trimmedStatus) === 'completed';
    if (!canonicalizingRefundedToCompleted) {
      assertStatusEditTransition(order.status, trimmedStatus);
    }

    // W1F-ORDER-TRANSITIONS (D-198, reverse race) & W11-ORDER-PAID-VALUES (SEC-W11OPV-2): compare-and-set on the
    // status read above (and paymentStatus when writing payment fields), so a concurrent cancel, delivery, or ship
    // is never overwritten by a stale status edit. Idempotent concurrent same-status PATCHes (e.g. double-submit
    // 'shipped', SE-03) retry CAS against the already-committed same status when still permitted.
    let { count } = await this.host.prisma.client.marketplaceOrder.updateMany({
      where: {
        id: orderId,
        businessId,
        status: order.status,
        ...(writesPayment ? { paymentStatus: order.paymentStatus } : {}),
      },
      data: updateData,
    });
    if (count === 0) {
      const now = await this.host.prisma.client.marketplaceOrder.findFirst({
        where: { id: orderId, businessId },
        select: { status: true, paymentStatus: true },
      });
      if (
        now &&
        now.status === updateData.status &&
        (!writesPayment || now.paymentStatus === order.paymentStatus) &&
        statusEditMayTransition(now.status, updateData.status)
      ) {
        const retry = await this.host.prisma.client.marketplaceOrder.updateMany({
          where: {
            id: orderId,
            businessId,
            status: now.status,
            ...(writesPayment ? { paymentStatus: order.paymentStatus } : {}),
          },
          data: updateData,
        });
        count = retry.count;
      }
      if (count === 0) {
        const latest = await this.host.prisma.client.marketplaceOrder.findFirst({
          where: { id: orderId, businessId },
          select: { status: true, paymentStatus: true },
        });
        throw new ConflictException(
          writesPayment && latest?.status === order.status ? ORDER_PAYMENT_STATUS_CHANGED : ORDER_STATUS_CHANGED_DURING_EDIT,
        );
      }
    }
    const updated = await this.host.prisma.client.marketplaceOrder.findFirstOrThrow({ where: { id: orderId, businessId }, include });

    this.host.emitOrderLifecycleEvent(businessId, updated, trimmedStatus);
    // W11-SHIPPING-EXPENSE-ONCE (D-126): after the shipped write has committed; store_order.shipped books nothing.
    if (trimmedStatus.toLowerCase() === 'shipped') await this.host.bookShippingExpenseOnce(businessId, orderId, actorId);

    return updated;
  }

  async updateShipment(businessId: string, shipmentId: string, data: any) {
    const shipment = await this.host.prisma.client.shipment.findFirst({
      where: { id: shipmentId, businessId },
    });
    if (!shipment) throw new NotFoundException('Shipment not found');

    const updateData: Record<string, unknown> = {
      trackingNumber: data.trackingNumber,
      carrier: data.carrier,
      status: data.status,
      originCountry: data.originCountry,
      destinationCountry: data.destinationCountry,
      destinationAddress: data.destinationAddress,
      weight: data.weight,
      weightUnit: data.weightUnit,
      dimensions: data.dimensions,
      shippingCost: data.shippingCost,
      currency: data.currency,
    };
    if (data.status === 'SHIPPED' && !shipment.shippedAt) {
      updateData.shippedAt = new Date();
    }
    if (data.status === 'DELIVERED' && !shipment.deliveredAt) {
      updateData.deliveredAt = new Date();
    }
    if (data.estimatedDelivery) {
      updateData.estimatedDelivery = new Date(data.estimatedDelivery);
    }

    return this.host.prisma.client.shipment.update({
      where: { id: shipmentId },
      data: updateData,
      include: { order: true },
    });
  }

  async updateCustomsDeclaration(businessId: string, declId: string, data: any) {
    const decl = await this.host.prisma.client.customsDeclaration.findFirst({
      where: { id: declId, businessId },
    });
    if (!decl) throw new NotFoundException('Customs declaration not found');

    const updateData: Record<string, unknown> = {
      declarationType: data.declarationType,
      referenceNumber: data.referenceNumber,
      hsCode: data.hsCode,
      goodsDescription: data.goodsDescription,
      originCountry: data.originCountry,
      destinationCountry: data.destinationCountry,
      declaredValue: data.declaredValue,
      currency: data.currency,
      dutyRate: data.dutyRate,
      dutyAmount: data.dutyAmount,
      vatAmount: data.vatAmount,
      totalCharges: data.totalCharges,
      documents: data.documents,
      notes: data.notes,
      status: data.status,
    };
    if (data.status === 'FILED' && !decl.filedAt) {
      updateData.filedAt = new Date();
    }
    if (data.status === 'CLEARED' && !decl.clearedAt) {
      updateData.clearedAt = new Date();
    }

    return this.host.prisma.client.customsDeclaration.update({
      where: { id: declId },
      data: updateData,
    });
  }

  async getDashboard(businessId: string) {
    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

    const [
      totalListings,
      activeListings,
      totalOrders,
      pendingOrders,
      totalShipments,
      inTransitShipments,
      pendingCustoms,
      activePreOrders,
      openPurchaseOrders,
      warehouses,
      monthlyRevenue,
    ] = await Promise.all([
      this.host.prisma.client.marketplaceListing.count({ where: { businessId } }),
      this.host.prisma.client.marketplaceListing.count({ where: { businessId, isActive: true } }),
      this.host.prisma.client.marketplaceOrder.count({ where: { businessId } }),
      this.host.prisma.client.marketplaceOrder.count({ where: { businessId, status: { in: ['placed', 'awaiting_payment', 'awaiting_fulfillment', 'PENDING'] } } }),
      this.host.prisma.client.shipment.count({ where: { businessId } }),
      this.host.prisma.client.shipment.count({ where: { businessId, status: 'IN_TRANSIT' } }),
      this.host.prisma.client.customsDeclaration.count({ where: { businessId, status: { in: ['DRAFT', 'FILED'] } } }),
      this.host.prisma.client.preOrder.count({ where: { businessId, status: 'PENDING' } }),
      this.host.prisma.client.purchaseOrder.count({ where: { businessId, status: { in: ['DRAFT', 'SENT', 'CONFIRMED'] } } }),
      this.host.prisma.client.warehouse.count({ where: { businessId, isActive: true } }),
      this.host.prisma.client.marketplaceOrder.aggregate({
        where: { businessId, paymentStatus: 'PAID', createdAt: { gte: startOfMonth } },
        _sum: { total: true },
      }),
    ]);

    const reachBreakdown = await this.host.prisma.client.marketplaceListing.groupBy({
      by: ['marketReach'],
      where: { businessId, isActive: true },
      _count: true,
    });

    return {
      listings: { total: totalListings, active: activeListings, reachBreakdown: reachBreakdown.map(r => ({ reach: r.marketReach, count: r._count })) },
      orders: { total: totalOrders, pending: pendingOrders },
      shipping: { total: totalShipments, inTransit: inTransitShipments },
      customs: { pending: pendingCustoms },
      preOrders: { active: activePreOrders },
      procurement: { openPOs: openPurchaseOrders },
      warehouses: { count: warehouses },
      revenue: { monthly: Number(monthlyRevenue._sum.total ?? 0) },
    };
  }

  /**
   * V1-AR-ACCESS-2 (AR-08, owner ruling D-375): the anonymous order-status read
   * (GET /marketplace/order-status/:token) answers an explicit projection, what
   * a customer needs to follow the order: its number, status, payment status,
   * totals, currency, created date, its items (name, quantity, prices), its
   * shipments' tracking status, the fulfilment steps of its timeline and the
   * business's public contact. No payment reference, metadata, customer
   * contact, address, internal id or product row.
   */
  async getOrderByToken(token: string) {
    const order = await this.host.prisma.client.marketplaceOrder.findFirst({
      where: {
        metadata: { path: ['publicToken'], equals: token },
      },
      select: {
        orderNumber: true,
        status: true,
        paymentStatus: true,
        subtotal: true,
        shippingFee: true,
        taxAmount: true,
        dutyAmount: true,
        discountAmount: true,
        total: true,
        currency: true,
        createdAt: true,
        metadata: true,
        items: { select: { name: true, quantity: true, unitPrice: true, total: true } },
        shipments: {
          select: {
            carrier: true,
            trackingNumber: true,
            status: true,
            estimatedDelivery: true,
            shippedAt: true,
            deliveredAt: true,
          },
        },
        business: {
          select: {
            name: true,
            email: true,
            phone: true,
            whatsapp: true,
            slug: true,
            logoUrl: true,
            primaryColor: true,
            secondaryColor: true,
          },
        },
      },
    });
    if (!order) throw new NotFoundException('Order not found');

    const { metadata, items, shipments, business, ...fields } = order;
    return {
      orderNumber: fields.orderNumber,
      status: fields.status,
      paymentStatus: fields.paymentStatus,
      subtotal: Number(fields.subtotal),
      shippingFee: Number(fields.shippingFee),
      taxAmount: Number(fields.taxAmount),
      dutyAmount: Number(fields.dutyAmount),
      discountAmount: Number(fields.discountAmount),
      total: Number(fields.total),
      currency: fields.currency,
      createdAt: fields.createdAt,
      items: (items ?? []).map((i) => ({ name: i.name, quantity: i.quantity, unitPrice: Number(i.unitPrice), total: Number(i.total) })),
      shipments: (shipments ?? []).map((sh) => ({
        carrier: sh.carrier,
        trackingNumber: sh.trackingNumber,
        status: sh.status,
        estimatedDelivery: sh.estimatedDelivery,
        shippedAt: sh.shippedAt,
        deliveredAt: sh.deliveredAt,
      })),
      business: business
        ? {
            name: business.name,
            email: business.email,
            phone: business.phone,
            whatsapp: business.whatsapp,
            slug: business.slug,
            logoUrl: business.logoUrl,
            primaryColor: business.primaryColor,
            secondaryColor: business.secondaryColor,
          }
        : null,
      statusTimeline: publicOrderTimeline(metadata),
    };
  }

  /**
   * @param actorId the authenticated member (MarketplaceController); the
   *   refunder of a 'refund' (refundThroughDoor, or the Expense refund below).
   *
   * G6PUB-R3-STORE-ORDER-DOORS review (SEC-R3-1): the 'refund' of an order
   * whose money is on its checkout invoice (moneyOnTheDoors: a STOREFRONT
   * order, or a STANDARD order created paid, D-77) is the D-14 refund door,
   * refundThroughDoor. Only STOREFRONT orders went there, so a D-77 order's
   * refund set paymentStatus REFUNDED for any member (also one the paid create
   * refuses, revenue:read) and booked the client's refundAmount as an Expense,
   * its invoice still PAID and its payment SUCCESSFUL. Any other order's
   * refund books an Expense of the amount refunded: it takes revenue write
   * (D-46: 403 otherwise) and an amount above 0 up to the order total (400
   * otherwise), both checked before anything is written.
   */
  async fulfillOrder(businessId: string, orderId: string, action: string, data?: any, actorId: string | null = null) {
    const order = await this.host.prisma.client.marketplaceOrder.findFirst({
      where: { id: orderId, businessId },
      include: { items: { include: { product: true } }, shipments: true },
    });
    if (!order) throw new NotFoundException('Order not found');
    let expenseRefundAmount: number | undefined;
    if (action === 'refund') {
      if (await this.host.moneyOnTheDoors(order)) {
        return this.host.refundThroughDoor(businessId, order, data, actorId);
      }
      await this.host.storeOrders().assertMemberMayRecordPayments(businessId, actorId);
      expenseRefundAmount = this.host.expenseRefundAmount(order, data?.refundAmount);
    } else if ((order.type ?? '').toUpperCase() === 'QUICK_SALE') {
      throw new BadRequestException(
        'A quick sale is already completed at checkout and cannot run fulfilment actions; use refund to reverse it',
      );
    }

    // W10-SOP-FIX (SOP-V4): the timeline steps this action adds, appended to the order's statusTimeline in one statement
    // (order-metadata.ts). The timeline read with the order above was written back whole with them, over the steps the
    // routing listener, autoRouteOrder and routeOrder appended in between.
    const steps: Array<Record<string, unknown>> = [];
    const now = new Date().toISOString();

    const isStorefront = (order.type ?? '').toUpperCase() === 'STOREFRONT';
    const isPaid = String(order.paymentStatus ?? '').toUpperCase() === 'PAID';
    let newStatus = order.status;
    const updateData: Record<string, unknown> = {};

    switch (action) {
      case 'confirm': {
        if (!canTransitionOrder(order.status, 'awaiting_payment')) {
          throw new BadRequestException(`Cannot confirm order from ${order.status} status`);
        }
        // W11-STOREFRONT-FULFIL-STEPS (Journey G, option A): STOREFRONT orders advance in their own vocabulary
        // (PENDING -> CONFIRMED -> PROCESSING); CONFIRMED normalizes to awaiting_payment. STANDARD orders unchanged.
        newStatus = isStorefront ? 'CONFIRMED' : 'awaiting_payment';
        steps.push({ status: newStatus, timestamp: now, note: data?.note ?? 'Order confirmed, awaiting payment' });
        break;
      }

      case 'mark_awaiting_payment': {
        if (!canTransitionOrder(order.status, 'awaiting_payment')) {
          throw new BadRequestException(`Cannot transition order from ${order.status} to awaiting_payment`);
        }
        newStatus = 'awaiting_payment';
        steps.push({ status: 'awaiting_payment', timestamp: now, note: data?.note });
        break;
      }

      case 'mark_paid': {
        this.host.assertNotPayingDoorOrder(await this.host.moneyOnTheDoors(order), 'paid');
        // W10-STORE-ORDER-PAID review (SEC-SOP-1): the method and reference it records are plain strings (400).
        assertPlainField('paymentMethod', data?.paymentMethod, true);
        assertPlainField('paymentRef', data?.paymentRef, true);
        // W10-STORE-ORDER-PAID (D-112, V18-T2c): a member with revenue write (403 otherwise, nothing written), and the
        // payment recorded through the paid door (recordPaymentThroughDoor). This action used to set paid/PAID for any
        // member with no invoice, payment or posting, and emitted store_order.paid itself.
        await this.host.storeOrders().assertMemberMayRecordPayments(businessId, actorId);
        if ((order.paymentStatus ?? '').toUpperCase() === 'PAID') {
          throw new BadRequestException('This order is already marked paid');
        }
        if (!canTransitionOrder(order.status, 'paid')) {
          throw new BadRequestException(`Cannot transition order from ${order.status} to paid`);
        }
        // The door writes paid / PAID with its books and emits one store_order.paid carrying the invoice. The fulfilment
        // timeline step (not money state; the member's own reference noted) is written before it, so the listeners its
        // event starts read it (review CR-W10SOP-1), and is taken back if the door refuses.
        const reference = typeof data?.paymentRef === 'string' && data.paymentRef.trim() ? data.paymentRef.trim() : null;
        const { doorStatus } = await this.host.recordPaymentThroughDoor(order, {
          actorId,
          paymentMethod: data?.paymentMethod,
          paymentRef: data?.paymentRef,
          customer: data,
          paidStatus: 'paid',
          timelineEntry: { status: 'paid', timestamp: now, note: data?.note, ...(reference ? { reference } : {}) },
        });
        const paidOrder = await this.host.prisma.client.marketplaceOrder.findFirstOrThrow({
          where: { id: orderId, businessId },
          include: { items: { include: { product: true } }, shipments: true, business: { select: { name: true } } },
        });
        if (doorStatus === null) {
          // W10-SOP-FIX (SOP-V1; D-112): a concurrent marking recorded the payment; this one recorded nothing and has
          // taken its timeline step back (recordPaymentThroughDoor). It runs nothing that follows a payment: each
          // marking routed the order (one LOCAL_STOCK RESERVED route per call, so stock and reserved dropped once per
          // route at ship, and a DROPSHIP listing raised one supplier PO per route) and sent the customer another
          // order_confirmed email. Answered 200 with the order as stored, paid, as the door answers a marking that met a
          // paid order: a double click on mark paid is not an error (a later click, once the order is read PAID, is
          // still 400 above).
          return paidOrder;
        }
        this.host.autoRouteOrder(businessId, orderId, true);
        this.host.sendFulfillmentNotification(businessId, paidOrder, 'paid', data).catch((err) =>
          this.host.logger.error(`Failed to send paid notification: ${(err as Error).message}`),
        );
        return paidOrder;
      }

      case 'route': {
        if (!canTransitionOrder(order.status, 'awaiting_fulfillment')) {
          throw new BadRequestException(`Cannot route order from ${order.status} status`);
        }
        newStatus = 'awaiting_fulfillment';
        // W10-SOP-FIX (SOP-V4): status and step in one statement.
        await appendOrderTimeline(
          this.host.prisma.client,
          businessId,
          orderId,
          [{ status: 'awaiting_fulfillment', timestamp: now, note: data?.note }],
          { status: newStatus },
        );
        await this.host.fulfillmentRoutingService.routeOrder(businessId, orderId);
        const routedOrder = await this.host.prisma.client.marketplaceOrder.findFirst({
          where: { id: orderId },
          include: { items: { include: { product: true } }, shipments: true, business: { select: { name: true } } },
        });
        return routedOrder;
      }

      case 'process': {
        const target = 'picking_packing';
        // W11-STOREFRONT-FULFIL-STEPS (Journey G, option A): a STOREFRONT order paid through the D-112 door stays
        // stored CONFIRMED with paymentStatus PAID (ROUTING_ADVANCES_FROM keeps it out of marketplace statuses).
        // Admit it here and store 'PROCESSING' (which normalizes to picking_packing so 'ship' keeps working);
        // unpaid CONFIRMED storefront orders stay refused 400, and STANDARD orders are unchanged.
        const paidConfirmedStorefront = isStorefront && order.status === 'CONFIRMED' && isPaid;
        if (!canTransitionOrder(order.status, target) && !paidConfirmedStorefront) {
          throw new BadRequestException(`Cannot process order in ${order.status} status`);
        }
        newStatus = isStorefront ? 'PROCESSING' : target;
        steps.push({ status: target, timestamp: now, note: data?.note });
        await this.host.fulfillmentRoutingService.createPickPackTasks(businessId, orderId, order.items);
        break;
      }

      case 'ship': {
        if (!canTransitionOrder(order.status, 'shipped')) {
          throw new BadRequestException(`Cannot ship order in ${order.status} status`);
        }
        newStatus = 'shipped';
        steps.push({
          status: 'shipped',
          timestamp: now,
          carrier: data?.carrier,
          trackingNumber: data?.trackingNumber,
          trackingUrl: data?.trackingUrl,
          note: data?.note,
        });
        // W11-SHIP-STOCK-DECREMENT (F-26; D-136): shipment creation, tracked stock decrements,
        // SALE/SHIP StockMovement audit rows, and route transitions run inside the transaction
        // below under the order's routing claim (FulfillmentRoutingService.shipOrderFulfilment).
        break;
      }

      case 'deliver': {
        if (!canTransitionOrder(order.status, 'delivered')) {
          throw new BadRequestException(`Cannot deliver order in ${order.status} status`);
        }
        newStatus = 'delivered';
        steps.push({ status: 'delivered', timestamp: now, note: data?.note });

        if (order.shipments?.length > 0) {
          for (const shipment of order.shipments) {
            if (shipment.status !== 'DELIVERED') {
              await this.host.prisma.client.shipment.update({
                where: { id: shipment.id },
                data: { status: 'DELIVERED', deliveredAt: new Date() },
              });
            }
          }
        }

        await this.host.prisma.client.fulfillmentRoute.updateMany({
          where: { businessId, orderId, status: 'SHIPPED' },
          data: { status: 'DELIVERED', resolvedAt: new Date() },
        });
        break;
      }

      case 'complete': {
        if (!canTransitionOrder(order.status, 'completed')) {
          throw new BadRequestException(`Cannot complete order in ${order.status} status`);
        }
        newStatus = 'completed';
        steps.push({ status: 'completed', timestamp: now, note: data?.note });

        await this.host.prisma.client.fulfillmentRoute.updateMany({
          where: { businessId, orderId, status: 'DELIVERED' },
          data: { status: 'COMPLETED', resolvedAt: new Date() },
        });
        break;
      }

      case 'cancel': {
        // W1F-ORDER-TRANSITIONS (D-198): same case-insensitive open-status read (including 'on_hold') as the status-edit
        // cancels, re-checked under the routing claim inside cancelOrderFulfilment.
        if (!statusEditMayCancel(order.status)) {
          throw new BadRequestException(`Cannot cancel order in ${order.status} status`);
        }
        newStatus = 'cancelled';
        steps.push({ status: 'cancelled', timestamp: now, reason: data?.reason, note: data?.note });
        // W10-Z4-ROUTE-FIX (SEAMZ4-CR-2): the reservations are released and the routes cancelled in the transaction
        // below, under the order's routing claim (FulfillmentRoutingService.cancelOrderFulfilment), with the status.
        break;
      }

      case 'refund': {
        if (!canTransitionOrder(order.status, 'refunded')) {
          throw new BadRequestException(`Cannot refund order in ${order.status} status`);
        }
        newStatus = 'refunded';
        steps.push({
          status: 'refunded',
          timestamp: now,
          refundAmount: expenseRefundAmount,
          reason: data?.reason,
          note: data?.note,
        });
        updateData.paymentStatus = 'REFUNDED';
        break;
      }

      case 'add_tracking': {
        steps.push({
          status: 'TRACKING_UPDATED',
          timestamp: now,
          carrier: data?.carrier,
          trackingNumber: data?.trackingNumber,
          trackingUrl: data?.trackingUrl,
        });

        if (data?.carrier || data?.trackingNumber) {
          const existingShipment = order.shipments?.find((s: any) => s.orderId === orderId);
          if (existingShipment) {
            await this.host.prisma.client.shipment.update({
              where: { id: existingShipment.id },
              data: {
                carrier: data.carrier ?? existingShipment.carrier,
                trackingNumber: data.trackingNumber ?? existingShipment.trackingNumber,
              },
            });
          } else {
            await this.host.prisma.client.shipment.create({
              data: {
                businessId,
                orderId,
                carrier: data.carrier,
                trackingNumber: data.trackingNumber,
                status: 'PREPARING',
                destinationAddress: order.shippingAddress ?? undefined,
              },
            });
          }
        }
        break;
      }

      default:
        throw new BadRequestException(`Unknown fulfillment action: ${action}`);
    }

    // W1F-ORDER-TRANSITIONS review R1-SEC-02: add_tracking only appends tracking metadata/timeline and must never
    // overwrite a concurrent status change (ship/deliver/cancel) back to stale order.status.
    if (action !== 'add_tracking') {
      updateData.status = newStatus;
    }

    // W10-SOP-FIX (SOP-V4): the steps are appended in one statement, committed with the status (and, for a refund, the
    // payment status) in one transaction; the rest of the metadata is the row's own.
    // W10-Z4-ROUTE-FIX (seam review SEAMZ4-CR-2): a cancel takes the order's routing claim first, and releases its
    // reservations and cancels its routes in the same transaction as the cancelled status. It released what had
    // committed with no claim, so an order being routed kept the RESERVED routes and reserved stock its router then
    // committed, with 'routed' written over the cancel. A cancel now waits for the router, and the order's status is
    // checked again under the claim (400 when it can no longer be cancelled).
    // W11-SHIP-STOCK-DECREMENT (F-26; D-136): a ship likewise runs under the order's routing claim in this transaction
    // (shipOrderFulfilment), locking its tracked stock rows in the global order and decrementing processed or reserved
    // LOCAL_STOCK routes once before the timeline step and shipped status commit.
    // W1F-ORDER-TRANSITIONS (D-198; review R1-SEC-02): every status-writing fulfillOrder action compare-and-sets on
    // (id, businessId, status: readStatus), rolling back the transaction with 409 if another writer committed a status
    // change meanwhile ('cancel' and 'ship' use the status re-read under the routing claim; other actions use
    // order.status). add_tracking writes only the timeline step and reads back the current order row.
    const fulfillInclude = { items: { include: { product: true } }, shipments: true, business: { select: { name: true } } } as const;
    let decrementedStockIds: string[] = [];
    const updated = await this.host.prisma.client.$transaction(
      async (tx) => {
        let readStatus = order.status;
        if (action === 'cancel') {
          readStatus = await this.host.fulfillmentRoutingService.cancelOrderFulfilment(tx, businessId, orderId);
        } else if (action === 'ship') {
          const shipped = await this.host.fulfillmentRoutingService.shipOrderFulfilment(
            tx,
            businessId,
            orderId,
            data,
            actorId,
          );
          decrementedStockIds = shipped.decrementedStockIds;
          readStatus = shipped.readStatus;
        }
        await appendOrderTimeline(tx, businessId, orderId, steps);
        if (action === 'add_tracking') {
          return tx.marketplaceOrder.findFirstOrThrow({
            where: { id: orderId, businessId },
            include: fulfillInclude,
          });
        }
        const { count } = await tx.marketplaceOrder.updateMany({
          where: { id: orderId, businessId, status: readStatus },
          data: updateData,
        });
        if (count === 0) {
          throw new ConflictException(
            action === 'cancel' ? ORDER_STATUS_CHANGED_DURING_CANCEL : ORDER_STATUS_CHANGED_DURING_EDIT,
          );
        }
        return tx.marketplaceOrder.findFirstOrThrow({
          where: { id: orderId, businessId },
          include: fulfillInclude,
        });
      },
      action === 'cancel' || action === 'ship' ? ROUTING_CLAIM_TX_OPTIONS : undefined,
    );

    if (action === 'ship') {
      for (const stockId of decrementedStockIds) {
        await this.host.fulfillmentRoutingService
          .checkAndAlertReorderThreshold(businessId, stockId)
          .catch((err) => this.host.logger.error(`Failed to check reorder threshold for stock ${stockId}: ${(err as Error).message}`));
      }
    }

    this.host.emitOrderLifecycleEvent(businessId, updated, newStatus, {
      refundAmount: action === 'refund' ? expenseRefundAmount : undefined,
    });
    // W11-SHIPPING-EXPENSE-ONCE (D-126): the 'ship', after its transaction has committed.
    if (action === 'ship') await this.host.bookShippingExpenseOnce(businessId, orderId, actorId);

    // W11-STOREFRONT-FULFIL-STEPS review (SEC-P57-1): 'confirm' previously wrote 'awaiting_payment' (unmapped in
    // notificationMap) and neither STANDARD confirm nor PATCH /site/.../status 'CONFIRMED' mails the customer. Skip
    // fulfillment mail on 'confirm' so an unpaid storefront confirm does not send order_confirmed or consume the
    // customer's one-time referral invite marker before payment.
    if (action !== 'confirm') {
      this.host.sendFulfillmentNotification(businessId, updated, newStatus, data).catch((err) =>
        this.host.logger.error(`Failed to send fulfillment notification: ${(err as Error).message}`),
      );
    }

    return updated;
  }

  async sendFulfillmentNotification(
    businessId: string,
    order: any,
    status: string,
    data?: any,
  ) {
    const customerEmail = order.customerEmail;
    const customerName = order.customerName || 'Customer';
    if (!customerEmail) return;

    const notificationMap: Record<string, string> = {
      CONFIRMED: 'order_confirmed',
      SHIPPED: 'order_shipped',
      DELIVERED: 'order_delivered',
      CANCELLED: 'order_cancelled',
      REFUNDED: 'order_refunded',
      paid: 'order_confirmed',
      shipped: 'order_shipped',
      delivered: 'order_delivered',
      cancelled: 'order_cancelled',
      refunded: 'order_refunded',
    };

    if (status === 'CONFIRMED' && String(order.paymentStatus ?? '').toUpperCase() !== 'PAID') return;

    const type = notificationMap[status];
    if (!type) return;

    const items = (order.items ?? []).map((i: any) => {
      const unitPrice = Number(i.unitPrice ?? i.price ?? 0);
      return {
        name: i.product?.name ?? i.name ?? 'Item',
        quantity: i.quantity,
        unitPrice,
        total: i.total != null ? Number(i.total) : i.quantity * unitPrice,
      };
    });

    const itemsTotal = items.reduce((sum: number, i: any) => sum + (i.total ?? 0), 0);
    const shippingFee = Number(order.shippingFee ?? 0);

    const templateData: Record<string, any> = {
      orderNumber: order.orderNumber ?? order.id,
      customerName,
      items,
      subtotal: itemsTotal,
      shippingFee,
      total: Number(order.total ?? 0),
      currency: order.currency ?? 'USD',
      businessName: order.business?.name ?? 'Store',
      trackingUrl: data?.trackingUrl,
      carrier: data?.carrier,
      trackingNumber: data?.trackingNumber,
      reason: data?.reason,
      refundAmount: data?.refundAmount != null ? Number(data.refundAmount) : Number(order.total ?? 0),
      deliveredAt: (status === 'DELIVERED' || status === 'delivered') ? new Date().toISOString() : undefined,
    };

    await this.host.emailService.send({
      businessId,
      type: type as NotificationType,
      recipientEmail: customerEmail,
      recipientName: customerName,
      templateData,
      dedupeKey: `${type}-${order.id}`,
    });
  }
}
