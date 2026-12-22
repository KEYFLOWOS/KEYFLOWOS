import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

const h = vi.hoisted(() => ({
  push: vi.fn(),
  search: "text=Republic+Bank+Transfer+Paid+TTD+650.00+Ref+RBL-884129+2026-12-13",
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: h.push, replace: vi.fn(), back: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(h.search),
}));

import ShareIntakePage from "../page";

beforeEach(() => {
  h.push.mockReset();
});

afterEach(() => {
  cleanup();
});

describe("/app/share-intake PWA Share Target & Bank-Slip Matcher", () => {
  it("hydrates from Web Share Target query params, parses Caribbean bank slips, and routes to Invoices/Expenses/Contact", () => {
    render(<ShareIntakePage />);

    expect(screen.getByTestId("share-intake-parsed")).toBeInTheDocument();
    expect(screen.getByTestId("parsed-bank")).toHaveTextContent("Republic Bank");
    expect(screen.getByTestId("parsed-amount")).toHaveTextContent("TTD 650.00");
    expect(screen.getByTestId("parsed-ref")).toHaveTextContent("RBL-884129");
    expect(screen.getByTestId("parsed-date")).toHaveTextContent("2026-12-13");
    expect(screen.getByTestId("share-intake-confidence")).toHaveTextContent(/high/i);

    fireEvent.click(screen.getByTestId("intake-route-invoices"));
    expect(h.push).toHaveBeenCalledWith("/app/commerce/invoices");

    fireEvent.click(screen.getByTestId("intake-route-expenses"));
    expect(h.push).toHaveBeenCalledWith("/app/expenses");

    fireEvent.click(screen.getByTestId("intake-route-contact"));
    expect(h.push).toHaveBeenCalledWith("/app/crm/contacts?action=new");
  });

  it("re-parses live when the owner pastes a new transfer message manually", () => {
    h.search = "";
    render(<ShareIntakePage />);

    expect(screen.queryByTestId("share-intake-parsed")).toBeNull();
    fireEvent.change(screen.getByTestId("share-intake-textarea"), {
      target: { value: "Scotiabank confirmation: Transferred TTD 420.00 Ref BNS-77120" },
    });

    expect(screen.getByTestId("parsed-bank")).toHaveTextContent("Scotiabank");
    expect(screen.getByTestId("parsed-amount")).toHaveTextContent("TTD 420.00");
    expect(screen.getByTestId("parsed-ref")).toHaveTextContent("BNS-77120");
  });
});
