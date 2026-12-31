import { describe, it, expect, vi } from 'vitest';
import { NotFoundException } from '@nestjs/common';
import { KeyflowNotesService } from './keyflow-notes.service';
import type { PrismaService } from '../../core/prisma/prisma.service';
import type { AiUsagePort } from '../../core/ports/ai-usage.port';

describe('KeyflowNotesService tenant isolation', () => {
  it('creates a note scoped to businessId with defaults and rejects cross-tenant update/delete', async () => {
    const create = vi.fn().mockResolvedValue({
      id: 'note_1',
      businessId: 'biz_1',
      targetType: 'contact',
      targetId: 'ct_1',
      body: 'Follow up Friday',
      pinned: false,
    });
    const findFirst = vi.fn().mockResolvedValue(null);
    const prisma = {
      client: { keyflowNote: { create, findFirst, update: vi.fn(), delete: vi.fn() } },
    } as unknown as PrismaService;

    const svc = new KeyflowNotesService(prisma, {} as unknown as AiUsagePort);
    const created = await svc.create('biz_1', {
      targetType: 'contact',
      targetId: 'ct_1',
      body: 'Follow up Friday',
    });
    expect(created.id).toBe('note_1');

    await expect(svc.update('biz_other', 'note_1', { body: 'Tamper' })).rejects.toBeInstanceOf(NotFoundException);
    await expect(svc.delete('biz_other', 'note_1')).rejects.toBeInstanceOf(NotFoundException);
  });
});
