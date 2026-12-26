import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const h = vi.hoisted(() => ({
  apiGet: vi.fn(),
}));

vi.mock("@/lib/api", () => ({
  apiGet: h.apiGet,
}));

import { TenantEmailDropCard } from "../tenant-email-drop-card";

beforeEach(() => {
  h.apiGet.mockReset();
});

afterEach(() => {
  cleanup();
});

describe("UH-05 TenantEmailDropCard in /app/key-connect", () => {
  it("loads and renders all 3 HMAC-signed drop addresses and toggles forwarding guide", async () => {
    h.apiGet.mockResolvedValue({
      data: {
        configured: true,
        domain: "in.keyflowos.com",
        addresses: [
          {
            purpose: "inbox",
            businessId: "biz_tt_01",
            domain: "in.keyflowos.com",
            address: "inbox+biz_tt_01.0123456789abcdef01234567@in.keyflowos.com",
            label: "General Data Inbox",
            description: "General inbox drop.",
          },
          {
            purpose: "receipts",
            businessId: "biz_tt_01",
            domain: "in.keyflowos.com",
            address: "receipts+biz_tt_01.0123456789abcdef01234567@in.keyflowos.com",
            label: "Receipts & Supplier Bills",
            description: "Receipt drop.",
          },
          {
            purpose: "statements",
            businessId: "biz_tt_01",
            domain: "in.keyflowos.com",
            address: "statements+biz_tt_01.0123456789abcdef01234567@in.keyflowos.com",
            label: "Bank Alerts & Statements",
            description: "Bank statement drop.",
          },
        ],
        forwardingGuide: ["Step 1: Set up Gmail filter.", "Step 2: Confirm auto-forwarding."],
      },
      error: null,
    });

    render(<TenantEmailDropCard businessId="biz_tt_01" />);

    await waitFor(() => {
      expect(screen.getByTestId("email-drop-address-list")).toBeInTheDocument();
    });

    expect(h.apiGet).toHaveBeenCalledWith("/data-inbox/businesses/biz_tt_01/email-drop-addresses");
    expect(screen.getByTestId("email-drop-address-inbox")).toHaveTextContent(
      "inbox+biz_tt_01.0123456789abcdef01234567@in.keyflowos.com",
    );
    expect(screen.getByTestId("email-drop-address-receipts")).toHaveTextContent(
      "receipts+biz_tt_01.0123456789abcdef01234567@in.keyflowos.com",
    );
    expect(screen.getByTestId("email-drop-address-statements")).toHaveTextContent(
      "statements+biz_tt_01.0123456789abcdef01234567@in.keyflowos.com",
    );

    expect(screen.queryByTestId("email-drop-guide-steps")).toBeNull();
    fireEvent.click(screen.getByTestId("toggle-email-drop-guide"));
    expect(screen.getByTestId("email-drop-guide-steps")).toHaveTextContent("Step 1: Set up Gmail filter.");
  });

  it("renders fail-closed unconfigured banner when server signing secret is unset", async () => {
    h.apiGet.mockResolvedValue({
      data: {
        configured: false,
        domain: "in.keyflowos.com",
        addresses: [],
        forwardingGuide: [],
      },
      error: null,
    });

    render(<TenantEmailDropCard businessId="biz_tt_01" />);

    await waitFor(() => {
      expect(screen.getByTestId("email-drop-unconfigured")).toBeInTheDocument();
    });
    expect(screen.queryByTestId("email-drop-address-list")).toBeNull();
  });
});
