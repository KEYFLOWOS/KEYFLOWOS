/**
 * UH-09 — Progressive App-Replacement & Graduation Readiness Engine.
 *
 * Pure, zero-dependency, browser- and Node-isomorphic module (no `node:*` imports).
 *
 * Models Zone 1 ("Ingest -> Coexist -> Graduate -> Replace") across all 15
 * replaceable SMB SaaS categories ($415–$2,279/month in exact integer cents),
 * enforcing a fail-closed 4-gate graduation contract before any legacy tool
 * can be decommissioned.
 */

export type ReplaceableAppCategoryId =
  | 'scheduling'
  | 'forms'
  | 'crm'
  | 'invoicing'
  | 'receipt_capture'
  | 'task_boards'
  | 'email_marketing'
  | 'sop_wiki'
  | 'e_signature'
  | 'support_desk'
  | 'basic_pos'
  | 'dispatch_time'
  | 'meeting_notes'
  | 'bio_link_site'
  | 'workflow_glue';

export interface ReplaceableAppCategory {
  readonly id: ReplaceableAppCategoryId;
  readonly label: string;
  readonly legacyExamples: readonly string[];
  readonly nativeKeyflowModule: string;
  readonly monthlyLowCents: number;
  readonly monthlyHighCents: number;
  readonly minShadowDays: number;
}

/**
 * Exact integer-cent monthly SaaS spend across the 15 Zone 1 replaceable SMB
 * categories: sum(monthlyLowCents) = 41500 ($415/mo), sum(monthlyHighCents) = 227900 ($2,279/mo).
 */
export const REPLACEABLE_APP_CATEGORIES: readonly ReplaceableAppCategory[] = [
  {
    id: 'scheduling',
    label: 'Scheduling & Appointments',
    legacyExamples: ['Calendly', 'Acuity Scheduling'],
    nativeKeyflowModule: 'KEYFLOW Bookings & Calendar',
    monthlyLowCents: 1200,
    monthlyHighCents: 4500,
    minShadowDays: 14,
  },
  {
    id: 'forms',
    label: 'Intake Forms & Surveys',
    legacyExamples: ['Typeform', 'Jotform', 'Google Forms'],
    nativeKeyflowModule: 'KEYFLOW Intake & Forms',
    monthlyLowCents: 2500,
    monthlyHighCents: 9900,
    minShadowDays: 14,
  },
  {
    id: 'crm',
    label: 'CRM & Sales Pipeline',
    legacyExamples: ['HubSpot Starter', 'Pipedrive', 'Zoho CRM'],
    nativeKeyflowModule: 'KEYFLOW CRM & Pipeline',
    monthlyLowCents: 4500,
    monthlyHighCents: 25000,
    minShadowDays: 14,
  },
  {
    id: 'invoicing',
    label: 'Invoicing, Quotes & Light Books',
    legacyExamples: ['QuickBooks Online', 'FreshBooks', 'Wave'],
    nativeKeyflowModule: 'KEYFLOW Commerce & Ledger',
    monthlyLowCents: 3000,
    monthlyHighCents: 18000,
    minShadowDays: 30,
  },
  {
    id: 'receipt_capture',
    label: 'Receipt OCR & Expense Capture',
    legacyExamples: ['Dext', 'Expensify', 'Hubdoc'],
    nativeKeyflowModule: 'KEYFLOW Data Inbox & Spatial OCR',
    monthlyLowCents: 2000,
    monthlyHighCents: 9000,
    minShadowDays: 14,
  },
  {
    id: 'task_boards',
    label: 'Tasks & Project Boards',
    legacyExamples: ['Trello', 'Asana', 'Monday.com'],
    nativeKeyflowModule: 'KEYFLOW Temporal Flow & Projects',
    monthlyLowCents: 2500,
    monthlyHighCents: 15000,
    minShadowDays: 14,
  },
  {
    id: 'email_marketing',
    label: 'Email Broadcasts & Drips',
    legacyExamples: ['Mailchimp', 'ConvertKit', 'Brevo'],
    nativeKeyflowModule: 'KEYFLOW Growth Campaigns',
    monthlyLowCents: 2000,
    monthlyHighCents: 16000,
    minShadowDays: 14,
  },
  {
    id: 'sop_wiki',
    label: 'SOP Wiki & Internal Docs',
    legacyExamples: ['Notion', 'Confluence', 'Slite'],
    nativeKeyflowModule: 'KEYFLOW Business Genome & Playbooks',
    monthlyLowCents: 1600,
    monthlyHighCents: 9000,
    minShadowDays: 14,
  },
  {
    id: 'e_signature',
    label: 'Proposals & E-Signatures',
    legacyExamples: ['DocuSign', 'PandaDoc', 'Dropbox Sign'],
    nativeKeyflowModule: 'KEYFLOW Agreements & Sign-Off',
    monthlyLowCents: 2500,
    monthlyHighCents: 12000,
    minShadowDays: 14,
  },
  {
    id: 'support_desk',
    label: 'Customer Support Desk',
    legacyExamples: ['Zendesk', 'Freshdesk', 'Help Scout'],
    nativeKeyflowModule: 'KEYFLOW Unified Inbox & Tickets',
    monthlyLowCents: 3500,
    monthlyHighCents: 20000,
    minShadowDays: 14,
  },
  {
    id: 'basic_pos',
    label: 'Storefront & Basic POS',
    legacyExamples: ['Light POS', 'Shopify Basic', 'Square Register'],
    nativeKeyflowModule: 'KEYFLOW Storefront & Checkout',
    monthlyLowCents: 4000,
    monthlyHighCents: 22000,
    minShadowDays: 21,
  },
  {
    id: 'dispatch_time',
    label: 'Field Dispatch & Time Tracking',
    legacyExamples: ['Jobber', 'Housecall Pro', 'Clockify'],
    nativeKeyflowModule: 'KEYFLOW Field Dispatch & Time',
    monthlyLowCents: 3500,
    monthlyHighCents: 24000,
    minShadowDays: 14,
  },
  {
    id: 'meeting_notes',
    label: 'Call Recording & Meeting Notes',
    legacyExamples: ['Otter.ai', 'Fireflies.ai', 'Fathom'],
    nativeKeyflowModule: 'KEYFLOW KEY Voice & Call Briefs',
    monthlyLowCents: 1800,
    monthlyHighCents: 7500,
    minShadowDays: 7,
  },
  {
    id: 'bio_link_site',
    label: 'Bio Links & Micro-Landing Pages',
    legacyExamples: ['Linktree', 'Carrd', 'Squarespace Mini'],
    nativeKeyflowModule: 'KEYFLOW Sovereign Storefront & Bio',
    monthlyLowCents: 1400,
    monthlyHighCents: 6000,
    minShadowDays: 7,
  },
  {
    id: 'workflow_glue',
    label: 'No-Code Workflow Automation Glue',
    legacyExamples: ['Zapier', 'Make.com', 'IFTTT'],
    nativeKeyflowModule: 'KEYFLOW Event Bus & Standard Webhooks',
    monthlyLowCents: 5500,
    monthlyHighCents: 30000,
    minShadowDays: 14,
  },
] as const;

export type GraduationStatus =
  | 'NOT_READY'
  | 'SHADOWING'
  | 'READY_TO_GRADUATE'
  | 'GRADUATED';

export type GraduationGateId =
  | 'GATE_PARITY_100'
  | 'GATE_ZERO_CONFLICTS'
  | 'GATE_SHADOW_SOAK'
  | 'GATE_ARCHIVE_SNAPSHOT';

export interface GraduationGateOutcome {
  readonly gateId: GraduationGateId;
  readonly passed: boolean;
  readonly reason: string;
}

export interface AppGraduationInput {
  readonly categoryId: ReplaceableAppCategoryId;
  readonly legacyAppName: string;
  readonly ingestedRecordCount: number;
  readonly matchedRecordCount: number;
  readonly openConflictCount: number;
  readonly daysShadowing: number;
  readonly archiveSnapshotVerified: boolean;
  readonly archiveChecksumSha256?: string | null;
  readonly reportedMonthlyCents?: number | null;
  readonly alreadyGraduated?: boolean;
}

export interface DecommissionStep {
  readonly stepNumber: number;
  readonly key: string;
  readonly label: string;
  readonly blocking: boolean;
}

export interface AppGraduationAssessment {
  readonly categoryId: ReplaceableAppCategoryId;
  readonly categoryLabel: string;
  readonly legacyAppName: string;
  readonly nativeKeyflowModule: string;
  readonly status: GraduationStatus;
  readonly canDecommission: boolean;
  readonly parityBps: number;
  readonly parityPercent: number;
  readonly minShadowDays: number;
  readonly monthlyLowCents: number;
  readonly monthlyHighCents: number;
  readonly effectiveMonthlySavingsCents: number;
  readonly annualSavingsCents: number;
  readonly gates: readonly GraduationGateOutcome[];
  readonly decommissionChecklist: readonly DecommissionStep[];
}

export interface PortfolioSavingsSummary {
  readonly categoryCount: number;
  readonly readyCount: number;
  readonly graduatedCount: number;
  readonly monthlyLowCents: number;
  readonly monthlyHighCents: number;
  readonly effectiveMonthlySavingsCents: number;
  readonly annualLowCents: number;
  readonly annualHighCents: number;
  readonly effectiveAnnualSavingsCents: number;
  readonly averageParityBps: number;
}

const SHA256_HEX_RE = /^[a-f0-9]{64}$/i;

export function getReplaceableAppCategory(
  categoryId: string,
): ReplaceableAppCategory | undefined {
  return REPLACEABLE_APP_CATEGORIES.find((c) => c.id === categoryId);
}

export function evaluateAppGraduationReadiness(
  input: AppGraduationInput,
): AppGraduationAssessment {
  const category = getReplaceableAppCategory(input.categoryId);
  if (!category) {
    throw new Error(`Unknown replaceable app category: ${input.categoryId}`);
  }

  const ingested = Math.max(0, Math.trunc(input.ingestedRecordCount));
  const matched = Math.max(0, Math.min(ingested, Math.trunc(input.matchedRecordCount)));
  const openConflicts = Math.max(0, Math.trunc(input.openConflictCount));
  const daysShadowing = Math.max(0, Math.trunc(input.daysShadowing));

  // Exact integer basis points (10000 = 100.00%). Zero ingested records = 0 bps (never false 100%).
  const parityBps = ingested > 0 ? Math.floor((matched * 10_000) / ingested) : 0;
  const parityPercent = parityBps / 100;

  const parityPassed = ingested > 0 && matched === ingested;
  const conflictsPassed = openConflicts === 0;
  const soakPassed = daysShadowing >= category.minShadowDays;
  const hasValidChecksum =
    typeof input.archiveChecksumSha256 === 'string' &&
    SHA256_HEX_RE.test(input.archiveChecksumSha256.trim());
  const archivePassed = Boolean(input.archiveSnapshotVerified && hasValidChecksum);

  const gates: readonly GraduationGateOutcome[] = [
    {
      gateId: 'GATE_PARITY_100',
      passed: parityPassed,
      reason: parityPassed
        ? `100% deterministic parity verified (${matched}/${ingested} records matched)`
        : ingested === 0
          ? 'Zero records ingested — cannot declare parity on empty ingestion'
          : `Parity at ${parityPercent.toFixed(2)}% (${matched}/${ingested} matched; 100% required)`,
    },
    {
      gateId: 'GATE_ZERO_CONFLICTS',
      passed: conflictsPassed,
      reason: conflictsPassed
        ? 'Zero unresolved sync or entity-resolution conflicts'
        : `${openConflicts} unresolved conflict(s) block decommission`,
    },
    {
      gateId: 'GATE_SHADOW_SOAK',
      passed: soakPassed,
      reason: soakPassed
        ? `Shadow-mode soak complete (${daysShadowing}/${category.minShadowDays} days)`
        : `Shadow soak incomplete (${daysShadowing}/${category.minShadowDays} days required)`,
    },
    {
      gateId: 'GATE_ARCHIVE_SNAPSHOT',
      passed: archivePassed,
      reason: archivePassed
        ? 'Immutable export archive verified with SHA-256 digest'
        : 'Verified immutable export archive + 64-char SHA-256 checksum required before decommission',
    },
  ];

  const canDecommission = gates.every((g) => g.passed);

  let status: GraduationStatus;
  if (input.alreadyGraduated && canDecommission) {
    status = 'GRADUATED';
  } else if (canDecommission) {
    status = 'READY_TO_GRADUATE';
  } else if (ingested > 0 || daysShadowing > 0) {
    status = 'SHADOWING';
  } else {
    status = 'NOT_READY';
  }

  const effectiveMonthlySavingsCents =
    typeof input.reportedMonthlyCents === 'number' &&
    Number.isFinite(input.reportedMonthlyCents) &&
    input.reportedMonthlyCents > 0
      ? Math.trunc(input.reportedMonthlyCents)
      : Math.trunc((category.monthlyLowCents + category.monthlyHighCents) / 2);

  const decommissionChecklist: readonly DecommissionStep[] = [
    {
      stepNumber: 1,
      key: 'verify_archive_sha256',
      label: `Confirm SHA-256 export archive for ${input.legacyAppName}`,
      blocking: true,
    },
    {
      stepNumber: 2,
      key: 'cutover_native_module',
      label: `Route live workflows to ${category.nativeKeyflowModule}`,
      blocking: true,
    },
    {
      stepNumber: 3,
      key: 'revoke_legacy_tokens',
      label: `Revoke OAuth/API credentials and pause outbound sync for ${input.legacyAppName}`,
      blocking: true,
    },
    {
      stepNumber: 4,
      key: 'freeze_read_only_audit',
      label: `Archive legacy connector record in read-only audit ledger`,
      blocking: false,
    },
    {
      stepNumber: 5,
      key: 'cancel_external_subscription',
      label: `Cancel ${input.legacyAppName} billing seat(s) to realize monthly SaaS savings`,
      blocking: false,
    },
  ];

  return {
    categoryId: category.id,
    categoryLabel: category.label,
    legacyAppName: input.legacyAppName.trim() || category.legacyExamples[0],
    nativeKeyflowModule: category.nativeKeyflowModule,
    status,
    canDecommission,
    parityBps,
    parityPercent,
    minShadowDays: category.minShadowDays,
    monthlyLowCents: category.monthlyLowCents,
    monthlyHighCents: category.monthlyHighCents,
    effectiveMonthlySavingsCents,
    annualSavingsCents: effectiveMonthlySavingsCents * 12,
    gates,
    decommissionChecklist,
  };
}

export function calculatePortfolioSavings(
  assessments: readonly AppGraduationAssessment[],
): PortfolioSavingsSummary {
  let readyCount = 0;
  let graduatedCount = 0;
  let monthlyLowCents = 0;
  let monthlyHighCents = 0;
  let effectiveMonthlySavingsCents = 0;
  let totalParityBps = 0;

  for (const a of assessments) {
    if (a.status === 'READY_TO_GRADUATE') readyCount += 1;
    if (a.status === 'GRADUATED') graduatedCount += 1;
    monthlyLowCents += a.monthlyLowCents;
    monthlyHighCents += a.monthlyHighCents;
    effectiveMonthlySavingsCents += a.effectiveMonthlySavingsCents;
    totalParityBps += a.parityBps;
  }

  return {
    categoryCount: assessments.length,
    readyCount,
    graduatedCount,
    monthlyLowCents,
    monthlyHighCents,
    effectiveMonthlySavingsCents,
    annualLowCents: monthlyLowCents * 12,
    annualHighCents: monthlyHighCents * 12,
    effectiveAnnualSavingsCents: effectiveMonthlySavingsCents * 12,
    averageParityBps:
      assessments.length > 0 ? Math.floor(totalParityBps / assessments.length) : 0,
  };
}
