import React from "react";
import { describe, expect, it } from "vitest";
import { render, renderHook, screen } from "@testing-library/react";
import type { Invoice } from "@/lib/client";
import { OWED_STATUSES, invoiceRemainingOwed } from "@/lib/commerce-status";
import { useFinancialSummary } from "../hooks/use-financial-summary";
import { useBillingStats } from "../hooks/use-billing-stats";
import { InvoiceStatCards } from "../invoices/components/invoice-stat-cards";
import { CommerceOverviewTab } from "../components/commerce-overview-tab";

function makePartiallyCreditedInvoice(overrides: Partial<Invoice> = {}): Invoice {
  return {
    id: "inv_pc_1",
    invoiceNumber: "INV-PC-001",
    status: "PARTIALLY_CREDITED",
    total: 500,
    currency: "TTD",
    paidAmount: 0,
    creditedAmount: 100,
    remaining: 400,
    payments: [],
    dueDate: new Date(Date.now() + 7 * 86_400_000).toISOString(),
    ...overrides,
  };
}

describe("FU-LIST-CREDIT-AWARE-REMAINING (web half): PARTIALLY_CREDITED invoices owe credit-aware remaining across all surfaces", () => {
  it("invoiceRemainingOwed returns 400 for a 500 PARTIALLY_CREDITED invoice credited by 100 and 0 once settled", () => {
    expect(OWED_STATUSES.has("PARTIALLY_CREDITED")).toBe(true);
    expect(invoiceRemainingOwed(makePartiallyCreditedInvoice())).toBe(400);
    expect(
      invoiceRemainingOwed(
        makePartiallyCreditedInvoice({ remaining: undefined, creditedAmount: 100, payments: [] }),
      ),
    ).toBe(400);
    expect(
      invoiceRemainingOwed(
        makePartiallyCreditedInvoice({
          paidAmount: 400,
          creditedAmount: 100,
          remaining: 0,
        }),
      ),
    ).toBe(0);
  });

  it("cash-flow hooks (useFinancialSummary & useBillingStats) count 400 owed on a PARTIALLY_CREDITED invoice", () => {
    const list = [makePartiallyCreditedInvoice()];
    const { result: fin } = renderHook(() => useFinancialSummary(list, []));
    expect(fin.current.outstanding).toBe(400);

    const { result: stats } = renderHook(() => useBillingStats(list, []));
    expect(stats.current.outstanding).toBe(400);
  });

  it("InvoiceStatCards and CommerceOverviewTab (Sales hero) display 400 owed for a 500 invoice credited by 100", () => {
    const list = [makePartiallyCreditedInvoice()];
    const { unmount } = render(<InvoiceStatCards invoices={list} currency="TTD" />);
    expect(screen.getByText(/400/)).toBeTruthy();
    unmount();

    render(
      <CommerceOverviewTab
        businessId="biz_pc"
        invoices={list}
        quotes={[]}
        currency="TTD"
        loading={false}
        onNavigate={() => {}}
        onNewItem={() => {}}
      />,
    );
    expect(screen.getAllByText(/400/).length).toBeGreaterThan(0);
  });
});
