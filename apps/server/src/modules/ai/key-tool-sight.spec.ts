/**
 * KEY-TOOL-DOMAIN-HIDE (RND-I-KEY-SURFACE packet 1, sections 4 and I-2, I-6; D-388).
 *
 *   [KTS-01] (d) `v1ModuleSight` reads the entry and the business's records and settings only: a synthetic module
 *            entry (no real module key) with `legacyAccess: 'read-write'` is `full` on the legacy list, one with the
 *            default is `read`, one with a `switch` is `full` when that setting is exactly true; anything else `off`.
 *   [KTS-02] (d) the list carries those facts: the store is `read-write` (D-263) and the Advanced CRM module names
 *            the `advancedCrm` switch (D-150); no other entry does either, so no code names a module to decide.
 *   [KTS-03] the tool rule: `off` refuses every tool of the module, `read` keeps declared reads only, `full` keeps
 *            all; the unconditional removals and the argument gates hold whatever the sight.
 *   [KTS-04] (e) the legacy-list read fails (or the settings read fails): the whole answer is fail-closed (no
 *            legacy modules, every switch off), the resolver does not throw, and the failure is not cached.
 *   [KTS-05] (I-6) the legacy list is cached per database client for the stated TTL and dropped by
 *            `invalidateKeyToolSight`; the settings are read on every resolution.
 *   [KTS-06] a proposal-shaped invocation is judged by every tool name it carries (a nested wrapper included).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { V1_HIDDEN_MODULES, v1ModuleSight, type V1HiddenModule } from '@keyflow/shared';
import {
  CARRIED_SIGHT_MAX_AGE_MS,
  LEGACY_LIST_TTL_MS,
  invalidateKeyToolSight,
  isKeyToolSightFresh,
  keyToolSightFor,
  keyToolSightFrom,
  keyToolSightInvocationRefusal,
  resolveKeyToolSight,
  toolSightCarriedBy,
} from './key-tool-sight';
import { v1ToolSightRefusal, V1_TOOL_UNAVAILABLE_MESSAGE } from './v1-tool-allowlist';
import { getToolByName } from './flow-tool-registry';
import type { PrismaService } from '../../core/prisma/prisma.service';

const synthetic = (extra: Partial<V1HiddenModule>): V1HiddenModule => ({
  key: 'synthetic_module',
  label: 'Synthetic',
  treatment: 'defer-v1plus',
  rulings: [],
  routes: [],
  tables: [],
  keyTools: [],
  ...extra,
});

function prismaDouble(metaData: Record<string, unknown> | Error = {}) {
  return {
    client: {
      business: {
        findUnique: vi.fn(async () => {
          if (metaData instanceof Error) throw metaData;
          return { metaData };
        }),
      },
    },
  } as unknown as PrismaService;
}

afterEach(() => {
  vi.useRealTimers();
});

describe('KEY-TOOL-DOMAIN-HIDE: one sight per business, from its own records and settings', () => {
  it('[KTS-01] (d) v1ModuleSight decides from the entry, the legacy list and the settings, with no module key in code', () => {
    const readWrite = synthetic({ legacyAccess: 'read-write' });
    const readOnly = synthetic({});
    const switched = synthetic({ treatment: 'hide-advanced', switch: 'advancedCrm' });

    expect(v1ModuleSight(readWrite, { legacyKeys: ['synthetic_module'] })).toBe('full');
    expect(v1ModuleSight(readOnly, { legacyKeys: new Set(['synthetic_module']) })).toBe('read');
    expect(v1ModuleSight(readOnly, { legacyKeys: [] })).toBe('off');
    expect(v1ModuleSight(readWrite, { legacyKeys: ['another_module'] })).toBe('off');

    expect(v1ModuleSight(switched, { legacyKeys: [], settings: { advancedCrm: true } })).toBe('full');
    expect(v1ModuleSight(switched, { legacyKeys: [], settings: { advancedCrm: 'true' } })).toBe('off');
    expect(v1ModuleSight(switched, { legacyKeys: [], settings: { advancedCrm: false } })).toBe('off');
    expect(v1ModuleSight(switched, { legacyKeys: ['synthetic_module'], settings: { advancedCrm: false } })).toBe('read');
    // A setting the entry does not name turns nothing on.
    expect(v1ModuleSight(readOnly, { legacyKeys: [], settings: { advancedCrm: true } })).toBe('off');
  });

  it('[KTS-02] (d) the list holds the legacy access and the switch: the store is read-write, Advanced CRM has the advancedCrm switch, and no other entry carries either', () => {
    const modules = V1_HIDDEN_MODULES as readonly V1HiddenModule[];
    expect(modules.filter((m) => m.legacyAccess === 'read-write').map((m) => m.key)).toEqual(['store']);
    expect(modules.filter((m) => m.switch).map((m) => [m.key, m.switch])).toEqual([['advanced_crm', 'advancedCrm']]);
    // Every switched entry is a hide-advanced one (D-150), and every hide-advanced entry has its switch.
    expect(modules.filter((m) => m.treatment === 'hide-advanced').every((m) => !!m.switch)).toBe(true);
  });

  it('[KTS-03] the tool rule: off refuses all, read keeps declared reads only, full keeps all; removals and argument gates hold for every sight', () => {
    const projects = (V1_HIDDEN_MODULES as readonly V1HiddenModule[]).find((m) => m.keyTools.includes('projects_create_task'))!;
    const reads = projects.keyTools.filter((t) => getToolByName(t)?.effectClass === 'READ');
    const writes = projects.keyTools.filter((t) => getToolByName(t)?.effectClass !== 'READ');
    expect(reads.length).toBeGreaterThan(0);
    expect(writes.length).toBeGreaterThan(0);

    for (const tool of projects.keyTools) expect(v1ToolSightRefusal(tool, () => 'off'), tool).toBe(V1_TOOL_UNAVAILABLE_MESSAGE);
    for (const tool of reads) expect(v1ToolSightRefusal(tool, () => 'read'), tool).toBeNull();
    for (const tool of writes) expect(v1ToolSightRefusal(tool, () => 'read'), tool).toBe(V1_TOOL_UNAVAILABLE_MESSAGE);
    for (const tool of projects.keyTools) expect(v1ToolSightRefusal(tool, () => 'full'), tool).toBeNull();

    // Unconditional removals and argument gates, whatever the sight.
    for (const level of ['off', 'read', 'full'] as const) {
      expect(v1ToolSightRefusal('execute_custom_logic', () => level)).toBe(V1_TOOL_UNAVAILABLE_MESSAGE);
      expect(v1ToolSightRefusal('payroll_approve_run', () => level)).toBe(V1_TOOL_UNAVAILABLE_MESSAGE);
      expect(v1ToolSightRefusal('people_assign_task', () => level, { taskType: 'ProjectTask', taskId: 't' })).toBe(V1_TOOL_UNAVAILABLE_MESSAGE);
      expect(v1ToolSightRefusal('people_assign_task', () => level, { taskType: 'ContactTask', taskId: 't' })).toBeNull();
      expect(v1ToolSightRefusal('reconcile_sweep_statements', () => level, { source: 'drive' })).toBe(V1_TOOL_UNAVAILABLE_MESSAGE);
      expect(v1ToolSightRefusal('reconcile_connect_statement_source', () => level, { driveFolderId: '' })).toBeNull();
      // A v1 core tool is never refused by the sight.
      expect(v1ToolSightRefusal('crm_list_contacts', () => level)).toBeNull();
    }
  });

  it('[KTS-04] RED-BEFORE (e): a failed legacy read or settings read gives the whole fail-closed answer and is not cached', async () => {
    const failing = { getLegacyModules: vi.fn(async () => { throw new Error('statement timeout'); }) };
    const prisma = prismaDouble({ advancedCrm: true });
    const onReadFailure = vi.fn();

    const sight = await resolveKeyToolSight(prisma, 'biz_e1', { legacyModules: failing, onReadFailure });
    expect(sight.failedClosed).toBe(true);
    expect([...sight.legacyKeys]).toEqual([]);
    expect(sight.settings.advancedCrm).toBe(false);
    expect(sight.offered('deals_list')).toBe(false);
    expect(sight.offered('crm_list_contacts')).toBe(true);
    expect(onReadFailure).toHaveBeenCalledWith('legacy-list', expect.any(Error));

    // Not cached: the next resolution reads again.
    const working = { getLegacyModules: vi.fn(async () => ['projects']) };
    const again = await resolveKeyToolSight(prisma, 'biz_e1', { legacyModules: working });
    expect(working.getLegacyModules).toHaveBeenCalledTimes(1);
    expect(again.failedClosed).toBe(false);
    expect(again.offered('projects_list')).toBe(true);

    // The settings read failing is fail-closed too, even with a legacy list in hand.
    const brokenSettings = await resolveKeyToolSight(prismaDouble(new Error('connection reset')), 'biz_e2', {
      legacyModules: { getLegacyModules: vi.fn(async () => ['projects', 'advanced_crm']) },
    });
    expect(brokenSettings.failedClosed).toBe(true);
    expect(brokenSettings.offered('projects_list')).toBe(false);

    // No business, no database: fail-closed, never a throw.
    await expect(resolveKeyToolSight(null, 'biz_e3')).resolves.toMatchObject({ failedClosed: true });
    await expect(resolveKeyToolSight(prisma, '')).resolves.toMatchObject({ failedClosed: true });
  });

  it('[KTS-05] (I-6) the legacy list is cached per database client for the TTL and dropped on invalidation; the settings are read every time', async () => {
    vi.useFakeTimers();
    const prisma = prismaDouble({ advancedCrm: false });
    const reader = { getLegacyModules: vi.fn(async () => ['projects']) };

    await resolveKeyToolSight(prisma, 'biz_c1', { legacyModules: reader });
    await resolveKeyToolSight(prisma, 'biz_c1', { legacyModules: reader });
    expect(reader.getLegacyModules).toHaveBeenCalledTimes(1);
    expect(prisma.client.business.findUnique).toHaveBeenCalledTimes(2);

    // Another database client keeps its own cache.
    const other = prismaDouble({});
    await resolveKeyToolSight(other, 'biz_c1', { legacyModules: reader });
    expect(reader.getLegacyModules).toHaveBeenCalledTimes(2);

    // Invalidation drops it.
    vi.advanceTimersByTime(5);
    invalidateKeyToolSight('biz_c1');
    vi.advanceTimersByTime(5);
    await resolveKeyToolSight(prisma, 'biz_c1', { legacyModules: reader });
    expect(reader.getLegacyModules).toHaveBeenCalledTimes(3);

    // The TTL drops it.
    vi.advanceTimersByTime(LEGACY_LIST_TTL_MS);
    await resolveKeyToolSight(prisma, 'biz_c1', { legacyModules: reader });
    expect(reader.getLegacyModules).toHaveBeenCalledTimes(4);

    // A shrunk answer is seen after invalidation: the module goes off.
    reader.getLegacyModules.mockResolvedValueOnce([]);
    vi.advanceTimersByTime(5);
    invalidateKeyToolSight('biz_c1');
    vi.advanceTimersByTime(5);
    const shrunk = await resolveKeyToolSight(prisma, 'biz_c1', { legacyModules: reader });
    expect(shrunk.offered('projects_list')).toBe(false);
  });

  it('[KTS-06] a proposal-shaped invocation is judged by every tool name it carries', async () => {
    const sight = keyToolSightFrom('biz_i', ['projects'], {});
    expect(sight.invocationRefusal('projects_list', {})).toBeNull();
    expect(sight.invocationRefusal('projects_create_task', {})).toBe(V1_TOOL_UNAVAILABLE_MESSAGE);
    expect(sight.invocationRefusal('EXECUTE_TOOL', { toolName: 'helpdesk_create_ticket' })).toBe(V1_TOOL_UNAVAILABLE_MESSAGE);
    expect(sight.invocationRefusal('cortex.execute_tool', { params: { tool: 'deals_create' } })).toBe(V1_TOOL_UNAVAILABLE_MESSAGE);
    expect(sight.invocationRefusal('EXECUTE_TOOL', { toolName: 'crm_add_task' })).toBeNull();

    // Without a hidden-module name nothing is read.
    const prisma = prismaDouble({});
    await expect(keyToolSightInvocationRefusal(prisma, 'biz_i', 'EXECUTE_TOOL', { toolName: 'crm_add_task' })).resolves.toBeNull();
    expect(prisma.client.business.findUnique).not.toHaveBeenCalled();
  });

  it('[KTS-07] (FU-KTDH-PHONE-SIGHT-AGE) carried sights expire after CARRIED_SIGHT_MAX_AGE_MS and on invalidation', async () => {
    vi.useFakeTimers();
    const prisma = prismaDouble({ advancedCrm: false });
    const reader = { getLegacyModules: vi.fn(async () => ['projects']) };

    const carried = keyToolSightFrom('biz_age_1', ['projects'], { advancedCrm: true });
    expect(typeof carried.resolvedAt).toBe('number');
    expect(isKeyToolSightFresh(carried, 'biz_age_1')).toBe(true);
    expect(isKeyToolSightFresh(carried, 'biz_other')).toBe(false);

    // Within max age, keyToolSightFor reuses carried sight without touching DB, and toolSightCarriedBy returns it.
    vi.advanceTimersByTime(CARRIED_SIGHT_MAX_AGE_MS - 1);
    expect(toolSightCarriedBy({ toolSight: carried }, 'biz_age_1')).toBe(carried);
    const reused = await keyToolSightFor(prisma, 'biz_age_1', carried, { legacyModules: reader });
    expect(reused).toBe(carried);
    expect(prisma.client.business.findUnique).not.toHaveBeenCalled();

    // At/past CARRIED_SIGHT_MAX_AGE_MS, carried sight is stale: toolSightCarriedBy returns null and keyToolSightFor re-resolves.
    vi.advanceTimersByTime(1);
    expect(isKeyToolSightFresh(carried, 'biz_age_1')).toBe(false);
    expect(toolSightCarriedBy({ toolSight: carried }, 'biz_age_1')).toBeNull();
    const refreshed = await keyToolSightFor(prisma, 'biz_age_1', carried, { legacyModules: reader });
    expect(refreshed).not.toBe(carried);
    expect(refreshed.offered('deals_create')).toBe(false);
    expect(prisma.client.business.findUnique).toHaveBeenCalledTimes(1);

    // Invalidation immediately expires a fresh carried sight even before CARRIED_SIGHT_MAX_AGE_MS elapses.
    const fresh = keyToolSightFrom('biz_age_2', ['projects'], { advancedCrm: true });
    expect(isKeyToolSightFresh(fresh, 'biz_age_2')).toBe(true);
    vi.advanceTimersByTime(5);
    invalidateKeyToolSight('biz_age_2');
    expect(isKeyToolSightFresh(fresh, 'biz_age_2')).toBe(false);
    expect(toolSightCarriedBy({ toolSight: fresh }, 'biz_age_2')).toBeNull();
    vi.advanceTimersByTime(5);
    const afterInv = await keyToolSightFor(prisma, 'biz_age_2', fresh, { legacyModules: reader });
    expect(afterInv).not.toBe(fresh);

    // Unstamped carried sights (missing resolvedAt) fail closed as stale so they are always re-resolved.
    const unstamped = { ...fresh, resolvedAt: undefined };
    expect(isKeyToolSightFresh(unstamped, 'biz_age_2')).toBe(false);
    expect(toolSightCarriedBy({ toolSight: unstamped }, 'biz_age_2')).toBeNull();

    // Cached legacy list carries its original readAt into resolvedAt (cannot stretch TTL past CARRIED_SIGHT_MAX_AGE_MS).
    const cachePrisma = prismaDouble({});
    const cacheReader = { getLegacyModules: vi.fn(async () => ['projects']) };
    const firstResolved = await resolveKeyToolSight(cachePrisma, 'biz_age_cache', { legacyModules: cacheReader });
    vi.advanceTimersByTime(CARRIED_SIGHT_MAX_AGE_MS - 5_000);
    const cachedResolved = await resolveKeyToolSight(cachePrisma, 'biz_age_cache', { legacyModules: cacheReader });
    expect(cacheReader.getLegacyModules).toHaveBeenCalledTimes(1);
    expect(cachedResolved.resolvedAt).toBe(firstResolved.resolvedAt);
    vi.advanceTimersByTime(5_000);
    expect(isKeyToolSightFresh(cachedResolved, 'biz_age_cache')).toBe(false);

    // Invalidation occurring while resolveKeyToolSight is in flight triggers a retry so post-invalidation state is returned.
    const racePrisma = prismaDouble({});
    let raceCalls = 0;
    const raceReader = {
      getLegacyModules: vi.fn(async () => {
        raceCalls += 1;
        if (raceCalls === 1) {
          vi.advanceTimersByTime(5);
          invalidateKeyToolSight('biz_age_race');
          vi.advanceTimersByTime(5);
          return ['projects'];
        }
        return [];
      }),
    };
    const postRace = await resolveKeyToolSight(racePrisma, 'biz_age_race', { legacyModules: raceReader });
    expect(raceReader.getLegacyModules).toHaveBeenCalledTimes(2);
    expect(postRace.offered('projects_list')).toBe(false);
    expect(isKeyToolSightFresh(postRace, 'biz_age_race')).toBe(true);

    // Case 1 (review): cached legacy list expires while the settings query is in flight -> retries once and reads fresh legacy list.
    const expiryLegacyCalls = vi.fn<() => Promise<string[]>>()
      .mockResolvedValueOnce(['projects'])
      .mockResolvedValueOnce([]);
    const expirySettingsFind = vi.fn()
      .mockResolvedValueOnce({ metaData: {} })
      .mockImplementationOnce(async () => {
        vi.advanceTimersByTime(5_000);
        return { metaData: {} };
      })
      .mockResolvedValueOnce({ metaData: {} });
    const expiryPrisma = { client: { business: { findUnique: expirySettingsFind } } } as unknown as PrismaService;
    await resolveKeyToolSight(expiryPrisma, 'biz_age_expiry_inflight', { legacyModules: { getLegacyModules: expiryLegacyCalls } });
    vi.advanceTimersByTime(CARRIED_SIGHT_MAX_AGE_MS - 2_000);
    const afterExpiry = await resolveKeyToolSight(expiryPrisma, 'biz_age_expiry_inflight', {
      legacyModules: { getLegacyModules: expiryLegacyCalls },
    });
    expect(expiryLegacyCalls).toHaveBeenCalledTimes(2);
    expect(afterExpiry.offered('projects_list')).toBe(false);
    expect(isKeyToolSightFresh(afterExpiry, 'biz_age_expiry_inflight')).toBe(true);

    // Case 2 (review): another invalidation occurs during the single retry -> fails closed instead of returning a stale sight.
    const doubleInvPrisma = prismaDouble({});
    let doubleInvCalls = 0;
    const doubleInvReader = {
      getLegacyModules: vi.fn(async () => {
        doubleInvCalls += 1;
        vi.advanceTimersByTime(5);
        invalidateKeyToolSight('biz_age_double_inv');
        vi.advanceTimersByTime(5);
        return ['projects'];
      }),
    };
    const doubleInvSight = await resolveKeyToolSight(doubleInvPrisma, 'biz_age_double_inv', { legacyModules: doubleInvReader });
    expect(doubleInvCalls).toBe(2);
    expect(doubleInvSight.failedClosed).toBe(true);
    expect(doubleInvSight.offered('projects_list')).toBe(false);
  });
});
