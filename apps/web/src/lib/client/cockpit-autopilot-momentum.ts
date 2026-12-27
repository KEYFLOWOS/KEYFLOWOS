import { z } from "zod";
import { selectedBusinessId, apiGet, apiPatch, apiPost, type ApiResult, apiGetSimple } from "./transport";
import { aiNextActionSchema, type AiNextAction } from "./crm-contacts";

export interface FlowPhase {
  name: string;
  count: number;
  value: number;
  trend: 'up' | 'down' | 'stable';
}

export interface FeedItem {
  id: string;
  icon: string;
  text: string;
  timestamp: string;
  tone?: 'success' | 'info' | 'warning' | 'error';
  actionType?: string;
  actionId?: string;
}

export interface QuickAction {
  id: string;
  label: string;
  description: string;
  icon: string;
  href: string;
  priority: number;
}

export interface PriorityItem {
  id: string;
  type: 'overdue_invoice' | 'unconfirmed_booking' | 'stale_lead' | 'draft_post' | 'follow_up' | 'unpaid_invoice';
  title: string;
  description: string;
  urgency: 'critical' | 'high' | 'medium' | 'low';
  actionLabel: string;
  actionHref: string;
  amount?: number;
  currency?: string;
  contactName?: string;
  daysSince?: number;
  whatsappLink?: string;
}

export interface RevenueInsights {
  avgClientSpend: number;
  topService: { name: string; revenue: number; count: number } | null;
  leadConversionRate: number;
  clientRetentionRate: number;
  revenueGrowth: number;
  totalClients: number;
  repeatClients: number;
  avgInvoiceValue: number;
  collectionRate: number;
  monthlyTarget: number;
  monthlyProgress: number;
}

export interface CockpitSummary {
  momentum: number;
  streaks: string[];
  phases: FlowPhase[];
  bottleneck: { phase: string; suggestion: string } | null;
  feed: FeedItem[];
  quickActions: QuickAction[];
  priorities: PriorityItem[];
  revenueInsights: RevenueInsights;
  stats: {
    totalContacts: number;
    activeLeads: number;
    pendingInvoices: number;
    overdueInvoices: number;
    upcomingBookings: number;
    monthlyRevenue: number;
    weeklyBookings: number;
    todayRevenue: number;
    todayBookings: number;
    completedBookingsToday: number;
    draftPosts: number;
    scheduledPosts: number;
  };
  highlights: {
    highPotential: { contactId: string; name: string; score: number }[];
    overdueReminders: { contactId: string; name: string; daysSince: number }[];
  };
}

const cockpitSummarySchema = z.object({
  momentum: z.number(),
  streaks: z.array(z.string()),
  phases: z.array(z.object({
    name: z.string(),
    count: z.number(),
    value: z.number(),
    trend: z.enum(['up', 'down', 'stable']),
  })),
  bottleneck: z.object({ phase: z.string(), suggestion: z.string() }).nullable(),
  feed: z.array(z.object({
    id: z.string(),
    icon: z.string(),
    text: z.string(),
    timestamp: z.string(),
    tone: z.enum(['success', 'info', 'warning', 'error']).optional(),
    actionType: z.string().optional(),
    actionId: z.string().optional(),
  })),
  quickActions: z.array(z.object({
    id: z.string(),
    label: z.string(),
    description: z.string(),
    icon: z.string(),
    href: z.string(),
    priority: z.number(),
  })),
  priorities: z.array(z.object({
    id: z.string(),
    type: z.string(),
    title: z.string(),
    description: z.string(),
    urgency: z.enum(['critical', 'high', 'medium', 'low']),
    actionLabel: z.string(),
    actionHref: z.string(),
    amount: z.number().optional(),
    currency: z.string().optional(),
    contactName: z.string().optional(),
    daysSince: z.number().optional(),
    whatsappLink: z.string().optional(),
  })).optional().default([]),
  revenueInsights: z.object({
    avgClientSpend: z.number(),
    topService: z.object({ name: z.string(), revenue: z.number(), count: z.number() }).nullable(),
    leadConversionRate: z.number(),
    clientRetentionRate: z.number(),
    revenueGrowth: z.number(),
    totalClients: z.number(),
    repeatClients: z.number(),
    avgInvoiceValue: z.number(),
    collectionRate: z.number(),
    monthlyTarget: z.number(),
    monthlyProgress: z.number(),
  }).optional().default({ avgClientSpend: 0, topService: null, leadConversionRate: 0, clientRetentionRate: 0, revenueGrowth: 0, totalClients: 0, repeatClients: 0, avgInvoiceValue: 0, collectionRate: 0, monthlyTarget: 0, monthlyProgress: 0 }),
  stats: z.object({
    totalContacts: z.number(),
    activeLeads: z.number(),
    pendingInvoices: z.number(),
    overdueInvoices: z.number(),
    upcomingBookings: z.number(),
    monthlyRevenue: z.number(),
    weeklyBookings: z.number(),
    todayRevenue: z.number(),
    todayBookings: z.number(),
    completedBookingsToday: z.number().optional().default(0),
    draftPosts: z.number().optional().default(0),
    scheduledPosts: z.number().optional().default(0),
  }),
  highlights: z.object({
    highPotential: z.array(z.object({ contactId: z.string(), name: z.string(), score: z.number() })),
    overdueReminders: z.array(z.object({ contactId: z.string(), name: z.string(), daysSince: z.number() })),
  }),
});

export async function fetchCockpitSummary(businessId?: string) {
  const bid = businessId ?? selectedBusinessId();
  return apiGet(
    `/api/flows/businesses/${encodeURIComponent(bid)}/cockpit`,
    cockpitSummarySchema,
  );
}

export type AutopilotTask = {
  id: string;
  title: string;
  description?: string | null;
  category: string;
  priority: string;
  status: string;
  autoExecutable: boolean;
  requiresApproval: boolean;

  approvalData?: Record<string, unknown> | null;
  scheduledFor?: string | null;
  dueDate?: string | null;
  relatedType?: string | null;
  relatedId?: string | null;
  createdAt: string;
};

export type AutopilotAlert = {
  type: string;
  severity: string;
  message: string;
  action?: string;
};

export type AutopilotStats = {
  pending: number;
  completed: number;
  autoExecuted: number;
  total: number;
  automationRate: number;
};

const autopilotTaskSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string().nullable().optional(),
  category: z.string(),
  priority: z.string(),
  status: z.string(),
  autoExecutable: z.boolean(),
  requiresApproval: z.boolean(),
  approvalData: z.unknown().nullable().optional(),
  scheduledFor: z.string().nullable().optional(),
  dueDate: z.string().nullable().optional(),
  relatedType: z.string().nullable().optional(),
  relatedId: z.string().nullable().optional(),
  createdAt: z.string(),
});

const autopilotAlertSchema = z.object({
  type: z.string(),
  severity: z.string(),
  message: z.string(),
  action: z.string().optional(),
});

const autopilotStatsSchema = z.object({
  pending: z.number(),
  completed: z.number(),
  autoExecuted: z.number(),
  total: z.number(),
  automationRate: z.number(),
});

export async function fetchTodaysTasks(businessId?: string, limit?: number) {
  const bid = businessId ?? selectedBusinessId();
  const query = limit ? `?limit=${limit}` : '';
  return apiGet(
    `/autopilot/businesses/${encodeURIComponent(bid)}/tasks/today${query}`,
    z.array(autopilotTaskSchema),
    [],
  );
}

export async function fetchAllAutopilotTasks(businessId?: string, status?: string) {
  const bid = businessId ?? selectedBusinessId();
  const query = status ? `?status=${status}` : '';
  return apiGet(
    `/autopilot/businesses/${encodeURIComponent(bid)}/tasks${query}`,
    z.array(autopilotTaskSchema),
    [],
  );
}

export async function updateAutopilotTaskStatus(taskId: string, status: string, businessId?: string) {
  const bid = businessId ?? selectedBusinessId();
  return apiPatch<AutopilotTask>(
    `/autopilot/businesses/${encodeURIComponent(bid)}/tasks/${encodeURIComponent(taskId)}/status`,
    { status },
  );
}

export async function approveAutopilotTask(taskId: string, approvedBy: string, businessId?: string) {
  const bid = businessId ?? selectedBusinessId();
  return apiPost<AutopilotTask>({
    path: `/autopilot/businesses/${encodeURIComponent(bid)}/tasks/${encodeURIComponent(taskId)}/approve`,
    body: { approvedBy },
  });
}

export async function denyAutopilotTask(taskId: string, businessId?: string) {
  const bid = businessId ?? selectedBusinessId();
  return apiPost<AutopilotTask>({
    path: `/autopilot/businesses/${encodeURIComponent(bid)}/tasks/${encodeURIComponent(taskId)}/deny`,
    body: {},
  });
}

export async function generateSetupTasks(businessId?: string) {
  const bid = businessId ?? selectedBusinessId();
  return apiPost<AutopilotTask[]>({
    path: `/autopilot/businesses/${encodeURIComponent(bid)}/tasks/generate-setup`,
    body: {},
  });
}

export async function fetchAutopilotStats(businessId?: string) {
  const bid = businessId ?? selectedBusinessId();
  return apiGet(
    `/autopilot/businesses/${encodeURIComponent(bid)}/stats`,
    autopilotStatsSchema,
  );
}

export async function fetchCriticalAlerts(businessId?: string) {
  const bid = businessId ?? selectedBusinessId();
  return apiGet(
    `/autopilot/businesses/${encodeURIComponent(bid)}/alerts`,
    z.array(autopilotAlertSchema),
    [],
  );
}

export type AutopilotDraft = {
  subject: string;
  message: string;
  tone: string;
  suggestedChannel: 'whatsapp' | 'email';
};

export type AutopilotSettings = {
  enabled: boolean;
  pausedUntil: string | null;
  triggers: {
    follow_up: boolean;
    birthday: boolean;
    payment_reminder: boolean;
    check_in: boolean;
    offer: boolean;
  };
  autoApproveTypes: string[];
  quietHoursStart: string;
  quietHoursEnd: string;
};

const _autopilotDraftSchema = z.object({
  subject: z.string(),
  message: z.string(),
  tone: z.string(),
  suggestedChannel: z.enum(['whatsapp', 'email']),
});

const autopilotSettingsSchema = z.object({
  enabled: z.boolean(),
  pausedUntil: z.string().nullable(),
  triggers: z.object({
    follow_up: z.boolean(),
    birthday: z.boolean(),
    payment_reminder: z.boolean(),
    check_in: z.boolean(),
    offer: z.boolean(),
  }),
  autoApproveTypes: z.array(z.string()),
  quietHoursStart: z.string(),
  quietHoursEnd: z.string(),
});

export async function generateAutopilotDraft(
  actionId: string,
  body: { type: string; contactId: string; contactName: string; description: string },
  businessId?: string,
): Promise<ApiResult<AutopilotDraft>> {
  const bid = businessId ?? selectedBusinessId();
  return apiPost<AutopilotDraft>({
    path: `/autopilot/businesses/${encodeURIComponent(bid)}/actions/${encodeURIComponent(actionId)}/draft`,
    body,
  });
}

export async function executeAutopilotAction(
  actionId: string,
  body: { contactId: string; channel: string; message: string },
  businessId?: string,
): Promise<ApiResult<{ success: boolean; eventLogged: boolean }>> {
  const bid = businessId ?? selectedBusinessId();
  return apiPost<{ success: boolean; eventLogged: boolean }>({
    path: `/autopilot/businesses/${encodeURIComponent(bid)}/actions/${encodeURIComponent(actionId)}/execute`,
    body,
  });
}

export async function fetchAutopilotSettings(businessId?: string): Promise<ApiResult<AutopilotSettings>> {
  const bid = businessId ?? selectedBusinessId();
  return apiGet(
    `/autopilot/businesses/${encodeURIComponent(bid)}/settings`,
    autopilotSettingsSchema,
  );
}

export async function updateAutopilotSettings(
  settings: Partial<AutopilotSettings>,
  businessId?: string,
): Promise<ApiResult<AutopilotSettings>> {
  const bid = businessId ?? selectedBusinessId();
  return apiPatch<AutopilotSettings>(
    `/autopilot/businesses/${encodeURIComponent(bid)}/settings`,
    settings,
  );
}

const momentumContactSchema = z.object({
  id: z.string(),
  firstName: z.string().nullable().optional(),
  lastName: z.string().nullable().optional(),
  email: z.string().nullable().optional(),
  phone: z.string().nullable().optional(),
  status: z.string().nullable().optional(),
  companyName: z.string().nullable().optional(),
});

const momentumRecommendationSchema = z.object({
  id: z.string(),
  businessId: z.string(),
  contactId: z.string(),
  type: z.string(),
  title: z.string(),
  description: z.string(),
  priority: z.string(),
  status: z.string(),
  draftMessage: z.string().nullable().optional(),
  draftSubject: z.string().nullable().optional(),
  suggestedChannel: z.string().nullable().optional(),
  triggerReason: z.string().nullable().optional(),
  momentumScore: z.number().nullable().optional(),
  snoozedUntil: z.string().nullable().optional(),
  actionedAt: z.string().nullable().optional(),
  dismissedAt: z.string().nullable().optional(),
  autoExecuted: z.boolean().optional(),
  scheduledFor: z.string().nullable().optional(),
  createdAt: z.string(),
  updatedAt: z.string().optional(),
  contact: momentumContactSchema.optional(),
});

export type MomentumRecommendation = z.infer<typeof momentumRecommendationSchema>;

const momentumScoreSchema = z.object({
  score: z.number(),
  previousScore: z.number().nullable().optional(),
  trend: z.string(),
  recencyScore: z.number(),
  frequencyScore: z.number(),
  monetaryScore: z.number(),
  engagementScore: z.number(),
  tenureScore: z.number(),
  calculatedAt: z.string().optional(),
  contactId: z.string().optional(),
});

export type MomentumScore = z.infer<typeof momentumScoreSchema>;

const momentumSummarySchema = z.object({
  total: z.number(),
  averageScore: z.number(),
  rising: z.number(),
  falling: z.number(),
  stable: z.number(),
  atRisk: z.number(),
  hotLeads: z.number(),
});

export type MomentumSummary = z.infer<typeof momentumSummarySchema>;

const momentumHistorySchema = z.array(z.object({
  score: z.number(),
  trend: z.string(),
  calculatedAt: z.string(),
  recencyScore: z.number(),
  frequencyScore: z.number(),
  monetaryScore: z.number(),
  engagementScore: z.number(),
  tenureScore: z.number(),
}));

export type MomentumHistory = z.infer<typeof momentumHistorySchema>;

const _momentumDraftSchema = z.object({
  subject: z.string(),
  message: z.string(),
  tone: z.string(),
  suggestedChannel: z.enum(['whatsapp', 'email']),
});

export type MomentumDraft = z.infer<typeof _momentumDraftSchema>;

export async function fetchMomentumRecommendations(businessId?: string, limit?: number): Promise<ApiResult<MomentumRecommendation[]>> {
  const bid = businessId ?? selectedBusinessId();
  const query = limit ? `?limit=${limit}` : '';
  return apiGet(
    `/momentum/businesses/${encodeURIComponent(bid)}/recommendations${query}`,
    z.array(momentumRecommendationSchema),
    [],
  );
}

export async function actionMomentumRecommendation(id: string, businessId?: string) {
  const bid = businessId ?? selectedBusinessId();
  return apiPost<MomentumRecommendation>({
    path: `/momentum/businesses/${encodeURIComponent(bid)}/recommendations/${encodeURIComponent(id)}/action`,
    body: {},
  });
}

export async function snoozeMomentumRecommendation(id: string, days?: number, businessId?: string) {
  const bid = businessId ?? selectedBusinessId();
  return apiPost<MomentumRecommendation>({
    path: `/momentum/businesses/${encodeURIComponent(bid)}/recommendations/${encodeURIComponent(id)}/snooze`,
    body: { days: days ?? 7 },
  });
}

export async function dismissMomentumRecommendation(id: string, businessId?: string) {
  const bid = businessId ?? selectedBusinessId();
  return apiPost<MomentumRecommendation>({
    path: `/momentum/businesses/${encodeURIComponent(bid)}/recommendations/${encodeURIComponent(id)}/dismiss`,
    body: {},
  });
}

export async function generateMomentumDraft(
  id: string,
  body: { contactId: string; contactName: string; type: string; description: string; momentumScore?: number },
  businessId?: string,
): Promise<ApiResult<MomentumDraft>> {
  const bid = businessId ?? selectedBusinessId();
  return apiPost<MomentumDraft>({
    path: `/momentum/businesses/${encodeURIComponent(bid)}/recommendations/${encodeURIComponent(id)}/draft`,
    body,
  });
}

export async function fetchContactMomentum(contactId: string, businessId?: string): Promise<ApiResult<MomentumScore>> {
  const bid = businessId ?? selectedBusinessId();
  return apiGet(
    `/momentum/businesses/${encodeURIComponent(bid)}/contacts/${encodeURIComponent(contactId)}`,
    momentumScoreSchema,
  );
}

export async function fetchContactMomentumHistory(contactId: string, days?: number, businessId?: string): Promise<ApiResult<MomentumHistory>> {
  const bid = businessId ?? selectedBusinessId();
  const query = days ? `?days=${days}` : '';
  return apiGet(
    `/momentum/businesses/${encodeURIComponent(bid)}/contacts/${encodeURIComponent(contactId)}/history${query}`,
    momentumHistorySchema,
    [],
  );
}

export async function fetchMomentumSummary(businessId?: string): Promise<ApiResult<MomentumSummary>> {
  const bid = businessId ?? selectedBusinessId();
  return apiGet(
    `/momentum/businesses/${encodeURIComponent(bid)}/summary`,
    momentumSummarySchema,
  );
}

export async function triggerMomentumSweep(businessId?: string) {
  const bid = businessId ?? selectedBusinessId();
  return apiPost<{ contactsProcessed: number; recommendationsGenerated: number }>({
    path: `/momentum/businesses/${encodeURIComponent(bid)}/sweep`,
    body: {},
  });
}

const flowIntelligenceSchema = z.object({
  totalContacts: z.number(),
  leads: z.number(),
  prospects: z.number(),
  clients: z.number(),
  lost: z.number(),
  newThisWeek: z.number(),
  conversionsThisWeek: z.number(),
  contactsGoingCold: z.number(),
  contactsReadyToAdvance: z.number(),
  weeklyChange: z.number(),
});

export type FlowIntelligenceData = z.infer<typeof flowIntelligenceSchema>;

const crmNextActionSchema = z.object({
  id: z.string(),
  type: z.enum(["follow_up", "send_quote", "call", "email", "payment_reminder", "task"]),
  contactId: z.string(),
  contactName: z.string(),
  description: z.string(),
  aiDraft: z.string().optional(),
  estimatedTime: z.number(),
  priority: z.enum(["urgent", "high", "medium", "low"]),
  dueDate: z.string().optional(),
  value: z.number().optional(),
});

export type CrmNextAction = z.infer<typeof crmNextActionSchema>;

const autopilotActionSchema = z.object({
  id: z.string(),
  type: z.enum(["follow_up", "birthday", "payment_reminder", "check_in", "offer", "review_request", "referral_request", "thank_you", "re_engage"]),
  status: z.enum(["completed", "pending", "needs_approval"]),
  contactName: z.string(),
  contactId: z.string(),
  contactPhone: z.string().optional(),
  contactEmail: z.string().optional(),
  description: z.string(),
  scheduledAt: z.string().optional(),
  completedAt: z.string().optional(),
});

export type AutopilotActionData = z.infer<typeof autopilotActionSchema>;

const healthMetricsSchema = z.object({
  engagement: z.number(),
  // W8-MONEY-SIGNALS (owner ruling D-100; review CR-W8MS-1): the payment-health
  // ratio is left out for a member without revenue read; readers average and
  // draw only the metrics served.
  payment: z.number().optional(),
  responsiveness: z.number(),
  relationship: z.number(),
});

export type HealthMetrics = z.infer<typeof healthMetricsSchema>;

const journeyMilestoneSchema = z.object({
  id: z.string(),
  type: z.enum(["first_contact", "call", "quote_sent", "quote_accepted", "payment", "booking", "completed", "milestone", "note"]),
  title: z.string(),
  description: z.string().optional(),
  date: z.string(),
  value: z.number().optional(),
  isNext: z.boolean().optional(),
});

export type JourneyMilestone = z.infer<typeof journeyMilestoneSchema>;

const revenueDataSchema = z.object({
  fromActivePipeline: z.number(),
  fromRecurringClients: z.number(),
  fromColdLeads: z.number(),
  expiringQuotes: z.object({ count: z.number(), value: z.number() }),
  overdueInvoices: z.object({ count: z.number(), value: z.number() }),
});

export type RevenueData = z.infer<typeof revenueDataSchema>;

const conversationContextSchema = z.object({
  lastDiscussed: z.string().optional(),
  concerns: z.array(z.string()).optional(),
  preferences: z.array(z.string()).optional(),
  decisionMaker: z.string().optional(),
  budgetRange: z.object({ min: z.number(), max: z.number() }).optional(),
  suggestedOpening: z.string().optional(),
  sentiment: z.enum(["positive", "neutral", "negative"]).optional(),
  engagementLevel: z.enum(["high", "medium", "low"]).optional(),
});

export type ConversationContextData = z.infer<typeof conversationContextSchema>;

const _aiInsightSchema = z.object({
  summary: z.string(),
  nextBestAction: z.string(),
  reasoning: z.string().optional(),
  confidence: z.number(),
  suggestedMessage: z.string().optional(),
  tags: z.array(z.string()).optional(),
});

export type AiInsight = z.infer<typeof _aiInsightSchema>;

export async function fetchFlowIntelligence(businessId?: string, opts?: { signal?: AbortSignal }): Promise<ApiResult<FlowIntelligenceData>> {
  const bid = businessId ?? selectedBusinessId();
  return apiGet(
    `/crm/businesses/${encodeURIComponent(bid)}/flow-intelligence`,
    flowIntelligenceSchema,
    undefined,
    { signal: opts?.signal },
  );
}

export async function fetchAiNextActions(businessId?: string, opts?: { signal?: AbortSignal }): Promise<ApiResult<AiNextAction[]>> {
  const bid = businessId ?? selectedBusinessId();
  return apiGet(
    `/crm/businesses/${encodeURIComponent(bid)}/ai-next-actions`,
    z.array(aiNextActionSchema),
    [],
    { signal: opts?.signal },
  );
}

export async function fetchNextActions(businessId?: string, opts?: { signal?: AbortSignal }): Promise<ApiResult<CrmNextAction[]>> {
  const bid = businessId ?? selectedBusinessId();
  return apiGet(
    `/crm/businesses/${encodeURIComponent(bid)}/next-actions`,
    z.array(crmNextActionSchema),
    [],
    { signal: opts?.signal },
  );
}

export async function completeNextAction(actionId: string, businessId?: string) {
  const bid = businessId ?? selectedBusinessId();
  return apiPost({
    path: `/crm/businesses/${encodeURIComponent(bid)}/next-actions/${encodeURIComponent(actionId)}/complete`,
    body: {},
  });
}

export async function fetchAutopilotActionsForCrm(businessId?: string, opts?: { signal?: AbortSignal }): Promise<ApiResult<AutopilotActionData[]>> {
  const bid = businessId ?? selectedBusinessId();
  return apiGet(
    `/crm/businesses/${encodeURIComponent(bid)}/autopilot-actions`,
    z.array(autopilotActionSchema),
    [],
    { signal: opts?.signal },
  );
}

export async function fetchContactHealthMetrics(contactId: string, businessId?: string, opts?: { signal?: AbortSignal }): Promise<ApiResult<HealthMetrics>> {
  const bid = businessId ?? selectedBusinessId();
  return apiGet(
    `/crm/businesses/${encodeURIComponent(bid)}/contacts/${encodeURIComponent(contactId)}/health-metrics`,
    healthMetricsSchema,
    undefined,
    { signal: opts?.signal },
  );
}

export async function fetchContactDossier(contactId: string, businessId?: string, opts?: { signal?: AbortSignal }): Promise<ApiResult<unknown>> {
  const bid = businessId ?? selectedBusinessId();
  return apiGet(
    `/crm/businesses/${encodeURIComponent(bid)}/contacts/${encodeURIComponent(contactId)}/dossier`,
    undefined,
    undefined,
    { signal: opts?.signal },
  );
}

export async function fetchContactJourney(contactId: string, businessId?: string, opts?: { signal?: AbortSignal }): Promise<ApiResult<JourneyMilestone[]>> {
  const bid = businessId ?? selectedBusinessId();
  return apiGet(
    `/crm/businesses/${encodeURIComponent(bid)}/contacts/${encodeURIComponent(contactId)}/journey`,
    z.array(journeyMilestoneSchema),
    [],
    { signal: opts?.signal },
  );
}

const crossJourneyItemSchema = z.object({
  id: z.string(),
  module: z.enum(["crm", "bookings", "commerce", "marketing"]),
  type: z.string(),
  title: z.string(),
  description: z.string().optional(),
  timestamp: z.string(),
  value: z.number().optional(),
  currency: z.string().optional(),
  status: z.string().optional(),
  entityId: z.string().optional(),
  ctaLabel: z.string().optional(),
  ctaModule: z.string().optional(),
});

const crossJourneySummarySchema = z.object({
  bookingsCount: z.number(),
  totalRevenue: z.number(),
  lastInteractionAt: z.string().nullable(),
  momentum: z.number(),
  engagementLevel: z.enum(["high", "medium", "low"]),
  moduleCounts: z.object({
    crm: z.number(),
    bookings: z.number(),
    commerce: z.number(),
    marketing: z.number(),
  }),
});

const crossJourneyResponseSchema = z.object({
  timeline: z.array(crossJourneyItemSchema),
  summary: crossJourneySummarySchema,
});

export type CrossJourneyItem = z.infer<typeof crossJourneyItemSchema>;

export type CrossJourneySummary = z.infer<typeof crossJourneySummarySchema>;

export type CrossJourneyResponse = z.infer<typeof crossJourneyResponseSchema>;

export async function fetchContactCrossJourney(contactId: string, businessId?: string, opts?: { signal?: AbortSignal }): Promise<ApiResult<CrossJourneyResponse>> {
  const bid = businessId ?? selectedBusinessId();
  return apiGet(
    `/crm/businesses/${encodeURIComponent(bid)}/contacts/${encodeURIComponent(contactId)}/cross-journey`,
    crossJourneyResponseSchema,
    undefined,
    { signal: opts?.signal },
  );
}

export async function fetchPredictiveRevenue(businessId?: string, opts?: { signal?: AbortSignal }): Promise<ApiResult<RevenueData>> {
  const bid = businessId ?? selectedBusinessId();
  return apiGet(
    `/crm/businesses/${encodeURIComponent(bid)}/predictive-revenue`,
    revenueDataSchema,
    undefined,
    { signal: opts?.signal },
  );
}

export interface FinancialGrowthData {
  monthlyRevenue: { month: string; collected: number; invoiced: number }[];
  totalCollected: number;
  totalInvoiced: number;
  collectionRate: number;
  avgClientValue: number;
  clientCount: number;
  revenueGrowthPct: number;
  avgDaysToPayment: number;
  topServices: { name: string; revenue: number; bookings: number }[];
  revenueAtRisk: number;
}

const financialGrowthSchema = z.object({
  monthlyRevenue: z.array(z.object({ month: z.string(), collected: z.number(), invoiced: z.number() })),
  totalCollected: z.number(),
  totalInvoiced: z.number(),
  collectionRate: z.number(),
  avgClientValue: z.number(),
  clientCount: z.number(),
  revenueGrowthPct: z.number(),
  avgDaysToPayment: z.number(),
  topServices: z.array(z.object({ name: z.string(), revenue: z.number(), bookings: z.number() })),
  revenueAtRisk: z.number(),
});

export async function fetchFinancialGrowth(businessId?: string, opts?: { signal?: AbortSignal }): Promise<ApiResult<FinancialGrowthData>> {
  const bid = businessId ?? selectedBusinessId();
  return apiGet(
    `/crm/businesses/${encodeURIComponent(bid)}/financial-growth`,
    financialGrowthSchema,
    undefined,
    { signal: opts?.signal },
  );
}

export async function fetchConversationContext(contactId: string, businessId?: string, opts?: { signal?: AbortSignal }): Promise<ApiResult<ConversationContextData>> {
  const bid = businessId ?? selectedBusinessId();
  return apiGet(
    `/crm/businesses/${encodeURIComponent(bid)}/contacts/${encodeURIComponent(contactId)}/conversation-context`,
    conversationContextSchema,
    undefined,
    { signal: opts?.signal },
  );
}

export async function generateAiInsight(contactId: string, businessId?: string, opts?: { signal?: AbortSignal }): Promise<ApiResult<AiInsight>> {
  const bid = businessId ?? selectedBusinessId();
  return apiPost<AiInsight>({
    path: `/crm/businesses/${encodeURIComponent(bid)}/contacts/${encodeURIComponent(contactId)}/ai-insight`,
    body: {},
    init: opts?.signal ? { signal: opts.signal } : undefined,
  });
}

export type ContactInsightSnapshot = {
  payload: {
    version: number;
    relationshipSummary: string;
    bestChannel: "email" | "whatsapp" | "sms" | "call" | null;
    bestChannelConfidence: number | null;
    bestTimeWindow: { label: string; tz: string } | null;
    dominantTopics: string[];
    lifetimeValue: number;
    currency: string;
    openDeals: { count: number; value: number };
    churnRisk: number;
    churnRiskReason: string;
    suggestedAction: {
      kind:
        | "schedule_call"
        | "send_whatsapp"
        | "send_email"
        | "enroll_in_sequence"
        | "create_task"
        | "create_invoice"
        | "book_appointment"
        | "review_dormant";
      label: string;
      description: string;
      channel?: "email" | "whatsapp" | "sms" | "call";
      prefill?: {
        message?: string;
        subject?: string;
        taskTitle?: string;
        dueDate?: string;
        priority?: "HIGH" | "NORMAL" | "LOW";
      };
    };
    lastInteractionAt: string | null;
    tags: string[];
  };
  computedAt: string;
  stale: boolean;
  modelUsed: string | null;
};

export async function fetchContactInsightSnapshot(
  contactId: string,
  businessId?: string,
  opts?: { signal?: AbortSignal },
): Promise<ApiResult<ContactInsightSnapshot>> {
  const bid = businessId ?? selectedBusinessId();
  return apiGetSimple<ContactInsightSnapshot>(
    `/crm/businesses/${encodeURIComponent(bid)}/contacts/${encodeURIComponent(contactId)}/insight-card`,
    opts?.signal ? { signal: opts.signal } : undefined,
  );
}

export async function recomputeContactInsightSnapshot(
  contactId: string,
  businessId?: string,
  opts?: { signal?: AbortSignal },
): Promise<ApiResult<ContactInsightSnapshot>> {
  const bid = businessId ?? selectedBusinessId();
  return apiPost<ContactInsightSnapshot>({
    path: `/crm/businesses/${encodeURIComponent(bid)}/contacts/${encodeURIComponent(contactId)}/insight-card/recompute`,
    body: {},
    init: opts?.signal ? { signal: opts.signal } : undefined,
  });
}
