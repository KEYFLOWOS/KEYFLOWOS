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
  AI_CREDIT_COSTS,
} from "../../../../server/src/modules/subscriptions/plans";
import { forbiddenPlanCopyIn } from "@/test/plan-copy";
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

describe("AI-USAGE-LABELS (FU-L-086, RND-B T6): every priced AI feature key has a human label", () => {
  it("[PT-W17] AI_FEATURE_LABELS covers every key in server AI_CREDIT_COSTS with no raw key or forbidden copy", () => {
    const labels = (planTable as Record<string, unknown>).AI_FEATURE_LABELS as Record<string, string> | undefined;
    expect(labels, "plan-table.ts must export AI_FEATURE_LABELS").toBeDefined();

    const missing = Object.keys(AI_CREDIT_COSTS).filter((k) => !labels?.[k]?.trim());
    expect(missing, "every AI_CREDIT_COSTS key must have a human-readable label").toEqual([]);

    for (const [key, label] of Object.entries(labels ?? {})) {
      expect(label, `label for ${key} must not contain raw underscores`).not.toContain("_");
      expect(forbiddenPlanCopyIn(label), `label for ${key} ("${label}") must not match FORBIDDEN_PLAN_COPY`).toEqual([]);
    }
  });
});

describe("sign-up names the paid plans as the plan table does", () => {
  it("PT-SIGNUP: the sign-up page's PRICING_PLANS literals equal the plan table's names", async () => {
    // Sign-up writes the two names as literals so the auth copy census reads only approved copy
    // (auth-pages-cases R4-1); this pins them to the table so they cannot drift.
    const { readFileSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const src = readFileSync(resolve(__dirname, "../../app/auth/signup/page.tsx"), "utf8");
    const m = src.match(/const PRICING_PLANS: Record<string, string> = \{ FLOW: "([^"]+)", KEYFLOW: "([^"]+)" \};/);
    expect(m, "sign-up declares PRICING_PLANS as two literals").not.toBeNull();
    expect(m![1]).toBe(PLAN_TABLE.FLOW.name);
    expect(m![2]).toBe(PLAN_TABLE.KEYFLOW.name);
  });
});
