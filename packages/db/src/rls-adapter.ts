import { AsyncLocalStorage } from 'node:async_hooks';
import { assertValidRlsBusinessId, RLS_STRICT_SETTING_KEY, RLS_TENANT_SETTING_KEY } from './rls';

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
 * (governed by the shrink-only AST census `skip-tenant-isolation-census.spec.ts`)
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

    const wrapped: DriverAdapter = {
      get provider() {
        return inner.provider;
      },
      get adapterName() {
        return inner.adapterName;
      },
      async queryRaw(query: DriverSqlQuery) {
        const safeBusinessId = resolveActiveTenantId();
        if (!safeBusinessId) {
          return inner.queryRaw(query);
        }
        return runStandaloneUnderStrictRls(safeBusinessId, (tx) => tx.queryRaw(query));
      },
      async executeRaw(query: DriverSqlQuery) {
        const safeBusinessId = resolveActiveTenantId();
        if (!safeBusinessId) {
          return inner.executeRaw(query);
        }
        return runStandaloneUnderStrictRls(safeBusinessId, (tx) => tx.executeRaw(query));
      },
      async startTransaction(isolationLevel?: string) {
        const safeBusinessId = resolveActiveTenantId();
        const tx = await inner.startTransaction(isolationLevel);
        if (!safeBusinessId) {
          return tx;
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
