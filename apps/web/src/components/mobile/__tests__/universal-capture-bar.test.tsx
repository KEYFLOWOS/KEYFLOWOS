import { describe, it, expect, afterEach } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { v1HiddenModuleForPath } from "@keyflow/shared";
import { UniversalCaptureBar, UNIVERSAL_CAPTURE_ACTIONS } from "../universal-capture-bar";

afterEach(() => {
  cleanup();
});

describe("UniversalCaptureBar", () => {
  it("opens and closes the 1-thumb quick-capture menu and exposes Expense + Voice doors when KEY is enabled", () => {
    render(<UniversalCaptureBar keyDisabled={false} />);

    expect(screen.queryByTestId("universal-capture-menu")).toBeNull();
    expect(screen.getByTestId("capture-bar-scan-receipt")).toHaveAttribute("href", "/app/expenses");
    expect(screen.getByTestId("capture-bar-voice-key")).toHaveAttribute("href", "/app/key/chat");

    fireEvent.click(screen.getByTestId("capture-bar-quick-toggle"));
    expect(screen.getByTestId("universal-capture-menu")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Quick Sale/i })).toHaveAttribute("href", "/app/commerce/quick-sale");
    expect(screen.getByRole("link", { name: /New Booking/i })).toHaveAttribute("href", "/app/bookings");
    expect(screen.getByRole("link", { name: /Quick Contact/i })).toHaveAttribute("href", "/app/crm/contacts?new=1");
    expect(screen.getByRole("link", { name: /Invoice/i })).toHaveAttribute("href", "/app/commerce/invoices");

    fireEvent.click(screen.getByTestId("capture-bar-quick-toggle"));
    expect(screen.queryByTestId("universal-capture-menu")).toBeNull();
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
