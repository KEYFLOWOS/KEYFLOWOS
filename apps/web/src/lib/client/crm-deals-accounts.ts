import { z } from "zod";
import { API_BASE, getAuthHeaders } from "../api";
import { selectedBusinessId, apiGetSimple, apiPost, apiPatch, apiDelete, apiGet, apiPostSimple, apiPut, type ApiResult, fetchWithAuthRetry } from "./transport";
import { type Contact, contactSchema, taskSchema, type ContactTask, contactImportSchema, type ContactImportJob, type ContactImportOcrResponse } from "./core-schemas";
import { flowHighlightsSchema } from "./crm-contacts";

// ============ DEALS ============

export interface DealStage {
  id: string;
  businessId: string;
  name: string;
  slug: string;
  position: number;
  color?: string | null;
  category: 'OPEN' | 'WON' | 'LOST';
  isDefault: boolean;
  archivedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Deal {
  id: string;
  businessId: string;
  /**
   * Null when GET crm deals lists a deal whose contact the member cannot open
   * (V1-89 W3-CRM-AI-VISIBILITY: contactId and contact are both null).
   * W4-HOUSEKEEPING: typed so every reader handles it.
   */
  contactId: string | null;
  title: string;
  description?: string | null;
  companyName?: string | null;
  value?: number | null;
  currency: string;
  stageId: string;
  stage?: DealStage;
  contact?: { id: string; firstName?: string | null; lastName?: string | null; displayName?: string | null; email?: string | null; companyName?: string | null } | null;
  status: 'OPEN' | 'WON' | 'LOST';
  probability?: number | null;
  ownerUserId?: string | null;
  source?: string | null;
  sourceDetail?: string | null;
  tags: string[];
  notes?: string | null;
  expectedCloseAt?: string | null;
  wonAt?: string | null;
  lostAt?: string | null;
  lossReason?: string | null;
  lastStageChangedAt?: string | null;
  healthScore?: number | null;
  healthScoreAt?: string | null;
  healthBreakdown?: {
    base: number; ageInStage: number; recency: number; sentiment: number;
    relationship: number; valueFit: number; total: number;
    daysInStage: number; daysSinceTouch: number | null;
    stageAvgDays: number; stageAvgValue: number;
  } | null;
  bottleneckFlag?: boolean | null;
  bottleneckAt?: string | null;
  wonLostReasonId?: string | null;
  wonLostReasonNotes?: string | null;
  wonLostReason?: { id: string; label: string; slug: string; kind: 'WON' | 'LOST' } | null;
  createdAt: string;
  updatedAt: string;
}

export interface DealListResponse { deals: Deal[]; total: number; skip: number; take: number; }

export interface WonLostReason {
  id: string;
  businessId: string;
  kind: 'WON' | 'LOST';
  label: string;
  slug: string;
  position: number;
  isDefault: boolean;
  archivedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DealForecast {
  windowDays: number;
  windowEnd: string;
  currency: string;
  totalOpenValue: number;
  totalWeightedValue: number;
  totalWonValue: number;
  totalLostValue: number;
  expectedCloseValue: number;
  expectedCloseWeightedValue: number;
  byStage: Array<{
    stageId: string; stageName: string; stageSlug: string; position: number;
    openDeals: number; totalValue: number; winRate: number; weightedValue: number;
    source: 'historical' | 'default';
  }>;
  generatedAt: string;
}

export interface DealVelocityReport {
  stages: Array<{
    stageId: string; stageName: string; stageSlug: string; category: string; position: number;
    sampleSize: number; avgDaysInStage: number; medianDaysInStage: number; p90DaysInStage: number;
    outlierThresholdDays: number; openDeals: number;
  }>;
  outliers: Array<{
    dealId: string; title: string; stageId: string; stageName: string;
    daysInStage: number; avgDaysInStage: number; multiple: number;
    value: number | null; currency: string;
    contact: { id: string; displayName: string | null } | null;
  }>;
  generatedAt: string;
}

export interface DealListFilters {
  stageIds?: string[];
  ownerId?: string;
  status?: 'OPEN' | 'WON' | 'LOST' | 'ALL';
  contactId?: string;
  minValue?: number;
  maxValue?: number;
  expectedCloseFrom?: string;
  expectedCloseTo?: string;
  search?: string;
  tags?: string[];
  skip?: number;
  take?: number;
}

export async function fetchDealStages(businessId: string = selectedBusinessId()) {
  return apiGetSimple<DealStage[]>(`/crm/businesses/${encodeURIComponent(businessId)}/deal-stages`);
}

export async function createDealStage(data: { name: string; slug?: string; color?: string; category?: 'OPEN' | 'WON' | 'LOST'; position?: number }, businessId: string = selectedBusinessId()) {
  return apiPost<DealStage>({ path: `/crm/businesses/${encodeURIComponent(businessId)}/deal-stages`, body: data });
}

export async function updateDealStage(stageId: string, data: { name?: string; color?: string; category?: 'OPEN' | 'WON' | 'LOST'; position?: number; archived?: boolean }, businessId: string = selectedBusinessId()) {
  return apiPatch<DealStage>(`/crm/businesses/${encodeURIComponent(businessId)}/deal-stages/${encodeURIComponent(stageId)}`, data);
}

export async function deleteDealStage(stageId: string, opts: { reassignToStageId?: string } = {}, businessId: string = selectedBusinessId()) {
  const qs = opts.reassignToStageId ? `?reassignToStageId=${encodeURIComponent(opts.reassignToStageId)}` : '';
  return apiDelete(`/crm/businesses/${encodeURIComponent(businessId)}/deal-stages/${encodeURIComponent(stageId)}${qs}`);
}

export async function fetchDeals(filters: DealListFilters = {}, businessId: string = selectedBusinessId()) {
  const params = new URLSearchParams();
  if (filters.stageIds?.length) params.set('stageIds', filters.stageIds.join(','));
  if (filters.ownerId) params.set('ownerId', filters.ownerId);
  if (filters.status) params.set('status', filters.status);
  if (filters.contactId) params.set('contactId', filters.contactId);
  if (filters.minValue != null) params.set('minValue', String(filters.minValue));
  if (filters.maxValue != null) params.set('maxValue', String(filters.maxValue));
  if (filters.expectedCloseFrom) params.set('expectedCloseFrom', filters.expectedCloseFrom);
  if (filters.expectedCloseTo) params.set('expectedCloseTo', filters.expectedCloseTo);
  if (filters.search) params.set('search', filters.search);
  if (filters.tags?.length) params.set('tags', filters.tags.join(','));
  if (filters.skip != null) params.set('skip', String(filters.skip));
  if (filters.take != null) params.set('take', String(filters.take));
  const qs = params.toString() ? `?${params.toString()}` : '';
  return apiGetSimple<DealListResponse>(`/crm/businesses/${encodeURIComponent(businessId)}/deals${qs}`);
}

export async function fetchDeal(dealId: string, businessId: string = selectedBusinessId()) {
  return apiGetSimple<Deal>(`/crm/businesses/${encodeURIComponent(businessId)}/deals/${encodeURIComponent(dealId)}`);
}

export async function createDeal(data: {
  title: string; contactId: string; description?: string; companyName?: string;
  value?: number; currency?: string; stageId?: string; ownerUserId?: string | null;
  source?: string; sourceDetail?: string; tags?: string[]; notes?: string;
  expectedCloseAt?: string; probability?: number; accountId?: string | null;
}, businessId: string = selectedBusinessId()) {
  return apiPost<Deal>({ path: `/crm/businesses/${encodeURIComponent(businessId)}/deals`, body: data });
}

export async function updateDeal(dealId: string, data: Partial<{
  title: string; description: string | null; companyName: string | null;
  value: number | null; currency: string; ownerUserId: string | null;
  source: string | null; sourceDetail: string | null; tags: string[];
  notes: string | null; expectedCloseAt: string | null; probability: number | null;
  accountId: string | null;
}>, businessId: string = selectedBusinessId()) {
  return apiPatch<Deal>(`/crm/businesses/${encodeURIComponent(businessId)}/deals/${encodeURIComponent(dealId)}`, data);
}

// ---------------------------------------------------------------------------
// Accounts (M5 — company rollup)
// ---------------------------------------------------------------------------

export type Account = {
  id: string;
  name: string;
  domain: string | null;
  industry: string | null;
  size: string | null;
  website: string | null;
  ownerUserId: string | null;
  primaryContactId: string | null;
  tags: string[];
  notes: string | null;
  createdAt: string;
  updatedAt: string;
};

export type AccountSummary = Account & {
  contactCount: number;
  dealCount: number;
  openDealValue: number;
  lifetimeRevenue: number;
  currency: string;
  lastActivityAt: string | null;
  nextActionAt: string | null;
};

export type AccountListFilters = {
  search?: string;
  industry?: string;
  ownerUserId?: string;
  tags?: string[];
  minDealValue?: number;
  lastActivityWithinDays?: number;
  skip?: number;
  take?: number;
};

export async function fetchAccounts(filters: AccountListFilters = {}, businessId: string = selectedBusinessId()) {
  const p = new URLSearchParams();
  if (filters.search) p.set('search', filters.search);
  if (filters.industry) p.set('industry', filters.industry);
  if (filters.ownerUserId) p.set('ownerUserId', filters.ownerUserId);
  if (filters.tags?.length) p.set('tags', filters.tags.join(','));
  if (filters.minDealValue != null) p.set('minDealValue', String(filters.minDealValue));
  if (filters.lastActivityWithinDays != null) p.set('lastActivityWithinDays', String(filters.lastActivityWithinDays));
  if (filters.skip != null) p.set('skip', String(filters.skip));
  if (filters.take != null) p.set('take', String(filters.take));
  const qs = p.toString() ? `?${p.toString()}` : '';
  return apiGetSimple<{ accounts: AccountSummary[]; total: number }>(`/crm/businesses/${encodeURIComponent(businessId)}/accounts${qs}`);
}

export async function fetchAccountDetail(accountId: string, businessId: string = selectedBusinessId()) {
  return apiGetSimple<{
    account: Account;
    contacts: Array<{ id: string; firstName: string | null; lastName: string | null; displayName: string | null; email: string | null; phone: string | null; jobTitle: string | null; lifecycleStage: string | null; relationshipHealth: string | null; ownerId: string | null; lastInteractionAt: string | null; nextActionAt: string | null; nextActionType: string | null; leadScore: number | null }>;
    deals: Deal[];
    recentEvents: Array<{ id: string; createdAt: string; type: string; data: unknown; source: string | null; contact: { id: string; firstName: string | null; lastName: string | null; displayName: string | null } }>;
    rollup: {
      contactCount: number; dealCount: number; openDealCount: number; wonDealCount: number; lostDealCount: number;
      openDealValue: number; lifetimeRevenue: number; currency: string; winRate: number; eventsPerMonth: number;
      lastActivityAt: string | null;
      nextAction: { contactId: string; dueAt: string; type: string | null; contactName: string | null } | null;
    };
  }>(`/crm/businesses/${encodeURIComponent(businessId)}/accounts/${encodeURIComponent(accountId)}`);
}

export type AccountInsight = {
  version: number;
  computedAt: string;
  summary: string;
  lifetimeRevenue: number;
  currency: string;
  dealCount: number;
  openDealValue: number;
  winRate: number;
  contactCount: number;
  primaryContactId: string | null;
  lastActivityAt: string | null;
  recentInteractionCount30d: number;
  nextAction: { contactId: string; type: string | null; dueAt: string | null; title: string | null } | null;
  tags: string[];
};

export async function fetchAccountInsight(accountId: string, businessId: string = selectedBusinessId()) {
  return apiGetSimple<AccountInsight>(`/crm/businesses/${encodeURIComponent(businessId)}/accounts/${encodeURIComponent(accountId)}/insight`);
}

export async function createAccount(data: { name: string; domain?: string | null; industry?: string | null; size?: string | null; website?: string | null; ownerUserId?: string | null; tags?: string[]; notes?: string | null; primaryContactId?: string | null }, businessId: string = selectedBusinessId()) {
  return apiPost<Account>({ path: `/crm/businesses/${encodeURIComponent(businessId)}/accounts`, body: data });
}

export async function updateAccount(accountId: string, data: Partial<{ name: string; domain: string | null; industry: string | null; size: string | null; website: string | null; ownerUserId: string | null; tags: string[]; notes: string | null; primaryContactId: string | null }>, businessId: string = selectedBusinessId()) {
  return apiPatch<Account>(`/crm/businesses/${encodeURIComponent(businessId)}/accounts/${encodeURIComponent(accountId)}`, data);
}

export async function deleteAccount(accountId: string, businessId: string = selectedBusinessId()) {
  return apiDelete(`/crm/businesses/${encodeURIComponent(businessId)}/accounts/${encodeURIComponent(accountId)}`);
}

export async function suggestAccountForContact(contactId: string, businessId: string = selectedBusinessId()) {
  return apiGetSimple<{ account: Account | null; reason: 'linked' | 'email_domain' | 'company_name' | 'none' }>(`/crm/businesses/${encodeURIComponent(businessId)}/contacts/${encodeURIComponent(contactId)}/account-suggestion`);
}

export async function previewAccountMerge(businessId: string = selectedBusinessId()) {
  return apiGetSimple<{ proposals: Array<{ companyName: string; contactCount: number; existingAccountId: string | null; suggestedDomain: string | null }> }>(`/crm/businesses/${encodeURIComponent(businessId)}/accounts-merge/preview`);
}

export async function applyAccountMerge(items: Array<{ companyName: string; useExistingAccountId?: string | null; createWithDomain?: string | null }>, businessId: string = selectedBusinessId()) {
  return apiPost<{ results: Array<{ companyName: string; accountId: string; contactsLinked: number; dealsLinked: number; created: boolean }> }>({ path: `/crm/businesses/${encodeURIComponent(businessId)}/accounts-merge/apply`, body: { items } });
}

export async function fetchDealsByAccountPivot(businessId: string = selectedBusinessId()) {
  return apiGetSimple<{ buckets: Array<{ accountId: string | null; label: string; count: number; openValue: number; wonValue: number; currency: string }> }>(`/crm/businesses/${encodeURIComponent(businessId)}/deals/pivot/by-account`);
}

export async function fetchLifecycleByAccountPivot(businessId: string = selectedBusinessId()) {
  return apiGetSimple<{ rows: Array<{ accountId: string | null; label: string; total: number; stages: Record<string, number> }> }>(`/crm/businesses/${encodeURIComponent(businessId)}/lifecycle/pivot/by-account`);
}

export async function deleteDeal(dealId: string, businessId: string = selectedBusinessId()) {
  return apiDelete(`/crm/businesses/${encodeURIComponent(businessId)}/deals/${encodeURIComponent(dealId)}`);
}

export async function moveDealStage(dealId: string, stageId: string, businessId: string = selectedBusinessId()) {
  return apiPost<Deal>({ path: `/crm/businesses/${encodeURIComponent(businessId)}/deals/${encodeURIComponent(dealId)}/move-stage`, body: { stageId } });
}

export async function bulkMoveDealStage(dealIds: string[], stageId: string, businessId: string = selectedBusinessId()) {
  return apiPost<{ moved: number; failed: number; results: Array<{ id: string; ok: boolean; error?: string }> }>({
    path: `/crm/businesses/${encodeURIComponent(businessId)}/deals/bulk/move-stage`,
    body: { dealIds, stageId },
  });
}

export async function winDeal(
  dealId: string,
  data: { wonAt?: string; actualValue?: number; reasonId?: string | null; reasonNotes?: string | null } = {},
  businessId: string = selectedBusinessId(),
) {
  return apiPost<Deal>({ path: `/crm/businesses/${encodeURIComponent(businessId)}/deals/${encodeURIComponent(dealId)}/win`, body: data });
}

export async function loseDeal(
  dealId: string,
  data: { lossReason?: string; lostAt?: string; reasonId?: string | null; reasonNotes?: string | null } = {},
  businessId: string = selectedBusinessId(),
) {
  return apiPost<Deal>({ path: `/crm/businesses/${encodeURIComponent(businessId)}/deals/${encodeURIComponent(dealId)}/lose`, body: data });
}

export async function fetchDealForecast(opts: { windowDays?: number; currency?: string } = {}, businessId: string = selectedBusinessId()) {
  const params = new URLSearchParams();
  if (opts.windowDays != null) params.set('windowDays', String(opts.windowDays));
  if (opts.currency) params.set('currency', opts.currency);
  const qs = params.toString() ? `?${params.toString()}` : '';
  return apiGetSimple<DealForecast>(`/crm/businesses/${encodeURIComponent(businessId)}/deals/intelligence/forecast${qs}`);
}

export async function fetchDealVelocity(businessId: string = selectedBusinessId()) {
  return apiGetSimple<DealVelocityReport>(`/crm/businesses/${encodeURIComponent(businessId)}/deals/intelligence/velocity`);
}

export async function fetchWonLostReasons(opts: { kind?: 'WON' | 'LOST' } = {}, businessId: string = selectedBusinessId()) {
  const qs = opts.kind ? `?kind=${opts.kind}` : '';
  return apiGetSimple<WonLostReason[]>(`/crm/businesses/${encodeURIComponent(businessId)}/won-lost-reasons${qs}`);
}

export async function createWonLostReason(data: { kind: 'WON' | 'LOST'; label: string; slug?: string; position?: number }, businessId: string = selectedBusinessId()) {
  return apiPost<WonLostReason>({ path: `/crm/businesses/${encodeURIComponent(businessId)}/won-lost-reasons`, body: data });
}

export async function updateWonLostReason(reasonId: string, data: { label?: string; position?: number; archived?: boolean }, businessId: string = selectedBusinessId()) {
  return apiPatch<WonLostReason>(`/crm/businesses/${encodeURIComponent(businessId)}/won-lost-reasons/${encodeURIComponent(reasonId)}`, data);
}

export async function deleteWonLostReason(reasonId: string, businessId: string = selectedBusinessId()) {
  return apiDelete(`/crm/businesses/${encodeURIComponent(businessId)}/won-lost-reasons/${encodeURIComponent(reasonId)}`);
}

export async function fetchContactDeals(contactId: string, opts: { status?: 'OPEN' | 'WON' | 'LOST' | 'ALL' } = {}, businessId: string = selectedBusinessId()) {
  const qs = opts.status ? `?status=${opts.status}` : '';
  return apiGetSimple<Deal[]>(`/crm/businesses/${encodeURIComponent(businessId)}/contacts/${encodeURIComponent(contactId)}/deals${qs}`);
}

export async function approveAutopilotAction(actionId: string, businessId: string = selectedBusinessId()) {
  return apiPost({
    path: `/crm/businesses/${encodeURIComponent(businessId)}/autopilot-actions/${encodeURIComponent(actionId)}/approve`,
    body: {},
  });
}

export async function denyAutopilotAction(actionId: string, businessId: string = selectedBusinessId()) {
  return apiPost({
    path: `/crm/businesses/${encodeURIComponent(businessId)}/autopilot-actions/${encodeURIComponent(actionId)}/deny`,
    body: {},
  });
}

const contactStatsSchema = z.object({
  totalCount: z.number(),
  countByStatus: z.record(z.string(), z.number()),
  countBySource: z.array(z.object({ source: z.string(), count: z.number() })),
  recentGrowth: z.array(z.object({ week: z.string(), count: z.number() })),
  topTags: z.array(z.object({ tag: z.string(), count: z.number() })),
});

export type ContactStats = z.infer<typeof contactStatsSchema>;

export async function fetchContactStats(businessId: string = selectedBusinessId(), opts?: { signal?: AbortSignal }) {
  return apiGet(
    `/crm/businesses/${encodeURIComponent(businessId)}/contact-stats`,
    contactStatsSchema,
    { totalCount: 0, countByStatus: {}, countBySource: [], recentGrowth: [], topTags: [] },
    { signal: opts?.signal },
  );
}

export async function fetchSegmentSummary(businessId: string = selectedBusinessId(), opts?: { signal?: AbortSignal }) {
  return apiGet(
    `/crm/businesses/${encodeURIComponent(businessId)}/segments`,
    z.object({
      lead: z.number(),
      prospect: z.number(),
      client: z.number(),
      lost: z.number(),
      unpaid: z.number(),
      stale: z.number(),
      newThisWeek: z.number(),
      atRisk: z.number().optional().default(0),
      dormant: z.number().optional().default(0),
    }),
    { lead: 0, prospect: 0, client: 0, lost: 0, unpaid: 0, stale: 0, newThisWeek: 0, atRisk: 0, dormant: 0 },
    { signal: opts?.signal },
  );
}

// -- Relationship-Health (auto-warn) endpoints ---------------------------

const relationshipHealthThresholdsSchema = z.object({
  hot: z.number(),
  warm: z.number(),
  cold: z.number(),
  atRiskClientDays: z.number(),
});

export type RelationshipHealthThresholds = z.infer<typeof relationshipHealthThresholdsSchema>;

export async function fetchRelationshipHealthSettings(businessId: string = selectedBusinessId()) {
  return apiGet(
    `/crm/businesses/${encodeURIComponent(businessId)}/relationship-health/settings`,
    z.object({ thresholds: relationshipHealthThresholdsSchema }),
    { thresholds: { hot: 14, warm: 45, cold: 90, atRiskClientDays: 60 } },
  );
}

export async function updateRelationshipHealthSettings(
  businessId: string,
  body: Partial<RelationshipHealthThresholds> | { reset: true },
) {
  return apiPatch<{ thresholds: RelationshipHealthThresholds }>(
    `/crm/businesses/${encodeURIComponent(businessId)}/relationship-health/settings`,
    body,
  );
}

const atRiskContactSchema = z.object({
  id: z.string(),
  firstName: z.string().nullable(),
  lastName: z.string().nullable(),
  email: z.string().nullable(),
  phone: z.string().nullable(),
  status: z.string().nullable(),
  relationshipHealth: z.string().nullable(),
  lastContactedAt: z.string().nullable(),
  priority: z.string().nullable(),
  daysSinceLastContact: z.number().nullable(),
});

export type AtRiskContact = z.infer<typeof atRiskContactSchema>;

export async function fetchAtRiskContacts(businessId: string = selectedBusinessId(), limit = 10) {
  return apiGet(
    `/crm/businesses/${encodeURIComponent(businessId)}/relationship-health/at-risk?limit=${limit}`,
    z.array(atRiskContactSchema),
    [],
  );
}

export async function recomputeRelationshipHealth(
  businessId: string = selectedBusinessId(),
  body?: { dryRun?: boolean },
) {
  return apiPostSimple<{
    scanned: number;
    updated: number;
    skipped: number;
    byHealth: Record<string, number>;
  }>(
    `/crm/businesses/${encodeURIComponent(businessId)}/relationship-health/recompute`,
    body ?? {},
  );
}

export async function setContactRelationshipHealthOverride(
  businessId: string,
  contactId: string,
  value: "HOT" | "WARM" | "COLD" | "DORMANT" | "AT_RISK",
) {
  return apiPut<Contact>(
    `/crm/businesses/${encodeURIComponent(businessId)}/contacts/${encodeURIComponent(contactId)}/relationship-health`,
    { value },
  );
}

export async function clearContactRelationshipHealthOverride(businessId: string, contactId: string) {
  return apiDelete<Contact>(
    `/crm/businesses/${encodeURIComponent(businessId)}/contacts/${encodeURIComponent(contactId)}/relationship-health`,
  );
}

export async function fetchDuplicateContacts(
  businessId: string = selectedBusinessId(),
  opts?: { importId?: string; minConfidence?: number; limit?: number; offset?: number },
) {
  const duplicateGroupSchema = z.object({
    field: z.enum(["email", "phone", "name"]),
    value: z.string(),
    contacts: z.array(contactSchema),
  });
  const candidateSchema = z.object({
    id: z.string(),
    firstName: z.string().nullable().optional(),
    lastName: z.string().nullable().optional(),
    displayName: z.string().nullable().optional(),
    email: z.string().nullable().optional(),
    phone: z.string().nullable().optional(),
    companyName: z.string().nullable().optional(),
    status: z.string().nullable().optional(),
    createdAt: z.string().or(z.date()).optional(),
  });
  const pairSchema = z.object({
    primaryId: z.string(),
    duplicateId: z.string(),
    rule: z.string(),
    confidence: z.number(),
    reason: z.string(),
    primary: candidateSchema,
    duplicate: candidateSchema,
  });
  const duplicatesSchema = z.object({
    pairs: z.array(pairSchema).optional().default([]),
    groups: z.array(duplicateGroupSchema).optional().default([]),
    total: z.number().optional().default(0),
    offset: z.number().optional().default(0),
    limit: z.number().optional().default(0),
  });
  const params = new URLSearchParams();
  if (opts?.importId) params.set("importId", opts.importId);
  if (opts?.minConfidence !== undefined) params.set("minConfidence", String(opts.minConfidence));
  if (opts?.limit !== undefined) params.set("limit", String(opts.limit));
  if (opts?.offset !== undefined) params.set("offset", String(opts.offset));
  const qs = params.toString();
  return apiGet(
    `/crm/businesses/${encodeURIComponent(businessId)}/duplicates${qs ? `?${qs}` : ""}`,
    duplicatesSchema,
    { pairs: [], groups: [], total: 0, offset: 0, limit: 0 },
  );
}

export async function fetchMergePreview(input: { businessId?: string; primaryId: string; duplicateId: string }) {
  const businessId = input.businessId ?? selectedBusinessId();
  const path = `/crm/businesses/${encodeURIComponent(businessId)}/duplicates/preview/${encodeURIComponent(input.primaryId)}/${encodeURIComponent(input.duplicateId)}`;
  return apiGetSimple<{
    primary: Record<string, unknown>;
    duplicate: Record<string, unknown>;
    fields: Array<{ key: string; label: string; primaryValue: unknown; duplicateValue: unknown; conflict: boolean; recommended: 'primary' | 'duplicate' }>;
    customFields: Array<{ key: string; label: string; primaryValue: unknown; duplicateValue: unknown; conflict: boolean; recommended: 'primary' | 'duplicate' }>;
    mergedTags: string[];
    mergedCustom: Record<string, unknown>;
    relatedRecords: Record<string, number>;
  }>(path);
}

export async function revertMerge(input: { businessId?: string; mergeId: string }) {
  const businessId = input.businessId ?? selectedBusinessId();
  return apiPost<{ mergeId: string; primaryId: string; duplicateId: string; revertedAt: string }>({
    path: `/crm/businesses/${encodeURIComponent(businessId)}/duplicates/merges/${encodeURIComponent(input.mergeId)}/revert`,
    body: {},
  });
}

export async function fetchCrmHighlights(businessId: string = selectedBusinessId()) {
  return apiGet(
    `/crm/businesses/${encodeURIComponent(businessId)}/highlights`,
    flowHighlightsSchema,
    {
      highlights: { highPotential: [], overdueReminders: [], serviceAffinity: [] },
      segments: [],
      timeline: [],
      nextActions: [],
      aiNextActions: [],
    },
  );
}

const nextActionItemSchema = z.object({
  id: z.string(),
  firstName: z.string().nullable().optional(),
  lastName: z.string().nullable().optional(),
  displayName: z.string().nullable().optional(),
  email: z.string().nullable().optional(),
  phone: z.string().nullable().optional(),
  priority: z.string().nullable().optional(),
  status: z.string().nullable().optional(),
  nextActionAt: z.string().nullable(),
  nextActionType: z.string().nullable().optional(),
  overdue: z.boolean(),
});

export type NextActionItem = z.infer<typeof nextActionItemSchema>;

const nextActionsResponseSchema = z.object({
  windowDays: z.number(),
  now: z.string(),
  items: z.array(nextActionItemSchema),
});

export async function fetchContactNextActions(
  businessId: string = selectedBusinessId(),
  windowDays = 7,
  limit = 25,
  opts?: { signal?: AbortSignal },
) {
  const params = new URLSearchParams({
    windowDays: String(windowDays),
    limit: String(limit),
  });
  return apiGet(
    `/crm/businesses/${encodeURIComponent(businessId)}/contact-next-actions?${params.toString()}`,
    nextActionsResponseSchema,
    { windowDays, now: new Date().toISOString(), items: [] },
    { signal: opts?.signal },
  );
}

export async function completeContactNextAction(
  contactId: string,
  businessId: string = selectedBusinessId(),
) {
  return apiPost<Contact>({
    path: `/crm/businesses/${encodeURIComponent(businessId)}/contacts/${encodeURIComponent(contactId)}/next-action/complete`,
    body: {},
  });
}

export async function snoozeContactNextAction(
  contactId: string,
  input: { days?: number; snoozeUntil?: string },
  businessId: string = selectedBusinessId(),
) {
  return apiPost<Contact>({
    path: `/crm/businesses/${encodeURIComponent(businessId)}/contacts/${encodeURIComponent(contactId)}/next-action/snooze`,
    body: input,
  });
}

export async function fetchDueTasks(
  businessId: string = selectedBusinessId(),
  windowDays = 7,
): Promise<ApiResult<ContactTask[]>> {
  const params = new URLSearchParams({ windowDays: String(windowDays) });
  return apiGet(
    `/crm/businesses/${encodeURIComponent(businessId)}/tasks/due?${params.toString()}`,
    z.array(taskSchema),
    [],
  );
}

export async function bulkUpdateContacts(input: {
  businessId?: string;
  contactIds: string[];
  status?: string;
  addTags?: string[];
  relationshipType?: string | null;
  priority?: string | null;
  favorite?: boolean;
  archived?: boolean;
}) {
  const businessId = input.businessId ?? selectedBusinessId();
  return apiPatch<{ updated: number }>(
    `/crm/businesses/${encodeURIComponent(businessId)}/contacts/bulk`,
    {
      contactIds: input.contactIds,
      status: input.status,
      addTags: input.addTags,
      relationshipType: input.relationshipType,
      priority: input.priority,
      favorite: input.favorite,
      archived: input.archived,
    },
  );
}

export async function bulkDeleteContacts(input: {
  businessId?: string;
  contactIds: string[];
}) {
  const businessId = input.businessId ?? selectedBusinessId();
  // `deletedIds` is optional: the server answers the count; an answer that also names the ids lets a partial delete
  // offer Undo for exactly those (FU-BULK-DELETE-UNDO, D-277b; contacts-bulk-delete.ts).
  return apiDelete<{ deleted: number; deletedIds?: string[] }>(
    `/crm/businesses/${encodeURIComponent(businessId)}/contacts/bulk`,
    { contactIds: input.contactIds },
  );
}

export async function bulkReassignContacts(input: {
  businessId?: string;
  contactIds: string[];
  newOwnerId: string;
}) {
  const businessId = input.businessId ?? selectedBusinessId();
  return apiPost<{ reassigned: number; newOwnerId: string }>({
    path: `/crm/businesses/${encodeURIComponent(businessId)}/contacts/bulk/reassign`,
    body: { contactIds: input.contactIds, newOwnerId: input.newOwnerId },
  });
}

export type TeamMemberSummary = {
  id: string;
  userId: string;
  role: string;
  user: { id: string; email: string; name: string | null; firstName?: string | null; lastName?: string | null; avatarUrl?: string | null };
};

export async function fetchTeamMembers(businessId: string = selectedBusinessId()) {
  try {
    const res = await apiGetSimple<TeamMemberSummary[]>(
      `/identity/businesses/${encodeURIComponent(businessId)}/team`,
    );
    if (Array.isArray(res?.data)) return res.data;
  } catch (__nfErr) { console.warn(`[client] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));
    /* ignore */
  }
  return [] as TeamMemberSummary[];
}

export async function checkImportDuplicates(
  businessId: string = selectedBusinessId(),
  contacts: Array<{ email?: string; phone?: string; firstName?: string; lastName?: string }>,
) {
  return apiPost<{
    total: number;
    newCount: number;
    duplicateCount: number;
    duplicates: Array<{
      importIndex: number;
      importContact: { email?: string; phone?: string; firstName?: string; lastName?: string };
      existingContact: { id: string; firstName: string | null; lastName: string | null; email: string | null; phone: string | null };
      matchField: 'email' | 'phone';
    }>;
  }>({
    path: `/crm/businesses/${encodeURIComponent(businessId)}/contacts/check-duplicates`,
    body: { contacts },
  });
}

export async function fetchImportJobs(businessId: string = selectedBusinessId()) {
  return apiGet(`/crm/businesses/${encodeURIComponent(businessId)}/imports`, z.array(contactImportSchema), []);
}

export async function importContactsFromFile(input: {
  businessId?: string;
  type: 'csv' | 'xlsx' | 'pdf' | 'image' | 'vcf';
  file: File;
}) {
  const businessId = input.businessId ?? selectedBusinessId();
  const params = new URLSearchParams({ type: input.type });
  const url = `${API_BASE}/crm/businesses/${encodeURIComponent(businessId)}/import/file?${params.toString()}`;
  const formData = new FormData();
  formData.append('file', input.file);
  const headers = getAuthHeaders();
  const res = await fetchWithAuthRetry(url, {
    method: 'POST',
    headers,
    body: formData,
  });
  const payload = await res.json().catch(() => null);
  if (!res.ok || !payload || typeof payload !== 'object') {
    const message =
      (payload && typeof payload === 'object' && 'message' in payload && typeof payload.message === 'string'
        ? payload.message
        : res.statusText) || 'Import failed';
    throw new Error(message);
  }
  return contactImportSchema.parse(payload);
}

export async function importContactsFromLink(url: string, businessId: string = selectedBusinessId()) {
  return apiPost<ContactImportJob>({
    path: `/crm/businesses/${encodeURIComponent(businessId)}/import/link`,
    body: { url },
  });
}

export async function getGoogleContactsAuthUrl(businessId: string = selectedBusinessId()) {
  return apiGet(`/crm/businesses/${encodeURIComponent(businessId)}/google/auth-url`, z.object({ url: z.string() }));
}

export async function createContactFromOcr(params: {
  businessId?: string;
  ocrText: string;
  url?: string;
  type?: string;
}) {
  const businessId = params.businessId ?? selectedBusinessId();
  return apiPost<ContactImportOcrResponse>({
    path: `/crm/businesses/${encodeURIComponent(businessId)}/import/image/ocr`,
    body: {
      ocrText: params.ocrText,
      url: params.url,
      type: params.type,
    },
  });
}

export async function scanContactImage(imageFile: File, businessId: string = selectedBusinessId()) {
  const url = `${API_BASE}/crm/businesses/${encodeURIComponent(businessId)}/import/scan`;
  const formData = new FormData();
  formData.append('image', imageFile);
  const headers = getAuthHeaders();
  const res = await fetchWithAuthRetry(url, {
    method: 'POST',
    headers,
    body: formData,
  });
  const payload = await res.json().catch(() => null);
  if (!res.ok || !payload) {
    const message = payload?.message || res.statusText || 'Scan failed';
    throw new Error(message);
  }
  return payload;
}

export async function completeContactTask(taskId: string, businessId: string = selectedBusinessId()) {
  return apiPost<ContactTask>({
    path: `/crm/businesses/${encodeURIComponent(businessId)}/tasks/${encodeURIComponent(taskId)}/complete`,
    body: {},
  });
}

export async function reopenContactTask(taskId: string, businessId: string = selectedBusinessId()) {
  return apiPost<ContactTask>({
    path: `/crm/businesses/${encodeURIComponent(businessId)}/tasks/${encodeURIComponent(taskId)}/reopen`,
    body: {},
  });
}

export async function mergeContacts(input: { businessId?: string; contactId: string; duplicateId: string; fieldOverrides?: Record<string, unknown> }) {
  const businessId = input.businessId ?? selectedBusinessId();
  return apiPost<Contact & { mergeId?: string; revertableUntil?: string }>({
    path: `/crm/businesses/${encodeURIComponent(businessId)}/contacts/${encodeURIComponent(input.contactId)}/merge/${encodeURIComponent(input.duplicateId)}`,
    body: { fieldOverrides: input.fieldOverrides },
  });
}

/**
 * PATCH a contact with the fields given. A field left out is unchanged; a field given as null is cleared
 * (FU-CONTACT-EDIT-DOOR: the edit form sends null for a field the member emptied). An empty-string email or phone is
 * still left out, as before, for the callers that pass a form value straight through.
 */
export async function updateContact(input: {
  businessId?: string;
  contactId: string;
  firstName?: string;
  lastName?: string | null;
  email?: string | null;
  phone?: string | null;
  status?: string;
  source?: string;
  tags?: string[];

  custom?: Record<string, unknown>;
  customFieldValues?: Record<string, unknown>;
  displayName?: string | null;
  companyName?: string | null;
  jobTitle?: string | null;
  preferredChannel?: string | null;
  lifecycleStage?: string | null;
  segment?: string | null;
  notesInternal?: string | null;
  addressLine1?: string | null;
  addressLine2?: string | null;
  city?: string | null;
  state?: string | null;
  postalCode?: string | null;
  country?: string | null;
  department?: string | null;
  industry?: string | null;
  secondaryEmail?: string | null;
  secondaryPhone?: string | null;
  whatsappNumber?: string | null;
  language?: string | null;
  timezone?: string | null;
  marketingOptIn?: boolean;
  doNotContact?: boolean;
  ageGroup?: string | null;
  relationshipType?: string | null;
  pipelineStage?: string | null;
  relationshipHealth?: string | null;
  nextActionAt?: string | null;
  nextActionType?: string | null;
  priority?: string | null;
  favorite?: boolean;
  archivedAt?: string | null;
}) {
  const businessId = input.businessId ?? selectedBusinessId();
  const { businessId: _businessId, contactId: _contactId, ...body } = input;
  if (typeof body.email === "string") {
    body.email = body.email.trim() || undefined;
  }
  if (typeof body.phone === "string") {
    body.phone = body.phone.trim() || undefined;
  }
  return apiPatch<Contact>(
    `/crm/businesses/${encodeURIComponent(businessId)}/contacts/${encodeURIComponent(input.contactId)}`,
    body,
  );
}

export async function deleteContact(contactId: string, businessId: string = selectedBusinessId()) {
  return apiDelete<Contact>(
    `/crm/businesses/${encodeURIComponent(businessId)}/contacts/${encodeURIComponent(contactId)}`,
  );
}
