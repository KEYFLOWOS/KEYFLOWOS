/**
 * UK-01 — Voice KEY Co-Founder Tool Suite, Transcript Persistence & Realtime Metering Spec.
 *
 * Proves:
 *  1. All 7 voice tools (get_daily_pulse, lookup_contact, check_invoices, check_bookings,
 *     recall_business_memory, draft_action_for_approval, transfer_to_human) enforce strict
 *     tenant scoping (`businessId`) and return concise spoken summaries.
 *  2. Negative controls:
 *     - Missing/blank `businessId` fails CLOSED with `MISSING_TENANT_CONTEXT` (zero DB queries).
 *     - `KEY_DISABLED=1` fails CLOSED with `KEY_DISABLED` (zero DB queries).
 *     - `recall_business_memory` strips `SECRET_BEARING` / `RESTRICTED` rows before returning.
 *     - `draft_action_for_approval` ALWAYS writes `status: 'PENDING'` and `requiresApproval: true`
 *       bound to `businessId` and `sessionId` (never executes unapproved mutations).
 *  3. VoiceTranscriptRecorder persists timestamped turns, summary, and tool call receipts onto
 *     the tenant-owned `VoiceSession` row and writes a single billable `AiUsageLog` row on finalize.
 *  4. `gpt-realtime` is explicitly priced in `TOKEN_COST_PER_1K` and `voice_realtime_session`
 *     is explicitly priced in `AI_CREDIT_COSTS`.
 */
import { describe, it, expect, vi } from 'vitest';
import {
  checkBookings,
  checkInvoices,
  draftActionForApproval,
  getDailyPulse,
  lookupContact,
  recallBusinessMemory,
  transferToHuman,
  type VoiceToolDbClient,
} from '../../../../voice-agent/src/voice-tools';
import { VoiceTranscriptRecorder, type VoicePersistenceDbClient } from '../../../../voice-agent/src/transcript-recorder';
import { priceFor } from '../ai/llm-cost.service';
import { AI_CREDIT_COSTS } from '../subscriptions/plans';

function makeDb() {
  const db: VoiceToolDbClient & VoicePersistenceDbClient = {
    contact: { findMany: vi.fn().mockResolvedValue([]) },
    invoice: { findMany: vi.fn().mockResolvedValue([]), count: vi.fn().mockResolvedValue(0) },
    booking: { findMany: vi.fn().mockResolvedValue([]), count: vi.fn().mockResolvedValue(0) },
    keyActionProposal: {
      count: vi.fn().mockResolvedValue(0),
      create: vi.fn().mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({ id: 'prop_voice_1', ...data })),
    },
    whatsAppContact: { count: vi.fn().mockResolvedValue(0) },
    aiMemory: { findMany: vi.fn().mockResolvedValue([]) },
    supportTicket: { create: vi.fn().mockResolvedValue({ id: 'tkt_1' }) },
    voiceSession: {
      findFirst: vi.fn().mockResolvedValue({ id: 'vs_123' }),
      update: vi.fn().mockResolvedValue({ id: 'vs_123' }),
    },
    aiUsageLog: { create: vi.fn().mockResolvedValue({ id: 'usage_1' }) },
  };
  return db;
}

describe('UK-01: Voice KEY Co-Founder tools & fail-closed controls', () => {
  it('getDailyPulse aggregates live tenant bookings, unpaid/overdue invoices, pending approvals, and WhatsApp threads', async () => {
    const db = makeDb();
    const now = new Date('2026-12-16T14:00:00Z');
    (db.booking.findMany as ReturnType<typeof vi.fn>).mockResolvedValueOnce([
      { id: 'b1', startTime: '2026-12-16T16:00:00Z', status: 'CONFIRMED', service: { name: 'Haircut' }, contact: { firstName: 'Marcus', lastName: 'Ali' } },
    ]);
    (db.invoice.findMany as ReturnType<typeof vi.fn>).mockResolvedValueOnce([
      { id: 'i1', invoiceNumber: 'INV-104', total: 450, currency: 'TTD', status: 'OVERDUE', dueDate: '2026-12-10T00:00:00Z' },
      { id: 'i2', invoiceNumber: 'INV-105', total: 200, currency: 'TTD', status: 'SENT', dueDate: '2026-12-20T00:00:00Z' },
    ]);
    (db.keyActionProposal.count as ReturnType<typeof vi.fn>).mockResolvedValueOnce(3);
    (db.whatsAppContact!.count as ReturnType<typeof vi.fn>).mockResolvedValueOnce(4);

    const res = await getDailyPulse(db, { businessId: 'biz_a', env: {} }, now);
    expect(res.ok).toBe(true);
    expect(res.spokenSummary).toContain('1 booking scheduled today');
    expect(res.spokenSummary).toContain('2 unpaid invoices totaling TTD 650.00 (1 overdue)');
    expect(res.spokenSummary).toContain('3 pending KEY approvals');
    expect(res.spokenSummary).toContain('4 active WhatsApp threads');
    expect((db.booking.findMany as ReturnType<typeof vi.fn>).mock.calls[0][0].where.businessId).toBe('biz_a');
    expect((db.invoice.findMany as ReturnType<typeof vi.fn>).mock.calls[0][0].where.businessId).toBe('biz_a');
  });

  it('lookupContact returns tenant-scoped contact plus recent open invoices and bookings', async () => {
    const db = makeDb();
    (db.contact.findMany as ReturnType<typeof vi.fn>).mockResolvedValueOnce([
      { id: 'c1', firstName: 'Sarah', lastName: 'Singh', email: 'sarah@example.com', phone: '+18685551234', status: 'CLIENT' },
    ]);
    (db.invoice.findMany as ReturnType<typeof vi.fn>).mockResolvedValueOnce([
      { invoiceNumber: 'INV-201', status: 'SENT', total: 300, currency: 'TTD', dueDate: '2026-12-18T00:00:00Z' },
    ]);
    (db.booking.findMany as ReturnType<typeof vi.fn>).mockResolvedValueOnce([
      { startTime: '2026-12-17T10:00:00Z', status: 'CONFIRMED', service: { name: 'Consultation' } },
    ]);

    const res = await lookupContact(db, { businessId: 'biz_a', env: {} }, 'Sarah');
    expect(res.ok).toBe(true);
    expect(res.spokenSummary).toContain('Sarah Singh');
    expect(res.spokenSummary).toContain('TTD 300.00');
    expect((db.contact.findMany as ReturnType<typeof vi.fn>).mock.calls[0][0].where.businessId).toBe('biz_a');
  });

  it('checkInvoices and checkBookings scope strictly to businessId and handle empty states cleanly', async () => {
    const db = makeDb();
    const inv = await checkInvoices(db, { businessId: 'biz_a', env: {} }, { filter: 'overdue' });
    expect(inv.ok).toBe(true);
    expect(inv.spokenSummary).toContain('no overdue invoices');
    expect((db.invoice.findMany as ReturnType<typeof vi.fn>).mock.calls[0][0].where.businessId).toBe('biz_a');

    const bk = await checkBookings(db, { businessId: 'biz_a', env: {} }, { daysAhead: 3 });
    expect(bk.ok).toBe(true);
    expect(bk.spokenSummary).toContain('calendar is clear');
    expect((db.booking.findMany as ReturnType<typeof vi.fn>).mock.calls[0][0].where.businessId).toBe('biz_a');
  });

  it('recallBusinessMemory excludes SECRET_BEARING and RESTRICTED records (fail-closed D-254)', async () => {
    const db = makeDb();
    (db.aiMemory!.findMany as ReturnType<typeof vi.fn>).mockResolvedValueOnce([
      { category: 'ops', key: 'supplier_policy', value: 'Always confirm deposit before baking', dataClass: 'OPERATIONAL' },
      { category: 'auth', key: 'stripe_secret', value: 'sk_live_should_never_leak', dataClass: 'SECRET_BEARING' },
      { category: 'hr', key: 'payroll_pin', value: '9988', dataClass: 'RESTRICTED' },
    ]);

    const res = await recallBusinessMemory(db, { businessId: 'biz_a', env: {} }, '');
    expect(res.ok).toBe(true);
    const memories = (res.data?.memories as Array<{ key: string }>) ?? [];
    expect(memories.map((m) => m.key)).toEqual(['supplier_policy']);
    expect(JSON.stringify(res)).not.toContain('sk_live_should_never_leak');
    expect(JSON.stringify(res)).not.toContain('9988');
  });

  it('draftActionForApproval always queues a PENDING KeyActionProposal requiring approval (never executes money/outbound directly)', async () => {
    const db = makeDb();
    const res = await draftActionForApproval(
      db,
      { businessId: 'biz_a', userId: 'u_owner', sessionId: 'vs_123', env: {} },
      {
        title: 'Send payment reminder to Marcus',
        summary: 'Draft WhatsApp reminder for overdue INV-104 (TTD 450)',
        actionType: 'invoice_reminder',
        toolName: 'finance_create_invoice_reminder_draft',
        riskLevel: 'MEDIUM',
      },
    );

    expect(res.ok).toBe(true);
    expect(res.data?.status).toBe('PENDING');
    expect(res.data?.requiresApproval).toBe(true);
    const createdData = (db.keyActionProposal.create as ReturnType<typeof vi.fn>).mock.calls[0][0].data;
    expect(createdData).toMatchObject({
      businessId: 'biz_a',
      userId: 'u_owner',
      sessionId: 'vs_123',
      sourceType: 'VOICE_CALL',
      status: 'PENDING',
      requiresApproval: true,
      riskLevel: 'MEDIUM',
    });
  });

  it('NEGATIVE CONTROLS: missing businessId and KEY_DISABLED=1 fail closed with zero DB queries', async () => {
    const db = makeDb();
    const missingTenant = await getDailyPulse(db, { businessId: '', env: {} });
    expect(missingTenant.ok).toBe(false);
    expect(missingTenant.errorCode).toBe('MISSING_TENANT_CONTEXT');

    const disabled = await lookupContact(db, { businessId: 'biz_a', env: { KEY_DISABLED: '1' } }, 'Sarah');
    expect(disabled.ok).toBe(false);
    expect(disabled.errorCode).toBe('KEY_DISABLED');

    const handoffBlocked = await transferToHuman(db, { businessId: 'biz_a', env: { KEY_DISABLED: 'true' } }, 'Need owner');
    expect(handoffBlocked.ok).toBe(false);
    expect(handoffBlocked.errorCode).toBe('KEY_DISABLED');

    expect(db.booking.findMany).not.toHaveBeenCalled();
    expect(db.contact.findMany).not.toHaveBeenCalled();
    expect(db.supportTicket.create).not.toHaveBeenCalled();
  });

  it('VoiceTranscriptRecorder persists transcript, summary, toolCalls, and idempotent AiUsageLog metering', async () => {
    const db = makeDb();
    const started = Date.parse('2026-12-16T15:00:00Z');
    const recorder = new VoiceTranscriptRecorder({
      businessId: 'biz_a',
      userId: 'u_owner',
      sessionId: 'vs_123',
      roomName: 'key-voice-abc',
      model: 'gpt-realtime',
      startedAtMs: started,
    });

    recorder.recordTurn('USER', 'How are my unpaid invoices looking today?', new Date('2026-12-16T15:00:10Z'));
    recorder.recordToolCall('check_invoices', true, '2 unpaid invoices totaling TTD 650.00', new Date('2026-12-16T15:00:12Z'));
    recorder.recordTurn('KEY', 'You have 2 unpaid invoices totaling TTD 650.00.', new Date('2026-12-16T15:00:15Z'));

    // Incremental flush does not finalize or double-bill
    const mid = await recorder.persist(db, { finalize: false });
    expect(mid).toEqual({ persistedSessionId: 'vs_123', usageLogged: false });
    expect(db.aiUsageLog!.create).not.toHaveBeenCalled();

    // Final flush marks ENDED and logs metered realtime cost once
    const endedAt = new Date('2026-12-16T15:02:00Z'); // 2 minutes
    const fin = await recorder.persist(db, { finalize: true, endedAt });
    expect(fin).toEqual({ persistedSessionId: 'vs_123', usageLogged: true });
    expect(db.voiceSession.findFirst).toHaveBeenCalledWith({
      where: { id: 'vs_123', businessId: 'biz_a' },
      select: { id: true },
    });
    const updateArg = (db.voiceSession.update as ReturnType<typeof vi.fn>).mock.calls[1][0].data;
    expect(updateArg.status).toBe('ENDED');
    expect(updateArg.transcript).toContain('USER: How are my unpaid invoices looking today?');
    expect(updateArg.transcript).toContain('KEY: You have 2 unpaid invoices totaling TTD 650.00.');
    expect(updateArg.summary).toContain('check_invoices');
    expect(updateArg.toolCalls).toHaveLength(1);

    const usageArg = (db.aiUsageLog!.create as ReturnType<typeof vi.fn>).mock.calls[0][0].data;
    expect(usageArg).toMatchObject({
      businessId: 'biz_a',
      feature: 'voice_realtime_session',
      model: 'gpt-realtime',
      provider: 'openai',
      billable: true,
      creditsUsed: 6,
    });
    expect(usageArg.estimatedCost).toBeGreaterThan(0.1);

    // Second finalize is idempotent on AiUsageLog (never double-bills)
    const fin2 = await recorder.persist(db, { finalize: true, endedAt });
    expect(fin2.usageLogged).toBe(false);
    expect(db.aiUsageLog!.create).toHaveBeenCalledTimes(1);
  });

  it('gpt-realtime and voice_realtime_session are explicitly priced in canonical cost & credit tables', () => {
    const price = priceFor('gpt-realtime');
    expect(price.priced).toBe(true);
    expect(price.input).toBeGreaterThan(0);
    expect(price.output).toBeGreaterThan(0);
    expect(AI_CREDIT_COSTS.voice_realtime_session).toBe(3);
  });

  it('Wave 2A: unmatched roomName never overwrites a prior VoiceSession row, deduplicates rapid turns, and retries billing after transient DB failure', async () => {
    const db = makeDb();
    db.voiceSession.findMany = vi.fn().mockResolvedValue([
      { id: 'vs_older_call', commandItems: [{ roomName: 'key-voice-other-room' }] },
    ]);
    db.voiceSession.updateMany = vi.fn().mockResolvedValue({ count: 1 });

    const orphanRecorder = new VoiceTranscriptRecorder({
      businessId: 'biz_a',
      sessionId: null,
      roomName: 'key-voice-unmatched',
      model: 'gpt-realtime',
    });
    const t0 = new Date('2026-12-17T10:00:00Z');
    orphanRecorder.recordTurn('USER', 'Hello KEY', t0);
    orphanRecorder.recordTurn('USER', 'Hello KEY', new Date(t0.getTime() + 500));
    expect(orphanRecorder.getTurns()).toHaveLength(1);

    const orphanRes = await orphanRecorder.persist(db, { finalize: false });
    expect(orphanRes.persistedSessionId).toBeNull();
    expect(db.voiceSession.update).not.toHaveBeenCalled();
    expect(db.voiceSession.updateMany).not.toHaveBeenCalled();

    // Transient aiUsageLog error must NOT permanently drop billing metering
    const billingDb = makeDb();
    billingDb.voiceSession.updateMany = vi.fn().mockResolvedValue({ count: 1 });
    (billingDb.aiUsageLog!.create as ReturnType<typeof vi.fn>)
      .mockRejectedValueOnce(new Error('transient connection reset'))
      .mockResolvedValueOnce({ id: 'usage_retry_ok' });

    const billingRecorder = new VoiceTranscriptRecorder({
      businessId: 'biz_a',
      sessionId: 'vs_123',
      model: 'gpt-realtime',
    });
    await expect(billingRecorder.persist(billingDb, { finalize: true })).rejects.toThrow('transient connection reset');
    const retry = await billingRecorder.persist(billingDb, { finalize: true });
    expect(retry.usageLogged).toBe(true);
    expect(billingDb.voiceSession.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'vs_123', businessId: 'biz_a' } }),
    );
  });

  it('Wave 2A: recallBusinessMemory excludes RESTRICTED/SECRET_BEARING at the Prisma query layer', async () => {
    const db = makeDb();
    await recallBusinessMemory(db, { businessId: 'biz_a', env: {} }, 'deposit');
    const whereArg = (db.aiMemory!.findMany as ReturnType<typeof vi.fn>).mock.calls[0][0].where;
    expect(whereArg.businessId).toBe('biz_a');
    expect(whereArg.dataClass?.notIn).toEqual(expect.arrayContaining(['SECRET_BEARING', 'RESTRICTED']));
  });
});
