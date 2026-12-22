import { describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { renderHook, act } from "@testing-library/react";
import { useInvoiceForm } from "../../../commerce/hooks/use-invoice-form";
import { useQuoteForm } from "../../../commerce/hooks/use-quote-form";

const setFieldMock = vi.fn();
const handleSaveFieldsMock = vi.fn().mockResolvedValue(undefined);

vi.mock("framer-motion", () => ({
  motion: {
    div: ({ children, ...props }: Record<string, unknown>) => <div {...props}>{children as React.ReactNode}</div>,
  },
}));

vi.mock("../payments-tab", () => ({
  PaymentsTab: () => <div data-testid="payments-tab" />,
}));

vi.mock("../use-business-settings", () => ({
  useBusinessSettings: () => ({
    business: { id: "biz_1", name: "Acme Trading" },
    form: {
      name: "Acme Trading",
      slug: "acme",
      timezone: "America/Port_of_Spain",
      currency: "TTD",
      logoUrl: "",
      address: "",
      phone: "",
      email: "",
      website: "",
      facebook: "",
      instagram: "",
      twitter: "",
      linkedin: "",
      tiktok: "",
      youtube: "",
      whatsapp: "",
      primaryColor: "#F97316",
      secondaryColor: "#14B8A6",
      defaultTaxRate: "",
      vatNumber: "",
      invoiceTemplate: "classic",
      quoteTemplate: "classic",
      tagline: "",
      description: "",
      city: "",
      country: "",
    },
    loading: false,
    saving: false,
    setField: setFieldMock,
    handleSaveFields: handleSaveFieldsMock,
  }),
}));

import BusinessSettingsPage from "../page";

describe("TAX-DEFAULT-OFF-WEB (FU-L-032 / VAT-BASICS)", () => {
  it("renders blank default tax rate with one-click 12.5% VAT and Off (0%) presets", () => {
    setFieldMock.mockClear();
    render(<BusinessSettingsPage />);

    const input = screen.getByLabelText("Default tax rate (%)") as HTMLInputElement;
    expect(input.value).toBe("");

    fireEvent.click(screen.getByRole("button", { name: "12.5% VAT" }));
    expect(setFieldMock).toHaveBeenCalledWith("defaultTaxRate", "12.5");

    fireEvent.click(screen.getByRole("button", { name: "Off (0%)" }));
    expect(setFieldMock).toHaveBeenCalledWith("defaultTaxRate", "0");
  });

  it("useInvoiceForm and useQuoteForm default taxRate to blank when business rate is unset, and seed explicit rates", () => {
    const invBlank = renderHook(() => useInvoiceForm());
    expect(invBlank.result.current.invoiceForm.taxRate).toBe("");
    act(() => invBlank.result.current.resetInvoiceForm());
    expect(invBlank.result.current.invoiceForm.taxRate).toBe("");

    const invCustom = renderHook(() => useInvoiceForm(15));
    expect(invCustom.result.current.invoiceForm.taxRate).toBe("15");

    const quoteBlank = renderHook(() => useQuoteForm(null));
    expect(quoteBlank.result.current.quoteForm.taxRate).toBe("");
    act(() => quoteBlank.result.current.prefillQuote({ notes: "Test" }));
    expect(quoteBlank.result.current.quoteForm.taxRate).toBe("");

    const quoteZero = renderHook(() => useQuoteForm(0));
    expect(quoteZero.result.current.quoteForm.taxRate).toBe("0");
  });
});
