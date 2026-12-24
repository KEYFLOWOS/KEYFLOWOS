import { describe, it, expect, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { CadencePaydayGuardPanel } from "../cadence-payday-guard-panel";

describe("CadencePaydayGuardPanel (deterministic growth guard)", () => {
  afterEach(() => {
    cleanup();
  });

  it("stays collapsed by default, passes balanced payday schedule, and blocks quiet-hour or promo-spam slots", () => {
    render(<CadencePaydayGuardPanel />);
    expect(screen.queryByTestId("cadence-guard-body")).toBeNull();

    fireEvent.click(screen.getByTestId("cadence-guard-toggle"));
    const passReport = screen.getByTestId("cadence-guard-report");
    expect(passReport.textContent).toContain("Schedule Passed All Cadence Guardrails");
    expect(passReport.textContent).toContain("Payday promos: 1");

    // Negative control: adding a 23:00 direct promo breaches quiet hours AND >25% promo ratio
    fireEvent.change(screen.getByLabelText("Slot local hour"), { target: { value: "23" } });
    fireEvent.click(screen.getByRole("button", { name: /Add Slot/i }));

    const failReport = screen.getByTestId("cadence-guard-report");
    expect(failReport.textContent).toContain("Cadence Blocked");
    expect(failReport.textContent).toContain("CIRCADIAN_QUIET_HOUR");
    expect(failReport.textContent).toContain("PILLAR_RATIO_PROMO_HIGH");
  });
});
