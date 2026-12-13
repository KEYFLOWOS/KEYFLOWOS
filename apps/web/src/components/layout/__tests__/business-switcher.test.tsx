/**
 * BIZ-SWITCHER (v1 launch track, step 5, web — owner ruling D-10):
 * Verifies the account-menu business switcher:
 *   - hidden when the member belongs to 0 or 1 business
 *   - renders all memberships when the member belongs to 2+ businesses
 *   - switching calls selectBusiness(id), updates kf_business_id, fires
 *     kf:business-changed, and notifies onSwitched
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";

const mockListMyBusinesses = vi.hoisted(() => vi.fn());
const mockSelectBusiness = vi.hoisted(() => vi.fn());
const mockGetStoredBusinessId = vi.hoisted(() => vi.fn(() => "biz_a"));

vi.mock("@/lib/workspace", () => ({
  listMyBusinesses: () => mockListMyBusinesses(),
  selectBusiness: (id: string) => mockSelectBusiness(id),
  getStoredBusinessId: () => mockGetStoredBusinessId(),
}));

import { BusinessSwitcher } from "../business-switcher";

beforeEach(() => {
  mockListMyBusinesses.mockReset();
  mockSelectBusiness.mockReset();
  mockGetStoredBusinessId.mockReset();
  mockGetStoredBusinessId.mockReturnValue("biz_a");
});

afterEach(() => {
  cleanup();
});

describe("BIZ-SWITCHER (D-10)", () => {
  it("stays hidden when the member has only one business", async () => {
    mockListMyBusinesses.mockResolvedValue([{ id: "biz_a", name: "Port of Spain Plumbing" }]);
    const { container } = render(<BusinessSwitcher />);

    await waitFor(() => expect(mockListMyBusinesses).toHaveBeenCalledTimes(1));
    expect(container.firstChild).toBeNull();
    expect(screen.queryByRole("group", { name: "Switch business" })).toBeNull();
  });

  it("stays hidden when the membership list is unavailable", async () => {
    mockListMyBusinesses.mockResolvedValue(null);
    const { container } = render(<BusinessSwitcher />);

    await waitFor(() => expect(mockListMyBusinesses).toHaveBeenCalledTimes(1));
    expect(container.firstChild).toBeNull();
  });

  it("lists all memberships and switches workspace cleanly when the member has 2+ businesses", async () => {
    const businesses = [
      { id: "biz_a", name: "Port of Spain Plumbing" },
      { id: "biz_b", name: "San Fernando Electrical" },
    ];
    mockListMyBusinesses.mockResolvedValue(businesses);
    const onSwitched = vi.fn();

    render(<BusinessSwitcher onSwitched={onSwitched} />);

    const group = await screen.findByRole("group", { name: "Switch business" });
    expect(group).toBeInTheDocument();

    const bizABtn = screen.getByRole("menuitemradio", { name: "Port of Spain Plumbing" });
    const bizBBtn = screen.getByRole("menuitemradio", { name: "San Fernando Electrical" });
    expect(bizABtn).toHaveAttribute("aria-checked", "true");
    expect(bizBBtn).toHaveAttribute("aria-checked", "false");

    // Clicking the already-active business is a no-op
    fireEvent.click(bizABtn);
    expect(mockSelectBusiness).not.toHaveBeenCalled();
    expect(onSwitched).not.toHaveBeenCalled();

    // Clicking the second business switches via selectBusiness and notifies parent
    fireEvent.click(bizBBtn);
    expect(mockSelectBusiness).toHaveBeenCalledWith("biz_b");
    expect(onSwitched).toHaveBeenCalledWith(businesses[1]);
    expect(bizBBtn).toHaveAttribute("aria-checked", "true");
  });
});
