// ---------------------------------------------------------------------------
// Phase 15 — Operations / Delivery Genome
// ---------------------------------------------------------------------------

export type GenomeOperationsRiskLevel = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL' | 'UNKNOWN';


export type GenomeOperationalProcessType =
  | 'DELIVERY'
  | 'SUPPORT'
  | 'FULFILLMENT'
  | 'ADMIN'
  | 'QUALITY'
  | 'ONBOARDING'
  | 'CUSTOM';


export type GenomeDeliveryCapabilityType =
  | 'SERVICE'
  | 'PRODUCT'
  | 'SUPPORT'
  | 'FULFILLMENT'
  | 'CONSULTING'
  | 'CUSTOM';


export interface GenomeOperationalProcessBottleneck {
  label: string;
  reason?: string;
  severity?: GenomeOperationsRiskLevel;
}


export interface GenomeOperationalProcessRecommendation {
  title: string;
  reason: string;
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  suggestedAction?: string;
}


export interface GenomeOperationalProcessData {
  id: string;
  businessId: string;
  name: string;
  description?: string | null;
  processType: GenomeOperationalProcessType | string;
  ownerRole?: string | null;
  frequency?: string | null;
  documented: boolean;
  hasSop: boolean;
  averageCycleTimeHours?: number | null;
  failureRate?: number | null;
  reworkRate?: number | null;
  handoffCount?: number | null;
  automationCandidate: boolean;
  autonomySensitive: boolean;
  maturityScore: number;
  riskLevel: GenomeOperationsRiskLevel;
  confidence: number;
  bottlenecks: GenomeOperationalProcessBottleneck[];
  missingInputs: string[];
  recommendations: GenomeOperationalProcessRecommendation[];
  sourceModule?: string | null;
  sourceEntityType?: string | null;
  sourceEntityId?: string | null;
  createdAt: string;
  updatedAt: string;
}


export interface GenomeDeliveryCapabilityConstraint {
  label: string;
  reason?: string;
  severity?: GenomeOperationsRiskLevel;
}


export interface GenomeDeliveryCapabilityDependency {
  label: string;
  type?: string;
  risk?: GenomeOperationsRiskLevel;
}


export interface GenomeDeliveryCapabilityRecommendation {
  title: string;
  reason: string;
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  suggestedAction?: string;
}


export interface GenomeDeliveryCapabilityData {
  id: string;
  businessId: string;
  name: string;
  description?: string | null;
  capabilityType: GenomeDeliveryCapabilityType | string;
  currentCapacity?: number | null;
  maxCapacity?: number | null;
  capacityUnit?: string | null;
  utilizationRate?: number | null;
  backlogVolume?: number | null;
  averageLeadTimeDays?: number | null;
  qualityScore?: number | null;
  reliabilityScore?: number | null;
  riskLevel: GenomeOperationsRiskLevel;
  confidence: number;
  constraints: GenomeDeliveryCapabilityConstraint[];
  dependencies: GenomeDeliveryCapabilityDependency[];
  recommendations: GenomeDeliveryCapabilityRecommendation[];
  sourceModule?: string | null;
  sourceEntityType?: string | null;
  sourceEntityId?: string | null;
  createdAt: string;
  updatedAt: string;
}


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


export interface UpsertGenomeOperationalProcessInput {
  businessId: string;
  name: string;
  description?: string | null;
  processType: GenomeOperationalProcessType | string;
  ownerRole?: string | null;
  frequency?: string | null;
  documented?: boolean;
  hasSop?: boolean;
  averageCycleTimeHours?: number | null;
  failureRate?: number | null;
  reworkRate?: number | null;
  handoffCount?: number | null;
  automationCandidate?: boolean;
  autonomySensitive?: boolean;
  confidence?: number;
  sourceModule?: string | null;
  sourceEntityType?: string | null;
  sourceEntityId?: string | null;
}


export interface UpsertGenomeDeliveryCapabilityInput {
  businessId: string;
  name: string;
  description?: string | null;
  capabilityType: GenomeDeliveryCapabilityType | string;
  currentCapacity?: number | null;
  maxCapacity?: number | null;
  capacityUnit?: string | null;
  utilizationRate?: number | null;
  backlogVolume?: number | null;
  averageLeadTimeDays?: number | null;
  qualityScore?: number | null;
  reliabilityScore?: number | null;
  confidence?: number;
  sourceModule?: string | null;
  sourceEntityType?: string | null;
  sourceEntityId?: string | null;
}


export interface ListGenomeOperationalProcessesQuery {
  processType?: string;
  ownerRole?: string;
  hasSop?: boolean;
  minConfidence?: number;
  limit?: number;
}


export interface ListGenomeDeliveryCapabilitiesQuery {
  capabilityType?: string;
  minConfidence?: number;
  limit?: number;
}


export interface ListGenomeOperationsSnapshotsQuery {
  period?: string;
  riskLevel?: string;
  limit?: number;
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


export interface GenomeGrowthChannelData {
  id: string;
  businessId: string;
  key: string;
  label: string;
  channelType: 'owned' | 'earned' | 'paid';
  status: 'ACTIVE' | 'TESTING' | 'PAUSED' | 'DEPRECATED';
  monthlyBudget?: number | null;
  currency: string;
  targetCac?: number | null;
  targetConversionRate?: number | null;
  assumptions: Record<string, unknown>;
  evidenceIds: string[];
  confidence: number;
  sourceModule?: string | null;
  sourceEntityType?: string | null;
  sourceEntityId?: string | null;
  createdAt: string;
  updatedAt: string;
}


export interface GenomeContentStrategyData {
  id: string;
  businessId: string;
  pillars: string[];
  cadence?: string | null;
  formats: string[];
  distributionChannels: string[];
  contentGoals: Record<string, unknown>;
  confidence: number;
  sourceModule?: string | null;
  sourceEntityType?: string | null;
  sourceEntityId?: string | null;
  createdAt: string;
  updatedAt: string;
}


export interface GenomeMarketingGrowthChannelMixItem {
  channelKey: string;
  label: string;
  channelType: 'owned' | 'earned' | 'paid';
  sharePercent: number;
  status: 'ACTIVE' | 'TESTING' | 'PAUSED' | 'DEPRECATED';
}


export interface GenomeMarketingGrowthSnapshotData {
  id: string;
  businessId: string;
  period?: string | null;
  channelMix: GenomeMarketingGrowthChannelMixItem[];
  leadVolumeEstimate?: number | null;
  blendedCac?: number | null;
  contentConsistencyScore: number;
  channelDiversificationScore: number;
  funnelConversionEstimate?: number | null;
  overallRisk: GenomeMarketingGrowthRiskLevel;
  missingInputs: string[];
  warnings: GenomeMarketingGrowthWarning[];
  recommendations: GenomeMarketingGrowthRecommendation[];
  signalsGeneratedAt?: string | null;
  recommendationsGeneratedAt?: string | null;
  computedAt: string;
}


export interface CreateGenomeGrowthChannelInput {
  key: string;
  label: string;
  channelType: 'owned' | 'earned' | 'paid';
  status?: 'ACTIVE' | 'TESTING' | 'PAUSED' | 'DEPRECATED';
  monthlyBudget?: number | null;
  currency?: string;
  targetCac?: number | null;
  targetConversionRate?: number | null;
  assumptions?: Record<string, unknown>;
  evidenceIds?: string[];
  confidence?: number;
  sourceModule?: string;
  sourceEntityType?: string;
  sourceEntityId?: string;
}


export interface UpdateGenomeGrowthChannelInput {
  label?: string;
  channelType?: 'owned' | 'earned' | 'paid';
  status?: 'ACTIVE' | 'TESTING' | 'PAUSED' | 'DEPRECATED';
  monthlyBudget?: number | null;
  currency?: string;
  targetCac?: number | null;
  targetConversionRate?: number | null;
  assumptions?: Record<string, unknown>;
  evidenceIds?: string[];
  confidence?: number;
}


export interface CreateGenomeContentStrategyInput {
  pillars: string[];
  cadence?: string;
  formats: string[];
  distributionChannels?: string[];
  contentGoals?: Record<string, unknown>;
  confidence?: number;
  sourceModule?: string;
  sourceEntityType?: string;
  sourceEntityId?: string;
}


export interface UpdateGenomeContentStrategyInput {
  pillars?: string[];
  cadence?: string | null;
  formats?: string[];
  distributionChannels?: string[];
  contentGoals?: Record<string, unknown>;
  confidence?: number;
}


export interface ListGenomeMarketingGrowthSnapshotsQuery {
  period?: string;
  riskLevel?: string;
  limit?: number;
}
