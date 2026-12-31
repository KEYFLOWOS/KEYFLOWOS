import { describe, it, expect, vi } from 'vitest';
import { RelationshipHealthService } from './relationship-health.service';
import type { PrismaService } from '../../core/prisma/prisma.service';

describe('RelationshipHealthService', () => {
  it('returns null when contact is absent from businessId scope', async () => {
    const prisma = {
      client: { contact: { findFirst: vi.fn().mockResolvedValue(null) } },
    } as unknown as PrismaService;

    const svc = new RelationshipHealthService(prisma);
    expect(await svc.computeHealth('biz_a', 'ct_missing')).toBeNull();
  });

  it('skips invoice reads completely when readsRevenue is false', async () => {
    const now = new Date();
    const invoiceFindMany = vi.fn();
    const prisma = {
      client: {
        contact: {
          findFirst: vi.fn().mockResolvedValue({
            id: 'ct_1',
            businessId: 'biz_1',
            firstName: 'Ada',
            lastName: 'Lovelace',
            email: 'ada@example.test',
            status: 'CLIENT',
            lastInteractionAt: now,
            createdAt: now,
          }),
        },
        invoice: { findMany: invoiceFindMany },
        booking: { findMany: vi.fn().mockResolvedValue([]) },
        contactTask: { findMany: vi.fn().mockResolvedValue([]) },
        contactNote: { findMany: vi.fn().mockResolvedValue([]) },
        deal: { findMany: vi.fn().mockResolvedValue([]) },
        business: { findUnique: vi.fn().mockResolvedValue({ currency: 'TTD' }) },
      },
    } as unknown as PrismaService;

    const svc = new RelationshipHealthService(prisma);
    const health = await svc.computeHealth('biz_1', 'ct_1', { readsRevenue: false });
    expect(invoiceFindMany).not.toHaveBeenCalled();
    expect(health).not.toBeNull();
    expect(health?.lifetimeValue).toBe(0);
    expect(health?.outstandingBalance).toBe(0);
  });
});
