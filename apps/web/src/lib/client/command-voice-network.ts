import { API_BASE, getAuthHeaders } from "../api";
import { fetchWithAuthRetry, type ApiResult, apiGetSimple, apiPost, apiPut, apiDelete, apiPostSimple, apiPatch, selectedBusinessId } from "./transport";

// ================================================================
// KEYFLOW COMMAND
// ================================================================

export type KeyflowEventKind =
  | 'booking'
  | 'contact_task'
  | 'project_task'
  | 'autopilot_task'
  | 'project_deadline'
  | 'google_event';

export interface KeyflowEvent {
  id: string;
  kind: KeyflowEventKind;
  title: string;
  description?: string;
  start: string;
  end: string;
  allDay: boolean;
  status?: string;
  priority?: string;
  href?: string;
  refType?: string;
  refId?: string;
  meta?: Record<string, unknown>;
  color?: string;
  source?: string;
}

export interface KeyflowNote {
  id: string;
  businessId: string;
  targetType: string;
  targetId: string;
  targetLabel?: string | null;
  body: string;
  aiBrief?: string | null;
  authorId?: string | null;
  pinned: boolean;
  createdAt: string;
  updatedAt: string;
}

export async function fetchKeyflowEvents(
  businessId: string,
  opts?: { timeMin?: string; timeMax?: string; signal?: AbortSignal },
): Promise<ApiResult<{ events: KeyflowEvent[]; range: { timeMin: string; timeMax: string } }>> {
  const params = new URLSearchParams();
  if (opts?.timeMin) params.set('timeMin', opts.timeMin);
  if (opts?.timeMax) params.set('timeMax', opts.timeMax);
  const qs = params.toString();
  const path = `/keyflow/businesses/${encodeURIComponent(businessId)}/events${qs ? `?${qs}` : ''}`;
  const url = `${API_BASE}${path}`;
  try {
    const res = await fetchWithAuthRetry(url, { headers: getAuthHeaders(), cache: 'no-store', signal: opts?.signal });
    const data = await res.json().catch(() => null);
    if (!res.ok) return { data: null, error: data?.message || 'Failed to load events' };
    return { data, error: null };
  } catch (err) {
    return { data: null, error: (err as Error).message };
  }
}

export async function fetchKeyflowNotes(
  businessId: string,
  targetType?: string,
  targetId?: string,
): Promise<ApiResult<{ items: KeyflowNote[] }>> {
  const params = new URLSearchParams();
  if (targetType) params.set('targetType', targetType);
  if (targetId) params.set('targetId', targetId);
  const qs = params.toString();
  return apiGetSimple<{ items: KeyflowNote[] }>(
    `/keyflow/businesses/${encodeURIComponent(businessId)}/notes${qs ? `?${qs}` : ''}`,
  );
}

export async function createKeyflowNote(
  businessId: string,
  payload: { targetType: string; targetId: string; targetLabel?: string | null; body?: string; pinned?: boolean },
): Promise<ApiResult<KeyflowNote>> {
  return apiPost<KeyflowNote>({
    path: `/keyflow/businesses/${encodeURIComponent(businessId)}/notes`,
    body: payload,
  });
}

export async function updateKeyflowNote(
  businessId: string,
  noteId: string,
  patch: { body?: string; pinned?: boolean; targetLabel?: string | null },
): Promise<ApiResult<KeyflowNote>> {
  return apiPut<KeyflowNote>(
    `/keyflow/businesses/${encodeURIComponent(businessId)}/notes/${encodeURIComponent(noteId)}`,
    patch,
  );
}

export async function deleteKeyflowNote(
  businessId: string,
  noteId: string,
): Promise<ApiResult<{ success: boolean }>> {
  return apiDelete<{ success: boolean }>(
    `/keyflow/businesses/${encodeURIComponent(businessId)}/notes/${encodeURIComponent(noteId)}`,
  );
}

export async function generateKeyflowNoteBrief(
  businessId: string,
  noteId: string,
): Promise<ApiResult<KeyflowNote>> {
  return apiPostSimple<KeyflowNote>(
    `/keyflow/businesses/${encodeURIComponent(businessId)}/notes/${encodeURIComponent(noteId)}/brief`,
    {},
  );
}

export async function synthesizeKeyflowSpeech(
  businessId: string,
  text: string,
  voice: string = 'alloy',
): Promise<{ blob: Blob | null; error: string | null }> {
  try {
    const res = await fetchWithAuthRetry(
      `${API_BASE}/keyflow/businesses/${encodeURIComponent(businessId)}/voice/tts`,
      {
        method: 'POST',
        headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, voice, format: 'mp3' }),
      },
    );
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { blob: null, error: err?.message || 'TTS failed' };
    }
    const blob = await res.blob();
    return { blob, error: null };
  } catch (err) {
    return { blob: null, error: (err as Error).message };
  }
}

export async function transcribeKeyflowSpeech(
  businessId: string,
  audio: Blob,
  filename: string = 'utterance.webm',
): Promise<ApiResult<{ text: string }>> {
  try {
    const fd = new FormData();
    fd.append('audio', audio, filename);
    const res = await fetchWithAuthRetry(
      `${API_BASE}/keyflow/businesses/${encodeURIComponent(businessId)}/voice/transcribe`,
      {
        method: 'POST',
        headers: getAuthHeaders(),
        body: fd,
      },
    );
    const data = await res.json().catch(() => null);
    if (!res.ok) return { data: null, error: data?.message || 'STT failed' };
    return { data, error: null };
  } catch (err) {
    return { data: null, error: (err as Error).message };
  }
}

// ============================================
// VOICE SESSIONS
// ============================================

export interface VoiceSession {
  id: string;
  businessId: string;
  userId?: string | null;
  mode: string;
  status: string;
  voiceKey?: string | null;
  transcript?: string | null;
  summary?: string | null;
  startedAt: string;
  endedAt?: string | null;
  createdAt: string;
}

export async function fetchVoiceSessions(
  businessId: string,
  opts?: { limit?: number; offset?: number },
): Promise<ApiResult<{ items: VoiceSession[]; total: number }>> {
  const params = new URLSearchParams();
  if (opts?.limit) params.set('limit', String(opts.limit));
  if (opts?.offset) params.set('offset', String(opts.offset));
  const qs = params.toString();
  return apiGetSimple<{ items: VoiceSession[]; total: number }>(
    `/api/device/businesses/${encodeURIComponent(businessId)}/voice-sessions${qs ? `?${qs}` : ''}`,
  );
}

export async function createVoiceSession(
  businessId: string,
  mode?: string,
): Promise<ApiResult<VoiceSession>> {
  return apiPost<VoiceSession>({
    path: `/api/device/businesses/${encodeURIComponent(businessId)}/voice-sessions`,
    body: { mode: mode ?? 'push_to_talk' },
  });
}

export async function endVoiceSession(
  businessId: string,
  sessionId: string,
  transcript?: string,
  summary?: string,
): Promise<ApiResult<VoiceSession>> {
  return apiPatch<VoiceSession>(
    `/api/device/businesses/${encodeURIComponent(businessId)}/voice-sessions/${encodeURIComponent(sessionId)}/end`,
    { transcript, summary },
  );
}

export interface VoicePreference {
  id: string;
  businessId: string;
  userId?: string | null;
  voiceKey: string;
  displayName: string;
  provider: string;
  language: string;
  accent?: string | null;
  speakingRate: number;
  pitch?: number | null;
  personality?: string | null;
  isDefault: boolean;
  settings?: Record<string, unknown>;
}

export async function fetchVoicePreferences(
  businessId: string,
  userId?: string,
): Promise<ApiResult<VoicePreference[]>> {
  const params = new URLSearchParams();
  if (userId) params.set('userId', userId);
  const qs = params.toString();
  return apiGetSimple<VoicePreference[]>(
    `/api/device/businesses/${encodeURIComponent(businessId)}/voice-preferences${qs ? `?${qs}` : ''}`,
  );
}

export async function saveVoicePreference(
  businessId: string,
  body: {
    voiceKey: string;
    displayName: string;
    provider: string;
    language?: string;
    accent?: string;
    speakingRate?: number;
    pitch?: number;
    personality?: string;
    isDefault?: boolean;
    settings?: Record<string, unknown>;
  },
): Promise<ApiResult<VoicePreference>> {
  return apiPost<VoicePreference>({
    path: `/api/device/businesses/${encodeURIComponent(businessId)}/voice-preferences`,
    body,
  });
}

export interface VoiceProviderResponse {
  name: string;
  displayName: string;
  defaultVoice: string;
  voices: { key: string; name: string; language?: string; gender?: string }[];
  available: boolean;
}

export async function fetchVoiceProviders(
  businessId: string,
): Promise<ApiResult<{ providers: VoiceProviderResponse[] }>> {
  try {
    const res = await fetchWithAuthRetry(
      `${API_BASE}/voice/businesses/${encodeURIComponent(businessId)}/providers`,
      { headers: { ...getAuthHeaders() } },
    );
    const data = await res.json().catch(() => null);
    if (!res.ok) return { data: null, error: data?.message || "Failed to load voice providers" };
    return { data, error: null };
  } catch (err) {
    return { data: null, error: (err as Error).message };
  }
}

// ============================================
// COMMUNITY PHASE 5: NETWORK ACTIVITY & GROWTH
// ============================================

export type OpportunityType = 'JOB' | 'PROJECT' | 'COLLABORATION' | 'CONTRACT' | 'GIG';

export type OpportunityStatus = 'OPEN' | 'CLOSED' | 'AWARDED' | 'ARCHIVED';

export type Opportunity = {
  id: string;
  posterBusinessId: string;
  type: OpportunityType;
  title: string;
  description: string;
  category?: string | null;
  budgetMin?: number | null;
  budgetMax?: number | null;
  currency: string;
  timeline?: string | null;
  location?: string | null;
  remoteOk: boolean;
  skillsRequired: string[];
  attachments: string[];
  status: OpportunityStatus;
  awardedToBusinessId?: string | null;
  closedAt?: string | null;
  expiresAt?: string | null;
  createdAt: string;
  updatedAt: string;
  poster?: { id: string; name: string; logoUrl?: string | null; headline?: string | null; industry?: string | null; slug?: string | null };
  _count?: { applications: number };
};

export type OpportunityApplicationStatus = 'SUBMITTED' | 'SHORTLISTED' | 'AWARDED' | 'DECLINED' | 'WITHDRAWN';

export type OpportunityApplication = {
  id: string;
  opportunityId: string;
  applicantBusinessId: string;
  message: string;
  proposedBudget?: number | null;
  proposedTimeline?: string | null;
  attachments: string[];
  status: OpportunityApplicationStatus;
  responseNote?: string | null;
  respondedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  applicant?: { id: string; name: string; logoUrl?: string | null; headline?: string | null; industry?: string | null; slug?: string | null };
  opportunity?: Opportunity;
};

export async function listOpportunities(params: { type?: string; status?: string; category?: string; search?: string; page?: number; limit?: number } = {}) {
  const q = new URLSearchParams();
  if (params.type) q.set('type', params.type);
  if (params.status) q.set('status', params.status);
  if (params.category) q.set('category', params.category);
  if (params.search) q.set('search', params.search);
  if (params.page) q.set('page', String(params.page));
  if (params.limit) q.set('limit', String(params.limit));
  const qs = q.toString();
  return apiGetSimple<{ data: Opportunity[]; total: number; page: number; limit: number }>(`/community/opportunities${qs ? `?${qs}` : ''}`);
}

export async function getOpportunity(id: string) {
  return apiGetSimple<Opportunity & { applications: OpportunityApplication[] }>(`/community/opportunities/${encodeURIComponent(id)}`);
}

export async function createOpportunity(businessId: string, body: Partial<Opportunity>) {
  return apiPost<Opportunity>({ path: `/businesses/${encodeURIComponent(businessId)}/community/opportunities`, body });
}

export async function listMyOpportunities(businessId: string) {
  return apiGetSimple<Opportunity[]>(`/businesses/${encodeURIComponent(businessId)}/community/opportunities/mine`);
}

export async function updateOpportunity(businessId: string, id: string, body: Partial<Opportunity>) {
  return apiPatch<Opportunity>(`/businesses/${encodeURIComponent(businessId)}/community/opportunities/${encodeURIComponent(id)}`, body);
}

export async function closeOpportunity(businessId: string, id: string) {
  return apiPost<Opportunity>({ path: `/businesses/${encodeURIComponent(businessId)}/community/opportunities/${encodeURIComponent(id)}/close`, body: {} });
}

export async function deleteOpportunity(businessId: string, id: string) {
  return apiDelete<void>(`/businesses/${encodeURIComponent(businessId)}/community/opportunities/${encodeURIComponent(id)}`);
}

export async function applyToOpportunity(
  businessId: string,
  id: string,
  body: { message: string; proposedBudget?: number; proposedTimeline?: string; attachments?: string[] },
) {
  return apiPost<OpportunityApplication>({ path: `/businesses/${encodeURIComponent(businessId)}/community/opportunities/${encodeURIComponent(id)}/apply`, body });
}

export async function listMyOpportunityApplications(businessId: string) {
  return apiGetSimple<OpportunityApplication[]>(`/businesses/${encodeURIComponent(businessId)}/community/opportunity-applications/mine`);
}

export async function respondToOpportunityApplication(
  businessId: string,
  applicationId: string,
  body: { status: 'SHORTLISTED' | 'AWARDED' | 'DECLINED'; responseNote?: string },
) {
  return apiPatch<OpportunityApplication>(`/businesses/${encodeURIComponent(businessId)}/community/opportunity-applications/${encodeURIComponent(applicationId)}/respond`, body);
}

export async function withdrawOpportunityApplication(businessId: string, applicationId: string) {
  return apiPost<OpportunityApplication>({ path: `/businesses/${encodeURIComponent(businessId)}/community/opportunity-applications/${encodeURIComponent(applicationId)}/withdraw`, body: {} });
}

// ----- Partner Programs -----
export type PartnerProgramType = 'REFERRAL' | 'RESELLER' | 'AFFILIATE' | 'JOINT_VENTURE' | 'STRATEGIC' | 'INTEGRATION';

export type PartnerProgramStatus = 'PROPOSED' | 'ACTIVE' | 'PAUSED' | 'ENDED' | 'DECLINED';

export type PartnerProgramVisibility = 'PUBLIC' | 'PRIVATE';

export type PartnerProgram = {
  id: string;
  initiatorBusinessId: string;
  partnerBusinessId: string;
  programType: PartnerProgramType;
  name: string;
  description: string;
  commissionRate?: number | null;
  terms?: unknown;
  startDate?: string | null;
  endDate?: string | null;
  status: PartnerProgramStatus;
  visibility: PartnerProgramVisibility;
  responseNote?: string | null;
  acceptedAt?: string | null;
  endedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  initiator?: { id: string; name: string; logoUrl?: string | null; headline?: string | null; slug?: string | null };
  partner?: { id: string; name: string; logoUrl?: string | null; headline?: string | null; slug?: string | null };
};

export async function proposePartnerProgram(businessId: string, body: Partial<PartnerProgram> & { partnerBusinessId: string }) {
  return apiPost<PartnerProgram>({ path: `/businesses/${encodeURIComponent(businessId)}/community/partner-programs`, body });
}

export async function listPartnerPrograms(businessId: string, status?: string) {
  const qs = status ? `?status=${encodeURIComponent(status)}` : '';
  return apiGetSimple<PartnerProgram[]>(`/businesses/${encodeURIComponent(businessId)}/community/partner-programs${qs}`);
}

export async function listPublicPartnerProgramsForProfile(businessId: string) {
  return apiGetSimple<PartnerProgram[]>(`/community/partner-programs/profile/${encodeURIComponent(businessId)}`);
}

export async function getPartnerProgram(id: string) {
  return apiGetSimple<PartnerProgram>(`/community/partner-programs/${encodeURIComponent(id)}`);
}

export async function respondToPartnerProgram(
  businessId: string,
  id: string,
  body: { status: 'ACTIVE' | 'DECLINED'; responseNote?: string },
) {
  return apiPatch<PartnerProgram>(`/businesses/${encodeURIComponent(businessId)}/community/partner-programs/${encodeURIComponent(id)}/respond`, body);
}

export async function terminatePartnerProgram(businessId: string, id: string, note?: string) {
  return apiPost<PartnerProgram>({ path: `/businesses/${encodeURIComponent(businessId)}/community/partner-programs/${encodeURIComponent(id)}/terminate`, body: { note } });
}

// ----- Resource Marketplace -----
export type ResourceType = 'TEMPLATE' | 'PROMPT_LIBRARY' | 'PROCESS_DOC' | 'EDU_CONTENT' | 'CANVA_KIT' | 'OTHER';

export type ResourceListing = {
  id: string;
  businessId: string;
  name: string;
  description?: string | null;
  price: number;
  currency: string;
  imageUrl?: string | null;
  resourceType: ResourceType;
  downloadUrl: string;
  previewUrl?: string | null;
  licenseTerms?: string | null;
  isFree: boolean;
  fileSize?: number | null;
  isActive: boolean;
  createdAt: string;
  business?: { id: string; name: string; logoUrl?: string | null; headline?: string | null; slug?: string | null };
  _count?: { resourceDownloads: number };
};

export async function listResources(params: { resourceType?: string; search?: string; isFree?: boolean; businessId?: string; page?: number; limit?: number } = {}) {
  const q = new URLSearchParams();
  if (params.resourceType) q.set('resourceType', params.resourceType);
  if (params.search) q.set('search', params.search);
  if (typeof params.isFree === 'boolean') q.set('isFree', String(params.isFree));
  if (params.businessId) q.set('businessId', params.businessId);
  if (params.page) q.set('page', String(params.page));
  if (params.limit) q.set('limit', String(params.limit));
  const qs = q.toString();
  return apiGetSimple<{ data: ResourceListing[]; total: number; page: number; limit: number }>(`/community/resources${qs ? `?${qs}` : ''}`);
}

export async function getResource(id: string) {
  return apiGetSimple<ResourceListing>(`/community/resources/${encodeURIComponent(id)}`);
}

export async function publishResource(businessId: string, body: Partial<ResourceListing> & { name: string; price: number; resourceType: ResourceType; downloadUrl: string }) {
  return apiPost<ResourceListing>({ path: `/businesses/${encodeURIComponent(businessId)}/community/resources`, body });
}

export async function listMyResources(businessId: string) {
  return apiGetSimple<ResourceListing[]>(`/businesses/${encodeURIComponent(businessId)}/community/resources/mine`);
}

export async function recordResourceDownload(businessId: string, id: string, source?: string) {
  return apiPost<{ download: unknown; downloadUrl: string; licenseTerms?: string | null }>({
    path: `/businesses/${encodeURIComponent(businessId)}/community/resources/${encodeURIComponent(id)}/download`,
    body: { source },
  });
}

export async function listMyResourceDownloads(businessId: string) {
  return apiGetSimple<Array<{ id: string; productId: string; pricePaid: number; currency: string; createdAt: string; product: ResourceListing }>>(`/businesses/${encodeURIComponent(businessId)}/community/resource-downloads/mine`);
}

// ----- Network Activity Feed -----
export type NetworkActivityType =
  | 'OPPORTUNITY_POSTED' | 'OPPORTUNITY_AWARDED'
  | 'PARTNERSHIP_FORMED' | 'PARTNERSHIP_TERMINATED'
  | 'RESOURCE_PUBLISHED' | 'COHORT_JOINED' | 'REVIEW_RECEIVED'
  | 'COLLAB_COMPLETED' | 'CERTIFICATION_EARNED' | 'MILESTONE_REACHED';

export type NetworkActivityItem = {
  id: string;
  actorBusinessId: string;
  type: NetworkActivityType;
  refType?: string | null;
  refId?: string | null;
  title: string;
  body?: string | null;
  metadata?: Record<string, unknown> | null;
  isPublic: boolean;
  createdAt: string;
  actor?: { id: string; name: string; logoUrl?: string | null; headline?: string | null; industry?: string | null; slug?: string | null };
};

export async function listNetworkActivity(params: { types?: string[]; actorBusinessId?: string; page?: number; limit?: number } = {}) {
  const q = new URLSearchParams();
  if (params.types?.length) q.set('types', params.types.join(','));
  if (params.actorBusinessId) q.set('actorBusinessId', params.actorBusinessId);
  if (params.page) q.set('page', String(params.page));
  if (params.limit) q.set('limit', String(params.limit));
  const qs = q.toString();
  return apiGetSimple<{ data: NetworkActivityItem[]; total: number; page: number; limit: number }>(`/community/activity${qs ? `?${qs}` : ''}`);
}

export async function listFollowingActivity(businessId: string, params: { page?: number; limit?: number } = {}) {
  const q = new URLSearchParams();
  if (params.page) q.set('page', String(params.page));
  if (params.limit) q.set('limit', String(params.limit));
  const qs = q.toString();
  return apiGetSimple<{ data: NetworkActivityItem[]; total: number; page: number; limit: number }>(`/businesses/${encodeURIComponent(businessId)}/community/activity/following${qs ? `?${qs}` : ''}`);
}

export async function listActivityForBusiness(businessId: string) {
  return apiGetSimple<NetworkActivityItem[]>(`/community/activity/business/${encodeURIComponent(businessId)}`);
}

// ----- Network Analytics -----
export type AnalyticsDashboard = {
  windowDays: number;
  profileViews: {
    total: number;
    window: number;
    previous: number;
    deltaPct: number;
    uniqueViewers: number;
    trend: { date: string; views: number }[];
    topViewers: { business: { id: string; name: string; logoUrl?: string | null; headline?: string | null; slug?: string | null } | null; viewCount: number }[];
  };
  quoteRequests: { sent: number; received: number };
  referrals: { sent: number; received: number };
  partnerships: { active: number };
  network: { followers: number; following: number };
  opportunities: { posted: number; applicationsSent: number };
  resources: { downloadsReceived: number; downloadsMade: number };
  reviews: { receivedInWindow: number };
  activity: { eventsInWindow: number };
  reputation: {
    score: number;
    averageRating: number;
    totalReviews: number;
    totalCompleted: number;
    rank: number | null;
    totalRanked: number | null;
    percentile: number | null;
  } | null;
};

export async function recordProfileView(viewedBusinessId: string, body: { viewerBusinessId?: string | null; source?: string } = {}) {
  return apiPost<{ id: string } | null>({ path: `/community/profile-views/${encodeURIComponent(viewedBusinessId)}`, body });
}

export async function getNetworkAnalyticsDashboard(businessId: string, days = 30) {
  return apiGetSimple<AnalyticsDashboard>(`/businesses/${encodeURIComponent(businessId)}/community/analytics/dashboard?days=${days}`);
}

export async function listRecentProfileViewers(businessId: string, limit = 20) {
  return apiGetSimple<Array<{ id: string; createdAt: string; source?: string | null; viewer: { id: string; name: string; logoUrl?: string | null; headline?: string | null; slug?: string | null } }>>(`/businesses/${encodeURIComponent(businessId)}/community/analytics/recent-viewers?limit=${limit}`);
}

// ---------------------------------------------------------------------------
// Accounting + email-marketing operability surfaces (Task 348)
// ---------------------------------------------------------------------------

export type AccountingProvider = 'quickbooks' | 'xero';

export type AccountingSummary = {
  connected: boolean;
  provider: AccountingProvider | null;
  connectedAccount: string | null;
  lastSyncAt: string | null;
  invoicesTotal: number;
  invoicesSynced: number;
  invoicesUnsynced: number;
  customersTotal: number;
  customersSynced: number;
  customersUnsynced: number;
};

export type UnsyncedInvoiceRow = {
  id: string;
  invoiceNumber: string;
  status: string;
  total: number;
  currency: string;
  issueDate: string;
  dueDate: string | null;
  externalAccountingSource: string | null;
  externalAccountingId: string | null;
  contact: { id: string; firstName: string | null; lastName: string | null; displayName: string | null; companyName: string | null; email: string | null } | null;
};

export type ChartOfAccountsAccount = { id: string; name: string; type: string; subType?: string; classification?: string };

export type AccountingPushResult = {
  provider: AccountingProvider;
  total: number;
  succeeded: number;
  failed: number;
  results: Array<{ invoiceId?: string; contactId?: string; success: boolean; externalId?: string; error?: string }>;
};

export async function fetchAccountingSummary(businessId: string = selectedBusinessId()) {
  return apiGetSimple<AccountingSummary>(`/accounting/businesses/${encodeURIComponent(businessId)}/summary`);
}

export async function fetchUnsyncedInvoices(businessId: string = selectedBusinessId(), limit = 100) {
  return apiGetSimple<{ invoices: UnsyncedInvoiceRow[] }>(`/accounting/businesses/${encodeURIComponent(businessId)}/invoices/unsynced?limit=${limit}`);
}

export async function pushInvoicesToAccounting(invoiceIds: string[], businessId: string = selectedBusinessId()) {
  return apiPostSimple<AccountingPushResult>(`/accounting/businesses/${encodeURIComponent(businessId)}/invoices/push`, { invoiceIds });
}

export async function pushCustomersToAccounting(businessId: string = selectedBusinessId(), contactIds?: string[]) {
  return apiPostSimple<AccountingPushResult>(`/accounting/businesses/${encodeURIComponent(businessId)}/customers/push`, { contactIds });
}

export async function fetchChartOfAccounts(businessId: string = selectedBusinessId()) {
  return apiGetSimple<{ provider: AccountingProvider; accounts: ChartOfAccountsAccount[] }>(`/accounting/businesses/${encodeURIComponent(businessId)}/chart-of-accounts`);
}

export type MarketingProvider = 'mailchimp' | 'klaviyo';

export type MarketingList = { id: string; name: string; memberCount: number; provider: MarketingProvider };

export type MarketingListsResponse = {
  connected: boolean;
  providers: MarketingProvider[];
  lists: MarketingList[];
  errors?: Array<{ provider: MarketingProvider; error: string }>;
};

export type MarketingCampaign = { id: string; name: string; status: string; emailsSent?: number };

export async function fetchMarketingLists(businessId: string = selectedBusinessId()) {
  return apiGetSimple<MarketingListsResponse>(`/marketing/businesses/${encodeURIComponent(businessId)}/lists`);
}

export async function pushContactsToMarketingList(
  params: { provider: MarketingProvider; listId: string; contactIds?: string[]; segment?: { tag?: string; status?: string; marketingOptIn?: boolean } },
  businessId: string = selectedBusinessId(),
) {
  return apiPostSimple<{ provider: MarketingProvider; listId: string; total: number; created: number; updated: number; failed: number; errors: string[] }>(
    `/marketing/businesses/${encodeURIComponent(businessId)}/lists/push-contacts`,
    params,
  );
}

export async function fetchMarketingCampaigns(provider: MarketingProvider, businessId: string = selectedBusinessId()) {
  return apiGetSimple<{ provider: MarketingProvider; campaigns: MarketingCampaign[] }>(
    `/marketing/businesses/${encodeURIComponent(businessId)}/lists/campaigns/${encodeURIComponent(provider)}`,
  );
}

export async function triggerMarketingCampaign(provider: MarketingProvider, campaignId: string, businessId: string = selectedBusinessId()) {
  return apiPostSimple<{ success: boolean }>(
    `/marketing/businesses/${encodeURIComponent(businessId)}/lists/campaigns/${encodeURIComponent(provider)}/${encodeURIComponent(campaignId)}/trigger`,
    {},
  );
}
