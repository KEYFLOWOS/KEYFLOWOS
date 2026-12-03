/**
 * CHECKOUT-GETTING-PAID (FU-L-061, RND-D-V1-JOURNEYS section 3.1): Your page > Launch's "Payment methods visible"
 * reads Getting paid, as store readiness answers it (its no-payment check, which the server reads through the shared
 * Getting paid reader).
 *
 * At origin/main 1be773a82 the item was checked from the count of active DELIVERY methods
 * (hasPaymentMethods={activeDeliveryMethodsCount > 0}): a store with pickup set up and no way to pay showed payment
 * methods as visible, and a store taking bank transfer with no delivery method showed them missing.
 *
 *   LPR-01  readiness says a payment method is set up and no delivery method is active: the item is checked
 *   LPR-02  readiness says no payment method while a delivery method is active: the item is not checked
 */
import { describe, it, expect, vi, afterEach, beforeAll } from "vitest";
import React from "react";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";

const api = vi.hoisted(() => ({ apiGet: vi.fn(async () => ({ data: null, error: null })), apiPost: vi.fn(async () => ({ data: null, error: null })) }));
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, apiGet: api.apiGet, apiPost: api.apiPost };
});

import { LaunchMode } from "../launch-mode";

beforeAll(() => {
  class NoopObserver {
    observe() {}
    disconnect() {}
    unobserve() {}
    takeRecords() { return []; }
  }
  vi.stubGlobal("IntersectionObserver", NoopObserver);
});

afterEach(() => cleanup());

function readiness(paymentResolved: boolean) {
  return {
    scores: { overall: 50, launch: 50, conversion: 50, merchandising: 50, promotion: 50 },
    items: [
      { id: "no-payment", category: "launch", severity: "blocker", title: "No Payment Method", detail: "", actionLabel: "Setup Payments", actionTab: "operations", resolved: paymentResolved },
    ],
  };
}

function mount(paymentResolved: boolean, activeDeliveryMethodsCount: number) {
  render(
    <LaunchMode
      businessId="biz_lpr"
      storeEnabled
      slug="lpr-co"
      currentSlug="lpr-co"
      publicUrl="https://app.keyflow.test/book/lpr-co"
      onSlugChange={() => {}}
      onSaveSlug={async () => {}}
      slugSaving={false}
      businessData={{ name: "LPR Co", slug: "lpr-co" }}
      services={[]}
      commerceProducts={[]}
      hasHeroImage={false}
      hoursConfigured={false}
      hasTestimonials={false}
      activeDeliveryMethodsCount={activeDeliveryMethodsCount}
      readiness={readiness(paymentResolved) as never}
      onModeChange={() => {}}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: /Trust & Conversion Checklist/ }));
  return screen.getByText("Payment methods visible");
}

describe("Launch's 'Payment methods visible' reads Getting paid (CHECKOUT-GETTING-PAID)", () => {
  it("LPR-01: a payment method set up and no delivery method: checked", () => {
    // At 1be773a82: not checked (no delivery method).
    expect(mount(true, 0).className).toMatch(/line-through/);
  });

  it("LPR-02: no payment method and a delivery method active: not checked", () => {
    // At 1be773a82: checked (a delivery method is active).
    expect(mount(false, 2).className).not.toMatch(/line-through/);
  });
});
