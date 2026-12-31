import { describe, it, expect, vi } from 'vitest';
import { AutomationService } from './automation.service';
import { AutomationController } from './automation.controller';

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

  it('AUDIT-P0-WAVE-1: public GET /automation/health exposes status only and never leaks cross-tenant recent businessId/contactId', async () => {
    const crm = {
      addTask: vi.fn().mockResolvedValue({ id: 't1' }),
      contactDetail: vi.fn().mockResolvedValue({ contact: { tags: [] } }),
      updateContact: vi.fn().mockResolvedValue({ ok: true }),
      logContactEvent: vi.fn().mockResolvedValue({ ok: true }),
    };
    const service = new AutomationService(crm as never);
    await service.handle({
      type: 'invoice.overdue',
      businessId: 'biz_secret_tenant',
      contactId: 'contact_secret_pii',
      invoiceId: 'inv_secret',
    });
    // Internal service telemetry still records events
    expect(service.health().recent).toHaveLength(1);

    const controller = new AutomationController(
      service,
      {} as never,
      {} as never,
      undefined,
      {} as never,
    );
    const publicHealth = controller.health();
    expect(publicHealth).toEqual({ status: 'ok' });
    expect(JSON.stringify(publicHealth)).not.toContain('biz_secret_tenant');
    expect(JSON.stringify(publicHealth)).not.toContain('contact_secret_pii');
    expect('recent' in publicHealth).toBe(false);
  });
});
