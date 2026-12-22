import { apiGet, apiPatch, apiPost } from "@/lib/api";
import type { GenomeIntegrityResult, GenomeIntegritySummary, ThreePillarStatus, GenomeRecommendationStatus, GenomeRecommendationData, GenomeExperimentData, RecommendationOutcome } from "./core-types";

export async function getGenome(businessId: string) {
  return apiGet<GenomeIntegrityResult>(`/blueprint/businesses/${businessId}/genome`);
}

export async function getGenomeIntegrity(businessId: string) {
  return apiGet<GenomeIntegritySummary>(`/blueprint/businesses/${businessId}/genome/integrity`);
}

export async function getThreePillarStatus(businessId: string) {
  return apiGet<ThreePillarStatus>(`/blueprint/businesses/${businessId}/genome/three-pillar-status`);
}

export async function getGenomeRecommendations(
  businessId: string,
  filters: { status?: string; domain?: string; minExpectedGainScore?: number; limit?: number } = {},
) {
  const params = new URLSearchParams();
  if (filters.status) params.set('status', filters.status);
  if (filters.domain) params.set('domain', filters.domain);
  if (filters.minExpectedGainScore !== undefined)
    params.set('minExpectedGainScore', String(filters.minExpectedGainScore));
  if (filters.limit !== undefined) params.set('limit', String(filters.limit));
  const query = params.toString();
  return apiGet<GenomeRecommendationData[]>(
    `/business-genome/businesses/${businessId}/key-genome/recommendations${query ? `?${query}` : ''}`,
  );
}

export async function generateGenomeRecommendations(businessId: string) {
  return apiPost<GenomeRecommendationData[]>({
    path: `/business-genome/businesses/${businessId}/key-genome/recommendations/generate`,
    body: {},
  });
}

export async function acceptGenomeRecommendation(businessId: string, recommendationId: string) {
  return apiPost<GenomeRecommendationData>({
    path: `/business-genome/businesses/${businessId}/key-genome/recommendations/${recommendationId}/accept`,
    body: {},
  });
}

export async function dismissGenomeRecommendation(
  businessId: string,
  recommendationId: string,
  reason?: string,
) {
  return apiPost<GenomeRecommendationData>({
    path: `/business-genome/businesses/${businessId}/key-genome/recommendations/${recommendationId}/dismiss`,
    body: reason ? { reason } : {},
  });
}

export async function applyGenomeRecommendation(businessId: string, recommendationId: string) {
  return apiPost<GenomeRecommendationData>({
    path: `/business-genome/businesses/${businessId}/key-genome/recommendations/${recommendationId}/apply`,
    body: {},
  });
}

export async function trackGenomeRecommendationOutcome(
  businessId: string,
  recommendationId: string,
  outcome: RecommendationOutcome,
) {
  return apiPost<GenomeRecommendationData>({
    path: `/business-genome/businesses/${businessId}/key-genome/recommendations/${recommendationId}/track-outcome`,
    body: outcome,
  });
}

export async function ignoreGenomeRecommendation(
  businessId: string,
  recommendationId: string,
  reason?: string,
) {
  return apiPost<GenomeRecommendationData>({
    path: `/business-genome/businesses/${businessId}/key-genome/recommendations/${recommendationId}/ignore`,
    body: reason ? { reason } : {},
  });
}

export async function escalateGenomeRecommendation(businessId: string, recommendationId: string) {
  return apiPost<GenomeRecommendationData>({
    path: `/business-genome/businesses/${businessId}/key-genome/recommendations/${recommendationId}/escalate`,
    body: {},
  });
}

export interface GenomeRecommendationOutcome {
  id: string;
  businessId: string;
  recommendationId: string;
  domain: string;
  actionType: string;
  decision: GenomeRecommendationStatus;
  decidedBy?: string | null;
  decidedAt: string;
  dismissalReason?: string | null;
  preHealthScore?: number | null;
  preReadinessScore?: number | null;
  preConfidence?: number | null;
  preRiskLevel?: string | null;
  postHealthScore?: number | null;
  postReadinessScore?: number | null;
  postConfidence?: number | null;
  postRiskLevel?: string | null;
  observedAt?: string | null;
  impactScore?: number | null;
  impactEvidence: string[];
  linkedActionType?: string | null;
  linkedActionId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface GenomeRecommendationOutcomeSummary {
  businessId: string;
  total: number;
  accepted: number;
  dismissed: number;
  applied: number;
  ignored: number;
  escalated: number;
  awaitingObservation: number;
  winRate: number;
  executionRate: number;
}

export interface GenomeRecommendationLearningSummary {
  businessId: string;
  totalObserved: number;
  averageImpactScore: number;
  topPositiveDomains: Array<{ domain: string; count: number; averageImpact: number }>;
  topNegativeDomains: Array<{ domain: string; count: number; averageImpact: number }>;
  recentOutcomes: GenomeRecommendationOutcome[];
}

export interface GenomeRecommendationExecutionStatus {
  recommendationId: string;
  linkedActionType?: string | null;
  linkedActionId?: string | null;
  status: string;
  executedAt?: string | null;
  executedBy?: string | null;
  executionResult?: string | null;
  failureReason?: string | null;
  checkedAt: string;
}

export interface GenomeOutcomeLearningWindow {
  id: string;
  businessId: string;
  domain: string;
  windowDays: number;
  updatedAt: string;
}

export async function getGenomeRecommendationOutcome(
  businessId: string,
  recommendationId: string,
) {
  return apiGet<GenomeRecommendationOutcome | null>(
    `/business-genome/businesses/${businessId}/key-genome/recommendations/${recommendationId}/outcome`,
  );
}

export async function listGenomeRecommendationOutcomes(
  businessId: string,
  filters: {
    domain?: string;
    decision?: GenomeRecommendationStatus;
    limit?: number;
    offset?: number;
  } = {},
) {
  const params = new URLSearchParams();
  if (filters.domain) params.set('domain', filters.domain);
  if (filters.decision) params.set('decision', filters.decision);
  if (filters.limit !== undefined) params.set('limit', String(filters.limit));
  if (filters.offset !== undefined) params.set('offset', String(filters.offset));
  const query = params.toString();
  return apiGet<GenomeRecommendationOutcome[]>(
    `/business-genome/businesses/${businessId}/key-genome/outcomes${query ? `?${query}` : ''}`,
  );
}

export async function getGenomeRecommendationOutcomesSummary(businessId: string) {
  return apiGet<GenomeRecommendationOutcomeSummary>(
    `/business-genome/businesses/${businessId}/key-genome/outcomes/summary`,
  );
}

export async function getGenomeRecommendationLearningSummary(businessId: string) {
  return apiGet<GenomeRecommendationLearningSummary>(
    `/business-genome/businesses/${businessId}/key-genome/outcomes/learning-summary`,
  );
}

export async function getGenomeOutcomeLearningWindow(businessId: string, domain: string) {
  return apiGet<GenomeOutcomeLearningWindow>(
    `/business-genome/businesses/${businessId}/key-genome/outcome-windows/${domain}`,
  );
}

export async function setGenomeOutcomeLearningWindow(
  businessId: string,
  domain: string,
  windowDays: number,
) {
  return apiPatch<GenomeOutcomeLearningWindow>(
    `/business-genome/businesses/${businessId}/key-genome/outcome-windows/${domain}`,
    { windowDays },
  );
}

export async function closeGenomeRecommendationObservation(
  businessId: string,
  outcomeId: string,
) {
  return apiPost<GenomeRecommendationOutcome>({
    path: `/business-genome/businesses/${businessId}/key-genome/outcomes/${outcomeId}/close-observation`,
    body: {},
  });
}

export async function getGenomeExperiments(
  businessId: string,
  filters: { status?: string; limit?: number } = {},
) {
  const params = new URLSearchParams();
  if (filters.status) params.set('status', filters.status);
  if (filters.limit !== undefined) params.set('limit', String(filters.limit));
  const query = params.toString();
  return apiGet<GenomeExperimentData[]>(
    `/business-genome/businesses/${businessId}/key-genome/experiments${query ? `?${query}` : ''}`,
  );
}

export async function createGenomeExperiment(
  businessId: string,
  input: Omit<GenomeExperimentData, 'id' | 'businessId' | 'status' | 'createdAt' | 'startedAt' | 'endedAt'>,
) {
  return apiPost<GenomeExperimentData>({
    path: `/business-genome/businesses/${businessId}/key-genome/experiments`,
    body: input,
  });
}

export async function startGenomeExperiment(businessId: string, experimentId: string) {
  return apiPost<GenomeExperimentData>({
    path: `/business-genome/businesses/${businessId}/key-genome/experiments/${experimentId}/start`,
    body: {},
  });
}

export async function completeGenomeExperiment(
  businessId: string,
  experimentId: string,
  outcome?: RecommendationOutcome,
) {
  return apiPost<GenomeExperimentData>({
    path: `/business-genome/businesses/${businessId}/key-genome/experiments/${experimentId}/complete`,
    body: outcome ?? {},
  });
}

export async function cancelGenomeExperiment(businessId: string, experimentId: string) {
  return apiPost<GenomeExperimentData>({
    path: `/business-genome/businesses/${businessId}/key-genome/experiments/${experimentId}/cancel`,
    body: {},
  });
}
