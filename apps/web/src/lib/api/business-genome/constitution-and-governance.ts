import { apiGet, apiPatch, apiPost } from "@/lib/api";
import type { DnaSectionKey, GenomeIntegrityResult, GenomeChatMessage, GenomeEvolutionProposal, SendGenomeMessageResult, GenomeSignal, GenomeSignalListFilters, GenomeMemoryEventData, GenomeMemoryEventListFilters, GenomeLearningSummary, ConstitutionVersion, ConstitutionStaleness } from "./core-types";
import type { GenomeRecommendationExecutionStatus } from "./recommendations-and-experiments";

export async function getConstitution(businessId: string) {
  return apiGet<Record<string, unknown>>(`/blueprint/businesses/${businessId}/genome/constitution`);
}

export async function updateDnaSection(businessId: string, section: DnaSectionKey, data: Record<string, unknown>) {
  return apiPatch<GenomeIntegrityResult>(`/blueprint/businesses/${businessId}/genome/dna/${section}`, { data });
}

export async function getGenomeMessages(businessId: string) {
  return apiGet<GenomeChatMessage[]>(`/genome-chat/businesses/${businessId}/messages`);
}

export async function sendGenomeMessage(businessId: string, message: string) {
  return apiPost<SendGenomeMessageResult>({
    path: `/genome-chat/businesses/${businessId}/messages`,
    body: { message },
  });
}

export async function applyGenomeUpdates(
  businessId: string,
  section: DnaSectionKey,
  data: Record<string, unknown>,
) {
  return apiPost<GenomeIntegrityResult>({
    path: `/genome-chat/businesses/${businessId}/apply-updates`,
    body: { section, data },
  });
}

export async function getGenomeEvolutionProposals(
  businessId: string,
  filters?: { status?: string; section?: string },
) {
  const params = new URLSearchParams();
  if (filters?.status) params.set('status', filters.status);
  if (filters?.section) params.set('section', filters.section);
  const query = params.toString();
  return apiGet<GenomeEvolutionProposal[]>(
    `/business-genome/businesses/${businessId}/evolution-proposals${query ? `?${query}` : ''}`,
  );
}

export async function generateGenomeEvolutionProposals(businessId: string) {
  return apiPost<GenomeEvolutionProposal[]>({
    path: `/business-genome/businesses/${businessId}/evolution-proposals/generate-from-temporal-flow`,
    body: {},
  });
}

export async function approveGenomeEvolutionProposal(businessId: string, proposalId: string) {
  return apiPost<{ proposal: GenomeEvolutionProposal; genome: GenomeIntegrityResult }>({
    path: `/business-genome/businesses/${businessId}/evolution-proposals/${proposalId}/approve`,
    body: {},
  });
}

export async function rejectGenomeEvolutionProposal(businessId: string, proposalId: string) {
  return apiPost<GenomeEvolutionProposal>({
    path: `/business-genome/businesses/${businessId}/evolution-proposals/${proposalId}/reject`,
    body: {},
  });
}

export async function editGenomeEvolutionProposal(
  businessId: string,
  proposalId: string,
  patch: Partial<Omit<GenomeEvolutionProposal, 'id' | 'businessId' | 'status' | 'createdAt' | 'updatedAt'>>,
) {
  return apiPatch<GenomeEvolutionProposal>(
    `/business-genome/businesses/${businessId}/evolution-proposals/${proposalId}`,
    patch,
  );
}

export async function getLatestConstitutionVersion(businessId: string) {
  return apiGet<ConstitutionVersion | null>(`/business-genome/businesses/${businessId}/constitution/latest`);
}

export async function getConstitutionVersions(businessId: string) {
  return apiGet<ConstitutionVersion[]>(`/business-genome/businesses/${businessId}/constitution/versions`);
}

export async function generateConstitutionVersion(businessId: string, input: { changeNotes?: string } = {}) {
  return apiPost<ConstitutionVersion>({
    path: `/business-genome/businesses/${businessId}/constitution/generate`,
    body: input,
  });
}

export async function getConstitutionStaleness(businessId: string) {
  return apiGet<ConstitutionStaleness>(`/business-genome/businesses/${businessId}/constitution/staleness`);
}

export async function archiveConstitutionVersion(businessId: string, version: number) {
  return apiPost<ConstitutionVersion>({
    path: `/business-genome/businesses/${businessId}/constitution/versions/${version}/archive`,
    body: {},
  });
}

export type DocumentPackArtifact = 'executive-brief' | 'constitution' | 'dna-report';

export function getDocumentPackExportUrl(
  businessId: string,
  artifact: DocumentPackArtifact,
  format: 'pdf' | 'docx',
  version?: number,
): string {
  const params = new URLSearchParams({ format });
  if (version !== undefined) params.set('version', String(version));
  return `/business-genome/businesses/${businessId}/document-pack/${artifact}/export?${params.toString()}`;
}

export async function getGenomeSignals(businessId: string, filters: GenomeSignalListFilters = {}) {
  const params = new URLSearchParams();
  if (filters.status) params.set('status', filters.status);
  if (filters.sourceModule) params.set('sourceModule', filters.sourceModule);
  if (filters.section) params.set('section', filters.section);
  if (filters.signalType) params.set('signalType', filters.signalType);
  if (filters.minConfidence !== undefined) params.set('minConfidence', String(filters.minConfidence));
  if (filters.limit !== undefined) params.set('limit', String(filters.limit));
  const query = params.toString();
  return apiGet<GenomeSignal[]>(
    `/business-genome/businesses/${businessId}/key-genome/signals${query ? `?${query}` : ''}`,
  );
}

export async function reviewGenomeSignal(businessId: string, signalId: string) {
  return apiPost<GenomeSignal>({
    path: `/business-genome/businesses/${businessId}/key-genome/signals/${signalId}/review`,
    body: {},
  });
}

export async function acceptGenomeSignal(businessId: string, signalId: string) {
  return apiPost<GenomeSignal>({
    path: `/business-genome/businesses/${businessId}/key-genome/signals/${signalId}/accept`,
    body: {},
  });
}

export async function rejectGenomeSignal(businessId: string, signalId: string) {
  return apiPost<GenomeSignal>({
    path: `/business-genome/businesses/${businessId}/key-genome/signals/${signalId}/reject`,
    body: {},
  });
}

export async function mergeGenomeSignal(businessId: string, signalId: string) {
  return apiPost<{ signal: GenomeSignal }>({
    path: `/business-genome/businesses/${businessId}/key-genome/signals/${signalId}/merge`,
    body: {},
  });
}

export type KeyGenomeGovernanceItemType =
  | 'SIGNAL'
  | 'RECOMMENDATION'
  | 'EXPERIMENT'
  | 'READINESS_BLOCKER'
  | 'AUTONOMY_BLOCK'
  | 'WEAK_SECTION';

export type KeyGenomeGovernanceActionType =
  | 'REVIEW'
  | 'ACCEPT'
  | 'REJECT'
  | 'MERGE'
  | 'DISMISS'
  | 'APPLY'
  | 'START'
  | 'COMPLETE'
  | 'CANCEL'
  | 'OPEN'
  | 'BRIDGE';

export type GenomeRecommendationActionKind =
  | 'KEY_ACTION_PROPOSAL'
  | 'EXPERIMENT'
  | 'GENOME_REVIEW'
  | 'DOCUMENT_REQUEST'
  | 'CONSTITUTION_UPDATE'
  | 'MANUAL_TASK';

export interface GenomeRecommendationActionPreview {
  recommendationId: string;
  actionKind: GenomeRecommendationActionKind;
  title: string;
  summary: string;
  rationale: string;
  proposedActionType?: string;
  targetModule?: string | null;
  riskLevel: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  requiresApproval: boolean;
  readinessWarning?: string | null;
  evidenceIds: string[];
  payload: Record<string, unknown>;
}

export interface BridgeGenomeRecommendationResult {
  recommendationId: string;
  actionKind: GenomeRecommendationActionKind;
  createdEntityType: string;
  createdEntityId: string;
  status: 'CREATED' | 'ALREADY_EXISTS' | 'BLOCKED';
  message: string;
}

export interface KeyGenomeGovernanceItemAction {
  label: string;
  actionType: KeyGenomeGovernanceActionType;
  href?: string;
}

export interface KeyGenomeGovernanceItem {
  id: string;
  type: KeyGenomeGovernanceItemType;
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  title: string;
  summary: string;
  source: string;
  sourceId?: string | null;
  createdAt?: string | null;
  actions: KeyGenomeGovernanceItemAction[];
}

export interface KeyGenomeGovernanceSummary {
  businessId: string;
  generatedAt: string;
  counts: {
    newSignals: number;
    acceptedSignals: number;
    activeRecommendations: number;
    acceptedRecommendations: number;
    runningExperiments: number;
    proposedExperiments: number;
    blockedModules: number;
    lowReadinessModules: number;
    autonomyBlockedActions: number;
    memoryEventsLast7Days: number;
    failedOutcomesLast30Days: number;
    blockedDepartments: number;
    weakDepartments: number;
  };
  urgentReviewItems: KeyGenomeGovernanceItem[];
  signalReviewQueue: KeyGenomeGovernanceItem[];
  recommendationQueue: KeyGenomeGovernanceItem[];
  experimentQueue: KeyGenomeGovernanceItem[];
  readinessBlockers: KeyGenomeGovernanceItem[];
  autonomyBlocks: KeyGenomeGovernanceItem[];
  genomeHealth: {
    overall: number;
    confidence: number;
    readiness: number;
    weakestSections: Array<{
      section: string;
      overall: number;
      confidence: number;
      freshness: number;
    }>;
  };
}

export async function getKeyGenomeGovernanceSummary(businessId: string) {
  return apiGet<KeyGenomeGovernanceSummary>(
    `/business-genome/businesses/${businessId}/key-genome/governance`,
  );
}

export async function getKeyGenomeGovernanceQueue(businessId: string) {
  return apiGet<KeyGenomeGovernanceItem[]>(
    `/business-genome/businesses/${businessId}/key-genome/governance/queue`,
  );
}

export async function previewRecommendationAction(businessId: string, recommendationId: string) {
  return apiGet<GenomeRecommendationActionPreview>(
    `/business-genome/businesses/${businessId}/key-genome/recommendations/${recommendationId}/action-preview`,
  );
}

export async function bridgeRecommendationAction(
  businessId: string,
  recommendationId: string,
  input: { actionKind?: GenomeRecommendationActionKind; confirmBridge: boolean },
) {
  return apiPost<BridgeGenomeRecommendationResult>({
    path: `/business-genome/businesses/${businessId}/key-genome/recommendations/${recommendationId}/bridge-action`,
    body: input,
  });
}

export async function getGenomeRecommendationExecutionStatus(
  businessId: string,
  recommendationId: string,
) {
  return apiGet<GenomeRecommendationExecutionStatus | null>(
    `/business-genome/businesses/${businessId}/key-genome/recommendations/${recommendationId}/execution-status`,
  );
}


export async function listGenomeMemoryEvents(
  businessId: string,
  filters: GenomeMemoryEventListFilters = {},
) {
  const params = new URLSearchParams();
  if (filters.sourceType) params.set('sourceType', filters.sourceType);
  if (filters.eventType) params.set('eventType', filters.eventType);
  if (filters.domain) params.set('domain', filters.domain);
  if (filters.section) params.set('section', filters.section);
  if (filters.outcome) params.set('outcome', filters.outcome);
  if (filters.minImpactScore !== undefined) params.set('minImpactScore', String(filters.minImpactScore));
  if (filters.limit !== undefined) params.set('limit', String(filters.limit));
  const query = params.toString();
  return apiGet<GenomeMemoryEventData[]>(
    `/business-genome/businesses/${businessId}/key-genome/memory${query ? `?${query}` : ''}`,
  );
}

export async function getGenomeMemoryEvent(businessId: string, memoryEventId: string) {
  return apiGet<GenomeMemoryEventData>(
    `/business-genome/businesses/${businessId}/key-genome/memory/${memoryEventId}`,
  );
}

export async function getGenomeLearningSummary(businessId: string) {
  return apiGet<GenomeLearningSummary>(
    `/business-genome/businesses/${businessId}/key-genome/memory/summary`,
  );
}

export async function findSimilarGenomeMemory(
  businessId: string,
  filters: { domain?: string; eventType?: string; outcome?: string; limit?: number } = {},
) {
  const params = new URLSearchParams();
  if (filters.domain) params.set('domain', filters.domain);
  if (filters.eventType) params.set('eventType', filters.eventType);
  if (filters.outcome) params.set('outcome', filters.outcome);
  if (filters.limit !== undefined) params.set('limit', String(filters.limit));
  const query = params.toString();
  return apiGet<GenomeMemoryEventData[]>(
    `/business-genome/businesses/${businessId}/key-genome/memory/similar${query ? `?${query}` : ''}`,
  );
}
