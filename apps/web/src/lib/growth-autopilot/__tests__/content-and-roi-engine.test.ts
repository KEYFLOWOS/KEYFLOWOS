import { describe, expect, it } from "vitest";
import {
  buildServerConversionEnvelope,
  computeAdRoiFunnel,
  formatCentsUsd,
  generate30DayContentSchedule,
  selectApprovedPostsForQueue,
} from "../content-and-roi-engine";

describe("content-and-roi-engine (Wave C: PKT-02 + PKT-03)", () => {
  it("generates deterministic 30-day schedules for 3x/wk (12), 5x/wk (20), and daily (30) starting in draft (D-384)", () => {
    const base = {
      businessName: "Nova Studio",
      mode: "services" as const,
      startDateIso: "2026-12-29T10:00:00.000Z",
    };

    const s3 = generate30DayContentSchedule({ ...base, cadence: "3x_week" });
    const s5 = generate30DayContentSchedule({ ...base, cadence: "5x_week" });
    const sd = generate30DayContentSchedule({ ...base, cadence: "daily" });

    expect(s3).toHaveLength(12);
    expect(s5).toHaveLength(20);
    expect(sd).toHaveLength(30);
    expect(s5.every((p) => p.status === "draft")).toBe(true);
    expect(s5.every((p) => p.withinLimit)).toBe(true);

    // D-384 fail-closed: zero unapproved drafts pass into queue
    expect(selectApprovedPostsForQueue(s5)).toHaveLength(0);
    s5[0].status = "approved";
    s5[1].status = "approved";
    expect(selectApprovedPostsForQueue(s5)).toHaveLength(2);
  });

  it("computes exact-cent ROAS, CPL, CAC, net profit, and Shapley attribution summing to exact paid revenue", () => {
    const res = computeAdRoiFunnel({
      spend: { metaUsd: 270, googleUsd: 210, tiktokUsd: 120 },
      impressions: 24000,
      clicks: 720,
      leads: 60,
      paidOrders: 15,
      paidRevenueUsd: 3600.55,
    });

    expect(res.totalSpendCents).toBe(60000);
    expect(res.paidRevenueCents).toBe(360055);
    expect(res.netProfitCents).toBe(300055);
    expect(res.ctrPercent).toBe(3);
    expect(res.cplCents).toBe(1000);
    expect(res.cacCents).toBe(4000);
    expect(res.leadToSalePercent).toBe(25);
    expect(res.roas).toBe(6);

    // Exact cent conservation across Shapley channel shares
    const sumAttributed = res.channelAttribution.reduce((s, c) => s + c.attributedRevenueCents, 0);
    expect(sumAttributed).toBe(360055);
    expect(formatCentsUsd(res.netProfitCents)).toBe("$3,000.55");
  });

  it("handles zero spend / zero leads without NaN or Infinity", () => {
    const zero = computeAdRoiFunnel({
      spend: { metaUsd: 0, googleUsd: 0, tiktokUsd: 0 },
      impressions: 0,
      clicks: 0,
      leads: 0,
      paidOrders: 0,
      paidRevenueUsd: 0,
    });
    expect(zero.roas).toBe(0);
    expect(zero.cplCents).toBe(0);
    expect(zero.ctrPercent).toBe(0);
    expect(zero.channelAttribution.find((c) => c.channel === "Organic & WhatsApp")?.attributionSharePct).toBe(100);
  });

  it("builds deduplicated event_id server conversion payloads for Meta CAPI, GA4, and TikTok", () => {
    const env = buildServerConversionEnvelope({
      eventName: "Purchase",
      recordId: "inv_9981",
      valueUsd: 450,
      sourceUrl: "https://app.example.com/book/nova-studio",
      pixels: {
        metaPixelId: "123456789012345",
        ga4MeasurementId: "G-ABC1234567",
        googleAdsId: "AW-987654321",
        tiktokPixelId: "",
      },
      nowUnix: 1798488000,
    });

    expect(env.eventId).toBe("kf_purchase_inv_9981");
    expect(env.destinations.metaCapi.configured).toBe(true);
    expect(env.destinations.ga4Mp.configured).toBe(true);
    expect(env.destinations.tiktokEvents.configured).toBe(false);
  });
});
