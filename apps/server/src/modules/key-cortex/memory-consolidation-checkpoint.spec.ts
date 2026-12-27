/**
 * MEM-CONSOLIDATION-CHECKPOINT (LC-D56):
 *
 * Verifies durable per-business nightly checkpointing and cross-replica occurrence
 * deduplication in `MemoryConsolidationService.scheduledConsolidation()`:
 *   1. First nightly sweep claims occurrence and persists a durable `IdempotencyKey`
 *      checkpoint (`memory-consolidation:<YYYY-MM-DD>`, `status: 'completed'`).
 *   2. Process restart (brand-new service instance with an empty in-memory Map and a
 *      cold/empty Redis cache) reads the durable Postgres checkpoint and skips duplicate
 *      consolidation for the same business local day.
 *   3. Multi-replica contention (shared Redis `setNx` returns false on the second replica)
 *      prevents duplicate execution across replicas.
 *   4. Failure recovery releases the Redis claim, omits the completed checkpoint, and
 *      allows the next hourly sweep during the same resting night to retry and succeed.
 *   5. Next local calendar day executes consolidation once under a fresh day checkpoint.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { MemoryConsolidationService } from './memory-consolidation.service';
import { KeyCortexCircadianService } from './key-cortex-circadian.service';

beforeEach(() => {
  vi.stubEnv('ENABLE_SCHEDULERS_IN_TEST', '1');
  vi.stubEnv('DISABLE_SCHEDULERS', '');
  vi.stubEnv('KF_DISABLE_SCHEDULERS', '');
  vi.stubEnv('KEY_DISABLED', '');
  vi.stubEnv('KEY_SAFE_MODE', '');
  vi.stubEnv('KEY_CRONS_DISABLED', '');
  vi.stubEnv('PROCESS_ROLE', '');
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

/** 06:00Z is 02:00 local in America/Port_of_Spain (UTC-4) — inside resting hours. */
const NIGHT_DAY_1 = new Date('2026-12-23T06:00:00Z');
const NIGHT_DAY_1_LATER = new Date('2026-12-23T07:00:00Z');
const NIGHT_DAY_2 = new Date('2026-12-24T06:00:00Z');

interface StoredCheckpoint {
  businessId: string;
  idempotencyKey: string;
  status: string;
  response?: Record<string, unknown>;
}

function makeInMemoryStores() {
  const checkpoints = new Map<string, StoredCheckpoint>();
  const redisKeys = new Set<string>();

  const prisma = {
    client: {
      business: {
        findMany: vi.fn(async () => [{ id: 'biz_tt_1', timezone: 'America/Port_of_Spain' }]),
      },
      idempotencyKey: {
        findUnique: vi.fn(
          async ({
            where: {
              businessId_idempotencyKey: { businessId, idempotencyKey },
            },
          }: {
            where: { businessId_idempotencyKey: { businessId: string; idempotencyKey: string } };
          }) => checkpoints.get(`${businessId}::${idempotencyKey}`) ?? null,
        ),
        upsert: vi.fn(
          async ({
            where: {
              businessId_idempotencyKey: { businessId, idempotencyKey },
            },
            create,
            update,
          }: {
            where: { businessId_idempotencyKey: { businessId: string; idempotencyKey: string } };
            create: StoredCheckpoint;
            update: Partial<StoredCheckpoint>;
          }) => {
            const composite = `${businessId}::${idempotencyKey}`;
            const existing = checkpoints.get(composite);
            const next: StoredCheckpoint = existing ? { ...existing, ...update } : { ...create };
            checkpoints.set(composite, next);
            return next;
          },
        ),
      },
    },
  };

  const redis = {
    setNx: vi.fn(async (key: string) => {
      if (redisKeys.has(key)) return false;
      redisKeys.add(key);
      return true;
    }),
    del: vi.fn(async (key: string) => {
      redisKeys.delete(key);
      return 1;
    }),
  };

  return { checkpoints, redisKeys, prisma, redis };
}

function createService(
  prisma: ReturnType<typeof makeInMemoryStores>['prisma'],
  redis: ReturnType<typeof makeInMemoryStores>['redis'] | undefined,
  runImpl?: (businessId: string) => Promise<{
    promoted: number;
    withdrawn: number;
    withdrawnCopies: number;
    conflictsResolved: number;
  }>,
) {
  const circadian = new KeyCortexCircadianService({} as never);
  const service = new MemoryConsolidationService(
    prisma as never,
    circadian as never,
    undefined,
    redis as never,
  );
  const runSpy = vi.fn(
    runImpl ??
      (async () => ({
        promoted: 2,
        withdrawn: 1,
        withdrawnCopies: 1,
        conflictsResolved: 0,
      })),
  );
  (service as unknown as { run: typeof runSpy }).run = runSpy;
  return { service, runSpy };
}

describe('MEM-CONSOLIDATION-CHECKPOINT: durable nightly checkpoint and replica dedup', () => {
  it('persists durable IdempotencyKey checkpoint and skips duplicate run after process restart even with cold Redis', async () => {
    const { checkpoints, redisKeys, prisma, redis } = makeInMemoryStores();

    // Process 1 runs nightly consolidation on day 1
    const proc1 = createService(prisma, redis);
    await proc1.service.scheduledConsolidation(NIGHT_DAY_1);

    expect(proc1.runSpy).toHaveBeenCalledTimes(1);
    expect(proc1.runSpy).toHaveBeenCalledWith('biz_tt_1');
    expect(checkpoints.get('biz_tt_1::memory-consolidation:2026-12-23')).toMatchObject({
      businessId: 'biz_tt_1',
      idempotencyKey: 'memory-consolidation:2026-12-23',
      status: 'completed',
    });

    // Simulate full container restart AND Redis flush (empty consolidatedOn Map + empty Redis)
    redisKeys.clear();
    const proc2 = createService(prisma, redis);
    await proc2.service.scheduledConsolidation(NIGHT_DAY_1_LATER);

    // Durable Postgres checkpoint must prevent a repeat run on the same local day
    expect(proc2.runSpy).toHaveBeenCalledTimes(0);
  });

  it('prevents duplicate execution across concurrent replicas via Redis occurrence claim', async () => {
    const { prisma, redis } = makeInMemoryStores();

    // Replica A claims the slot; simulate slow completion by holding before checkpoint write
    let releaseReplicaA!: () => void;
    const replicaAGate = new Promise<void>((resolve) => {
      releaseReplicaA = resolve;
    });

    const replicaA = createService(prisma, redis, async () => {
      await replicaAGate;
      return { promoted: 1, withdrawn: 0, withdrawnCopies: 0, conflictsResolved: 0 };
    });
    const replicaB = createService(prisma, redis);

    const runA = replicaA.service.scheduledConsolidation(NIGHT_DAY_1);
    // Allow Replica A to pass hasDurableCheckpoint and acquire Redis setNx
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();

    // Replica B sweeps while Replica A is still in flight
    await replicaB.service.scheduledConsolidation(NIGHT_DAY_1);
    releaseReplicaA();
    await runA;

    expect(replicaA.runSpy).toHaveBeenCalledTimes(1);
    expect(replicaB.runSpy).toHaveBeenCalledTimes(0);
  });

  it('releases Redis claim and omits completed checkpoint on failure so next hourly sweep retries cleanly', async () => {
    const { checkpoints, redisKeys, prisma, redis } = makeInMemoryStores();

    let shouldFail = true;
    const { service, runSpy } = createService(prisma, redis, async () => {
      if (shouldFail) throw new Error('transient db timeout');
      return { promoted: 3, withdrawn: 0, withdrawnCopies: 0, conflictsResolved: 1 };
    });

    await service.scheduledConsolidation(NIGHT_DAY_1);
    expect(runSpy).toHaveBeenCalledTimes(1);
    expect(redis.del).toHaveBeenCalledTimes(1);
    expect(redisKeys.size).toBe(0);
    expect(checkpoints.has('biz_tt_1::memory-consolidation:2026-12-23')).toBe(false);

    // Next hourly sweep on the same night retries and writes durable checkpoint
    shouldFail = false;
    await service.scheduledConsolidation(NIGHT_DAY_1_LATER);
    expect(runSpy).toHaveBeenCalledTimes(2);
    expect(checkpoints.get('biz_tt_1::memory-consolidation:2026-12-23')?.status).toBe('completed');
  });

  it('runs again on the next business local day under a distinct checkpoint key', async () => {
    const { checkpoints, prisma, redis } = makeInMemoryStores();

    const proc = createService(prisma, redis);
    await proc.service.scheduledConsolidation(NIGHT_DAY_1);
    await proc.service.scheduledConsolidation(NIGHT_DAY_2);

    expect(proc.runSpy).toHaveBeenCalledTimes(2);
    expect(checkpoints.has('biz_tt_1::memory-consolidation:2026-12-23')).toBe(true);
    expect(checkpoints.has('biz_tt_1::memory-consolidation:2026-12-24')).toBe(true);
  });

  it('formats canonical checkpoint keys and degrades safely when durable checkpoint upsert rejects', async () => {
    const { prisma, redis } = makeInMemoryStores();
    prisma.client.idempotencyKey.upsert.mockRejectedValueOnce(new Error('transient upsert lock'));

    const proc = createService(prisma, redis);
    expect(proc.service.checkpointKeyForDay('2026-12-23')).toBe('memory-consolidation:2026-12-23');

    await expect(proc.service.scheduledConsolidation(NIGHT_DAY_1)).resolves.toBeUndefined();
    expect(proc.runSpy).toHaveBeenCalledTimes(1);
    // In-memory L1 fallback prevents hammering the same replica within the same night
    await proc.service.scheduledConsolidation(NIGHT_DAY_1_LATER);
    expect(proc.runSpy).toHaveBeenCalledTimes(1);
  });
});
