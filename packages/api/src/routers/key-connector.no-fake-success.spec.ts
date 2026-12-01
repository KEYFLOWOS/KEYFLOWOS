/**
 * P446 R2 (KEY-CORTEX-DEAD-ROUTES, D-342 Phase 1.5) — tRPC keyConnector router
 * must never stamp lastSyncAt or fabricate `{ success: true }` for unimplemented
 * sync / AI-command procedures.
 */
import { describe, expect, it, vi } from 'vitest';
import { TRPCError } from '@trpc/server';
import { keyConnectorRouter } from './key-connector';
import type { AppContext } from '../trpc';

function makeHarness(role: 'OWNER' | 'ADMIN' | 'STAFF' | null = 'OWNER') {
  const integrationConnectionUpdate = vi.fn(async () => ({
    id: 'conn_1',
    businessId: 'biz_1',
    providerKey: 'stripe',
  }));
  const connectorAuditLogCreate = vi.fn(async () => ({ id: 'audit_1' }));
  const businessFindFirst = vi.fn(async () =>
    role ? { id: 'biz_1', members: [{ role }] } : null,
  );

  const ctx = {
    user: { id: 'user_1', email: 'owner@example.com' },
    business: { id: 'biz_1', role: role ?? 'STAFF' },
    db: {
      business: { findFirst: businessFindFirst },
      integrationConnection: { update: integrationConnectionUpdate },
      connectorAuditLog: { create: connectorAuditLogCreate },
    },
  } as unknown as AppContext;

  return {
    caller: keyConnectorRouter.createCaller(ctx),
    integrationConnectionUpdate,
    connectorAuditLogCreate,
  };
}

describe('P446 R2 — tRPC keyConnector never fabricates success on unimplemented procedures', () => {
  it('[P446-TRPC-01] RED-BEFORE: triggerSync throws NOT_IMPLEMENTED, never stamps lastSyncAt, and audits status="error"', async () => {
    const { caller, integrationConnectionUpdate, connectorAuditLogCreate } = makeHarness('OWNER');

    await expect(
      caller.triggerSync({ providerKey: 'stripe', syncType: 'full' }),
    ).rejects.toSatisfy((err: unknown) => err instanceof TRPCError && err.code === 'NOT_IMPLEMENTED');

    expect(integrationConnectionUpdate).not.toHaveBeenCalled();
    expect(connectorAuditLogCreate).toHaveBeenCalledTimes(1);
    const auditData = (connectorAuditLogCreate.mock.calls[0] as unknown as [{ data: Record<string, unknown> }])[0].data;
    expect(auditData.status).toBe('error');
    expect(auditData.action).toBe('TRIGGER_SYNC');
    expect(auditData.businessId).toBe('biz_1');
  });

  it('[P446-TRPC-02] RED-BEFORE: processAiCommand throws NOT_IMPLEMENTED, never returns placeholder success, and audits status="error"', async () => {
    const { caller, connectorAuditLogCreate } = makeHarness('ADMIN');

    await expect(
      caller.processAiCommand({ command: 'check stripe balance', providerKey: 'stripe' }),
    ).rejects.toSatisfy((err: unknown) => err instanceof TRPCError && err.code === 'NOT_IMPLEMENTED');

    expect(connectorAuditLogCreate).toHaveBeenCalledTimes(1);
    const auditData = (connectorAuditLogCreate.mock.calls[0] as unknown as [{ data: Record<string, unknown> }])[0].data;
    expect(auditData.status).toBe('error');
    expect(auditData.action).toBe('AI_COMMAND');
    expect(auditData.businessId).toBe('biz_1');
  });

  it('[P446-TRPC-03] positive control: non-member / STAFF caller is still refused Forbidden before any audit write', async () => {
    const { caller, integrationConnectionUpdate, connectorAuditLogCreate } = makeHarness('STAFF');

    await expect(caller.triggerSync({ providerKey: 'stripe' })).rejects.toThrow(/Forbidden/);
    await expect(caller.processAiCommand({ command: 'check stripe balance' })).rejects.toThrow(/Forbidden/);

    expect(integrationConnectionUpdate).not.toHaveBeenCalled();
    expect(connectorAuditLogCreate).not.toHaveBeenCalled();
  });
});
