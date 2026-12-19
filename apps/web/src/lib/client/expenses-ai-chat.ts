import { API_BASE } from "../api";
import { apiGetSimple, type ApiResult, apiPost, apiPatch, apiDelete } from "./transport";

// ---
// EXPENSE TRACKING
// ---
export interface ExpenseCategory {
  id: string;
  name: string;
  icon?: string;
  color?: string;
  _count?: { expenses: number };
}

export interface Expense {
  id: string;
  description: string;
  amount: number;
  currency: string;
  date: string;
  vendor?: string;
  receiptUrl?: string;
  notes?: string;
  paymentMethod?: string;
  tags?: string[];
  isRecurring: boolean;
  recurringFrequency?: string;
  status?: string;
  dueDate?: string;
  paidAt?: string;
  categoryId?: string | null;
  category?: ExpenseCategory;
  projectId?: string | null;
  contactId?: string | null;
  serviceId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ExpenseSummary {
  period: string;
  startDate: string;
  endDate: string;
  total: number;
  count: number;
  averageExpense: number;
  uncategorizedCount?: number;
  missingReceiptCount?: number;
  recurringCount?: number;
  largestExpense: { id: string; description: string; amount: number; date: string; vendor?: string } | null;
  comparison: { prevTotal: number; prevCount: number; changePercent: number; direction: 'up' | 'down' | 'flat' };
  byCategory: { categoryId: string; name: string; color: string | null; total: number; count: number; prevTotal: number; percent: number }[];
  byPaymentMethod: { method: string; total: number; count: number }[];
  monthlyTrend: { month: string; total: number }[];
  dailyTrend: { date: string; total: number }[];
  tags: string[];
  byProject?: { projectId: string; name: string; total: number; count: number }[];
  byContact?: { contactId: string; total: number; count: number }[];
  byService?: { serviceId: string; total: number; count: number }[];
}

export interface MarginAnalysis {
  totalRevenue: number;
  paidRevenue: number;
  totalExpenses: number;
  grossProfit: number;
  grossMargin: number;
  expenseToRevenueRatio: number;
  byProject: { projectId: string; name: string; expenses: number; count: number; revenue: number; profit: number; margin: number }[];
  byClient: { contactId: string; name: string; expenses: number; revenue: number; profit: number; margin: number }[];
  byService: { serviceId: string; name: string; expenses: number; count: number; revenue: number; profit: number; margin: number }[];
}

export interface VendorAnalytics {
  name: string;
  total: number;
  count: number;
  average: number;
  lastDate: string;
  frequency: number;
}

export interface ExpenseBudget {
  id: string;
  amount: number;
  month: number;
  year: number;
  alertAt: number;
  rollover: boolean;
  categoryId?: string;
  category?: ExpenseCategory;
  spent: number;
  remaining: number;
  percentUsed: number;
  isOverBudget: boolean;
  isNearAlert: boolean;
}

export const PAYMENT_METHODS = [
  { value: 'cash', label: 'Cash' },
  { value: 'card', label: 'Card' },
  { value: 'bank_transfer', label: 'Bank Transfer' },
  { value: 'mobile_money', label: 'Mobile Money' },
  { value: 'cheque', label: 'Cheque' },
  { value: 'linx', label: 'Linx' },
  { value: 'other', label: 'Other' },
];

export async function fetchExpenses(businessId: string, params?: { startDate?: string; endDate?: string; period?: string; categoryId?: string; search?: string; paymentMethod?: string; tag?: string; status?: string; page?: number; limit?: number }): Promise<ApiResult<{ data: Expense[]; total: number; page: number; limit: number }>> {
  const q = new URLSearchParams();
  if (params?.startDate) q.set('startDate', params.startDate);
  if (params?.endDate) q.set('endDate', params.endDate);
  if (params?.period) q.set('period', params.period);
  if (params?.categoryId) q.set('categoryId', params.categoryId);
  if (params?.search) q.set('search', params.search);
  if (params?.paymentMethod) q.set('paymentMethod', params.paymentMethod);
  if (params?.tag) q.set('tag', params.tag);
  if (params?.status) q.set('status', params.status);
  if (params?.page) q.set('page', String(params.page));
  if (params?.limit) q.set('limit', String(params.limit));
  return apiGetSimple<{ data: Expense[]; total: number; page: number; limit: number }>(`/expenses/businesses/${encodeURIComponent(businessId)}/expenses?${q}`);
}

export async function getExpense(businessId: string, expenseId: string): Promise<ApiResult<Expense>> {
  return apiGetSimple<Expense>(`/expenses/businesses/${encodeURIComponent(businessId)}/expenses/${encodeURIComponent(expenseId)}`);
}

export async function createExpense(businessId: string, data: Partial<Expense>): Promise<ApiResult<Expense>> {
  return apiPost<Expense>({ path: `/expenses/businesses/${encodeURIComponent(businessId)}/expenses`, body: data });
}

export async function updateExpense(businessId: string, expenseId: string, data: Partial<Expense>): Promise<ApiResult<Expense>> {
  return apiPatch<Expense>(`/expenses/businesses/${encodeURIComponent(businessId)}/expenses/${expenseId}`, data);
}

export async function deleteExpense(businessId: string, expenseId: string): Promise<ApiResult<void>> {
  return apiDelete<void>(`/expenses/businesses/${encodeURIComponent(businessId)}/expenses/${expenseId}`);
}

export async function fetchExpenseCategories(businessId: string): Promise<ApiResult<ExpenseCategory[]>> {
  return apiGetSimple<ExpenseCategory[]>(`/expenses/businesses/${encodeURIComponent(businessId)}/expense-categories`);
}

export async function createExpenseCategory(businessId: string, data: { name: string; icon?: string; color?: string }): Promise<ApiResult<ExpenseCategory>> {
  return apiPost<ExpenseCategory>({ path: `/expenses/businesses/${encodeURIComponent(businessId)}/expense-categories`, body: data });
}

export async function deleteExpenseCategory(businessId: string, categoryId: string): Promise<ApiResult<void>> {
  return apiDelete<void>(`/expenses/businesses/${encodeURIComponent(businessId)}/expense-categories/${categoryId}`);
}

export async function fetchExpenseSummary(businessId: string, period = '30d', startDate?: string, endDate?: string): Promise<ApiResult<ExpenseSummary>> {
  const q = new URLSearchParams({ period });
  if (startDate) q.set('startDate', startDate);
  if (endDate) q.set('endDate', endDate);
  return apiGetSimple<ExpenseSummary>(`/expenses/businesses/${encodeURIComponent(businessId)}/expenses/summary?${q}`);
}

export async function fetchMarginAnalysis(businessId: string, period = '30d', startDate?: string, endDate?: string): Promise<ApiResult<MarginAnalysis>> {
  const q = new URLSearchParams({ period });
  if (startDate) q.set('startDate', startDate);
  if (endDate) q.set('endDate', endDate);
  return apiGetSimple<MarginAnalysis>(`/expenses/businesses/${encodeURIComponent(businessId)}/expenses/margin-analysis?${q}`);
}

export async function fetchExpensesByProject(businessId: string, projectId: string): Promise<ApiResult<{ expenses: Expense[]; total: number; count: number }>> {
  return apiGetSimple<{ expenses: Expense[]; total: number; count: number }>(`/expenses/businesses/${encodeURIComponent(businessId)}/expenses/by-project/${encodeURIComponent(projectId)}`);
}

export async function fetchExpensesByService(businessId: string, serviceId: string): Promise<ApiResult<{ expenses: Expense[]; total: number; count: number }>> {
  return apiGetSimple<{ expenses: Expense[]; total: number; count: number }>(`/expenses/businesses/${encodeURIComponent(businessId)}/expenses/by-service/${encodeURIComponent(serviceId)}`);
}

export async function fetchVendorAnalytics(businessId: string, period = '30d', startDate?: string, endDate?: string): Promise<ApiResult<VendorAnalytics[]>> {
  const q = new URLSearchParams({ period });
  if (startDate) q.set('startDate', startDate);
  if (endDate) q.set('endDate', endDate);
  return apiGetSimple<VendorAnalytics[]>(`/expenses/businesses/${encodeURIComponent(businessId)}/expenses/vendors?${q}`);
}

export async function fetchExpenseBudgets(businessId: string, month?: number, year?: number): Promise<ApiResult<ExpenseBudget[]>> {
  const q = new URLSearchParams();
  if (month) q.set('month', String(month));
  if (year) q.set('year', String(year));
  return apiGetSimple<ExpenseBudget[]>(`/expenses/businesses/${encodeURIComponent(businessId)}/expense-budgets?${q}`);
}

export async function upsertExpenseBudget(businessId: string, data: { categoryId?: string; amount: number; month: number; year: number; alertAt?: number; rollover?: boolean }): Promise<ApiResult<ExpenseBudget>> {
  return apiPost<ExpenseBudget>({ path: `/expenses/businesses/${encodeURIComponent(businessId)}/expense-budgets`, body: data });
}

export async function deleteExpenseBudget(businessId: string, budgetId: string): Promise<ApiResult<void>> {
  return apiDelete<void>(`/expenses/businesses/${encodeURIComponent(businessId)}/expense-budgets/${budgetId}`);
}

export function getExpenseExportUrl(businessId: string, params?: { startDate?: string; endDate?: string; categoryId?: string }): string {
  const q = new URLSearchParams();
  if (params?.startDate) q.set('startDate', params.startDate);
  if (params?.endDate) q.set('endDate', params.endDate);
  if (params?.categoryId) q.set('categoryId', params.categoryId);
  return `${API_BASE}/expenses/businesses/${encodeURIComponent(businessId)}/expenses/export?${q}`;
}

// ---
// RECURRING EXPENSES
// ---
export interface RecurringExpense {
  id: string;
  name: string;
  frequency: string;
  nextRunDate: string;
  lastRunDate?: string | null;
  endDate?: string | null;
  isActive: boolean;
  runCount: number;
  failureCount: number;
  lastFailureAt?: string | null;
  lastError?: string | null;
  cancelledAt?: string | null;
  description: string;
  amount: number;
  currency: string;
  vendor?: string | null;
  paymentMethod?: string | null;
  notes?: string | null;
  createsBill: boolean;
  dueOffsetDays?: number | null;
  categoryId?: string | null;
  category?: ExpenseCategory | null;
  projectId?: string | null;
  contactId?: string | null;
  serviceId?: string | null;
  businessId: string;
  createdAt: string;
  updatedAt: string;
}

export async function fetchRecurringExpenses(businessId: string): Promise<ApiResult<RecurringExpense[]>> {
  return apiGetSimple<RecurringExpense[]>(`/expenses/businesses/${encodeURIComponent(businessId)}/recurring`);
}

export async function createRecurringExpense(businessId: string, data: Partial<RecurringExpense>): Promise<ApiResult<RecurringExpense>> {
  return apiPost<RecurringExpense>({ path: `/expenses/businesses/${encodeURIComponent(businessId)}/recurring`, body: data });
}

export async function updateRecurringExpense(businessId: string, id: string, data: Partial<RecurringExpense>): Promise<ApiResult<RecurringExpense>> {
  return apiPatch<RecurringExpense>(`/expenses/businesses/${encodeURIComponent(businessId)}/recurring/${id}`, data);
}

export async function cancelRecurringExpense(businessId: string, id: string): Promise<ApiResult<void>> {
  return apiDelete<void>(`/expenses/businesses/${encodeURIComponent(businessId)}/recurring/${id}`);
}

export async function runRecurringExpenseNow(businessId: string, id: string): Promise<ApiResult<void>> {
  return apiPost<void>({ path: `/expenses/businesses/${encodeURIComponent(businessId)}/recurring/${id}/run`, body: {} });
}

// ---
// RECURRING INVOICES
// ---
export interface RecurringInvoice {
  id: string;
  name: string;
  description?: string | null;
  frequency: string;
  amount: number;
  currency: string;
  startDate: string;
  endDate?: string | null;
  nextRunDate: string;
  status: string;
  lastGeneratedAt?: string | null;
  generatedCount: number;
  /**
   * RECURRING-SCHEDULE-CONTRACT (FU-L-079): what each generated invoice is built from, as the server's
   * RecurringScheduleMetadataDto takes it: `items` ({description, quantity, unitPrice, productId?}), `taxRate`,
   * `discountType`, `discountValue`. Read through the recurring panel's readScheduleMetadata.
   */
  metadata?: Record<string, unknown> | null;
  contactId: string;
  contact?: { id: string; firstName?: string; lastName?: string; email?: string };
  createdAt: string;
  updatedAt: string;
  lastError?: string | null;
  lastFailureAt?: string | null;
}

export interface RecurringGenerationEntry {
  id: string;
  invoiceNumber: string | null;
  status: string;
  total: number | string;
  currency: string;
  issueDate: string | null;
  dueDate: string | null;
  paidAt: string | null;
  createdAt: string;
}

export interface BusinessPayment {
  id: string;
  amount: number;
  currency: string;
  status: string;
  provider: string;
  method?: string | null;
  providerPaymentId: string;
  reference?: string | null;
  notes?: string | null;
  createdAt: string;
  businessId: string;
  invoiceId: string;
  invoice?: {
    id: string;
    invoiceNumber: string | null;
    status: string;
    currency: string;
    total: number | string;
    dueDate: string | null;
    issueDate: string | null;
    receiptSentAt: string | null;
    contactId: string | null;
    contact?: { id: string; firstName?: string | null; lastName?: string | null; email?: string | null } | null;
  };
}

export async function fetchRecurringInvoices(businessId: string): Promise<ApiResult<RecurringInvoice[]>> {
  return apiGetSimple<RecurringInvoice[]>(`/commerce/businesses/${encodeURIComponent(businessId)}/recurring-invoices`);
}

export async function createRecurringInvoice(businessId: string, data: Partial<RecurringInvoice>): Promise<ApiResult<RecurringInvoice>> {
  return apiPost<RecurringInvoice>({ path: `/commerce/businesses/${encodeURIComponent(businessId)}/recurring-invoices`, body: data });
}

export async function updateRecurringInvoice(businessId: string, id: string, data: Partial<RecurringInvoice>): Promise<ApiResult<RecurringInvoice>> {
  return apiPatch<RecurringInvoice>(`/commerce/businesses/${encodeURIComponent(businessId)}/recurring-invoices/${id}`, data);
}

export async function deleteRecurringInvoice(businessId: string, id: string): Promise<ApiResult<void>> {
  return apiDelete<void>(`/commerce/businesses/${encodeURIComponent(businessId)}/recurring-invoices/${id}`);
}

/**
 * Pause or resume a schedule.
 *
 * There is no `/toggle` endpoint and there never was — the server exposes the
 * two transitions explicitly as `/pause` and `/resume`, so every press of this
 * button 404'd, including the bulk action. The caller passes the CURRENT state
 * because only it knows which way the toggle is going; inferring it here would
 * mean an extra round trip and a race with anyone else editing the schedule.
 */
export async function toggleRecurringInvoice(
  businessId: string,
  id: string,
  isActive: boolean,
): Promise<ApiResult<RecurringInvoice>> {
  const transition = isActive ? 'pause' : 'resume';
  return apiPost<RecurringInvoice>({
    path: `/commerce/businesses/${encodeURIComponent(businessId)}/recurring-invoices/${encodeURIComponent(id)}/${transition}`,
    body: {},
  });
}

/**
 * Cancel a schedule.
 *
 * DELETE is the cancel operation — its handler is literally named `cancel`, and
 * it sets status CANCELLED and returns the updated row rather than removing it.
 * The old `POST /cancel` path did not exist.
 *
 * NOTE, and it is a pre-existing inconsistency this change does not resolve:
 * `deleteRecurringInvoice` below posts to the SAME endpoint, because the server
 * has exactly one DELETE route here. So "delete" in the UI also just cancels,
 * while the panel optimistically drops the row from the list and says
 * "deleted". The schedule comes back, CANCELLED, on the next load. Fixing that
 * needs a decision about whether a hard delete should exist at all.
 */
export async function cancelRecurringInvoice(businessId: string, id: string): Promise<ApiResult<RecurringInvoice>> {
  return apiDelete<RecurringInvoice>(
    `/commerce/businesses/${encodeURIComponent(businessId)}/recurring-invoices/${encodeURIComponent(id)}`,
  );
}

export async function fetchRecurringGenerationHistory(businessId: string, id: string): Promise<ApiResult<RecurringGenerationEntry[]>> {
  return apiGetSimple<RecurringGenerationEntry[]>(`/commerce/businesses/${encodeURIComponent(businessId)}/recurring-invoices/${id}/history`);
}

export interface PaymentFilters {
  status?: string;
  method?: string;
  provider?: string;
  contactId?: string;
  minAmount?: number;
  maxAmount?: number;
  from?: string;
  to?: string;
}

export async function fetchBusinessPayments(businessId: string, filters: PaymentFilters = {}): Promise<ApiResult<BusinessPayment[]>> {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(filters)) {
    if (v !== undefined && v !== null && v !== "") params.set(k, String(v));
  }
  const qs = params.toString();
  return apiGetSimple<BusinessPayment[]>(
    `/commerce/businesses/${encodeURIComponent(businessId)}/payments${qs ? `?${qs}` : ""}`,
  );
}

/**
 * SWP-INV-REFUND-UI (BUG-049, D-169): what POST .../payments/:paymentId/refund answers: the refund row it wrote (a
 * separate negative REFUNDED row, D-14; its amount is what was refunded), the payment it refunds and the invoice's
 * status after the reconcile.
 */
export interface ManualPaymentRefund extends BusinessPayment {
  refundOfPaymentId: string;
  invoiceStatus: string;
  balance?: unknown;
}

/**
 * Refunds what is left of a SUCCESSFUL payment, whole (D-169: the route takes no amount). Local bookkeeping only: no
 * provider is called. 403 without revenue write access; 409 when nothing is left of it. `error` carries the server's
 * message and `status` the code.
 */
export async function refundPayment(businessId: string, paymentId: string, reason?: string) {
  return apiPost<ManualPaymentRefund>({
    path: `/commerce/businesses/${encodeURIComponent(businessId)}/payments/${encodeURIComponent(paymentId)}/refund`,
    body: { reason },
  });
}

export async function retryPayment(businessId: string, paymentId: string): Promise<ApiResult<BusinessPayment>> {
  return apiPost<BusinessPayment>({ path: `/commerce/businesses/${encodeURIComponent(businessId)}/payments/${paymentId}/retry`, body: {} });
}

export async function resendReceipt(businessId: string, invoiceId: string): Promise<ApiResult<{ id: string; receiptSentAt: string }>> {
  return apiPost<{ id: string; receiptSentAt: string }>({ path: `/commerce/businesses/${encodeURIComponent(businessId)}/invoices/${invoiceId}/receipt/resend`, body: {} });
}

// ---
// AI ADVISOR
// ---
export interface AiChatResponse { reply: string }

export interface AiBriefing { summary: string; highlights: string[]; priorities: string[]; cashFlow: { revenue: number; expenses: number; net: number }; suggestion: string }

export interface CashFlowForecast {
  /** SWP-FIN-CASH-SOURCES (D-135): booked ledger cash up to now, in the business currency (CashPositionService). */
  currentBalance: number;
  projectedBalance: number;
  daysUntilNegative: number | null;
  trend: string;
  alerts: string[];
  /** Business-currency paid invoices and expenses of the last 90 days, per day. */
  dailyRevenueRate: number;
  dailyExpenseRate: number;
  /** The days projectedBalance is projected over (the request's `days`). */
  projectionDays?: number;
  /** What currentBalance is read from: always 'ledger' on a server with SWP-FIN-CASH-SOURCES. */
  cashBasis?: "ledger";
  /** The business currency, a three-letter code; omitted when Business.currency is free text. */
  currency?: string;
  /** Cash held in other currencies, unconverted and never part of currentBalance; at most five codes. */
  otherCurrencyCash?: Array<{ currency: string; amount: number }>;
  /** How many other-currency amounts are held but not listed (codes past the five, labels that are not codes). */
  otherCurrencyCashNotListed?: number;
}

export async function sendAiChat(businessId: string, message: string, history?: { role: string; content: string }[]): Promise<ApiResult<AiChatResponse>> {
  return apiPost<AiChatResponse>({ path: `/ai/businesses/${encodeURIComponent(businessId)}/ai/chat`, body: { message, history } });
}

export async function fetchAiBriefing(businessId: string): Promise<ApiResult<AiBriefing>> {
  return apiGetSimple<AiBriefing>(`/ai/businesses/${encodeURIComponent(businessId)}/ai/briefing`);
}

export async function fetchCashFlowForecast(businessId: string, days = 30): Promise<ApiResult<CashFlowForecast>> {
  return apiGetSimple<CashFlowForecast>(`/ai/businesses/${encodeURIComponent(businessId)}/ai/cash-flow-forecast?days=${days}`);
}

// ---
// FLOW AI BOT
// ---
export interface FlowToolCall {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
  riskLevel: 'low' | 'medium' | 'high';
}

export interface FlowToolResult {
  toolCallId: string;
  name: string;
  result: unknown;
  changedEntities: string[];
  followOnSuggestions: string[];
  family: string;
  riskTier: number;
  success: boolean;
  error?: string;
}

export interface FlowPendingConfirmation {
  toolCallId: string;
  name: string;
  arguments: Record<string, unknown>;
  description: string;
  riskLevel: 'low' | 'medium' | 'high';
  /**
   * Server-issued id of the action awaiting confirmation. When present it is
   * what a confirmation must send back; the server does not execute a tool
   * name and arguments returned by the client for such an action.
   */
  confirmationId?: string;
}

export interface OnboardingCardData {
  type: "welcome" | "genesis-idea" | "genesis-questions" | "readiness-dashboard" | "template-picker" | "completion-gate";
  title?: string;
  step?: string;
  data?: Record<string, unknown>;
}

export interface FlowChatResponse {
  reply: string;
  toolCalls?: FlowToolCall[];
  toolResults?: FlowToolResult[];
  pendingConfirmations?: FlowPendingConfirmation[];
  requiresConfirmation?: boolean;
  sessionId?: string;
  card?: OnboardingCardData;
  usage?: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
    creditsUsed: number;
  };
}

export async function sendFlowChat(
  businessId: string,
  message: string,
  history?: unknown[],
  pendingConfirmation?: {
    toolCallId: string;
    confirmed: boolean;
    toolName?: string;
    toolArgs?: Record<string, unknown>;
    confirmationId?: string;
  },
  pageContext?: Record<string, unknown>,
  sessionId?: string | null,
  attachments?: Array<{ type: string; url: string; name?: string; mimeType?: string }>,
): Promise<ApiResult<FlowChatResponse>> {
  return apiPost<FlowChatResponse>({
    path: `/ai/businesses/${encodeURIComponent(businessId)}/flow/chat`,
    body: { message, history, pendingConfirmation, pageContext, sessionId, attachments },
  });
}

export async function confirmFlowAction(
  businessId: string,
  toolCallId: string,
  toolName: string,
  toolArgs: Record<string, unknown>,
  confirmed: boolean,
  confirmationId?: string,
): Promise<ApiResult<FlowChatResponse>> {
  return apiPost<FlowChatResponse>({
    path: `/ai/businesses/${encodeURIComponent(businessId)}/flow/confirm`,
    body: { toolCallId, toolName, toolArgs, confirmed, ...(confirmationId ? { confirmationId } : {}) },
  });
}

export async function fetchFlowSessions(businessId: string): Promise<ApiResult<unknown[]>> {
  return apiGetSimple<unknown[]>(`/ai/businesses/${encodeURIComponent(businessId)}/flow/sessions`);
}

export async function clearFlowSession(businessId: string, sessionId: string): Promise<ApiResult<{ success: boolean }>> {
  return apiPost<{ success: boolean }>({
    path: `/ai/businesses/${encodeURIComponent(businessId)}/flow/sessions/${encodeURIComponent(sessionId)}/clear`,
    body: {},
  });
}

export async function deleteFlowSession(businessId: string, sessionId: string): Promise<ApiResult<{ success: boolean }>> {
  return apiDelete<{ success: boolean }>(`/ai/businesses/${encodeURIComponent(businessId)}/flow/sessions/${encodeURIComponent(sessionId)}`);
}
