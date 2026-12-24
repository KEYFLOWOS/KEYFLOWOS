import { afterEach, describe, expect, it, vi } from 'vitest';
import { CALENDAR_EVENT_MODULES, CALENDAR_EVENT_TYPES } from '@keyflow/shared';
import {
  CalendarController,
  normalizeKeyEventModule,
  normalizeKeyEventPriority,
  normalizeKeyEventType,
} from './calendar.controller';
import { CalendarQueryService } from './calendar-query.service';

type ControllerDeps = ConstructorParameters<typeof CalendarController>;
type QueryDeps = ConstructorParameters<typeof CalendarQueryService>;

describe('CalendarController KEY calendar event normalization (Bug #10 regression)', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('maps legacy/LLM alias event types to valid canonical CalendarEventType values', () => {
    expect(normalizeKeyEventType('MEETING')).toBe('BOOKING');
    expect(normalizeKeyEventType('meeting')).toBe('BOOKING');
    expect(normalizeKeyEventType('TASK')).toBe('CONTACT_TASK');
    expect(normalizeKeyEventType('MILESTONE')).toBe('PROJECT_TASK');
    expect(normalizeKeyEventType('DEADLINE')).toBe('PROJECT_TASK');
    expect(normalizeKeyEventType('REMINDER')).toBe('FOLLOW_UP');
    expect(normalizeKeyEventType('CAMPAIGN_SEND')).toBe('EMAIL_CAMPAIGN');
    expect(normalizeKeyEventType('UNKNOWN_FOO')).toBe('FOLLOW_UP');
    expect(normalizeKeyEventType(undefined)).toBe('FOLLOW_UP');

    for (const canonical of CALENDAR_EVENT_TYPES) {
      expect(normalizeKeyEventType(canonical)).toBe(canonical);
    }
  });

  it('normalizes legacy MANUAL module to undefined (letting defaultModuleForType resolve) and preserves canonical modules', () => {
    expect(normalizeKeyEventModule('MANUAL')).toBeUndefined();
    expect(normalizeKeyEventModule('manual')).toBeUndefined();
    expect(normalizeKeyEventModule('UNKNOWN')).toBeUndefined();
    expect(normalizeKeyEventModule('FINANCE')).toBe('REVENUE');
    for (const canonical of CALENDAR_EVENT_MODULES) {
      expect(normalizeKeyEventModule(canonical)).toBe(canonical);
    }
  });

  it('normalizes priorities to valid CalendarEvent priorities', () => {
    expect(normalizeKeyEventPriority('HIGH')).toBe('HIGH');
    expect(normalizeKeyEventPriority('urgent')).toBe('URGENT');
    expect(normalizeKeyEventPriority('MEDIUM')).toBe('NORMAL');
    expect(normalizeKeyEventPriority(undefined)).toBe('NORMAL');
  });

  it('keyBuildCalendar succeeds end-to-end through real CalendarQueryService.createManualEvent when given MEETING/MANUAL or omitted type/module', async () => {
    const upsertFromSource = vi.fn(async (input: Record<string, unknown>) => ({
      id: 'cal_ev_1',
      ...input,
    }));
    const query = new CalendarQueryService(
      {} as unknown as QueryDeps[0],
      {} as unknown as QueryDeps[1],
      { upsertFromSource } as unknown as QueryDeps[2],
    );
    const ctrl = new CalendarController(
      query,
      {} as unknown as ControllerDeps[1],
      {} as unknown as ControllerDeps[2],
      {} as unknown as ControllerDeps[3],
      { trackAndComplete: vi.fn() } as unknown as ControllerDeps[4],
      {} as unknown as ControllerDeps[5],
      {} as unknown as ControllerDeps[6],
    );

    const res1 = await ctrl.keyBuildCalendar(
      'biz_1',
      { user: { id: 'u_1' } },
      {
        proposedEvent: {
          title: 'Client strategy meeting',
          type: 'MEETING',
          module: 'MANUAL',
          startAt: '2026-12-26T14:00:00Z',
          endAt: '2026-12-26T15:00:00Z',
        },
      },
    );

    expect(res1.success).toBe(true);
    expect(res1.eventId).toBe('cal_ev_1');
    expect(upsertFromSource).toHaveBeenCalledWith(
      expect.objectContaining({
        businessId: 'biz_1',
        title: 'Client strategy meeting',
        type: 'BOOKING',
        module: 'BOOKINGS',
        priority: 'NORMAL',
      }),
    );

    const res2 = await ctrl.keyBuildCalendar(
      'biz_1',
      { user: { id: 'u_1' } },
      {
        proposedEvent: {
          title: 'Follow up with vendor',
          startAt: '2026-12-27T10:00:00Z',
        },
      },
    );

    expect(res2.success).toBe(true);
    expect(upsertFromSource).toHaveBeenLastCalledWith(
      expect.objectContaining({
        type: 'FOLLOW_UP',
        module: 'CRM',
      }),
    );
  });

  it('keyInterpretCalendar normalizes LLM output containing legacy MEETING/MANUAL values', async () => {
    const trackAndComplete = vi.fn(async () => ({
      content: JSON.stringify({
        interpretation: 'Schedule a client call',
        actionType: 'CREATE_EVENT',
        recommendation: 'Book 1 hour',
        confidence: 0.95,
        proposedEvent: {
          title: 'Client check-in',
          type: 'MEETING',
          module: 'MANUAL',
          priority: 'MEDIUM',
          startAt: '2026-12-26T14:00:00Z',
        },
        alternatives: [],
      }),
    }));
    const ctrl = new CalendarController(
      {} as unknown as ControllerDeps[0],
      {} as unknown as ControllerDeps[1],
      {} as unknown as ControllerDeps[2],
      {} as unknown as ControllerDeps[3],
      { trackAndComplete } as unknown as ControllerDeps[4],
      {} as unknown as ControllerDeps[5],
      {} as unknown as ControllerDeps[6],
    );

    const out = await ctrl.keyInterpretCalendar('biz_1', { user: { id: 'u_1' } }, { intent: 'meet client tomorrow at 2pm' });
    expect(out.success).toBe(true);
    expect(out.proposedEvent).toMatchObject({
      title: 'Client check-in',
      type: 'BOOKING',
      priority: 'NORMAL',
    });
    expect(out.proposedEvent?.module).toBeUndefined();
  });
});
