import { API_BASE, getAuthHeaders } from "../api";
import { namesNoBusiness, noBusinessSelected } from "../api/_defaults";
import { apiGetSimple, type ApiResult, apiPost, apiGet, apiPostSimple, fetchWithAuthRetry, apiPut } from "./transport";

// ---
// AI BUSINESS OFFICE — Copilot, Governance, Approvals, Execution Logs
// ---

export interface AiBusinessGraph {
  businessName: string;
  contactsCount: number;
  recentContacts: Array<{ id: string; name: string }>;
  activeInvoiceCount: number;
  revenueThisMonth: number;
  upcomingBookings: number;
  activeCampaigns: number;
  activeProjects: number;
  recentExpenses: number;
  activePlaybooks: number;
  [key: string]: unknown;
}

export interface AiParsedIntent {
  objective: string;
  rawInput: string;
  urgency: string;
  scope: string[];
  modules: string[];

  toolCalls: Array<{ name: string; arguments: Record<string, unknown> }>;
  clarificationNeeded: boolean;
  clarificationMessage?: string;
}

export interface AiPlanStep {
  id: string;
  order: number;
  status: string;
  toolName: string | null;
  module: string | null;
  action: string;
  description: string | null;
  riskTier: number;
  requiresApproval: boolean;
  dependsOn: string[];

  inputPayload: Record<string, unknown> | null;

  outputResult: Record<string, unknown> | null;
  expectedBenefit: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}

export interface AiPlan {
  id: string;
  businessId: string;
  userId: string | null;
  status: string;
  objective: string;
  rawInput: string | null;
  urgency: string;
  scope: string[];
  modules: string[];
  maxRiskTier: number;
  steps: AiPlanStep[];
  createdAt: string;
  updatedAt: string;
  startedAt: string | null;
  completedAt: string | null;
}

export interface AiApprovalItem {
  id: string;
  businessId: string;
  toolName: string;
  title: string;
  description: string | null;
  rationale: string | null;
  riskTier: number;
  status: string;

  inputPayload: Record<string, unknown> | null;
  resolvedByUserId: string | null;
  resolution: string | null;
  resolvedAt: string | null;
  planId: string | null;
  planStepId: string | null;
  createdAt: string;
}

export interface AiExecutionLogEntry {
  id: string;
  businessId: string;
  userId: string | null;
  action: string;
  toolName: string | null;
  module: string | null;
  riskTier: number;
  mode: string;
  actor: string;
  rationale: string | null;
  inputSummary: unknown;
  outputSummary: unknown;
  success: boolean;
  errorMessage: string | null;
  durationMs: number | null;
  planId: string | null;
  planStepId: string | null;
  createdAt: string;
}

export interface AiExecutionStats {
  period: { days: number; since: string };
  totalActions: number;
  successRate: number;
  byModule: Array<{ module: string; count: number }>;
  byMode: Array<{ mode: string; count: number }>;
}

export interface AiAutonomySettings {
  mode: 'advisory' | 'assisted' | 'pro_auto' | 'autopilot' | 'restricted';
  maxAutoTier: number;
  blockedTools: string[];
  blockedModules: string[];
}

export async function fetchAiGraph(businessId: string): Promise<ApiResult<AiBusinessGraph>> {
  return apiGetSimple<AiBusinessGraph>(`/ai/businesses/${encodeURIComponent(businessId)}/ai/graph`);
}

export async function parseAiIntent(businessId: string, input: string): Promise<ApiResult<AiParsedIntent>> {
  return apiPost<AiParsedIntent>({
    path: `/ai/businesses/${encodeURIComponent(businessId)}/ai/intent`,
    body: { input },
  });
}

export async function createAiPlan(businessId: string, input: string): Promise<ApiResult<{ intent: AiParsedIntent; plan: AiPlan | null; clarificationNeeded: boolean }>> {
  return apiPost<{ intent: AiParsedIntent; plan: AiPlan | null; clarificationNeeded: boolean }>({
    path: `/ai/businesses/${encodeURIComponent(businessId)}/ai/plan`,
    body: { input },
  });
}

export async function fetchAiPlans(businessId: string): Promise<ApiResult<AiPlan[]>> {
  return apiGetSimple<AiPlan[]>(`/ai/businesses/${encodeURIComponent(businessId)}/ai/plans`);
}

export async function fetchAiPlan(businessId: string, planId: string): Promise<ApiResult<AiPlan>> {
  return apiGetSimple<AiPlan>(`/ai/businesses/${encodeURIComponent(businessId)}/ai/plans/${encodeURIComponent(planId)}`);
}

export async function approveAiPlan(businessId: string, planId: string): Promise<ApiResult<AiPlan>> {
  return apiPost<AiPlan>({
    path: `/ai/businesses/${encodeURIComponent(businessId)}/ai/plans/${encodeURIComponent(planId)}/approve`,
    body: {},
  });
}

export async function executeFlowPlan(businessId: string, planId: string): Promise<ApiResult<{ planId: string; status: string; stepsExecuted: number; stepsFailed: number; stepsSkipped: number }>> {
  return apiPost<{ planId: string; status: string; stepsExecuted: number; stepsFailed: number; stepsSkipped: number }>({
    path: `/ai/businesses/${encodeURIComponent(businessId)}/flow/execute-plan/${encodeURIComponent(planId)}`,
    body: {},
  });
}

export interface GraphEntityLink {
  fromType: string;
  fromId: string;
  toType: string;
  toId: string;
  relation: string;

  meta?: Record<string, unknown>;
}

export interface GraphContactSummary {
  id: string;
  name: string;
  email: string | null;
  status: string;
  revenue: number;
  invoiceIds: string[];
  bookingIds: string[];
  projectIds: string[];
}

export interface GraphInvoiceSummary {
  id: string;
  number: string | null;
  status: string;
  total: number;
  dueDate: string | null;
  contactId: string | null;
  contactName: string | null;
}

export interface GraphProductSummary {
  id: string;
  name: string;
  price: number;
  category: string;
  isActive: boolean;
  serviceId: string | null;
  storefrontListed: boolean;
}

export interface BusinessGraphSnapshot {
  businessId: string;
  timestamp: string;
  business: {
    name: string;
    industry: string | null;
    archetype: string | null;
    revenueModel: string | null;
    currency: string;
    stage: string | null;
    teamSize: string | null;
  };
  contacts: {
    total: number;
    byStatus: Record<string, number>;
    recentCount: number;
    staleLeadCount: number;
    topClients: Array<{ id: string; name: string; revenue: number }>;
  };
  revenue: {
    totalCollected: number;
    outstandingAmount: number;
    outstandingCount: number;
    overdueCount: number;
    overdueAmount: number;
    monthlyRevenue: number;
    averageInvoiceValue: number;
  };
  bookings: {
    upcomingCount: number;
    completedThisMonth: number;
    cancelledThisMonth: number;
    utilizationRate: number;
  };
  expenses: {
    totalThisMonth: number;
    topCategories: Array<{ name: string; amount: number }>;
    budgetUtilization: number;
  };
  projects: {
    activeCount: number;
    overdueTaskCount: number;
    completionRate: number;
  };
  content: {
    draftPostCount: number;
    scheduledPostCount: number;
    draftCampaignCount: number;
  };
  automations: {
    activeCount: number;
    disabledCount: number;
    totalRuns: number;
  };
  storefront: {
    activeProductCount: number;
    averagePrice: number;
  };
  momentumScore: number;
  healthIndicators: Array<{ area: string; status: 'good' | 'warning' | 'critical'; detail: string }>;
  links: GraphEntityLink[];
  entities: {
    topContacts: GraphContactSummary[];
    overdueInvoices: GraphInvoiceSummary[];
    catalogProducts: GraphProductSummary[];
  };
}

export interface GraphResponse {
  snapshot: BusinessGraphSnapshot;
  generatedAt: string;
  linkCount: number;
  entityCounts: {
    topContacts: number;
    overdueInvoices: number;
    catalogProducts: number;
  };
}

export interface ActionPlanResponse {
  intent: AiParsedIntent;
  plan: AiPlan | null;
  clarificationNeeded: boolean;
  goal?: string;
  findings?: string[];
  riskAssessment?: {
    maxTier: number;
    requiresApproval: boolean;
    affectedModules: string[];
    estimatedImpact: string;
  };
}

export interface ActionExecuteResponse {
  success: boolean;
  blocked?: boolean;
  requiresApproval?: boolean;
  approvalId?: string;
  /** The action boundary holds the step for a confirmation (V1-31b CR-5). */
  requiresConfirmation?: boolean;
  confirmationId?: string;
  result?: unknown;
  changedEntities?: string[];
  followOnSuggestions?: string[];
  tier: number;
  reason?: string;
  error?: string;
}

export interface ActionQueueItem {
  id: string;
  /**
   * 'approved_step' (D-70): a stored plan step whose approval item a member approved and that has
   * not run yet; listed only for a member who may run it, with its stored planId and planStepId.
   */
  type: 'pending_approval' | 'executed' | 'scheduled' | 'approved_step';
  toolName: string;
  title: string;
  description: string | null;
  riskTier: number;
  module: string | null;
  status: 'pending' | 'approved' | 'scheduled' | 'active' | 'completed' | 'failed';
  createdAt: string;
  affectedEntities: string[];
  /** On an 'approved_step' item: the stored plan and step the Run action executes, by id. */
  planId?: string;
  planStepId?: string;
  approvalId?: string;
}

export interface ActionQueueResponse {
  items: ActionQueueItem[];
  counts: {
    pending: number;
    approved?: number;
    scheduled: number;
    active: number;
    completed: number;
    failed: number;
  };
  plans: unknown;
}

export interface AutopilotCoverageModule {
  module: string;
  coveragePct: number;
  automatedCount: number;
  totalProcesses: number;
}

export interface AutopilotCoverageResponse {
  overallCoverage: number;
  modules: AutopilotCoverageModule[];
  gaps: Array<{ module: string; gap: string; severity: 'high' | 'medium' | 'low' }>;
  governance: {
    mode: string;
    maxAutoTier: number;
    blockedToolCount: number;
    blockedModuleCount: number;
  };
  activity: {
    executionsLast7Days: number;
    pendingApprovals: number;
    activeFlows: number;
    disabledFlows: number;
  };
}

export async function fetchBusinessGraph(businessId: string, refresh?: boolean): Promise<ApiResult<GraphResponse>> {
  const qs = refresh ? '?refresh=true' : '';
  return apiGetSimple<GraphResponse>(`/graph/business/${encodeURIComponent(businessId)}${qs}`);
}

export async function planAction(businessId: string, input: string): Promise<ApiResult<ActionPlanResponse>> {
  return apiPost<ActionPlanResponse>({
    path: `/actions/businesses/${encodeURIComponent(businessId)}/plan`,
    body: { input },
  });
}

/**
 * Since V1-31b the server executes only a stored plan step (planId and
 * planStepId); a toolName or args sent beside them are ignored, and without
 * them the request is refused 400. Prefer executePlanStep.
 */
export async function executeAction(
  businessId: string,
  toolName: string,

  args: Record<string, unknown>,
  planId?: string,
  planStepId?: string,
): Promise<ApiResult<ActionExecuteResponse>> {
  return apiPost<ActionExecuteResponse>({
    path: `/actions/businesses/${encodeURIComponent(businessId)}/execute`,
    body: { toolName, args, planId, planStepId },
  });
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
 * How a planned action ended: every stored step ran ('completed'); a step is
 * waiting for an approval or a confirmation ('queued'); governance blocked a
 * step ('blocked'); a request or a step failed ('failed'); or the planner needs
 * the request clarified and nothing ran ('clarify').
 */
export type PlannedActionOutcome = 'completed' | 'queued' | 'blocked' | 'failed' | 'clarify';

export interface PlannedActionResult {
  outcome: PlannedActionOutcome;
  planId?: string;
  /** What each executed step answered, in order, up to the one that stopped the run. */
  results: ActionExecuteResponse[];
  reason?: string;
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

export async function fetchActionQueue(businessId: string, status?: string, limit?: number): Promise<ApiResult<ActionQueueResponse>> {
  const params = new URLSearchParams();
  if (status) params.set('status', status);
  if (limit) params.set('limit', String(limit));
  const qs = params.toString();
  return apiGetSimple<ActionQueueResponse>(`/actions/businesses/${encodeURIComponent(businessId)}/queue${qs ? `?${qs}` : ''}`);
}

export async function fetchAutopilotCoverage(businessId: string): Promise<ApiResult<AutopilotCoverageResponse>> {
  return apiGetSimple<AutopilotCoverageResponse>(`/autopilot/businesses/${encodeURIComponent(businessId)}/coverage`);
}

export async function fetchAiExecutionLogs(
  businessId: string,
  filters?: { module?: string; toolName?: string; limit?: number; offset?: number },
): Promise<ApiResult<AiExecutionLogEntry[]>> {
  const params = new URLSearchParams();
  if (filters?.module) params.set('module', filters.module);
  if (filters?.toolName) params.set('toolName', filters.toolName);
  if (filters?.limit) params.set('limit', String(filters.limit));
  if (filters?.offset) params.set('offset', String(filters.offset));
  const qs = params.toString();
  const res = await apiGetSimple<{ logs: AiExecutionLogEntry[]; total: number; limit: number; offset: number }>(`/ai/businesses/${encodeURIComponent(businessId)}/ai/execution-logs${qs ? `?${qs}` : ''}`);
  if (res.data) return { data: res.data.logs, error: null };
  return { data: null, error: res.error };
}

export async function fetchAiExecutionStats(businessId: string, days?: number): Promise<ApiResult<AiExecutionStats>> {
  const qs = days ? `?days=${days}` : '';
  return apiGetSimple<AiExecutionStats>(`/ai/businesses/${encodeURIComponent(businessId)}/ai/execution-stats${qs}`);
}

export async function fetchAiPendingApprovals(businessId: string): Promise<ApiResult<AiApprovalItem[]>> {
  return apiGetSimple<AiApprovalItem[]>(`/ai/businesses/${encodeURIComponent(businessId)}/ai/approvals`);
}

export async function fetchAiApprovalHistory(businessId: string, limit?: number): Promise<ApiResult<AiApprovalItem[]>> {
  const qs = limit ? `?limit=${limit}` : '';
  return apiGetSimple<AiApprovalItem[]>(`/ai/businesses/${encodeURIComponent(businessId)}/ai/approvals/history${qs}`);
}

export async function resolveAiApproval(
  businessId: string,
  approvalId: string,
  resolution: 'approved' | 'rejected' | 'deferred',
): Promise<ApiResult<AiApprovalItem>> {
  return apiPost<AiApprovalItem>({
    path: `/ai/businesses/${encodeURIComponent(businessId)}/ai/approvals/${encodeURIComponent(approvalId)}/resolve`,
    body: { resolution },
  });
}

export async function resolveAiApprovalsBatch(
  businessId: string,
  approvalIds: string[],
  resolution: 'approved' | 'rejected',
): Promise<ApiResult<{ succeeded: number; failed: number; total: number }>> {
  return apiPost<{ succeeded: number; failed: number; total: number }>({
    path: `/ai/businesses/${encodeURIComponent(businessId)}/ai/approvals/batch-resolve`,
    body: { approvalIds, resolution },
  });
}

export async function fetchAgentHealth(businessId: string) {
  return apiGet<{
    businessId: string;
    timestamp: string;
    plans: { total: number; executing: number; stalled: number; failed: number; completedToday: number };
    loops: { total: number; healthy: number; unhealthy: number; lastRuns: Array<{ loopId: string; loopType: string; lastRunAt: string | null; status: string }> };
    approvals: { pending: number; escalated: number; oldestPendingMinutes: number };
    actions: { totalToday: number; failedToday: number; successRate: number };
  }>(`/ai/businesses/${encodeURIComponent(businessId)}/ai/health`);
}

export async function fetchUndoableActions(businessId: string) {
  return apiGetSimple<{ actions: Array<{ id: string; actionType: string; entityType: string; entityId: string; createdAt: string; canUndo: boolean }> }>(
    `/ai/businesses/${encodeURIComponent(businessId)}/agent/undo`,
  );
}

export async function undoAction(businessId: string, undoId: string) {
  return apiPostSimple<{ success: boolean; message: string; restored?: Record<string, unknown> }>(
    `/ai/businesses/${encodeURIComponent(businessId)}/agent/undo/${encodeURIComponent(undoId)}`,
    {},
  );
}

export async function fetchAgentTriggers(businessId: string) {
  return apiGetSimple<Array<{ id: string; name: string; eventPattern: string; enabled: boolean; autoExecute: boolean; maxRiskTier: number; objective: string }>>(
    `/ai/businesses/${encodeURIComponent(businessId)}/agent/triggers`,
  );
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

export async function fetchDetectedPatterns(businessId: string) {
  return apiGetSimple<{ patterns: Array<{ id: string; type: string; description: string; confidence: number; detectedAt: string }> }>(
    `/ai/businesses/${encodeURIComponent(businessId)}/agent/patterns`,
  );
}

export async function scanPatterns(businessId: string) {
  return apiPostSimple<{ patterns: Array<{ type: string; description: string; confidence: number }> }>(
    `/ai/businesses/${encodeURIComponent(businessId)}/agent/patterns/scan`,
    {},
  );
}

export interface ProAutoInsight {
  id: string;
  category: string;
  severity: 'critical' | 'warning' | 'info' | 'opportunity';
  title: string;
  description: string;
  metric?: string;
  suggestedAction?: string;
  suggestedTool?: string;
  riskTier: number;
  module: string;
  timestamp: string;
  escalated?: boolean;
}

export async function fetchProAutoInsights(businessId: string): Promise<ApiResult<{ insights: ProAutoInsight[] }>> {
  return apiGetSimple<{ insights: ProAutoInsight[] }>(`/ai/businesses/${encodeURIComponent(businessId)}/ai/monitoring/insights`);
}

export interface ChatSuggestion {
  id: string;
  category: string;
  title: string;
  message: string;
  actions: Array<{ label: string; value: string; toolName?: string; args?: Record<string, unknown> }>;
  severity: 'critical' | 'warning' | 'opportunity' | 'info';
  metric?: string;
  createdAt: string;
}

export async function fetchSuggestions(businessId: string): Promise<ApiResult<ChatSuggestion[]>> {
  return apiGetSimple<ChatSuggestion[]>(`/ai/businesses/${encodeURIComponent(businessId)}/ai/suggestions`);
}

export async function refreshSuggestions(businessId: string): Promise<ApiResult<{ suggestions: ChatSuggestion[]; count: number }>> {
  return apiPostSimple<{ suggestions: ChatSuggestion[]; count: number }>(`/ai/businesses/${encodeURIComponent(businessId)}/ai/suggestions/refresh`, {});
}

export async function dismissSuggestion(businessId: string, suggestionId: string): Promise<ApiResult<{ dismissed: boolean }>> {
  return apiPostSimple<{ dismissed: boolean }>(`/ai/businesses/${encodeURIComponent(businessId)}/ai/suggestions/${encodeURIComponent(suggestionId)}/dismiss`, {});
}

export async function blockSuggestionCategory(businessId: string, category: string): Promise<ApiResult<{ blocked: boolean }>> {
  return apiPostSimple<{ blocked: boolean }>(`/ai/businesses/${encodeURIComponent(businessId)}/ai/suggestions/${encodeURIComponent(category)}/block`, {});
}

export interface WorkspaceRecommendation {
  id: string;
  type: 'action' | 'insight' | 'risk' | 'opportunity';
  priority: 'high' | 'medium' | 'low';
  title: string;
  description: string;
  explanation?: string;
  sourceModule: string;
  targetModule: string;
  actionLabel?: string;
  actionRoute?: string;
  severity: number;
}

export async function fetchWorkspaceRecommendations(businessId: string, module: string): Promise<ApiResult<WorkspaceRecommendation[]>> {
  return apiGetSimple<WorkspaceRecommendation[]>(`/ai/businesses/${encodeURIComponent(businessId)}/ai/workspace-recommendations?module=${encodeURIComponent(module)}`);
}

export interface AutomationCoverage {
  overallPct: number;
  modules: Array<{ module: string; coveragePct: number; automatedCount: number; totalProcesses: number }>;
}

export async function fetchAutomationCoverage(businessId: string): Promise<ApiResult<AutomationCoverage>> {
  return apiGetSimple<AutomationCoverage>(`/ai/businesses/${encodeURIComponent(businessId)}/ai/automation-coverage`);
}

export interface CrossModuleLinks {
  invoices: Array<{ id: string; number: string; status: string; amount: number }>;
  bookings: Array<{ id: string; date: string; service: string; status: string }>;
  projects: Array<{ id: string; name: string; status: string }>;
}

export async function fetchCrossModuleLinks(businessId: string, entityType: string, entityId: string): Promise<ApiResult<CrossModuleLinks>> {
  return apiGetSimple<CrossModuleLinks>(`/ai/businesses/${encodeURIComponent(businessId)}/ai/cross-module-links?entityType=${encodeURIComponent(entityType)}&entityId=${encodeURIComponent(entityId)}`);
}

export interface ProfileInterviewMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface ProfileExtraction {
  value: string;
  category: string;
  key: string;
  confidence: number;
  confirmed: boolean;
}

export interface ProfileInterviewState {
  messages: ProfileInterviewMessage[];
  extractedFields: Record<string, ProfileExtraction>;
  pendingConfirmations: ProfileExtraction[];
  completedTopics: string[];
  nextTopic: string | null;
}

export interface ProfileStatus {
  completedTopics: string[];
  remainingTopics: string[];
  totalTopics: number;
  completionPercent: number;
  memories: Array<{ category: string; key: string; value: string; confidence: number }>;
}

export interface ProfileChatResponse {
  reply: string;
  state: ProfileInterviewState;
  pendingExtractions: ProfileExtraction[];
  currentTopicUnlocks: string | null;
}

export async function sendProfileChat(businessId: string, message: string): Promise<ApiResult<ProfileChatResponse>> {
  return apiPostSimple<ProfileChatResponse>(`/ai/businesses/${encodeURIComponent(businessId)}/ai/profile/chat`, { message });
}

export async function confirmProfileExtractions(businessId: string, confirmedKeys?: string[]): Promise<ApiResult<{ saved: number; skipped: number }>> {
  return apiPostSimple<{ saved: number; skipped: number }>(`/ai/businesses/${encodeURIComponent(businessId)}/ai/profile/confirm`, { confirmedKeys });
}

export async function fetchProfileStatus(businessId: string): Promise<ApiResult<ProfileStatus>> {
  return apiGetSimple<ProfileStatus>(`/ai/businesses/${encodeURIComponent(businessId)}/ai/profile/status`);
}

export async function fetchAiGovernance(businessId: string): Promise<ApiResult<AiAutonomySettings>> {
  return apiGetSimple<AiAutonomySettings>(`/ai/businesses/${encodeURIComponent(businessId)}/ai/governance`);
}

export async function updateAiGovernance(
  businessId: string,
  updates: Partial<AiAutonomySettings>,
): Promise<ApiResult<AiAutonomySettings>> {
  return apiPut<AiAutonomySettings>(`/ai/businesses/${encodeURIComponent(businessId)}/ai/governance`, updates);
}
