import { describe, it, expect, vi } from 'vitest';
import { MaturityAssessmentService } from './maturity-assessment.service';
import type { PrismaService } from '../../core/prisma/prisma.service';

describe('MaturityAssessmentService', () => {
  it('throws Business not found when the business does not exist', async () => {
    const prisma = {
      client: { business: { findUnique: vi.fn().mockResolvedValue(null) } },
    } as unknown as PrismaService;

    const svc = new MaturityAssessmentService(prisma);
    await expect(svc.assessBusiness('biz_missing')).rejects.toThrow('Business not found');
  });

  it('computes bounded 8-dimension maturity scores and overall score for an active business', async () => {
    const now = new Date();
    const prisma = {
      client: {
        business: {
          findUnique: vi.fn().mockResolvedValue({
            id: 'biz_1',
            invoices: [{ status: 'PAID', total: 1000, paidAt: now, dueDate: now }],
            contacts: [{ status: 'CLIENT', createdAt: now }],
            bookings: [{ status: 'CONFIRMED', startTime: now }],
            products: [{ id: 'p1' }],
            services: [{ id: 's1' }],
            members: [{ id: 'm1', role: 'OWNER' }],
            channelConnections: [{ provider: 'whatsapp', healthState: 'HEALTHY' }],
            _count: { invoices: 1, contacts: 1, bookings: 1, products: 1, services: 1 },
          }),
        },
        maturityScore: {
          findMany: vi.fn().mockResolvedValue([{ overallScore: 40 }, { overallScore: 80 }]),
          create: vi.fn().mockImplementation(({ data }: { data: Record<string, unknown> }) =>
            Promise.resolve({ id: 'ms_1', ...data }),
          ),
        },
      },
    } as unknown as PrismaService;

    const svc = new MaturityAssessmentService(prisma);
    const result = await svc.assessBusiness('biz_1');
    expect(result.assessment.overallScore).toBeGreaterThanOrEqual(0);
    expect(result.assessment.overallScore).toBeLessThanOrEqual(100);
    expect(result.dimensions).toHaveLength(8);
  });
});
