/**
 * RR-LLM-ADMISSION-CONTROL (D-261, D-262, D-17):
 * Per-business concurrent in-flight admission gate for ModelGatewayService.
 *
 * - Bounds concurrent in-flight model calls per business (`ai_inflight:<businessId>`),
 *   defaulting to 6 (`AI_MAX_INFLIGHT_PER_BUSINESS`).
 * - Backed by Redis via atomic Lua acquire/release scripts with a TTL safety expiry
 *   (`AI_ADMISSION_SLOT_TTL_SECONDS`, default 120s) so crashed replicas never leak slots.
 * - Falls back cleanly to a process-local per-business counter when Redis is absent or
 *   unreachable (logging at most one warning per minute).
 * - Waits up to `AI_ADMISSION_WAIT_MS` (default 2000ms) for a slot before refusing with
 *   HTTP 429 `{ code: 'ai_capacity', service: 'ai', retryAfterMs, message }`.
 * - Capacity refusals are distinct from provider failures and never trip provider
 *   circuit breakers.
 */
import { HttpException, HttpStatus, Logger } from '@nestjs/common';

export const AI_CAPACITY_CODE = 'ai_capacity' as const;
export const AI_CAPACITY_HUMAN_MESSAGE =
  'KEY is busy for your business right now, try again in a moment';

export interface AdmissionRedisLike {
  eval(script: string, numKeys: number, ...args: (string | number)[]): Promise<unknown>;
  del?(...keys: string[]): Promise<unknown>;
}

export interface LlmAdmissionOptions {
  maxInflight?: number;
  waitMs?: number;
  slotTtlMs?: number;
  pollIntervalMs?: number;
  keyPrefix?: string;
}

export interface LlmAdmissionSlot {
  readonly businessId: string;
  readonly mode: 'redis' | 'local';
  release(): Promise<void>;
}

export class AiCapacityExceededException extends HttpException {
  readonly code = AI_CAPACITY_CODE;
  readonly retryAfterMs: number;

  constructor(retryAfterMs: number) {
    super(
      {
        code: AI_CAPACITY_CODE,
        service: 'ai',
        retryAfterMs,
        message: AI_CAPACITY_HUMAN_MESSAGE,
      },
      HttpStatus.TOO_MANY_REQUESTS,
    );
    this.retryAfterMs = retryAfterMs;
  }
}

export function isAiCapacityException(err: unknown): err is AiCapacityExceededException {
  if (err instanceof AiCapacityExceededException) return true;
  if (err instanceof HttpException && err.getStatus() === HttpStatus.TOO_MANY_REQUESTS) {
    const body = err.getResponse() as { code?: unknown } | string;
    return typeof body === 'object' && body !== null && body.code === AI_CAPACITY_CODE;
  }
  return false;
}

const ACQUIRE_LUA = `
local current = tonumber(redis.call('GET', KEYS[1]) or '0')
local limit = tonumber(ARGV[1])
local ttlMs = tonumber(ARGV[2])
if current >= limit then
  return 0
end
local nextVal = redis.call('INCR', KEYS[1])
redis.call('PEXPIRE', KEYS[1], ttlMs)
return nextVal
`;

const RELEASE_LUA = `
local current = tonumber(redis.call('GET', KEYS[1]) or '0')
if current <= 1 then
  redis.call('DEL', KEYS[1])
  return 0
end
return redis.call('DECR', KEYS[1])
`;

function envPositiveInt(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? Math.trunc(parsed) : fallback;
}

function envNonNegativeInt(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed >= 0 ? Math.trunc(parsed) : fallback;
}

export class LlmAdmissionController {
  private readonly logger = new Logger(LlmAdmissionController.name);
  private readonly localInflight = new Map<string, number>();
  private lastRedisWarnAt = 0;

  constructor(
    private readonly redis?: AdmissionRedisLike | null,
    private readonly defaults: LlmAdmissionOptions = {},
  ) {}

  private maxInflight(): number {
    return this.defaults.maxInflight ?? envPositiveInt('AI_MAX_INFLIGHT_PER_BUSINESS', 6);
  }

  private waitMs(): number {
    return this.defaults.waitMs ?? envNonNegativeInt('AI_ADMISSION_WAIT_MS', 2000);
  }

  private slotTtlMs(): number {
    return this.defaults.slotTtlMs ?? envPositiveInt('AI_ADMISSION_SLOT_TTL_SECONDS', 120) * 1000;
  }

  private pollIntervalMs(): number {
    return this.defaults.pollIntervalMs ?? 25;
  }

  private redisKey(businessId: string): string {
    const prefix = this.defaults.keyPrefix ?? 'ai_inflight:';
    return `${prefix}${businessId}`;
  }

  private warnRedisDegraded(err: unknown): void {
    const now = Date.now();
    if (now - this.lastRedisWarnAt >= 60_000) {
      this.lastRedisWarnAt = now;
      this.logger.warn(
        `LLM admission Redis unavailable — falling back to process-local counter: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  private tryAcquireLocal(businessId: string, limit: number): boolean {
    const cur = this.localInflight.get(businessId) ?? 0;
    if (cur >= limit) return false;
    this.localInflight.set(businessId, cur + 1);
    return true;
  }

  private releaseLocal(businessId: string): void {
    const cur = this.localInflight.get(businessId) ?? 0;
    if (cur <= 1) {
      this.localInflight.delete(businessId);
    } else {
      this.localInflight.set(businessId, cur - 1);
    }
  }

  private async tryAcquireOnce(businessId: string, limit: number, ttlMs: number): Promise<'redis' | 'local' | null> {
    if (this.redis) {
      try {
        const res = Number(
          await this.redis.eval(ACQUIRE_LUA, 1, this.redisKey(businessId), limit, ttlMs),
        );
        return res > 0 ? 'redis' : null;
      } catch (err: unknown) {
        this.warnRedisDegraded(err);
      }
    }
    return this.tryAcquireLocal(businessId, limit) ? 'local' : null;
  }

  async acquire(businessId: string): Promise<LlmAdmissionSlot> {
    const keyBiz = businessId || 'unknown';
    const limit = this.maxInflight();
    const maxWait = this.waitMs();
    const ttlMs = this.slotTtlMs();
    const poll = this.pollIntervalMs();
    const deadline = Date.now() + maxWait;

    while (true) {
      const mode = await this.tryAcquireOnce(keyBiz, limit, ttlMs);
      if (mode) {
        let released = false;
        return {
          businessId: keyBiz,
          mode,
          release: async () => {
            if (released) return;
            released = true;
            if (mode === 'redis' && this.redis) {
              try {
                await this.redis.eval(RELEASE_LUA, 1, this.redisKey(keyBiz));
                return;
              } catch (err: unknown) {
                this.warnRedisDegraded(err);
              }
            }
            this.releaseLocal(keyBiz);
          },
        };
      }

      const remaining = deadline - Date.now();
      if (remaining <= 0) {
        throw new AiCapacityExceededException(Math.max(250, Math.min(maxWait, 2000)));
      }
      await new Promise((resolve) => setTimeout(resolve, Math.min(poll, remaining)));
    }
  }

  getLocalInflight(businessId: string): number {
    return this.localInflight.get(businessId) ?? 0;
  }

  async acquireOrStreamError(businessId: string): Promise<
    | { ok: true; slot: LlmAdmissionSlot }
    | { ok: false; errorChunk: { type: 'error'; error: string; code: typeof AI_CAPACITY_CODE; fallbackUsed: false; fallbackProvider: undefined } }
  > {
    try {
      return { ok: true, slot: await this.acquire(businessId) };
    } catch (err: unknown) {
      if (isAiCapacityException(err)) {
        return {
          ok: false,
          errorChunk: { type: 'error', error: AI_CAPACITY_HUMAN_MESSAGE, code: AI_CAPACITY_CODE, fallbackUsed: false, fallbackProvider: undefined },
        };
      }
      throw err;
    }
  }
}
