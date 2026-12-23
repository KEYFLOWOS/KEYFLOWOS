/**
 * Wave D2 — Deterministic Pre-Inference Fast-Path Router (`arXiv:2609.35833` L* DFA Routing Before Inference).
 *
 * Resolves unambiguous, high-frequency, read-only business telemetry queries directly from the
 * viewer-projected `KeyContextSnapshot` at **0 LLM tokens** and **< 1ms** latency.
 *
 * Security & Fail-Closed Guarantees:
 *  - Requires an authenticated member (`userId` present) — NEVER intercepts customer-facing
 *    support-desk / memberless turns (`D-203`).
 *  - NEVER intercepts turns with attachments or pending tool confirmations.
 *  - NEVER intercepts multi-clause, analytical, or mutation requests.
 *  - Respects `SEC-P195KG-2` (`KeyContextSnapshot` viewer projection): revenue/overdue invoice
 *    intents ONLY match when `snapshot.revenue` is present (viewers without revenue read sight
 *    receive `snapshot.revenue === undefined`, so the router fails closed and falls through).
 *  - Lives under `core/ai/` per `ARCH-DAG-02` (zero cross-module edges, zero external deps).
 */

export type PreInferenceFastPathIntent =
  | 'CONTACT_COUNT'
  | 'OVERDUE_INVOICES_SUMMARY'
  | 'UPCOMING_BOOKINGS_COUNT'
  | 'ACTIVE_PROJECTS_SUMMARY'
  | 'AUTOMATIONS_SUMMARY';

export interface PreInferenceSnapshotView {
  business?: {
    name?: string | null;
    currency?: string | null;
  };
  contacts?: {
    total?: number;
    recentCount?: number;
    staleLeadCount?: number;
  };
  revenue?: {
    outstandingAmount?: number;
    outstandingCount?: number;
    overdueCount?: number;
    overdueAmount?: number;
    monthlyRevenue?: number;
  };
  bookings?: {
    upcomingCount?: number;
    completedThisMonth?: number;
    cancelledThisMonth?: number;
  };
  projects?: {
    activeCount?: number;
    overdueTaskCount?: number;
    completionRate?: number;
  };
  automations?: {
    activeCount?: number;
    disabledCount?: number;
    totalRuns?: number;
  };
}

export type PreInferenceFastPathMatch =
  | { readonly matched: false }
  | {
      readonly matched: true;
      readonly intent: PreInferenceFastPathIntent;
      readonly reply: string;
      readonly engine: 'E07_PRE_INFERENCE_DFA';
      readonly creditsUsed: 0;
    };

export interface PreInferenceFastPathInput {
  readonly message: string;
  readonly hasAttachments?: boolean;
  readonly hasPendingConfirmation?: boolean;
  readonly userId?: string | null;
  readonly snapshot: PreInferenceSnapshotView | null | undefined;
}

const MAX_FAST_PATH_CHARS = 120;

// Disqualifiers: any mutation, multi-step conjunction, list/detail request, or analytical question
// MUST go to full tool-calling / LLM deliberation.
const DISQUALIFIER_PATTERN =
  /\b(create|add|new|send|remind|email|sms|whatsapp|call|update|edit|change|delete|remove|cancel|book|schedule|draft|approve|reject|export|import|list|names?|who|which|details?|breakdown|why|how\s+can|how\s+do|explain|analyze|analyse|compare|forecast|recommend|suggest|help|fix|chase|follow\s*up)\b/i;

const MULTI_CLAUSE_PATTERN = /[;\n]|\b(and\s+also|and\s+then|then\s+|plus\s+)\b/i;

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function formatMoney(amount: number, currency: string): string {
  return `${currency} ${amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/**
 * Pure deterministic pre-inference DFA matcher.
 * Returns `{ matched: false }` on any ambiguity, mutation, or missing viewer-projected section.
 */
export function matchPreInferenceFastPath(
  input: PreInferenceFastPathInput,
): PreInferenceFastPathMatch {
  if (!input.userId || input.hasAttachments || input.hasPendingConfirmation) {
    return { matched: false };
  }
  const snap = input.snapshot;
  if (!snap) return { matched: false };

  const raw = (input.message ?? '').trim();
  if (raw.length < 6 || raw.length > MAX_FAST_PATH_CHARS) {
    return { matched: false };
  }
  if (DISQUALIFIER_PATTERN.test(raw) || MULTI_CLAUSE_PATTERN.test(raw)) {
    return { matched: false };
  }

  const normalized = raw
    .toLowerCase()
    .replace(/[?!.,]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  const businessName = snap.business?.name?.trim() || 'your workspace';
  const currency = snap.business?.currency?.trim() || 'TTD';

  // 1. Contact count
  if (
    /^(?:how many contacts(?: do (?:i|we) have)?|total contacts|contact count|number of contacts)$/.test(
      normalized,
    )
  ) {
    if (isFiniteNumber(snap.contacts?.total)) {
      const recent = isFiniteNumber(snap.contacts?.recentCount)
        ? ` (${snap.contacts.recentCount} added recently${isFiniteNumber(snap.contacts?.staleLeadCount) && snap.contacts.staleLeadCount > 0 ? `, ${snap.contacts.staleLeadCount} stale leads` : ''})`
        : '';
      return {
        matched: true,
        intent: 'CONTACT_COUNT',
        engine: 'E07_PRE_INFERENCE_DFA',
        creditsUsed: 0,
        reply: `${businessName} currently has **${snap.contacts.total} total contacts**${recent}.`,
      };
    }
    return { matched: false };
  }

  // 2. Overdue / unpaid invoice summary — STRICTLY gated on viewer-projected `snap.revenue` (SEC-P195KG-2)
  if (
    /^(?:how many (?:overdue|unpaid) invoices(?: do (?:i|we) have)?|(?:overdue|unpaid) invoices? count|(?:overdue|unpaid) invoice summary)$/.test(
      normalized,
    )
  ) {
    if (snap.revenue && isFiniteNumber(snap.revenue.overdueCount)) {
      const overdueAmt = isFiniteNumber(snap.revenue.overdueAmount)
        ? ` totaling **${formatMoney(snap.revenue.overdueAmount, currency)}**`
        : '';
      const outstandingClause =
        isFiniteNumber(snap.revenue.outstandingCount) && isFiniteNumber(snap.revenue.outstandingAmount)
          ? ` Overall outstanding: **${snap.revenue.outstandingCount} invoice(s)** (${formatMoney(snap.revenue.outstandingAmount, currency)}).`
          : '';
      return {
        matched: true,
        intent: 'OVERDUE_INVOICES_SUMMARY',
        engine: 'E07_PRE_INFERENCE_DFA',
        creditsUsed: 0,
        reply: `${businessName} has **${snap.revenue.overdueCount} overdue invoice(s)**${overdueAmt}.${outstandingClause}`,
      };
    }
    return { matched: false };
  }

  // 3. Upcoming bookings count
  if (
    /^(?:how many (?:upcoming )?bookings(?: do (?:i|we) have)?|upcoming bookings count|bookings count)$/.test(
      normalized,
    )
  ) {
    if (isFiniteNumber(snap.bookings?.upcomingCount)) {
      const completed = isFiniteNumber(snap.bookings?.completedThisMonth)
        ? ` (${snap.bookings.completedThisMonth} completed this month)`
        : '';
      return {
        matched: true,
        intent: 'UPCOMING_BOOKINGS_COUNT',
        engine: 'E07_PRE_INFERENCE_DFA',
        creditsUsed: 0,
        reply: `${businessName} has **${snap.bookings.upcomingCount} upcoming booking(s)**${completed}.`,
      };
    }
    return { matched: false };
  }

  // 4. Active projects / overdue tasks count
  if (
    /^(?:how many (?:active )?projects(?: do (?:i|we) have)?|active projects count|how many overdue tasks(?: do (?:i|we) have)?)$/.test(
      normalized,
    )
  ) {
    if (isFiniteNumber(snap.projects?.activeCount)) {
      const overdueTasks = isFiniteNumber(snap.projects?.overdueTaskCount)
        ? ` with **${snap.projects.overdueTaskCount} overdue task(s)**`
        : '';
      return {
        matched: true,
        intent: 'ACTIVE_PROJECTS_SUMMARY',
        engine: 'E07_PRE_INFERENCE_DFA',
        creditsUsed: 0,
        reply: `${businessName} has **${snap.projects.activeCount} active project(s)**${overdueTasks}.`,
      };
    }
    return { matched: false };
  }

  // 5. Active automations / playbooks count
  if (
    /^(?:how many (?:active )?automations(?: do (?:i|we) have)?|active automations count)$/.test(
      normalized,
    )
  ) {
    if (isFiniteNumber(snap.automations?.activeCount)) {
      const disabled = isFiniteNumber(snap.automations?.disabledCount)
        ? ` (${snap.automations.disabledCount} disabled)`
        : '';
      return {
        matched: true,
        intent: 'AUTOMATIONS_SUMMARY',
        engine: 'E07_PRE_INFERENCE_DFA',
        creditsUsed: 0,
        reply: `${businessName} has **${snap.automations.activeCount} active automation(s)**${disabled}.`,
      };
    }
    return { matched: false };
  }

  return { matched: false };
}
