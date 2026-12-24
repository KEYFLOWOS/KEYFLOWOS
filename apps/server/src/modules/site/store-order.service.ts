import { Injectable, Inject, Optional, forwardRef, BadRequestException, ConflictException, ForbiddenException, NotFoundException, ServiceUnavailableException, Logger } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { createHash, randomBytes, randomUUID } from 'crypto';
import { ownStockRows, resolveInventoryMode } from '../../core/inventory/inventory-mode';
import { lockStockRowsInOrder } from '../../core/inventory/stock-lock-order';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';
import { PromoCodeService } from './promo-code.service';
import { CrmService } from '../crm/crm.service';
import { PublicEventsService } from '../public-events/public-events.service';
import { InvoiceWorkflowService, balanceOfStoredRows } from '../commerce/invoice-workflow.service';
import { fromCents, toCents } from '../commerce/money';
import { InventoryRiskService } from '../commerce/inventory-risk.service';
import { RevenueAttributionService } from '../commerce/revenue-attribution.service';
import { RevenuePostingService } from '../finance/revenue-posting.service';
import { ExpensePostingService } from '../finance/expense-posting.service';
import { CommerceService } from '../commerce/commerce.service';
import { isSystemActor } from '../../core/auth/system-actor';
import { memberModuleLevel, type ModuleLevelActor } from '../../core/auth/member-module-level';
import { LEVEL_RANK, defaultScopesForRole, rankOf } from '../../core/authority/module-vocabulary';
import { CommerceIntegrationService } from '../marketplace/commerce-integration.service';
import { ORDER_STATUS_CHANGED_DURING_CANCEL, ROUTING_CLAIM_TX_OPTIONS, releaseOrderFulfilmentForCancel, statusEditMayCancel } from '../marketplace/fulfillment-routing.service';
import { appendOrderTimeline, recordOrderRefundedTotal, setOrderMetadataKeyOnce } from '../marketplace/order-metadata';
import { OFFLINE_CHECKOUT_METHODS } from '@keyflow/shared';
import { StoreOrderCreationDelegate, type StoreOrderCreationHost } from './delegates/store-order-creation.delegate';
import { StoreOrderManagementDelegate, type StoreOrderManagementHost } from './delegates/store-order-management.delegate';

export interface QuickSaleInvoiceSummary {
  id: string;
  invoiceNumber: string;
  status: string;
  subtotal: number;
  taxAmount: number;
  total: number;
  currency: string;
  contactId: string;
}

export interface QuickSalePaymentSummary {
  id: string;
  amount: number;
  currency: string;
  method: string;
  status: string;
  providerPaymentId: string | null;
}

export interface QuickSaleCommittedResult {
  order: any;
  invoice: QuickSaleInvoiceSummary;
  payment: QuickSalePaymentSummary;
  receiptToken: string;
}

export interface QuickSaleCheckoutInput {
  businessId: string;
  orderNumber: string;
  customerName: string;
  customerEmail: string | null;
  customerPhone: string | null;
  contactId: string | null;
  subtotal: number;
  taxRate: number;
  taxAmount: number;
  total: number;
  currency: string;
  notes: string | null;
  items: Array<{
    productId: string;
    name: string;
    sku: string | null;
    quantity: number;
    unitPrice: number;
    total: number;
    currency: string;
  }>;
  receiptToken: string;
  idempotency: { slot: string; requestHash: string } | null;
  onCommitted: (result: QuickSaleCommittedResult, replayed?: boolean) => void;
}

/**
 * V1-33: what a storefront checkout's Idempotency-Key slot remembers, in the
 * existing idempotency_keys row (`response`): the order it created and, once
 * started, the payment session the customer was sent to. `paymentFailed` marks
 * a payment step that threw, so a retry may start it again. `claim` names the
 * one call that holds the payment step while the row is 'pending'.
 *
 * The row's status is the payment step's state (V1-33 review, V33-CR-1,
 * V33-CR-2, SEC-V33-3), in the table's own vocabulary:
 *   completed  final: `payment` is the session handed out (null for a method
 *              that needs none: CASH, MANUAL, none). A replay answers with it.
 *   pending    a call holds the payment step under `claim` and has not
 *              finished. A replay waits for it (CHECKOUT_IN_FLIGHT_WAIT_MS),
 *              then answers 409 with Retry-After; it is never answered as if
 *              the order had no session. A claim whose row has not moved for
 *              CHECKOUT_PAYMENT_LEASE_MS belongs to a call that died after the
 *              order committed, and the next retry takes it over.
 *   failed     the payment step threw, or the call failed after the order
 *              committed and before it: no session was handed out. The next
 *              retry claims the step and starts it.
 * Taking a claim is a compare-and-set on the row (status and updated_at as
 * read), so of two concurrent retries exactly one starts the session; the
 * other waits for it. Settling is bound to the claim.
 */
export interface CheckoutRetryRecord {
  orderId?: string;
  payment?: unknown;
  paymentFailed?: boolean;
  claim?: string;
}

export type StoreOrderWithItems = Prisma.MarketplaceOrderGetPayload<{ include: { items: true } }>;

export type CheckoutStartPayment<P> = (order: StoreOrderWithItems) => Promise<P | null>;

export type CheckoutAnswer<P> = { order: StoreOrderWithItems; payment: P | null; replayed: boolean };

/**
 * V1-33 review: how long a retry waits for the call that holds the payment
 * step before it is answered 409 (Retry-After), in ms.
 */
export const CHECKOUT_IN_FLIGHT_WAIT_MS = 2_500;

/** V1-33 review: how often a waiting retry reads the slot again, in ms. */
export const CHECKOUT_IN_FLIGHT_POLL_MS = 100;

/**
 * V1-33 review: a payment-step claim older than this belongs to a call that
 * died after its order committed (a crash, a killed worker); the next retry
 * takes it over and starts the session. Far longer than a provider call.
 */
export const CHECKOUT_PAYMENT_LEASE_MS = 60_000;

/** V1-33 review: the Retry-After (seconds) a retry that found the payment step in flight is given. */
export const CHECKOUT_IN_FLIGHT_RETRY_AFTER_S = 2;

/**
 * V1-33 review (V33-CR-1): the first call with this Idempotency-Key is still
 * starting the order's payment session. Retry shortly; the retry is answered
 * with the session. Never a final answer, and nothing was written.
 */
export class CheckoutInFlightException extends ConflictException {
  constructor() {
    super('This checkout is still being processed; retry shortly with the same Idempotency-Key');
  }
}

/**
 * V1-33: storefront orders paid outside a provider, completed by an operator. CHECKOUT-GETTING-PAID (FU-L-061): bank
 * transfer is one (D-18; @keyflow/shared OFFLINE_CHECKOUT_METHODS), recorded the same way once the money arrives.
 */
const OFFLINE_PAYMENT_METHODS = new Set(OFFLINE_CHECKOUT_METHODS);

/**
 * V1-33 review (V33-CR-3): order statuses that are fulfilment progress past
 * CONFIRMED. Settling an order's payment never rewinds them: a cash-on-delivery
 * order is SHIPPED or DELIVERED before its cash is recorded.
 *
 * Trial-N review (G6PUB-SEC-2): compared upper-cased, because the marketplace
 * fulfil route writes its own lowercase vocabulary ('shipped', 'delivered',
 * 'picking_packing', ...) on the same storefront orders (fulfillment-routing
 * ORDER_STATUSES past 'paid').
 */
const FULFILMENT_PAST_CONFIRMED = new Set([
  'PROCESSING',
  'SHIPPED',
  'DELIVERED',
  'COMPLETED',
  'AWAITING_FULFILLMENT',
  'ROUTED',
  'SUPPLIER_ORDERED',
  'PICKING_PACKING',
]);

/**
 * G6PUB-R3-STORE-ORDER-DOORS (recheck G6PUB-RC2-2): the statuses PATCH
 * /site/businesses/:businessId/orders/:orderId/status may write, the site's
 * fulfilment vocabulary (the store order list's own statuses, plus COMPLETED).
 * Payment states are not statuses here: an order is paid only through
 * completeCheckout and refunded only through refundOrder. The route copied any
 * string, so 'paid' opened the marketplace refund and 'REFUNDED' on a PAID order
 * made the D-14 refund route answer "already refunded" with the books still on.
 */
export const SITE_FULFILMENT_STATUSES: ReadonlySet<string> = new Set([
  'PENDING',
  'CONFIRMED',
  'PROCESSING',
  'SHIPPED',
  'DELIVERED',
  'COMPLETED',
  'CANCELLED',
]);

/**
 * G6PUB-R3-STORE-ORDER-DOORS review (CR-1): how many times completeCheckout
 * resolves the order's contact before it answers that none could be resolved
 * (a concurrent creation of the same contact refuses the first attempt).
 */
const CONTACT_RESOLVE_ATTEMPTS = 3;

/**
 * W11-CHECKOUT-PAIR-SCOPE review (CPS-SEC-1): a tracked line of a provider
 * settlement whose (product, default warehouse) pair another business's stock
 * row holds, so no stock was taken for it (completeCheckout, providerSettlement).
 */
export interface StockHeldElsewhereLine {
  productId: string;
  name: string;
  quantity: number;
}

/**
 * V1-70 (W1F-SETTLE-NO-STOCK; owner ruling D-199 `paidnostock`): a tracked line
 * of a provider online settlement whose own stock is genuinely missing or
 * insufficient (or whose business has no active warehouse). The payment is
 * recorded and the order is kept; no stock is taken for that line and the
 * business is alerted once to restock or refund (tellStockShortfall).
 */
export interface StockShortfallLine {
  productId: string;
  name: string;
  quantity: number;
  available: number;
  reason: 'missing_warehouse' | 'missing_stock' | 'insufficient_stock';
}

/** The notification a business is told of such lines with (tellStockHeldElsewhere / tellStockShortfall). */
export const STOCK_NOT_DECREMENTED_NOTIFICATION = 'store_order.stock_not_decremented';

export const PROVIDER_LABEL: Record<string, string> = { wipay: 'WiPay', stripe: 'Stripe', paypal: 'PayPal' };

/**
 * Trial-N review (G6PUB-SEC-2): an order nothing more is collected for:
 * cancelled or refunded, in the site's uppercase vocabulary or the marketplace
 * fulfil route's lowercase one, or with its payment refunded. Offline
 * completion refuses it, a checkout retry starts no session for it and the
 * generic storefront checkout sends it to no provider.
 */
export function isClosedStorefrontOrder(order: { status?: string | null; paymentStatus?: string | null }): boolean {
  const status = (order.status ?? '').trim().toUpperCase();
  return status === 'CANCELLED' || status === 'REFUNDED' || (order.paymentStatus ?? '').trim().toUpperCase() === 'REFUNDED';
}

export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Prisma P2002: a unique index refused the write. */
export function isUniqueViolation(err: unknown): boolean {
  return (err as { code?: string } | null)?.code === 'P2002';
}

/** JSON with sorted object keys, so the same checkout always hashes the same. */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
  }
  return JSON.stringify(value ?? null);
}

export const sha256 = (material: string) => createHash('sha256').update(material, 'utf8').digest('hex');

/**
 * Trial-N review (G6PUB-SEC-1, D-46): why `actorId` may not record (or refund)
 * a payment of the business, or null when it may: a member of the business
 * whose revenue level is write or above, read as ModuleScopeGuard reads it (an
 * explicit scope map, else the role's defaults), with no SUPER_ADMIN bypass.
 */
async function paymentRecorderRefusal(
  prisma: PrismaService,
  businessId: string,
  actorId: string | null | undefined,
): Promise<string | null> {
  if (!actorId || isSystemActor(actorId)) return 'A member must record this payment';
  const membership = await prisma.client.membership.findUnique({
    where: { userId_businessId: { userId: actorId, businessId } },
    select: { role: true, permissionScopes: true },
  });
  if (!membership) return 'Not a member of this business';
  const scopes: Record<string, string> =
    membership.permissionScopes && typeof membership.permissionScopes === 'object'
      ? (membership.permissionScopes as Record<string, string>)
      : defaultScopesForRole(membership.role);
  const level = scopes.revenue || 'none';
  if (rankOf(level) < LEVEL_RANK.write) return `Insufficient permissions: revenue requires write access (you have ${level})`;
  return null;
}

/**
 * W11-SHIPPING-EXPENSE-ONCE (owner ruling D-126): whether `actorId` is a member
 * of the business with revenue write (D-46, no SUPER_ADMIN bypass), the rule
 * StoreOrderService.assertMemberMayRecordPayments enforces, as a boolean for a
 * caller that must not refuse: an order's shipped marking stays open to every
 * member (D-112) and only the member with revenue write books its shipping fee
 * (CommerceIntegrationService.bookShippingExpenseOnce).
 */
export async function memberMayRecordPayments(
  prisma: PrismaService,
  businessId: string,
  actorId: string | null | undefined,
): Promise<boolean> {
  return (await paymentRecorderRefusal(prisma, businessId, actorId)) === null;
}

/**
 * FU-STORE-ORDERS-MONEY-SCOPE (owner rulings D-100, D-234): the Prisma
 * projection for a reader whose revenue level is below read. Every money
 * column, payment/discount column, billing address, and item price column is
 * excluded at the query boundary so Postgres never returns them; metadata is
 * then allowlist-sanitized via `redactOrderMetadataForFulfilment`.
 */
export const FULFILMENT_ORDER_SELECT = {
  id: true,
  businessId: true,
  orderNumber: true,
  status: true,
  type: true,
  customerName: true,
  customerEmail: true,
  customerPhone: true,
  customerCountry: true,
  shippingAddress: true,
  notes: true,
  metadata: true,
  createdAt: true,
  updatedAt: true,
  items: {
    select: {
      id: true,
      orderId: true,
      productId: true,
      name: true,
      sku: true,
      quantity: true,
    },
  },
} satisfies Prisma.MarketplaceOrderSelect;

const FULFILMENT_TIMELINE_STATUSES: ReadonlySet<string> = new Set([
  'placed',
  'pending',
  'confirmed',
  'processing',
  'awaiting_fulfillment',
  'routes_created',
  'routed',
  'supplier_ordered',
  'picking_packing',
  'shipped',
  'delivered',
  'completed',
  'cancelled',
  'on_hold',
  'tracking_updated',
]);

const hasOwn = (obj: object, key: string): boolean => Object.prototype.hasOwnProperty.call(obj, key);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/**
 * FU-STORE-ORDERS-MONEY-SCOPE (owner rulings D-100, D-234; R1-SEC-01/02):
 * fail-closed allowlist for `MarketplaceOrder.metadata` when served to a
 * reader below `revenue: read`. Keeps only own properties on plain objects:
 * scalar fulfilment/storefront keys (`source`, `storefrontSlug`,
 * `referralCode`, `visitorId`, `deliveryNotes`, `deliveryInstructions`),
 * `stockNotDecrementedProductIds` (strings only), scalar non-fee `shipping`
 * fields (`zoneId`, `zoneName`, `carrier`, finite/string `estimatedDays`),
 * and `statusTimeline` entries whose own `status` is in
 * `FULFILMENT_TIMELINE_STATUSES`. Strips `taxRate`, `promoCode`,
 * `refundedTotal`, `shippingExpense`, `links` (carries `invoiceId`),
 * `publicToken`, `shipping.fee`, `awaiting_payment`/payment/refund/unknown
 * timeline entries, non-plain objects, inherited keys, and nested objects.
 */
export function redactOrderMetadataForFulfilment(metadata: unknown): Record<string, unknown> | null {
  if (!isPlainObject(metadata)) return null;
  const src = metadata;
  const out: Record<string, unknown> = {};

  for (const key of [
    'source',
    'storefrontSlug',
    'referralCode',
    'visitorId',
    'deliveryNotes',
    'deliveryInstructions',
  ] as const) {
    if (!hasOwn(src, key)) continue;
    const val = src[key];
    if (typeof val === 'string' || val === null) out[key] = val;
  }

  if (hasOwn(src, 'stockNotDecrementedProductIds') && Array.isArray(src.stockNotDecrementedProductIds)) {
    out.stockNotDecrementedProductIds = src.stockNotDecrementedProductIds.filter(
      (id): id is string => typeof id === 'string',
    );
  }

  if (hasOwn(src, 'shipping') && isPlainObject(src.shipping)) {
    const ship = src.shipping;
    const cleanShip: Record<string, unknown> = {};
    for (const key of ['zoneId', 'zoneName', 'carrier'] as const) {
      if (!hasOwn(ship, key)) continue;
      const val = ship[key];
      if (typeof val === 'string' || val === null) cleanShip[key] = val;
    }
    if (hasOwn(ship, 'estimatedDays')) {
      const val = ship.estimatedDays;
      if (typeof val === 'string' || (typeof val === 'number' && Number.isFinite(val)) || val === null) {
        cleanShip.estimatedDays = val;
      }
    }
    out.shipping = cleanShip;
  }

  if (hasOwn(src, 'statusTimeline') && Array.isArray(src.statusTimeline)) {
    out.statusTimeline = src.statusTimeline
      .filter((entry): entry is Record<string, unknown> => {
        if (!isPlainObject(entry)) return false;
        if (!hasOwn(entry, 'status') || typeof entry.status !== 'string') return false;
        return FULFILMENT_TIMELINE_STATUSES.has(entry.status.trim().toLowerCase());
      })
      .map((entry) => {
        const clean: Record<string, unknown> = { status: entry.status };
        if (hasOwn(entry, 'timestamp') && typeof entry.timestamp === 'string') clean.timestamp = entry.timestamp;
        if (hasOwn(entry, 'note') && typeof entry.note === 'string') clean.note = entry.note;
        return clean;
      });
  }

  return out;
}

/**
 * FU-STORE-ORDERS-MONEY-SCOPE (owner rulings D-100, D-234): allowlist-builds
 * the fulfilment-only view of an already-loaded `MarketplaceOrder` row (used
 * for mutation responses like `PATCH .../orders/:orderId/status` when the
 * caller is below `revenue: read`).
 */
export function redactOrderForFulfilment(order: {
  id: string;
  businessId: string;
  orderNumber: string;
  status: string;
  type: string;
  customerName: string;
  customerEmail: string | null;
  customerPhone: string | null;
  customerCountry: string | null;
  shippingAddress: unknown;
  notes: string | null;
  metadata: unknown;
  createdAt: Date | string;
  updatedAt: Date | string;
  items?: Array<{
    id: string;
    orderId: string;
    productId: string;
    name: string;
    sku: string | null;
    quantity: number;
  }>;
  shipments?: Array<{
    id: string;
    businessId: string;
    orderId: string | null;
    trackingNumber: string | null;
    carrier: string | null;
    status: string;
    originCountry: string | null;
    destinationCountry: string | null;
    destinationAddress: unknown;
    weight: number | null;
    weightUnit: string | null;
    dimensions: unknown;
    estimatedDelivery: Date | string | null;
    shippedAt: Date | string | null;
    deliveredAt: Date | string | null;
    milestones: unknown;
    createdAt: Date | string;
    updatedAt: Date | string;
  }>;
}) {
  return {
    id: order.id,
    businessId: order.businessId,
    orderNumber: order.orderNumber,
    status: order.status,
    type: order.type,
    customerName: order.customerName,
    customerEmail: order.customerEmail,
    customerPhone: order.customerPhone,
    customerCountry: order.customerCountry,
    shippingAddress: order.shippingAddress,
    notes: order.notes,
    metadata: redactOrderMetadataForFulfilment(order.metadata),
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
    ...(Array.isArray(order.items)
      ? {
          items: order.items.map((item) => ({
            id: item.id,
            orderId: item.orderId,
            productId: item.productId,
            name: item.name,
            sku: item.sku,
            quantity: item.quantity,
          })),
        }
      : {}),
    ...(Array.isArray(order.shipments)
      ? {
          shipments: order.shipments.map((s) => ({
            id: s.id,
            businessId: s.businessId,
            orderId: s.orderId,
            trackingNumber: s.trackingNumber,
            carrier: s.carrier,
            status: s.status,
            originCountry: s.originCountry,
            destinationCountry: s.destinationCountry,
            destinationAddress: s.destinationAddress,
            weight: s.weight,
            weightUnit: s.weightUnit,
            dimensions: s.dimensions,
            estimatedDelivery: s.estimatedDelivery,
            shippedAt: s.shippedAt,
            deliveredAt: s.deliveredAt,
            milestones: s.milestones,
            createdAt: s.createdAt,
            updatedAt: s.updatedAt,
          })),
        }
      : {}),
  };
}

@Injectable()
export class StoreOrderService {
  private readonly logger = new Logger(StoreOrderService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(EventEmitter2) private readonly events: EventEmitter2,
    @Inject(PromoCodeService) private readonly promoCodeService: PromoCodeService,
    @Inject(CrmService) private readonly crm: CrmService,
    @Inject(PublicEventsService) private readonly publicEvents: PublicEventsService,
    @Inject(InvoiceWorkflowService) private readonly invoiceWorkflow: InvoiceWorkflowService,
    @Inject(InventoryRiskService) private readonly inventoryRisk: InventoryRiskService,
    @Inject(RevenueAttributionService) private readonly revenueAttribution: RevenueAttributionService,
    @Inject(RevenuePostingService) private readonly revenuePosting: RevenuePostingService,
    /**
     * W11-CHECKOUT-COGS-TX (owner ruling D-127): the COGS leg (onProductSold) completeCheckout posts inside its
     * transaction for every order it marks paid. FinanceModule exports it; SiteModule imports FinanceModule.
     */
    @Inject(ExpensePostingService) private readonly expensePosting: ExpensePostingService,
    /** The D-14 refund door (refundOrder). Optional only so the unit harnesses that never refund need not build it. */
    @Optional() @Inject(forwardRef(() => CommerceService)) private readonly commerce?: CommerceService,
    /**
     * W11-SHIPPING-EXPENSE-ONCE (D-126): resolves CommerceIntegrationService (MarketplaceModule, which SiteModule does
     * not import) when a SHIPPED marking books the order's shipping fee. W11A-SEAM-REPAIR: ModuleRef is a Nest
     * framework provider every module resolves, so it is injected without @Optional() (it is never undefined under
     * Nest, and phantom-injection.spec.ts holds every @Optional() injection to a registered provider). The parameter
     * stays optional in TypeScript and last only so the positional unit constructions still build; without it
     * nothing is booked and a warning is logged.
     */
    @Inject(ModuleRef) private readonly moduleRef?: ModuleRef,
  ) {}

  private _creationDelegate?: StoreOrderCreationDelegate;
  private get creationDelegate(): StoreOrderCreationDelegate {
    return (this._creationDelegate ??= new StoreOrderCreationDelegate(this as unknown as StoreOrderCreationHost));
  }

  private _managementDelegate?: StoreOrderManagementDelegate;
  private get managementDelegate(): StoreOrderManagementDelegate {
    return (this._managementDelegate ??= new StoreOrderManagementDelegate(this as unknown as StoreOrderManagementHost));
  }

  async validateCart(items: { productId: string; quantity: number }[], businessId: string) {
    return this.creationDelegate.validateCart(items, businessId);
  }

  async calculateOrderTotals(
    items: { productId: string; quantity: number }[],
    businessId: string,
    promoCode?: string,
    shippingZoneId?: string,
  ) {
    return this.creationDelegate.calculateOrderTotals(items, businessId, promoCode, shippingZoneId);
  }

  async createOrder(input: {
    businessId: string;
    cartItems: { productId: string; quantity: number }[];
    customerInfo: { name: string; email?: string; phone?: string; country?: string };
    promoCode?: string;
    shippingInfo?: {
      zoneId?: string;
      address?: Record<string, any>;
    };
    paymentMethod?: string;
    notes?: string;
    storefrontSlug?: string | null;
    visitorId?: string | null;
    referralCode?: string | null;
  }, retryClaim?: { slot: string; requestHash: string; claim: string | null }) {
    return this.creationDelegate.createOrder(input, retryClaim);
  }

  private serializeOrder<T extends Record<string, any>>(order: T): T {
    if (!order) return order;
    return {
      ...order,
      ...(order.subtotal !== undefined ? { subtotal: Number(order.subtotal) } : {}),
      ...(order.shippingFee !== undefined ? { shippingFee: Number(order.shippingFee) } : {}),
      ...(order.taxAmount !== undefined ? { taxAmount: Number(order.taxAmount) } : {}),
      ...(order.dutyAmount !== undefined ? { dutyAmount: Number(order.dutyAmount) } : {}),
      ...(order.discountAmount !== undefined ? { discountAmount: Number(order.discountAmount) } : {}),
      ...(order.total !== undefined ? { total: Number(order.total) } : {}),
      ...(Array.isArray(order.items)
        ? {
            items: order.items.map((item: any) => ({
              ...item,
              ...(item.unitPrice !== undefined ? { unitPrice: Number(item.unitPrice) } : {}),
              ...(item.total !== undefined ? { total: Number(item.total) } : {}),
            })),
          }
        : {}),
    };
  }

  /**
   * V1-33 (M37, SSP-BP-03): a storefront checkout that carries an
   * Idempotency-Key. The first call creates the order (createOrder, its
   * idempotency_keys row committed with it) and starts the payment session;
   * every later call with the same key on the same storefront is answered
   * with that order and that session, and writes nothing. The key is scoped
   * to the business and the slug, so the same key on another storefront is
   * another order. The same key for a different checkout (cart, customer,
   * promo, shipping, payment method or notes) is a conflict, not a replay.
   *
   * The slot is the existing idempotency_keys table (unique on business and
   * key; no migration). The client's key is stored hashed, so its length is
   * bounded whatever the client sends.
   *
   * A replay never calls the payment provider again, except when no session
   * was handed out: the first call's payment step threw, the call failed after
   * its order committed, or it died holding the step past its lease. Then the
   * one retry that claims the step starts the session (V1-33 review).
   *
   * `startPayment` is null when the checkout's method needs no session (CASH,
   * MANUAL, none): its slot is final as soon as the order commits. Otherwise a
   * retry that finds the first call still starting the session waits for it
   * and is answered with it; past CHECKOUT_IN_FLIGHT_WAIT_MS it is answered
   * CheckoutInFlightException (409), never with an order and no session as if
   * that were final (V33-CR-1, SEC-V33-3).
   */
  async createOrderOnce<P>(
    input: Parameters<StoreOrderService['createOrder']>[0],
    idempotencyKey: string,
    startPayment: CheckoutStartPayment<P> | null,
  ): Promise<CheckoutAnswer<P>> {
    return this.creationDelegate.createOrderOnce(input, idempotencyKey, startPayment);
  }

  /**
   * V1-33: the order (and payment session) a used checkout key answers with,
   * or null when the key is new. While another call holds the payment step,
   * this waits for its session (V1-33 review, V33-CR-1); when no session was
   * handed out, this call claims the step and starts it, and of concurrent
   * retries only the one whose claim lands does (V33-CR-2).
   */
  private async checkoutReplay<P>(
    businessId: string,
    slot: string,
    requestHash: string,
    startPayment: CheckoutStartPayment<P> | null,
  ): Promise<CheckoutAnswer<P> | null> {
    return this.creationDelegate.checkoutReplay(businessId, slot, requestHash, startPayment);
  }

  /**
   * V1-33 review (V33-CR-2): take the payment step of a slot whose session was
   * never handed out. A compare-and-set on the row as it was read (status and
   * updated_at), so of concurrent retries exactly one gets the claim.
   */
  private async claimCheckoutPayment(
    businessId: string,
    slot: string,
    row: { status: string; updatedAt: Date },
    orderId: string,
  ): Promise<string | null> {
    const claim = randomUUID();
    const { count } = await this.prisma.client.idempotencyKey.updateMany({
      where: { businessId, idempotencyKey: slot, status: row.status, updatedAt: row.updatedAt },
      data: {
        status: 'pending',
        response: { orderId, claim } satisfies CheckoutRetryRecord,
        updatedAt: new Date(),
      },
    });
    return count === 1 ? claim : null;
  }

  /** V1-33: start the order's payment session under this call's claim and settle the slot with it (or with its failure). */
  private async startCheckoutPayment<P>(
    businessId: string,
    slot: string,
    claim: string,
    order: StoreOrderWithItems,
    startPayment: CheckoutStartPayment<P>,
  ): Promise<P | null> {
    let payment: P | null;
    try {
      payment = (await startPayment(order)) ?? null;
    } catch (err) {
      await this.settleCheckoutClaim(businessId, slot, claim, 'failed', { orderId: order.id, paymentFailed: true });
      throw err;
    }
    await this.settleCheckoutClaim(businessId, slot, claim, 'completed', { orderId: order.id, payment });
    return payment;
  }

  /**
   * V1-33 review: settle the payment step this call holds. Bound to the claim:
   * a claim another retry took over (this call outlived its lease) is left as
   * that retry wrote it.
   */
  private async settleCheckoutClaim(
    businessId: string,
    slot: string,
    claim: string,
    status: 'completed' | 'failed',
    record: CheckoutRetryRecord,
  ): Promise<void> {
    try {
      const { count } = await this.prisma.client.idempotencyKey.updateMany({
        where: { businessId, idempotencyKey: slot, status: 'pending', response: { path: ['claim'], equals: claim } },
        data: { status, response: record as Prisma.InputJsonValue, updatedAt: new Date() },
      });
      if (count !== 1) {
        this.logger.warn(`[store-order] a checkout's payment step was taken over before it settled (${status}); the stored outcome is the other call's`);
      }
    } catch (err) {
      this.logger.warn(`[store-order] could not record the checkout's payment step on its key: ${(err as Error).message}`);
    }
  }

  /** V1-33 review: give up this call's claim when it failed after its order committed (failed: no session handed out). */
  private async releaseCheckoutClaim(businessId: string, slot: string, claim: string): Promise<void> {
    try {
      const row = await this.prisma.client.idempotencyKey.findUnique({
        where: { businessId_idempotencyKey: { businessId, idempotencyKey: slot } },
      });
      const record = (row?.response ?? null) as unknown as CheckoutRetryRecord | null;
      if (!row || row.status !== 'pending' || record?.claim !== claim || !record.orderId) return;
      await this.settleCheckoutClaim(businessId, slot, claim, 'failed', { orderId: record.orderId, paymentFailed: true });
    } catch (err) {
      this.logger.warn(`[store-order] could not release the checkout's payment step: ${(err as Error).message}`);
    }
  }

  /**
   * FU-STORE-ORDERS-MONEY-SCOPE (owner rulings D-100, D-234): order detail as
   * the member asking may see it. Below `revenue: read`, money columns,
   * payment/discount fields, item prices, and non-fulfilment metadata keys are
   * omitted.
   */
  async getOrderForReader(orderId: string, businessId: string, readsRevenue: boolean) {
    if (readsRevenue) return this.getOrder(orderId, businessId);
    const order = await this.prisma.client.marketplaceOrder.findFirst({
      where: { id: orderId, businessId },
      select: FULFILMENT_ORDER_SELECT,
    });
    if (!order) throw new NotFoundException('Order not found');
    return { ...order, metadata: redactOrderMetadataForFulfilment(order.metadata) };
  }

  async getOrder(orderId: string, businessId?: string) {
    const where: any = { id: orderId };
    if (businessId) where.businessId = businessId;

    const order = await this.prisma.client.marketplaceOrder.findFirst({
      where,
      include: { items: true },
    });
    if (!order) throw new NotFoundException('Order not found');
    return this.serializeOrder(order);
  }

  async getPublicOrder(orderId: string, email: string) {
    return this.managementDelegate.getPublicOrder(orderId, email);
  }

  /**
   * PATCH /site/businesses/:businessId/orders/:orderId/status: a fulfilment
   * status only (SITE_FULFILMENT_STATUSES, any case, stored upper-case).
   * G6PUB-R3-STORE-ORDER-DOORS (recheck G6PUB-RC2-2): a payment state or any
   * other string is refused (400) before anything is read or written.
   * W11-ORDER-PAID-VALUES (owner ruling D-117): so is a body carrying
   * paymentStatus, paymentMethod or paymentRef (`body`, the route's whole
   * body): they were answered 200 and silently dropped. A status-only call is
   * unchanged.
   * W11-SHIPPING-EXPENSE-ONCE (owner ruling D-126; F-24): `actorId` is the
   * authenticated member (SiteController). A SHIPPED it writes books the
   * order's shipping fee once per order, and only for a member with revenue
   * write (CommerceIntegrationService.bookShippingExpenseOnce); the status
   * change itself stays open to every member and never fails on the booking.
   * W11-ORDER-CANCEL-RELEASE (F-35; owner ruling D-136): CANCELLED releases
   * the order's fulfilment under its routing claim, as the marketplace cancel
   * does (400 with nothing written for an order that can no longer be
   * cancelled: SHIPPED, DELIVERED, COMPLETED, CANCELLED, REFUNDED). Every
   * other status is written as before.
   */
  /**
   * FU-STORE-ORDERS-MONEY-SCOPE (owner rulings D-100, D-234): executes
   * `updateOrderStatus` (preserving full internal events and D-126 shipping
   * expense booking) and strips money, payment, item-price, and financial
   * metadata fields from the HTTP response when the actor is below
   * `revenue: read`.
   */
  async updateOrderStatusForReader(
    orderId: string,
    status: string,
    businessId: string,
    body?: Record<string, unknown> | null,
    actor?: ModuleLevelActor,
  ) {
    const order = await this.updateOrderStatus(orderId, status, businessId, body, actor?.id ?? null);
    const readsRevenue = rankOf(await memberModuleLevel(this.prisma, businessId, actor, 'revenue')) >= LEVEL_RANK.read;
    return readsRevenue ? order : redactOrderForFulfilment(order);
  }

  async updateOrderStatus(
    orderId: string,
    status: string,
    businessId: string,
    body?: Record<string, unknown> | null,
    actorId: string | null = null,
  ) {
    return this.managementDelegate.updateOrderStatus(orderId, status, businessId, body, actorId);
  }

  /**
   * W11-ORDER-CANCEL-RELEASE (F-35; owner ruling D-136): updateOrderStatus's CANCELLED, in one transaction under the
   * order's routing claim, as the marketplace status cancel (MarketplaceService.updateOrderStatus) and the fulfil
   * 'cancel' action: releaseOrderFulfilmentForCancel waits for a router to commit, re-reads the status (400 with nothing
   * written for an order that can no longer be cancelled; canTransitionOrder reads this vocabulary through
   * LEGACY_STATUS_MAP), gives back what the order's LOCAL_STOCK routes reserved and cancels its routes; then the
   * cancelled step and CANCELLED. It wrote CANCELLED alone: a routed order's reservations were held for good, an order
   * being routed got its routes after the cancel, and a SHIPPED order was cancelled. It releases reservations only (what
   * a paid checkout decremented is not restocked) and records no refund.
   *
   * Review repairs: the status is read in any case, padded or not (statusEditMayCancel, OCR-COR-1): an open order the
   * marketplace route stored 'processing' was refused 400 by canTransitionOrder alone, and no route could cancel it.
   * CANCELLED is written compare-and-set on the status read under the claim (OCR-COR-2, D-136): a SHIPPED takes no
   * claim, so one that committed while the release waited for its stock rows had CANCELLED written over it by id; 409
   * now, the transaction rolled back (the release with it), nothing written and no event.
   */
  private cancelReleasingFulfilment(businessId: string, orderId: string) {
    return this.prisma.client.$transaction(async (tx) => {
      const readStatus = await releaseOrderFulfilmentForCancel(tx, businessId, orderId, statusEditMayCancel);
      await appendOrderTimeline(tx, businessId, orderId, [
        { status: 'cancelled', timestamp: new Date().toISOString(), note: 'Order cancelled' },
      ]);
      const { count } = await tx.marketplaceOrder.updateMany({
        where: { id: orderId, businessId, status: readStatus },
        data: { status: 'CANCELLED' },
      });
      if (count === 0) throw new ConflictException(ORDER_STATUS_CHANGED_DURING_CANCEL);
      return tx.marketplaceOrder.findFirstOrThrow({ where: { id: orderId, businessId }, include: { items: true } });
    }, ROUTING_CLAIM_TX_OPTIONS);
  }

  /**
   * W11-SHIPPING-EXPENSE-ONCE (D-126): CommerceIntegrationService.bookShippingExpenseOnce for a SHIPPED this service
   * wrote, resolved from the application. A failure is logged and never fails the status change.
   */
  private async bookShippingExpenseOnce(businessId: string, orderId: string, actorId: string | null): Promise<void> {
    if (!this.moduleRef) {
      this.logger.warn(`Order ${orderId} shipped: no ModuleRef to reach CommerceIntegrationService, so no shipping Expense is booked`);
      return;
    }
    try {
      await this.moduleRef.get(CommerceIntegrationService, { strict: false }).bookShippingExpenseOnce(businessId, orderId, actorId);
    } catch (err) {
      this.logger.error(`Shipping Expense for order ${orderId} not booked: ${(err as Error).message}`);
    }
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
    return this.managementDelegate.updatePaymentStatus(orderId, paymentStatus, paymentRef, provider, providerReference);
  }

  /**
   * V1-33 (M37, V18-T3): an operator records the cash (or manual payment) a
   * storefront customer paid outside any provider. A CASH order is created
   * PENDING and nothing else moves it: updatePaymentStatus('PAID') is reached
   * only from provider callbacks, and CONFIRMED is fulfilment, not money
   * (V1-18). This goes through the same door a provider payment does,
   * completeCheckout: one PAID invoice, one SUCCESSFUL payment of the order
   * total recorded by the operator, its payment_recorded posting, the stock
   * decrement and the revenue attribution, in one transaction, then one
   * store_order.paid carrying the invoiceId.
   *
   * Only STOREFRONT orders whose method needs no provider (CASH, MANUAL) are
   * completed here; a provider-method order is settled by its provider. A
   * cancelled or refunded order is refused. An order already PAID is answered
   * as it stands and nothing is written, so a double click (or two operators
   * at once: the second transaction fails on the order's invoice-number
   * unique index and rolls back) records one payment.
   *
   * The payment reference is server-random (V1-33 review, SEC-V33-1), as
   * markInvoicePaid's is (ST-PL04-1/2). providerPaymentId is unique across
   * every tenant and the public WiPay failure callback writes one of the
   * caller's choosing, so a reference derived from the order id could be
   * planted ahead of this call and refuse it for good. Nothing keys a replay
   * on it; the invoice number serializes concurrent completions.
   *
   * An order whose fulfilment is already past CONFIRMED (a cash-on-delivery
   * order SHIPPED or DELIVERED before its cash is recorded) keeps that status
   * (completeCheckout, V33-CR-3).
   *
   * Trial-N review:
   *   - G6PUB-SEC-1 (D-46): the recorder must be a member of the business
   *     with revenue write, as for every other recorded payment
   *     (PaymentEvidenceService.confirmPendingPayment). The route's guards let
   *     a platform SUPER_ADMIN through; a SUPER_ADMIN who is not a member is
   *     refused (403) before anything is read or written.
   *   - G6PUB-SEC-2: a cancelled or refunded order is refused in either
   *     status vocabulary (isClosedStorefrontOrder); the marketplace fulfil
   *     route writes lowercase 'cancelled'.
   *   - SEC-V33-5: the refusal is checked again inside the transaction, on the
   *     order row locked FOR UPDATE, so an order cancelled between this read
   *     and the transaction is refused (409) and nothing is written.
   */
  async completeOfflineOrder(orderId: string, businessId: string, actorId: string | null) {
    await this.assertMemberMayRecordPayments(businessId, actorId);
    const order = await this.prisma.client.marketplaceOrder.findFirst({
      where: { id: orderId, businessId },
      select: { id: true, type: true, status: true, paymentStatus: true, paymentMethod: true },
    });
    if (!order) throw new NotFoundException('Order not found');
    if (order.paymentStatus === 'PAID') return this.getOrder(order.id, businessId);

    const method = (order.paymentMethod ?? '').toUpperCase();
    if (order.type !== 'STOREFRONT' || !OFFLINE_PAYMENT_METHODS.has(method)) {
      throw new BadRequestException(
        'Only a storefront order paid in cash, manually or by bank transfer is completed offline; this order is settled by its payment provider',
      );
    }
    if (isClosedStorefrontOrder(order)) {
      throw new ConflictException(`This order is ${order.status.toLowerCase()} and cannot be completed`);
    }

    try {
      return await this.completeCheckout({
        orderId: order.id,
        paymentRef: `storefront_offline_${order.id}_${randomBytes(16).toString('hex')}`,
        provider: method.toLowerCase(),
        method: method.toLowerCase(),
        actorId,
        refuseClosedOrder: true,
      });
    } catch (err) {
      if (isUniqueViolation(err)) {
        const settled = await this.prisma.client.marketplaceOrder.findFirst({
          where: { id: order.id, businessId },
          include: { items: true },
        });
        if (settled?.paymentStatus === 'PAID') return this.serializeOrder(settled);
      }
      throw err;
    }
  }

  /**
   * Trial-N review (G6PUB-SEC-1, D-46): ModuleScopeGuard's rule for revenue >=
   * write, for the member who records an offline payment, with no SUPER_ADMIN
   * bypass (PaymentEvidenceService.assertMemberMayRecordPayments). 403 otherwise.
   * G6PUB-R3-STORE-ORDER-DOORS: public, so the marketplace doors that record or
   * refund an order's money (MarketplaceService.createOrder paid on creation,
   * D-77) check the same rule before they write anything.
   */
  async assertMemberMayRecordPayments(businessId: string, actorId: string | null | undefined): Promise<void> {
    // W11-SHIPPING-EXPENSE-ONCE (D-126): the rule is paymentRecorderRefusal, shared with memberMayRecordPayments.
    const refusal = await paymentRecorderRefusal(this.prisma, businessId, actorId);
    if (refusal !== null) throw new ForbiddenException(refusal);
  }

  /**
   * Atomically finalize a successful storefront checkout.
   *
   * Creates, in a single transaction:
   *   1. Invoice + InvoiceItems (status PAID, going through workflow service)
   *   2. Payment (status SUCCESSFUL) linked to invoice + business
   *   3. InventoryStock decrement + StockMovement audit row per item
   *   4. RevenueAttribution row (source='storefront', revenueType='ORDER')
   *   4b. COGS posting (Dr COGS / Cr Inventory, MarketplaceOrder:<id>:cogs)
   *      for the order's product lines (W11-CHECKOUT-COGS-TX, D-127)
   *   5. MarketplaceOrder updated to status CONFIRMED (a fulfilment status
   *      already past it is kept), paymentStatus PAID
   *
   * Failure of any step rolls back the whole thing — we never want a paid
   * order with no invoice or stock that didn't decrement. After the
   * transaction commits we do best-effort side-effects (event emission,
   * inventory-risk evaluation, CRM timeline write); failures there are
   * logged but never fail the checkout.
   */
  async completeCheckout(input: {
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
  }) {
    const qs = input.quickSale ?? null;
    let existingOrder: any = null;
    if (!qs) {
      existingOrder = await this.prisma.client.marketplaceOrder.findUnique({
        where: { id: input.orderId },
        include: { items: true, business: { select: { defaultTaxRate: true } } },
      });
      if (!existingOrder) throw new NotFoundException('Order not found');

      if (existingOrder.paymentStatus === 'PAID') {
        // Idempotent: if we already completed this order, return as-is.
        this.logger.debug(`[store-order] completeCheckout no-op for already-PAID order ${existingOrder.id}`);
        const paidOrder = await this.prisma.client.marketplaceOrder.findUnique({
          where: { id: existingOrder.id },
          include: { items: true },
        });
        return paidOrder ? this.serializeOrder(paidOrder) : paidOrder;
      }
    }

    const targetBusinessId: string = qs ? qs.businessId : existingOrder.businessId;
    const targetItems: Array<{ productId: string; name: string; quantity: number; unitPrice: number; total: number }> =
      qs
        ? qs.items
        : existingOrder.items.map((item: any) => ({
            ...item,
            unitPrice: Number(item.unitPrice),
            total: Number(item.total),
          }));
    const targetTotal: number = qs ? qs.total : Number(existingOrder.total);
    const targetSubtotal: number = qs ? qs.subtotal : Number(existingOrder.subtotal);
    const targetTaxAmount: number = qs ? qs.taxAmount : Number(existingOrder.taxAmount);
    const targetDiscountAmount: number = qs ? 0 : Number(existingOrder.discountAmount ?? 0);
    const targetCurrency: string = qs ? qs.currency : existingOrder.currency;
    const targetOrderNumber: string = qs ? qs.orderNumber : existingOrder.orderNumber;

    let contactId: string | null = qs ? qs.contactId : null;
    const meta = (existingOrder?.metadata as Record<string, unknown> | null) ?? {};
    const referralCode: string | null = !qs && typeof meta.referralCode === 'string' ? meta.referralCode : null;

    if (!qs) {
      const nameParts = (existingOrder.customerName ?? '').trim().split(/\s+/);
      for (let attempt = 1; attempt <= CONTACT_RESOLVE_ATTEMPTS; attempt += 1) {
        try {
          const contact = await this.crm.findOrCreateContact(existingOrder.businessId, {
            firstName: nameParts[0] ?? null,
            lastName: nameParts.length > 1 ? nameParts.slice(1).join(' ') : null,
            email: existingOrder.customerEmail,
            phone: existingOrder.customerPhone,
            source: 'storefront',
            sourceDetail: `order:${existingOrder.orderNumber}`,
            ...(referralCode ? { custom: { referralCode } } : {}),
          });
          contactId = contact?.id ?? null;
          break; // resolved, or the CRM resolves no contact for this order: nothing to try again
        } catch (err: any) {
          this.logger.warn(
            `[store-order] CRM resolve failed for order ${existingOrder.id} (attempt ${attempt} of ${CONTACT_RESOLVE_ATTEMPTS}): ${(err as Error).message}`,
          );
        }
      }
      if (!contactId) {
        // Invoice requires a contact. Surface this clearly rather than
        // silently dropping the row.
        throw new BadRequestException(
          'Cannot finalize checkout: unable to resolve a contact for this order. Provide a customer email or phone.',
        );
      }
    }

    // Pick a default warehouse for stock decrement (first active per business).
    const defaultWarehouse = await this.prisma.client.warehouse.findFirst({
      where: { businessId: targetBusinessId, isActive: true },
      orderBy: { createdAt: 'asc' },
    });

    const amount = input.paidAmount ?? targetTotal;
    const provider = input.provider ?? existingOrder?.paymentMethod?.toLowerCase() ?? 'manual';
    const method = (input.method ?? existingOrder?.paymentMethod ?? 'manual').toLowerCase();
    const paymentRef =
      input.paymentRef ?? existingOrder?.paymentRef ?? `${provider}_${existingOrder?.id ?? targetOrderNumber}_${Date.now()}`;
    const invoiceNumber = `INV-${targetOrderNumber}`;

    const productIds = targetItems.map((i) => i.productId);
    const products = await this.prisma.client.product.findMany({
      where: { id: { in: productIds }, businessId: targetBusinessId },
      select: {
        id: true,
        inventoryMode: true,
        outOfStockBehavior: true,
        name: true,
        _count: { select: { inventoryStocks: { where: ownStockRows(targetBusinessId) } } },
      },
    });
    const productMode = new Map(
      products.map((p) => [
        p.id,
        resolveInventoryMode(p.inventoryMode, p._count.inventoryStocks > 0),
      ]),
    );
    const productOOSBehavior = new Map(
      products.map((p) => [p.id, p.outOfStockBehavior ?? 'hide']),
    );
    const productNameById = new Map(
      products.map((p) => [p.id, p.name]),
    );

    const pendingEvents: Array<{ name: string; payload: unknown }> = [];

    const decrementedStockProducts =
      input.stockMovesOnFulfilment || !defaultWarehouse
        ? []
        : targetItems.filter((i) => productMode.get(i.productId) === 'tracked').map((i) => i.productId);

    const result = await this.prisma.client.$transaction(async (tx) => {
      const txClient = tx as unknown as Prisma.TransactionClient;
      const now = new Date();

      // V1-66 (QUICK-SALE-SERVER): resolve/create per-business Walk-in customer contact
      // under a per-business transaction-scoped advisory lock BEFORE stock row locks
      // (strict total order: walk-in lock -> global stock lock order -> order row).
      let resolvedContactId = contactId;
      if (qs && !resolvedContactId) {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`quick-sale-walkin:${targetBusinessId}`}))`;
        const existingWalkIn = await tx.contact.findFirst({
          where: { businessId: targetBusinessId, deletedAt: null, source: 'quick_sale_walkin' },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          select: { id: true },
        });
        if (existingWalkIn) {
          resolvedContactId = existingWalkIn.id;
        } else {
          const createdWalkIn = await tx.contact.create({
            data: {
              businessId: targetBusinessId,
              firstName: 'Walk-in',
              lastName: 'customer',
              displayName: 'Walk-in customer',
              status: 'CLIENT',
              source: 'quick_sale_walkin',
              sourceDetail: 'Quick counter sale',
              visibility: 'TEAM',
              tags: ['walk-in'],
            },
            select: { id: true },
          });
          resolvedContactId = createdWalkIn.id;
        }
      }

      // W10-Z4-ROUTE-FIX (SEAMZ4-CR-1): lock every stock row in global order before writes.
      await lockStockRowsInOrder(tx, targetBusinessId, decrementedStockProducts);

      // CONC-QS-2: if a concurrent retry with the same Idempotency-Key waited on the
      // walk-in/stock locks while the winner committed, short-circuit before creating
      // any order/invoice/payment/ledger rows and return the winner's committed summary.
      if (qs?.idempotency) {
        const existingSlot = await tx.idempotencyKey.findUnique({
          where: {
            businessId_idempotencyKey: { businessId: targetBusinessId, idempotencyKey: qs.idempotency.slot },
          },
        });
        if (existingSlot) {
          if (existingSlot.requestHash !== qs.idempotency.requestHash) {
            throw new ConflictException(
              'This Idempotency-Key was already used for a different quick sale; use a new key',
            );
          }
          const saved = existingSlot.response as unknown as QuickSaleCommittedResult | null;
          if (saved?.order?.id && saved?.invoice?.id && saved?.payment?.id && saved?.receiptToken) {
            return {
              replayed: true as const,
              updatedOrder: saved.order,
              invoice: null,
              resolvedContactId: saved.invoice.contactId,
              decrementedProductIds: [] as string[],
              stockHeldElsewhere: [] as StockHeldElsewhereLine[],
              stockShortfall: [] as StockShortfallLine[],
              quickSaleSummary: saved,
            };
          }
        }
      }

      let activeOrder = existingOrder;
      if (qs) {
        activeOrder = await tx.marketplaceOrder.create({
          data: {
            businessId: targetBusinessId,
            orderNumber: qs.orderNumber,
            status: 'COMPLETED',
            type: 'QUICK_SALE',
            customerName: qs.customerName,
            customerEmail: qs.customerEmail,
            customerPhone: qs.customerPhone,
            subtotal: qs.subtotal,
            shippingFee: 0,
            taxAmount: qs.taxAmount,
            dutyAmount: 0,
            discountAmount: 0,
            total: qs.total,
            currency: qs.currency,
            paymentStatus: 'PAID',
            paymentMethod: method.toUpperCase(),
            paymentRef,
            notes: qs.notes,
            metadata: {
              source: 'QUICK_SALE',
              taxRate: qs.taxRate,
              links: { contactId: resolvedContactId },
              statusTimeline: [{ status: 'completed', timestamp: now.toISOString(), note: 'Quick sale completed' }],
            },
            items: {
              create: qs.items.map((item) => ({
                productId: item.productId,
                name: item.name,
                sku: item.sku,
                quantity: item.quantity,
                unitPrice: item.unitPrice,
                total: item.total,
                currency: item.currency,
              })),
            },
          },
          include: { items: true },
        });
      }

      // The order's status as of this transaction (SEC-V33-5): read under a
      // row lock for the offline completion, which refuses a closed order.
      let currentStatus: string = activeOrder.status;
      if (!qs && input.refuseClosedOrder) {
        const [locked] = await tx.$queryRaw<Array<{ status: string; payment_status: string }>>`
          SELECT status, payment_status FROM marketplace_orders WHERE id = ${activeOrder.id} FOR UPDATE`;
        if (!locked) throw new NotFoundException('Order not found');
        if (isClosedStorefrontOrder({ status: locked.status, paymentStatus: locked.payment_status })) {
          throw new ConflictException(`This order is ${locked.status.toLowerCase()} and cannot be completed`);
        }
        currentStatus = locked.status;
      }

      // 1. Invoice — created DRAFT then immediately walked DRAFT→SENT→PAID
      // through the canonical InvoiceWorkflowService inside this same
      // transaction so the row is never observable in DRAFT outside the
      // commit boundary. Events are buffered for post-commit emission.
      const invoice = await tx.invoice.create({
        data: {
          businessId: targetBusinessId,
          contactId: resolvedContactId!,
          invoiceNumber,
          status: 'DRAFT',
          subtotal: targetSubtotal,
          ...(qs ? { taxRate: qs.taxRate } : {}),
          taxAmount: targetTaxAmount,
          discountAmount: targetDiscountAmount,
          total: targetTotal,
          currency: targetCurrency,
          issueDate: now,
          notes: qs ? `Quick sale ${targetOrderNumber}` : `Storefront order ${targetOrderNumber}`,
          items: {
            create: targetItems.map((item) => ({
              description: item.name,
              quantity: item.quantity,
              unitPrice: item.unitPrice,
              total: item.total,
            })),
          },
        },
      });
      await this.invoiceWorkflow.transition(invoice.id, 'SENT', { sentAt: now, tx: txClient, eventBuffer: pendingEvents });
      await this.invoiceWorkflow.transition(invoice.id, 'PAID', { paidAt: now, tx: txClient, eventBuffer: pendingEvents });

      // 2. Payment row + ledger posting (FIN2). Posting runs inside the
      //    same transaction so revenue / AR / deposit entries commit
      //    atomically with the payment row.
      const payment = await tx.payment.create({
        data: {
          provider,
          providerPaymentId: paymentRef,
          ...(input.providerReference ? { reference: input.providerReference } : {}),
          amount,
          currency: targetCurrency,
          status: 'SUCCESSFUL',
          method,
          invoiceId: invoice.id,
          businessId: targetBusinessId,
          recordedBy: input.actorId ?? null,
        },
      });
      await this.revenuePosting.onPaymentRecorded(payment.id, { tx: txClient, createdById: input.actorId ?? null });

      // 3. Stock decrement + movement rows.
      const decrementedProductIds: string[] = [];
      const stockHeldElsewhere: StockHeldElsewhereLine[] = [];
      const stockShortfall: StockShortfallLine[] = [];
      const notDecrementedProductIds = new Set<string>();
      const sufficientProducts = new Set<string>();
      const trackedItems = input.stockMovesOnFulfilment
        ? []
        : targetItems.filter((i) => {
            const mode = productMode.get(i.productId) ?? 'untracked';
            return mode === 'tracked';
          });
      const trackedRequestedByProduct = new Map<string, number>();
      for (const item of trackedItems) {
        trackedRequestedByProduct.set(
          item.productId,
          (trackedRequestedByProduct.get(item.productId) ?? 0) + item.quantity,
        );
      }
      if (trackedItems.length > 0 && !defaultWarehouse) {
        if (input.providerSettlement) {
          // V1-70 (W1F-SETTLE-NO-STOCK; owner ruling D-199 `paidnostock`):
          // the provider already took the customer's money, so record the
          // payment, keep the order, and alert the business to restock or refund.
          for (const [productId, requestedQty] of trackedRequestedByProduct) {
            const productName =
              productNameById.get(productId) ||
              trackedItems.find((i) => i.productId === productId)?.name ||
              'Product';
            stockShortfall.push({
              productId,
              name: productName,
              quantity: requestedQty,
              available: 0,
              reason: 'missing_warehouse',
            });
            notDecrementedProductIds.add(productId);
          }
        } else {
          throw new BadRequestException(
            'Cannot finalize checkout: no active warehouse configured for tracked products.',
          );
        }
      }
      if (!input.stockMovesOnFulfilment && defaultWarehouse) {
        for (const item of targetItems) {
          const mode = productMode.get(item.productId) ?? 'untracked';
          if (mode !== 'tracked') {
            this.logger.debug(`[store-order] skipping stock decrement for ${mode} product ${item.productId}`);
            continue;
          }
          if (notDecrementedProductIds.has(item.productId)) {
            continue;
          }
          const productName = productNameById.get(item.productId) || item.name || 'Product';
          const ownRows = await tx.inventoryStock.findMany({
            where: {
              businessId: targetBusinessId,
              productId: item.productId,
              warehouse: { businessId: targetBusinessId, isActive: true },
            },
            orderBy: [{ warehouse: { createdAt: 'asc' } }, { id: 'asc' }],
          });
          if (ownRows.length === 0) {
            if (input.providerSettlement) {
              const requestedQty = trackedRequestedByProduct.get(item.productId) ?? item.quantity;
              const holder = await tx.inventoryStock.findUnique({
                where: { productId_warehouseId: { productId: item.productId, warehouseId: defaultWarehouse.id } },
                select: { businessId: true },
              });
              if (holder && holder.businessId !== targetBusinessId) {
                stockHeldElsewhere.push({ productId: item.productId, name: item.name, quantity: requestedQty });
                notDecrementedProductIds.add(item.productId);
                continue;
              }
              // V1-70 (W1F-SETTLE-NO-STOCK; D-199 `paidnostock`): genuinely missing
              // own stock on a provider online settlement records the payment, keeps
              // the order, and alerts the business to restock or refund.
              stockShortfall.push({
                productId: item.productId,
                name: productName,
                quantity: requestedQty,
                available: 0,
                reason: 'missing_stock',
              });
              notDecrementedProductIds.add(item.productId);
              continue;
            }
            throw new BadRequestException(
              `Cannot finalize checkout: tracked product "${productName}" has no stock row in the default warehouse.`,
            );
          }
          const orderedRows = [
            ...ownRows.filter((r) => r.warehouseId === defaultWarehouse.id),
            ...ownRows.filter((r) => r.warehouseId !== defaultWarehouse.id),
          ];
          const totalAvailable = orderedRows.reduce((sum, r) => sum + Math.max(0, r.quantity - r.reserved), 0);
          const neededQty =
            input.providerSettlement && !sufficientProducts.has(item.productId)
              ? (trackedRequestedByProduct.get(item.productId) ?? item.quantity)
              : item.quantity;
          if (totalAvailable < neededQty) {
            const allowBackorder = productOOSBehavior.get(item.productId) === 'allow_backorder';
            if (!allowBackorder) {
              if (input.providerSettlement) {
                // V1-70 (W1F-SETTLE-NO-STOCK; D-199 `paidnostock`): genuinely
                // insufficient own stock on a provider online settlement records
                // the payment, keeps the order, leaves stock untouched, and alerts
                // the business to restock or refund.
                stockShortfall.push({
                  productId: item.productId,
                  name: productName,
                  quantity: neededQty,
                  available: totalAvailable,
                  reason: 'insufficient_stock',
                });
                notDecrementedProductIds.add(item.productId);
                continue;
              }
              throw new ConflictException({
                code: 'INSUFFICIENT_STOCK',
                message: `Cannot finalize checkout: insufficient stock for product "${productName}" (have ${totalAvailable}, need ${item.quantity}).`,
                available: totalAvailable,
                requested: item.quantity,
              });
            }
          }
          sufficientProducts.add(item.productId);
          const takenFrom = new Map<string, number>();
          let remaining = item.quantity;
          for (const stock of orderedRows) {
            if (remaining <= 0) break;
            const availInRow = Math.max(0, stock.quantity - stock.reserved);
            if (availInRow <= 0) continue;
            const take = Math.min(availInRow, remaining);
            takenFrom.set(stock.id, take);
            remaining -= take;
          }
          if (remaining > 0) {
            const primary = orderedRows[0];
            takenFrom.set(primary.id, (takenFrom.get(primary.id) ?? 0) + remaining);
          }
          for (const stock of orderedRows) {
            const take = takenFrom.get(stock.id) ?? 0;
            if (take <= 0) continue;
            await tx.inventoryStock.update({
              where: { id: stock.id },
              data: { quantity: stock.quantity - take },
            });
            await tx.stockMovement.create({
              data: {
                businessId: targetBusinessId,
                warehouseId: stock.warehouseId,
                productId: item.productId,
                quantityChange: -take,
                type: 'sale',
                referenceId: targetOrderNumber,
              },
            });
          }
          decrementedProductIds.push(item.productId);
        }
      }

      // 4. Revenue attribution — hard requirement; failures roll back.
      await this.revenueAttribution.record(
        {
          businessId: targetBusinessId,
          source: qs ? 'manual' : 'storefront',
          sourceDetail: qs ? `quick_sale:${targetOrderNumber}` : `order:${targetOrderNumber}`,
          revenueType: 'ORDER',
          revenueId: activeOrder.id,
          amount: targetTotal,
          currency: targetCurrency,
          contactId: resolvedContactId!,
          referralCode,
        },
        txClient,
      );

      // 4b. W11-CHECKOUT-COGS-TX (D-127): COGS leg inside the same transaction.
      //     Lines whose stock was not taken on a provider settlement (held
      //     elsewhere or shortfall) post no COGS until stock is actually moved.
      const soldItems = targetItems
        .filter((item) => item.productId && item.quantity > 0 && !notDecrementedProductIds.has(item.productId))
        .map((item) => ({ productId: item.productId, quantity: item.quantity }));
      if (soldItems.length > 0) {
        await this.expensePosting.onProductSold(
          {
            businessId: targetBusinessId,
            sourceType: 'MarketplaceOrder',
            sourceId: activeOrder.id,
            date: now,
            currency: targetCurrency,
            contactId: resolvedContactId!,
            items: soldItems,
          },
          txClient,
        );
      }

      // 5. Order finalization + quick-sale PaymentLink & IdempotencyKey commit.
      //    V1-70 (W1F-SETTLE-NO-STOCK; D-199): stamp stockNotDecrementedProductIds
      //    atomically inside the settlement tx so FulfillmentRoutingService
      //    never sends a duplicate seller_low_stock email for those lines.
      if (!qs && notDecrementedProductIds.size > 0) {
        await setOrderMetadataKeyOnce(
          tx,
          targetBusinessId,
          activeOrder.id,
          'stockNotDecrementedProductIds',
          [...notDecrementedProductIds],
        );
      }

      const updatedOrder = qs
        ? activeOrder
        : await tx.marketplaceOrder.update({
            where: { id: activeOrder.id },
            data: {
              paymentStatus: 'PAID',
              status: FULFILMENT_PAST_CONFIRMED.has(currentStatus.trim().toUpperCase())
                ? currentStatus.trim()
                : (input.paidStatus ?? 'CONFIRMED'),
              paymentRef,
            },
            include: { items: true },
          });

      let quickSaleSummary: QuickSaleCommittedResult | null = null;
      if (qs) {
        await tx.paymentLink.create({
          data: {
            invoiceId: invoice.id,
            businessId: targetBusinessId,
            token: qs.receiptToken,
            active: true,
          },
        });
        quickSaleSummary = {
          order: {
            ...this.serializeOrder(updatedOrder),
            invoiceId: invoice.id,
          },
          invoice: {
            id: invoice.id,
            invoiceNumber: invoice.invoiceNumber,
            status: 'PAID',
            subtotal: Number(invoice.subtotal ?? targetSubtotal),
            taxAmount: Number(invoice.taxAmount ?? targetTaxAmount),
            total: Number(invoice.total),
            currency: invoice.currency,
            contactId: resolvedContactId!,
          },
          payment: {
            id: payment.id,
            amount: Number(payment.amount),
            currency: payment.currency,
            method: payment.method ?? method,
            status: payment.status,
            providerPaymentId: payment.providerPaymentId ?? null,
          },
          receiptToken: qs.receiptToken,
        };
        if (qs.idempotency) {
          await tx.idempotencyKey.create({
            data: {
              businessId: targetBusinessId,
              idempotencyKey: qs.idempotency.slot,
              status: 'completed',
              requestHash: qs.idempotency.requestHash,
              response: {
                ...quickSaleSummary,
                receiptPath: `/commerce/public/invoice-link/${qs.receiptToken}/receipt`,
              } as unknown as Prisma.InputJsonValue,
            },
          });
        }
      }

      return {
        replayed: false as const,
        updatedOrder,
        invoice,
        resolvedContactId: resolvedContactId!,
        decrementedProductIds,
        stockHeldElsewhere,
        stockShortfall,
        quickSaleSummary,
      };
    }, qs ? ROUTING_CLAIM_TX_OPTIONS : undefined);

    if (qs && result.quickSaleSummary) {
      qs.onCommitted(result.quickSaleSummary, result.replayed);
    }
    if (result.replayed) {
      return this.serializeOrder(result.updatedOrder);
    }

    // Tx committed — now safe to flush buffered invoice events and
    // dispatch the storefront-funnel timeline + CRM hooks.
    for (const evt of pendingEvents) {
      this.events.emit(evt.name, evt.payload);
    }

    if (result.stockHeldElsewhere.length > 0) {
      await this.tellStockHeldElsewhere(result.updatedOrder, defaultWarehouse!, provider, result.stockHeldElsewhere);
    }

    if (result.stockShortfall.length > 0) {
      await this.tellStockShortfall(result.updatedOrder, defaultWarehouse, provider, result.stockShortfall);
    }

    try {
      const baseData = {
        orderId: result.updatedOrder.id,
        orderNumber: result.updatedOrder.orderNumber,
        invoiceId: result.invoice.id,
        total: Number(result.updatedOrder.total),
        currency: result.updatedOrder.currency,
        paymentRef,
      };
      await this.publicEvents.logStorefrontEvent({
        businessId: targetBusinessId,
        contactId: result.resolvedContactId,
        type: 'payment.completed',
        sourceDetail: `order:${result.updatedOrder.orderNumber}`,
        data: baseData,
      });
    } catch (err: any) {
      this.logger.warn(`[store-order] post-checkout timeline write failed: ${(err as Error).message}`);
    }

    this.events.emit('store_order.paid', { order: result.updatedOrder, businessId: targetBusinessId, invoiceId: result.invoice.id });

    for (const productId of result.decrementedProductIds) {
      try {
        const risk = await this.inventoryRisk.evaluateProduct(productId, targetBusinessId);
        if (!risk) continue;
        for (const signal of risk.signals) {
          if (signal.type === 'out_of_stock' || signal.type === 'low_stock') {
            this.events.emit(`inventory.${signal.type}`, {
              businessId: targetBusinessId,
              productId,
              productName: risk.productName,
              signal,
              triggeredBy: { type: 'order', id: result.updatedOrder.id, orderNumber: result.updatedOrder.orderNumber },
            });
          }
        }
      } catch (err: any) {
        this.logger.warn(`[store-order] inventory-risk eval failed for ${productId}: ${(err as Error).message}`);
      }
    }

    return this.serializeOrder(result.updatedOrder);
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
  private async tellStockHeldElsewhere(
    order: { id: string; businessId: string; orderNumber: string },
    warehouse: { id: string; name: string },
    provider: string,
    lines: StockHeldElsewhereLine[],
  ): Promise<void> {
    return this.managementDelegate.tellStockHeldElsewhere(order, warehouse, provider, lines);
  }

  /**
   * V1-70 (W1F-SETTLE-NO-STOCK; owner ruling D-199 `paidnostock`, CPS-COR-2
   * class): after a provider online settlement that recorded the payment and
   * kept the order despite genuinely missing or insufficient own stock (or no
   * active warehouse), alert the business once to restock or refund. Best
   * effort: the customer's payment is already recorded, so a failure here is
   * logged and the settlement stands.
   */
  private async tellStockShortfall(
    order: { id: string; businessId: string; orderNumber: string },
    warehouse: { id: string; name: string } | null,
    provider: string,
    lines: StockShortfallLine[],
  ): Promise<void> {
    return this.managementDelegate.tellStockShortfall(order, warehouse, provider, lines);
  }

  private buildOrderListWhere(
    businessId: string,
    filters?: {
      status?: string;
      dateFrom?: string;
      dateTo?: string;
      search?: string;
    },
  ) {
    return this.managementDelegate.buildOrderListWhere(businessId, filters);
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
    return this.managementDelegate.listOrdersForReader(businessId, readsRevenue, filters);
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
    return this.managementDelegate.listOrders(businessId, filters);
  }

  /**
   * FU-SITE-ANALYTICS-REVENUE-SCOPE (owner rulings D-100, D-234; security
   * review M1): the order summary as the member asking may see it. Below
   * revenue read, totalRevenue (the PAID orders' totals) is withheld, and so
   * are completedOrders and totalOrders (sales volume; totalOrders less the
   * kept counts would give completedOrders back): the keys are absent and
   * their queries do not run. The fulfilment queue (pending, confirmed,
   * shipped, cancelled) stays for every member. `readsRevenue` is the
   * caller's reading of the member's level (SiteService.readsRevenue).
   */
  async getOrderSummaryForReader(businessId: string, readsRevenue: boolean) {
    if (readsRevenue) return this.getOrderSummary(businessId);
    const [pendingOrders, confirmedOrders, shippedOrders, cancelledOrders] = await Promise.all([
      this.prisma.client.marketplaceOrder.count({ where: { businessId, status: 'PENDING' } }),
      this.prisma.client.marketplaceOrder.count({ where: { businessId, status: 'CONFIRMED' } }),
      this.prisma.client.marketplaceOrder.count({ where: { businessId, status: 'SHIPPED' } }),
      this.prisma.client.marketplaceOrder.count({ where: { businessId, status: 'CANCELLED' } }),
    ]);
    return { pendingOrders, confirmedOrders, shippedOrders, cancelledOrders };
  }

  /** The full order summary, money included: for a caller that has required revenue read (getOrderSummaryForReader). */
  async getOrderSummary(businessId: string) {
    return this.managementDelegate.getOrderSummary(businessId);
  }

  /**
   * Refund an order in full (the site refund route).
   *
   * Trial-N recheck (G6PUB-RC1-3): a refund moves money state, so it takes a
   * member with revenue write (D-46: no SUPER_ADMIN bypass), the same rule as
   * the offline completion. It used to set paymentStatus REFUNDED on any order
   * and leave its books as they were (invoice PAID, payment SUCCESSFUL), and
   * the store_order.refunded listener then booked the order total as an
   * Expense, also for an order nobody had paid.
   *
   *   - An order nothing was paid on has nothing to refund: 409, nothing is
   *     written and no event is emitted (cancel it instead).
   *   - A storefront order's money is on its checkout invoice
   *     (INV-<orderNumber>, completeCheckout). Each SUCCESSFUL payment on it is
   *     refunded through the D-14 refund door (CommerceService.
   *     markPaymentRefunded): a negative REFUNDED row naming the refunder, the
   *     payment's posting reversed, the invoice reopened (SENT, paidAt
   *     cleared, for a full refund). A payment with nothing left to refund (an
   *     earlier refund of it, this order's interrupted refund included) is
   *     skipped. store_order.refunded then names the invoice, so its listener
   *     books no Expense beside the refund. A paid storefront order with no
   *     recorded payment is refused (409): there is no money door to move.
   *   - The order flips to REFUNDED once (compare-and-set on the paymentStatus
   *     read), so a concurrent refund emits nothing a second time.
   *
   * G6PUB-R3-STORE-ORDER-DOORS review (SEC-R3-2): a STANDARD (marketplace)
   * order created paid (D-77) has its money on a checkout invoice too
   * (completeCheckout's INV-<orderNumber>, hasCheckoutInvoice), and is
   * refunded on it the same way. Only the storefront's was: the D-77 order
   * flipped to REFUNDED with its invoice PAID, its payment SUCCESSFUL and its
   * posting on, and store_order.refunded named no invoice, so its listener
   * booked an Expense as well. A STANDARD order with no checkout invoice (one
   * marked paid by the marketplace 'mark_paid' action, which records no
   * payment) is refunded as before: the listener books the refund as an
   * Expense.
   */
  async refundOrder(orderId: string, businessId: string, actorId: string | null = null) {
    await this.assertMemberMayRecordPayments(businessId, actorId);
    const order = await this.prisma.client.marketplaceOrder.findFirst({
      where: { id: orderId, businessId },
    });
    if (!order) throw new NotFoundException('Order not found');

    if ((order.status ?? '').toUpperCase() === 'REFUNDED' || (order.paymentStatus ?? '').toUpperCase() === 'REFUNDED') {
      throw new BadRequestException('Order has already been refunded');
    }
    if ((order.paymentStatus ?? '').toUpperCase() !== 'PAID') {
      throw new ConflictException('Nothing was paid on this order, so there is nothing to refund; cancel it instead');
    }

    const orderType = (order.type ?? '').toUpperCase();
    const onCheckoutInvoice =
      orderType === 'STOREFRONT' || orderType === 'QUICK_SALE' || (await this.hasCheckoutInvoice(businessId, order.orderNumber));
    const invoiceId = onCheckoutInvoice ? await this.refundCheckoutPayments(order, actorId) : undefined;

    const { count } = await this.prisma.client.marketplaceOrder.updateMany({
      where: { id: orderId, businessId, paymentStatus: order.paymentStatus },
      data: { status: 'REFUNDED', paymentStatus: 'REFUNDED' },
    });
    const updated = await this.getOrder(orderId, businessId);
    if (count === 1) {
      this.events.emit('store_order.refunded', {
        order: updated,
        businessId,
        refundAmount: updated.total,
        ...(invoiceId ? { invoiceId } : {}),
      });
    }

    return updated;
  }

  /**
   * PR210-PAYPAL-STORE-REFUND review (COR-PR210-1, SEC-PR210-4; owner rulings
   * D-121, D-138): the order side of a refund the order's payment provider
   * reported (PayPal's PAYMENT.CAPTURE.REFUNDED / .REVERSED of the capture
   * that settled it), which the provider refund door has just recorded on the
   * order's checkout invoice. It runs inside that door's transaction
   * (PaymentsService.createRefundWithPosting, under the invoice lock), so the
   * refund row, its posting and what the order shows commit together or not
   * at all, and a delivery that fails is redelivered whole (V1-15c). The
   * provider's refund was recorded with only the invoice before: the order
   * stayed CONFIRMED/PAID with no refunded total, Sales > Orders and the
   * orders summary counted it as paid, and no store_order.refunded was sent.
   *
   * What the order shows is read from the invoice's rows (the balance read
   * contract, balanceOfStoredRows), as the D-121 refund door reads it
   * (MarketplaceService.refundPartThroughDoor): while something received is
   * left the order keeps its status and paymentStatus PAID (the order
   * vocabulary has no partly refunded value; D-121 makes no schema change),
   * metadata.refundedTotal is what is refunded and a 'partially_refunded' step
   * names the provider's refund. Once nothing is left the order is REFUNDED,
   * with a compare-and-set on PAID as refundOrder flips it, and a 'refunded'
   * step. No member is named: the provider refunded. Returns whether this call
   * flipped the order, so the caller announces it once the transaction has
   * committed (announceProviderRefund).
   */
  async recordProviderRefundOnOrder(
    tx: Prisma.TransactionClient,
    input: { orderId: string; businessId: string; invoiceId: string; provider: string; providerRefundId: string; amount: number },
  ): Promise<{ flipped: boolean }> {
    const invoice = await tx.invoice.findFirst({
      where: { id: input.invoiceId, businessId: input.businessId },
      select: { total: true, currency: true },
    });
    if (!invoice) throw new NotFoundException('The order\'s checkout invoice was not found');
    const rows = await tx.payment.findMany({
      where: { businessId: input.businessId, invoiceId: input.invoiceId },
      select: { amount: true, status: true },
    });
    const balance = balanceOfStoredRows(Number(invoice.total), rows, invoice.currency);
    const refundedTotal = fromCents(toCents(balance.refunded));
    const inFull = !(toCents(balance.net) > 0);
    const flipped = inFull
      ? (
          await tx.marketplaceOrder.updateMany({
            where: { id: input.orderId, businessId: input.businessId, paymentStatus: 'PAID' },
            data: { status: 'REFUNDED', paymentStatus: 'REFUNDED' },
          })
        ).count === 1
      : false;
    await recordOrderRefundedTotal(tx, input.businessId, input.orderId, refundedTotal, [
      {
        status: inFull ? 'refunded' : 'partially_refunded',
        timestamp: new Date().toISOString(),
        refundAmount: input.amount,
        refundedTotal,
        provider: input.provider,
        providerRefundId: input.providerRefundId,
      },
    ]);
    return { flipped };
  }

  /**
   * PR210-PAYPAL-STORE-REFUND review (COR-PR210-1): the one store_order.refunded
   * of an order a provider's refund flipped REFUNDED (recordProviderRefundOnOrder),
   * sent after the refund has committed, as refundOrder sends its own: it names
   * the checkout invoice the refund is on, so its listener books no Expense
   * beside the refund (CommerceIntegrationService.handleOrderRefunded).
   */
  async announceProviderRefund(orderId: string, businessId: string, invoiceId: string): Promise<void> {
    const order = await this.getOrder(orderId, businessId);
    this.events.emit('store_order.refunded', { order, businessId, refundAmount: Number(order.total), invoiceId });
  }

  /**
   * G6PUB-R3-STORE-ORDER-DOORS review (SEC-R3-1/2/3): whether the order's
   * money is on its checkout invoice, INV-<orderNumber>, which only the paid
   * door (completeCheckout) writes: every checked-out storefront order, and a
   * STANDARD order created paid (D-77). Such an order's payment fields move
   * only through the paid door and the refund door (refundOrder).
   */
  async hasCheckoutInvoice(businessId: string, orderNumber: string): Promise<boolean> {
    if (!orderNumber) return false;
    const invoice = await this.prisma.client.invoice.findFirst({
      where: { businessId, invoiceNumber: `INV-${orderNumber}` },
      select: { id: true },
    });
    return !!invoice;
  }

  /**
   * Trial-N recheck (G6PUB-RC1-3, D-14): refund the money a storefront order's
   * checkout recorded, through the D-14 refund door. Returns the invoice the
   * refund is on. G6PUB-R3-STORE-ORDER-DOORS review (SEC-R3-2): also a
   * STANDARD order created paid (D-77), whose checkout invoice it is the same.
   */
  private async refundCheckoutPayments(
    order: { businessId: string; orderNumber: string },
    actorId: string | null,
  ): Promise<string> {
    const invoice = await this.prisma.client.invoice.findFirst({
      where: { businessId: order.businessId, invoiceNumber: `INV-${order.orderNumber}` },
      select: { id: true },
    });
    const payments = invoice
      ? await this.prisma.client.payment.findMany({
          where: { businessId: order.businessId, invoiceId: invoice.id, status: 'SUCCESSFUL' },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          select: { id: true },
        })
      : [];
    if (!invoice || payments.length === 0) {
      throw new ConflictException('This order has no recorded payment to refund');
    }
    if (!this.commerce) throw new ServiceUnavailableException('Refunds are unavailable');
    for (const payment of payments) {
      try {
        await this.commerce.markPaymentRefunded(
          payment.id,
          order.businessId,
          `Storefront order ${order.orderNumber} refunded`,
          actorId,
          undefined,
          undefined,
          { allowApiGatewayBookkeeping: true },
        );
      } catch (err) {
        // 409: nothing is left of this payment to refund; an earlier refund holds it.
        if (!(err instanceof ConflictException)) throw err;
      }
    }
    return invoice.id;
  }
}
