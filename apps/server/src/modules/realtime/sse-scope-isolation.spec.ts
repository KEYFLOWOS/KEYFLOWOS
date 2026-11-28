import 'reflect-metadata';
import { describe, it, expect, vi } from 'vitest';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { EventStreamController } from '../event-stream/event-stream.controller';
import { EventStreamService, type StreamEnvelope } from '../event-stream/event-stream.service';
import { RealtimeController } from './realtime.controller';
import { RealtimeService, resolveCommandSourceModules } from './realtime.service';
import { CommandService } from '../command/command.service';
import { CommunicationsController } from '../communications/communications.controller';
import { SupplierController } from '../supplier/supplier.controller';
import {
  stripConnectionSecrets,
  stripDestinationSecrets,
} from '../communications/channel-secret-redaction';
import { backstopTextStatesMoney } from '../key-cortex/memory-class-read-projection';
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

const flushAsync = () => new Promise<void>((resolve) => setTimeout(resolve, 25));

describe('P314 FG-SEC-READ-CENSUS-SECRETS-SSE: SSE reader-sight isolation, dynamic revocation, secret-read guards & redaction', () => {
  it('EventStreamController enforces per-module task/evidence/anomaly/content sight, universal secret & expense backstops, cross-business isolation, mid-stream revocation, lazy subscribe, and circular-payload resilience', async () => {
    const streamService = new EventStreamService();
    const memberships: Record<string, { role: string; permissionScopes: unknown }> = {
      'owner_1:biz_1': { role: 'OWNER', permissionScopes: null },
      'staff_ops_crm:biz_1': {
        role: 'STAFF',
        permissionScopes: {
          operations: 'read',
          crm: 'read',
          projects: 'none',
          automations: 'none',
          content: 'none',
          revenue: 'none',
          expenses: 'none',
        },
      },
      'staff_rev_no_exp:biz_1': {
        role: 'STAFF',
        permissionScopes: {
          operations: 'read',
          crm: 'read',
          revenue: 'read',
          expenses: 'none',
        },
      },
      'staff_none:biz_1': {
        role: 'STAFF',
        permissionScopes: { operations: 'none', content: 'none', revenue: 'none', expenses: 'none' },
      },
    };
    const prisma = makePrisma(memberships);
    const ctrl = new (EventStreamController as any)(streamService, prisma);

    // Lazy subscription: creating the Observable without subscribing leaks 0 subjects
    const unsubscribedObs = ctrl.streamEvents('biz_1', { user: { id: 'owner_1' } });
    expect(streamService.getConnectionCount('biz_1')).toBe(0);
    void unsubscribedObs;

    // Default omitted predicate fails closed (0 events delivered)
    const defaultClosedEvents: StreamEnvelope[] = [];
    const defaultSub = streamService.subscribe('biz_1').observable.subscribe((e) => defaultClosedEvents.push(e));

    const ownerEvents: StreamEnvelope[] = [];
    const opsCrmEvents: StreamEnvelope[] = [];
    const revNoExpEvents: StreamEnvelope[] = [];
    const noneEvents: StreamEnvelope[] = [];
    const malformedUserEvents: StreamEnvelope[] = [];

    const subOwner = ctrl.streamEvents('biz_1', { user: { id: 'owner_1' } }).subscribe((e: StreamEnvelope) => ownerEvents.push(e));
    const subOpsCrm = ctrl.streamEvents('biz_1', { user: { id: 'staff_ops_crm' } }).subscribe((e: StreamEnvelope) => opsCrmEvents.push(e));
    const subRevNoExp = ctrl.streamEvents('biz_1', { user: { id: 'staff_rev_no_exp' } }).subscribe((e: StreamEnvelope) => revNoExpEvents.push(e));
    const subNone = ctrl.streamEvents('biz_1', { user: { id: 'staff_none' } }).subscribe((e: StreamEnvelope) => noneEvents.push(e));
    const subBlank = ctrl.streamEvents('biz_1', { user: { id: '   ' } }).subscribe((e: StreamEnvelope) => malformedUserEvents.push(e));
    const subNum = ctrl.streamEvents('biz_1', { user: { id: 123 as any } }).subscribe((e: StreamEnvelope) => malformedUserEvents.push(e));
    const subAnon = ctrl.streamEvents('biz_1', undefined).subscribe((e: StreamEnvelope) => malformedUserEvents.push(e));

    // Cross-business event for biz_2 must NEVER reach biz_1 subscribers
    streamService.broadcast('biz_2', 'task.assigned', { taskId: 't_other_biz', taskType: 'ContactTask' });

    // Permitted task.assigned for ContactTask (requires operations + crm)
    streamService.broadcast('biz_1', 'task.assigned', { taskId: 't_crm', taskType: 'ContactTask' });
    // ProjectTask requires operations + projects (must NOT leak to staff_ops_crm)
    streamService.broadcast('biz_1', 'task.assigned', { taskId: 't_proj', taskType: 'ProjectTask' });
    // task.transferred requires crm + projects + automations (must NOT leak to staff_ops_crm)
    streamService.broadcast('biz_1', 'task.transferred', { fromId: 'u1', toId: 'u2', count: 1 });
    // evidence.verified with ContactTask linkedType -> visible to ops+crm; without linkedType -> OWNER only
    streamService.broadcast('biz_1', 'evidence.verified', { evidenceId: 'ev_crm', linkedType: 'ContactTask' });
    streamService.broadcast('biz_1', 'evidence.verified', { evidenceId: 'ev_opaque' });
    // content_request -> content:read only
    streamService.broadcast('biz_1', 'content_request.created', {
      contentRequestId: 'cr1',
      status: 'DRAFT',
      businessGoal: 'Launch campaign',
    });
    // Revenue anomaly -> requires revenue:read
    streamService.broadcast('biz_1', 'anomaly.detected', {
      actorId: 'u1',
      anomalyType: 'revenue_spike',
      details: { entityType: 'Invoice', invoiceAmount: '$84,600 overdue' },
    });
    // Expense-tainted anomaly (bill/vendor/utilities) -> requires expenses:read (blocked for staff_rev_no_exp!)
    streamService.broadcast('biz_1', 'anomaly.detected', {
      actorId: 'u1',
      anomalyType: 'vendor_spike',
      details: { entityType: 'Contact', summary: 'Utility vendor bill receipt jumped' },
    });
    // Permitted event carrying a real secret pattern -> unconditionally dropped EVEN FOR OWNER
    streamService.broadcast('biz_1', 'task.assigned', {
      taskId: 't_secret',
      taskType: 'ContactTask',
      note: 'leaked key sk_live_ABCDEFGHIJKLMNOP123456',
    });
    streamService.broadcast('biz_1', 'task.assigned', {
      taskId: 't_enc',
      taskType: 'ContactTask',
      note: 'enc:v1:deadbeef1234567890abcdef',
    });
    // Circular payload -> dropped fail-closed WITHOUT terminating the stream
    const circular: Record<string, unknown> = { taskId: 't_circ', taskType: 'ContactTask' };
    circular.self = circular;
    streamService.broadcast('biz_1', 'task.assigned', circular);
    // Subsequent valid event AFTER circular payload proves the stream stayed alive
    streamService.broadcast('biz_1', 'task.assigned', { taskId: 't_after_circ', taskType: 'ContactTask' });
    // Unknown event type -> denied fail-closed even for OWNER
    streamService.broadcast('biz_1', 'unknown.future_event', { note: 'opaque' });

    await flushAsync();

    // Mid-stream revocation: downgrade staff_ops_crm -> operations: 'none', then emit another ContactTask
    memberships['staff_ops_crm:biz_1'] = {
      role: 'STAFF',
      permissionScopes: { operations: 'none', crm: 'none' },
    };
    streamService.broadcast('biz_1', 'task.assigned', { taskId: 't_after_revoke', taskType: 'ContactTask' });
    await flushAsync();

    // Owner receives all valid non-secret biz_1 events (never secret patterns, never biz_2, never unknown, never circular)
    expect(ownerEvents.map((e) => `${e.data.type}:${(e.data.payload as any).taskId ?? (e.data.payload as any).evidenceId ?? (e.data.payload as any).contentRequestId ?? (e.data.payload as any).anomalyType ?? 'x'}`)).toEqual([
      'task.assigned:t_crm',
      'task.assigned:t_proj',
      'task.transferred:x',
      'evidence.verified:ev_crm',
      'evidence.verified:ev_opaque',
      'content_request.created:cr1',
      'anomaly.detected:revenue_spike',
      'anomaly.detected:vendor_spike',
      'task.assigned:t_after_circ',
      'task.assigned:t_after_revoke',
    ]);
    expect(JSON.stringify(ownerEvents)).not.toContain('sk_live_');
    expect(JSON.stringify(ownerEvents)).not.toContain('enc:v1:');
    expect(JSON.stringify(ownerEvents)).not.toContain('t_other_biz');

    // staff_ops_crm sees ONLY ContactTask + ev_crm + t_after_circ (NOT ProjectTask, NOT transferred, NOT ev_opaque, NOT content, NOT revenue/expense anomalies, NOT t_after_revoke!)
    expect(opsCrmEvents.map((e) => `${e.data.type}:${(e.data.payload as any).taskId ?? (e.data.payload as any).evidenceId}`)).toEqual([
      'task.assigned:t_crm',
      'evidence.verified:ev_crm',
      'task.assigned:t_after_circ',
    ]);

    // staff_rev_no_exp (revenue:read, expenses:none) sees revenue_spike but NOT vendor_spike (expense backstop)
    expect(revNoExpEvents.some((e) => (e.data.payload as any).anomalyType === 'revenue_spike')).toBe(true);
    expect(revNoExpEvents.some((e) => (e.data.payload as any).anomalyType === 'vendor_spike')).toBe(false);

    // Default omitted predicate, all-none STAFF, and malformed/missing users receive 0 events
    expect(defaultClosedEvents).toEqual([]);
    expect(noneEvents).toEqual([]);
    expect(malformedUserEvents).toEqual([]);

    // Unsubscribing cleans up all subscriber subjects
    defaultSub.unsubscribe();
    subOwner.unsubscribe();
    subOpsCrm.unsubscribe();
    subRevNoExp.unsubscribe();
    subNone.unsubscribe();
    subBlank.unsubscribe();
    subNum.unsubscribe();
    subAnon.unsubscribe();
    expect(streamService.getConnectionCount('biz_1')).toBe(0);
  });

  it('RealtimeController enforces normalized requiredModules, flow.* money/expense backstops, secret defense, cross-business isolation, mid-stream revocation, circular resilience, and real CommandService wiring', async () => {
    const realtimeService = new RealtimeService();
    const memberships: Record<string, { role: string; permissionScopes: unknown }> = {
      'owner_1:biz_1': { role: 'OWNER', permissionScopes: null },
      'staff_ops:biz_1': {
        role: 'STAFF',
        permissionScopes: {
          operations: 'read',
          automations: 'none',
          revenue: 'none',
          expenses: 'none',
          content: 'none',
          bookings: 'none',
          crm: 'read',
        },
      },
      'staff_auto_no_fin:biz_1': {
        role: 'STAFF',
        permissionScopes: { operations: 'none', automations: 'read', revenue: 'none', expenses: 'none' },
      },
      'staff_ops_rev_no_exp:biz_1': {
        role: 'STAFF',
        permissionScopes: { operations: 'read', automations: 'none', revenue: 'read', expenses: 'none' },
      },
    };
    const prisma = makePrisma(memberships);
    const ctrl = new (RealtimeController as any)(realtimeService, prisma);

    // Default omitted predicate fails closed
    const defaultClosed: MessageEvent[] = [];
    const defaultSub = realtimeService.streamForBusiness('biz_1').subscribe((m) => defaultClosed.push(m));

    const ownerWire: Array<Record<string, unknown>> = [];
    const opsWire: Array<Record<string, unknown>> = [];
    const autoWire: Array<Record<string, unknown>> = [];
    const opsRevNoExpWire: Array<Record<string, unknown>> = [];
    const badUserWire: Array<Record<string, unknown>> = [];

    const s1 = ctrl.events('biz_1', { user: { id: 'owner_1' } }).subscribe((m: MessageEvent) => ownerWire.push(JSON.parse(String(m.data))));
    const s2 = ctrl.events('biz_1', { user: { id: 'staff_ops' } }).subscribe((m: MessageEvent) => opsWire.push(JSON.parse(String(m.data))));
    const s3 = ctrl.events('biz_1', { user: { id: 'staff_auto_no_fin' } }).subscribe((m: MessageEvent) => autoWire.push(JSON.parse(String(m.data))));
    const s4 = ctrl.events('biz_1', { user: { id: 'staff_ops_rev_no_exp' } }).subscribe((m: MessageEvent) => opsRevNoExpWire.push(JSON.parse(String(m.data))));
    const s5 = ctrl.events('biz_1', { user: { id: '  ' } }).subscribe((m: MessageEvent) => badUserWire.push(JSON.parse(String(m.data))));
    const s6 = ctrl.events('biz_1', undefined).subscribe((m: MessageEvent) => badUserWire.push(JSON.parse(String(m.data))));

    // Cross-business event must never leak to biz_1
    realtimeService.emit({
      businessId: 'biz_2',
      type: 'command.created',
      payload: { id: 'cmd_other_biz', title: 'Other tenant item' },
    });

    // Real CommandService wiring: non-canonical sourceModule='finance' with non-money title + bulkComplete
    const cmdPrisma = {
      client: {
        commandItem: {
          create: vi.fn(async ({ data }: any) => ({
            id: 'cmd_fin_real',
            businessId: data.businessId,
            title: data.title,
            description: null,
            status: 'OPEN',
            category: data.category,
            priority: 10,
            riskTier: 1,
            requiresApproval: false,
            sourceModule: data.sourceModule,
            sourceType: null,
            ownerType: null,
            ownerId: null,
            contactId: null,
            owedToType: null,
            owedToId: null,
            entityType: null,
            entityId: null,
          })),
          findMany: vi.fn(async () => [
            {
              id: 'cmd_mkt_bulk',
              businessId: 'biz_1',
              title: 'Approve Q3 newsletter',
              status: 'OPEN',
              sourceModule: 'marketing',
              sourceType: null,
              category: 'campaign',
              ownerType: null,
              ownerId: null,
              contactId: null,
              owedToType: null,
              owedToId: null,
              entityType: null,
              entityId: null,
            },
          ]),
          updateMany: vi.fn(async () => ({ count: 1 })),
        },
      },
    } as any;
    const cmdSvc = new CommandService(
      cmdPrisma,
      { recordEvent: vi.fn(async () => undefined) } as any,
      { create: vi.fn(async () => undefined) } as any,
      realtimeService,
    );

    // Non-canonical sourceModule='finance' with genuinely non-money title -> MUST map to ['revenue'] and block staff_ops!
    const nonMoneyFinanceTitle = 'Review weekly Monday checklist';
    expect(backstopTextStatesMoney(nonMoneyFinanceTitle)).toBe(false);
    await cmdSvc.create('biz_1', {
      title: nonMoneyFinanceTitle,
      category: 'review',
      sourceModule: 'finance',
    } as any);
    // bulkComplete & bulkDismiss of marketing items -> MUST carry requiredModules: ['content'] and block staff_ops!
    await cmdSvc.bulkComplete('biz_1', ['cmd_mkt_bulk']);
    await cmdSvc.bulkDismiss('biz_1', ['cmd_mkt_bulk']);

    // Direct emits: ops-only command, expense-only command, flow.run_started, flow.run_failed with money error, secret pattern, circular payload
    realtimeService.emit({
      businessId: 'biz_1',
      type: 'command.created',
      payload: { id: 'cmd_ops', title: 'Review studio checklist', status: 'OPEN', category: 'ops' },
      requiredModules: ['operations'],
    });
    realtimeService.emit({
      businessId: 'biz_1',
      type: 'command.created',
      payload: { id: 'cmd_exp', title: 'Approve utility vendor receipt', status: 'OPEN' },
      requiredModules: ['operations'],
    });
    realtimeService.emit({
      businessId: 'biz_1',
      type: 'flow.run_started',
      payload: { runId: 'run_clean', flowId: 'flow_1', status: 'RUNNING' },
    });
    realtimeService.emit({
      businessId: 'biz_1',
      type: 'flow.run_failed',
      payload: { runId: 'run_money_err', flowId: 'flow_1', status: 'FAILED', error: 'Invoice $84,600 Stripe charge failed' },
    });
    realtimeService.emit({
      businessId: 'biz_1',
      type: 'command.created',
      payload: { id: 'cmd_secret', title: 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9_secret' },
      requiredModules: ['operations'],
    });
    const circPayload: Record<string, unknown> = { id: 'cmd_circ' };
    circPayload.self = circPayload;
    realtimeService.emit({
      businessId: 'biz_1',
      type: 'command.created',
      payload: circPayload,
      requiredModules: ['operations'],
    });
    realtimeService.emit({
      businessId: 'biz_1',
      type: 'command.created',
      payload: { id: 'cmd_after_circ', title: 'Studio lights check' },
      requiredModules: ['operations'],
    });

    await flushAsync();

    // Mid-stream revocation: remove staff_ops membership completely
    delete memberships['staff_ops:biz_1'];
    realtimeService.emit({
      businessId: 'biz_1',
      type: 'command.created',
      payload: { id: 'cmd_after_revoke', title: 'Post-revocation checklist' },
      requiredModules: ['operations'],
    });
    await flushAsync();

    // Owner sees all valid non-secret biz_1 events with requiredModule & requiredModules stripped from wire JSON
    expect(ownerWire.map((e) => `${e.type}:${(e.payload as any).id ?? (e.payload as any).runId ?? (e.payload as any).count}`)).toEqual([
      'command.created:cmd_fin_real',
      'command.bulk_completed:1',
      'command.bulk_dismissed:1',
      'command.created:cmd_ops',
      'command.created:cmd_exp',
      'flow.run_started:run_clean',
      'flow.run_failed:run_money_err',
      'command.created:cmd_after_circ',
      'command.created:cmd_after_revoke',
    ]);
    expect(ownerWire.every((e) => !('requiredModule' in e) && !('requiredModules' in e))).toBe(true);
    expect(JSON.stringify(ownerWire)).not.toContain('cmd_other_biz');
    expect(JSON.stringify(ownerWire)).not.toContain('cmd_secret');

    // staff_ops sees ONLY cmd_ops and cmd_after_circ (blocked from finance, marketing bulk, expense, flow, and post-revocation!)
    expect(opsWire.map((e) => (e.payload as any).id)).toEqual(['cmd_ops', 'cmd_after_circ']);

    // staff_auto_no_fin sees run_clean but NOT run_money_err (flow.* money backstop)
    expect(autoWire.map((e) => (e.payload as any).runId)).toEqual(['run_clean']);

    // staff_ops_rev_no_exp sees cmd_fin_real + cmd_ops + cmd_after_circ but NOT cmd_exp (expense backstop)
    expect(opsRevNoExpWire.some((e) => (e.payload as any).id === 'cmd_fin_real')).toBe(true);
    expect(opsRevNoExpWire.some((e) => (e.payload as any).id === 'cmd_exp')).toBe(false);

    expect(defaultClosed).toEqual([]);
    expect(badUserWire).toEqual([]);

    // Non-canonical sourceModule, category & actionType resolution sanity
    expect(resolveCommandSourceModules('finance')).toEqual(['revenue']);
    expect(resolveCommandSourceModules('marketing')).toEqual(['content']);
    expect(resolveCommandSourceModules('temporal')).toEqual(['bookings']);
    expect(resolveCommandSourceModules('KEY_AI')).toEqual(['ai']);
    expect(
      resolveCommandSourceModules('KEY_AI', {
        sourceType: 'do_it_for_me',
        category: 'MONEY',
        actionType: 'invoice_reminder',
        namesContact: true,
      }),
    ).toEqual(['ai', 'crm', 'revenue']);
    expect(
      resolveCommandSourceModules('FLOW', {
        category: 'MONEY',
        actionType: 'CATEGORIZE_EXPENSE',
      }),
    ).toEqual(['automations', 'expenses', 'revenue']);
    expect(resolveCommandSourceModules('unknown_future_mod').length).toBeGreaterThanOrEqual(8);

    // Custom predicate with circular payload in streamForBusiness must drop fail-closed without terminating stream
    const customWire: string[] = [];
    const customSub = realtimeService
      .streamForBusiness('biz_1', () => true)
      .subscribe((m) => customWire.push(String(m.data)));
    const circDirect: Record<string, unknown> = { id: 'c_direct' };
    circDirect.self = circDirect;
    realtimeService.emit({ businessId: 'biz_1', type: 'command.created', payload: circDirect });
    realtimeService.emit({ businessId: 'biz_1', type: 'command.created', payload: { id: 'c_ok_after' } });
    await flushAsync();
    expect(customWire.some((w) => w.includes('c_ok_after'))).toBe(true);
    customSub.unsubscribe();

    // CommandService.assign to CONTACT & complete on KEY_AI MONEY/CATEGORIZE_EXPENSE items enforce crm/revenue/expenses
    const assignWireNoCrm: Array<Record<string, unknown>> = [];
    const assignWireNoRev: Array<Record<string, unknown>> = [];
    memberships['staff_ops_no_crm:biz_1'] = {
      role: 'STAFF',
      permissionScopes: { operations: 'read', crm: 'none', revenue: 'none', expenses: 'none', ai: 'read' },
    };
    memberships['staff_ai_crm_no_rev:biz_1'] = {
      role: 'STAFF',
      permissionScopes: { operations: 'read', crm: 'read', ai: 'read', revenue: 'none', expenses: 'none' },
    };
    const sNoCrm = ctrl.events('biz_1', { user: { id: 'staff_ops_no_crm' } }).subscribe((m: MessageEvent) =>
      assignWireNoCrm.push(JSON.parse(String(m.data))),
    );
    const sNoRev = ctrl.events('biz_1', { user: { id: 'staff_ai_crm_no_rev' } }).subscribe((m: MessageEvent) =>
      assignWireNoRev.push(JSON.parse(String(m.data))),
    );
    const assignCmdPrisma = {
      client: {
        commandItem: {
          findFirst: vi.fn(async ({ where }: any) => {
            if (where.id === 'cmd_assign_1') {
              return {
                id: 'cmd_assign_1',
                businessId: 'biz_1',
                title: 'Ops checklist',
                status: 'OPEN',
                sourceModule: 'operations',
                sourceType: null,
                category: 'WORK',
                actionType: null,
                ownerType: null,
                ownerId: null,
                contactId: null,
                owedToType: null,
                owedToId: null,
                entityType: null,
                entityId: null,
              };
            }
            return {
              id: 'cmd_money_comp',
              businessId: 'biz_1',
              title: 'Follow up with Acme',
              status: 'OPEN',
              sourceModule: 'KEY_AI',
              sourceType: 'do_it_for_me',
              category: 'MONEY',
              actionType: 'invoice_reminder',
              ownerType: 'CONTACT',
              ownerId: 'contact_1',
              contactId: null,
              owedToType: null,
              owedToId: null,
              entityType: null,
              entityId: null,
            };
          }),
          update: vi.fn(async ({ where, data }: any) => ({
            id: where.id,
            businessId: 'biz_1',
            title: where.id === 'cmd_assign_1' ? 'Ops checklist' : 'Follow up with Acme',
            status: data.status ?? 'OPEN',
            sourceModule: where.id === 'cmd_assign_1' ? 'operations' : 'KEY_AI',
            sourceType: where.id === 'cmd_assign_1' ? null : 'do_it_for_me',
            category: where.id === 'cmd_assign_1' ? 'WORK' : 'MONEY',
            actionType: where.id === 'cmd_assign_1' ? null : 'invoice_reminder',
            ownerType: data.ownerType ?? 'CONTACT',
            ownerId: data.ownerId ?? 'contact_1',
            contactId: null,
            owedToType: null,
            owedToId: null,
            entityType: null,
            entityId: null,
          })),
        },
        contact: { findFirst: vi.fn(async () => ({ id: 'contact_1' })) },
      },
    } as any;
    const assignCmdSvc = new CommandService(
      assignCmdPrisma,
      { recordEvent: vi.fn(async () => undefined) } as any,
      { create: vi.fn(async () => undefined) } as any,
      realtimeService,
    );
    await assignCmdSvc.assign('biz_1', 'cmd_assign_1', 'CONTACT', 'contact_1');
    await assignCmdSvc.complete('biz_1', 'cmd_money_comp');
    await flushAsync();
    // staff_ops_no_crm must NOT receive command.assigned for CONTACT owner
    expect(assignWireNoCrm).toEqual([]);
    // staff_ai_crm_no_rev receives command.assigned (has ops+crm) but NOT command.completed for MONEY/invoice_reminder (lacks revenue)
    expect(assignWireNoRev.map((e) => e.type)).toEqual(['command.assigned']);
    sNoCrm.unsubscribe();
    sNoRev.unsubscribe();

    defaultSub.unsubscribe();
    s1.unsubscribe();
    s2.unsubscribe();
    s3.unsubscribe();
    s4.unsubscribe();
    s5.unsubscribe();
    s6.unsubscribe();
  });

  it('EventStreamService fails closed on anomaly.* with unmapped details.entityType or non-object details even when anomalyType matches a module', async () => {
    const streamService = new EventStreamService();
    const prisma = makePrisma({
      'owner_1:biz_1': { role: 'OWNER', permissionScopes: null },
      'staff_ops_crm:biz_1': {
        role: 'STAFF',
        permissionScopes: { operations: 'read', crm: 'read', revenue: 'none', settings: 'none' },
      },
    });
    const ctrl = new (EventStreamController as any)(streamService, prisma);
    const ownerEv: StreamEnvelope[] = [];
    const staffEv: StreamEnvelope[] = [];
    const s1 = ctrl.streamEvents('biz_1', { user: { id: 'owner_1' } }).subscribe((e: StreamEnvelope) => ownerEv.push(e));
    const s2 = ctrl.streamEvents('biz_1', { user: { id: 'staff_ops_crm' } }).subscribe((e: StreamEnvelope) => staffEv.push(e));

    // Matched anomalyType ('contact_cycle' -> crm) + unmapped entityType ('PortalAccess') -> fails closed to ALL_EVENT_DOMAIN_MODULES (OWNER sees, staff_ops_crm blocked)
    streamService.broadcast('biz_1', 'anomaly.detected', {
      anomalyType: 'contact_cycle',
      details: { entityType: 'PortalAccess', entityId: 'pa_1' },
    });
    // Non-object details -> fails closed for EVERYONE including OWNER
    streamService.broadcast('biz_1', 'anomaly.detected', {
      anomalyType: 'contact_cycle',
      details: 'malformed_string_details',
    });
    await flushAsync();

    expect(ownerEv).toHaveLength(1);
    expect((ownerEv[0].data.payload as any).details.entityType).toBe('PortalAccess');
    expect(staffEv).toEqual([]);
    s1.unsubscribe();
    s2.unsubscribe();
  });

  it('CommunicationsController.getContent enforces ModuleScopeGuard + content:read and stripConnectionSecrets redacts providerMeta and enc:v2: values', () => {
    const fn = CommunicationsController.prototype.getContent;
    const guards = Reflect.getMetadata(GUARDS_METADATA, fn) ?? [];
    const scope = Reflect.getMetadata(MODULE_SCOPE_KEY, fn);
    expect(guards, 'CommunicationsController.getContent missing ModuleScopeGuard').toContain(ModuleScopeGuard);
    expect(scope, 'CommunicationsController.getContent missing content:read scope').toEqual({
      module: 'content',
      minLevel: 'read',
    });

    const sanitizedConn = stripConnectionSecrets({
      id: 'conn_1',
      token: 'raw_oauth_token',
      refreshToken: 'raw_refresh',
      providerMeta: {
        wabaId: 'waba_123',
        webhookSecret: 'whsec_live_123',
        nestedCipher: 'enc:v2:abcdef1234567890',
      },
      destinations: [
        {
          id: 'dest_1',
          destinationMeta: { pageId: 'p1', accessToken: 'page_tok', cipher: 'enc:v2:999999999999' },
        },
      ],
    });
    expect('token' in sanitizedConn).toBe(false);
    expect('refreshToken' in sanitizedConn).toBe(false);
    expect(sanitizedConn.providerMeta).toEqual({ wabaId: 'waba_123' });
    expect((sanitizedConn.destinations as any)[0].destinationMeta).toEqual({ pageId: 'p1' });

    const sanitizedDest = stripDestinationSecrets({
      id: 'dest_2',
      destinationMeta: { pageId: 'p2', apiKey: 'secret_key' },
      connection: {
        id: 'conn_2',
        token: 'tok',
        providerMeta: { phoneNumberId: 'ph_1', clientSecret: 'cs_secret' },
      },
    });
    expect(sanitizedDest.destinationMeta).toEqual({ pageId: 'p2' });
    expect(sanitizedDest.connection).toEqual({ id: 'conn_2', providerMeta: { phoneNumberId: 'ph_1' } });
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

  it('SSE streams survive BigInt payloads and rejecting membership lookups fail-closed while preserving concatMap FIFO order and idempotent cleanup()', async () => {
    const streamService = new EventStreamService();
    const realtimeService = new RealtimeService();

    // 1. cleanup() before subscribe completes immediately and leaves 0 connections
    const preDisposed = streamService.subscribe('biz_clean', () => true);
    preDisposed.cleanup();
    let preCompleted = false;
    preDisposed.observable.subscribe({ complete: () => { preCompleted = true; } });
    expect(preCompleted).toBe(true);
    expect(streamService.getConnectionCount('biz_clean')).toBe(0);

    // 2. Multi-subscribe + idempotent double cleanup() cleans up ALL subjects and suppresses in-flight emissions
    const multi = streamService.subscribe(
      'biz_clean',
      async () => {
        await new Promise((r) => setTimeout(r, 20));
        return true;
      },
    );
    const lateReceived: StreamEnvelope[] = [];
    let completedCount = 0;
    multi.observable.subscribe({
      next: (e) => lateReceived.push(e),
      complete: () => {
        completedCount += 1;
      },
    });
    multi.observable.subscribe({
      next: (e) => lateReceived.push(e),
      complete: () => {
        completedCount += 1;
      },
    });
    expect(streamService.getConnectionCount('biz_clean')).toBe(2);
    streamService.broadcast('biz_clean', 'task.assigned', { taskId: 't_inflight', taskType: 'ContactTask' });
    multi.cleanup();
    multi.cleanup(); // idempotent second call must not throw
    expect(completedCount).toBe(2);
    expect(streamService.getConnectionCount('biz_clean')).toBe(0);
    await new Promise((r) => setTimeout(r, 35));
    expect(lateReceived).toEqual([]);

    // 3. Rejecting prisma.client.membership.findUnique on first lookup fails closed without terminating stream,
    //    and delayed-first / fast-second async lookups preserve FIFO order under concatMap, plus BigInt survival
    let eventStreamCall = 0;
    const flakyEsPrisma = {
      client: {
        membership: {
          findUnique: vi.fn(async () => {
            eventStreamCall += 1;
            if (eventStreamCall === 1) throw new Error('transient DB timeout');
            if (eventStreamCall === 2) {
              await new Promise((r) => setTimeout(r, 20));
              return { role: 'OWNER', permissionScopes: null };
            }
            return { role: 'OWNER', permissionScopes: null };
          }),
        },
      },
    } as any;
    const esCtrl = new (EventStreamController as any)(streamService, flakyEsPrisma);
    const esOut: string[] = [];
    const esSub = esCtrl.streamEvents('biz_flaky', { user: { id: 'owner_1' } }).subscribe((e: StreamEnvelope) =>
      esOut.push(String((e.data.payload as any).taskId)),
    );
    streamService.broadcast('biz_flaky', 'task.assigned', { taskId: 't_err_dropped', taskType: 'ContactTask' });
    streamService.broadcast('biz_flaky', 'task.assigned', { taskId: 't_first_slow', taskType: 'ContactTask' });
    streamService.broadcast('biz_flaky', 'task.assigned', { taskId: 't_bigint', taskType: 'ContactTask', big: BigInt(42) });
    streamService.broadcast('biz_flaky', 'task.assigned', { taskId: 't_second_fast', taskType: 'ContactTask' });

    let rtCall = 0;
    const flakyRtPrisma = {
      client: {
        membership: {
          findUnique: vi.fn(async () => {
            rtCall += 1;
            if (rtCall === 1) throw new Error('transient DB timeout');
            if (rtCall === 2) {
              await new Promise((r) => setTimeout(r, 20));
              return { role: 'OWNER', permissionScopes: null };
            }
            return { role: 'OWNER', permissionScopes: null };
          }),
        },
      },
    } as any;
    const rtCtrl = new (RealtimeController as any)(realtimeService, flakyRtPrisma);
    const rtOut: string[] = [];
    const rtSub = rtCtrl.events('biz_flaky', { user: { id: 'owner_1' } }).subscribe((m: MessageEvent) =>
      rtOut.push(String(JSON.parse(String(m.data)).payload.id)),
    );
    realtimeService.emit({ businessId: 'biz_flaky', type: 'command.created', payload: { id: 'r_err_dropped' } });
    realtimeService.emit({ businessId: 'biz_flaky', type: 'command.created', payload: { id: 'r_first_slow' } });
    realtimeService.emit({ businessId: 'biz_flaky', type: 'command.created', payload: { id: 'r_bigint', big: BigInt(99) } });
    realtimeService.emit({ businessId: 'biz_flaky', type: 'command.created', payload: { id: 'r_second_fast' } });

    await new Promise((r) => setTimeout(r, 60));

    expect(esOut).toEqual(['t_first_slow', 't_second_fast']);
    expect(rtOut).toEqual(['r_first_slow', 'r_second_fast']);
    esSub.unsubscribe();
    rtSub.unsubscribe();
  });
});
