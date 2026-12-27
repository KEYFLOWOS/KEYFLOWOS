import { API_BASE, getAuthHeaders, emitUnauthorizedEvent } from "../api";
import { apiGetSimple, apiPost, apiPostSimple, apiPatch, apiDelete, fetchWithAuthRetry } from "./transport";

// ============================================================
// R3: Revenue Action Queue
// ============================================================

export type RevenueActionStatus = "PENDING" | "COMPLETED" | "DISMISSED" | "SNOOZED";

export type RevenueActionType =
  | "OVERDUE_INVOICE"
  | "STALE_QUOTE"
  | "ACCEPTED_QUOTE_NO_INVOICE"
  | "PAID_INVOICE_NO_RECEIPT"
  | "RECURRING_FAILURE"
  | "DORMANT_HIGH_VALUE";

export interface RevenueActionRecommendation {
  explanation: string;
  suggestedAction: string;
  draft?: { subject?: string; body?: string };
  source: "ai" | "template";
}

export interface RevenueAction {
  id: string;
  businessId: string;
  contactId: string | null;
  type: RevenueActionType;
  title: string;
  detail: string | null;
  priority: number;
  status: RevenueActionStatus;
  dueAt: string | null;
  snoozedUntil: string | null;
  relatedType: string | null;
  relatedId: string | null;
  amountAtRisk: number | null;
  recommendation: RevenueActionRecommendation | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface RevenueOverviewKpis {
  collectedThisMonth: number;
  outstanding: number;
  outstandingCount: number;
  overdue: number;
  overdueCount: number;
  quotePipeline: number;
  quoteCount: number;
  recurringExpected: number;
  recurringActive: number;
  cashCollectionRate: number;
}

export interface RevenuePulseWeek {
  weekStart: string;
  collected: number;
  billed: number;
  outstanding: number;
}

export interface RevenueOverview {
  kpis: RevenueOverviewKpis;
  pulse: RevenuePulseWeek[];
  top: RevenueAction[];
}

export async function fetchRevenueActions(
  businessId: string,
  opts: { status?: RevenueActionStatus | "ALL"; limit?: number } = {},
) {
  const qs = new URLSearchParams();
  if (opts.status) qs.set("status", opts.status);
  if (opts.limit) qs.set("limit", String(opts.limit));
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return apiGetSimple<{ items: RevenueAction[] }>(
    `/commerce/businesses/${encodeURIComponent(businessId)}/revenue-actions${suffix}`,
  );
}

export async function fetchRevenueOverview(businessId: string) {
  return apiGetSimple<RevenueOverview>(
    `/commerce/businesses/${encodeURIComponent(businessId)}/revenue-actions/overview`,
  );
}

export async function reconcileRevenueActions(businessId: string) {
  return apiPost<{ created: number }>({
    path: `/commerce/businesses/${encodeURIComponent(businessId)}/revenue-actions/reconcile`,
    body: {},
  });
}

export async function completeRevenueAction(
  businessId: string,
  id: string,
  resolution?: string,
) {
  return apiPost<RevenueAction>({
    path: `/commerce/businesses/${encodeURIComponent(businessId)}/revenue-actions/${encodeURIComponent(id)}/complete`,
    body: { resolution: resolution ?? null },
  });
}

export async function dismissRevenueAction(
  businessId: string,
  id: string,
  resolution?: string,
) {
  return apiPost<RevenueAction>({
    path: `/commerce/businesses/${encodeURIComponent(businessId)}/revenue-actions/${encodeURIComponent(id)}/dismiss`,
    body: { resolution: resolution ?? null },
  });
}

export async function snoozeRevenueAction(
  businessId: string,
  id: string,
  hours: number,
) {
  return apiPost<RevenueAction>({
    path: `/commerce/businesses/${encodeURIComponent(businessId)}/revenue-actions/${encodeURIComponent(id)}/snooze`,
    body: { hours },
  });
}

// ---
// REVENUE INTELLIGENCE (R5: forecast / slow payers / pricing signals / AI briefing)
// ---
export interface RevenueForecastBucket {
  date: string;
  expected: number;
  best: number;
  worst: number;
  fromInvoices: number;
  fromQuotes: number;
  fromRecurring: number;
}

export interface RevenueForecastResponse {
  businessId: string;
  currency: string;
  generatedAt: string;
  horizonDays: number;
  totalExpected: number;
  totalBest: number;
  totalWorst: number;
  confidence: 'high' | 'medium' | 'low';
  buckets: RevenueForecastBucket[];
  inputs: {
    openInvoices: number;
    openInvoiceTotal: number;
    acceptedQuotes: number;
    acceptedQuoteTotal: number;
    activeRecurring: number;
    monthlyRecurringEstimate: number;
    avgPaymentDays: number;
    paymentDayStdev: number;
  };
}

export async function fetchCommerceRevenueForecast(businessId: string) {
  return apiGetSimple<RevenueForecastResponse>(
    `/commerce/businesses/${encodeURIComponent(businessId)}/revenue-intelligence/forecast`,
  );
}

export interface SlowPayerEntry {
  contactId: string;
  contactName: string;
  email: string | null;
  avgDaysToPay: number;
  paidInvoiceCount: number;
  outstandingTotal: number;
  threshold: number;
  severity: 'mild' | 'moderate' | 'severe';
}

export interface SlowPayerReport {
  businessId: string;
  generatedAt: string;
  businessMedianDays: number;
  threshold: number;
  totalContactsScanned: number;
  slowPayers: SlowPayerEntry[];
}

export async function fetchSlowPayers(businessId: string) {
  return apiGetSimple<SlowPayerReport>(
    `/commerce/businesses/${encodeURIComponent(businessId)}/revenue-intelligence/slow-payers`,
  );
}

export interface PricingSignal {
  productId: string;
  productName: string;
  signal: 'underpriced' | 'high_margin_promote' | 'underperforming_high_margin';
  grossMarginPct: number;
  unitsSold90d: number;
  revenue90d: number;
  reason: string;
  suggestion: string;
}

export interface PricingSignalsReport {
  businessId: string;
  generatedAt: string;
  thresholds: { highMarginPct: number; lowVolumeUnits: number; highVolumeUnits: number };
  signals: PricingSignal[];
}

export async function fetchPricingSignals(businessId: string) {
  return apiGetSimple<PricingSignalsReport>(
    `/commerce/businesses/${encodeURIComponent(businessId)}/revenue-intelligence/pricing-signals`,
  );
}

export interface RevenueBriefingChase {
  id: string;
  title: string;
  detail: string;
  amountAtRisk?: number | null;
  contactId?: string | null;
  relatedType?: string | null;
  relatedId?: string | null;
}

export interface RevenueBriefing {
  headline: string;
  whatChanged: string[];
  whatsAtRisk: string[];
  whatToChase: RevenueBriefingChase[];
  whatToPlan: string[];
  source: 'ai' | 'fallback';
}

export interface RevenueBriefingSnapshot {
  businessId: string;
  generatedAt: string;
  expiresAt: string;
  briefing: RevenueBriefing;
  forecast: RevenueForecastResponse;
  slowPayers: SlowPayerReport;
  pricingSignals: PricingSignalsReport;
  inputs: {
    overdueCount: number;
    overdueTotal: number;
    pendingQuoteCount: number;
    pendingQuoteTotal: number;
  };
}

export async function fetchRevenueBriefing(businessId: string) {
  return apiGetSimple<RevenueBriefingSnapshot>(
    `/commerce/businesses/${encodeURIComponent(businessId)}/revenue-intelligence/briefing`,
  );
}

export async function regenerateRevenueBriefing(businessId: string) {
  return apiPost<RevenueBriefingSnapshot>({
    path: `/commerce/businesses/${encodeURIComponent(businessId)}/revenue-intelligence/briefing/regenerate`,
    body: {},
  });
}

export async function delegateRevenueBriefingChase(businessId: string, chase: RevenueBriefingChase) {
  return apiPost<{ created: boolean; actionId?: string }>({
    path: `/commerce/businesses/${encodeURIComponent(businessId)}/revenue-intelligence/briefing/delegate-chase`,
    body: { chase },
  });
}

// ---
// REVENUE REPORTS (R4)
// ---
export type RevenueReportPreset =
  | 'by-source'
  | 'by-contact'
  | 'by-product'
  | 'quote-conversion'
  | 'days-to-pay'
  | 'aging-buckets'
  | 'collected-vs-expected'
  | 'recurring-expected';

export interface RevenueBySourceRow {
  source: string;
  channel: 'campaign' | 'referral' | 'staff' | 'channel' | 'unknown';
  revenue: number;
  invoiceCount: number;
}

export interface RevenueBySourceReport {
  rows: RevenueBySourceRow[];
  totalRevenue: number;
  currency: string;
}

export interface RevenueByContactRow {
  contactId: string | null;
  name: string;
  revenue: number;
  invoiceCount: number;
  avgInvoice: number;
  lastPaymentAt: string | null;
}

export interface RevenueByContactReport {
  rows: RevenueByContactRow[];
  totalRevenue: number;
  currency: string;
}

export interface RevenueByProductRow {
  productId: string | null;
  name: string;
  revenue: number;
  unitsSold: number;
  invoiceCount: number;
  category: 'product' | 'service' | 'unmapped';
}

export interface RevenueByProductReport {
  rows: RevenueByProductRow[];
  totalRevenue: number;
  currency: string;
}

export interface QuoteConversionReport {
  totals: {
    quotesCreated: number;
    quotesSent: number;
    quotesAccepted: number;
    quotesInvoiced: number;
    quotesPaid: number;
  };
  rates: { sentToAccepted: number; acceptedToInvoiced: number; invoicedToPaid: number; overall: number };
  funnel: Array<{ stage: string; count: number; pct: number }>;
  currency: string;
}

export interface DaysToPayReport {
  overallAvgDays: number;
  paidCount: number;
  perContact: Array<{ contactId: string; name: string; avgDays: number; count: number }>;
  perSegment: Array<{ segment: string; avgDays: number; count: number }>;
}

export interface AgingBucketsReport {
  buckets: Array<{ label: string; min: number; max: number | null; total: number; count: number }>;
  totalOutstanding: number;
  totalCount: number;
  currency: string;
}

export interface CollectedVsExpectedReport {
  current: { collected: number; expected: number; pctCollected: number; period: { start: string; end: string } };
  previous: { collected: number; expected: number; pctCollected: number; period: { start: string; end: string } };
  changePct: number;
  currency: string;
}

export interface RecurringExpectedReport {
  windows: Array<{ label: '30d' | '60d' | '90d'; expected: number; runs: number }>;
  rows: Array<{ id: string; name: string; contactName: string; total: number; frequency: string; nextRunDate: string; runsInWindow: number }>;
  currency: string;
}

export type RevenueReportData =
  | RevenueBySourceReport
  | RevenueByContactReport
  | RevenueByProductReport
  | QuoteConversionReport
  | DaysToPayReport
  | AgingBucketsReport
  | CollectedVsExpectedReport
  | RecurringExpectedReport;

export async function fetchRevenueReport<T extends RevenueReportData = RevenueReportData>(
  businessId: string,
  preset: RevenueReportPreset,
  startDate?: string,
  endDate?: string,
) {
  const qs = new URLSearchParams();
  if (startDate) qs.set('startDate', startDate);
  if (endDate) qs.set('endDate', endDate);
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return apiGetSimple<T>(
    `/commerce/businesses/${encodeURIComponent(businessId)}/revenue-reports/${encodeURIComponent(preset)}${suffix}`,
  );
}

// ============================================================================
// FIN5 — Finance cockpit (Overview, Accounts CRUD, Chart of Accounts CRUD,
// Tax Rates, Settings). Surface lives at /app/finance.
// ============================================================================

export interface FinanceOverviewActionItem {
  id: string;
  title: string;
  detail: string | null;
  amountAtRisk: number | null;
  status: string;
  type: string;
  createdAt: string;
}

export interface FinanceOverview {
  cashBalance: number;
  cashAccountCount: number;
  revenueThisMonth: number;
  expensesThisMonth: number;
  netProfitThisMonth: number;
  outstandingInvoices: number;
  outstandingInvoiceCount: number;
  overdueInvoices: number;
  overdueInvoiceCount: number;
  billsDue: number;
  billsDueCount: number;
  taxReserved: number;
  cashRunwayMonths: number | null;
  pendingActionCount: number;
  actions: FinanceOverviewActionItem[];
  currency: string;
}

export interface FinancialAccountRow {
  id: string;
  businessId: string;
  chartOfAccountId: string;
  name: string;
  type: string;
  subtype: string | null;
  currency: string;
  openingBalance: string | number;
  currentBalance: string | number;
  institution: string | null;
  accountLast4: string | null;
  isDefault: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  /**
   * Holds only layout and delivery config — `importProfile` (how this bank's
   * CSV columns are arranged) and `statementSources` (where its statements
   * arrive from). No credentials live here; the OAuth tokens for Drive and
   * Gmail stay on their own connection records.
   */
  metadata?: {
    importProfile?: Record<string, unknown>;
    statementSources?: StatementSourcesPayload;
  } | null;
}

export interface ChartOfAccountRow {
  id: string;
  businessId: string;
  code: string | null;
  name: string;
  type: string;
  subtype: string | null;
  systemKey: string | null;
  parentId: string | null;
  isSystem: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface TaxRateRow {
  id: string;
  businessId: string;
  name: string;
  rate: string | number;
  type: string | null;
  isDefault: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface FinanceSettings extends Partial<FinanceSettingsAccess> {
  accountingBasis: 'CASH' | 'ACCRUAL';
  fiscalYearStartMonth: number;
  defaultTaxRate: number;
  defaultCashAccountId: string | null;
  defaultArAccountId: string | null;
  defaultApAccountId: string | null;
  defaultTaxAccountId: string | null;
  currency: string;
  accountantEmail: string | null;
}

/**
 * FU-FINANCE-SETTINGS-PATCH (owner ruling D-205): what the signed-in member may change, as GET and PATCH
 * /finance/businesses/:id/settings answer it beside the settings (each the check the server's write runs). Absent from
 * an older server's answer, which a screen reads as "not known" and offers the field as before; the server stays the
 * enforcer.
 *   mayChangeAccountantEmail  settings admin and revenue read (also the accountant box's "Remember")
 *   mayChangeBooksSettings    revenue write: the accounting basis, fiscal year and default accounts
 *   mayChangeTaxRate          the business owner (D-11)
 */
export interface FinanceSettingsAccess {
  mayChangeAccountantEmail: boolean;
  mayChangeBooksSettings: boolean;
  mayChangeTaxRate: boolean;
}

export interface SendAccountantExportResult {
  to: string;
  filename: string;
  bytes: number;
  messageId: string;
  generatedAt: string;
  savedAsDefault: boolean;
}

export async function sendAccountantExportEmail(
  businessId: string,
  body: {
    start: string;
    end: string;
    basis?: 'CASH' | 'ACCRUAL';
    to?: string | null;
    message?: string | null;
    saveRecipient?: boolean;
  },
) {
  return apiPost<SendAccountantExportResult>({
    path: `${finBase(businessId)}/accountant-export/email`,
    body: {
      periodStart: body.start,
      periodEnd: body.end,
      basis: body.basis,
      to: body.to ?? null,
      message: body.message ?? null,
      saveRecipient: Boolean(body.saveRecipient),
    },
  });
}

export const finBase = (businessId: string) => `/finance/businesses/${encodeURIComponent(businessId)}`;

export async function fetchFinanceOverview(businessId: string) {
  return apiGetSimple<FinanceOverview>(`${finBase(businessId)}/overview`);
}

// FIN8 — Finance intelligence (action queue + insight strip).
export interface FinanceIntelActionItem {
  id: string;
  kind: string;
  severity: 'CRITICAL' | 'WARNING' | 'INFO' | string;
  title: string;
  body: string;
  entityType: string;
  entityId: string;
  recommendedAction: string | null;
  amount: number | null;
  evidence: unknown;
  status: string;
  detectedAt: string;
  resolvedAt: string | null;
}

export interface FinanceInsightStrip {
  headline: string;
  body: string;
  source: 'ai' | 'deterministic';
  generatedAt: string;
  cacheKey: string;
}

export async function fetchFinanceIntelActions(
  businessId: string,
  opts: { status?: string; kind?: string } = {},
) {
  const qs = new URLSearchParams();
  if (opts.status) qs.set('status', opts.status);
  if (opts.kind) qs.set('kind', opts.kind);
  const q = qs.toString();
  return apiGetSimple<{ items: FinanceIntelActionItem[] }>(
    `${finBase(businessId)}/intelligence/actions${q ? `?${q}` : ''}`,
  );
}

export async function runFinanceIntelScan(businessId: string) {
  return apiPostSimple<{ created: number; refreshed: number; superseded: number }>(
    `${finBase(businessId)}/intelligence/scan`,
    {},
  );
}

export async function resolveFinanceIntelAction(businessId: string, id: string, resolution?: string | null) {
  return apiPostSimple<FinanceIntelActionItem>(
    `${finBase(businessId)}/intelligence/actions/${encodeURIComponent(id)}/resolve`,
    { resolution: resolution ?? null },
  );
}

export async function dismissFinanceIntelAction(businessId: string, id: string) {
  return apiPostSimple<FinanceIntelActionItem>(
    `${finBase(businessId)}/intelligence/actions/${encodeURIComponent(id)}/dismiss`,
    {},
  );
}

export async function fetchFinanceInsightStrip(businessId: string) {
  return apiGetSimple<FinanceInsightStrip>(`${finBase(businessId)}/intelligence/insight`);
}

export async function fetchFinanceAccounts(businessId: string) {
  return apiGetSimple<{ items: FinancialAccountRow[] }>(`${finBase(businessId)}/accounts`);
}

export async function createFinanceAccount(businessId: string, body: Partial<FinancialAccountRow> & { name: string; type: string }) {
  return apiPost<FinancialAccountRow>({ path: `${finBase(businessId)}/accounts`, body });
}

export async function updateFinanceAccount(businessId: string, id: string, body: Partial<FinancialAccountRow>) {
  return apiPatch<FinancialAccountRow>(`${finBase(businessId)}/accounts/${encodeURIComponent(id)}`, body);
}

export async function archiveFinanceAccount(businessId: string, id: string) {
  return apiDelete<FinancialAccountRow>(`${finBase(businessId)}/accounts/${encodeURIComponent(id)}`);
}

export async function fetchFinanceCoa(businessId: string) {
  return apiGetSimple<{ items: ChartOfAccountRow[] }>(`${finBase(businessId)}/chart-of-accounts`);
}

export async function createFinanceCoa(businessId: string, body: Partial<ChartOfAccountRow> & { name: string; type: string }) {
  return apiPost<ChartOfAccountRow>({ path: `${finBase(businessId)}/chart-of-accounts`, body });
}

export async function updateFinanceCoa(businessId: string, id: string, body: Partial<ChartOfAccountRow>) {
  return apiPatch<ChartOfAccountRow>(`${finBase(businessId)}/chart-of-accounts/${encodeURIComponent(id)}`, body);
}

export async function archiveFinanceCoa(businessId: string, id: string) {
  return apiDelete<ChartOfAccountRow>(`${finBase(businessId)}/chart-of-accounts/${encodeURIComponent(id)}`);
}

export interface JournalEntryRow {
  id: string;
  date: string;
  description: string;
  reference?: string | null;
  notes?: string | null;
  amount: number;
  currency: string;
  status: string;
  entries: Array<{
    id: string;
    accountId: string;
    currency?: string;
    account: { id: string; name: string; type: string; code?: string };
    debit: number;
    credit: number;
    memo?: string | null;
  }>;
  contact?: { id: string; displayName: string } | null;
  createdAt: string;
}

export async function fetchJournalEntries(businessId: string, params?: { from?: string; to?: string; accountId?: string }) {
  const qs = new URLSearchParams();
  if (params?.from) qs.append('from', params.from);
  if (params?.to) qs.append('to', params.to);
  if (params?.accountId) qs.append('accountId', params.accountId);
  const query = qs.toString() ? `?${qs.toString()}` : '';
  return apiGetSimple<{ items: JournalEntryRow[] }>(`${finBase(businessId)}/journal-entries${query}`);
}

export async function createJournalEntry(businessId: string, body: {
  date: string;
  description: string;
  reference?: string;
  notes?: string;
  /** Optional; the posting door posts the business currency and refuses another (D-13). */
  currency?: string;
  entries: Array<{ accountId: string; debit?: number; credit?: number; memo?: string }>;
}) {
  return apiPost<JournalEntryRow>({ path: `${finBase(businessId)}/journal-entries`, body });
}

export async function extractReceipt(businessId: string, body: { url: string; filename?: string }) {
  return apiPost<{ documentType: string; invoiceData?: { total: number; subtotal: number; currency: string; lineItems: Array<{ description: string; quantity: number; unitPrice: number; total: number }>; contactName?: string; issueDate?: string }; confidence: number; rawText?: string }>({
    path: `/expenses/businesses/${encodeURIComponent(businessId)}/expenses/extract-receipt`,
    body,
  });
}

export async function fetchTaxRates(businessId: string) {
  return apiGetSimple<{ items: TaxRateRow[] }>(`${finBase(businessId)}/tax-rates`);
}

export async function createTaxRate(businessId: string, body: { name: string; rate: number; type?: string | null; isDefault?: boolean; isActive?: boolean }) {
  return apiPost<TaxRateRow>({ path: `${finBase(businessId)}/tax-rates`, body });
}

export async function updateTaxRate(businessId: string, id: string, body: Partial<{ name: string; rate: number; type: string | null; isDefault: boolean; isActive: boolean }>) {
  return apiPatch<TaxRateRow>(`${finBase(businessId)}/tax-rates/${encodeURIComponent(id)}`, body);
}

export async function deleteTaxRate(businessId: string, id: string) {
  return apiDelete<TaxRateRow>(`${finBase(businessId)}/tax-rates/${encodeURIComponent(id)}`);
}

export async function fetchFinanceSettings(businessId: string) {
  return apiGetSimple<FinanceSettings>(`${finBase(businessId)}/settings`);
}

// FIN7 — Tax liabilities (per-period rollups + filing/payment + accountant export).
export interface TaxLiabilityRow {
  id: string;
  businessId: string;
  type: string; // VAT | BUSINESS_LEVY | SALES_TAX
  periodStart: string;
  periodEnd: string;
  taxableSales: string | number;
  taxCollected: string | number;
  taxPaid: string | number;
  amountDue: string | number;
  dueDate: string | null;
  status: 'OPEN' | 'FILED' | 'PAID' | 'AMENDED';
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TaxContributingInvoice {
  id: string;
  invoiceNumber: string;
  paidAt: string | null;
  subtotal: string | number;
  taxRate: string | number | null;
  taxAmount: string | number | null;
  total: string | number;
  currency: string;
  contact: { firstName: string | null; lastName: string | null; displayName: string | null; email: string | null } | null;
}

export async function fetchTaxLiabilities(businessId: string, status?: string) {
  const qs = status ? `?status=${encodeURIComponent(status)}` : '';
  return apiGetSimple<{ items: TaxLiabilityRow[] }>(`${finBase(businessId)}/tax-liabilities${qs}`);
}

export async function recomputeTaxLiabilities(businessId: string) {
  return apiPost<{ computed: Array<{ id: string; type: string; status: string; amountDue: number }>; computedAt: string }>({
    path: `${finBase(businessId)}/tax-liabilities/recompute`,
    body: {},
  });
}

export async function fetchTaxLiability(businessId: string, id: string) {
  return apiGetSimple<TaxLiabilityRow>(`${finBase(businessId)}/tax-liabilities/${encodeURIComponent(id)}`);
}

export async function fetchTaxContributingInvoices(businessId: string, id: string) {
  return apiGetSimple<{ liability: TaxLiabilityRow; invoices: TaxContributingInvoice[] }>(
    `${finBase(businessId)}/tax-liabilities/${encodeURIComponent(id)}/contributing-invoices`,
  );
}

export async function fileTaxLiability(businessId: string, id: string, body: { dueDate?: string | null; notes?: string | null } = {}) {
  return apiPost<TaxLiabilityRow>({
    path: `${finBase(businessId)}/tax-liabilities/${encodeURIComponent(id)}/file`,
    body,
  });
}

export async function payTaxLiability(businessId: string, id: string, body: { paymentDate?: string; notes?: string | null } = {}) {
  return apiPost<TaxLiabilityRow>({
    path: `${finBase(businessId)}/tax-liabilities/${encodeURIComponent(id)}/pay`,
    body,
  });
}

export function accountantExportUrl(businessId: string, start: string, end: string, basis?: 'CASH' | 'ACCRUAL'): string {
  const qs = new URLSearchParams({ start, end });
  if (basis) qs.set('basis', basis);
  return `${API_BASE}${finBase(businessId)}/accountant-export.zip?${qs.toString()}`;
}

export async function downloadAccountantExport(businessId: string, start: string, end: string, basis?: 'CASH' | 'ACCRUAL') {
  const url = accountantExportUrl(businessId, start, end, basis);
  const headers = await getAuthHeaders();
  const res = await fetchWithAuthRetry(url, { method: 'GET', headers, credentials: 'include' });
  if (res.status === 401) emitUnauthorizedEvent(url);
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(text || `Failed to download accountant export (${res.status})`);
  }
  const blob = await res.blob();
  const dispo = res.headers.get('content-disposition') || '';
  const m = /filename="?([^"]+)"?/.exec(dispo);
  const filename = m?.[1] || `accountant-export-${start}_${end}.zip`;
  return { blob, filename };
}

export async function updateFinanceSettings(businessId: string, body: Partial<FinanceSettings>) {
  return apiPatch<FinanceSettings>(`${finBase(businessId)}/settings`, body);
}

/** Where an account's statements arrive from without anyone uploading them. */
export interface StatementSourcesPayload {
  driveFolderId?: string;
  gmailQuery?: string;
  lastSweptAt?: string;
}
