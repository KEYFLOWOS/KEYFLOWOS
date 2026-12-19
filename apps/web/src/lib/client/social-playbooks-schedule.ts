import { API_BASE, getAuthHeaders } from "../api";
import { z } from "zod";
import { apiGet, type ApiResult, selectedBusinessId, apiPost, apiPatch, fetchWithAuthRetry, apiDelete, apiGetSimple } from "./transport";
import { serviceRowSchema, type Service, type StaffMember, type SocialPost, type SocialConnection, type Playbook } from "./quotes-identity-services";
import type { Booking } from "./core-schemas";

/**
 * CATALOG-GAPS (FU-L-064, journey B3): the services a document's line picker offers. The picker is a convenience
 * beside the products and a typed line, so this read is quiet: a failed read, or a row that is not a service, lists
 * nothing and logs no schema error (fetchServices reports both).
 */
export async function fetchLineServices(businessId: string): Promise<ApiResult<Service[]>> {
  const res = await apiGet<unknown>(`/bookings/businesses/${encodeURIComponent(businessId)}/services`);
  if (res.error || !Array.isArray(res.data)) return { data: [], error: res.error };
  const rows: Service[] = [];
  for (const raw of res.data) {
    const parsed = serviceRowSchema.safeParse(raw);
    if (parsed.success) rows.push(parsed.data);
  }
  return { data: rows, error: null };
}

export async function createService(input: { businessId?: string; name: string; durationMins: number; price: number; description?: string; currency?: string; sourceProductId?: string }) {
  const businessId = input.businessId ?? selectedBusinessId();
  return apiPost<Service>({
    path: `/bookings/businesses/${encodeURIComponent(businessId)}/services`,
    body: { name: input.name, duration: input.durationMins, price: input.price, description: input.description, currency: input.currency ?? "TTD", sourceProductId: input.sourceProductId },
  });
}

/**
 * CATALOG-GAPS (FU-L-064, journey B2): Schedule > Services' New service. The body is exactly what the owner filled:
 * name, duration (minutes), price, the staff ids and the deposit (the server's rule: catalog.service.ts
 * normalizeServiceDeposit; depositRequired false sends no type or value). The service is priced in the business
 * currency (Service has no currency of its own).
 */
export async function createBookableService(
  input: {
    name: string;
    duration: number;
    price: number;
    /** Omitted: the service is made with no staff (the form omits it when the staff list could not be read). */
    staffIds?: string[];
    depositRequired: boolean;
    depositType?: "PERCENT" | "FIXED";
    depositValue?: number;
  },
  businessId: string = selectedBusinessId(),
) {
  return apiPost<Service>({
    path: `/bookings/businesses/${encodeURIComponent(businessId)}/services`,
    body: input,
  });
}

export async function updateService(
  serviceId: string,
  data: {
    name?: string;
    duration?: number;
    price?: number;
    description?: string;
    bufferMins?: number | null;
    leadTimeMins?: number | null;
    depositRequired?: boolean;
    depositType?: "PERCENT" | "FIXED" | null;
    depositValue?: number | null;
    /** CATALOG-GAPS (journey B2): replaces the service's staff. */
    staffIds?: string[];
  },
  businessId: string = selectedBusinessId(),
) {
  return apiPatch<Service>(
    `/bookings/businesses/${encodeURIComponent(businessId)}/services/${encodeURIComponent(serviceId)}`,
    data,
  );
}

export async function deleteService(serviceId: string, businessId: string = selectedBusinessId()) {
  try {
    const res = await fetchWithAuthRetry(`${API_BASE}/bookings/businesses/${encodeURIComponent(businessId)}/services/${encodeURIComponent(serviceId)}`, {
      method: "DELETE",
      headers: getAuthHeaders(),
    });
    if (!res.ok) return { error: res.statusText };
    return { error: null };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Network error" };
  }
}

export async function fetchStaff(businessId: string = selectedBusinessId()) {
  return apiGet(
    `/bookings/businesses/${encodeURIComponent(businessId)}/staff`,
    z.array(z.object({
      id: z.string(),
      name: z.string(),
      email: z.string().nullable().optional(),
    })),
    [],
  );
}

export async function createStaff(input: { businessId?: string; name: string; email?: string }) {
  const businessId = input.businessId ?? selectedBusinessId();
  return apiPost<StaffMember>({
    path: `/bookings/businesses/${encodeURIComponent(businessId)}/staff`,
    body: { name: input.name, email: input.email },
  });
}

export async function deleteStaff(staffId: string, businessId: string = selectedBusinessId()) {
  try {
    const res = await fetchWithAuthRetry(`${API_BASE}/bookings/businesses/${encodeURIComponent(businessId)}/staff/${encodeURIComponent(staffId)}`, {
      method: "DELETE",
      headers: getAuthHeaders(),
    });
    if (!res.ok) return { error: res.statusText };
    return { error: null };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Network error" };
  }
}

export async function fetchPosts(businessId: string = selectedBusinessId(), opts?: { status?: string; limit?: number }) {
  const params = new URLSearchParams();
  if (opts?.status) params.set("status", opts.status);
  if (opts?.limit) params.set("limit", String(opts.limit));
  const qs = params.toString();
  return apiGet(
    `/social/businesses/${encodeURIComponent(businessId)}/posts${qs ? `?${qs}` : ""}`,
    z.array(z.object({
      id: z.string(),
      content: z.string(),
      status: z.string(),
      scheduledAt: z.string().nullable().optional(),
      postedAt: z.string().nullable().optional(),
      failedAt: z.string().nullable().optional(),
      scheduledFor: z.string().nullable().optional(),
      publishedAt: z.string().nullable().optional(),
      channelIds: z.array(z.string()).optional(),
      mediaUrls: z.array(z.string()).optional(),
      externalUrl: z.string().nullable().optional(),
      externalPostId: z.string().nullable().optional(),
      lastError: z.string().nullable().optional(),
      publishResults: z.array(z.record(z.string(), z.unknown())).nullable().optional(),
      createdAt: z.string(),
    })),
    [],
  );
}

export async function postNow(input: { businessId?: string; content: string; mediaUrls?: string[]; channelIds?: string[] }) {
  const businessId = input.businessId ?? selectedBusinessId();
  return apiPost<{ post: SocialPost; results: Array<Record<string, unknown>> }>({
    path: `/social/businesses/${encodeURIComponent(businessId)}/posts/now`,
    body: { content: input.content, mediaUrls: input.mediaUrls, channelIds: input.channelIds },
  });
}

export async function schedulePost(input: { businessId?: string; content: string; mediaUrls?: string[]; channelIds?: string[]; scheduleAt: string }) {
  const businessId = input.businessId ?? selectedBusinessId();
  return apiPost<SocialPost>({
    path: `/social/businesses/${encodeURIComponent(businessId)}/posts/schedule`,
    body: { content: input.content, mediaUrls: input.mediaUrls, channelIds: input.channelIds, scheduleAt: input.scheduleAt },
  });
}

export async function fetchRecentExternalPosts(businessId: string = selectedBusinessId(), platform?: string) {
  const qs = platform ? `?platform=${encodeURIComponent(platform)}` : "";
  return apiGet(
    `/social/businesses/${encodeURIComponent(businessId)}/recent-posts${qs}`,
    z.array(z.object({
      platform: z.string(),
      platformPostId: z.string(),
      content: z.string().optional(),
      externalUrl: z.string().optional(),
      publishedAt: z.string().optional(),
    })),
    [],
  );
}

export async function createPost(input: { businessId?: string; content: string; mediaUrls?: string[]; scheduledFor?: string; channelIds?: string[] }) {
  const businessId = input.businessId ?? selectedBusinessId();
  return apiPost<SocialPost>({
    path: `/social/businesses/${encodeURIComponent(businessId)}/posts`,
    body: { content: input.content, mediaUrls: input.mediaUrls, scheduledFor: input.scheduledFor, channelIds: input.channelIds },
  });
}

export async function updatePost(postId: string, data: { content?: string; scheduledAt?: string | null; channelIds?: string[]; mediaUrls?: string[] }, businessId: string = selectedBusinessId()) {
  return apiPatch<SocialPost>(
    `/social/businesses/${encodeURIComponent(businessId)}/posts/${encodeURIComponent(postId)}`,
    data,
  );
}

export async function deletePost(postId: string, businessId: string = selectedBusinessId()) {
  return apiDelete<SocialPost>(
    `/social/businesses/${encodeURIComponent(businessId)}/posts/${encodeURIComponent(postId)}`,
  );
}

export async function publishPost(postId: string, channelIds?: string[], businessId: string = selectedBusinessId()) {
  return apiPost<SocialPost>({
    path: `/social/businesses/${encodeURIComponent(businessId)}/posts/${encodeURIComponent(postId)}/publish`,
    body: { channelIds },
  });
}

export async function fetchSocialConnections(businessId: string = selectedBusinessId()) {
  return apiGet(
    `/social/businesses/${encodeURIComponent(businessId)}/connections`,
    z.array(z.object({
      id: z.string(),
      platform: z.string(),
      platformId: z.string().nullable().optional(),
      accountName: z.string().nullable().optional(),
      profilePicture: z.string().nullable().optional(),
      status: z.string(),
      scopes: z.string().nullable().optional(),
      expiresAt: z.string().nullable().optional(),
      createdAt: z.string(),
      updatedAt: z.string(),
    })),
    [],
  );
}

export async function startSocialOAuth(platform: string, businessId: string = selectedBusinessId()) {
  return apiPost<{ authUrl: string; redirectUri: string; state?: string }>({
    path: `/social/businesses/${encodeURIComponent(businessId)}/connections/${encodeURIComponent(platform)}/oauth/start`,
    body: {},
  });
}

export async function completeSocialOAuth(platform: string, code: string, state?: string, businessId: string = selectedBusinessId()) {
  return apiPost<{ success: boolean; error?: string; connection?: SocialConnection }>({
    path: `/social/businesses/${encodeURIComponent(businessId)}/connections/${encodeURIComponent(platform)}/oauth/callback`,
    body: { code, state },
  });
}

export async function fetchOAuthAvailability(businessId: string = selectedBusinessId()) {
  return apiGetSimple<Record<string, boolean>>(
    `/social/businesses/${encodeURIComponent(businessId)}/connections/oauth-availability`,
  );
}

export async function connectSocialManual(platform: string, data: { token: string; platformId?: string; accountName?: string }, businessId: string = selectedBusinessId()) {
  return apiPost<SocialConnection>({
    path: `/social/businesses/${encodeURIComponent(businessId)}/connections/${encodeURIComponent(platform)}/manual`,
    body: data,
  });
}

export async function disconnectSocial(platform: string, businessId: string = selectedBusinessId()) {
  return apiDelete<{ success: boolean }>(
    `/social/businesses/${encodeURIComponent(businessId)}/connections/${encodeURIComponent(platform)}`,
  );
}

export async function testSocialConnection(platform: string, businessId: string = selectedBusinessId()) {
  return apiPost<{ success: boolean; error?: string; status?: string; account?: { id: string; name: string } }>({
    path: `/social/businesses/${encodeURIComponent(businessId)}/connections/${encodeURIComponent(platform)}/test`,
    body: {},
  });
}

export type SocialAnalytics = {
  totalLikes: number;
  totalComments: number;
  totalShares: number;
  totalReach: number;
  totalImpressions: number;
  platformBreakdown: {
    platform: string;
    likes: number;
    comments: number;
    shares: number;
    reach: number;
    impressions: number;
    saves?: number;
    views?: number;
    followers?: number;
    engagementRate?: number;
  }[];
  postEngagements: {
    postId: string;
    platformPostId: string;
    platform: string;
    likes: number;
    comments: number;
    shares: number;
    reach: number;
    impressions: number;
    saves?: number;
    views?: number;
    fetchedAt: string;
  }[];
  connectedPlatforms: string[];
  lastUpdated: string;
};

export async function fetchSocialAnalytics(businessId: string = selectedBusinessId()) {
  return apiGet<SocialAnalytics>(
    `/social/businesses/${encodeURIComponent(businessId)}/analytics`,
    z.object({
      totalLikes: z.number(),
      totalComments: z.number(),
      totalShares: z.number(),
      totalReach: z.number(),
      totalImpressions: z.number(),
      platformBreakdown: z.array(z.object({
        platform: z.string(),
        likes: z.number(),
        comments: z.number(),
        shares: z.number(),
        reach: z.number(),
        impressions: z.number(),
        saves: z.number().optional(),
        views: z.number().optional(),
        followers: z.number().optional(),
        engagementRate: z.number().optional(),
      })),
      postEngagements: z.array(z.object({
        postId: z.string(),
        platformPostId: z.string(),
        platform: z.string(),
        likes: z.number(),
        comments: z.number(),
        shares: z.number(),
        reach: z.number(),
        impressions: z.number(),
        saves: z.number().optional(),
        views: z.number().optional(),
        fetchedAt: z.string(),
      })),
      connectedPlatforms: z.array(z.string()),
      lastUpdated: z.string(),
    }),
  );
}

export async function fetchAccountMetrics(businessId: string = selectedBusinessId()) {
  return apiGet<{ platform: string; likes: number; comments: number; shares: number; reach: number; impressions: number; followers?: number }[]>(
    `/social/businesses/${encodeURIComponent(businessId)}/account-metrics`,
    z.array(z.object({
      platform: z.string(),
      likes: z.number(),
      comments: z.number(),
      shares: z.number(),
      reach: z.number(),
      impressions: z.number(),
      followers: z.number().optional(),
    })),
    [],
  );
}

export async function fetchPlaybooks(businessId: string = selectedBusinessId()) {
  return apiGet(
    `/automation/businesses/${encodeURIComponent(businessId)}/playbooks`,
    z.array(z.object({
      id: z.string(),
      name: z.string(),
      triggerEvent: z.string(),
      condition: z.string().nullable().optional(),
      actions: z.unknown().optional(),
      enabled: z.boolean(),
      lastRunAt: z.string().nullable().optional(),
      runCount: z.number().optional(),
      createdAt: z.string(),
    })),
    [],
  );
}

export async function createPlaybook(input: { businessId?: string; name: string; triggerEvent: string; actions: unknown; condition?: string }) {
  const businessId = input.businessId ?? selectedBusinessId();
  return apiPost<Playbook>({
    path: `/automation/businesses/${encodeURIComponent(businessId)}/playbooks`,
    body: { name: input.name, triggerEvent: input.triggerEvent, actions: input.actions, condition: input.condition || null },
  });
}

export async function updatePlaybook(input: { businessId?: string; playbookId: string; name?: string; triggerEvent?: string; condition?: string | null; actions?: unknown; enabled?: boolean }) {
  const businessId = input.businessId ?? selectedBusinessId();
  try {
    const res = await fetchWithAuthRetry(`${API_BASE}/automation/businesses/${encodeURIComponent(businessId)}/playbooks/${encodeURIComponent(input.playbookId)}`, {
      method: "PATCH",
      headers: { ...getAuthHeaders(), "Content-Type": "application/json" },
      body: JSON.stringify({ name: input.name, triggerEvent: input.triggerEvent, condition: input.condition, actions: input.actions, enabled: input.enabled }),
    });
    const json = await res.json().catch(() => null);
    if (!res.ok) return { data: null, error: res.statusText };
    return { data: json as Playbook, error: null };
  } catch (e) {
    return { data: null, error: e instanceof Error ? e.message : "Network error" };
  }
}

export async function testRunPlaybook(input: { businessId?: string; playbookId: string }): Promise<ApiResult<{ success: boolean; message?: string; error?: string }>> {
  const businessId = input.businessId ?? selectedBusinessId();
  return apiPost<{ success: boolean; message?: string; error?: string }>({
    path: `/automation/businesses/${encodeURIComponent(businessId)}/playbooks/${encodeURIComponent(input.playbookId)}/test-run`,
    body: {},
  });
}

export async function aiGenerateFlow(input: { businessId?: string; prompt: string }): Promise<ApiResult<{ success: boolean; flow?: { name: string; triggerEvent: string; actions: { type: string; config?: Record<string, string> }[]; conditions: string[]; reasoning: string }; error?: string }>> {
  const businessId = input.businessId ?? selectedBusinessId();
  return apiPost<{ success: boolean; flow?: { name: string; triggerEvent: string; actions: { type: string; config?: Record<string, string> }[]; conditions: string[]; reasoning: string }; error?: string }>({
    path: `/automation/businesses/${encodeURIComponent(businessId)}/ai/generate-flow`,
    body: { prompt: input.prompt },
  });
}

/* ---------- KEY Talk Pipeline — Flow Automations ---------- */

export async function keyInterpretFlow(input: { businessId?: string; intent: string }): Promise<ApiResult<{ success: boolean; interpretation?: string; recommendation?: string; confidence?: number; proposedFlow?: unknown; alternatives?: unknown[]; error?: string }>> {
  const businessId = input.businessId ?? selectedBusinessId();
  return apiPost({ path: `/automation/businesses/${encodeURIComponent(businessId)}/key/interpret`, body: { intent: input.intent } });
}

export async function keyBuildFlow(input: { businessId?: string; proposedFlow: unknown }): Promise<ApiResult<{ success: boolean; flowId?: string; flow?: unknown; error?: string }>> {
  const businessId = input.businessId ?? selectedBusinessId();
  return apiPost({ path: `/automation/businesses/${encodeURIComponent(businessId)}/key/build`, body: { proposedFlow: input.proposedFlow } });
}

export async function keyExecuteFlow(input: { businessId?: string; flowId: string; testContext?: Record<string, unknown> }): Promise<ApiResult<{ success: boolean; executed?: boolean; actionsRun?: string[]; error?: string; proof?: unknown }>> {
  const businessId = input.businessId ?? selectedBusinessId();
  return apiPost({ path: `/automation/businesses/${encodeURIComponent(businessId)}/key/execute`, body: { flowId: input.flowId, testContext: input.testContext } });
}

export async function keyTalkFlow(input: { businessId?: string; intent: string; autoExecute?: boolean }): Promise<ApiResult<unknown>> {
  const businessId = input.businessId ?? selectedBusinessId();
  return apiPost({ path: `/automation/businesses/${encodeURIComponent(businessId)}/key/talk`, body: { intent: input.intent, autoExecute: input.autoExecute } });
}

/* ---------- KEY Talk Pipeline — Autopilot Delegations ---------- */

export async function keyInterpretDelegation(input: { businessId?: string; intent: string }): Promise<ApiResult<{ success: boolean; interpretation?: string; recommendation?: string; confidence?: number; recommendedLoopType?: string; proposedConfig?: unknown; alternatives?: unknown[]; error?: string }>> {
  const businessId = input.businessId ?? selectedBusinessId();
  return apiPost({ path: `/autopilot/businesses/${encodeURIComponent(businessId)}/key/interpret`, body: { intent: input.intent } });
}

export async function keyBuildDelegation(input: { businessId?: string; recommendedLoopType: string; proposedConfig?: unknown; enabled?: boolean }): Promise<ApiResult<{ success: boolean; loopId?: string; loop?: unknown; error?: string }>> {
  const businessId = input.businessId ?? selectedBusinessId();
  return apiPost({ path: `/autopilot/businesses/${encodeURIComponent(businessId)}/key/build`, body: { recommendedLoopType: input.recommendedLoopType, proposedConfig: input.proposedConfig, enabled: input.enabled } });
}

export async function keyExecuteDelegation(input: { businessId?: string; loopId: string }): Promise<ApiResult<{ success: boolean; result?: unknown; proof?: unknown; error?: string }>> {
  const businessId = input.businessId ?? selectedBusinessId();
  return apiPost({ path: `/autopilot/businesses/${encodeURIComponent(businessId)}/key/execute`, body: { loopId: input.loopId } });
}

export async function keyTalkDelegation(input: { businessId?: string; intent: string; autoExecute?: boolean }): Promise<ApiResult<unknown>> {
  const businessId = input.businessId ?? selectedBusinessId();
  return apiPost({ path: `/autopilot/businesses/${encodeURIComponent(businessId)}/key/talk`, body: { intent: input.intent, autoExecute: input.autoExecute } });
}

/* ---------- KEY Talk — Calendar ---------- */

export async function keyInterpretCalendar(input: { businessId?: string; intent: string }): Promise<ApiResult<{ success: boolean; interpretation?: string; actionType?: string; recommendation?: string; confidence?: number; proposedEvent?: unknown; alternatives?: unknown[]; error?: string }>> {
  const businessId = input.businessId ?? selectedBusinessId();
  return apiPost({ path: `/calendar/businesses/${encodeURIComponent(businessId)}/key/interpret`, body: { intent: input.intent } });
}

export async function keyBuildCalendar(input: { businessId?: string; proposedEvent: unknown }): Promise<ApiResult<{ success: boolean; eventId?: string; event?: unknown; error?: string }>> {
  const businessId = input.businessId ?? selectedBusinessId();
  return apiPost({ path: `/calendar/businesses/${encodeURIComponent(businessId)}/key/build`, body: { proposedEvent: input.proposedEvent } });
}

export async function keyExecuteCalendar(input: { businessId?: string; eventId: string }): Promise<ApiResult<{ success: boolean; executed?: boolean; event?: unknown; error?: string; proof?: unknown }>> {
  const businessId = input.businessId ?? selectedBusinessId();
  return apiPost({ path: `/calendar/businesses/${encodeURIComponent(businessId)}/key/execute`, body: { eventId: input.eventId } });
}

export async function keyTalkCalendar(input: { businessId?: string; intent: string; autoExecute?: boolean }): Promise<ApiResult<unknown>> {
  const businessId = input.businessId ?? selectedBusinessId();
  return apiPost({ path: `/calendar/businesses/${encodeURIComponent(businessId)}/key/talk`, body: { intent: input.intent, autoExecute: input.autoExecute } });
}

export async function getCalendarAuthUrl(businessId?: string) {
  const bid = businessId ?? selectedBusinessId();
  return apiGet(
    `/bookings/businesses/${encodeURIComponent(bid)}/calendar/auth-url`,
    z.object({ url: z.string() }),
  );
}

export async function getCalendarStatus(businessId?: string) {
  const bid = businessId ?? selectedBusinessId();
  return apiGet(
    `/bookings/businesses/${encodeURIComponent(bid)}/calendar/status`,
    z.object({ connected: z.boolean(), email: z.string().optional() }),
  );
}

export async function disconnectCalendar(businessId?: string) {
  const bid = businessId ?? selectedBusinessId();
  return apiPost<{ success: boolean }>({
    path: `/bookings/businesses/${encodeURIComponent(bid)}/calendar/disconnect`,
    body: {},
  });
}

export async function syncBookingToCalendar(bookingId: string, businessId?: string) {
  const bid = businessId ?? selectedBusinessId();
  return apiPost<{ success: boolean; eventId?: string }>({
    path: `/bookings/businesses/${encodeURIComponent(bid)}/bookings/${encodeURIComponent(bookingId)}/sync-calendar`,
    body: {},
  });
}

export interface GoogleCalendarEvent {
  id: string;
  summary: string;
  description?: string;
  start: string;
  end: string;
  allDay: boolean;
  htmlLink?: string;
  location?: string;
  organizer?: string;
}

export async function fetchGoogleCalendarEvents(
  businessId: string,
  timeMin: string,
  timeMax: string,
) {
  return apiGet(
    `/bookings/businesses/${encodeURIComponent(businessId)}/calendar/events?timeMin=${encodeURIComponent(timeMin)}&timeMax=${encodeURIComponent(timeMax)}`,
    z.array(
      z.object({
        id: z.string(),
        summary: z.string(),
        description: z.string().optional(),
        start: z.string(),
        end: z.string(),
        allDay: z.boolean(),
        htmlLink: z.string().optional(),
        location: z.string().optional(),
        organizer: z.string().optional(),
      }),
    ),
  );
}

/**
 * Who cancelled a booking (V1-84, D-65). Only a CUSTOMER cancel forfeits a paid deposit (D-26); the server reads a
 * cancel that names no initiator as a customer cancel, so the booking drawer always sends one (FU-L-087).
 */
export type BookingCancelInitiator = "CUSTOMER" | "BUSINESS";

export async function updateBookingStatus(
  bookingId: string,
  status: string,
  businessId?: string,
  cancelledBy?: BookingCancelInitiator,
) {
  const bid = businessId ?? selectedBusinessId();
  return apiPost<Booking>({
    path: `/bookings/businesses/${encodeURIComponent(bid)}/bookings/${encodeURIComponent(bookingId)}/status`,
    body: cancelledBy ? { status, cancelledBy } : { status },
  });
}

export type BookingInvoiceResult = {
  invoiceId: string;
  invoiceNumber: string;
  alreadyExisted: boolean;
};

export async function createInvoiceFromBooking(bookingId: string, businessId?: string) {
  const bid = businessId ?? selectedBusinessId();
  return apiPost<BookingInvoiceResult>({
    path: `/bookings/businesses/${encodeURIComponent(bid)}/bookings/${encodeURIComponent(bookingId)}/create-invoice`,
    body: {},
  });
}

export type ContactRevenueSummary = {
  contactId: string;
  currency: string;
  lifetimeRevenue: number;
  outstandingBalance: number;
  openInvoices: number;
  openQuotes: number;
  lastPaymentAt: string | null;
  lastPaymentAmount: number | null;
  paymentReliability: number | null;
  recentRevenueActions: Array<{
    type: string;
    label: string;
    amount: number | null;
    currency: string | null;
    occurredAt: string;
    entityId: string | null;
  }>;
};

export async function fetchContactRevenueSummary(contactId: string, businessId?: string) {
  const bid = businessId ?? selectedBusinessId();
  return apiGetSimple<ContactRevenueSummary>(
    `/crm/businesses/${encodeURIComponent(bid)}/contacts/${encodeURIComponent(contactId)}/revenue-summary`,
  );
}

export type BookingStats = {
  todayCount: number;
  weekCount: number;
  pendingCount: number;
  totalBookings: number;
};

export async function fetchBookingStats(businessId?: string) {
  const bid = businessId ?? selectedBusinessId();
  return apiGet(
    `/bookings/businesses/${encodeURIComponent(bid)}/stats`,
    z.object({
      todayCount: z.number(),
      weekCount: z.number(),
      pendingCount: z.number(),
      totalBookings: z.number(),
    }),
  );
}

export interface ScheduleHealth {
  utilizationRate: number;
  noShowRate: number;
  noShowTrend: number;
  avgRevenuePerSlot: number;
  peakDay: string;
  slowestDay: string;
  weeklyUtilization: {
    date: string;
    dayOfWeek: string;
    totalSlots: number;
    bookedSlots: number;
    utilizationRate: number;
    emptySlots: number;
  }[];
  promotionSuggestions: {
    date: string;
    dayOfWeek: string;
    emptySlots: number;
    suggestion: string;
    targetClientCount: number;
  }[];
  noShowRisks: {
    bookingId: string;
    contactId: string;
    contactName: string;
    riskScore: number;
    riskLevel: 'LOW' | 'MEDIUM' | 'HIGH';
    factors: string[];
  }[];
  rebookingSuggestions: {
    contactId: string;
    contactName: string;
    lastServiceName: string;
    averageIntervalDays: number;
    suggestedDate: string;
    reason: string;
  }[];
  recommendations: string[];
}

const scheduleHealthSchema = z.object({
  utilizationRate: z.number(),
  noShowRate: z.number(),
  noShowTrend: z.number(),
  avgRevenuePerSlot: z.number(),
  peakDay: z.string(),
  slowestDay: z.string(),
  weeklyUtilization: z.array(z.object({
    date: z.string(),
    dayOfWeek: z.string(),
    totalSlots: z.number(),
    bookedSlots: z.number(),
    utilizationRate: z.number(),
    emptySlots: z.number(),
  })),
  promotionSuggestions: z.array(z.object({
    date: z.string(),
    dayOfWeek: z.string(),
    emptySlots: z.number(),
    suggestion: z.string(),
    targetClientCount: z.number(),
  })),
  noShowRisks: z.array(z.object({
    bookingId: z.string(),
    contactId: z.string(),
    contactName: z.string(),
    riskScore: z.number(),
    riskLevel: z.enum(['LOW', 'MEDIUM', 'HIGH']),
    factors: z.array(z.string()),
  })),
  rebookingSuggestions: z.array(z.object({
    contactId: z.string(),
    contactName: z.string(),
    lastServiceName: z.string(),
    averageIntervalDays: z.number(),
    suggestedDate: z.string(),
    reason: z.string(),
  })),
  recommendations: z.array(z.string()),
});

export async function fetchScheduleHealth(businessId?: string) {
  const bid = businessId ?? selectedBusinessId();
  return apiGet(
    `/bookings/businesses/${encodeURIComponent(bid)}/optimizer/schedule-health`,
    scheduleHealthSchema,
  );
}
