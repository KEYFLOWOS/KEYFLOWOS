import { describe, expect, it } from "vitest";
import {
  computeBusinessReadinessScoreboard,
  evaluateBookingDepositGuard,
  scoreCustomerRfmCohorts,
} from "../business-readiness-and-retention-engine";

describe("business-readiness-and-retention-engine (Wave 7: PKT-06, COMP-07, COMP-09)", () => {
  it("computes exact 0-100% readiness score and surfaces the single next best phone tap", () => {
    const empty = computeBusinessReadinessScoreboard({
      businessName: "",
      hasLogoOrBrandColors: false,
      connectedSocialOrGoogleCount: 0,
      hasWebsiteOrStorefront: false,
      productOrServiceCount: 0,
      contactCount: 0,
      invoiceCount: 0,
      paidInvoiceCount: 0,
      expenseCount: 0,
      bookingCount: 0,
    });
    expect(empty.scorePct).toBe(0);
    expect(empty.stageLabel).toBe("Idea Stage");
    expect(empty.nextBestAction?.id).toBe("brand_identity");

    const full = computeBusinessReadinessScoreboard({
      businessName: "Aurora Studio",
      hasLogoOrBrandColors: true,
      connectedSocialOrGoogleCount: 3,
      hasWebsiteOrStorefront: true,
      productOrServiceCount: 4,
      contactCount: 12,
      invoiceCount: 5,
      paidInvoiceCount: 3,
      expenseCount: 2,
      bookingCount: 4,
    });
    expect(full.scorePct).toBe(100);
    expect(full.completedCount).toBe(7);
    expect(full.stageLabel).toBe("Sovereign Operator");
    expect(full.nextBestAction).toBeNull();
  });

  it("segments live customers into deterministic RFM cohorts using exact integer cents", () => {
    const result = scoreCustomerRfmCohorts(
      [
        {
          id: "c-champ",
          name: "Maya Lin",
          orderCount: 6,
          lifetimeSpendCents: 250_000,
          daysSinceLastActivity: 4,
        },
        {
          id: "c-risk",
          name: "Devon Brooks",
          orderCount: 2,
          lifetimeSpendCents: 80_000,
          daysSinceLastActivity: 48,
        },
        {
          id: "c-first",
          name: "Sonia Patel",
          orderCount: 1,
          lifetimeSpendCents: 35_000,
          daysSinceLastActivity: 10,
        },
        {
          id: "c-prospect",
          name: "Alex Rivera",
          orderCount: 0,
          lifetimeSpendCents: 0,
          daysSinceLastActivity: 2,
        },
      ],
      "Aurora Studio",
    );

    expect(result.totalCustomers).toBe(4);
    expect(result.totalLifetimeCents).toBe(365_000);
    expect(result.counts.champions).toBe(1);
    expect(result.counts.at_risk_winback).toBe(1);
    expect(result.counts.first_time_buyers).toBe(1);
    expect(result.counts.warm_prospects).toBe(1);
    // Win-back cohort is prioritized first for immediate revenue recovery
    expect(result.customers[0]?.id).toBe("c-risk");
    expect(result.customers[0]?.draftMessage).toContain("Aurora Studio");
  });

  it("scores booking no-show risk and calculates exact-cent deposit protection", () => {
    const guard = evaluateBookingDepositGuard(
      [
        {
          id: "bk-high",
          customerName: "Jordan Cole",
          serviceName: "Full Brand Shoot",
          startTimeIso: "2026-12-31T14:00:00Z",
          priceCents: 120_000,
          status: "PENDING",
          depositPaid: false,
          isRepeatCustomer: false,
          leadTimeDays: 9,
        },
        {
          id: "bk-safe",
          customerName: "Maya Lin",
          serviceName: "Strategy Check-in",
          startTimeIso: "2026-12-30T10:00:00Z",
          priceCents: 40_000,
          status: "CONFIRMED",
          depositPaid: true,
          isRepeatCustomer: true,
          leadTimeDays: 1,
        },
      ],
      30,
      "Aurora Studio",
    );

    expect(guard.highRiskCount).toBe(1);
    expect(guard.protectedRevenueCents).toBe(40_000);
    expect(guard.atRiskRevenueCents).toBe(120_000);
    expect(guard.recommendedDepositTotalCents).toBe(36_000);
    expect(guard.bookings[0]?.id).toBe("bk-high");
    expect(guard.bookings[0]?.riskTier).toBe("high");
    expect(guard.bookings[0]?.reminderDraft).toContain("$360.00");
    expect(guard.bookings[1]?.riskTier).toBe("low");
  });
});
