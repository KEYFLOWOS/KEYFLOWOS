/**
 * P446 (KEY-CORTEX-DEAD-ROUTES, D-342 Phase 1.5) — no success-reporting stubs
 * in key-connector (AiGatewayService and SyncEngineService).
 *
 * Background:
 *   1. AiGatewayService.executeModuleAction / executeProviderAction delegated
 *      to callModuleService / callProviderService stubs that returned
 *      `{ status: 'placeholder_execution', note: '...is a stub...' }` wrapped in
 *      `{ success: true }`, and routeCommand wrote a `'success'` audit row
 *      before routing even ran.
 *   2. SyncEngineService.executeProviderSync returned a 0-record placeholder
 *      result (`note: 'Sync adapter not yet implemented — placeholder result'`),
 *      causing runSync to mark SyncJob.status = 'success' and stamp
 *      IntegrationConnection.lastSyncAt as if a real sync had succeeded.
 *
 * Both services must refuse unimplemented execution honestly (success: false /
 * status: 'error') and never fabricate success or placeholder_execution payloads.
 */
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

// The unit run shares one module registry per worker (isolate: false) and shuffles file order
// (vitest.unit.config.ts, FU-UNIT-MOCK-ISOLATION). Reset the registry before static imports so
// vi.mock('@keyflow/db') always binds to AiGatewayService and SyncEngineService regardless of
// which key-connector spec ran earlier in the same worker, and reset after so subsequent specs
// never inherit this file's mocked @keyflow/db.
vi.hoisted(() => vi.resetModules());
afterAll(() => vi.resetModules());

const {
  integrationConnectionFindFirst,
  integrationConnectionFindUnique,
  integrationConnectionUpdate,
  syncJobFindUnique,
  syncJobUpdate,
  connectorAuditLogCreate,
} = vi.hoisted(() => ({
  integrationConnectionFindFirst: vi.fn(),
  integrationConnectionFindUnique: vi.fn(),
  integrationConnectionUpdate: vi.fn(),
  syncJobFindUnique: vi.fn(),
  syncJobUpdate: vi.fn(),
  connectorAuditLogCreate: vi.fn(),
}));

vi.mock('@keyflow/db', () => ({
  db: {
    integrationConnection: {
      findFirst: integrationConnectionFindFirst,
      findUnique: integrationConnectionFindUnique,
      update: integrationConnectionUpdate,
    },
    syncJob: {
      findUnique: syncJobFindUnique,
      update: syncJobUpdate,
    },
    connectorAuditLog: {
      create: connectorAuditLogCreate,
    },
  },
}));

import { ProviderRegistryService } from './providers/provider-registry.service';
import { AiGatewayService } from './ai-gateway/ai-gateway.service';
import { SyncEngineService } from './sync/sync-engine.service';

describe('P446 — key-connector never reports fake success on unimplemented stubs', () => {
  let registry: ProviderRegistryService;
  let aiGateway: AiGatewayService;
  let syncEngine: SyncEngineService;

  beforeEach(() => {
    vi.clearAllMocks();
    registry = new ProviderRegistryService();
    aiGateway = new AiGatewayService(registry);
    syncEngine = new SyncEngineService();
    connectorAuditLogCreate.mockResolvedValue({ id: 'audit_1' });
  });

  it('[P446-STUB-01] RED-BEFORE: AiGatewayService.executeModuleAction refuses unimplemented module dispatch with success: false (no placeholder_execution)', async () => {
    const result = await aiGateway.executeModuleAction(
      'crm',
      'create_contact',
      { firstName: 'Jane' },
      { businessId: 'biz_1', userId: 'user_1', start: Date.now() },
    );

    expect(result.success).toBe(false);
    expect(result.error).toBeTruthy();
    expect(result.error).toMatch(/not implemented|not wired|unavailable/i);
    expect(JSON.stringify(result)).not.toContain('placeholder_execution');
  });

  it('[P446-STUB-02] RED-BEFORE: AiGatewayService.executeProviderAction refuses unimplemented external provider dispatch with success: false (no placeholder_execution)', async () => {
    integrationConnectionFindFirst.mockResolvedValue({
      id: 'conn_stripe_1',
      businessId: 'biz_1',
      providerKey: 'stripe',
      status: 'connected',
    });

    const result = await aiGateway.executeProviderAction(
      'stripe',
      'charges',
      { amount: 1000 },
      { businessId: 'biz_1', userId: 'user_1', start: Date.now() },
    );

    expect(result.success).toBe(false);
    expect(result.error).toBeTruthy();
    expect(result.error).toMatch(/not implemented|not wired|unavailable/i);
    expect(JSON.stringify(result)).not.toContain('placeholder_execution');
  });

  it('[P446-STUB-03] RED-BEFORE: AiGatewayService.routeCommand routes to stripe provider (not crm), returns success: false, and audits status="error"', async () => {
    integrationConnectionFindFirst.mockResolvedValue({
      id: 'conn_stripe_1',
      businessId: 'biz_1',
      providerKey: 'stripe',
      status: 'connected',
    });

    // Must avoid earlier internal-module keywords (e.g. "customer" -> crm) so parseCommand resolves provider='stripe'.
    const result = await aiGateway.routeCommand('biz_1', 'user_1', 'check stripe balance');

    expect(result.routedTo).toBe('stripe');
    expect(integrationConnectionFindFirst).toHaveBeenCalledTimes(1);
    expect(result.success).toBe(false);
    expect(result.error).toBeTruthy();
    expect(JSON.stringify(result)).not.toContain('placeholder_execution');
    expect(connectorAuditLogCreate).toHaveBeenCalledTimes(1);
    const auditData = connectorAuditLogCreate.mock.calls[0][0].data;
    expect(auditData.status).toBe('error');
    expect(auditData.providerKey).toBe('stripe');
  });

  it('[P446-STUB-05] RED-BEFORE: AiGatewayService.routeCommand catch writes an error audit row and never leaks raw internal exception text', async () => {
    integrationConnectionFindFirst.mockRejectedValue(
      new Error('SQLSTATE 42P01: relation "integration_connections" does not exist at prisma/client.ts:88'),
    );

    const result = await aiGateway.routeCommand('biz_1', 'user_1', 'check stripe balance');

    expect(result.success).toBe(false);
    expect(result.error).toBeTruthy();
    expect(result.error).not.toContain('SQLSTATE');
    expect(result.error).not.toContain('integration_connections');
    expect(result.error).not.toContain('prisma/client.ts');
    expect(connectorAuditLogCreate).toHaveBeenCalledTimes(1);
    const auditData = connectorAuditLogCreate.mock.calls[0][0].data;
    expect(auditData.status).toBe('error');
    expect(auditData.businessId).toBe('biz_1');
    expect(auditData.userId).toBe('user_1');
  });

  it('[P446-STUB-04] RED-BEFORE: SyncEngineService.runSync marks unimplemented provider sync as terminal status="error" without stamping lastSyncAt or fabricating success', async () => {
    const baseJob = {
      id: 'job_1',
      connectionId: 'conn_1',
      providerKey: 'stripe',
      businessId: 'biz_1',
      status: 'scheduled',
      direction: 'bidirectional',
      recordsRead: 0,
      recordsCreated: 0,
      recordsUpdated: 0,
      recordsFailed: 0,
      error: null,
      meta: null,
      startedAt: new Date(),
      completedAt: null,
    };

    let currentJob = { ...baseJob };
    syncJobFindUnique.mockImplementation(async () => ({ ...currentJob }));
    syncJobUpdate.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => {
      currentJob = { ...currentJob, ...data };
      return { ...currentJob };
    });
    integrationConnectionFindUnique.mockResolvedValue({
      id: 'conn_1',
      businessId: 'biz_1',
      providerKey: 'stripe',
      status: 'connected',
      authData: {},
    });
    integrationConnectionUpdate.mockResolvedValue({});

    const finalJob = await syncEngine.runSync('job_1');

    expect(finalJob.status).toBe('error');
    expect(finalJob.error).toMatch(/not implemented|no sync adapter/i);

    // Must never write status: 'success' or schedule useless retries for an unimplemented adapter.
    const jobUpdatePayloads = syncJobUpdate.mock.calls.map(([arg]) => arg.data as Record<string, unknown>);
    expect(jobUpdatePayloads.some((d) => d.status === 'success')).toBe(false);
    expect(jobUpdatePayloads.some((d) => d.status === 'scheduled')).toBe(false);
    const terminalUpdate = jobUpdatePayloads.find((d) => d.status === 'error');
    expect(terminalUpdate).toBeDefined();
    expect(terminalUpdate?.completedAt).toBeInstanceOf(Date);

    // Must never stamp lastSyncAt on the connection; only record lastError.
    const connUpdatePayloads = integrationConnectionUpdate.mock.calls.map(([arg]) => arg.data as Record<string, unknown>);
    expect(connUpdatePayloads.some((d) => 'lastSyncAt' in d)).toBe(false);
    expect(connUpdatePayloads.some((d) => typeof d.lastError === 'string' && d.lastError.length > 0)).toBe(true);
  });
});
