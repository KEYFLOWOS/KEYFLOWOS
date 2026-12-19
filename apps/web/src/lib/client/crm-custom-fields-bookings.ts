import { apiGet, type ApiResult, apiPost, apiPatch, apiDelete, selectedBusinessId, apiGetSimple } from "./transport";
import type { Product, Booking, BookingWaitlistEntry, Invoice, PaymentRecord } from "./core-schemas";

// ---------------------------------------------------------------------------
// Custom Field Definitions
// ---------------------------------------------------------------------------

export interface CustomFieldDefinition {
  id: string;
  businessId: string;
  name: string;
  label: string;
  type: string;
  description: string | null;
  placeholder: string | null;
  options: Record<string, unknown> | null;
  defaultValue: unknown | null;
  required: boolean;
  order: number;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/*
 * The custom-field-definition functions take the business they work in
 * (SEC-R015c-2): the settings page that manages the definitions and the
 * contact screens that read them each name the business they are bound to.
 */
export async function fetchCustomFieldDefinitions(
  businessId: string,
  opts?: { includeArchived?: boolean },
): Promise<ApiResult<CustomFieldDefinition[]>> {
  const qs = opts?.includeArchived ? "?includeArchived=true" : "";
  return apiGet<CustomFieldDefinition[]>(
    `/crm/businesses/${encodeURIComponent(businessId)}/custom-field-definitions${qs}`,
  );
}

export async function createCustomFieldDefinition(
  data: Omit<CustomFieldDefinition, "id" | "businessId" | "createdAt" | "updatedAt" | "archivedAt">,
  businessId: string,
): Promise<ApiResult<CustomFieldDefinition>> {
  return apiPost<CustomFieldDefinition>({
    path: `/crm/businesses/${encodeURIComponent(businessId)}/custom-field-definitions`,
    body: data,
  });
}

export async function updateCustomFieldDefinition(
  definitionId: string,
  data: Partial<Omit<CustomFieldDefinition, "id" | "businessId" | "createdAt" | "updatedAt">>,
  businessId: string,
): Promise<ApiResult<CustomFieldDefinition>> {
  return apiPatch<CustomFieldDefinition>(
    `/crm/businesses/${encodeURIComponent(businessId)}/custom-field-definitions/${encodeURIComponent(definitionId)}`,
    data,
  );
}

export async function archiveCustomFieldDefinition(
  definitionId: string,
  businessId: string,
): Promise<ApiResult<CustomFieldDefinition>> {
  return apiPost<CustomFieldDefinition>({
    path: `/crm/businesses/${encodeURIComponent(businessId)}/custom-field-definitions/${encodeURIComponent(definitionId)}/archive`,
    body: {},
  });
}

export async function restoreCustomFieldDefinition(
  definitionId: string,
  businessId: string,
): Promise<ApiResult<CustomFieldDefinition>> {
  return apiPost<CustomFieldDefinition>({
    path: `/crm/businesses/${encodeURIComponent(businessId)}/custom-field-definitions/${encodeURIComponent(definitionId)}/restore`,
    body: {},
  });
}

export async function deleteCustomFieldDefinition(
  definitionId: string,
  businessId: string,
): Promise<ApiResult<void>> {
  return apiDelete(
    `/crm/businesses/${encodeURIComponent(businessId)}/custom-field-definitions/${encodeURIComponent(definitionId)}`,
  );
}

// ---------------------------------------------------------------------------
// Contact Custom Field Values
// ---------------------------------------------------------------------------

export interface ContactCustomFieldValue {
  id: string;
  contactId: string;
  definitionId: string;
  value: unknown;
  definition: CustomFieldDefinition;
}

export async function fetchContactCustomFieldValues(
  contactId: string,
  businessId: string = selectedBusinessId(),
): Promise<ApiResult<ContactCustomFieldValue[]>> {
  return apiGet<ContactCustomFieldValue[]>(
    `/crm/businesses/${encodeURIComponent(businessId)}/contacts/${encodeURIComponent(contactId)}/custom-field-values`,
  );
}

export async function createProduct(input: {
  businessId?: string;
  name: string;
  price: number;
  currency?: string;
  description?: string;
  category?: string;
  duration?: number | null; // stored in seconds
  imageUrl?: string | null;
  sku?: string | null;
  isActive?: boolean;
  inventoryMode?: string | null;
  outOfStockBehavior?: string | null;
}) {
  const businessId = input.businessId ?? selectedBusinessId();

  const body: Record<string, unknown> = {
    name: input.name,
    price: input.price,
    currency: input.currency ?? "TTD",
    description: input.description,
    category: input.category ?? "SERVICE",
    duration: input.duration,
    isActive: input.isActive ?? true,
  };
  if (input.imageUrl) body.imageUrl = input.imageUrl;
  if (input.sku) body.sku = input.sku;
  // CATALOG-1 (COR-CAT-6): the form's inventory settings were dropped here.
  if (input.inventoryMode) body.inventoryMode = input.inventoryMode;
  if (input.outOfStockBehavior) body.outOfStockBehavior = input.outOfStockBehavior;

  const res = await apiPost<Product>({
    path: `/commerce/businesses/${encodeURIComponent(businessId)}/products`,
    body,
  });

  if (res.data) return res;
  // The status is kept, so a caller can tell a module-scope refusal (403) from any other failure.
  return { data: null, error: res.error ?? "Failed to create product", status: res.status };
}

/**
 * CATALOG-GAPS (FU-L-064, journey B1; owner ruling D-402 (4)): a new Tracked product's opening stock, written through
 * the existing inventory door after the create: POST /marketplace/businesses/:b/inventory { productId, warehouseId,
 * quantity } (a SET with its stock movement, storefront write). The door needs a warehouse: the business's first one,
 * or, for a business with none, one named "Main" made through the existing warehouse door. The product is already
 * stored when this runs, so a refusal here is reported by the caller and the product is kept.
 */
export async function setOpeningStock(
  businessId: string,
  productId: string,
  quantity: number,
): Promise<{ error: string | null }> {
  const base = `/marketplace/businesses/${encodeURIComponent(businessId)}`;
  const listed = await apiGetSimple<Array<{ id?: string }>>(`${base}/warehouses`);
  if (listed.error) return { error: listed.error };
  let warehouseId = Array.isArray(listed.data) ? listed.data.find((w) => typeof w?.id === "string")?.id : undefined;
  if (!warehouseId) {
    const made = await apiPost<{ id?: string }>({ path: `${base}/warehouses`, body: { name: "Main" } });
    if (made.error || typeof made.data?.id !== "string") return { error: made.error ?? "No warehouse to hold the stock" };
    warehouseId = made.data.id;
  }
  const set = await apiPost<unknown>({ path: `${base}/inventory`, body: { productId, warehouseId, quantity } });
  return { error: set.error ?? null };
}

export async function updateProduct(input: {
  businessId?: string;
  productId: string;
  name?: string;
  price?: number;
  currency?: string;
  description?: string | null;
  category?: string;
  duration?: number | null;
  imageUrl?: string | null;
  sku?: string | null;
  isActive?: boolean;
  inventoryMode?: string | null;
  outOfStockBehavior?: string | null;
}) {
  const businessId = input.businessId ?? selectedBusinessId();

  const body: Record<string, unknown> = {};
  if (input.name !== undefined) body.name = input.name;
  if (input.price !== undefined) body.price = input.price;
  if (input.currency !== undefined) body.currency = input.currency;
  if (input.description !== undefined) body.description = input.description;
  if (input.category !== undefined) body.category = input.category;
  if (input.duration !== undefined) body.duration = input.duration;
  if (input.imageUrl !== undefined) body.imageUrl = input.imageUrl;
  if (input.sku !== undefined) body.sku = input.sku;
  if (input.isActive !== undefined) body.isActive = input.isActive;
  if (input.inventoryMode !== undefined) body.inventoryMode = input.inventoryMode;
  if (input.outOfStockBehavior !== undefined) body.outOfStockBehavior = input.outOfStockBehavior;

  return apiPatch<Product>(
    `/commerce/businesses/${encodeURIComponent(businessId)}/products/${encodeURIComponent(input.productId)}`,
    body,
  );
}

export async function deleteProduct(productId: string, businessId: string = selectedBusinessId()) {
  return apiDelete(`/commerce/businesses/${encodeURIComponent(businessId)}/products/${encodeURIComponent(productId)}`);
}

export async function bulkUpdateProducts(businessId: string, ids: string[], action: 'activate' | 'deactivate' | 'delete') {
  return apiPatch<{ updated: number; action: string }>(
    `/commerce/businesses/${encodeURIComponent(businessId)}/products/bulk`,
    { ids, action },
  );
}

export async function createBooking(input: {
  businessId?: string;
  contactId?: string;
  serviceId: string;
  staffId: string;
  startTime: string;
  endTime: string;
  notes?: string;
  location?: string;
  locationPlaceId?: string;
  locationLatLng?: { lat: number; lng: number };
  orgUnitId?: string;
}) {
  const businessId = input.businessId ?? selectedBusinessId();
  const res = await apiPost<Booking>({
    path: `/bookings/businesses/${encodeURIComponent(businessId)}`,
    body: {
      contactId: input.contactId ?? undefined,
      serviceId: input.serviceId,
      staffId: input.staffId,
      startTime: input.startTime,
      endTime: input.endTime,
      notes: input.notes ?? undefined,
      location: input.location ?? undefined,
      locationPlaceId: input.locationPlaceId ?? undefined,
      locationLatLng: input.locationLatLng ?? undefined,
      orgUnitId: input.orgUnitId ?? undefined,
    },
  });

  if (res.data) return res;
  return { data: null, error: res.error ?? "Failed to create booking" };
}

export async function fetchWaitlist(businessId?: string, filters?: { status?: string; serviceId?: string; contactId?: string }) {
  const bId = businessId ?? selectedBusinessId();
  const params = new URLSearchParams();
  if (filters?.status) params.set('status', filters.status);
  if (filters?.serviceId) params.set('serviceId', filters.serviceId);
  if (filters?.contactId) params.set('contactId', filters.contactId);
  const query = params.toString();
  return apiGet<{ items: BookingWaitlistEntry[]; total: number }>(
    `/bookings/businesses/${encodeURIComponent(bId)}/waitlist${query ? `?${query}` : ''}`,
  );
}

export async function addToWaitlist(input: {
  businessId?: string;
  contactId: string;
  serviceId: string;
  preferredStaffId?: string;
  preferredDateFrom?: string;
  preferredDateTo?: string;
  preferredTimeOfDay?: string;
  notes?: string;
}) {
  const bId = input.businessId ?? selectedBusinessId();
  return apiPost<BookingWaitlistEntry>({
    path: `/bookings/businesses/${encodeURIComponent(bId)}/waitlist`,
    body: {
      contactId: input.contactId,
      serviceId: input.serviceId,
      preferredStaffId: input.preferredStaffId ?? undefined,
      preferredDateFrom: input.preferredDateFrom ?? undefined,
      preferredDateTo: input.preferredDateTo ?? undefined,
      preferredTimeOfDay: input.preferredTimeOfDay ?? undefined,
      notes: input.notes ?? undefined,
    },
  });
}

export async function offerWaitlistSlot(
  entryId: string,
  input: {
    businessId?: string;
    startTime: string;
    endTime: string;
    serviceId: string;
    staffId?: string;
  },
) {
  const bId = input.businessId ?? selectedBusinessId();
  return apiPost<{ entryId: string; bookingId: string }>({
    path: `/bookings/businesses/${encodeURIComponent(bId)}/waitlist/${encodeURIComponent(entryId)}/offer`,
    body: {
      startTime: input.startTime,
      endTime: input.endTime,
      serviceId: input.serviceId,
      staffId: input.staffId ?? undefined,
    },
  });
}

export async function convertWaitlistEntry(entryId: string, businessId?: string) {
  const bId = businessId ?? selectedBusinessId();
  return apiPost<{ entryId: string; bookingId: string }>({
    path: `/bookings/businesses/${encodeURIComponent(bId)}/waitlist/${encodeURIComponent(entryId)}/convert`,
    body: {},
  });
}

export async function cancelWaitlistEntry(entryId: string, businessId?: string) {
  const bId = businessId ?? selectedBusinessId();
  return apiPost<{ success: boolean }>({
    path: `/bookings/businesses/${encodeURIComponent(bId)}/waitlist/${encodeURIComponent(entryId)}/cancel`,
    body: {},
  });
}

export async function rescheduleBooking(bookingId: string, startTime: string, businessId?: string) {
  const bId = businessId ?? selectedBusinessId();
  return apiPost<Booking>({
    path: `/bookings/businesses/${encodeURIComponent(bId)}/bookings/${encodeURIComponent(bookingId)}/reschedule`,
    body: { startTime },
  });
}

export async function updateBookingNotes(bookingId: string, notes: string, businessId?: string) {
  const bId = businessId ?? selectedBusinessId();
  return apiPost<Booking>({
    path: `/bookings/businesses/${encodeURIComponent(bId)}/bookings/${encodeURIComponent(bookingId)}/notes`,
    body: { notes },
  });
}

export async function updateBookingLocation(
  bookingId: string,
  input: {
    location?: string | null;
    locationPlaceId?: string | null;
    locationLatLng?: { lat: number; lng: number } | null;
  },
  businessId?: string,
) {
  const bId = businessId ?? selectedBusinessId();
  return apiPatch<Booking>(
    `/bookings/businesses/${encodeURIComponent(bId)}/bookings/${encodeURIComponent(bookingId)}`,
    {
      location: input.location ?? null,
      locationPlaceId: input.locationPlaceId ?? null,
      locationLatLng: input.locationLatLng ?? null,
    },
  );
}

export async function fetchReminderSettings(businessId?: string) {
  const bId = businessId ?? selectedBusinessId();
  return apiGet<{ bookingReminderMins: number }>(
    `/bookings/businesses/${encodeURIComponent(bId)}/reminder-settings`
  );
}

export async function updateReminderSettings(bookingReminderMins: number, businessId?: string) {
  const bId = businessId ?? selectedBusinessId();
  return apiPatch<{ bookingReminderMins: number }>(
    `/bookings/businesses/${encodeURIComponent(bId)}/reminder-settings`,
    { bookingReminderMins },
  );
}

export async function fetchStaffAvailability(businessId: string, staffId: string) {
  return apiGet<{ id: string; dayOfWeek: number; startTime: string; endTime: string }[]>(
    `/bookings/businesses/${encodeURIComponent(businessId)}/staff/${encodeURIComponent(staffId)}/availability`
  );
}

export async function setStaffAvailability(businessId: string, staffId: string, slots: { dayOfWeek: number; startTime: string; endTime: string }[]) {
  return apiPost<{ id: string; dayOfWeek: number; startTime: string; endTime: string }[]>({
    path: `/bookings/businesses/${encodeURIComponent(businessId)}/staff/${encodeURIComponent(staffId)}/availability`,
    body: { slots },
  });
}

export async function markInvoicePaid(invoiceId: string, businessId?: string) {
  // PATCH, not POST: the server declares @Patch('invoices/:invoiceId/paid'),
  // so every POST 404'd. And businessId must be in the BODY — BusinessGuard
  // resolves the tenant from params/body/query, this route has no :businessId
  // param, and the old empty body meant even a corrected verb would 403.
  return apiPatch<Invoice>(
    `/commerce/invoices/${encodeURIComponent(invoiceId)}/paid`,
    { businessId: businessId ?? selectedBusinessId() },
  );
}

export async function recordPaymentFromEvidence(businessId: string, invoiceId: string, input: {
  evidenceUrl: string;
  evidenceMimeType: string;
  filename: string;
  source: 'drive' | 'upload';
  driveFileId?: string;
}): Promise<ApiResult<{
  payment: PaymentRecord;
  invoiceStatus: string;
  extracted: {
    amount: number;
    method: string;
    reference?: string;
    notes?: string;
    confidence: number;
  };
  /**
   * V1-41 (D-27): the extracted payment is recorded PENDING (payment.status
   * 'PENDING'); nothing is posted and the balance does not move until a member
   * confirms it (confirmPendingInvoicePayment).
   */
  requiresConfirmation?: boolean;
}>> {
  return apiPost({
    path: `/commerce/businesses/${encodeURIComponent(businessId)}/invoices/${encodeURIComponent(invoiceId)}/payments/from-evidence`,
    body: input,
  });
}

/**
 * V1-41b-PENDING-PAYMENT-CONFIRM-ROUTE (D-27): a member with revenue write
 * access confirms a payment an evidence scan or a Drive intake recorded
 * PENDING (status 'PENDING', provider 'extracted'). The server records the money as the
 * member, in the manual payment route's envelope with the server's figures,
 * and retires the pending row (CONFIRMED). `amount` is the amount the member
 * was shown: a different pending amount is refused (409), as are a row already
 * confirmed and a row that is not an extracted one; 403 without revenue write
 * access. `error` carries the server's message and `status` the code.
 */
export async function confirmPendingInvoicePayment(
  businessId: string,
  invoiceId: string,
  paymentId: string,
  input: { amount?: number } = {},
) {
  return apiPost<{ payment: PaymentRecord; invoice: Invoice; paidAmount: number; remaining: number; confirmedPaymentId: string }>({
    path: `/commerce/businesses/${encodeURIComponent(businessId)}/invoices/${encodeURIComponent(invoiceId)}/payments/${encodeURIComponent(paymentId)}/confirm`,
    body: input,
  });
}

export async function extractPaymentEvidence(businessId: string, input: {
  evidenceUrl: string;
  evidenceMimeType: string;
  filename: string;
  source: 'drive' | 'upload';
  driveFileId?: string;
}): Promise<ApiResult<{
  extracted: {
    amount: number;
    method: string;
    reference?: string;
    notes?: string;
    confidence: number;
    date?: string;
    payer?: string;
  } | null;
  candidates: {
    id: string;
    invoiceNumber: string | null;
    total: number;
    remaining: number;
    currency: string;
    status: string;
    contactName: string;
    dueDate: string | null;
  }[];
  raw: unknown;
}>> {
  return apiPost({
    path: `/commerce/businesses/${encodeURIComponent(businessId)}/payments/extract-evidence`,
    body: input,
  });
}

export async function listInvoicePayments(businessId: string, invoiceId: string): Promise<ApiResult<{ payments: PaymentRecord[]; paidAmount: number; remaining: number; invoiceTotal: number }>> {
  return apiGet(`/commerce/businesses/${encodeURIComponent(businessId)}/invoices/${encodeURIComponent(invoiceId)}/payments`);
}

export interface InvoiceTimelineEntry {
  id: string;
  type: string;
  label: string;
  at: string;
  data?: Record<string, unknown>;
}

export async function getInvoiceTimeline(
  businessId: string,
  invoiceId: string,
): Promise<ApiResult<{ invoiceId: string; entries: InvoiceTimelineEntry[] }>> {
  return apiGet(
    `/commerce/businesses/${encodeURIComponent(businessId)}/invoices/${encodeURIComponent(invoiceId)}/timeline`,
  );
}

export async function createInvoicePaymentLink(
  businessId: string,
  invoiceId: string,
  expiresInDays?: number,
): Promise<ApiResult<{ id: string; token: string; url: string; expiresAt: string | null }>> {
  return apiPost({
    path: `/commerce/businesses/${encodeURIComponent(businessId)}/invoices/${encodeURIComponent(invoiceId)}/payment-link`,
    body: { expiresInDays },
  });
}

/**
 * V1-INVOICE-SHARE-DOORS (FU-L-062; RND-D 3.8, journey E7): the receipt link of a PAID invoice (POST
 * .../receipt-link): the invoice's newest live link, else one made for it. Its /public/invoice/<token> opens the
 * receipt and takes no money. The server refuses any other status (409): a pay link is createInvoicePaymentLink's.
 */
export async function createInvoiceReceiptLink(
  businessId: string,
  invoiceId: string,
): Promise<ApiResult<{ token: string; expiresAt: string | null }>> {
  return apiPost({
    path: `/commerce/businesses/${encodeURIComponent(businessId)}/invoices/${encodeURIComponent(invoiceId)}/receipt-link`,
    body: {},
  });
}

export async function sendInvoiceEmail(
  businessId: string,
  invoiceId: string,
  body: { recipientEmail?: string; message?: string },
): Promise<ApiResult<{ success: boolean; messageId: string; paymentUrl: string }>> {
  return apiPost({
    path: `/commerce/businesses/${encodeURIComponent(businessId)}/invoices/${encodeURIComponent(invoiceId)}/send-email`,
    body,
  });
}

export async function sendInvoiceReminder(
  businessId: string,
  invoiceId: string,
  body: { recipientEmail?: string; message?: string; channel?: "email" | "whatsapp" | "manual" },
): Promise<ApiResult<{ delivered: boolean; channel: string; messageId?: string; paymentUrl: string | null }>> {
  return apiPost({
    path: `/commerce/businesses/${encodeURIComponent(businessId)}/invoices/${encodeURIComponent(invoiceId)}/send-reminder`,
    body,
  });
}

export async function resendInvoiceReceipt(
  businessId: string,
  invoiceId: string,
  body: { recipientEmail?: string } = {},
): Promise<ApiResult<{ success: boolean; messageId: string }>> {
  return apiPost({
    path: `/commerce/businesses/${encodeURIComponent(businessId)}/invoices/${encodeURIComponent(invoiceId)}/resend-receipt`,
    body,
  });
}

export interface PublicInvoicePayload {
  ok: boolean;
  reason?: string;
  token?: string;
  invoice?: {
    id: string;
    invoiceNumber: string;
    status: string;
    total: number;
    currency: string;
    issueDate?: string | null;
    dueDate?: string | null;
    notes?: string | null;
    items?: Array<{ description: string; quantity: number; unitPrice: number; total: number }>;
    contact?: { firstName?: string | null; lastName?: string | null } | null;
    business?: { name: string; logoUrl?: string | null; primaryColor?: string | null; email?: string | null; phone?: string | null; vatNumber?: string | null } | null;
  };
  /**
   * V1-48-PUBLIC-TOKEN-VIEW: what has been paid and what is still owed,
   * computed on the server from the invoice's Payment rows. The page renders
   * these figures as given and never derives them from the line items.
   * Absent from an older server.
   */
  balance?: { amountPaid: number; amountDue: number; paidAt?: string | null } | null;
}

export async function getPublicInvoiceByToken(token: string): Promise<ApiResult<PublicInvoicePayload>> {
  return apiGet(`/commerce/public/invoice-link/${encodeURIComponent(token)}`);
}

// V1-46b-TOKEN-PAY-COMPLETE (M34; D-07: token links only): the customer pay
// page's payment calls, keyed by the pay-link token. Each resolves the invoice
// only through a live link, so a revoked or expired link answers 404 on every
// one; none of them takes or returns the invoice id. They go through
// lib/api.ts (apiGetSimple / apiPost), whose answers carry `rawError`, so the
// page can tell a closed link (404) from any other failure.
function payLinkPaymentsPath(token: string, suffix: string): string {
  return `/payments/public/invoice-link/${encodeURIComponent(token)}/${suffix}`;
}

export interface PayLinkStatus {
  status: string;
  paid: number;
  remaining: number;
  currency: string;
  lastPaymentAt: string | null;
}

export interface PayLinkGateway {
  id: string;
  name: string;
  currencies: string[];
}

export type PayLinkCheckout =
  | { type: "redirect"; redirectUrl: string }
  | { type: "paypal_order"; orderId: string };

export type PayLinkCheckoutBody =
  | { gateway: "stripe"; successUrl: string; cancelUrl: string }
  | { gateway: "wipay"; returnUrl: string }
  | { gateway: "paypal" };

export function getPayLinkStatus(token: string) {
  return apiGetSimple<PayLinkStatus>(payLinkPaymentsPath(token, "status"));
}

export function getPayLinkGateways(token: string) {
  return apiGetSimple<PayLinkGateway[]>(payLinkPaymentsPath(token, "gateways"));
}

export function createPayLinkCheckout(token: string, body: PayLinkCheckoutBody) {
  return apiPost<PayLinkCheckout>({ path: payLinkPaymentsPath(token, "checkout"), body });
}

export function capturePayLinkPaypalOrder(token: string, orderId: string) {
  return apiPost<{ id: string; status: string }>({
    path: payLinkPaymentsPath(token, `paypal/capture/${encodeURIComponent(orderId)}`),
    body: {},
  });
}

/**
 * V1-45-DM-CREATE-IDEMPOTENCY (owner ruling D-15): invoice and quote create
 * carry the caller's key in the `Idempotency-Key` header, never in the body.
 * A form mints one key when it opens and sends it on every submit of that
 * form, so a retried submit is answered with the document the first one
 * created; the same key with a different body is a 409 idempotency_key_reused.
 * No key (or a blank one) sends no header: every call creates, as before.
 *
 * V1-45b-CREATE-IDEMPOTENCY-HTTP: live. The server's CORS allowedHeaders
 * (app-bootstrap.ts) list Idempotency-Key, so the cross-origin preflight
 * (NEXT_PUBLIC_API_BASE_URL) allows it, and the create routes forward it with
 * the acting member (commerce-create-idempotency.integration.test.ts H-01..H-08).
 * Every create form passes one key per open: invoices-panel, invoices/new,
 * quotes-panel, revenue-composer, and usePipelineActions' Duplicate actions.
 */
export function createIdempotencyInit(idempotencyKey: string | undefined): RequestInit | undefined {
  const key = idempotencyKey?.trim();
  return key ? { headers: { "Idempotency-Key": key } } : undefined;
}

export async function createInvoice(input: {
  businessId?: string;
  contactId?: string;
  items: { description: string; quantity: number; unitPrice: number }[];
  currency?: string;
  dueDate?: string;
  taxRate?: number;
  discountType?: "PERCENT" | "FIXED";
  discountValue?: number;
  notes?: string;
  /** V1-45: one key per form open, reused on retry (createIdempotencyInit). */
  idempotencyKey?: string;
}) {
  const businessId = input.businessId ?? selectedBusinessId();
  return apiPost<Invoice>({
    path: `/commerce/businesses/${encodeURIComponent(businessId)}/invoices`,
    body: {
      contactId: input.contactId,
      items: input.items,
      // SWP-INV-LIST (BUG-007): no "TTD" default; a caller that names no currency gets the business currency, which
      // the server applies (V1-37, documentCurrency).
      currency: input.currency,
      dueDate: input.dueDate,
      taxRate: input.taxRate,
      discountType: input.discountType,
      discountValue: input.discountValue,
      notes: input.notes,
    },
    init: createIdempotencyInit(input.idempotencyKey),
  });
}

export async function updateInvoiceStatus(
  invoiceId: string,
  status: "SENT" | "OVERDUE" | "VOID",
  options?: { dueDate?: string; sentAt?: string; businessId?: string },
) {
  // Same two defects as markInvoicePaid: the server route is @Patch, and
  // BusinessGuard needs businessId in the body. `status` is also sent in the
  // body because UpdateInvoiceStatusDto declares it required — the handler
  // reads it from the URL param, but validation runs first and rejected the
  // body without it.
  return apiPatch<Invoice>(
    `/commerce/invoices/${encodeURIComponent(invoiceId)}/status/${status.toLowerCase()}`,
    {
      businessId: options?.businessId ?? selectedBusinessId(),
      status,
      ...(options?.dueDate ? { dueDate: options.dueDate } : {}),
      ...(options?.sentAt ? { sentAt: options.sentAt } : {}),
    },
  );
}

export async function deleteInvoice(businessId: string, invoiceId: string) {
  return apiDelete(`/commerce/businesses/${encodeURIComponent(businessId)}/invoices/${encodeURIComponent(invoiceId)}`);
}

export async function updateInvoice(input: {
  businessId?: string;
  invoiceId: string;
  contactId?: string;
  items?: { description: string; quantity: number; unitPrice: number; productId?: string }[];
  currency?: string;
  dueDate?: string | null;
  taxRate?: number;
  discountType?: "PERCENT" | "FIXED" | null;
  discountValue?: number | null;
  notes?: string | null;
}) {
  const businessId = input.businessId ?? selectedBusinessId();
  return apiPatch<Invoice>(
    `/commerce/businesses/${encodeURIComponent(businessId)}/invoices/${encodeURIComponent(input.invoiceId)}`,
    {
      contactId: input.contactId,
      items: input.items,
      currency: input.currency,
      dueDate: input.dueDate,
      taxRate: input.taxRate,
      discountType: input.discountType,
      discountValue: input.discountValue,
      notes: input.notes,
    }
  );
}
