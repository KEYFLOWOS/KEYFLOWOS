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
import { PLANS, FEATURE_REGISTRY, FEATURE_CATEGORIES } from "../../../../server/src/modules/subscriptions/plans";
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
