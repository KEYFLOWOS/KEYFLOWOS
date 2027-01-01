/**
 * Wave 8 Deterministic Business Ops Engines (Final 3 Organs -> 12/12 Full Business OS):
 *
 * 1. COMP-01: Multi-Jurisdiction Legal Registration, Tax/VAT Reserve (basis points) & Compliance Engine
 * 2. COMP-08: Wilson EOQ, Reorder Point (ROP), Days-of-Cover & Exact-Cent SKU Margin Optimizer
 * 3. COMP-10: Unified Omnichannel Inbox Triage, Linear-Time Intent/SLA Classifier & D-384 Drafts
 */

export type JurisdictionCode = "TT" | "US" | "GB" | "CA" | "JM" | "BB" | "GLOBAL";
export type EntityStructure = "sole_proprietor" | "llc_limited" | "partnership" | "nonprofit";

export interface JurisdictionProfile {
  code: JurisdictionCode;
  label: string;
  currency: string;
  registryAuthority: string;
  taxAuthority: string;
  taxIdLabel: string;
  indirectTaxLabel: string;
  indirectTaxRateBps: number; // 1250 = 12.50%
  indirectTaxThresholdCents: number; // Annual gross threshold in local cents
  estimatedIncomeTaxReserveBps: number;
}

export const JURISDICTION_PROFILES: Record<JurisdictionCode, JurisdictionProfile> = {
  TT: {
    code: "TT",
    label: "Trinidad & Tobago",
    currency: "TTD",
    registryAuthority: "Ministry of the Attorney General & Legal Affairs (CROS)",
    taxAuthority: "Board of Inland Revenue (BIR)",
    taxIdLabel: "BIR File Number & NIS Employer Number",
    indirectTaxLabel: "VAT (12.5%)",
    indirectTaxRateBps: 1250,
    indirectTaxThresholdCents: 60_000_000, // TTD 600,000
    estimatedIncomeTaxReserveBps: 2500,
  },
  US: {
    code: "US",
    label: "United States",
    currency: "USD",
    registryAuthority: "Secretary of State (LLC / DBA Filing)",
    taxAuthority: "Internal Revenue Service (IRS)",
    taxIdLabel: "Federal EIN (Form SS-4)",
    indirectTaxLabel: "State Sales Tax (~7% avg)",
    indirectTaxRateBps: 700,
    indirectTaxThresholdCents: 10_000_000, // $100,000 economic nexus typical
    estimatedIncomeTaxReserveBps: 2400,
  },
  GB: {
    code: "GB",
    label: "United Kingdom",
    currency: "GBP",
    registryAuthority: "Companies House",
    taxAuthority: "HM Revenue & Customs (HMRC)",
    taxIdLabel: "UTR / Company Number",
    indirectTaxLabel: "UK VAT (20%)",
    indirectTaxRateBps: 2000,
    indirectTaxThresholdCents: 9_000_000, // £90,000
    estimatedIncomeTaxReserveBps: 2000,
  },
  CA: {
    code: "CA",
    label: "Canada",
    currency: "CAD",
    registryAuthority: "Corporations Canada / Provincial Registry",
    taxAuthority: "Canada Revenue Agency (CRA)",
    taxIdLabel: "CRA Business Number (BN)",
    indirectTaxLabel: "GST/HST (5% base)",
    indirectTaxRateBps: 500,
    indirectTaxThresholdCents: 3_000_000, // CA$30,000
    estimatedIncomeTaxReserveBps: 2200,
  },
  JM: {
    code: "JM",
    label: "Jamaica",
    currency: "JMD",
    registryAuthority: "Companies Office of Jamaica (COJ)",
    taxAuthority: "Tax Administration Jamaica (TAJ)",
    taxIdLabel: "Taxpayer Registration Number (TRN)",
    indirectTaxLabel: "GCT (15%)",
    indirectTaxRateBps: 1500,
    indirectTaxThresholdCents: 1_500_000_000, // J$15,000,000
    estimatedIncomeTaxReserveBps: 2500,
  },
  BB: {
    code: "BB",
    label: "Barbados",
    currency: "BBD",
    registryAuthority: "Corporate Affairs & Intellectual Property Office (CAIPO)",
    taxAuthority: "Barbados Revenue Authority (BRA)",
    taxIdLabel: "TAMIS TIN",
    indirectTaxLabel: "VAT (17.5%)",
    indirectTaxRateBps: 1750,
    indirectTaxThresholdCents: 20_000_000, // BBD$200,000
    estimatedIncomeTaxReserveBps: 1500,
  },
  GLOBAL: {
    code: "GLOBAL",
    label: "International / Other",
    currency: "USD",
    registryAuthority: "Local National Business Registry",
    taxAuthority: "National Revenue Authority",
    taxIdLabel: "National Tax Identification Number (TIN)",
    indirectTaxLabel: "VAT / GST (~10% est.)",
    indirectTaxRateBps: 1000,
    indirectTaxThresholdCents: 5_000_000,
    estimatedIncomeTaxReserveBps: 2000,
  },
};

export interface ComplianceChecklistItem {
  id: string;
  step: number;
  title: string;
  authority: string;
  detail: string;
  requiredFor: string;
  completed: boolean;
}

export interface JurisdictionComplianceBlueprint {
  profile: JurisdictionProfile;
  structure: EntityStructure;
  annualizedRevenueCents: number;
  annualizedProfitCents: number;
  indirectTaxRequired: boolean;
  indirectTaxThresholdProgressPct: number;
  monthlyTaxReserveCents: number;
  monthlyIndirectTaxCents: number;
  completedCount: number;
  totalCount: number;
  readinessPct: number;
  items: ComplianceChecklistItem[];
}

export function buildJurisdictionComplianceBlueprint(input: {
  jurisdiction: JurisdictionCode;
  structure: EntityStructure;
  monthlyRevenueCents: number;
  monthlyExpensesCents: number;
  completedItemIds?: ReadonlySet<string>;
}): JurisdictionComplianceBlueprint {
  const profile = JURISDICTION_PROFILES[input.jurisdiction] ?? JURISDICTION_PROFILES.GLOBAL;
  const rev = Math.max(0, Math.round(input.monthlyRevenueCents));
  const exp = Math.max(0, Math.round(input.monthlyExpensesCents));
  const monthlyProfitCents = Math.max(0, rev - exp);
  const annualizedRevenueCents = rev * 12;
  const annualizedProfitCents = monthlyProfitCents * 12;

  const indirectTaxRequired = annualizedRevenueCents >= profile.indirectTaxThresholdCents;
  const indirectTaxThresholdProgressPct =
    profile.indirectTaxThresholdCents > 0
      ? Math.min(100, Math.round((annualizedRevenueCents / profile.indirectTaxThresholdCents) * 100))
      : 0;

  const monthlyTaxReserveCents = Math.round((monthlyProfitCents * profile.estimatedIncomeTaxReserveBps) / 10_000);
  const monthlyIndirectTaxCents = indirectTaxRequired
    ? Math.round((rev * profile.indirectTaxRateBps) / 10_000)
    : 0;

  const structureLabel =
    input.structure === "llc_limited"
      ? "Limited Liability Company / Corp"
      : input.structure === "partnership"
        ? "Registered Partnership"
        : input.structure === "nonprofit"
          ? "Non-Profit Organization"
          : "Sole Proprietorship / Trade Name";

  const done = input.completedItemIds ?? new Set<string>();
  const rawItems: Array<Omit<ComplianceChecklistItem, "completed">> = [
    {
      id: "name_search",
      step: 1,
      title: "Reserve Business Name & Domain",
      authority: profile.registryAuthority,
      detail: `Confirm trade name availability and match your primary web domain & social handles.`,
      requiredFor: structureLabel,
    },
    {
      id: "entity_registration",
      step: 2,
      title: `Register ${structureLabel}`,
      authority: profile.registryAuthority,
      detail: `File official registration certificate / articles so you can invoice legally and sign contracts.`,
      requiredFor: structureLabel,
    },
    {
      id: "tax_id",
      step: 3,
      title: `Obtain ${profile.taxIdLabel}`,
      authority: profile.taxAuthority,
      detail: `Register for business tax filing and payroll/social contributions before hiring or scaling.`,
      requiredFor: "All Businesses",
    },
    {
      id: "business_bank",
      step: 4,
      title: "Separate Business Bank & Payment Rail",
      authority: "Commercial Bank / Stripe / WiPay",
      detail: "Never mix personal and business cash — route all checkout & invoice payouts into one business account.",
      requiredFor: "Clean Accounting",
    },
    {
      id: "indirect_tax_watch",
      step: 5,
      title: `${profile.indirectTaxLabel} Registration Check`,
      authority: profile.taxAuthority,
      detail: indirectTaxRequired
        ? `Annualized run-rate exceeds threshold — register and collect ${profile.indirectTaxLabel} on taxable sales.`
        : `Currently at ${indirectTaxThresholdProgressPct}% of registration threshold — monitor monthly inside KEYFLOWOS.`,
      requiredFor: indirectTaxRequired ? "Required Now" : "Threshold Watch",
    },
    {
      id: "policies_contracts",
      step: 6,
      title: "Publish Privacy, Refund & Client Terms",
      authority: "Storefront & Quotes Compliance",
      detail: "Protect deposits, delivery timelines, and digital data rights on your public storefront and quote links.",
      requiredFor: "All Online Sales",
    },
  ];

  const items: ComplianceChecklistItem[] = rawItems.map((it) => ({
    ...it,
    completed: done.has(it.id),
  }));
  const completedCount = items.filter((i) => i.completed).length;
  const readinessPct = Math.round((completedCount / items.length) * 100);

  return {
    profile,
    structure: input.structure,
    annualizedRevenueCents,
    annualizedProfitCents,
    indirectTaxRequired,
    indirectTaxThresholdProgressPct,
    monthlyTaxReserveCents,
    monthlyIndirectTaxCents,
    completedCount,
    totalCount: items.length,
    readinessPct,
    items,
  };
}

export interface InventorySkuInput {
  id: string;
  name: string;
  category: string;
  unitPriceCents: number;
  unitCostCents: number;
  stockOnHand: number;
  monthlyUnitDemand: number;
  leadTimeDays: number;
  orderSetupCostCents?: number;
}

export interface AnalyzedInventorySku extends InventorySkuInput {
  grossMarginCents: number;
  grossMarginBps: number; // 5000 = 50.00%
  daysOfCover: number;
  reorderPointUnits: number;
  eoqUnits: number;
  recommendedOrderUnits: number;
  recommendedOrderCostCents: number;
  status: "stockout_critical" | "reorder_soon" | "margin_warning" | "healthy";
}

export interface InventoryOptimizerSummary {
  totalSkus: number;
  criticalCount: number;
  reorderCount: number;
  marginWarningCount: number;
  averageMarginBps: number;
  totalReorderCapitalCents: number;
  skus: AnalyzedInventorySku[];
}

/**
 * Classic Wilson EOQ + Reorder Point + Exact-Cent Gross Margin Optimizer (COMP-08).
 */
export function analyzeCatalogMarginAndReorder(
  inputs: readonly InventorySkuInput[],
): InventoryOptimizerSummary {
  const skus: AnalyzedInventorySku[] = inputs.map((item) => {
    const price = Math.max(0, Math.round(item.unitPriceCents));
    const cost = Math.max(0, Math.round(item.unitCostCents));
    const stock = Math.max(0, Math.floor(item.stockOnHand));
    const monthlyDemand = Math.max(1, Math.floor(item.monthlyUnitDemand));
    const leadDays = Math.max(1, Math.floor(item.leadTimeDays));
    const setupCents = Math.max(500, Math.round(item.orderSetupCostCents ?? 2500));

    const grossMarginCents = price - cost;
    const grossMarginBps = price > 0 ? Math.round((grossMarginCents / price) * 10_000) : 0;

    const dailyDemand = monthlyDemand / 30;
    const daysOfCover = dailyDemand > 0 ? Math.floor(stock / dailyDemand) : 365;
    const safetyStock = Math.max(1, Math.ceil(dailyDemand * Math.min(7, Math.ceil(leadDays * 0.5))));
    const reorderPointUnits = Math.ceil(dailyDemand * leadDays) + safetyStock;

    // Wilson EOQ: sqrt((2 * AnnualDemand * OrderingCost) / HoldingCostPerUnitPerYear)
    // Holding cost approximated at 20% of unit cost per year (minimum 100 cents to prevent div-by-zero)
    const annualDemand = monthlyDemand * 12;
    const holdingCostCents = Math.max(100, Math.round(cost * 0.2));
    const eoqUnits = Math.max(1, Math.round(Math.sqrt((2 * annualDemand * setupCents) / holdingCostCents)));

    const needsOrder = stock <= reorderPointUnits;
    const recommendedOrderUnits = needsOrder ? Math.max(eoqUnits, reorderPointUnits - stock) : 0;
    const recommendedOrderCostCents = recommendedOrderUnits * cost;

    let status: AnalyzedInventorySku["status"] = "healthy";
    if (daysOfCover <= 7 || stock === 0) status = "stockout_critical";
    else if (needsOrder) status = "reorder_soon";
    else if (grossMarginBps < 3000) status = "margin_warning";

    return {
      ...item,
      unitPriceCents: price,
      unitCostCents: cost,
      stockOnHand: stock,
      monthlyUnitDemand: monthlyDemand,
      leadTimeDays: leadDays,
      grossMarginCents,
      grossMarginBps,
      daysOfCover,
      reorderPointUnits,
      eoqUnits,
      recommendedOrderUnits,
      recommendedOrderCostCents,
      status,
    };
  });

  const severity: Record<AnalyzedInventorySku["status"], number> = {
    stockout_critical: 0,
    reorder_soon: 1,
    margin_warning: 2,
    healthy: 3,
  };
  skus.sort((a, b) => severity[a.status] - severity[b.status] || a.daysOfCover - b.daysOfCover || a.id.localeCompare(b.id));

  const averageMarginBps =
    skus.length > 0 ? Math.round(skus.reduce((s, k) => s + k.grossMarginBps, 0) / skus.length) : 0;

  return {
    totalSkus: skus.length,
    criticalCount: skus.filter((s) => s.status === "stockout_critical").length,
    reorderCount: skus.filter((s) => s.status === "reorder_soon").length,
    marginWarningCount: skus.filter((s) => s.status === "margin_warning").length,
    averageMarginBps,
    totalReorderCapitalCents: skus.reduce((s, k) => s + k.recommendedOrderCostCents, 0),
    skus,
  };
}

export type InboxChannel = "whatsapp" | "instagram" | "facebook" | "email" | "sms";
export type InboxIntent =
  | "hot_lead_quote"
  | "urgent_payment"
  | "booking_change"
  | "support_issue"
  | "general_inquiry";

export interface RawInboxThread {
  id: string;
  contactId?: string;
  senderName: string;
  senderPhone?: string | null;
  channel: InboxChannel;
  message: string;
  minutesWaiting: number;
}

export interface TriagedInboxThread extends RawInboxThread {
  intent: InboxIntent;
  intentLabel: string;
  slaTargetMinutes: number;
  slaBreached: boolean;
  priorityScore: number;
  suggestedReply: string;
}

export interface InboxTriageSummary {
  totalThreads: number;
  slaBreachedCount: number;
  hotLeadsCount: number;
  threads: TriagedInboxThread[];
}

/**
 * Deterministic Omnichannel Inbox Triage & SLA Classifier (COMP-10, D-384 draft-only).
 */
export function triageOmnichannelMessages(
  inputs: readonly RawInboxThread[],
  businessName = "our team",
): InboxTriageSummary {
  const brand = businessName.trim() || "our team";

  const threads: TriagedInboxThread[] = inputs.map((m) => {
    const text = m.message.trim();
    const first = m.senderName.trim().split(/\s+/)[0] || "there";

    let intent: InboxIntent = "general_inquiry";
    let intentLabel = "General Inquiry";
    let slaTargetMinutes = 120;
    let basePriority = 30;
    let suggestedReply = `Hi ${first}! Thanks for messaging ${brand}. Happy to help — let me know what you need and I will take care of it right away.`;

    if (/\b(price|quote|how much|available|order|buy|interested|package)\b/i.test(text)) {
      intent = "hot_lead_quote";
      intentLabel = "Hot Lead · Quote";
      slaTargetMinutes = 15;
      basePriority = 90;
      suggestedReply = `Hi ${first}! Thanks for reaching out to ${brand} — we have availability and can send you a 1-tap quote link right now. Which option or date works best for you?`;
    } else if (/\b(paid|invoice|transfer|receipt|payment|deposit|link)\b/i.test(text)) {
      intent = "urgent_payment";
      intentLabel = "Payment / Invoice";
      slaTargetMinutes = 30;
      basePriority = 82;
      suggestedReply = `Hi ${first}! Got your payment message at ${brand} — I am checking your invoice right now and will send your updated confirmation shortly.`;
    } else if (/\b(reschedule|book|appointment|cancel|slot|time|tomorrow)\b/i.test(text)) {
      intent = "booking_change";
      intentLabel = "Booking / Schedule";
      slaTargetMinutes = 45;
      basePriority = 72;
      suggestedReply = `Hi ${first}! No problem at all — let us adjust your booking with ${brand}. What new day and time suits you best?`;
    } else if (/\b(issue|problem|broken|wrong|refund|late|help|complaint)\b/i.test(text)) {
      intent = "support_issue";
      intentLabel = "Support Urgent";
      slaTargetMinutes = 30;
      basePriority = 86;
      suggestedReply = `Hi ${first}, thank you for letting us know at ${brand}. I am looking into this personally right now so we can make it right immediately.`;
    }

    const waitMins = Math.max(0, Math.floor(m.minutesWaiting));
    const slaBreached = waitMins > slaTargetMinutes;
    const priorityScore = basePriority + (slaBreached ? 20 : 0) + Math.min(15, Math.floor(waitMins / 10));

    return {
      ...m,
      minutesWaiting: waitMins,
      intent,
      intentLabel,
      slaTargetMinutes,
      slaBreached,
      priorityScore,
      suggestedReply,
    };
  });

  threads.sort((a, b) => b.priorityScore - a.priorityScore || a.id.localeCompare(b.id));

  return {
    totalThreads: threads.length,
    slaBreachedCount: threads.filter((t) => t.slaBreached).length,
    hotLeadsCount: threads.filter((t) => t.intent === "hot_lead_quote").length,
    threads,
  };
}
