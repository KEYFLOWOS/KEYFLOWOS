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

/**
 * Urgency of a queue item. `NO_DATE` marks a never-serviced subject (no last
 * completion and no explicit due date); it is returned only when
 * `includeNeverServiced` is set, so existing callers never see it.
 */
export type CadenceQueueUrgency = CadenceUrgency | 'NO_DATE';

/** Interval unit. MONTH and YEAR are calendar months/years with end-of-month clamping. */
export type CadenceIntervalUnit = 'DAY' | 'MONTH' | 'YEAR';

/** What a rule counts from: the last completion, or an explicit due date on the subject. */
export type CadenceAnchor = 'LAST_COMPLETED' | 'EXPLICIT_DATE';

export const CADENCE_KINDS: readonly CadenceKind[] = [
  'RECALL',
  'PREVENTIVE_MAINTENANCE',
  'CALIBRATION',
  'WARRANTY_EXPIRY',
  'MEMBERSHIP_RENEWAL',
  'CLIENT_REBOOKING',
  'CREDENTIAL_RENEWAL',
];

export const CADENCE_INTERVAL_UNITS: readonly CadenceIntervalUnit[] = ['DAY', 'MONTH', 'YEAR'];

export interface CadenceRule {
  ruleId: string;
  kind: CadenceKind;
  label: string;
  /**
   * Legacy interval in days after `lastCompletedAt` (0 when the subject carries an
   * `explicitDueAt`). Ignored when `intervalCount` is set.
   */
  intervalDays: number;
  /** Interval unit (default 'DAY', which keeps the legacy day arithmetic). */
  intervalUnit?: CadenceIntervalUnit;
  /** Interval length in `intervalUnit`s; defaults to `intervalDays`. */
  intervalCount?: number;
  /** Days before due date when the item becomes UPCOMING. */
  leadNoticeDays: number;
  /** Days past due date before urgency escalates to OVERDUE (default 0: overdue the day after the due date). */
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
  /** Local calendar due date (YYYY-MM-DD); set when the schedule is evaluated in calendar mode. */
  dueDate?: string;
}

/** A never-serviced subject (returned only with `includeNeverServiced`). */
export interface CadenceNoDateItem {
  recordId: string;
  ruleId: string;
  kind: CadenceKind;
  label: string;
  subjectType: string;
  subjectId: string;
  subjectLabel: string;
  dueAt: null;
  dueDate: null;
  daysUntilDue: null;
  urgency: 'NO_DATE';
}

export type CadenceQueueItem = CadenceActionItem | CadenceNoDateItem;

export interface CadenceEvaluateOptions {
  /**
   * IANA time zone of the business (Business.timezone). When set, every date is a
   * local calendar date in that zone and daysUntilDue counts whole local days.
   * When unset, DAY rules keep the legacy UTC-millisecond arithmetic and MONTH/YEAR
   * rules use calendar dates in UTC.
   */
  timeZone?: string;
  /** Return never-serviced subjects as `NO_DATE` items instead of dropping them (default false). */
  includeNeverServiced?: boolean;
}

/** A local calendar date. */
export interface CadenceLocalDate {
  year: number;
  /** 1-12 */
  month: number;
  /** 1-31 */
  day: number;
}

const DAY_MS = 86_400_000;
const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function zoneFormatter(timeZone: string): Intl.DateTimeFormat {
  let f = formatterCache.get(timeZone);
  if (!f) {
    // Throws RangeError for an unknown zone: a wrong zone must not silently become UTC.
    f = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    formatterCache.set(timeZone, f);
  }
  return f;
}

function zoneParts(ms: number, timeZone: string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const part of zoneFormatter(timeZone).formatToParts(new Date(ms))) {
    if (part.type !== 'literal') out[part.type] = Number(part.value);
  }
  return out;
}

/** True when `timeZone` is an IANA zone the platform Intl API knows. */
export function isValidCadenceTimeZone(timeZone: string): boolean {
  try {
    zoneFormatter(timeZone);
    return true;
  } catch {
    return false;
  }
}

/** The local calendar date of an instant in `timeZone`. */
export function cadenceLocalDateOf(instant: Date, timeZone: string): CadenceLocalDate {
  const p = zoneParts(instant.getTime(), timeZone);
  return { year: p.year, month: p.month, day: p.day };
}

/** YYYY-MM-DD */
export function formatCadenceLocalDate(d: CadenceLocalDate): string {
  return `${String(d.year).padStart(4, '0')}-${String(d.month).padStart(2, '0')}-${String(d.day).padStart(2, '0')}`;
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function serial(d: CadenceLocalDate): number {
  return Date.UTC(d.year, d.month - 1, d.day) / DAY_MS;
}

/**
 * Add a calendar interval to a local date. MONTH and YEAR clamp to the last day of
 * the target month (31 Jan + 1 MONTH = 28/29 Feb; 29 Feb + 1 YEAR = 28 Feb).
 */
export function addCadenceInterval(
  date: CadenceLocalDate,
  unit: CadenceIntervalUnit,
  count: number,
): CadenceLocalDate {
  if (unit === 'DAY') {
    const d = new Date(Date.UTC(date.year, date.month - 1, date.day + count));
    return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
  }
  const months = unit === 'YEAR' ? count * 12 : count;
  const index = date.year * 12 + (date.month - 1) + months;
  const year = Math.floor(index / 12);
  const month = index - year * 12 + 1;
  return { year, month, day: Math.min(date.day, daysInMonth(year, month)) };
}

/** Whole calendar days from local date `from` to local date `to` (negative when `to` is earlier). */
export function cadenceDaysBetween(from: CadenceLocalDate, to: CadenceLocalDate): number {
  return serial(to) - serial(from);
}

/**
 * The instant at which local date `d` begins in `timeZone` (local midnight; on a
 * day whose midnight is skipped by a DST change, the first instant of that day).
 */
export function cadenceStartOfLocalDay(d: CadenceLocalDate, timeZone: string): Date {
  const wall = Date.UTC(d.year, d.month - 1, d.day);
  let guess = wall;
  for (let i = 0; i < 3; i++) {
    const p = zoneParts(guess, timeZone);
    const asWall = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    const next = wall - (asWall - Math.floor(guess / 1000) * 1000);
    if (next === guess) break;
    guess = next;
  }
  // A skipped midnight lands the guess on the previous local day; step forward to this day.
  const landed = cadenceLocalDateOf(new Date(guess), timeZone);
  if (cadenceDaysBetween(landed, d) > 0) {
    guess += 3_600_000;
  }
  return new Date(guess);
}

/**
 * The one day-count rule shared by the cadence queue and the obligation due list:
 * whole local days in `timeZone` from the local date of `asOf` to the local date
 * of `dueAt` (0 on the due day, negative once it has passed). No floor/round
 * ambiguity: both ends are calendar dates.
 */
export function cadenceLocalDaysUntil(dueAt: Date, asOf: Date, timeZone: string): number {
  return cadenceDaysBetween(cadenceLocalDateOf(asOf, timeZone), cadenceLocalDateOf(dueAt, timeZone));
}

/**
 * Parse a stored date as a local calendar date in `timeZone`. A date-only string
 * (YYYY-MM-DD) is already a local date and is taken as written; any other value is
 * an instant and is converted to its local date.
 */
export function toCadenceLocalDate(
  value: string | Date | null | undefined,
  timeZone: string,
): CadenceLocalDate | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string') {
    const m = DATE_ONLY.exec(value);
    if (m) {
      const d = { year: Number(m[1]), month: Number(m[2]), day: Number(m[3]) };
      if (d.month < 1 || d.month > 12 || d.day < 1 || d.day > daysInMonth(d.year, d.month)) return null;
      return d;
    }
  }
  const ms = parseMs(value);
  return ms === null ? null : cadenceLocalDateOf(new Date(ms), timeZone);
}

/** The interval a rule counts in, with the legacy `intervalDays` as the DAY default. */
export function cadenceRuleInterval(rule: Pick<CadenceRule, 'intervalDays' | 'intervalUnit' | 'intervalCount'>): {
  unit: CadenceIntervalUnit;
  count: number;
} {
  const unit = rule.intervalUnit ?? 'DAY';
  const raw = rule.intervalCount ?? rule.intervalDays;
  const count = Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 0;
  return { unit, count };
}

/** The dates a subject is scheduled from. */
export interface CadenceScheduleInput {
  lastCompletedAt?: string | Date | null;
  explicitDueAt?: string | Date | null;
}

export interface CadenceNextDue {
  /** Local due date, YYYY-MM-DD. */
  dueDate: string;
  /** Start of the local due day in the business time zone. */
  dueAt: Date;
}

/**
 * Next due date of a subject under a rule, in `timeZone`: the explicit due date
 * when the subject carries one, else the last completion plus the rule's
 * interval; null when the subject has neither (never serviced) or the rule has
 * no interval to count.
 */
export function computeNextDue(
  subject: CadenceScheduleInput,
  rule: Pick<CadenceRule, 'intervalDays' | 'intervalUnit' | 'intervalCount'>,
  timeZone: string,
): CadenceNextDue | null {
  const explicit = toCadenceLocalDate(subject.explicitDueAt, timeZone);
  let due: CadenceLocalDate | null = null;
  if (explicit) {
    due = explicit;
  } else {
    const last = toCadenceLocalDate(subject.lastCompletedAt, timeZone);
    const { unit, count } = cadenceRuleInterval(rule);
    if (last && count > 0) due = addCadenceInterval(last, unit, count);
  }
  if (!due) return null;
  return { dueDate: formatCadenceLocalDate(due), dueAt: cadenceStartOfLocalDay(due, timeZone) };
}

export interface CadenceRollForward {
  lastCompletedAt: Date;
  /** The explicit due date the subject carries after this completion (null: counted from the completion). */
  explicitDueAt: Date | null;
  /** The next due date, or null when the rule has nothing further to count (e.g. a one-off warranty date). */
  next: CadenceNextDue | null;
}

/**
 * Record a completion and move the schedule forward.
 *  - LAST_COMPLETED anchor (default): the next due date counts from the completion.
 *  - EXPLICIT_DATE anchor (renewals, licences): the explicit due date moves forward
 *    by the interval from the date it held (so a renewal done early keeps its
 *    anniversary), or from the completion when it held none; with no interval
 *    (a one-off date such as a warranty end) there is nothing further due.
 */
export function rollForward(
  subject: CadenceScheduleInput,
  rule: Pick<CadenceRule, 'intervalDays' | 'intervalUnit' | 'intervalCount'> & { anchor?: CadenceAnchor },
  completedAt: Date,
  timeZone: string,
): CadenceRollForward {
  const { unit, count } = cadenceRuleInterval(rule);
  const anchor: CadenceAnchor = rule.anchor ?? 'LAST_COMPLETED';
  if (anchor === 'EXPLICIT_DATE') {
    if (count <= 0) {
      return { lastCompletedAt: completedAt, explicitDueAt: null, next: null };
    }
    // With no date held yet (a subject enrolled without one), the first
    // anniversary counts from this completion, and is then held as the date.
    const held =
      toCadenceLocalDate(subject.explicitDueAt, timeZone) ?? cadenceLocalDateOf(completedAt, timeZone);
    const nextDate = addCadenceInterval(held, unit, count);
    const explicitDueAt = cadenceStartOfLocalDay(nextDate, timeZone);
    return {
      lastCompletedAt: completedAt,
      explicitDueAt,
      next: { dueDate: formatCadenceLocalDate(nextDate), dueAt: explicitDueAt },
    };
  }
  return {
    lastCompletedAt: completedAt,
    explicitDueAt: null,
    next: computeNextDue({ lastCompletedAt: completedAt }, rule, timeZone),
  };
}

function parseMs(d?: string | Date | null): number | null {
  if (d === null || d === undefined) return null;
  const ms = d instanceof Date ? d.getTime() : Date.parse(d);
  return Number.isFinite(ms) ? ms : null;
}

const URGENCY_RANK: Record<CadenceQueueUrgency, number> = {
  OVERDUE: 0,
  DUE: 1,
  UPCOMING: 2,
  NO_DATE: 3,
};

function urgencyFor(daysUntilDue: number, rule: CadenceRule): CadenceUrgency | null {
  const grace = rule.overdueGraceDays ?? 0;
  if (daysUntilDue < -grace) return 'OVERDUE';
  if (daysUntilDue <= 0) return 'DUE';
  if (daysUntilDue <= rule.leadNoticeDays) return 'UPCOMING';
  return null;
}

/**
 * Evaluate operational records against cadence rules and emit sorted,
 * deterministic action items (OVERDUE -> DUE -> UPCOMING -> NO_DATE).
 *
 * Without options this is the original calculator, unchanged: DAY intervals in
 * UTC milliseconds and never-serviced records dropped. With `timeZone`, dates
 * are local calendar dates in that zone (see CadenceEvaluateOptions).
 */
export function evaluateCadenceSchedule(
  records: readonly CadenceTargetRecord[],
  rules: readonly CadenceRule[],
  asOf?: Date,
  options?: CadenceEvaluateOptions & { includeNeverServiced?: false },
): CadenceActionItem[];
export function evaluateCadenceSchedule(
  records: readonly CadenceTargetRecord[],
  rules: readonly CadenceRule[],
  asOf: Date | undefined,
  options: CadenceEvaluateOptions,
): CadenceQueueItem[];
export function evaluateCadenceSchedule(
  records: readonly CadenceTargetRecord[],
  rules: readonly CadenceRule[],
  asOf: Date = new Date(),
  options: CadenceEvaluateOptions = {},
): CadenceQueueItem[] {
  const ruleMap = new Map<string, CadenceRule>();
  for (const r of rules) {
    ruleMap.set(r.ruleId, r);
  }

  const nowMs = asOf.getTime();
  const items: CadenceQueueItem[] = [];

  for (const rec of records) {
    if (rec.paused) continue;
    const rule = ruleMap.get(rec.ruleId);
    if (!rule) continue;

    const base = {
      recordId: rec.recordId,
      ruleId: rule.ruleId,
      kind: rule.kind,
      label: rule.label,
      subjectType: rec.subjectType,
      subjectId: rec.subjectId,
      subjectLabel: rec.subjectLabel,
    };
    const { unit } = cadenceRuleInterval(rule);
    const calendarZone = options.timeZone ?? (unit === 'DAY' ? null : 'UTC');

    if (calendarZone) {
      const next = computeNextDue(rec, rule, calendarZone);
      if (!next) {
        const hasDate =
          toCadenceLocalDate(rec.explicitDueAt, calendarZone) !== null ||
          toCadenceLocalDate(rec.lastCompletedAt, calendarZone) !== null;
        if (options.includeNeverServiced && !hasDate) {
          items.push({ ...base, dueAt: null, dueDate: null, daysUntilDue: null, urgency: 'NO_DATE' });
        }
        continue;
      }
      const daysUntilDue = cadenceLocalDaysUntil(next.dueAt, asOf, calendarZone);
      const urgency = urgencyFor(daysUntilDue, rule);
      if (urgency) {
        items.push({ ...base, dueAt: next.dueAt.toISOString(), dueDate: next.dueDate, daysUntilDue, urgency });
      }
      continue;
    }

    // Legacy arithmetic (no time zone, DAY interval): kept exactly as it was.
    const explicitMs = parseMs(rec.explicitDueAt);
    const lastMs = parseMs(rec.lastCompletedAt);

    let dueMs: number | null = null;
    if (explicitMs !== null) {
      dueMs = explicitMs;
    } else {
      const legacyDays = rule.intervalCount ?? rule.intervalDays;
      if (lastMs !== null && legacyDays > 0) dueMs = lastMs + legacyDays * DAY_MS;
    }
    if (dueMs === null) {
      if (options.includeNeverServiced && explicitMs === null && lastMs === null) {
        items.push({ ...base, dueAt: null, dueDate: null, daysUntilDue: null, urgency: 'NO_DATE' });
      }
      continue;
    }

    const daysUntilDue = Math.floor((dueMs - nowMs) / DAY_MS);
    const urgency = urgencyFor(daysUntilDue, rule);
    if (urgency) {
      items.push({ ...base, dueAt: new Date(dueMs).toISOString(), daysUntilDue, urgency });
    }
  }

  items.sort((a, b) => {
    const ur = URGENCY_RANK[a.urgency] - URGENCY_RANK[b.urgency];
    if (ur !== 0) return ur;
    const ad = a.daysUntilDue ?? 0;
    const bd = b.daysUntilDue ?? 0;
    if (ad !== bd) return ad - bd;
    return a.recordId.localeCompare(b.recordId);
  });

  return items;
}
