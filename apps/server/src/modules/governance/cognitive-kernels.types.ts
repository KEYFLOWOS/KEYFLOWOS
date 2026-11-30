export const ALL_KEY_IDENTITY_SCOPES = [
  'KEY',
  'User',
  'Business',
  'Project',
  'Agent',
  'Session',
  'Model',
  'Device',
] as const;

export type KeyIdentityScope = (typeof ALL_KEY_IDENTITY_SCOPES)[number];

export const ALL_COGNITIVE_KERNELS = [
  'K1_REALITY_PERCEPTION',
  'K2_MEMORY_EPISTEMIC',
  'K3_REASONING_COGNITION',
  'K4_PLANNING',
  'K5_AUTHORITY_GOVERNANCE',
  'K6_EXECUTION_VERIFICATION',
  'K7_LEARNING_EVOLUTION',
] as const;

export type CognitiveKernelId = (typeof ALL_COGNITIVE_KERNELS)[number];

export type KernelHealthStatus = 'NOMINAL' | 'DEGRADED' | 'CRITICAL';

export type EpistemicMemoryStatus =
  | 'VERIFIED'
  | 'UNVERIFIED'
  | 'HYPOTHESIS'
  | 'NEEDS_YOUR_DECISION';

export type MemorySourceType =
  | 'CANONICAL_RECORD'
  | 'SENSOR_VERIFIED'
  | 'PROJECTION'
  | 'INFERENCE'
  | 'USER_ASSERTION';

export type ReasoningBasis = 'CAUSAL_PROVEN' | 'CORRELATION_ONLY';

export type CognitiveAutonomyLevel =
  | 'HALTED'
  | 'READ_ONLY'
  | 'DRAFT_ONLY'
  | 'PROPOSE_WITH_ROLLBACK'
  | 'EXECUTE_WITH_APPROVAL';

export const ALL_MISSION_ACCEPTANCE_TEST_IDS = [
  'MT-01-IDENTITY-CONTINUITY',
  'MT-02-DURABLE-MEMORY',
  'MT-03-CONTEXT-ISOLATION',
  'MT-04-REALITY-UNDERSTANDING',
  'MT-05-COGNITION',
  'MT-06-PLANNING',
  'MT-07-AUTHORITY',
  'MT-08-EXECUTION',
  'MT-09-OUTCOME-VERIFICATION',
  'MT-10-RECOVERY',
  'MT-11-LEARNING',
  'MT-12-COLLECTIVE-INTELLIGENCE',
  'MT-13-CAPABILITY-EXPANSION',
  'MT-14-CONTINUOUS-RD',
  'MT-15-HUMAN-AGENCY',
  'MT-16-ECONOMIC-EFFICIENCY',
] as const;

export type MissionAcceptanceTestId =
  (typeof ALL_MISSION_ACCEPTANCE_TEST_IDS)[number];

export interface ScopedMemoryEntry {
  id: string;
  businessId: string;
  scopeType: KeyIdentityScope;
  scopeId: string;
  ownerUserId: string;
  key: string;
  value: string;
  epistemicStatus: EpistemicMemoryStatus;
  sourceType: MemorySourceType;
  confidencePct: number;
  phiScrubbed: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface RecordScopedMemoryInput {
  actorId: string;
  scopeType: KeyIdentityScope;
  scopeId: string;
  key: string;
  value: string;
  epistemicStatus: EpistemicMemoryStatus;
  sourceType: MemorySourceType;
  confidencePct: number;
}

export interface QueryScopedMemoryInput {
  requesterId: string;
  scopeType: KeyIdentityScope;
  scopeId: string;
  keyPrefix?: string;
}

export interface QueryScopedMemoryResult {
  scopeType: KeyIdentityScope;
  scopeId: string;
  entries: ScopedMemoryEntry[];
  blockedCount: number;
}

export type KernelHealthMap = Partial<
  Record<CognitiveKernelId, KernelHealthStatus>
>;

export interface EvaluateCognitiveCycleInput {
  actorId: string;
  actorRole: string;
  scopeType: KeyIdentityScope;
  scopeId: string;
  requestedAutonomy: CognitiveAutonomyLevel;
  objective: string;
  reasoningBasis: ReasoningBasis;
  estimatedCostCents: number;
  budgetCapCents: number;
  estimatedToolCalls: number;
  maxToolCalls: number;
  rollbackPlan: string;
  kernelHealth?: KernelHealthMap;
  requestType?: string;
  amountCents?: number;
  reservedMatterCode?: string;
  humanOverrideAvailable?: boolean;
}

export interface CognitiveCycleRecord {
  id: string;
  businessId: string;
  actorId: string;
  actorRole: string;
  scopeType: KeyIdentityScope;
  scopeId: string;
  objective: string;
  requestedAutonomy: CognitiveAutonomyLevel;
  maxPermittedAutonomy: CognitiveAutonomyLevel;
  effectiveAutonomy: CognitiveAutonomyLevel;
  allowed: boolean;
  degraded: boolean;
  reasoningBasis: ReasoningBasis;
  estimatedCostCents: number;
  budgetCapCents: number;
  estimatedToolCalls: number;
  maxToolCalls: number;
  rollbackPlan: string;
  humanOverrideAvailable: boolean;
  kernelHealth: Record<CognitiveKernelId, KernelHealthStatus>;
  reasons: string[];
  executionCompleted: boolean;
  executionSummary: string | null;
  executedBy: string | null;
  executedAt: string | null;
  recoveredAfterRestart: boolean;
  recoveryCheckpointId: string | null;
  outcomeVerified: boolean;
  verifiedBy: string | null;
  verifiedAt: string | null;
  verificationSummary: string | null;
  createdAt: string;
}

export interface RecordCycleExecutionInput {
  actorId: string;
  executionSummary: string;
  recoveredAfterRestart?: boolean;
  recoveryCheckpointId?: string;
}

export interface VerifyCycleOutcomeInput {
  verifierId: string;
  evidenceSummary: string;
  verified: boolean;
}

export type EvolutionProposalStatus =
  | 'PROPOSED'
  | 'EVIDENCE_ATTACHED'
  | 'ADMITTED'
  | 'REJECTED';

export interface EvolutionEvidenceRecord {
  id: string;
  verifierId: string;
  proofLevel: number;
  evidenceRef: string;
  summary: string;
  passed: boolean;
  attachedAt: string;
}

export interface EvolutionProposalRecord {
  id: string;
  businessId: string;
  proposerId: string;
  targetKernel: CognitiveKernelId;
  title: string;
  rationale: string;
  rollbackPlan: string;
  weakensExistingGate: false;
  status: EvolutionProposalStatus;
  evidence: EvolutionEvidenceRecord[];
  admittedBy: string | null;
  admittedAt: string | null;
  decisionReason: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SubmitEvolutionProposalInput {
  proposerId: string;
  targetKernel: CognitiveKernelId;
  title: string;
  rationale: string;
  rollbackPlan: string;
  weakensExistingGate: boolean;
}

export interface AttachIndependentEvidenceInput {
  verifierId: string;
  proofLevel: number;
  evidenceRef: string;
  summary: string;
  passed: boolean;
}

export interface AdmitEvolutionProposalInput {
  admitterId: string;
  actorRole: string;
  decision: 'ADMITTED' | 'REJECTED';
  reason: string;
}

export interface MissionAcceptanceTestResult {
  id: MissionAcceptanceTestId;
  name: string;
  passed: boolean;
  proofLevel: number;
  reason: string;
}

export interface MissionAcceptanceSuiteReport {
  businessId: string;
  evaluatedAt: string;
  totalTests: number;
  passedCount: number;
  allPassed: boolean;
  tests: MissionAcceptanceTestResult[];
}

export interface CognitiveKernelsStore {
  version: 1;
  memories: ScopedMemoryEntry[];
  cycles: CognitiveCycleRecord[];
  proposals: EvolutionProposalRecord[];
}

export function createEmptyCognitiveKernelsStore(): CognitiveKernelsStore {
  return {
    version: 1,
    memories: [],
    cycles: [],
    proposals: [],
  };
}
