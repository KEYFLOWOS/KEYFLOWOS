import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";

const mockFetchFrictionLedger = vi.fn();
const mockFetchCrossTenantPriors = vi.fn();
const mockOpenHud = vi.fn();

vi.mock("@/lib/api/product-analytics", () => ({
  fetchFrictionLedger: (...args: unknown[]) => mockFetchFrictionLedger(...args),
  fetchCrossTenantPriors: (...args: unknown[]) => mockFetchCrossTenantPriors(...args),
}));

vi.mock("@/lib/telemetry/flight-recorder", () => ({
  openFrictionCaptureHud: () => mockOpenHud(),
}));

vi.mock("@/lib/workspace", () => ({
  getStoredBusinessId: () => "biz_founder_studio_test",
}));

import FounderEvolutionStudioPage from "../page";

beforeEach(() => {
  mockFetchFrictionLedger.mockReset();
  mockFetchCrossTenantPriors.mockReset();
  mockOpenHud.mockReset();
});

afterEach(() => {
  cleanup();
});

describe("RD-DOSSIER-007 (FSE-03): Founder Self-Evolution Studio UI", () => {
  it("loads live friction clusters, populates composer on Load into Studio, and compiles a valid RD-DOSSIER with zero LLM calls", async () => {
    mockFetchFrictionLedger.mockResolvedValue({
      data: {
        clusters: [
          {
            fingerprint: "fp_invoice_mobile_01",
            category: "ui_friction",
            severity: "high",
            priorityScore: 92,
            frequency: 7,
            route: "/app/commerce/invoices",
            module: "commerce",
            summary: "Invoice template customizer hidden behind nested tabs on phone",
            status: "OPEN",
          },
        ],
      },
      error: null,
    });
    mockFetchCrossTenantPriors.mockResolvedValue({
      data: {
        kThreshold: 5,
        windowDays: 14,
        generatedAt: "2026-12-23T00:00:00.000Z",
        suppressedBuckets: 0,
        priors: [],
      },
      error: null,
    });

    render(<FounderEvolutionStudioPage />);

    expect(screen.getByText(/Founder Self-Evolution Studio/i)).toBeTruthy();
    expect(screen.getByTestId("founder-studio-governance-banner").textContent).toMatch(/BAN-004/);

    const loadBtn = await screen.findByRole("button", { name: /Load into Studio/i });
    fireEvent.click(loadBtn);

    await waitFor(() => {
      const ready = screen.getByTestId("founder-studio-compiled-ready");
      expect(ready.textContent).toContain("RD-DOSSIER-008-COMMERCE");
      expect(ready.textContent).toContain('"selfModificationForbidden": true');
    });
  });

  it("NC-FSE-02 UI: blocks compilation fail-closed when proposal asks to auto-deploy or selfTune", async () => {
    mockFetchFrictionLedger.mockResolvedValue({ data: { clusters: [] }, error: null });
    mockFetchCrossTenantPriors.mockResolvedValue({
      data: {
        kThreshold: 5,
        windowDays: 14,
        generatedAt: "2026-12-23T00:00:00.000Z",
        suppressedBuckets: 1,
        priors: [],
      },
      error: null,
    });

    render(<FounderEvolutionStudioPage />);
    await waitFor(() => expect(mockFetchCrossTenantPriors).toHaveBeenCalled());

    const mechBox = screen.getByPlaceholderText(/Specify the state machine/i);
    fireEvent.change(mechBox, {
      target: { value: "Let KEY selfTune weights and auto-deploy directly to production." },
    });

    const alert = screen.getByTestId("founder-studio-validation-alert");
    expect(alert.textContent).toMatch(/Blocked by BAN-004/);
    expect(screen.queryByTestId("founder-studio-compiled-ready")).toBeNull();
  });
});
