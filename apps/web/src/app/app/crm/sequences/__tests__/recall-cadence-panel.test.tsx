import { render, screen, fireEvent } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { RecallCadencePanel } from "../recall-cadence-panel";

describe("RecallCadencePanel", () => {
  it("stays collapsed by default to prevent UI clutter", () => {
    render(<RecallCadencePanel />);
    const toggle = screen.getByRole("button", {
      name: /Recall, Warranty & Maintenance Cadence Planner/i,
    });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByLabelText(/Cadence pack preset/i)).toBeNull();
  });

  it("ranks OVERDUE, DUE, and UPCOMING recall actions deterministically and respects opt-out pausing", () => {
    render(<RecallCadencePanel />);
    fireEvent.click(
      screen.getByRole("button", {
        name: /Recall, Warranty & Maintenance Cadence Planner/i,
      }),
    );

    const listItems = screen.getAllByRole("listitem");
    expect(listItems.length).toBe(3);
    // First item must be OVERDUE (Nadia Persad, 180d after 2026-06-01 = 2026-11-28 vs 2026-12-23)
    expect(listItems[0].textContent).toMatch(/Nadia Persad/i);
    expect(listItems[0].textContent).toMatch(/OVERDUE/i);
    // Remaining two items are UPCOMING
    expect(listItems[1].textContent).toMatch(/Keisha Mohammed/i);
    expect(listItems[2].textContent).toMatch(/Marcus Ali/i);

    // Pausing Nadia removes her from the emitted queue immediately
    fireEvent.click(
      screen.getByRole("button", { name: /Pause: Nadia Persad/i }),
    );
    const remaining = screen.getAllByRole("listitem");
    expect(remaining.length).toBe(2);
    expect(remaining.some((li) => /OVERDUE/.test(li.textContent ?? ""))).toBe(false);
  });

  it("switches cleanly between industry cadence presets", () => {
    render(<RecallCadencePanel />);
    fireEvent.click(
      screen.getByRole("button", {
        name: /Recall, Warranty & Maintenance Cadence Planner/i,
      }),
    );

    fireEvent.change(screen.getByLabelText(/Cadence pack preset/i), {
      target: { value: "field_pm" },
    });
    const listItems = screen.getAllByRole("listitem");
    expect(listItems.length).toBe(2);
    expect(listItems[0].textContent).toMatch(/Port of Spain Chiller Unit #2/i);
    expect(listItems[0].textContent).toMatch(/OVERDUE/i);
    expect(listItems[1].textContent).toMatch(/Audiometer Bench #A4/i);
    expect(listItems[1].textContent).toMatch(/UPCOMING/i);
  });
});
