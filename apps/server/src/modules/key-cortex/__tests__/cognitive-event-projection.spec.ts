import { describe, it, expect, vi } from 'vitest';
import { evaluateCognitiveEventForReader, type MemoryReaderContext } from '../memory-class-read-projection';
import { CognitiveEventBusService } from '../cognitive-event-bus.service';
import type { CanonicalModule } from '../../../core/authority/module-vocabulary';

function makeCtx(reader: string | null, allowed: CanonicalModule[]): MemoryReaderContext {
  const set = new Set<string>(allowed);
  return {
    reader,
    sight: (mod) => set.has(mod),
  };
}

const ALL_MODULES: CanonicalModule[] = [
  'crm',
  'revenue',
  'bookings',
  'projects',
  'content',
  'expenses',
  'automations',
  'storefront',
  'settings',
  'ai',
  'team',
  'analytics',
  'operations',
  'connect',
];

describe('P282 evaluateCognitiveEventForReader & CognitiveEventBusService.list fail-closed invariants', () => {
  const ownerCtx = makeCtx('owner_1', ALL_MODULES);
  const staffOpsCtx = makeCtx('staff_1', ['operations', 'crm']);
  const staffExpCtx = makeCtx('staff_exp', ['expenses']);
  const anonCtx = makeCtx(null, []);

  it('withholds UNCLASSIFIED opaque events from restricted and memberless readers (D-234)', () => {
    const opaqueRow = {
      id: 'ce_opaque',
      sourceType: 'temporal_flow',
      eventType: 'risk.detected',
      payload: { summary: 'Opaque signal' },
    };
    expect(evaluateCognitiveEventForReader(opaqueRow, staffOpsCtx).allowed).toBe(false);
    expect(evaluateCognitiveEventForReader(opaqueRow, anonCtx).allowed).toBe(false);
    expect(evaluateCognitiveEventForReader(opaqueRow, ownerCtx).allowed).toBe(true);
  });

  it('withholds personal KEY turn and tool execution events from non-owning members (E-MEMBER)', () => {
    const turnOwnedByOwner = {
      id: 'ce_turn',
      sourceType: 'key_cortex',
      eventType: 'cortex.turn_completed',
      payload: { userId: 'owner_1', responseText: 'Private owner strategy' },
    };
    expect(evaluateCognitiveEventForReader(turnOwnedByOwner, staffOpsCtx).allowed).toBe(false);
    expect(evaluateCognitiveEventForReader(turnOwnedByOwner, anonCtx).allowed).toBe(false);
    expect(evaluateCognitiveEventForReader(turnOwnedByOwner, ownerCtx).allowed).toBe(true);

    const unattributedTool = {
      id: 'ce_tool',
      sourceType: 'key_cortex',
      eventType: 'tool.executed',
      payload: { toolName: 'crm_create_contact' },
    };
    expect(evaluateCognitiveEventForReader(unattributedTool, staffOpsCtx).allowed).toBe(false);
    expect(evaluateCognitiveEventForReader(unattributedTool, ownerCtx).allowed).toBe(false);
  });

  it('fails closed on explicit SECRET_BEARING, invalid payload.dataClass, and invalid payload.module/moduleScope', () => {
    const secretMarked = {
      id: 'ce_sec',
      sourceType: 'operations',
      eventType: 'task.created',
      payload: { module: 'operations', dataClass: 'SECRET_BEARING', title: 'OAuth handoff' },
    };
    expect(evaluateCognitiveEventForReader(secretMarked, ownerCtx).allowed).toBe(false);

    const badMod = {
      id: 'ce_badmod',
      sourceType: 'operations',
      eventType: 'task.created',
      payload: { module: 'board_exec' },
    };
    expect(evaluateCognitiveEventForReader(badMod, ownerCtx).allowed).toBe(false);
    expect(evaluateCognitiveEventForReader(badMod, ownerCtx).reason).toBe('invalid_module_scope');

    const badScopeArr = {
      id: 'ce_badarr',
      sourceType: 'operations',
      eventType: 'task.created',
      payload: { moduleScope: ['operations', 'not_a_module'] },
    };
    expect(evaluateCognitiveEventForReader(badScopeArr, ownerCtx).allowed).toBe(false);
    const badDataClass = {
      id: 'ce_baddc',
      sourceType: 'operations',
      eventType: 'task.created',
      payload: { module: 'operations', dataClass: 'NOT_A_CLASS' },
    };
    expect(evaluateCognitiveEventForReader(badDataClass, ownerCtx).allowed).toBe(false);
    expect(evaluateCognitiveEventForReader(badDataClass, ownerCtx).reason).toBe('invalid_data_class');
  });

  it('allows pure expenses events (vendor/receipt) to expenses:read-only readers without forcing revenue:read, while denying revenue-only readers', () => {
    const staffRevOnlyCtx = makeCtx('staff_rev', ['revenue']);
    const expRow = {
      id: 'ce_exp',
      sourceType: 'vendor',
      eventType: 'receipt.uploaded',
      payload: { module: 'expenses', category: 'utilities', vendorName: 'Acme Power' },
    };
    expect(evaluateCognitiveEventForReader(expRow, staffExpCtx).allowed).toBe(true);
    expect(evaluateCognitiveEventForReader(expRow, staffRevOnlyCtx).allowed).toBe(false);
    expect(evaluateCognitiveEventForReader(expRow, staffOpsCtx).allowed).toBe(false);
  });

  it('CognitiveEventBusService.list guards empty businessId, invalid limits, and filters payload.dataClass=SECRET_BEARING without readerContext', async () => {
    const findMany = vi.fn().mockResolvedValue([
      {
        id: 'ce_s',
        sourceType: 'operations',
        eventType: 'task.created',
        payload: { dataClass: 'SECRET_BEARING', title: 'Hidden' },
        createdAt: new Date(),
      },
      {
        id: 'ce_ok',
        sourceType: 'operations',
        eventType: 'task.created',
        payload: { module: 'operations', title: 'Visible' },
        createdAt: new Date(),
      },
    ]);
    const svc = new CognitiveEventBusService({ client: { cognitiveEvent: { findMany } } } as any);

    expect(await svc.list('')).toEqual([]);
    expect(await svc.list('biz_1', { limit: 0 })).toEqual([]);
    expect(await svc.list('biz_1', { limit: -10 })).toEqual([]);
    expect(await svc.list('biz_1', { limit: Number.NaN })).toEqual([]);
    expect(findMany).not.toHaveBeenCalled();

    const noCtxRows = await svc.list('biz_1', { limit: 10 });
    expect(noCtxRows.map((r) => r.id)).toEqual(['ce_ok']);
  });
});
