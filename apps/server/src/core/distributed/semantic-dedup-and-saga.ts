/**
 * RUN-01: Distributed Multi-Agent Coordination Kernels
 *  1. SemanticConnectorDedup — prevents independent agents with different actionIds
 *     from double-sending to the same contact/channel within a cooldown bucket
 *     (Lamport 1978, FLP 1985, Helland 2007).
 *  2. DurableSagaCoordinator — crash-resumable multi-step connector sagas with
 *     strict reverse-order compensating transactions and fencing epochs
 *     (Garcia-Molina & Salem 1987 ACM SIGMOD; Kleppmann 2017).
 *
 * Uses existing Postgres `idempotency_keys` unique constraint (`@@unique([businessId, idempotencyKey])`)
 * — zero schema migrations, zero external dependencies (D-403 compliant).
 */

import { createHash } from 'node:crypto';

export interface IdempotencyStoreLike {
  idempotencyKey: {
    create(args: {
      data: {
        businessId: string;
        idempotencyKey: string;
        status: string;
        requestHash?: string | null;
        response?: unknown;
        error?: string | null;
      };
    }): Promise<unknown>;
    findUnique(args: {
      where: {
        businessId_idempotencyKey: {
          businessId: string;
          idempotencyKey: string;
        };
      };
    }): Promise<{
      id: string;
      status: string;
      requestHash?: string | null;
      response?: unknown;
      error?: string | null;
    } | null>;
    updateMany(args: {
      where: Record<string, unknown>;
      data: Record<string, unknown>;
    }): Promise<{ count: number }>;
    deleteMany(args: {
      where: Record<string, unknown>;
    }): Promise<{ count: number }>;
  };
}

export interface SemanticDedupRequest {
  businessId: string;
  channel: 'email' | 'whatsapp' | 'sms' | 'webhook' | string;
  recipientKey: string;
  intent: string;
  /** Cooldown window duration in milliseconds (default: 15 minutes). */
  windowMs?: number;
  /** Reference timestamp in ms (defaults to Date.now()). */
  nowMs?: number;
  /** Optional agent identifier recorded for auditability. */
  agentId?: string;
}

export interface SemanticDedupResult {
  acquired: boolean;
  deduplicated: boolean;
  dedupKey: string;
  intentHash: string;
  windowBucket: number;
  existingAgentId?: string;
}

function asResponseRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function isUniqueConstraintError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = (err as { code?: unknown }).code;
  if (code === 'P2002') return true;
  const msg = String((err as { message?: unknown }).message || '');
  return /unique constraint|duplicate key/i.test(msg);
}

/**
 * Compute deterministic semantic deduplication key across independent agents.
 */
export function buildSemanticDedupKey(req: SemanticDedupRequest): {
  dedupKey: string;
  intentHash: string;
  windowBucket: number;
} {
  const windowMs = Math.max(1_000, req.windowMs ?? 15 * 60 * 1_000);
  const nowMs = req.nowMs ?? Date.now();
  const windowBucket = Math.floor(nowMs / windowMs);
  const normalizedChannel = req.channel.trim().toLowerCase();
  const normalizedRecipient = req.recipientKey.trim().toLowerCase();
  const normalizedIntent = req.intent.trim().toLowerCase().replace(/\s+/g, ' ');
  const intentHash = createHash('sha256')
    .update(`${normalizedChannel}|${normalizedRecipient}|${normalizedIntent}`)
    .digest('hex')
    .slice(0, 24);
  const dedupKey = `semantic-dedup:${normalizedChannel}:${intentHash}:b${windowBucket}`;
  return { dedupKey, intentHash, windowBucket };
}

/**
 * Semantic Connector Deduplicator backed by Postgres `idempotency_keys`.
 */
export class SemanticConnectorDedup {
  constructor(private readonly db: IdempotencyStoreLike) {}

  async acquire(req: SemanticDedupRequest): Promise<SemanticDedupResult> {
    const { dedupKey, intentHash, windowBucket } = buildSemanticDedupKey(req);
    try {
      await this.db.idempotencyKey.create({
        data: {
          businessId: req.businessId,
          idempotencyKey: dedupKey,
          status: 'pending',
          requestHash: intentHash,
          response: {
            channel: req.channel,
            recipientKey: req.recipientKey,
            intent: req.intent,
            agentId: req.agentId ?? 'unknown',
            windowBucket,
            claimedAt: new Date(req.nowMs ?? Date.now()).toISOString(),
          },
        },
      });
      return {
        acquired: true,
        deduplicated: false,
        dedupKey,
        intentHash,
        windowBucket,
      };
    } catch (err) {
      if (!isUniqueConstraintError(err)) throw err;
      const existing = await this.db.idempotencyKey.findUnique({
        where: {
          businessId_idempotencyKey: {
            businessId: req.businessId,
            idempotencyKey: dedupKey,
          },
        },
      });
      const existingResp = asResponseRecord(existing?.response);
      return {
        acquired: false,
        deduplicated: true,
        dedupKey,
        intentHash,
        windowBucket,
        existingAgentId: typeof existingResp?.agentId === 'string' ? existingResp.agentId : undefined,
      };
    }
  }

  async markDispatched(
    businessId: string,
    dedupKey: string,
    externalMessageId?: string,
  ): Promise<void> {
    await this.db.idempotencyKey.updateMany({
      where: { businessId, idempotencyKey: dedupKey },
      data: {
        status: 'completed',
        response: externalMessageId ? { externalMessageId, dispatchedAt: new Date().toISOString() } : undefined,
      },
    });
  }

  /**
   * Release a pending semantic claim ONLY if dispatch failed before reaching the
   * external provider (preserves FLP retry liveness without allowing double-sends
   * once marked completed).
   */
  async releaseOnPreDispatchFailure(businessId: string, dedupKey: string): Promise<boolean> {
    const res = await this.db.idempotencyKey.deleteMany({
      where: { businessId, idempotencyKey: dedupKey, status: 'pending' },
    });
    return res.count > 0;
  }
}

export interface SagaStepDefinition<TCtx = Record<string, unknown>, TOut = unknown> {
  name: string;
  execute(ctx: TCtx, priorOutputs: Record<string, unknown>): Promise<TOut>;
  compensate(output: TOut, ctx: TCtx): Promise<void>;
}

export interface SagaExecutionReport {
  sagaId: string;
  status: 'COMPLETED' | 'COMPENSATED' | 'COMPENSATION_PARTIAL';
  fencingEpoch: number;
  completedSteps: string[];
  replayedSteps: string[];
  compensatedSteps: string[];
  failedStep?: string;
  error?: string;
  compensationErrors: Array<{ step: string; error: string }>;
  outputs: Record<string, unknown>;
}

/**
 * Garcia-Molina & Salem (1987) Durable Compensating Saga Coordinator with
 * crash-resume checkpointing and monotonic fencing epochs (Kleppmann 2017).
 */
export class DurableSagaCoordinator {
  constructor(private readonly db: IdempotencyStoreLike) {}

  private stepKey(sagaId: string, stepIndex: number, stepName: string): string {
    return `saga:${sagaId}:s${stepIndex}:${stepName}`;
  }

  async execute<TCtx = Record<string, unknown>>(
    businessId: string,
    sagaId: string,
    steps: Array<SagaStepDefinition<TCtx, unknown>>,
    ctx: TCtx,
    fencingEpoch = 1,
  ): Promise<SagaExecutionReport> {
    if (!businessId || !sagaId) {
      throw new Error('DurableSagaCoordinator: businessId and sagaId are required');
    }
    if (!Number.isInteger(fencingEpoch) || fencingEpoch < 1) {
      throw new RangeError('DurableSagaCoordinator: fencingEpoch must be a positive integer');
    }

    const outputs: Record<string, unknown> = {};
    const completedSteps: string[] = [];
    const replayedSteps: string[] = [];
    const executedStack: Array<{ index: number; step: SagaStepDefinition<TCtx, unknown>; output: unknown }> = [];

    for (let i = 0; i < steps.length; i++) {
      const step = steps[i];
      const key = this.stepKey(sagaId, i, step.name);

      // Crash-resume check: if step already committed in Postgres, replay output without re-executing side effect
      const existing = await this.db.idempotencyKey.findUnique({
        where: { businessId_idempotencyKey: { businessId, idempotencyKey: key } },
      });

      if (existing?.status === 'completed') {
        const existingResp = asResponseRecord(existing.response);
        const storedEpoch = Number(existingResp?.fencingEpoch ?? 0);
        if (storedEpoch > fencingEpoch) {
          throw new Error(
            `STALE_FENCING_EPOCH: worker epoch ${fencingEpoch} < committed epoch ${storedEpoch} on saga ${sagaId}`,
          );
        }
        const out = existingResp?.output;
        outputs[step.name] = out;
        completedSteps.push(step.name);
        replayedSteps.push(step.name);
        executedStack.push({ index: i, step, output: out });
        continue;
      }

      try {
        const out = await step.execute(ctx, { ...outputs });
        // Persist checkpoint atomically in idempotency_keys
        if (existing) {
          await this.db.idempotencyKey.updateMany({
            where: { businessId, idempotencyKey: key },
            data: {
              status: 'completed',
              response: { output: out, fencingEpoch, completedAt: new Date().toISOString() },
              error: null,
            },
          });
        } else {
          await this.db.idempotencyKey.create({
            data: {
              businessId,
              idempotencyKey: key,
              status: 'completed',
              response: { output: out, fencingEpoch, completedAt: new Date().toISOString() },
            },
          });
        }
        outputs[step.name] = out;
        completedSteps.push(step.name);
        executedStack.push({ index: i, step, output: out });
      } catch (err) {
        const errorMsg = err instanceof Error ? err.message : String(err);
        // Run compensating transactions in STRICT reverse order (C_{k-1} ... C_1)
        const compensatedSteps: string[] = [];
        const compensationErrors: Array<{ step: string; error: string }> = [];

        for (let j = executedStack.length - 1; j >= 0; j--) {
          const entry = executedStack[j];
          const compKey = this.stepKey(sagaId, entry.index, entry.step.name);
          try {
            await entry.step.compensate(entry.output, ctx);
            compensatedSteps.push(entry.step.name);
            await this.db.idempotencyKey.updateMany({
              where: { businessId, idempotencyKey: compKey },
              data: {
                status: 'failed',
                error: `compensated_after_${step.name}_failure`,
              },
            });
          } catch (compErr) {
            compensationErrors.push({
              step: entry.step.name,
              error: compErr instanceof Error ? compErr.message : String(compErr),
            });
          }
        }

        return {
          sagaId,
          status: compensationErrors.length === 0 ? 'COMPENSATED' : 'COMPENSATION_PARTIAL',
          fencingEpoch,
          completedSteps,
          replayedSteps,
          compensatedSteps,
          failedStep: step.name,
          error: errorMsg,
          compensationErrors,
          outputs,
        };
      }
    }

    return {
      sagaId,
      status: 'COMPLETED',
      fencingEpoch,
      completedSteps,
      replayedSteps,
      compensatedSteps: [],
      compensationErrors: [],
      outputs,
    };
  }
}
