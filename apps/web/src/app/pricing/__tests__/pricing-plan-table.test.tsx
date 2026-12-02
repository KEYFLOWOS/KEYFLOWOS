/**
 * PLAN-TABLE (D-160 plans, D-161 plancopy), web half: the public /pricing page
 * sells exactly what the server plan table gives, and nothing that is off.
 *
 * WHY: the server plan table (apps/server/src/modules/subscriptions/plans.ts,
 * pinned by plan-table.integration.test.ts PT-01..06) was corrected on main,
 * but /pricing kept its own copy: FREE "10 products/services" and "10 bookings
 * per month" (the table gives 25 and 25), KEYFLOW "Full autopilot for your
 * business" and "AI Autopilot & suggestions", while KEY is switched off for v1
 * (KEY stage 1, Contained) and outbound AI actions are pinned off (D-384,
 * D-389). A page that promises one number while the guard enforces another is
 * the defect the packet exists to close.
 *
 * The expected values are read from the server's own PLANS, not retyped here,
 * so a later change to the plan table that the page does not follow fails
 * this test.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import PricingPage from "../page";
import { PLANS, TRIAL_DURATION_DAYS } from "../../../../../server/src/modules/subscriptions/plans";
import { forbiddenPlanCopyIn } from "@/test/plan-copy";

const ORDER = ["FREE", "FLOW", "KEYFLOW"] as const;

afterEach(cleanup);

function listItemTexts(): string[] {
  return screen.getAllByRole("listitem").map((li) => (li.textContent ?? "").trim());
}

describe("/pricing renders the server plan table (PLAN-TABLE web)", () => {
  it("[PT-W01] every feature and limit line shown is the plan table's, in its order, and no other", () => {
    render(<PricingPage />);
    const expected = ORDER.flatMap((id) => PLANS[id].features);
    expect(listItemTexts()).toEqual(expected);
  });

  it("[PT-W02] plan names, taglines and TTD/USD prices are the plan table's", () => {
    render(<PricingPage />);
    for (const id of ORDER) {
      const plan = PLANS[id];
      expect(screen.getByRole("heading", { name: plan.name })).toBeInTheDocument();
      expect(screen.getByText(plan.tagline)).toBeInTheDocument();
      expect(screen.getByText(`TT$${plan.priceTTD}`)).toBeInTheDocument();
    }
    fireEvent.click(screen.getByRole("button", { name: /USD/ }));
    for (const id of ORDER) {
      expect(screen.getByText(`US$${PLANS[id].priceUSD}`)).toBeInTheDocument();
    }
  });

  it("[PT-W03] no autopilot, unlimited AI, AI-action or switched-off feature promise while KEY is off for v1", () => {
    const { container } = render(<PricingPage />);
    expect(forbiddenPlanCopyIn(container.textContent ?? "")).toEqual([]);
  });
});

/**
 * Round 2 (review PTW-2, PTW-6). The footer said "All plans include WiPay +
 * PayPal payment processing for your clients". No plan gives that: every
 * plan's store is cash and bank transfer (D-160, the FREE line just above it),
 * WiPay and PayPal are offered only once the business has connected its own
 * credentials (D-105, D-138, D-197), and PayPal cannot take TTD (D-106). The
 * plan table says nothing about card payments, so the page says nothing either.
 * The trial length is the server's TRIAL_DURATION_DAYS, not a typed number.
 */
describe("/pricing says nothing the plan table does not (PLAN-TABLE web, round 2)", () => {
  it("[PT-W14] no line promises WiPay or PayPal card payments on every plan", () => {
    const { container } = render(<PricingPage />);
    const text = container.textContent ?? "";
    expect(text).not.toMatch(/all\s+plans\s+include[^.]*(wipay|paypal)/i);
    expect(text).not.toMatch(/wipay|paypal/i);
  });

  it("[PT-W15] the free-trial length shown is the server's TRIAL_DURATION_DAYS, on the header and every paid plan", () => {
    render(<PricingPage />);
    const trial = `${TRIAL_DURATION_DAYS}-day free trial`;
    expect(screen.getByText(new RegExp(`${trial} on all paid plans`))).toBeInTheDocument();
    const paid = ORDER.filter((id) => PLANS[id].priceTTD > 0).length;
    expect(screen.getAllByText(trial)).toHaveLength(paid);
  });
});
