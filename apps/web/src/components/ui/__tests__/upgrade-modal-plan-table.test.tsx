/**
 * PLAN-TABLE (D-160 plans, D-161 plancopy), web half, round 2 (review PTW-1):
 * the in-app upgrade modal and the upgrade prompts that open it sell exactly
 * what the server plan table gives, under the plan table's names and prices.
 *
 * WHY: UpgradePrompt (crm/contacts, commerce banners, bookings, automations,
 * the app layout's plan-limit dialog) and the UpgradeModal it opens kept their
 * own hand-typed plan table after /pricing and the billing tab were moved onto
 * lib/plan-table.ts. FLOW promised "Priority support" (the table gives FLOW
 * none), "Custom branding" and "Advanced automations"; KEYFLOW promised
 * "Advanced analytics", "White-label options" and "API access", which no plan
 * has, and was named "KeyFlow" where the table says "KEY Assistant" (D-161).
 *
 * Every expectation is read from the server's own PLANS, so a change to the
 * plan table that these components do not follow fails here.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup, within } from "@testing-library/react";
import { UpgradeModal } from "../upgrade-modal";
import { UpgradePrompt } from "../upgrade-prompt";
import { PLANS } from "../../../../../server/src/modules/subscriptions/plans";
import { forbiddenPlanCopyIn } from "@/test/plan-copy";

afterEach(cleanup);

function openModal(requiredPlan: "FLOW" | "KEYFLOW") {
  render(<UpgradeModal open={true} onClose={() => {}} feature="Recurring Invoices" requiredPlan={requiredPlan} />);
  return screen.getByRole("dialog");
}

describe("upgrade modal and prompts render the server plan table (PLAN-TABLE web, PTW-1)", () => {
  it.each(["FLOW", "KEYFLOW"] as const)(
    "[PT-W10] %s: the modal's feature lines are the plan table's, in its order, and no other",
    (id) => {
      const dialog = openModal(id);
      const lines = within(dialog).queryAllByRole("listitem").map((li) => (li.textContent ?? "").trim());
      expect(lines).toEqual(PLANS[id].features);
    },
  );

  it.each(["FLOW", "KEYFLOW"] as const)(
    "[PT-W11] %s: the modal names the plan and prices it as the plan table does",
    (id) => {
      const dialog = openModal(id);
      const plan = PLANS[id];
      expect(within(dialog).getByRole("link", { name: `Upgrade to ${plan.name}` })).toBeInTheDocument();
      expect(within(dialog).getByText(`This feature is available on the ${plan.name} plan and above.`)).toBeInTheDocument();
      expect(within(dialog).getByText(`TT$${plan.priceTTD}`)).toBeInTheDocument();
      expect(within(dialog).getByText(`(US$${plan.priceUSD})`)).toBeInTheDocument();
    },
  );

  it.each(["FLOW", "KEYFLOW"] as const)(
    "[PT-W12] %s: the modal promises no feature the plan does not give (priority support off FLOW, branding, white-label, API access, advanced automations or analytics)",
    (id) => {
      const dialog = openModal(id);
      const text = dialog.textContent ?? "";
      expect(forbiddenPlanCopyIn(text)).toEqual([]);
      const gives = PLANS[id].features.some((f) => /priority\s+support/i.test(f));
      if (!gives) expect(text).not.toMatch(/priority\s+support/i);
    },
  );

  it("[PT-W13] the prompts name and price the plan they ask for as the plan table does", () => {
    const k = PLANS.KEYFLOW;
    const { unmount } = render(<UpgradePrompt feature="Staff Members" requiredPlan="KEYFLOW" />);
    expect(screen.getByText(`Available on ${k.name} · TT$${k.priceTTD}/mo`)).toBeInTheDocument();
    unmount();

    const compact = render(<UpgradePrompt feature="Staff Members" requiredPlan="KEYFLOW" variant="compact" />);
    expect(screen.getByText(`Staff Members requires ${k.name}`)).toBeInTheDocument();
    compact.unmount();

    render(<UpgradePrompt feature="Staff Members" requiredPlan="KEYFLOW" variant="card" />);
    expect(screen.getByRole("link", { name: `Upgrade to ${k.name}` })).toBeInTheDocument();
    expect(screen.getByText(`TT$${k.priceTTD}`)).toBeInTheDocument();
    expect(screen.getByText(`(US$${k.priceUSD})`)).toBeInTheDocument();
  });
});
