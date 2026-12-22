import { Injectable, Logger, BadRequestException, Inject } from '@nestjs/common';
import { ownStockRows, resolveInventoryMode } from '../../core/inventory/inventory-mode';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PrismaService } from '../../core/prisma/prisma.service';
import { TransactionalEmailService } from '../notifications/transactional-email.service';
import { ExpensePostingService } from '../finance/expense-posting.service';
import { appendOrderTimeline, appendOrderTimelineAdvancingStatus } from './order-metadata';
import { isLostTransactionConflict, lockStockRowsInOrder } from '../../core/inventory/stock-lock-order';
import {
  claimOrderRouting,
  normalizeOrderStatus,
  releaseOrderFulfilmentForCancel,
  ROUTING_ADVANCES_FROM,
  ROUTING_CLAIM_ATTEMPTS,
  ROUTING_CLAIM_TX_OPTIONS,
  statusEditMayCancel,
  type FulfillmentRouteShape,
  type FulfillmentRouteStatus,
  type FulfillmentStrategy,
  type InventoryAlert,
  type ListingShape,
  type MarketplaceOrderShape,
  type OrderItemShape,
  type OrderMetadata,
  type OrderStatusTimelineEntry,
  type RouteMetadata,
  type RoutingTx,
} from './fulfillment-routing.domain';
import { FulfillmentExecutionDelegate } from './fulfillment-execution.delegate';
import { FulfillmentPoInventoryDelegate } from './fulfillment-po-inventory.delegate';

export {
  assertStatusEditTransition,
  canTransitionOrder,
  claimOrderRouting,
  namedOrderStatus,
  normalizeOrderStatus,
  ORDER_STATUS_CHANGED_DURING_CANCEL,
  ORDER_STATUS_CHANGED_DURING_EDIT,
  ORDER_STATUSES,
  PURCHASE_ORDER_CHANGED,
  releaseOrderFulfilmentForCancel,
  ROUTING_CLAIM_TX_OPTIONS,
  statusEditMayCancel,
  statusEditMayTransition,
  type FulfillmentRouteShape,
  type FulfillmentRouteStatus,
  type FulfillmentStrategy,
  type InventoryAlert,
  type ListingShape,
  type MarketplaceOrderShape,
  type OrderItemShape,
  type OrderMetadata,
  type OrderStatus,
  type OrderStatusTimelineEntry,
  type RouteMetadata,
  type RoutingTx,
} from './fulfillment-routing.domain';

@Injectable()
export class FulfillmentRoutingService {
  private readonly logger = new Logger(FulfillmentRoutingService.name);
  private readonly executionDelegate: FulfillmentExecutionDelegate;
  private readonly poInventoryDelegate: FulfillmentPoInventoryDelegate;

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(TransactionalEmailService) private readonly emailService: TransactionalEmailService,
    @Inject(EventEmitter2) private readonly events: EventEmitter2,
    @Inject(ExpensePostingService) private readonly expensePosting: ExpensePostingService,
  ) {
    this.executionDelegate = new FulfillmentExecutionDelegate(this.prisma, this.logger);
    this.poInventoryDelegate = new FulfillmentPoInventoryDelegate(
      this.prisma,
      this.events,
      this.expensePosting,
      this.logger,
    );
  }


  private generatePONumber(): string {
    const prefix = 'PO';
    const timestamp = Date.now().toString(36).toUpperCase();
    const rand = Math.random().toString(36).substring(2, 6).toUpperCase();
    return `${prefix}-${timestamp}-${rand}`;
  }

  /**
   * W10-SOP-FIX review (SOPFIX-SEC-1, SOPFIX-R1; D-112): routing claims the
   * order before it reads the order's routes. A paid order is routed by two
   * routers on purpose (mark_paid's or createOrder's un-awaited autoRouteOrder,
   * and StoreOrderRoutingListener on the paid door's store_order.paid, the
   * safety net), and the manual POST .../route can run beside them. Each read
   * the order's routes, found none and created its own: two LOCAL_STOCK
   * RESERVED routes for one line (the second reservation written over the
   * first), and a DROPSHIP line raised a supplier PurchaseOrder per router.
   *
   * The claim is a transaction-scoped advisory lock on the business and order,
   * taken first in the transaction that reads the routes and writes the new
   * ones with the order's status and timeline steps. A router that meets the
   * order being routed waits for that transaction to commit and then reads its
   * routes (READ COMMITTED: each statement reads what has committed), so it
   * takes the existing-routes path and creates nothing. A failure rolls the
   * routes back with the claim, so the order can be routed again. What follows
   * routing (stock alerts, notifications to the business) runs once the routes
   * have committed.
   *
   * W10-Z4-ROUTE-FIX (seam review SEAMZ4-CR-1): the claim holds every stock row
   * lock it takes to commit, so they are taken first, all at once and in the
   * global order (routeClaimedOrder, core/inventory/stock-lock-order.ts):
   * reserved line by line in line order, two orders naming the same products in
   * opposite order deadlocked (40P01) and one was left unrouted with
   * store_order.routing_failed. A claim transaction lost to a deadlock or a
   * serialization failure anyway is run once more (ROUTING_CLAIM_ATTEMPTS);
   * the work an aborted attempt queued for after commit is dropped with it.
   */
  async routeOrder(businessId: string, orderId: string): Promise<any[]> {
    const { routes, afterCommit } = await this.claimAndRouteOrder(businessId, orderId);
    for (const work of afterCommit) {
      await work().catch((err) =>
        this.logger.error(`After routing order ${orderId}: ${(err as Error).message}`),
      );
    }
    return routes;
  }

  /**
   * routeOrder's claim transaction, run again once when it is lost to a deadlock or a serialization failure
   * (ROUTING_CLAIM_ATTEMPTS). Returns the routes and the work to run once they have committed; what an aborted attempt
   * queued is dropped with it.
   */
  private async claimAndRouteOrder(
    businessId: string,
    orderId: string,
  ): Promise<{ routes: FulfillmentRouteShape[]; afterCommit: Array<() => Promise<void>> }> {
    for (let attempt = 1; ; attempt += 1) {
      const afterCommit: Array<() => Promise<void>> = [];
      try {
        const routes = await this.prisma.client.$transaction(async (tx) => {
          await claimOrderRouting(tx, businessId, orderId);
          return this.routeClaimedOrder(tx, businessId, orderId, afterCommit);
        }, ROUTING_CLAIM_TX_OPTIONS);
        return { routes, afterCommit };
      } catch (err) {
        if (attempt >= ROUTING_CLAIM_ATTEMPTS || !isLostTransactionConflict(err)) throw err;
        this.logger.warn(`Routing order ${orderId} lost a lock conflict (attempt ${attempt}); routing it again`);
      }
    }
  }

  /** routeOrder's work, under its claim on the order: every read and write on `tx`. */
  private async routeClaimedOrder(
    tx: RoutingTx,
    businessId: string,
    orderId: string,
    afterCommit: Array<() => Promise<void>>,
  ): Promise<FulfillmentRouteShape[]> {
    const order = await tx.marketplaceOrder.findFirst({
      where: { id: orderId, businessId },
      include: {
        items: { include: { product: true } },
        fulfillmentRoutes: true,
      },
    });

    if (!order) throw new BadRequestException('Order not found');
    // V1-66 (QUICK-SALE-SERVER): counter sales decrement stock atomically inside completeCheckout
    // and are completed at the counter, so fulfillment routing never reserves stock for them.
    if (order.type === 'QUICK_SALE') return [];

    const normalizedStatus = normalizeOrderStatus(order.status);
    // W10-Z4-ROUTE-FIX (SEAMZ4-CR-3; D-112): an order stored PAID is paid. The paid door leaves a storefront order
    // CONFIRMED / PAID (its fulfilment vocabulary), which reads as awaiting_payment here, so its routing wrote
    // 'awaiting_payment' on a paid order.
    const isPaid =
      normalizedStatus === 'paid' ||
      normalizedStatus === 'awaiting_fulfillment' ||
      String(order.paymentStatus ?? '').toUpperCase() === 'PAID';
    // W10-Z4-ROUTE-FIX (SEAMZ4-CR-2, SEAMZ4-CR-3): the status routing moves a paid order on to is written only from a
    // marketplace status before routing (ROUTING_ADVANCES_FROM), and only while the order still has the status read
    // here (appendOrderTimelineAdvancingStatus): the paid door and the cancel do not take the claim, and the status
    // computed from this read was written over the paid or cancelled they committed meanwhile. An order not paid gets
    // no status written (it was written its own status back).
    const advancesFrom = isPaid && ROUTING_ADVANCES_FROM.has(order.status) ? order.status : null;

    // An order routed already is answered with its routes, whatever status routing moved it to: the router that
    // waited for the claim meets the order routed (a DROPSHIP order supplier_ordered), and refusing that status
    // reported a routing failure for an order that is routed (store_order.routing_failed: an operator action and a
    // failed contact event).
    const existingRoutes = order.fulfillmentRoutes as FulfillmentRouteShape[] | undefined;
    if (existingRoutes && existingRoutes.length > 0) {
      if (advancesFrom) {
        const hasDropship = existingRoutes.some((r) => r.strategy === 'DROPSHIP' || r.strategy === 'HYBRID');
        const finalStatus = hasDropship ? 'supplier_ordered' : 'routed';
        const now = new Date().toISOString();
        // W10-SOP-FIX (SOP-V4): status and step in one statement (order-metadata.ts), not the metadata read above
        // written back over what the paid marking, autoRouteOrder and the paid listeners wrote meanwhile.
        await appendOrderTimelineAdvancingStatus(tx, businessId, orderId, [], {
          from: advancesFrom,
          to: finalStatus,
          steps: [{ status: finalStatus, timestamp: now, note: 'Order status advanced after payment — routes already created' }],
        });
      }
      return existingRoutes;
    }

    const validRoutingStatuses = ['placed', 'awaiting_fulfillment', 'paid', 'routed', 'awaiting_payment'];
    if (!validRoutingStatuses.includes(normalizedStatus)) {
      throw new BadRequestException(
        `Cannot route order in status "${order.status}". ` +
          `Order must be in placed, paid, or awaiting_fulfillment status first.`,
      );
    }

    // W11-STOREFRONT-ROUTE-DECREMENTED (F-36; owner ruling D-136): a storefront checkout
    // (StoreOrderService.completeCheckout) decrements tracked stock at payment and records
    // StockMovement { type: 'sale', referenceId: order.orderNumber, quantityChange < 0 }.
    // Under the claim and before taking stock row locks, identify products already taken
    // at checkout: route them as LOCAL_STOCK:RESERVED with noReservationRequired and
    // stockDecrementedAtCheckout (no stock lock, no reservation, no supplier PO / preorder).
    const checkoutSaleMovements = order.orderNumber
      ? await tx.stockMovement.findMany({
          where: {
            businessId,
            referenceId: order.orderNumber,
            type: 'sale',
            quantityChange: { lt: 0 },
          },
          select: { id: true, productId: true, warehouseId: true },
          orderBy: { id: 'asc' },
        })
      : [];
    const decrementedWarehouseByProduct = new Map<string, string>();
    for (const movement of checkoutSaleMovements) {
      if (movement.productId && movement.warehouseId && !decrementedWarehouseByProduct.has(movement.productId)) {
        decrementedWarehouseByProduct.set(movement.productId, movement.warehouseId);
      }
    }

    // W10-Z4-ROUTE-FIX (SEAMZ4-CR-1): every stock row any line can reserve from (each line's product, in every
    // warehouse of the business) is locked here, all at once, in the global order, before the first reservation; a
    // line reserves only from these rows. Locked line by line in line order and held to commit, two orders with the
    // same products in opposite order each held one row and waited for the other's (40P01).
    // Products already decremented at checkout are excluded so we lock only rows this tx may write.
    const lockedStockIds = await lockStockRowsInOrder(
      tx,
      businessId,
      (order.items as OrderItemShape[])
        .filter((item) => !decrementedWarehouseByProduct.has(item.productId))
        .map((item) => item.productId),
    );

    // V1-70 (W1F-SETTLE-NO-STOCK; owner ruling D-199 `paidnostock`): lines the
    // paid door already alerted the business about via
    // `store_order.stock_not_decremented` (missing/insufficient own stock or
    // held-elsewhere stock on a provider settlement) must not trigger a second
    // `seller_low_stock` email from routing.
    const orderMeta = (order.metadata ?? {}) as OrderMetadata;
    const alreadyAlertedProductIds = new Set<string>(
      Array.isArray(orderMeta.stockNotDecrementedProductIds)
        ? orderMeta.stockNotDecrementedProductIds.filter((id): id is string => typeof id === 'string')
        : [],
    );

    const routes: FulfillmentRouteShape[] = [];

    for (const item of order.items as OrderItemShape[]) {
      const listing = await (
        item.listingId
          ? tx.marketplaceListing.findFirst({
              where: { id: item.listingId, businessId, isActive: true },
            })
          : tx.marketplaceListing.findFirst({
              where: { productId: item.productId, businessId, isActive: true },
            })
      );

      const decrementedWarehouseId = decrementedWarehouseByProduct.get(item.productId);
      if (decrementedWarehouseId !== undefined) {
        const route = await tx.fulfillmentRoute.create({
          data: {
            businessId,
            orderId,
            orderItemId: item.id,
            listingId: listing?.id,
            strategy: 'LOCAL_STOCK',
            status: 'RESERVED',
            sourceType: 'WAREHOUSE',
            warehouseId: decrementedWarehouseId,
            notes: 'Stock taken at checkout — no reservation',
            metadata: {
              inventoryMode: 'tracked',
              noReservationRequired: true,
              stockDecrementedAtCheckout: true,
            },
          },
        });
        routes.push(route as unknown as FulfillmentRouteShape);
        continue;
      }

      const rawStrategy = listing?.fulfillmentStrategy ?? 'LOCAL_STOCK';
      const strategy = (rawStrategy.toUpperCase() as FulfillmentStrategy);

      let route: FulfillmentRouteShape;

      switch (strategy) {
        case 'LOCAL_STOCK':
          route = await this.routeLocalStock(
            tx,
            afterCommit,
            businessId,
            orderId,
            item,
            listing,
            lockedStockIds,
            alreadyAlertedProductIds,
          );
          break;
        case 'DROPSHIP':
          route = await this.routeDropship(tx, businessId, orderId, item, listing, order as unknown as MarketplaceOrderShape);
          break;
        case 'PREORDER':
          route = await this.routePreorder(tx, businessId, orderId, item, listing, order as unknown as MarketplaceOrderShape);
          break;
        case 'HYBRID':
          route = await this.routeHybrid(
            tx,
            afterCommit,
            businessId,
            orderId,
            item,
            listing,
            order as unknown as MarketplaceOrderShape,
            lockedStockIds,
            alreadyAlertedProductIds,
          );
          break;
        case 'MANUAL':
          route = await this.routeManual(tx, afterCommit, businessId, orderId, item, listing, alreadyAlertedProductIds);
          break;
        case 'SERVICE':
          route = await this.routeService(tx, businessId, orderId, item, listing);
          break;
        default:
          route = await this.routeManual(tx, afterCommit, businessId, orderId, item, listing, alreadyAlertedProductIds);
      }

      routes.push(route);
    }

    const hasDropship = routes.some(
      (r) => r.strategy === 'DROPSHIP' || r.strategy === 'HYBRID',
    );
    const now = new Date().toISOString();

    const finalStatus = hasDropship ? 'supplier_ordered' : 'routed';
    const advanceStep: OrderStatusTimelineEntry = hasDropship
      ? { status: 'supplier_ordered', timestamp: now, note: 'Purchase orders raised for dropship items' }
      : { status: 'routed', timestamp: now, note: 'Order routed — awaiting processing' };

    // W10-SOP-FIX (SOP-V4): status and steps in one statement. The metadata read with the order at the top was written
    // back whole, over the paid marking's step, autoRouteOrder's step and the paid listener's contact link written while
    // the routes were created (and this order is routed by mark_paid and StoreOrderRoutingListener together).
    // W10-Z4-ROUTE-FIX (SEAMZ4-CR-2, SEAMZ4-CR-3): the status (and its step) only for a paid order in a status routing
    // moves on, and only while it still has the status read under the claim (advancesFrom).
    await appendOrderTimelineAdvancingStatus(
      tx,
      businessId,
      orderId,
      [{ status: 'routes_created', timestamp: now, note: 'Routes created by fulfillment engine; inventory reserved' }],
      advancesFrom ? { from: advancesFrom, to: finalStatus, steps: [advanceStep] } : null,
    );

    return routes;
  }

  /**
   * @param lockedStockIds the stock rows the claim locked (routeClaimedOrder): the line reserves from one of these
   *   only, so it writes no stock row outside the claim's one locking statement (W10-Z4-ROUTE-FIX, SEAMZ4-CR-1). A row
   *   created after that statement is not reserved from by this routing.
   */
  private async routeLocalStock(
    tx: RoutingTx,
    afterCommit: Array<() => Promise<void>>,
    businessId: string,
    orderId: string,
    item: OrderItemShape,
    listing: ListingShape | null,
    lockedStockIds: readonly string[],
    alreadyAlertedProductIds: ReadonlySet<string> = new Set(),
  ): Promise<FulfillmentRouteShape> {
    // W11-CHECKOUT-PAIR-SCOPE review (CPS-SEC-3, CPS-COR-1; D-137): only the business's own stock rows count as stock
    // kept for the product (ownStockRows), as at the paid door: another business's planted row made a no-mode line the
    // door had sold as untracked read as tracked here, and it was failed for stock (this routing reserves from the
    // business's own rows only).
    const product = await tx.product.findUnique({
      where: { id: item.productId },
      select: { inventoryMode: true, _count: { select: { inventoryStocks: { where: ownStockRows(businessId) } } } },
    });

    // See core/inventory/inventory-mode.ts. Resolving NULL to 'tracked' routed
    // every unconfigured product as if stock were being kept for it.
    const inventoryMode = resolveInventoryMode(
      product?.inventoryMode,
      (product?._count.inventoryStocks ?? 0) > 0,
    ).toLowerCase();

    if (inventoryMode === 'untracked' || inventoryMode === 'virtual') {
      const route = await tx.fulfillmentRoute.create({
        data: {
          businessId,
          orderId,
          orderItemId: item.id,
          listingId: listing?.id,
          strategy: 'LOCAL_STOCK',
          status: 'RESERVED',
          sourceType: 'WAREHOUSE',
          notes: `${inventoryMode === 'virtual' ? 'Virtual/digital' : 'Untracked'} product — no inventory reservation required`,
          metadata: { inventoryMode, noReservationRequired: true },
        },
      });
      return route as unknown as FulfillmentRouteShape;
    }

    // V1-70 (W1F-SETTLE-NO-STOCK; D-199, R1-COR-01): never partially reserve stock for a tracked
    // product whose stock was left untouched (and COGS skipped) at checkout settlement (e.g.
    // multi-line duplicate-product shortfall, inactive warehouse, or post-commit restock window).
    if (alreadyAlertedProductIds.has(item.productId)) {
      const route = await tx.fulfillmentRoute.create({
        data: {
          businessId,
          orderId,
          orderItemId: item.id,
          listingId: listing?.id,
          strategy: 'LOCAL_STOCK',
          status: 'FAILED',
          sourceType: 'WAREHOUSE',
          notes: `Stock not decremented at checkout; awaiting restock or refund (required: ${item.quantity})`,
          metadata: { inventoryMode: 'tracked', stockNotDecrementedAtCheckout: true },
        },
      });
      return route as unknown as FulfillmentRouteShape;
    }

    // Read under the claim's row lock, so the reservation below counts every reservation committed before it.
    const stock = await tx.inventoryStock.findFirst({
      where: { id: { in: [...lockedStockIds] }, productId: item.productId, businessId },
      orderBy: { quantity: 'desc' },
    });

    const available = stock ? stock.quantity - stock.reserved : 0;

    if (available >= item.quantity) {
      await tx.inventoryStock.update({
        where: { id: stock!.id },
        data: { reserved: stock!.reserved + item.quantity },
      });

      const taskNote = `Pick/pack task pending for item ${item.id} x${item.quantity}`;
      const route = await tx.fulfillmentRoute.create({
        data: {
          businessId,
          orderId,
          orderItemId: item.id,
          listingId: listing?.id,
          strategy: 'LOCAL_STOCK',
          status: 'RESERVED',
          sourceType: 'WAREHOUSE',
          warehouseId: stock!.warehouseId,
          notes: `Reserved ${item.quantity} units from warehouse`,
          metadata: {
            inventoryMode: 'tracked',
            task: {
              type: 'PICK_AND_PACK',
              productId: item.productId,
              quantity: item.quantity,
              warehouseId: stock!.warehouseId,
              status: 'PENDING',
              note: taskNote,
            },
          },
        },
      });

      // Read once the reservation has committed (routeOrder), as it was read after the reservation's own write.
      const stockId = stock!.id;
      afterCommit.push(() => this.checkAndAlertReorderThreshold(businessId, stockId));

      return route as unknown as FulfillmentRouteShape;
    } else {
      const route = await tx.fulfillmentRoute.create({
        data: {
          businessId,
          orderId,
          orderItemId: item.id,
          listingId: listing?.id,
          strategy: 'LOCAL_STOCK',
          status: 'FAILED',
          sourceType: 'WAREHOUSE',
          notes: `Insufficient stock. Available: ${available}, Required: ${item.quantity}`,
          metadata: { inventoryMode: 'tracked' },
        },
      });

      this.logger.warn(
        `Insufficient stock for product ${item.productId} in order ${orderId}. ` +
          `Available: ${available}, Required: ${item.quantity}`,
      );

      if (!alreadyAlertedProductIds.has(item.productId)) {
        afterCommit.push(async () => {
          await this.notifyInsufficientStock(businessId, orderId, item, available).catch((err) =>
            this.logger.error(`Failed to send insufficient-stock notification: ${(err as Error).message}`),
          );
        });
      }

      return route as unknown as FulfillmentRouteShape;
    }
  }

  private async hasCheckoutStockShortfallNotice(
    businessId: string,
    orderId: string,
    productId: string,
  ): Promise<boolean> {
    if (!this.prisma.client.notification) return false;
    const existingNotices = await this.prisma.client.notification.findMany({
      where: {
        businessId,
        type: 'store_order.stock_not_decremented',
        data: { path: ['orderId'], equals: orderId },
      },
      select: { data: true },
    });
    return existingNotices.some((n) => {
      const products = (n.data as { products?: Array<{ productId?: string }> } | null)?.products;
      return Array.isArray(products) && products.some((p) => p?.productId === productId);
    });
  }

  private async notifyInsufficientStock(
    businessId: string,
    orderId: string,
    item: OrderItemShape,
    available: number,
  ): Promise<void> {
    // V1-70 (W1F-SETTLE-NO-STOCK; D-199): defense-in-depth — never send a
    // second seller_low_stock email when the paid door already alerted the
    // business for this order and product line.
    if (await this.hasCheckoutStockShortfallNotice(businessId, orderId, item.productId)) {
      return;
    }

    const business = await this.prisma.client.business.findFirst({
      where: { id: businessId },
      select: { email: true, name: true },
    });
    if (!business?.email) return;

    await this.emailService.send({
      businessId,
      type: 'seller_low_stock',
      recipientEmail: business.email,
      recipientName: business.name ?? 'Store Owner',
      templateData: {
        orderId,
        productName: item.name,
        sku: item.sku ?? 'N/A',
        requiredQty: item.quantity,
        availableQty: available,
        businessName: business.name ?? 'Store',
        message: `Order cannot be fulfilled for "${item.name}" (SKU: ${item.sku ?? 'N/A'}). Required: ${item.quantity}, Available: ${available}. Please replenish stock or update the order manually.`,
      },
      dedupeKey: `stock-alert-${orderId}-${item.productId}`,
    });
  }

  private async resolveSupplierSourceLink(tx: RoutingTx, productId: string): Promise<{
    id: string;
    priority: number;
    sourceCost?: number | { toNumber(): number } | null;
    leadTimeDays?: number | null;
    supplierProduct: {
      supplierConnection: {
        displayName?: string | null;
      };
    };
  } | null> {
    return tx.productSourceLink.findFirst({
      where: {
        productId,
        isActive: true,
        availabilityState: { not: 'unavailable' },
      },
      include: {
        supplierProduct: {
          include: { supplierConnection: true },
        },
      },
      orderBy: { priority: 'asc' },
    });
  }

  private async routeDropship(
    tx: RoutingTx,
    businessId: string,
    orderId: string,
    item: OrderItemShape,
    listing: ListingShape | null,
    order: MarketplaceOrderShape,
  ): Promise<FulfillmentRouteShape> {
    const sourceLink = await this.resolveSupplierSourceLink(tx, item.productId);

    let supplierName: string;
    let supplierEmail: string | null;
    let supplierPhone: string | null;
    let supplierCountry: string | null;
    let unitCost: number;
    let leadTimeDays: number | null;
    let sourceLinkId: string | null = null;

    if (sourceLink) {
      const connection = sourceLink.supplierProduct.supplierConnection;
      supplierName = connection.displayName ?? 'Unknown Supplier';
      supplierEmail = null;
      supplierPhone = null;
      supplierCountry = null;
      unitCost = sourceLink.sourceCost != null ? Number(sourceLink.sourceCost) : Number(item.unitPrice);
      leadTimeDays = sourceLink.leadTimeDays ?? listing?.leadTimeDays ?? null;
      sourceLinkId = sourceLink.id;
    } else {
      supplierName = listing?.supplierName ?? 'Unknown Supplier';
      supplierEmail = listing?.supplierEmail ?? null;
      supplierPhone = listing?.supplierPhone ?? null;
      supplierCountry = listing?.supplierCountry ?? null;
      unitCost = Number(item.unitPrice);
      leadTimeDays = listing?.leadTimeDays ?? null;
    }

    const subtotal = unitCost * item.quantity;

    const po = await tx.purchaseOrder.create({
      data: {
        businessId,
        poNumber: this.generatePONumber(),
        status: 'DRAFT',
        supplierName,
        supplierEmail,
        supplierPhone,
        supplierCountry,
        items: [
          {
            productId: item.productId,
            name: item.name,
            sku: item.sku,
            quantity: item.quantity,
            unitPrice: unitCost,
            total: subtotal,
            orderId,
            orderItemId: item.id,
            sourceLinkId,
          },
        ],
        subtotal,
        shippingCost: 0,
        taxAmount: 0,
        total: subtotal,
        currency: order.currency ?? 'TTD',
        expectedDelivery: leadTimeDays ? new Date(Date.now() + leadTimeDays * 86400000) : undefined,
        notes: `Auto-generated for order ${order.orderNumber}`,
      },
    });

    const route = await tx.fulfillmentRoute.create({
      data: {
        businessId,
        orderId,
        orderItemId: item.id,
        listingId: listing?.id,
        strategy: 'DROPSHIP',
        status: 'PO_RAISED',
        sourceType: 'SUPPLIER',
        purchaseOrderId: po.id,
        sourceLinkId,
        notes: `Dropship PO ${po.poNumber} raised for supplier: ${supplierName}`,
        metadata: {
          supplierName,
          leadTimeDays,
          unitCost,
          usedSourceLink: !!sourceLink,
          sourceLinkPriority: sourceLink?.priority ?? null,
        },
      },
    });

    return route as unknown as FulfillmentRouteShape;
  }

  private async routePreorder(
    tx: RoutingTx,
    businessId: string,
    orderId: string,
    item: OrderItemShape,
    listing: ListingShape | null,
    order: MarketplaceOrderShape,
  ): Promise<FulfillmentRouteShape> {
    const leadTimeDays = listing?.leadTimeDays ?? 14;
    const expectedDate = new Date();
    expectedDate.setDate(expectedDate.getDate() + leadTimeDays);

    const depositPercent = listing?.depositPercent ?? 0;
    const itemUnitPrice = Number(item.unitPrice);
    const itemTotal = item.total != null ? Number(item.total) : itemUnitPrice * item.quantity;
    const depositAmount = depositPercent > 0 ? (itemTotal * depositPercent) / 100 : undefined;

    const preOrder = await tx.preOrder.create({
      data: {
        businessId,
        productId: item.productId,
        customerName: order.customerName ?? 'Unknown Customer',
        customerEmail: order.customerEmail ?? null,
        customerPhone: order.customerPhone ?? null,
        quantity: item.quantity,
        unitPrice: itemUnitPrice,
        depositAmount,
        total: itemTotal,
        currency: order.currency ?? 'TTD',
        expectedDate,
        status: 'PENDING',
        notes: `Auto-created from order ${order.orderNumber ?? ''}`,
      },
    });

    const route = await tx.fulfillmentRoute.create({
      data: {
        businessId,
        orderId,
        orderItemId: item.id,
        listingId: listing?.id,
        strategy: 'PREORDER',
        status: 'PREORDER_ACCEPTED',
        sourceType: 'PREORDER',
        preOrderId: preOrder.id,
        notes: `Preorder accepted. Expected delivery: ${expectedDate.toISOString().split('T')[0]}`,
        metadata: { expectedDate: expectedDate.toISOString(), leadTimeDays },
      },
    });

    return route as unknown as FulfillmentRouteShape;
  }

  private async routeHybrid(
    tx: RoutingTx,
    afterCommit: Array<() => Promise<void>>,
    businessId: string,
    orderId: string,
    item: OrderItemShape,
    listing: ListingShape | null,
    order: MarketplaceOrderShape,
    lockedStockIds: readonly string[],
    alreadyAlertedProductIds: ReadonlySet<string> = new Set(),
  ): Promise<FulfillmentRouteShape> {
    const stock = await tx.inventoryStock.findFirst({
      where: { id: { in: [...lockedStockIds] }, productId: item.productId, businessId },
      orderBy: { quantity: 'desc' },
    });

    const available = stock ? stock.quantity - stock.reserved : 0;

    if (!alreadyAlertedProductIds.has(item.productId) && available >= item.quantity) {
      this.logger.log(
        `Hybrid: local stock satisfied for product ${item.productId} (${available}/${item.quantity})`,
      );
      return this.routeLocalStock(
        tx,
        afterCommit,
        businessId,
        orderId,
        item,
        listing,
        lockedStockIds,
        alreadyAlertedProductIds,
      );
    }

    const sourceLink = await this.resolveSupplierSourceLink(tx, item.productId);
    const hasSupplier = !!(sourceLink || listing?.supplierName);

    if (hasSupplier) {
      this.logger.log(
        `Hybrid: fallback to dropship for product ${item.productId}. ` +
          `Local stock insufficient (${available}/${item.quantity}). ` +
          `Using ${sourceLink ? `ProductSourceLink priority=${sourceLink.priority}` : 'listing supplier'}`,
      );
      return this.routeDropship(tx, businessId, orderId, item, listing, order);
    }

    this.logger.log(
      `Hybrid: fallback to preorder for product ${item.productId}. No local stock or supplier available.`,
    );
    return this.routePreorder(tx, businessId, orderId, item, listing, order);
  }

  private async routeManual(
    tx: RoutingTx,
    afterCommit: Array<() => Promise<void>>,
    businessId: string,
    orderId: string,
    item: OrderItemShape,
    listing: ListingShape | null,
    alreadyAlertedProductIds: ReadonlySet<string> = new Set(),
  ): Promise<FulfillmentRouteShape> {
    const route = await tx.fulfillmentRoute.create({
      data: {
        businessId,
        orderId,
        orderItemId: item.id,
        listingId: listing?.id,
        strategy: 'MANUAL',
        status: 'AWAITING_MANUAL',
        sourceType: 'MANUAL',
        notes: `Manual fulfillment required for ${item.name ?? 'item'} x${item.quantity}`,
      },
    });

    if (!alreadyAlertedProductIds.has(item.productId)) {
      afterCommit.push(async () => {
        await this.notifyManualFulfillmentRequired(businessId, orderId, item).catch((err) =>
          this.logger.error(`Failed to send manual-fulfillment notification: ${(err as Error).message}`),
        );
      });
    }

    return route as unknown as FulfillmentRouteShape;
  }

  private async notifyManualFulfillmentRequired(
    businessId: string,
    orderId: string,
    item: OrderItemShape,
  ): Promise<void> {
    // V1-70 (W1F-SETTLE-NO-STOCK; D-199, R1-COR-02): never send a duplicate
    // seller_low_stock email when checkout already alerted the business for this line.
    if (await this.hasCheckoutStockShortfallNotice(businessId, orderId, item.productId)) {
      return;
    }

    const business = await this.prisma.client.business.findFirst({
      where: { id: businessId },
      select: { email: true, name: true },
    });
    if (!business?.email) return;

    await this.emailService.send({
      businessId,
      type: 'seller_low_stock',
      recipientEmail: business.email,
      recipientName: business.name ?? 'Store Owner',
      templateData: {
        orderId,
        productName: item.name ?? 'Item',
        sku: 'N/A',
        requiredQty: item.quantity,
        availableQty: 0,
        businessName: business.name ?? 'Store',
        message: `Order ${orderId} requires manual fulfillment for "${item.name ?? 'an item'}" x${item.quantity}. Please process this order manually.`,
      },
      dedupeKey: `manual-fulfillment-${orderId}-${item.id}`,
    });
  }

  private async routeService(
    tx: RoutingTx,
    businessId: string,
    orderId: string,
    item: OrderItemShape,
    listing: ListingShape | null,
  ): Promise<FulfillmentRouteShape> {
    const route = await tx.fulfillmentRoute.create({
      data: {
        businessId,
        orderId,
        orderItemId: item.id,
        listingId: listing?.id,
        strategy: 'SERVICE',
        status: 'RESERVED',
        sourceType: 'SERVICE',
        notes: `Service fulfillment for ${item.name} x${item.quantity}`,
      },
    });

    return route as unknown as FulfillmentRouteShape;
  }

  async getFulfillmentRoutes(businessId: string, orderId: string): Promise<any[]> {
    return this.executionDelegate.getFulfillmentRoutes(businessId, orderId);
  }

  async updateFulfillmentRoute(
    businessId: string,
    routeId: string,
    data: {
      status?: FulfillmentRouteStatus;
      shipmentId?: string;
      notes?: string;
      metadata?: Record<string, unknown>;
    },
  ): Promise<unknown> {
    return this.executionDelegate.updateFulfillmentRoute(businessId, routeId, data);
  }

  async shipOrderFulfilment(
    tx: RoutingTx,
    businessId: string,
    orderId: string,
    data?: { carrier?: unknown; trackingNumber?: unknown; estimatedDelivery?: unknown },
    actorId: string | null = null,
  ): Promise<{ decrementedStockIds: string[]; readStatus: string }> {
    return this.executionDelegate.shipOrderFulfilment(tx, businessId, orderId, data, actorId);
  }

  /**
   * W10-Z4-ROUTE-FIX (seam review SEAMZ4-CR-2): the fulfil 'cancel' action's
   * release of an order's fulfilment, on the cancel's own transaction, which
   * then writes the order's cancelled status and step (MarketplaceService.
   * fulfillOrder).
   *
   * It takes the order's routing claim first (claimOrderRouting). The cancel
   * released the reservations of the routes committed when it ran, with no
   * claim: an order being routed had none yet, and the router then committed
   * its RESERVED routes, their reserved stock and 'routed' over the cancelled
   * status. Under the claim the cancel waits for a router to commit, then
   * re-reads the order's status (400 when it can no longer be cancelled), locks
   * the stock rows its LOCAL_STOCK routes reserved from (each route's product in
   * its warehouse, and no other row of the product: review Z4RV-CR-1) in the
   * global order (core/inventory/stock-lock-order.ts), gives back what each
   * reserved and cancels every route not COMPLETED or CANCELLED. A router that comes after
   * it meets the order cancelled and creates nothing.
   *
   * W11-ORDER-CANCEL-RELEASE & W1F-ORDER-TRANSITIONS (D-198): delegates to
   * releaseOrderFulfilmentForCancel with statusEditMayCancel (case-insensitive
   * open-status read including 'on_hold') and returns the status read under the
   * claim so the caller compare-and-sets its status write.
   */
  async cancelOrderFulfilment(tx: RoutingTx, businessId: string, orderId: string): Promise<string> {
    return releaseOrderFulfilmentForCancel(tx, businessId, orderId, statusEditMayCancel);
  }

  async checkAndAlertReorderThreshold(businessId: string, stockId: string): Promise<void> {
    return this.poInventoryDelegate.checkAndAlertReorderThreshold(businessId, stockId);
  }

  async advancePurchaseOrderStatus(
    businessId: string,
    poId: string,
    targetStatus: 'SUBMITTED' | 'ACKNOWLEDGED' | 'SHIPPED' | 'RECEIVED',
  ): Promise<any> {
    return this.poInventoryDelegate.advancePurchaseOrderStatus(businessId, poId, targetStatus);
  }

  async activatePreorderRoute(businessId: string, routeId: string): Promise<any> {
    return this.poInventoryDelegate.activatePreorderRoute(businessId, routeId);
  }

  async createPickPackTasks(
    businessId: string,
    orderId: string,
    items: OrderItemShape[],
  ): Promise<void> {
    return this.poInventoryDelegate.createPickPackTasks(businessId, orderId, items);
  }

  async getInventoryAlerts(businessId: string): Promise<InventoryAlert[]> {
    return this.poInventoryDelegate.getInventoryAlerts(businessId);
  }
}
