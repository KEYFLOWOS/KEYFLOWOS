import { AsyncLocalStorage } from 'node:async_hooks';
import {
  assertValidRlsBusinessId,
  SAVE_AND_CLEAR_LOCAL_RLS_SQL,
  SET_LOCAL_STRICT_AND_USER_RLS_SQL,
  SET_LOCAL_STRICT_RLS_SQL,
} from './rls';
import {
  CLEAR_LOCAL_RLS_SQL,
  SET_LOCAL_STRICT_AND_TENANT_RLS_SQL,
} from './rls-adapter';

/**
 * Wave 14 (EG-011 / Prisma 6 N-API Strict-RLS Binding):
 *
 * Prisma 6.x invokes `@prisma/adapter-pg` callbacks from its Rust Query Engine
 * over Node.js N-API `ThreadsafeFunction`, which executes on libuv OUTSIDE the
 * caller's `AsyncLocalStorage` frame. Consequently, a driver-adapter wrapper
 * alone observes `getCurrentBusinessId() === undefined` and
 * `isRlsBypassActive() === false` under real `PrismaClient` traffic — leaving
 * production `keyflow_app` (`ALTER ROLE keyflow_app SET app.rls_strict = 'on'`)
 * with `app.current_business_id = NULL` on every query.
 *
 * This wrapper runs in pure JavaScript BEFORE crossing Prisma's N-API boundary,
 * where `AsyncLocalStorage` (`TenantContext`, `runWithRlsUserContext`) and
 * per-call bypass markers are 100% intact and concurrency-safe:
 *
 *   - Standalone model ops & raw SQL with active tenant/user/bypass context
 *     execute in a short interactive transaction with transaction-local
 *     `set_config(..., is_local = true)` bound on the pinned Postgres connection.
 *   - Interactive `db.$transaction(fn, opts)` binds `set_config(..., is_local = true)`
 *     once at transaction start and wraps `tx` so explicit bypass queries inside
 *     `tx` serialize, clear local RLS for that single query, and immediately
 *     restore the prior strict RLS scope.
 *   - Array batch `db.$transaction([p1, p2, ...], opts)` unwraps lazy deferred
 *     `PrismaPromise` elements and prepends `set_config(..., is_local = true)`
 *     as statement 0 in the same atomic transaction, slicing it off the result.
 *   - Calls with neither tenant context, user RLS context, nor bypass pass
 *     directly to `innerDb` so non-RLS tables incur zero transaction overhead
 *     and tenant tables fail closed under role-level `app.rls_strict = 'on'`.
 */

const CREATE_RAW_PRISMA_PROMISE = Symbol('kf.rls.createRawPrismaPromise');

const RAW_SQL_METHODS = new Set([
  '$queryRaw',
  '$queryRawUnsafe',
  '$executeRaw',
  '$executeRawUnsafe',
]);

/**
 * Strict allowlist of PostgreSQL transaction-header statements that Postgres
 * requires BEFORE the first query (`SELECT set_config(...)` counts as a query
 * and triggers SQLSTATE 25001 if run ahead of `SET TRANSACTION ...`).
 *
 * Security: single statement only (no semicolons, no `app.*` GUCs, no subqueries).
 * Any statement outside this allowlist forces `ensureRlsBound()` first.
 */
const SAFE_TX_PREAMBLE_SQL_RE =
  /^\s*SET\s+(?:TRANSACTION\s+(?:ISOLATION\s+LEVEL\s+(?:SERIALIZABLE|REPEATABLE\s+READ|READ\s+COMMITTED|READ\s+UNCOMMITTED)|READ\s+(?:ONLY|WRITE)|(?:NOT\s+)?DEFERRABLE)(?:\s*,\s*(?:ISOLATION\s+LEVEL\s+(?:SERIALIZABLE|REPEATABLE\s+READ|READ\s+COMMITTED|READ\s+UNCOMMITTED)|READ\s+(?:ONLY|WRITE)|(?:NOT\s+)?DEFERRABLE))*|LOCAL\s+(?:statement_timeout|lock_timeout|idle_in_transaction_session_timeout)\s*=\s*(?:'[^';\\]*'|\d+))\s*$/i;

const RLS_SINGLE_OP_TX_OPTIONS = Object.freeze({
  maxWait: 10_000,
  timeout: 30_000,
});

interface SoftDeleteTxContext {
  tx: unknown;
}

const activeSoftDeleteTxStorage = new AsyncLocalStorage<SoftDeleteTxContext>();
const softDeleteReentryStorage = new AsyncLocalStorage<boolean>();

/** Returns the active strict-RLS transaction client for soft-delete updates, if any. */
export function getActiveSoftDeleteTx<T>(): T | undefined {
  return activeSoftDeleteTxStorage.getStore()?.tx as T | undefined;
}

/** Runs soft-delete's converted `update`/`updateMany` without re-entering tenant scope injection. */
export function runSoftDeleteReentry<T>(fn: () => Promise<T>): Promise<T> {
  return softDeleteReentryStorage.run(true, fn);
}

/** True iff the current JS frame is executing a soft-delete `update`/`updateMany` already scoped by `delete`/`deleteMany`. */
export function isSoftDeleteReentry(): boolean {
  return softDeleteReentryStorage.getStore() === true;
}

interface DeferredRlsPromise<T> extends PromiseLike<T> {
  [CREATE_RAW_PRISMA_PROMISE]: () => unknown;
  catch<TResult = never>(
    onrejected?: ((reason: unknown) => TResult | PromiseLike<TResult>) | null,
  ): Promise<T | TResult>;
  finally(onfinally?: (() => void) | null): Promise<T>;
  readonly [Symbol.toStringTag]: string;
}

function createLazyRlsPromise<T>(
  createRaw: () => unknown,
  execute: () => Promise<T>,
): DeferredRlsPromise<T> {
  let started: Promise<T> | null = null;
  const run = (): Promise<T> => {
    if (!started) {
      started = Promise.resolve().then(execute);
    }
    return started;
  };

  return {
    [CREATE_RAW_PRISMA_PROMISE]: createRaw,
    [Symbol.toStringTag]: 'PrismaPromise',
    then(onfulfilled, onrejected) {
      return run().then(onfulfilled, onrejected);
    },
    catch(onrejected) {
      return run().catch(onrejected);
    },
    finally(onfinally) {
      return run().finally(onfinally);
    },
  };
}

function isDeferredRlsPromise(value: unknown): value is DeferredRlsPromise<unknown> {
  return (
    value !== null &&
    typeof value === 'object' &&
    typeof (value as Record<symbol, unknown>)[CREATE_RAW_PRISMA_PROMISE] === 'function'
  );
}

export interface StrictRlsWrapperOptions {
  getTenantBusinessId: () => string | undefined;
  getUserId: () => string | undefined;
  isBypassArgs: (args: unknown) => boolean;
}

interface TxLike {
  $queryRawUnsafe: (sql: string, ...values: unknown[]) => Promise<unknown>;
  [key: string]: unknown;
}

function wrapInteractiveTx<TTx extends TxLike>(
  rawTx: TTx,
  safeBusinessId: string | undefined,
  safeUserId: string | undefined,
  isBypassArgs: (args: unknown) => boolean,
): TTx {
  const delegateCache = new Map<PropertyKey, unknown>();
  const rawSqlCache = new Map<string, (...args: unknown[]) => unknown>();
  let bypassTail: Promise<void> | null = null;
  let rlsBound = !safeBusinessId && !safeUserId;
  let rlsBindingPromise: Promise<void> | null = null;

  async function ensureRlsBound(): Promise<void> {
    if (rlsBound) return;
    if (!rlsBindingPromise) {
      rlsBindingPromise = (async () => {
        if (safeBusinessId) {
          await rawTx.$queryRawUnsafe(SET_LOCAL_STRICT_AND_TENANT_RLS_SQL, safeBusinessId);
        } else if (safeUserId) {
          await rawTx.$queryRawUnsafe(SET_LOCAL_STRICT_AND_USER_RLS_SQL, safeUserId);
        }
        rlsBound = true;
      })().catch((err) => {
        rlsBindingPromise = null;
        throw err;
      });
    }
    await rlsBindingPromise;
  }

  async function waitForAnyBypass(): Promise<void> {
    while (bypassTail) {
      await bypassTail.catch(() => undefined);
    }
  }

  function runWithTxBypass<T>(exec: () => Promise<T>): Promise<T> {
    const prev = bypassTail ?? Promise.resolve();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const nextTail = prev.then(() => gate, () => gate);
    bypassTail = nextTail;

    return prev
      .catch(() => undefined)
      .then(async () => {
        if (rlsBindingPromise) {
          await rlsBindingPromise.catch(() => undefined);
        }
        const saved = await rawTx.$queryRawUnsafe(SAVE_AND_CLEAR_LOCAL_RLS_SQL);
        const prevStrict =
          Array.isArray(saved) && saved.length > 0 && saved[0] && typeof saved[0] === 'object'
            ? String((saved[0] as { prev_strict?: unknown }).prev_strict ?? '')
            : '';
        let failed = false;
        try {
          return await exec();
        } catch (err) {
          failed = true;
          throw err;
        } finally {
          try {
            if (!failed) {
              if (safeBusinessId) {
                await rawTx.$queryRawUnsafe(SET_LOCAL_STRICT_AND_TENANT_RLS_SQL, safeBusinessId);
                rlsBound = true;
              } else if (safeUserId) {
                await rawTx.$queryRawUnsafe(SET_LOCAL_STRICT_AND_USER_RLS_SQL, safeUserId);
                rlsBound = true;
              } else if (prevStrict === 'on') {
                await rawTx.$queryRawUnsafe(SET_LOCAL_STRICT_RLS_SQL);
              }
            }
          } finally {
            if (bypassTail === nextTail) {
              bypassTail = null;
            }
            release();
          }
        }
      });
  }

  function wrapTxDelegate(rawDelegate: Record<PropertyKey, unknown>): Record<PropertyKey, unknown> {
    const methodCache = new Map<PropertyKey, unknown>();
    return new Proxy(rawDelegate, {
      get(target, op, receiver) {
        if (methodCache.has(op)) return methodCache.get(op);
        const val = Reflect.get(target, op, receiver);
        if (typeof val !== 'function') return val;
        const wrappedOp = (...callArgs: unknown[]) => {
          const firstArg = callArgs[0];
          const bypass = isBypassArgs(firstArg);
          if (bypass) {
            return runWithTxBypass(() =>
              activeSoftDeleteTxStorage.run({ tx: rawTx }, () =>
                Promise.resolve((val as (...a: unknown[]) => unknown).apply(target, callArgs)),
              ),
            );
          }
          if (rlsBound && !bypassTail) {
            return activeSoftDeleteTxStorage.run({ tx: rawTx }, () =>
              (val as (...a: unknown[]) => unknown).apply(target, callArgs),
            );
          }
          return ensureRlsBound()
            .then(() => waitForAnyBypass())
            .then(() =>
              activeSoftDeleteTxStorage.run({ tx: rawTx }, () =>
                (val as (...a: unknown[]) => unknown).apply(target, callArgs),
              ),
            );
        };
        methodCache.set(op, wrappedOp);
        return wrappedOp;
      },
    });
  }

  function makeWrappedTxRawSql(methodName: string, rawFn: (...a: unknown[]) => unknown) {
    return (...callArgs: unknown[]) => {
      if (
        methodName === '$executeRawUnsafe' &&
        !rlsBound &&
        !rlsBindingPromise &&
        callArgs.length === 1 &&
        typeof callArgs[0] === 'string' &&
        SAFE_TX_PREAMBLE_SQL_RE.test(callArgs[0])
      ) {
        return rawFn.apply(rawTx, callArgs);
      }
      if (rlsBound && !bypassTail) {
        return rawFn.apply(rawTx, callArgs);
      }
      return ensureRlsBound()
        .then(() => waitForAnyBypass())
        .then(() => rawFn.apply(rawTx, callArgs));
    };
  }

  return new Proxy(rawTx, {
    get(target, prop, receiver) {
      if (typeof prop === 'string' && RAW_SQL_METHODS.has(prop)) {
        if (rawSqlCache.has(prop)) return rawSqlCache.get(prop);
        const val = Reflect.get(target, prop, receiver);
        if (typeof val !== 'function') return val;
        const wrapped = makeWrappedTxRawSql(prop, val as (...a: unknown[]) => unknown);
        rawSqlCache.set(prop, wrapped);
        return wrapped;
      }
      if (typeof prop === 'string' && !prop.startsWith('$') && !prop.startsWith('_')) {
        if (delegateCache.has(prop)) return delegateCache.get(prop);
        const val = Reflect.get(target, prop, receiver);
        if (val && typeof val === 'object') {
          const wrapped = wrapTxDelegate(val as Record<PropertyKey, unknown>);
          delegateCache.set(prop, wrapped);
          return wrapped;
        }
        return val;
      }
      const val = Reflect.get(target, prop, receiver);
      return typeof val === 'function' ? val.bind(target) : val;
    },
  });
}

/**
 * Wraps an extended PrismaClient so every query, raw SQL call, array batch
 * `$transaction([...])`, and interactive `$transaction(fn)` binds strict
 * PostgreSQL RLS transaction-locally in pure JS before crossing Prisma 6's
 * N-API query engine boundary.
 */
export function wrapPrismaClientWithStrictRls<TClient extends object>(
  innerDb: TClient,
  opts: StrictRlsWrapperOptions,
): TClient {
  const delegateCache = new Map<PropertyKey, unknown>();

  function resolveValidatedScope(bypass: boolean): {
    safeBusinessId: string | undefined;
    safeUserId: string | undefined;
  } {
    if (bypass) {
      return { safeBusinessId: undefined, safeUserId: undefined };
    }
    const rawBusinessId = opts.getTenantBusinessId();
    if (rawBusinessId !== undefined) {
      return {
        safeBusinessId: assertValidRlsBusinessId(rawBusinessId),
        safeUserId: undefined,
      };
    }
    const rawUserId = opts.getUserId();
    if (rawUserId !== undefined) {
      return {
        safeBusinessId: undefined,
        safeUserId: assertValidRlsBusinessId(rawUserId),
      };
    }
    return { safeBusinessId: undefined, safeUserId: undefined };
  }

  const innerAny = innerDb as unknown as {
    $transaction: (...args: unknown[]) => Promise<unknown>;
    $queryRawUnsafe: (sql: string, ...values: unknown[]) => unknown;
    [key: string]: unknown;
  };

  function wrapRootDelegate(prop: string, rawDelegate: Record<PropertyKey, unknown>): Record<PropertyKey, unknown> {
    const methodCache = new Map<PropertyKey, unknown>();
    const overrideMap = new Map<PropertyKey, unknown>();
    const overrideDescriptors = new Map<PropertyKey, PropertyDescriptor>();
    return new Proxy(rawDelegate, {
      get(target, op, receiver) {
        if (overrideMap.has(op)) {
          return overrideMap.get(op);
        }
        if (overrideDescriptors.has(op)) {
          const desc = overrideDescriptors.get(op)!;
          return desc.get ? desc.get.call(receiver) : desc.value;
        }
        if (methodCache.has(op)) return methodCache.get(op);
        const current = Reflect.get(target, op, receiver);
        if (typeof current !== 'function') return current;
        const wrappedOp = (...callArgs: unknown[]) => {
          const bypass = opts.isBypassArgs(callArgs[0]);
          const { safeBusinessId, safeUserId } = resolveValidatedScope(bypass);

          const createRaw = () => {
            const fresh = Reflect.get(target, op) as (...a: unknown[]) => unknown;
            return fresh.apply(target, callArgs);
          };

          if (!bypass && !safeBusinessId && !safeUserId) {
            return createRaw();
          }

          return createLazyRlsPromise(createRaw, async () => {
            return innerAny.$transaction(async (rawTx: TxLike) => {
              if (bypass) {
                await rawTx.$queryRawUnsafe(CLEAR_LOCAL_RLS_SQL);
              } else if (safeBusinessId) {
                await rawTx.$queryRawUnsafe(SET_LOCAL_STRICT_AND_TENANT_RLS_SQL, safeBusinessId);
              } else if (safeUserId) {
                await rawTx.$queryRawUnsafe(SET_LOCAL_STRICT_AND_USER_RLS_SQL, safeUserId);
              }
              const txDelegate = rawTx[prop] as Record<PropertyKey, (...a: unknown[]) => Promise<unknown>>;
              return activeSoftDeleteTxStorage.run({ tx: rawTx }, () =>
                txDelegate[op](...callArgs),
              );
            }, RLS_SINGLE_OP_TX_OPTIONS);
          });
        };
        methodCache.set(op, wrappedOp);
        return wrappedOp;
      },
      set(_target, op, value) {
        // Store test monkey-patches locally without mutating rawDelegate so wrappedOp's createRaw never recurses.
        overrideDescriptors.delete(op);
        overrideMap.set(op, value);
        return true;
      },
      defineProperty(_target, op, descriptor) {
        overrideMap.delete(op);
        overrideDescriptors.set(op, descriptor);
        return true;
      },
      deleteProperty(_target, op) {
        overrideMap.delete(op);
        overrideDescriptors.delete(op);
        return true;
      },
    });
  }

  const wrappedTransaction = (arg: unknown, txOptions?: unknown): Promise<unknown> => {
    const { safeBusinessId, safeUserId } = resolveValidatedScope(false);

    if (Array.isArray(arg)) {
      const rawOps = arg.map((item) =>
        isDeferredRlsPromise(item) ? item[CREATE_RAW_PRISMA_PROMISE]() : item,
      );
      if (safeBusinessId) {
        const bindOp = innerAny.$queryRawUnsafe(SET_LOCAL_STRICT_AND_TENANT_RLS_SQL, safeBusinessId);
        return innerAny
          .$transaction([bindOp, ...rawOps], txOptions)
          .then((res) => (Array.isArray(res) ? res.slice(1) : res));
      }
      if (safeUserId) {
        const bindOp = innerAny.$queryRawUnsafe(SET_LOCAL_STRICT_AND_USER_RLS_SQL, safeUserId);
        return innerAny
          .$transaction([bindOp, ...rawOps], txOptions)
          .then((res) => (Array.isArray(res) ? res.slice(1) : res));
      }
      return innerAny.$transaction(rawOps, txOptions);
    }

    if (typeof arg === 'function') {
      const userFn = arg as (tx: unknown) => Promise<unknown>;
      return innerAny.$transaction(async (rawTx: TxLike) => {
        const wrappedTx = wrapInteractiveTx(rawTx, safeBusinessId, safeUserId, opts.isBypassArgs);
        return userFn(wrappedTx);
      }, txOptions);
    }

    return innerAny.$transaction(arg, txOptions);
  };

  function makeWrappedRawSqlMethod(methodName: string) {
    return (...callArgs: unknown[]) => {
      const { safeBusinessId, safeUserId } = resolveValidatedScope(false);
      const rawFn = innerAny[methodName] as (...a: unknown[]) => unknown;
      const createRaw = () => rawFn.apply(innerDb, callArgs);
      if (!safeBusinessId && !safeUserId) {
        return createRaw();
      }
      return createLazyRlsPromise(createRaw, async () => {
        return innerAny.$transaction(async (rawTx: TxLike) => {
          if (safeBusinessId) {
            await rawTx.$queryRawUnsafe(SET_LOCAL_STRICT_AND_TENANT_RLS_SQL, safeBusinessId);
          } else if (safeUserId) {
            await rawTx.$queryRawUnsafe(SET_LOCAL_STRICT_AND_USER_RLS_SQL, safeUserId);
          }
          const txRawFn = rawTx[methodName] as (...a: unknown[]) => Promise<unknown>;
          return txRawFn.apply(rawTx, callArgs);
        }, RLS_SINGLE_OP_TX_OPTIONS);
      });
    };
  }

  const rawSqlWrappers = new Map<string, (...args: unknown[]) => unknown>();
  for (const name of RAW_SQL_METHODS) {
    rawSqlWrappers.set(name, makeWrappedRawSqlMethod(name));
  }

  const rootOverrideMap = new Map<PropertyKey, unknown>();
  const rootOverrideDescriptors = new Map<PropertyKey, PropertyDescriptor>();

  return new Proxy(innerDb, {
    get(target, prop, receiver) {
      if (rootOverrideMap.has(prop)) {
        return rootOverrideMap.get(prop);
      }
      if (rootOverrideDescriptors.has(prop)) {
        const desc = rootOverrideDescriptors.get(prop)!;
        return desc.get ? desc.get.call(receiver) : desc.value;
      }
      if (prop === '$transaction') {
        return wrappedTransaction;
      }
      if (typeof prop === 'string' && rawSqlWrappers.has(prop)) {
        return rawSqlWrappers.get(prop);
      }
      if (typeof prop === 'string' && !prop.startsWith('$') && !prop.startsWith('_')) {
        if (delegateCache.has(prop)) return delegateCache.get(prop);
        const val = Reflect.get(target, prop, receiver);
        if (val && typeof val === 'object') {
          const wrapped = wrapRootDelegate(prop, val as Record<PropertyKey, unknown>);
          delegateCache.set(prop, wrapped);
          return wrapped;
        }
        return val;
      }
      const val = Reflect.get(target, prop, receiver);
      return typeof val === 'function' ? val.bind(target) : val;
    },
    set(_target, prop, value) {
      rootOverrideDescriptors.delete(prop);
      rootOverrideMap.set(prop, value);
      return true;
    },
    defineProperty(_target, prop, descriptor) {
      rootOverrideMap.delete(prop);
      rootOverrideDescriptors.set(prop, descriptor);
      return true;
    },
    deleteProperty(_target, prop) {
      rootOverrideMap.delete(prop);
      rootOverrideDescriptors.delete(prop);
      return true;
    },
  });
}
