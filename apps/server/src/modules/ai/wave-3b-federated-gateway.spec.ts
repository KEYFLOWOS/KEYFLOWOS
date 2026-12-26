import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ModelGatewayService, type GatewayMessage, type GatewayRequest } from './model-gateway.service';
import type { FederatedInferenceAdapter, FederatedPoolSnapshot } from './federated-inference.adapter';
import { DeterministicRuntimeService } from '../../core/deterministic/phase-b-runtime.service';
import type { ComputeSidecarClient } from '../../core/deterministic/compute-sidecar.client';

function makeSnapshot(overrides: Partial<FederatedPoolSnapshot> = {}): FederatedPoolSnapshot {
  return {
    overflowPolicy: 'BOUNDED_CLOUD_OVERFLOW',
    dailyCloudBudgetUsd: 5,
    dailyCloudSpendUsd: 0,
    aggregates: {
      totalLocalSuccess: 12,
      totalCloudSuccess: 0,
      totalFailovers: 0,
      totalPhiBlocks: 0,
      activeTenantsCount: 1,
    },
    nodes: [
      {
        id: 'laptop-ollama-01',
        engine: 'ollama',
        hardwareTier: 'PERSONAL_LAPTOP',
        transport: 'tailscale-wireguard',
        costPer1MTokensUsd: 0,
        circuitState: 'CLOSED',
        ewmaLatencyMs: 140,
        inFlight: 0,
        totalRequests: 12,
        totalFailures: 0,
        lastHealthOkUtc: '2026-12-24T18:00:00.000Z',
      },
    ],
    ...overrides,
  };
}

function makeGateway(federatedAdapter?: Partial<FederatedInferenceAdapter>) {
  const prisma = { client: {} } as never;
  const llmCost = { recordUsage: vi.fn() } as never;
  const langfuse = { isEnabled: () => false } as never;
  return new ModelGatewayService(
    prisma,
    llmCost,
    langfuse,
    undefined,
    federatedAdapter as FederatedInferenceAdapter | undefined,
  );
}

describe('Wave 3B: ModelGatewayService <-> FederatedInferenceAdapter & DeterministicRuntimeService', () => {
  const prevOllamaUrl = process.env.OLLAMA_BASE_URL;

  beforeEach(() => {
    delete process.env.OLLAMA_BASE_URL;
  });

  afterEach(() => {
    if (prevOllamaUrl === undefined) delete process.env.OLLAMA_BASE_URL;
    else process.env.OLLAMA_BASE_URL = prevOllamaUrl;
  });

  it('dispatches $0 local inference through FederatedInferenceAdapter when configured without OLLAMA_BASE_URL', async () => {
    const dispatch = vi.fn().mockResolvedValue({
      ok: true,
      allowed: true,
      nodeId: 'laptop-ollama-01',
      model: 'qwen2.5:7b-instruct-q4_K_M',
      costUsd: 0,
      attempts: 1,
      failovers: [],
      content: 'Hello from your $0 local laptop node!',
    });
    const adapter: Partial<FederatedInferenceAdapter> = {
      isConfigured: () => true,
      dispatch,
      getPrivacySafeSnapshot: () => makeSnapshot(),
    };

    const gateway = makeGateway(adapter);
    const messages: GatewayMessage[] = [{ role: 'user', content: 'Summarize today revenue' }];
    const req = {
      businessId: 'biz_tt_01',
      taskCategory: 'general',
      messages,
      operationId: 'key.chat.general',
      temperature: 0.2,
      maxTokens: 256,
    } as unknown as GatewayRequest;

    // Invoke private callOllama via typed helper cast for direct unit proof
    const res = await (
      gateway as unknown as {
        callOllama: (m: GatewayMessage[], model: string, r: GatewayRequest) => Promise<{
          content: string | null;
          usage: { estimatedCost: number; totalTokens: number; costStatus: string };
        }>;
      }
    ).callOllama(messages, 'qwen2.5:7b-instruct-q4_K_M', req);

    expect(dispatch).toHaveBeenCalledTimes(1);
    expect(dispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        businessId: 'biz_tt_01',
        model: 'qwen2.5:7b-instruct-q4_K_M',
        messages: [{ role: 'user', content: 'Summarize today revenue' }],
      }),
    );
    expect(res.content).toBe('Hello from your $0 local laptop node!');
    expect(res.usage.estimatedCost).toBe(0);
    expect(res.usage.costStatus).toBe('priced');
    expect(res.usage.totalTokens).toBeGreaterThan(0);

    const status = gateway.getFederatedFabricStatus();
    expect(status.configured).toBe(true);
    expect(status.mode).toBe('FEDERATED_ZERO_DOLLAR');
    expect(status.activeLocalNodes).toBe(1);
    expect(status.totalNodes).toBe(1);
  });

  it('NC-W3B-SLEEP-FALLBACK: throws cleanly when laptop node sleeps/circuit opens so gateway triggers cloud fallback', async () => {
    const adapter: Partial<FederatedInferenceAdapter> = {
      isConfigured: () => true,
      dispatch: vi.fn().mockResolvedValue({
        ok: false,
        allowed: false,
        reason: 'ALL_NODES_EXHAUSTED_OR_OPEN',
        attempts: 1,
        failovers: ['laptop-ollama-01:ECONNREFUSED'],
      }),
      getPrivacySafeSnapshot: () =>
        makeSnapshot({
          nodes: [
            {
              ...makeSnapshot().nodes[0],
              circuitState: 'OPEN',
            },
          ],
        }),
    };

    const gateway = makeGateway(adapter);
    await expect(
      (
        gateway as unknown as {
          callOllama: (m: GatewayMessage[], model: string, r: GatewayRequest) => Promise<unknown>;
        }
      ).callOllama(
        [{ role: 'user', content: 'Plan event' }],
        'llama3.1:8b-instruct-q4_K_M',
        { businessId: 'biz_tt_01' } as GatewayRequest,
      ),
    ).rejects.toThrow(/ALL_NODES_EXHAUSTED_OR_OPEN/);

    const status = gateway.getFederatedFabricStatus();
    expect(status.mode).toBe('FEDERATED_ZERO_DOLLAR');
    expect(status.activeLocalNodes).toBe(0);
  });

  it('NC-W3B-PHI-FENCE: surfaces KF_NODE_TRUST_VIOLATION fail-closed without leaking to personal laptop', async () => {
    const adapter: Partial<FederatedInferenceAdapter> = {
      isConfigured: () => true,
      dispatch: vi.fn().mockResolvedValue({
        ok: false,
        allowed: false,
        reason: 'KF_NODE_TRUST_VIOLATION',
        attempts: 0,
        failovers: [],
      }),
      getPrivacySafeSnapshot: () => makeSnapshot(),
    };

    const gateway = makeGateway(adapter);
    await expect(
      (
        gateway as unknown as {
          callOllama: (m: GatewayMessage[], model: string, r: GatewayRequest) => Promise<unknown>;
        }
      ).callOllama(
        [{ role: 'user', content: 'Clinical note' }],
        'qwen2.5:7b-instruct-q4_K_M',
        { businessId: 'biz_tt_01' } as GatewayRequest,
      ),
    ).rejects.toThrow(/KF_NODE_TRUST_VIOLATION/);
  });

  it('reports CLOUD_ONLY when neither FederatedInferenceAdapter nor OLLAMA_BASE_URL is configured', () => {
    const gateway = makeGateway(undefined);
    const status = gateway.getFederatedFabricStatus();
    expect(status).toEqual({
      configured: false,
      mode: 'CLOUD_ONLY',
      activeLocalNodes: 0,
      totalNodes: 0,
      overflowPolicy: null,
      directOllamaConfigured: false,
      installedModels: [],
      defaultOllamaModel: null,
      preferLocalOllama: false,
      snapshot: null,
    });
  });

  it('handles empty {} Nest TestingModule provider stubs without throwing in constructor', () => {
    const gateway = makeGateway({} as Partial<FederatedInferenceAdapter>);
    const status = gateway.getFederatedFabricStatus();
    expect(status.mode).toBe('CLOUD_ONLY');
    expect(status.configured).toBe(false);
  });

  it('wires DeterministicRuntimeService.planEventCashflow() directly to ComputeSidecarClient', async () => {
    const fakeResponse = {
      status: 'OPTIMAL',
      selectedComponents: [],
      budgetAllocation: {
        availableBudgetCents: 100000,
        totalAllocatedCents: 60000,
        remainingBudgetCents: 40000,
      },
    } as unknown as Awaited<ReturnType<ComputeSidecarClient['planEventCashflow']>>;
    const mockSidecar = {
      planEventCashflow: vi.fn().mockResolvedValue(fakeResponse),
    } as unknown as ComputeSidecarClient;

    const runtime = new DeterministicRuntimeService(undefined, mockSidecar);
    const req = {
      eventName: 'Annual Gala',
      maxBudgetCents: 100000,
      minCashReserveCents: 20000,
      startingCashCents: 150000,
      components: [],
      monthlyCashflowBaseline: [],
    } as unknown as Parameters<ComputeSidecarClient['planEventCashflow']>[0];

    const out = await runtime.planEventCashflow(req);
    expect(out).toBe(fakeResponse);
    expect(mockSidecar.planEventCashflow).toHaveBeenCalledWith(req);
  });
});
