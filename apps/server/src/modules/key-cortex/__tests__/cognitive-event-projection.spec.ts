import { describe, it, expect, vi } from 'vitest';
import {
  evaluateCognitiveEventForReader,
  evaluateEpisodicLogForReader,
  type MemoryReaderContext,
} from '../memory-class-read-projection';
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

describe('P282 evaluateCognitiveEventForReader, evaluateEpisodicLogForReader & CognitiveEventBusService.list fail-closed invariants', () => {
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

  it('withholds personal KEY turn and tool execution events from non-owning members and never lets PERSONAL bypass REVENUE/UNCLASSIFIED or empty ownerUserId mask userId', () => {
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

    // PERSONAL + explicit REVENUE must STILL require revenue:read even for the owning staff member
    const personalRevenue = {
      id: 'ce_pers_rev',
      sourceType: 'key_cortex',
      eventType: 'cortex.turn_completed',
      payload: { userId: 'staff_1', dataClass: 'REVENUE', summary: 'Q4 executive target' },
    };
    expect(evaluateCognitiveEventForReader(personalRevenue, staffOpsCtx).allowed).toBe(false);
    expect(evaluateCognitiveEventForReader(personalRevenue, makeCtx('staff_1', ['revenue'])).allowed).toBe(true);

    // PERSONAL + explicit UNCLASSIFIED must STILL require revenue:read + expenses:read (D-234)
    const personalUnclass = {
      id: 'ce_pers_unclass',
      sourceType: 'crm',
      eventType: 'contact.updated',
      payload: { userId: 'staff_1', dataClass: 'UNCLASSIFIED', summary: 'Opaque note' },
    };
    expect(evaluateCognitiveEventForReader(personalUnclass, staffOpsCtx).allowed).toBe(false);
    expect(
      evaluateCognitiveEventForReader(personalUnclass, makeCtx('staff_1', ['crm', 'revenue', 'expenses'])).allowed,
    ).toBe(true);

    // Empty/whitespace ownerUserId must NOT mask non-empty userId; conflicting owners fail closed
    const emptyOwnerMasked = {
      id: 'ce_empty_owner',
      sourceType: 'crm',
      eventType: 'contact.note',
      payload: { ownerUserId: '   ', userId: 'owner_1', note: 'Owner private note' },
    };
    expect(evaluateCognitiveEventForReader(emptyOwnerMasked, staffOpsCtx).allowed).toBe(false);
    expect(evaluateCognitiveEventForReader(emptyOwnerMasked, ownerCtx).allowed).toBe(true);

    const conflictingOwners = {
      id: 'ce_conflict_owner',
      sourceType: 'crm',
      eventType: 'contact.note',
      payload: { ownerUserId: 'owner_1', userId: 'staff_1', note: 'Conflicting attribution' },
    };
    expect(evaluateCognitiveEventForReader(conflictingOwners, staffOpsCtx).allowed).toBe(false);
    expect(evaluateCognitiveEventForReader(conflictingOwners, ownerCtx).allowed).toBe(false);
  });

  it('evaluateEpisodicLogForReader inspects estimatedImpact for money and secret backstops', () => {
    const moneyImpactLog = {
      id: 'log_money',
      userId: 'staff_1',
      actionType: 'crm_followup',
      description: 'Follow up with lead',
      estimatedImpact: '$84,600 invoice recovery',
    };
    expect(evaluateEpisodicLogForReader(moneyImpactLog, staffOpsCtx).allowed).toBe(false);
    expect(evaluateEpisodicLogForReader(moneyImpactLog, makeCtx('staff_1', ['crm', 'revenue'])).allowed).toBe(true);

    const secretImpactLog = {
      id: 'log_secret',
      userId: 'owner_1',
      actionType: 'crm_followup',
      description: 'Follow up',
      estimatedImpact: 'token sk-proj-ABCDEFGHIJKLMNOP123456',
    };
    expect(evaluateEpisodicLogForReader(secretImpactLog, ownerCtx).allowed).toBe(false);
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
    expect(evaluateCognitiveEventForReader(badScopeArr, ownerCtx).reason).toBe('invalid_module_scope');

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

  it('CognitiveEventBusService.list guards blank businessId, invalid/fractional/Infinity limits, filters SECRET_BEARING without context, and paginates across withheld pages with readerContext', async () => {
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
    expect(await svc.list('   ')).toEqual([]);
    expect(await svc.list('biz_1', { limit: 0 })).toEqual([]);
    expect(await svc.list('biz_1', { limit: 0.5 })).toEqual([]);
    expect(await svc.list('biz_1', { limit: -10 })).toEqual([]);
    expect(await svc.list('biz_1', { limit: Number.NaN })).toEqual([]);
    expect(await svc.list('biz_1', { limit: Number.POSITIVE_INFINITY })).toEqual([]);
    expect(findMany).not.toHaveBeenCalled();

    const noCtxRows = await svc.list('biz_1', { limit: 10 });
    expect(noCtxRows.map((r) => r.id)).toEqual(['ce_ok']);

    // Multi-page pagination with readerContext: page 1 has 50 withheld revenue rows, page 2 has 2 permitted ops rows
    const page1 = Array.from({ length: 50 }, (_, i) => ({
      id: `ce_rev_${i}`,
      sourceType: 'commerce',
      eventType: 'invoice.paid',
      payload: { module: 'revenue', amount: 500 },
      createdAt: new Date(),
    }));
    const page2 = [
      {
        id: 'ce_ops_1',
        sourceType: 'operations',
        eventType: 'task.created',
        payload: { module: 'operations', title: 'Prep 1' },
        createdAt: new Date(),
      },
      {
        id: 'ce_ops_2',
        sourceType: 'operations',
        eventType: 'task.created',
        payload: { module: 'operations', title: 'Prep 2' },
        createdAt: new Date(),
      },
    ];
    const pagedFindMany = vi.fn(async ({ skip = 0 }: any) => (skip === 0 ? page1 : skip === 50 ? page2 : []));
    const pagedSvc = new CognitiveEventBusService({ client: { cognitiveEvent: { findMany: pagedFindMany } } } as any);
    const projected = await pagedSvc.list('biz_1', { limit: 2, readerContext: staffOpsCtx });
    expect(projected.map((r) => r.id)).toEqual(['ce_ops_1', 'ce_ops_2']);
    expect(pagedFindMany).toHaveBeenCalledTimes(2);
    expect(pagedFindMany.mock.calls[0][0].orderBy).toEqual([{ createdAt: 'desc' }, { id: 'desc' }]);
    expect(pagedFindMany.mock.calls[1][0].skip).toBe(50);
  });
});
