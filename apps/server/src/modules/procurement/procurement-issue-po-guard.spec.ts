import { describe, expect, it, vi } from 'vitest';
import { ConflictException } from '@nestjs/common';
import { ProcurementService } from './procurement.service';

function makeHarness(reqStatus: string, businessCurrency: string | null = 'USD') {
  const poCreate = vi.fn(async (args: any) => ({ id: 'po_1', ...args.data }));
  const updateMany = vi.fn(async (args: any) => ({
    count: args.where?.status === reqStatus ? 1 : 0,
  }));
  const reqRecord = {
    id: 'pr_1',
    businessId: 'biz_1',
    status: reqStatus,
    supplierConnectionId: 'sup_1',
    estimatedBudget: { min: 500, max: 750 },
    recommendedPackages: [{ name: 'Server Rack' }],
  };
  const prisma = {
    client: {
      procurementRequest: {
        findFirst: vi.fn(async () => reqRecord),
        updateMany,
      },
      supplierConnection: {
        findFirst: vi.fn(async () => ({ id: 'sup_1', businessId: 'biz_1', displayName: 'Global Supply Co' })),
      },
      business: {
        findUnique: vi.fn(async () => (businessCurrency ? { currency: businessCurrency } : null)),
      },
      $transaction: vi.fn(async (fn: any) =>
        fn({
          purchaseOrder: { create: poCreate },
          procurementRequest: {
            findFirst: vi.fn(async () => ({ ...reqRecord, status: 'PO_ISSUED', purchaseOrderId: 'po_1' })),
            updateMany,
          },
        }),
      ),
    },
  };
  const timeline = { recordEvent: vi.fn(async () => undefined) };
  const svc = new ProcurementService(prisma as never, timeline as never);
  return { svc, poCreate, updateMany };
}

describe('Wave 3B: ProcurementService.issuePO approval-status & global-currency guard', () => {
  it.each(['DRAFT', 'SUBMITTED', 'REJECTED', 'PO_ISSUED'])(
    'refuses to issue a PO when request status is %s (must be APPROVED)',
    async (status) => {
      const { svc, poCreate } = makeHarness(status, 'USD');
      await expect(svc.issuePO('biz_1', 'pr_1', 'user_1')).rejects.toBeInstanceOf(ConflictException);
      expect(poCreate).not.toHaveBeenCalled();
    },
  );

  it('issues a PO for an APPROVED request using business.currency (never hardcoded TTD) with atomic CAS from APPROVED', async () => {
    const { svc, poCreate, updateMany } = makeHarness('APPROVED', 'GBP');
    const result = await svc.issuePO('biz_1', 'pr_1', 'user_1');
    expect(poCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          businessId: 'biz_1',
          currency: 'GBP',
          supplierName: 'Global Supply Co',
        }),
      }),
    );
    expect(updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: 'pr_1', businessId: 'biz_1', status: 'APPROVED' }),
      }),
    );
    expect(result.status).toBe('PO_ISSUED');
  });
});
