import { BadRequestException, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';
import { lockStockRowPairsInOrder } from '../../core/inventory/stock-lock-order';
import {
  canTransitionOrder,
  claimOrderRouting,
  type FulfillmentRouteStatus,
  type RouteMetadata,
  type RoutingTx,
} from './fulfillment-routing.domain';

/**
 * Fulfillment route execution & shipping delegate (DM-03; Fowler 2018 Extract Class).
 * Extracted from FulfillmentRoutingService with zero DI or caller contract changes.
 */
export class FulfillmentExecutionDelegate {
  constructor(
    private readonly prisma: PrismaService,
    private readonly logger: Logger,
  ) {}

  async getFulfillmentRoutes(businessId: string, orderId: string): Promise<any[]> {
    return this.prisma.client.fulfillmentRoute.findMany({
      where: { businessId, orderId },
      include: {
        warehouse: true,
        purchaseOrder: true,
        preOrder: true,
        shipment: true,
        listing: { include: { product: true } },
      },
    });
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
    const route = await this.prisma.client.fulfillmentRoute.findFirst({
      where: { id: routeId, businessId },
    });
    if (!route) throw new BadRequestException('Fulfillment route not found');

    if (data.shipmentId) {
      const shipment = await this.prisma.client.shipment.findFirst({
        where: { id: data.shipmentId, businessId },
      });
      if (!shipment) {
        throw new BadRequestException('Shipment not found or does not belong to this business');
      }
    }

    const updateData: Record<string, unknown> = {};
    if (data.status) updateData.status = data.status;
    if (data.shipmentId) updateData.shipmentId = data.shipmentId;
    if (data.notes) updateData.notes = data.notes;
    if (data.metadata) {
      updateData.metadata = { ...((route.metadata as Record<string, unknown>) ?? {}), ...data.metadata };
    }
    if (data.status === 'COMPLETED' || data.status === 'DELIVERED') {
      updateData.resolvedAt = new Date();
    }

    return this.prisma.client.fulfillmentRoute.update({
      where: { id: routeId },
      data: updateData,
      include: {
        warehouse: true,
        purchaseOrder: true,
        preOrder: true,
        shipment: true,
      },
    });
  }

  /**
   * W11-SHIP-STOCK-DECREMENT (F-26; owner ruling D-136): the fulfil 'ship'
   * action's fulfilment, shipment, route, stock decrement, and audit movement
   * writes, on the ship's own transaction (run with ROUTING_CLAIM_TX_OPTIONS),
   * which then appends the timeline step and writes the order's shipped status
   * (MarketplaceService.fulfillOrder).
   *
   * Replaces the standalone decrementInventoryOnShip(businessId, routeId),
   * which ran outside any transaction or lock and was only invoked for
   * LOCAL_STOCK routes still RESERVED — missing routes already moved to
   * PICKING_PACKING by 'process', losing concurrent routing reservations, and
   * letting concurrent 'ship' calls both succeed and double-decrement.
   *
   * Order of operations inside `tx`:
   *   1. validate optional `carrier`, `trackingNumber`, and `estimatedDelivery`
   *      inputs (400 on malformed values before mutating state);
   *   2. claimOrderRouting(tx, businessId, orderId) — serializes with routing,
   *      concurrent ships, and cancels on this order;
   *   3. re-read the order's status, shippingAddress, and items under the claim
   *      and refuse 400 unless canTransitionOrder(status, 'shipped');
   *   4. read the order's LOCAL_STOCK routes in RESERVED or PICKING_PACKING;
   *   5. lock the (productId, warehouseId) inventory_stocks rows of the tracked
   *      ones in the global order (lockStockRowPairsInOrder), skipping routes
   *      that are noReservationRequired, untracked, virtual, or lack a
   *      warehouseId or order item — strictly BEFORE creating the Shipment row
   *      (whose FK takes FOR KEY SHARE on marketplace_orders, avoiding a 40P01
   *      cycle with completeCheckout which locks inventory_stocks then
   *      marketplace_orders FOR UPDATE);
   *   6. create the Shipment when carrier or trackingNumber is given;
   *   7. for each LOCAL_STOCK route, compare-and-set RESERVED/PICKING_PACKING
   *      to SHIPPED (with shipmentId when created); only when count === 1 and
   *      the route is tracked, read the locked stock row, clamp quantity and
   *      reserved at 0, update it, write a SALE/SHIP StockMovement audit row
   *      naming the acting member, and collect the stock id for post-commit
   *      reorder alerting;
   *   8. move remaining PICKING_PACKING, PO_RAISED, and PREORDER_ACCEPTED
   *      routes (e.g. MANUAL, DROPSHIP, PREORDER) to SHIPPED.
   *
   * Returns the deduplicated ids of stock rows decremented (so the caller runs
   * checkAndAlertReorderThreshold after the transaction commits) and the order
   * status read under the claim (W1F-ORDER-TRANSITIONS, D-198: so the caller
   * compare-and-sets the order's status write on that readStatus).
   */
  async shipOrderFulfilment(
    tx: RoutingTx,
    businessId: string,
    orderId: string,
    data?: { carrier?: unknown; trackingNumber?: unknown; estimatedDelivery?: unknown },
    actorId: string | null = null,
  ): Promise<{ decrementedStockIds: string[]; readStatus: string }> {
    const carrier =
      data?.carrier === undefined || data?.carrier === null
        ? undefined
        : typeof data.carrier === 'string'
          ? data.carrier
          : (() => {
              throw new BadRequestException('carrier must be a string');
            })();
    const trackingNumber =
      data?.trackingNumber === undefined || data?.trackingNumber === null
        ? undefined
        : typeof data.trackingNumber === 'string'
          ? data.trackingNumber
          : (() => {
              throw new BadRequestException('trackingNumber must be a string');
            })();
    let estimatedDelivery: Date | undefined;
    if (data?.estimatedDelivery !== undefined && data?.estimatedDelivery !== null && data?.estimatedDelivery !== '') {
      if (typeof data.estimatedDelivery !== 'string' && !(data.estimatedDelivery instanceof Date)) {
        throw new BadRequestException('estimatedDelivery must be a valid date');
      }
      const parsed = data.estimatedDelivery instanceof Date ? data.estimatedDelivery : new Date(data.estimatedDelivery);
      if (Number.isNaN(parsed.getTime())) {
        throw new BadRequestException('estimatedDelivery must be a valid date');
      }
      estimatedDelivery = parsed;
    }

    await claimOrderRouting(tx, businessId, orderId);

    const order = await tx.marketplaceOrder.findFirst({
      where: { id: orderId, businessId },
      select: {
        status: true,
        shippingAddress: true,
        items: { select: { id: true, productId: true, quantity: true } },
      },
    });
    if (!order) throw new NotFoundException('Order not found');
    if (!canTransitionOrder(order.status, 'shipped')) {
      throw new BadRequestException(`Cannot ship order in ${order.status} status`);
    }

    const itemsById = new Map(order.items.map((item) => [item.id, item]));
    const localRoutes = await tx.fulfillmentRoute.findMany({
      where: {
        businessId,
        orderId,
        strategy: 'LOCAL_STOCK',
        status: { in: ['RESERVED', 'PICKING_PACKING'] },
      },
    });

    const routeEntries = localRoutes.map((route) => {
      const routeMeta = (route.metadata ?? {}) as RouteMetadata;
      const item = route.orderItemId ? itemsById.get(route.orderItemId) : undefined;
      const untracked =
        routeMeta.noReservationRequired ||
        routeMeta.inventoryMode === 'untracked' ||
        routeMeta.inventoryMode === 'virtual';
      const tracked = Boolean(!untracked && route.warehouseId && item && item.quantity > 0);
      return { route, routeMeta, item, tracked };
    });

    await lockStockRowPairsInOrder(
      tx,
      businessId,
      routeEntries.flatMap(({ route, item, tracked }) =>
        tracked && route.warehouseId && item ? [{ productId: item.productId, warehouseId: route.warehouseId }] : [],
      ),
    );

    let shipmentId: string | undefined;
    if (carrier || trackingNumber) {
      const shipment = await tx.shipment.create({
        data: {
          businessId,
          orderId,
          carrier,
          trackingNumber,
          status: 'IN_TRANSIT',
          shippedAt: new Date(),
          estimatedDelivery,
          destinationAddress: order.shippingAddress ?? undefined,
        },
      });
      shipmentId = shipment.id;
    }

    const decrementedStockIds = new Set<string>();
    for (const { route, routeMeta, item, tracked } of routeEntries) {
      const transitioned = await tx.fulfillmentRoute.updateMany({
        where: {
          id: route.id,
          businessId,
          status: { in: ['RESERVED', 'PICKING_PACKING'] },
        },
        data: {
          status: 'SHIPPED',
          ...(shipmentId ? { shipmentId } : {}),
        },
      });
      if (transitioned.count !== 1) continue;

      if (!tracked || !route.warehouseId || !item) {
        if (routeMeta.noReservationRequired || routeMeta.inventoryMode === 'untracked' || routeMeta.inventoryMode === 'virtual') {
          this.logger.log(`Skipping inventory decrement for ${routeMeta.inventoryMode ?? 'untracked'} route ${route.id}`);
        }
        continue;
      }

      const stock = await tx.inventoryStock.findFirst({
        where: { businessId, productId: item.productId, warehouseId: route.warehouseId },
      });
      if (!stock) continue;

      const newQuantity = Math.max(0, stock.quantity - item.quantity);
      const newReserved = Math.max(0, stock.reserved - item.quantity);

      await tx.inventoryStock.update({
        where: { id: stock.id },
        data: { quantity: newQuantity, reserved: newReserved },
      });

      const quantityDelta = newQuantity - stock.quantity;
      if (quantityDelta !== 0) {
        await tx.stockMovement.create({
          data: {
            businessId,
            warehouseId: route.warehouseId,
            productId: item.productId,
            type: 'SALE',
            quantityChange: quantityDelta,
            reasonCode: 'SHIP',
            referenceId: orderId,
            createdBy: actorId ?? null,
          },
        });
      }

      decrementedStockIds.add(stock.id);
    }

    if (shipmentId) {
      await tx.fulfillmentRoute.updateMany({
        where: {
          businessId,
          orderId,
          status: { in: ['PICKING_PACKING', 'PO_RAISED', 'PREORDER_ACCEPTED'] },
          shipmentId: null,
        },
        data: { status: 'SHIPPED', shipmentId },
      });
    }
    await tx.fulfillmentRoute.updateMany({
      where: {
        businessId,
        orderId,
        status: { in: ['PICKING_PACKING', 'PO_RAISED', 'PREORDER_ACCEPTED'] },
      },
      data: { status: 'SHIPPED' },
    });

    return { decrementedStockIds: [...decrementedStockIds], readStatus: order.status };
  }
}
