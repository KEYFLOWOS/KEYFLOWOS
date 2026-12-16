/**
 * B04 — Deterministic Self-Adapting Needs-to-Workspace Engine.
 *
 * Embodies KEYFLOWOS's core product principle:
 *   "Massive platform capacity stays DORMANT until a user actually needs it — never ON all
 *    over the UI adding clutter."
 *
 * Fields structured or plain-English user needs, resolves the minimal end-to-end daily
 * operational workflow for that user, enforces fail-closed NON_PHI_PRACTICE when healthcare
 * or association cues are present, and keeps all unselected capabilities cleanly tucked
 * into dormant capacity (1-click activatable on demand).
 *
 * Zero LLM calls. Pure deterministic TypeScript shared across server & web.
 */
import {
  INDUSTRY_ARCHETYPE_PACKS,
  getIndustryArchetypePack,
  type IndustryArchetypePack,
} from './archetype-packs';
import type { WorkspaceComplianceMode } from './non-phi-guard';

export type OperationalNeedId =
  | 'client_inbox_outreach'
  | 'appointments_recalls'
  | 'quotes_invoices'
  | 'split_payer_billing'
  | 'supplier_orders'
  | 'fefo_lot_inventory'
  | 'field_dispatch_credentials'
  | 'staff_commissions'
  | 'association_dues'
  | 'double_entry_accounting'
  | 'daily_brief_sweep'
  | 'digital_storefront';

export interface OperationalNeedSpec {
  readonly id: OperationalNeedId;
  readonly stageOrder: number;
  readonly stageLabel: string;
  readonly title: string;
  readonly description: string;
  readonly href: string;
  readonly actionLabel: string;
  readonly keywords: readonly string[];
}

export const OPERATIONAL_NEED_CATALOG: readonly OperationalNeedSpec[] = Object.freeze([
  {
    id: 'client_inbox_outreach',
    stageOrder: 1,
    stageLabel: 'Acquire & Respond',
    title: 'Client Enquiries & Follow-Up Inbox',
    description: 'Receive WhatsApp/email enquiries, manage contacts, and run DNC-safe follow-ups.',
    href: '/app/inbox',
    actionLabel: 'Open Inbox',
    keywords: ['enquiry', 'enquiries', 'inbox', 'whatsapp', 'email', 'outreach', 'follow-up', 'leads', 'clients', 'patients'],
  },
  {
    id: 'digital_storefront',
    stageOrder: 2,
    stageLabel: 'Public Presence',
    title: 'Public Booking & Storefront Page',
    description: 'Let customers browse services/products and book or buy online from a phone.',
    href: '/app/presence',
    actionLabel: 'Manage Page',
    keywords: ['website', 'storefront', 'online booking', 'shop', 'catalog', 'store', 'public page'],
  },
  {
    id: 'appointments_recalls',
    stageOrder: 3,
    stageLabel: 'Schedule & Retain',
    title: 'Appointments, Waitlist & Recall Cadence',
    description: 'Book visits with slot-lock protection and schedule 6-week / 6-month recalls or PM checks.',
    href: '/app/bookings',
    actionLabel: 'Open Bookings',
    keywords: ['booking', 'bookings', 'appointment', 'appointments', 'calendar', 'salon', 'fitting', 'assessment', 'recall', 'cleaning', 'rebook', 'clinic', 'audiology', 'hearing'],
  },
  {
    id: 'quotes_invoices',
    stageOrder: 4,
    stageLabel: 'Quote & Collect',
    title: 'Quotes, Invoices & Fast Payment Links',
    description: 'Send verified quotes, convert to invoices, and enforce server refund/discount limits.',
    href: '/app/commerce',
    actionLabel: 'Open Billing',
    keywords: ['quote', 'quotes', 'invoice', 'invoices', 'billing', 'payment', 'pos', 'quick sale', 'retainer'],
  },
  {
    id: 'split_payer_billing',
    stageOrder: 5,
    stageLabel: 'Split Payer',
    title: 'Insurer / Sponsor Split-Payer Billing',
    description: 'Allocate charges cleanly across patient co-pay and insurer or corporate sponsor.',
    href: '/app/settings/compliance',
    actionLabel: 'Open Split-Payer',
    keywords: ['insurance', 'insurer', 'split-payer', 'split payer', 'sponsor', 'co-pay', 'copay', 'claim', 'brokerage'],
  },
  {
    id: 'supplier_orders',
    stageOrder: 6,
    stageLabel: 'Procure',
    title: 'Supplier Orders & Purchase Approvals',
    description: 'Prepare supplier/ITE purchase orders, capture approver sign-off, and track delivery.',
    href: '/app/procurement',
    actionLabel: 'Open Orders',
    keywords: ['supplier', 'suppliers', 'procurement', 'purchase order', 'ite', 'vendor', 'order form', 'restock'],
  },
  {
    id: 'fefo_lot_inventory',
    stageOrder: 7,
    stageLabel: 'Stock & Expiry',
    title: 'FEFO Lot Inventory, UoM & Expiry Alerts',
    description: 'Consume expiring stock First-Expired-First-Out atomically and get EOQ reorder alerts.',
    href: '/app/inventory',
    actionLabel: 'Open Inventory',
    keywords: ['inventory', 'stock', 'fefo', 'lot', 'lots', 'expiry', 'expiring', 'perishable', 'grocery', 'hardware', 'medical supply', 'device', 'hearing aid', 'distribution'],
  },
  {
    id: 'field_dispatch_credentials',
    stageOrder: 8,
    stageLabel: 'Dispatch & Assets',
    title: 'Credential-Gated Dispatch & Site Assets',
    description: 'Verify technician certifications before dispatch and track equipment PM/warranties.',
    href: '/app/assets',
    actionLabel: 'Open Assets & Dispatch',
    keywords: ['hvac', 'dispatch', 'technician', 'field service', 'credential', 'certification', 'calibration', 'warranty', 'coil', 'compressor', 'maintenance', 'pm'],
  },
  {
    id: 'staff_commissions',
    stageOrder: 9,
    stageLabel: 'Team Payouts',
    title: 'Staff Commissions & Service Splits',
    description: 'Calculate deterministic stylist, technician, or sales commission splits automatically.',
    href: '/app/payroll',
    actionLabel: 'Open Payouts',
    keywords: ['commission', 'commissions', 'stylist', 'salon', 'hair', 'beauty', 'commission split', 'service split', 'payroll', 'staff pay'],
  },
  {
    id: 'association_dues',
    stageOrder: 10,
    stageLabel: 'Membership',
    title: 'Association Dues & Member Standing',
    description: 'Track annual membership dues renewals, good-standing status, and member events.',
    href: '/app/events',
    actionLabel: 'Open Membership',
    keywords: ['association', 'dues', 'member standing', 'members', 'society', 'oncology', 'hematology', 'conference', 'tuition', 'school'],
  },
  {
    id: 'double_entry_accounting',
    stageOrder: 11,
    stageLabel: 'Reconcile',
    title: 'Accounting, Reconciliation & Cashflow',
    description: 'Double-entry ledger, bank reconciliation, trial balance, and Zero-LLM cashflow runway.',
    href: '/app/finance',
    actionLabel: 'Open Books',
    keywords: ['accounting', 'ledger', 'reconciliation', 'reconcile', 'bank', 'expenses', 'tax', 'trial balance', 'cashflow', 'books'],
  },
  {
    id: 'daily_brief_sweep',
    stageOrder: 12,
    stageLabel: 'Executive Loop',
    title: 'Morning Brief & Evening Sweep',
    description: 'Start the day with prioritized actions and close the day with overdue & approval reconciliation.',
    href: '/app/briefing',
    actionLabel: 'Open Daily Brief',
    keywords: ['brief', 'briefing', 'sweep', 'executive', 'summary', 'alerts', 'accountability', 'daily'],
  },
]);

export const PACK_DEFAULT_NEEDS: Readonly<Record<string, readonly OperationalNeedId[]>> = Object.freeze({
  audiology_practice_non_phi: [
    'client_inbox_outreach',
    'appointments_recalls',
    'quotes_invoices',
    'split_payer_billing',
    'supplier_orders',
    'fefo_lot_inventory',
    'double_entry_accounting',
    'daily_brief_sweep',
  ],
  medical_distribution: [
    'client_inbox_outreach',
    'quotes_invoices',
    'supplier_orders',
    'fefo_lot_inventory',
    'field_dispatch_credentials',
    'double_entry_accounting',
    'daily_brief_sweep',
  ],
  clinic_operations_non_phi: [
    'client_inbox_outreach',
    'appointments_recalls',
    'quotes_invoices',
    'split_payer_billing',
    'double_entry_accounting',
    'daily_brief_sweep',
  ],
  hvac_field_service: [
    'client_inbox_outreach',
    'appointments_recalls',
    'quotes_invoices',
    'supplier_orders',
    'field_dispatch_credentials',
    'double_entry_accounting',
    'daily_brief_sweep',
  ],
  salon_studio: [
    'digital_storefront',
    'client_inbox_outreach',
    'appointments_recalls',
    'quotes_invoices',
    'staff_commissions',
    'daily_brief_sweep',
  ],
  professional_association: [
    'client_inbox_outreach',
    'association_dues',
    'quotes_invoices',
    'double_entry_accounting',
    'daily_brief_sweep',
  ],
  hardware_retail: [
    'digital_storefront',
    'quotes_invoices',
    'supplier_orders',
    'fefo_lot_inventory',
    'double_entry_accounting',
    'daily_brief_sweep',
  ],
  grocery_retail: [
    'digital_storefront',
    'quotes_invoices',
    'supplier_orders',
    'fefo_lot_inventory',
    'double_entry_accounting',
    'daily_brief_sweep',
  ],
  school_academy: [
    'client_inbox_outreach',
    'appointments_recalls',
    'association_dues',
    'quotes_invoices',
    'double_entry_accounting',
    'daily_brief_sweep',
  ],
  accounting_practice: [
    'client_inbox_outreach',
    'quotes_invoices',
    'double_entry_accounting',
    'daily_brief_sweep',
  ],
  insurance_brokerage: [
    'client_inbox_outreach',
    'quotes_invoices',
    'split_payer_billing',
    'staff_commissions',
    'double_entry_accounting',
    'daily_brief_sweep',
  ],
});

const ARCHETYPE_DETECTION_RULES: ReadonlyArray<{ packId: string; cues: readonly string[] }> = [
  { packId: 'audiology_practice_non_phi', cues: ['hearing', 'audiology', 'audiologist', 'ite', 'hearing aid', 'ear'] },
  { packId: 'medical_distribution', cues: ['medical supply', 'medical equipment', 'biomedical', 'hospital supply', 'medical distributor'] },
  { packId: 'clinic_operations_non_phi', cues: ['clinic', 'doctor', 'physician', 'dental', 'practice', 'patient', 'front desk'] },
  { packId: 'hvac_field_service', cues: ['hvac', 'air condition', 'chiller', 'compressor', 'coil', 'mechanical', 'refrigeration'] },
  { packId: 'salon_studio', cues: ['salon', 'hair', 'stylist', 'beauty', 'barber', 'spa', 'nails'] },
  { packId: 'professional_association', cues: ['association', 'oncology', 'hematology', 'society', 'membership dues', 'medical society'] },
  { packId: 'grocery_retail', cues: ['grocery', 'supermarket', 'perishable', 'produce', 'food store'] },
  { packId: 'hardware_retail', cues: ['hardware', 'lumber', 'building supply', 'plumbing supply', 'tools store'] },
  { packId: 'school_academy', cues: ['school', 'academy', 'tuition', 'students', 'training institute'] },
  { packId: 'insurance_brokerage', cues: ['insurance', 'brokerage', 'policyholder', 'underwriting'] },
  { packId: 'accounting_practice', cues: ['accounting firm', 'bookkeeping', 'cpa', 'tax advisory', 'audit practice'] },
];

export interface ParsedUserNeeds {
  readonly recommendedPackId: string | null;
  readonly inferredNeeds: readonly OperationalNeedId[];
  readonly complianceMode: WorkspaceComplianceMode;
  readonly matchedSignals: readonly string[];
}

export function parseNeedsFromPlainEnglish(description: string): ParsedUserNeeds {
  const lower = (description || '').trim().toLowerCase();
  if (!lower) {
    return {
      recommendedPackId: null,
      inferredNeeds: ['client_inbox_outreach', 'quotes_invoices', 'daily_brief_sweep'],
      complianceMode: 'STANDARD',
      matchedSignals: [],
    };
  }

  let recommendedPackId: string | null = null;
  let bestScore = 0;
  const matchedSignals: string[] = [];

  for (const rule of ARCHETYPE_DETECTION_RULES) {
    const hits = rule.cues.filter((cue) => lower.includes(cue));
    if (hits.length > bestScore) {
      bestScore = hits.length;
      recommendedPackId = rule.packId;
    }
    for (const h of hits) {
      if (!matchedSignals.includes(h)) matchedSignals.push(h);
    }
  }

  const needSet = new Set<OperationalNeedId>();
  if (recommendedPackId && PACK_DEFAULT_NEEDS[recommendedPackId]) {
    for (const n of PACK_DEFAULT_NEEDS[recommendedPackId]) {
      needSet.add(n);
    }
  }

  for (const spec of OPERATIONAL_NEED_CATALOG) {
    for (const kw of spec.keywords) {
      if (lower.includes(kw)) {
        needSet.add(spec.id);
        if (!matchedSignals.includes(kw)) matchedSignals.push(kw);
        break;
      }
    }
  }

  if (needSet.size === 0) {
    needSet.add('client_inbox_outreach');
    needSet.add('quotes_invoices');
    needSet.add('daily_brief_sweep');
  }

  const pack = recommendedPackId ? getIndustryArchetypePack(recommendedPackId) : null;
  const nonPhiSignal =
    pack?.complianceMode === 'NON_PHI_PRACTICE' ||
    /\b(patient|clinic|doctor|medical|audiology|hearing|hospital|oncology|hematology)\b/.test(lower);

  return {
    recommendedPackId,
    inferredNeeds: [...needSet],
    complianceMode: nonPhiSignal ? 'NON_PHI_PRACTICE' : 'STANDARD',
    matchedSignals,
  };
}

export interface AdaptiveWorkspaceStep {
  readonly stepNumber: number;
  readonly id: OperationalNeedId;
  readonly stageLabel: string;
  readonly title: string;
  readonly description: string;
  readonly href: string;
  readonly actionLabel: string;
}

export interface AdaptiveWorkspacePlan {
  readonly pack: IndustryArchetypePack | null;
  readonly complianceMode: WorkspaceComplianceMode;
  readonly activeSteps: readonly AdaptiveWorkspaceStep[];
  readonly dormantNeeds: readonly OperationalNeedSpec[];
  readonly activeCount: number;
  readonly dormantCount: number;
  readonly totalPlatformCapacityLabel: string;
  readonly llmCalls: 0;
}

export function resolveAdaptiveWorkspace(input: {
  packId?: string | null;
  selectedNeeds?: readonly OperationalNeedId[];
  plainEnglishNeeds?: string;
}): AdaptiveWorkspacePlan {
  const parsed = input.plainEnglishNeeds ? parseNeedsFromPlainEnglish(input.plainEnglishNeeds) : null;
  const resolvedPackId = input.packId ?? parsed?.recommendedPackId ?? null;
  const pack = resolvedPackId ? getIndustryArchetypePack(resolvedPackId) : null;

  const activeNeedSet = new Set<OperationalNeedId>();
  if (input.selectedNeeds && input.selectedNeeds.length > 0) {
    for (const n of input.selectedNeeds) activeNeedSet.add(n);
  } else if (parsed && parsed.inferredNeeds.length > 0) {
    for (const n of parsed.inferredNeeds) activeNeedSet.add(n);
  } else if (pack && PACK_DEFAULT_NEEDS[pack.packId]) {
    for (const n of PACK_DEFAULT_NEEDS[pack.packId]) activeNeedSet.add(n);
  } else {
    activeNeedSet.add('client_inbox_outreach');
    activeNeedSet.add('quotes_invoices');
    activeNeedSet.add('daily_brief_sweep');
  }

  const orderedActive = OPERATIONAL_NEED_CATALOG.filter((n) => activeNeedSet.has(n.id)).sort(
    (a, b) => a.stageOrder - b.stageOrder,
  );
  const dormantNeeds = OPERATIONAL_NEED_CATALOG.filter((n) => !activeNeedSet.has(n.id));

  const complianceMode: WorkspaceComplianceMode =
    pack?.complianceMode === 'NON_PHI_PRACTICE' || parsed?.complianceMode === 'NON_PHI_PRACTICE'
      ? 'NON_PHI_PRACTICE'
      : 'STANDARD';

  const activeSteps: AdaptiveWorkspaceStep[] = orderedActive.map((spec, idx) => ({
    stepNumber: idx + 1,
    id: spec.id,
    stageLabel: spec.stageLabel,
    title: spec.title,
    description: spec.description,
    href: spec.href,
    actionLabel: spec.actionLabel,
  }));

  return {
    pack,
    complianceMode,
    activeSteps,
    dormantNeeds,
    activeCount: activeSteps.length,
    dormantCount: dormantNeeds.length,
    totalPlatformCapacityLabel: `${activeSteps.length} active workflows · ${dormantNeeds.length} dormant packs + 200+ platform views hidden to prevent clutter`,
    llmCalls: 0,
  };
}

export function listAvailableArchetypeSummaries(): Array<{
  packId: string;
  label: string;
  complianceMode: WorkspaceComplianceMode;
  defaultNeedCount: number;
}> {
  return Object.values(INDUSTRY_ARCHETYPE_PACKS).map((p) => ({
    packId: p.packId,
    label: p.label,
    complianceMode: p.complianceMode,
    defaultNeedCount: (PACK_DEFAULT_NEEDS[p.packId] ?? []).length,
  }));
}

// ============================================================================
// D01 — Global Shell & Sidebar Self-Adaptation Resolver (Zero Label Allowlists)
// ============================================================================

export type AdaptiveShellHubId =
  | 'today'
  | 'customers'
  | 'sales'
  | 'schedule'
  | 'money'
  | 'yourpage'
  | 'settings';

export const NEED_ROUTE_PREFIXES: Readonly<Record<OperationalNeedId, readonly string[]>> = Object.freeze({
  client_inbox_outreach: ['/app/inbox', '/app/communicate', '/app/key-inbox', '/app/marketing', '/app/social'],
  digital_storefront: ['/app/presence', '/app/store', '/app/storefront'],
  appointments_recalls: ['/app/bookings', '/app/schedule', '/app/calendar'],
  quotes_invoices: ['/app/commerce', '/app/invoices', '/app/quotes', '/app/payments', '/app/pos'],
  split_payer_billing: ['/app/settings/compliance'],
  supplier_orders: ['/app/procurement', '/app/suppliers', '/app/purchasing'],
  fefo_lot_inventory: ['/app/inventory', '/app/warehouses', '/app/stock'],
  field_dispatch_credentials: ['/app/assets', '/app/dispatch', '/app/field-service'],
  staff_commissions: ['/app/payroll', '/app/commissions'],
  association_dues: ['/app/events', '/app/membership', '/app/members'],
  double_entry_accounting: ['/app/finance', '/app/money', '/app/expenses', '/app/accounting', '/app/reports'],
  daily_brief_sweep: ['/app/briefing', '/app/automations', '/app/workflows'],
});

export const NEED_TO_HUB_IDS: Readonly<Record<OperationalNeedId, readonly AdaptiveShellHubId[]>> = Object.freeze({
  client_inbox_outreach: ['customers'],
  digital_storefront: ['yourpage'],
  appointments_recalls: ['schedule'],
  quotes_invoices: ['sales'],
  split_payer_billing: ['money'],
  supplier_orders: ['sales'],
  fefo_lot_inventory: ['sales'],
  field_dispatch_credentials: ['schedule'],
  staff_commissions: ['money'],
  association_dues: ['customers'],
  double_entry_accounting: ['money'],
  daily_brief_sweep: ['today'],
});

const ALWAYS_VISIBLE_HUBS: readonly AdaptiveShellHubId[] = Object.freeze(['today', 'settings']);
const ALL_SHELL_HUBS: readonly AdaptiveShellHubId[] = Object.freeze([
  'today',
  'customers',
  'sales',
  'schedule',
  'money',
  'yourpage',
  'settings',
]);
const ALWAYS_OPEN_ROUTES: readonly string[] = Object.freeze([
  '/app/command-center',
  '/app/workspace',
  '/app/approvals',
  '/app/profile',
]);

export interface AdaptiveShellNavigation {
  readonly activeHubIds: readonly AdaptiveShellHubId[];
  readonly dormantHubIds: readonly AdaptiveShellHubId[];
  readonly activeRoutePrefixes: readonly string[];
  readonly dormantRoutePrefixes: readonly string[];
  readonly llmCalls: 0;
}

function normalizePath(href: string): string {
  const base = (href || '').split('?')[0].split('#')[0].trim();
  return base.length > 1 && base.endsWith('/') ? base.slice(0, -1) : base;
}

function matchesPrefix(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

/**
 * Derives the global sidebar, More drawer, and mobile bottom-bar focus from an
 * AdaptiveWorkspacePlan using need-ID route mappings (never label allowlists).
 * Always keeps `today` and `settings` hubs reachable so a user can never lock themselves out.
 */
export function resolveAdaptiveShellNavigation(plan: AdaptiveWorkspacePlan): AdaptiveShellNavigation {
  const activeHubSet = new Set<AdaptiveShellHubId>(ALWAYS_VISIBLE_HUBS);
  const activePrefixSet = new Set<string>();

  for (const step of plan.activeSteps) {
    for (const hub of NEED_TO_HUB_IDS[step.id] ?? []) {
      activeHubSet.add(hub);
    }
    for (const prefix of NEED_ROUTE_PREFIXES[step.id] ?? []) {
      activePrefixSet.add(prefix);
    }
  }

  const dormantPrefixSet = new Set<string>();
  for (const need of plan.dormantNeeds) {
    for (const prefix of NEED_ROUTE_PREFIXES[need.id] ?? []) {
      if (!activePrefixSet.has(prefix)) {
        dormantPrefixSet.add(prefix);
      }
    }
  }

  const activeHubIds = ALL_SHELL_HUBS.filter((h) => activeHubSet.has(h));
  const dormantHubIds = ALL_SHELL_HUBS.filter((h) => !activeHubSet.has(h));

  return {
    activeHubIds,
    dormantHubIds,
    activeRoutePrefixes: [...activePrefixSet],
    dormantRoutePrefixes: [...dormantPrefixSet],
    llmCalls: 0,
  };
}

/**
 * Returns true ONLY when `href` belongs to a known dormant operational need and
 * is NOT covered by any active operational need or always-open core route.
 */
export function isHrefDormantForAdaptivePlan(href: string, plan: AdaptiveWorkspacePlan): boolean {
  const clean = normalizePath(href);
  if (!clean) return false;
  if (ALWAYS_OPEN_ROUTES.some((open) => matchesPrefix(clean, open))) {
    return false;
  }
  const shell = resolveAdaptiveShellNavigation(plan);
  if (shell.activeRoutePrefixes.some((p) => matchesPrefix(clean, p))) {
    return false;
  }
  return shell.dormantRoutePrefixes.some((p) => matchesPrefix(clean, p));
}
