/**
 * PLAN-TABLE (D-160 plans, D-161 plancopy): the plans as the web shows them.
 *
 * This is a COPY of the server plan table, apps/server/src/modules/subscriptions/plans.ts
 * (PLANS, FEATURE_REGISTRY, FEATURE_CATEGORIES), which is what plan-limit.guard
 * enforces and plan-table.integration.test.ts pins. The web cannot import that
 * file (it is server source, not a workspace package), and the public /pricing
 * page must render without a session or a round trip, so the values are
 * repeated here once and every page that shows a plan renders from this module:
 * /pricing, the billing tab (upgrade cards, plan comparison grid, AI History's
 * overage rate), the in-app upgrade modal and prompts, and sign-up's plan line.
 *
 * Do not edit a number or a line here on its own. Change plans.ts first.
 * lib/__tests__/plan-table-pin.test.ts pins every field of this copy to the
 * server table (PT-W08, PT-W09, PT-W16), and the render tests
 * (pricing-plan-table, billing-tab-plan-table, upgrade-modal-plan-table,
 * signup-plan-carry) read the server table directly, so both fail until this
 * copy, and what the pages render from it, says the same thing.
 */

export type PlanTier = "FREE" | "FLOW" | "KEYFLOW";

export const PLAN_TIERS: readonly PlanTier[] = ["FREE", "FLOW", "KEYFLOW"];

export interface PlanCopy {
  id: PlanTier;
  name: string;
  tagline: string;
  priceTTD: number;
  priceUSD: number;
  popular?: boolean;
  features: string[];
}

export const PLAN_TABLE: Record<PlanTier, PlanCopy> = {
  FREE: {
    id: "FREE",
    name: "Free",
    tagline: "Get started with the essentials",
    priceTTD: 0,
    priceUSD: 0,
    features: [
      "Up to 50 contacts",
      "5 invoices per month",
      "25 bookings per month",
      "1 staff member",
      "25 products/services",
      "Quotes & proposals",
      "Online store (cash & bank transfer)",
      "Public booking page",
      "WhatsApp sharing",
      "50 AI credits/month",
    ],
  },
  FLOW: {
    id: "FLOW",
    name: "Flow",
    tagline: "For growing businesses",
    priceTTD: 99,
    priceUSD: 15,
    popular: true,
    features: [
      "Up to 500 contacts",
      "Unlimited invoices",
      "100 bookings per month",
      "5 staff members",
      "100 products/services",
      "500 AI credits/month",
      "Quotes & proposals",
      "Recurring invoices",
      "5 automations",
      "Online store",
      "WhatsApp sharing",
    ],
  },
  KEYFLOW: {
    id: "KEYFLOW",
    name: "KEY Assistant",
    tagline: "KEY assistant for your business",
    priceTTD: 249,
    priceUSD: 39,
    features: [
      "Unlimited contacts",
      "Unlimited invoices",
      "Unlimited bookings",
      "Unlimited staff members",
      "Unlimited products/services",
      "Unlimited automations",
      "Quotes & proposals",
      "Recurring invoices",
      "Online store",
      "WhatsApp sharing",
      "KEY assistant (fair-use AI credits)",
      "Priority support",
    ],
  },
};

export type PlanFeatureCategory = "crm" | "commerce" | "bookings" | "ai" | "operations" | "platform";

export type PlanTierValue = number | boolean | string;

export interface PlanFeatureRow {
  key: string;
  label: string;
  category: PlanFeatureCategory;
  type: "limit" | "boolean";
  tiers: Record<PlanTier, PlanTierValue>;
}

export const PLAN_FEATURE_CATEGORIES: Record<PlanFeatureCategory, { label: string }> = {
  crm: { label: "CRM & Contacts" },
  commerce: { label: "Commerce & Invoicing" },
  bookings: { label: "Bookings & Calendar" },
  ai: { label: "KEY Assistant & Automations" },
  operations: { label: "Team & Operations" },
  platform: { label: "Platform & Support" },
};

/** FEATURE_REGISTRY: one row per feature, in the server's order, with each plan's value. */
export const PLAN_FEATURES: PlanFeatureRow[] = [
  { key: "contacts", label: "Contacts", category: "crm", type: "limit", tiers: { FREE: 50, FLOW: 500, KEYFLOW: "Unlimited" } },
  { key: "invoices", label: "Invoices", category: "commerce", type: "limit", tiers: { FREE: 5, FLOW: "Unlimited", KEYFLOW: "Unlimited" } },
  { key: "quotes", label: "Quotes & Proposals", category: "commerce", type: "boolean", tiers: { FREE: true, FLOW: true, KEYFLOW: true } },
  { key: "recurring_invoices", label: "Recurring Invoices", category: "commerce", type: "boolean", tiers: { FREE: false, FLOW: true, KEYFLOW: true } },
  { key: "products", label: "Products & Services", category: "commerce", type: "limit", tiers: { FREE: 25, FLOW: 100, KEYFLOW: "Unlimited" } },
  { key: "online_store", label: "Online Store", category: "commerce", type: "boolean", tiers: { FREE: true, FLOW: true, KEYFLOW: true } },
  { key: "whatsapp_sharing", label: "WhatsApp Sharing", category: "commerce", type: "boolean", tiers: { FREE: true, FLOW: true, KEYFLOW: true } },
  { key: "bookings", label: "Bookings", category: "bookings", type: "limit", tiers: { FREE: 25, FLOW: 100, KEYFLOW: "Unlimited" } },
  { key: "ai_credits", label: "KEY Credits", category: "ai", type: "limit", tiers: { FREE: 50, FLOW: 500, KEYFLOW: "Fair use" } },
  { key: "automations", label: "Playbook Automations", category: "ai", type: "limit", tiers: { FREE: 0, FLOW: 5, KEYFLOW: "Unlimited" } },
  { key: "staff", label: "Staff Members", category: "operations", type: "limit", tiers: { FREE: 1, FLOW: 5, KEYFLOW: "Unlimited" } },
  { key: "priority_support", label: "Priority Support", category: "platform", type: "boolean", tiers: { FREE: false, FLOW: false, KEYFLOW: true } },
];

/** What a KEYFLOW owner's AI allowance is called: the plan table's word, not "Unlimited". */
export const AI_FAIR_USE_LABEL = "Fair use";

/** TRIAL_DURATION_DAYS: the free trial on a paid plan, in days. */
export const TRIAL_DAYS = 1;

/** AI_OVERAGE_RATE_TTD / AI_OVERAGE_RATE_USD: the charge per AI credit used beyond the plan's allowance. */
export const AI_OVERAGE_RATE: Record<"TTD" | "USD", number> = { TTD: 2.5, USD: 0.35 };

/**
 * AI-USAGE-LABELS (FU-L-086, RND-B T6): human-readable labels for every AI
 * usage feature key recorded by the server (`AI_CREDIT_COSTS` plus
 * `UNPRICED_ACKNOWLEDGED` in apps/server/src/modules/subscriptions/plans.ts).
 * Pinned by lib/__tests__/plan-table-pin.test.ts ([PT-W17]) so new server
 * feature keys cannot ship as raw snake_case identifiers in AI History.
 */
export const AI_FEATURE_LABELS: Record<string, string> = {
  // Core priced features (AI_CREDIT_COSTS)
  chat: "AI Chat",
  briefing: "Daily Briefing",
  forecast: "Cash Flow Forecast",
  simulation: "What-If Simulator",
  report_narrative: "Report Narratives",
  seo_analysis: "SEO Analysis",
  email_draft: "Email Drafts",
  social_caption: "Caption Draft",
  crm_analysis: "CRM Analysis",
  contact_summary: "Contact Summary",
  ai_lead_score: "Lead Scoring",
  note_intelligence: "Note Insights",
  churn_detection: "Churn Detection",
  nl_search: "Natural-Language Search",
  ai_tags: "Smart Tagging",
  ai_prep_brief: "Meeting Prep Brief",
  crm_command: "CRM Assistant Action",
  campaign_intelligence: "Campaign Insights",
  storefront_advisor: "Storefront Advisor",
  onboarding_concierge: "Onboarding Guide",
  flow_chat: "KEY Workspace Chat",
  business_matching: "Business Matching",
  intro_draft: "Introduction Draft",
  need_match: "Need Matching",
  relationship_insights: "Relationship Insights",
  seo_content_brief: "SEO Content Brief",
  seo_gap_analysis: "SEO Gap Analysis",
  growth_insight: "Growth Insights",
  intent_parse: "Intent Parsing",
  document_extract: "Document Extraction",
  conversation_handle: "Conversation Reply",
  calendar_suggest: "Calendar Suggestion",
  semantic_embedding: "Memory Indexing",
  vision_extract: "Image Extraction",
  vision_product: "Product Image Scan",
  vision_contact: "Contact Card Scan",
  audio_tts: "Voice Synthesis",
  audio_stt: "Speech Transcription",
  flow_chat_stream: "KEY Streaming Chat",
  feedback_loop: "Feedback Analysis",
  pattern_detect: "Pattern Detection",
  profile_intel: "Profile Insights",
  storefront_intel: "Storefront Insights",
  calendar_insight: "Calendar Insights",
  revenue_action: "Revenue Action Suggestion",
  note_summarize: "Note Summary",
  automation_generate: "Workflow Draft",
  genome_extraction: "Business Profile Extraction",
  genesis_idea_extraction: "Business Idea Extraction",
  genome_chat: "Business Profile Chat",
  call_script: "Call Script Draft",
  financial_weekly_briefing: "Weekly Financial Briefing",
  revenue_briefing: "Revenue Briefing",
  momentum_recommendation: "Momentum Recommendation",
  // Background cognition (exempt from customer allowance, priced for visibility)
  "reflection-rank": "Reflection Ranking",
  "reflection-outcome": "Outcome Reflection",
  "intuition-semantic": "Semantic Recall",
  "intuition-anomaly-explain": "Anomaly Explanation",
  "dream-connections": "Insight Connections",
  "synthesis-report": "Synthesis Report",
  "dream-hypotheses": "Strategy Hypotheses",
  "creativity-strategy": "Strategic Ideation",
  "creativity-lateral": "Lateral Ideation",
  "creativity-combination": "Combinatorial Ideation",
  "creativity-inversion": "Inversion Ideation",
  "creativity-analogy": "Analogy Ideation",
  "creativity-constraint-removal": "Constraint-Removal Ideation",
  "creativity-extreme-users": "Edge-Case Ideation",
  "creativity-trend-riding": "Trend Ideation",
  "creativity-problem-first": "Problem-First Ideation",
  voice_realtime_session: "Realtime Voice Session",
  // Legacy / unpriced-acknowledged keys
  plan_decompose: "Plan Breakdown",
  cash_flow_forecast: "Cash Flow Forecast",
  business_model: "Business Model Review",
  seo_score: "SEO Score",
  simulate: "Scenario Simulation",
  profile_interview: "Profile Interview",
  contract_clause_extract: "Contract Clause Extraction",
  strategic_dashboard: "Strategic Overview",
  revenue_forecast: "Revenue Forecast",
  profitability: "Profitability Analysis",
  pricing_advisor: "Pricing Advisor",
  seasonal_patterns: "Seasonal Patterns",
  opportunities: "Opportunity Scan",
  risks: "Risk Assessment",
  weekly_plan: "Weekly Plan",
  crm_insight: "CRM Insight",
  crm_churn_risk: "Churn Risk Analysis",
  crm_search: "CRM Search",
  commerce_analyze: "Commerce Analysis",
  ai_reminder: "Reminder Draft",
  ai_pricing: "Pricing Suggestion",
  schedule_optimizer: "Schedule Optimizer",
  no_show_predictor: "No-Show Prediction",
  campaign_content: "Campaign Content",
  marketing_strategy: "Marketing Strategy",
  draft_followup_message: "Follow-Up Message Draft",
  draft_campaign_bundle: "Campaign Bundle Draft",
  draft_payment_reminder: "Payment Reminder Draft",
  draft_storefront_copy: "Storefront Copy Draft",
  draft_project_update: "Project Update Draft",
  key_flow_interpret: "Workflow Interpretation",
  key_delegation_interpret: "Delegation Interpretation",
  key_calendar_interpret: "Calendar Interpretation",
  key_inbox_classify: "Inbox Classification",
  key_inbox_intelligence: "Inbox Insights",
  key_inbox_brief: "Inbox Brief",
  calendar_action_intelligence: "Calendar Action Insights",
  blueprint_onboarding: "Blueprint Onboarding",
  emotion_detection: "Sentiment Detection",
  reasoning_engine: "Reasoning Analysis",
  flow_seo_remediation: "SEO Remediation",
  flow_draft_ticket_reply: "Support Reply Draft",
  crm_conversation_analyze: "Conversation Analysis",
};

const ACRONYMS = new Set(["ai", "crm", "seo", "tts", "stt", "nl", "key"]);

/** Human-readable label for any server AI usage feature key; never returns raw snake_case. */
export function formatAiFeatureLabel(feature: string): string {
  const known = AI_FEATURE_LABELS[feature];
  if (known) return known;
  return feature
    .split(/[_-]+/)
    .filter(Boolean)
    .map((word) => {
      const low = word.toLowerCase();
      if (ACRONYMS.has(low)) return low.toUpperCase();
      return low.charAt(0).toUpperCase() + low.slice(1);
    })
    .join(" ");
}

