/**
 * KEY-TOOL-DOMAIN-HIDE (RND-I-KEY-SURFACE packet 1; FU-L-028, FU-L-045; D-152, D-150, D-263, D-329, D-388, D-392).
 *
 * Unit RED through the entry points main already has (the real database proof is
 * test/key-v1-domain-hide.integration.test.ts). The business's records and settings are stubbed where they are read:
 * `Business.metaData` (prisma.business.findUnique) and the legacy list (LegacyModulesService.getLegacyModules).
 *
 *   [KTDH-01] (a, FU-L-045) a business with no purchase-order or procurement rows; a member with no expenses scope asks
 *             to "create a purchase order": the Flow menu holds none of the 15 procurement tools (main offers the
 *             list and create tools), and a dispatch of inventory_create_purchase_order is refused before the
 *             marketplace is asked to write anything.
 *   [KTDH-02] (a, legacy clause) a business with a purchase order, a member who holds expenses read: the menu offers
 *             inventory_list_purchase_orders and not the create or advance tools.
 *   [KTDH-03] (c) a proposal for projects_create_task on a business with no projects is refused at creation, nothing
 *             stored (main stores it, and it runs when approved); a v1 core proposal is still stored.
 *   [KTDH-04] (b, prepare) the KEY action boundary records no helpdesk action for a business with no helpdesk rows.
 *   [KTDH-05] (e) the legacy-list read fails: the menu holds no hidden-module tool, the core menu is still built (the
 *             turn continues), and a dispatch of a hidden-module tool is refused.
 *   [KTDH-06] the Advanced CRM switch (the business's own setting) gives the deals tools, read and write.
 */
import 'reflect-metadata';
import { describe, expect, it, vi } from 'vitest';
import { ForbiddenException } from '@nestjs/common';
import { V1_HIDDEN_MODULES } from '@keyflow/shared';
import { FlowOrchestratorService, type KeyDispatchAction } from './flow-orchestrator.service';
import type { getOpenAiToolDefinitions } from './flow-tool-registry';
import type { BusinessRole } from './role-engine.service';
import type { KeyToolSight } from './key-tool-sight';
import type { JobRoleEnvelope } from '../structure/job-role-policy.service';
import type { PrismaService } from '../../core/prisma/prisma.service';
import { LegacyModulesService } from '../identity/legacy-modules.service';
import { MarketplaceService } from '../marketplace/marketplace.service';
import { CrmDealsService } from '../crm/crm-deals.service';
import { KeyActionProposalService } from '../key-autonomy/key-action-proposal.service';
import { KeyActionPolicyService } from '../key-autonomy/key-action-policy.service';
import { KeyActionBoundaryService, type ActionContext } from '../key-autonomy/action-boundary/key-action-boundary.service';
import type { CreateKeyActionProposalInput } from '../key-autonomy/key-action-proposal.types';
import { CapabilityContractService } from '../capabilities/capability-contract.service';

/** The FlowOrchestratorService internals this spec drives (private on the class; same signatures). */
interface OrchestratorInternals {
  selectToolsForRequest(
    businessId: string,
    crew: readonly BusinessRole[],
    contextText: string,
    envelope?: JobRoleEnvelope,
    principalUserId?: string | null,
    givenSight?: KeyToolSight | null,
  ): Promise<ReturnType<typeof getOpenAiToolDefinitions>>;
  executeToolAction(businessId: string, toolName: string, args: Record<string, unknown>, action?: KeyDispatchAction): Promise<unknown>;
}

/** The KeyActionProposalService internal this spec stubs (private on the class). */
interface ProposalServiceInternals {
  emitLifecycleEvent: (...args: unknown[]) => Promise<void>;
}

const quiet = { log() {}, warn() {}, error() {}, debug() {}, verbose() {} };

const PROCUREMENT_TOOLS: readonly string[] = V1_HIDDEN_MODULES.find((m) => m.key === 'procurement')!.keyTools;
const HIDDEN_TOOLS = new Set<string>(V1_HIDDEN_MODULES.flatMap((m) => [...m.keyTools]));

interface BusinessFixture {
  legacy: readonly string[] | Error;
  metaData?: Record<string, unknown>;
}

const MEMBERS: Record<string, { role: string; permissionScopes: unknown }> = {
  // No expenses scope at all.
  staff_no_expenses: { role: 'STAFF', permissionScopes: { crm: 'read', operations: 'read', expenses: 'none' } },
  // Expenses read (so the legacy case tests the sight, not the scope, RND-I FU-L-045).
  staff_expenses_read: { role: 'STAFF', permissionScopes: { crm: 'read', operations: 'read', expenses: 'read' } },
  owner: { role: 'OWNER', permissionScopes: null },
};

function harness(businesses: Record<string, BusinessFixture>) {
  const getLegacyModules = vi.fn(async (businessId: string) => {
    const fixture = businesses[businessId];
    if (!fixture) return [];
    if (fixture.legacy instanceof Error) throw fixture.legacy;
    return [...fixture.legacy];
  });
  const marketplace = {
    createPurchaseOrder: vi.fn(async () => ({ id: 'po_created' })),
    getPurchaseOrders: vi.fn(async () => ({ data: [{ id: 'po_1' }], total: 1 })),
    advancePurchaseOrderStatus: vi.fn(async () => ({ id: 'po_1' })),
  };
  const deals = {
    listDeals: vi.fn(async () => ({ deals: [], total: 0 })),
    createDeal: vi.fn(async () => ({ id: 'deal_created' })),
  };
  const providers = new Map<unknown, unknown>([
    [LegacyModulesService, { getLegacyModules }],
    [MarketplaceService, marketplace],
    [CrmDealsService, deals],
  ]);
  const prisma = {
    client: {
      business: {
        findUnique: vi.fn(async ({ where }: { where: { id: string } }) => {
          const fixture = businesses[where.id];
          return fixture ? { metaData: fixture.metaData ?? {} } : null;
        }),
      },
      membership: {
        findUnique: vi.fn(async ({ where }: { where: { userId_businessId: { userId: string } } }) => MEMBERS[where.userId_businessId.userId] ?? null),
      },
      user: { findUnique: vi.fn(async () => ({ role: 'USER' })) },
    },
  };
  const orchestrator = Object.assign(Object.create(FlowOrchestratorService.prototype), {
    logger: quiet,
    prisma,
    moduleRef: {
      get(token: unknown) {
        if (!providers.has(token)) throw new Error(`No provider for ${String((token as { name?: string })?.name ?? token)}`);
        return providers.get(token);
      },
    },
    getActionBoundary: () => ({
      adopts: () => false,
      executeFromTool: (
        _b: string,
        _t: string,
        a: Record<string, unknown>,
        c: unknown,
        exec?: (m: Record<string, unknown>, ctx: unknown) => Promise<unknown>,
      ) => (exec ? exec(a, c) : undefined),
    }),
    governance: { getToolTier: () => 2, evaluate: vi.fn() },
    roleEngine: { crewAllows: () => true },
    executionLog: { logToolExecution: vi.fn(async () => 'log_1'), log: vi.fn(async () => undefined) },
    businessGraph: { invalidateCache: vi.fn() },
    attributeExecutionLog: vi.fn(async () => undefined),
  }) as unknown as OrchestratorInternals;
  const menu = async (businessId: string, member: string, text: string): Promise<string[]> => {
    const defs = await orchestrator.selectToolsForRequest(businessId, [], text, undefined, member);
    return defs.map((d: { function: { name: string } }) => d.function.name);
  };
  return { orchestrator, menu, marketplace, deals, getLegacyModules, prisma };
}

describe('KEY-TOOL-DOMAIN-HIDE: the business tool sight at the Flow menu, the executor, the proposal writer and the boundary', () => {
  it('[KTDH-01] RED-BEFORE (a, FU-L-045): no procurement rows, a member with no expenses scope: no procurement tool is offered, and creating a purchase order is refused before anything is written', async () => {
    const { orchestrator, menu, marketplace } = harness({ biz_clean: { legacy: [] } });

    const offered = await menu('biz_clean', 'staff_no_expenses', 'create a purchase order for the supplier');
    expect(offered.filter((name) => PROCUREMENT_TOOLS.includes(name))).toEqual([]);
    // The core menu is still there.
    expect(offered).toContain('crm_list_contacts');

    await expect(
      orchestrator.executeToolAction(
        'biz_clean',
        'inventory_create_purchase_order',
        { supplierName: 'Acme Supplies', items: [{ description: 'Paper', quantity: 1, unitPrice: 10 }] },
        { surface: 'CHAT', principalUserId: 'staff_no_expenses' },
      ),
    ).rejects.toThrow(ForbiddenException);
    expect(marketplace.createPurchaseOrder).not.toHaveBeenCalled();
  });

  it('[KTDH-02] RED-BEFORE (a, legacy clause): a business with a purchase order offers a member with expenses read the purchase-order list only; create and advance stay withheld and refused', async () => {
    const { orchestrator, menu, marketplace } = harness({ biz_po: { legacy: ['procurement'] } });

    const offered = await menu('biz_po', 'staff_expenses_read', 'list purchase orders and create a purchase order');
    expect(offered).toContain('inventory_list_purchase_orders');
    expect(offered).not.toContain('inventory_create_purchase_order');
    expect(offered).not.toContain('inventory_advance_purchase_order');

    await expect(
      orchestrator.executeToolAction('biz_po', 'inventory_create_purchase_order', { supplierName: 'Acme', items: [] }, { surface: 'CHAT', principalUserId: 'owner' }),
    ).rejects.toThrow(/not available in this version/);
    expect(marketplace.createPurchaseOrder).not.toHaveBeenCalled();

    const listed = await orchestrator.executeToolAction('biz_po', 'inventory_list_purchase_orders', {}, { surface: 'CHAT', principalUserId: 'owner' });
    expect(listed).toEqual({ purchaseOrders: [{ id: 'po_1' }], total: 1 });
  });

  it('[KTDH-03] RED-BEFORE (c): a proposal for projects_create_task on a business with no projects is refused at creation and nothing is stored; a v1 core proposal is still stored', async () => {
    const getLegacyModules = vi.fn(async () => [] as string[]);
    const create = vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({ ...data, id: 'prop_1', createdAt: new Date(), updatedAt: new Date() }));
    const client = {
      business: { findUnique: vi.fn(async () => ({ metaData: {} })) },
      keyActionProposal: { create },
      $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          $executeRawUnsafe: vi.fn(async () => 0),
          $queryRawUnsafe: vi.fn(async (sql: string) => (sql.includes('transaction_read_only') ? [{ read_only: 'on' }] : (await getLegacyModules()).map((key) => ({ key })))),
        }),
      ),
    };
    const prisma = { client } as unknown as PrismaService;
    const boundary = new KeyActionBoundaryService(prisma, { get: () => new CapabilityContractService() } as never);
    const service = new KeyActionProposalService(
      prisma,
      {} as never,
      { emit: vi.fn() } as never,
      new KeyActionPolicyService(),
      {} as never,
      {} as never,
      {} as never,
      boundary,
    );
    (service as unknown as ProposalServiceInternals).emitLifecycleEvent = vi.fn(async () => undefined);

    await expect(
      service.create('biz_no_projects', {
        sourceType: 'KEY_CHAT',
        actionType: 'EXECUTE_TOOL',
        toolName: 'projects_create_task',
        title: 'Add a task to the launch project',
        payload: { toolName: 'projects_create_task', inputPayload: { projectId: 'p1', title: 'Launch' } },
      } as unknown as CreateKeyActionProposalInput),
    ).rejects.toThrow(/not available in this version/);
    expect(create).not.toHaveBeenCalled();

    const stored = await service.create('biz_no_projects', {
      sourceType: 'KEY_CHAT',
      actionType: 'EXECUTE_TOOL',
      toolName: 'crm_add_task',
      title: 'Call the customer back',
      payload: { toolName: 'crm_add_task', inputPayload: { contactId: 'c1', title: 'Call back' } },
    } as unknown as CreateKeyActionProposalInput);
    expect(stored.id).toBe('prop_1');
    expect(create).toHaveBeenCalledTimes(1);
  });

  it('[KTDH-04] RED-BEFORE (b, prepare): the action boundary records no helpdesk action for a business with no helpdesk rows', async () => {
    const create = vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({ ...data, id: 'action_1', status: 'PENDING' }));
    const client = {
      business: { findUnique: vi.fn(async () => ({ metaData: {} })), findFirst: vi.fn(async () => ({ ownerId: 'owner' })) },
      keyActionProposal: { create, findFirst: vi.fn(async () => null), update: vi.fn() },
      membership: { findUnique: vi.fn(async () => ({ role: 'OWNER', permissionScopes: null, maxApprovalTier: 4 })) },
      user: { findUnique: vi.fn(async () => ({ role: 'USER', deletedAt: null, bannedAt: null })) },
    };
    const capabilities = new CapabilityContractService();
    const legacy = { getLegacyModules: vi.fn(async () => [] as string[]) };
    const oversight = { evaluate: vi.fn(async () => ({ allowed: true, requiresQuickConfirm: false, requiresFormalApproval: true, requiresAdminApproval: false, tier: 2, reason: 'approval' })) };
    const boundary = new KeyActionBoundaryService({ client } as unknown as PrismaService, {
      get(token: unknown) {
        if (token === CapabilityContractService) return capabilities;
        if (token === LegacyModulesService) return legacy;
        return oversight;
      },
    } as never);

    await expect(
      boundary.prepare('biz_no_helpdesk', 'helpdesk_create_ticket', { title: 'Printer broken' }, { surface: 'CHAT', principalUserId: 'owner' } as ActionContext),
    ).rejects.toMatchObject({ code: 'NOT_AVAILABLE_IN_VERSION', disposition: 'DENIED' });
    expect(create).not.toHaveBeenCalled();
    expect(legacy.getLegacyModules).toHaveBeenCalledWith('biz_no_helpdesk');
  });

  it('[KTDH-05] RED-BEFORE (e): the legacy-list read fails; the menu holds no hidden-module tool, the core menu is still built, and a hidden-module dispatch is refused', async () => {
    const { orchestrator, menu, deals } = harness({
      biz_unreadable: { legacy: new Error('statement timeout'), metaData: { advancedCrm: true } },
    });

    const offered = await menu('biz_unreadable', 'owner', 'deals pipeline projects helpdesk contacts invoices');
    expect(offered.filter((name) => HIDDEN_TOOLS.has(name))).toEqual([]);
    expect(offered).toContain('crm_list_contacts');
    expect(offered).toContain('commerce_list_invoices');

    await expect(
      orchestrator.executeToolAction('biz_unreadable', 'deals_list', {}, { surface: 'CHAT', principalUserId: 'owner' }),
    ).rejects.toThrow(/not available in this version/);
    expect(deals.listDeals).not.toHaveBeenCalled();
  });

  it('[KTDH-06] RED-BEFORE: the Advanced CRM switch in the business settings gives the deals tools, read and write; a business without it and without deals rows gets none', async () => {
    const { orchestrator, menu, deals } = harness({
      biz_switch_on: { legacy: [], metaData: { advancedCrm: true } },
      biz_switch_off: { legacy: [], metaData: { advancedCrm: false } },
    });

    const on = await menu('biz_switch_on', 'owner', 'deals pipeline create a deal');
    expect(on).toContain('deals_list');
    expect(on).toContain('deals_create');
    const off = await menu('biz_switch_off', 'owner', 'deals pipeline create a deal');
    expect(off.filter((name) => name.startsWith('deals_'))).toEqual([]);

    await orchestrator.executeToolAction('biz_switch_on', 'deals_create', { title: 'New deal', value: 10 }, { surface: 'CHAT', principalUserId: 'owner' });
    expect(deals.createDeal).toHaveBeenCalledTimes(1);
  });
});
