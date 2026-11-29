/**
 * SEND-TO-ACCOUNTANT (board P348): Finance settings' Accountant section says truly what its address does.
 *
 * Reports' button becomes "Send to my accountant" (STA-06, reports/components/__tests__/send-to-accountant.test.tsx),
 * so the section can no longer name the action "Send to accountant" on Reports and Tax; and a saved address does not
 * send anything "in one click": the box opens with the address filled in, and the member presses Send.
 *
 *   STA-07  the section names no button, and says the address is filled in when the export is sent from Reports or Tax
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";

vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), message: vi.fn(), warning: vi.fn(), info: vi.fn(), loading: vi.fn(), dismiss: vi.fn() }),
  Toaster: () => null,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), forward: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/app/finance/settings",
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
  redirect: vi.fn(),
  notFound: vi.fn(),
}));
vi.mock("@/lib/workspace", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getStoredBusinessId: () => "biz_1",
  refreshWorkspace: async () => null,
}));

import FinanceSettingsPage from "../settings/page";

const FIN = "/finance/businesses/biz_1";
const SETTINGS = {
  accountingBasis: "CASH", fiscalYearStartMonth: 1, defaultTaxRate: 12.5, currency: "TTD", accountantEmail: "books@firm.test",
  defaultCashAccountId: null, defaultArAccountId: null, defaultApAccountId: null, defaultTaxAccountId: null,
  mayChangeAccountantEmail: true, mayChangeBooksSettings: true, mayChangeTaxRate: true,
};

function json(body: unknown): Response {
  const text = JSON.stringify(body);
  return {
    ok: true, status: 200, statusText: "OK", headers: new Headers({ "content-type": "application/json" }),
    json: async () => JSON.parse(text) as unknown, text: async () => text, blob: async () => new Blob([text]), clone() { return this; },
  } as unknown as Response;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Finance settings: the accountant address, in true words (SEND-TO-ACCOUNTANT)", () => {
  it("STA-07: the Accountant section names no button and promises no one-click send", async () => {
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const { pathname } = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url, "http://localhost");
      if (pathname.endsWith(`${FIN}/settings`)) return json(SETTINGS);
      if (pathname.endsWith(`${FIN}/accounts`)) return json({ items: [] });
      return json({});
    }));
    render(<FinanceSettingsPage />);
    const heading = await screen.findByRole("heading", { name: "Accountant" });
    const section = heading.parentElement!;
    // At 0af2a3d5: "Default recipient for the "Send to accountant" action on Reports and Tax. When set, the export
    // package can be emailed in one click without re-typing the address."
    expect(section.textContent).not.toMatch(/Send to accountant/);
    expect(section.textContent).not.toMatch(/one click/i);
    // R1 (orchestrator's ruling, D-303 exact): the line says only what the address does.
    expect(section.textContent).toMatch(/The address filled in when you send the accountant export from Reports or Tax\./);
    expect(section.textContent, "no second sentence").not.toMatch(/When set, it is filled in for you/);
  });
});
