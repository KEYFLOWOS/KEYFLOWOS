import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import * as crypto from 'node:crypto';
import { schedulersDisabled } from '../../core/config/env';

export type FederatedEngine =
  | 'ollama'
  | 'llama.cpp'
  | 'vllm'
  | 'sglang'
  | 'exo'
  | 'openai-compat-api';

export type FederatedTransport =
  | 'tailscale-wireguard'
  | 'headscale-wireguard'
  | 'cloudflare-tunnel'
  | 'mtls-private-vpc'
  | 'loopback-dev';

export type FederatedHardwareTier =
  | 'PERSONAL_LAPTOP'
  | 'OFFICE_GPU_RIG'
  | 'MANAGED_PRIVATE_CLOUD'
  | 'BAA_CERTIFIED_CLOUD';

export type FederatedOverflowPolicy =
  | 'LOCAL_ONLY_FAIL_CLOSED'
  | 'BOUNDED_CLOUD_OVERFLOW';

export type FederatedDataClassification =
  | 'PUBLIC'
  | 'INTERNAL'
  | 'CONFIDENTIAL'
  | 'PHI_CLINICAL'
  | 'RESTRICTED';

export interface FederatedNodeConfig {
  id: string;
  engine: FederatedEngine;
  hardwareTier: FederatedHardwareTier;
  transport: FederatedTransport;
  endpointUrl: string;
  authToken: string;
  models: string[];
  costPer1MTokensUsd: number;
  maxConcurrency?: number;
  verified?: boolean;
  allowPhi?: boolean;
  initialLatencyMs?: number;
}

export interface FederatedChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
}

export interface FederatedResponseSchema {
  name: string;
  schema: Record<string, unknown>;
}

export interface FederatedDispatchRequest {
  businessId: string;
  model?: string;
  messages: FederatedChatMessage[];
  responseSchema?: FederatedResponseSchema;
  phiSensitive?: boolean;
  dataClassification?: FederatedDataClassification;
  estimatedCloudCostUsd?: number;
  temperature?: number;
  maxTokens?: number;
}

export interface FederatedDispatchTelemetry {
  nodeTier: 'ZERO_DOLLAR_LOCAL_OR_PRIVATE' | 'BOUNDED_CLOUD_OVERFLOW';
  engine: FederatedEngine;
  transport: FederatedTransport;
  latencyMs: number;
  attempts: number;
  failoverCount: number;
}

export interface FederatedDispatchResult {
  ok: boolean;
  allowed: boolean;
  reason?: string;
  nodeId?: string;
  model?: string;
  costUsd?: number;
  attempts: number;
  failovers: string[];
  content?: string;
  parsedJson?: unknown;
  telemetry?: FederatedDispatchTelemetry;
}

export interface FederatedPoolSnapshot {
  overflowPolicy: FederatedOverflowPolicy;
  dailyCloudBudgetUsd: number;
  dailyCloudSpendUsd: number;
  aggregates: {
    totalLocalSuccess: number;
    totalCloudSuccess: number;
    totalFailovers: number;
    totalPhiBlocks: number;
    activeTenantsCount: number;
  };
  nodes: Array<{
    id: string;
    engine: FederatedEngine;
    hardwareTier: FederatedHardwareTier;
    transport: FederatedTransport;
    costPer1MTokensUsd: number;
    circuitState: 'CLOSED' | 'OPEN' | 'HALF_OPEN';
    ewmaLatencyMs: number;
    inFlight: number;
    totalRequests: number;
    totalFailures: number;
    lastHealthOkUtc: string | null;
  }>;
}

interface RuntimeNode {
  id: string;
  engine: FederatedEngine;
  hardwareTier: FederatedHardwareTier;
  transport: FederatedTransport;
  baseUrl: string;
  authToken: string;
  models: string[];
  costPer1MTokensUsd: number;
  maxConcurrency: number;
  verified: boolean;
  allowPhi: boolean;
  circuitState: 'CLOSED' | 'OPEN' | 'HALF_OPEN';
  consecutiveFailures: number;
  openUntilMs: number;
  inFlight: number;
  ewmaLatencyMs: number;
  lastHealthOkUtc: string | null;
  totalRequests: number;
  totalFailures: number;
}

export interface FederatedAdapterOptions {
  nodes?: FederatedNodeConfig[];
  overflowPolicy?: FederatedOverflowPolicy;
  dailyCloudBudgetUsd?: number;
  circuitFailureThreshold?: number;
  circuitCooldownMs?: number;
  requestTimeoutMs?: number;
  healthTimeoutMs?: number;
  maxInFlightPerBusiness?: number;
  kvPartitionSecret?: string;
  llmDisabled?: boolean;
  keySafeMode?: boolean;
  nowFn?: () => number;
}

const ALLOWED_ENGINES = new Set<FederatedEngine>([
  'ollama',
  'llama.cpp',
  'vllm',
  'sglang',
  'exo',
  'openai-compat-api',
]);

const ALLOWED_TRANSPORTS = new Set<FederatedTransport>([
  'tailscale-wireguard',
  'headscale-wireguard',
  'cloudflare-tunnel',
  'mtls-private-vpc',
  'loopback-dev',
]);

const NON_PHI_TIERS = new Set<FederatedHardwareTier>([
  'PERSONAL_LAPTOP',
  'OFFICE_GPU_RIG',
]);

const RESTRICTED_DATA_TIERS = new Set<FederatedDataClassification>([
  'PHI_CLINICAL',
  'RESTRICTED',
]);

function normalizeEndpointUrl(endpointUrl: string): string {
  const parsed = new URL(endpointUrl.trim());
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error(`Unsupported endpoint protocol: ${parsed.protocol}`);
  }
  const host = parsed.hostname.toLowerCase();
  const isLoopback =
    host === '127.0.0.1' ||
    host === 'localhost' ||
    host === '::1' ||
    host === '[::1]';
  if (parsed.protocol === 'http:' && !isLoopback) {
    throw new Error(`Refusing cleartext http:// for non-loopback host ${host}`);
  }
  return parsed.toString().replace(/\/+$/, '');
}

function parseBoolEnv(val: string | undefined): boolean {
  if (!val) return false;
  const v = val.trim().toLowerCase();
  return v === '1' || v === 'true' || v === 'yes' || v === 'on';
}

/**
 * KEYFLOWOS FED-INF-03A: NestJS Zero-Dollar Federated Local & Multi-Node Inference Adapter
 * (RD-DOSSIER-005).
 *
 * Bridges NestJS services (Wave 3B: ModelGatewayService) to heterogeneous $0 local/private
 * hardware nodes (founder laptop Ollama, desktop GPU vLLM/SGLang, Apple Silicon exo,
 * independent OpenAI-compatible APIs) and optional bounded cloud overflow while strictly
 * enforcing:
 *   - All 5 zero-trust transports + cleartext public HTTP refusal
 *   - Both overflow policies: LOCAL_ONLY_FAIL_CLOSED and BOUNDED_CLOUD_OVERFLOW (D-400)
 *   - Hard D-393 PHI hardware fence (KF_NODE_TRUST_VIOLATION)
 *   - OSDI '24 VTC per-business fair virtual token accounting & concurrency caps
 *   - Peak-EWMA + $0-first cost ladder + live circuit breaker + laptop-sleep failover
 *   - NDSS '25 KV-cache tenant isolation (store=false, cache_prompt=false / HMAC partition)
 *   - MLSys '25 XGrammar strict response_format JSON-Schema attachment
 *   - Privacy-safe aggregate routing telemetry (arXiv:2610.09981)
 */
@Injectable()
export class FederatedInferenceAdapter implements OnModuleDestroy {
  private readonly logger = new Logger(FederatedInferenceAdapter.name);
  private readonly runtimeNodes = new Map<string, RuntimeNode>();
  private readonly businessInFlight = new Map<string, number>();
  private readonly businessVirtualTokens = new Map<string, number>();

  private overflowPolicy: FederatedOverflowPolicy = 'LOCAL_ONLY_FAIL_CLOSED';
  private dailyCloudBudgetUsd = 0;
  private dailyCloudSpendUsd = 0;
  private circuitFailureThreshold = 1;
  private circuitCooldownMs = 30_000;
  private requestTimeoutMs = 15_000;
  private healthTimeoutMs = 3_000;
  private maxInFlightPerBusiness = 4;
  private kvPartitionSecret: string;
  private llmDisabledOverride?: boolean;
  private keySafeModeOverride?: boolean;
  private nowFn: () => number = () => Date.now();
  private pollTimer: ReturnType<typeof setInterval> | null = null;

  private totalLocalSuccess = 0;
  private totalCloudSuccess = 0;
  private totalFailovers = 0;
  private totalPhiBlocks = 0;

  constructor() {
    this.kvPartitionSecret =
      process.env.KF_FEDERATED_KV_SECRET?.trim() ||
      crypto.randomBytes(32).toString('hex');
    this.loadFromEnvironment();
  }

  /**
   * Deterministic test/programmatic configuration helper without mutating process.env.
   */
  configure(options: FederatedAdapterOptions): void {
    this.runtimeNodes.clear();
    this.businessInFlight.clear();
    this.businessVirtualTokens.clear();
    this.dailyCloudSpendUsd = 0;
    this.totalLocalSuccess = 0;
    this.totalCloudSuccess = 0;
    this.totalFailovers = 0;
    this.totalPhiBlocks = 0;

    if (options.overflowPolicy) this.overflowPolicy = options.overflowPolicy;
    if (typeof options.dailyCloudBudgetUsd === 'number') {
      this.dailyCloudBudgetUsd = Math.max(0, options.dailyCloudBudgetUsd);
    }
    if (typeof options.circuitFailureThreshold === 'number') {
      this.circuitFailureThreshold = Math.max(1, options.circuitFailureThreshold);
    }
    if (typeof options.circuitCooldownMs === 'number') {
      this.circuitCooldownMs = Math.max(100, options.circuitCooldownMs);
    }
    if (typeof options.requestTimeoutMs === 'number') {
      this.requestTimeoutMs = Math.max(100, options.requestTimeoutMs);
    }
    if (typeof options.healthTimeoutMs === 'number') {
      this.healthTimeoutMs = Math.max(100, options.healthTimeoutMs);
    }
    if (typeof options.maxInFlightPerBusiness === 'number') {
      this.maxInFlightPerBusiness = Math.max(1, options.maxInFlightPerBusiness);
    }
    if (options.kvPartitionSecret) {
      this.kvPartitionSecret = options.kvPartitionSecret;
    }
    this.llmDisabledOverride = options.llmDisabled;
    this.keySafeModeOverride = options.keySafeMode;
    if (options.nowFn) this.nowFn = options.nowFn;

    for (const node of options.nodes ?? []) {
      this.registerNode(node);
    }
  }

  private loadFromEnvironment(): void {
    const rawPolicy = process.env.KF_FEDERATED_OVERFLOW_POLICY?.trim();
    if (
      rawPolicy === 'LOCAL_ONLY_FAIL_CLOSED' ||
      rawPolicy === 'BOUNDED_CLOUD_OVERFLOW'
    ) {
      this.overflowPolicy = rawPolicy;
    }

    const rawBudget = Number(process.env.KF_FEDERATED_DAILY_CLOUD_BUDGET_USD ?? 0);
    if (Number.isFinite(rawBudget) && rawBudget >= 0) {
      this.dailyCloudBudgetUsd = rawBudget;
    }

    const rawNodesJson = process.env.KF_FEDERATED_NODES_JSON?.trim();
    if (!rawNodesJson) return;

    try {
      const parsed = JSON.parse(rawNodesJson);
      if (Array.isArray(parsed)) {
        for (const entry of parsed) {
          const authToken =
            typeof entry.authToken === 'string' && entry.authToken.trim()
              ? entry.authToken.trim()
              : typeof entry.authTokenEnv === 'string'
                ? (process.env[entry.authTokenEnv] ?? '').trim()
                : '';
          if (!authToken) continue;
          this.registerNode({ ...entry, authToken });
        }
      }
    } catch (error) {
      this.logger.warn(
        `Failed to parse KF_FEDERATED_NODES_JSON (failing closed with 0 federated nodes): ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  isConfigured(): boolean {
    return this.runtimeNodes.size > 0;
  }

  registerNode(config: FederatedNodeConfig): void {
    if (!config.id || !config.id.trim()) {
      throw new Error('Federated node id is required');
    }
    if (!ALLOWED_ENGINES.has(config.engine)) {
      throw new Error(`Unsupported engine ${String(config.engine)}`);
    }
    if (!ALLOWED_TRANSPORTS.has(config.transport)) {
      throw new Error(`Unsupported transport ${String(config.transport)}`);
    }
    if (!config.authToken || config.authToken.trim().length < 16) {
      throw new Error(`Node ${config.id} requires authToken (>=16 chars)`);
    }
    if (NON_PHI_TIERS.has(config.hardwareTier) && config.allowPhi === true) {
      throw new Error(
        `D-393 violation: node ${config.id} (${config.hardwareTier}) cannot set allowPhi=true`,
      );
    }

    const baseUrl = normalizeEndpointUrl(config.endpointUrl);
    this.runtimeNodes.set(config.id, {
      id: config.id,
      engine: config.engine,
      hardwareTier: config.hardwareTier,
      transport: config.transport,
      baseUrl,
      authToken: config.authToken.trim(),
      models: Array.isArray(config.models) ? [...config.models] : [],
      costPer1MTokensUsd: Math.max(0, Number(config.costPer1MTokensUsd ?? 0)),
      maxConcurrency: Math.max(1, Number(config.maxConcurrency ?? 2)),
      verified: config.verified !== false,
      allowPhi: Boolean(config.allowPhi && !NON_PHI_TIERS.has(config.hardwareTier)),
      circuitState: 'CLOSED',
      consecutiveFailures: 0,
      openUntilMs: 0,
      inFlight: 0,
      ewmaLatencyMs: Math.max(1, Number(config.initialLatencyMs ?? 120)),
      lastHealthOkUtc: null,
      totalRequests: 0,
      totalFailures: 0,
    });
  }

  getVirtualTokenCounter(businessId: string): number {
    return this.businessVirtualTokens.get(businessId) ?? 0;
  }

  async probePool(): Promise<
    Array<{ nodeId: string; healthy: boolean; circuitState: string; latencyMs: number }>
  > {
    const nodes = [...this.runtimeNodes.values()];
    return Promise.all(
      nodes.map(async (node) => {
        this.refreshCircuit(node);
        const res = await this.boundedFetch(
          `${node.baseUrl}/v1/models`,
          {
            method: 'GET',
            headers: {
              'X-KF-Node-Token': node.authToken,
              Authorization: `Bearer ${node.authToken}`,
            },
          },
          this.healthTimeoutMs,
        );
        if (res.ok && res.status === 200) {
          this.recordSuccess(node, res.elapsedMs);
          return {
            nodeId: node.id,
            healthy: true,
            circuitState: node.circuitState,
            latencyMs: Number(res.elapsedMs.toFixed(2)),
          };
        }
        this.recordFailure(node);
        return {
          nodeId: node.id,
          healthy: false,
          circuitState: node.circuitState,
          latencyMs: Number(res.elapsedMs.toFixed(2)),
        };
      }),
    );
  }

  startHealthPolling(intervalMs = 15_000): void {
    this.stopHealthPolling();
    if (schedulersDisabled()) {
      this.logger.log('Federated health polling disabled (DISABLE_SCHEDULERS=true)');
      return;
    }
    this.pollTimer = setInterval(() => {
      this.probePool().catch((err) => {
        this.logger.warn(
          `Federated health probe error: ${err instanceof Error ? err.message : String(err)}`,
        );
      });
    }, intervalMs);
    this.pollTimer.unref?.();
  }

  stopHealthPolling(): void {
    if (this.pollTimer !== null) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }

  onModuleDestroy(): void {
    this.stopHealthPolling();
  }

  async dispatch(req: FederatedDispatchRequest): Promise<FederatedDispatchResult> {
    const llmDisabled =
      this.llmDisabledOverride ?? parseBoolEnv(process.env.LLM_DISABLED);
    if (llmDisabled) {
      return {
        ok: false,
        allowed: false,
        reason: 'LLM_DISABLED_KILL_SWITCH',
        attempts: 0,
        failovers: [],
      };
    }

    const keySafeMode =
      this.keySafeModeOverride ?? parseBoolEnv(process.env.KEY_SAFE_MODE);
    if (keySafeMode) {
      return {
        ok: false,
        allowed: false,
        reason: 'KEY_SAFE_MODE_ACTIVE',
        attempts: 0,
        failovers: [],
      };
    }

    const bizKey = req.businessId?.trim() || 'anonymous';
    const currentBizInFlight = this.businessInFlight.get(bizKey) ?? 0;
    if (currentBizInFlight >= this.maxInFlightPerBusiness) {
      return {
        ok: false,
        allowed: false,
        reason: 'PER_BUSINESS_CONCURRENCY_CAP',
        attempts: 0,
        failovers: [],
      };
    }

    const isPhi = Boolean(
      req.phiSensitive ||
        (req.dataClassification && RESTRICTED_DATA_TIERS.has(req.dataClassification)),
    );
    const estimatedCloudCostUsd = Math.max(0, Number(req.estimatedCloudCostUsd ?? 0.01));

    const { ordered, phiBlockedCount, budgetExceeded } = this.rankCandidates(
      isPhi,
      req.model ?? '',
      estimatedCloudCostUsd,
    );

    if (ordered.length === 0) {
      if (isPhi && phiBlockedCount > 0) {
        this.totalPhiBlocks += 1;
        return {
          ok: false,
          allowed: false,
          reason: 'KF_NODE_TRUST_VIOLATION',
          attempts: 0,
          failovers: [],
        };
      }
      if (budgetExceeded) {
        return {
          ok: false,
          allowed: false,
          reason: 'KF_CLOUD_BUDGET_EXCEEDED',
          attempts: 0,
          failovers: [],
        };
      }
      return {
        ok: false,
        allowed: false,
        reason:
          this.overflowPolicy === 'LOCAL_ONLY_FAIL_CLOSED'
            ? 'NO_ELIGIBLE_LOCAL_NODE_FAIL_CLOSED'
            : 'NO_ELIGIBLE_NODE_AVAILABLE',
        attempts: 0,
        failovers: [],
      };
    }

    this.businessInFlight.set(bizKey, currentBizInFlight + 1);
    const failovers: string[] = [];
    let attempts = 0;

    try {
      for (const node of ordered) {
        if (node.costPer1MTokensUsd > 0) {
          if (this.overflowPolicy !== 'BOUNDED_CLOUD_OVERFLOW') continue;
          if (this.dailyCloudSpendUsd + estimatedCloudCostUsd > this.dailyCloudBudgetUsd) {
            return {
              ok: false,
              allowed: false,
              reason: 'KF_CLOUD_BUDGET_EXCEEDED',
              attempts,
              failovers,
            };
          }
        }

        const resolvedModel = req.model?.trim() || node.models[0] || 'default';
        const payload = this.buildIsolatedPayload(node, resolvedModel, req, bizKey);

        node.inFlight += 1;
        attempts += 1;
        let res;
        try {
          res = await this.boundedFetch(
            `${node.baseUrl}/v1/chat/completions`,
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'X-KF-Node-Token': node.authToken,
                Authorization: `Bearer ${node.authToken}`,
              },
              body: JSON.stringify(payload),
            },
            this.requestTimeoutMs,
          );
        } finally {
          node.inFlight = Math.max(0, node.inFlight - 1);
        }

        const choiceContent = res.json?.choices?.[0]?.message?.content;
        if (res.ok && res.status === 200 && typeof choiceContent === 'string') {
          this.recordSuccess(node, res.elapsedMs);
          const promptTokens = Number(res.json?.usage?.prompt_tokens ?? 16);
          const completionTokens = Number(res.json?.usage?.completion_tokens ?? 16);
          this.updateVtc(bizKey, promptTokens, completionTokens);

          if (node.costPer1MTokensUsd === 0) {
            this.totalLocalSuccess += 1;
          } else {
            this.totalCloudSuccess += 1;
            this.dailyCloudSpendUsd = Number(
              (this.dailyCloudSpendUsd + estimatedCloudCostUsd).toFixed(6),
            );
          }

          let parsedJson: unknown = undefined;
          if (req.responseSchema) {
            try {
              parsedJson = JSON.parse(choiceContent);
            } catch {
              parsedJson = undefined;
            }
          }

          return {
            ok: true,
            allowed: true,
            nodeId: node.id,
            model: resolvedModel,
            costUsd: node.costPer1MTokensUsd === 0 ? 0 : estimatedCloudCostUsd,
            attempts,
            failovers,
            content: choiceContent,
            parsedJson,
            telemetry: {
              nodeTier:
                node.costPer1MTokensUsd === 0
                  ? 'ZERO_DOLLAR_LOCAL_OR_PRIVATE'
                  : 'BOUNDED_CLOUD_OVERFLOW',
              engine: node.engine,
              transport: node.transport,
              latencyMs: Number(res.elapsedMs.toFixed(2)),
              attempts,
              failoverCount: failovers.length,
            },
          };
        }

        this.recordFailure(node);
        failovers.push(node.id);
        this.totalFailovers += 1;
      }

      return {
        ok: false,
        allowed: false,
        reason:
          this.overflowPolicy === 'LOCAL_ONLY_FAIL_CLOSED'
            ? 'NO_ELIGIBLE_LOCAL_NODE_FAIL_CLOSED'
            : 'ALL_CANDIDATE_NODES_FAILED',
        attempts,
        failovers,
      };
    } finally {
      const remaining = (this.businessInFlight.get(bizKey) ?? 1) - 1;
      if (remaining <= 0) this.businessInFlight.delete(bizKey);
      else this.businessInFlight.set(bizKey, remaining);
    }
  }

  /**
   * Privacy-safe aggregate snapshot (arXiv:2610.09981): contains zero businessId,
   * userId, prompt text, or node auth tokens.
   */
  getPrivacySafeSnapshot(): FederatedPoolSnapshot {
    return {
      overflowPolicy: this.overflowPolicy,
      dailyCloudBudgetUsd: this.dailyCloudBudgetUsd,
      dailyCloudSpendUsd: this.dailyCloudSpendUsd,
      aggregates: {
        totalLocalSuccess: this.totalLocalSuccess,
        totalCloudSuccess: this.totalCloudSuccess,
        totalFailovers: this.totalFailovers,
        totalPhiBlocks: this.totalPhiBlocks,
        activeTenantsCount: this.businessVirtualTokens.size,
      },
      nodes: [...this.runtimeNodes.values()].map((n) => ({
        id: n.id,
        engine: n.engine,
        hardwareTier: n.hardwareTier,
        transport: n.transport,
        costPer1MTokensUsd: n.costPer1MTokensUsd,
        circuitState: n.circuitState,
        ewmaLatencyMs: n.ewmaLatencyMs,
        inFlight: n.inFlight,
        totalRequests: n.totalRequests,
        totalFailures: n.totalFailures,
        lastHealthOkUtc: n.lastHealthOkUtc,
      })),
    };
  }

  private refreshCircuit(node: RuntimeNode): void {
    if (node.circuitState === 'OPEN' && this.nowFn() >= node.openUntilMs) {
      node.circuitState = 'HALF_OPEN';
    }
  }

  private recordSuccess(node: RuntimeNode, elapsedMs: number): void {
    const alpha = 0.3;
    node.ewmaLatencyMs = Number(
      ((1 - alpha) * node.ewmaLatencyMs + alpha * elapsedMs).toFixed(2),
    );
    node.consecutiveFailures = 0;
    node.circuitState = 'CLOSED';
    node.openUntilMs = 0;
    node.totalRequests += 1;
    node.lastHealthOkUtc = new Date(this.nowFn()).toISOString();
  }

  private recordFailure(node: RuntimeNode): void {
    node.consecutiveFailures += 1;
    node.totalFailures += 1;
    if (
      node.consecutiveFailures >= this.circuitFailureThreshold ||
      node.circuitState === 'HALF_OPEN'
    ) {
      node.circuitState = 'OPEN';
      node.openUntilMs = this.nowFn() + this.circuitCooldownMs;
    }
  }

  private rankCandidates(
    isPhi: boolean,
    requestedModel: string,
    estimatedCloudCostUsd: number,
  ): { ordered: RuntimeNode[]; phiBlockedCount: number; budgetExceeded: boolean } {
    const localCandidates: Array<{ node: RuntimeNode; score: number }> = [];
    const cloudCandidates: Array<{ node: RuntimeNode; score: number }> = [];
    let phiBlockedCount = 0;
    let budgetExceeded = false;

    for (const node of this.runtimeNodes.values()) {
      this.refreshCircuit(node);
      if (!node.verified) continue;
      if (node.circuitState === 'OPEN') continue;
      if (node.inFlight >= node.maxConcurrency) continue;
      if (requestedModel && node.models.length > 0 && !node.models.includes(requestedModel)) {
        continue;
      }

      if (isPhi && (!node.allowPhi || NON_PHI_TIERS.has(node.hardwareTier))) {
        phiBlockedCount += 1;
        continue;
      }

      const peakScore = node.ewmaLatencyMs * (1 + node.inFlight);
      if (node.costPer1MTokensUsd === 0) {
        localCandidates.push({ node, score: peakScore });
      } else {
        cloudCandidates.push({
          node,
          score: peakScore + node.costPer1MTokensUsd * 100,
        });
      }
    }

    localCandidates.sort((a, b) => a.score - b.score || a.node.id.localeCompare(b.node.id));
    cloudCandidates.sort((a, b) => a.score - b.score || a.node.id.localeCompare(b.node.id));

    const ordered = localCandidates.map((c) => c.node);
    if (this.overflowPolicy === 'BOUNDED_CLOUD_OVERFLOW' && cloudCandidates.length > 0) {
      if (this.dailyCloudSpendUsd + estimatedCloudCostUsd <= this.dailyCloudBudgetUsd) {
        ordered.push(...cloudCandidates.map((c) => c.node));
      } else {
        budgetExceeded = true;
      }
    }

    return { ordered, phiBlockedCount, budgetExceeded };
  }

  private updateVtc(
    businessId: string,
    promptTokens: number,
    completionTokens: number,
  ): void {
    const values = [...this.businessVirtualTokens.values()];
    const minActive = values.length > 0 ? Math.min(...values) : 0;
    const base = this.businessVirtualTokens.has(businessId)
      ? Math.max(this.businessVirtualTokens.get(businessId)!, minActive)
      : minActive;
    const delta = Math.max(1, promptTokens) + 2 * Math.max(0, completionTokens);
    this.businessVirtualTokens.set(businessId, base + delta);
  }

  private buildIsolatedPayload(
    node: RuntimeNode,
    model: string,
    req: FederatedDispatchRequest,
    businessId: string,
  ): Record<string, unknown> {
    const payload: Record<string, unknown> = {
      model,
      messages: req.messages,
      store: false,
    };

    if (typeof req.temperature === 'number') payload.temperature = req.temperature;
    if (typeof req.maxTokens === 'number') payload.max_tokens = req.maxTokens;

    if (node.engine === 'ollama' || node.engine === 'llama.cpp') {
      payload.cache_prompt = false;
    } else if (node.engine === 'vllm' || node.engine === 'sglang') {
      const partition = crypto
        .createHmac('sha256', this.kvPartitionSecret)
        .update(`kf-kv-v1:${businessId}`)
        .digest('hex')
        .slice(0, 32);
      payload.kv_tenant_partition = partition;
      payload.extra_body = {
        kv_tenant_partition: partition,
        disable_cross_tenant_prefix_cache: true,
      };
    }

    if (req.responseSchema) {
      payload.response_format = {
        type: 'json_schema',
        json_schema: {
          name: req.responseSchema.name,
          strict: true,
          schema: req.responseSchema.schema,
        },
      };
    }

    return payload;
  }

  private async boundedFetch(
    url: string,
    options: RequestInit,
    timeoutMs: number,
  ): Promise<{
    ok: boolean;
    status: number;
    elapsedMs: number;
    json: {
      choices?: Array<{ message?: { content?: unknown } }>;
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    } | null;
  }> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const startedAt = performance.now();
    try {
      const res = await fetch(url, { ...options, signal: controller.signal });
      const elapsedMs = performance.now() - startedAt;
      const text = await res.text();
      let json: {
        choices?: Array<{ message?: { content?: unknown } }>;
        usage?: { prompt_tokens?: number; completion_tokens?: number };
      } | null = null;
      try {
        json = JSON.parse(text) as {
          choices?: Array<{ message?: { content?: unknown } }>;
          usage?: { prompt_tokens?: number; completion_tokens?: number };
        };
      } catch {
        json = null;
      }
      return { ok: res.ok, status: res.status, elapsedMs, json };
    } catch {
      return {
        ok: false,
        status: 0,
        elapsedMs: performance.now() - startedAt,
        json: null,
      };
    } finally {
      clearTimeout(timer);
    }
  }
}
