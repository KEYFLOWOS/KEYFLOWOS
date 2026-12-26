import { Logger as __KfNfLogger } from '@nestjs/common';
const __kfNfLogger = new __KfNfLogger('NonFatalError');
import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { db } from '@keyflow/db';
import {
  CircuitBreakerRegistry,
  CircuitOpenError,
  acquireCursorLease,
  advanceCursorPage,
  completeCursorSync,
  createInitialSyncCursor,
  enqueueDeadLetter,
  evaluateInboundEcho,
  pruneExpiredEchoes,
  reconcileSyncRecord,
  recordCursorFailure,
  recordOutboundEcho,
  type DurableSyncCursor,
  type SyncConflictPolicy,
  type SyncConflictRecord,
  type SyncDeadLetterEntry,
  type SyncEchoEntry,
  type SyncFieldMap,
} from '@keyflow/shared';
import {
  SyncJob,
  SyncStatus,
  KeyConnectorConnection,
} from '../key-connector.types';

/**
 * ── UH-02 Durable Bi-Directional Sync & Echo-Suppression Kernel ─────────
 * Replaces the legacy in-memory `Map<string, SyncJob>` with PostgreSQL-durable
 * cursor leases, per-page crash-resume checkpoints, field-level CRDT merging,
 * content-addressed echo suppression (<= 2-hop termination), E09 circuit
 * breakers (429 Retry-After / 503 resilience), and poison-record DLQ isolation.
 *
 * Unregistered providers continue to fail honestly with
 * `UnimplementedSyncAdapterError` (D-342 / P446-STUB-04).
 * ───────────────────────────────────────────────────────────────────────
 */

export class UnimplementedSyncAdapterError extends Error {
  constructor(providerKey: string, direction: string) {
    super(`Sync adapter for provider "${providerKey}" (direction: ${direction}) is not implemented`);
    this.name = 'UnimplementedSyncAdapterError';
  }
}

export class SyncLeaseConflictError extends Error {
  readonly code = 'SYNC_LEASE_CONFLICT' as const;
  readonly reason: 'LEASE_HELD_BY_OTHER_WORKER' | 'IN_BACKOFF' | 'QUARANTINED';

  constructor(connectionId: string, reason: 'LEASE_HELD_BY_OTHER_WORKER' | 'IN_BACKOFF' | 'QUARANTINED') {
    super(`Cannot acquire sync cursor lease for connection "${connectionId}": ${reason}`);
    this.name = 'SyncLeaseConflictError';
    this.reason = reason;
  }
}

export class SyncProviderHttpError extends Error {
  readonly statusCode: number;
  readonly retryAfterMs: number | null;

  constructor(message: string, statusCode: number, retryAfterMs: number | null = null) {
    super(message);
    this.name = 'SyncProviderHttpError';
    this.statusCode = statusCode;
    this.retryAfterMs = retryAfterMs;
  }
}

export interface SyncInboundRecord {
  readonly externalId: string;
  readonly externalFields: SyncFieldMap;
  readonly projectedFields: Readonly<Record<string, unknown>>;
  readonly originTrace?: string | null;
}

export interface SyncPageResult {
  readonly records: readonly SyncInboundRecord[];
  readonly nextCursorToken: string | null;
  readonly hasMore: boolean;
}

export interface DurableSyncAdapter {
  readonly resourceType: string;
  readonly conflictPolicy?: SyncConflictPolicy;
  readonly protectedFinancialFields?: readonly string[];
  fetchPage(ctx: {
    readonly businessId: string;
    readonly connectionId: string;
    readonly cursorToken: string | null;
    readonly direction: 'inbound' | 'outbound' | 'bidirectional';
    readonly authData: Record<string, unknown> | null;
  }): Promise<SyncPageResult>;
  loadLocalState(ctx: {
    readonly businessId: string;
    readonly connectionId: string;
    readonly resourceType: string;
    readonly externalId: string;
  }): Promise<{
    readonly exists: boolean;
    readonly baseValues: Readonly<Record<string, unknown>>;
    readonly keyflowFields: SyncFieldMap;
  }>;
  applyInbound(ctx: {
    readonly businessId: string;
    readonly connectionId: string;
    readonly resourceType: string;
    readonly externalId: string;
    readonly delta: Readonly<Record<string, unknown>>;
    readonly mergedValues: Readonly<Record<string, unknown>>;
  }): Promise<void>;
  pushOutbound?(ctx: {
    readonly businessId: string;
    readonly connectionId: string;
    readonly resourceType: string;
    readonly externalId: string;
    readonly delta: Readonly<Record<string, unknown>>;
    readonly mergedValues: Readonly<Record<string, unknown>>;
    readonly originTrace: string;
  }): Promise<void>;
}

export interface PersistedSyncKernelState {
  readonly cursor: DurableSyncCursor;
  readonly echoLedger: SyncEchoEntry[];
  readonly conflicts: SyncConflictRecord[];
  readonly deadLetters: SyncDeadLetterEntry[];
}

const MAX_CONFLICTS_RETAINED = 200;
const KERNEL_SETTINGS_KEY = 'uh02SyncKernel';

export const SYNC_ENGINE_OPTIONS = Symbol('SYNC_ENGINE_OPTIONS');

@Injectable()
export class SyncEngineService {
  private readonly logger = new Logger(SyncEngineService.name);

  /** Maximum number of retries before marking a job as failed. */
  private readonly MAX_RETRIES = 3;

  /** Pluggable provider sync adapters (no fake success for unregistered providers). */
  private readonly adapters = new Map<string, DurableSyncAdapter>();

  /** E09 circuit-breaker registry protecting external providers against 429/503 storms. */
  private readonly breakers: CircuitBreakerRegistry;

  /** Deterministic worker identifier and injectable clock for testing & crash-resume proofs. */
  private readonly workerId: string;
  private readonly clock: () => number;

  constructor(
    @Optional()
    @Inject(SYNC_ENGINE_OPTIONS)
    opts?: { workerId?: string; clock?: () => number; breakerCooldownMs?: number; breakerThreshold?: number },
  ) {
    this.workerId = opts?.workerId ?? `sync-worker-${process.pid}`;
    this.clock = opts?.clock ?? (() => Date.now());
    this.breakers = new CircuitBreakerRegistry({
      failureThreshold: opts?.breakerThreshold ?? 3,
      cooldownMs: opts?.breakerCooldownMs ?? 30_000,
      halfOpenSuccessThreshold: 1,
      clock: this.clock,
    });
  }

  /**
   * Registers a live provider sync adapter on this SyncEngineService instance.
   */
  registerAdapter(providerKey: string, adapter: DurableSyncAdapter): void {
    this.adapters.set(providerKey.toLowerCase(), adapter);
  }

  // ═══════════════════════════════════════════════════════════════════════
  // Public API
  // ═══════════════════════════════════════════════════════════════════════

  /**
   * Schedule a new sync job for a connection.
   * Deduplicates durably against PostgreSQL `sync_jobs` (zero in-memory Map).
   */
  async scheduleSync(
    connection: KeyConnectorConnection,
    direction: 'inbound' | 'outbound' | 'bidirectional' = 'bidirectional',
  ): Promise<SyncJob> {
    this.logger.debug(
      `Scheduling sync for connection ${connection.id} (provider: ${connection.providerKey})`,
    );

    try {
      const existing = await this.findActiveJob(connection.id);
      if (existing) {
        this.logger.debug(`Deduped sync request — job ${existing.id} already active`);
        return existing;
      }

      const jobRecord = await db.syncJob.create({
        data: {
          connectionId: connection.id,
          providerKey: connection.providerKey,
          businessId: connection.businessId,
          status: 'scheduled',
          direction,
          recordsRead: 0,
          recordsCreated: 0,
          recordsUpdated: 0,
          recordsFailed: 0,
          error: null,
          meta: Prisma.JsonNull,
          startedAt: new Date(this.clock()),
          completedAt: null,
        },
      });

      const job = this.mapDbToSyncJob(jobRecord);
      this.logger.log(`Sync job ${job.id} scheduled for connection ${connection.id}`);
      return job;
    } catch (error: unknown) {
      this.logger.error(
        `Failed to schedule sync for ${connection.id}: ${error instanceof Error ? error.message : String(error)}`,
      );
      throw error;
    }
  }

  /**
   * Execute a sync job with durable cursor leases, per-page checkpointing,
   * field-level CRDT reconciliation, echo suppression, E09 circuit breaker,
   * and poison-record DLQ isolation.
   */
  async runSync(jobId: string): Promise<SyncJob> {
    const job = await this.loadJob(jobId);
    if (!job) throw new Error(`Sync job ${jobId} not found`);

    this.logger.log(`Running sync job ${jobId} for provider ${job.providerKey}`);

    try {
      await this.updateJobStatus(jobId, 'running');
      job.status = 'running';

      const connection = await db.integrationConnection.findUnique({
        where: { id: job.connectionId },
      });

      if (!connection) {
        throw new Error(`Connection ${job.connectionId} not found`);
      }

      const result = await this.executeProviderSync(
        job.providerKey,
        connection as unknown as {
          id: string;
          businessId: string;
          providerKey: string;
          authData?: Record<string, unknown> | null;
          settings?: Record<string, unknown> | null;
        },
        job.direction,
      );

      await db.syncJob.update({
        where: { id: jobId },
        data: {
          status: 'success',
          recordsRead: result.recordsRead,
          recordsCreated: result.recordsCreated,
          recordsUpdated: result.recordsUpdated,
          recordsFailed: result.recordsFailed,
          error: result.error ?? null,
          meta: result.meta ? JSON.stringify(result.meta) : Prisma.JsonNull,
          completedAt: new Date(this.clock()),
        },
      });

      await db.integrationConnection.update({
        where: { id: job.connectionId },
        data: { lastSyncAt: new Date(this.clock()), lastError: null },
      });

      return (await this.loadJob(jobId)) ?? job;
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`Sync job ${jobId} failed: ${message}`);

      const isNonRetryable =
        error instanceof UnimplementedSyncAdapterError ||
        error instanceof SyncLeaseConflictError;
      const currentJob = await db.syncJob.findUnique({ where: { id: jobId } });
      const parsedMeta = this.parseMeta(currentJob?.meta);
      const retries = typeof parsedMeta?.retries === 'number' ? parsedMeta.retries : 0;

      if (!isNonRetryable && retries < this.MAX_RETRIES) {
        await db.syncJob.update({
          where: { id: jobId },
          data: {
            status: 'scheduled',
            error: `Retry ${retries + 1}/${this.MAX_RETRIES}: ${message}`,
            meta: JSON.stringify({
              ...parsedMeta,
              retries: retries + 1,
              circuitOpen: error instanceof CircuitOpenError,
            }),
          },
        });
      } else {
        await db.syncJob.update({
          where: { id: jobId },
          data: {
            status: 'error',
            error: message,
            completedAt: new Date(this.clock()),
          },
        });

        await db.integrationConnection.update({
          where: { id: job.connectionId },
          data: { lastError: message },
        });
      }

      return (await this.loadJob(jobId)) ?? job;
    }
  }

  /**
   * Get current sync status for every connection belonging to a business,
   * read durably from PostgreSQL `sync_jobs` (fixes legacy in-memory Map bug).
   */
  async getSyncStatus(businessId: string): Promise<
    Array<{
      connectionId: string;
      providerKey: string;
      status: SyncStatus;
      lastSyncAt?: Date;
      lastError?: string;
    }>
  > {
    try {
      const connections = await db.integrationConnection.findMany({
        where: { businessId },
        select: {
          id: true,
          providerKey: true,
          lastSyncAt: true,
          lastError: true,
        },
      });

      const activeJobs = await db.syncJob.findMany({
        where: {
          businessId,
          status: { in: ['scheduled', 'running'] },
        },
        orderBy: { startedAt: 'desc' },
      });

      const activeByConn = new Map<string, SyncStatus>();
      for (const row of activeJobs) {
        if (!activeByConn.has(row.connectionId)) {
          activeByConn.set(row.connectionId, row.status as SyncStatus);
        }
      }

      return connections.map((c) => ({
        connectionId: c.id,
        providerKey: c.providerKey,
        status: activeByConn.get(c.id) ?? 'idle',
        lastSyncAt: c.lastSyncAt ?? undefined,
        lastError: c.lastError ?? undefined,
      }));
    } catch (error: unknown) {
      this.logger.error(
        `getSyncStatus failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      return [];
    }
  }

  /**
   * Retrieve historical sync data for a business.
   */
  async getSyncHistory(businessId: string, limit = 50): Promise<SyncJob[]> {
    try {
      const rows = await db.syncJob.findMany({
        where: { businessId },
        orderBy: { startedAt: 'desc' },
        take: limit,
      });
      return rows.map((r) => this.mapDbToSyncJob(r));
    } catch (error: unknown) {
      this.logger.error(
        `getSyncHistory failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      return [];
    }
  }

  /**
   * Read the persisted UH-02 durable sync cursor, echo ledger, conflicts, and DLQ
   * for a tenant connection.
   */
  async getDurableSyncState(
    businessId: string,
    connectionId: string,
  ): Promise<PersistedSyncKernelState | null> {
    const conn = await db.integrationConnection.findUnique({
      where: { id: connectionId },
    });
    if (!conn || conn.businessId !== businessId) return null;
    return this.readKernelState(
      conn as unknown as { id: string; settings?: Record<string, unknown> | null },
      'default',
    );
  }

  /**
   * Mark a quarantined DLQ entry as replayed so an operator can clear or re-drive it.
   */
  async markDeadLetterReplayed(
    businessId: string,
    connectionId: string,
    deadLetterId: string,
  ): Promise<boolean> {
    const conn = await db.integrationConnection.findUnique({
      where: { id: connectionId },
    });
    if (!conn || conn.businessId !== businessId) return false;
    const carrier = conn as unknown as { id: string; settings?: Record<string, unknown> | null };
    const state = this.readKernelState(carrier, 'default');
    let found = false;
    const nowMs = this.clock();
    const updatedDeadLetters = state.deadLetters.map((entry) => {
      if (entry.id === deadLetterId) {
        found = true;
        return { ...entry, replayedAtMs: nowMs };
      }
      return entry;
    });
    if (!found) return false;
    await this.writeKernelState(carrier, { ...state, deadLetters: updatedDeadLetters });
    return true;
  }

  /**
   * Retry a previously failed sync job.
   */
  async retryFailedSync(syncJobId: string): Promise<SyncJob> {
    try {
      const job = await db.syncJob.findUnique({ where: { id: syncJobId } });
      if (!job) throw new Error(`Sync job ${syncJobId} not found`);

      if (job.status !== 'error') {
        throw new Error(`Cannot retry job with status ${job.status}`);
      }

      await db.syncJob.update({
        where: { id: syncJobId },
        data: {
          status: 'scheduled',
          error: null,
          meta: JSON.stringify({ retries: 0 }),
          startedAt: new Date(this.clock()),
          completedAt: null,
        },
      });

      const reset = await this.loadJob(syncJobId);
      if (!reset) throw new Error('Failed to reset sync job');

      this.logger.log(`Retry scheduled for sync job ${syncJobId}`);
      return reset;
    } catch (error: unknown) {
      this.logger.error(
        `retryFailedSync failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      throw error;
    }
  }

  /**
   * Inspect live E09 circuit-breaker snapshot for a provider.
   */
  getProviderCircuitSnapshot(providerKey: string) {
    return this.breakers.getOrCreate(`sync:${providerKey.toLowerCase()}`).snapshot();
  }

  // ═══════════════════════════════════════════════════════════════════════
  // Durable Multi-Page Provider Sync Delegation (UH-02)
  // ═══════════════════════════════════════════════════════════════════════

  private async executeProviderSync(
    providerKey: string,
    connection: {
      id: string;
      businessId: string;
      providerKey: string;
      authData?: Record<string, unknown> | null;
      settings?: Record<string, unknown> | null;
    },
    direction: 'inbound' | 'outbound' | 'bidirectional',
  ): Promise<{
    recordsRead: number;
    recordsCreated: number;
    recordsUpdated: number;
    recordsFailed: number;
    error?: string;
    meta?: Record<string, unknown>;
  }> {
    const adapter = this.adapters.get(providerKey.toLowerCase());
    if (!adapter) {
      // P446 (D-342 Phase 1.5): no provider sync adapter registered — fail honestly.
      this.logger.warn(
        `executeProviderSync: no sync adapter implemented for ${providerKey} (direction: ${direction})`,
      );
      throw new UnimplementedSyncAdapterError(providerKey, direction);
    }

    const nowMs = this.clock();
    let state = this.readKernelState(connection, adapter.resourceType);

    // 1. Acquire durable cursor lease (blocks concurrent pods while active).
    const leaseResult = acquireCursorLease(state.cursor, {
      workerId: this.workerId,
      nowMs,
    });
    if (!leaseResult.acquired) {
      throw new SyncLeaseConflictError(connection.id, leaseResult.reason);
    }

    state = {
      ...state,
      cursor: leaseResult.cursor,
      echoLedger: pruneExpiredEchoes(state.echoLedger, nowMs),
    };
    await this.writeKernelState(connection, state);

    const breaker = this.breakers.getOrCreate(`sync:${providerKey.toLowerCase()}`);
    const expectedOriginTrace = `keyflow:${connection.businessId}:${connection.id}`;

    let recordsRead = 0;
    let recordsCreated = 0;
    let recordsUpdated = 0;
    let recordsFailed = 0;
    let echoesSuppressed = 0;
    let conflictsLogged = 0;
    let pagesProcessed = 0;

    try {
      let keepPaging = true;
      while (keepPaging) {
        const pageNow = this.clock();
        const page = await breaker.execute(() =>
          adapter.fetchPage({
            businessId: connection.businessId,
            connectionId: connection.id,
            cursorToken: state.cursor.cursorToken,
            direction,
            authData: (connection.authData as Record<string, unknown> | null) ?? null,
          }),
        );

        for (const rec of page.records) {
          recordsRead += 1;
          try {
            // 2. Echo suppression check (guarantees <= 2-hop termination / 0 infinite loops).
            const echoCheck = evaluateInboundEcho(state.echoLedger, {
              resourceType: adapter.resourceType,
              externalId: rec.externalId,
              projectedFields: rec.projectedFields,
              nowMs: this.clock(),
              originTrace: rec.originTrace ?? null,
              expectedOriginTrace,
            });
            if (echoCheck.suppressed) {
              echoesSuppressed += 1;
              continue;
            }

            // 3. Field-level LWW-with-provenance CRDT reconciliation.
            const local = await adapter.loadLocalState({
              businessId: connection.businessId,
              connectionId: connection.id,
              resourceType: adapter.resourceType,
              externalId: rec.externalId,
            });

            const reconciled = reconcileSyncRecord({
              baseValues: local.baseValues,
              keyflowFields: local.keyflowFields,
              externalFields: rec.externalFields,
              conflictPolicy: adapter.conflictPolicy,
              protectedFinancialFields: adapter.protectedFinancialFields,
            });

            if (reconciled.conflicts.length > 0) {
              conflictsLogged += reconciled.conflicts.length;
              state = {
                ...state,
                conflicts: [...state.conflicts, ...reconciled.conflicts].slice(-MAX_CONFLICTS_RETAINED),
              };
            }

            if (Object.keys(reconciled.inboundDelta).length > 0 && direction !== 'outbound') {
              await adapter.applyInbound({
                businessId: connection.businessId,
                connectionId: connection.id,
                resourceType: adapter.resourceType,
                externalId: rec.externalId,
                delta: reconciled.inboundDelta,
                mergedValues: reconciled.mergedValues,
              });
              if (local.exists) recordsUpdated += 1;
              else recordsCreated += 1;
            }

            // 4. Outbound push with pre-call echo registration.
            if (
              Object.keys(reconciled.outboundDelta).length > 0 &&
              direction !== 'inbound' &&
              typeof adapter.pushOutbound === 'function'
            ) {
              const recorded = recordOutboundEcho(state.echoLedger, {
                resourceType: adapter.resourceType,
                externalId: rec.externalId,
                projectedFields: reconciled.mergedValues,
                nowMs: this.clock(),
              });
              state = { ...state, echoLedger: recorded.ledger };
              // Persist echo digest BEFORE the outbound HTTP write fires.
              await this.writeKernelState(connection, state);

              await adapter.pushOutbound({
                businessId: connection.businessId,
                connectionId: connection.id,
                resourceType: adapter.resourceType,
                externalId: rec.externalId,
                delta: reconciled.outboundDelta,
                mergedValues: reconciled.mergedValues,
                originTrace: expectedOriginTrace,
              });
            }
          } catch (recErr: unknown) {
            // 5. Poison-record DLQ isolation: never halt healthy records in the same page!
            recordsFailed += 1;
            const recMsg = recErr instanceof Error ? recErr.message : String(recErr);
            state = {
              ...state,
              deadLetters: enqueueDeadLetter(state.deadLetters, {
                resourceType: adapter.resourceType,
                externalId: rec.externalId,
                payload: rec.projectedFields,
                error: recMsg,
                nowMs: this.clock(),
              }),
            };
          }
        }

        // 6. Durable per-page checkpoint so mid-batch crashes resume cleanly at next page!
        pagesProcessed += 1;
        state = {
          ...state,
          cursor: advanceCursorPage(state.cursor, {
            nextCursorToken: page.nextCursorToken,
            watermarkMs: pageNow,
            nowMs: this.clock(),
          }),
        };
        await this.writeKernelState(connection, state);

        keepPaging = page.hasMore && page.nextCursorToken !== null;
      }

      // 7. Complete sync and release durable lease cleanly.
      state = {
        ...state,
        cursor: completeCursorSync(state.cursor, {
          watermarkMs: this.clock(),
        }),
      };
      await this.writeKernelState(connection, state);

      return {
        recordsRead,
        recordsCreated,
        recordsUpdated,
        recordsFailed,
        meta: {
          pagesProcessed,
          echoesSuppressed,
          conflictsLogged,
          deadLetterCount: state.deadLetters.filter((d) => d.replayedAtMs === null).length,
          cursorToken: state.cursor.cursorToken,
          epoch: state.cursor.epoch,
        },
      };
    } catch (err: unknown) {
      const retryAfterMs = err instanceof SyncProviderHttpError ? err.retryAfterMs : null;
      const errMsg = err instanceof Error ? err.message : String(err);
      state = {
        ...state,
        cursor: recordCursorFailure(state.cursor, {
          error: errMsg,
          nowMs: this.clock(),
          retryAfterMs,
        }),
      };
      await this.writeKernelState(connection, state);
      throw err;
    }
  }

  // ═══════════════════════════════════════════════════════════════════════
  // Durable State & Helpers
  // ═══════════════════════════════════════════════════════════════════════

  private readKernelState(
    connection: { id: string; settings?: Record<string, unknown> | null },
    resourceType: string,
  ): PersistedSyncKernelState {
    const settings = (connection.settings as Record<string, unknown> | null) ?? {};
    const raw = settings[KERNEL_SETTINGS_KEY] as Partial<PersistedSyncKernelState> | undefined;
    return {
      cursor: raw?.cursor ?? createInitialSyncCursor(connection.id, resourceType),
      echoLedger: Array.isArray(raw?.echoLedger) ? [...raw.echoLedger] : [],
      conflicts: Array.isArray(raw?.conflicts) ? [...raw.conflicts] : [],
      deadLetters: Array.isArray(raw?.deadLetters) ? [...raw.deadLetters] : [],
    };
  }

  private async writeKernelState(
    connection: { id: string; settings?: Record<string, unknown> | null },
    state: PersistedSyncKernelState,
  ): Promise<void> {
    const prevSettings = (connection.settings as Record<string, unknown> | null) ?? {};
    const nextSettings = {
      ...prevSettings,
      [KERNEL_SETTINGS_KEY]: state,
    };
    connection.settings = nextSettings;
    await db.integrationConnection.update({
      where: { id: connection.id },
      data: { settings: nextSettings as unknown as Prisma.InputJsonValue },
    });
  }

  private async findActiveJob(connectionId: string): Promise<SyncJob | undefined> {
    const row = await db.syncJob.findFirst({
      where: {
        connectionId,
        status: { in: ['scheduled', 'running'] },
      },
      orderBy: { startedAt: 'desc' },
    });
    return row ? this.mapDbToSyncJob(row) : undefined;
  }

  private async loadJob(jobId: string): Promise<SyncJob | undefined> {
    const row = await db.syncJob.findUnique({ where: { id: jobId } });
    return row ? this.mapDbToSyncJob(row) : undefined;
  }

  private async updateJobStatus(jobId: string, status: SyncStatus): Promise<void> {
    await db.syncJob.update({
      where: { id: jobId },
      data: { status },
    });
  }

  private parseMeta(meta: unknown): Record<string, unknown> | undefined {
    if (!meta) return undefined;
    if (typeof meta === 'string') {
      try {
        return JSON.parse(meta) as Record<string, unknown>;
      } catch (__nfErr) {
        __kfNfLogger.warn(
          `[sync-engine.service] non-fatal error: ${__nfErr instanceof Error ? __nfErr.message : String(__nfErr)}`,
        );
        return undefined;
      }
    }
    return meta as Record<string, unknown>;
  }

  private mapDbToSyncJob(row: {
    id: string;
    connectionId: string;
    providerKey: string;
    businessId: string;
    status: string;
    direction: string;
    recordsRead: number;
    recordsCreated: number;
    recordsUpdated: number;
    recordsFailed: number;
    error: string | null;
    meta: unknown;
    startedAt: Date;
    completedAt: Date | null;
  }): SyncJob {
    return {
      id: row.id,
      connectionId: row.connectionId,
      providerKey: row.providerKey,
      businessId: row.businessId,
      status: row.status as SyncStatus,
      direction: row.direction as 'inbound' | 'outbound' | 'bidirectional',
      recordsRead: row.recordsRead,
      recordsCreated: row.recordsCreated,
      recordsUpdated: row.recordsUpdated,
      recordsFailed: row.recordsFailed,
      error: row.error ?? undefined,
      meta: this.parseMeta(row.meta),
      startedAt: row.startedAt,
      completedAt: row.completedAt ?? undefined,
    };
  }
}
