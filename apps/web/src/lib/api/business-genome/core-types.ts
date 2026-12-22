export type DnaSectionKey =
  | "founder"
  | "vision"
  | "business"
  | "market"
  | "financial"
  | "legal"
  | "operations"
  | "sales"
  | "marketing"
  | "growth"
  | "technology"
  | "risk";

export type GenomeStage =
  | "CONCEPT"
  | "VALIDATED_CONCEPT"
  | "REGISTERED_ENTITY"
  | "REVENUE_ENGINE"
  | "OPERATING_BUSINESS"
  | "GROWTH_BUSINESS"
  | "ENTERPRISE_READY";

export interface DnaSectionScore {
  key: DnaSectionKey;
  label: string;
  integrity: number;
  confidence: number;
  summary: string;
  fieldsCaptured: number;
  fieldsTotal: number;
  missingFields: string[];
  recommendation: string;
}

export interface GenomeIntegrityResult {
  /** null: withheld from a member without revenue read (D-233); named in withheldForRevenue. The DNA maps then carry no financial or sales key. */
  genomeIntegrity: number | null;
  genomeDnaScores: Partial<Record<DnaSectionKey, number>>;
  genomeDnaConfidence: Partial<Record<DnaSectionKey, number>>;
  genomeStage: GenomeStage | null;
  threePillarMinimumMet: boolean;
  dnaSections: DnaSectionScore[];
  executiveReadinessScore: number | null;
  readinessBreakdown: Record<string, number>;
  withheldForRevenue?: string[];
}

export interface GenomeRecommendation {
  id: string;
  section: DnaSectionKey;
  title: string;
  reason: string;
  href?: string;
}

export interface GenomeIntegritySummary {
  /** null: withheld from a member without revenue read (D-233); named in withheldForRevenue. The DNA maps then carry no financial or sales key. */
  genomeIntegrity: number | null;
  genomeDnaScores: Partial<Record<DnaSectionKey, number>>;
  genomeDnaConfidence: Partial<Record<DnaSectionKey, number>>;
  genomeStage: GenomeStage | null;
  threePillarMinimumMet: boolean;
  executiveReadinessScore: number | null;
  readinessBreakdown: Record<string, number>;
  withheldForRevenue?: string[];
}

export interface ThreePillarStatus {
  met: boolean;
  founder: number;
  business: number;
  market: number;
}

export interface GenomeRecommendationsResponse {
  recommendations: GenomeRecommendation[];
}

export type GenomeRecommendationStatus =
  | 'ACTIVE'
  | 'ACCEPTED'
  | 'DISMISSED'
  | 'APPLIED'
  | 'IGNORED'
  | 'ESCALATED'
  | 'EXPIRED';
export type GenomeExperimentStatus = 'PROPOSED' | 'RUNNING' | 'COMPLETED' | 'FAILED' | 'CANCELLED';

export interface GenomeRecommendationData {
  id: string;
  businessId: string;
  domain: string;
  title: string;
  insight: string;
  diagnosis: string;
  recommendation: string;
  expectedGain?: string | null;
  expectedGainScore: number;
  riskLevel: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  effortLevel: 'LOW' | 'MEDIUM' | 'HIGH';
  confidence: number;
  evidenceIds: string[];
  suggestedExperimentId?: string | null;
  status: GenomeRecommendationStatus;
  createdAt: string;
  reviewedAt?: string | null;
  outcomeTrackedAt?: string | null;
}

export interface GenomeExperimentData {
  id: string;
  businessId: string;
  hypothesis: string;
  action: string;
  successMetric: string;
  baselineValue?: number | null;
  targetValue?: number | null;
  durationDays: number;
  riskLevel: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  status: GenomeExperimentStatus;
  result?: Record<string, unknown> | null;
  createdAt: string;
  startedAt?: string | null;
  endedAt?: string | null;
}

export interface RecommendationOutcome {
  success: boolean;
  notes?: string;
  measuredValue?: number;
}

export interface GenomeChatMessage {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  metadata?: Record<string, unknown>;
  createdAt: string;
}

export interface ProposedGenomeUpdate {
  section: DnaSectionKey;
  data: Record<string, unknown>;
  summary: string;
}

export type GenomeEvolutionProposalStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'EDITED';

export interface GenomeEvolutionProposal {
  id: string;
  businessId: string;
  section: DnaSectionKey;
  proposedPatch: Record<string, unknown>;
  reason: string;
  evidence: string[];
  confidence: number;
  status: GenomeEvolutionProposalStatus;
  createdBy: string | null;
  approvedBy: string | null;
  approvedAt: string | null;
  rejectedAt: string | null;
  sourceEventIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface SendGenomeMessageResult {
  message: GenomeChatMessage;
  proposedUpdates: ProposedGenomeUpdate | null;
}

export type ConstitutionVersionStatus = 'DRAFT' | 'ACTIVE' | 'ARCHIVED';

export type GenomeSignalStatus = 'NEW' | 'REVIEWED' | 'ACCEPTED' | 'REJECTED' | 'MERGED';

export type GenomeSignalType =
  | 'NEW_FACT'
  | 'FACT_UPDATE'
  | 'FACT_CONFLICT'
  | 'MISSING_FACT'
  | 'STALE_FACT'
  | 'LOW_CONFIDENCE_FACT'
  | 'READINESS_BLOCKER'
  | 'CUSTOMER_PATTERN'
  | 'REVENUE_PATTERN'
  | 'OPERATIONS_PATTERN'
  | 'RISK_PATTERN'
  | 'MARKET_PATTERN';

export interface GenomeSignalEvidence {
  id?: string;
  businessId?: string;
  factId?: string | null;
  sourceModule: string;
  sourceEntityType: string;
  sourceEntityId?: string | null;
  summary: string;
  evidenceStrength?: number;
  occurredAt?: string | null;
  createdAt?: string;
}

export interface GenomeSignal {
  id: string;
  businessId: string;
  sourceModule: string;
  sourceEntityType?: string | null;
  sourceEntityId?: string | null;
  signalType: GenomeSignalType | string;
  section: string;
  domain: string;
  field?: string | null;
  proposedValue?: unknown;
  reason: string;
  evidence: GenomeSignalEvidence[];
  confidence: number;
  status: GenomeSignalStatus;
  createdAt: string;
  reviewedAt?: string | null;
}

export interface GenomeSignalListFilters {
  status?: string;
  sourceModule?: string;
  section?: string;
  signalType?: string;
  minConfidence?: number;
  limit?: number;
}

export type GenomeMemorySourceType =
  | 'GENOME_RECOMMENDATION'
  | 'GENOME_EXPERIMENT'
  | 'GENOME_SIGNAL'
  | 'KEY_ACTION_PROPOSAL'
  | 'GENOME_FACT'
  | 'MODULE_READINESS'
  | 'GOVERNANCE_DECISION'
  | 'MANUAL';

export type GenomeMemoryEventType =
  | 'RECOMMENDATION_ACCEPTED'
  | 'RECOMMENDATION_DISMISSED'
  | 'RECOMMENDATION_APPLIED'
  | 'RECOMMENDATION_OUTCOME_TRACKED'
  | 'EXPERIMENT_STARTED'
  | 'EXPERIMENT_COMPLETED'
  | 'EXPERIMENT_FAILED'
  | 'EXPERIMENT_CANCELLED'
  | 'SIGNAL_REVIEWED'
  | 'SIGNAL_ACCEPTED'
  | 'SIGNAL_REJECTED'
  | 'SIGNAL_MERGED'
  | 'ACTION_PROPOSED'
  | 'ACTION_EXECUTED'
  | 'ACTION_BLOCKED'
  | 'READINESS_IMPROVED'
  | 'READINESS_DEGRADED'
  | 'FACT_CONFIDENCE_CHANGED'
  | 'MANUAL_LESSON';

export type GenomeOutcome = 'SUCCESS' | 'FAILURE' | 'MIXED' | 'UNKNOWN';

export interface GenomeMemoryLesson {
  lesson: string;
  confidence?: number;
  appliesTo?: string[];
}

export interface GenomeMemoryEventData {
  id: string;
  businessId: string;
  sourceType: GenomeMemorySourceType;
  sourceEntityId?: string | null;
  eventType: GenomeMemoryEventType;
  domain?: string | null;
  section?: string | null;
  title: string;
  summary: string;
  outcome: GenomeOutcome;
  impactScore: number;
  confidenceDelta: number;
  evidence?: unknown[];
  lessons?: GenomeMemoryLesson[];
  metadata?: Record<string, unknown>;
  occurredAt?: string | null;
  createdAt: string;
}

export interface GenomeMemoryEventListFilters {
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
  topLessons: GenomeMemoryLesson[];
  strongestDomains: Array<{ domain: string; successCount: number; averageImpactScore: number }>;
  weakestDomains: Array<{ domain: string; failureCount: number; averageImpactScore: number }>;
  recentMemory: GenomeMemoryEventData[];
}

export interface ConstitutionVersion {
  id: string;
  businessId: string;
  version: number;
  title: string;
  status: ConstitutionVersionStatus;
  content: Record<string, unknown>;
  summary?: string | null;
  changeNotes?: string | null;
  sourceGenomeIntegrity?: number | null;
  sourceExecutiveReadiness?: number | null;
  sourceGenomeStage?: string | null;
  sourceDnaScores?: Record<string, number> | null;
  sourceDnaConfidence?: Record<string, number> | null;
  generatedBy?: string | null;
  generatedAt: string;
  createdAt: string;
}

export interface ConstitutionStaleness {
  stale: boolean;
  reason: string;
  /** null: withheld from a member without revenue read (D-233), with every composite below. */
  currentGenomeIntegrity: number | null;
  constitutionGenomeIntegrity: number | null;
  currentExecutiveReadiness?: number | null;
  constitutionExecutiveReadiness?: number | null;
  currentGenomeStage?: string | null;
  constitutionGenomeStage?: string | null;
}

// --- Domain Snapshot & Risk Response Types (consolidated for GWC-01/02) ---

export type GenomeFinanceRiskLevel = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL' | 'UNKNOWN';

export interface GenomeFinanceWarning {
  code: string;
  message: string;
  severity: GenomeFinanceRiskLevel;
}

export interface GenomeFinanceRecommendation {
  title: string;
  reason: string;
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  suggestedAction?: string;
}

export interface GenomeFinanceSnapshotData {
  id: string;
  businessId: string;
  period?: string | null;
  currency: string;

  revenue?: number | null;
  grossProfit?: number | null;
  netProfit?: number | null;
  monthlyExpenses?: number | null;
  cashOnHand?: number | null;
  accountsReceivable?: number | null;
  accountsPayable?: number | null;
  taxReserve?: number | null;

  grossMarginPercent?: number | null;
  netMarginPercent?: number | null;
  runwayMonths?: number | null;
  averageTicket?: number | null;

  healthScore: number;
  cashFlowRisk: GenomeFinanceRiskLevel;
  marginRisk: GenomeFinanceRiskLevel;
  pricingRisk: GenomeFinanceRiskLevel;
  taxRisk: GenomeFinanceRiskLevel;
  overallRisk: GenomeFinanceRiskLevel;

  missingInputs: string[];
  warnings: GenomeFinanceWarning[];
  recommendations: GenomeFinanceRecommendation[];

  computedAt: string;
}


export type GenomeCustomerSalesRiskLevel = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL' | 'UNKNOWN';

export interface GenomeCustomerSalesWarning {
  code: string;
  message: string;
  severity: GenomeCustomerSalesRiskLevel;
}

export interface GenomeCustomerSalesRecommendation {
  title: string;
  reason: string;
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  suggestedAction?: string;
}

export interface GenomeCustomerSalesSnapshotData {
  id: string;
  businessId: string;
  period?: string | null;
  currency: string;

  totalCustomers?: number | null;
  activeCustomers?: number | null;
  newCustomers?: number | null;
  churnedCustomers?: number | null;
  retentionRate?: number | null;
  conversionRate?: number | null;
  averageRevenuePerCustomer?: number | null;
  lifetimeValue?: number | null;
  customerAcquisitionCost?: number | null;
  ltvCacRatio?: number | null;

  revenueQualityScore: number;
  revenueConcentrationRisk: GenomeCustomerSalesRiskLevel;
  cacRisk: GenomeCustomerSalesRiskLevel;
  ltvRisk: GenomeCustomerSalesRiskLevel;
  churnRisk: GenomeCustomerSalesRiskLevel;
  conversionRisk: GenomeCustomerSalesRiskLevel;
  overallRisk: GenomeCustomerSalesRiskLevel;

  missingInputs: string[];
  warnings: GenomeCustomerSalesWarning[];
  recommendations: GenomeCustomerSalesRecommendation[];

  computedAt: string;
}


export type GenomeOperationsRiskLevel = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL' | 'UNKNOWN';

export interface GenomeOperationsWarning {
  code: string;
  message: string;
  severity: GenomeOperationsRiskLevel;
}

export interface GenomeOperationsRecommendation {
  title: string;
  reason: string;
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  suggestedAction?: string;
}

export interface GenomeOperationsSnapshotData {
  id: string;
  businessId: string;
  period?: string | null;

  processCount: number;
  documentedCount: number;
  sopCoverageRate?: number | null;

  averageProcessMaturity?: number | null;
  averageUtilizationRate?: number | null;
  averageLeadTimeDays?: number | null;

  bottleneckCount: number;
  highRiskProcessCount: number;
  overloadedCapabilityCount: number;

  deliveryReadinessScore: number;
  qualityRisk: GenomeOperationsRiskLevel;
  capacityRisk: GenomeOperationsRiskLevel;
  sopRisk: GenomeOperationsRiskLevel;
  overallRisk: GenomeOperationsRiskLevel;

  missingInputs: string[];
  warnings: GenomeOperationsWarning[];
  recommendations: GenomeOperationsRecommendation[];

  computedAt: string;
}


export type GenomeMarketingGrowthRiskLevel = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL' | 'UNKNOWN';

export interface GenomeMarketingGrowthWarning {
  type: string;
  message: string;
  severity: GenomeMarketingGrowthRiskLevel;
  channelKey?: string | null;
}

export interface GenomeMarketingGrowthRecommendation {
  type: string;
  title: string;
  insight: string;
  diagnosis: string;
  recommendation: string;
  expectedGain?: string | null;
  riskLevel: GenomeMarketingGrowthRiskLevel;
  effortLevel: 'LOW' | 'MEDIUM' | 'HIGH';
  channelKey?: string | null;
}

export interface GenomeMarketingGrowthChannelMixItem {
  channelKey: string;
  label: string;
  channelType: 'owned' | 'earned' | 'paid';
  /** null: withheld from a member without revenue read (D-234). */
  sharePercent: number | null;
  status: 'ACTIVE' | 'TESTING' | 'PAUSED' | 'DEPRECATED';
}

export interface GenomeMarketingGrowthSnapshot {
  id: string;
  businessId: string;
  period?: string | null;
  channelMix: GenomeMarketingGrowthChannelMixItem[];
  leadVolumeEstimate?: number | null;
  blendedCac?: number | null;
  contentConsistencyScore: number;
  /** null: withheld from a member without revenue read (D-234), with the CAC, lead volume, conversion and shares. */
  channelDiversificationScore: number | null;
  funnelConversionEstimate?: number | null;
  overallRisk: GenomeMarketingGrowthRiskLevel | null;
  missingInputs: string[];
  warnings: GenomeMarketingGrowthWarning[];
  recommendations: GenomeMarketingGrowthRecommendation[];
  signalsGeneratedAt?: string | null;
  recommendationsGeneratedAt?: string | null;
  computedAt: string;
  withheldForRevenue?: string[];
}

