import { describe, expect, it, vi } from 'vitest';
import { V1_TOOL_UNAVAILABLE_MESSAGE } from '../../ai/v1-tool-allowlist';
import { keyToolSightFrom, type KeyToolSight } from '../../ai/key-tool-sight';
import { KeyCortexCapabilityRegistryService } from '../key-cortex-capability-registry.service';
import { KeyCortexConnectorService } from '../key-cortex-connector.service';
import type { ConnectorCommand, ConnectorResult, ModuleName } from '../key-cortex-connector.types';
import {
  connectorCommandHiddenModule,
  connectorCommandSightRefusal,
  isConnectorCommandReadOnly,
} from '../key-cortex-connector-sight';
import { KeyConnectorAdapterService } from '../organs/key-connector-adapter.service';

const BIZ = 'biz_sight_1';
const OTHER_BIZ = 'biz_sight_other';
const USER = 'user_sight_1';

function makeCommand(
  module: ModuleName,
  action: string,
  opts: { parameters?: Record<string, unknown>; businessId?: string; toolSight?: KeyToolSight } = {},
): ConnectorCommand {
  return {
    module,
    action,
    parameters: opts.parameters ?? {},
    businessId: opts.businessId ?? BIZ,
    userId: USER,
    source: 'key_cortex',
    timestamp: new Date('2026-12-21T12:00:00Z'),
    correlationId: 'corr_sight_1',
    ...(opts.toolSight ? { toolSight: opts.toolSight } : {}),
  };
}

function makeConnectorHarness(prisma?: unknown) {
  const registry = new KeyCortexCapabilityRegistryService();
  const makeAdapter = () => ({
    execute: vi.fn(async (cmd: ConnectorCommand): Promise<ConnectorResult> => ({
      success: true,
      data: { ran: `${cmd.module}.${cmd.action}` },
      executionTimeMs: 1,
      command: cmd,
    })),
  });

  const adapters = {
    crm: makeAdapter(),
    commerce: makeAdapter(),
    bookings: makeAdapter(),
    content: makeAdapter(),
    communications: makeAdapter(),
    flow: makeAdapter(),
    autopilot: makeAdapter(),
    temporal: makeAdapter(),
    inbox: makeAdapter(),
    notifications: makeAdapter(),
    projects: makeAdapter(),
    activity: makeAdapter(),
    social: makeAdapter(),
    finance: makeAdapter(),
    analytics: makeAdapter(),
    intelligence: makeAdapter(),
    settings: makeAdapter(),
    bridge: makeAdapter(),
  };

  const connector = new KeyCortexConnectorService(
    registry,
    {} as never,
    adapters.crm as never,
    adapters.commerce as never,
    adapters.bookings as never,
    adapters.content as never,
    adapters.communications as never,
    adapters.flow as never,
    adapters.autopilot as never,
    adapters.temporal as never,
    adapters.inbox as never,
    adapters.notifications as never,
    adapters.projects as never,
    adapters.activity as never,
    adapters.social as never,
    adapters.finance as never,
    adapters.analytics as never,
    adapters.intelligence as never,
    adapters.settings as never,
    adapters.bridge as never,
    prisma as never,
  );

  return { connector, adapters };
}

describe('FU-KEY-CORTEX-TOOL-SIGHT: KEY cortex connector commands enforce business module sight', () => {
  it('classifies every hidden connector surface onto canonical V1_HIDDEN_MODULES keys and leaves core v1 commands open', () => {
    expect(connectorCommandHiddenModule('projects', 'create_project')?.key).toBe('projects');
    expect(connectorCommandHiddenModule('social', 'publish_now')?.key).toBe('social');
    expect(connectorCommandHiddenModule('content', 'create_post')?.key).toBe('content');
    expect(connectorCommandHiddenModule('content', 'send_campaign')?.key).toBe('marketing');
    expect(connectorCommandHiddenModule('inbox', 'get_threads')?.key).toBe('inbox');
    expect(connectorCommandHiddenModule('intelligence', 'generate_forecast')?.key).toBe('intelligence');
    expect(connectorCommandHiddenModule('flow', 'trigger_flow')?.key).toBe('automations');
    expect(connectorCommandHiddenModule('autopilot', 'approve_task')?.key).toBe('automations');
    expect(connectorCommandHiddenModule('keystore', 'install')?.key).toBe('community');
    expect(connectorCommandHiddenModule('commerce', 'create_order')?.key).toBe('store');
    expect(connectorCommandHiddenModule('finance', 'create_budget')?.key).toBe('budgets');
    expect(connectorCommandHiddenModule('finance', 'get_budget_status')?.key).toBe('budgets');
    expect(connectorCommandHiddenModule('settings', 'configure_integration')?.key).toBe('connectors');
    expect(connectorCommandHiddenModule('settings', 'get_integrations')?.key).toBe('connectors');
    expect(connectorCommandHiddenModule('communications', 'send_whatsapp')?.key).toBe('whatsapp');
    expect(connectorCommandHiddenModule('communications', 'send_message', { channel: 'WhatsApp' })?.key).toBe('whatsapp');
    expect(connectorCommandHiddenModule('communications', 'send_broadcast')?.key).toBe('marketing');

    // Core v1 commands stay unhidden
    expect(connectorCommandHiddenModule('crm', 'create_contact')).toBeNull();
    expect(connectorCommandHiddenModule('commerce', 'create_invoice')).toBeNull();
    expect(connectorCommandHiddenModule('bookings', 'create_booking')).toBeNull();
    expect(connectorCommandHiddenModule('finance', 'record_expense')).toBeNull();
    expect(connectorCommandHiddenModule('settings', 'update_business_profile')).toBeNull();
    expect(connectorCommandHiddenModule('communications', 'send_email')).toBeNull();
  });

  it('refuses hidden-module commands fail-closed when a new business has no legacy rows (or when Prisma is absent) without calling adapters', async () => {
    const { connector, adapters } = makeConnectorHarness();
    const newBizSight = keyToolSightFrom(BIZ, [], {});

    const blockedCases: Array<[ModuleName, string, Record<string, unknown>?]> = [
      ['projects', 'create_project'],
      ['projects', 'get_projects'],
      ['social', 'publish_now'],
      ['social', 'get_connected_accounts'],
      ['content', 'create_post'],
      ['content', 'send_campaign'],
      ['inbox', 'get_threads'],
      ['intelligence', 'detect_opportunities'],
      ['flow', 'create_automation'],
      ['autopilot', 'create_loop'],
      ['commerce', 'create_order'],
      ['finance', 'create_budget'],
      ['finance', 'get_budget_status'],
      ['settings', 'configure_integration'],
      ['settings', 'get_integrations'],
      ['communications', 'send_whatsapp'],
      ['communications', 'send_message', { channel: 'whatsapp' }],
      ['communications', 'send_broadcast'],
    ];

    for (const [mod, action, params] of blockedCases) {
      const res = await connector.execute(makeCommand(mod, action, { parameters: params, toolSight: newBizSight }));
      expect(res.success, `expected ${mod}.${action} to be refused`).toBe(false);
      expect(res.error).toBe(V1_TOOL_UNAVAILABLE_MESSAGE);
    }

    // Fail-closed when neither toolSight nor prisma is provided
    const noPrismaRes = await connector.execute(makeCommand('projects', 'create_project'));
    expect(noPrismaRes.success).toBe(false);
    expect(noPrismaRes.error).toBe(V1_TOOL_UNAVAILABLE_MESSAGE);

    for (const adapter of Object.values(adapters)) {
      expect(adapter.execute).not.toHaveBeenCalled();
    }
  });

  it('allows declared reads on legacy hidden modules (sight=read) while refusing writes, and honors D-263 read-write for legacy store', async () => {
    const { connector, adapters } = makeConnectorHarness();
    const legacySight = keyToolSightFrom(BIZ, ['projects', 'social', 'budgets', 'inbox', 'store'], {});

    // Legacy read-only modules: queries & read-only actions pass, writes fail
    expect(isConnectorCommandReadOnly('projects', 'get_projects')).toBe(true);
    expect(isConnectorCommandReadOnly('projects', 'create_project')).toBe(false);
    expect(isConnectorCommandReadOnly('inbox', 'get_threads')).toBe(true);
    expect(isConnectorCommandReadOnly('inbox', 'close_thread')).toBe(false);

    const readOk = await connector.query('projects', 'get_projects', {}, BIZ, USER, legacySight);
    expect(readOk.success).toBe(true);
    expect(adapters.projects.execute).toHaveBeenCalledTimes(1);

    const inboxReadOk = await connector.execute(makeCommand('inbox', 'get_threads', { toolSight: legacySight }));
    expect(inboxReadOk.success).toBe(true);
    expect(adapters.inbox.execute).toHaveBeenCalledTimes(1);

    const budgetReadOk = await connector.query('finance', 'get_budget_status', {}, BIZ, USER, legacySight);
    expect(budgetReadOk.success).toBe(true);
    expect(adapters.finance.execute).toHaveBeenCalledTimes(1);

    const writeRefused = await connector.execute(makeCommand('projects', 'create_project', { toolSight: legacySight }));
    expect(writeRefused.success).toBe(false);
    expect(writeRefused.error).toBe(V1_TOOL_UNAVAILABLE_MESSAGE);
    expect(adapters.projects.execute).toHaveBeenCalledTimes(1);

    const budgetWriteRefused = await connector.execute(makeCommand('finance', 'create_budget', { toolSight: legacySight }));
    expect(budgetWriteRefused.success).toBe(false);
    expect(budgetWriteRefused.error).toBe(V1_TOOL_UNAVAILABLE_MESSAGE);
    expect(adapters.finance.execute).toHaveBeenCalledTimes(1);

    // D-263: legacy store has legacyAccess='read-write' -> full sight -> create_order passes
    const storeOrderOk = await connector.execute(makeCommand('commerce', 'create_order', { toolSight: legacySight }));
    expect(storeOrderOk.success).toBe(true);
    expect(adapters.commerce.execute).toHaveBeenCalledTimes(1);
  });

  it('always executes core v1 commands without touching Prisma and never reuses another business toolSight', async () => {
    const findUnique = vi.fn(async () => ({ metaData: {} }));
    const prisma = { client: { business: { findUnique } } };
    const { connector, adapters } = makeConnectorHarness(prisma);

    // Core v1 command succeeds without querying business settings
    const crmRes = await connector.execute(makeCommand('crm', 'create_contact'));
    expect(crmRes.success).toBe(true);
    expect(adapters.crm.execute).toHaveBeenCalledTimes(1);
    expect(findUnique).not.toHaveBeenCalled();

    // Carrying another business's sight is ignored (resolves fresh / fails closed when legacy read fails)
    const otherBizSight = keyToolSightFrom(OTHER_BIZ, ['store'], {});
    const crossTenantRes = await connector.execute(
      makeCommand('commerce', 'create_order', { businessId: BIZ, toolSight: otherBizSight }),
    );
    expect(crossTenantRes.success).toBe(false);
    expect(crossTenantRes.error).toBe(V1_TOOL_UNAVAILABLE_MESSAGE);
    expect(adapters.commerce.execute).not.toHaveBeenCalled();
  });

  it('filters hidden connector capabilities from prompt menus and blocks hidden commands through key_connector.execute_internal', async () => {
    const { connector, adapters } = makeConnectorHarness();
    const newBizSight = keyToolSightFrom(BIZ, [], {});

    const promptText = connector.formatCapabilitiesForPrompt(newBizSight);
    expect(promptText).toContain('--- CRM ---');
    expect(promptText).toContain('create_invoice');
    expect(promptText).not.toContain('--- PROJECTS ---');
    expect(promptText).not.toContain('--- SOCIAL ---');
    expect(promptText).not.toContain('create_order(');
    expect(promptText).not.toContain('create_budget(');
    expect(promptText).not.toContain('configure_integration(');
    expect(promptText).not.toContain('send_whatsapp(');

    // Through key_connector.execute_internal, hidden module commands without sight fail closed
    const organAdapter = new KeyConnectorAdapterService({} as never, connector as never, {} as never);
    const out = await organAdapter.executeTool(
      'key_connector.execute_internal',
      { businessId: BIZ, userId: USER },
      { module: 'projects', action: 'create_project', params: { name: 'Secret' } },
    );
    const inner = out.data as { success: boolean; error?: string };
    expect(inner.success).toBe(false);
    expect(inner.error).toBe(V1_TOOL_UNAVAILABLE_MESSAGE);
    expect(adapters.projects.execute).not.toHaveBeenCalled();
    expect(connectorCommandSightRefusal({ module: 'projects', action: 'create_project', parameters: {} }, newBizSight)).toBe(V1_TOOL_UNAVAILABLE_MESSAGE);
  });
});
