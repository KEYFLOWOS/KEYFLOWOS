/**
 * Storefront performance — orders, promos and margins.
 *
 * The four panels behind the Store "Performance" tab rendered hardcoded
 * constants (DEMO_ORDERS, DEMO_SUMMARY, DEMO_CUSTOMERS, DEMO_PROMOS) and never
 * called anything. Every endpoint below already existed on the server; nothing
 * had ever connected to them. This module is that connection.
 *
 * Server routes: site.controller.ts:248-343 (orders + promo codes),
 * commerce-insights.controller.ts:45 (margin analysis).
 */
import { apiGet, apiPost, apiPatch } from "@/lib/api";

// ── Orders ──────────────────────────────────────────────────────────────────

/**
 * FU-STORE-ORDERS-MONEY-SCOPE (owner rulings D-100, D-234): for a member without revenue read the
 * server leaves every money and payment field out of an order row (absent, not null or zero) and each
 * item keeps only its id, product, name, sku and quantity. The optional fields below are those.
 */
export interface StoreOrderItem {
  id: string;
  productId: string;
  name: string;
  sku?: string | null;
  quantity: number;
  /** Absent for a member without revenue read. */
  unitPrice?: number;
  /** Absent for a member without revenue read. */
  total?: number;
  /** Absent for a member without revenue read. */
  currency?: string;
}

export interface StoreOrder {
  id: string;
  orderNumber: string;
  status: string;
  customerName: string;
  customerEmail?: string | null;
  customerPhone?: string | null;
  /** The money and payment fields below are absent for a member without revenue read (D-100, D-234). */
  subtotal?: number;
  shippingFee?: number;
  taxAmount?: number;
  discountAmount?: number;
  total?: number;
  currency?: string;
  paymentStatus?: string;
  paymentMethod?: string | null;
  /** STOREFRONT (the public checkout) or STANDARD (a marketplace order). */
  type?: string;
  items: StoreOrderItem[];
  createdAt: string;
  updatedAt: string;
}

/**
 * Whether the server withheld this order's money from the reader (FU-STORE-ORDERS-MONEY-SCOPE): the
 * row has no `total`. A screen then prints no amount and builds none from the order's parts.
 */
export function orderMoneyWithheld<T extends { total?: unknown }>(order: T): order is T & { total?: undefined } {
  return typeof order.total !== "number";
}

/**
 * The converse of `orderMoneyWithheld`, as the guard a screen reads the total through: TypeScript does
 * not narrow a non-union type on a guard's false branch, so `orderMoneyWithheld(o) ? … : o.total` would
 * still type `o.total` as possibly absent.
 */
export function orderHasMoney<T extends { total?: unknown }>(order: T): order is T & { total: number } {
  return !orderMoneyWithheld(order);
}

export interface StoreOrderPage {
  data: StoreOrder[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface StoreOrderSummary {
  /** FU-SITE-ANALYTICS-REVENUE-SCOPE (D-100, D-234): absent for a member without revenue read. */
  totalOrders?: number;
  pendingOrders: number;
  confirmedOrders: number;
  shippedOrders: number;
  /** Absent for a member without revenue read (sales volume, D-234). */
  completedOrders?: number;
  cancelledOrders: number;
  /** Sum of PAID orders; absent (not zero) for a member without revenue read (D-100). */
  totalRevenue?: number;
}

export interface StoreOrderFilters {
  status?: string;
  dateFrom?: string;
  dateTo?: string;
  search?: string;
  page?: number;
  pageSize?: number;
}

function orderQuery(filters?: StoreOrderFilters): string {
  if (!filters) return "";
  const params = new URLSearchParams();
  if (filters.status) params.set("status", filters.status);
  if (filters.dateFrom) params.set("dateFrom", filters.dateFrom);
  if (filters.dateTo) params.set("dateTo", filters.dateTo);
  if (filters.search) params.set("search", filters.search);
  if (filters.page !== undefined) params.set("page", String(filters.page));
  if (filters.pageSize !== undefined) params.set("pageSize", String(filters.pageSize));
  return params.toString() ? `?${params.toString()}` : "";
}

export async function fetchStoreOrders(
  businessId: string,
  filters?: StoreOrderFilters,
): Promise<{ data: StoreOrderPage | null; error: string | null }> {
  return apiGet<StoreOrderPage>(
    `/site/businesses/${encodeURIComponent(businessId)}/orders${orderQuery(filters)}`,
  );
}

export async function fetchStoreOrderSummary(
  businessId: string,
): Promise<{ data: StoreOrderSummary | null; error: string | null }> {
  return apiGet<StoreOrderSummary>(
    `/site/businesses/${encodeURIComponent(businessId)}/orders/summary`,
  );
}

export async function updateStoreOrderStatus(
  businessId: string,
  orderId: string,
  status: string,
): Promise<{ data: StoreOrder | null; error: string | null }> {
  return apiPatch<StoreOrder>(
    `/site/businesses/${encodeURIComponent(businessId)}/orders/${encodeURIComponent(orderId)}/status`,
    { status },
  );
}

export async function refundStoreOrder(
  businessId: string,
  orderId: string,
): Promise<{ data: StoreOrder | null; error: string | null }> {
  return apiPost<StoreOrder>({
    path: `/site/businesses/${encodeURIComponent(businessId)}/orders/${encodeURIComponent(orderId)}/refund`,
    body: {},
  });
}

/**
 * V1-33 / trial-N recheck G6PUB-RC1-2: records the cash a customer paid for an
 * unpaid CASH or MANUAL storefront order (its invoice, payment and posting).
 * Revenue write, a member; the server decides the amount and the recorder, so
 * the body carries nothing.
 */
export async function completeStoreOrderOffline(
  businessId: string,
  orderId: string,
): Promise<{ data: StoreOrder | null; error: string | null }> {
  return apiPost<StoreOrder>({
    path: `/site/businesses/${encodeURIComponent(businessId)}/orders/${encodeURIComponent(orderId)}/complete-offline`,
    body: {},
  });
}

// ── Promo codes ─────────────────────────────────────────────────────────────

export type PromoCodeType = "PERCENT" | "FIXED" | "FREE_SHIPPING";

export interface PromoCode {
  id: string;
  code: string;
  type: PromoCodeType;
  value: number;
  minOrderValue?: number | null;
  maxUses?: number | null;
  currentUses: number;
  validFrom?: string | null;
  validTo?: string | null;
  active: boolean;
  createdAt: string;
}

export interface PromoCodeInput {
  code: string;
  type: PromoCodeType;
  value: number;
  minOrderValue?: number;
  maxUses?: number;
  validFrom?: string;
  validTo?: string;
  active?: boolean;
}

export async function fetchPromoCodes(
  businessId: string,
): Promise<{ data: PromoCode[] | null; error: string | null }> {
  return apiGet<PromoCode[]>(`/site/businesses/${encodeURIComponent(businessId)}/promo-codes`);
}

export async function createPromoCode(
  businessId: string,
  input: PromoCodeInput,
): Promise<{ data: PromoCode | null; error: string | null }> {
  return apiPost<PromoCode>({
    path: `/site/businesses/${encodeURIComponent(businessId)}/promo-codes`,
    body: input,
  });
}

export async function updatePromoCode(
  businessId: string,
  promoId: string,
  input: Partial<PromoCodeInput>,
): Promise<{ data: PromoCode | null; error: string | null }> {
  return apiPatch<PromoCode>(
    `/site/businesses/${encodeURIComponent(businessId)}/promo-codes/${encodeURIComponent(promoId)}`,
    input,
  );
}

/** The server exposes delete as POST .../delete, not DELETE (site.controller.ts:337). */
export async function deletePromoCode(
  businessId: string,
  promoId: string,
): Promise<{ data: unknown | null; error: string | null }> {
  return apiPost<unknown>({
    path: `/site/businesses/${encodeURIComponent(businessId)}/promo-codes/${encodeURIComponent(promoId)}/delete`,
    body: {},
  });
}

// ── Margins ─────────────────────────────────────────────────────────────────

export interface ProductMargin {
  productId: string;
  productName: string;
  sellingPrice: number;
  landedCost: number;
  grossProfit: number;
  grossMarginPct: number;
  marginBand: "healthy" | "moderate" | "low" | "negative";
  currency: string;
}

export interface MarginSummary {
  businessId: string;
  totalProducts: number;
  productsWithCostData: number;
  marginDistribution: Record<string, number>;
  avgGrossMarginPct: number;
  products: ProductMargin[];
}

export async function fetchMarginAnalysis(
  businessId: string,
): Promise<{ data: MarginSummary | null; error: string | null }> {
  return apiGet<MarginSummary>(
    `/commerce/businesses/${encodeURIComponent(businessId)}/insights/margins`,
  );
}
