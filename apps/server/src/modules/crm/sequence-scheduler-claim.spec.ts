import { describe, expect, it, vi } from 'vitest';
import { CrmSequenceSchedulerService } from './crm-sequence-scheduler.service';

describe('Wave 3B: CrmSequenceSchedulerService multi-pod atomic enrollment claim', () => {
  it('skips processing when another pod already claimed the due enrollment (updateMany count === 0)', async () => {
    const updateMany = vi.fn().mockResolvedValue({ count: 0 });
    const findMany = vi.fn().mockResolvedValue([
      {
        id: 'enr_1',
        sequenceId: 'seq_1',
        contactId: 'c_1',
        currentNodeId: 'n_1',
        metadata: null,
        businessId: 'biz_1',
        sequence: { businessId: 'biz_1', name: 'Welcome', steps: [], graph: null },
        contact: { id: 'c_1', firstName: 'Ada', lastName: 'Lovelace', email: 'ada@example.test', phone: null, relationshipHealth: null, bestChannel: null },
      },
    ]);

    const prisma = {
      client: {
        crmSequenceEnrollment: { findMany, updateMany },
      },
    };
    const svc = new CrmSequenceSchedulerService(prisma as never, { emit: vi.fn() } as never, { recordEvent: vi.fn() } as never);
    const processSpy = vi.spyOn(svc as any, 'processEnrollmentWithRetry').mockResolvedValue(undefined);

    await svc.processDueEnrollments();

    expect(updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: 'enr_1', status: 'active' }),
      }),
    );
    expect(processSpy).not.toHaveBeenCalled();
  });

  it('processes the enrollment exactly once when atomic claim succeeds (updateMany count === 1)', async () => {
    const updateMany = vi.fn().mockResolvedValue({ count: 1 });
    const findMany = vi.fn().mockResolvedValue([
      {
        id: 'enr_2',
        sequenceId: 'seq_1',
        contactId: 'c_2',
        currentNodeId: 'n_1',
        metadata: null,
        businessId: 'biz_1',
        sequence: { businessId: 'biz_1', name: 'Welcome', steps: [], graph: null },
        contact: { id: 'c_2', firstName: 'Grace', lastName: 'Hopper', email: 'grace@example.test', phone: null, relationshipHealth: null, bestChannel: null },
      },
    ]);

    const prisma = {
      client: {
        crmSequenceEnrollment: { findMany, updateMany },
      },
    };
    const svc = new CrmSequenceSchedulerService(prisma as never, { emit: vi.fn() } as never, { recordEvent: vi.fn() } as never);
    const processSpy = vi.spyOn(svc as any, 'processEnrollmentWithRetry').mockResolvedValue(undefined);

    await svc.processDueEnrollments();

    expect(updateMany).toHaveBeenCalledTimes(1);
    expect(processSpy).toHaveBeenCalledTimes(1);
  });
});
