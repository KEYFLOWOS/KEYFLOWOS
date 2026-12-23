import { describe, it, expect, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import type { StaffMember } from "../bookings-types";
import { DispatchSchedulerPanel } from "../dispatch-scheduler-panel";

describe("DispatchSchedulerPanel (Engine E02)", () => {
  afterEach(() => {
    cleanup();
  });

  const staff: StaffMember[] = [
    { id: "st_1", name: "Dr. Priya Ram", email: "priya@clinic.tt" },
    { id: "st_2", name: "Marcus Lee", email: "marcus@clinic.tt" },
  ];

  it("stays collapsed by default, assigns default jobs deterministically, and surfaces exact NO_SKILL_MATCH reason for unsatisfied jobs", () => {
    render(<DispatchSchedulerPanel staff={staff} />);

    expect(screen.queryByTestId("dispatch-scheduler-body")).toBeNull();
    fireEvent.click(screen.getByTestId("dispatch-scheduler-toggle"));

    const res = screen.getByTestId("dispatch-schedule-result");
    expect(res.textContent).toContain("Assigned (2)");
    expect(res.textContent).toContain("Unassigned (0)");

    // Add a job requiring a skill nobody on the team has -> must report NO_SKILL_MATCH honestly
    fireEvent.change(screen.getByLabelText("New job label"), {
      target: { value: "Surgical Calibration" },
    });
    fireEvent.change(screen.getByLabelText("New job required skill"), {
      target: { value: "cochlear_surgery" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Add Job/i }));

    const updated = screen.getByTestId("dispatch-schedule-result");
    expect(updated.textContent).toContain("Unassigned (1)");
    expect(updated.textContent).toContain("Surgical Calibration");
    expect(updated.textContent).toContain("NO_SKILL_MATCH");
  });

  it("shows honest prompt when no staff members exist", () => {
    render(<DispatchSchedulerPanel staff={[]} />);
    fireEvent.click(screen.getByTestId("dispatch-scheduler-toggle"));
    expect(screen.getByTestId("dispatch-scheduler-body").textContent).toMatch(
      /Add at least one staff member/i,
    );
  });
});
