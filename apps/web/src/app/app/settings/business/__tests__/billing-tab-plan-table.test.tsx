/**
 * PLAN-TABLE (D-160 plans, D-161 plancopy), web half: the billing tab
 * (/app/settings/billing) and its plan comparison sell exactly what the server
 * plan table gives, and nothing that is off.
 *
 * WHY: the server plan table (apps/server/src/modules/subscriptions/plans.ts,
 * pinned by plan-table.integration.test.ts PT-01..06) was corrected on main,
 * but the tab kept hand-typed copies: the KEYFLOW upgrade card promised
 * "Unlimited everything", "Unlimited AI credits", "AI Autopilot" and "All AI
 * features"; the comparison grid gave FREE 10 invoices, 20 bookings and 10
 * products (the table gives 5, 25 and 25) and listed features no plan has
 * (custom AI prompts, financial copilot, community support); and a KEYFLOW
 * owner's AI credits card said "Unlimited" where the table says "Fair use".
 * KEY is switched off for v1 (KEY stage 1, Contained) and outbound AI actions
 * are pinned off (D-384, D-389).
 *
 * The dashboard stub is built from the server's own PLANS and FEATURE_REGISTRY
 * the way SubscriptionsService.getBillingDashboard builds it, and every
 * expectation is read from them, so a change to the plan table that the tab
 * does not follow fails here. Only `fetch` and the toast are stubbed.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
import { BillingTab } from "../billing-tab";
import {
  PLANS,
  FEATURE_REGISTRY,
  FEATURE_CATEGORIES,
  AI_OVERAGE_RATE_TTD,
  AI_OVERAGE_RATE_USD,
} from "../../../../../../../server/src/modules/subscriptions/plans";
import { forbiddenPlanCopyIn } from "@/test/plan-copy";

vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), {
    success: vi.fn(), error: vi.fn(), message: vi.fn(),
    warning: vi.fn(), info: vi.fn(), loading: vi.fn(), dismiss: vi.fn(),
  }),
  Toaster: () => null,
}));

type Tier = "FREE" | "FLOW" | "KEYFLOW";
const TIERS: Tier[] = ["FREE", "FLOW", "KEYFLOW"];
const BUSINESS = "biz_plan_table";

function jsonResponse(status: number, body: unknown): Response {
  const text = JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 200 ? "OK" : "Not Found",
    json: async () => JSON.parse(text) as unknown,
    text: async () => text,
  } as unknown as Response;
}

/** The billing-dashboard body for `tier`, shaped as getBillingDashboard shapes it. */
function dashboardFor(tier: Tier) {
  const plan = PLANS[tier];
  const uncapped = (v: unknown) => v === "Unlimited" || v === "Fair use";
  const aiLimit = plan.limits.aiCreditsPerMonth;
  return {
    plan: { id: tier, name: plan.name, tagline: plan.tagline, status: "ACTIVE", trialExpired: false, subscription: null },
    billing: { totalMonthlyCost: 0, currency: "TTD", breakdown: [], periodStart: "2026-12-01", periodEnd: "2026-12-31", nextBillingDate: null },
    aiUsage: {
      creditsUsed: 3, creditsLimit: aiLimit, creditsRemaining: aiLimit === -1 ? -1 : aiLimit - 3,
      isUnlimited: aiLimit === -1, overageCredits: 0, overageCost: 0, overageCurrency: "TTD",
      estimatedApiCost: 0, byFeature: [],
    },
    resourceUsage: FEATURE_REGISTRY.filter((f) => f.type === "limit" && f.billable).map((f) => {
      const v = f.tiers[tier];
      const limit = uncapped(v) ? -1 : typeof v === "number" ? v : 0;
      return {
        key: f.key, label: f.label, description: f.description, category: f.category,
        current: 0, limit, isUnlimited: limit === -1, percent: 0, atLimit: limit === 0, nearLimit: false,
      };
    }),
    featureAccess: FEATURE_REGISTRY.filter((f) => f.type === "boolean").map((f) => ({
      key: f.key, label: f.label, description: f.description, category: f.category,
      hasAccess: !!f.tiers[tier],
      availableFrom: !f.tiers.FREE && f.tiers.FLOW ? "FLOW" : !f.tiers.FREE && !f.tiers.FLOW ? "KEYFLOW" : "FREE",
    })),
    featureMatrix: FEATURE_REGISTRY.map((f) => ({
      key: f.key, label: f.label, description: f.description, category: f.category, type: f.type,
      FREE: f.tiers.FREE, FLOW: f.tiers.FLOW, KEYFLOW: f.tiers.KEYFLOW,
    })),
    categories: FEATURE_CATEGORIES,
  };
}

function stubDashboard(tier: Tier) {
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const { pathname } = new URL(url, "http://localhost");
    if (pathname.endsWith(`/subscriptions/businesses/${BUSINESS}/billing-dashboard`)) return jsonResponse(200, dashboardFor(tier));
    return jsonResponse(404, { message: "Not stubbed" });
  }));
}

/** How a plan-table tier value reads in the comparison grid. */
function cellText(v: number | boolean | string): string {
  if (v === true) return "Included";
  if (v === false) return "Not included";
  return String(v);
}

/**
 * The tab's sub-tabs swap under AnimatePresence mode="wait": the new sub-tab
 * mounts only after the old one's exit animation, which under a loaded full
 * suite outlasts findBy's 1s default.
 */
const TAB_SWITCH = { timeout: 5000 };

async function openComparison() {
  fireEvent.click(await screen.findByRole("button", { name: /Compare All Plans/ }));
  return screen.findByRole("table");
}

describe("billing tab renders the server plan table (PLAN-TABLE web)", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.localStorage.setItem("kf_token", "token-a");
    window.localStorage.setItem("kf_business_id", BUSINESS);
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    window.localStorage.clear();
  });

  it("[PT-W04] FREE: the upgrade cards carry the plan table's names, prices and feature lines, and no other", async () => {
    stubDashboard("FREE");
    render(<BillingTab />);
    await screen.findByRole("button", { name: /Compare All Plans/ });

    for (const id of ["FLOW", "KEYFLOW"] as const) {
      expect(screen.getAllByText(PLANS[id].name).length).toBeGreaterThan(0);
      expect(screen.getByText(`TT$${PLANS[id].priceTTD}`)).toBeInTheDocument();
    }
    const offered = new Set([...PLANS.FLOW.features, ...PLANS.KEYFLOW.features]);
    const shown = screen.getAllByRole("listitem").map((li) => (li.textContent ?? "").trim());
    expect(shown.length).toBeGreaterThan(0);
    expect(shown.filter((line) => !offered.has(line))).toEqual([]);
  });

  it("[PT-W05] the plan comparison grid is the plan table's feature registry: same rows, same values per plan", async () => {
    stubDashboard("FREE");
    render(<BillingTab />);
    const table = await openComparison();

    const head = within(table).getAllByRole("columnheader").map((th) => th.textContent ?? "");
    for (const id of TIERS) {
      expect(head.some((h) => h.includes(PLANS[id].name) && h.includes(`TT$${PLANS[id].priceTTD}`))).toBe(true);
    }

    const rows = within(table)
      .getAllByRole("row")
      .map((tr) => within(tr).queryAllByRole("cell").map((td) => (td.textContent ?? "").trim()))
      .filter((cells) => cells.length === 4);
    const expected = FEATURE_REGISTRY.map((f) => [f.label, ...TIERS.map((t) => cellText(f.tiers[t]))]);
    const byLabel = (a: string[], b: string[]) => a[0].localeCompare(b[0]);
    expect([...rows].sort(byLabel)).toEqual([...expected].sort(byLabel));
  });

  it("[PT-W06] KEYFLOW: the AI credits card reads 'Fair use', not 'Unlimited', and the feature matrix names the plans as the table does", async () => {
    stubDashboard("KEYFLOW");
    render(<BillingTab />);
    const heading = await screen.findByRole("heading", { name: /AI Credits/ });
    const card = heading.closest(".rounded-2xl") as HTMLElement;
    expect(card).not.toBeNull();
    expect(within(card).getAllByText(/Fair use/i).length).toBeGreaterThan(0);
    expect(card.textContent ?? "").not.toMatch(/unlimited/i);

    fireEvent.click(screen.getByRole("button", { name: /Feature Access/ }));
    fireEvent.click(await screen.findByRole("button", { name: /Show comparison/ }, TAB_SWITCH));
    expect(screen.getAllByText(PLANS.KEYFLOW.name).length).toBeGreaterThan(0);
  });

  it.each(TIERS)("[PT-W07] %s: no autopilot, unlimited AI, AI-action or switched-off feature promise anywhere on the tab", async (tier) => {
    stubDashboard(tier);
    const { container } = render(<BillingTab />);
    await openComparison();
    const overview = container.textContent ?? "";

    fireEvent.click(screen.getByRole("button", { name: /Feature Access/ }));
    fireEvent.click(await screen.findByRole("button", { name: /Show comparison/ }, TAB_SWITCH));
    const features = container.textContent ?? "";

    fireEvent.click(screen.getByRole("button", { name: /Usage & Limits/ }));
    await screen.findByText(FEATURE_REGISTRY.find((f) => f.key === "contacts")!.description, {}, TAB_SWITCH);
    const usage = container.textContent ?? "";

    expect(forbiddenPlanCopyIn(`${overview}\n${features}\n${usage}`)).toEqual([]);
  });
});

/**
 * Round 2 (review PTW-4, PTW-6). The "AI History" sub-tab carried a third
 * hand-typed copy: a "Credit Costs per Feature" price list of AI actions (AI
 * Chat, Email Drafts, Social Captions, What-If Simulator, ...) while KEY is
 * off for v1 and outbound AI actions are pinned off (D-384, D-389), with
 * "Social Captions" a dormant social feature, and an overage rate typed as
 * text. The tab now lists no AI action for sale; the overage rate it states
 * is the server's AI_OVERAGE_RATE_TTD/USD. PT-W17 also pins PT-W04's upgrade
 * cards to the exact lines of each plan, in order.
 */
describe("billing tab AI History and upgrade cards (PLAN-TABLE web, round 2)", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.localStorage.setItem("kf_token", "token-a");
    window.localStorage.setItem("kf_business_id", BUSINESS);
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    window.localStorage.clear();
  });

  it("[PT-W17] FREE: the upgrade cards show FLOW's lines then KEYFLOW's, exactly and in order", async () => {
    stubDashboard("FREE");
    render(<BillingTab />);
    await screen.findByRole("button", { name: /Compare All Plans/ });
    const shown = screen.getAllByRole("listitem").map((li) => (li.textContent ?? "").trim());
    expect(shown).toEqual([...PLANS.FLOW.features, ...PLANS.KEYFLOW.features]);
  });

  it.each(TIERS)("[PT-W18] %s: AI History sells no AI action, states the server's overage rate, and passes the plan-copy check", async (tier) => {
    stubDashboard(tier);
    const { container } = render(<BillingTab />);
    await screen.findByRole("button", { name: /Compare All Plans/ });
    fireEvent.click(screen.getByRole("button", { name: /AI History/ }));
    await screen.findByText(/AI Usage Activity Log/, {}, TAB_SWITCH);
    const text = container.textContent ?? "";

    expect(text).not.toMatch(/credit costs per feature/i);
    expect(text).not.toMatch(/\b\d+\s*cr\b/);
    for (const action of ["AI Chat", "Email Drafts", "Social Captions", "What-If Simulator", "Cash Flow Forecast"]) {
      expect(text).not.toContain(action);
    }
    const ttd = `TT$${AI_OVERAGE_RATE_TTD.toFixed(2)}`;
    const usd = `US$${AI_OVERAGE_RATE_USD.toFixed(2)}`;
    expect(screen.getByText(`Overage: ${ttd} / ${usd} per extra credit beyond your plan limit.`)).toBeInTheDocument();
    expect(forbiddenPlanCopyIn(text)).toEqual([]);
  });

  it("[PT-W19] AI-USAGE-LABELS (FU-L-086): recorded server feature keys render human labels instead of raw snake_case", async () => {
    const dash = dashboardFor("FLOW");
    dash.aiUsage.byFeature = [
      { feature: "crm_analysis", calls: 2, credits: 6, cost: 0.012 },
      { feature: "financial_weekly_briefing", calls: 1, credits: 2, cost: 0.004 },
    ] as never;
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const { pathname } = new URL(url, "http://localhost");
      if (pathname.endsWith(`/subscriptions/businesses/${BUSINESS}/billing-dashboard`)) return jsonResponse(200, dash);
      return jsonResponse(404, { message: "Not stubbed" });
    }));

    const { container } = render(<BillingTab />);
    await screen.findByText("CRM Analysis");
    expect(screen.getByText("Weekly Financial Briefing")).toBeInTheDocument();
    expect(container.textContent).not.toContain("crm_analysis");
    expect(container.textContent).not.toContain("financial_weekly_briefing");
    expect(forbiddenPlanCopyIn(container.textContent ?? "")).toEqual([]);
  });
});
