import 'reflect-metadata';
import { describe, it, expect, vi } from 'vitest';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { EventStreamController } from '../event-stream/event-stream.controller';
import { EventStreamService, type StreamEnvelope } from '../event-stream/event-stream.service';
import { RealtimeController } from './realtime.controller';
import { RealtimeService } from './realtime.service';
import { CommunicationsController } from '../communications/communications.controller';
import { SupplierController } from '../supplier/supplier.controller';
import { MODULE_SCOPE_KEY, ModuleScopeGuard } from '../../core/auth/module-scope.guard';

function makePrisma(memberships: Record<string, { role: string; permissionScopes: unknown }>) {
  return {
    client: {
      membership: {
        findUnique: vi.fn(async ({ where }: any) => {
          const key = `${where.userId_businessId.userId}:${where.userId_businessId.businessId}`;
          return memberships[key] ?? null;
        }),
      },
    },
  } as any;
}

describe('P314 FG-SEC-READ-CENSUS-SECRETS-SSE: SSE reader-sight isolation & secret-read route scope guards', () => {
  it('EventStreamController filters SSE events per member module sight and fails closed for missing/non-member callers', async () => {
    const streamService = new EventStreamService();
    const prisma = makePrisma({
      'owner_1:biz_1': { role: 'OWNER', permissionScopes: null },
      'staff_ops:biz_1': {
        role: 'STAFF',
        permissionScopes: { operations: 'read', content: 'none', revenue: 'none', expenses: 'none' },
      },
      'staff_none:biz_1': {
        role: 'STAFF',
        permissionScopes: { operations: 'none', content: 'none', revenue: 'none', expenses: 'none' },
      },
    });
    const ctrl = new (EventStreamController as any)(streamService, prisma);

    const ownerEvents: StreamEnvelope[] = [];
    const opsEvents: StreamEnvelope[] = [];
    const noneEvents: StreamEnvelope[] = [];
    const anonEvents: StreamEnvelope[] = [];

    const ownerObs = await ctrl.streamEvents('biz_1', { user: { id: 'owner_1' } });
    const opsObs = await ctrl.streamEvents('biz_1', { user: { id: 'staff_ops' } });
    const noneObs = await ctrl.streamEvents('biz_1', { user: { id: 'staff_none' } });
    const anonObs = await ctrl.streamEvents('biz_1', undefined);

    const subOwner = ownerObs.subscribe((e: StreamEnvelope) => ownerEvents.push(e));
    const subOps = opsObs.subscribe((e: StreamEnvelope) => opsEvents.push(e));
    const subNone = noneObs.subscribe((e: StreamEnvelope) => noneEvents.push(e));
    const subAnon = anonObs.subscribe((e: StreamEnvelope) => anonEvents.push(e));

    streamService.broadcast('biz_1', 'task.assigned', { taskId: 't1', taskType: 'ops' });
    streamService.broadcast('biz_1', 'content_request.created', {
      contentRequestId: 'cr1',
      status: 'DRAFT',
      businessGoal: 'Launch campaign',
    });
    streamService.broadcast('biz_1', 'anomaly.detected', {
      actorId: 'u1',
      anomalyType: 'revenue_spike',
      details: { invoiceAmount: '$84,600 overdue' },
    });
    streamService.broadcast('biz_1', 'unknown.future_event', { secret: 'nope' });

    // Owner sees task, content_request, and revenue anomaly (still denies unknown unmapped event types fail-closed)
    expect(ownerEvents.map((e) => e.data.type)).toEqual([
      'task.assigned',
      'content_request.created',
      'anomaly.detected',
    ]);

    // STAFF with operations:read only sees task.assigned — never content_request or money-tainted anomaly
    expect(opsEvents.map((e) => e.data.type)).toEqual(['task.assigned']);
    expect(JSON.stringify(opsEvents)).not.toContain('84,600');
    expect(JSON.stringify(opsEvents)).not.toContain('Launch campaign');

    // STAFF with all-none scopes and unauthenticated callers receive zero events
    expect(noneEvents).toEqual([]);
    expect(anonEvents).toEqual([]);

    // Unsubscribing cleans up all subscriber subjects (no leak)
    subOwner.unsubscribe();
    subOps.unsubscribe();
    subNone.unsubscribe();
    subAnon.unsubscribe();
    expect(streamService.getConnectionCount('biz_1')).toBe(0);
  });

  it('RealtimeController filters SSE events per member module sight (flow, command, revenue/money) and strips internal requiredModule', async () => {
    const realtimeService = new RealtimeService();
    const prisma = makePrisma({
      'owner_1:biz_1': { role: 'OWNER', permissionScopes: null },
      'staff_ops:biz_1': {
        role: 'STAFF',
        permissionScopes: { operations: 'read', automations: 'none', revenue: 'none', crm: 'read' },
      },
      'staff_auto:biz_1': {
        role: 'STAFF',
        permissionScopes: { operations: 'none', automations: 'read', revenue: 'none' },
      },
    });
    const ctrl = new (RealtimeController as any)(realtimeService, prisma);

    const ownerWire: Array<Record<string, unknown>> = [];
    const opsWire: Array<Record<string, unknown>> = [];
    const autoWire: Array<Record<string, unknown>> = [];
    const anonWire: Array<Record<string, unknown>> = [];

    const ownerObs = await ctrl.events('biz_1', { user: { id: 'owner_1' } });
    const opsObs = await ctrl.events('biz_1', { user: { id: 'staff_ops' } });
    const autoObs = await ctrl.events('biz_1', { user: { id: 'staff_auto' } });
    const anonObs = await ctrl.events('biz_1', undefined);

    const s1 = ownerObs.subscribe((m: MessageEvent) => ownerWire.push(JSON.parse(String(m.data))));
    const s2 = opsObs.subscribe((m: MessageEvent) => opsWire.push(JSON.parse(String(m.data))));
    const s3 = autoObs.subscribe((m: MessageEvent) => autoWire.push(JSON.parse(String(m.data))));
    const s4 = anonObs.subscribe((m: MessageEvent) => anonWire.push(JSON.parse(String(m.data))));

    realtimeService.emit({
      businessId: 'biz_1',
      type: 'command.created',
      payload: { id: 'cmd_ops', title: 'Review studio checklist', status: 'OPEN', category: 'ops' },
      requiredModule: 'operations',
    } as any);
    realtimeService.emit({
      businessId: 'biz_1',
      type: 'command.created',
      payload: { id: 'cmd_rev', title: 'Collect $84,600 invoice', status: 'OPEN', category: 'billing' },
      requiredModule: 'revenue',
    } as any);
    realtimeService.emit({
      businessId: 'biz_1',
      type: 'flow.run_started',
      payload: { runId: 'run_1', flowId: 'flow_1', status: 'RUNNING' },
    });
    realtimeService.emit({
      businessId: 'biz_1',
      type: 'unmapped.secret_event',
      payload: { data: 'should-not-pass' },
    });

    // Owner sees command_ops, command_rev, and flow.run_started, with internal requiredModule stripped
    expect(ownerWire.map((e) => e.type)).toEqual(['command.created', 'command.created', 'flow.run_started']);
    expect(ownerWire.every((e) => !('requiredModule' in e))).toBe(true);

    // STAFF with operations:read + revenue:none + automations:none sees ONLY cmd_ops
    expect(opsWire.map((e) => (e.payload as any).id)).toEqual(['cmd_ops']);
    expect(JSON.stringify(opsWire)).not.toContain('84,600');
    expect(JSON.stringify(opsWire)).not.toContain('run_1');

    // STAFF with automations:read + operations:none sees ONLY flow.run_started
    expect(autoWire.map((e) => e.type)).toEqual(['flow.run_started']);

    // Unauthenticated / missing user receives nothing
    expect(anonWire).toEqual([]);

    s1.unsubscribe();
    s2.unsubscribe();
    s3.unsubscribe();
    s4.unsubscribe();
  });

  it('CommunicationsController secret-bearing GET routes enforce ModuleScopeGuard + content:read', () => {
    for (const method of ['listConnections', 'getConnection', 'getContent'] as const) {
      const fn = CommunicationsController.prototype[method];
      const guards = Reflect.getMetadata(GUARDS_METADATA, fn) ?? [];
      const scope = Reflect.getMetadata(MODULE_SCOPE_KEY, fn);
      expect(guards, `CommunicationsController.${method} missing ModuleScopeGuard`).toContain(ModuleScopeGuard);
      expect(scope, `CommunicationsController.${method} missing content:read scope`).toEqual({
        module: 'content',
        minLevel: 'read',
      });
    }
  });

  it('SupplierController secret-bearing GET routes enforce ModuleScopeGuard + storefront:read', () => {
    for (const method of ['getSupplierProduct', 'getProductSourceLinks'] as const) {
      const fn = SupplierController.prototype[method];
      const guards = Reflect.getMetadata(GUARDS_METADATA, fn) ?? [];
      const scope = Reflect.getMetadata(MODULE_SCOPE_KEY, fn);
      expect(guards, `SupplierController.${method} missing ModuleScopeGuard`).toContain(ModuleScopeGuard);
      expect(scope, `SupplierController.${method} missing storefront:read scope`).toEqual({
        module: 'storefront',
        minLevel: 'read',
      });
    }
  });
});
