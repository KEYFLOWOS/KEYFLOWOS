import { z } from "zod";
import { apiGetSimple, apiPostSimple, apiGet, type ApiResult, apiPatch, apiPost, apiDelete } from "./transport";

// === L4 Manager — Operations Dashboard APIs ===

export interface WorkloadEntry {
  userId: string;
  userName: string;
  role: string;
  totalAssignedHours: number;
  calendarHours: number;
  capacityHours: number;
  utilizationPercent: number;
  openTaskCount: number;
  pendingApprovalCount: number;
  contentRequestHours: number;
  skills: string[];
}

export interface WorkloadReport {
  businessId: string;
  generatedAt: string;
  entries: WorkloadEntry[];
  overloaded: WorkloadEntry[];
  underutilized: WorkloadEntry[];
  totalCapacityHours: number;
  totalAssignedHours: number;
}

export interface PrioritizedTask {
  id: string;
  type: string;
  title: string;
  businessId: string;
  score: number;
  revenueImpact: number;
  deadlineProximity: number;
  dependencyScore: number;
  clientTierScore: number;
  aiConfidence: number;
  dueDate: string | null;
  assignedTo: string[];
  recommendedAction: string;
}

export interface CapacityAlert {
  type: string;
  severity: "high" | "medium" | "low";
  businessId: string;
  message: string;
  affectedUserIds: string[];
  affectedEntityIds: string[];
  recommendedAction: string;
}

export interface RebalanceResult {
  success: boolean;
  transfers: Array<{
    taskType: string;
    taskId: string;
    fromUserId: string;
    toUserId: string;
    reason: string;
  }>;
  errors: string[];
}

export async function fetchWorkload(businessId: string) {
  return apiGetSimple<WorkloadReport>(`/ai/businesses/${encodeURIComponent(businessId)}/ai/workload`);
}

export async function fetchPriorities(businessId: string) {
  return apiGetSimple<PrioritizedTask[]>(`/ai/businesses/${encodeURIComponent(businessId)}/ai/priorities`);
}

export async function fetchCapacityAlerts(businessId: string) {
  return apiGetSimple<CapacityAlert[]>(`/ai/businesses/${encodeURIComponent(businessId)}/ai/capacity-alerts`);
}

export async function rebalanceWorkload(businessId: string) {
  return apiPostSimple<RebalanceResult>(`/ai/businesses/${encodeURIComponent(businessId)}/ai/rebalance`, {});
}

// === L4 Manager — AI Settings APIs ===

const skillSchema = z.object({
  id: z.string(),
  name: z.string(),
  category: z.string(),
  description: z.string().nullable().optional(),
  createdAt: z.string().optional(),
});

export type Skill = z.infer<typeof skillSchema>;

const authorityGrantSchema = z.object({
  id: z.string(),
  businessId: z.string(),
  grantorId: z.string(),
  granteeType: z.enum(["KEY", "USER"]),
  granteeId: z.string(),
  scope: z.enum(["tier4_financial", "tier4_publishing", "tier4_operations"]),
  maxAmount: z.number().nullable().optional(),
  validFrom: z.string(),
  validUntil: z.string().nullable().optional(),
  revokedAt: z.string().nullable().optional(),
  createdAt: z.string().optional(),
});

export type AuthorityGrant = z.infer<typeof authorityGrantSchema>;

const teamCapacityMemberSchema = z.object({
  id: z.string(),
  name: z.string(),
  type: z.enum(["membership", "staff"]),
  dailyCapacityHours: z.number().nullable().optional(),
  maxHoursPerWeek: z.number().nullable().optional(),
  hourlyRate: z.number().nullable().optional(),
  skills: z.array(z.object({ id: z.string(), name: z.string(), category: z.string() })),
  utilizationPercent: z.number(),
  assignedHours: z.number(),
});

export type TeamCapacityMember = z.infer<typeof teamCapacityMemberSchema>;

const workloadConfigSchema = z.object({
  capacityHours: z.number(),
  skills: z.array(skillSchema),
  authorityGrants: z.array(authorityGrantSchema),
});

export type WorkloadConfig = z.infer<typeof workloadConfigSchema>;

export async function fetchAiSettings(businessId: string): Promise<ApiResult<WorkloadConfig>> {
  return apiGet(`/ai/businesses/${encodeURIComponent(businessId)}/ai/settings/workload-config`, workloadConfigSchema);
}

export async function updateAiSettings(
  businessId: string,
  membershipId: string,
  data: { dailyCapacityHours?: number; skillIds?: string[] },
): Promise<ApiResult<{ membership: unknown }>> {
  return apiPatch(`/ai/businesses/${encodeURIComponent(businessId)}/ai/settings/workload-config/${encodeURIComponent(membershipId)}`, data);
}

export async function updateStaffAiSettings(
  businessId: string,
  staffId: string,
  data: { maxHoursPerWeek?: number; hourlyRate?: number },
): Promise<ApiResult<{ staff: unknown }>> {
  return apiPatch(`/ai/businesses/${encodeURIComponent(businessId)}/ai/settings/staff-workload-config/${encodeURIComponent(staffId)}`, data);
}

export interface AutonomyProfile {
  id: string;
  businessId: string;
  globalKillSwitch: boolean;
  maxDailyAutoActions: number;
  maxDailySpendTtd: number;
  maxTierWithoutApproval: number;
  notifyOnBlock: boolean;
  createdAt: string;
  updatedAt: string;
}

export async function fetchAutonomyProfile(businessId: string): Promise<ApiResult<AutonomyProfile>> {
  return apiGet(`/api/v1/cortex/autonomy-profile?businessId=${encodeURIComponent(businessId)}`);
}

export async function updateAutonomyProfile(
  businessId: string,
  data: Partial<Omit<AutonomyProfile, "id" | "businessId" | "createdAt" | "updatedAt">>,
): Promise<ApiResult<AutonomyProfile>> {
  return apiPatch(`/api/v1/cortex/autonomy-profile`, { businessId, ...data });
}

export async function fetchSkills(businessId: string): Promise<ApiResult<Skill[]>> {
  return apiGet(`/ai/businesses/${encodeURIComponent(businessId)}/ai/settings/skills`, z.array(skillSchema), []);
}

export async function createSkill(
  businessId: string,
  data: { name: string; category?: string; description?: string },
): Promise<ApiResult<Skill>> {
  return apiPost<Skill>({
    path: `/ai/businesses/${encodeURIComponent(businessId)}/ai/settings/skills`,
    body: data,
  });
}

export async function deleteSkill(businessId: string, id: string): Promise<ApiResult<{ deleted: boolean }>> {
  return apiDelete(`/ai/businesses/${encodeURIComponent(businessId)}/ai/settings/skills/${encodeURIComponent(id)}`);
}

export async function assignSkillToMembership(
  businessId: string,
  membershipId: string,
  skillId: string,
): Promise<ApiResult<{ success: boolean }>> {
  return apiPost<{ success: boolean }>({
    path: `/ai/businesses/${encodeURIComponent(businessId)}/ai/settings/memberships/${encodeURIComponent(membershipId)}/skills/${encodeURIComponent(skillId)}`,
    body: {},
  });
}

export async function removeSkillFromMembership(
  businessId: string,
  membershipId: string,
  skillId: string,
): Promise<ApiResult<{ success: boolean }>> {
  return apiDelete(`/ai/businesses/${encodeURIComponent(businessId)}/ai/settings/memberships/${encodeURIComponent(membershipId)}/skills/${encodeURIComponent(skillId)}`);
}

export async function assignSkillToStaff(
  businessId: string,
  staffId: string,
  skillId: string,
): Promise<ApiResult<{ success: boolean }>> {
  return apiPost<{ success: boolean }>({
    path: `/ai/businesses/${encodeURIComponent(businessId)}/ai/settings/staff/${encodeURIComponent(staffId)}/skills/${encodeURIComponent(skillId)}`,
    body: {},
  });
}

export async function removeSkillFromStaff(
  businessId: string,
  staffId: string,
  skillId: string,
): Promise<ApiResult<{ success: boolean }>> {
  return apiDelete(`/ai/businesses/${encodeURIComponent(businessId)}/ai/settings/staff/${encodeURIComponent(staffId)}/skills/${encodeURIComponent(skillId)}`);
}

export async function fetchAuthorityGrants(businessId: string): Promise<ApiResult<AuthorityGrant[]>> {
  return apiGet(`/ai/businesses/${encodeURIComponent(businessId)}/ai/settings/authority-grants`, z.array(authorityGrantSchema), []);
}

export async function createAuthorityGrant(
  businessId: string,
  data: {
    grantorId?: string;
    granteeType: "KEY" | "USER";
    granteeId: string;
    scope: "tier4_financial" | "tier4_publishing" | "tier4_operations";
    maxAmount?: number;
    validFrom?: string;
    validUntil?: string;
  },
): Promise<ApiResult<AuthorityGrant>> {
  return apiPost<AuthorityGrant>({
    path: `/ai/businesses/${encodeURIComponent(businessId)}/ai/settings/authority-grants`,
    body: data,
  });
}

export async function revokeAuthorityGrant(businessId: string, id: string): Promise<ApiResult<{ grant: AuthorityGrant }>> {
  return apiDelete(`/ai/businesses/${encodeURIComponent(businessId)}/ai/settings/authority-grants/${encodeURIComponent(id)}`);
}

export async function fetchTeamCapacity(businessId: string): Promise<ApiResult<TeamCapacityMember[]>> {
  return apiGet(`/ai/businesses/${encodeURIComponent(businessId)}/ai/settings/team-capacity`, z.array(teamCapacityMemberSchema), []);
}

// === Cross-Business Intelligence ===

const businessMetricSnapshotSchema = z.object({
  businessId: z.string(),
  businessName: z.string(),
  contactCount: z.number(),
  totalRevenue: z.number(),
  invoiceCount: z.number(),
  paidInvoiceCount: z.number(),
  overdueInvoiceCount: z.number(),
  totalOverdueAmount: z.number(),
  bookingCount: z.number(),
  upcomingBookingCount: z.number(),
  quoteCount: z.number(),
  sentQuoteCount: z.number(),
  openDealCount: z.number(),
  dealValue: z.number(),
  contentRequestCount: z.number(),
  contentDeliveredCount: z.number(),
  taskCount: z.number(),
  completedTaskCount: z.number(),
  callCount: z.number(),
  completedCallCount: z.number(),
  avgInvoiceValue: z.number(),
  avgDealValue: z.number(),
  collectionRate: z.number(),
});

export type BusinessMetricSnapshot = z.infer<typeof businessMetricSnapshotSchema>;

const crossBusinessBenchmarkSchema = z.object({
  metric: z.string(),
  userAvg: z.number(),
  userMax: z.number(),
  userMin: z.number(),
  userMedian: z.number(),
});

export type CrossBusinessBenchmark = z.infer<typeof crossBusinessBenchmarkSchema>;

const crossBusinessIntelligenceSchema = z.object({
  businesses: z.array(businessMetricSnapshotSchema),
  benchmarks: z.array(crossBusinessBenchmarkSchema),
  aggregated: z.object({
    totalRevenue: z.number(),
    totalContacts: z.number(),
    totalDeals: z.number(),
    totalBookings: z.number(),
    totalContentDelivered: z.number(),
    avgCollectionRate: z.number(),
    avgDealSize: z.number(),
  }),
  insights: z.array(z.string()),
});

export type CrossBusinessIntelligence = z.infer<typeof crossBusinessIntelligenceSchema>;

export async function fetchCrossBusinessIntelligence(): Promise<ApiResult<CrossBusinessIntelligence>> {
  return apiGet(`/ai/intelligence/cross-business`, crossBusinessIntelligenceSchema);
}

// === Automation Flow Studio ===

const automationFlowSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().nullable().optional(),
  category: z.string(),
  status: z.string(),
  goal: z.string().nullable().optional(),
  triggerSummary: z.string().nullable().optional(),
  riskTier: z.number(),
  createdBy: z.string().nullable().optional(),
  blueprintTags: z.any(),
  metrics: z.any(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type AutomationFlow = z.infer<typeof automationFlowSchema>;

const flowRunSchema = z.object({
  id: z.string(),
  flowId: z.string(),
  flowVersionId: z.string(),
  status: z.string(),
  startedAt: z.string(),
  completedAt: z.string().nullable().optional(),
  error: z.string().nullable().optional(),
  input: z.any(),
  output: z.any(),
  metrics: z.any(),
  contactId: z.string().nullable().optional(),
  sourceEventId: z.string().nullable().optional(),
  _count: z.object({ steps: z.number() }).optional(),
});

export type FlowRun = z.infer<typeof flowRunSchema>;

const flowTemplateSchema = z.object({
  id: z.string(),
  key: z.string(),
  name: z.string(),
  description: z.string().nullable().optional(),
  category: z.string(),
  businessTypes: z.any(),
  requiredConnectors: z.any(),
  estimatedImpact: z.string().nullable().optional(),
  riskTier: z.number(),
  isSystem: z.boolean(),
});

export type FlowTemplate = z.infer<typeof flowTemplateSchema>;

export async function fetchAutomationFlows(
  businessId: string,
  params?: { status?: string; category?: string; limit?: number; offset?: number },
): Promise<ApiResult<{ items: AutomationFlow[]; total: number }>> {
  const query = new URLSearchParams();
  if (params?.status) query.set("status", params.status);
  if (params?.category) query.set("category", params.category);
  if (params?.limit) query.set("limit", String(params.limit));
  if (params?.offset) query.set("offset", String(params.offset));
  return apiGet(
    `/api/flows/businesses/${encodeURIComponent(businessId)}/flows?${query.toString()}`,
    z.object({ items: z.array(automationFlowSchema), total: z.number() }),
    { items: [], total: 0 },
  );
}

export async function fetchFlowTemplates(): Promise<ApiResult<FlowTemplate[]>> {
  return apiGet(
    `/api/flows/businesses/system/templates`,
    z.array(flowTemplateSchema),
    [],
  );
}

export async function cloneFlowTemplate(
  businessId: string,
  templateId: string,
): Promise<ApiResult<AutomationFlow>> {
  return apiPost<AutomationFlow>({
    path: `/api/flows/businesses/${encodeURIComponent(businessId)}/templates/${encodeURIComponent(templateId)}/clone`,
    body: {},
  });
}

export async function createAutomationFlow(
  businessId: string,
  data: {
    name: string;
    description?: string;
    category: string;
    goal?: string;
    triggerSummary?: string;
    riskTier?: number;
    blueprintTags?: string[];
    nodes?: unknown[];
    edges?: unknown[];
  },
): Promise<ApiResult<AutomationFlow>> {
  return apiPost<AutomationFlow>({
    path: `/api/flows/businesses/${encodeURIComponent(businessId)}/flows`,
    body: data,
  });
}

export async function publishAutomationFlow(
  businessId: string,
  flowId: string,
): Promise<ApiResult<AutomationFlow>> {
  return apiPost<AutomationFlow>({
    path: `/api/flows/businesses/${encodeURIComponent(businessId)}/flows/${encodeURIComponent(flowId)}/publish`,
    body: {},
  });
}

export async function deleteAutomationFlow(
  businessId: string,
  flowId: string,
): Promise<ApiResult<{ deleted: boolean }>> {
  return apiDelete(`/api/flows/businesses/${encodeURIComponent(businessId)}/flows/${encodeURIComponent(flowId)}`);
}

export async function fetchFlowRuns(
  businessId: string,
  flowId: string,
  params?: { status?: string; limit?: number; offset?: number },
): Promise<ApiResult<{ items: FlowRun[]; total: number }>> {
  const query = new URLSearchParams();
  if (params?.status) query.set("status", params.status);
  if (params?.limit) query.set("limit", String(params.limit));
  if (params?.offset) query.set("offset", String(params.offset));
  return apiGet(
    `/api/flows/businesses/${encodeURIComponent(businessId)}/flows/${encodeURIComponent(flowId)}/runs?${query.toString()}`,
    z.object({ items: z.array(flowRunSchema), total: z.number() }),
    { items: [], total: 0 },
  );
}

// ── Analytics & Growth Engine ──

const snapshotSchema = z.object({
  id: z.string(),
  businessId: z.string(),
  snapshotType: z.string(),
  snapshotDate: z.string(),
  totalRevenue: z.number().nullable(),
  invoiceCount: z.number().nullable(),
  paidInvoiceCount: z.number().nullable(),
  overdueInvoiceCount: z.number().nullable(),
  totalOverdueAmount: z.number().nullable(),
  averageInvoiceValue: z.number().nullable(),
  collectionRate: z.number().nullable(),
  totalContacts: z.number().nullable(),
  newContacts: z.number().nullable(),
  activeLeads: z.number().nullable(),
  leadConversionRate: z.number().nullable(),
  customerRetentionRate: z.number().nullable(),
  totalBookings: z.number().nullable(),
  upcomingBookings: z.number().nullable(),
  completedBookings: z.number().nullable(),
  noShowRate: z.number().nullable(),
  totalQuotes: z.number().nullable(),
  acceptedQuotes: z.number().nullable(),
  quoteAcceptanceRate: z.number().nullable(),
  totalDeals: z.number().nullable(),
  openDealsValue: z.number().nullable(),
  activeFlows: z.number().nullable(),
  flowRuns: z.number().nullable(),
  flowSuccessRate: z.number().nullable(),
  messagesSent: z.number().nullable(),
  messagesReceived: z.number().nullable(),
  responseRate: z.number().nullable(),
  averageResponseTimeMinutes: z.number().nullable(),
  storefrontVisits: z.number().nullable(),
  ordersReceived: z.number().nullable(),
  cartAbandonmentRate: z.number().nullable(),
  healthScore: z.number().nullable(),
  momentumScore: z.number().nullable(),
  growthRate: z.number().nullable(),
  metadata: z.record(z.string(), z.any()),
  createdAt: z.string(),
});

const projectionSchema = z.object({
  id: z.string(),
  businessId: z.string(),
  projectionType: z.string(),
  period: z.string(),
  startDate: z.string(),
  endDate: z.string(),
  baselineValue: z.number().nullable(),
  baselinePeriods: z.array(z.any()),
  projectedValues: z.array(z.any()),
  confidenceInterval: z.record(z.string(), z.any()),
  growthAssumption: z.number().nullable(),
  actualValues: z.array(z.any()).nullable(),
  accuracy: z.number().nullable(),
  metadata: z.record(z.string(), z.any()),
  createdAt: z.string(),
});

const maturityScoreSchema = z.object({
  id: z.string(),
  businessId: z.string(),
  assessmentDate: z.string(),
  revenueMaturity: z.number(),
  customerMaturity: z.number(),
  operationsMaturity: z.number(),
  marketingMaturity: z.number(),
  automationMaturity: z.number(),
  financialMaturity: z.number(),
  teamMaturity: z.number(),
  dataMaturity: z.number(),
  overallScore: z.number(),
  percentile: z.number().nullable(),
  stage: z.string(),
  gaps: z.array(z.string()),
  strengths: z.array(z.string()),
  recommendations: z.array(z.record(z.string(), z.any())),
  createdAt: z.string(),
});

const growthInsightSchema = z.object({
  id: z.string(),
  businessId: z.string(),
  category: z.string(),
  insightType: z.string(),
  severity: z.string(),
  title: z.string(),
  description: z.string().nullable(),
  recommendation: z.string().nullable(),
  rationale: z.string().nullable(),
  suggestedAction: z.string().nullable(),
  estimatedImpact: z.number().nullable(),
  impactCurrency: z.string().nullable(),
  actionLabel: z.string().nullable(),
  actionRoute: z.string().nullable(),
  dimension: z.string().nullable(),
  dimensionKey: z.string().nullable(),
  metrics: z.record(z.string(), z.any()).nullable(),
  status: z.string(),
  acknowledgedAt: z.string().nullable(),
  appliedAt: z.string().nullable(),
  expiresAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export async function fetchAnalyticsOverview(
  businessId: string,
  days = 30,
): Promise<ApiResult<{ snapshot: z.infer<typeof snapshotSchema> | null; totals: Record<string, number>; insights: z.infer<typeof growthInsightSchema>[] }>> {
  return apiGet(
    `/api/businesses/${encodeURIComponent(businessId)}/analytics/overview?days=${days}`,
    z.object({
      snapshot: snapshotSchema.nullable(),
      totals: z.record(z.string(), z.number()),
      insights: z.array(growthInsightSchema),
    }),
    { snapshot: null, totals: {}, insights: [] },
  );
}

export async function fetchAnalyticsSnapshots(
  businessId: string,
  type: string,
  days = 30,
): Promise<ApiResult<z.infer<typeof snapshotSchema>[]>> {
  return apiGet(
    `/api/businesses/${encodeURIComponent(businessId)}/analytics/snapshots?type=${encodeURIComponent(type)}&days=${days}`,
    z.array(snapshotSchema),
    [],
  );
}

export async function fetchAnalyticsTrends(
  businessId: string,
  metric: string,
  days = 30,
): Promise<ApiResult<{ date: string; value: number }[]>> {
  return apiGet(
    `/api/businesses/${encodeURIComponent(businessId)}/analytics/trends?metric=${encodeURIComponent(metric)}&days=${days}`,
    z.array(z.object({ date: z.string(), value: z.number() })),
    [],
  );
}

export async function fetchAnalyticsMetrics(
  businessId: string,
): Promise<ApiResult<{ key: string; label: string; type: string }[]>> {
  return apiGet(
    `/api/businesses/${encodeURIComponent(businessId)}/analytics/metrics`,
    z.array(z.object({ key: z.string(), label: z.string(), type: z.string() })),
    [],
  );
}

export async function generateRevenueProjection(
  businessId: string,
  months = 3,
): Promise<ApiResult<z.infer<typeof projectionSchema>>> {
  return apiPost<z.infer<typeof projectionSchema>>({
    path: `/api/businesses/${encodeURIComponent(businessId)}/analytics/projections/revenue?months=${months}`,
    body: {},
  });
}

export async function generateContactProjection(
  businessId: string,
  months = 3,
): Promise<ApiResult<z.infer<typeof projectionSchema>>> {
  return apiPost<z.infer<typeof projectionSchema>>({
    path: `/api/businesses/${encodeURIComponent(businessId)}/analytics/projections/contacts?months=${months}`,
    body: {},
  });
}

export async function fetchProjections(
  businessId: string,
): Promise<ApiResult<Record<string, z.infer<typeof projectionSchema> | null>>> {
  return apiGet(
    `/api/businesses/${encodeURIComponent(businessId)}/analytics/projections`,
    z.record(z.string(), projectionSchema.nullable()),
    {},
  );
}

export async function generateInsights(businessId: string): Promise<ApiResult<{ generated: number }>> {
  return apiPost<{ generated: number }>({
    path: `/api/businesses/${encodeURIComponent(businessId)}/analytics/insights/generate`,
    body: {},
  });
}

export async function fetchInsights(
  businessId: string,
  params?: { type?: string; category?: string; status?: string; limit?: number; offset?: number },
): Promise<ApiResult<{ items: z.infer<typeof growthInsightSchema>[]; total: number }>> {
  const query = new URLSearchParams();
  if (params?.type) query.set("type", params.type);
  if (params?.category) query.set("category", params.category);
  if (params?.status) query.set("status", params.status);
  if (params?.limit) query.set("limit", String(params.limit));
  if (params?.offset) query.set("offset", String(params.offset));
  return apiGet(
    `/api/businesses/${encodeURIComponent(businessId)}/analytics/insights?${query.toString()}`,
    z.object({ items: z.array(growthInsightSchema), total: z.number() }),
    { items: [], total: 0 },
  );
}

export async function markInsightRead(id: string): Promise<ApiResult<z.infer<typeof growthInsightSchema>>> {
  return apiPost<z.infer<typeof growthInsightSchema>>({
    path: `/api/businesses/system/analytics/insights/${encodeURIComponent(id)}/read`,
    body: {},
  });
}

export async function dismissInsight(id: string): Promise<ApiResult<z.infer<typeof growthInsightSchema>>> {
  return apiPost<z.infer<typeof growthInsightSchema>>({
    path: `/api/businesses/system/analytics/insights/${encodeURIComponent(id)}/dismiss`,
    body: {},
  });
}

export async function assessMaturity(businessId: string): Promise<ApiResult<{ assessment: z.infer<typeof maturityScoreSchema>; dimensions: { dimension: string; score: number; maxScore: number }[]; percentile: number }>> {
  return apiPost<{
    assessment: z.infer<typeof maturityScoreSchema>;
    dimensions: { dimension: string; score: number; maxScore: number }[];
    percentile: number;
  }>({
    path: `/api/businesses/${encodeURIComponent(businessId)}/analytics/maturity/assess`,
    body: {},
  });
}

export async function fetchLatestMaturity(businessId: string): Promise<ApiResult<z.infer<typeof maturityScoreSchema> | null>> {
  return apiGet(
    `/api/businesses/${encodeURIComponent(businessId)}/analytics/maturity/latest`,
    maturityScoreSchema.nullable(),
    null,
  );
}

export async function fetchMaturityHistory(businessId: string): Promise<ApiResult<z.infer<typeof maturityScoreSchema>[]>> {
  return apiGet(
    `/api/businesses/${encodeURIComponent(businessId)}/analytics/maturity/history`,
    z.array(maturityScoreSchema),
    [],
  );
}

// ── Trash & Restore ──

export async function fetchTrashItems(
  businessId: string,
  params?: { model?: string; limit?: number; offset?: number },
): Promise<ApiResult<{ items: Array<Record<string, unknown> & { _model?: string }>; total: number; model?: string }>> {
  const query = new URLSearchParams();
  if (params?.model) query.set("model", params.model);
  if (params?.limit) query.set("limit", String(params.limit));
  if (params?.offset) query.set("offset", String(params.offset));
  return apiGet(
    `/api/businesses/${encodeURIComponent(businessId)}/trash?${query.toString()}`,
    z.object({ items: z.array(z.record(z.string(), z.any())), total: z.number(), model: z.string().optional() }),
    { items: [], total: 0 },
  );
}

export async function restoreTrashItem(
  businessId: string,
  model: string,
  id: string,
): Promise<ApiResult<{ restored: boolean; model: string; id: string }>> {
  return apiPost({
    path: `/api/businesses/${encodeURIComponent(businessId)}/trash/${encodeURIComponent(model)}/${encodeURIComponent(id)}/restore`,
    body: {},
  });
}

/** One failed id of a bulk restore, as the server names it (trash.controller.ts bulkRestore). */
export type BulkRestoreFailure = {
  id: string;
  code: "not_found" | "forbidden" | "contact_email_taken" | "contact_phone_taken" | "restore_failed" | string;
  message: string;
  existingContactId?: string | null;
};

/**
 * FU-BULK-DELETE-UNDO (D-277b): restores up to 100 trashed records of `model` in one call (POST
 * /api/businesses/:b/trash/:model/bulk-restore). A partial failure does not abort the others: the answer lists both.
 */
export async function bulkRestoreTrashItems(
  businessId: string,
  model: string,
  ids: string[],
): Promise<ApiResult<{ model: string; restored: string[]; failed: BulkRestoreFailure[]; restoredCount: number; failedCount: number }>> {
  return apiPost({
    path: `/api/businesses/${encodeURIComponent(businessId)}/trash/${encodeURIComponent(model)}/bulk-restore`,
    body: { ids },
  });
}

export async function permanentDeleteTrashItem(
  businessId: string,
  model: string,
  id: string,
): Promise<ApiResult<{ deleted: boolean; model: string; id: string }>> {
  return apiDelete(`/api/businesses/${encodeURIComponent(businessId)}/trash/${encodeURIComponent(model)}/${encodeURIComponent(id)}`);
}
