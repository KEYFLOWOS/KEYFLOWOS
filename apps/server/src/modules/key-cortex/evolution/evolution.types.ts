/**
 * Shared types for KEY Cortex Evolution & Genome Learning Engine.
 */

export interface InteractionPayload {
  query: string;
  recommendation: string;
  recommendationType: string;
  userAction: 'accepted' | 'rejected' | 'ignored';
  outcome?: string;
  outcomeValue?: number;
  metadata?: Record<string, unknown>;
}

export interface UserPreferenceProfile {
  userId: string;
  businessId: string;
  responseLength: 'short' | 'medium' | 'long';
  preferredTone: string;
  activeRecommendationTypes: string[];
  ignoredRecommendationTypes: string[];
  peakActivityHours: number[];
  preferredCommunicationStyle: string;
  acceptanceRate: number;
  totalInteractions: number;
  lastUpdated: Date;
}

export interface DetectedPattern {
  id: string;
  type: 'revenue' | 'conversion' | 'support' | 'engagement' | 'anomaly';
  description: string;
  confidence: number;
  dataPoints: number;
  timeRange: { start: Date; end: Date };
  recommendation?: string;
  severity?: 'low' | 'medium' | 'high';
}

export interface LearningReport {
  businessId: string;
  weekOf: string;
  narrative: string;
  stats: {
    newThingsLearned: number;
    recommendationAcceptanceRate: number;
    previousAcceptanceRate: number;
    newPatternsDetected: number;
    adjustmentsMade: number;
    totalInteractions: number;
  };
  patterns: DetectedPattern[];
  highlights: string[];
}

export interface DecisionExplanation {
  decisionId: string;
  timestamp: Date;
  recommendation: string;
  reasoning: string;
  dataUsed: Array<{ source: string; value: string }>;
  patternsConsidered: string[];
  confidence: number;
  alternativeRecommendations: string[];
}

// ── v3 Types: Genome-Evolution Unified Report ──

export interface GenomeDnaChange {
  section: string;
  metric: string;
  previousValue: number;
  currentValue: number;
  changePercent: number;
  influencedBy: string;
  timestamp: Date;
}

export interface RecommendationOutcome {
  recommendationId: string;
  title: string;
  category: string;
  timesSuggested: number;
  timesAccepted: number;
  timesRejected: number;
  acceptanceRate: number;
  genomeCorrelation: number;
}

export interface UnifiedReport {
  businessId: string;
  generatedAt: Date;
  period: { start: Date; end: Date };
  keyPreferences: {
    responseLength: string;
    preferredTone: string;
    acceptanceRate: number;
    totalInteractions: number;
    activeRecommendationTypes: string[];
  };
  genomeDnaChanges: GenomeDnaChange[];
  recommendationOutcomes: RecommendationOutcome[];
  patternDetections: DetectedPattern[];
  keyHighlights: string[];
  narrative: string;
  syncStatus: {
    lastSyncAt: Date | null;
    genomeConnected: boolean;
    dnaSectionsSynced: number;
    signalsCreated: number;
  };
}
