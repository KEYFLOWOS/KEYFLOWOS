import { z } from "zod";
import { API_BASE, getAuthHeaders } from "../api";
import { selectedBusinessId, apiGet, type ApiResult, apiPost, fetchWithAuthRetry, apiDelete, apiPatch, apiGetSimple } from "./transport";
import { type Contact, contactSchema } from "./core-schemas";

// ---
// CONTACT LISTS
// ---
export interface ContactList {
  id: string;
  businessId: string;
  name: string;
  description?: string | null;
  color?: string | null;
  type: string;
  filters?: unknown;
  contactIds: string[];
  createdAt: string;
  updatedAt: string;
}

const contactListSchema = z.object({
  id: z.string(),
  businessId: z.string(),
  name: z.string(),
  description: z.string().nullable().optional(),
  color: z.string().nullable().optional(),
  type: z.string(),
  filters: z.unknown().nullable().optional(),
  contactIds: z.array(z.string()),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export async function fetchContactLists(businessId: string = selectedBusinessId()): Promise<ApiResult<ContactList[]>> {
  return apiGet(
    `/crm/businesses/${encodeURIComponent(businessId)}/lists`,
    z.array(contactListSchema),
    [],
  );
}

export async function createContactList(
  businessId: string,
  data: { name: string; description?: string; color?: string; type?: string; filters?: unknown; rules?: unknown; contactIds?: string[] },
): Promise<ApiResult<ContactList>> {
  return apiPost<ContactList>({
    path: `/crm/businesses/${encodeURIComponent(businessId)}/lists`,
    body: data,
  });
}

export async function updateContactList(
  businessId: string,
  listId: string,
  data: { name?: string; description?: string; color?: string; type?: string; filters?: unknown; rules?: unknown; contactIds?: string[] },
): Promise<ApiResult<ContactList>> {
  const url = `${API_BASE}/crm/businesses/${encodeURIComponent(businessId)}/lists/${encodeURIComponent(listId)}`;
  try {
    const res = await fetchWithAuthRetry(url, {
      method: 'PUT',
      headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    const json = await res.json().catch(() => null);
    if (!res.ok) return { data: null, error: (json as { message?: string } | null)?.message ?? res.statusText };
    return { data: json as ContactList, error: null };
  } catch (e: unknown) {
    return { data: null, error: e instanceof Error ? e.message : 'Network error' };
  }
}

export async function deleteContactList(businessId: string, listId: string): Promise<ApiResult<void>> {
  return apiDelete<void>(`/crm/businesses/${encodeURIComponent(businessId)}/lists/${encodeURIComponent(listId)}`);
}

// ---- Contact saved views (per-user) -----------------------------------

export type ContactSavedViewSort = { sortBy?: string; sortOrder?: "asc" | "desc" };

export interface ContactSavedView {
  id: string;
  businessId: string;
  userId: string;
  name: string;
  filterState: Record<string, unknown>;
  sort: ContactSavedViewSort | null;
  visibleColumns: string[];
  createdAt: string;
  updatedAt: string;
}

const contactSavedViewSchema = z.object({
  id: z.string(),
  businessId: z.string(),
  userId: z.string(),
  name: z.string(),
  filterState: z.record(z.string(), z.unknown()),
  sort: z.object({ sortBy: z.string().optional(), sortOrder: z.enum(["asc", "desc"]).optional() }).nullable().optional(),
  visibleColumns: z.array(z.string()).default([]),
  createdAt: z.string(),
  updatedAt: z.string(),
}) as unknown as z.ZodSchema<ContactSavedView>;

export async function fetchSavedViews(
  businessId: string = selectedBusinessId(),
): Promise<ApiResult<ContactSavedView[]>> {
  return apiGet(
    `/crm/businesses/${encodeURIComponent(businessId)}/saved-views`,
    z.array(contactSavedViewSchema),
    [],
  );
}

export async function createSavedView(
  businessId: string,
  data: { name: string; filterState: Record<string, unknown>; sort?: ContactSavedViewSort | null; visibleColumns?: string[] | null },
): Promise<ApiResult<ContactSavedView>> {
  return apiPost<ContactSavedView>({
    path: `/crm/businesses/${encodeURIComponent(businessId)}/saved-views`,
    body: data,
  });
}

export async function updateSavedView(
  businessId: string,
  viewId: string,
  data: { name?: string; filterState?: Record<string, unknown>; sort?: ContactSavedViewSort | null; visibleColumns?: string[] | null },
): Promise<ApiResult<ContactSavedView>> {
  return apiPatch<ContactSavedView>(
    `/crm/businesses/${encodeURIComponent(businessId)}/saved-views/${encodeURIComponent(viewId)}`,
    data,
  );
}

export async function deleteSavedView(
  businessId: string,
  viewId: string,
): Promise<ApiResult<void>> {
  return apiDelete<void>(
    `/crm/businesses/${encodeURIComponent(businessId)}/saved-views/${encodeURIComponent(viewId)}`,
  );
}

export interface ContactListContactsResult {
  contacts: Contact[];
  total: number;
  truncated: boolean;
  limit: number;
}

const contactListContactsSchema = z.object({
  contacts: z.array(contactSchema),
  total: z.number(),
  truncated: z.boolean(),
  limit: z.number(),
}) as unknown as z.ZodSchema<ContactListContactsResult>;

export async function fetchContactListContacts(
  businessId: string,
  listId: string,
  options?: { limit?: number; offset?: number },
): Promise<ApiResult<ContactListContactsResult>> {
  const qs = new URLSearchParams();
  if (options?.limit !== undefined) qs.set('limit', String(options.limit));
  if (options?.offset !== undefined) qs.set('offset', String(options.offset));
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return apiGet(
    `/crm/businesses/${encodeURIComponent(businessId)}/lists/${encodeURIComponent(listId)}/contacts${suffix}`,
    contactListContactsSchema,
    { contacts: [], total: 0, truncated: false, limit: 1000 },
  );
}

export async function addContactsToList(
  businessId: string,
  listId: string,
  contactIds: string[],
): Promise<ApiResult<ContactList>> {
  return apiPost<ContactList>({
    path: `/crm/businesses/${encodeURIComponent(businessId)}/lists/${encodeURIComponent(listId)}/contacts`,
    body: { contactIds },
  });
}

export async function removeContactFromList(
  businessId: string,
  listId: string,
  contactId: string,
): Promise<ApiResult<void>> {
  return apiDelete<void>(
    `/crm/businesses/${encodeURIComponent(businessId)}/lists/${encodeURIComponent(listId)}/contacts/${encodeURIComponent(contactId)}`,
  );
}

export type AiSuggestedAction = {
  type: string;
  contactId?: string;
  contactName?: string;
  title: string;
  description: string;
  priority: "urgent" | "high" | "medium" | "low";
};

export type AiAutomatedTask = {
  contactId: string;
  contactName?: string;
  title: string;
  dueDate: string;
  priority: "HIGH" | "NORMAL" | "LOW";
};

export type AiAnalysisResult = {
  analysis: string;
  suggestedActions: AiSuggestedAction[];
  guidelines: string[];
  automatedTasks: AiAutomatedTask[];
};

export async function aiAnalyzeContacts(
  businessId: string,
  prompt: string,
  contactIds?: string[],
): Promise<ApiResult<AiAnalysisResult>> {
  return apiPost<AiAnalysisResult>({
    path: `/crm/businesses/${encodeURIComponent(businessId)}/ai-analyze`,
    body: { prompt, contactIds },
  });
}

export async function aiExecuteTasks(
  businessId: string,
  tasks: AiAutomatedTask[],
): Promise<ApiResult<{ created: number; failed: number }>> {
  return apiPost<{ created: number; failed: number }>({
    path: `/crm/businesses/${encodeURIComponent(businessId)}/ai-analyze/execute`,
    body: { tasks },
  });
}

export async function fetchAiGuidelines(
  businessId: string,
): Promise<ApiResult<{ guidelines: string[]; generatedAt: string | null }>> {
  const fallback = { guidelines: [] as string[], generatedAt: null as string | null };
  return apiGet<{ guidelines: string[]; generatedAt: string | null }>(
    `/crm/businesses/${encodeURIComponent(businessId)}/ai-guidelines`,
    z.object({ guidelines: z.array(z.string()), generatedAt: z.string().nullable() }),
    fallback,
  );
}

export async function saveAiGuidelines(
  businessId: string,
  guidelines: string[],
): Promise<ApiResult<void>> {
  return apiPost<void>({
    path: `/crm/businesses/${encodeURIComponent(businessId)}/ai-guidelines`,
    body: { guidelines },
  });
}

export type CrmSequenceStep = {
  stepNumber: number;
  type: 'email' | 'whatsapp' | 'sms' | 'call' | 'wait';
  delayDays: number;
  subject?: string;
  template?: string;
  notes?: string;
};

export type SequenceNodeType = 'email' | 'whatsapp' | 'sms' | 'wait' | 'branch' | 'end';

export type SequenceVariant = {
  id: string;
  label?: string;
  weight: number;
  subject?: string;
  body?: string;
};

export type BranchConditionType =
  | 'opened'
  | 'clicked'
  | 'replied'
  | 'no_reply'
  | 'engaged'
  | 'not_opened_in_days'
  | 'relationship_health_changed_to'
  | 'best_channel';

export type SequenceNode = {
  id: string;
  type: SequenceNodeType;
  position?: { x: number; y: number };
  data?: {
    subject?: string;
    body?: string;
    label?: string;
    delayDays?: number;
    delayHours?: number;
    condition?: BranchConditionType;
    waitForDays?: number;
    targetHealth?: 'HOT' | 'WARM' | 'COLD' | 'DORMANT' | 'AT_RISK';
    targetChannel?: 'email' | 'whatsapp' | 'sms' | 'call';
    variants?: SequenceVariant[];
    promotedVariantId?: string | null;
  };
};

export type VariantStepReport = {
  nodeId: string;
  nodeType: string;
  nodeLabel: string;
  totalEnrollments: number;
  promotedVariantId: string | null;
  winnerVariantId: string | null;
  winnerConfidence: number;
  variants: Array<{
    variantId: string;
    label: string;
    weight: number;
    sent: number;
    opened: number;
    clicked: number;
    replied: number;
    converted: number;
    openRate: number;
    clickRate: number;
    replyRate: number;
    conversionRate: number;
    isPromoted: boolean;
    isWinner: boolean;
    confidence: number;
  }>;
};

export async function fetchSequenceVariantReport(
  businessId: string,
  sequenceId: string,
): Promise<ApiResult<VariantStepReport[]>> {
  return apiGetSimple<VariantStepReport[]>(
    `/crm/businesses/${encodeURIComponent(businessId)}/sequences/${encodeURIComponent(sequenceId)}/variants/report`,
  );
}

export type AllVariantStepReport = VariantStepReport & {
  sequenceId: string;
  sequenceName: string;
  sequenceStatus: string;
  channel: string;
};

export async function fetchAllSequenceVariantReports(
  businessId: string,
): Promise<ApiResult<AllVariantStepReport[]>> {
  return apiGetSimple<AllVariantStepReport[]>(
    `/crm/businesses/${encodeURIComponent(businessId)}/sequences/variants/report`,
  );
}

export async function promoteSequenceVariant(
  businessId: string,
  sequenceId: string,
  nodeId: string,
  variantId: string,
): Promise<ApiResult<{ success: boolean; promotedVariantId: string; nodeId: string }>> {
  return apiPost<{ success: boolean; promotedVariantId: string; nodeId: string }>({
    path: `/crm/businesses/${encodeURIComponent(businessId)}/sequences/${encodeURIComponent(sequenceId)}/nodes/${encodeURIComponent(nodeId)}/promote-variant`,
    body: { variantId },
  });
}

export type SequenceEdge = {
  id: string;
  source: string;
  target: string;
  branch?: 'yes' | 'no' | 'default';
};

export type SequenceGraph = {
  nodes: SequenceNode[];
  edges: SequenceEdge[];
  startNodeId: string | null;
  version: number;
};

export type CrmSequence = {
  id: string;
  businessId: string;
  name: string;
  description: string | null;
  steps: CrmSequenceStep[];
  graph?: SequenceGraph;
  status: string;
  createdAt: string;
  updatedAt: string;
  enrollmentCount?: number;
};

export type CrmSequenceEnrollment = {
  id: string;
  contactId: string;
  contactName: string;
  contactEmail: string | null;
  contactStatus: string;
  currentStep: number;
  currentNodeId?: string | null;
  status: string;
  nextStepAt: string | null;
  startedAt: string;
  completedAt: string | null;
};

export type CrmSequenceDetail = CrmSequence & {
  enrollments: CrmSequenceEnrollment[];
};

export async function fetchSequences(businessId: string = selectedBusinessId()): Promise<ApiResult<CrmSequence[]>> {
  return apiGetSimple<CrmSequence[]>(`/crm/businesses/${encodeURIComponent(businessId)}/sequences`);
}

export async function createSequence(
  businessId: string = selectedBusinessId(),
  data: { name: string; description?: string; steps?: CrmSequenceStep[]; graph?: SequenceGraph; status?: string },
): Promise<ApiResult<CrmSequence>> {
  return apiPost<CrmSequence>({
    path: `/crm/businesses/${encodeURIComponent(businessId)}/sequences`,
    body: data,
  });
}

export async function fetchSequenceDetail(
  businessId: string,
  sequenceId: string,
): Promise<ApiResult<CrmSequenceDetail>> {
  return apiGetSimple<CrmSequenceDetail>(
    `/crm/businesses/${encodeURIComponent(businessId)}/sequences/${encodeURIComponent(sequenceId)}`,
  );
}

export async function updateSequence(
  businessId: string,
  sequenceId: string,
  data: { name?: string; description?: string; steps?: CrmSequenceStep[]; graph?: SequenceGraph; status?: string },
): Promise<ApiResult<CrmSequence>> {
  return apiPatch<CrmSequence>(
    `/crm/businesses/${encodeURIComponent(businessId)}/sequences/${encodeURIComponent(sequenceId)}`,
    data,
  );
}

export async function deleteSequence(
  businessId: string,
  sequenceId: string,
): Promise<ApiResult<{ success: boolean }>> {
  return apiDelete<{ success: boolean }>(
    `/crm/businesses/${encodeURIComponent(businessId)}/sequences/${encodeURIComponent(sequenceId)}`,
  );
}

export async function duplicateSequence(
  businessId: string,
  sequenceId: string,
): Promise<ApiResult<CrmSequence>> {
  return apiPost<CrmSequence>({
    path: `/crm/businesses/${encodeURIComponent(businessId)}/sequences/${encodeURIComponent(sequenceId)}/duplicate`,
    body: {},
  });
}

export async function enrollContactsInSequence(
  businessId: string,
  sequenceId: string,
  contactIds: string[],
): Promise<ApiResult<{ enrolled: number; skipped: number }>> {
  return apiPost<{ enrolled: number; skipped: number }>({
    path: `/crm/businesses/${encodeURIComponent(businessId)}/sequences/${encodeURIComponent(sequenceId)}/enroll`,
    body: { contactIds },
  });
}

export async function advanceSequenceEnrollment(
  businessId: string,
  sequenceId: string,
  enrollmentId: string,
): Promise<ApiResult<{ status: string; currentStep: number; nextStepAt?: string }>> {
  return apiPost<{ status: string; currentStep: number; nextStepAt?: string }>({
    path: `/crm/businesses/${encodeURIComponent(businessId)}/sequences/${encodeURIComponent(sequenceId)}/enrollments/${encodeURIComponent(enrollmentId)}/advance`,
    body: {},
  });
}

export async function unenrollFromSequence(
  businessId: string,
  sequenceId: string,
  enrollmentId: string,
): Promise<ApiResult<{ success: boolean }>> {
  return apiPost<{ success: boolean }>({
    path: `/crm/businesses/${encodeURIComponent(businessId)}/sequences/${encodeURIComponent(sequenceId)}/enrollments/${encodeURIComponent(enrollmentId)}/unenroll`,
    body: {},
  });
}

// ---------------------------------------------------------------------------
// Sequence analytics & lifecycle reporting (M4)
// ---------------------------------------------------------------------------
export type SequenceFunnelStep = { label: string; count: number; stage?: 'sent' | 'opened' | 'replied' | 'goal' };

export type SequenceStepAnalytics = {
  nodeId: string;
  nodeType: string;
  label: string;
  reached: number;
  advanced: number;
  failed: number;
  dropOff: number;
  dropOffRate: number;
  openRate: number | null;
  clickRate: number | null;
  replyRate: number | null;
  replyCount: number;
};

export type SequenceAttributedDeal = {
  dealId: string;
  contactId: string;
  value: number;
  currency: string | null;
  wonAt: string;
  enrolledAt: string;
  windowDays: number;
};

export type SequenceAnalytics = {
  sequenceId: string;
  name: string;
  status: string;
  attributionWindowDays: number;
  range: { from: string | null; to: string | null };
  enrollment: { total: number; active: number; completed: number; failed: number };
  funnel: SequenceFunnelStep[];
  steps: SequenceStepAnalytics[];
  attribution: {
    deals: number;
    contacts: number;
    value: number;
    currency: string | null;
    items: SequenceAttributedDeal[];
  };
};

export type SequenceKpi = {
  sequenceId: string;
  name: string;
  status: string;
  enrolled: number;
  active: number;
  completed: number;
  failed: number;
  replyRate: number;
  attributedDeals: number;
  attributedValue: number;
  currency: string | null;
};

export type LifecycleBucket = {
  key: string;
  totalDeals: number;
  totalValue: number;
  best: { sequenceId: string; sequenceName: string; deals: number; value: number } | null;
  breakdown: { sequenceId: string; sequenceName: string; deals: number; value: number }[];
};

export type LifecycleReport = {
  range: { from: string | null; to: string | null };
  totals: { deals: number; value: number; currency: string | null };
  byRelationshipType: LifecycleBucket[];
  bySource: LifecycleBucket[];
  byBestChannel: LifecycleBucket[];
};

function buildRangeQuery(from?: string, to?: string): string {
  const params = new URLSearchParams();
  if (from) params.set('from', from);
  if (to) params.set('to', to);
  const s = params.toString();
  return s ? `?${s}` : '';
}

export async function fetchSequenceAnalytics(
  businessId: string,
  sequenceId: string,
  range?: { from?: string; to?: string },
): Promise<ApiResult<SequenceAnalytics>> {
  return apiGetSimple<SequenceAnalytics>(
    `/crm/businesses/${encodeURIComponent(businessId)}/sequences/${encodeURIComponent(sequenceId)}/analytics${buildRangeQuery(range?.from, range?.to)}`,
  );
}

export async function fetchSequencesSummary(
  businessId: string,
  range?: { from?: string; to?: string },
): Promise<ApiResult<SequenceKpi[]>> {
  return apiGetSimple<SequenceKpi[]>(
    `/crm/businesses/${encodeURIComponent(businessId)}/sequences/analytics/summary${buildRangeQuery(range?.from, range?.to)}`,
  );
}

export async function fetchLifecycleReport(
  businessId: string,
  range?: { from?: string; to?: string },
): Promise<ApiResult<LifecycleReport>> {
  return apiGetSimple<LifecycleReport>(
    `/crm/businesses/${encodeURIComponent(businessId)}/sequences/analytics/lifecycle${buildRangeQuery(range?.from, range?.to)}`,
  );
}

export async function fetchAttributionSettings(
  businessId: string,
): Promise<ApiResult<{ attributionWindowDays: number }>> {
  return apiGetSimple<{ attributionWindowDays: number }>(
    `/crm/businesses/${encodeURIComponent(businessId)}/sequences/settings/attribution`,
  );
}

export async function updateAttributionSettings(
  businessId: string,
  body: { attributionWindowDays: number | null },
): Promise<ApiResult<{ attributionWindowDays: number }>> {
  return apiPatch<{ attributionWindowDays: number }>(
    `/crm/businesses/${encodeURIComponent(businessId)}/sequences/settings/attribution`,
    body,
  );
}
