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
