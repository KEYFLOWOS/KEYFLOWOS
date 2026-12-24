import type { GenomeRecommendationData, RecommendationStatus } from './genome-core.types';
import type { GenomeRecommendationSource } from './genome-governance.types';

// ---------------------------------------------------------------------------
// Phase 17B — Cross-Domain Genome Intelligence
// ---------------------------------------------------------------------------

export type GenomeCrossDomainRiskLevel = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL' | 'UNKNOWN';


export type GenomeCrossDomainDomainKey =
  | 'finance'
  | 'customer_sales_revenue'
  | 'operations_delivery'
  | 'marketing_growth';


export interface GenomeCrossDomainDomainScore {
  domain: GenomeCrossDomainDomainKey;
  healthScore: number;
  riskLevel: GenomeCrossDomainRiskLevel;
  snapshotId?: string | null;
  computedAt?: string | null;
}


export interface GenomeCrossDomainReadinessSummary {
  averageReadinessScore: number;
  departmentCount: number;
  readyDepartments: string[];
  atRiskDepartments: string[];
}


export interface GenomeCrossDomainEvidenceSummary {
  totalFacts: number;
  highConfidenceFacts: number;
  totalEvidence: number;
  verifiedEvidence: number;
}


export interface GenomeCrossDomainBottleneck {
  domain: GenomeCrossDomainDomainKey;
  label: string;
  severity: GenomeCrossDomainRiskLevel;
  reason?: string;
}


export interface GenomeCrossDomainOpportunity {
  domain: GenomeCrossDomainDomainKey;
  label: string;
  potentialImpact: 'LOW' | 'MEDIUM' | 'HIGH';
  reason?: string;
}


export interface GenomeCrossDomainRecommendedFocus {
  domain: GenomeCrossDomainDomainKey;
  priority: number;
  label: string;
  reason: string;
}


export interface GenomeCrossDomainSnapshotData {
  id: string;
  businessId: string;
  period?: string | null;

  overallHealthScore: number;
  overallRiskLevel: GenomeCrossDomainRiskLevel;

  domainScores: GenomeCrossDomainDomainScore[];
  domainRisks: Record<GenomeCrossDomainDomainKey, GenomeCrossDomainRiskLevel>;
  readinessSummary: GenomeCrossDomainReadinessSummary;
  evidenceSummary: GenomeCrossDomainEvidenceSummary;

  bottlenecks: GenomeCrossDomainBottleneck[];
  opportunities: GenomeCrossDomainOpportunity[];
  recommendedFocus: GenomeCrossDomainRecommendedFocus[];

  computedAt: string;
}


export interface ListGenomeCrossDomainSnapshotsQuery {
  period?: string;
  riskLevel?: string;
  limit?: number;
}


// ---------------------------------------------------------------------------
// Phase 17C — Cross-Domain Recommendation Ranking + Opportunity Detection
// ---------------------------------------------------------------------------

export type GenomeRecommendationFinancialViability =
  | 'POOR'
  | 'FAIR'
  | 'GOOD'
  | 'STRONG';


export type GenomeRecommendationCapacityGating =
  | 'NO_CONSTRAINT'
  | 'SOFT_CONSTRAINT'
  | 'HARD_CONSTRAINT';


export interface GenomeRecommendationRankScoreBreakdown {
  expectedGain: number;
  confidence: number;
  readiness: number;
  crossDomainSynergy: number;
  financialViability: number;
  riskPenalty: number;
  effortPenalty: number;
  outcomeLearning: number;
}


export interface GenomeRankedRecommendation extends GenomeRecommendationData {
  rankScore: number;
  rankReason: string;
  affectedDomains: GenomeCrossDomainDomainKey[];
  readinessGating: {
    blockingDomains: GenomeCrossDomainDomainKey[];
    readyDomains: GenomeCrossDomainDomainKey[];
  };
  financialViability: GenomeRecommendationFinancialViability;
  capacityGating: GenomeRecommendationCapacityGating;
  scoreBreakdown: GenomeRecommendationRankScoreBreakdown;
}


export interface GenomeRecommendationRankingOptions {
  status?: RecommendationStatus | string;
  sources?: GenomeRecommendationSource[];
  limit?: number;
  includeRiskWeightedOnly?: boolean;
  maxEffortLevel?: 'LOW' | 'MEDIUM' | 'HIGH';
  minConfidence?: number;
  /** W11-GENOME-RECS-DOMAIN (D-128): false when caller lacks `revenue:write`. */
  allowFinance?: boolean;
}


export interface GenomeRecommendationRankingResult {
  businessId: string;
  generatedAt: string;
  snapshotId?: string | null;
  overallHealthScore: number;
  overallRiskLevel: GenomeCrossDomainRiskLevel;
  rankedRecommendations: GenomeRankedRecommendation[];
  nextSafeActions: GenomeRankedRecommendation[];
  blockedActions: GenomeRankedRecommendation[];
}


export interface GenomeCrossDomainOpportunityCandidate {
  id: string;
  label: string;
  affectedDomains: GenomeCrossDomainDomainKey[];
  requiredConditions: string[];
  evidence: string[];
  potentialImpact: 'LOW' | 'MEDIUM' | 'HIGH';
  confidence: number;
  suggestedAction: string;
  estimatedValueScore: number;
}


export interface GenomeOpportunityDetectionOptions {
  minPotentialImpact?: 'LOW' | 'MEDIUM' | 'HIGH';
  limit?: number;
  includeRiskMitigation?: boolean;
}


export interface GenomeOpportunityDetectionResult {
  businessId: string;
  generatedAt: string;
  snapshotId?: string | null;
  overallHealthScore: number;
  overallRiskLevel: GenomeCrossDomainRiskLevel;
  opportunities: GenomeCrossDomainOpportunityCandidate[];
  prioritizedOpportunities: GenomeCrossDomainOpportunityCandidate[];
}


// ---------------------------------------------------------------------------
// Phase 17D — Genome Autonomy Gate
// ---------------------------------------------------------------------------

export type GenomeAutonomyGateDecision =
  | 'ALLOW'
  | 'ALLOW_WITH_APPROVAL'
  | 'BLOCK'
  | 'NEEDS_MORE_EVIDENCE';


export interface CheckGenomeAutonomyGateInput {
  businessId: string;
  actionType: string;
  affectedDomains?: GenomeCrossDomainDomainKey[];
  payload?: Record<string, unknown>;
  proposedBy?: string | null;
}


export interface GenomeAutonomyGateResult {
  businessId: string;
  actionType: string;
  affectedDomains: string[];
  decision: GenomeAutonomyGateDecision;
  riskLevel: GenomeCrossDomainRiskLevel;
  readinessScore: number;
  confidenceScore: number;
  blockingReasons: string[];
  approvalReasons: string[];
  evidenceWarnings: string[];
  recommendedNextStep: string;
  checkedAt: string;
}


// ---------------------------------------------------------------------------
// Phase 18 — Outcome Learning + Closed-Loop Genome Intelligence
// ---------------------------------------------------------------------------

export type GenomeRecommendationDecision =
  | 'ACTIVE'
  | 'ACCEPTED'
  | 'DISMISSED'
  | 'APPLIED'
  | 'IGNORED'
  | 'ESCALATED';


export interface GenomeRecommendationOutcomeData {
  id: string;
  businessId: string;
  recommendationId: string;
  domain: string;
  actionType: string;
  decision: GenomeRecommendationDecision;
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


export interface RecordGenomeRecommendationOutcomeInput {
  recommendationId: string;
  businessId: string;
  decision: GenomeRecommendationDecision;
  decidedBy?: string | null;
  dismissalReason?: string | null;
  linkedActionType?: string | null;
  linkedActionId?: string | null;
}


export interface UpdateGenomeRecommendationOutcomeObservationInput {
  outcomeId: string;
  businessId: string;
  postHealthScore?: number;
  postReadinessScore?: number;
  postConfidence?: number;
  postRiskLevel?: string;
  impactScore?: number;
  impactEvidence?: string[];
  observedAt?: string;
}


export interface CloseGenomeRecommendationObservationInput {
  outcomeId: string;
  businessId: string;
}


export interface ListGenomeRecommendationOutcomesQuery {
  domain?: string;
  decision?: GenomeRecommendationDecision;
  recommendationId?: string;
  limit?: number;
  offset?: number;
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


export interface GenomeOutcomeLearningWindowData {
  id: string;
  businessId: string;
  domain: string;
  windowDays: number;
  updatedAt: string;
}


export interface SetGenomeOutcomeLearningWindowInput {
  businessId: string;
  domain: string;
  windowDays: number;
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


export interface GenomeRecommendationLearningSummary {
  businessId: string;
  totalObserved: number;
  averageImpactScore: number;
  topPositiveDomains: Array<{
    domain: string;
    count: number;
    averageImpact: number;
  }>;
  topNegativeDomains: Array<{
    domain: string;
    count: number;
    averageImpact: number;
  }>;
  recentOutcomes: GenomeRecommendationOutcomeData[];
}
