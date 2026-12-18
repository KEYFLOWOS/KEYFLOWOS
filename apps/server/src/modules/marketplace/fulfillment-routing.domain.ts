import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { BusinessMetaTx } from '../../core/prisma/business-meta';
import { lockStockRowPairsInOrder } from '../../core/inventory/stock-lock-order';

/**
 * W10-SOP-FIX review (SOPFIX-SEC-1, SOPFIX-R1; D-112): the client the routing
 * engine reads and writes an order's routes with, the transaction its claim
 * on the order holds (routeOrder).
 */
export type RoutingTx = BusinessMetaTx;

/**
 * The claim routeOrder takes on an order: one transaction-scoped advisory
 * lock per business and order (transaction scoped because the pooler runs in
 * transaction mode, as the booking slot claim's). maxWait and timeout leave
 * room for a router that waits for another to finish routing the same order.
 */
const ROUTING_LOCK_NAMESPACE = 'marketplace-order-routing:';
export const ROUTING_CLAIM_TX_OPTIONS = { maxWait: 5_000, timeout: 20_000 } as const;

/**
 * W11-PO-RECEIPT-CLAIM: the 409 a purchase order status change answers when
 * the status it read before its write was changed by another request first
 * (advancePurchaseOrderStatus compares and sets that status). Not marked
 * retryable: D-134 rules such a 409 final for a KEY plan step
 * (inventory_advance_purchase_order); the caller reloads the purchase order.
 */
export const PURCHASE_ORDER_CHANGED = 'The purchase order was changed by another request; reload it and try again';

/**
 * W10-Z4-ROUTE-FIX (seam review SEAMZ4-CR-1): how many times routeOrder runs
 * its claim transaction. Its stock locks are taken in one global order
 * (core/inventory/stock-lock-order.ts), so routing does not deadlock with a
 * writer that follows the order; a transaction lost to a deadlock or a
 * serialization failure anyway (a writer outside that order) is run once more
 * before routing is reported failed: StoreOrderRoutingListener turns a
 * failure into store_order.routing_failed (an operator "routing failed" action
 * and a failed contact event), and nothing else routes a provider-paid
 * storefront order again.
 */
export const ROUTING_CLAIM_ATTEMPTS = 2;

/**
 * W10-Z4-ROUTE-FIX (seam review SEAMZ4-CR-2, SEAMZ4-CR-3): the statuses
 * routing moves a paid order on from (to routed, or supplier_ordered), the
 * marketplace's own statuses before routing. Any other status is kept: one
 * past routing, and a storefront status (CONFIRMED and the rest of the
 * storefront's uppercase vocabulary, LEGACY_STATUS_MAP below), which the
 * storefront's readers (StoreOrderService.getOrderSummary and listOrders, the
 * store order list and fulfilment panel, the customer's tracking) know and
 * 'routed' is not.
 */
export const ROUTING_ADVANCES_FROM: ReadonlySet<string> = new Set(['placed', 'awaiting_payment', 'paid', 'awaiting_fulfillment']);

/**
 * W10-SOP-FIX review (SOPFIX-SEC-1) / W10-Z4-ROUTE-FIX (SEAMZ4-CR-2): takes the
 * routing claim on an order on the caller's transaction (held to its commit).
 * routeOrder takes it before it reads the order's routes; the fulfil cancel
 * takes it before it releases the order's reservations, so a cancel meets an
 * order being routed only once its routes have committed.
 */
export async function claimOrderRouting(tx: RoutingTx, businessId: string, orderId: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`${ROUTING_LOCK_NAMESPACE}${businessId}:${orderId}`}))`;
}

export interface OrderStatusTimelineEntry {
  status: string;
  timestamp: string;
  note?: string;
}

export interface OrderMetadata {
  statusTimeline?: OrderStatusTimelineEntry[];
  publicToken?: string;
  stockNotDecrementedProductIds?: string[];
  [key: string]: unknown;
}

export interface RouteMetadata {
  inventoryMode?: 'tracked' | 'untracked' | 'virtual';
  noReservationRequired?: boolean;
  taskIds?: string[];
  taskNote?: string;
  [key: string]: unknown;
}

export interface OrderItemShape {
  id: string;
  productId: string;
  quantity: number;
  unitPrice: number | { toNumber(): number };
  listingId?: string | null;
  variantId?: string | null;
  name?: string | null;
  sku?: string | null;
  total?: number | { toNumber(): number } | null;
}

export interface MarketplaceOrderShape {
  id: string;
  status: string;
  currency?: string | null;
  orderNumber?: string | null;
  customerName?: string | null;
  customerEmail?: string | null;
  customerPhone?: string | null;
  metadata?: unknown;
  fulfillmentRoutes?: unknown[];
  items?: OrderItemShape[];
  [key: string]: unknown;
}

export interface FulfillmentRouteShape {
  id: string;
  businessId: string;
  orderId: string;
  orderItemId: string | null;
  strategy: FulfillmentStrategy;
  status: FulfillmentRouteStatus;
  warehouseId?: string | null;
  supplierId?: string | null;
  shipmentId?: string | null;
  metadata?: RouteMetadata | null;
  order?: {
    items: OrderItemShape[];
    status: string;
    metadata?: OrderMetadata | null;
    currency?: string | null;
    orderNumber?: string | null;
    customerName?: string | null;
    customerEmail?: string | null;
    customerPhone?: string | null;
  };
}

export interface ListingShape {
  id: string;
  productId: string;
  warehouseId?: string | null;
  price?: number | null;
  fulfillmentStrategy?: string | null;
  leadTimeDays?: number | null;
  depositPercent?: number | null;
  supplierName?: string | null;
  supplierEmail?: string | null;
  supplierPhone?: string | null;
  supplierCountry?: string | null;
  product?: {
    id: string;
    inventoryMode?: string | null;
    fulfillmentModel?: string | null;
  } | null;
}

export interface InventoryAlert {
  type: 'OUT_OF_STOCK' | 'LOW_STOCK';
  severity: 'critical' | 'warning';
  productId: string;
  productName: string;
  productSku?: string | null;
  warehouseId: string;
  warehouseName: string;
  quantity: number;
  reserved: number;
  available: number;
  reorderAt: number;
  salesVelocity30d?: number;
  avgDailySales?: number;
  daysOfStockLeft?: number;
  suggestedReorderQty?: number;
}

export type FulfillmentStrategy =
  | 'LOCAL_STOCK'
  | 'DROPSHIP'
  | 'PREORDER'
  | 'MANUAL'
  | 'HYBRID'
  | 'SERVICE';

export type FulfillmentRouteStatus =
  | 'PENDING'
  | 'RESERVED'
  | 'PO_RAISED'
  | 'PREORDER_ACCEPTED'
  | 'AWAITING_MANUAL'
  | 'PICKING_PACKING'
  | 'SHIPPED'
  | 'DELIVERED'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'FAILED';

export const ORDER_STATUSES = [
  'placed',
  'awaiting_payment',
  'paid',
  'awaiting_fulfillment',
  'routed',
  'supplier_ordered',
  'picking_packing',
  'shipped',
  'delivered',
  'completed',
  'cancelled',
  'refunded',
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];

const VALID_ORDER_TRANSITIONS: Record<string, string[]> = {
  placed: ['awaiting_payment', 'paid', 'cancelled'],
  awaiting_payment: ['paid', 'cancelled'],
  paid: ['awaiting_fulfillment', 'routed', 'supplier_ordered', 'cancelled', 'refunded'],
  awaiting_fulfillment: ['routed', 'supplier_ordered', 'cancelled'],
  routed: ['supplier_ordered', 'picking_packing', 'cancelled'],
  supplier_ordered: ['picking_packing', 'cancelled'],
  picking_packing: ['shipped', 'cancelled'],
  shipped: ['delivered'],
  delivered: ['completed'],
  completed: [],
  cancelled: [],
  refunded: [],
};

const LEGACY_STATUS_MAP: Record<string, string> = {
  PENDING: 'placed',
  CONFIRMED: 'awaiting_payment',
  PROCESSING: 'picking_packing',
  SHIPPED: 'shipped',
  DELIVERED: 'delivered',
  CANCELLED: 'cancelled',
  REFUNDED: 'refunded',
};

export function normalizeOrderStatus(status: string): string {
  return LEGACY_STATUS_MAP[status] ?? status;
}

export function canTransitionOrder(from: string, to: string): boolean {
  const normalizedFrom = normalizeOrderStatus(from);
  return VALID_ORDER_TRANSITIONS[normalizedFrom]?.includes(to) ?? false;
}

/**
 * W11-ORDER-CANCEL-RELEASE review OCR-COR-1: the order status a stored status names, read in any case and with any
 * surrounding spaces (the marketplace vocabulary, or the storefront's through LEGACY_STATUS_MAP); undefined for a label
 * of neither (e.g. 'on_hold'). PATCH /marketplace/.../status writes any status as sent, so a stored status is not
 * always spelled as canTransitionOrder's tables are.
 */
export function namedOrderStatus(status?: string | null): string | undefined {
  const trimmed = (status ?? '').trim();
  if (!trimmed) return undefined;
  for (const spelling of [trimmed, trimmed.toUpperCase(), trimmed.toLowerCase()]) {
    const named = Object.prototype.hasOwnProperty.call(LEGACY_STATUS_MAP, spelling) ? LEGACY_STATUS_MAP[spelling] : spelling;
    if (Object.prototype.hasOwnProperty.call(VALID_ORDER_TRANSITIONS, named)) return named;
  }
  return undefined;
}

/**
 * W11-ORDER-CANCEL-RELEASE review OCR-COR-1 (owner ruling D-136) & W1F-ORDER-TRANSITIONS (D-198):
 * whether a cancel (PATCH /marketplace/.../status 'cancelled', PATCH /site/.../status CANCELLED, or
 * MarketplaceService.fulfillOrder 'cancel') may cancel an order stored with this status. A status of either
 * vocabulary, in any case and with any surrounding spaces, may be cancelled as canTransitionOrder says: 'processing',
 * 'pending' and 'confirmed' are open, a shipped, delivered, completed, cancelled or refunded one is not (D-136). A label
 * of neither vocabulary (e.g. 'on_hold', written by the marketplace route as sent) names no step past which a cancel is
 * refused, so it may be cancelled.
 */
export function statusEditMayCancel(status: string): boolean {
  const named = namedOrderStatus(status);
  return named === undefined || VALID_ORDER_TRANSITIONS[named].includes('cancelled');
}

/**
 * W1F-ORDER-TRANSITIONS (owner ruling D-198 `orderstatus`, SEC-W11OCR-2):
 * whether a status-edit PATCH (PATCH /marketplace/.../status or PATCH /site/.../status) may move an order from
 * `from` to `to`. Both statuses are read case-insensitively and trimmed across the marketplace and storefront
 * vocabularies:
 *   - SHIPPED: may stay shipped (idempotent) or move forward to delivered / completed; moving backwards (including
 *     to pending, confirmed, processing, picking_packing, routed, paid, cancelled, or an unknown label like on_hold
 *     or CANCELED) is refused (fix a mistake with a return or refund).
 *   - DELIVERED: may stay delivered (idempotent) or move forward to completed; moving backwards (including to
 *     shipped) is refused.
 *   - COMPLETED: may stay completed (idempotent); moving backwards is refused.
 *   - CANCELLED / REFUNDED: terminal — cannot be reopened or overwritten by a status edit.
 *   - Open statuses (including 'on_hold'): may move to any open, shipped, delivered, or completed status (cancels
 *     are handled separately through releaseOrderFulfilmentForCancel).
 */
export function statusEditMayTransition(from: string, to: string): boolean {
  const fromNamed = namedOrderStatus(from);
  const toNamed = namedOrderStatus(to);
  if (fromNamed === 'shipped') {
    return toNamed === 'shipped' || toNamed === 'delivered' || toNamed === 'completed';
  }
  if (fromNamed === 'delivered') {
    return toNamed === 'delivered' || toNamed === 'completed';
  }
  if (fromNamed === 'completed') {
    return toNamed === 'completed';
  }
  if (fromNamed === 'cancelled' || fromNamed === 'refunded') {
    return false;
  }
  return true;
}

/**
 * W1F-ORDER-TRANSITIONS (D-198): asserts statusEditMayTransition(from, to), throwing 400 BadRequestException
 * when moving a shipped, delivered, or completed order backwards or reopening a cancelled/refunded order.
 */
export function assertStatusEditTransition(from: string, to: string): void {
  if (statusEditMayTransition(from, to)) return;
  const fromNamed = namedOrderStatus(from);
  if (fromNamed === 'cancelled' || fromNamed === 'refunded') {
    throw new BadRequestException(
      `Cannot move order from ${from} to ${to.trim()}: a ${fromNamed} order cannot be reopened or modified`,
    );
  }
  throw new BadRequestException(
    `Cannot move order from ${from} to ${to.trim()}: a ${fromNamed ?? from} order cannot move backwards (use a return or refund instead)`,
  );
}

/**
 * W11-ORDER-CANCEL-RELEASE review OCR-COR-2 (D-136): the 409 a cancel answers when the order's status
 * changed between releaseOrderFulfilmentForCancel's read (under the routing claim) and the cancel's write (a
 * compare-and-set on that status).
 */
export const ORDER_STATUS_CHANGED_DURING_CANCEL =
  "This order's status changed while it was being cancelled (it was shipped or edited meanwhile): nothing was written. " +
  'Reload the order and cancel it again if it can still be cancelled';

/**
 * W1F-ORDER-TRANSITIONS (D-198 `orderstatus`, reverse race): the 409 a status edit or fulfil 'ship' answers when the
 * order's status changed between its read and its compare-and-set write (e.g. a concurrent cancel or delivery committed
 * meanwhile): nothing was written.
 */
export const ORDER_STATUS_CHANGED_DURING_EDIT =
  "This order's status changed while it was being updated (it was cancelled, shipped, or edited meanwhile): nothing was written. " +
  'Reload the order and try again';

/**
 * W11-ORDER-CANCEL-RELEASE (F-35; owner ruling D-136): the release of an order's fulfilment for a cancel, on the
 * cancel's own transaction (run with ROUTING_CLAIM_TX_OPTIONS), which then writes the order's cancelled status and step.
 * Every cancel runs it: the fulfil 'cancel' action (FulfillmentRoutingService.cancelOrderFulfilment, which delegates
 * here) and the two status edits that cancel an order, PATCH /marketplace/.../orders/:orderId/status 'cancelled'
 * (MarketplaceService.updateOrderStatus) and PATCH /site/.../orders/:orderId/status CANCELLED (StoreOrderService.
 * updateOrderStatus). The status edits wrote the status alone: the order's routes stayed RESERVED and their stock
 * reserved for good, an order being routed got its RESERVED routes and reservations after the edit, and a shipped or
 * delivered order was cancelled.
 *
 * It takes the order's routing claim (claimOrderRouting), waiting for a router to commit, then re-reads the order's
 * status: 400 'Cannot cancel order in <status> status' when it can no longer be cancelled (canTransitionOrder, which
 * reads the storefront's vocabulary through LEGACY_STATUS_MAP: PENDING, CONFIRMED and PROCESSING can; SHIPPED,
 * DELIVERED, COMPLETED, CANCELLED and REFUNDED cannot, D-136), the caller's transaction then rolled back with nothing
 * written. Otherwise it locks the stock rows the order's LOCAL_STOCK routes reserved from (each route's product in its
 * warehouse, and no other row of the product: review Z4RV-CR-1) in the global order (core/inventory/stock-lock-order.
 * ts), gives back what each reserved and cancels every route not COMPLETED or CANCELLED. A router that comes after it
 * meets the order cancelled and creates nothing. It releases reservations only: it restocks nothing a paid storefront
 * checkout decremented, and records no refund.
 *
 * W11-ORDER-CANCEL-RELEASE review repairs & W1F-ORDER-TRANSITIONS (D-198): `mayCancel` is the check on the status
 * read; both the status-edit cancels and FulfillmentRoutingService.cancelOrderFulfilment pass `statusEditMayCancel`,
 * which reads the status case-insensitively with any surrounding spaces and admits open labels such as 'on_hold'
 * (OCR-COR-1). It returns the status it read, on which every cancel's order write is a compare-and-set (OCR-COR-2):
 * a status-edit ship (which takes no routing claim) committing while this waits for stock rows is never overwritten
 * (ORDER_STATUS_CHANGED_DURING_CANCEL, 409, the transaction rolled back), while fulfil 'ship' serializes on
 * claimOrderRouting and likewise compare-and-sets on its readStatus.
 */
export async function releaseOrderFulfilmentForCancel(
  tx: RoutingTx,
  businessId: string,
  orderId: string,
  mayCancel: (status: string) => boolean = (status) => canTransitionOrder(status, 'cancelled'),
): Promise<string> {
  await claimOrderRouting(tx, businessId, orderId);
  const order = await tx.marketplaceOrder.findFirst({
    where: { id: orderId, businessId },
    select: { status: true, items: { select: { id: true, productId: true, quantity: true } } },
  });
  if (!order) throw new NotFoundException('Order not found');
  if (!mayCancel(order.status)) {
    throw new BadRequestException(`Cannot cancel order in ${order.status} status`);
  }

  const itemsById = new Map(order.items.map((item) => [item.id, item]));
  const routes = await tx.fulfillmentRoute.findMany({
    where: { businessId, orderId, strategy: 'LOCAL_STOCK', status: { in: ['RESERVED', 'PICKING_PACKING'] } },
  });
  const releases = routes.flatMap((route) => {
    const routeMeta = (route.metadata ?? {}) as RouteMetadata;
    const item = route.orderItemId ? itemsById.get(route.orderItemId) : undefined;
    const untracked =
      routeMeta.noReservationRequired || routeMeta.inventoryMode === 'untracked' || routeMeta.inventoryMode === 'virtual';
    return !route.warehouseId || untracked || !item ? [] : [{ warehouseId: route.warehouseId, item }];
  });

  // Every stock row these routes reserved from, locked at once in the global order before the first is written:
  // only those rows (W10-Z4-ROUTE-FIX review Z4RV-CR-1). Locking the product's rows in every warehouse, a cancel of
  // one line held two rows of its product, and a transfer writing them in the other order (from row, then to row)
  // deadlocked with it: the cancel was rolled back, its route RESERVED and its unit reserved.
  await lockStockRowPairsInOrder(
    tx,
    businessId,
    releases.map(({ warehouseId, item }) => ({ productId: item.productId, warehouseId })),
  );
  for (const { warehouseId, item } of releases) {
    // Read under the lock: what is reserved now, every reservation committed before it counted.
    const stock = await tx.inventoryStock.findFirst({ where: { businessId, productId: item.productId, warehouseId } });
    if (stock) {
      await tx.inventoryStock.update({
        where: { id: stock.id },
        data: { reserved: Math.max(0, stock.reserved - item.quantity) },
      });
    }
  }

  await tx.fulfillmentRoute.updateMany({
    where: { businessId, orderId, status: { notIn: ['COMPLETED', 'CANCELLED'] } },
    data: { status: 'CANCELLED' },
  });
  return order.status;
}
