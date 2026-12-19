import { OutputCategory } from '../ai-quality';
import { TaskCategory, BudgetStatus } from '../model-gateway.service';
import { type ActorAuthorityLevel, type CanonicalOperationId, type EscalationEvidence } from '../llm-mechanism-registry';

/**
 * responseMode controls quality directive injection and output validation:
 * - 'user_text' (default): injects quality directives + validates output.
 *   Use for all user-facing AI text: chat, reports, documents, marketing copy, briefings.
 * - 'structured_json': skips quality directives and validation.
 *   Use ONLY when the system prompt demands strict machine-parseable JSON output
 *   (search parsers, command interpreters, data extractors) where formatting
 *   directives would corrupt the JSON schema and break downstream JSON.parse() calls.
 */
export type AiResponseMode = 'user_text' | 'structured_json';

export interface AiCallOptions {
  businessId: string;
  userId?: string;
  feature: CanonicalOperationId;
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>;
  model?: string;
  maxTokens?: number;
  temperature?: number;
  outputCategory?: OutputCategory;
  responseMode?: AiResponseMode;
  taskCategory?: TaskCategory;
  /** @deprecated Use responseMode: 'structured_json' instead */
  skipQualityDirectives?: boolean;
  /** U05-R1: Optional explicit escalation evidence; built from trusted registry + inputDigest when omitted. */
  escalationEvidence?: EscalationEvidence;
  /** U05-R1: Actor authority level bound into the authorization grant. */
  actorAuthority?: ActorAuthorityLevel;
  /** Optional untrusted operationId field — if supplied and unequal to feature, rejected fail-closed. */
  operationId?: string;
}

export interface AiCallResult {
  content: string;
  provider?: string;
  model?: string;
  usage: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
    creditsUsed: number;
    estimatedCost: number;
  };
}

export interface UsageSummary {
  currentPlan: string;
  creditsUsed: number;
  creditsLimit: number;
  creditsRemaining: number;
  isUnlimited: boolean;
  overageCredits: number;
  overageCost: number;
  overageCurrency: string;
  totalEstimatedCost: number;
  periodStart: Date;
  periodEnd: Date;
  byFeature: Array<{ feature: string; credits: number; calls: number; cost: number }>;
  budget?: BudgetStatus;
}

/**
 * Exported so a test can assert every feature passed to trackAndComplete has an
 * entry. An unmapped feature falls through to 'general' and is billed at the
 * top model rate without anyone choosing that, which is exactly how the entire
 * cortex background workload ended up on gpt-4o.
 */
export const FEATURE_TASK_MAP: Record<string, TaskCategory> = {
  flow_chat: 'tool-calling',
  plan_decompose: 'reasoning',
  intent_parse: 'classification',
  briefing: 'summarization',
  cash_flow_forecast: 'reasoning',
  business_model: 'reasoning',
  seo_score: 'extraction',
  simulate: 'reasoning',
  chat: 'general',
  profile_interview: 'extraction',
  // Both arrived with integration/2026-07-consolidation and spend money without
  // declaring what kind of work they are, so they fell through to 'general' and
  // were billed at gpt-4o rates that nobody chose. Both pull structured fields
  // out of free text, which is what 'extraction' already covers.
  genome_extraction: 'extraction',
  genesis_idea_extraction: 'extraction',
  genome_chat: 'extraction',
  call_script: 'content-generation',
  contract_clause_extract: 'extraction',
  strategic_dashboard: 'reasoning',
  revenue_forecast: 'reasoning',
  profitability: 'reasoning',
  pricing_advisor: 'reasoning',
  seasonal_patterns: 'reasoning',
  opportunities: 'reasoning',
  risks: 'reasoning',
  weekly_plan: 'reasoning',
  crm_insight: 'summarization',
  crm_churn_risk: 'classification',
  crm_search: 'extraction',
  commerce_analyze: 'reasoning',
  ai_reminder: 'content-generation',
  ai_pricing: 'reasoning',
  schedule_optimizer: 'reasoning',
  no_show_predictor: 'classification',
  campaign_content: 'content-generation',
  marketing_strategy: 'reasoning',
  draft_followup_message: 'content-generation',
  draft_campaign_bundle: 'content-generation',
  draft_payment_reminder: 'content-generation',
  draft_storefront_copy: 'content-generation',
  draft_project_update: 'content-generation',
  intro_draft: 'content-generation',
  need_match: 'reasoning',
  relationship_insights: 'reasoning',
  seo_content_brief: 'content-generation',
  seo_gap_analysis: 'reasoning',
  growth_insight: 'reasoning',
  // Tracked modalities
  conversation_handle: 'classification',
  document_extract: 'extraction',
  calendar_suggest: 'analysis',
  semantic_embedding: 'extraction',
  vision_extract: 'extraction',
  vision_product: 'extraction',
  vision_contact: 'extraction',
  audio_tts: 'content-generation',
  audio_stt: 'extraction',
  flow_chat_stream: 'tool-calling',
  feedback_loop: 'analysis',
  pattern_detect: 'analysis',
  profile_intel: 'extraction',
  storefront_intel: 'reasoning',
  calendar_insight: 'analysis',
  revenue_action: 'reasoning',
  note_summarize: 'summarization',
  automation_generate: 'tool-calling',

  // ─── Cortex background work ────────────────────────────────────────────────
  //
  // None of these were mapped, so resolveTaskCategory fell through to 'general'
  // — which the balanced routing table points at gpt-4o, the most expensive
  // model available. They are the highest-VOLUME calls in the system by a wide
  // margin (reflection alone can make 21 per business per tick, and it ticks
  // every 30 minutes), and not one of them is a reasoning task: they rank,
  // classify and summarise, which is exactly what the map already sends to
  // gpt-4o-mini for sixty other features.
  //
  // gpt-4o vs gpt-4o-mini is roughly 12x on input and 9x on output, so this
  // costs nothing in behaviour and removes most of the background bill.
  //
  // A feature absent from this map is silently billed at the top rate, which is
  // why the omission was invisible. `ai-usage-feature-coverage.spec.ts` now
  // asserts every feature string passed to trackAndComplete appears here.
  'reflection-rank': 'analysis',
  'reflection-outcome': 'classification',
  'dream-connections': 'analysis',
  // Left on the expensive tier deliberately: hypothesis generation is the one
  // place where output quality is the whole point, and it runs twice per
  // business per night rather than 48 times a day.
  'dream-hypotheses': 'creative',
  'synthesis-report': 'summarization',
  'intuition-semantic': 'analysis',
  'intuition-anomaly-explain': 'analysis',

  // Ideation. Kept on the expensive tier on purpose — this is the one place
  // where the quality of the output IS the product, and each runs once a day
  // rather than on a 10- or 30-minute sweep. The cost lever here is how many
  // techniques get invoked per run, not which model answers them.
  'creativity-strategy': 'creative',
  'creativity-lateral': 'creative',
  'creativity-combination': 'creative',
  'creativity-inversion': 'creative',
  'creativity-analogy': 'creative',
  'creativity-constraint-removal': 'creative',
  'creativity-extreme-users': 'creative',
  'creativity-trend-riding': 'creative',
  'creativity-problem-first': 'creative',

  // Interpreting a user's phrasing into a structured intent. Classification by
  // any other name, and previously billed as open-ended reasoning.
  key_flow_interpret: 'classification',
  key_delegation_interpret: 'classification',
  key_calendar_interpret: 'classification',

  // ── Unmapped, and therefore billed at the top model rate ──────────────────
  //
  // Found 2026-08-10 by reading production rather than the code. A feature
  // absent from this map resolves to 'general', and DEFAULT_ROUTING_TABLE sends
  // 'general' to gpt-4o — the most expensive model available. Measured there:
  //
  //   financial_weekly_briefing   2 calls   1,741 tokens/call   gpt-4o
  //   revenue_briefing            2 calls     422 tokens/call   gpt-4o
  //
  // Both are summarisation. gpt-4o vs gpt-4o-mini is roughly 12x on input and
  // 9x on output, so this costs nothing in behaviour and removes the premium.
  //
  // The other three below appear in the usage table and in NO map at all, which
  // is how they escaped ai-usage-feature-coverage.spec.ts: they are recorded
  // through a path that does not go via trackAndComplete.
  financial_weekly_briefing: 'summarization',
  revenue_briefing: 'summarization',
  flow_seo_remediation: 'reasoning',
  flow_draft_ticket_reply: 'content-generation',
  crm_conversation_analyze: 'analysis',
  key_inbox_classify: 'classification',

  key_inbox_intelligence: 'analysis',
  key_inbox_brief: 'summarization',
  calendar_action_intelligence: 'analysis',
  blueprint_onboarding: 'extraction',

  // There is a dedicated category for this; it was falling through to general.
  emotion_detection: 'emotion-analysis',

  // Genuinely multi-step reasoning, and named so deliberately rather than by
  // omission.
  reasoning_engine: 'reasoning',
};
