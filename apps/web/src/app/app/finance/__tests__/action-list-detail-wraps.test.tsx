/**
 * W11-WEB-ACTION-DETAIL-WRAP (F-1; W10-LOW-RUNWAY review CR-W10LR-1, web half; owner ruling D-107, never a silent
 * alarm). The server's LOW_RUNWAY detail (finance-overview.service.ts lowRunwayDetail) puts the other-currency figures
 * after the runway, e.g. "~1.5 months at current burn (TTD cash only). Not counted: USD 625.00, EUR 40.00." The Finance
 * overview action queue (ActionList in _overview-client.tsx) rendered that detail on one truncated line, so at phone
 * width the ellipsis fell before the figures. The detail now wraps under the title; the amount stays on the right.
 *
 *   ADW-01  RED-BEFORE  the full detail shows; its element has no 'truncate', has the wrap classes; its column is flex-1 min-w-0
 *   ADW-02  control     the amount still renders formatted (formatCurrency) in the same row; the title still renders
 *   ADW-03  control     an empty list still says "All clear — no pending actions."
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { ActionList } from "../_overview-client";
import { formatCurrency } from "@/lib/currency";
import type { FinanceOverviewActionItem } from "@/lib/client";

const DETAIL = "~1.5 months at current burn (TTD cash only). Not counted: USD 625.00, EUR 40.00.";

const LOW_RUNWAY: FinanceOverviewActionItem = {
  id: "act_low_runway",
  type: "LOW_RUNWAY",
  title: "Low cash runway",
  detail: DETAIL,
  amountAtRisk: 1200,
  status: "PENDING",
  createdAt: "2026-12-01T00:00:00.000Z",
};

afterEach(() => cleanup());

describe("ActionList detail wraps at phone width (W11-WEB-ACTION-DETAIL-WRAP)", () => {
  it("[ADW-01] shows the full LOW_RUNWAY detail on a wrapping line, in a flex-1 min-w-0 column", () => {
    render(<ActionList items={[LOW_RUNWAY]} currency="TTD" />);

    const detail = screen.getByText(DETAIL);
    expect(detail.textContent).toBe(DETAIL);
    expect(detail.textContent).toContain("USD 625.00");
    expect(detail.textContent).toContain("EUR 40.00");
    expect(detail.classList.contains("truncate")).toBe(false);
    expect(detail.classList.contains("break-words")).toBe(true);
    expect(detail.classList.contains("whitespace-normal")).toBe(true);

    const column = detail.parentElement as HTMLElement;
    expect(column.classList.contains("flex-1")).toBe(true);
    expect(column.classList.contains("min-w-0")).toBe(true);
  });

  it("[ADW-02] keeps the title and the formatted amount in the same row", () => {
    render(<ActionList items={[LOW_RUNWAY]} currency="TTD" />);

    const title = screen.getByText("Low cash runway");
    const amount = screen.getByText(formatCurrency(1200, "TTD"));
    const row = title.closest("li") as HTMLElement;
    expect(row).not.toBeNull();
    expect(row.contains(amount)).toBe(true);
    expect(row.contains(screen.getByText(DETAIL))).toBe(true);
    expect(amount.classList.contains("whitespace-nowrap")).toBe(true);
  });

  it("[ADW-03] an empty list still says All clear", () => {
    render(<ActionList items={[]} currency="TTD" />);
    expect(screen.getByText("All clear — no pending actions.")).toBeTruthy();
    expect(screen.queryByRole("list")).toBeNull();
  });

  it("[ADW-04] (FU-W11-ACTION-TITLE-TRUNCATE-TEST) keeps truncate on the action title while the detail wraps", () => {
    render(<ActionList items={[LOW_RUNWAY]} currency="TTD" />);

    const title = screen.getByText("Low cash runway");
    const detail = screen.getByText(DETAIL);
    expect(title.classList.contains("truncate")).toBe(true);
    expect(detail.classList.contains("truncate")).toBe(false);
    expect(detail.classList.contains("break-words")).toBe(true);
    expect(detail.classList.contains("whitespace-normal")).toBe(true);
  });
});
