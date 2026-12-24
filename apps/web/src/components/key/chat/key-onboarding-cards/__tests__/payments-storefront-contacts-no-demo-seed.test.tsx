import React from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { PaymentsStorefrontContactsCard } from "../comprehensive-cards";
import * as onboardingApi from "@/lib/api/onboarding-concierge";

vi.mock("@/lib/workspace", () => ({
  getStoredBusinessId: () => "biz_demo_remove_1",
}));

vi.mock("@/lib/api/business-profile", () => ({
  updateBusinessProfile: vi.fn().mockResolvedValue({ data: {} }),
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

describe("FU-L-030 (DEMO-SEED-DOOR-REMOVE): PaymentsStorefrontContactsCard", () => {
  it("renders no 'Seed sample contact' control when the business has no contacts and does not export seedDemoData", () => {
    render(
      <PaymentsStorefrontContactsCard
        card={{
          type: "payments-storefront-contacts",
          title: "Payments, storefront & contacts",
          data: {
            setupStatus: { contacts: false },
            business: { slug: "acme", storeEnabled: false, metaData: {} },
          },
        }}
      />,
    );

    expect(screen.getByText(/No contacts yet\. You can add them later in the CRM\./i)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /seed sample contact/i })).toBeNull();
    expect(screen.queryByText(/seed a sample contact/i)).toBeNull();
    expect("seedDemoData" in onboardingApi).toBe(false);
  });
});
