import { afterEach, describe, expect, it, vi } from 'vitest';
import { McpClientManagerService } from './mcp-client-manager.service';
import { FlowOrchestratorService } from '../ai/flow-orchestrator.service';
import type { BridgedTool } from './mcp.types';

const BIZ_A = 'biz-owner-a';
const BIZ_B = 'biz-other-b';

describe('McpClientManagerService — non-blocking 0ms cache & FlowOrchestrator member-only bridge', () => {
  const prevEnv = process.env.MCP_REMOTE_SERVERS;

  afterEach(() => {
    if (prevEnv === undefined) delete process.env.MCP_REMOTE_SERVERS;
    else process.env.MCP_REMOTE_SERVERS = prevEnv;
    vi.restoreAllMocks();
  });

  it('listCachedBridgedTools returns in < 25ms without stalling even when connect() hangs forever', () => {
    process.env.MCP_REMOTE_SERVERS = JSON.stringify([
      {
        key: 'motherland',
        name: 'Motherland Vault',
        url: 'http://127.0.0.1:4747/mcp',
        businessIds: [BIZ_A],
      },
    ]);
    const mcp = new McpClientManagerService();
    const connectSpy = vi.spyOn(mcp as any, 'connect').mockImplementation(() => new Promise(() => {}));

    const started = Date.now();
    const toolsA = mcp.listCachedBridgedTools(BIZ_A);
    const elapsedMs = Date.now() - started;

    expect(toolsA).toEqual([]);
    expect(elapsedMs).toBeLessThan(25);
    expect(connectSpy).toHaveBeenCalledTimes(1);

    // Second call deduplicates in-flight background refresh
    mcp.listCachedBridgedTools(BIZ_A);
    expect(connectSpy).toHaveBeenCalledTimes(1);

    // Unbound business B receives [] and triggers zero connections
    const toolsB = mcp.listCachedBridgedTools(BIZ_B);
    expect(toolsB).toEqual([]);
    expect(connectSpy).toHaveBeenCalledTimes(1);
  });

  it('returns cached tools synchronously once warm, strictly isolated to bound businessIds (D-261/D-262)', async () => {
    process.env.MCP_REMOTE_SERVERS = JSON.stringify([
      {
        key: 'motherland',
        name: 'Motherland Vault',
        url: 'http://127.0.0.1:4747/mcp',
        businessIds: [BIZ_A],
      },
    ]);
    const mcp = new McpClientManagerService();
    const fakeClient = {
      listTools: vi.fn(async () => ({
        tools: [
          { name: 'github_list_prs', description: 'List open PRs', inputSchema: { type: 'object', properties: {} } },
        ],
      })),
      close: vi.fn(async () => undefined),
    };
    vi.spyOn(mcp as any, 'connect').mockResolvedValue(fakeClient);

    // Warm via async call, then read synchronously with 0ms latency
    await mcp.listBridgedTools(BIZ_A);

    const warmA = mcp.listCachedBridgedTools(BIZ_A);
    expect(warmA).toHaveLength(1);
    expect(warmA[0].bridgedName).toBe('mcp__motherland__github_list_prs');

    // Tenant isolation: BIZ_B must NEVER see BIZ_A's cached MCP tools
    expect(mcp.listCachedBridgedTools(BIZ_B)).toEqual([]);
  });

  it('FlowOrchestratorService.selectToolsForRequest bridges cached MCP tools ONLY to authenticated members (never memberless DMs or staff envelopes)', async () => {
    const fakeBridged: BridgedTool[] = [
      {
        serverKey: 'motherland',
        serverName: 'Motherland Vault',
        name: 'github_list_prs',
        bridgedName: 'mcp__motherland__github_list_prs',
        description: 'List open GitHub PRs',
        inputSchema: { type: 'object', properties: {} },
        riskTier: 2,
        riskLevel: 'medium',
      },
    ];
    const fakeMcp = {
      isConfigured: () => true,
      listCachedBridgedTools: vi.fn((biz: string) => (biz === BIZ_A ? fakeBridged : [])),
    };

    const orchestrator = Object.create(FlowOrchestratorService.prototype) as any;
    orchestrator.roleEngine = { crewAllows: () => true };
    orchestrator.resolveToolSight = vi.fn(async () => ({ offered: () => true, refusal: () => null }));
    orchestrator.getMcp = () => fakeMcp;
    orchestrator.getJobRolePolicy = () => ({ isToolAllowed: () => true });
    orchestrator.prisma = {
      client: {
        membership: {
          findUnique: vi.fn(async () => ({ role: 'OWNER', permissionScopes: null })),
        },
        user: {
          findUnique: vi.fn(async () => ({ role: 'USER' })),
        },
      },
    };

    // 1. Authenticated member turn -> sees mcp__motherland__github_list_prs
    const memberMenu = await orchestrator.selectToolsForRequest(BIZ_A, [], 'check github prs', undefined, 'user-owner-1');
    expect(memberMenu.map((t: any) => t.function.name)).toContain('mcp__motherland__github_list_prs');

    // 2. Memberless customer DM turn -> NEVER offered MCP tools
    const dmMenu = await orchestrator.selectToolsForRequest(BIZ_A, [], 'check github prs', undefined, undefined);
    expect(dmMenu.map((t: any) => t.function.name)).not.toContain('mcp__motherland__github_list_prs');

    // 3. Position envelope (staff bridge) -> NEVER offered MCP tools
    const envMenu = await orchestrator.selectToolsForRequest(BIZ_A, [], 'check github prs', { allowedTools: ['*'] }, undefined);
    expect(envMenu.map((t: any) => t.function.name)).not.toContain('mcp__motherland__github_list_prs');

    // 4. Other tenant BIZ_B -> NEVER sees BIZ_A's MCP tools
    const bizBMenu = await orchestrator.selectToolsForRequest(BIZ_B, [], 'check github prs', undefined, 'user-owner-2');
    expect(bizBMenu.map((t: any) => t.function.name)).not.toContain('mcp__motherland__github_list_prs');
  });
});
