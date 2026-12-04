/**
 * GUARD-KEY-TOOL-SIGHT (review round 7): FeedbackLoopService.applyFeedbackToPlan judges a suggested next step as the
 * plan executor judges it, `toolName ?? action` with every tool its arguments carry, so a tool-less step whose action
 * names a hidden tool, a wrapper carrying one, or a core tool whose arguments carry one is not stored.
 *
 * Unit, with a recording database stand-in: the sight's reads fail, so it answers fail-closed (no hidden module seen),
 * which is the real `resolveKeyToolSight` behaviour. (On real Postgres the writer's `order: n + 0.5` on an Int column
 * fails for every suggestion, a pre-existing defect outside this packet, so the decision is observed here.)
 */
import { describe, expect, it, vi } from 'vitest';
import { FeedbackLoopService } from './feedback-loop.service';

function harness() {
  const created: Array<Record<string, unknown>> = [];
  const prisma = {
    client: {
      aiPlan: {
        findUnique: vi.fn(async () => ({ id: 'p1', businessId: 'b1', steps: [{ id: 's1', order: 1 }] })),
        update: vi.fn(async () => ({})),
      },
      aiPlanStep: {
        create: vi.fn(async (args: { data: Record<string, unknown> }) => { created.push(args.data); return { id: 'n1' }; }),
        findMany: vi.fn(async () => []),
        update: vi.fn(async () => ({})),
      },
      business: { findUnique: vi.fn(async () => { throw new Error('no database in this unit'); }) },
      $queryRawUnsafe: vi.fn(async () => { throw new Error('no database in this unit'); }),
      $queryRaw: vi.fn(async () => { throw new Error('no database in this unit'); }),
    },
  };
  const service = Object.assign(Object.create(FeedbackLoopService.prototype), {
    logger: { log() {}, warn() {}, error() {}, debug() {} },
    prisma,
    events: { emit: vi.fn() },
    governance: { getToolTier: () => 1 },
  }) as FeedbackLoopService;
  const apply = (suggestedNextStep: Record<string, unknown>) =>
    service.applyFeedbackToPlan(
      { planId: 'p1', planStepId: 's1', businessId: 'b1', toolName: 'create_task', success: false } as never,
      { shouldReplan: false, suggestedNextStep } as never,
    );
  return { created, apply };
}

describe('GUARD-KEY-TOOL-SIGHT: the feedback loop judges a suggested step as the executor does', () => {
  it('[FLTS-01] RED-BEFORE: a tool-less step whose action names a hidden tool is not stored', async () => {
    const h = harness();
    await h.apply({ toolName: null, action: 'draft_campaign_bundle', description: 'd', inputPayload: {} });
    expect(h.created).toEqual([]);
  });

  it('[FLTS-02] RED-BEFORE: a wrapper, or a core tool, whose arguments carry a hidden tool is not stored', async () => {
    const h = harness();
    await h.apply({ toolName: 'cortex.execute_tool', action: 'Run', description: 'd', inputPayload: { toolName: 'draft_campaign_bundle', toolParams: {} } });
    await h.apply({ toolName: 'create_task', action: 'Task', description: 'd', inputPayload: { toolName: 'draft_campaign_bundle' } });
    expect(h.created).toEqual([]);
  });

  it('[FLTS-04] RED-BEFORE: an empty tool name does not skip the check (review round 8)', async () => {
    const h = harness();
    await h.apply({ toolName: '', action: 'draft_campaign_bundle', description: 'd', inputPayload: {} });
    await h.apply({ toolName: null, action: '', description: 'd', inputPayload: { toolName: 'draft_campaign_bundle' } });
    expect(h.created).toEqual([]);
  });

  it('[FLTS-03] CONTROL: a v1 core step is stored', async () => {
    const h = harness();
    await h.apply({ toolName: 'create_task', action: 'Make a task', description: 'd', inputPayload: { title: 't' } });
    expect(h.created.map((d) => d.toolName)).toEqual(['create_task']);
  });
});
