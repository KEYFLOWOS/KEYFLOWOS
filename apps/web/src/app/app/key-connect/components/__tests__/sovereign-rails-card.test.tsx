import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { SOVEREIGN_RAIL_ADAPTER_MANIFEST } from "@keyflow/shared";
import { SovereignRailsCard } from "../sovereign-rails-card";

const mockApiGet = vi.fn();
const mockApiPost = vi.fn();

vi.mock("@/lib/api", () => ({
  apiGet: (...args: unknown[]) => mockApiGet(...args),
  apiPost: (...args: unknown[]) => mockApiPost(...args),
}));

const PORTS = [
  {
    port: "identity_calendar_comms",
    label: "Identity, Calendar & Comms",
    description: "M365 Graph and Apple iCloud CalDAV/CardDAV",
  },
  {
    port: "tabular_sheets",
    label: "Tabular Spreadsheets (2-Way)",
    description: "Google Sheets 2-way sync",
  },
  {
    port: "commerce_pos",
    label: "Commerce & POS",
    description: "WooCommerce, Square POS, Loyverse POS",
  },
  {
    port: "treasury_payout",
    label: "Treasury & Caribbean Card Acquiring",
    description: "Wise Business and FAC PowerTranz 3DS2",
  },
];

describe("SovereignRailsCard (UH-08)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockApiGet.mockResolvedValue({
      data: {
        success: true,
        data: {
          businessId: "biz-1",
          ports: PORTS,
          adapters: SOVEREIGN_RAIL_ADAPTER_MANIFEST,
        },
      },
      error: null,
    });
  });

  it("renders all 4 canonical ports and 8 sovereign rail adapters and filters by port", async () => {
    render(<SovereignRailsCard businessId="biz-1" />);

    await waitFor(() => {
      expect(screen.getByText("4 ports · 8 adapters")).toBeTruthy();
    });

    expect(screen.getByText("Microsoft 365 Graph (Mail, Calendar & Contacts)")).toBeTruthy();
    expect(screen.getByText("First Atlantic Commerce (PowerTranz 3DS2)")).toBeTruthy();
    expect(screen.getByText("Loyverse POS (Caribbean Retail & F&B)")).toBeTruthy();

    fireEvent.click(screen.getByRole("tab", { name: "Treasury & Caribbean Card Acquiring" }));

    expect(screen.getByText("Wise Business Multi-Currency")).toBeTruthy();
    expect(screen.getByText("First Atlantic Commerce (PowerTranz 3DS2)")).toBeTruthy();
    expect(screen.queryByText("Google Sheets 2-Way Live Sync")).toBeNull();
  });

  it("runs fail-closed config validation and surfaces SSRF / missing-field rejections", async () => {
    mockApiPost.mockResolvedValueOnce({
      data: {
        success: false,
        data: {
          adapterKey: "woocommerce",
          ok: false,
          missingFields: [],
          error: 'storeUrl host "169.254.169.254" is blocked by SSRF policy',
        },
      },
      error: null,
    });

    render(<SovereignRailsCard businessId="biz-1" />);

    await waitFor(() => {
      expect(screen.getByText("WooCommerce Store")).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("tab", { name: "Commerce & POS" }));
    const validateButtons = screen.getAllByRole("button", { name: /Validate Config/i });
    fireEvent.click(validateButtons[0]);

    fireEvent.change(screen.getByLabelText("storeUrl"), {
      target: { value: "https://169.254.169.254/wp" },
    });
    fireEvent.change(screen.getByLabelText("consumerKey"), {
      target: { value: "ck_test" },
    });
    fireEvent.change(screen.getByLabelText("consumerSecret"), {
      target: { value: "cs_test" },
    });

    fireEvent.click(screen.getByRole("button", { name: /Run Fail-Closed Check/i }));

    await waitFor(() => {
      expect(screen.getByRole("status").textContent).toContain("blocked by SSRF policy");
    });
    expect(mockApiPost).toHaveBeenCalledWith({
      path: "/key-connector/sovereign-rails/woocommerce/validate-config",
      body: {
        businessId: "biz-1",
        authData: {
          storeUrl: "https://169.254.169.254/wp",
          consumerKey: "ck_test",
          consumerSecret: "cs_test",
        },
      },
    });
  });

  it("surfaces API errors fail-closed without fabricating adapters", async () => {
    mockApiGet.mockResolvedValueOnce({
      data: null,
      error: "Unauthorized",
    });

    render(<SovereignRailsCard businessId="biz-1" />);

    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toContain("Unauthorized");
    });
  });
});
