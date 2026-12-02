/**
 * PLAN-TABLE (D-160, D-161): lib/plan-table.ts is the web's one copy of the
 * server plan table. This pins every field of it to the server source
 * (apps/server/src/modules/subscriptions/plans.ts), including the ones the
 * pages do not render today (feature keys, categories, types, category
 * labels), so the copy cannot drift from what plan-limit.guard enforces.
 * The render tests (pricing-plan-table, billing-tab-plan-table) pin what the
 * pages show from it.
 */
import { describe, it, expect } from "vitest";
import {
  PLANS,
  FEATURE_REGISTRY,
  FEATURE_CATEGORIES,
  TRIAL_DURATION_DAYS,
  AI_OVERAGE_RATE_TTD,
  AI_OVERAGE_RATE_USD,
} from "../../../../server/src/modules/subscriptions/plans";
import * as planTable from "../plan-table";
import { PLAN_TABLE, PLAN_TIERS, PLAN_FEATURES, PLAN_FEATURE_CATEGORIES } from "../plan-table";

describe("lib/plan-table.ts is the server plan table (PLAN-TABLE web)", () => {
  it("[PT-W08] plans: the same tiers, names, taglines, prices, popular flag and feature lines", () => {
    expect([...PLAN_TIERS]).toEqual(Object.keys(PLANS));
    for (const id of PLAN_TIERS) {
      const { name, tagline, priceTTD, priceUSD, popular, features } = PLANS[id];
      expect(PLAN_TABLE[id]).toEqual({ id, name, tagline, priceTTD, priceUSD, ...(popular ? { popular } : {}), features });
    }
  });

  it("[PT-W09] feature registry and categories: the same rows, in order, with the same value per plan", () => {
    expect(PLAN_FEATURES).toEqual(
      FEATURE_REGISTRY.map(({ key, label, category, type, tiers }) => ({ key, label, category, type, tiers })),
    );
    expect(PLAN_FEATURE_CATEGORIES).toEqual(
      Object.fromEntries(Object.entries(FEATURE_CATEGORIES).map(([k, v]) => [k, { label: v.label }])),
    );
  });
});

/**
 * Round 2 (review PTW-4, PTW-6): the trial length the pages show and the AI
 * overage rate the billing tab's AI History shows are the server's
 * TRIAL_DURATION_DAYS and AI_OVERAGE_RATE_TTD/USD (what subscriptions.service
 * and ai-usage.service charge), held once in lib/plan-table.ts.
 */
describe("lib/plan-table.ts carries the server's trial length and overage rate (PLAN-TABLE web, round 2)", () => {
  it("[PT-W16] TRIAL_DAYS and AI_OVERAGE_RATE are the server's", () => {
    const { TRIAL_DAYS, AI_OVERAGE_RATE } = planTable as Record<string, unknown>;
    expect(TRIAL_DAYS).toBe(TRIAL_DURATION_DAYS);
    expect(AI_OVERAGE_RATE).toEqual({ TTD: AI_OVERAGE_RATE_TTD, USD: AI_OVERAGE_RATE_USD });
  });
});
