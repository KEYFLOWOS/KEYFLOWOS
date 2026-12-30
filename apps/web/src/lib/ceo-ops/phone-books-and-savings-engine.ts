/**
 * Wave D Deterministic Business Operations Engines (LC-D40a $0, D-388 zero hardcoded tenants).
 *
 * 1. PKT-04: Receipt / Bank-Alert Parser + Bounded Subset-Sum (k<=5) Exact-Cent Invoice Matcher + Safe CPA CSV Export
 * 2. PKT-07: Progressive SaaS Bill Eliminator & Live Graduation Savings Calculator
 * 3. COMP-11: Deterministic Seeded Monte Carlo 90-Day Cashflow Runway Digital Twin
 */

export interface ParsedFinancialCapture {
  kind: "expense_receipt" | "bank_deposit";
  vendor: string;
  amountCents: number;
  taxCents: number;
  currency: string;
  dateIso: string;
  summary: string;
  conservationVerified: boolean;
}

/**
 * Linear-time deterministic parser for snapped receipt OCR text or forwarded bank alert SMS/emails.
 */
export function parseReceiptOrBankAlertText(rawText: string, nowIso?: string): ParsedFinancialCapture {
  const clean = rawText.replace(/\r/g, "\n").trim();
  const lines = clean
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

  const isCredit = /\b(credited|deposit|received|incoming transfer|payment from|ach credit|wire received)\b/i.test(clean);
  const kind: ParsedFinancialCapture["kind"] = isCredit ? "bank_deposit" : "expense_receipt";

  // Currency detection
  const curMatch = /\b(USD|TTD|CAD|GBP|EUR|JMD|BBD|XCD)\b/i.exec(clean);
  const currency = curMatch ? curMatch[1].toUpperCase() : "USD";

  // Extract explicit labeled total first, then fallback to largest currency number
  const parseMoneyToCents = (raw: string): number => {
    const normalized = raw.replace(/,/g, "");
    const num = Number(normalized);
    if (!Number.isFinite(num) || num <= 0) return 0;
    return Math.round(num * 100);
  };

  let amountCents = 0;
  const totalRegex = /(?:^|[\n\r]|[^a-z-])(?:grand\s+total|total|amount|paid|credited|deposit)\s*[:\-]?\s*(?:US\$|TT\$|USD|TTD|\$|€|£)?\s*([0-9]{1,7}(?:,[0-9]{3})*(?:\.[0-9]{1,2})?)/i;
  const totalMatch = totalRegex.exec(clean);
  if (totalMatch?.[1]) {
    amountCents = parseMoneyToCents(totalMatch[1]);
  }
  if (amountCents === 0) {
    const allMoney = Array.from(
      clean.matchAll(/(?:US\$|TT\$|\$|€|£)\s*([0-9]{1,7}(?:,[0-9]{3})*(?:\.[0-9]{1,2})?)/g),
    ).map((m) => parseMoneyToCents(m[1]));
    if (allMoney.length > 0) {
      amountCents = Math.max(...allMoney);
    }
  }

  let taxCents = 0;
  const taxMatch = /(?:vat|tax|gst|hst)\s*[:\-]?\s*(?:US\$|TT\$|USD|TTD|\$|€|£)?\s*([0-9]{1,6}(?:,[0-9]{3})*(?:\.[0-9]{1,2})?)/i.exec(clean);
  if (taxMatch?.[1]) {
    taxCents = parseMoneyToCents(taxMatch[1]);
  }

  let subtotalCents = 0;
  const subMatch = /(?:subtotal|sub-total|net)\s*[:\-]?\s*(?:US\$|TT\$|USD|TTD|\$|€|£)?\s*([0-9]{1,7}(?:,[0-9]{3})*(?:\.[0-9]{1,2})?)/i.exec(clean);
  if (subMatch?.[1]) {
    subtotalCents = parseMoneyToCents(subMatch[1]);
  }
  const conservationVerified =
    subtotalCents > 0 && taxCents > 0 ? subtotalCents + taxCents === amountCents : amountCents > 0;

  // Date detection (YYYY-MM-DD or MM/DD/YYYY)
  let dateIso = (nowIso ?? new Date().toISOString()).slice(0, 10);
  const isoDateMatch = /\b(20\d{2}-\d{2}-\d{2})\b/.exec(clean);
  if (isoDateMatch?.[1]) {
    dateIso = isoDateMatch[1];
  }

  // Vendor extraction: labeled merchant/from or first non-numeric line
  let vendor = "Merchant";
  const fromMatch = /(?:from|merchant|vendor|at)\s*[:\-]?\s*([A-Za-z0-9][A-Za-z0-9 &'.-]{1,42})/i.exec(clean);
  if (fromMatch?.[1]) {
    vendor = fromMatch[1].trim();
  } else {
    const candidate = lines.find((l) => /[A-Za-z]{3,}/.test(l) && !/^(receipt|invoice|alert|total|date|tax)/i.test(l));
    if (candidate) vendor = candidate.slice(0, 48);
  }

  const summary =
    kind === "bank_deposit"
      ? `Bank deposit from ${vendor}`
      : `Receipt expense at ${vendor}`;

  return {
    kind,
    vendor,
    amountCents,
    taxCents,
    currency,
    dateIso,
    summary,
    conservationVerified,
  };
}

export interface UnpaidInvoiceCandidate {
  id: string;
  invoiceNumber?: string | null;
  clientName?: string;
  remainingCents: number;
}

export interface SubsetInvoiceMatchResult {
  status: "exact_single" | "exact_combo" | "ambiguous" | "no_match";
  matchedInvoices: UnpaidInvoiceCandidate[];
  candidateCount: number;
}

/**
 * Deterministic bounded subset-sum (k <= 5) exact-cent cash-to-invoice matcher.
 * Fails closed (`ambiguous`) whenever multiple distinct combinations equal `depositCents`.
 */
export function matchDepositToUnpaidInvoices(
  depositCents: number,
  unpaid: readonly UnpaidInvoiceCandidate[],
  maxComboSize = 5,
): SubsetInvoiceMatchResult {
  if (!Number.isInteger(depositCents) || depositCents <= 0) {
    return { status: "no_match", matchedInvoices: [], candidateCount: 0 };
  }
  const eligible = unpaid.filter((u) => Number.isInteger(u.remainingCents) && u.remainingCents > 0 && u.remainingCents <= depositCents);
  const solutions: UnpaidInvoiceCandidate[][] = [];
  const cap = Math.min(eligible.length, 24);
  const limitK = Math.max(1, Math.min(5, maxComboSize));

  const dfs = (startIdx: number, chosen: UnpaidInvoiceCandidate[], runningSum: number) => {
    if (solutions.length >= 2) return; // Stop immediately once ambiguity is proven
    if (runningSum === depositCents && chosen.length > 0) {
      solutions.push([...chosen]);
      return;
    }
    if (runningSum > depositCents || chosen.length >= limitK) return;
    for (let i = startIdx; i < cap; i++) {
      const next = eligible[i];
      if (runningSum + next.remainingCents > depositCents) continue;
      chosen.push(next);
      dfs(i + 1, chosen, runningSum + next.remainingCents);
      chosen.pop();
    }
  };

  dfs(0, [], 0);

  if (solutions.length === 0) {
    return { status: "no_match", matchedInvoices: [], candidateCount: 0 };
  }
  if (solutions.length > 1) {
    return { status: "ambiguous", matchedInvoices: [], candidateCount: solutions.length };
  }
  const only = solutions[0];
  return {
    status: only.length === 1 ? "exact_single" : "exact_combo",
    matchedInvoices: only,
    candidateCount: 1,
  };
}

/**
 * OWASP CSV Injection-safe cell formatter for CPA accounting exports.
 */
export function sanitizeCsvCell(raw: unknown): string {
  const s = String(raw ?? "");
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  if (/[",\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export interface ReplaceableSaasTool {
  id: string;
  name: string;
  category: string;
  monthlyUsd: number;
  nativeModule: string;
  nativeHref: string;
  readinessKey: "store" | "books" | "crm" | "bookings" | "marketing" | "brand" | "automations";
}

export const REPLACEABLE_SAAS_CATALOG: readonly ReplaceableSaasTool[] = [
  { id: "shopify", name: "Shopify Basic", category: "Online Store", monthlyUsd: 39, nativeModule: "KEYFLOWOS Storefront", nativeHref: "/app/store", readinessKey: "store" },
  { id: "qbo", name: "QuickBooks Simple Start", category: "Accounting & Books", monthlyUsd: 38, nativeModule: "Double-Entry Books", nativeHref: "/app/money/books", readinessKey: "books" },
  { id: "xero", name: "Xero Early", category: "Accounting & Books", monthlyUsd: 27, nativeModule: "Double-Entry Books", nativeHref: "/app/money/books", readinessKey: "books" },
  { id: "hubspot", name: "HubSpot Starter", category: "CRM & Pipeline", monthlyUsd: 20, nativeModule: "Customers & Deals CRM", nativeHref: "/app/crm/contacts", readinessKey: "crm" },
  { id: "calendly", name: "Calendly Standard", category: "Scheduling", monthlyUsd: 12, nativeModule: "Bookings & Deposits", nativeHref: "/app/bookings", readinessKey: "bookings" },
  { id: "mailchimp", name: "Mailchimp Standard", category: "Email Campaigns", monthlyUsd: 20, nativeModule: "Campaigns & Autopilot", nativeHref: "/app/brand-setup?step=campaigns", readinessKey: "marketing" },
  { id: "zapier", name: "Zapier Pro", category: "Automation Glue", monthlyUsd: 30, nativeModule: "Native Flow Engine", nativeHref: "/app/automations", readinessKey: "automations" },
  { id: "canva", name: "Canva Pro", category: "Logo & Brand Kit", monthlyUsd: 18, nativeModule: "Logo & Brand Studio", nativeHref: "/app/brand-setup", readinessKey: "brand" },
  { id: "typeform", name: "Typeform Basic", category: "Lead Forms", monthlyUsd: 29, nativeModule: "Native Lead Forms", nativeHref: "/app/brand-setup?step=seo", readinessKey: "store" },
  { id: "dext", name: "Dext / Expensify", category: "Receipt OCR", monthlyUsd: 30, nativeModule: "Phone Receipt Snap", nativeHref: "/app/ceo-ops?tab=capture", readinessKey: "books" },
  { id: "linktree", name: "Linktree Pro", category: "Link-in-Bio", monthlyUsd: 15, nativeModule: "Public Storefront Bio", nativeHref: "/app/store", readinessKey: "store" },
  { id: "docusign", name: "PandaDoc / DocuSign", category: "Quotes & Acceptance", monthlyUsd: 35, nativeModule: "Public Quotes & Links", nativeHref: "/app/commerce", readinessKey: "books" },
  { id: "trello", name: "Trello / Asana", category: "Tasks & Projects", monthlyUsd: 20, nativeModule: "Command Queue & Projects", nativeHref: "/app/command-center", readinessKey: "automations" },
  { id: "otter", name: "Otter.ai Pro", category: "Voice & Notes", monthlyUsd: 20, nativeModule: "KEY Voice & Journal", nativeHref: "/app/key/void", readinessKey: "automations" },
];

export interface WorkspaceReadinessSignals {
  hasContacts: boolean;
  hasInvoicesOrExpenses: boolean;
  hasStoreOrBrand: boolean;
  hasBookings: boolean;
}

export interface SaasSavingsSummary {
  selectedCount: number;
  monthlySavingsCents: number;
  annualSavingsCents: number;
  readyToCancelCount: number;
  items: Array<ReplaceableSaasTool & { readyToCancel: boolean }>;
}

export function computeSaasSavings(
  selectedIds: ReadonlySet<string>,
  signals: WorkspaceReadinessSignals,
): SaasSavingsSummary {
  const isReady = (key: ReplaceableSaasTool["readinessKey"]): boolean => {
    switch (key) {
      case "crm":
        return signals.hasContacts;
      case "books":
        return signals.hasInvoicesOrExpenses;
      case "store":
      case "brand":
        return signals.hasStoreOrBrand;
      case "bookings":
        return signals.hasBookings;
      default:
        return true;
    }
  };

  const selected = REPLACEABLE_SAAS_CATALOG.filter((t) => selectedIds.has(t.id)).map((t) => ({
    ...t,
    readyToCancel: isReady(t.readinessKey),
  }));

  const monthlySavingsCents = selected.reduce((s, t) => s + Math.round(t.monthlyUsd * 100), 0);
  return {
    selectedCount: selected.length,
    monthlySavingsCents,
    annualSavingsCents: monthlySavingsCents * 12,
    readyToCancelCount: selected.filter((i) => i.readyToCancel).length,
    items: selected,
  };
}

export interface RunwaySimulationInput {
  openingCashUsd: number;
  monthlyRevenueUsd: number;
  monthlyExpensesUsd: number;
  unpaidReceivablesUsd: number;
  revenueVolatility?: number;
  seed?: number;
  trials?: number;
}

export interface RunwaySimulationResult {
  p10Cents: number;
  p25Cents: number;
  p50Cents: number;
  p75Cents: number;
  p90Cents: number;
  cashCrunchProbability: number;
  runwayDays: number;
  bottleneckHeadline: string;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Deterministic Seeded Monte Carlo 90-Day Cashflow Runway Digital Twin (CCA-007).
 * Guarantees bit-identical quantiles for identical inputs + seed and monotonic ordering p10<=p25<=p50<=p75<=p90.
 */
export function runSeeded90DayRunwaySimulation(input: RunwaySimulationInput): RunwaySimulationResult {
  const openingCents = Math.round((Number(input.openingCashUsd) || 0) * 100);
  const monthlyRevCents = Math.max(0, Math.round((Number(input.monthlyRevenueUsd) || 0) * 100));
  const monthlyExpCents = Math.max(0, Math.round((Number(input.monthlyExpensesUsd) || 0) * 100));
  const unpaidCents = Math.max(0, Math.round((Number(input.unpaidReceivablesUsd) || 0) * 100));
  const vol = Math.max(0.05, Math.min(0.6, input.revenueVolatility ?? 0.22));
  const trials = Math.max(50, Math.min(1000, Math.floor(input.trials ?? 250)));
  const rng = mulberry32(input.seed ?? 20261228);

  const endingBalances: number[] = [];
  let crunchCount = 0;

  for (let t = 0; t < trials; t++) {
    let cash = openingCents;
    let hitCrunch = cash < 0;
    // Simulate 3 months (90 days), with probabilistic collection of unpaid receivables in month 1-2
    const collectedReceivables = Math.round(unpaidCents * (0.55 + rng() * 0.4));
    for (let m = 0; m < 3; m++) {
      // Box-Muller approximate standard normal bounded to [-2.2, 2.2]
      const u1 = Math.max(1e-6, rng());
      const u2 = rng();
      const z = Math.max(-2.2, Math.min(2.2, Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2)));
      const revFactor = Math.max(0.35, 1 + z * vol);
      const expFactor = Math.max(0.85, 1 + (rng() - 0.45) * 0.16);
      const mRev = Math.round(monthlyRevCents * revFactor) + (m === 0 ? Math.round(collectedReceivables * 0.7) : m === 1 ? Math.round(collectedReceivables * 0.3) : 0);
      const mExp = Math.round(monthlyExpCents * expFactor);
      cash += mRev - mExp;
      if (cash < 0) hitCrunch = true;
    }
    if (hitCrunch) crunchCount += 1;
    endingBalances.push(cash);
  }

  endingBalances.sort((a, b) => a - b);
  const quantile = (q: number) => endingBalances[Math.min(endingBalances.length - 1, Math.floor(q * (endingBalances.length - 1)))];

  const netDailyBurnCents = (monthlyExpCents - monthlyRevCents) / 30;
  const runwayDays =
    netDailyBurnCents <= 0
      ? 365
      : openingCents <= 0
        ? 0
        : Math.min(365, Math.max(0, Math.floor(openingCents / netDailyBurnCents)));

  const cashCrunchProbability = Math.round((crunchCount / trials) * 1000) / 1000;

  let bottleneckHeadline = "Cashflow is net-positive — ready to reinvest into top-ROAS acquisition channels.";
  if (unpaidCents > 0 && unpaidCents >= monthlyExpCents * 0.25) {
    bottleneckHeadline = `Collect $${(unpaidCents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} in unpaid invoices to immediately extend runway.`;
  } else if (cashCrunchProbability >= 0.35) {
    bottleneckHeadline = "High 90-day cash crunch risk — trim recurring SaaS bills and accelerate deposits.";
  } else if (monthlyRevCents === 0) {
    bottleneckHeadline = "Record your first paid invoice or quick sale to calibrate 90-day cash velocity.";
  }

  return {
    p10Cents: quantile(0.1),
    p25Cents: quantile(0.25),
    p50Cents: quantile(0.5),
    p75Cents: quantile(0.75),
    p90Cents: quantile(0.9),
    cashCrunchProbability,
    runwayDays,
    bottleneckHeadline,
  };
}
