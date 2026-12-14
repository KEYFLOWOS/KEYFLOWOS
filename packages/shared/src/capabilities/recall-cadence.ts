/**
 * CAP-RECALL-AND-MAINTENANCE-CADENCE (LC-D57d / D-388 — Reusable Zero-AI Cadence Engine).
 *
 * Evaluates any dated operational record against configurable cadence rules to
 * generate deterministic upcoming, due, and overdue actions across industries:
 *   - Audiology & non-PHI clinics: 6-month hearing checkups, recall visits, warranty expiry
 *   - Medical equipment distribution: biomedical calibration & PM schedules
 *   - HVAC & field service: quarterly/semi-annual equipment preventive maintenance
 *   - Salons & personal services: 4-8 week client rebooking cadences
 *   - Professional associations: annual membership dues renewals & conference cycles
 */

export type CadenceKind =
  | 'RECALL'
  | 'PREVENTIVE_MAINTENANCE'
  | 'CALIBRATION'
  | 'WARRANTY_EXPIRY'
  | 'MEMBERSHIP_RENEWAL'
  | 'CLIENT_REBOOKING'
  | 'CREDENTIAL_RENEWAL';

export type CadenceUrgency = 'UPCOMING' | 'DUE' | 'OVERDUE';

export interface CadenceRule {
  ruleId: string;
  kind: CadenceKind;
  label: string;
  /** Number of days after `lastCompletedAt` (or 0 when `explicitDueAt` is provided on the record). */
  intervalDays: number;
  /** Days before due date when the item becomes UPCOMING. */
  leadNoticeDays: number;
  /** Days past due date before urgency escalates to OVERDUE (default 1). */
  overdueGraceDays?: number;
}

export interface CadenceTargetRecord {
  recordId: string;
  ruleId: string;
  subjectType: string;
  subjectId: string;
  subjectLabel: string;
  /** ISO date or Date of last completed service/visit/renewal. */
  lastCompletedAt?: string | Date | null;
  /** Optional explicit due date (e.g. warranty end date or license expiry) overriding intervalDays. */
  explicitDueAt?: string | Date | null;
  /** Optional opt-out / paused flag. */
  paused?: boolean;
}

export interface CadenceActionItem {
  recordId: string;
  ruleId: string;
  kind: CadenceKind;
  label: string;
  subjectType: string;
  subjectId: string;
  subjectLabel: string;
  dueAt: string;
  daysUntilDue: number;
  urgency: CadenceUrgency;
}

function parseMs(d?: string | Date | null): number | null {
  if (d === null || d === undefined) return null;
  const ms = d instanceof Date ? d.getTime() : Date.parse(d);
  return Number.isFinite(ms) ? ms : null;
}

const URGENCY_RANK: Record<CadenceUrgency, number> = {
  OVERDUE: 0,
  DUE: 1,
  UPCOMING: 2,
};

/**
 * Evaluate operational records against cadence rules and emit sorted,
 * deterministic action items (OVERDUE -> DUE -> UPCOMING).
 */
export function evaluateCadenceSchedule(
  records: readonly CadenceTargetRecord[],
  rules: readonly CadenceRule[],
  asOf: Date = new Date(),
): CadenceActionItem[] {
  const ruleMap = new Map<string, CadenceRule>();
  for (const r of rules) {
    ruleMap.set(r.ruleId, r);
  }

  const nowMs = asOf.getTime();
  const items: CadenceActionItem[] = [];

  for (const rec of records) {
    if (rec.paused) continue;
    const rule = ruleMap.get(rec.ruleId);
    if (!rule) continue;

    const explicitMs = parseMs(rec.explicitDueAt);
    const lastMs = parseMs(rec.lastCompletedAt);

    let dueMs: number | null = null;
    if (explicitMs !== null) {
      dueMs = explicitMs;
    } else if (lastMs !== null && rule.intervalDays > 0) {
      dueMs = lastMs + rule.intervalDays * 86_400_000;
    }
    if (dueMs === null) continue;

    const daysUntilDue = Math.floor((dueMs - nowMs) / 86_400_000);
    const grace = rule.overdueGraceDays ?? 0;

    let urgency: CadenceUrgency | null = null;
    if (daysUntilDue < -grace) {
      urgency = 'OVERDUE';
    } else if (daysUntilDue <= 0) {
      urgency = 'DUE';
    } else if (daysUntilDue <= rule.leadNoticeDays) {
      urgency = 'UPCOMING';
    }

    if (urgency) {
      items.push({
        recordId: rec.recordId,
        ruleId: rule.ruleId,
        kind: rule.kind,
        label: rule.label,
        subjectType: rec.subjectType,
        subjectId: rec.subjectId,
        subjectLabel: rec.subjectLabel,
        dueAt: new Date(dueMs).toISOString(),
        daysUntilDue,
        urgency,
      });
    }
  }

  items.sort((a, b) => {
    const ur = URGENCY_RANK[a.urgency] - URGENCY_RANK[b.urgency];
    if (ur !== 0) return ur;
    if (a.daysUntilDue !== b.daysUntilDue) return a.daysUntilDue - b.daysUntilDue;
    return a.recordId.localeCompare(b.recordId);
  });

  return items;
}
