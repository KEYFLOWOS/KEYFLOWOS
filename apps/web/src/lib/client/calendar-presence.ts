import { z } from "zod";
import { API_BASE, getAuthHeaders } from "../api";
import { namesNoBusiness, noBusinessSelected } from "../api/_defaults";
import { selectedBusinessId, apiGet, apiPost, apiPatch, apiDelete, apiGetSimple, fetchWithAuthRetry, apiPostSimple } from "./transport";

// ---------------------------------------------------------------------------
// Calendar module API (C2) — unified CalendarEvent surface
// ---------------------------------------------------------------------------

export const calendarEventModuleSchema = z.enum([
  'BOOKINGS',
  'MARKETING',
  'CRM',
  'REVENUE',
  'PROJECTS',
  'ORDERS',
  'EXTERNAL',
  'ACTIVITY',
]);

export const calendarEventTypeSchema = z.enum([
  'BOOKING',
  'CONTENT_POST',
  'EMAIL_CAMPAIGN',
  'CONTACT_TASK',
  'FOLLOW_UP',
  'INVOICE_DUE',
  'INVOICE_OVERDUE',
  'QUOTE_EXPIRY',
  'PROJECT_TASK',
  'SHIPMENT',
  'REORDER',
  'RECURRING_INVOICE',
  'EXTERNAL_GOOGLE_EVENT',
  'ACTIVITY_LOG',
]);

export const calendarEventStatusSchema = z.enum([
  'SCHEDULED',
  'TENTATIVE',
  'CONFIRMED',
  'IN_PROGRESS',
  'COMPLETED',
  'CANCELLED',
  'OVERDUE',
  'FAILED',
]);

export const calendarEventVisibilitySchema = z.enum([
  'PRIVATE',
  'TEAM',
  'PUBLIC',
]);

export const calendarEventPrioritySchema = z.enum([
  'LOW',
  'NORMAL',
  'HIGH',
  'URGENT',
]);

export const calendarEventSchema = z.object({
  id: z.string(),
  businessId: z.string(),
  title: z.string(),
  description: z.string().nullable().optional(),
  type: calendarEventTypeSchema,
  module: calendarEventModuleSchema,
  startAt: z.string(),
  endAt: z.string().nullable().optional(),
  allDay: z.boolean(),
  timezone: z.string().nullable().optional(),
  status: calendarEventStatusSchema,
  priority: calendarEventPrioritySchema,
  color: z.string().nullable().optional(),
  visibility: calendarEventVisibilitySchema,
  sourceType: z.string(),
  sourceId: z.string(),
  sourceUrl: z.string().nullable().optional(),
  contactId: z.string().nullable().optional(),
  staffId: z.string().nullable().optional(),
  assigneeId: z.string().nullable().optional(),
  amount: z.number().nullable().optional(),
  currency: z.string().nullable().optional(),
  meta: z.unknown().nullable().optional(),
  syncStatus: z.string(),
  googleEventId: z.string().nullable().optional(),
  googleCalendarId: z.string().nullable().optional(),
  lastSyncedAt: z.string().nullable().optional(),
  syncError: z.string().nullable().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type CalendarEvent = z.infer<typeof calendarEventSchema>;

export type CalendarEventModule = z.infer<typeof calendarEventModuleSchema>;

export type CalendarEventType = z.infer<typeof calendarEventTypeSchema>;

export type CalendarEventStatus = z.infer<typeof calendarEventStatusSchema>;

const calendarListResponseSchema = z.object({
  events: z.array(calendarEventSchema),
  total: z.number(),
  truncated: z.boolean(),
  cap: z.number(),
  limit: z.number(),
  nextCursor: z.string().nullable(),
});

export type CalendarListResponse = z.infer<typeof calendarListResponseSchema>;

const calendarTypedConflictSchema = z.object({
  kind: z.string(),
  severity: z.enum(["low", "medium", "high"]),
  message: z.string(),
  eventIds: z.array(z.string()),
  left: calendarEventSchema.optional(),
  right: calendarEventSchema.optional(),
  reason: z.string().optional(),
});

export type CalendarTypedConflict = z.infer<typeof calendarTypedConflictSchema>;

const calendarConflictResponseSchema = z.object({
  conflicts: z.array(calendarTypedConflictSchema),
  scanned: z.number(),
});

export type CalendarConflictResponse = z.infer<typeof calendarConflictResponseSchema>;

const calendarInsightsResponseSchema = z.object({
  from: z.string(),
  to: z.string(),
  totalEvents: z.number(),
  totalRevenue: z.number(),
  byModule: z.array(z.object({ key: z.string(), count: z.number(), revenue: z.number() })),
  byType: z.array(z.object({ key: z.string(), count: z.number(), revenue: z.number() })),
  hints: z.array(z.object({ kind: z.string(), message: z.string() })),
  conflicts: z.array(calendarTypedConflictSchema).optional(),
});

export type CalendarInsightsResponse = z.infer<typeof calendarInsightsResponseSchema>;

const calendarDailyPlanSchema = z.object({
  date: z.string(),
  greeting: z.string(),
  summary: z.string(),
  topPriorities: z.array(
    z.object({
      title: z.string(),
      why: z.string(),
      kind: z.string(),
      eventId: z.string().optional(),
      suggestedTime: z.string().optional(),
    }),
  ),
  focusBlocks: z.array(
    z.object({ startAt: z.string(), endAt: z.string(), label: z.string() }),
  ),
  warnings: z.array(z.string()),
});

export type CalendarDailyPlan = z.infer<typeof calendarDailyPlanSchema>;

const calendarWeeklyCapacitySchema = z.object({
  weekStart: z.string(),
  totalScheduledHours: z.number(),
  byDay: z.array(
    z.object({
      date: z.string(),
      hours: z.number(),
      eventCount: z.number(),
      capacityPct: z.number(),
    }),
  ),
  overloadedDays: z.array(z.string()),
  underutilizedDays: z.array(z.string()),
  recommendations: z.array(z.string()),
});

export type CalendarWeeklyCapacity = z.infer<typeof calendarWeeklyCapacitySchema>;

export interface CalendarEventFilters {
  start?: string;
  end?: string;
  modules?: CalendarEventModule[];
  types?: CalendarEventType[];
  statuses?: CalendarEventStatus[];
  contactId?: string;
  staffId?: string;
  assigneeId?: string;
  sourceType?: string;
  sourceId?: string;
  hasRevenue?: boolean;
  synced?: boolean;
  view?: 'agenda' | 'day' | 'week' | 'month';
  includeTimeline?: boolean;
  includeExternal?: boolean;
  limit?: number;
  cursor?: string;
}

function buildCalendarQuery(filters: CalendarEventFilters): string {
  const params = new URLSearchParams();
  const set = (key: string, value: string | undefined) => {
    if (value !== undefined && value !== '') params.set(key, value);
  };
  set('start', filters.start);
  set('end', filters.end);
  if (filters.modules?.length) params.set('modules', filters.modules.join(','));
  if (filters.types?.length) params.set('types', filters.types.join(','));
  if (filters.statuses?.length) params.set('statuses', filters.statuses.join(','));
  set('contactId', filters.contactId);
  set('staffId', filters.staffId);
  set('assigneeId', filters.assigneeId);
  set('sourceType', filters.sourceType);
  set('sourceId', filters.sourceId);
  if (filters.hasRevenue !== undefined) params.set('hasRevenue', String(filters.hasRevenue));
  if (filters.synced !== undefined) params.set('synced', String(filters.synced));
  set('view', filters.view);
  if (filters.includeTimeline !== undefined) params.set('includeTimeline', String(filters.includeTimeline));
  if (filters.includeExternal !== undefined) params.set('includeExternal', String(filters.includeExternal));
  if (filters.limit !== undefined) params.set('limit', String(filters.limit));
  set('cursor', filters.cursor);
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

export async function fetchCalendarEvents(
  businessId: string,
  filters: CalendarEventFilters = {},
) {
  const bid = businessId || selectedBusinessId();
  return apiGet(
    `/calendar/businesses/${encodeURIComponent(bid)}/events${buildCalendarQuery(filters)}`,
    calendarListResponseSchema,
  );
}

export async function fetchCalendarAgenda(businessId: string, day: string) {
  const bid = businessId || selectedBusinessId();
  return apiGet(
    `/calendar/businesses/${encodeURIComponent(bid)}/agenda?day=${encodeURIComponent(day)}`,
    calendarListResponseSchema,
  );
}

export async function fetchCalendarConflicts(
  businessId: string,
  from: string,
  to: string,
) {
  const bid = businessId || selectedBusinessId();
  return apiGet(
    `/calendar/businesses/${encodeURIComponent(bid)}/conflicts?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
    calendarConflictResponseSchema,
  );
}

export async function fetchCalendarInsights(
  businessId: string,
  from: string,
  to: string,
) {
  const bid = businessId || selectedBusinessId();
  return apiGet(
    `/calendar/businesses/${encodeURIComponent(bid)}/insights?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
    calendarInsightsResponseSchema,
  );
}

export async function fetchCalendarDailyPlan(
  businessId: string,
  day?: string,
  options: { refresh?: boolean } = {},
) {
  const bid = businessId || selectedBusinessId();
  const params = new URLSearchParams();
  if (day) params.set("day", day);
  if (options.refresh) params.set("refresh", "1");
  const qs = params.toString();
  return apiGet(
    `/calendar/businesses/${encodeURIComponent(bid)}/daily-plan${qs ? `?${qs}` : ""}`,
    calendarDailyPlanSchema,
  );
}

export async function fetchCalendarWeeklyCapacity(
  businessId: string,
  weekStart?: string,
  options: { refresh?: boolean } = {},
) {
  const bid = businessId || selectedBusinessId();
  const params = new URLSearchParams();
  if (weekStart) params.set("weekStart", weekStart);
  if (options.refresh) params.set("refresh", "1");
  const qs = params.toString();
  return apiGet(
    `/calendar/businesses/${encodeURIComponent(bid)}/weekly-capacity${qs ? `?${qs}` : ""}`,
    calendarWeeklyCapacitySchema,
  );
}

export async function createCalendarEvent(
  businessId: string,
  body: {
    title: string;
    description?: string | null;
    type: CalendarEventType;
    module?: CalendarEventModule;
    startAt: string;
    endAt?: string | null;
    allDay?: boolean;
    timezone?: string | null;
    priority?: 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT';
    visibility?: 'PRIVATE' | 'TEAM' | 'PUBLIC';
    color?: string | null;
    contactId?: string | null;
    assigneeId?: string | null;
    meta?: Record<string, unknown> | null;
  },
) {
  const bid = businessId || selectedBusinessId();
  return apiPost<CalendarEvent>({
    path: `/calendar/businesses/${encodeURIComponent(bid)}/events`,
    body,
  });
}

export async function patchCalendarEvent(
  businessId: string,
  eventId: string,
  patch: {
    startAt?: string;
    endAt?: string | null;
    status?: CalendarEventStatus;
    title?: string;
    description?: string | null;
  },
) {
  const bid = businessId || selectedBusinessId();
  return apiPatch<CalendarEvent>(
    `/calendar/businesses/${encodeURIComponent(bid)}/events/${encodeURIComponent(eventId)}`,
    patch,
  );
}

export async function cancelCalendarEvent(businessId: string, eventId: string) {
  const bid = businessId || selectedBusinessId();
  return apiDelete<{ id: string; cancelled: boolean }>(
    `/calendar/businesses/${encodeURIComponent(bid)}/events/${encodeURIComponent(eventId)}`,
  );
}

// ---------------------------------------------------------------------------
// Presence editor (S3): Draft → Preview → Publish state machine for the
// public site composition (sections, branding, SEO, slug).
// ---------------------------------------------------------------------------

export type PresenceSectionType =
  | 'hero' | 'about' | 'services' | 'products' | 'trust' | 'gallery'
  | 'faq' | 'contact' | 'location' | 'custom_html';

export interface PresenceSection {
  id: string;
  type: PresenceSectionType;
  visible: boolean;
  data: Record<string, unknown>;
}

export interface PresenceBranding {
  logoUrl?: string;
  faviconUrl?: string;
  primaryColor?: string;
  secondaryColor?: string;
  fontPairing?: string;
}

export interface PresenceSeo {
  metaTitle?: string;
  metaDescription?: string;
  socialImageUrl?: string;
  canonicalUrl?: string;
  robotsIndex?: boolean;
}

export interface PresencePayload {
  branding: PresenceBranding;
  sections: PresenceSection[];
  seo: PresenceSeo;
  slug?: string;
  customDomain?: string;
}

export interface PresenceDraftResponse {
  draft: {
    id: string;
    version: number;
    status: string;
    payload: PresencePayload;
    previewToken: string | null;
    previewExpiresAt: string | null;
    updatedAt: string;
  };
  published: {
    id: string;
    version: number;
    publishedAt: string;
    unpublishedAt: string | null;
    payload: PresencePayload;
  } | null;
}

export interface PresenceDiffResponse {
  hasPublished: boolean;
  diffs: { path: string; before: unknown; after: unknown }[];
  draftVersion: number;
  publishedVersion: number;
}

export async function fetchPresenceDraft(businessId: string) {
  return apiGetSimple<PresenceDraftResponse>(`/site/presence/businesses/${encodeURIComponent(businessId)}/draft`);
}

export async function savePresenceDraft(businessId: string, payload: PresencePayload) {
  const url = `${API_BASE}/site/presence/businesses/${encodeURIComponent(businessId)}/draft`;
  // CR-R015d-1: an ApiResult helper answers "No business selected"; fetchWithAuthRetry would throw it.
  if (namesNoBusiness(url)) return noBusinessSelected();
  const res = await fetchWithAuthRetry(url, {
    method: 'PUT',
    headers: { ...await getAuthHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ payload }),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) return { data: null, error: (data?.message as string) || 'Failed to save' };
  return { data, error: null };
}

export async function fetchPresenceDiff(businessId: string) {
  return apiGetSimple<PresenceDiffResponse>(`/site/presence/businesses/${encodeURIComponent(businessId)}/diff`);
}

export async function createPresencePreview(businessId: string) {
  return apiPostSimple<{ previewToken: string; previewExpiresAt: string }>(
    `/site/presence/businesses/${encodeURIComponent(businessId)}/preview`,
    {},
  );
}

export async function publishPresence(businessId: string) {
  return apiPostSimple<{ id: string; version: number; publishedAt: string }>(
    `/site/presence/businesses/${encodeURIComponent(businessId)}/publish`,
    {},
  );
}

export async function unpublishPresence(businessId: string) {
  const url = `${API_BASE}/site/presence/businesses/${encodeURIComponent(businessId)}/publish`;
  // CR-R015d-1: an ApiResult helper answers "No business selected"; fetchWithAuthRetry would throw it.
  if (namesNoBusiness(url)) return noBusinessSelected();
  const res = await fetchWithAuthRetry(url, {
    method: 'DELETE',
    headers: { ...await getAuthHeaders() },
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) return { data: null, error: (data?.message as string) || 'Failed to unpublish' };
  return { data, error: null };
}

export async function fetchPresenceCompleteness(businessId: string) {
  return apiGetSimple<{
    score: number;
    sections: { id: string; type: string; visible: boolean; complete: boolean }[];
    seoComplete: boolean;
    brandingComplete: boolean;
  }>(`/site/presence/businesses/${encodeURIComponent(businessId)}/completeness`);
}

export interface PresenceTodayStats {
  visitors: number;
  events: {
    views: number;
    cartAdds: number;
    checkouts: number;
    orders: number;
    bookings: number;
    revenue: number;
    whatsappClicks: number;
    shareClicks: number;
  };
  funnel: {
    views: number;
    cartAdds: number;
    checkouts: number;
    orders: number;
    bookings: number;
  };
  topSources: { source: string; count: number }[];
  recentEvents: { type: string; visitorId: string; source: string | null; medium: string | null; ts: string }[];
  recentOrders: { id: string; total: number; currency: string; status: string; customerName: string | null; createdAt: string }[];
  recentBookings: { id: string; status: string; contactName: string; startTime: string }[];
}

export async function fetchPresenceTodayStats(businessId: string) {
  return apiGetSimple<PresenceTodayStats>(
    `/site/presence/businesses/${encodeURIComponent(businessId)}/today-stats`,
  );
}

export async function detectAbandonedCarts(businessId: string) {
  return apiPostSimple<{ created: number; skipped: number; items: Array<{ eventId: string; visitorId: string; createdAt: string }> }>(
    `/site/businesses/${encodeURIComponent(businessId)}/abandoned-carts/detect`,
    {},
  );
}

export type PresenceActionKey =
  | 'ADD_FIRST_SERVICE'
  | 'ADD_FIRST_PRODUCT'
  | 'ADD_BOOKING_CTA'
  | 'ENABLE_PAYMENTS'
  | 'ENABLE_WHATSAPP'
  | 'SHARE_VIA_WHATSAPP'
  | 'PRODUCT_VIEWS_NO_SALES'
  | 'POPULAR_SERVICE_ADD_DEPOSIT'
  | 'NO_TRUST_SECTION'
  | 'ADD_HOURS_LOCATION'
  | 'COMPLETE_BRANDING'
  | 'COMPLETE_SEO'
  | 'PUBLISH_SITE';

export interface PresenceActionCard {
  key: PresenceActionKey;
  title: string;
  description: string;
  severity: 'info' | 'warning' | 'critical';
  ctaLabel: string;
  ctaHref: string;
  relatedType?: string | null;
  relatedId?: string | null;
}

export interface PresenceHealthCheck {
  key: string;
  label: string;
  passed: boolean;
  weight: number;
  hint?: string;
}

export interface PresenceHealthScore {
  score: number;
  band: 'critical' | 'needs-work' | 'good' | 'great';
  passed: number;
  total: number;
  checks: PresenceHealthCheck[];
}

export interface PresenceCommandOverview {
  period: { days: number; since: string };
  kpis: {
    visits: number;
    leadsCaptured: number;
    bookingsCreated: number;
    ordersCreated: number;
    revenue: number;
    currency: string;
    conversionRate: number;
    abandoned: number;
    shareClicks: number;
    whatsappClicks: number;
  };
  topProduct: { id: string; name: string; views: number; orders: number } | null;
  topService: { id: string; name: string; views: number; bookings: number } | null;
  health: PresenceHealthScore;
  actionCards: PresenceActionCard[];
  site: { slug: string | null; published: boolean; publishedAt: string | null };
}

export async function fetchPresenceCommandOverview(businessId: string, days = 30) {
  return apiGetSimple<PresenceCommandOverview>(
    `/site/presence/businesses/${encodeURIComponent(businessId)}/overview?days=${days}`,
  );
}

export async function syncPresenceActionCards(businessId: string) {
  return apiPostSimple<{ synced: number }>(
    `/site/presence/businesses/${encodeURIComponent(businessId)}/action-cards/sync`,
    {},
  );
}

export type PresenceInsightCategory =
  | "money"
  | "time"
  | "people"
  | "services"
  | "goods";

export type PresenceInsightSeverity = "info" | "warning" | "success";

export interface PresenceInsight {
  id: string;
  category: PresenceInsightCategory;
  title: string;
  detail: string;
  severity: PresenceInsightSeverity;
  actionable: boolean;
  metric?: { label: string; value: string };
  actionType?: string;
  cta?: { label: string; href: string };
  relatedType?: string;
  relatedId?: string;
  sampleSize: number;
}

export interface PresenceInsightCategoryBlock {
  summary: string;
  insights: PresenceInsight[];
}

export interface PresenceInsightSnapshotPayload {
  version: number;
  windowDays: number;
  generatedAt: string;
  narrative: {
    headline: string;
    body: string;
    source: "ai" | "template";
    modelUsed: string | null;
  };
  categories: Record<PresenceInsightCategory, PresenceInsightCategoryBlock>;
}

export interface PresenceInsightSnapshotResponse {
  snapshot: PresenceInsightSnapshotPayload;
  stale: boolean;
  computedAt: string;
  narrativeSource: "ai" | "template";
}

export async function fetchPresenceInsights(businessId: string, days = 30) {
  return apiGetSimple<PresenceInsightSnapshotResponse>(
    `/site/presence/businesses/${encodeURIComponent(businessId)}/insights?days=${days}`,
  );
}

export async function regeneratePresenceInsights(businessId: string, days = 30) {
  return apiPostSimple<PresenceInsightSnapshotResponse>(
    `/site/presence/businesses/${encodeURIComponent(businessId)}/insights/regenerate`,
    { days },
  );
}

export async function delegatePresenceInsight(
  businessId: string,
  insightId: string,
) {
  return apiPostSimple<{ created: boolean; revenueActionId: string }>(
    `/site/presence/businesses/${encodeURIComponent(businessId)}/insights/${encodeURIComponent(insightId)}/delegate`,
    {},
  );
}

export interface PresenceLead {
  id: string;
  firstName: string | null;
  lastName: string | null;
  displayName: string | null;
  email: string | null;
  phone: string | null;
  whatsappNumber: string | null;
  sourceDetail: string | null;
  createdAt: string;
  lastContactedAt: string | null;
  relationshipHealth: string | null;
  lifecycleStage: string | null;
}

export async function fetchPresenceLeads(businessId: string, limit = 25) {
  return apiGetSimple<{ items: PresenceLead[] }>(
    `/site/presence/businesses/${encodeURIComponent(businessId)}/leads?limit=${limit}`,
  );
}

export interface PresenceOrder {
  id: string;
  orderNumber: string;
  status: string;
  paymentStatus: string;
  customerName: string;
  customerEmail: string | null;
  total: number;
  currency: string;
  createdAt: string;
  items: { name: string; quantity: number }[];
}

export async function fetchPresenceOrders(businessId: string, limit = 25) {
  return apiGetSimple<{ items: PresenceOrder[] }>(
    `/site/presence/businesses/${encodeURIComponent(businessId)}/orders?limit=${limit}`,
  );
}

export interface PresenceBooking {
  id: string;
  status: string;
  paymentStatus: string;
  startTime: string;
  endTime: string;
  contact: { id: string; firstName: string | null; lastName: string | null; displayName: string | null; email: string | null } | null;
  service: { id: string; name: string; price: number | null } | null;
}

export async function fetchPresenceBookings(businessId: string, limit = 25) {
  return apiGetSimple<{ items: PresenceBooking[]; sourceFiltered: boolean }>(
    `/site/presence/businesses/${encodeURIComponent(businessId)}/bookings?limit=${limit}`,
  );
}

export interface PresenceOverviewResponse {
  period: { days: number; since: string; until: string };
  totals: Record<string, { count: number; uniques: number }>;
  rawTotals: Record<string, number>;
  series: Record<string, Array<{ day: string; count: number; uniques: number }>>;
}

export interface PresenceSourcesResponse {
  period: { days: number };
  sources: Record<string, Array<{ key: string; count: number; uniques: number }>>;
}

export interface PresencePagesResponse {
  period: { days: number };
  pages: Record<string, Array<{ key: string; count: number; uniques: number; metrics: Record<string, number> }>>;
}

export interface PresenceFunnelResponse {
  period: { days: number };
  totals: Record<string, number>;
  stages: Array<{ metric: string; count: number; conversionFromPrev: number }>;
}

export async function fetchPresenceOverview(
  businessId: string = selectedBusinessId(),
  days = 30,
  opts?: { signal?: AbortSignal },
) {
  return apiGetSimple<PresenceOverviewResponse>(
    `/businesses/${encodeURIComponent(businessId)}/presence/stats/overview?days=${days}`,
    { signal: opts?.signal },
  );
}

export async function fetchPresenceSourcesReport(
  businessId: string = selectedBusinessId(),
  days = 30,
  opts?: { signal?: AbortSignal },
) {
  return apiGetSimple<PresenceSourcesResponse>(
    `/businesses/${encodeURIComponent(businessId)}/reports/presence/sources?days=${days}`,
    { signal: opts?.signal },
  );
}

export async function fetchPresencePagesReport(
  businessId: string = selectedBusinessId(),
  days = 30,
  opts?: { signal?: AbortSignal },
) {
  return apiGetSimple<PresencePagesResponse>(
    `/businesses/${encodeURIComponent(businessId)}/reports/presence/pages?days=${days}`,
    { signal: opts?.signal },
  );
}

export async function fetchPresenceFunnelReport(
  businessId: string = selectedBusinessId(),
  days = 30,
  opts?: { signal?: AbortSignal },
) {
  return apiGetSimple<PresenceFunnelResponse>(
    `/businesses/${encodeURIComponent(businessId)}/reports/presence/funnel?days=${days}`,
    { signal: opts?.signal },
  );
}
