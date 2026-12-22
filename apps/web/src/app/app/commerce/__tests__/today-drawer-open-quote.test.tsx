import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import type { Quote } from "@/lib/client";
import { RevenueRecordDrawer } from "../components/revenue-record-drawer";

vi.mock("@/components/ui/record-detail-drawer", () => ({
  RecordDetailDrawer: ({
    open,
    title,
    actions,
  }: {
    open: boolean;
    title: string;
    actions?: React.ReactNode;
  }) => (open ? <div role="dialog" aria-label={title}><h2>{title}</h2>{actions}</div> : null),
}));

afterEach(() => {
  cleanup();
});

const QUOTE: Quote = {
  id: "qt_target_42",
  quoteNumber: "QUO-0042",
  status: "SENT",
  total: 1250,
  currency: "TTD",
  issueDate: "2026-12-01T10:00:00.000Z",
  expiryDate: "2026-12-31T10:00:00.000Z",
  contact: { firstName: "Maya", lastName: "Singh", email: "maya@example.test" },
  items: [],
} as unknown as Quote;

describe("FU-QES-TODAY-DRAWER-OPEN-QUOTE: RevenueRecordDrawer Open in Quotes passes quote id", () => {
  it("passes ('quote', q.id) when Open in Quotes is clicked so QuotesPanel opens that quote", () => {
    const onOpenFullEditor = vi.fn();
    render(
      <RevenueRecordDrawer
        record={{ entity: "quote", id: QUOTE.id }}
        invoices={[]}
        quotes={[QUOTE]}
        currency="TTD"
        onClose={vi.fn()}
        onOpenFullEditor={onOpenFullEditor}
      />,
    );

    const btn = screen.getByRole("button", { name: "Open in Quotes" });
    fireEvent.click(btn);
    expect(onOpenFullEditor).toHaveBeenCalledWith("quote", "qt_target_42");
  });
});
