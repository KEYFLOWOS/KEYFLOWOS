/**
 * Shared types for KEY Cortex Creativity & Innovation Engine.
 */

export type CreativeCategory = 'product' | 'marketing' | 'operations' | 'pricing' | 'partnership' | 'automation' | 'strategy';
export type IdeaStatus = 'generated' | 'pending' | 'implemented' | 'rejected' | 'validated' | 'experimenting';
export type CreativityTechnique =
  | 'combination'
  | 'inversion'
  | 'analogy'
  | 'constraint_removal'
  | 'extreme_users'
  | 'trend_riding'
  | 'problem_first';

export interface CreativeIdea {
  id: string;
  title: string;
  description: string;
  category: CreativeCategory;
  novelty: number; // 0–1 how unique?
  feasibility: number; // 0–1 can we actually do this?
  estimatedImpact: number; // 0–1 potential business impact
  implementationSteps: string[];
  risks: string[];
  requiredResources: string[];
  inspiration: string; // what sparked this idea
  technique: CreativityTechnique;
  businessId: string;
  status: IdeaStatus;
  score: number; // novelty × feasibility × impact
  generatedAt: Date;
  implementedAt?: Date;
  feedback?: string;
  tags: string[];
}

/** KeyCortexMemory discriminator for persisted creative ideas. */

export interface BrainstormResult {
  prompt: string;
  ideas: CreativeIdea[];
  themes: string[];
  wildcards: CreativeIdea[];
  favorites: CreativeIdea[];
  techniquesUsed: CreativityTechnique[];
  totalIdeasGenerated: number;
  sessionId: string;
  generatedAt: Date;
}

export interface LateralRefame {
  originalProblem: string;
  reframe: string;
  reframeDescription: string;
  solutions: CreativeIdea[];
}

export interface TrendOpportunity {
  trend: string;
  description: string;
  relevance: number;
  actionIdeas: string[];
  timeframe: string;
}

/* ─────────────────────────── Service ─────────────────────────── */

