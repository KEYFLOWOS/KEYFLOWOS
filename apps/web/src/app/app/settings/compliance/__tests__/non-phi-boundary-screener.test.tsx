import { render, screen, fireEvent } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { NonPhiBoundaryScreener } from "../non-phi-boundary-screener";

describe("NonPhiBoundaryScreener", () => {
  it("stays collapsed by default to prevent UI clutter", () => {
    render(<NonPhiBoundaryScreener />);
    const toggle = screen.getByRole("button", { name: /Non-PHI Privacy Boundary Screener/i });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByLabelText(/Payload \/ Free-Text Note Screener/i)).toBeNull();
  });

  it("allows clean operational payloads and fails closed on clinical PHI payloads in NON_PHI_PRACTICE mode", () => {
    render(<NonPhiBoundaryScreener />);
    fireEvent.click(screen.getByRole("button", { name: /Non-PHI Privacy Boundary Screener/i }));

    expect(screen.getByText(/ALLOWED \(OK\)/i)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Load Clinical PHI Sample/i }));
    expect(screen.getByText(/BLOCKED \(NON_PHI_BOUNDARY_VIOLATION\)/i)).toBeTruthy();
    expect(screen.getByText(/PROHIBITED_FIELD_KEY/i)).toBeTruthy();
    expect(screen.getByText(/ICD10_DIAGNOSIS_CODE/i)).toBeTruthy();
    expect(screen.getByText(/CLINICAL_AUDIOGRAM_MEASUREMENT/i)).toBeTruthy();
    expect(screen.getByText(/PRESCRIPTION_OR_DOSAGE/i)).toBeTruthy();
  });

  it("strips prohibited clinical intake fields in NON_PHI_PRACTICE mode and allows them in STANDARD mode", () => {
    render(<NonPhiBoundaryScreener />);
    fireEvent.click(screen.getByRole("button", { name: /Non-PHI Privacy Boundary Screener/i }));

    expect(screen.getByText(/Allowed Fields \(5\)/i)).toBeTruthy();
    expect(screen.getByText(/Stripped \/ Hidden \(3\)/i)).toBeTruthy();
    expect(screen.getByText(/diagnosis, audiogram, soapNote/i)).toBeTruthy();

    fireEvent.change(screen.getByLabelText(/Compliance Mode/i), {
      target: { value: "STANDARD" },
    });
    expect(screen.getByText(/Allowed Fields \(8\)/i)).toBeTruthy();
    expect(screen.getByText(/Stripped \/ Hidden \(0\)/i)).toBeTruthy();
  });
});
