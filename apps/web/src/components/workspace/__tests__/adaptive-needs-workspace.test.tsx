import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { AdaptiveNeedsWorkspace } from "../adaptive-needs-workspace";

describe("B04 & D01: AdaptiveNeedsWorkspace UI (Self-Adapting End-to-End Surface + Live Pulse)", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("fields plain-English user needs, activates Non-PHI hearing aid flow, and keeps unrelated capacity dormant", () => {
    render(<AdaptiveNeedsWorkspace />);

    const input = screen.getByTestId("needs-plain-input");
    fireEvent.change(input, {
      target: {
        value:
          "We fit hearing aids, send quotes, order custom ITE devices from suppliers, split bills with insurers, and track 6-month cleaning recalls",
      },
    });
    fireEvent.click(screen.getByTestId("adapt-workspace-btn"));

    expect(screen.getByTestId("non-phi-badge")).toBeTruthy();
    expect(screen.getByTestId("active-step-appointments_recalls")).toBeTruthy();
    expect(screen.getByTestId("active-step-supplier_orders")).toBeTruthy();
    expect(screen.getByTestId("active-step-split_payer_billing")).toBeTruthy();
    // Unneeded salon commissions stay dormant (not cluttering the active board)
    expect(screen.queryByTestId("active-step-staff_commissions")).toBeNull();
    // Global sidebar focus automatically activates when the user adapts their workspace
    expect(screen.getByTestId("shell-focus-toggle").getAttribute("aria-checked")).toBe("true");
  });

  it("allows turning a dormant capability ON in one tap and toggling global sidebar focus", () => {
    render(<AdaptiveNeedsWorkspace />);

    fireEvent.click(screen.getByTestId("pack-chip-salon_studio"));
    // ATLAS-E6 (packet spec.needs, lintPack rule 3): a pack's default needs route only to v1 pages,
    // so salon_studio opens on recalls and lot inventory, and staff_commissions (v1-hidden
    // /app/payroll until E3's Commissions page) stays dormant.
    expect(screen.getByTestId("active-step-appointments_recalls")).toBeTruthy();
    expect(screen.getByTestId("active-step-fefo_lot_inventory")).toBeTruthy();
    expect(screen.queryByTestId("active-step-staff_commissions")).toBeNull();
    expect(screen.queryByTestId("active-step-supplier_orders")).toBeNull();

    // Open Dormant Capacity tray and turn on Supplier Orders
    fireEvent.click(screen.getByTestId("toggle-dormant-btn"));
    expect(screen.getByTestId("dormant-need-supplier_orders")).toBeTruthy();
    fireEvent.click(screen.getByTestId("activate-need-supplier_orders"));
    expect(screen.getByTestId("active-step-supplier_orders")).toBeTruthy();

    // Toggle global sidebar focus OFF and back ON cleanly
    const toggle = screen.getByTestId("shell-focus-toggle");
    expect(toggle.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-checked")).toBe("true");
  });

  it("hydrates Live Operational Pulse cards strictly for active operational needs and hides dormant cards", async () => {
    window.localStorage.setItem("kf_business_id", "biz_d01_live");
    window.localStorage.setItem(
      "keyflow.adaptiveWorkspace.v1",
      JSON.stringify({
        packId: "salon_studio",
        selectedNeeds: ["appointments_recalls", "quotes_invoices", "daily_brief_sweep"],
        plainEnglishNeeds: "",
        shellFocusEnabled: true,
      }),
    );

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        if (url.includes("/ai/evening-sweep")) {
          return new Response(
            JSON.stringify({
              summary: { overdueInvoicesCount: 2, totalActionableBottlenecks: 4, pendingApprovalsCount: 1 },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        if (url.includes("/ai-approvals/businesses/")) {
          return new Response(JSON.stringify({ pending: 3 }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (url.includes("/optimizer/rebooking-suggestions")) {
          return new Response(JSON.stringify([{ id: "r1" }, { id: "r2" }]), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (url.includes("/inventory/alerts")) {
          return new Response(JSON.stringify([{ id: "inv1" }]), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        return new Response(JSON.stringify({}), { status: 404, headers: { "Content-Type": "application/json" } });
      }),
    );

    render(<AdaptiveNeedsWorkspace />);

    await waitFor(() => {
      expect(screen.getByTestId("pulse-card-evening-sweep-bottlenecks")).toBeTruthy();
      expect(screen.getByTestId("pulse-card-pending-approvals")).toBeTruthy();
      expect(screen.getByTestId("pulse-card-due-recalls")).toBeTruthy();
    });

    expect(screen.getByTestId("pulse-card-evening-sweep-bottlenecks").textContent).toContain("4");
    expect(screen.getByTestId("pulse-card-pending-approvals").textContent).toContain("3");
    expect(screen.getByTestId("pulse-card-due-recalls").textContent).toContain("2");
    // fefo_lot_inventory is dormant for salon_studio, so its pulse card MUST NOT render
    expect(screen.queryByTestId("pulse-card-fefo-inventory-alerts")).toBeNull();
  });
});
