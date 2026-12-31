import { describe, it, expect, vi } from 'vitest';
import { NotFoundException } from '@nestjs/common';
import { RetainerService } from './retainer.service';
import type { PrismaService } from '../../core/prisma/prisma.service';

describe('RetainerService tenant isolation', () => {
  it('refuses create() when contactId does not belong to the business', async () => {
    const contactFindFirst = vi.fn().mockResolvedValue(null);
    const retainerCreate = vi.fn();
    const prisma = {
      client: {
        contact: { findFirst: contactFindFirst },
        retainerAgreement: { create: retainerCreate },
      },
    } as unknown as PrismaService;

    const svc = new RetainerService(prisma);
    await expect(
      svc.create({
        businessId: 'biz_a',
        contactId: 'contact_from_biz_b',
        name: 'Monthly Care',
        monthlyAmount: 1500,
        startDate: new Date('2026-01-01T00:00:00.000Z'),
      }),
    ).rejects.toBeInstanceOf(NotFoundException);

    expect(contactFindFirst).toHaveBeenCalledWith({
      where: { id: 'contact_from_biz_b', businessId: 'biz_a' },
      select: { id: true },
    });
    expect(retainerCreate).not.toHaveBeenCalled();
  });

  it('refuses findById() and delete() when retainer does not exist in tenant scope', async () => {
    const findFirst = vi.fn().mockResolvedValue(null);
    const del = vi.fn();
    const prisma = {
      client: { retainerAgreement: { findFirst, delete: del } },
    } as unknown as PrismaService;

    const svc = new RetainerService(prisma);
    await expect(svc.findById('ret_missing', 'biz_a')).rejects.toBeInstanceOf(NotFoundException);
    await expect(svc.delete('ret_missing', 'biz_a')).rejects.toBeInstanceOf(NotFoundException);
    expect(del).not.toHaveBeenCalled();
  });
});
