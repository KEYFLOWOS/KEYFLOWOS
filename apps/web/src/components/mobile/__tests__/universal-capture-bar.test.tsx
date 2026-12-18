import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { v1HiddenModuleForPath } from "@keyflow/shared";

const routerPush = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: routerPush, replace: vi.fn(), back: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
}));

import { UniversalCaptureBar, UNIVERSAL_CAPTURE_ACTIONS } from "../universal-capture-bar";

beforeEach(() => {
  routerPush.mockReset();
});

afterEach(() => {
  cleanup();
});

describe("UniversalCaptureBar", () => {
  it("opens and closes the 1-thumb quick-capture menu and routes Expense, Voice, and quick actions via router.push", () => {
    render(<UniversalCaptureBar keyDisabled={false} />);

    expect(screen.queryByTestId("universal-capture-menu")).toBeNull();
    fireEvent.click(screen.getByTestId("capture-bar-scan-receipt"));
    expect(routerPush).toHaveBeenCalledWith("/app/expenses");

    fireEvent.click(screen.getByTestId("capture-bar-voice-key"));
    expect(routerPush).toHaveBeenCalledWith("/app/key/chat");

    fireEvent.click(screen.getByTestId("capture-bar-quick-toggle"));
    expect(screen.getByTestId("universal-capture-menu")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Quick Sale/i }));
    expect(routerPush).toHaveBeenCalledWith("/app/commerce/quick-sale");
    expect(screen.queryByTestId("universal-capture-menu")).toBeNull();

    fireEvent.click(screen.getByTestId("capture-bar-quick-toggle"));
    expect(screen.getByRole("button", { name: /New Booking/i })).toHaveAttribute("data-href", "/app/bookings");
    expect(screen.getByRole("button", { name: /Quick Contact/i })).toHaveAttribute("data-href", "/app/crm/contacts?action=new");
    expect(screen.getByRole("button", { name: /Invoice/i })).toHaveAttribute("data-href", "/app/commerce/invoices");
  });

  it("hides the KEY Voice door when keyDisabled is true (SEC-T4B-1 fail-closed)", () => {
    render(<UniversalCaptureBar keyDisabled={true} />);

    expect(screen.getByTestId("capture-bar-quick-toggle")).toBeInTheDocument();
    expect(screen.getByTestId("capture-bar-scan-receipt")).toBeInTheDocument();
    expect(screen.queryByTestId("capture-bar-voice-key")).toBeNull();
  });

  it("only routes to live V1 paths (zero V1_HIDDEN_MODULES collisions)", () => {
    const allPaths = [
      ...UNIVERSAL_CAPTURE_ACTIONS.map((a) => a.href.split("?")[0]),
      "/app/expenses",
      "/app/key/chat",
    ];
    for (const path of allPaths) {
      expect(v1HiddenModuleForPath(path)).toBeUndefined();
    }
  });
});
