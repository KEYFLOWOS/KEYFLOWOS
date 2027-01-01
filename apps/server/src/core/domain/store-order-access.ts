import { Prisma } from '@prisma/client';
import type { PrismaService } from '../prisma/prisma.service';
import { defaultScopesForRole, LEVEL_RANK, rankOf } from '../authority/module-vocabulary';
import { isSystemActor } from '../auth/system-actor';

/**
 * Pure Storefront Order Access & Fulfilment Redaction helpers extracted from
 * `modules/site/store-order.service.ts` (Wave 11 ARCH-DAG-02).
 * Zero imports from `apps/server/src/modules/` — breaks `marketplace -> site`
 * and eliminates the `marketplace <-> site` bidirectional SCC.
 */

export async function paymentRecorderRefusal(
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
  if (rankOf(level) < LEVEL_RANK.write) {
    return `Insufficient permissions: revenue requires write access (you have ${level})`;
  }
  return null;
}

export async function memberMayRecordPayments(
  prisma: PrismaService,
  businessId: string,
  actorId: string | null | undefined,
): Promise<boolean> {
  return (await paymentRecorderRefusal(prisma, businessId, actorId)) === null;
}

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
