import { describe, it, expect, vi } from 'vitest';
import { NotFoundException } from '@nestjs/common';
import { GovernanceService } from './governance.service';

function makePrisma() {
  return {
    client: {
      businessRisk: {
        create: vi.fn(),
        findMany: vi.fn(),
        findFirst: vi.fn(),
        update: vi.fn(),
        delete: vi.fn(),
        count: vi.fn(),
        groupBy: vi.fn(),
      },
    },
  };
}

describe('W03 GovernanceService tenant-scoped risk CRUD & fail-closed guards', () => {
  it('defaults risk status to OPEN and scopes creation to businessId', async () => {
    const prisma = makePrisma();
    prisma.client.businessRisk.create.mockResolvedValue({ id: 'r1', status: 'OPEN' });
    const service = new GovernanceService(prisma as never);

    await service.createRisk('biz_gov_1', {
      title: 'VAT filing deadline',
      category: 'COMPLIANCE',
      severity: 'HIGH',
      likelihood: 'MEDIUM',
    } as never);

    expect(prisma.client.businessRisk.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        businessId: 'biz_gov_1',
        title: 'VAT filing deadline',
        status: 'OPEN',
      }),
    });
  });

  it('fails closed with NotFoundException on cross-tenant update or delete before mutating', async () => {
    const prisma = makePrisma();
    prisma.client.businessRisk.findFirst.mockResolvedValue(null);
    const service = new GovernanceService(prisma as never);

    await expect(service.findOneRisk('biz_attacker', 'risk_victim')).rejects.toThrow(NotFoundException);
    await expect(
      service.updateRisk('biz_attacker', 'risk_victim', { status: 'CLOSED' }),
    ).rejects.toThrow(NotFoundException);
    await expect(service.deleteRisk('biz_attacker', 'risk_victim')).rejects.toThrow(NotFoundException);

    expect(prisma.client.businessRisk.update).not.toHaveBeenCalled();
    expect(prisma.client.businessRisk.delete).not.toHaveBeenCalled();
  });

  it('filters findRisks by businessId plus optional status/category and summarizes open risks', async () => {
    const prisma = makePrisma();
    prisma.client.businessRisk.findMany.mockResolvedValue([]);
    prisma.client.businessRisk.count.mockResolvedValue(3);
    prisma.client.businessRisk.groupBy.mockResolvedValue([
      { severity: 'CRITICAL', _count: { severity: 1 } },
      { severity: 'HIGH', _count: { severity: 2 } },
    ]);

    const service = new GovernanceService(prisma as never);
    await service.findRisks('biz_gov_1', { status: 'OPEN', category: 'FINANCIAL' });
    expect(prisma.client.businessRisk.findMany).toHaveBeenCalledWith({
      where: { businessId: 'biz_gov_1', status: 'OPEN', category: 'FINANCIAL' },
      orderBy: [{ severity: 'desc' }, { createdAt: 'desc' }],
    });

    const summary = await service.summary('biz_gov_1');
    expect(summary).toEqual({
      open: 3,
      bySeverity: [
        { severity: 'CRITICAL', count: 1 },
        { severity: 'HIGH', count: 2 },
      ],
    });
  });
});
