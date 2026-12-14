import { apiGet, apiPatch, apiPost } from "@/lib/api";

export interface UserFeedback {
  id: string;
  userId: string | null;
  businessId: string | null;
  module: string | null;
  page: string | null;
  feedbackType: string;
  rating: number | null;
  message: string | null;
  status: string;
  createdAt: string;
}

export interface ActivationFunnel {
  days: number;
  businessId: string;
  milestones: {
    contactCreated: number;
    productCreated: number;
    invoiceCreated: number;
    quoteCreated: number;
    paymentReceived: number;
    storefrontPublished: number;
    keyCommandUsed: number;
    integrationConnected: number;
  };
}

export async function ingestProductEvent(
  businessId: string,
  event: {
    eventName: string;
    userId?: string;
    sessionId?: string;
    module?: string;
    entityType?: string;
    entityId?: string;
    properties?: Record<string, unknown>;
  },
) {
  return apiPost<{ id: string }>({
    path: `/analytics/businesses/${encodeURIComponent(businessId)}/events`,
    body: event,
  });
}

export async function createUserFeedback(
  businessId: string,
  feedback: {
    userId?: string;
    module?: string;
    page?: string;
    feedbackType: string;
    rating?: number;
    message?: string;
    context?: Record<string, unknown>;
  },
) {
  return apiPost<UserFeedback>({
    path: `/analytics/businesses/${encodeURIComponent(businessId)}/feedback`,
    body: feedback,
  });
}

export async function fetchUserFeedback(
  businessId: string,
  filters?: {
    module?: string;
    feedbackType?: string;
    status?: string;
    limit?: number;
    offset?: number;
  },
) {
  const params = new URLSearchParams();
  if (filters?.module) params.append("module", filters.module);
  if (filters?.feedbackType) params.append("feedbackType", filters.feedbackType);
  if (filters?.status) params.append("status", filters.status);
  if (filters?.limit) params.append("limit", String(filters.limit));
  if (filters?.offset) params.append("offset", String(filters.offset));
  const qs = params.toString() ? `?${params.toString()}` : "";
  return apiGet<{ items: UserFeedback[]; total: number }>(
    `/analytics/businesses/${encodeURIComponent(businessId)}/feedback${qs}`,
  );
}

export async function createAiQualitySignal(
  businessId: string,
  signal: {
    userId?: string;
    commandId?: string;
    module?: string;
    signalType: string;
    rating?: number;
    comment?: string;
    context?: Record<string, unknown>;
  },
) {
  return apiPost<{ id: string }>({
    path: `/analytics/businesses/${encodeURIComponent(businessId)}/ai-quality`,
    body: signal,
  });
}

export async function fetchActivationFunnel(businessId: string, days?: number) {
  const qs = days ? `?days=${days}` : "";
  return apiGet<ActivationFunnel>(
    `/analytics/businesses/${encodeURIComponent(businessId)}/activation-funnel${qs}`,
  );
}

export type FrictionCategory = "bug" | "ux_friction" | "ai_wrong" | "perf" | "missing_workflow";
export type FrictionSeverity = "low" | "medium" | "high" | "critical";
export type FrictionStatus =
  | "NEW"
  | "TRIAGED"
  | "PLANNED"
  | "SHIPPED"
  | "VERIFIED_RESOLVED"
  | "REOPENED";

export interface FrictionCluster {
  fingerprint: string;
  latestFeedbackId: string | null;
  category: FrictionCategory;
  severity: FrictionSeverity;
  route: string;
  module: string;
  summary: string;
  frequency: number;
  priorityScore: number;
  status: FrictionStatus;
  recurredAfterFix: boolean;
  firstSeenAt: string;
  lastSeenAt: string;
  sampleCorrelationId?: string;
  serverTrace?: {
    correlationId: string;
    method: string;
    route: string;
    statusCode: number;
    durationMs: number;
    slow: boolean;
    failed: boolean;
    errorMessage?: string;
    timestamp: string;
  } | null;
  candidateEvalFixture?: {
    id: string;
    capturedAt: string;
    route: string;
    query: string;
    actualResponse: string;
    expectedCorrection: string;
  } | null;
  sources: string[];
}

export interface CompoundingNorthStarMetrics {
  windowDays: number;
  frictionEventsPerActiveHour: number;
  zeroEditAcceptanceRate: number;
  correctionRatePer10Turns: number;
  repeatFailureRate: number;
  totals: {
    frictionEvents: number;
    activeSessionHours: number;
    aiPositiveNoEdit: number;
    aiEdits: number;
    aiCorrections: number;
    aiTotalTurns: number;
    shippedOrResolved: number;
    recurredAfterFix: number;
  };
}

export interface FrictionLedgerData {
  businessId: string;
  generatedAt: string;
  windowDays: number;
  metrics: CompoundingNorthStarMetrics;
  clusters: FrictionCluster[];
}

export interface CompoundingProposal {
  id: string;
  kind: "learned_preference" | "workflow_automation";
  businessId: string;
  title: string;
  description: string;
  proposedRule: string;
  evidenceCount: number;
  confidence: number;
  sourceSignalIds: string[];
  module: string;
  steps?: string[];
  detectedAt: string;
}

export interface CrossTenantPriorsReport {
  kThreshold: number;
  windowDays: number;
  generatedAt: string;
  suppressedBuckets: number;
  priors: Array<{
    module: string;
    eventName: string;
    distinctBusinessCount: number;
    totalEventCount: number;
    kind: "friction_hotspot" | "adoption_prior";
  }>;
}

export async function ingestProductEventsBatch(
  businessId: string,
  events: Array<{
    eventName: string;
    userId?: string;
    sessionId?: string;
    module?: string;
    entityType?: string;
    entityId?: string;
    properties?: Record<string, unknown>;
  }>,
) {
  return apiPost<{ count: number }>({
    path: `/analytics/businesses/${encodeURIComponent(businessId)}/events/batch`,
    body: { events },
  });
}

export async function captureFrictionPacket(
  businessId: string,
  payload: {
    category: FrictionCategory;
    severity?: FrictionSeverity;
    note: string;
    route?: string;
    module?: string;
    gitSha?: string;
    correlationId?: string;
    errorSignature?: string;
    breadcrumbs?: Array<{
      kind: "route" | "api" | "click" | "error" | "ai" | "friction";
      timestamp: string;
      label: string;
      route?: string;
      status?: number;
      durationMs?: number;
      correlationId?: string;
      meta?: Record<string, unknown>;
    }>;
    aiContext?: {
      sessionId?: string;
      messageId?: string;
      query?: string;
      actualResponse?: string;
      variantKey?: string;
    };
    viewport?: { width: number; height: number };
    source?: "founder_hud" | "auto_detector" | "user_feedback";
  },
) {
  return apiPost<{
    id: string;
    fingerprint: string;
    category: FrictionCategory;
    severity: FrictionSeverity;
    route: string;
  }>({
    path: `/analytics/businesses/${encodeURIComponent(businessId)}/friction-packets`,
    body: payload,
  });
}

export async function fetchFrictionLedger(
  businessId: string,
  options?: { windowDays?: number; limit?: number; includeResolved?: boolean },
) {
  const params = new URLSearchParams();
  if (options?.windowDays) params.set("windowDays", String(options.windowDays));
  if (options?.limit) params.set("limit", String(options.limit));
  if (options?.includeResolved) params.set("includeResolved", "true");
  const qs = params.toString() ? `?${params.toString()}` : "";
  return apiGet<FrictionLedgerData>(
    `/analytics/businesses/${encodeURIComponent(businessId)}/friction-ledger${qs}`,
  );
}

export async function updateFrictionStatus(
  businessId: string,
  feedbackId: string,
  body: { status: FrictionStatus; resolvedCommitSha?: string; notes?: string },
) {
  return apiPatch<{ id: string; status: string }>(
    `/analytics/businesses/${encodeURIComponent(businessId)}/friction-ledger/${encodeURIComponent(feedbackId)}/status`,
    body,
  );
}

export async function fetchCompoundingProposals(businessId: string, windowDays = 30) {
  return apiGet<CompoundingProposal[]>(
    `/analytics/businesses/${encodeURIComponent(businessId)}/compounding/proposals?windowDays=${windowDays}`,
  );
}

export async function approveCompoundingProposal(
  businessId: string,
  proposalId: string,
  body?: { userId?: string; editedRule?: string },
) {
  return apiPost<{ status: string; valueKey: string }>({
    path: `/analytics/businesses/${encodeURIComponent(businessId)}/compounding/proposals/${encodeURIComponent(proposalId)}/approve`,
    body: body ?? {},
  });
}

export async function dismissCompoundingProposal(
  businessId: string,
  proposalId: string,
  body?: { userId?: string },
) {
  return apiPost<{ status: string; valueKey: string }>({
    path: `/analytics/businesses/${encodeURIComponent(businessId)}/compounding/proposals/${encodeURIComponent(proposalId)}/dismiss`,
    body: body ?? {},
  });
}

export async function fetchCrossTenantPriors(businessId: string, windowDays = 30) {
  return apiGet<CrossTenantPriorsReport>(
    `/analytics/businesses/${encodeURIComponent(businessId)}/compounding/priors?windowDays=${windowDays}`,
  );
}

export async function triggerShadowReplaySweep(businessId: string) {
  return apiPost<{ triggered: boolean; businessId: string; requestedAt: string }>({
    path: `/analytics/businesses/${encodeURIComponent(businessId)}/compounding/shadow-replay`,
    body: {},
  });
}
