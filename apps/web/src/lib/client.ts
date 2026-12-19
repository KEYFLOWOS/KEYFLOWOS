/**
 * Unified web API client barrel facade (DM-09A bounded-context split).
 *
 * All tenant-scoped transports live in `./client/transport.ts` and domain
 * API modules live under `./client/*.ts`. The four helpers pinned directly
 * below (`recordInvoicePayment`, `getQuote`, `runSimulation`, `scoreSEO`)
 * remain on this entry module for static route/idempotency parity checks.
 */
import { apiPost, type ApiResult, apiGetSimple } from "./client/transport";
import type { PaymentRecord, Invoice } from "./client/core-schemas";
import type { Quote } from "./client/quotes-identity-services";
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
  getPayLinkStatus,
  getPayLinkGateways,
  createPayLinkCheckout,
  capturePayLinkPaypalOrder,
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
  bootstrapIdentity,
  identitySignup,
  identityLogin,
  identityResendVerification,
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
export async function runSimulation(businessId: string, scenario: string, variables?: Record<string, unknown>): Promise<ApiResult<SimulationResult>> {
  return apiPost<SimulationResult>({ path: `/ai/businesses/${encodeURIComponent(businessId)}/ai/simulate`, body: { scenario, variables } });
}
export async function scoreSEO(businessId: string, data: { title?: string; description?: string; content?: string; url?: string }): Promise<ApiResult<SeoScore>> {
  return apiPost<SeoScore>({ path: `/ai/businesses/${encodeURIComponent(businessId)}/ai/seo-score`, body: data });
}
