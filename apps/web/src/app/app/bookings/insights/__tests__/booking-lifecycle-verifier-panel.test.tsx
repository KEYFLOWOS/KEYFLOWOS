import { describe, expect, it, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { BookingLifecycleVerifierPanel } from "../booking-lifecycle-verifier-panel";

afterEach(() => {
  cleanup();
});

describe("BookingLifecycleVerifierPanel (Engine E01)", () => {
  it("audits loaded bookings into active vs terminal E01 states and evaluates allowed PENDING -> CONFIRM", () => {
    render(
      <BookingLifecycleVerifierPanel
        bookings={[
          { id: "bk_1", status: "PENDING" },
          { id: "bk_2", status: "CONFIRMED" },
          { id: "bk_3", status: "COMPLETED" },
          { id: "bk_4", status: "CANCELLED" },
        ]}
      />,
    );

    expect(screen.getByText(/2 active · 2 terminal/i)).toBeInTheDocument();
    expect(screen.getByText("ALLOWED")).toBeInTheDocument();
    expect(screen.getByText("outbox:booking.confirmed")).toBeInTheDocument();
    expect(screen.queryAllByRole("alert")).toHaveLength(0);
  });

  it("denies CONFIRM with GUARD_FAILED when slot conflict or unpaid deposit fails the guard", () => {
    render(<BookingLifecycleVerifierPanel bookings={[]} />);

    fireEvent.click(screen.getByLabelText(/Slot conflict-free/i));
    expect(screen.getByText("GUARD_FAILED")).toBeInTheDocument();
    expect(
      screen.getByText(/requires conflict-free slot and satisfied deposit policy/i),
    ).toBeInTheDocument();

    // Re-enable slot conflict-free, then disable deposit policy
    fireEvent.click(screen.getByLabelText(/Slot conflict-free/i));
    expect(screen.getByText("ALLOWED")).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText(/Deposit policy satisfied/i));
    expect(screen.getByText("GUARD_FAILED")).toBeInTheDocument();
  });

  it("enforces terminal-state immutability on COMPLETED and reports NONE allowed events", () => {
    render(<BookingLifecycleVerifierPanel bookings={[{ id: "bk_9", status: "COMPLETED" }]} />);

    fireEvent.change(screen.getByLabelText(/Current state/i), {
      target: { value: "COMPLETED" },
    });
    expect(screen.getByText("TERMINAL_STATE")).toBeInTheDocument();
    expect(screen.getByText(/TERMINAL \(immutable\)/i)).toBeInTheDocument();
    expect(screen.getByText(/NONE/)).toBeInTheDocument();
  });

  it("surfaces legacy undeclared booking statuses honestly", () => {
    render(
      <BookingLifecycleVerifierPanel
        bookings={[
          { id: "bk_legacy", status: "ARCHIVED_LEGACY" },
        ]}
      />,
    );

    expect(
      screen.getByText(/1 booking\(s\) carry a legacy status outside E01 declared states/i),
    ).toBeInTheDocument();
  });
});
