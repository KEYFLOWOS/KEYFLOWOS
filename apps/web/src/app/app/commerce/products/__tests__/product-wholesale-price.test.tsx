import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const pricingApi = vi.hoisted(() => ({
  fetchProductTierPrices: vi.fn(),
  setProductTierPrices: vi.fn(),
}));

const toastApi = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
}));

vi.mock("@/lib/api/pricing", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/pricing")>();
  return {
    ...actual,
    fetchProductTierPrices: pricingApi.fetchProductTierPrices,
    setProductTierPrices: pricingApi.setProductTierPrices,
  };
});

vi.mock("sonner", () => ({
  toast: toastApi,
}));

import { ProductWholesalePrice, MAX_WHOLESALE_PRICE, validateWholesalePrice } from "../product-wholesale-price";

describe("FU-TIER-WHOLESALE-CLIENT-CHECKS: ProductWholesalePrice validation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    pricingApi.fetchProductTierPrices.mockResolvedValue({
      data: [{ tier: "VIP", price: 85 }],
      error: null,
    });
    pricingApi.setProductTierPrices.mockResolvedValue({
      data: [{ tier: "VIP", price: 85 }, { tier: "WHOLESALE", price: 72.5 }],
      error: null,
    });
  });

  it("validateWholesalePrice accepts empty, zero, up to 2 decimals, and MAX_WHOLESALE_PRICE, and rejects >2 decimals, negatives, and >max", () => {
    expect(validateWholesalePrice("")).toEqual({ price: null, error: null });
    expect(validateWholesalePrice("0")).toEqual({ price: 0, error: null });
    expect(validateWholesalePrice("12.50")).toEqual({ price: 12.5, error: null });
    expect(validateWholesalePrice("12.55")).toEqual({ price: 12.55, error: null });
    expect(validateWholesalePrice(String(MAX_WHOLESALE_PRICE))).toEqual({ price: MAX_WHOLESALE_PRICE, error: null });

    expect(validateWholesalePrice("12.125").error).toMatch(/at most 2 decimal places/i);
    expect(validateWholesalePrice("0.001").error).toMatch(/at most 2 decimal places/i);
    expect(validateWholesalePrice(String(MAX_WHOLESALE_PRICE + 1)).error).toMatch(/cannot exceed/i);
    expect(validateWholesalePrice("-5").error).toMatch(/0 or greater/i);
  });

  it("blocks saving and shows an alert when more than 2 decimal places or an over-limit amount is entered", async () => {
    render(<ProductWholesalePrice productId="prod-1" currency="TTD" />);

    const input = screen.getByLabelText("Wholesale price (TTD)") as HTMLInputElement;
    const saveButton = screen.getByRole("button", { name: /save wholesale price/i });
    await waitFor(() => expect(saveButton).not.toBeDisabled());

    fireEvent.change(input, { target: { value: "49.999" } });
    expect(saveButton).toBeDisabled();
    expect(screen.getByRole("alert")).toHaveTextContent(/at most 2 decimal places/i);
    fireEvent.click(saveButton);
    expect(pricingApi.setProductTierPrices).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: String(MAX_WHOLESALE_PRICE + 1) } });
    expect(saveButton).toBeDisabled();
    expect(screen.getByRole("alert")).toHaveTextContent(/cannot exceed/i);
    fireEvent.click(saveButton);
    expect(pricingApi.setProductTierPrices).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: "72.50" } });
    expect(saveButton).not.toBeDisabled();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    fireEvent.click(saveButton);

    await waitFor(() =>
      expect(pricingApi.setProductTierPrices).toHaveBeenCalledWith("prod-1", [
        { tier: "VIP", price: 85 },
        { tier: "WHOLESALE", price: 72.5 },
      ]),
    );
    expect(toastApi.success).toHaveBeenCalledWith("Wholesale price saved");
  });
});
