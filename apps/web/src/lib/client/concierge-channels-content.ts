import { z } from "zod";
import { API_BASE, getAuthHeaders } from "../api";
import { namesNoBusiness, noBusinessSelected } from "../api/_defaults";
import { selectedBusinessId, apiGet, type ApiResult, fetchWithAuthRetry, apiPost, apiGetSimple, apiPatch, apiDelete } from "./transport";

export type CrossModuleWorkflow = {
  key: string;
  name: string;
  description: string;
  category: string;
  triggerEvent: string;
  enabled: boolean;
  config: Record<string, string | number | boolean | null>;
  configSchema: { key: string; label: string; type: string; default: string | number | boolean | null }[];
  lastRunAt: string | null;
  runCount: number;
};

export async function fetchCrossModuleWorkflows(businessId?: string): Promise<ApiResult<CrossModuleWorkflow[]>> {
  const bid = businessId ?? selectedBusinessId();
  return apiGet(
    `/api/flows/businesses/${encodeURIComponent(bid)}/cross-module-workflows`,
    z.array(z.object({
      key: z.string(),
      name: z.string(),
      description: z.string(),
      category: z.string(),
      triggerEvent: z.string(),
      enabled: z.boolean(),
      config: z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()])),
      configSchema: z.array(z.object({ key: z.string(), label: z.string(), type: z.string(), default: z.union([z.string(), z.number(), z.boolean(), z.null()]) })),
      lastRunAt: z.string().nullable(),
      runCount: z.number(),
    })),
    [],
  );
}

export async function updateCrossModuleWorkflow(input: {
  businessId?: string;
  workflowKey: string;
  enabled?: boolean;
  config?: Record<string, unknown>;
}): Promise<ApiResult<unknown>> {
  const businessId = input.businessId ?? selectedBusinessId();
  try {
    const res = await fetchWithAuthRetry(`${API_BASE}/api/flows/businesses/${encodeURIComponent(businessId)}/cross-module-workflows/${encodeURIComponent(input.workflowKey)}`, {
      method: "PATCH",
      headers: { ...getAuthHeaders(), "Content-Type": "application/json" },
      body: JSON.stringify({ enabled: input.enabled, config: input.config }),
    });
    const json = await res.json().catch(() => null);
    if (!res.ok) return { data: null, error: res.statusText };
    return { data: json, error: null };
  } catch (e) {
    return { data: null, error: e instanceof Error ? e.message : "Network error" };
  }
}

export interface ConciergeSetupStatus {
  products: boolean;
  businessHours: boolean;
  payments: boolean;
  storefront: boolean;
  contacts: boolean;
  profile: boolean;
  legalProfile: boolean;
  registrationPlan: boolean;
  financeModel: boolean;
  marketStrategy: boolean;
  operationsPlan: boolean;
  complianceChecklist: boolean;
  completedCount: number;
  totalSteps: number;
  percentage: number;
}

export interface ConciergeAction {
  id: string;
  label: string;
  type: 'confirm' | 'customize' | 'skip' | 'navigate';
  href?: string;

  data?: Record<string, unknown>;
}

export interface ConciergeMessage {
  role: 'assistant' | 'user';
  content: string;
  quickReplies?: string[];
  actions?: ConciergeAction[];
  setupStatus?: ConciergeSetupStatus;
}

export interface ConciergeState {
  setupStatus: ConciergeSetupStatus;
  dismissed: boolean;
  templateId?: string;
  onboardingComplete: boolean;
  metaData?: Record<string, unknown> | null;
}

export interface IndustryTemplatePreview {
  id: string;
  label: string;
  products: Array<{
    name: string;
    price: number;
    currency: string;
    category: string;
    duration?: number;
    description?: string;
  }>;
  businessHours: Record<string, { open: string; close: string; closed: boolean }>;
  paymentRecommendations: string[];
  emailTemplate: { subject: string; body: string };
}

export interface NudgeItem {
  id: string;
  type: string;
  title: string;
  body: string;
  ctaLabel: string;
  ctaHref: string;
  snoozable: boolean;
}

export async function fetchConciergeState(businessId: string): Promise<ApiResult<ConciergeState>> {
  return apiGet<ConciergeState>(`/onboarding-concierge/businesses/${encodeURIComponent(businessId)}/state`);
}

export async function fetchConciergeWelcome(businessId: string): Promise<ApiResult<ConciergeMessage>> {
  return apiGet<ConciergeMessage>(`/onboarding-concierge/businesses/${encodeURIComponent(businessId)}/welcome`);
}

export async function fetchConciergeSetupStatus(businessId: string): Promise<ApiResult<ConciergeSetupStatus>> {
  return apiGet<ConciergeSetupStatus>(`/onboarding-concierge/businesses/${encodeURIComponent(businessId)}/status`);
}

export async function fetchConciergeTemplates(businessId: string): Promise<ApiResult<Array<{ id: string; label: string; keywords: string[] }>>> {
  return apiGet<Array<{ id: string; label: string; keywords: string[] }>>(`/onboarding-concierge/businesses/${encodeURIComponent(businessId)}/templates`);
}

export async function fetchConciergeTemplatePreview(businessId: string, templateId: string): Promise<ApiResult<IndustryTemplatePreview>> {
  return apiGet<IndustryTemplatePreview>(`/onboarding-concierge/businesses/${encodeURIComponent(businessId)}/templates/${encodeURIComponent(templateId)}`);
}

export async function sendConciergeChat(
  businessId: string,
  message: string,
  history?: Array<{ role: string; content: string }>,
): Promise<ApiResult<ConciergeMessage>> {
  return apiPost<ConciergeMessage>({
    path: `/onboarding-concierge/businesses/${encodeURIComponent(businessId)}/chat`,
    body: { message, history },
  });
}

export interface AutoConfigureResult {
  templateId: string;
  templateLabel: string;
  productsCreated?: number;
  productsSkipped?: boolean;
  businessHoursSet?: boolean;
  paymentMethodsSet?: boolean;
  storefrontEnabled?: boolean;
}

export interface DetectTypeResult {
  template: { id: string; label: string };
  confidence: string;
}

export interface SnoozeResult {
  snoozed: boolean;
  until: string;
}

export interface DismissResult {
  dismissed: boolean;
}

export interface ResumeResult {
  resumed: boolean;
}

export interface CompleteResult {
  complete: boolean;
}

export async function conciergeAutoConfigure(
  businessId: string,
  templateId: string,
  options?: {
    createProducts?: boolean;
    setBusinessHours?: boolean;
    setPaymentMethods?: boolean;
    configureStorefront?: boolean;
  },
): Promise<ApiResult<AutoConfigureResult>> {
  return apiPost<AutoConfigureResult>({
    path: `/onboarding-concierge/businesses/${encodeURIComponent(businessId)}/auto-configure`,
    body: { templateId, ...options },
  });
}

export async function conciergeDetectType(
  businessId: string,
  description: string,
): Promise<ApiResult<DetectTypeResult>> {
  return apiPost<DetectTypeResult>({
    path: `/onboarding-concierge/businesses/${encodeURIComponent(businessId)}/detect-type`,
    body: { description },
  });
}

export async function fetchConciergeNudges(businessId: string): Promise<ApiResult<NudgeItem[]>> {
  return apiGet<NudgeItem[]>(`/onboarding-concierge/businesses/${encodeURIComponent(businessId)}/nudges`);
}

export async function snoozeConciergeNudge(businessId: string, nudgeId: string, days?: number): Promise<ApiResult<SnoozeResult>> {
  return apiPost<SnoozeResult>({
    path: `/onboarding-concierge/businesses/${encodeURIComponent(businessId)}/nudges/${encodeURIComponent(nudgeId)}/snooze`,
    body: { days },
  });
}

export async function dismissConcierge(businessId: string): Promise<ApiResult<DismissResult>> {
  return apiPost<DismissResult>({
    path: `/onboarding-concierge/businesses/${encodeURIComponent(businessId)}/dismiss`,
    body: {},
  });
}

export async function resumeConcierge(businessId: string): Promise<ApiResult<ResumeResult>> {
  return apiPost<ResumeResult>({
    path: `/onboarding-concierge/businesses/${encodeURIComponent(businessId)}/resume`,
    body: {},
  });
}

export async function markConciergeComplete(businessId: string): Promise<ApiResult<CompleteResult>> {
  return apiPost<CompleteResult>({
    path: `/onboarding-concierge/businesses/${encodeURIComponent(businessId)}/complete`,
    body: {},
  });
}

export interface FinancialAlert {
  id: string;
  type: string;
  severity: 'CRITICAL' | 'WARNING' | 'INFO';
  title: string;
  message: string;
  amount?: number;
  percentChange?: number;
  action?: string;
  createdAt: string;
}

export interface FinancialPulse {
  cashPosition: number;
  weeklyRevenue: number;
  lastWeekRevenue: number;
  weeklyRevenueChange: number;
  monthlyRevenue: number;
  monthlyExpenses: number;
  netIncome: number;
  outstandingReceivables: number;
  overdueReceivables: number;
  overdueCount: number;
  alerts: FinancialAlert[];
  topUnpaidInvoices: Array<{
    id: string;
    invoiceNumber: string;
    total: number;
    daysOverdue: number;
    contactName: string;
    priority: 'high' | 'medium' | 'low';
  }>;
  cashFlowForecast: Array<{
    period: string;
    projected: number;
    label: string;
  }>;
}

export interface DetailedCashFlowForecast {
  currentBalance: number;
  projections: Array<{ days: number; label: string; projected: number; confidence: string }>;
  recurringRevenue: number;
  recurringExpenses: number;
  outstandingReceivables: number;
  avgPaymentDays: number;
  risks: string[];
  opportunities: string[];
  collectionPriority: Array<{ invoiceNumber: string; total: number; daysOverdue: number; contactName: string }>;
}

export interface WeeklyBriefingResponse {
  summary: string;
  lastWeekRevenue: number;
  lastWeekExpenses: number;
  lastWeekNet: number;
  outstandingReceivables: number;
  cashPosition: number;
  highlights: string[];
  concerns: string[];
  recommendation: string;
  outlook: string;
}

export async function fetchFinancialPulse(businessId?: string): Promise<ApiResult<FinancialPulse>> {
  const bid = businessId ?? selectedBusinessId();
  return apiGetSimple<FinancialPulse>(`/commerce/businesses/${encodeURIComponent(bid)}/financial-pulse`);
}

export async function fetchFinancialAlerts(businessId?: string): Promise<ApiResult<{ alerts: FinancialAlert[] }>> {
  const bid = businessId ?? selectedBusinessId();
  return apiGetSimple<{ alerts: FinancialAlert[] }>(`/commerce/businesses/${encodeURIComponent(bid)}/financial-alerts`);
}

export async function fetchDetailedCashFlowForecast(businessId?: string): Promise<ApiResult<DetailedCashFlowForecast>> {
  const bid = businessId ?? selectedBusinessId();
  return apiGetSimple<DetailedCashFlowForecast>(`/commerce/businesses/${encodeURIComponent(bid)}/cash-flow-forecast`);
}

export async function generateWeeklyBriefing(businessId?: string): Promise<ApiResult<WeeklyBriefingResponse>> {
  const bid = businessId ?? selectedBusinessId();
  return apiPost<WeeklyBriefingResponse>({ path: `/commerce/businesses/${encodeURIComponent(bid)}/weekly-briefing`, body: {} });
}

export async function submitPublicIntake(slug: string, input: {
  name: string;
  email: string;
  phone?: string;
  category: string;
  description: string;
  budget?: string;
  urgency?: string;
}): Promise<ApiResult<{ id: string; message: string }>> {
  try {
    const res = await fetch(`${API_BASE}/site/storefront/public/${encodeURIComponent(slug)}/intake`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) return { data: null, error: data?.message || 'Failed to submit' };
    return { data, error: null };
  } catch (__nfErr) { console.warn(`[client] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));
    return { data: null, error: 'Network error' };
  }
}

export type ChannelConnection = {
  id: string;
  businessId: string;
  provider: string;
  label: string | null;
  accountEmail: string | null;
  expiresAt: string | null;
  scopes: string | null;

  providerMeta: Record<string, unknown> | null;
  healthState: string;
  healthMessage: string | null;
  lastCheckedAt: string | null;
  createdAt: string;
  updatedAt: string;
  destinations?: ChannelDestination[];
  platform?: string;
  providerType?: string;
  displayName?: string;
  isActive?: boolean;
  healthStatus?: string;
  capabilities?: string[];
};

export type ChannelDestination = {
  id: string;
  connectionId: string;
  platform: string;
  platformId: string | null;
  displayName: string | null;
  avatarUrl: string | null;
  capabilities: string[];
  isActive: boolean;

  destinationMeta: Record<string, unknown> | null;
  businessId: string;
  createdAt: string;
  updatedAt: string;
  connection?: ChannelConnection;
  destinationType?: string;
  externalId?: string;

  metadata?: Record<string, unknown>;
};

export type OutboundContent = {
  id: string;
  businessId: string;
  contentType: string;
  subject?: string;
  body: string;
  mediaUrls?: string[];
  objective?: string;
  audience?: string;
  tone?: string;
  tags?: string[];
  status: string;
  scheduledAt?: string;
  timezone?: string;
  publishedAt?: string;
  createdAt: string;
  updatedAt: string;
  variants?: OutboundVariant[];
  deliveries?: OutboundDelivery[];
};

export type OutboundVariant = {
  id: string;
  contentId: string;
  destinationId: string;
  platform: string;
  body: string;
  subject?: string;
  mediaUrls?: string[];

  metadata?: Record<string, unknown>;
};

export type OutboundDelivery = {
  id: string;
  contentId: string;
  variantId?: string;
  destinationId: string;
  status: string;
  scheduledAt?: string;
  publishedAt?: string;
  failReason?: string;
  retryCount: number;
};

export type DeliverySummaryDelivery = {
  id: string;
  destinationId: string;
  platform?: string;
  displayName?: string | null;
  status: string;
  sentAt?: string | null;
  externalPostId?: string | null;
  errorCode?: string | null;
  errorMessage?: string | null;
  retryCount?: number;
};

export type DeliverySummary = {
  contentId: string;
  contentStatus?: string;
  timezone?: string | null;
  totalDestinations: number;
  published: number;
  failed: number;
  pending: number;
  cancelled: number;
  lastAttemptAt?: string | null;
  deliveries: DeliverySummaryDelivery[];
};

export async function listChannelConnections(businessId?: string): Promise<ApiResult<ChannelConnection[]>> {
  const bid = businessId ?? selectedBusinessId();
  return apiGetSimple<ChannelConnection[]>(`/communications/businesses/${encodeURIComponent(bid)}/connections`);
}

export async function createChannelConnection(data: { provider: string; label?: string; accountEmail?: string; token?: string; refreshToken?: string; scopes?: string; providerMeta?: Record<string, unknown> }, businessId?: string): Promise<ApiResult<ChannelConnection>> {
  const bid = businessId ?? selectedBusinessId();
  return apiPost<ChannelConnection>({ path: `/communications/businesses/${encodeURIComponent(bid)}/connections`, body: data });
}

export async function listChannelDestinations(businessId?: string, opts?: { platform?: string; activeOnly?: boolean }): Promise<ApiResult<ChannelDestination[]>> {
  const bid = businessId ?? selectedBusinessId();
  const params = new URLSearchParams();
  if (opts?.platform) params.set("platform", opts.platform);
  if (opts?.activeOnly) params.set("activeOnly", "true");
  const qs = params.toString();
  return apiGetSimple<ChannelDestination[]>(`/communications/businesses/${encodeURIComponent(bid)}/destinations${qs ? `?${qs}` : ""}`);
}

export async function createOutboundContent(data: { contentType: string; subject?: string; body: string; mediaUrls?: string[]; objective?: string; audience?: string; tone?: string; tags?: string[]; segmentTags?: string[]; contentMeta?: Record<string, unknown> }, businessId?: string): Promise<ApiResult<OutboundContent>> {
  const bid = businessId ?? selectedBusinessId();

  const payload: Record<string, unknown> = { ...data };
  if (data.segmentTags && data.segmentTags.length > 0) {
    payload.contentMeta = { ...(data.contentMeta ?? {}), segmentTags: data.segmentTags };
  }
  return apiPost<OutboundContent>({ path: `/communications/businesses/${encodeURIComponent(bid)}/content`, body: payload });
}

export async function updateOutboundContent(contentId: string, data: Partial<{ subject: string; body: string; mediaUrls: string[]; objective: string; audience: string; tone: string; tags: string[]; segmentTags: string[] }>, businessId?: string): Promise<ApiResult<OutboundContent>> {
  const bid = businessId ?? selectedBusinessId();
  return apiPatch<OutboundContent>(`/communications/businesses/${encodeURIComponent(bid)}/content/${encodeURIComponent(contentId)}`, data);
}

export async function listOutboundContent(businessId?: string, opts?: { contentType?: string; status?: string; limit?: number }): Promise<ApiResult<OutboundContent[]>> {
  const bid = businessId ?? selectedBusinessId();
  const params = new URLSearchParams();
  if (opts?.contentType) params.set("contentType", opts.contentType);
  if (opts?.status) params.set("status", opts.status);
  if (opts?.limit) params.set("limit", String(opts.limit));
  const qs = params.toString();
  return apiGetSimple<OutboundContent[]>(`/communications/businesses/${encodeURIComponent(bid)}/content${qs ? `?${qs}` : ""}`);
}

export async function getOutboundContent(contentId: string, businessId?: string): Promise<ApiResult<OutboundContent>> {
  const bid = businessId ?? selectedBusinessId();
  return apiGetSimple<OutboundContent>(`/communications/businesses/${encodeURIComponent(bid)}/content/${encodeURIComponent(contentId)}`);
}

export async function deleteOutboundContent(contentId: string, businessId?: string): Promise<ApiResult<{ deleted: boolean }>> {
  const bid = businessId ?? selectedBusinessId();
  return apiDelete<{ deleted: boolean }>(`/communications/businesses/${encodeURIComponent(bid)}/content/${encodeURIComponent(contentId)}`);
}

export async function upsertOutboundVariant(contentId: string, data: { platform: string; textBody?: string; htmlBody?: string; mediaUrls?: string[]; variantMeta?: Record<string, unknown>; destinationId?: string }, businessId?: string): Promise<ApiResult<OutboundVariant>> {
  const bid = businessId ?? selectedBusinessId();
  return apiPost<OutboundVariant>({ path: `/communications/businesses/${encodeURIComponent(bid)}/content/${encodeURIComponent(contentId)}/variants`, body: data });
}

export async function publishContentNow(contentId: string, destinationIds: string[], businessId?: string): Promise<ApiResult<{ deliveries: OutboundDelivery[] }>> {
  const bid = businessId ?? selectedBusinessId();
  return apiPost<{ deliveries: OutboundDelivery[] }>({ path: `/communications/businesses/${encodeURIComponent(bid)}/content/${encodeURIComponent(contentId)}/publish`, body: { destinationIds } });
}

export async function scheduleContent(contentId: string, data: { destinationIds: string[]; scheduledAt: string; timezone?: string }, businessId?: string): Promise<ApiResult<{ deliveries: OutboundDelivery[] }>> {
  const bid = businessId ?? selectedBusinessId();
  return apiPost<{ deliveries: OutboundDelivery[] }>({ path: `/communications/businesses/${encodeURIComponent(bid)}/content/${encodeURIComponent(contentId)}/schedule`, body: data });
}

export async function rescheduleDelivery(deliveryId: string, data: { scheduledAt: string; timezone?: string }, businessId?: string): Promise<ApiResult<OutboundDelivery>> {
  const bid = businessId ?? selectedBusinessId();
  return apiPatch<OutboundDelivery>(`/communications/businesses/${encodeURIComponent(bid)}/deliveries/${encodeURIComponent(deliveryId)}/reschedule`, data);
}

export async function cancelDelivery(deliveryId: string, businessId?: string): Promise<ApiResult<OutboundDelivery>> {
  const bid = businessId ?? selectedBusinessId();
  return apiPost<OutboundDelivery>({ path: `/communications/businesses/${encodeURIComponent(bid)}/deliveries/${encodeURIComponent(deliveryId)}/cancel`, body: {} });
}

export async function retryDelivery(deliveryId: string, businessId?: string): Promise<ApiResult<OutboundDelivery>> {
  const bid = businessId ?? selectedBusinessId();
  return apiPost<OutboundDelivery>({ path: `/communications/businesses/${encodeURIComponent(bid)}/deliveries/${encodeURIComponent(deliveryId)}/retry`, body: {} });
}

export async function getDeliverySummary(contentId: string, businessId?: string): Promise<ApiResult<DeliverySummary>> {
  const bid = businessId ?? selectedBusinessId();
  return apiGetSimple<DeliverySummary>(`/communications/businesses/${encodeURIComponent(bid)}/content/${encodeURIComponent(contentId)}/delivery-summary`);
}

export type HealthSummary = {
  total: number;
  healthy: number;
  needsAttention: number;
  expired: number;
  totalDestinations: number;
  activeDestinations: number;
  connections: {
    id: string;
    provider: string;
    label: string | null;
    healthState: string;
    healthMessage: string | null;
    lastCheckedAt: string | null;
    destinationCount: number;
    activeDestinationCount: number;
  }[];
};

export type HealthCheckResult = {
  id: string;
  healthState: string;
  healthMessage: string | null;
  lastCheckedAt: string;
  destinations: ChannelDestination[];
};

export async function getChannelHealthSummary(businessId?: string): Promise<ApiResult<HealthSummary>> {
  const bid = businessId ?? selectedBusinessId();
  return apiGetSimple<HealthSummary>(`/communications/businesses/${encodeURIComponent(bid)}/connections/health-summary`);
}

export async function runChannelHealthCheck(connectionId: string, businessId?: string): Promise<ApiResult<HealthCheckResult>> {
  const bid = businessId ?? selectedBusinessId();
  return apiPost<HealthCheckResult>({ path: `/communications/businesses/${encodeURIComponent(bid)}/connections/${encodeURIComponent(connectionId)}/health-check`, body: {} });
}

export async function toggleChannelDestination(destId: string, isActive: boolean, businessId?: string): Promise<ApiResult<ChannelDestination>> {
  const bid = businessId ?? selectedBusinessId();
  return apiPatch<ChannelDestination>(`/communications/businesses/${encodeURIComponent(bid)}/destinations/${encodeURIComponent(destId)}/toggle`, { isActive });
}

export async function updateChannelConnection(connectionId: string, data: Record<string, unknown>, businessId?: string): Promise<ApiResult<ChannelConnection>> {
  const bid = businessId ?? selectedBusinessId();
  return apiPatch<ChannelConnection>(`/communications/businesses/${encodeURIComponent(bid)}/connections/${encodeURIComponent(connectionId)}`, data);
}

export async function deleteChannelConnection(connectionId: string, businessId?: string): Promise<ApiResult<{ deleted: boolean }>> {
  const bid = businessId ?? selectedBusinessId();
  return apiDelete<{ deleted: boolean }>(`/communications/businesses/${encodeURIComponent(bid)}/connections/${encodeURIComponent(connectionId)}`);
}

export async function syncChannelConnectionsFromSocial(businessId?: string): Promise<ApiResult<{ synced: number; results: { provider: string; connectionId: string; destinations: number }[] }>> {
  const bid = businessId ?? selectedBusinessId();
  return apiPost<{ synced: number; results: { provider: string; connectionId: string; destinations: number }[] }>({
    path: `/communications/businesses/${encodeURIComponent(bid)}/connections/sync-from-social`,
    body: {},
  });
}

export interface EmailValidationResult {
  valid: boolean;
  warnings: { field: string; message: string; severity: 'error' | 'warning' }[];
  audienceSummary: { totalMatching: number; suppressed: number; eligible: number };
  senderConfigured: boolean;
}

export interface AudienceExpandResult {
  contacts: { id: string; email: string; firstName: string | null; lastName: string | null; tags: string[]; ageGroup?: string | null }[];
  total: number;
  suppressed: number;
  availableTags: string[];
}

export interface AudienceHealthResult {
  totalContacts: number;
  withEmail: number;
  suppressed: number;
  optedIn: number;
  emailCoverage: number;
  deliverabilityRate: number;
  segments: { tag: string; count: number }[];
  ageGroups?: { ageGroup: string; count: number }[];
}

export async function validateEmailSend(data: { subject?: string; destinationIds?: string[]; segmentTags?: string[]; ageGroups?: string[] }, businessId?: string): Promise<ApiResult<EmailValidationResult>> {
  const bid = businessId ?? selectedBusinessId();
  return apiPost<EmailValidationResult>({
    path: `/communications/businesses/${encodeURIComponent(bid)}/email/validate-send`,
    body: data,
  });
}

export async function expandAudience(data: { segmentTags?: string[]; ageGroups?: string[]; limit?: number; channel?: string }, businessId?: string): Promise<ApiResult<AudienceExpandResult>> {
  const bid = businessId ?? selectedBusinessId();
  return apiPost<AudienceExpandResult>({
    path: `/communications/businesses/${encodeURIComponent(bid)}/audience/expand`,
    body: data,
  });
}

export async function getAudienceHealth(businessId?: string): Promise<ApiResult<AudienceHealthResult>> {
  const bid = businessId ?? selectedBusinessId();
  return apiGet<AudienceHealthResult>(`/communications/businesses/${encodeURIComponent(bid)}/audience/health`);
}

// --- Content AI ---

export interface AiDraftResult {
  body: string;
  subject: string | null;
  hashtags: string[];
  cta: string;
}

export interface AiRewriteResult {
  body: string;
  subject: string | null;
  hashtags: string[];
}

export interface AiSubjectsResult {
  subjects: string[];
}

export interface AiCtaResult {
  ctas: { text: string; style: string }[];
}

export interface AiHashtagsResult {
  hashtags: string[];
  groups: Record<string, string[]>;
}

export interface AiShortenExpandResult {
  body: string;
}

export interface AiChannelsResult {
  recommended: { channel: string; reason: string; priority: string }[];
}

export interface AiSendTimeResult {
  suggestions: { day: string; time: string; reason: string; score: number }[];
  bestWindow: string;
}

export interface AiPreviewTextResult {
  previews: { text: string; approach: string; charCount: number }[];
}

export interface AiAudienceSegmentsResult {
  segments: { name: string; description: string; reason: string; expectedImpact: string; estimatedReach: string }[];
  primarySegment: string;
}

export interface AiContentIdeasResult {
  ideas: { title: string; brief: string; contentType: string; category: string; effort: string; dataSource?: string }[];
}

export async function aiGenerateDraft(data: { contentType: string; objective?: string; tone?: string; audience?: string; topic?: string; existingBody?: string }, businessId?: string): Promise<ApiResult<AiDraftResult>> {
  const bid = businessId ?? selectedBusinessId();
  return apiPost<AiDraftResult>({ path: `/communications/businesses/${encodeURIComponent(bid)}/content-ai/generate-draft`, body: data });
}

export async function aiRewriteContent(data: { body: string; targetChannel: string; tone?: string; objective?: string }, businessId?: string): Promise<ApiResult<AiRewriteResult>> {
  const bid = businessId ?? selectedBusinessId();
  return apiPost<AiRewriteResult>({ path: `/communications/businesses/${encodeURIComponent(bid)}/content-ai/rewrite`, body: data });
}

export async function aiSuggestSubjects(data: { body: string; objective?: string; tone?: string; audience?: string }, businessId?: string): Promise<ApiResult<AiSubjectsResult>> {
  const bid = businessId ?? selectedBusinessId();
  return apiPost<AiSubjectsResult>({ path: `/communications/businesses/${encodeURIComponent(bid)}/content-ai/suggest-subjects`, body: data });
}

export async function aiSuggestCta(data: { body: string; objective?: string; contentType?: string }, businessId?: string): Promise<ApiResult<AiCtaResult>> {
  const bid = businessId ?? selectedBusinessId();
  return apiPost<AiCtaResult>({ path: `/communications/businesses/${encodeURIComponent(bid)}/content-ai/suggest-cta`, body: data });
}

export async function aiSuggestHashtags(data: { body: string; industry?: string }, businessId?: string): Promise<ApiResult<AiHashtagsResult>> {
  const bid = businessId ?? selectedBusinessId();
  return apiPost<AiHashtagsResult>({ path: `/communications/businesses/${encodeURIComponent(bid)}/content-ai/suggest-hashtags`, body: data });
}

export async function aiShortenExpand(data: { body: string; action: "shorten" | "expand"; targetChannel?: string }, businessId?: string): Promise<ApiResult<AiShortenExpandResult>> {
  const bid = businessId ?? selectedBusinessId();
  return apiPost<AiShortenExpandResult>({ path: `/communications/businesses/${encodeURIComponent(bid)}/content-ai/shorten-expand`, body: data });
}

export async function aiSuggestChannels(data: { body: string; objective?: string; audience?: string; availableChannels: string[] }, businessId?: string): Promise<ApiResult<AiChannelsResult>> {
  const bid = businessId ?? selectedBusinessId();
  return apiPost<AiChannelsResult>({ path: `/communications/businesses/${encodeURIComponent(bid)}/content-ai/suggest-channels`, body: data });
}

export async function aiSuggestSendTime(data: { contentType: string; audience?: string; timezone?: string }, businessId?: string): Promise<ApiResult<AiSendTimeResult>> {
  const bid = businessId ?? selectedBusinessId();
  return apiPost<AiSendTimeResult>({ path: `/communications/businesses/${encodeURIComponent(bid)}/content-ai/suggest-time`, body: data });
}

export async function aiSuggestPreviewText(data: { subject: string; body: string; objective?: string }, businessId?: string): Promise<ApiResult<AiPreviewTextResult>> {
  const bid = businessId ?? selectedBusinessId();
  return apiPost<AiPreviewTextResult>({ path: `/communications/businesses/${encodeURIComponent(bid)}/content-ai/suggest-preview-text`, body: data });
}

export async function aiSuggestAudienceSegments(data: { body: string; contentType?: string; objective?: string; existingSegments?: string[] }, businessId?: string): Promise<ApiResult<AiAudienceSegmentsResult>> {
  const bid = businessId ?? selectedBusinessId();
  return apiPost<AiAudienceSegmentsResult>({ path: `/communications/businesses/${encodeURIComponent(bid)}/content-ai/suggest-audience-segments`, body: data });
}

export async function aiSuggestContentIdeas(data: { objective?: string; audience?: string; recentTopics?: string[]; contentType?: string }, businessId?: string): Promise<ApiResult<AiContentIdeasResult>> {
  const bid = businessId ?? selectedBusinessId();
  return apiPost<AiContentIdeasResult>({ path: `/communications/businesses/${encodeURIComponent(bid)}/content-ai/suggest-content-ideas`, body: data });
}

// --- Delivery Log ---

export interface DeliveryListItem {
  id: string;
  contentId: string;
  destinationId: string;
  status: string;
  scheduledAt: string | null;
  sentAt: string | null;
  externalPostId: string | null;
  externalUrl: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  retryCount: number;
  recipientEmail: string | null;
  recipientPhone: string | null;
  contactId: string | null;
  createdAt: string;
  updatedAt: string;
  destination: { platform: string; displayName: string | null; label: string | null } | null;
  content: { id: string; subject: string | null; contentType: string; status: string } | null;
}

export interface DeliveryListResult {
  deliveries: DeliveryListItem[];
  total: number;
  limit: number;
  offset: number;
}

export interface DeliveryEventItem {
  id: string;
  deliveryId: string;
  eventType: string;
  statusBefore: string;
  statusAfter: string;
  attemptNumber: number | null;
  errorCode: string | null;
  errorMessage: string | null;

  resultData: Record<string, unknown> | null;
  createdAt: string;
}

export async function listDeliveries(businessId?: string, opts?: { status?: string; channel?: string; contentId?: string; contentType?: string; dateFrom?: string; dateTo?: string; limit?: number; offset?: number }): Promise<ApiResult<DeliveryListResult>> {
  const bid = businessId ?? selectedBusinessId();
  const params = new URLSearchParams();
  if (opts?.status) params.set("status", opts.status);
  if (opts?.channel) params.set("channel", opts.channel);
  if (opts?.contentId) params.set("contentId", opts.contentId);
  if (opts?.contentType) params.set("contentType", opts.contentType);
  if (opts?.dateFrom) params.set("dateFrom", opts.dateFrom);
  if (opts?.dateTo) params.set("dateTo", opts.dateTo);
  if (opts?.limit) params.set("limit", String(opts.limit));
  if (opts?.offset) params.set("offset", String(opts.offset));
  const qs = params.toString();
  return apiGetSimple<DeliveryListResult>(`/communications/businesses/${encodeURIComponent(bid)}/deliveries${qs ? `?${qs}` : ""}`);
}

export async function getDeliveryEvents(deliveryId: string, businessId?: string): Promise<ApiResult<DeliveryEventItem[]>> {
  const bid = businessId ?? selectedBusinessId();
  return apiGetSimple<DeliveryEventItem[]>(`/communications/businesses/${encodeURIComponent(bid)}/deliveries/${encodeURIComponent(deliveryId)}/events`);
}

export async function retryAllFailedDeliveries(contentId: string, businessId?: string): Promise<ApiResult<{ retried: number }>> {
  const bid = businessId ?? selectedBusinessId();
  return apiPost<{ retried: number }>({ path: `/communications/businesses/${encodeURIComponent(bid)}/content/${encodeURIComponent(contentId)}/retry-all`, body: {} });
}

export interface QualificationFlowConfig {
  enabled: boolean;
  title?: string;
  subtitle?: string;
  showBudgetQuestion?: boolean;
  showUrgencyQuestion?: boolean;
  showExecutionPreference?: boolean;
  questions?: QualificationQuestion[];
  packageMappings?: { productId: string; answerWeights: Record<string, Record<string, number>> }[];
  intakeChecklist?: { id: string; label: string; type: 'text' | 'file' | 'color' | 'textarea'; required?: boolean }[];
}

export interface QualificationQuestion {
  id: string;
  label: string;
  type: 'single' | 'multi';
  options: { value: string; label: string; tags?: string[] }[];
}

export interface QualificationRecommendation {
  productId: string;
  productName: string;
  score: number;
  executionModel?: string;
  price: number;
  currency: string;
  matchReasons: string[];
}

export interface QualificationJourneyAnalytics {
  total: number;
  statusCounts: Record<string, number>;
  conversionFunnel: {
    started: number;
    recommended: number;
    packageSelected: number;
    intakeCompleted: number;
    converted: number;
  };
  completionRate: number;
  recentJourneys: {
    id: string;
    status: string;
    customerName?: string;
    customerEmail?: string;
    selectedProductId?: string;
    executionModelChosen?: string;
    intakeCompleted: boolean;
    source: string;
    createdAt: string;
    recommendedProductIds: string[];
  }[];
}

export async function fetchQualificationConfig(businessId: string): Promise<ApiResult<QualificationFlowConfig | null>> {
  return apiGetSimple<QualificationFlowConfig | null>(`/site/businesses/${encodeURIComponent(businessId)}/qualification-config`);
}

export async function updateQualificationConfig(businessId: string, config: QualificationFlowConfig): Promise<ApiResult<QualificationFlowConfig>> {
  const url = `${API_BASE}/site/businesses/${encodeURIComponent(businessId)}/qualification-config`;
  // CR-R015d-1: an ApiResult helper answers "No business selected"; fetchWithAuthRetry would throw it.
  if (namesNoBusiness(url)) return noBusinessSelected();
  const res = await fetchWithAuthRetry(url, {
    method: 'PUT',
    headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify(config),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) return { data: null, error: data?.message || 'Failed to update' };
  return { data, error: null };
}

export async function fetchQualificationAnalytics(businessId: string): Promise<ApiResult<QualificationJourneyAnalytics>> {
  return apiGetSimple<QualificationJourneyAnalytics>(`/site/businesses/${encodeURIComponent(businessId)}/qualification-analytics`);
}

export async function quoteFromConversation(businessId: string, conversationText: string): Promise<ApiResult<unknown>> {
  return apiPost<unknown>({ path: `/commerce/businesses/${encodeURIComponent(businessId)}/ai-quote-from-conversation`, body: { conversationText } });
}
