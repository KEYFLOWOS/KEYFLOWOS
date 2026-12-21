import { Logger } from '@nestjs/common';

/**
 * RND-G-DATA-INTEGRITY (FU-L-097 / FU-L-100):
 * Transaction-scoped after-commit hook registry and savepoint isolation helper.
 *
 * Guarantees:
 *   1. `runInTransaction(client, fn, options)` opens a Prisma interactive
 *      transaction, tracks queued `afterCommit` hooks against the transaction
 *      client via a `WeakMap`, awaits all committed hooks strictly in FIFO
 *      order AFTER the transaction commits, logs hook errors without failing
 *      the already-committed transaction, and drops all hooks on rollback.
 *   2. `afterCommit(clientOrTx, effect)` defers `effect` when `clientOrTx` is
 *      a transaction opened by `runInTransaction`, executes immediately when
 *      `clientOrTx` is a root Prisma client (`typeof $transaction === 'function'`),
 *      and FAILS CLOSED (`UnregisteredTransactionError`) when given a raw
 *      transaction client that was not opened via `runInTransaction`.
 *   3. `withSavepoint(tx, name, fn)` wraps a fallible write inside an open
 *      transaction with `SAVEPOINT` / `RELEASE SAVEPOINT` / `ROLLBACK TO SAVEPOINT`,
 *      preventing PostgreSQL `25P02` (current transaction is aborted) from
 *      poisoning the enclosing transaction AND discarding any `afterCommit`
 *      hooks registered inside a rolled-back savepoint.
 */

export type AfterCommitHook = () => void | Promise<void>;

export interface TransactionLogger {
  warn(message: string): void;
  error?(message: string): void;
}

export interface TransactionRunnerClient<Tx extends object = object> {
  $transaction<R>(fn: (tx: Tx) => Promise<R>, options?: Record<string, unknown>): Promise<R>;
}

export interface SavepointExecutor {
  $executeRawUnsafe(query: string, ...values: unknown[]): Promise<unknown>;
}

export interface RunInTransactionOptions {
  /** Prisma interactive transaction options (e.g. maxWait, timeout, isolationLevel). */
  txOptions?: Record<string, unknown>;
  /** Logger for post-commit hook failures (defaults to Nest Logger). */
  logger?: TransactionLogger;
}

export interface AfterCommitOptions {
  /** Logger used when running immediately on a root client and the hook throws. */
  logger?: TransactionLogger;
  /** Optional label included in error logs for diagnosis. */
  label?: string;
}

export interface SavepointOptions {
  /** Logger for rollback/release cleanup failures. */
  logger?: TransactionLogger;
}

interface QueuedHook {
  effect: AfterCommitHook;
  label?: string;
}

interface TransactionScope {
  /** Stack of hook frames: index 0 is the transaction root; savepoints push/pop above it. */
  frames: QueuedHook[][];
}

const SAVEPOINT_NAME_RE = /^[a-zA-Z_][a-zA-Z0-9_]{0,62}$/;
const DEFAULT_LOGGER = new Logger('TransactionLifecycle');
const activeTransactionScopes = new WeakMap<object, TransactionScope>();

export class UnregisteredTransactionError extends Error {
  readonly code = 'UNREGISTERED_TRANSACTION';

  constructor(label?: string) {
    super(
      `afterCommit(${label ? `"${label}"` : ''}) called on a transaction client not opened by runInTransaction; ` +
        `open caller transactions with runInTransaction() so side effects never fire before commit.`,
    );
    this.name = 'UnregisteredTransactionError';
  }
}

export class InvalidSavepointNameError extends Error {
  readonly code = 'INVALID_SAVEPOINT_NAME';

  constructor(name: string) {
    super(
      `Invalid PostgreSQL savepoint name "${name}": must match ${SAVEPOINT_NAME_RE.source}`,
    );
    this.name = 'InvalidSavepointNameError';
  }
}

function isRootPrismaClient(clientOrTx: unknown): boolean {
  return (
    clientOrTx !== null &&
    typeof clientOrTx === 'object' &&
    typeof (clientOrTx as { $transaction?: unknown }).$transaction === 'function'
  );
}

function logHookFailure(logger: TransactionLogger, label: string | undefined, err: unknown): void {
  const msg = err instanceof Error ? err.message : String(err);
  const prefix = label ? `[afterCommit:${label}]` : '[afterCommit]';
  const text = `${prefix} post-commit effect failed (transaction already committed): ${msg}`;
  if (typeof logger.error === 'function') {
    logger.error(text);
  } else {
    logger.warn(text);
  }
}

/** Returns true iff `clientOrTx` is currently an active transaction opened by `runInTransaction`. */
export function isRegisteredTransaction(clientOrTx: unknown): boolean {
  return clientOrTx !== null && typeof clientOrTx === 'object' && activeTransactionScopes.has(clientOrTx);
}

/**
 * Open a Prisma interactive transaction with a tracked after-commit hook registry.
 * Committed hooks are awaited sequentially in FIFO order before this function resolves.
 * Rolled-back transactions drop every registered hook.
 */
export async function runInTransaction<Tx extends object, R>(
  client: TransactionRunnerClient<Tx>,
  fn: (tx: Tx) => Promise<R>,
  options?: RunInTransactionOptions,
): Promise<R> {
  const logger = options?.logger ?? DEFAULT_LOGGER;
  let committedHooks: QueuedHook[] = [];

  const runner = async (tx: Tx): Promise<R> => {
    const scope: TransactionScope = { frames: [[]] };
    activeTransactionScopes.set(tx, scope);
    try {
      const result = await fn(tx);
      // Snapshot committed hooks only if fn resolved without throwing.
      committedHooks = scope.frames.flat();
      return result;
    } catch (err) {
      committedHooks = [];
      throw err;
    } finally {
      activeTransactionScopes.delete(tx);
    }
  };

  const result = options?.txOptions
    ? await client.$transaction(runner, options.txOptions)
    : await client.$transaction(runner);

  for (const hook of committedHooks) {
    try {
      await hook.effect();
    } catch (err) {
      logHookFailure(logger, hook.label, err);
    }
  }

  return result;
}

/**
 * Register a side effect to run strictly after the enclosing transaction commits.
 *   - Registered transaction (`runInTransaction`): queued on the active frame
 *     (innermost savepoint or transaction root) and run after commit.
 *   - Root Prisma client (has `$transaction`, no active tx): runs immediately and
 *     is awaited, logging failures without throwing so caller semantics match.
 *   - Unregistered transaction client (no `$transaction`, not in `WeakMap`):
 *     throws `UnregisteredTransactionError` (fail-closed).
 */
export async function afterCommit(
  clientOrTx: object,
  effect: AfterCommitHook,
  options?: AfterCommitOptions,
): Promise<void> {
  const scope = activeTransactionScopes.get(clientOrTx);
  if (scope) {
    const topFrame = scope.frames[scope.frames.length - 1];
    topFrame.push({ effect, label: options?.label });
    return;
  }

  if (isRootPrismaClient(clientOrTx)) {
    const logger = options?.logger ?? DEFAULT_LOGGER;
    try {
      await effect();
    } catch (err) {
      logHookFailure(logger, options?.label, err);
    }
    return;
  }

  throw new UnregisteredTransactionError(options?.label);
}

/**
 * Execute `fn` inside a PostgreSQL savepoint on `tx` so a caught SQL error
 * inside `fn` rolls back only the savepoint (preventing SQLSTATE `25P02` from
 * aborting the enclosing transaction) and discards any `afterCommit` hooks
 * queued inside `fn`.
 *
 * On failure, the savepoint is rolled back and released, its hook frame is
 * discarded, and the original error is rethrown so the caller's catch block
 * observes the real failure while the outer transaction remains usable.
 */
export async function withSavepoint<Tx extends SavepointExecutor, R>(
  tx: Tx,
  name: string,
  fn: () => Promise<R>,
  options?: SavepointOptions,
): Promise<R> {
  if (!SAVEPOINT_NAME_RE.test(name)) {
    throw new InvalidSavepointNameError(name);
  }
  const logger = options?.logger ?? DEFAULT_LOGGER;
  const scope = activeTransactionScopes.get(tx);
  const childFrame: QueuedHook[] = [];

  await tx.$executeRawUnsafe(`SAVEPOINT "${name}"`);
  if (scope) {
    scope.frames.push(childFrame);
  }

  let succeeded = false;
  try {
    const result = await fn();
    await tx.$executeRawUnsafe(`RELEASE SAVEPOINT "${name}"`);
    succeeded = true;
    if (scope) {
      const popped = scope.frames.pop();
      if (popped && popped.length > 0) {
        scope.frames[scope.frames.length - 1].push(...popped);
      }
    }
    return result;
  } catch (err) {
    if (scope && !succeeded) {
      // Discard all afterCommit hooks registered inside the failed savepoint.
      scope.frames.pop();
    }
    if (!succeeded) {
      try {
        await tx.$executeRawUnsafe(`ROLLBACK TO SAVEPOINT "${name}"`);
        await tx.$executeRawUnsafe(`RELEASE SAVEPOINT "${name}"`);
      } catch (cleanupErr) {
        logger.warn(
          `[withSavepoint:${name}] rollback/release cleanup failed: ${
            cleanupErr instanceof Error ? cleanupErr.message : String(cleanupErr)
          }`,
        );
      }
    }
    throw err;
  }
}
