/**
 * FU-BPM-ORDER-DETAILS-NOOPENER:
 * 1. View Order Details opens the new tab with `noopener,noreferrer`.
 * 2. The "No payment was taken: the business will send you an invoice." notice
 *    is shown only when no pay links are already offered on the confirmation.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { OrderConfirmation } from "../order-confirmation";

const BASE_PROPS = {
  isOrder: false,
  businessName: "Key Studio",
  primaryColor: "#F97316",
  secondaryColor: "#14B8A6",
  accentColor: "#F97316",
  confirmedDetails: null,
  calendarUrl: null,
  apiBase: "https://api.example.test",
  orderTotal: 100,
  orderCurrency: "TTD",
  customerEmail: "ada@example.test",
  onContinueShopping: vi.fn(),
  formatDate: (d: string) => d,
  formatTime: (t: string) => t,
};

describe("FU-BPM-ORDER-DETAILS-NOOPENER: OrderConfirmation security and invoice notice", () => {
  let openSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    openSpy = vi.spyOn(window, "open").mockImplementation(() => null);
  });

  afterEach(() => {
    cleanup();
    openSpy.mockRestore();
  });

  it("opens View Order Details with noopener,noreferrer", () => {
    render(
      <OrderConfirmation
        {...BASE_PROPS}
        isOrder
        orderNumber="ORD-100"
        orderId="ord_100"
        bookingResults={[]}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "View order details" }));
    expect(openSpy).toHaveBeenCalledWith(
      expect.stringContaining("/site/storefront/public/order/ord_100"),
      "_blank",
      "noopener,noreferrer",
    );
  });

  it("hides 'the business will send you an invoice' when pay links are present, and shows it when none are", () => {
    const { rerender } = render(
      <OrderConfirmation
        {...BASE_PROPS}
        isOrder={false}
        bookingResults={[{ bookingId: "bk_1", invoiceUrl: "/public/invoice/tok_abc12345" }]}
      />,
    );
    expect(screen.queryByText(/business will send you an invoice/i)).not.toBeInTheDocument();

    rerender(
      <OrderConfirmation
        {...BASE_PROPS}
        isOrder={false}
        bookingResults={[{ bookingId: "bk_1" }]}
      />,
    );
    expect(screen.getByText(/business will send you an invoice/i)).toBeInTheDocument();
  });
});
