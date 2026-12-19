import { API_BASE, getAuthHeaders, emitUnauthorizedEvent } from "../api";
import { setStoredBusinessId } from "../workspace";
import { z } from "zod";
import type { Contact, Invoice } from "./core-schemas";
import { selectedBusinessId, apiGetSimple, apiPost, apiPatch, apiDelete, fetchWithAuthRetry, apiGet } from "./transport";
import { createIdempotencyInit } from "./crm-custom-fields-bookings";

// ========== QUOTES ==========

export type QuoteItem = {
  id: string;
  description: string;
  quantity: number;
  unitPrice: number;
  total: number;
  productId?: string | null;
};

export type Quote = {
  id: string;
  quoteNumber: string;
  status: "DRAFT" | "SENT" | "ACCEPTED" | "REJECTED";
  subtotal?: number;
  taxRate?: number | null;
  taxAmount?: number | null;
  discountType?: "PERCENT" | "FIXED" | null;
  discountValue?: number | null;
  discountAmount?: number | null;
  total: number;
  currency: string;
  notes?: string | null;
  issueDate: string;
  expiryDate?: string | null;
  businessId: string;
  contactId: string;
  contact?: Contact | null;
  items: QuoteItem[];
  invoiceId?: string | null;
  invoice?: Invoice | null;
  createdAt: string;
  // R2 lifecycle fields.
  // V1-52 review (SEC-V52-1): the operator quote reads (list, stale, detail)
  // no longer serve the token; the customer link comes from
  // createQuotePublicLink. Only the signed-token and write responses carry it.
  viewToken?: string | null;
  sentAt?: string | null;
  viewedAt?: string | null;
  acceptedAt?: string | null;
  rejectedAt?: string | null;
  // Server-decorated flags.
  isStale?: boolean;
  isExpired?: boolean;
  lifecycleStep?: "DRAFT" | "SENT" | "VIEWED" | "ACCEPTED" | "REJECTED" | "INVOICED" | "PAID";
  // V1-QUOTE-CHAIN-finish (SEC-5): served by the signed-token view only; the
  // version of the terms shown, which the customer's accept sends back.
  termsVersion?: string;
};

export async function listQuotes(businessId?: string) {
  const bId = businessId ?? selectedBusinessId();
  const res = await apiGetSimple<{ data: Quote[]; total: number; page: number; pageSize: number; totalPages: number }>(`/commerce/businesses/${encodeURIComponent(bId)}/quotes`);
  return { data: res.data?.data ?? [], error: res.error };
}

export async function createQuote(input: {
  businessId?: string;
  contactId: string;
  items: { description: string; quantity: number; unitPrice: number; productId?: string }[];
  currency?: string;
  expiryDate?: string;
  taxRate?: number;
  discountType?: "PERCENT" | "FIXED";
  discountValue?: number;
  notes?: string;
  /** V1-45: one key per form open, reused on retry (createIdempotencyInit). */
  idempotencyKey?: string;
}) {
  const businessId = input.businessId ?? selectedBusinessId();
  return apiPost<Quote>({
    path: `/commerce/businesses/${encodeURIComponent(businessId)}/quotes`,
    body: {
      contactId: input.contactId,
      items: input.items,
      currency: input.currency ?? "TTD",
      expiryDate: input.expiryDate,
      taxRate: input.taxRate,
      discountType: input.discountType,
      discountValue: input.discountValue,
      notes: input.notes,
    },
    init: createIdempotencyInit(input.idempotencyKey),
  });
}

export async function updateQuote(input: {
  businessId?: string;
  quoteId: string;
  contactId?: string;
  items?: { description: string; quantity: number; unitPrice: number; productId?: string }[];
  currency?: string;
  expiryDate?: string | null;
  taxRate?: number;
  discountType?: "PERCENT" | "FIXED";
  discountValue?: number;
  notes?: string;
}) {
  const businessId = input.businessId ?? selectedBusinessId();
  return apiPatch<Quote>(
    `/commerce/businesses/${encodeURIComponent(businessId)}/quotes/${encodeURIComponent(input.quoteId)}`,
    {
      contactId: input.contactId,
      items: input.items,
      currency: input.currency,
      expiryDate: input.expiryDate,
      taxRate: input.taxRate,
      discountType: input.discountType,
      discountValue: input.discountValue,
      notes: input.notes,
    }
  );
}

export async function updateQuoteStatus(
  quoteId: string,
  status: "DRAFT" | "SENT" | "ACCEPTED" | "REJECTED",
  businessId?: string,
) {
  // The verb was already right here; the empty body was not. BusinessGuard
  // reads businessId from params/body/query and this route has no :businessId
  // param, so every call 403'd.
  return apiPatch<Quote>(
    `/commerce/quotes/${encodeURIComponent(quoteId)}/status/${status.toLowerCase()}`,
    { businessId: businessId ?? selectedBusinessId() },
  );
}

export async function deleteQuote(businessId: string, quoteId: string) {
  return apiDelete(`/commerce/businesses/${encodeURIComponent(businessId)}/quotes/${encodeURIComponent(quoteId)}`);
}

export async function bulkUpdateInvoices(businessId: string, ids: string[], action: "send" | "void" | "delete") {
  return apiPatch<{ updated: number; action: string }>(
    `/commerce/businesses/${encodeURIComponent(businessId)}/invoices/bulk`,
    { ids, action },
  );
}

export async function bulkUpdateQuotes(businessId: string, ids: string[], action: "send" | "reject" | "delete") {
  return apiPatch<{ updated: number; action: string }>(
    `/commerce/businesses/${encodeURIComponent(businessId)}/quotes/bulk`,
    { ids, action },
  );
}

export async function convertQuoteToInvoice(input: {
  businessId?: string;
  quoteId: string;
  taxRate?: number;
  discountType?: "PERCENT" | "FIXED";
  discountValue?: number;
  notes?: string;
  dueDate?: string;
}) {
  const businessId = input.businessId ?? selectedBusinessId();
  return apiPost<Invoice>({
    path: `/commerce/businesses/${encodeURIComponent(businessId)}/quotes/${encodeURIComponent(input.quoteId)}/convert`,
    body: {
      taxRate: input.taxRate,
      discountType: input.discountType,
      discountValue: input.discountValue,
      notes: input.notes,
      dueDate: input.dueDate,
    },
  });
}

export async function getGmailAuthUrl(businessId?: string) {
  const biz = businessId ?? selectedBusinessId();
  return apiGetSimple<{ url: string }>(`/commerce/businesses/${encodeURIComponent(biz)}/gmail/auth-url`);
}

export async function getGmailStatus(businessId?: string) {
  const biz = businessId ?? selectedBusinessId();
  return apiGetSimple<{ connected: boolean; email: string | null }>(`/commerce/businesses/${encodeURIComponent(biz)}/gmail/status`);
}

export async function disconnectGmail(businessId?: string) {
  const biz = businessId ?? selectedBusinessId();
  return apiDelete(`/commerce/businesses/${encodeURIComponent(biz)}/gmail`);
}

export async function sendQuoteEmail(input: {
  businessId?: string;
  quoteId: string;
  recipientEmail: string;
  message?: string;
}) {
  const businessId = input.businessId ?? selectedBusinessId();
  return apiPost<{ success: boolean }>({
    path: `/commerce/businesses/${encodeURIComponent(businessId)}/quotes/${encodeURIComponent(input.quoteId)}/send-email`,
    body: {
      recipientEmail: input.recipientEmail,
      message: input.message,
    },
  });
}

/**
 * V1-52-QUOTE-PUBLIC-LINK: the quote's customer link (`url` opens the
 * /quote/<token> page), for copying or sharing without an email provider.
 * Tenant-bound and revenue:write. The server answers 409 for a DRAFT (send it
 * first), 400 for an expired or converted quote and 403 to a member without
 * revenue write access; `error` carries its message and `status` the code.
 */
export async function createQuotePublicLink(businessId: string, quoteId: string) {
  return apiPost<{ token: string; url: string }>({
    path: `/commerce/businesses/${encodeURIComponent(businessId)}/quotes/${encodeURIComponent(quoteId)}/public-link`,
    body: {},
  });
}

// R2: stale-quote candidates for the Action Queue.
export async function fetchStaleQuotes(businessId?: string, days?: number) {
  const bId = businessId ?? selectedBusinessId();
  const qs = days ? `?days=${days}` : "";
  return apiGetSimple<Quote[]>(`/commerce/businesses/${encodeURIComponent(bId)}/quotes/stale${qs}`);
}

// R3: one-click "Send reminder" used by the Action Queue stale-quote
// card. Stamps `lastFollowUpAt` server-side and resolves any matching
// pending approval items.
export async function sendStaleQuoteFollowUp(input: { quoteId: string; businessId?: string }) {
  const businessId = input.businessId ?? selectedBusinessId();
  return apiPost<{ success: boolean; resolvedApprovals: number }>({
    path: `/commerce/businesses/${encodeURIComponent(businessId)}/quotes/${encodeURIComponent(input.quoteId)}/follow-up`,
    body: {},
  });
}

// R2: public quote-view (signed-token authenticated; no auth header sent).
export async function fetchPublicQuote(token: string) {
  return apiGetSimple<Quote>(`/commerce/public/quotes/${encodeURIComponent(token)}`);
}

/**
 * V1-QUOTE-CHAIN-finish (review SEC-5): the accept names the `termsVersion`
 * the public view served, so the customer accepts the terms they saw. The
 * server answers 400 quote_terms_version_required without one and 409
 * quote_terms_changed (under `rawError.code`) when the quote was edited after
 * it was loaded: reload it and let the customer review the new terms.
 */
export async function acceptPublicQuote(token: string, termsVersion: string | null | undefined) {
  return apiPost<Quote>({
    path: `/commerce/public/quotes/${encodeURIComponent(token)}/accept`,
    body: { termsVersion },
  });
}

export async function rejectPublicQuote(token: string, reason?: string) {
  return apiPost<Quote>({
    path: `/commerce/public/quotes/${encodeURIComponent(token)}/reject`,
    body: { reason },
  });
}

export type BootstrapIdentityResponse = {
  user: { id: string; email: string; name?: string | null; firstName?: string | null; lastName?: string | null; phone?: string | null; avatarUrl?: string | null; role: string };
  business: { id: string; name: string; onboardingComplete?: boolean };
  isNewBusiness?: boolean;
};

export type BootstrapIdentityErrorCode =
  | "account_email_conflict"
  /** 403 OWNER_MEMBERSHIP_REQUIRED: recorded as an owner, a member nowhere (D-104); an administrator restores access. */
  | "owner_membership_required";

export type BootstrapIdentityResult = {
  data: BootstrapIdentityResponse | null;
  error: string | null;
  errorCode?: BootstrapIdentityErrorCode | null;
  status?: number;
};

/**
 * Bootstraps the local User + Business + Membership for the freshly-authed
 * Supabase user. Uses a direct fetch (rather than the shared `apiPost`)
 * because the OAuth callback page needs to switch on the structured error
 * body — specifically the 409 `account_email_conflict` path added in task
 * #309 — to render a friendly "this email already exists" screen instead
 * of a generic error string.
 */
export async function bootstrapIdentity(input: {
  username?: string;
  email?: string;
  name?: string;
  firstName?: string;
  lastName?: string;
  phone?: string;
  avatarUrl?: string;
  company?: string;
  referralCode?: string;
  identities?: unknown[];
}): Promise<BootstrapIdentityResult> {
  try {
    const res = await fetchWithAuthRetry(`${API_BASE}/identity/bootstrap`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...getAuthHeaders(),
      },
      body: JSON.stringify(input),
    });
    const json: unknown = await res.json().catch(() => null);
    if (res.ok && json && typeof json === "object") {
      const data = json as BootstrapIdentityResponse;
      if (data.business?.id) {
        setStoredBusinessId(data.business.id);
      }
      return {
        data,
        error: null,
        errorCode: null,
        status: res.status,
      };
    }
    if (!res.ok) {
      const parsed = (typeof json === "object" && json !== null ? (json as Record<string, unknown>) : null);
      const nestedMessage = parsed && typeof parsed.message === "object" && parsed.message !== null
        ? (parsed.message as Record<string, unknown>)
        : null;
      const code =
        (nestedMessage && typeof nestedMessage.code === "string" ? (nestedMessage.code as string) : null) ??
        (parsed && typeof parsed.code === "string" ? (parsed.code as string) : null);
      const message =
        (nestedMessage && typeof nestedMessage.message === "string" ? (nestedMessage.message as string) : null) ??
        (parsed && typeof parsed.message === "string" ? (parsed.message as string) : null) ??
        res.statusText ??
        "Request failed";
      if (res.status === 401) emitUnauthorizedEvent("/identity/bootstrap");
      return {
        data: null,
        error: message,
        errorCode:
          code === "account_email_conflict"
            ? "account_email_conflict"
            : code === "OWNER_MEMBERSHIP_REQUIRED"
              ? "owner_membership_required"
              : null,
        status: res.status,
      };
    }
    return { data: null, error: "Unexpected response", status: res.status };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Network error";
    return { data: null, error: message };
  }
}

export type SignupResponse =
  | {
      status: "authenticated";
      userId: string;
      email: string;
      accessToken: string;
      refreshToken: string;
      verificationRequired: false;
    }
  | {
      status: "verification_sent";
      userId: string;
      email: string;
      verificationRequired: true;
    };

export type SignupErrorCode =
  | "email_taken"
  | "weak_password"
  | "invalid_email"
  | "email_send_failed"
  | "server_misconfigured"
  | "signup_failed"
  | "signin_failed"
  | "signin_unavailable";

export type SignupRawError = {
  code?: SignupErrorCode | string;
  message?: string;
  statusCode?: number;
};

export async function identitySignup(input: {
  email: string;
  password: string;
  firstName?: string;
  lastName?: string;
  username?: string;
  company?: string;
  phone?: string;
  referralCode?: string;
}) {
  return apiPost<SignupResponse>({
    path: `/identity/signup`,
    body: input,
  });
}

/**
 * Server-driven sign-in. Sends credentials to `POST /identity/login` so
 * the backend can rate-limit, audit, and proxy to Supabase. The legacy
 * direct-to-Supabase fetch in `auth/login/page.tsx` is no longer used —
 * this path is the single source of truth for password sign-in.
 *
 * Returns `{ status: 'authenticated', accessToken, refreshToken, email }`
 * on success. On failure surfaces a `{ code, message }` BadRequest body
 * via the standard `ApiResponse.error` channel; recognised codes include
 * `invalid_credentials`, `email_not_confirmed`, `rate_limited`.
 */
export type IdentityLoginError = { code: string | null; message: string };

export type IdentityLoginResult = {
  data:
    | { status: "authenticated"; email: string; accessToken: string; refreshToken: string }
    | null;
  error: IdentityLoginError | null;
};

// Intentionally bypasses the shared `apiPost` helper: the login page
// needs the backend's structured `{ code, message }` error body so it
// can switch on the stable code (invalid_credentials, rate_limited,
// email_not_confirmed, …). The shared helper coerces errors to a
// flat string, which would force fragile substring matching.
export async function identityLogin(input: {
  email: string;
  password: string;
}): Promise<IdentityLoginResult> {
  try {
    const res = await fetch(`${API_BASE}/identity/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
    const json: unknown = await res.json().catch(() => null);
    if (!res.ok) {
      const obj = (typeof json === "object" && json !== null ? (json as Record<string, unknown>) : null);
      return {
        data: null,
        error: {
          code: obj && typeof obj.code === "string" ? obj.code : null,
          message:
            obj && typeof obj.message === "string"
              ? obj.message
              : res.statusText || "Sign-in failed",
        },
      };
    }
    return { data: json as IdentityLoginResult["data"], error: null };
  } catch (err: unknown) {
    return {
      data: null,
      error: { code: null, message: err instanceof Error ? err.message : "Network error" },
    };
  }
}

export async function identityResendVerification(email: string) {
  return apiPost<{
    status: "ok";
    verificationRequired: boolean;
    cooldownRemainingMs?: number;
  }>({
    path: `/identity/resend-verification`,
    body: { email },
  });
}

export async function fetchMe() {
  return apiGetSimple<{ id: string; email: string; name?: string | null; firstName?: string | null; lastName?: string | null; phone?: string | null; avatarUrl?: string | null; role: string }>(`/identity/me`);
}

export type Business = {
  id: string;
  name: string;
  slug?: string | null;
  timezone?: string;
  currency?: string;
  logoUrl?: string | null;
  address?: string | null;
  phone?: string | null;
  email?: string | null;
  website?: string | null;
  complianceStatus?: string | null;
  complianceData?: Record<string, boolean> | null;
  lastHealthCheck?: string | null;
  onboardingComplete?: boolean;
  primaryColor?: string | null;
  secondaryColor?: string | null;
  tagline?: string | null;
  description?: string | null;
  city?: string | null;
  country?: string | null;
};

export async function getBusinessById(businessId: string) {
  const businessSchema = z.object({
    id: z.string(),
    name: z.string().optional(),
    slug: z.string().nullable().optional(),
    logoUrl: z.string().nullable().optional(),
    tagline: z.string().nullable().optional(),
    description: z.string().nullable().optional(),
    address: z.string().nullable().optional(),
    phone: z.string().nullable().optional(),
    email: z.string().nullable().optional(),
    website: z.string().nullable().optional(),
    primaryColor: z.string().nullable().optional(),
    secondaryColor: z.string().nullable().optional(),
    complianceStatus: z.string().nullable().optional(),
    complianceData: z.record(z.string(), z.boolean()).nullable().optional(),
    lastHealthCheck: z.string().nullable().optional(),
    businessHours: z.record(z.string(), z.object({ open: z.string(), close: z.string(), closed: z.boolean().optional() })).nullable().optional(),
    // SWP-SERVICE-DEPOSIT: the business currency, which Bookings > Setup writes its money in.
    currency: z.string().nullable().optional(),
    // P237 R6: whether the storefront is published (the column store_enabled; the Store screens' Live / Draft). The
    // schema keeps only the keys it names, so without this the key the server sends was dropped from every read.
    storeEnabled: z.boolean().optional(),
  });
  return apiGet(
    `/identity/businesses/${encodeURIComponent(businessId)}`,
    businessSchema,
  );
}

export async function updateBusiness(input: { businessId: string; metaData?: Record<string, unknown>; [key: string]: unknown }) {
  const { businessId, ...data } = input;
  return apiPatch<{ id: string }>(
    `/identity/businesses/${encodeURIComponent(businessId)}`,
    data,
  );
}

export type Service = {
  id: string;
  name: string;
  durationMins?: number;
  duration?: number;
  price: number;
  currency?: string;
  description?: string | null;
  /** SWP-SERVICE-DEPOSIT (BUG-048): the deposit a booking of this service takes (server rule: catalog.service.ts). */
  depositRequired?: boolean;
  depositType?: string | null;
  depositValue?: number | null;
  /** The product this service lists on the store ('Add to store'); null for a bookable service. */
  sourceProductId?: string | null;
  /** CATALOG-GAPS (journey B2): the live staff of the business who perform the service (the owner's list read). */
  staffIds?: string[];
};

export type StaffMember = {
  id: string;
  name: string;
  email?: string | null;
};

export type SocialPost = {
  id: string;
  content: string;
  status: string;
  scheduledAt?: string | null;
  postedAt?: string | null;
  failedAt?: string | null;
  scheduledFor?: string | null;
  publishedAt?: string | null;
  channelIds?: string[];
  mediaUrls?: string[];
  externalUrl?: string | null;
  externalPostId?: string | null;
  lastError?: string | null;
  publishResults?: Record<string, unknown>[] | null;
  createdAt: string;
};

export type RecentExternalPost = {
  platform: string;
  platformPostId: string;
  content?: string;
  externalUrl?: string;
  publishedAt?: string;
};

export type SocialConnection = {
  id: string;
  platform: string;
  platformId?: string | null;
  accountName?: string | null;
  profilePicture?: string | null;
  status: string;
  scopes?: string | null;
  expiresAt?: string | null;
  createdAt: string;
  updatedAt: string;
};

export type Playbook = {
  id: string;
  name: string;
  triggerEvent: string;
  condition?: string | null;
  actions?: unknown;
  enabled: boolean;
  lastRunAt?: string | null;
  runCount?: number;
  createdAt: string;
};

/** One row of the owner's services read (fetchServices; fetchLineServices reads each row with it). */
export const serviceRowSchema = z.object({
  id: z.string(),
  name: z.string(),
  durationMins: z.number().optional(),
  duration: z.number().optional(),
  price: z.number(),
  currency: z.string().optional(),
  description: z.string().nullable().optional(),
  bufferMins: z.number().nullable().optional(),
  leadTimeMins: z.number().nullable().optional(),
  // SWP-SERVICE-DEPOSIT (BUG-048): kept, so the Setup editor shows the stored deposit. depositType stays a
  // string here (the column is free text); the editor reads only PERCENT and FIXED.
  depositRequired: z.boolean().optional(),
  depositType: z.string().nullable().optional(),
  depositValue: z.number().nullable().optional(),
  // CATALOG-1 (BUG-106): kept, so a product's listing service is told from a bookable service.
  sourceProductId: z.string().nullable().optional(),
  // CATALOG-GAPS (journey B2): kept, so Schedule > Services' Edit shows the service's staff after a reload.
  staffIds: z.array(z.string()).optional(),
});

export async function fetchServices(businessId: string = selectedBusinessId()) {
  return apiGet(
    `/bookings/businesses/${encodeURIComponent(businessId)}/services`,
    z.array(serviceRowSchema),
    [],
  );
}
