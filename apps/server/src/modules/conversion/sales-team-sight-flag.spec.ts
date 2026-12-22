/**
 * SIGHT-FLAG-REQUIRED (FU-L-053(a) / FU-CONVERSION-REPS-REVENUE, P1; D-100, D-128, D-234):
 * SalesTeamService.getSalesReps must require `{ includeRevenue: boolean }` at compile time
 * and fail closed (withholding revenueAttributed and dealsClosed without querying invoices)
 * at runtime if called without `includeRevenue: true` across an untyped boundary.
 */
import { describe, it, expect, vi } from 'vitest';
import { SalesTeamService, type SalesRep } from './sales-team.service';
import type { PrismaService } from '../../core/prisma/prisma.service';

function makeService() {
  const contactFindMany = vi.fn().mockResolvedValue([{ id: 'c_1' }]);
  const invoiceFindMany = vi.fn().mockResolvedValue([{ total: 450, currency: 'TTD' }]);
  const prisma = {
    client: {
      staffMember: {
        findMany: vi.fn().mockResolvedValue([{ id: 'st_1', name: 'Ava Rep' }]),
      },
      business: {
        findUnique: vi.fn().mockResolvedValue({
          metaData: { salesConfig: { commissionRates: { st_1: 10 } } },
        }),
      },
      contact: { findMany: contactFindMany },
      invoice: { findMany: invoiceFindMany },
    },
  } as unknown as PrismaService;
  return { service: new SalesTeamService(prisma), contactFindMany, invoiceFindMany };
}

// Compile-time type check (verified by `tsc --noEmit`): omitting `options` or `includeRevenue` must fail typecheck.
export function _typeCheckRequiresSightFlag(svc: SalesTeamService) {
  // @ts-expect-error -- SIGHT-FLAG-REQUIRED: options is required
  void svc.getSalesReps('biz_1');
  // @ts-expect-error -- SIGHT-FLAG-REQUIRED: includeRevenue is required
  void svc.getSalesReps('biz_1', {});
}

describe('FU-L-053(a) / SIGHT-FLAG-REQUIRED: SalesTeamService.getSalesReps fails closed', () => {
  it('withholds dealsClosed and revenueAttributed (and skips invoice queries) when called without includeRevenue: true across an untyped boundary', async () => {
    const { service, contactFindMany, invoiceFindMany } = makeService();
    const loose = service as unknown as { getSalesReps: (b: string, o?: unknown) => Promise<SalesRep[]> };

    for (const arg of [undefined, {}, { includeRevenue: undefined }, { includeRevenue: false }]) {
      contactFindMany.mockClear();
      invoiceFindMany.mockClear();
      const reps = arg === undefined ? await loose.getSalesReps('biz_1') : await loose.getSalesReps('biz_1', arg);
      expect(reps).toEqual([
        {
          id: 'st_1',
          name: 'Ava Rep',
          commissionRate: 10,
          dealsClosed: null,
          revenueAttributed: null,
        },
      ]);
      expect(contactFindMany).not.toHaveBeenCalled();
      expect(invoiceFindMany).not.toHaveBeenCalled();
    }
  });

  it('CONTROL: returns dealsClosed and revenueAttributed when includeRevenue is explicitly true', async () => {
    const { service, contactFindMany, invoiceFindMany } = makeService();
    const reps = await service.getSalesReps('biz_1', { includeRevenue: true });
    expect(reps).toEqual([
      {
        id: 'st_1',
        name: 'Ava Rep',
        commissionRate: 10,
        dealsClosed: 1,
        revenueAttributed: 450,
      },
    ]);
    expect(contactFindMany).toHaveBeenCalledTimes(1);
    expect(invoiceFindMany).toHaveBeenCalledTimes(1);
  });
});
