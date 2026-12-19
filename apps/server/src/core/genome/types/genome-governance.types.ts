import type { ExperimentStatus, GenomeMemoryEventType, GenomeMemorySourceType, GenomeOutcome, RecommendationStatus, RiskLevel } from './genome-core.types';

export type GenomeRecommendationSource =
  | 'READINESS_GAP'
  | 'SIGNAL'
  | 'WEAK_SECTION'
  | 'MANUAL';


export interface CreateGenomeRecommendationInput {
  businessId: string;
  domain: string;
  title: string;
  insight: string;
  diagnosis: string;
  recommendation: string;
  expectedGain?: string | null;
  expectedGainScore?: number;
  riskLevel?: RiskLevel;
  effortLevel?: 'LOW' | 'MEDIUM' | 'HIGH';
  confidence?: number;
  evidenceIds?: string[];
  suggestedExperimentId?: string | null;
  source?: GenomeRecommendationSource;
}


export interface ListGenomeRecommendationsQuery {
  status?: RecommendationStatus | string;
  domain?: string;
  source?: GenomeRecommendationSource | string;
  minExpectedGainScore?: number;
  limit?: number;
}


export interface GenerateGenomeRecommendationsInput {
  businessId: string;
  sources?: GenomeRecommendationSource[];
  maxRecommendations?: number;
  /**
   * W11-GENOME-RECS-DOMAIN (D-128): false when the requesting member lacks
   * `revenue:write`; prevents creating FINANCIAL/money recommendations or
   * experiments from finance signals/readiness gaps/weak sections.
   */
  allowFinance?: boolean;
}


export interface CreateGenomeExperimentInput {
  businessId: string;
  recommendationId?: string | null;
  hypothesis: string;
  action: string;
  successMetric: string;
  baselineValue?: number | null;
  targetValue?: number | null;
  durationDays?: number;
  riskLevel?: RiskLevel;
}


export interface ListGenomeExperimentsQuery {
  status?: ExperimentStatus | string;
  recommendationId?: string;
  limit?: number;
}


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
  riskLevel: RiskLevel;
  requiresApproval: boolean;
  readinessWarning?: string | null;
  evidenceIds: string[];
  payload: Record<string, unknown>;
}


export interface BridgeGenomeRecommendationInput {
  businessId: string;
  recommendationId: string;
  actionKind?: GenomeRecommendationActionKind;
  confirmBridge?: boolean;
}


export interface BridgeGenomeRecommendationResult {
  recommendationId: string;
  actionKind: GenomeRecommendationActionKind;
  createdEntityType: string;
  createdEntityId: string;
  status: 'CREATED' | 'ALREADY_EXISTS' | 'BLOCKED';
  message: string;
}


export interface GenomeMemoryLesson {
  lesson: string;
  confidence?: number;
  appliesTo?: string[];
}


export interface GenomeMemoryEventData {
  id: string;
  businessId: string;
  sourceType: GenomeMemorySourceType | string;
  sourceEntityId?: string | null;
  eventType: GenomeMemoryEventType | string;
  domain?: string | null;
  section?: string | null;
  title: string;
  summary: string;
  outcome?: GenomeOutcome | null;
  impactScore: number;
  confidenceDelta: number;
  evidence: Array<Record<string, unknown>>;
  lessons: GenomeMemoryLesson[];
  metadata: Record<string, unknown>;
  occurredAt?: string | null;
  createdAt: string;
}


export interface CreateGenomeMemoryEventInput {
  businessId: string;
  sourceType: GenomeMemorySourceType | string;
  sourceEntityId?: string | null;
  eventType: GenomeMemoryEventType | string;
  domain?: string | null;
  section?: string | null;
  title: string;
  summary: string;
  outcome?: GenomeOutcome | null;
  impactScore?: number;
  confidenceDelta?: number;
  evidence?: Array<Record<string, unknown>>;
  lessons?: GenomeMemoryLesson[];
  metadata?: Record<string, unknown>;
  occurredAt?: string | null;
}


export interface ListGenomeMemoryEventsQuery {
  sourceType?: string;
  eventType?: string;
  domain?: string;
  section?: string;
  outcome?: string;
  minImpactScore?: number;
  limit?: number;
}


export interface GenomeLearningSummary {
  businessId: string;
  generatedAt: string;
  totalMemoryEvents: number;
  successCount: number;
  failureCount: number;
  mixedCount: number;
  unknownCount: number;
  averageImpactScore: number;
  averageConfidenceDelta: number;
  topLessons: Array<{
    lesson: string;
    count: number;
    averageImpactScore: number;
  }>;
  strongestDomains: Array<{
    domain: string;
    successCount: number;
    averageImpactScore: number;
  }>;
  weakestDomains: Array<{
    domain: string;
    failureCount: number;
    averageImpactScore: number;
  }>;
  recentMemory: GenomeMemoryEventData[];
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
  departmentBlockers: KeyGenomeGovernanceItem[];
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


export type GenomeDepartmentCode =
  | 'CEO_STRATEGY'
  | 'COO_OPERATIONS'
  | 'CFO_FINANCE'
  | 'CMO_MARKETING'
  | 'SALES'
  | 'CUSTOMER_SUCCESS'
  | 'PRODUCT_SERVICE'
  | 'LEGAL_COMPLIANCE'
  | 'RISK'
  | 'TECH_DATA'
  | 'HR_STAFFING'
  | 'VENDOR_PROCUREMENT'
  | 'EXECUTIVE_ASSISTANT';


export type GenomeDepartmentGapType =
  | 'MISSING_FACT'
  | 'LOW_CONFIDENCE'
  | 'READINESS_BLOCKER'
  | 'WEAK_SECTION'
  | 'RISK';


export interface GenomeDepartmentGap {
  type: GenomeDepartmentGapType;
  section?: string;
  domain?: string;
  field?: string;
  reason: string;
  impact: 'BLOCKING' | 'DEGRADED' | 'OPTIONAL';
}


export interface GenomeDepartmentRecommendedAction {
  label: string;
  reason: string;
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
}


export interface GenomeDepartmentData {
  id: string;
  businessId: string;
  code: GenomeDepartmentCode | string;
  name: string;
  description?: string | null;
  primarySections: string[];
  supportingSections: string[];
  impactedModules: string[];
  coreCapabilities: string[];
  maturityScore: number;
  readinessScore: number;
  confidenceScore: number;
  riskLevel: RiskLevel;
  autonomySensitive: boolean;
  automationAllowed: boolean;
  gapSummary: GenomeDepartmentGap[];
  recommendedActions: GenomeDepartmentRecommendedAction[];
  lastComputedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}


export interface DepartmentGenomeSummary {
  businessId: string;
  generatedAt: string;
  departments: GenomeDepartmentData[];
  strongestDepartments: GenomeDepartmentData[];
  weakestDepartments: GenomeDepartmentData[];
  blockedDepartments: GenomeDepartmentData[];
  automationReadyDepartments: GenomeDepartmentData[];
  overallDepartmentMaturity: number;
  overallDepartmentReadiness: number;
}


export interface ListGenomeDepartmentsQuery {
  riskLevel?: RiskLevel;
  automationAllowed?: boolean;
  minReadinessScore?: number;
  limit?: number;
}
