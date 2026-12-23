import { describe, it, expect, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { SloBurnRatePanel } from "../slo-burn-rate-panel";

describe("SloBurnRatePanel (Engine E09 read-only)", () => {
  afterEach(() => {
    cleanup();
  });

  it("stays collapsed on mount, classifies OK vs PAGE burn rates deterministically, and fails closed when errors exceed totals", () => {
    render(<SloBurnRatePanel observedHttpErrors={1} />);
    expect(screen.queryByTestId("slo-burn-rate-body")).toBeNull();

    fireEvent.click(screen.getByTestId("slo-burn-rate-toggle"));
    expect(screen.getByTestId("slo-burn-rate-result").textContent).toContain("OK");

    // Push both windows above 14.4x error budget at 99.9% SLO (budget = 0.001 -> > 1.44% error rate)
    fireEvent.change(screen.getByLabelText("Short window errors"), { target: { value: "25" } });
    fireEvent.change(screen.getByLabelText("Long window errors"), { target: { value: "250" } });
    const pageOut = screen.getByTestId("slo-burn-rate-result");
    expect(pageOut.textContent).toContain("PAGE");
    expect(pageOut.textContent).toContain("25x");

    // Negative control: errors > total fails closed cleanly
    fireEvent.change(screen.getByLabelText("Short window errors"), { target: { value: "5000" } });
    expect(screen.getByTestId("slo-burn-rate-error").textContent).toMatch(/<= window totals/i);
    expect(screen.queryByTestId("slo-burn-rate-result")).toBeNull();
  });
});
