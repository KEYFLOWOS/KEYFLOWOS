/**
 * ATLAS-E2 (LC-D63d, packet Claude-RSCH-20261217-E2-r2 spec.engineChanges):
 * calendar intervals, business time zone, one day-count rule, never-serviced
 * subjects and roll-forward in the pure cadence engine
 * (packages/shared/src/capabilities/recall-cadence.ts).
 *
 * AC1  month/year arithmetic with end-of-month clamping; 90 DAY unchanged.
 * AC2  daysUntilDue counts whole local days in the business time zone
 *      (cadenceLocalDaysUntil is the helper the due list is to share).
 * AC3  without options the calculator is exactly what it was.
 * AC16 never-serviced subjects come back as NO_DATE only when asked.
 */
import { describe, it, expect } from 'vitest';
import {
  addCadenceInterval,
  cadenceLocalDaysUntil,
  cadenceStartOfLocalDay,
  computeNextDue,
  evaluateCadenceSchedule,
  isValidCadenceTimeZone,
  rollForward,
  toCadenceLocalDate,
  type CadenceRule,
  type CadenceTargetRecord,
} from '@keyflow/shared';

const POS = 'America/Port_of_Spain'; // UTC-4 all year (no DST)
const NY = 'America/New_York'; // DST from 2027-03-14

const months = (count: number) => ({ intervalDays: 0, intervalUnit: 'MONTH' as const, intervalCount: count });
const years = (count: number) => ({ intervalDays: 0, intervalUnit: 'YEAR' as const, intervalCount: count });

describe('ATLAS-E2 engine: calendar intervals (AC1)', () => {
  it('6 MONTH from 2026-08-31 in America/Port_of_Spain is 2027-02-28 (end-of-month clamp)', () => {
    expect(computeNextDue({ lastCompletedAt: '2026-08-31' }, months(6), POS)?.dueDate).toBe('2027-02-28');
    // The same completion given as an instant during the local day.
    expect(computeNextDue({ lastCompletedAt: '2026-08-31T15:00:00Z' }, months(6), POS)?.dueDate).toBe('2027-02-28');
  });

  it('1 YEAR from 2028-02-29 is 2029-02-28, and 31 Jan + 1 MONTH lands on 28/29 Feb', () => {
    expect(computeNextDue({ lastCompletedAt: '2028-02-29' }, years(1), POS)?.dueDate).toBe('2029-02-28');
    expect(addCadenceInterval({ year: 2027, month: 1, day: 31 }, 'MONTH', 1)).toEqual({ year: 2027, month: 2, day: 28 });
    expect(addCadenceInterval({ year: 2028, month: 1, day: 31 }, 'MONTH', 1)).toEqual({ year: 2028, month: 2, day: 29 });
    expect(addCadenceInterval({ year: 2026, month: 11, day: 30 }, 'MONTH', 3)).toEqual({ year: 2027, month: 2, day: 28 });
    expect(addCadenceInterval({ year: 2026, month: 12, day: 15 }, 'MONTH', -12)).toEqual({ year: 2025, month: 12, day: 15 });
  });

  it('a local completion late in the evening counts from its local date, not its UTC date', () => {
    // 2026-08-31 23:30 in Port of Spain is 2026-09-01T03:30Z.
    expect(computeNextDue({ lastCompletedAt: '2026-09-01T03:30:00Z' }, months(1), POS)?.dueDate).toBe('2026-09-30');
  });

  it('the due instant is the start of the local due day', () => {
    expect(computeNextDue({ lastCompletedAt: '2026-08-31' }, months(6), POS)?.dueAt.toISOString()).toBe(
      '2027-02-28T04:00:00.000Z',
    );
    // DST-free zone vs a DST zone on both sides of the change.
    expect(cadenceStartOfLocalDay({ year: 2027, month: 3, day: 14 }, NY).toISOString()).toBe('2027-03-14T05:00:00.000Z');
    expect(cadenceStartOfLocalDay({ year: 2027, month: 3, day: 15 }, NY).toISOString()).toBe('2027-03-15T04:00:00.000Z');
  });

  it('90 DAY without a time zone is the legacy millisecond arithmetic, unchanged', () => {
    const rule: CadenceRule = { ruleId: 'pm', kind: 'PREVENTIVE_MAINTENANCE', label: 'Quarterly PM', intervalDays: 90, leadNoticeDays: 14 };
    const rec: CadenceTargetRecord = {
      recordId: 'r1', ruleId: 'pm', subjectType: 'equipment', subjectId: 'e1', subjectLabel: 'Unit 1',
      lastCompletedAt: '2026-09-01T10:00:00Z',
    };
    const [item] = evaluateCadenceSchedule([rec], [rule], new Date('2026-11-25T00:00:00Z'));
    expect(item.dueAt).toBe('2026-11-30T10:00:00.000Z');
    expect(item.daysUntilDue).toBe(5);
    expect(item.urgency).toBe('UPCOMING');
    expect(item.dueDate).toBeUndefined();
  });

  it('an explicit due date wins over the interval; neither date and no interval give no due date', () => {
    expect(
      computeNextDue({ lastCompletedAt: '2026-01-01', explicitDueAt: '2027-05-01' }, months(6), POS)?.dueDate,
    ).toBe('2027-05-01');
    expect(computeNextDue({}, months(6), POS)).toBeNull();
    expect(computeNextDue({ lastCompletedAt: '2026-01-01' }, { intervalDays: 0 }, POS)).toBeNull();
  });

  it('refuses an unknown time zone instead of silently using UTC', () => {
    expect(isValidCadenceTimeZone(POS)).toBe(true);
    expect(isValidCadenceTimeZone('Mars/Olympus_Mons')).toBe(false);
    expect(() => computeNextDue({ lastCompletedAt: '2026-01-01' }, months(1), 'Mars/Olympus_Mons')).toThrow(RangeError);
    expect(toCadenceLocalDate('2026-02-30', POS)).toBeNull();
  });
});

describe('ATLAS-E2 engine: one day-count rule (AC2)', () => {
  it('counts whole local days, so a late-evening read still sees tomorrow as 1 day away', () => {
    // 2027-02-27 22:00 in Port of Spain; due 2027-02-28 local.
    const asOf = new Date('2027-02-28T02:00:00Z');
    const dueAt = cadenceStartOfLocalDay({ year: 2027, month: 2, day: 28 }, POS);
    expect(cadenceLocalDaysUntil(dueAt, asOf, POS)).toBe(1);
    // The legacy floor and the due list's round both disagree on this instant pair.
    expect(Math.floor((dueAt.getTime() - asOf.getTime()) / 86_400_000)).toBe(0);
  });

  it('counts calendar days across a DST change (a 47-hour gap is 2 days)', () => {
    const asOf = cadenceStartOfLocalDay({ year: 2027, month: 3, day: 13 }, NY);
    const dueAt = cadenceStartOfLocalDay({ year: 2027, month: 3, day: 15 }, NY);
    expect((dueAt.getTime() - asOf.getTime()) / 3_600_000).toBe(47);
    expect(cadenceLocalDaysUntil(dueAt, asOf, NY)).toBe(2);
  });

  it('evaluate in a time zone reports that same count and the local due date', () => {
    const rule: CadenceRule = { ruleId: 'recall', kind: 'RECALL', label: 'Device check', intervalDays: 0, intervalUnit: 'MONTH', intervalCount: 6, leadNoticeDays: 21 };
    const rec: CadenceTargetRecord = {
      recordId: 'r1', ruleId: 'recall', subjectType: 'contact', subjectId: 'c1', subjectLabel: 'Client A',
      lastCompletedAt: '2026-08-31',
    };
    const asOf = new Date('2027-02-28T02:00:00Z');
    const [item] = evaluateCadenceSchedule([rec], [rule], asOf, { timeZone: POS });
    expect(item.dueDate).toBe('2027-02-28');
    expect(item.daysUntilDue).toBe(cadenceLocalDaysUntil(new Date(item.dueAt), asOf, POS));
    expect(item.daysUntilDue).toBe(1);
    expect(item.urgency).toBe('UPCOMING');
  });
});

describe('ATLAS-E2 engine: urgency and grace boundaries', () => {
  const rule = (grace?: number): CadenceRule => ({
    ruleId: 'r', kind: 'CALIBRATION', label: 'Calibration', intervalDays: 0, intervalUnit: 'YEAR', intervalCount: 1,
    leadNoticeDays: 30, ...(grace === undefined ? {} : { overdueGraceDays: grace }),
  });
  const rec: CadenceTargetRecord = {
    recordId: 'x', ruleId: 'r', subjectType: 'equipment', subjectId: 'e', subjectLabel: 'Scale', lastCompletedAt: '2026-01-10',
  };
  const at = (iso: string) => new Date(iso);

  it('is DUE on the due day, OVERDUE the day after with grace 0 (the default), DUE the day after with grace 1', () => {
    expect(evaluateCadenceSchedule([rec], [rule()], at('2027-01-10T15:00:00Z'), { timeZone: POS })[0].urgency).toBe('DUE');
    expect(evaluateCadenceSchedule([rec], [rule()], at('2027-01-11T15:00:00Z'), { timeZone: POS })[0].urgency).toBe('OVERDUE');
    expect(evaluateCadenceSchedule([rec], [rule(1)], at('2027-01-11T15:00:00Z'), { timeZone: POS })[0].urgency).toBe('DUE');
    expect(evaluateCadenceSchedule([rec], [rule(1)], at('2027-01-12T15:00:00Z'), { timeZone: POS })[0].urgency).toBe('OVERDUE');
  });

  it('is UPCOMING inside the lead window and absent outside it', () => {
    expect(evaluateCadenceSchedule([rec], [rule()], at('2026-12-11T15:00:00Z'), { timeZone: POS })[0].daysUntilDue).toBe(30);
    expect(evaluateCadenceSchedule([rec], [rule()], at('2026-12-10T15:00:00Z'), { timeZone: POS })).toEqual([]);
  });
});

describe('ATLAS-E2 engine: never-serviced subjects (AC16)', () => {
  const rules: CadenceRule[] = [
    { ruleId: 'r', kind: 'RECALL', label: 'Recall', intervalDays: 180, leadNoticeDays: 14 },
  ];
  const records: CadenceTargetRecord[] = [
    { recordId: 'never', ruleId: 'r', subjectType: 'contact', subjectId: 'c1', subjectLabel: 'New client' },
    { recordId: 'due', ruleId: 'r', subjectType: 'contact', subjectId: 'c2', subjectLabel: 'Old client', lastCompletedAt: '2026-06-01T12:00:00Z' },
    { recordId: 'paused', ruleId: 'r', subjectType: 'contact', subjectId: 'c3', subjectLabel: 'Paused', paused: true },
  ];
  const asOf = new Date('2026-12-14T00:00:00Z');

  it('drops them by default, exactly as before', () => {
    expect(evaluateCadenceSchedule(records, rules, asOf).map((i) => i.recordId)).toEqual(['due']);
    expect(evaluateCadenceSchedule(records, rules, asOf, { timeZone: POS }).map((i) => i.recordId)).toEqual(['due']);
  });

  it('lists them last as NO_DATE when includeNeverServiced is set (paused stays skipped)', () => {
    for (const options of [{ includeNeverServiced: true }, { includeNeverServiced: true, timeZone: POS }]) {
      const items = evaluateCadenceSchedule(records, rules, asOf, options);
      expect(items.map((i) => [i.recordId, i.urgency])).toEqual([
        ['due', 'OVERDUE'],
        ['never', 'NO_DATE'],
      ]);
      expect(items[1]).toMatchObject({ dueAt: null, dueDate: null, daysUntilDue: null });
    }
  });
});

describe('ATLAS-E2 engine: roll forward on completion', () => {
  it('LAST_COMPLETED: the next due date counts from the completion', () => {
    const r = rollForward({ lastCompletedAt: '2026-06-01' }, { ...months(6) }, new Date('2026-12-17T15:00:00Z'), POS);
    expect(r.next?.dueDate).toBe('2027-06-17');
    expect(r.explicitDueAt).toBeNull();
  });

  it('EXPLICIT_DATE: a renewal keeps its anniversary when done early', () => {
    const r = rollForward(
      { explicitDueAt: '2027-01-31' },
      { ...years(1), anchor: 'EXPLICIT_DATE' },
      new Date('2027-01-05T15:00:00Z'),
      POS,
    );
    expect(r.next?.dueDate).toBe('2028-01-31');
    expect(r.explicitDueAt?.toISOString()).toBe('2028-01-31T04:00:00.000Z');
  });

  it('EXPLICIT_DATE with an interval but no date held yet counts the next date from the completion (PR 707 review)', () => {
    const r = rollForward({}, { ...years(1), anchor: 'EXPLICIT_DATE' }, new Date('2027-03-10T15:00:00Z'), POS);
    expect(r.next?.dueDate).toBe('2028-03-10');
    expect(r.explicitDueAt?.toISOString()).toBe('2028-03-10T04:00:00.000Z');
  });

  it('EXPLICIT_DATE with no interval (a warranty end date) has nothing further due', () => {
    const r = rollForward({ explicitDueAt: '2027-01-31' }, { intervalDays: 0, anchor: 'EXPLICIT_DATE' }, new Date('2027-01-05T15:00:00Z'), POS);
    expect(r.next).toBeNull();
    expect(r.explicitDueAt).toBeNull();
  });
});
