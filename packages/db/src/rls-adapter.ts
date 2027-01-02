import { AsyncLocalStorage } from 'node:async_hooks';
import {
  assertValidRlsBusinessId,
  RLS_STRICT_SETTING_KEY,
  RLS_TENANT_SETTING_KEY,
  SET_LOCAL_STRICT_RLS_SQL,
} from './rls';

/**
 * Audit Finding #1 (EG-011 Strict DB-Level RLS Binding):
 *
 * Wraps Prisma's `@prisma/adapter-pg` SqlDriverAdapterFactory so EVERY query and
 * interactive transaction executed under an active Ambient TenantContext
 * (`getCurrentBusinessId()`) automatically binds PostgreSQL's fail-closed
 * transaction-local GUCs:
 *
 *   SELECT set_config('app.rls_strict', 'on', true),
 *          set_config('app.current_business_id', $1, true)
 *
 * Because `is_local = true`, PostgreSQL clears both settings automatically at
 * COMMIT / ROLLBACK before the pooled `pg.Pool` connection can be reused by
 * another request.
 *
 * Intentional cross-tenant reads/checks marked via `skipTenantIsolation(...)`
 * (governed by the AST-enforced census `skip-tenant-isolation-census.spec.ts`)
 * run inside an internal AsyncLocalStorage bypass scope strictly limited to that
 * single Prisma call — `runWithRlsBypass` is intentionally NOT re-exported from
 * `@keyflow/db` so application code can never bypass RLS outside the census.
 */

export const SET_LOCAL_STRICT_AND_TENANT_RLS_SQL =
  `SELECT set_config('${RLS_STRICT_SETTING_KEY}', 'on', true), set_config('${RLS_TENANT_SETTING_KEY}', $1, true)` as const;

export const CLEAR_LOCAL_RLS_SQL =
  `SELECT set_config('${RLS_STRICT_SETTING_KEY}', '', true), set_config('${RLS_TENANT_SETTING_KEY}', '', true)` as const;

const STRING_ARG_TYPE = Object.freeze({ scalarType: 'string', arity: 'scalar' });

const rlsBypassStorage = new AsyncLocalStorage<boolean>();
const rlsUserStorage = new AsyncLocalStorage<string>();

/**
 * Binds transaction-local `app.current_user_id` (while keeping `app.rls_strict = 'on'`)
 * for narrow pre-tenant self-discovery / self-cleanup operations (`memberships` and
 * `push_subscriptions`). Fails closed on invalid userId formats.
 */
export function runWithRlsUserContext<T>(userId: string, fn: () => T): T {
  const safeUserId = assertValidRlsBusinessId(userId);
  return rlsUserStorage.run(safeUserId, fn);
}

/** Returns the active pre-tenant RLS userId, if inside `runWithRlsUserContext`. */
export function getCurrentRlsUserId(): string | undefined {
  return rlsUserStorage.getStore();
}

interface RlsBatchState {
  tx: DriverTransaction | null;
  boundBusinessId: string | null;
  aborted: boolean;
  closed: boolean;
  chain: Promise<unknown>;
}

const rlsBatchStorage = new AsyncLocalStorage<RlsBatchState>();

/**
 * Wave 8 (GENE-16 / AWS & CrunchyData Multi-Tenant RLS Pooling):
 * Executes a tenant-scoped multi-query workflow inside a single lazily-opened
 * transaction-local strict RLS scope (`BEGIN` + `set_config(..., is_local=true)`
 * once, N queries on that connection, single `COMMIT` on exit), reducing
 * per-query round-trips from 4N to N+3 while preserving fail-closed isolation:
 *
 *   - Operations on the shared transaction serialize through an internal queue
 *     so a `skipTenantIsolation` clear/restore can never race another query.
 *   - A mid-scope tenant switch never reuses the batch's bound transaction and
 *     falls back to an isolated standalone strict RLS transaction.
 *   - Any query or callback error rolls back and releases the connection cleanly.
 *   - Nested `runWithRlsTransactionBatch` calls join the active outer batch.
 */
export async function runWithRlsTransactionBatch<T>(fn: () => Promise<T>): Promise<T> {
  const existing = rlsBatchStorage.getStore();
  if (existing && !existing.closed && !existing.aborted) {
    return fn();
  }

  const state: RlsBatchState = {
    tx: null,
    boundBusinessId: null,
    aborted: false,
    closed: false,
    chain: Promise.resolve(),
  };

  return rlsBatchStorage.run(state, async () => {
    try {
      const result = await fn();
      await state.chain.catch(() => undefined);
      if (state.tx && !state.aborted) {
        const tx = state.tx;
        state.tx = null;
        state.closed = true;
        try {
          await tx.executeRaw(controlSql('COMMIT'));
          await tx.commit();
        } catch (commitErr) {
          await safeRollbackAndRelease(tx).catch(() => undefined);
          throw commitErr;
        }
      } else {
        state.closed = true;
      }
      return result;
    } catch (err) {
      await state.chain.catch(() => undefined);
      state.closed = true;
      if (state.tx && !state.aborted) {
        const tx = state.tx;
        state.tx = null;
        state.aborted = true;
        await safeRollbackAndRelease(tx).catch(() => undefined);
      }
      throw err;
    }
  });
}

/** Returns true iff the current async frame is inside an active `runWithRlsTransactionBatch` scope. */
export function isRlsTransactionBatchActive(): boolean {
  const state = rlsBatchStorage.getStore();
  return Boolean(state && !state.closed && !state.aborted);
}

/**
 * Internal-only helper used by `packages/db/src/client.ts` when an operation
 * carries `__skipTenantIsolation: true`. Never export from `packages/db/src/index.ts`.
 */
export function runWithRlsBypass<T>(fn: () => T): T {
  return rlsBypassStorage.run(true, fn);
}

/** Returns true iff the current async frame is inside an explicit `skipTenantIsolation` call. */
export function isRlsBypassActive(): boolean {
  return rlsBypassStorage.getStore() === true;
}

export interface DriverSqlQuery {
  sql: string;
  args: unknown[];
  argTypes: Array<{ scalarType: string; arity: string; dbType?: string }>;
}

export interface DriverQueryable {
  readonly provider?: string;
  readonly adapterName?: string;
  queryRaw(query: DriverSqlQuery): Promise<unknown>;
  executeRaw(query: DriverSqlQuery): Promise<number>;
}

export interface DriverTransaction extends DriverQueryable {
  readonly options: unknown;
  commit(): Promise<void>;
  rollback(): Promise<void>;
}

export interface DriverAdapter extends DriverQueryable {
  startTransaction(isolationLevel?: string): Promise<DriverTransaction>;
  executeScript?(script: string): Promise<void>;
  getConnectionInfo?(): unknown;
  dispose?(): Promise<void>;
  underlyingDriver?(): unknown;
}

export interface DriverAdapterFactory {
  readonly provider: string;
  readonly adapterName: string;
  connect(): Promise<DriverAdapter>;
  connectToShadowDb?(): Promise<DriverAdapter>;
}

function bindStrictRlsQuery(safeBusinessId: string): DriverSqlQuery {
  return {
    sql: SET_LOCAL_STRICT_AND_TENANT_RLS_SQL,
    args: [safeBusinessId],
    argTypes: [STRING_ARG_TYPE],
  };
}

function clearLocalRlsQuery(): DriverSqlQuery {
  return {
    sql: CLEAR_LOCAL_RLS_SQL,
    args: [],
    argTypes: [],
  };
}

function restoreStrictRlsQuery(): DriverSqlQuery {
  return {
    sql: SET_LOCAL_STRICT_RLS_SQL,
    args: [],
    argTypes: [],
  };
}

function controlSql(sql: 'COMMIT' | 'ROLLBACK'): DriverSqlQuery {
  return { sql, args: [], argTypes: [] };
}

async function safeRollbackAndRelease(tx: DriverTransaction): Promise<void> {
  try {
    await tx.executeRaw(controlSql('ROLLBACK'));
  } catch {
    // Best effort: connection may already be broken/aborted; release still runs below.
  }
  await tx.rollback();
}

/**
 * Wraps an already-RLS-bound interactive transaction so an explicit
 * `skipTenantIsolation(...)` query inside that transaction temporarily clears
 * the transaction-local RLS GUCs for that single query and immediately restores
 * strict tenant RLS before returning.
 */
function wrapStrictRlsTransaction(
  tx: DriverTransaction,
  safeBusinessId: string,
): DriverTransaction {
  async function runQueryWithOptionalBypass<T>(
    exec: () => Promise<T>,
  ): Promise<T> {
    if (!isRlsBypassActive()) {
      return exec();
    }
    await tx.queryRaw(clearLocalRlsQuery());
    let queryFailed = false;
    try {
      return await exec();
    } catch (err) {
      queryFailed = true;
      throw err;
    } finally {
      if (!queryFailed) {
        await tx.queryRaw(bindStrictRlsQuery(safeBusinessId));
      }
    }
  }

  return {
    get provider() {
      return tx.provider;
    },
    get adapterName() {
      return tx.adapterName;
    },
    get options() {
      return tx.options;
    },
    queryRaw(query: DriverSqlQuery) {
      return runQueryWithOptionalBypass(() => tx.queryRaw(query));
    },
    executeRaw(query: DriverSqlQuery) {
      return runQueryWithOptionalBypass(() => tx.executeRaw(query));
    },
    commit() {
      return tx.commit();
    },
    rollback() {
      return tx.rollback();
    },
  };
}

/**
 * Wraps an interactive transaction opened without an active tenant context so
 * an explicit `skipTenantIsolation(...)` query inside that transaction clears
 * role-level `app.rls_strict = 'on'` for that single query and immediately
 * restores strict mode before returning.
 */
function wrapUnboundRlsTransaction(tx: DriverTransaction): DriverTransaction {
  async function runQueryWithOptionalBypass<T>(exec: () => Promise<T>): Promise<T> {
    if (!isRlsBypassActive()) {
      return exec();
    }
    await tx.queryRaw(clearLocalRlsQuery());
    let queryFailed = false;
    try {
      return await exec();
    } catch (err) {
      queryFailed = true;
      throw err;
    } finally {
      if (!queryFailed) {
        await tx.queryRaw(restoreStrictRlsQuery());
      }
    }
  }

  return {
    get provider() {
      return tx.provider;
    },
    get adapterName() {
      return tx.adapterName;
    },
    get options() {
      return tx.options;
    },
    queryRaw(query: DriverSqlQuery) {
      return runQueryWithOptionalBypass(() => tx.queryRaw(query));
    },
    executeRaw(query: DriverSqlQuery) {
      return runQueryWithOptionalBypass(() => tx.executeRaw(query));
    },
    commit() {
      return tx.commit();
    },
    rollback() {
      return tx.rollback();
    },
  };
}

/**
 * Wraps a Prisma `SqlDriverAdapterFactory` (such as `PrismaPg`) so every query
 * and transaction executed under an active tenant context binds
 * `app.rls_strict = 'on'` and `app.current_business_id = $1` transaction-locally.
 */
export function createTenantRlsDriverAdapterFactory<TFactory extends DriverAdapterFactory>(
  innerFactory: TFactory,
  getTenantBusinessId: () => string | undefined,
): TFactory {
  function resolveActiveTenantId(): string | undefined {
    if (isRlsBypassActive()) {
      return undefined;
    }
    const raw = getTenantBusinessId();
    if (raw === undefined) {
      return undefined;
    }
    // Fail closed immediately on empty/whitespace/malformed tenant IDs before touching Postgres.
    return assertValidRlsBusinessId(raw);
  }

  function wrapAdapter(inner: DriverAdapter): DriverAdapter {
    async function runStandaloneWithBypass<T>(
      exec: (tx: DriverTransaction) => Promise<T>,
    ): Promise<T> {
      const tx = await inner.startTransaction();
      try {
        await tx.queryRaw(clearLocalRlsQuery());
        const result = await exec(tx);
        await tx.executeRaw(controlSql('COMMIT'));
        await tx.commit();
        return result;
      } catch (err) {
        await safeRollbackAndRelease(tx);
        throw err;
      }
    }

    async function runStandaloneUnderStrictRls<T>(
      safeBusinessId: string,
      exec: (tx: DriverTransaction) => Promise<T>,
    ): Promise<T> {
      const tx = await inner.startTransaction();
      try {
        await tx.queryRaw(bindStrictRlsQuery(safeBusinessId));
        const result = await exec(tx);
        await tx.executeRaw(controlSql('COMMIT'));
        await tx.commit();
        return result;
      } catch (err) {
        await safeRollbackAndRelease(tx);
        throw err;
      }
    }

    function enqueueOnBatch<T>(
      batch: RlsBatchState,
      safeBusinessId: string,
      exec: (tx: DriverTransaction) => Promise<T>,
    ): Promise<T> {
      const run = async (): Promise<T> => {
        if (batch.aborted || batch.closed) {
          throw new Error('Tenant RLS batch transaction is already closed or aborted');
        }
        if (!batch.tx) {
          const opened = await inner.startTransaction();
          try {
            await opened.queryRaw(bindStrictRlsQuery(safeBusinessId));
          } catch (bindErr) {
            batch.aborted = true;
            await safeRollbackAndRelease(opened).catch(() => undefined);
            throw bindErr;
          }
          batch.tx = opened;
          batch.boundBusinessId = safeBusinessId;
        }
        try {
          return await exec(batch.tx);
        } catch (err) {
          batch.aborted = true;
          const failedTx = batch.tx;
          batch.tx = null;
          await safeRollbackAndRelease(failedTx).catch(() => undefined);
          throw err;
        }
      };

      const next = batch.chain.then(run, run);
      batch.chain = next.then(() => undefined, () => undefined);
      return next;
    }

    async function runUnderStrictRls<T>(
      safeBusinessId: string,
      exec: (tx: DriverTransaction) => Promise<T>,
    ): Promise<T> {
      const batch = rlsBatchStorage.getStore();
      if (
        batch &&
        !batch.closed &&
        !batch.aborted &&
        (batch.boundBusinessId === null || batch.boundBusinessId === safeBusinessId)
      ) {
        return enqueueOnBatch(batch, safeBusinessId, exec);
      }
      return runStandaloneUnderStrictRls(safeBusinessId, exec);
    }

    const wrapped: DriverAdapter = {
      get provider() {
        return inner.provider;
      },
      get adapterName() {
        return inner.adapterName;
      },
      async queryRaw(query: DriverSqlQuery) {
        if (isRlsBypassActive()) {
          return runStandaloneWithBypass((tx) => tx.queryRaw(query));
        }
        const safeBusinessId = resolveActiveTenantId();
        if (!safeBusinessId) {
          return inner.queryRaw(query);
        }
        return runUnderStrictRls(safeBusinessId, (tx) => tx.queryRaw(query));
      },
      async executeRaw(query: DriverSqlQuery) {
        if (isRlsBypassActive()) {
          return runStandaloneWithBypass((tx) => tx.executeRaw(query));
        }
        const safeBusinessId = resolveActiveTenantId();
        if (!safeBusinessId) {
          return inner.executeRaw(query);
        }
        return runUnderStrictRls(safeBusinessId, (tx) => tx.executeRaw(query));
      },
      async startTransaction(isolationLevel?: string) {
        const bypass = isRlsBypassActive();
        const safeBusinessId = bypass ? undefined : resolveActiveTenantId();
        const tx = await inner.startTransaction(isolationLevel);
        if (bypass) {
          try {
            await tx.queryRaw(clearLocalRlsQuery());
            return tx;
          } catch (err) {
            await safeRollbackAndRelease(tx);
            throw err;
          }
        }
        if (!safeBusinessId) {
          return wrapUnboundRlsTransaction(tx);
        }
        try {
          await tx.queryRaw(bindStrictRlsQuery(safeBusinessId));
          return wrapStrictRlsTransaction(tx, safeBusinessId);
        } catch (err) {
          await safeRollbackAndRelease(tx);
          throw err;
        }
      },
      executeScript: inner.executeScript
        ? (script: string) => inner.executeScript!(script)
        : undefined,
      getConnectionInfo: inner.getConnectionInfo
        ? () => inner.getConnectionInfo!()
        : undefined,
      dispose: inner.dispose ? () => inner.dispose!() : undefined,
      underlyingDriver: inner.underlyingDriver
        ? () => inner.underlyingDriver!()
        : undefined,
    };

    return wrapped;
  }

  const factoryWrapper: DriverAdapterFactory = {
    get provider() {
      return innerFactory.provider;
    },
    get adapterName() {
      return innerFactory.adapterName;
    },
    async connect() {
      const inner = await innerFactory.connect();
      return wrapAdapter(inner);
    },
    connectToShadowDb: innerFactory.connectToShadowDb
      ? () => innerFactory.connectToShadowDb!()
      : undefined,
  };

  return factoryWrapper as TFactory;
}
