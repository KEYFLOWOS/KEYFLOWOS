import { describe, it, expect, vi } from 'vitest';
import { NotFoundException } from '@nestjs/common';
import { StaffPerformanceService } from './staff-performance.service';
import type { PrismaService } from '../../core/prisma/prisma.service';

describe('StaffPerformanceService', () => {
  it('throws NotFoundException when assignment is absent from businessId scope', async () => {
    const prisma = {
      client: { orgAssignment: { findFirst: vi.fn().mockResolvedValue(null) } },
    } as unknown as PrismaService;

    const svc = new StaffPerformanceService(prisma);
    await expect(
      svc.computeScorecard(
        'biz_a',
        'asgn_missing',
        new Date('2026-12-07T00:00:00.000Z'),
        new Date('2026-12-12T00:00:00.000Z'),
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('computes expectedHours as 40h for a Mon-Fri 5-day period and bounds overallScore in 0..100', async () => {
    const prisma = {
      client: {
        orgAssignment: {
          findFirst: vi.fn().mockResolvedValue({
            id: 'asgn_1',
            businessId: 'biz_1',
            userId: null,
            contactName: 'Devon Cole',
            contactEmail: 'devon@example.test',
          }),
        },
        aiApprovalItem: { findMany: vi.fn().mockResolvedValue([]) },
      },
    } as unknown as PrismaService;

    const svc = new StaffPerformanceService(prisma);
    const scorecard = await svc.computeScorecard(
      'biz_1',
      'asgn_1',
      new Date('2026-12-07T12:00:00.000Z'),
      new Date('2026-12-12T12:00:00.000Z'),
    );
    expect(scorecard.staffName).toBe('Devon Cole');
    expect(scorecard.expectedHours).toBe(40);
    expect(scorecard.overallScore).toBeGreaterThanOrEqual(0);
    expect(scorecard.overallScore).toBeLessThanOrEqual(100);
  });
});
