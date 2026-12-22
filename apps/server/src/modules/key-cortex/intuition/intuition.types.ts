/**
 * Shared types for KEY Cortex Intuition / Weak Signal Engine.
 */

export type SignalTrend = 'emerging' | 'strengthening' | 'weakening' | 'confirmed' | 'faded';
export type ImpactLevel = 'low' | 'medium' | 'high' | 'critical';
export type SignalCategory = 'linguistic' | 'behavioral' | 'temporal' | 'cross-domain' | 'network' | 'operational';

export interface WeakSignal {
  id: string;
  description: string;
  sources: string[];
  confidence: number; // 0–1
  trend: SignalTrend;
  potentialImpact: ImpactLevel;
  recommendedInvestigation: string;
  detectedAt: Date;
  category: SignalCategory;
  score: number; // composite ranking score
  evidence: SignalEvidence[];
  businessId: string;
  validatedAt?: Date;
  validationOutcome?: 'confirmed' | 'rejected' | null;
  relatedSignals?: string[]; // IDs of related signals
}

export interface SignalEvidence {
  source: string;
  detail: string;
  timestamp: Date;
  strength: number; // 0–1
}

export interface PatternMatch {
  id: string;
  pattern: string;
  instances: string[];
  currentMatch: number; // 0–1
  prediction: string;
  timeHorizon: string;
  confidence: number;
  matchedEntity: string; // customer ID, product ID, etc.
  matchedEntityType: string; // 'customer' | 'product' | 'campaign' | 'team'
  precursors: PrecursorMatch[];
  riskScore: number; // 0–1 composite
}

export interface PrecursorMatch {
  name: string;
  description: string;
  matchScore: number; // 0–1 how closely current matches historical
  historicalFrequency: number; // % of churned customers showing this
  severity: ImpactLevel;
}

export interface RevenueAnomaly {
  id: string;
  type: 'spike' | 'drop' | 'shift' | 'stagnation';
  metric: string;
  expectedValue: number;
  actualValue: number;
  variance: number; // percentage
  period: string;
  explanation?: string;
  crossReferences?: string[]; // related anomalies
  confidence: number;
  detectedAt: Date;
}

export interface OperationalStressSignal {
  id: string;
  metric: string;
  currentValue: number;
  baselineValue: number;
  deviation: number; // percentage from baseline
  threshold: number;
  status: 'healthy' | 'elevated' | 'critical' | 'breaking';
  recommendation: string;
  detectedAt: Date;
}

export function stableSignalId(...parts: Array<string | undefined>): string {
  return parts
    .filter((p): p is string => !!p)
    .map((p) => p.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, ''))
    .join(':');
}
