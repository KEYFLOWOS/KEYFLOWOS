import { describe, expect, it, vi } from 'vitest';
import { ForbiddenException } from '@nestjs/common';
import { ApprovalRequestService } from './approval-request.service';

interface MockStep {
  id: string;
  approvalRequestId: string;
  stepOrder: number;
  approverId: string;
  status: string;
  delegatedTo?: string | null;
  decision?: string | null;
  decidedAt?: Date | null;
  comment?: string | null;
}

interface MockRequest {
  id: string;
  businessId: string;
  requestType: string;
  requesterId: string;
  title: string;
  description?: string;
  payload?: unknown;
  threshold?: number | null;
  status: string;
  currentStep: number;
  resolvedAt?: Date;
  resolution?: string;
  createdAt: Date;
  steps: MockStep[];
}

function createInMemoryPrisma() {
  const requests = new Map<string, MockRequest>();
  const steps = new Map<string, MockStep>();
  let reqSeq = 0;
  let stepSeq = 0;

  const client = {
    approvalRequest: {
      create: vi.fn(async (args: { data: Record<string, unknown> }) => {
        const id = `ar_${++reqSeq}`;
        const stepCreates =
          (args.data.steps as { create?: Array<Record<string, unknown>> } | undefined)?.create ?? [];
        const createdSteps: MockStep[] = stepCreates.map((s) => {
          const step: MockStep = {
            id: `as_${++stepSeq}`,
            approvalRequestId: id,
            stepOrder: Number(s.stepOrder),
            approverId: String(s.approverId),
            status: String(s.status ?? 'pending'),
            delegatedTo: (s.delegatedTo as string | null | undefined) ?? null,
            decision: (s.decision as string | null | undefined) ?? null,
            comment: (s.comment as string | null | undefined) ?? null,
          };
          steps.set(step.id, step);
          return step;
        });
        const rec: MockRequest = {
          id,
          businessId: String(args.data.businessId),
          requestType: String(args.data.requestType),
          requesterId: String(args.data.requesterId),
          title: String(args.data.title),
          threshold: (args.data.threshold as number | null | undefined) ?? null,
          status: String(args.data.status),
          currentStep: Number(args.data.currentStep),
          createdAt: new Date(),
          steps: createdSteps,
        };
        requests.set(id, rec);
        return rec;
      }),
      findFirst: vi.fn(async (args: { where?: { id?: string } }) => {
        const id = args.where?.id;
        if (!id) return null;
        const rec = requests.get(id);
        if (!rec) return null;
        return {
          ...rec,
          steps: Array.from(steps.values())
            .filter((s) => s.approvalRequestId === id)
            .sort((a, b) => a.stepOrder - b.stepOrder),
        };
      }),
      findUnique: vi.fn(async (args: { where: { id: string } }) => {
        const rec = requests.get(args.where.id);
        if (!rec) return null;
        return {
          ...rec,
          steps: Array.from(steps.values())
            .filter((s) => s.approvalRequestId === rec.id)
            .sort((a, b) => a.stepOrder - b.stepOrder),
        };
      }),
      update: vi.fn(async (args: { where: { id: string }; data: Partial<MockRequest> }) => {
        const existing = requests.get(args.where.id);
        if (!existing) return null;
        const updated = { ...existing, ...args.data };
        requests.set(args.where.id, updated);
        return updated;
      }),
    },
    approvalStep: {
      update: vi.fn(async (args: { where: { id: string }; data: Partial<MockStep> }) => {
        const existing = steps.get(args.where.id);
        if (!existing) return null;
        const updated = { ...existing, ...args.data };
        steps.set(args.where.id, updated);
        return updated;
      }),
    },
    businessEvent: {
      create: vi.fn(async () => ({ id: 'be_1' })),
    },
    $transaction: vi.fn(async (fn: (tx: typeof client) => Promise<unknown>) => fn(client)),
  };

  return { client, requests, steps };
}

describe('FU-ATLAS-HUMAN-APPROVAL-NOT-HUMAN (E4 sites 19 & 20): human-only approval enforcement', () => {
  it('refuses createRequest when KEY or any non-human identity is named as a step approver (even with Authority Matrix off)', async () => {
    const prisma = createInMemoryPrisma();
    const emitter = { emit: vi.fn() };
    const svc = new ApprovalRequestService(prisma as never, emitter as never);

    for (const badApprover of ['key_ai', 'KEY_AI', 'system', 'ai', 'bot', 'bot:scheduler', 'assistant']) {
      await expect(
        svc.createRequest({
          businessId: 'biz_1',
          requesterId: 'key_ai',
          requestType: 'expense',
          title: 'Vendor payout',
          steps: [{ stepOrder: 0, approverId: badApprover }],
        }),
      ).rejects.toThrow(ForbiddenException);
    }

    expect(prisma.client.approvalRequest.create).not.toHaveBeenCalled();
  });

  it('never auto-approves a request filed by key_ai or system even when amount <= threshold and allowAutoApprove is true', async () => {
    const prisma = createInMemoryPrisma();
    const emitter = { emit: vi.fn() };
    const svc = new ApprovalRequestService(prisma as never, emitter as never);

    const created = await svc.createRequest({
      businessId: 'biz_1',
      requesterId: 'key_ai',
      requestType: 'expense',
      title: 'Model-submitted expense under threshold',
      threshold: 10000,
      payload: { amount: 250 },
      allowAutoApprove: true,
      steps: [{ stepOrder: 0, approverId: 'user_owner_1' }],
    });

    expect(created.status).toBe('pending');
    expect(created.steps[0].status).toBe('pending');
    expect(emitter.emit).toHaveBeenCalledWith('approval.created', expect.any(Object));
    expect(emitter.emit).not.toHaveBeenCalledWith('approval.auto_approved', expect.any(Object));
  });

  it('refuses decideStep by key_ai or system even if a legacy DB step names key_ai as approverId', async () => {
    const prisma = createInMemoryPrisma();
    const emitter = { emit: vi.fn() };
    const svc = new ApprovalRequestService(prisma as never, emitter as never);

    // Seed a pre-existing legacy row where key_ai was stored as approverId before this guard existed
    prisma.requests.set('ar_legacy', {
      id: 'ar_legacy',
      businessId: 'biz_1',
      requestType: 'expense',
      requesterId: 'key_ai',
      title: 'Legacy AI-assigned approval',
      status: 'pending',
      currentStep: 0,
      createdAt: new Date(),
      steps: [],
    });
    prisma.steps.set('as_legacy', {
      id: 'as_legacy',
      approvalRequestId: 'ar_legacy',
      stepOrder: 0,
      approverId: 'key_ai',
      status: 'pending',
    });

    await expect(
      svc.decideStep({
        approvalRequestId: 'ar_legacy',
        approverId: 'key_ai',
        decision: 'approve',
      }),
    ).rejects.toThrow("KEY can't approve. A person must decide.");

    expect(prisma.client.approvalStep.update).not.toHaveBeenCalled();
  });

  it('refuses delegateStep to a non-human identity', async () => {
    const prisma = createInMemoryPrisma();
    const emitter = { emit: vi.fn() };
    const svc = new ApprovalRequestService(prisma as never, emitter as never);

    const created = await svc.createRequest({
      businessId: 'biz_1',
      requesterId: 'user_staff_1',
      requestType: 'expense',
      title: 'Equipment repair',
      steps: [{ stepOrder: 0, approverId: 'user_manager_1' }],
    });

    await expect(
      svc.delegateStep({
        approvalRequestId: created.id,
        approverId: 'user_manager_1',
        delegatedTo: 'key_ai',
      }),
    ).rejects.toThrow("KEY can't approve. A person must decide.");

    expect(prisma.client.approvalStep.update).not.toHaveBeenCalled();
  });

  it('still allows a real human approver to decide a pending request created by key_ai', async () => {
    const prisma = createInMemoryPrisma();
    const emitter = { emit: vi.fn() };
    const svc = new ApprovalRequestService(prisma as never, emitter as never);

    const created = await svc.createRequest({
      businessId: 'biz_1',
      requesterId: 'key_ai',
      requestType: 'expense',
      title: 'KEY-proposed supplier invoice',
      threshold: 500,
      payload: { amount: 100 },
      steps: [{ stepOrder: 0, approverId: 'user_owner_1' }],
    });

    expect(created.status).toBe('pending');

    const decided = await svc.decideStep({
      approvalRequestId: created.id,
      approverId: 'user_owner_1',
      decision: 'approve',
      comment: 'Verified by owner',
    });

    expect(decided?.status).toBe('approved');
  });
});
