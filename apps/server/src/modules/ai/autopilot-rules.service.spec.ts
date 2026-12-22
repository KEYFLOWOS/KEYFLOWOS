/**
 * FU-L-094 (P1, D-233, RND-G G-NEW-1) & FU-L-095 (RND-G G-NEW-2):
 * - updateRule rejects unknown or reserved rule ids (e.g. arbitrary keys, __proto__, notifyOnRecommendations).
 * - updateRule never returns BusinessBlueprint sections (financials, revenueTargets, identity, etc.).
 * - getRules reads back persisted toggle values for all seven allowlisted rules.
 */
import { BadRequestException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { AutopilotRulesService, KNOWN_AUTOPILOT_RULES } from './autopilot-rules.service';
import type { PrismaService } from '../../core/prisma/prisma.service';

function makeHarness(initialPrefs: Record<string, unknown> | null = {}) {
  let storedRow: {
    id: string;
    businessId: string;
    aiPreferences: Record<string, unknown>;
    financials: { revenueTarget: number; grossMarginPct: number };
    goals: { primaryGoal: string };
  } | null =
    initialPrefs === null
      ? null
      : {
          id: 'bp_1',
          businessId: 'biz_1',
          aiPreferences: { ...initialPrefs },
          financials: { revenueTarget: 250_000, grossMarginPct: 62 },
          goals: { primaryGoal: 'Scale revenue' },
        };

  const queryRaw = vi.fn(async () => []);
  const findUnique = vi.fn(async (args?: { select?: Record<string, boolean> }) => {
    if (!storedRow) return null;
    if (args?.select?.aiPreferences) {
      return { aiPreferences: { ...storedRow.aiPreferences } };
    }
    return { ...storedRow };
  });
  const update = vi.fn(async (args: { data: { aiPreferences: Record<string, unknown> } }) => {
    if (!storedRow) throw new Error('missing row');
    storedRow = { ...storedRow, aiPreferences: { ...args.data.aiPreferences } };
    // Simulate Prisma returning full blueprint row if caller forgets select/projection
    return { ...storedRow };
  });
  const upsert = vi.fn(async (args: { create: { businessId: string; aiPreferences: Record<string, unknown> } }) => {
    storedRow = {
      id: 'bp_created',
      businessId: args.create.businessId,
      aiPreferences: { ...args.create.aiPreferences },
      financials: { revenueTarget: 0, grossMarginPct: 0 },
      goals: { primaryGoal: '' },
    };
    return { id: storedRow.id };
  });

  const client = {
    $queryRaw: queryRaw,
    $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(client)),
    businessBlueprint: { findUnique, update, upsert },
  };

  const prisma = { client } as unknown as PrismaService;
  const service = new AutopilotRulesService(prisma);
  return { service, client, findUnique, update, upsert, queryRaw, getRow: () => storedRow };
}

describe('AutopilotRulesService — FU-L-094 (D-233) & FU-L-095', () => {
  it('rejects unknown and reserved rule ids before touching BusinessBlueprint', async () => {
    const { service, update, upsert } = makeHarness({ notifyOnRecommendations: true });

    for (const badId of [
      'unknown_rule',
      'notifyOnRecommendations',
      '__proto__',
      'constructor',
      'financials',
      '',
    ]) {
      await expect(service.updateRule('biz_1', badId, false)).rejects.toBeInstanceOf(BadRequestException);
    }

    expect(update).not.toHaveBeenCalled();
    expect(upsert).not.toHaveBeenCalled();
  });

  it('returns only { success: true, rule } and never leaks BusinessBlueprint sections (D-233)', async () => {
    const { service, queryRaw, update } = makeHarness({ notifyOnRecommendations: true });

    const res = await service.updateRule('biz_1', 'invoice_reminders', false);

    expect(res).toEqual({
      success: true,
      rule: {
        id: 'invoice_reminders',
        ruleType: 'Auto invoice reminders',
        enabled: false,
      },
    });
    expect(Object.keys(res).sort()).toEqual(['rule', 'success']);
    expect(JSON.stringify(res)).not.toContain('revenueTarget');
    expect(JSON.stringify(res)).not.toContain('financials');
    expect(JSON.stringify(res)).not.toContain('Scale revenue');
    expect(queryRaw).toHaveBeenCalledTimes(1);
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        select: { id: true },
      }),
    );
  });

  it('persists and reads back toggle state for every allowlisted rule (FU-L-095)', async () => {
    const { service } = makeHarness({});

    const initial = await service.getRules('biz_1');
    expect(initial).toHaveLength(KNOWN_AUTOPILOT_RULES.length);
    expect(initial.every((r) => r.enabled === true)).toBe(true);

    for (const rule of KNOWN_AUTOPILOT_RULES) {
      await service.updateRule('biz_1', rule.id, false);
    }

    const afterDisable = await service.getRules('biz_1');
    expect(afterDisable.every((r) => r.enabled === false)).toBe(true);

    await service.updateRule('biz_1', 'low_stock_warnings', true);
    const afterOneEnable = await service.getRules('biz_1');
    expect(afterOneEnable.find((r) => r.id === 'low_stock_warnings')?.enabled).toBe(true);
    expect(afterOneEnable.find((r) => r.id === 'weekly_reports')?.enabled).toBe(false);
  });

  it('preserves unrelated aiPreferences keys and upserts cleanly when blueprint does not exist yet', async () => {
    const { service, upsert, getRow } = makeHarness(null);

    const res = await service.updateRule('biz_1', 'review_requests', false);
    expect(res.success).toBe(true);
    expect(upsert).toHaveBeenCalledTimes(1);
    expect(getRow()?.aiPreferences).toEqual({ review_requests: false });

    const rules = await service.getRules('biz_1');
    expect(rules.find((r) => r.id === 'review_requests')?.enabled).toBe(false);
    expect(rules.find((r) => r.id === 'booking_reminders')?.enabled).toBe(true);
  });
});
