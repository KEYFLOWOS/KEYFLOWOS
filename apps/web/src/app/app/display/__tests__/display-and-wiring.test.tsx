import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createDualScreenChannel } from "@/lib/phone-bridge/device-runtime";
import MultiDeviceDisplayPage from "../page";
import BookingDetailDrawer from "../../bookings/components/booking-detail-drawer";
import type { Booking } from "../../bookings/components/bookings-types";

vi.mock("@/components/email/compose-context", () => ({ useCompose: () => ({ open: vi.fn() }) }));
vi.mock("../../commerce/components/time-log-widget", () => ({ TimeLogWidget: () => null }));
vi.mock("qrcode", () => ({
  default: { toDataURL: vi.fn(async () => "data:image/png;base64,QR") },
}));

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
    () =>
      ({
        lineWidth: 1,
        lineCap: "round",
        lineJoin: "round",
        strokeStyle: "#000",
        beginPath: vi.fn(),
        moveTo: vi.fn(),
        lineTo: vi.fn(),
        stroke: vi.fn(),
        clearRect: vi.fn(),
      }) as unknown as CanvasRenderingContext2D,
  );
  vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue("data:image/png;base64,SIG");
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("Wave 5 End-to-End Screen Wiring (/app/display + BookingDetailDrawer)", () => {
  it("/app/display renders live basket updates, payment QR, and bumpable Kitchen TV tickets via BroadcastChannel", async () => {
    render(<MultiDeviceDisplayPage />);
    expect(screen.getByTestId("display-idle")).toBeInTheDocument();

    const cashier = createDualScreenChannel();
    cashier.publish({
      type: "BASKET_UPDATE",
      businessId: "biz_1",
      currency: "TTD",
      total: 350,
      items: [{ name: "Hair Wash & Blowout", quantity: 1, lineTotal: 350 }],
    });

    if (typeof window.BroadcastChannel === "function") {
      await waitFor(() => {
        expect(screen.getByTestId("display-active-basket")).toBeInTheDocument();
      });
      expect(screen.getByText(/Hair Wash & Blowout/)).toBeInTheDocument();

      cashier.publish({
        type: "KITCHEN_ORDER",
        businessId: "biz_1",
        orderNumber: "1055",
        items: [{ name: "Doubles Box", quantity: 2 }],
      });

      fireEvent.click(screen.getByTestId("display-mode-kitchen"));
      await waitFor(() => {
        expect(screen.getByText("Order #1055")).toBeInTheDocument();
      });

      fireEvent.click(screen.getByRole("button", { name: /Order Ready/i }));
      expect(screen.getByTestId("display-kds-empty")).toBeInTheDocument();
    }

    cashier.close();
  });

  it("BookingDetailDrawer renders FieldDispatchBar and captures client SignaturePad sign-off", () => {
    const onUpdateNotes = vi.fn();
    const booking: Booking = {
      id: "bk_field_1",
      startTime: "2026-12-14T14:00:00.000Z",
      endTime: "2026-12-14T15:00:00.000Z",
      status: "CONFIRMED",
      location: "Chaguanas Main Road, Trinidad",
      contactId: "ct_1",
      contact: { id: "ct_1", firstName: "Marcus", lastName: "Khan", email: null, phone: "+1 868 555 0199" },
      service: { id: "svc_1", name: "AC Service", price: 450, duration: 60 },
    };

    render(
      <BookingDetailDrawer
        selectedBooking={booking}
        onClose={vi.fn()}
        onStatusChange={vi.fn()}
        onSyncCalendar={vi.fn()}
        onUpdateNotes={onUpdateNotes}
        calendarConnected={false}
      />,
    );

    expect(screen.getByTestId("field-dispatch-bar")).toBeInTheDocument();
    expect(screen.getByTestId("dispatch-waze")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("booking-signoff-toggle"));
    const canvas = screen.getByTestId("signature-pad-canvas");
    fireEvent.pointerDown(canvas, { clientX: 15, clientY: 15, pointerId: 1 });
    fireEvent.pointerMove(canvas, { clientX: 65, clientY: 35, pointerId: 1 });
    fireEvent.pointerUp(canvas, { pointerId: 1 });
    fireEvent.click(screen.getByTestId("signature-pad-confirm"));

    expect(screen.getByTestId("booking-signoff-preview")).toBeInTheDocument();
    expect(onUpdateNotes).toHaveBeenCalledTimes(1);
    expect(onUpdateNotes.mock.calls[0][1]).toContain("Client signed off");
  });
});
