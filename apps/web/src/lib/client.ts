/**
 * Unified web API client barrel facade (DM-09A bounded-context split).
 *
 * All tenant-scoped transports live in `./client/transport.ts` and domain
 * API modules live under `./client/*.ts`. The four helpers pinned directly
 * below (`recordInvoicePayment`, `getQuote`, `runSimulation`, `scoreSEO`)
 * remain on this entry module for static route/idempotency parity checks.
 */
import { API_BASE, getAuthHeaders, emitUnauthorizedEvent } from "./api";
import { setStoredBusinessId } from "./workspace";
import { namesNoBusiness, noBusinessSelected } from "./api/_defaults";
import { apiPost, type ApiResult, apiGetSimple, fetchWithAuthRetry } from "./client/transport";
import type { PaymentRecord, Invoice } from "./client/core-schemas";
import type { PayLinkStatus, PayLinkGateway, PayLinkCheckoutBody, PayLinkCheckout } from "./client/crm-custom-fields-bookings";
import type { Quote, BootstrapIdentityResult, BootstrapIdentityResponse, SignupResponse, IdentityLoginResult } from "./client/quotes-identity-services";
import type { RecurringGenerationEntry } from "./client/expenses-ai-chat";
import { type ActionExecuteResponse, planAction, type PlannedActionResult, type ActionQueueItem } from "./client/ai-office-copilot";
import type { SimulationResult, SeoScore } from "./client/community-network";

export * from "./api/product-cost";
export * from "./api/approvals";
export * from "./api/structure";
export * from "./api/assets";
export * from "./api/evidence";
export * from "./api/contracts";
export * from "./api/onboarding-concierge";
export {
  bookingWaitlistEntrySchema,
} from "./client/core-schemas";
export type {
  Contact,
  ContactImportJob,
  ContactPlaybook,
  ContactMedia,
  ContactImportOcrResponse,
  ContactEvent,
  ContactNote,
  ContactTask,
  Product,
  Booking,
  BookingWaitlistEntry,
  InvoiceItem,
  PaymentRecord,
  Invoice,
} from "./client/core-schemas";
export {
  fetchContacts,
  fetchContactsPoll,
  fetchContactDetail,
  fetchBookings,
  fetchProducts,
  fetchAllProducts,
  fetchInvoices,
  getInvoice,
  createContact,
  fetchContactEvents,
  CONTACT_EVENTS_PAGE_SIZE,
  fetchContactEventsPage,
  fetchContactNotes,
  fetchContactTasks,
  bestChannelExplainSchema,
  fetchBestChannelExplain,
  fetchContactPlaybook,
  updateContactPlaybook,
  logContactEvent,
  logCommunication,
  addContactNote,
  addContactTask,
  updateContactNote,
  deleteContactNote,
  updateContactTask,
  deleteContactTask,
  toggleFavorite,
  fetchFavorites,
} from "./client/crm-contacts";
export type {
  ContactListResponse,
  ContactDetail,
  AiNextAction,
  FlowHighlights,
  ContactEventsPage,
  ContactEventsPageResult,
  BestChannelExplain,
} from "./client/crm-contacts";
export * from "./client/crm-deals-accounts";
export {
  fetchCustomFieldDefinitions,
  createCustomFieldDefinition,
  updateCustomFieldDefinition,
  archiveCustomFieldDefinition,
  restoreCustomFieldDefinition,
  deleteCustomFieldDefinition,
  fetchContactCustomFieldValues,
  createProduct,
  setOpeningStock,
  updateProduct,
  deleteProduct,
  bulkUpdateProducts,
  createBooking,
  fetchWaitlist,
  addToWaitlist,
  offerWaitlistSlot,
  convertWaitlistEntry,
  cancelWaitlistEntry,
  rescheduleBooking,
  updateBookingNotes,
  updateBookingLocation,
  fetchReminderSettings,
  updateReminderSettings,
  fetchStaffAvailability,
  setStaffAvailability,
  markInvoicePaid,
  recordPaymentFromEvidence,
  confirmPendingInvoicePayment,
  extractPaymentEvidence,
  listInvoicePayments,
  getInvoiceTimeline,
  createInvoicePaymentLink,
  createInvoiceReceiptLink,
  sendInvoiceEmail,
  sendInvoiceReminder,
  resendInvoiceReceipt,
  getPublicInvoiceByToken,
  createInvoice,
  updateInvoiceStatus,
  deleteInvoice,
  updateInvoice,
} from "./client/crm-custom-fields-bookings";
export type {
  CustomFieldDefinition,
  ContactCustomFieldValue,
  InvoiceTimelineEntry,
  PublicInvoicePayload,
  PayLinkStatus,
  PayLinkGateway,
  PayLinkCheckout,
  PayLinkCheckoutBody,
} from "./client/crm-custom-fields-bookings";
export {
  listQuotes,
  createQuote,
  updateQuote,
  updateQuoteStatus,
  deleteQuote,
  bulkUpdateInvoices,
  bulkUpdateQuotes,
  convertQuoteToInvoice,
  getGmailAuthUrl,
  getGmailStatus,
  disconnectGmail,
  sendQuoteEmail,
  createQuotePublicLink,
  fetchStaleQuotes,
  sendStaleQuoteFollowUp,
  fetchPublicQuote,
  acceptPublicQuote,
  rejectPublicQuote,
  fetchMe,
  getBusinessById,
  updateBusiness,
  fetchServices,
} from "./client/quotes-identity-services";
export type {
  QuoteItem,
  Quote,
  BootstrapIdentityResponse,
  BootstrapIdentityErrorCode,
  BootstrapIdentityResult,
  SignupResponse,
  SignupErrorCode,
  SignupRawError,
  IdentityLoginError,
  IdentityLoginResult,
  Business,
  Service,
  StaffMember,
  SocialPost,
  RecentExternalPost,
  SocialConnection,
  Playbook,
} from "./client/quotes-identity-services";
export * from "./client/social-playbooks-schedule";
export * from "./client/cockpit-autopilot-momentum";
export * from "./client/projects-storefront";
export * from "./client/expenses-ai-chat";
export * from "./client/ai-office-copilot";
export * from "./client/ai-memory-strategy-reports";
export * from "./client/marketing-education";
export * from "./client/community-network";
export * from "./client/contact-lists-sequences";
export * from "./client/ai-crm-bookings";
export * from "./client/concierge-channels-content";
export {
  fetchConciergeNudges,
  fetchConciergeTemplatePreview,
  fetchConciergeTemplates,
  fetchConciergeWelcome,
  snoozeConciergeNudge,
} from "./client/concierge-channels-content";
export type {
  AutoConfigureResult,
  ConciergeMessage,
  NudgeItem,
} from "./client/concierge-channels-content";
export * from "./client/command-voice-network";
export * from "./client/payments-conversations-graph";
export * from "./client/calendar-presence";
export {
  fetchRevenueActions,
  fetchRevenueOverview,
  reconcileRevenueActions,
  completeRevenueAction,
  dismissRevenueAction,
  snoozeRevenueAction,
  fetchCommerceRevenueForecast,
  fetchSlowPayers,
  fetchPricingSignals,
  fetchRevenueBriefing,
  regenerateRevenueBriefing,
  delegateRevenueBriefingChase,
  fetchRevenueReport,
  sendAccountantExportEmail,
  fetchFinanceOverview,
  fetchFinanceIntelActions,
  runFinanceIntelScan,
  resolveFinanceIntelAction,
  dismissFinanceIntelAction,
  fetchFinanceInsightStrip,
  fetchFinanceAccounts,
  createFinanceAccount,
  updateFinanceAccount,
  archiveFinanceAccount,
  fetchFinanceCoa,
  createFinanceCoa,
  updateFinanceCoa,
  archiveFinanceCoa,
  fetchJournalEntries,
  createJournalEntry,
  extractReceipt,
  fetchTaxRates,
  createTaxRate,
  updateTaxRate,
  deleteTaxRate,
  fetchFinanceSettings,
  fetchTaxLiabilities,
  recomputeTaxLiabilities,
  fetchTaxLiability,
  fetchTaxContributingInvoices,
  fileTaxLiability,
  payTaxLiability,
  accountantExportUrl,
  downloadAccountantExport,
  updateFinanceSettings,
} from "./client/revenue-finance-cockpit";
export type {
  RevenueActionStatus,
  RevenueActionType,
  RevenueActionRecommendation,
  RevenueAction,
  RevenueOverviewKpis,
  RevenuePulseWeek,
  RevenueOverview,
  RevenueForecastBucket,
  RevenueForecastResponse,
  SlowPayerEntry,
  SlowPayerReport,
  PricingSignal,
  PricingSignalsReport,
  RevenueBriefingChase,
  RevenueBriefing,
  RevenueBriefingSnapshot,
  RevenueReportPreset,
  RevenueBySourceRow,
  RevenueBySourceReport,
  RevenueByContactRow,
  RevenueByContactReport,
  RevenueByProductRow,
  RevenueByProductReport,
  QuoteConversionReport,
  DaysToPayReport,
  AgingBucketsReport,
  CollectedVsExpectedReport,
  RecurringExpectedReport,
  RevenueReportData,
  FinanceOverviewActionItem,
  FinanceOverview,
  FinancialAccountRow,
  ChartOfAccountRow,
  TaxRateRow,
  FinanceSettings,
  FinanceSettingsAccess,
  SendAccountantExportResult,
  FinanceIntelActionItem,
  FinanceInsightStrip,
  JournalEntryRow,
  TaxLiabilityRow,
  TaxContributingInvoice,
  StatementSourcesPayload,
} from "./client/revenue-finance-cockpit";
export * from "./client/bank-reconciliation-ops";
export * from "./client/workforce-automation-studio";

export async function recordInvoicePayment(businessId: string, invoiceId: string, input: {
  amount: number;
  method: string;
  reference?: string;
  notes?: string;
  evidenceUrl?: string;
  evidenceMimeType?: string;
  /**
   * R0-21: one key per payment-form open, reused on retry (RecordPaymentDto,
   * R0-D2). The same key returns the payment already recorded instead of a
   * second one. The server keys on it in preference to the reference, so the
   * forms leave it out when the submit carries a reference
   * (attemptIdempotencyKey in payment-record-modal.tsx).
   */
  idempotencyKey?: string;
}): Promise<ApiResult<{ payment: PaymentRecord; invoice: Invoice; paidAmount: number; remaining: number }>> {
  return apiPost({
    path: `/commerce/businesses/${encodeURIComponent(businessId)}/invoices/${encodeURIComponent(invoiceId)}/payments`,
    body: input,
  });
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
 * R0-PC-01: the operator quote read is the tenant-bound route (AuthGuard +
 * BusinessGuard + ModuleScopeGuard revenue:read). The bare-id route
 * (/commerce/quotes/:id) answers 404 for every id; customers read a shared
 * quote through `fetchPublicQuote(token)`.
 */
export async function getQuote(businessId: string, quoteId: string): Promise<ApiResult<Quote>> {
  return apiGetSimple<Quote>(
    `/commerce/businesses/${encodeURIComponent(businessId)}/quotes/${encodeURIComponent(quoteId)}`,
  );
}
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
      credentials: "include",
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
      credentials: "include",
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
export async function fetchRecurringGenerationHistory(businessId: string, id: string): Promise<ApiResult<RecurringGenerationEntry[]>> {
  return apiGetSimple<RecurringGenerationEntry[]>(`/commerce/businesses/${encodeURIComponent(businessId)}/recurring-invoices/${id}/history`);
}
/**
 * V1-31c (the V1-31b companion): execute one plan step the server holds, by
 * its ids. The body is exactly {planId, planStepId}: the server runs the step's
 * own tool with its stored arguments, so the caller never names a tool or sends
 * arguments.
 */
export async function executePlanStep(
  businessId: string,
  planId: string,
  planStepId: string,
): Promise<ApiResult<ActionExecuteResponse> & { status?: number }> {
  return apiPost<ActionExecuteResponse>({
    path: `/actions/businesses/${encodeURIComponent(businessId)}/execute`,
    body: { planId, planStepId },
  });
}
/**
 * V1-31c: act on a request in words. The plan route plans the request and
 * stores the plan (POST .../plan answers its steps with their ids); each stored
 * step is then executed by id, in order, stopping at the first one that did not
 * complete. Nothing here names a tool or carries tool arguments: the server
 * decides both, and runs only what it stored.
 *
 * A step with no tool (the planner's 'analyze' steps, toolName null) is the
 * planner's own reasoning, not an action: the execute route refuses it 400
 * ("This plan step has no action to execute"), so it is skipped here, as the
 * command entry does (V1-31c review CRR-1).
 */
export async function runPlannedAction(businessId: string, input: string): Promise<PlannedActionResult> {
  const planned = await planAction(businessId, input);
  if (!planned.data) return { outcome: 'failed', results: [], reason: planned.error ?? undefined };
  const plan = planned.data.plan;
  if (planned.data.clarificationNeeded || !plan) return { outcome: 'clarify', results: [] };
  const steps = [...(plan.steps ?? [])]
    .filter((s) => typeof s.id === 'string' && s.id.length > 0 && typeof s.toolName === 'string' && s.toolName.length > 0)
    .sort((a, b) => a.order - b.order);
  if (steps.length === 0) return { outcome: 'failed', planId: plan.id, results: [], reason: 'The plan has no action to execute' };
  const results: ActionExecuteResponse[] = [];
  for (const step of steps) {
    const res = await executePlanStep(businessId, plan.id, step.id);
    if (!res.data) return { outcome: 'failed', planId: plan.id, results, reason: res.error ?? undefined };
    results.push(res.data);
    if (res.data.success) continue;
    if (res.data.requiresApproval || res.data.requiresConfirmation) {
      return { outcome: 'queued', planId: plan.id, results, reason: res.data.reason };
    }
    if (res.data.blocked) return { outcome: 'blocked', planId: plan.id, results, reason: res.data.reason };
    return { outcome: 'failed', planId: plan.id, results, reason: res.data.error ?? res.data.reason };
  }
  return { outcome: 'completed', planId: plan.id, results };
}
/**
 * D-70 (2026-11-03): run an approved queued KEY action step from its queue item. The item carries
 * the stored planId and planStepId the server listed it with; exactly those ids go to the bound
 * execute route (V1-31b), which runs the stored step once. Nothing is planned again and no tool
 * name or argument is sent. An item without both ids is not run.
 *
 * D-72: the answer carries the HTTP status of a refusal, so the queue can tell a 403 (this member
 * may not run the step: the access message is shown and the action removed) from a failure that
 * may succeed when run again.
 */
export async function runApprovedQueueItem(
  businessId: string,
  item: Pick<ActionQueueItem, 'type' | 'planId' | 'planStepId'>,
): Promise<ApiResult<ActionExecuteResponse> & { status?: number }> {
  if (item.type !== 'approved_step' || !item.planId || !item.planStepId) {
    return { data: null, error: 'This queue item is not an approved step with stored ids' };
  }
  return executePlanStep(businessId, item.planId, item.planStepId);
}
/**
 * Enable or disable an autopilot reflex.
 *
 * The endpoint has existed since AgentController was registered; nothing in the
 * product called it, so rules seeded disabled could never be switched on.
 */
export async function updateAgentTrigger(
  businessId: string,
  triggerId: string,
  patch: Partial<{ enabled: boolean; autoExecute: boolean; maxRiskTier: number }>,
) {
  const url = `${API_BASE}/ai/businesses/${encodeURIComponent(businessId)}/agent/triggers/${encodeURIComponent(triggerId)}`;
  // CR-R015d-1: an ApiResult helper answers "No business selected"; fetchWithAuthRetry would throw it.
  if (namesNoBusiness(url)) return noBusinessSelected();
  const res = await fetchWithAuthRetry(
    url,
    {
      method: 'PUT',
      headers: { ...await getAuthHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    },
  );
  const data = await res.json().catch(() => null);
  if (!res.ok) return { data: null, error: data?.message || 'Failed to update reflex' };
  return { data, error: null };
}
export async function runSimulation(businessId: string, scenario: string, variables?: Record<string, unknown>): Promise<ApiResult<SimulationResult>> {
  return apiPost<SimulationResult>({ path: `/ai/businesses/${encodeURIComponent(businessId)}/ai/simulate`, body: { scenario, variables } });
}
export async function scoreSEO(businessId: string, data: { title?: string; description?: string; content?: string; url?: string }): Promise<ApiResult<SeoScore>> {
  return apiPost<SeoScore>({ path: `/ai/businesses/${encodeURIComponent(businessId)}/ai/seo-score`, body: data });
}
