import { describe, it, expect, vi } from 'vitest';
import { AutomationService } from './automation.service';

describe('SEC-SWEEP-1 AutomationService: tenant-scoped rule dispatch & deduplicated tagging', () => {
  it('executes CREATE_TASK and TAG_CONTACT scoped to businessId on invoice.overdue', async () => {
    const crm = {
      addTask: vi.fn().mockResolvedValue({ id: 't1' }),
      contactDetail: vi.fn().mockResolvedValue({ contact: { tags: ['vip'] } }),
      updateContact: vi.fn().mockResolvedValue({ ok: true }),
      logContactEvent: vi.fn().mockResolvedValue({ ok: true }),
    };

    const service = new AutomationService(crm as never);
    await service.handle({
      type: 'invoice.overdue',
      businessId: 'biz_auto_1',
      contactId: 'c_9',
      invoiceId: 'inv_7',
    });

    expect(crm.addTask).toHaveBeenCalledWith(
      expect.objectContaining({
        businessId: 'biz_auto_1',
        contactId: 'c_9',
        title: 'Collect overdue invoice',
        priority: 'HIGH',
        source: 'automation',
      }),
    );
    expect(crm.updateContact).toHaveBeenCalledWith({
      businessId: 'biz_auto_1',
      contactId: 'c_9',
      tags: ['vip', 'overdue'],
    });
    expect(service.health().status).toBe('ok');
    expect(service.health().recent).toHaveLength(1);
  });

  it('logs booking.status.followup event with SYSTEM actorType and tenant scope', async () => {
    const crm = {
      addTask: vi.fn(),
      contactDetail: vi.fn(),
      updateContact: vi.fn(),
      logContactEvent: vi.fn().mockResolvedValue({ ok: true }),
    };
    const service = new AutomationService(crm as never);
    await service.handle({
      type: 'booking.status_changed',
      businessId: 'biz_auto_2',
      contactId: 'c_12',
      bookingId: 'bk_4',
      status: 'CONFIRMED',
    });

    expect(crm.logContactEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        businessId: 'biz_auto_2',
        contactId: 'c_12',
        type: 'booking.status.followup',
        actorType: 'SYSTEM',
      }),
    );
  });
});
