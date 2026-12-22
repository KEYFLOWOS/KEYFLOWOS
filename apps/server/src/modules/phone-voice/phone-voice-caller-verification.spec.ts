import { describe, expect, it, vi } from 'vitest';
import { PhoneVoiceService, RECEPTIONIST_TOOLS, verifyVoiceBookingCaller } from './phone-voice.service';

type ExecuteToolFn = (
  businessId: string,
  name: string,
  args: Record<string, unknown>,
  ctx: Record<string, unknown>,
) => Promise<unknown>;

function makeService() {
  const executeToolByName = vi.fn(async () => ({ ok: true }));
  const svc = Object.assign(Object.create(PhoneVoiceService.prototype), {
    flow: { executeToolByName },
    logger: { warn: vi.fn(), debug: vi.fn(), log: vi.fn(), error: vi.fn() },
  }) as PhoneVoiceService;
  const executeVoiceTool = (svc as unknown as { executeVoiceTool: ExecuteToolFn }).executeVoiceTool.bind(svc);
  return { svc, executeToolByName, executeVoiceTool };
}

describe('FU-ATLAS-VOICE-BOOKING-UNVERIFIED — two-identifier caller verification for phone bookings', () => {
  it('RECEPTIONIST_TOOLS requires contactName, contactPhone, start, and callerVerified on bookings_create_booking', () => {
    const bookingTool = RECEPTIONIST_TOOLS.find((t) => t.name === 'bookings_create_booking');
    expect(bookingTool).toBeDefined();
    const required = (bookingTool?.parameters as { required?: string[] })?.required ?? [];
    expect(required).toEqual(expect.arrayContaining(['contactName', 'contactPhone', 'start', 'callerVerified']));
  });

  it('REFUSES booking when only contactName is supplied (missing second identifier)', async () => {
    const { executeVoiceTool, executeToolByName } = makeService();
    const res = (await executeVoiceTool(
      'biz_1',
      'bookings_create_booking',
      { contactName: 'Ada Lovelace', start: '2026-12-20T14:00:00Z', callerVerified: true },
      { callSid: 'CA_u2_1' },
    )) as { error?: string };

    expect(executeToolByName).not.toHaveBeenCalled();
    expect(res.error).toMatch(/verify|two identifiers|phone|email/i);
  });

  it('REFUSES booking when callerVerified is missing or false', async () => {
    const { executeVoiceTool, executeToolByName } = makeService();
    const res = (await executeVoiceTool(
      'biz_1',
      'bookings_create_booking',
      {
        contactName: 'Ada Lovelace',
        contactPhone: '+18685550199',
        start: '2026-12-20T14:00:00Z',
        callerVerified: false,
      },
      { callSid: 'CA_u2_2' },
    )) as { error?: string };

    expect(executeToolByName).not.toHaveBeenCalled();
    expect(res.error).toMatch(/verify|confirmed|nothing was done/i);
  });

  it('REFUSES booking when contactPhone is malformed (fewer than 7 digits)', async () => {
    const { executeVoiceTool, executeToolByName } = makeService();
    const res = (await executeVoiceTool(
      'biz_1',
      'bookings_create_booking',
      {
        contactName: 'Ada Lovelace',
        contactPhone: '1234',
        start: '2026-12-20T14:00:00Z',
        callerVerified: true,
      },
      { callSid: 'CA_u2_3' },
    )) as { error?: string };

    expect(executeToolByName).not.toHaveBeenCalled();
    expect(res.error).toMatch(/phone|email|verify/i);
  });

  it('REFUSES booking when supplied contactPhone does not match Twilio stream callerNumber', async () => {
    const { executeVoiceTool, executeToolByName } = makeService();
    const res = (await executeVoiceTool(
      'biz_1',
      'bookings_create_booking',
      {
        contactName: 'Ada Lovelace',
        contactPhone: '+1-868-555-9999',
        start: '2026-12-20T14:00:00Z',
        callerVerified: true,
      },
      { callSid: 'CA_u2_4', callerNumber: '+18685550100' },
    )) as { error?: string };

    expect(executeToolByName).not.toHaveBeenCalled();
    expect(res.error).toMatch(/caller|match|verify/i);
  });

  it('ADMITS booking when two identifiers are verified (name + matching phone) and forwards contactPhone', async () => {
    const { executeVoiceTool, executeToolByName } = makeService();
    await executeVoiceTool(
      'biz_1',
      'bookings_create_booking',
      {
        contactName: 'Ada Lovelace',
        contactPhone: '(868) 555-0100',
        start: '2026-12-20T14:00:00Z',
        callerVerified: true,
      },
      { callSid: 'CA_u2_5', callerNumber: '+18685550100' },
    );

    expect(executeToolByName).toHaveBeenCalledTimes(1);
    const [, name, mapped] = executeToolByName.mock.calls[0] as unknown as [
      string,
      string,
      Record<string, unknown>,
    ];
    expect(name).toBe('bookings_create_booking');
    expect(mapped.contactName).toBe('Ada Lovelace');
    expect(mapped.contactPhone).toBe('(868) 555-0100');
    expect(mapped.startTime).toBe('2026-12-20T14:00:00Z');
  });

  it('ADMITS booking when two identifiers are verified (name + valid email) and forwards contactEmail', async () => {
    const check = verifyVoiceBookingCaller(
      {
        contactName: 'Grace Hopper',
        contactEmail: 'grace@example.com',
        callerVerified: true,
      },
      {},
    );
    expect(check.ok).toBe(true);

    const { executeVoiceTool, executeToolByName } = makeService();
    await executeVoiceTool(
      'biz_1',
      'bookings_create_booking',
      {
        contactName: 'Grace Hopper',
        contactEmail: 'grace@example.com',
        start: '2026-12-20T15:00:00Z',
        callerVerified: true,
      },
      { callSid: 'CA_u2_6' },
    );

    expect(executeToolByName).toHaveBeenCalledTimes(1);
    const [, , mapped] = executeToolByName.mock.calls[0] as unknown as [
      string,
      string,
      Record<string, unknown>,
    ];
    expect(mapped.contactName).toBe('Grace Hopper');
    expect(mapped.contactEmail).toBe('grace@example.com');
  });
});
