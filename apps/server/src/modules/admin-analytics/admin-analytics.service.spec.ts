import { describe, it, expect, vi } from 'vitest';
import { AdminAnalyticsService } from './admin-analytics.service';
import type { PrismaService } from '../../core/prisma/prisma.service';

describe('AdminAnalyticsService', () => {
  it('computes platform overview counts and distinct active users today', async () => {
    const prisma = {
      client: {
        user: { count: vi.fn().mockResolvedValue(42) },
        business: { count: vi.fn().mockResolvedValueOnce(15).mockResolvedValueOnce(3) },
        productEvent: {
          groupBy: vi.fn().mockResolvedValue([{ userId: 'u1' }, { userId: 'u2' }]),
          count: vi.fn().mockResolvedValue(900),
        },
        commandItem: { count: vi.fn().mockResolvedValue(120) },
        userFeedback: { count: vi.fn().mockResolvedValue(8) },
      },
    } as unknown as PrismaService;

    const svc = new AdminAnalyticsService(prisma);
    const res = await svc.getPlatformOverview();
    expect(res).toEqual({
      totalUsers: 42,
      totalBusinesses: 15,
      businessesThisWeek: 3,
      activeUsersToday: 2,
      totalCommands: 120,
      totalEvents: 900,
      totalFeedback: 8,
    });
  });

  it('returns activation funnel milestones over the requested window', async () => {
    const count = vi.fn().mockResolvedValue(5);
    const prisma = {
      client: { productEvent: { count } },
    } as unknown as PrismaService;

    const svc = new AdminAnalyticsService(prisma);
    const funnel = await svc.getActivationFunnel(14);
    expect(funnel.days).toBe(14);
    expect(funnel.milestones.contactCreated).toBe(5);
    expect(funnel.milestones.paymentReceived).toBe(5);
    expect(count).toHaveBeenCalledTimes(9);
  });
});
