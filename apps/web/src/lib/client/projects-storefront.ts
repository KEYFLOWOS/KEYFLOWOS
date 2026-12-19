import { API_BASE, getAuthHeaders } from "../api";
import { namesNoBusiness, noBusinessSelected } from "../api/_defaults";
import { apiGetSimple, type ApiResult, apiPost, apiPatch, apiDelete, fetchWithAuthRetry, businessFetch } from "./transport";

export type ActivityItem = {
  id: string;
  module: string;
  action: string;
  entityType: string;
  entityId?: string;
  title: string;
  detail?: string;
  icon?: string;
  tone?: string;

  data?: Record<string, unknown>;
  contactId?: string;
  createdAt: string;
};

export async function fetchActivityFeed(
  businessId: string,
  opts?: { module?: string; limit?: number; cursor?: string },
): Promise<ApiResult<ActivityItem[]>> {
  const params = new URLSearchParams();
  if (opts?.module) params.set("module", opts.module);
  if (opts?.limit) params.set("limit", String(opts.limit));
  if (opts?.cursor) params.set("cursor", opts.cursor);
  const qs = params.toString();
  const path = `/api/flows/businesses/${encodeURIComponent(businessId)}/activity${qs ? `?${qs}` : ""}`;
  return apiGetSimple<ActivityItem[]>(path);
}

export type UniversalSearchResult = {
  contacts: Array<{ id: string; firstName?: string; lastName?: string; displayName?: string; email?: string; status?: string }>;
  invoices: Array<{ id: string; invoiceNumber?: string; total?: number; currency?: string; status?: string }>;
  bookings: Array<{ id: string; startTime: string; status: string; service?: { name: string }; contact?: { firstName?: string; lastName?: string } }>;
  products: Array<{ id: string; name: string; price?: number; currency?: string }>;
  projects: Array<{ id: string; name: string; status?: string; priority?: string }>;
};

export async function universalSearch(businessId: string, query: string): Promise<ApiResult<UniversalSearchResult>> {
  return apiGetSimple<UniversalSearchResult>(
    `/api/flows/businesses/${encodeURIComponent(businessId)}/search?q=${encodeURIComponent(query)}`,
  );
}

export type Project = {
  id: string;
  name: string;
  description?: string;
  status: string;
  priority: string;
  color?: string;
  hourlyRate?: number | null;
  contactId?: string;
  invoiceId?: string;
  bookingId?: string;
  dueDate?: string;
  createdAt: string;
  updatedAt: string;
  tasks: ProjectTask[];
  milestones?: ProjectMilestone[];
};

export type ProjectMilestone = {
  id: string;
  title: string;
  description?: string | null;
  amount?: number | null;
  dueDate?: string | null;
  completedAt?: string | null;
  invoiceId?: string | null;
  createdAt: string;
  updatedAt: string;
};

export type ProjectTask = {
  id: string;
  title: string;
  description?: string;
  isCompleted: boolean;
  priority: string;
  sortOrder: number;
  dueDate?: string;
  assigneeId?: string;
  estimatedHours?: number | null;
  trackedHours?: number;
};

export async function fetchProjects(businessId: string): Promise<ApiResult<Project[]>> {
  return apiGetSimple<Project[]>(`/projects/businesses/${encodeURIComponent(businessId)}`);
}

export async function createProject(
  businessId: string,
  data: { name: string; description?: string; status?: string; priority?: string; color?: string; hourlyRate?: number; contactId?: string; dueDate?: string },
): Promise<ApiResult<Project>> {
  return apiPost<Project>({
    path: `/projects/businesses/${encodeURIComponent(businessId)}`,
    body: data,
  });
}

export async function updateProject(
  businessId: string,
  projectId: string,
  data: Partial<{ name: string; description: string; status: string; priority: string; color: string; hourlyRate: number | null; dueDate: string | null }>,
): Promise<ApiResult<Project>> {
  return apiPatch<Project>(
    `/projects/businesses/${encodeURIComponent(businessId)}/projects/${encodeURIComponent(projectId)}`,
    data,
  );
}

export async function deleteProject(businessId: string, projectId: string): Promise<ApiResult<unknown>> {
  return apiDelete<unknown>(
    `/projects/businesses/${encodeURIComponent(businessId)}/projects/${encodeURIComponent(projectId)}`,
  );
}

export async function createProjectTask(
  businessId: string,
  projectId: string,
  data: { title: string; description?: string; priority?: string; dueDate?: string; estimatedHours?: number; trackedHours?: number },
): Promise<ApiResult<ProjectTask>> {
  return apiPost<ProjectTask>({
    path: `/projects/businesses/${encodeURIComponent(businessId)}/projects/${encodeURIComponent(projectId)}/tasks`,
    body: data,
  });
}

export async function updateProjectTask(
  businessId: string,
  taskId: string,
  data: Partial<{ title: string; isCompleted: boolean; priority: string; sortOrder: number; dueDate: string | null; estimatedHours: number | null; trackedHours: number }>,
): Promise<ApiResult<ProjectTask>> {
  return apiPatch<ProjectTask>(
    `/projects/businesses/${encodeURIComponent(businessId)}/tasks/${encodeURIComponent(taskId)}`,
    data,
  );
}

export async function updateProjectTaskStatus(
  businessId: string,
  taskId: string,
  data: { status: string; position?: number },
): Promise<ApiResult<ProjectTask>> {
  return apiPatch<ProjectTask>(
    `/projects/businesses/${encodeURIComponent(businessId)}/tasks/${encodeURIComponent(taskId)}/status`,
    data,
  );
}

export async function deleteProjectTask(businessId: string, taskId: string): Promise<ApiResult<unknown>> {
  return apiDelete<unknown>(
    `/projects/businesses/${encodeURIComponent(businessId)}/tasks/${encodeURIComponent(taskId)}`,
  );
}

export async function createProjectMilestone(
  businessId: string,
  projectId: string,
  data: { title: string; description?: string; amount?: number; dueDate?: string },
): Promise<ApiResult<ProjectMilestone>> {
  return apiPost<ProjectMilestone>({
    path: `/projects/businesses/${encodeURIComponent(businessId)}/projects/${encodeURIComponent(projectId)}/milestones`,
    body: data,
  });
}

export async function updateProjectMilestone(
  businessId: string,
  projectId: string,
  milestoneId: string,
  data: Partial<{ title: string; description: string; amount: number; dueDate: string | null; completedAt: string | null }>,
): Promise<ApiResult<ProjectMilestone>> {
  return apiPatch<ProjectMilestone>(
    `/projects/businesses/${encodeURIComponent(businessId)}/projects/${encodeURIComponent(projectId)}/milestones/${encodeURIComponent(milestoneId)}`,
    data,
  );
}

export async function deleteProjectMilestone(
  businessId: string,
  projectId: string,
  milestoneId: string,
): Promise<ApiResult<unknown>> {
  return apiDelete<unknown>(
    `/projects/businesses/${encodeURIComponent(businessId)}/projects/${encodeURIComponent(projectId)}/milestones/${encodeURIComponent(milestoneId)}`,
  );
}

export interface ProjectTemplate {
  id: string;
  name: string;
  taskTitles: string[];
  productId?: string | null;
  product?: { id: string; name: string } | null;
}

export async function fetchProjectTemplates(businessId: string): Promise<ApiResult<ProjectTemplate[]>> {
  return apiGetSimple<ProjectTemplate[]>(`/projects/businesses/${encodeURIComponent(businessId)}/templates`);
}

export async function createProjectTemplate(
  businessId: string,
  data: { name: string; taskTitles: string[]; productId?: string },
): Promise<ApiResult<ProjectTemplate>> {
  return apiPost<ProjectTemplate>({
    path: `/projects/businesses/${encodeURIComponent(businessId)}/templates`,
    body: data,
  });
}

export async function deleteProjectTemplate(businessId: string, templateId: string): Promise<ApiResult<unknown>> {
  return apiDelete<unknown>(
    `/projects/businesses/${encodeURIComponent(businessId)}/templates/${encodeURIComponent(templateId)}`,
  );
}

export async function createProjectFromTemplate(
  businessId: string,
  templateId: string,
  data?: { name?: string; contactId?: string; invoiceId?: string; bookingId?: string },
): Promise<ApiResult<Project>> {
  return apiPost<Project>({
    path: `/projects/businesses/${encodeURIComponent(businessId)}/from-template/${encodeURIComponent(templateId)}`,
    body: data ?? {},
  });
}

export type SupportTicket = {
  id: string;
  title: string;
  description?: string;
  status: string;
  priority: string;
  source: string;
  contactId?: string;
  contact?: { id: string; firstName?: string; lastName?: string; email?: string; displayName?: string } | null;
  assignedToId?: string;
  assignee?: { id: string; name?: string; email: string } | null;
  orgUnitId?: string;
  orgUnit?: { id: string; name: string } | null;
  createdAt: string;
  updatedAt: string;
};

export async function fetchSupportTickets(businessId: string, orgUnitId?: string): Promise<ApiResult<SupportTicket[]>> {
  const qs = orgUnitId ? `?orgUnitId=${encodeURIComponent(orgUnitId)}` : '';
  return apiGetSimple<SupportTicket[]>(`/helpdesk/businesses/${encodeURIComponent(businessId)}/tickets${qs}`);
}

export async function createSupportTicket(
  businessId: string,
  data: { title: string; description?: string; status?: string; priority?: string; contactId?: string; assignedToId?: string; orgUnitId?: string },
): Promise<ApiResult<SupportTicket>> {
  return apiPost<SupportTicket>({
    path: `/helpdesk/businesses/${encodeURIComponent(businessId)}/tickets`,
    body: data,
  });
}

export async function updateSupportTicket(
  businessId: string,
  ticketId: string,
  data: Partial<{ title: string; description: string; status: string; priority: string; contactId: string | null; assignedToId: string | null; orgUnitId: string | null }>,
): Promise<ApiResult<SupportTicket>> {
  return apiPatch<SupportTicket>(
    `/helpdesk/businesses/${encodeURIComponent(businessId)}/tickets/${encodeURIComponent(ticketId)}`,
    data,
  );
}

export async function deleteSupportTicket(businessId: string, ticketId: string): Promise<ApiResult<unknown>> {
  return apiDelete<unknown>(
    `/helpdesk/businesses/${encodeURIComponent(businessId)}/tickets/${encodeURIComponent(ticketId)}`,
  );
}

export type StorefrontSectionType = 'hero' | 'trust' | 'featured' | 'categories' | 'catalog' | 'testimonials' | 'faq' | 'policies' | 'contact';

export type StorefrontSectionKey = StorefrontSectionType;

export interface StorefrontSection {
  key: StorefrontSectionKey;
  visible: boolean;
  type?: StorefrontSectionType;
  enabled?: boolean;
  config?: Record<string, unknown>;
}

export interface FaqEntry {
  id: string;
  question: string;
  answer: string;
  order?: number;
}

export interface PolicyPage {
  key: 'refund' | 'privacy' | 'delivery' | 'terms';
  title: string;
  content: string;
  enabled: boolean;
}

export interface PolicyConfig {
  enabled: boolean;
  content: string;
}

export interface StorefrontPolicies {
  refund?: PolicyConfig;
  privacy?: PolicyConfig;
  delivery?: PolicyConfig;
  terms?: PolicyConfig;
}

export type DeliveryMethod = 'shipping' | 'pickup' | 'digital';

export type StoreStatus = 'active' | 'paused' | 'coming_soon';

export type BadgeType = 'popular' | 'new' | 'best_seller' | 'limited' | 'sale' | 'best_value' | 'fast_delivery' | 'book_today' | 'verified' | 'digital_delivery' | 'staff_pick';

export type CatalogVisibilityRule = 'visible' | 'hidden' | 'preorder' | 'low_stock' | 'consultation_first' | 'service_only' | 'digital_only';

export type TrustRailItem = 'secure_checkout' | 'fast_delivery' | 'verified_business' | 'instant_booking' | 'custom_support' | 'digital_delivery';

export interface CatalogItemOverride {
  label?: string;
  shortDescription?: string;
  badge?: BadgeType | 'none';
  visibilityRule?: CatalogVisibilityRule;
  hidePrice?: boolean;
  section?: string;
  featured?: boolean;
  categoryEmphasis?: 'high' | 'medium' | 'low' | 'default';
}

export interface FontPairing {
  id: string;
  name: string;
  heading: string;
  body: string;
}

export interface StorefrontHeroProofChip {
  label: string;
  icon?: string;
}

export interface StorefrontConfig {
  hero: {
    headline?: string;
    subheadline?: string;
    ctaLabel?: string;
    coverImageUrl?: string;
    coverVideoUrl?: string;
    showHours?: boolean;
    showWhatsApp?: boolean;
    secondaryCtaLabel?: string;
    promotionalRibbon?: string;
    promotionalRibbonColor?: string;
    proofChips?: StorefrontHeroProofChip[];
  };
  appearance: {
    theme?: 'default' | 'minimal' | 'bold' | 'elegant' | 'luxe' | 'fresh' | 'conversion_first' | 'premium_services' | 'luxury_editorial' | 'booking_optimized' | 'catalog_heavy' | 'authority_brand' | 'creator_expert' | 'hybrid_storefront';
    cardStyle?: 'grid' | 'list';
    showPrices?: boolean;
    showDuration?: boolean;
    accentColor?: string;
    primaryColor?: string;
    secondaryColor?: string;
    density?: 'comfortable' | 'compact';
    fontFamily?: 'system' | 'sans' | 'serif';
    fontPairing?: string;
  };
  merchandising: {
    featuredItemIds?: string[];
    collections?: { id: string; name: string; itemIds: string[]; railType?: 'featured' | 'seasonal' | 'landing' }[];
    badges?: Record<string, BadgeType>;
    trustRails?: TrustRailItem[];
    spotlights?: { id: string; itemId: string; itemType: 'service' | 'product' | 'package'; spotlightType: 'service' | 'package' | 'hybrid'; headline?: string; subheadline?: string }[];
    highlightHighMargin?: boolean;
    showBestsellers?: boolean;
    showNewArrivals?: boolean;
    showLimitedTimeOffers?: boolean;
  };
  promotions: {
    bannerEnabled?: boolean;
    bannerText?: string;
    bannerColor?: string;
    bannerLink?: string;
    bannerExpiry?: string;
    bannerStartDate?: string;
    bannerCta?: string;
  };
  socialProof: {
    testimonials?: { id: string; name: string; text: string; rating: number; date: string }[];
    showBookingCount?: boolean;
    showRating?: boolean;
    guaranteeText?: string;
  };
  seo: {
    metaTitle?: string;
    metaDescription?: string;
    socialImage?: string;
    ogImage?: string;
  };
  catalog?: {
    productOrder?: string[];
    itemOverrides?: Record<string, CatalogItemOverride>;
    categoryEmphasis?: Record<string, 'high' | 'medium' | 'low' | 'default'>;
    sections?: { id: string; name: string; itemIds: string[]; railType?: 'featured' | 'seasonal' | 'landing' }[];
  };
  sections?: StorefrontSection[];
  sectionStyles?: {
    trust?: { style?: 'badges' | 'strip' | 'minimal'; showPaymentBadge?: boolean };
    catalog?: { showSectionHeader?: boolean; sectionHeaderLabel?: string; sectionHeaderEmphasis?: boolean };
    faq?: { style?: 'accordion' | 'grid'; showIcon?: boolean };
    hero?: { showScrollCta?: boolean };
  };
  faqEntries?: FaqEntry[];
  faq?: {
    heading?: string;
    entries?: FaqEntry[];
  };
  policies?: {
    pages?: PolicyPage[];
  } & Partial<StorefrontPolicies>;
  storeSettings?: {
    deliveryOptions?: DeliveryMethod[];
    minimumOrderValue?: number;
    storeStatus?: StoreStatus;
    currencyDisplay?: string;
    taxRate?: number;
  };
  customDomain?: string;
  contactOptions?: {
    whatsappNumber?: string;
    email?: string;
    phone?: string;
    showContactForm?: boolean;
  };
  contact?: {
    heading?: string;
    showWhatsApp?: boolean;
    showEmail?: boolean;
    showPhone?: boolean;
    showAddress?: boolean;
    customMessage?: string;
  };
}

export interface StoreAnalytics {
  period: { days: number; since: string };
  bookings: { total: number; inPeriod: number; last7Days: number };
  /** FU-SITE-ANALYTICS-REVENUE-SCOPE (D-100, D-234): absent for a member without revenue read. */
  invoices?: { total: number; inPeriod: number };
  /** Paid revenue in the period; absent (not zero) for a member without revenue read (D-100). */
  revenue?: { inPeriod: number };
  catalog: { products: number; services: number };
  storefrontEvents: Record<string, number>;
}

export async function fetchStorefrontConfig(businessId: string): Promise<ApiResult<StorefrontConfig>> {
  return apiGetSimple<StorefrontConfig>(`/site/businesses/${encodeURIComponent(businessId)}/storefront`);
}

export async function updateStorefrontConfig(businessId: string, config: Partial<StorefrontConfig>): Promise<ApiResult<StorefrontConfig>> {
  const url = `${API_BASE}/site/businesses/${encodeURIComponent(businessId)}/storefront`;
  // CR-R015d-1: an ApiResult helper answers "No business selected"; fetchWithAuthRetry would throw it.
  if (namesNoBusiness(url)) return noBusinessSelected();
  const res = await fetchWithAuthRetry(url, {
    method: 'PUT',
    headers: { ...await getAuthHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify(config),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) return { data: null, error: data?.message || 'Failed to update' };
  return { data, error: null };
}

export async function fetchStoreAnalytics(businessId: string, days = 30): Promise<ApiResult<StoreAnalytics>> {
  return apiGetSimple<StoreAnalytics>(`/site/businesses/${encodeURIComponent(businessId)}/analytics?days=${days}`);
}

export interface StoreGraphMapping {
  productId: string;
  productName: string;
  serviceId: string | null;
  serviceName: string | null;
  isLive: boolean;
  priceDrift: boolean;
  durationDrift: boolean;
  commercePrice: number;
  servicePrice: number | null;
  commerceDuration: number | null;
  serviceDuration: number | null;
  category: string;
  imageUrl: string | null;
  isActive: boolean;
}

export interface StoreGraph {
  mappings: StoreGraphMapping[];
  liveCount: number;
  draftCount: number;
  driftCount: number;
  totalProducts: number;
  totalServices: number;
  serviceNameIndex: Record<string, string>;
}

export type ReadinessCategory = 'launch' | 'conversion' | 'merchandising' | 'promotion';

export type ReadinessSeverity = 'blocker' | 'warning' | 'tip';

export interface ReadinessItem {
  id: string;
  category: ReadinessCategory;
  severity: ReadinessSeverity;
  title: string;
  detail: string;
  actionLabel: string;
  actionTab: string;
  resolved: boolean;
}

export interface ReadinessScores {
  overall: number;
  launch: number;
  conversion: number;
  merchandising: number;
  promotion: number;
}

export interface RevenueSnapshot {
  totalRevenue30d: number;
  totalOrders30d: number;
  avgOrderValue: number;
  topProductRevenue: { productId: string; productName: string; revenue: number; orders: number }[];
  bottomProductRevenue: { productId: string; productName: string; revenue: number; orders: number }[];
  conversionRate: number | null;
  revenueByChannel: { channel: string; revenue: number; orders: number }[];
  revenueTrend: { period: string; revenue: number; orders: number }[];
  promotionROI: { campaignsSent: number; totalCampaignRevenue: number; roi: number | null } | null;
}

export interface StoreReadinessResult {
  scores: ReadinessScores;
  items: ReadinessItem[];
  revenue: RevenueSnapshot;
  graph: StoreGraph;
}

export async function backfillStoreLinks(businessId: string): Promise<void> {
  businessFetch(`${API_BASE}/commerce/businesses/${encodeURIComponent(businessId)}/store/backfill-links`, {
    method: 'POST',
    headers: getAuthHeaders(),
  }).catch(() => {});
}

export async function fetchStoreGraph(businessId: string): Promise<ApiResult<StoreGraph>> {
  return apiGetSimple<StoreGraph>(`/commerce/businesses/${encodeURIComponent(businessId)}/store/graph`);
}

export async function fetchStoreReadiness(businessId: string): Promise<ApiResult<StoreReadinessResult>> {
  return apiGetSimple<StoreReadinessResult>(`/commerce/businesses/${encodeURIComponent(businessId)}/store/readiness`);
}

const PUBLIC_EVENT_MAP: Record<string, string> = {
  page_view: 'storefront.viewed',
  item_view: 'product.viewed',
  add_to_cart: 'cart.created',
  checkout_start: 'checkout.started',
  // V1-AR-ACCESS-1 (C-2): a payment is recorded by the server when it is confirmed, never sent by the browser;
  // checkout_complete still reaches presence analytics through trackPresence above.
  service_view: 'service.viewed',
  share: 'storefront.shared',
};

const VISITOR_KEY = 'kf_vid';

function readReferralCode(): string | undefined {
  if (typeof window === 'undefined') return undefined;
  try {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('ref') || params.get('referral');
    return code?.trim() || undefined;
  } catch (__nfErr) { console.warn(`[client] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));
    return undefined;
  }
}

function readStoredVisitorId(): string | undefined {
  if (typeof window === 'undefined') return undefined;
  try {
    return localStorage.getItem(VISITOR_KEY) || undefined;
  } catch (__nfErr) { console.warn(`[client] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));
    return undefined;
  }
}

function persistVisitorId(id: string | null | undefined) {
  if (!id || typeof window === 'undefined') return;
  try {
    localStorage.setItem(VISITOR_KEY, id);
  } catch (__nfErr) { console.warn(`[client] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));
    // localStorage may be unavailable (private browsing); cookie still works.
  }
}

export async function trackStoreEvent(
  businessId: string,
  type: string,
  itemId?: string,
  options?: { sourceDetail?: string; identity?: { name?: string; email?: string; phone?: string } },
): Promise<void> {
  // Legacy storefront analytics bucket — preserved so existing dashboards
  // (conversion funnel, product health) keep working unchanged.
  businessFetch(`${API_BASE}/site/businesses/${encodeURIComponent(businessId)}/analytics/event`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type, itemId }),
  }).catch(() => {});

  // S4 #479: feed the first-party presence pipeline. Best-effort, never
  // blocks the storefront UX. Mapped types match the server allowlist.
  try {
    const { trackPresence, initPresence } = await import('@/app/_lib/presence-sdk');
    initPresence({ apiBase: API_BASE });
    const presenceMap: Record<string, string> = {
      page_view: 'page_view',
      item_view: 'product_view',
      product_view: 'product_view',
      service_view: 'service_view',
      add_to_cart: 'view',
      checkout_start: 'checkout_start',
      checkout_complete: 'checkout_complete',
      booking_start: 'booking_start',
      booking_complete: 'booking_complete',
      whatsapp_click: 'whatsapp_click',
      share: 'share_click',
      share_click: 'share_click',
      form_submit: 'form_submit',
    };
    const presenceType = presenceMap[type];
    if (presenceType) {
      trackPresence(
        businessId,
        presenceType as Parameters<typeof trackPresence>[1],
        itemId ? { itemId } : undefined,
      );
    }
  } catch (__nfErr) { console.warn(`[client] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));
    // Best-effort.
  }

  const canonical = PUBLIC_EVENT_MAP[type];
  if (!canonical) return;

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const visitorId = readStoredVisitorId();
  if (visitorId) headers['X-Visitor-Id'] = visitorId;

  try {
    const res = await businessFetch(
      `${API_BASE}/public-events/businesses/${encodeURIComponent(businessId)}/track`,
      {
        method: 'POST',
        headers,
        credentials: 'include',
        body: JSON.stringify({
          type: canonical,
          sourceDetail: options?.sourceDetail ?? null,
          referralCode: readReferralCode() ?? null,
          data: itemId ? { itemId } : {},
          identity: options?.identity ?? null,
        }),
      },
    );
    if (res.ok) {
      const json = await res.json().catch(() => null);
      if (json?.visitorId) persistVisitorId(json.visitorId);
    }
  } catch (__nfErr) { console.warn(`[client] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));
    // Tracking is best-effort; never block the storefront UX on it.
  }
}

export function getStorefrontVisitorId(): string | undefined {
  return readStoredVisitorId();
}

export function getStorefrontReferralCode(): string | undefined {
  return readReferralCode();
}

export interface ConversionFunnelStage {
  stage: string;
  count: number;
  dropOff: number;
  conversionRate: number;
}

export interface ConversionFunnel {
  thisWeek: {
    funnel: ConversionFunnelStage[];
    totalVisitors: number;
    totalCompleted: number;
    overallConversionRate: number;
  };
  lastWeek: {
    funnel: ConversionFunnelStage[];
    totalVisitors: number;
    totalCompleted: number;
    overallConversionRate: number;
  };
  weekOverWeekChange: number;
  perProduct: { itemId: string; views: number; cartAdds: number; conversionRate: number }[];
  summary: string;
}

export interface ProductHealthAudit {
  score: number;
  totalItems: number;
  issues: {
    type: string;
    severity: string;
    itemId?: string;
    itemName?: string;
    message: string;
    fix?: { action: string; target: string };
  }[];
  issueCount?: { critical: number; high: number; medium: number; low: number };
  summary: string;
}

export interface SeoHealthReport {
  score: number;
  grade: string;
  checks: {
    category: string;
    status: string;
    message: string;
    fix?: { action: string; target: string };
  }[];
  passCount: number;
  warnCount: number;
  failCount: number;
  summary: string;
}

export interface ConversionSuggestion {
  id: string;
  priority: string;
  category: string;
  title: string;
  message: string;
  fix?: { action: string; target: string };
  impact: string;
}

export interface ConversionSuggestionsResponse {
  suggestions: ConversionSuggestion[];
  metrics: {
    conversionRate: number;
    weekOverWeekChange: number;
    healthScore: number;
    seoScore: number;
    totalVisitors: number;
    totalCompletions: number;
  };
}

export interface AiConversionAdvice {
  recommendations: { title: string; description: string; priority: string; category: string }[];
  dataSnapshot: { conversionRate: number; healthScore: number; seoScore: number };
  usage?: { creditsUsed: number };
  error?: string;
}

export async function fetchConversionFunnel(businessId: string): Promise<ApiResult<ConversionFunnel>> {
  return apiGetSimple<ConversionFunnel>(`/site/businesses/${encodeURIComponent(businessId)}/conversion-funnel`);
}

export async function fetchProductHealth(businessId: string): Promise<ApiResult<ProductHealthAudit>> {
  return apiGetSimple<ProductHealthAudit>(`/site/businesses/${encodeURIComponent(businessId)}/product-health`);
}

export async function fetchSeoHealth(businessId: string): Promise<ApiResult<SeoHealthReport>> {
  return apiGetSimple<SeoHealthReport>(`/site/businesses/${encodeURIComponent(businessId)}/seo-health`);
}

export async function fetchConversionSuggestions(businessId: string): Promise<ApiResult<ConversionSuggestionsResponse>> {
  return apiGetSimple<ConversionSuggestionsResponse>(`/site/businesses/${encodeURIComponent(businessId)}/conversion-suggestions`);
}

export async function fetchAiConversionAdvice(businessId: string): Promise<ApiResult<AiConversionAdvice>> {
  const url = `${API_BASE}/site/businesses/${encodeURIComponent(businessId)}/conversion-advice`;
  // CR-R015d-1: an ApiResult helper answers "No business selected"; fetchWithAuthRetry would throw it.
  if (namesNoBusiness(url)) return noBusinessSelected();
  const res = await fetchWithAuthRetry(url, {
    method: 'POST',
    headers: { ...await getAuthHeaders(), 'Content-Type': 'application/json' },
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) return { data: null, error: data?.message || 'Failed to get AI advice' };
  return { data, error: null };
}
