/**
 * KEY GENESIS (KEY-GENESIS-001) — Persistent Computational Self-Model Contracts.
 *
 * Pure zero-dependency TypeScript types shared across @keyflow/shared,
 * apps/server (KeyCortex self-model & genesis orchestrator), and apps/web
 * (Live Cognition Centre).
 */

export type SelfModelScope = 'PLATFORM' | 'TENANT';

export type SelfModelStateKind = 'HISTORICAL' | 'CURRENT' | 'PROPOSED';

export type AwarenessDimension =
  | 'STRUCTURAL'
  | 'SPATIAL'
  | 'TEMPORAL'
  | 'FUNCTIONAL'
  | 'OPERATIONAL'
  | 'CONSTITUTIONAL'
  | 'CAUSAL'
  | 'METACOGNITIVE';

export const ALL_AWARENESS_DIMENSIONS: readonly AwarenessDimension[] = Object.freeze([
  'STRUCTURAL',
  'SPATIAL',
  'TEMPORAL',
  'FUNCTIONAL',
  'OPERATIONAL',
  'CONSTITUTIONAL',
  'CAUSAL',
  'METACOGNITIVE',
]);

/** Belnap four-valued epistemic truth lattice (RD-023). */
export type EpistemicTruthValue = 'TRUE' | 'FALSE' | 'UNKNOWN' | 'CONFLICT';

export type FacetAvailability =
  | {
      status: 'available';
      entityCount: number;
      edgeCount: number;
      measuredAt: string;
    }
  | {
      status: 'unavailable';
      error: string;
      measuredAt: string;
    };

export interface SelfModelEntityRecord {
  entityKey: string;
  entityType:
    | 'NEST_MODULE'
    | 'CAPABILITY'
    | 'SPECIALIST_ENGINE'
    | 'CONSTITUTION_CLAUSE'
    | 'PRISMA_MODEL'
    | 'UI_SURFACE'
    | 'RUNTIME_BREAKER'
    | 'MISSION_PACKET'
    | 'EXTERNAL_AGENT';
  dimension: AwarenessDimension;
  label: string;
  sourcePath?: string | null;
  metadata: Record<string, unknown>;
}

export interface SelfModelEdgeRecord {
  fromKey: string;
  toKey: string;
  relationType:
    | 'DEPENDS_ON'
    | 'BLAST_RADIUS'
    | 'ENFORCED_BY'
    | 'VERIFIED_BY'
    | 'EXPOSES'
    | 'MONITORS'
    | 'BLOCKS';
  dimension: AwarenessDimension;
  metadata: Record<string, unknown>;
}

export interface EpistemicClaimRecord {
  subjectKey: string;
  predicate: string;
  truthValue: EpistemicTruthValue;
  claimedValue: unknown;
  confidence: number;
  provenanceUri: string;
  provenanceHash: string;
  observedAt: string;
  expiresAt?: string | null;
  conflictSources?: string[];
}

export interface CalibrationObservation {
  predictedProbability: number;
  actualOutcome: 0 | 1;
}

export interface CalibrationMetrics {
  sampleCount: number;
  brierScore: number | null;
  expectedCalibrationError: number | null;
  calibrationDriftDetected: boolean;
  autonomyDampingFactor: number;
  bins: Array<{
    binIndex: number;
    lowerBound: number;
    upperBound: number;
    count: number;
    avgConfidence: number;
    avgAccuracy: number;
  }>;
}

export interface IndependentReviewReceipt {
  receiptId: string;
  authorId: string;
  reviewerId: string;
  commitSha: string;
  verdict: 'CONFIRMED' | 'CHANGES_REQUESTED' | 'REJECTED';
  reviewedAt: string;
  evidenceUri: string;
  ciGreen: boolean;
}

export interface SelfModelSnapshotRecord {
  id?: string;
  scope: SelfModelScope;
  businessId: string | null;
  stateKind: SelfModelStateKind;
  version: number;
  commitSha: string;
  contentHash: string;
  parentHash: string | null;
  validFrom: string;
  validTo: string | null;
  recordedAt: string;
  facets: Record<AwarenessDimension, FacetAvailability>;
  unavailableFacets: AwarenessDimension[];
  entities: SelfModelEntityRecord[];
  edges: SelfModelEdgeRecord[];
  epistemicClaims: EpistemicClaimRecord[];
  calibration: CalibrationMetrics;
  createdBy: string;
  verifiedReceipt: IndependentReviewReceipt | null;
}

export interface SelfModelDiffResult {
  fromHash: string;
  toHash: string;
  fromVersion: number;
  toVersion: number;
  addedEntities: string[];
  removedEntities: string[];
  changedEntities: string[];
  addedEdges: string[];
  removedEdges: string[];
  epistemicTransitions: Array<{
    key: string;
    from: EpistemicTruthValue | null;
    to: EpistemicTruthValue | null;
  }>;
  unavailableFacetDelta: {
    newlyUnavailable: AwarenessDimension[];
    recovered: AwarenessDimension[];
  };
}

export type ConstitutionalTierStatus =
  | 'VERIFIED'
  | 'STALE'
  | 'UNVERIFIED'
  | 'DRIFTED'
  | 'NOT_APPLICABLE';

export interface ConstitutionClauseInput {
  ruleId: string;
  sourceKind?: string;
  mechanism?: string;
  plane?: string;
  status: string;
  productionFiles?: string[];
  proofSpecFiles?: string[];
  verificationKind?: string;
  notes?: string;
}

export interface RuntimeEvidenceContext {
  activeCommitSha: string;
  deployedCommitSha: string | null;
  ciVerdictCommitSha: string | null;
  ciGreen: boolean;
  runtimeProbes: Record<
    string,
    {
      commitSha: string;
      status: 'PASS' | 'FAIL';
      measuredAt: string;
      probeId: string;
    }
  >;
  measuredAt: string;
}

export interface ConstitutionalClauseBinding {
  ruleId: string;
  registryStatus: string;
  mechanism: string | null;
  plane: string | null;
  tiers: {
    STATIC_CODE: ConstitutionalTierStatus;
    CI_PROOF: ConstitutionalTierStatus;
    DEPLOYED_SHA: ConstitutionalTierStatus;
    RUNTIME_PROBE: ConstitutionalTierStatus;
  };
  overallStatus: ConstitutionalTierStatus;
  productionFileCount: number;
  proofSpecCount: number;
  driftReason: string | null;
}

export interface ConstitutionalBindingSummary {
  totalClauses: number;
  activeCommitSha: string;
  deployedCommitSha: string | null;
  measuredAt: string;
  countsByTier: {
    STATIC_CODE: Record<ConstitutionalTierStatus, number>;
    CI_PROOF: Record<ConstitutionalTierStatus, number>;
    DEPLOYED_SHA: Record<ConstitutionalTierStatus, number>;
    RUNTIME_PROBE: Record<ConstitutionalTierStatus, number>;
  };
  driftedRuleIds: string[];
  unverifiedRuntimeRuleIds: string[];
  bindings: ConstitutionalClauseBinding[];
}
