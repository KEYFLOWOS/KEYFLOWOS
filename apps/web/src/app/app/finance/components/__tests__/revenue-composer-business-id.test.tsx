/**
 * FU-KEY-PASTE-BOX-MINORS: the Revenue page's quote and invoice forms (RevenueComposer) name the business they are
 * for to the form, so the form's 'Paste the customer's message' box (and its template picker) use that business, not
 * whichever one is stored as selected (BillingFormModal falls back to getStoredBusinessId without it).
 *
 * The form modal is reduced to a stub that shows the businessId it is given.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import React from "react";
import { render, screen, cleanup } from "@testing-library/react";

vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() }),
}));

vi.mock("../../../commerce/components/billing-form-modal", () => ({
  BillingFormModal: (props: { docType: string; businessId?: string | null }) => (
    <div data-testid={`form-${props.docType}`}>{props.businessId ?? "none"}</div>
  ),
}));

vi.mock("@/lib/workspace", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/workspace")>();
  return { ...real, getStoredBusinessId: vi.fn(() => "biz_stored_other") };
});

import { RevenueComposer } from "../revenue-composer";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("RevenueComposer passes its business to the quote and invoice forms", () => {
  it("both forms are given the composer's businessId", () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, status: 200, json: async () => ({}), text: async () => "{}" })));
    render(
      <RevenueComposer
        businessId="biz_revenue_page"
        contacts={[]}
        products={[]}
        setQuotes={vi.fn()}
        setInvoices={vi.fn()}
        setProducts={vi.fn()}
      />,
    );
    expect(screen.getByTestId("form-quote").textContent).toBe("biz_revenue_page");
    expect(screen.getByTestId("form-invoice").textContent).toBe("biz_revenue_page");
  });
});
