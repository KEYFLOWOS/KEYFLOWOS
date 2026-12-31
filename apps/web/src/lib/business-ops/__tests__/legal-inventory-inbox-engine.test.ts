import { describe, expect, it } from "vitest";
import {
  analyzeCatalogMarginAndReorder,
  buildJurisdictionComplianceBlueprint,
  triageOmnichannelMessages,
} from "../legal-inventory-inbox-engine";

describe("legal-inventory-inbox-engine (Wave 8: COMP-01, COMP-08, COMP-10)", () => {
  it("computes exact-cent jurisdiction tax reserves and VAT threshold status", () => {
    const tt = buildJurisdictionComplianceBlueprint({
      jurisdiction: "TT",
      structure: "llc_limited",
      monthlyRevenueCents: 6_000_000, // TT$60,000/mo -> TT$720,000/yr (> TT$600k VAT threshold)
      monthlyExpensesCents: 2_000_000,
      completedItemIds: new Set(["name_search", "entity_registration"]),
    });

    expect(tt.indirectTaxRequired).toBe(true);
    expect(tt.indirectTaxThresholdProgressPct).toBe(100);
    // 12.5% of TT$60,000 = TT$7,500 (750,000 cents)
    expect(tt.monthlyIndirectTaxCents).toBe(750_000);
    // 25% of TT$40,000 profit = TT$10,000 (1,000,000 cents)
    expect(tt.monthlyTaxReserveCents).toBe(1_000_000);
    expect(tt.completedCount).toBe(2);
    expect(tt.readinessPct).toBe(33);
  });

  it("computes Wilson EOQ, Reorder Point, Days of Cover, and exact-cent Gross Margin", () => {
    const analysis = analyzeCatalogMarginAndReorder([
      {
        id: "sku-crit",
        name: "Signature Serum 50ml",
        category: "PRODUCT",
        unitPriceCents: 8000,
        unitCostCents: 2400,
        stockOnHand: 4,
        monthlyUnitDemand: 60, // 2/day -> 2 days of cover
        leadTimeDays: 10,
      },
      {
        id: "sku-lowmargin",
        name: "Commodity Refill Pack",
        category: "PRODUCT",
        unitPriceCents: 1000,
        unitCostCents: 800, // 20% margin -> margin_warning
        stockOnHand: 200,
        monthlyUnitDemand: 30,
        leadTimeDays: 5,
      },
    ]);

    expect(analysis.criticalCount).toBe(1);
    expect(analysis.marginWarningCount).toBe(1);
    expect(analysis.skus[0]?.id).toBe("sku-crit");
    expect(analysis.skus[0]?.status).toBe("stockout_critical");
    expect(analysis.skus[0]?.grossMarginBps).toBe(7000); // 70.00%
    expect(analysis.skus[0]?.daysOfCover).toBe(2);
    expect(analysis.skus[0]?.recommendedOrderUnits).toBeGreaterThan(0);
    expect(analysis.skus[1]?.status).toBe("margin_warning");
    expect(analysis.skus[1]?.grossMarginBps).toBe(2000); // 20.00%
  });

  it("prioritizes hot leads and breached SLAs in unified omnichannel inbox triage", () => {
    const triage = triageOmnichannelMessages(
      [
        {
          id: "m-gen",
          senderName: "Alex Rivera",
          channel: "email",
          message: "Just checking your opening hours for next month.",
          minutesWaiting: 10,
        },
        {
          id: "m-hot",
          senderName: "Maya Lin",
          channel: "whatsapp",
          message: "Hi! How much for your full website package? Interested in ordering today.",
          minutesWaiting: 22, // > 15m hot lead SLA -> breached!
        },
      ],
      "Aurora Studio",
    );

    expect(triage.totalThreads).toBe(2);
    expect(triage.hotLeadsCount).toBe(1);
    expect(triage.slaBreachedCount).toBe(1);
    expect(triage.threads[0]?.id).toBe("m-hot");
    expect(triage.threads[0]?.intent).toBe("hot_lead_quote");
    expect(triage.threads[0]?.slaBreached).toBe(true);
    expect(triage.threads[0]?.suggestedReply).toContain("Aurora Studio");
  });
});
