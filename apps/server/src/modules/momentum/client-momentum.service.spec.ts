import { describe, it, expect, vi } from 'vitest';
import { ClientMomentumService } from './client-momentum.service';
import type { PrismaService } from '../../core/prisma/prisma.service';
import type { AutopilotService } from '../autopilot/autopilot.service';
import type { AiUsageService } from '../ai/ai-usage.service';

describe('ClientMomentumService tenant isolation', () => {
  it('returns zeroed stable momentum when contact does not exist in businessId scope', async () => {
    const prisma = {
      client: {
        contact: { findFirst: vi.fn().mockResolvedValue(null) },
        booking: { findMany: vi.fn().mockResolvedValue([]) },
        invoice: { findMany: vi.fn().mockResolvedValue([]) },
        contactEvent: { findMany: vi.fn().mockResolvedValue([]) },
        contactMomentum: { findUnique: vi.fn().mockResolvedValue(null) },
      },
    } as unknown as PrismaService;

    const svc = new ClientMomentumService(
      prisma,
      {} as unknown as AutopilotService,
      {} as unknown as AiUsageService,
    );
    const res = await svc.calculateMomentumScore('biz_a', 'ct_from_biz_b');
    expect(res.score).toBe(0);
    expect(res.trend).toBe('stable');
    expect(res.contactId).toBe('ct_from_biz_b');
  });
});
