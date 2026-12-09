/**
 * LC-D23 / WP8 finding U1: a human approval could be produced with no human.
 *
 *   - KEY's v1 tools `approval_create_request` and `approval_decide_step` ran as
 *     requester / approver 'key_ai', and decideStep accepted 'key_ai' whenever a
 *     step named it, so KEY could create a request naming itself and approve it.
 *   - `allowAutoApprove` defaulted to true, so a request under a caller-chosen
 *     `threshold` was stored as approved ("Auto-approved: under threshold"),
 *     KEY's tool path included, for money, quote, PO and HR request types.
 *   - A requester could decide their own request whenever the Authority Matrix
 *     was off (the default).
 *   - AiOversightService.escalateStaleApprovals marked stale tier <= 2 KEY items
 *     approved after a timeout at autonomyLevel >= 3.
 *   - checkApprovalStatus counted any status 'approved' row as approved,
 *     auto-approved ones included.
 *
 * What is pinned here: an approval decision is made only by a human principal
 * who is not the requester; auto-approve is opt-in, never for an agent or
 * system requester, and never for a request type that needs a named approver;
 * a stale KEY item is escalated, never approved; and "is it approved" answers
 * yes only for a request a human approved.
 */
import { describe, expect, it, vi } from 'vitest';
import { ApprovalRequestService } from './approval-request.service';
import { FlowOrchestratorService } from '../ai/flow-orchestrator.service';
import { AiOversightService } from '../ai/ai-oversight.service';

const BIZ = 'biz_1';

function makePrisma() {
  const requests = new Map<string, any>();
  const steps = new Map<string, any>();
  let r = 0;
  let s = 0;
  const withSteps = (req: any) => ({
    ...req,
    steps: [...steps.values()].filter((x) => x.approvalRequestId === req.id).sort((a, b) => a.stepOrder - b.stepOrder),
  });
  const approvalRequest = {
    create: vi.fn(async ({ data }: any) => {
      const id = `ar_${++r}`;
      const { steps: nested, ...rest } = data;
      for (const st of nested?.create ?? []) {
        const sid = `as_${++s}`;
        steps.set(sid, { id: sid, approvalRequestId: id, delegatedTo: null, ...st, status: st.status ?? 'pending' });
      }
      requests.set(id, { id, createdAt: new Date(Date.now() + r), ...rest });
      return withSteps(requests.get(id));
    }),
    findFirst: vi.fn(async ({ where }: any) => {
      const req = requests.get(where.id);
      if (!req || (where.businessId && req.businessId !== where.businessId)) return null;
      return withSteps(req);
    }),
    findUnique: vi.fn(async ({ where }: any) => (requests.has(where.id) ? withSteps(requests.get(where.id)) : null)),
    findMany: vi.fn(async ({ where }: any) =>
      [...requests.values()]
        .filter((q) => q.businessId === where.businessId && (!where.requestType || q.requestType === where.requestType))
        .sort((a, b) => b.createdAt - a.createdAt)
        .map(withSteps),
    ),
    update: vi.fn(async ({ where, data }: any) => {
      requests.set(where.id, { ...requests.get(where.id), ...data });
      return withSteps(requests.get(where.id));
    }),
  };
  const approvalStep = {
    update: vi.fn(async ({ where, data }: any) => {
      steps.set(where.id, { ...steps.get(where.id), ...data });
      return steps.get(where.id);
    }),
  };
  const client: any = { approvalRequest, approvalStep };
  client.$transaction = vi.fn(async (fn: any) => fn(client));
  return { client, requests, steps };
}

function makeService() {
  const prisma = makePrisma();
  const emitter = { emit: vi.fn() };
  const svc = new ApprovalRequestService(prisma as any, emitter as any);
  return { prisma, emitter, svc };
}

/** A pending request whose only step names `approverId`, written straight to the store (a row made before this fix). */
async function seedPending(prisma: ReturnType<typeof makePrisma>, requesterId: string, approverId: string, requestType = 'expense') {
  const created = await prisma.client.approvalRequest.create({
    data: {
      businessId: BIZ,
      requestType,
      requesterId,
      title: 'Seeded',
      payload: { amount: 900 },
      status: 'pending',
      currentStep: 0,
      steps: { create: [{ stepOrder: 0, approverId, status: 'pending' }] },
    },
  });
  return created.id as string;
}

/** KEY's dispatcher, with only what the approval cases reach. */
function keyDispatcher(svc: ApprovalRequestService, prisma: ReturnType<typeof makePrisma>) {
  const d = Object.assign(Object.create(FlowOrchestratorService.prototype), {
    prisma,
    moduleRef: { get: () => svc },
  });
  return (tool: string, args: Record<string, unknown>) =>
    (d as { executeToolAction: (b: string, t: string, a: Record<string, unknown>) => Promise<any> }).executeToolAction(BIZ, tool, args);
}

describe('U1: an approval decision is made only by a human who is not the requester', () => {
  it('refuses KEY (key_ai) deciding a step, even one that names it', async () => {
    const { prisma, svc } = makeService();
    const id = await seedPending(prisma, 'user_1', 'key_ai');

    await expect(svc.decideStep({ approvalRequestId: id, approverId: 'key_ai', decision: 'approve' })).rejects.toThrow(
      /human/i,
    );
    expect(prisma.requests.get(id).status).toBe('pending');
  });

  it('refuses any agent or system principal deciding a step', async () => {
    for (const actor of ['key_inbox_ai', 'system', 'key']) {
      const { prisma, svc } = makeService();
      const id = await seedPending(prisma, 'user_1', actor);
      await expect(svc.decideStep({ approvalRequestId: id, approverId: actor, decision: 'approve' }), actor).rejects.toThrow(
        /human/i,
      );
      expect(prisma.requests.get(id).status, actor).toBe('pending');
    }
  });

  it('refuses the requester deciding their own request (requester == approver)', async () => {
    const { prisma, svc } = makeService();
    const id = await seedPending(prisma, 'user_1', 'user_1');

    await expect(svc.decideStep({ approvalRequestId: id, approverId: 'user_1', decision: 'approve' })).rejects.toThrow(
      /requester/i,
    );
    expect(prisma.requests.get(id).status).toBe('pending');
  });

  it('refuses a request that names KEY as an approver, and a delegation to KEY', async () => {
    const { prisma, svc } = makeService();
    await expect(
      svc.createRequest({
        businessId: BIZ,
        requesterId: 'user_1',
        requestType: 'expense',
        title: 'Names KEY',
        steps: [{ stepOrder: 0, approverId: 'key_ai' }],
      }),
    ).rejects.toThrow(/human/i);

    const id = await seedPending(prisma, 'user_1', 'manager_1');
    await expect(
      svc.delegateStep({ approvalRequestId: id, approverId: 'manager_1', delegatedTo: 'key_ai' }),
    ).rejects.toThrow(/human/i);
  });

  it('still lets the named human approver decide', async () => {
    const { prisma, svc } = makeService();
    const id = await seedPending(prisma, 'user_1', 'manager_1');
    const out = await svc.decideStep({ approvalRequestId: id, approverId: 'manager_1', decision: 'approve' });
    expect(out?.status).toBe('approved');
  });
});

describe('U1: auto-approve is off by default and never for KEY or a named-approver request type', () => {
  it('does not auto-approve under threshold unless the caller opts in', async () => {
    const { svc, emitter } = makeService();
    const req = await svc.createRequest({
      businessId: BIZ,
      requesterId: 'user_1',
      requestType: 'content_delivery',
      title: 'Under threshold, no opt-in',
      threshold: 50,
      payload: { amount: 25 },
      steps: [{ stepOrder: 0, approverId: 'manager_1' }],
    });
    expect(req.status).toBe('pending');
    expect(emitter.emit).not.toHaveBeenCalledWith('approval.auto_approved', expect.anything());
  });

  it('never auto-approves money, quote, PO, refund or HR request types, even when the caller opts in', async () => {
    for (const requestType of ['expense', 'po', 'quote_discount', 'refund', 'time_off', 'general', 'unknown_type']) {
      const { svc } = makeService();
      const req = await svc.createRequest({
        businessId: BIZ,
        requesterId: 'user_1',
        requestType,
        title: 'Under threshold',
        threshold: 1000,
        payload: { amount: 25 },
        allowAutoApprove: true,
        steps: [{ stepOrder: 0, approverId: 'manager_1' }],
      });
      expect(req.status, requestType).toBe('pending');
    }
  });

  it('never auto-approves a request KEY (or any agent) raised, even when the caller opts in', async () => {
    const { svc } = makeService();
    const req = await svc.createRequest({
      businessId: BIZ,
      requesterId: 'key_ai',
      requestType: 'content_delivery',
      title: 'KEY under threshold',
      threshold: 1000,
      payload: { amount: 25 },
      allowAutoApprove: true,
      steps: [{ stepOrder: 0, approverId: 'manager_1' }],
    });
    expect(req.status).toBe('pending');
  });

  it('still auto-approves an eligible type when a human caller explicitly opts in', async () => {
    const { svc, emitter } = makeService();
    const req = await svc.createRequest({
      businessId: BIZ,
      requesterId: 'user_1',
      requestType: 'content_delivery',
      title: 'Opted in',
      threshold: 50,
      payload: { amount: 25 },
      allowAutoApprove: true,
      steps: [{ stepOrder: 0, approverId: 'manager_1' }],
    });
    expect(req.status).toBe('approved');
    expect(emitter.emit).toHaveBeenCalledWith('approval.auto_approved', expect.any(Object));
  });
});

describe("U1: KEY's tool path can request an approval but never decide one", () => {
  it('approval_create_request under threshold stays pending (no auto-approve via KEY)', async () => {
    const { prisma, svc } = makeService();
    const run = keyDispatcher(svc, prisma);
    const out = await run('approval_create_request', {
      requestType: 'expense',
      title: 'KEY: coffee',
      payload: { amount: 25 },
      threshold: 50,
      steps: [{ stepOrder: 0, approverId: 'manager_1' }],
    });
    expect(out.status).toBe('pending');
  });

  it('approval_create_request under threshold stays pending for a non-money type too', async () => {
    const { prisma, svc } = makeService();
    const run = keyDispatcher(svc, prisma);
    const out = await run('approval_create_request', {
      requestType: 'content_delivery',
      title: 'KEY: deliver',
      payload: { amount: 25 },
      threshold: 50,
      steps: [{ stepOrder: 0, approverId: 'manager_1' }],
    });
    expect(out.status).toBe('pending');
  });

  it('KEY cannot create a request naming itself and then approve it', async () => {
    const { prisma, svc } = makeService();
    const run = keyDispatcher(svc, prisma);
    await expect(
      run('approval_create_request', { requestType: 'expense', title: 'self', payload: { amount: 900 }, steps: [{ stepOrder: 0, approverId: 'key_ai' }] }),
    ).rejects.toThrow(/human/i);

    // A row that already names KEY (made before this fix) still cannot be decided by KEY.
    const id = await seedPending(prisma, 'key_ai', 'key_ai');
    await expect(run('approval_decide_step', { approvalRequestId: id, decision: 'approve' })).rejects.toThrow(/human/i);
    expect(prisma.requests.get(id).status).toBe('pending');
  });
});

describe('U1: a stale KEY approval item is escalated to a human, never auto-approved', () => {
  it('escalates a tier-1 item at autonomyLevel 4 instead of approving it', async () => {
    const updates: any[] = [];
    const prisma = {
      client: {
        aiApprovalItem: {
          findMany: vi.fn(async () => [{ id: 'item_1', businessId: BIZ, riskTier: 1, status: 'pending', planStepId: 'step_1' }]),
          update: vi.fn(async (q: any) => {
            updates.push(q);
            return {};
          }),
        },
        aiPlanStep: { update: vi.fn(async () => ({})) },
      },
    };
    const svc = new AiOversightService(prisma as never, {} as never, {} as never, {} as never, {} as never, {} as never);
    vi.spyOn(svc, 'getAutonomySettings').mockResolvedValue({ autonomyLevel: 4, approvalTimeoutHours: 1 } as never);

    await svc.escalateStaleApprovals(BIZ);

    expect(updates.map((u) => u.data.status)).toEqual(['escalated']);
    expect(prisma.client.aiPlanStep.update).not.toHaveBeenCalled();
  });
});

describe('U1: "is it approved" answers yes only for a request a human approved', () => {
  it('checkApprovalStatus does not count an auto-approved request as approved', async () => {
    const { prisma, svc } = makeService();
    await prisma.client.approvalRequest.create({
      data: {
        businessId: BIZ,
        requestType: 'expense',
        requesterId: 'key_ai',
        title: 'Auto',
        payload: { expenseId: 'exp_1', amount: 25 },
        status: 'approved',
        resolution: 'approved',
        currentStep: 1,
        steps: { create: [{ stepOrder: 0, approverId: 'key_ai', status: 'approved', decision: 'approved', comment: 'Auto-approved: under threshold' }] },
      },
    });
    const out = await svc.checkApprovalStatus(BIZ, 'expense', 'expenseId', 'exp_1');
    expect(out.hasApproved).toBe(false);
  });

  it('checkApprovalStatus counts a request its named human approver approved', async () => {
    const { prisma, svc } = makeService();
    const id = await seedPending(prisma, 'user_1', 'manager_1');
    prisma.requests.set(id, { ...prisma.requests.get(id), payload: { expenseId: 'exp_2', amount: 900 } });
    await svc.decideStep({ approvalRequestId: id, approverId: 'manager_1', decision: 'approve' });
    const out = await svc.checkApprovalStatus(BIZ, 'expense', 'expenseId', 'exp_2');
    expect(out.hasApproved).toBe(true);
    expect(out.requestId).toBe(id);
  });
});
