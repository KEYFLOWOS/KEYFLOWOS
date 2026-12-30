/**
 * Wave 7 Deterministic Phone Business Launch OS, RFM Retention & Deposit Guard Engines.
 *
 * Strictly obeys:
 * - LC-D40a: 100% deterministic $0 computation, exact integer cents (zero float money drift).
 * - D-384: Generates human-approved outreach drafts ONLY; never auto-sends outbound customer messages.
 * - D-388: Zero hardcoded pilot/tenant names or personal paths.
 */

export interface ReadinessWorkspaceSignals {
  businessName?: string | null;
  hasLogoOrBrandColors: boolean;
  connectedSocialOrGoogleCount: number;
  hasWebsiteOrStorefront: boolean;
  productOrServiceCount: number;
  contactCount: number;
  invoiceCount: number;
  paidInvoiceCount: number;
  expenseCount: number;
  bookingCount: number;
}

export interface ReadinessMilestone {
  id:
    | "brand_identity"
    | "channels_social"
    | "website_seo"
    | "catalog_offer"
    | "first_customers"
    | "revenue_cash"
    | "books_runway";
  stepNumber: number;
  title: string;
  description: string;
  completed: boolean;
  weight: number;
  evidence: string;
  ctaLabel: string;
  href: string;
}

export interface BusinessReadinessScoreboard {
  scorePct: number;
  completedCount: number;
  totalCount: number;
  stageLabel: "Idea Stage" | "Foundation Building" | "Live & Selling" | "Sovereign Operator";
  nextBestAction: ReadinessMilestone | null;
  milestones: ReadinessMilestone[];
}

export function computeBusinessReadinessScoreboard(
  signals: ReadinessWorkspaceSignals,
): BusinessReadinessScoreboard {
  const cleanName = (signals.businessName ?? "").trim();
  const hasBrand = Boolean(cleanName) && signals.hasLogoOrBrandColors;
  const hasChannels = signals.connectedSocialOrGoogleCount > 0;
  const hasSite = signals.hasWebsiteOrStorefront;
  const hasCatalog = signals.productOrServiceCount > 0;
  const hasContacts = signals.contactCount > 0;
  const hasRevenue = signals.invoiceCount > 0 || signals.paidInvoiceCount > 0;
  const hasBooks = signals.expenseCount > 0;

  const milestones: ReadinessMilestone[] = [
    {
      id: "brand_identity",
      stepNumber: 1,
      title: "Brand Name, Logo & Palette",
      description: "Lock your business identity, SVG/uploaded logo, and WCAG-checked colors.",
      completed: hasBrand,
      weight: 15,
      evidence: hasBrand
        ? `${cleanName} identity configured`
        : cleanName
          ? `${cleanName} named — upload or generate your logo`
          : "Brand identity not configured yet",
      ctaLabel: hasBrand ? "Edit Brand Kit" : "Build Logo & Brand",
      href: "/app/brand-setup",
    },
    {
      id: "channels_social",
      stepNumber: 2,
      title: "Google Workspace & Social Channels",
      description: "Connect Gmail, Calendar, Drive, Meta/IG, WhatsApp, TikTok, or LinkedIn.",
      completed: hasChannels,
      weight: 15,
      evidence: hasChannels
        ? `${signals.connectedSocialOrGoogleCount} channel(s) configured`
        : "No social or Google channels linked yet",
      ctaLabel: hasChannels ? "Manage Channels" : "Connect Channels",
      href: "/app/brand-setup?step=channels",
    },
    {
      id: "website_seo",
      stepNumber: 3,
      title: "Online Storefront, Website & SEO",
      description: "Launch your hosted KEYFLOWOS storefront or plug into your existing website.",
      completed: hasSite,
      weight: 15,
      evidence: hasSite ? "Storefront & SEO metadata ready" : "Configure storefront URL & SEO preview",
      ctaLabel: hasSite ? "Tune Store & SEO" : "Launch Website",
      href: "/app/brand-setup?step=website",
    },
    {
      id: "catalog_offer",
      stepNumber: 4,
      title: "Sellable Products or Services",
      description: "Add at least one priced service or product so buyers can pay or book in 1 tap.",
      completed: hasCatalog,
      weight: 15,
      evidence: hasCatalog
        ? `${signals.productOrServiceCount} active offering${signals.productOrServiceCount === 1 ? "" : "s"}`
        : "0 products or services listed",
      ctaLabel: hasCatalog ? "Manage Catalog" : "Add First Offer",
      href: "/app/store?tab=catalog",
    },
    {
      id: "first_customers",
      stepNumber: 5,
      title: "Customers & Retention CRM",
      description: "Capture leads, import existing clients, and track every buyer lifecycle.",
      completed: hasContacts,
      weight: 15,
      evidence: hasContacts
        ? `${signals.contactCount} contact${signals.contactCount === 1 ? "" : "s"} in Postgres CRM`
        : "0 contacts added yet",
      ctaLabel: hasContacts ? "Open Retention CRM" : "Add First Customer",
      href: "/app/crm/contacts",
    },
    {
      id: "revenue_cash",
      stepNumber: 6,
      title: "First Quote, Invoice or Paid Sale",
      description: "Send a 10-second WhatsApp quote link or invoice and collect payment.",
      completed: hasRevenue,
      weight: 15,
      evidence:
        signals.paidInvoiceCount > 0
          ? `${signals.paidInvoiceCount} paid / ${signals.invoiceCount} total invoice(s)`
          : signals.invoiceCount > 0
            ? `${signals.invoiceCount} invoice(s) issued — collect first payment`
            : "No quotes or invoices issued yet",
      ctaLabel: hasRevenue ? "View Sales" : "Send First Sale",
      href: "/app/commerce",
    },
    {
      id: "books_runway",
      stepNumber: 7,
      title: "Phone Books & 90-Day Cash Runway",
      description: "Snap your first receipt expense to calibrate your live 90-day runway twin.",
      completed: hasBooks,
      weight: 10,
      evidence: hasBooks
        ? `${signals.expenseCount} expense${signals.expenseCount === 1 ? "" : "s"} recorded in live books`
        : "Snap a receipt in 5 seconds to start books",
      ctaLabel: hasBooks ? "Inspect Runway" : "Snap First Receipt",
      href: "/app/ceo-ops?tab=capture",
    },
  ];

  const totalWeight = milestones.reduce((s, m) => s + m.weight, 0);
  const earnedWeight = milestones.reduce((s, m) => s + (m.completed ? m.weight : 0), 0);
  const scorePct = totalWeight > 0 ? Math.round((earnedWeight / totalWeight) * 100) : 0;
  const completedCount = milestones.filter((m) => m.completed).length;

  let stageLabel: BusinessReadinessScoreboard["stageLabel"] = "Idea Stage";
  if (scorePct >= 85) stageLabel = "Sovereign Operator";
  else if (scorePct >= 55) stageLabel = "Live & Selling";
  else if (scorePct >= 25) stageLabel = "Foundation Building";

  const nextBestAction = milestones.find((m) => !m.completed) ?? null;

  return {
    scorePct,
    completedCount,
    totalCount: milestones.length,
    stageLabel,
    nextBestAction,
    milestones,
  };
}

export type RfmCohortId =
  | "champions"
  | "loyal_repeat"
  | "first_time_buyers"
  | "at_risk_winback"
  | "warm_prospects";

export interface RfmCustomerInput {
  id: string;
  name: string;
  phone?: string | null;
  email?: string | null;
  orderCount: number;
  lifetimeSpendCents: number;
  daysSinceLastActivity: number;
}

export interface RfmScoredCustomer extends RfmCustomerInput {
  recencyScore: 1 | 2 | 3 | 4 | 5;
  frequencyScore: 1 | 2 | 3 | 4 | 5;
  monetaryScore: 1 | 2 | 3 | 4 | 5;
  cohort: RfmCohortId;
  cohortLabel: string;
  recommendedPlay: string;
  draftMessage: string;
}

export interface RfmCohortSummary {
  totalCustomers: number;
  totalLifetimeCents: number;
  counts: Record<RfmCohortId, number>;
  customers: RfmScoredCustomer[];
}

function clampScore(v: number): 1 | 2 | 3 | 4 | 5 {
  if (v <= 1) return 1;
  if (v === 2) return 2;
  if (v === 3) return 3;
  if (v === 4) return 4;
  return 5;
}

export function draftRetentionOutreachMessage(
  customerName: string,
  cohort: RfmCohortId,
  businessName: string,
): string {
  const first = customerName.trim().split(/\s+/)[0] || "there";
  const brand = businessName.trim() || "our team";
  switch (cohort) {
    case "champions":
      return `Hi ${first}! Thank you for being one of our favorite clients at ${brand}. If you know anyone who could use our help this month, reply with their name and we will gift you a VIP thank-you credit.`;
    case "loyal_repeat":
      return `Hi ${first}! Checking in from ${brand} — we have priority slots open this week if you would like to restock or book your next session.`;
    case "first_time_buyers":
      return `Hi ${first}! Hope you loved your first experience with ${brand}. Reply anytime if you have questions or want to lock in your next order with a returning-client perk.`;
    case "at_risk_winback":
      return `Hi ${first}! It has been a little while since we last connected at ${brand}. Would love to welcome you back whenever you are ready — just reply here and I will set everything up for you.`;
    case "warm_prospects":
    default:
      return `Hi ${first}! Thanks for connecting with ${brand}. Happy to put together a quick 1-tap quote or answer any questions so we can get started whenever you are ready.`;
  }
}

/**
 * Deterministic RFM scoring & cohort classification (COMP-09).
 * Exact integer cents, zero LLM cost, human-approved outreach drafts only (D-384).
 */
export function scoreCustomerRfmCohorts(
  inputs: readonly RfmCustomerInput[],
  businessName = "our team",
): RfmCohortSummary {
  const counts: Record<RfmCohortId, number> = {
    champions: 0,
    loyal_repeat: 0,
    first_time_buyers: 0,
    at_risk_winback: 0,
    warm_prospects: 0,
  };

  const customers: RfmScoredCustomer[] = inputs.map((c) => {
    const days = Math.max(0, Math.floor(c.daysSinceLastActivity));
    const orders = Math.max(0, Math.floor(c.orderCount));
    const spend = Math.max(0, Math.round(c.lifetimeSpendCents));

    const recencyScore = clampScore(days <= 7 ? 5 : days <= 21 ? 4 : days <= 45 ? 3 : days <= 90 ? 2 : 1);
    const frequencyScore = clampScore(orders >= 5 ? 5 : orders >= 3 ? 4 : orders === 2 ? 3 : orders === 1 ? 2 : 1);
    const monetaryScore = clampScore(
      spend >= 200_000 ? 5 : spend >= 75_000 ? 4 : spend >= 25_000 ? 3 : spend > 0 ? 2 : 1,
    );

    let cohort: RfmCohortId = "warm_prospects";
    let cohortLabel = "Warm Prospect";
    let recommendedPlay = "Send 1-Tap First Quote";

    if (orders === 0) {
      cohort = "warm_prospects";
      cohortLabel = "Warm Prospect";
      recommendedPlay = "Send 1-Tap First Quote";
    } else if (days > 30) {
      cohort = "at_risk_winback";
      cohortLabel = "Win-Back Needed";
      recommendedPlay = "Warm Check-In + Comeback Offer";
    } else if (recencyScore >= 4 && frequencyScore >= 4 && monetaryScore >= 4) {
      cohort = "champions";
      cohortLabel = "Champion VIP";
      recommendedPlay = "Ask for Referral + VIP Credit";
    } else if (orders >= 2) {
      cohort = "loyal_repeat";
      cohortLabel = "Loyal Repeat";
      recommendedPlay = "Priority Rebook / Upsell";
    } else {
      cohort = "first_time_buyers";
      cohortLabel = "First-Time Buyer";
      recommendedPlay = "Day-7 Delight + 2nd Order Perk";
    }

    counts[cohort] += 1;

    return {
      ...c,
      orderCount: orders,
      lifetimeSpendCents: spend,
      daysSinceLastActivity: days,
      recencyScore,
      frequencyScore,
      monetaryScore,
      cohort,
      cohortLabel,
      recommendedPlay,
      draftMessage: draftRetentionOutreachMessage(c.name, cohort, businessName),
    };
  });

  // Deterministic priority order: win-back first, then first-time, champions, loyal, prospects; tie-break by spend desc
  const priority: Record<RfmCohortId, number> = {
    at_risk_winback: 0,
    first_time_buyers: 1,
    champions: 2,
    loyal_repeat: 3,
    warm_prospects: 4,
  };
  customers.sort((a, b) => {
    const pDiff = priority[a.cohort] - priority[b.cohort];
    if (pDiff !== 0) return pDiff;
    if (b.lifetimeSpendCents !== a.lifetimeSpendCents) return b.lifetimeSpendCents - a.lifetimeSpendCents;
    return a.id.localeCompare(b.id);
  });

  const totalLifetimeCents = customers.reduce((s, c) => s + c.lifetimeSpendCents, 0);

  return {
    totalCustomers: customers.length,
    totalLifetimeCents,
    counts,
    customers,
  };
}

export interface BookingRiskInput {
  id: string;
  customerName: string;
  customerPhone?: string | null;
  serviceName: string;
  startTimeIso: string;
  priceCents: number;
  status: string;
  depositPaid: boolean;
  isRepeatCustomer: boolean;
  leadTimeDays: number;
}

export interface EvaluatedBookingGuard extends BookingRiskInput {
  noShowRiskPct: number;
  riskTier: "low" | "medium" | "high";
  recommendedDepositCents: number;
  actionRequired: boolean;
  reminderDraft: string;
}

export interface DepositGuardSummary {
  totalBookings: number;
  highRiskCount: number;
  protectedRevenueCents: number;
  atRiskRevenueCents: number;
  recommendedDepositTotalCents: number;
  bookings: EvaluatedBookingGuard[];
}

/**
 * Deterministic Bookings No-Show Risk & Exact-Cent Deposit Guard (PKT-06 + COMP-07).
 */
export function evaluateBookingDepositGuard(
  inputs: readonly BookingRiskInput[],
  depositRatePct = 30,
  businessName = "our team",
): DepositGuardSummary {
  const clampedRate = Math.max(0, Math.min(100, Math.round(depositRatePct)));
  const brand = businessName.trim() || "our team";

  const bookings: EvaluatedBookingGuard[] = inputs.map((b) => {
    const priceCents = Math.max(0, Math.round(b.priceCents));
    const upperStatus = (b.status ?? "PENDING").toUpperCase();
    const isConfirmed = upperStatus === "CONFIRMED" || upperStatus === "COMPLETED";

    let risk = 12; // base risk %
    if (!b.depositPaid) risk += 28;
    if (!isConfirmed) risk += 22;
    if (!b.isRepeatCustomer) risk += 15;
    if (b.leadTimeDays >= 7) risk += 12;
    else if (b.leadTimeDays >= 3) risk += 6;
    if (b.depositPaid && isConfirmed) risk = Math.min(risk, 10);

    const noShowRiskPct = Math.max(5, Math.min(95, Math.round(risk)));
    const riskTier: EvaluatedBookingGuard["riskTier"] =
      noShowRiskPct >= 55 ? "high" : noShowRiskPct >= 30 ? "medium" : "low";

    const recommendedDepositCents = b.depositPaid ? 0 : Math.round((priceCents * clampedRate) / 100);
    const actionRequired = !b.depositPaid || !isConfirmed;
    const first = b.customerName.trim().split(/\s+/)[0] || "there";
    const dateLabel = b.startTimeIso ? b.startTimeIso.slice(0, 16).replace("T", " at ") : "your upcoming slot";
    const depositStr = `$${(recommendedDepositCents / 100).toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;

    const reminderDraft = b.depositPaid
      ? `Hi ${first}! Quick reminder from ${brand} for your ${b.serviceName} on ${dateLabel}. Reply YES to confirm you are all set!`
      : `Hi ${first}! Your ${b.serviceName} slot with ${brand} on ${dateLabel} is reserved. Please confirm and lock it in with the ${clampedRate}% deposit (${depositStr}) — reply here if you need to reschedule.`;

    return {
      ...b,
      priceCents,
      noShowRiskPct,
      riskTier,
      recommendedDepositCents,
      actionRequired,
      reminderDraft,
    };
  });

  bookings.sort((a, b) => b.noShowRiskPct - a.noShowRiskPct || a.id.localeCompare(b.id));

  const highRiskCount = bookings.filter((b) => b.riskTier === "high").length;
  const protectedRevenueCents = bookings.filter((b) => b.depositPaid).reduce((s, b) => s + b.priceCents, 0);
  const atRiskRevenueCents = bookings.filter((b) => !b.depositPaid).reduce((s, b) => s + b.priceCents, 0);
  const recommendedDepositTotalCents = bookings.reduce((s, b) => s + b.recommendedDepositCents, 0);

  return {
    totalBookings: bookings.length,
    highRiskCount,
    protectedRevenueCents,
    atRiskRevenueCents,
    recommendedDepositTotalCents,
    bookings,
  };
}
