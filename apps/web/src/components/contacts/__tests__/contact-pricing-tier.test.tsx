import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const pricingApi = vi.hoisted(() => ({
  fetchContactPricingTier: vi.fn(),
  setContactPricingTier: vi.fn(),
}));

const toastApi = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
}));

const apiMock = vi.hoisted(() => ({
  apiGet: vi.fn(),
}));

vi.mock("@/lib/api", () => ({
  apiGet: apiMock.apiGet,
}));

vi.mock("@/lib/api/pricing", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/pricing")>();
  return {
    ...actual,
    fetchContactPricingTier: pricingApi.fetchContactPricingTier,
    setContactPricingTier: pricingApi.setContactPricingTier,
  };
});

vi.mock("sonner", () => ({
  toast: toastApi,
}));

import { ContactPricingTier } from "../contact-pricing-tier";

describe("FU-TIER-SELECT-READ-FAIL-SILENT & FU-TIER-SELECT-WRITE-PERMISSION: ContactPricingTier", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    apiMock.apiGet.mockResolvedValue({
      data: { role: "STAFF", modules: { revenue: "write" } },
      error: null,
    });
  });

  it("shows a disabled loading select rather than Catalog price while the initial read is in flight", async () => {
    let resolveRead!: (value: { data: { pricingTier: null }; error: null }) => void;
    pricingApi.fetchContactPricingTier.mockReturnValue(
      new Promise((resolve) => {
        resolveRead = resolve;
      }),
    );

    render(<ContactPricingTier contactId="ct-1" businessId="biz-1" />);

    const select = screen.getByLabelText("Pricing tier") as HTMLSelectElement;
    expect(select).toBeDisabled();
    expect(screen.getByText("Loading…")).toBeInTheDocument();
    expect(screen.queryByText("Catalog price")).not.toBeInTheDocument();

    resolveRead({ data: { pricingTier: null }, error: null });
    await waitFor(() => expect(select).not.toBeDisabled());
    expect(screen.getByText("Catalog price")).toBeInTheDocument();
  });

  it("shows an error alert and Retry button without displaying Catalog price when the read returns an error, and recovers on Retry", async () => {
    pricingApi.fetchContactPricingTier
      .mockResolvedValueOnce({ data: null, error: "Network unavailable" })
      .mockResolvedValueOnce({ data: { pricingTier: "WHOLESALE" }, error: null });

    render(<ContactPricingTier contactId="ct-2" businessId="biz-1" />);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Network unavailable");
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
    expect(screen.queryByText("Catalog price")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    const select = (await screen.findByLabelText("Pricing tier")) as HTMLSelectElement;
    await waitFor(() => expect(select).not.toBeDisabled());
    expect(select.value).toBe("WHOLESALE");
    expect(pricingApi.fetchContactPricingTier).toHaveBeenCalledTimes(2);
    expect(pricingApi.fetchContactPricingTier).toHaveBeenLastCalledWith("ct-2", "biz-1");
  });

  it("shows fallback error text and Retry when fetchContactPricingTier rejects", async () => {
    pricingApi.fetchContactPricingTier
      .mockRejectedValueOnce(new Error("timeout"))
      .mockResolvedValueOnce({ data: { pricingTier: null }, error: null });

    render(<ContactPricingTier contactId="ct-3" businessId="biz-1" />);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Could not load pricing tier");
    expect(screen.queryByText("Catalog price")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    const select = (await screen.findByLabelText("Pricing tier")) as HTMLSelectElement;
    await waitFor(() => expect(select).not.toBeDisabled());
    expect(select.value).toBe("");
    expect(screen.getByText("Catalog price")).toBeInTheDocument();
  });

  it("disables the select and does not send writes when member revenue level is read or none (scoped to bound businessId)", async () => {
    pricingApi.fetchContactPricingTier.mockResolvedValue({ data: { pricingTier: "WHOLESALE" }, error: null });

    for (const level of ["read", "none"] as const) {
      apiMock.apiGet.mockResolvedValue({
        data: { role: "STAFF", modules: { revenue: level } },
        error: null,
      });
      const { unmount } = render(<ContactPricingTier contactId={`ct-${level}`} businessId="biz-bound" />);
      const select = (await screen.findByLabelText("Pricing tier")) as HTMLSelectElement;
      await waitFor(() => expect(select.value).toBe("WHOLESALE"));
      await waitFor(() => expect(select).toBeDisabled());
      expect(apiMock.apiGet).toHaveBeenCalledWith("/identity/businesses/biz-bound/my-access");
      expect(select).toHaveAttribute("title", "Requires revenue write permission to change pricing tier");
      fireEvent.change(select, { target: { value: "VIP" } });
      expect(pricingApi.setContactPricingTier).not.toHaveBeenCalled();
      unmount();
    }
  });

  it("preserves optimistic save and rollback on save failure when member has revenue write", async () => {
    pricingApi.fetchContactPricingTier.mockResolvedValue({ data: { pricingTier: null }, error: null });
    pricingApi.setContactPricingTier
      .mockResolvedValueOnce({ data: null, error: "Forbidden" })
      .mockResolvedValueOnce({ data: { pricingTier: "WHOLESALE" }, error: null });

    render(<ContactPricingTier contactId="ct-4" businessId="biz-1" />);

    const select = (await screen.findByLabelText("Pricing tier")) as HTMLSelectElement;
    await waitFor(() => expect(select).not.toBeDisabled());

    fireEvent.change(select, { target: { value: "WHOLESALE" } });
    await waitFor(() => expect(toastApi.error).toHaveBeenCalledWith("Forbidden"));
    expect(select.value).toBe("");

    fireEvent.change(select, { target: { value: "WHOLESALE" } });
    await waitFor(() => expect(toastApi.success).toHaveBeenCalledWith("Pricing tier set to Wholesale"));
    expect(select.value).toBe("WHOLESALE");
  });
});
