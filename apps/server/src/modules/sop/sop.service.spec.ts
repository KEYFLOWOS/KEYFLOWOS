import { describe, it, expect, vi } from 'vitest';
import { SopService } from './sop.service';
import type { PrismaService } from '../../core/prisma/prisma.service';

describe('SopService', () => {
  it('creates an active v1 SOP defaulting department to General and increments version on body update', async () => {
    const now = new Date('2026-12-30T00:00:00.000Z');
    const create = vi.fn().mockResolvedValue({
      id: 'sop_1',
      businessId: 'biz_1',
      title: 'Opening Checklist',
      department: 'General',
      body: 'Step 1',
      status: 'ACTIVE',
      version: 1,
      createdAt: now,
      updatedAt: now,
    });
    const findFirst = vi.fn().mockResolvedValue({ id: 'sop_1' });
    const update = vi.fn().mockResolvedValue({
      id: 'sop_1',
      businessId: 'biz_1',
      title: 'Opening Checklist',
      department: 'General',
      body: 'Step 1 + Step 2',
      status: 'ACTIVE',
      version: 2,
      createdAt: now,
      updatedAt: now,
    });
    const prisma = {
      client: { sopDocument: { create, findFirst, update } },
    } as unknown as PrismaService;

    const svc = new SopService(prisma);
    const created = await svc.create('biz_1', { title: 'Opening Checklist', body: 'Step 1' });
    expect(created.department).toBe('General');
    expect(created.version).toBe(1);

    const updated = await svc.update('biz_1', 'sop_1', { body: 'Step 1 + Step 2' });
    expect(updated.version).toBe(2);
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ version: { increment: 1 } }),
      }),
    );
  });

  it('refuses cross-tenant update/delete when SOP is absent from business scope', async () => {
    const prisma = {
      client: { sopDocument: { findFirst: vi.fn().mockResolvedValue(null), update: vi.fn() } },
    } as unknown as PrismaService;

    const svc = new SopService(prisma);
    await expect(svc.update('biz_b', 'sop_a', { title: 'Hijack' })).rejects.toThrow('Not found');
    await expect(svc.delete('biz_b', 'sop_a')).rejects.toThrow('Not found');
  });
});
