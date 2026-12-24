import { describe, it, expect, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { SeasonalForecastPanel } from "../seasonal-forecast-panel";

describe("SeasonalForecastPanel (Engine E05 Holt-Winters)", () => {
  afterEach(() => {
    cleanup();
  });

  it("stays collapsed by default, computes additive Holt-Winters seasonal forecast, and fails closed with fewer than 2 seasons", () => {
    render(<SeasonalForecastPanel currency="TTD" />);
    expect(screen.queryByTestId("seasonal-forecast-body")).toBeNull();

    fireEvent.click(screen.getByTestId("seasonal-forecast-toggle"));
    const out = screen.getByTestId("seasonal-forecast-output");
    expect(out.textContent).toContain("Forecast +1");
    expect(out.textContent).toContain("P+4:");

    // Negative control: < 2 * seasonLength observations fails closed
    fireEvent.change(screen.getByLabelText("Historical seasonal revenue series"), {
      target: { value: "100, 200, 300" },
    });
    expect(screen.getByTestId("seasonal-forecast-error").textContent).toMatch(/requires at least 8/i);
    expect(screen.queryByTestId("seasonal-forecast-output")).toBeNull();
  });
});
