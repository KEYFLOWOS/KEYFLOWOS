import { API_BASE, getAuthHeaders } from "../api";
import { apiPost, fetchWithAuthRetry, apiGetSimple, apiPut, apiPatch, selectedBusinessId, type ApiResult, apiGet, apiPostSimple, apiDelete } from "./transport";
import { finBase, type StatementSourcesPayload } from "./revenue-finance-cockpit";
import type { Invoice } from "./core-schemas";

// ---------- FIN6: Bank import & reconciliation ----------

export interface BankTransactionRow {
  id: string;
  date: string;
  description: string;
  amount: number;
  reference: string | null;
  status: 'UNMATCHED' | 'MATCHED' | 'IGNORED';
  matchedTransactionId: string | null;
}

export interface LedgerCandidateRow {
  transactionId: string;
  date: string;
  amount: number;
  description: string | null;
  reference: string | null;
}

export interface BankSplitView {
  bankTransactions: BankTransactionRow[];
  ledgerCandidates: LedgerCandidateRow[];
}

export interface ReconciliationRow {
  id: string;
  businessId: string;
  accountId: string;
  periodStart: string;
  periodEnd: string;
  statementBalance: string | number;
  systemBalance: string | number;
  difference: string | number;
  status: 'OPEN' | 'NEEDS_REVIEW' | 'RECONCILED';
  notes: string | null;
  completedAt: string | null;
  createdAt: string;
}

export interface BankImportResultPayload {
  accountId: string;
  parsed: number;
  inserted: number;
  duplicates: number;
  invalid: number;
  errors: string[];
  autoMatched?: { scanned: number; matched: number; ambiguous: number };
  /** Which format the sniffer decided on: ofx | qfx | qif | mt940 | csv. */
  format?: string;
  /**
   * False when the file carried no bank-assigned transaction id, so duplicates
   * were judged on (date, amount, reference) instead. Worth surfacing: an
   * unattended nightly import running on a heuristic is a thing the person who
   * turned it on should be able to see they chose.
   */
  exactDedupe?: boolean;
}

export interface StatementSweepResult {
  accountId: string;
  source: 'drive' | 'gmail';
  filesConsidered: number;
  imported: number;
  skipped: number;
  errors: string[];
}

export async function setStatementSources(
  businessId: string,
  accountId: string,
  body: StatementSourcesPayload,
) {
  return apiPost<StatementSourcesPayload>({
    path: `${finBase(businessId)}/accounts/${encodeURIComponent(accountId)}/statement-sources`,
    body,
  });
}

export async function sweepStatementSource(
  businessId: string,
  accountId: string,
  source: 'drive' | 'gmail',
) {
  return apiPost<StatementSweepResult>({
    path: `${finBase(businessId)}/accounts/${encodeURIComponent(accountId)}/statement-sources/${source}/sweep`,
    body: {},
  });
}

export async function importBankCsv(
  businessId: string,
  accountId: string,
  file: File,
): Promise<BankImportResultPayload> {
  const url = `${API_BASE}${finBase(businessId)}/accounts/${encodeURIComponent(accountId)}/bank-transactions/import`;
  const fd = new FormData();
  fd.append('file', file);
  const res = await fetchWithAuthRetry(url, { method: 'POST', headers: getAuthHeaders(), body: fd });
  const payload: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    let msg = res.statusText || 'Import failed';
    if (payload && typeof payload === 'object' && 'message' in payload) {
      const m = (payload as { message?: unknown }).message;
      if (typeof m === 'string') msg = m;
    }
    throw new Error(msg);
  }
  return payload as BankImportResultPayload;
}

export async function fetchBankSplitView(businessId: string, accountId: string, params: { since?: string; until?: string } = {}) {
  const qs = new URLSearchParams();
  if (params.since) qs.set('since', params.since);
  if (params.until) qs.set('until', params.until);
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return apiGetSimple<BankSplitView>(`${finBase(businessId)}/accounts/${encodeURIComponent(accountId)}/bank-transactions${suffix}`);
}

export async function runBankAutoMatch(businessId: string, accountId: string) {
  return apiPost<{ scanned: number; matched: number; ambiguous: number }>({
    path: `${finBase(businessId)}/accounts/${encodeURIComponent(accountId)}/bank-transactions/auto-match`,
    body: {},
  });
}

export async function manualMatchBankRow(businessId: string, bankTransactionId: string, transactionId: string) {
  return apiPost<BankTransactionRow>({
    path: `${finBase(businessId)}/bank-transactions/${encodeURIComponent(bankTransactionId)}/match`,
    body: { transactionId },
  });
}

export async function unmatchBankRow(businessId: string, bankTransactionId: string) {
  return apiPost<BankTransactionRow>({
    path: `${finBase(businessId)}/bank-transactions/${encodeURIComponent(bankTransactionId)}/unmatch`,
    body: {},
  });
}

export async function ignoreBankRow(businessId: string, bankTransactionId: string) {
  return apiPost<BankTransactionRow>({
    path: `${finBase(businessId)}/bank-transactions/${encodeURIComponent(bankTransactionId)}/ignore`,
    body: {},
  });
}

export async function listReconciliations(businessId: string, accountId?: string | null) {
  const qs = accountId ? `?accountId=${encodeURIComponent(accountId)}` : '';
  return apiGetSimple<{ items: ReconciliationRow[] }>(`${finBase(businessId)}/reconciliations${qs}`);
}

export async function createReconciliation(
  businessId: string,
  body: { accountId: string; periodStart: string; periodEnd: string; statementBalance: number; notes?: string | null },
) {
  return apiPost<ReconciliationRow>({ path: `${finBase(businessId)}/reconciliations`, body });
}

export async function completeReconciliation(businessId: string, id: string) {
  return apiPost<ReconciliationRow>({
    path: `${finBase(businessId)}/reconciliations/${encodeURIComponent(id)}/complete`,
    body: {},
  });
}

/**
 * Authenticated CSV download. Anchor-based downloads can't attach the
 * bearer token from `getAuthHeaders()`, so we fetch the CSV with proper
 * auth, materialise it as a Blob, and trigger a browser download via
 * a transient object URL.
 */
/* ── KEY Orchestrator (Phase 6-7) ─────────────────────────────────────── */

export interface MorningBriefingData {
  today: string;
  schedule: Array<Record<string, unknown>>;
  revenueToday: number;
  openInvoices: number;
  activeLeads: number;
}

export async function fetchMorningBriefing(businessId: string) {
  return apiGetSimple<MorningBriefingData>(
    `/ai/businesses/${encodeURIComponent(businessId)}/briefing/morning`,
  );
}

export interface EodReportData {
  date: string;
  events: number;
  revenueCollected: number;
  bookingsCompleted: number;
  contactsUpdated: number;
}

export async function fetchEodReport(businessId: string) {
  return apiGetSimple<EodReportData>(
    `/ai/businesses/${encodeURIComponent(businessId)}/briefing/eod`,
  );
}

export interface AutopilotRule {
  id: string;
  key: string;
  label: string;
  description: string;
  enabled: boolean;
  category: string;
}

export async function fetchAutopilotRules(businessId: string) {
  return apiGetSimple<AutopilotRule[]>(
    `/ai/businesses/${encodeURIComponent(businessId)}/autopilot-rules`,
  );
}

export async function updateAutopilotRule(
  businessId: string,
  ruleId: string,
  body: { enabled: boolean },
) {
  return apiPut<{ success: boolean }>(
    `/ai/businesses/${encodeURIComponent(businessId)}/autopilot-rules/${encodeURIComponent(ruleId)}`,
    body,
  );
}

/* ── Procurement (Phase 8) ────────────────────────────────────────────── */

export interface ProcurementRequest {
  id: string;
  businessId: string;
  userPrompt: string;
  interpretedNeed: Record<string, unknown> | null;
  recommendedPackages: unknown[] | null;
  brief: Record<string, unknown> | null;
  estimatedBudget: Record<string, unknown> | null;
  status: string;
  priority: string | null;
  internalNotes: string | null;
  supplierConnectionId: string | null;
  purchaseOrderId: string | null;
  poIssuedAt: string | null;
  vendorAcknowledgedAt: string | null;
  fulfilledAt: string | null;
  invoicedAt: string | null;
  submittedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export async function fetchProcurementRequests(businessId: string) {
  return apiGetSimple<ProcurementRequest[]>(`/procurement/businesses/${encodeURIComponent(businessId)}`);
}

export async function fetchProcurementRequest(businessId: string, id: string) {
  return apiGetSimple<ProcurementRequest>(`/procurement/businesses/${encodeURIComponent(businessId)}/${encodeURIComponent(id)}`);
}

export async function createProcurementRequest(
  businessId: string,
  body: { userPrompt: string; priority?: string; estimatedBudget?: Record<string, unknown> },
) {
  return apiPost<ProcurementRequest>({
    path: `/procurement/businesses/${encodeURIComponent(businessId)}`,
    body,
  });
}

export async function updateProcurementRequest(
  businessId: string,
  id: string,
  body: { status?: string; priority?: string; internalNotes?: string },
) {
  return apiPatch<ProcurementRequest>(
    `/procurement/businesses/${encodeURIComponent(businessId)}/${encodeURIComponent(id)}`,
    body,
  );
}

export async function submitProcurementRequest(businessId: string, id: string) {
  return apiPost<ProcurementRequest>({
    path: `/procurement/businesses/${encodeURIComponent(businessId)}/${encodeURIComponent(id)}/submit`,
    body: {},
  });
}

export async function downloadReconciliationReportCsv(businessId: string, id: string): Promise<void> {
  const url = `${API_BASE}${finBase(businessId)}/reconciliations/${encodeURIComponent(id)}/report.csv`;
  const res = await fetchWithAuthRetry(url, { method: 'GET', headers: getAuthHeaders() });
  if (!res.ok) throw new Error(`Download failed (${res.status})`);
  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  try {
    const a = document.createElement('a');
    a.href = objectUrl;
    a.download = `reconciliation-${id}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  } finally {
    setTimeout(() => URL.revokeObjectURL(objectUrl), 0);
  }
}

// ── Product Cost Profile ───────────────────────────────────────────────────

export interface DocumentTemplate {
  id: string;
  type: string;
  name: string;
  isDefault: boolean;
}

export async function fetchDocumentTemplates(businessId?: string) {
  const bid = businessId ?? selectedBusinessId();
  return apiGetSimple<{
    templates: DocumentTemplate[];
    branding: { primaryColor?: string; secondaryColor?: string; logoUrl?: string; invoiceTemplate?: string; quoteTemplate?: string };
  }>(`/commerce/businesses/${encodeURIComponent(bid)}/document-templates`);
}

export async function setDocumentTemplate(
  body: { invoiceTemplate?: 'classic' | 'modern' | 'minimal'; quoteTemplate?: 'classic' | 'modern' | 'minimal' },
  businessId?: string,
) {
  const bid = businessId ?? selectedBusinessId();
  return apiPatch<{
    success: boolean;
    invoiceTemplate?: string;
    quoteTemplate?: string;
  }>(`/commerce/businesses/${encodeURIComponent(bid)}/document-templates`, body);
}

export async function uploadGeneratedDocument(businessId: string, input: {
  entityType: string;
  entityId: string;
  fileName: string;
  mimeType: string;
  contentBase64: string;
  contentFormat: 'binary' | 'html';
}): Promise<ApiResult<{
  generatedDocumentId: string;
  driveFileId: string;
  webViewLink: string;
}>> {
  return apiPost({
    path: `/drive/businesses/${encodeURIComponent(businessId)}/generated-documents`,
    body: input,
  });
}

export async function listGeneratedDocuments(businessId: string, params?: {
  entityType?: string;
  entityId?: string;
  limit?: number;
  offset?: number;
}): Promise<ApiResult<Array<{
  id: string;
  businessId: string;
  entityType: string;
  entityId: string;
  driveFileId: string;
  fileName: string;
  mimeType: string;
  folderPath: string;
  generatedAt: string;
}>>> {
  const qs = new URLSearchParams();
  if (params?.entityType) qs.append('entityType', params.entityType);
  if (params?.entityId) qs.append('entityId', params.entityId);
  if (params?.limit) qs.append('limit', String(params.limit));
  if (params?.offset) qs.append('offset', String(params.offset));
  const query = qs.toString() ? `?${qs.toString()}` : '';
  return apiGet(`/drive/businesses/${encodeURIComponent(businessId)}/generated-documents${query}`);
}

// ── Procurement ────────────────────────────────────────────────────────────

export async function approveProcurementRequest(businessId: string, requestId: string) {
  return apiPostSimple<ProcurementRequest>(
    `/procurement/businesses/${encodeURIComponent(businessId)}/${encodeURIComponent(requestId)}/approve`,
    {},
  );
}

export async function rejectProcurementRequest(businessId: string, requestId: string, reason?: string) {
  return apiPostSimple<ProcurementRequest>(
    `/procurement/businesses/${encodeURIComponent(businessId)}/${encodeURIComponent(requestId)}/reject`,
    { reason },
  );
}

export async function fetchProcurementStats(businessId: string) {
  return apiGetSimple<{
    total: number;
    byStatus: Record<string, number>;
    byPriority: Record<string, number>;
    byCategory: Record<string, number>;
    averageBudget: number;
    totalBudget: number;
    pendingApprovals: number;
  }>(`/procurement/businesses/${encodeURIComponent(businessId)}/stats`);
}

export async function fetchProcurementSuppliers(businessId: string) {
  return apiGetSimple<Array<{ id: string; displayName: string; providerType: string; connectionHealth: string; lastSyncAt: string | null }>>(
    `/procurement/businesses/${encodeURIComponent(businessId)}/suppliers`,
  );
}

export async function selectProcurementVendor(businessId: string, requestId: string, supplierConnectionId: string | null) {
  return apiPostSimple<ProcurementRequest>(
    `/procurement/businesses/${encodeURIComponent(businessId)}/${encodeURIComponent(requestId)}/vendor`,
    { supplierConnectionId },
  );
}

export async function issueProcurementPO(businessId: string, requestId: string) {
  return apiPostSimple<ProcurementRequest & { purchaseOrder?: { id: string; poNumber: string } }>(
    `/procurement/businesses/${encodeURIComponent(businessId)}/${encodeURIComponent(requestId)}/issue-po`,
    {},
  );
}

export async function acknowledgeProcurementVendor(businessId: string, requestId: string) {
  return apiPostSimple<ProcurementRequest>(
    `/procurement/businesses/${encodeURIComponent(businessId)}/${encodeURIComponent(requestId)}/acknowledge`,
    {},
  );
}

export async function fulfillProcurementRequest(businessId: string, requestId: string) {
  return apiPostSimple<ProcurementRequest>(
    `/procurement/businesses/${encodeURIComponent(businessId)}/${encodeURIComponent(requestId)}/fulfill`,
    {},
  );
}

export async function invoiceProcurementRequest(businessId: string, requestId: string) {
  return apiPostSimple<ProcurementRequest>(
    `/procurement/businesses/${encodeURIComponent(businessId)}/${encodeURIComponent(requestId)}/invoice`,
    {},
  );
}

// ─── STRUCTURE MODULE ───

export interface ContentRequest {
  id: string;
  businessId: string;
  requestedBy: string;
  source: string;
  status: ContentRequestStatus;
  contentTypes: string[];
  businessGoal: string;
  targetAudience?: string | null;
  offer?: string | null;
  productOrService?: string | null;
  branch?: string | null;
  tone?: string | null;
  dueDate?: string | null;
  priority: string;
  requiredInputs: string[];
  attachedAssetIds: string[];
  assignedTeamMemberIds: string[];
  googleDriveFolderId?: string | null;
  deliveryFileIds: string[];
  approvalRequired: boolean;
  approvedBy?: string | null;
  invoiceOnDelivery?: boolean;
  invoiceId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export type ContentRequestStatus =
  | "draft"
  | "submitted"
  | "assigned"
  | "in_production"
  | "internal_review"
  | "user_review"
  | "approved"
  | "uploaded_to_drive"
  | "delivered"
  | "cancelled";

export interface ContentRequestPipeline {
  counts: Record<ContentRequestStatus, number>;
}

export interface ContentDeliveryStatus {
  requestId: string;
  status: string;
  packages: Array<{
    id: string;
    destinationType: string;
    destinationFolderId: string;
    status: string;
    uploadedFileIds: string[];
    deliveredAt?: string;
  }>;
}

export async function fetchContentRequests(
  businessId: string,
  opts?: { status?: string; limit?: number; offset?: number }
) {
  const params = new URLSearchParams();
  if (opts?.status) params.set("status", opts.status);
  if (opts?.limit) params.set("limit", String(opts.limit));
  if (opts?.offset) params.set("offset", String(opts.offset));
  return apiGetSimple<ContentRequest[]>(
    `/businesses/${encodeURIComponent(businessId)}/content-requests?${params.toString()}`
  );
}

export async function fetchContentRequestPipeline(businessId: string) {
  return apiGetSimple<ContentRequestPipeline>(
    `/businesses/${encodeURIComponent(businessId)}/content-requests/pipeline`
  );
}

export async function fetchContentRequest(businessId: string, requestId: string) {
  return apiGetSimple<ContentRequest>(
    `/businesses/${encodeURIComponent(businessId)}/content-requests/${encodeURIComponent(requestId)}`
  );
}

export async function createContentRequest(
  businessId: string,
  data: {
    source: string;
    contentTypes: string[];
    businessGoal: string;
    targetAudience?: string;
    offer?: string;
    productOrService?: string;
    branch?: string;
    tone?: string;
    dueDate?: string;
    priority?: string;
    requiredInputs?: string[];
    attachedAssetIds?: string[];
    approvalRequired?: boolean;
    invoiceOnDelivery?: boolean;
  }
) {
  return apiPostSimple<ContentRequest>(
    `/businesses/${encodeURIComponent(businessId)}/content-requests`,
    data
  );
}

export async function updateContentRequest(
  businessId: string,
  requestId: string,
  data: Partial<Omit<ContentRequest, "id" | "businessId" | "createdAt" | "updatedAt">>
) {
  return apiPatch<ContentRequest>(
    `/businesses/${encodeURIComponent(businessId)}/content-requests/${encodeURIComponent(requestId)}`,
    data
  );
}

export async function submitContentRequest(businessId: string, requestId: string) {
  return apiPostSimple<ContentRequest>(
    `/businesses/${encodeURIComponent(businessId)}/content-requests/${encodeURIComponent(requestId)}/submit`,
    {}
  );
}

export async function assignContentRequest(
  businessId: string,
  requestId: string,
  teamMemberIds: string[]
) {
  return apiPostSimple<ContentRequest>(
    `/businesses/${encodeURIComponent(businessId)}/content-requests/${encodeURIComponent(requestId)}/assign`,
    { teamMemberIds }
  );
}

export async function startContentProduction(businessId: string, requestId: string) {
  return apiPostSimple<ContentRequest>(
    `/businesses/${encodeURIComponent(businessId)}/content-requests/${encodeURIComponent(requestId)}/start-production`,
    {}
  );
}

export async function submitForReview(
  businessId: string,
  requestId: string,
  comment?: string
) {
  return apiPostSimple<ContentRequest>(
    `/businesses/${encodeURIComponent(businessId)}/content-requests/${encodeURIComponent(requestId)}/submit-for-review`,
    { comment }
  );
}

export async function reviewContentRequest(
  businessId: string,
  requestId: string,
  data: { approved: boolean; comment?: string }
) {
  return apiPostSimple<ContentRequest>(
    `/businesses/${encodeURIComponent(businessId)}/content-requests/${encodeURIComponent(requestId)}/review`,
    data
  );
}

export async function uploadDeliverables(
  businessId: string,
  requestId: string,
  data: { fileIds: string[]; comment?: string }
) {
  return apiPostSimple<ContentRequest>(
    `/businesses/${encodeURIComponent(businessId)}/content-requests/${encodeURIComponent(requestId)}/upload-deliverables`,
    data
  );
}

export async function deliverContentRequest(businessId: string, requestId: string) {
  return apiPostSimple<ContentRequest>(
    `/businesses/${encodeURIComponent(businessId)}/content-requests/${encodeURIComponent(requestId)}/deliver`,
    {}
  );
}

export async function deleteContentRequest(businessId: string, requestId: string) {
  return apiDelete<ContentRequest>(
    `/businesses/${encodeURIComponent(businessId)}/content-requests/${encodeURIComponent(requestId)}`
  );
}

export async function generateInvoiceFromContentRequest(businessId: string, requestId: string) {
  return apiPostSimple<Invoice>(
    `/businesses/${encodeURIComponent(businessId)}/content-requests/${encodeURIComponent(requestId)}/generate-invoice`,
    {}
  );
}

export async function createDriveFolder(
  businessId: string,
  requestId: string,
  parentFolderId?: string
) {
  return apiPostSimple<{ folderId: string; folderUrl: string }>(
    `/businesses/${encodeURIComponent(businessId)}/content-requests/${encodeURIComponent(requestId)}/drive-folder`,
    { parentFolderId }
  );
}

export async function createDriveDoc(
  businessId: string,
  requestId: string,
  title: string
) {
  return apiPostSimple<{ docId: string; docUrl: string }>(
    `/businesses/${encodeURIComponent(businessId)}/content-requests/${encodeURIComponent(requestId)}/drive-doc`,
    { title }
  );
}

export async function fetchContentDeliveryStatus(businessId: string, requestId: string) {
  return apiGetSimple<ContentDeliveryStatus>(
    `/businesses/${encodeURIComponent(businessId)}/content-requests/${encodeURIComponent(requestId)}/delivery-status`
  );
}

// ─── Approvals ───────────────────────────────────────────────────────────────

export interface CallLog {
  id: string;
  businessId: string;
  contactId: string;
  taskId?: string | null;
  callerId: string;
  scheduledAt: string;
  completedAt?: string | null;
  duration?: number | null;
  outcome?: string | null;
  script?: string | null;
  notes?: string | null;
  recordingUrl?: string | null;
  followUpTaskId?: string | null;
  reminderMinutesBefore?: number;
  createdAt: string;
  updatedAt: string;
}

// ─── Call Tasks ──────────────────────────────────────────────────────────────

export interface CallLog {
  id: string;
  businessId: string;
  contactId: string;
  taskId?: string | null;
  callerId: string;
  scheduledAt: string;
  completedAt?: string | null;
  duration?: number | null;
  outcome?: string | null;
  script?: string | null;
  notes?: string | null;
  recordingUrl?: string | null;
  followUpTaskId?: string | null;
  reminderMinutesBefore?: number;
  createdAt: string;
  updatedAt: string;
}

export async function fetchCallLogs(
  businessId: string,
  opts?: { contactId?: string; status?: string; date?: string }
) {
  const params = new URLSearchParams();
  if (opts?.contactId) params.set("contactId", opts.contactId);
  if (opts?.status) params.set("status", opts.status);
  if (opts?.date) params.set("date", opts.date);
  return apiGetSimple<CallLog[]>(
    `/businesses/${encodeURIComponent(businessId)}/calls?${params.toString()}`
  );
}

export async function fetchScheduledCalls(businessId: string, date?: string) {
  const params = date ? `?date=${encodeURIComponent(date)}` : "";
  return apiGetSimple<CallLog[]>(
    `/businesses/${encodeURIComponent(businessId)}/calls/scheduled/today${params}`
  );
}

export async function fetchCallLog(businessId: string, callId: string) {
  return apiGetSimple<CallLog>(
    `/businesses/${encodeURIComponent(businessId)}/calls/${encodeURIComponent(callId)}`
  );
}

export async function fetchCallLogById(businessId: string, callId: string) {
  return fetchCallLog(businessId, callId);
}

export async function createCallTask(
  businessId: string,
  data: {
    contactId: string;
    scheduledAt: string;
    script?: string;
    notes?: string;
    reminderMinutesBefore?: number;
  }
) {
  return apiPostSimple<CallLog>(
    `/businesses/${encodeURIComponent(businessId)}/calls`,
    data
  );
}

export async function completeCallTask(
  businessId: string,
  callId: string,
  data: {
    outcome: string;
    duration?: number;
    notes?: string;
    recordingUrl?: string;
    followUpRequired?: boolean;
  }
) {
  return apiPostSimple<CallLog>(
    `/businesses/${encodeURIComponent(businessId)}/calls/${encodeURIComponent(callId)}/complete`,
    data
  );
}

export async function generateCallScript(
  businessId: string,
  callId: string
): Promise<{
  greeting: string;
  talkingPoints: string[];
  ask: string;
  close: string;
  durationEstimate: number;
}> {
  const res = await apiPostSimple<{
    greeting: string;
    talkingPoints: string[];
    ask: string;
    close: string;
    durationEstimate: number;
  }>(
    `/businesses/${encodeURIComponent(businessId)}/calls/${encodeURIComponent(callId)}/generate-script`,
    {}
  );
  if (res.error) throw new Error(res.error);
  return res.data!;
}

export async function createFollowUpCallTask(
  businessId: string,
  callId: string,
  scheduledAt: string,
  script?: string
) {
  return apiPostSimple<CallLog>(
    `/businesses/${encodeURIComponent(businessId)}/calls/${encodeURIComponent(callId)}/follow-up`,
    { scheduledAt, script }
  );
}

export async function updateCallTask(
  businessId: string,
  callId: string,
  data: Partial<{
    scheduledAt: string;
    script: string;
    notes: string;
    reminderMinutesBefore: number;
  }>
) {
  return apiPatch<CallLog>(
    `/businesses/${encodeURIComponent(businessId)}/calls/${encodeURIComponent(callId)}`,
    data
  );
}

export async function deleteCallTask(businessId: string, callId: string) {
  return apiDelete<CallLog>(
    `/businesses/${encodeURIComponent(businessId)}/calls/${encodeURIComponent(callId)}`
  );
}
