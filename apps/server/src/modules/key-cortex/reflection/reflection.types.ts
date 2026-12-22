/**
 * Shared types for KEY Cortex Reflection / Dream / Synthesis / Maintenance.
 */

export type ReflectionSessionType = 'reflection' | 'dream' | 'synthesis' | 'maintenance';
export type InsightType = 'pattern' | 'anomaly' | 'opportunity' | 'risk' | 'connection';
export type InsightPriority = 'low' | 'medium' | 'high' | 'critical';
export type HypothesisStatus = 'pending' | 'confirmed' | 'rejected' | 'expired';
export type TrendDirection = 'improving' | 'stable' | 'declining';

export interface ReflectionSession {
  id: string;
  type: ReflectionSessionType;
  startedAt: Date;
  durationMs: number;
  insights: ReflectionInsight[];
  actionsTaken: string[];
  businessId: string;
  metadata?: Record<string, unknown>;
}

export interface ReflectionInsight {
  id: string;
  type: InsightType;
  description: string;
  confidence: number; // 0–1
  dataPoints: string[];
  recommendedAction?: string;
  priority: InsightPriority;
  source?: string;
  createdAt: Date;
  validatedAt?: Date;
  validationOutcome?: 'confirmed' | 'rejected' | null;
  /** False for in-process-only entries (e.g., dreamJournal hypotheses not yet stored in DB). */
  persisted?: boolean;
}

export interface DreamHypothesis {
  id: string;
  description: string;
  sources: string[];
  confidence: number; // always low for dreams — high creativity
  creativityScore: number;
  status: HypothesisStatus;
  businessId: string;
  createdAt: Date;
  validatedAt?: Date;
  evidenceFor?: string[];
  evidenceAgainst?: string[];
  parentDreamId?: string;
}

export interface DecisionOutcome {
  decisionId: string;
  description: string;
  actionType: string;
  expectedOutcome: string;
  actualOutcome?: string;
  confidenceBefore: number;
  confidenceAfter: number;
  delta: number; // + = better, − = worse
  timeSinceDecisionMs: number;
}

export interface WeeklyInsightReport {
  period: string;
  totalReflections: number;
  totalDreams: number;
  hypothesesGenerated: number;
  hypothesesValidated: number;
  topInsights: ReflectionInsight[];
  userPreferenceUpdates: string[];
  dnaProposals: string[];
}

/* ─────────────────────────── Persistence ─────────────────────────── */

/**
 * Discriminators for records this layer stores in KeyCortexMemory.
 *
 * That model is reused deliberately: it already carries a `type`, a free-form
 * `value`, a confidence and the right indexes, so the learning loop became
 * durable without a schema migration. Adding tables to a production database
 * is the owner's decision, not a side effect of fixing a no-op.
 */
export const MEMORY_TYPE_SESSION = 'reflection_session';
export const MEMORY_TYPE_HYPOTHESIS = 'dream_hypothesis';


/** Maximum in-process dream hypotheses retained per business (oldest dropped). */
export const MAX_DREAM_HYPOTHESES_PER_BUSINESS = 100;
