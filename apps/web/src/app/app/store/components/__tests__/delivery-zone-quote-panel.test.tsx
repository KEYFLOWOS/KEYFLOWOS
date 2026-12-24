import { describe, it, expect, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { DeliveryZoneQuotePanel } from "../delivery-zone-quote-panel";

describe("DeliveryZoneQuotePanel (deterministic spatial engine)", () => {
  afterEach(() => {
    cleanup();
  });

  it("stays collapsed by default, quotes inside-zone distance/fee/ETA, and fails closed outside polygon", () => {
    render(<DeliveryZoneQuotePanel currency="TTD" />);
    expect(screen.queryByTestId("delivery-zone-quote-body")).toBeNull();

    fireEvent.click(screen.getByTestId("delivery-zone-quote-toggle"));
    const inside = screen.getByTestId("delivery-quote-output");
    expect(inside.textContent).toContain("Primary Service Zone");
    expect(inside.textContent).toMatch(/TTD \d+\.\d{2}/);
    expect(inside.textContent).toMatch(/\d+ min/);

    // Move destination far outside the service polygon -> must report Outside Service Zone
    fireEvent.change(screen.getByLabelText("Destination latitude"), { target: { value: "12.5000" } });
    const outside = screen.getByTestId("delivery-quote-output");
    expect(outside.textContent).toContain("Outside Service Zone");

    // Negative control: out-of-range latitude fails closed with validation error
    fireEvent.change(screen.getByLabelText("Destination latitude"), { target: { value: "99.9" } });
    expect(screen.getByTestId("delivery-quote-error").textContent).toMatch(/lat/i);
  });
});
