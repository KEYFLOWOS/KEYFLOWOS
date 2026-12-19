import { z } from "zod";
import { API_BASE } from "../api";
import { namesNoBusiness } from "../api/_defaults";
import { apiGetSimple, apiPostSimple, apiDelete, selectedBusinessId, apiGet, apiPost, apiPatch } from "./transport";

// ========== PAYMENTS OPERATIONS ==========
export type PaymentsGatewayId = "stripe" | "paypal" | "wipay";

export type PaymentsGatewayStatus = {
  id: PaymentsGatewayId;
  name: string;
  connected: boolean;
  supports: { transactions: boolean; paymentLinks: boolean; refunds: boolean };
};

export type PaymentsTransaction = {
  id: string;
  provider: PaymentsGatewayId;
  type: "charge" | "refund";
  status: string;
  amount: number;
  amountTtd: number | null;
  currency: string;
  customerName: string | null;
  customerEmail: string | null;
  description: string | null;
  invoiceId: string | null;
  externalUrl: string | null;
  createdAt: string;
};

export type PaymentsLink = {
  id: string;
  url: string;
  provider: PaymentsGatewayId;
  amount: number;
  currency: string;
  description: string;
  active: boolean;
  createdAt: string;
};

export type PaymentsRefund = {
  id: string;
  chargeId: string;
  amount: number;
  currency: string;
  status: string;
  provider: PaymentsGatewayId;
  createdAt: string;
};

export async function fetchPaymentsGateways(businessId: string) {
  return apiGetSimple<PaymentsGatewayStatus[]>(`/payments/businesses/${encodeURIComponent(businessId)}/gateways`);
}

export async function fetchPaymentsTransactions(businessId: string, opts: { limit?: number; q?: string } = {}) {
  const params = new URLSearchParams();
  if (opts.limit) params.set("limit", String(opts.limit));
  if (opts.q) params.set("q", opts.q);
  const qs = params.toString();
  return apiGetSimple<PaymentsTransaction[]>(
    `/payments/businesses/${encodeURIComponent(businessId)}/transactions${qs ? `?${qs}` : ""}`,
  );
}

export async function fetchPaymentsLinks(businessId: string) {
  return apiGetSimple<PaymentsLink[]>(`/payments/businesses/${encodeURIComponent(businessId)}/links`);
}

export async function createPaymentsLink(
  businessId: string,
  body: { gateway: PaymentsGatewayId; amount: number; currency: string; description: string; customerEmail?: string },
) {
  return apiPostSimple<PaymentsLink>(`/payments/businesses/${encodeURIComponent(businessId)}/links`, body);
}

export async function revokePaymentsLink(businessId: string, gateway: PaymentsGatewayId, linkId: string) {
  return apiDelete<{ ok: true }>(
    `/payments/businesses/${encodeURIComponent(businessId)}/links/${gateway}/${encodeURIComponent(linkId)}`,
  );
}

export async function refundPaymentsCharge(
  businessId: string,
  body: { gateway: PaymentsGatewayId; chargeId: string; amount?: number; reason?: string },
) {
  return apiPostSimple<PaymentsRefund>(`/payments/businesses/${encodeURIComponent(businessId)}/refunds`, body);
}

export async function fetchTransactionLink(businessId: string, transactionId: string) {
  return apiGetSimple<{ invoiceId: string | null; provider: string | null; externalUrl: string | null }>(
    `/payments/businesses/${encodeURIComponent(businessId)}/transactions/${encodeURIComponent(transactionId)}/link`,
  );
}

// ============================================================================
// M2: Unified Communication Inbox
// ============================================================================

const conversationEntrySchema = z.object({
  id: z.string(),
  source: z.enum(["event", "whatsapp", "note"]),
  channel: z.enum(["whatsapp", "email", "sms", "call", "meeting", "note"]),
  direction: z.enum(["in", "out", "internal"]),
  body: z.string(),
  timestamp: z.string(),
  status: z.string().nullable().optional(),
  actorId: z.string().nullable().optional(),
  actorType: z.string().nullable().optional(),
  meta: z.record(z.string(), z.unknown()).optional(),
  sentiment: z.string().nullable().optional(),
  intent: z.string().nullable().optional(),
});

export type ConversationEntry = z.infer<typeof conversationEntrySchema>;

const conversationListSchema = z.object({
  entries: z.array(conversationEntrySchema),
  nextCursor: z.string().nullable(),
  hasMore: z.boolean(),
});

export type ConversationList = z.infer<typeof conversationListSchema>;

export async function fetchContactConversations(
  contactId: string,
  opts?: {
    businessId?: string;
    cursor?: string | null;
    limit?: number;
    channel?: "whatsapp" | "email" | "sms" | "call" | "meeting" | "note" | null;
    direction?: "in" | "out" | "internal" | null;
    since?: string | null;
    until?: string | null;
    signal?: AbortSignal;
  },
) {
  const businessId = opts?.businessId ?? selectedBusinessId();
  const params = new URLSearchParams();
  if (opts?.cursor) params.set("cursor", opts.cursor);
  if (opts?.limit) params.set("limit", String(opts.limit));
  if (opts?.channel) params.set("channel", opts.channel);
  if (opts?.direction) params.set("direction", opts.direction);
  if (opts?.since) params.set("since", opts.since);
  if (opts?.until) params.set("until", opts.until);
  return apiGet(
    `/crm/businesses/${encodeURIComponent(businessId)}/contacts/${encodeURIComponent(contactId)}/conversations${params.toString() ? `?${params.toString()}` : ""}`,
    conversationListSchema,
    { entries: [], nextCursor: null, hasMore: false },
    { signal: opts?.signal },
  );
}

export async function markContactConversationsRead(contactId: string, businessId: string = selectedBusinessId()) {
  return apiPost<{ ok: boolean; lastReadAt: string }>({
    path: `/crm/businesses/${encodeURIComponent(businessId)}/contacts/${encodeURIComponent(contactId)}/conversations/read`,
    body: {},
  });
}

// ---------------------------------------------------------------------------
// M6: Data quality engine
// ---------------------------------------------------------------------------
export type DataQualityKind =
  | "invalid_email"
  | "invalid_phone"
  | "missing_required"
  | "stale_data"
  | "suspected_duplicate";

export type DataQualityIssue = {
  id: string;
  contactId: string;
  kind: DataQualityKind;
  severity: "low" | "medium" | "high";
  field: string | null;
  message: string;
  recommendedFix: Record<string, unknown> | null;
  status: "open" | "resolved" | "dismissed";
  createdAt: string;
  contact?: {
    id: string;
    firstName?: string | null;
    lastName?: string | null;
    displayName?: string | null;
    email?: string | null;
    phone?: string | null;
    companyName?: string | null;
    dataQualityScore?: number | null;
    relationshipType?: string | null;
  };
};

export type DataQualityStats = {
  totalContacts: number;
  averageScore: number;
  issueCounts: Record<DataQualityKind, number>;
  lastRunAt: string | null;
  staleDays: number;
};

export type DataQualityListResponse = {
  items: DataQualityIssue[];
  total: number;
  limit: number;
  offset: number;
  byKind: Record<string, number>;
};

export async function fetchDataQualityStats(businessId: string = selectedBusinessId()) {
  return apiGetSimple<DataQualityStats>(`/crm/businesses/${encodeURIComponent(businessId)}/data-quality/stats`);
}

export async function fetchDataQualityIssues(
  businessId: string = selectedBusinessId(),
  opts?: {
    kinds?: DataQualityKind[];
    severities?: Array<"low" | "medium" | "high">;
    status?: "open" | "resolved" | "dismissed";
    search?: string;
    limit?: number;
    offset?: number;
  },
) {
  const params = new URLSearchParams();
  if (opts?.kinds?.length) params.set("kinds", opts.kinds.join(","));
  if (opts?.severities?.length) params.set("severities", opts.severities.join(","));
  if (opts?.status) params.set("status", opts.status);
  if (opts?.search) params.set("search", opts.search);
  if (opts?.limit !== undefined) params.set("limit", String(opts.limit));
  if (opts?.offset !== undefined) params.set("offset", String(opts.offset));
  const qs = params.toString();
  return apiGetSimple<DataQualityListResponse>(
    `/crm/businesses/${encodeURIComponent(businessId)}/data-quality/issues${qs ? `?${qs}` : ""}`,
  );
}

export async function fetchDataQualityWizard(businessId: string = selectedBusinessId(), limit = 25) {
  return apiGetSimple<{ items: DataQualityIssue[] }>(
    `/crm/businesses/${encodeURIComponent(businessId)}/data-quality/wizard?limit=${encodeURIComponent(String(limit))}`,
  );
}

export async function fetchContactDataQuality(businessId: string, contactId: string) {
  return apiGetSimple<{ items: DataQualityIssue[] }>(
    `/crm/businesses/${encodeURIComponent(businessId)}/contacts/${encodeURIComponent(contactId)}/data-quality`,
  );
}

export async function runDataQualityScan(businessId: string = selectedBusinessId()) {
  return apiPost<{
    businessId: string;
    scanned: number;
    issuesUpserted: number;
    issuesResolved: number;
    averageScore: number;
    durationMs: number;
  }>({
    path: `/crm/businesses/${encodeURIComponent(businessId)}/data-quality/scan`,
    body: {},
  });
}

export async function fetchUnreadCounts(businessId: string = selectedBusinessId(), opts?: { signal?: AbortSignal }) {
  return apiGet(
    `/crm/businesses/${encodeURIComponent(businessId)}/contacts/unread-counts`,
    z.object({ counts: z.record(z.string(), z.number()) }),
    { counts: {} },
    { signal: opts?.signal },
  );
}

export async function sendContactReply(
  contactId: string,
  input: { channel: "whatsapp" | "email" | "sms" | "call" | "meeting" | "note"; body: string },
  businessId: string = selectedBusinessId(),
) {
  return apiPost<{ ok: boolean; channel: string; fallback?: string; error?: string }>({
    path: `/crm/businesses/${encodeURIComponent(businessId)}/contacts/${encodeURIComponent(contactId)}/conversations/reply`,
    body: input,
  });
}

// ----- Conversation AI -----

const threadSummarySchema = z.object({
  summary: z.string(),
  sentiment: z.string(),
  lastIntent: z.string(),
  openQuestions: z.array(z.string()),
  actionItems: z.array(z.string()),
});

export type ThreadSummary = z.infer<typeof threadSummarySchema>;

const conversationSummaryResponseSchema = z.object({
  summary: threadSummarySchema.nullable(),
  cached: z.boolean(),
});

export async function fetchConversationSummary(
  contactId: string,
  opts?: { businessId?: string; refresh?: boolean; signal?: AbortSignal },
) {
  const businessId = opts?.businessId ?? selectedBusinessId();
  const qs = opts?.refresh ? "?refresh=1" : "";
  return apiGet(
    `/crm/businesses/${encodeURIComponent(businessId)}/contacts/${encodeURIComponent(contactId)}/conversations/summary${qs}`,
    conversationSummaryResponseSchema,
    { summary: null, cached: false },
    { signal: opts?.signal },
  );
}

export async function regenerateConversationSummary(
  contactId: string,
  businessId: string = selectedBusinessId(),
) {
  return apiPost<{ summary: ThreadSummary | null; cached: boolean }>({
    path: `/crm/businesses/${encodeURIComponent(businessId)}/contacts/${encodeURIComponent(contactId)}/conversations/summary/regenerate`,
    body: {},
  });
}

export interface SuggestedReply {
  channel: string;
  body: string;
  tone: string;
  rationale: string;
}

export async function fetchSuggestedReplies(
  contactId: string,
  input: { count?: number; preferredChannel?: string; tone?: string },
  businessId: string = selectedBusinessId(),
) {
  return apiPost<{ replies: SuggestedReply[] }>({
    path: `/crm/businesses/${encodeURIComponent(businessId)}/contacts/${encodeURIComponent(contactId)}/conversations/suggest-replies`,
    body: input,
  });
}

const conversationInsightsSchema = z.object({
  rollup: z.object({
    dominantSentiment: z.string().nullable(),
    lastIntent: z.string().nullable(),
    lastSummary: z.string().nullable(),
    lastAnalyzedAt: z.string().nullable(),
  }),
  perMessage: z.record(z.string(), z.object({
    sentiment: z.string().nullable(),
    intent: z.string().nullable(),
    urgency: z.string().nullable().optional(),
  })),
});

export type ConversationInsights = z.infer<typeof conversationInsightsSchema>;

export async function fetchConversationInsights(
  contactId: string,
  opts?: { businessId?: string; messageRefs?: string[]; signal?: AbortSignal },
) {
  const businessId = opts?.businessId ?? selectedBusinessId();
  const qs = opts?.messageRefs && opts.messageRefs.length > 0
    ? `?messageRefs=${encodeURIComponent(opts.messageRefs.join(","))}`
    : "";
  return apiGet(
    `/crm/businesses/${encodeURIComponent(businessId)}/contacts/${encodeURIComponent(contactId)}/conversations/insights${qs}`,
    conversationInsightsSchema,
    { rollup: { dominantSentiment: null, lastIntent: null, lastSummary: null, lastAnalyzedAt: null }, perMessage: {} },
    { signal: opts?.signal },
  );
}

/**
 * Subscribe to live conversation events via SSE.
 * Returns a cleanup function. Falls back silently if EventSource is unavailable.
 */
export function subscribeContactConversationStream(
  contactId: string,
  onEvent: (payload: { type: string; contactId: string; eventId?: string }) => void,
  businessId: string = selectedBusinessId(),
): () => void {
  if (typeof window === "undefined" || typeof EventSource === "undefined") return () => {};
  const token = window.localStorage?.getItem("kf_token");
  // EventSource doesn't support Authorization headers; pass token via query string.
  const url =
    `${API_BASE}/crm/businesses/${encodeURIComponent(businessId)}/contacts/${encodeURIComponent(contactId)}/conversations/stream` +
    (token ? `?access_token=${encodeURIComponent(token)}` : "");
  if (namesNoBusiness(url)) return () => {};
  let es: EventSource | null = null;
  try {
    es = new EventSource(url, { withCredentials: false });
    es.onmessage = (msg: MessageEvent) => {
      try {
        const payload = JSON.parse(msg.data);
        onEvent(payload);
      } catch (__nfErr) { console.warn(`[client] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));
        // ignore parse errors
      }
    };
    es.onerror = () => {
      // Browser will auto-reconnect; nothing to do.
    };
  } catch (__nfErr) { console.warn(`[client] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));
    return () => {};
  }
  return () => {
    try { es?.close(); } catch (__nfErr) { console.warn(`[client] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));}
  };
}

// =============================================================================
// Relationship graph (M5)
// =============================================================================
const networkContactSchema = z.object({
  id: z.string(),
  firstName: z.string().nullable().optional(),
  lastName: z.string().nullable().optional(),
  email: z.string().nullable().optional(),
  companyName: z.string().nullable().optional(),
  jobTitle: z.string().nullable().optional(),
  status: z.string().nullable().optional(),
  relationshipType: z.string().nullable().optional(),
  relationshipHealth: z.string().nullable().optional(),
  priority: z.string().nullable().optional(),
});

export type NetworkContact = z.infer<typeof networkContactSchema>;

const relationshipEdgeSchema = z.object({
  id: z.string(),
  fromContactId: z.string(),
  toContactId: z.string(),
  type: z.string(),
  since: z.string().nullable().optional(),
  note: z.string().nullable().optional(),
});

export type RelationshipEdge = z.infer<typeof relationshipEdgeSchema>;

const contactRelationshipsSchema = z.object({
  outgoing: z.array(
    relationshipEdgeSchema.extend({
      toContact: networkContactSchema.extend({ businessId: z.string().optional() }).passthrough(),
    }),
  ),
  incoming: z.array(
    relationshipEdgeSchema.extend({
      fromContact: networkContactSchema.extend({ businessId: z.string().optional() }).passthrough(),
    }),
  ),
});

export type ContactRelationships = z.infer<typeof contactRelationshipsSchema>;

const networkGraphSchema = z.object({
  rootId: z.string().optional(),
  nodes: z.array(networkContactSchema),
  edges: z.array(relationshipEdgeSchema),
});

export type NetworkGraph = z.infer<typeof networkGraphSchema>;

export async function fetchContactRelationships(
  contactId: string,
  businessId: string = selectedBusinessId(),
) {
  return apiGet(
    `/crm/businesses/${encodeURIComponent(businessId)}/contacts/${encodeURIComponent(contactId)}/relationships`,
    contactRelationshipsSchema,
    { outgoing: [], incoming: [] },
  );
}

export async function fetchContactNetwork(
  contactId: string,
  businessId: string = selectedBusinessId(),
  depth: number = 2,
) {
  return apiGet(
    `/crm/businesses/${encodeURIComponent(businessId)}/contacts/${encodeURIComponent(contactId)}/network?depth=${depth}`,
    networkGraphSchema,
    { rootId: contactId, nodes: [], edges: [] },
  );
}

export async function fetchNetworkGraph(
  businessId: string = selectedBusinessId(),
  filter?: { type?: string; relationshipHealth?: string; minDealValue?: number; search?: string },
) {
  const params = new URLSearchParams();
  if (filter?.type) params.set("type", filter.type);
  if (filter?.relationshipHealth) params.set("relationshipHealth", filter.relationshipHealth);
  if (typeof filter?.minDealValue === "number") params.set("minDealValue", String(filter.minDealValue));
  if (filter?.search) params.set("search", filter.search);
  const qs = params.toString();
  return apiGet(
    `/crm/businesses/${encodeURIComponent(businessId)}/network${qs ? "?" + qs : ""}`,
    networkGraphSchema,
    { nodes: [], edges: [] },
  );
}

export async function createContactRelationship(input: {
  contactId: string;
  toContactId: string;
  type: string;
  since?: string | null;
  note?: string | null;
  businessId?: string;
}) {
  const businessId = input.businessId ?? selectedBusinessId();
  return apiPost<RelationshipEdge>({
    path: `/crm/businesses/${encodeURIComponent(businessId)}/contacts/${encodeURIComponent(input.contactId)}/relationships`,
    body: {
      toContactId: input.toContactId,
      type: input.type,
      since: input.since ?? null,
      note: input.note ?? null,
    },
  });
}

export async function deleteContactRelationship(
  relationshipId: string,
  businessId: string = selectedBusinessId(),
) {
  return apiDelete<{ ok: true }>(
    `/crm/businesses/${encodeURIComponent(businessId)}/relationships/${encodeURIComponent(relationshipId)}`,
  );
}

export async function referContact(input: {
  contactId: string;
  target: { contactId?: string; firstName?: string; lastName?: string; email?: string; phone?: string };
  note?: string | null;
  businessId?: string;
}) {
  const businessId = input.businessId ?? selectedBusinessId();
  return apiPost<{ relationship: RelationshipEdge; targetContactId: string }>({
    path: `/crm/businesses/${encodeURIComponent(businessId)}/contacts/${encodeURIComponent(input.contactId)}/refer`,
    body: {
      contactId: input.target.contactId,
      firstName: input.target.firstName,
      lastName: input.target.lastName,
      email: input.target.email,
      phone: input.target.phone,
      note: input.note ?? null,
    },
  });
}

export async function applyDataQualityFix(
  businessId: string,
  issueId: string,
  override?: Record<string, unknown>,
) {
  return apiPost<{ issueId: string; status: string; applied: boolean }>({
    path: `/crm/businesses/${encodeURIComponent(businessId)}/data-quality/issues/${encodeURIComponent(issueId)}/apply`,
    body: { override },
  });
}

export async function dismissDataQualityIssue(businessId: string, issueId: string) {
  return apiPost<{ issueId: string; status: string }>({
    path: `/crm/businesses/${encodeURIComponent(businessId)}/data-quality/issues/${encodeURIComponent(issueId)}/dismiss`,
    body: {},
  });
}

export async function bulkApplyDataQualityFix(businessId: string, issueIds: string[]) {
  return apiPost<{ applied: number; failed: number; results: Array<{ issueId: string; ok: boolean; error?: string }> }>({
    path: `/crm/businesses/${encodeURIComponent(businessId)}/data-quality/bulk-apply`,
    body: { issueIds },
  });
}

export async function updateDataQualitySettings(businessId: string, body: { staleDays?: number }) {
  return apiPatch<{ dataQualityStaleDays: number; dataQualityLastRunAt: string | null }>(
    `/crm/businesses/${encodeURIComponent(businessId)}/data-quality/settings`,
    body,
  );
}
