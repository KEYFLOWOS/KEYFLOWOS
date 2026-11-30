export type EpistemicTag = 'VERIFIED' | 'UNVERIFIED' | 'NEEDS_YOUR_DECISION';

export type SuccessComparator = 'GTE' | 'LTE' | 'EQ' | 'BOOL_TRUE';
export type VariableEvaluationStatus = 'GREEN' | 'BREACHED' | 'MISSING' | 'STALE';
export type OutcomeOverallStatus = 'GREEN' | 'BREACHED' | 'UNVERIFIED' | 'NEEDS_DECISION';

export interface SuccessVariableInput {
  key: string;
  label: string;
  sourceRef: string;
  ownerId: string;
  comparator: SuccessComparator;
  threshold: number | boolean;
  observedValue: number | boolean | null;
  observedAt: string | null;
  stalenessWindowHours: number;
  weightBps: number;
  critical: boolean;
  requiresHumanDecision?: boolean;
}

export interface EvaluatedSuccessVariable {
  key: string;
  label: string;
  sourceRef: string;
  ownerId: string;
  status: VariableEvaluationStatus;
  epistemicTag: EpistemicTag;
  critical: boolean;
  weightBps: number;
  detail: string;
}

export interface EvaluateSuccessEquationInput {
  outcomeName: string;
  minPassScorePct: number;
  variables: SuccessVariableInput[];
}

export interface SuccessEquationEvaluation {
  businessId: string;
  outcomeName: string;
  evaluatedAt: string;
  scorePct: number;
  minPassScorePct: number;
  overallStatus: OutcomeOverallStatus;
  overallEpistemicTag: EpistemicTag;
  canProceedAutonomously: boolean;
  variables: EvaluatedSuccessVariable[];
}

export type ObjectiveStatus =
  | 'OPEN'
  | 'RESEARCHING'
  | 'VERIFIED'
  | 'AWAITING_APPROVAL'
  | 'EXECUTED'
  | 'SCHEDULED_FOLLOWUP'
  | 'CLOSED';

export interface ObjectiveFactRecord {
  statement: string;
  epistemicTag: EpistemicTag;
  provenanceRef: string;
  verifiedAt: string;
}

export interface ObjectiveMemoryRecord {
  id: string;
  businessId: string;
  title: string;
  ownerId: string;
  status: ObjectiveStatus;
  nextStep: string;
  verifiedFacts: ObjectiveFactRecord[];
  openBlockers: string[];
  approvedBy: string | null;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy: string;
}

export interface CreateObjectiveInput {
  title: string;
  ownerId: string;
  nextStep: string;
  openBlockers?: string[];
}

export interface AdvanceObjectiveInput {
  status: ObjectiveStatus;
  nextStep: string;
  newFacts?: ObjectiveFactRecord[];
  openBlockers?: string[];
  approvedBy?: string | null;
}

export type DeliverableArtifactType =
  | 'COLLATED_CUSTOMER_PACK'
  | 'MONTHLY_BOARD_PACK'
  | 'CAMPAIGN_BRIEF'
  | 'HSSE_PREQUAL_PACK'
  | 'HR_WARNING_LETTER'
  | 'MANAGEMENT_ACCOUNTS_BRIEF';

export type DeliverableFormat = 'MARKDOWN' | 'CSV' | 'JSON_MANIFEST';

export interface DeliverableSectionInput {
  heading: string;
  body: string;
}

export interface BuildDeliverableArtifactInput {
  artifactType: DeliverableArtifactType;
  format: DeliverableFormat;
  title: string;
  sections: DeliverableSectionInput[];
}

export interface DeliverableArtifactRecord {
  id: string;
  businessId: string;
  artifactType: DeliverableArtifactType;
  format: DeliverableFormat;
  title: string;
  content: string;
  sha256Hex: string;
  phiScrubbed: boolean;
  createdAt: string;
  createdBy: string;
}

export type WatcherCadence = 'DAILY' | 'WEEKLY' | 'SLA_DAY_21' | 'EOD_1730' | 'EXPIRY_30D';
export type WatcherMode = 'READ_ONLY' | 'DRAFT_ONLY';

export interface RegisterScheduledWatcherInput {
  name: string;
  cadence: WatcherCadence;
  mode: WatcherMode;
  targetQuery: string;
  active?: boolean;
}

export interface ScheduledWatcherRecord {
  id: string;
  businessId: string;
  name: string;
  cadence: WatcherCadence;
  mode: WatcherMode;
  targetQuery: string;
  active: boolean;
  createdAt: string;
  createdBy: string;
}

export type CapabilityTier =
  | 'READ'
  | 'DRAFT'
  | 'PROPOSE_WITH_ROLLBACK'
  | 'EXECUTE_WITH_APPROVAL';

export interface EvaluateCapabilityActionInput {
  requestedTier: CapabilityTier;
  actionType: string;
  actorId: string;
  actorRole: string;
  epistemicStatus: EpistemicTag;
  promptText?: string | null;
  rollbackPlan?: string | null;
  payload?: Record<string, unknown>;
}

export interface CapabilityActionEvaluation {
  businessId: string;
  requestedTier: CapabilityTier;
  effectiveMaxTier: CapabilityTier;
  allowed: boolean;
  requiresHumanApproval: boolean;
  epistemicTag: EpistemicTag;
  clinicalRefusalCode: string | null;
  authorityReasons: string[];
}

export interface MicroDrillQuestionInput {
  id: string;
  prompt: string;
  expectedAnswerKey: string;
  submittedAnswerKey: string;
  remediationTopic: string;
}

export interface CreateAndScoreMicroDrillInput {
  topic: string;
  traineeId: string;
  passThresholdPct: number;
  questions: MicroDrillQuestionInput[];
}

export interface MicroDrillRecord {
  id: string;
  businessId: string;
  topic: string;
  traineeId: string;
  totalQuestions: number;
  correctCount: number;
  scorePct: number;
  passThresholdPct: number;
  passed: boolean;
  remediationTopics: string[];
  scoredAt: string;
  scoredBy: string;
}

export interface DeterministicKeyStore {
  version: 1;
  objectives: ObjectiveMemoryRecord[];
  artifacts: DeliverableArtifactRecord[];
  watchers: ScheduledWatcherRecord[];
  microDrills: MicroDrillRecord[];
}
