/**
 * RND-G-DATA-INTEGRITY (FU-L-097 / FU-L-100) unit tests for transaction-lifecycle.ts:
 *   - runInTransaction: FIFO post-commit execution, rollback drops all hooks,
 *     commit-time DB error drops all hooks, hook error logged without failing
 *     committed result, txOptions forwarded, WeakMap cleaned up after exit.
 *   - afterCommit: defers on registered tx, runs immediately on root Prisma client,
 *     FAILS CLOSED (UnregisteredTransactionError) on raw/unregistered tx clients
 *     and after a registered tx finishes.
 *   - withSavepoint: issues SAVEPOINT / RELEASE SAVEPOINT on success and promotes
 *     inner hooks to parent frame; issues ROLLBACK TO SAVEPOINT / RELEASE SAVEPOINT
 *     on error, discards inner hooks while preserving outer hooks, supports nested
 *     savepoints, and rejects unsafe/injectable savepoint names.
 */
import { describe, expect, it, vi } from 'vitest';
import {
  afterCommit,
  InvalidSavepointNameError,
  isRegisteredTransaction,
  runInTransaction,
  UnregisteredTransactionError,
  withSavepoint,
} from './transaction-lifecycle';

interface MockTx {
  sql: string[];
  $executeRawUnsafe: (query: string, ...values: unknown[]) => Promise<unknown>;
}

function makeMockPrisma(opts?: { failOnCommit?: Error }) {
  let lastTx: MockTx | null = null;
  let committed = false;
  const transactionCalls: Array<{ opts?: Record<string, unknown> }> = [];

  const client = {
    async $transaction<R>(
      fn: (tx: MockTx) => Promise<R>,
      txOpts?: Record<string, unknown>,
    ): Promise<R> {
      transactionCalls.push({ opts: txOpts });
      committed = false;
      const sql: string[] = [];
      const tx: MockTx = {
        sql,
        $executeRawUnsafe: async (q: string) => {
          sql.push(q);
          return 0;
        },
      };
      lastTx = tx;
      const res = await fn(tx);
      if (opts?.failOnCommit) {
        throw opts.failOnCommit;
      }
      committed = true;
      return res;
    },
  };

  return {
    client,
    transactionCalls,
    getLastTx: () => lastTx,
    isCommitted: () => committed,
  };
}

describe('RND-G transaction-lifecycle: runInTransaction & afterCommit', () => {
  it('runs registered afterCommit hooks strictly AFTER commit in FIFO order and awaits them before resolving', async () => {
    const { client, isCommitted, getLastTx } = makeMockPrisma();
    const order: string[] = [];

    const value = await runInTransaction(client, async (tx) => {
      expect(isRegisteredTransaction(tx)).toBe(true);
      order.push('tx-body-1');
      await afterCommit(tx, async () => {
        expect(isCommitted()).toBe(true);
        await Promise.resolve();
        order.push('hook-1');
      });
      order.push('tx-body-2');
      await afterCommit(tx, () => {
        expect(isCommitted()).toBe(true);
        order.push('hook-2');
      });
      return 'ok-result';
    });

    expect(value).toBe('ok-result');
    expect(order).toEqual(['tx-body-1', 'tx-body-2', 'hook-1', 'hook-2']);
    expect(isRegisteredTransaction(getLastTx())).toBe(false);
  });

  it('drops every registered hook when the transaction callback throws (rollback)', async () => {
    const { client, getLastTx } = makeMockPrisma();
    const effect = vi.fn();

    await expect(
      runInTransaction(client, async (tx) => {
        await afterCommit(tx, effect);
        throw new Error('rollback boom');
      }),
    ).rejects.toThrow('rollback boom');

    expect(effect).not.toHaveBeenCalled();
    expect(isRegisteredTransaction(getLastTx())).toBe(false);
  });

  it('drops every registered hook when COMMIT itself fails (e.g. deferred constraint / 40001)', async () => {
    const { client } = makeMockPrisma({ failOnCommit: new Error('could not serialize access') });
    const effect = vi.fn();

    await expect(
      runInTransaction(client, async (tx) => {
        await afterCommit(tx, effect);
        return 'would-commit';
      }),
    ).rejects.toThrow('could not serialize access');

    expect(effect).not.toHaveBeenCalled();
  });

  it('logs a throwing post-commit hook and continues running remaining hooks without failing the committed result', async () => {
    const { client } = makeMockPrisma();
    const logger = { warn: vi.fn(), error: vi.fn() };
    const order: string[] = [];

    const res = await runInTransaction(
      client,
      async (tx) => {
        await afterCommit(
          tx,
          async () => {
            order.push('first');
            throw new Error('listener down');
          },
          { label: 'crm.timeline' },
        );
        await afterCommit(tx, () => {
          order.push('second');
        });
        return 42;
      },
      { logger },
    );

    expect(res).toBe(42);
    expect(order).toEqual(['first', 'second']);
    expect(logger.error).toHaveBeenCalledWith(expect.stringContaining('[afterCommit:crm.timeline]'));
    expect(logger.error).toHaveBeenCalledWith(expect.stringContaining('listener down'));
  });

  it('forwards txOptions to client.$transaction when supplied', async () => {
    const { client, transactionCalls } = makeMockPrisma();
    await runInTransaction(client, async () => 'done', {
      txOptions: { maxWait: 10_000, timeout: 20_000 },
    });
    expect(transactionCalls).toEqual([{ opts: { maxWait: 10_000, timeout: 20_000 } }]);
  });

  it('executes immediately when afterCommit receives a root Prisma client (non-transactional call)', async () => {
    const { client } = makeMockPrisma();
    const ran = vi.fn();
    await afterCommit(client, ran);
    expect(ran).toHaveBeenCalledTimes(1);

    const logger = { warn: vi.fn(), error: vi.fn() };
    await afterCommit(
      client,
      async () => {
        throw new Error('root hook err');
      },
      { logger, label: 'root-effect' },
    );
    expect(logger.error).toHaveBeenCalledWith(expect.stringContaining('root hook err'));
  });

  it('FAILS CLOSED (UnregisteredTransactionError) when afterCommit receives a raw transaction client or a closed tx', async () => {
    const rawTx = { contact: { create: vi.fn() } };
    const effect = vi.fn();
    await expect(afterCommit(rawTx, effect, { label: 'raw-tx' })).rejects.toThrow(
      UnregisteredTransactionError,
    );
    expect(effect).not.toHaveBeenCalled();

    // Closed tx after runInTransaction exits must also fail closed.
    const { client, getLastTx } = makeMockPrisma();
    await runInTransaction(client, async () => 'committed');
    await expect(afterCommit(getLastTx()!, effect)).rejects.toThrow(UnregisteredTransactionError);
    expect(effect).not.toHaveBeenCalled();
  });
});

describe('RND-G transaction-lifecycle: withSavepoint', () => {
  it('issues SAVEPOINT + RELEASE SAVEPOINT on success and promotes inner afterCommit hooks to the outer transaction', async () => {
    const { client, getLastTx } = makeMockPrisma();
    const order: string[] = [];

    await runInTransaction(client, async (tx) => {
      await afterCommit(tx, () => {
        order.push('outer-before');
      });
      const val = await withSavepoint(tx, 'setup_milestone', async () => {
        await afterCommit(tx, () => {
          order.push('inner-committed');
        });
        return 'saved';
      });
      expect(val).toBe('saved');
      await afterCommit(tx, () => {
        order.push('outer-after');
      });
    });

    expect(getLastTx()!.sql).toEqual([
      'SAVEPOINT "setup_milestone"',
      'RELEASE SAVEPOINT "setup_milestone"',
    ]);
    expect(order).toEqual(['outer-before', 'inner-committed', 'outer-after']);
  });

  it('rolls back & releases the savepoint on error, discards inner afterCommit hooks, and keeps outer transaction + hooks alive', async () => {
    const { client, getLastTx } = makeMockPrisma();
    const order: string[] = [];

    const out = await runInTransaction(client, async (tx) => {
      await afterCommit(tx, () => {
        order.push('outer-kept-1');
      });

      let caught: Error | null = null;
      try {
        await withSavepoint(tx, 'blueprint_mirror', async () => {
          await afterCommit(tx, () => {
            order.push('inner-MUST-NOT-RUN');
          });
          throw new Error('simulated SQL error inside savepoint');
        });
      } catch (err) {
        caught = err as Error;
      }

      expect(caught?.message).toBe('simulated SQL error inside savepoint');

      await afterCommit(tx, () => {
        order.push('outer-kept-2');
      });
      return 'outer-committed';
    });

    expect(out).toBe('outer-committed');
    expect(getLastTx()!.sql).toEqual([
      'SAVEPOINT "blueprint_mirror"',
      'ROLLBACK TO SAVEPOINT "blueprint_mirror"',
      'RELEASE SAVEPOINT "blueprint_mirror"',
    ]);
    expect(order).toEqual(['outer-kept-1', 'outer-kept-2']);
  });

  it('supports nested savepoints: rolling back outer savepoint also drops hooks promoted from a succeeded inner savepoint', async () => {
    const { client } = makeMockPrisma();
    const order: string[] = [];

    await runInTransaction(client, async (tx) => {
      await afterCommit(tx, () => {
        order.push('tx-root');
      });

      await expect(
        withSavepoint(tx, 'sp_outer', async () => {
          await withSavepoint(tx, 'sp_inner', async () => {
            await afterCommit(tx, () => {
              order.push('inner-promoted-then-rolled-back');
            });
          });
          throw new Error('outer savepoint failed');
        }),
      ).rejects.toThrow('outer savepoint failed');
    });

    expect(order).toEqual(['tx-root']);
  });

  it('rejects invalid / SQL-injectable savepoint names before executing any SQL', async () => {
    const { transactionCalls } = makeMockPrisma();
    const execSpy = vi.fn(async () => 0);
    const tx = { $executeRawUnsafe: execSpy };

    for (const bad of ['', '1starts_with_digit', 'bad; DROP TABLE users;--', 'has space', 'a'.repeat(64)]) {
      await expect(withSavepoint(tx, bad, async () => 'nope')).rejects.toThrow(
        InvalidSavepointNameError,
      );
    }
    expect(execSpy).not.toHaveBeenCalled();
    expect(transactionCalls).toHaveLength(0);
  });
});
