import { describe, it, expect, vi } from 'vitest';
import { GamificationService } from './gamification.service';
import type { PrismaService } from '../../core/prisma/prisma.service';

describe('GamificationService', () => {
  it('unlocks foundational achievements from real DB records and computes consistent XP and level', async () => {
    const now = new Date();
    const prisma = {
      client: {
        business: {
          findUnique: vi.fn().mockResolvedValue({
            metaData: {},
            logoUrl: 'https://cdn.example.test/logo.png',
            name: 'Studio',
            address: 'Port of Spain',
            phone: '+18685550100',
            email: 'hi@example.test',
            calendarEmail: 'cal@example.test',
            gmailEmail: 'mail@example.test',
            createdAt: now,
          }),
        },
        contact: { count: vi.fn().mockResolvedValue(12) },
        product: { count: vi.fn().mockResolvedValue(3) },
        invoice: {
          findMany: vi.fn().mockResolvedValue([
            { id: 'inv_1', status: 'PAID', paidAt: now, createdAt: now, dueDate: now },
          ]),
        },
        booking: { count: vi.fn().mockResolvedValue(2) },
        quote: { count: vi.fn().mockResolvedValue(1) },
        automation: { count: vi.fn().mockResolvedValue(1) },
        socialPost: { count: vi.fn().mockResolvedValue(1) },
      },
    } as unknown as PrismaService;

    const svc = new GamificationService(prisma);
    const stats = await svc.getGamificationStats('biz_1');
    const achievedIds = new Set(stats.achievements.filter((a) => a.achieved).map((a) => a.id));

    expect(achievedIds.has('first-contact')).toBe(true);
    expect(achievedIds.has('first-product')).toBe(true);
    expect(achievedIds.has('first-invoice')).toBe(true);
    expect(achievedIds.has('first-sale')).toBe(true);
    expect(achievedIds.has('ten-contacts')).toBe(true);
    expect(stats.totalXp).toBeGreaterThan(0);
    expect(stats.level).toBeGreaterThanOrEqual(1);
  });
});
