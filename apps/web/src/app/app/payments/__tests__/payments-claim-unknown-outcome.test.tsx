/**
 * FU-CLW-GATEWAY-5XX-UNKNOWN, FU-CLW-UNKNOWN-REREAD-PAYMENTS, FU-CLW-DISMISS-NETWORK-COPY:
 *
 * 1. A Confirm answered by a gateway error (502, 503, 504) or no HTTP answer uses
 *    the "could not tell" wording (never "Not done" / raw gateway error) and
 *    re-reads BOTH claims and recorded payments, matching the success path.
 * 2. A 'Not yet' (dismiss) with no HTTP answer or a gateway error (502/503/504)
 *    says plainly that the result is unknown and the list was refreshed (never
 *    showing raw transport text like "Failed to fetch").
 * 3. Control: a real 4xx refusal (e.g. 409) still shows the server's exact words
 *    and does not re-read recorded payments unnecessarily.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { render, cleanup, fireEvent, within, act } from "@testing-library/react";

const api = vi.hoisted(() => ({ apiGet: vi.fn(), apiPost: vi.fn() }));
const client = vi.hoisted(() => ({
  fetchPaymentsGateways: vi.fn(),
  fetchPaymentsTransactions: vi.fn(),
  fetchPaymentsLinks: vi.fn(),
  fetchBusinessPayments: vi.fn(),
  listInvoicePayments: vi.fn(),
  refundPayment: vi.fn(),
  refundPaymentsCharge: vi.fn(),
}));
const toasts = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
  warning: vi.fn(),
  message: vi.fn(),
}));

vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), ...api }));
vi.mock("@/lib/client", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/client")>()), ...client }));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), toasts) }));
vi.mock("next/navigation", () => ({
  useParams: () => ({}),
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/app/payments",
}));
vi.mock("@/app/_lib/PresenceTracker", () => ({ PresenceTracker: () => null }));
vi.mock("@/components/ui/workspace-shell", () => ({
  WorkspaceShell: ({ children }: { children: React.ReactNode }) => <div data-testid="shell">{children}</div>,
}));
vi.mock("@/lib/workspace", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/workspace")>()),
  getStoredBusinessId: () => "biz_clw",
}));

import PaymentsPage from "../page";
import { settle } from "@/test/settle";

const BIZ = "biz_clw";
const CLAIMS_PATH = `/commerce/businesses/${BIZ}/claims`;

const CLAIM = {
  id: "cl_1",
  invoiceId: "inv_clw_1",
  invoiceNumber: "INV-CLW-1",
  customerName: "Rena Ali",
  amount: 450,
  remaining: 450,
  currency: "TTD",
  method: "bank_transfer",
  declaredAt: "2026-12-05T10:00:00.000Z",
};

function claimRow() {
  const row = document.querySelector("[data-claim-id='cl_1']");
  if (!row) throw new Error("Missing claim row cl_1");
  return row as HTMLElement;
}

function claimsReads() {
  return api.apiGet.mock.calls.filter((c) => c[0] === CLAIMS_PATH).length;
}

beforeEach(() => {
  api.apiGet.mockImplementation(async (path: string) => {
    if (path === CLAIMS_PATH) return { data: [CLAIM], error: null };
    return { data: null, error: "Not Found", status: 404 };
  });
  client.fetchPaymentsGateways.mockResolvedValue({ data: [], error: null });
  client.fetchPaymentsTransactions.mockResolvedValue({ data: [], error: null });
  client.fetchPaymentsLinks.mockResolvedValue({ data: [], error: null });
  client.fetchBusinessPayments.mockResolvedValue({ data: [], error: null });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("PaymentsPage — FU-CLW unknown-outcome hardening", () => {
  it.each([502, 503, 504])(
    "[CLW-01] Confirm answered by HTTP %d gateway error uses 'could not tell' copy and re-reads both claims and recorded payments",
    async (statusCode) => {
      api.apiPost.mockResolvedValue({ data: null, error: "Bad Gateway", status: statusCode });
      render(<PaymentsPage />);
      await settle(10);

      const claimsBefore = claimsReads();
      const recordedBefore = client.fetchBusinessPayments.mock.calls.length;

      await act(async () => {
        fireEvent.click(within(claimRow()).getByRole("button", { name: /^confirm/i }));
      });
      await settle(10);

      const alertText = within(claimRow()).getByRole("alert").textContent ?? "";
      expect(alertText).toMatch(/could not tell whether the payment was recorded/i);
      expect(alertText).toMatch(/will not record it twice/i);
      expect(alertText).not.toMatch(/bad gateway|not recorded\./i);
      expect(claimsReads()).toBeGreaterThan(claimsBefore);
      expect(client.fetchBusinessPayments.mock.calls.length).toBeGreaterThan(recordedBefore);
    },
  );

  it("[CLW-02] Confirm with no HTTP answer (network error) re-reads BOTH claims and recorded payments", async () => {
    api.apiPost.mockResolvedValue({ data: null, error: "Failed to fetch" });
    render(<PaymentsPage />);
    await settle(10);

    const claimsBefore = claimsReads();
    const recordedBefore = client.fetchBusinessPayments.mock.calls.length;

    await act(async () => {
      fireEvent.click(within(claimRow()).getByRole("button", { name: /^confirm/i }));
    });
    await settle(10);

    const alertText = within(claimRow()).getByRole("alert").textContent ?? "";
    expect(alertText).toMatch(/could not tell whether the payment was recorded/i);
    expect(claimsReads()).toBeGreaterThan(claimsBefore);
    expect(client.fetchBusinessPayments.mock.calls.length).toBeGreaterThan(recordedBefore);
  });

  it("[CLW-03] 'Not yet' with no HTTP answer shows plain unknown-result copy instead of raw transport error and refreshes claims", async () => {
    api.apiPost.mockResolvedValue({ data: null, error: "TypeError: Failed to fetch" });
    render(<PaymentsPage />);
    await settle(10);

    const claimsBefore = claimsReads();

    await act(async () => {
      fireEvent.click(within(claimRow()).getByRole("button", { name: /^not yet$/i }));
    });
    await settle(10);

    const alertText = within(claimRow()).getByRole("alert").textContent ?? "";
    expect(alertText).toMatch(/could not tell whether the claim was dismissed/i);
    expect(alertText).toMatch(/refreshed the list/i);
    expect(alertText).not.toMatch(/failed to fetch/i);
    expect(claimsReads()).toBeGreaterThan(claimsBefore);
  });

  it("[CLW-04] control: a 409 server refusal still shows the server's exact words", async () => {
    api.apiPost.mockResolvedValue({ data: null, error: "Invoice is already paid", status: 409 });
    render(<PaymentsPage />);
    await settle(10);

    const recordedBefore = client.fetchBusinessPayments.mock.calls.length;

    await act(async () => {
      fireEvent.click(within(claimRow()).getByRole("button", { name: /^confirm/i }));
    });
    await settle(10);

    expect(within(claimRow()).getByRole("alert").textContent).toContain("Invoice is already paid");
    expect(client.fetchBusinessPayments.mock.calls.length).toBe(recordedBefore);
  });
});
