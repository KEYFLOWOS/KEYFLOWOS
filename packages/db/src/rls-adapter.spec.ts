import { AsyncLocalStorage } from 'node:async_hooks';
import { describe, expect, it, vi } from 'vitest';
import {
  CLEAR_LOCAL_RLS_SQL,
  createTenantRlsDriverAdapterFactory,
  isRlsBypassActive,
  isRlsTransactionBatchActive,
  runWithRlsBypass,
  runWithRlsTransactionBatch,
  SET_LOCAL_STRICT_AND_TENANT_RLS_SQL,
  type DriverAdapter,
  type DriverAdapterFactory,
  type DriverSqlQuery,
  type DriverTransaction,
} from './rls-adapter';
import { buildPgPoolConfig } from './client';

interface RecordedOp {
  txId: number | null;
  kind: 'queryRaw' | 'executeRaw' | 'startTransaction' | 'commit' | 'rollback';
  sql?: string;
  args?: unknown[];
}

function createFakeAdapterFactory(options?: {
  failOnSql?: RegExp;
}) {
  const ops: RecordedOp[] = [];
  let nextTxId = 1;

  const adapter: DriverAdapter = {
    provider: 'postgres',
    adapterName: '@prisma/adapter-pg',
    async queryRaw(query: DriverSqlQuery) {
      ops.push({ txId: null, kind: 'queryRaw', sql: query.sql, args: query.args });
      return { columnNames: [], columnTypes: [], rows: [] };
    },
    async executeRaw(query: DriverSqlQuery) {
      ops.push({ txId: null, kind: 'executeRaw', sql: query.sql, args: query.args });
      return 1;
    },
    async startTransaction() {
      const txId = nextTxId++;
      ops.push({ txId, kind: 'startTransaction' });
      const tx: DriverTransaction = {
        provider: 'postgres',
        adapterName: '@prisma/adapter-pg',
        options: { usePhantomQuery: false },
        async queryRaw(query: DriverSqlQuery) {
          ops.push({ txId, kind: 'queryRaw', sql: query.sql, args: query.args });
          if (options?.failOnSql?.test(query.sql)) {
            throw new Error(`simulated failure on: ${query.sql}`);
          }
          return { columnNames: ['id'], columnTypes: [], rows: [[txId]] };
        },
        async executeRaw(query: DriverSqlQuery) {
          ops.push({ txId, kind: 'executeRaw', sql: query.sql, args: query.args });
          if (options?.failOnSql?.test(query.sql)) {
            throw new Error(`simulated failure on: ${query.sql}`);
          }
          return 1;
        },
        async commit() {
          ops.push({ txId, kind: 'commit' });
        },
        async rollback() {
          ops.push({ txId, kind: 'rollback' });
        },
      };
      return tx;
    },
  };

  const factory: DriverAdapterFactory = {
    provider: 'postgres',
    adapterName: '@prisma/adapter-pg',
    async connect() {
      return adapter;
    },
  };

  return { factory, ops };
}

const sampleQuery: DriverSqlQuery = {
  sql: 'SELECT id FROM contacts',
  args: [],
  argTypes: [],
};

describe('Strict PostgreSQL RLS Prisma driver adapter (Audit Finding #1 / EG-011)', () => {
  it('wraps standalone queryRaw and executeRaw in a transaction-local strict RLS scope with explicit COMMIT and release', async () => {
    const { factory, ops } = createFakeAdapterFactory();
    const wrapped = createTenantRlsDriverAdapterFactory(factory, () => 'biz_alpha_01');
    const adapter = await wrapped.connect();

    await adapter.queryRaw(sampleQuery);
    await adapter.executeRaw({ sql: 'UPDATE contacts SET name = $1', args: ['Ada'], argTypes: [{ scalarType: 'string', arity: 'scalar' }] });

    expect(ops).toEqual([
      { txId: 1, kind: 'startTransaction' },
      { txId: 1, kind: 'queryRaw', sql: SET_LOCAL_STRICT_AND_TENANT_RLS_SQL, args: ['biz_alpha_01'] },
      { txId: 1, kind: 'queryRaw', sql: 'SELECT id FROM contacts', args: [] },
      { txId: 1, kind: 'executeRaw', sql: 'COMMIT', args: [] },
      { txId: 1, kind: 'commit' },
      { txId: 2, kind: 'startTransaction' },
      { txId: 2, kind: 'queryRaw', sql: SET_LOCAL_STRICT_AND_TENANT_RLS_SQL, args: ['biz_alpha_01'] },
      { txId: 2, kind: 'executeRaw', sql: 'UPDATE contacts SET name = $1', args: ['Ada'] },
      { txId: 2, kind: 'executeRaw', sql: 'COMMIT', args: [] },
      { txId: 2, kind: 'commit' },
    ]);
  });

  it('binds strict RLS GUCs immediately on interactive startTransaction and preserves caller commit/rollback', async () => {
    const { factory, ops } = createFakeAdapterFactory();
    const wrapped = createTenantRlsDriverAdapterFactory(factory, () => 'biz_tx_02');
    const adapter = await wrapped.connect();

    const tx = await adapter.startTransaction('ReadCommitted');
    await tx.queryRaw(sampleQuery);
    await tx.commit();

    expect(ops).toEqual([
      { txId: 1, kind: 'startTransaction' },
      { txId: 1, kind: 'queryRaw', sql: SET_LOCAL_STRICT_AND_TENANT_RLS_SQL, args: ['biz_tx_02'] },
      { txId: 1, kind: 'queryRaw', sql: 'SELECT id FROM contacts', args: [] },
      { txId: 1, kind: 'commit' },
    ]);
  });

  it('passes queries through unchanged when no ambient tenant context is active', async () => {
    const { factory, ops } = createFakeAdapterFactory();
    const wrapped = createTenantRlsDriverAdapterFactory(factory, () => undefined);
    const adapter = await wrapped.connect();

    await adapter.queryRaw(sampleQuery);
    const tx = await adapter.startTransaction();
    await tx.queryRaw(sampleQuery);
    await tx.commit();

    expect(ops).toEqual([
      { txId: null, kind: 'queryRaw', sql: 'SELECT id FROM contacts', args: [] },
      { txId: 1, kind: 'startTransaction' },
      { txId: 1, kind: 'queryRaw', sql: 'SELECT id FROM contacts', args: [] },
      { txId: 1, kind: 'commit' },
    ]);
  });

  it('honors explicit skipTenantIsolation (runWithRlsBypass) both standalone and inside an RLS-bound transaction, then restores strict RLS', async () => {
    const { factory, ops } = createFakeAdapterFactory();
    const wrapped = createTenantRlsDriverAdapterFactory(factory, () => 'biz_bypass_03');
    const adapter = await wrapped.connect();

    expect(isRlsBypassActive()).toBe(false);
    await runWithRlsBypass(async () => {
      expect(isRlsBypassActive()).toBe(true);
      await adapter.queryRaw(sampleQuery);
    });
    expect(isRlsBypassActive()).toBe(false);

    const tx = await adapter.startTransaction();
    await runWithRlsBypass(async () => {
      await tx.queryRaw({ sql: 'SELECT id FROM financial_transactions WHERE id = $1', args: ['ft_1'], argTypes: [{ scalarType: 'string', arity: 'scalar' }] });
    });
    await tx.queryRaw(sampleQuery);
    await tx.commit();

    expect(ops).toEqual([
      { txId: 1, kind: 'startTransaction' },
      { txId: 1, kind: 'queryRaw', sql: CLEAR_LOCAL_RLS_SQL, args: [] },
      { txId: 1, kind: 'queryRaw', sql: 'SELECT id FROM contacts', args: [] },
      { txId: 1, kind: 'executeRaw', sql: 'COMMIT', args: [] },
      { txId: 1, kind: 'commit' },
      { txId: 2, kind: 'startTransaction' },
      { txId: 2, kind: 'queryRaw', sql: SET_LOCAL_STRICT_AND_TENANT_RLS_SQL, args: ['biz_bypass_03'] },
      { txId: 2, kind: 'queryRaw', sql: CLEAR_LOCAL_RLS_SQL, args: [] },
      { txId: 2, kind: 'queryRaw', sql: 'SELECT id FROM financial_transactions WHERE id = $1', args: ['ft_1'] },
      { txId: 2, kind: 'queryRaw', sql: SET_LOCAL_STRICT_AND_TENANT_RLS_SQL, args: ['biz_bypass_03'] },
      { txId: 2, kind: 'queryRaw', sql: 'SELECT id FROM contacts', args: [] },
      { txId: 2, kind: 'commit' },
    ]);
  });

  it('Wave 14: clears role-level app.rls_strict=on inside unbound transactions when skipTenantIsolation runs, then restores strict mode', async () => {
    const { factory, ops } = createFakeAdapterFactory();
    const wrapped = createTenantRlsDriverAdapterFactory(factory, () => undefined);
    const adapter = await wrapped.connect();

    const tx = await adapter.startTransaction();
    await tx.queryRaw(sampleQuery);
    await runWithRlsBypass(async () => {
      await tx.queryRaw({ sql: 'SELECT id FROM memberships WHERE user_id = $1', args: ['u_1'], argTypes: [{ scalarType: 'string', arity: 'scalar' }] });
    });
    await tx.commit();

    expect(ops).toEqual([
      { txId: 1, kind: 'startTransaction' },
      { txId: 1, kind: 'queryRaw', sql: 'SELECT id FROM contacts', args: [] },
      { txId: 1, kind: 'queryRaw', sql: CLEAR_LOCAL_RLS_SQL, args: [] },
      { txId: 1, kind: 'queryRaw', sql: 'SELECT id FROM memberships WHERE user_id = $1', args: ['u_1'] },
      { txId: 1, kind: 'queryRaw', sql: `SELECT set_config('app.rls_strict', 'on', true)`, args: [] },
      { txId: 1, kind: 'commit' },
    ]);
  });

  it('negative control: fails closed BEFORE touching Postgres when businessId is blank, padded, or contains SQL metacharacters', async () => {
    for (const bad of ['', '   ', ' biz_1', 'biz_1 ', "biz'; DROP TABLE contacts;--"]) {
      const { factory, ops } = createFakeAdapterFactory();
      const wrapped = createTenantRlsDriverAdapterFactory(factory, () => bad);
      const adapter = await wrapped.connect();

      await expect(adapter.queryRaw(sampleQuery)).rejects.toThrow(/businessId|Invalid/i);
      await expect(adapter.executeRaw(sampleQuery)).rejects.toThrow(/businessId|Invalid/i);
      await expect(adapter.startTransaction()).rejects.toThrow(/businessId|Invalid/i);
      expect(ops).toHaveLength(0);
    }
  });

  it('negative control: rolls back and releases the connection when a standalone query throws', async () => {
    const { factory, ops } = createFakeAdapterFactory({ failOnSql: /^SELECT id FROM contacts/ });
    const wrapped = createTenantRlsDriverAdapterFactory(factory, () => 'biz_err_04');
    const adapter = await wrapped.connect();

    await expect(adapter.queryRaw(sampleQuery)).rejects.toThrow('simulated failure');
    expect(ops).toEqual([
      { txId: 1, kind: 'startTransaction' },
      { txId: 1, kind: 'queryRaw', sql: SET_LOCAL_STRICT_AND_TENANT_RLS_SQL, args: ['biz_err_04'] },
      { txId: 1, kind: 'queryRaw', sql: 'SELECT id FROM contacts', args: [] },
      { txId: 1, kind: 'executeRaw', sql: 'ROLLBACK', args: [] },
      { txId: 1, kind: 'rollback' },
    ]);
  });

  it('negative control: rolls back and releases the connection if set_config fails inside startTransaction', async () => {
    const { factory, ops } = createFakeAdapterFactory({ failOnSql: /set_config/ });
    const wrapped = createTenantRlsDriverAdapterFactory(factory, () => 'biz_cfg_fail');
    const adapter = await wrapped.connect();

    await expect(adapter.startTransaction()).rejects.toThrow('simulated failure');
    expect(ops).toEqual([
      { txId: 1, kind: 'startTransaction' },
      { txId: 1, kind: 'queryRaw', sql: SET_LOCAL_STRICT_AND_TENANT_RLS_SQL, args: ['biz_cfg_fail'] },
      { txId: 1, kind: 'executeRaw', sql: 'ROLLBACK', args: [] },
      { txId: 1, kind: 'rollback' },
    ]);
  });

  it('isolates concurrent requests across distinct AsyncLocalStorage tenants with zero cross-contamination', async () => {
    const als = new AsyncLocalStorage<string>();
    const { factory, ops } = createFakeAdapterFactory();
    const wrapped = createTenantRlsDriverAdapterFactory(factory, () => als.getStore());
    const adapter = await wrapped.connect();

    const spy = vi.fn(async (tenant: string) =>
      als.run(tenant, async () => {
        await adapter.queryRaw({ sql: `SELECT '${tenant}'`, args: [], argTypes: [] });
      }),
    );

    await Promise.all([spy('biz_concurrent_A'), spy('biz_concurrent_B')]);

    const rlsBinds = ops.filter((o) => o.sql === SET_LOCAL_STRICT_AND_TENANT_RLS_SQL);
    expect(rlsBinds).toHaveLength(2);
    expect(rlsBinds.map((o) => o.args?.[0]).sort()).toEqual(['biz_concurrent_A', 'biz_concurrent_B']);
    expect(ops.filter((o) => o.kind === 'commit')).toHaveLength(2);
  });

  it('Wave 8: runWithRlsTransactionBatch amortizes BEGIN + SET LOCAL + COMMIT once across N queries for the same tenant', async () => {
    const { factory, ops } = createFakeAdapterFactory();
    const wrapped = createTenantRlsDriverAdapterFactory(factory, () => 'biz_batch_01');
    const adapter = await wrapped.connect();

    expect(isRlsTransactionBatchActive()).toBe(false);
    await runWithRlsTransactionBatch(async () => {
      expect(isRlsTransactionBatchActive()).toBe(true);
      await adapter.queryRaw({ sql: 'SELECT 1', args: [], argTypes: [] });
      await adapter.queryRaw({ sql: 'SELECT 2', args: [], argTypes: [] });
      await Promise.all([
        adapter.queryRaw({ sql: 'SELECT 3', args: [], argTypes: [] }),
        adapter.executeRaw({ sql: 'UPDATE contacts SET status = $1', args: ['LEAD'], argTypes: [] }),
      ]);
      await adapter.queryRaw({ sql: 'SELECT 5', args: [], argTypes: [] });
    });
    expect(isRlsTransactionBatchActive()).toBe(false);

    // Exactly ONE startTransaction, ONE set_config, FIVE domain queries, and ONE COMMIT
    expect(ops.filter((o) => o.kind === 'startTransaction')).toHaveLength(1);
    expect(ops.filter((o) => o.sql === SET_LOCAL_STRICT_AND_TENANT_RLS_SQL)).toHaveLength(1);
    expect(ops.filter((o) => o.kind === 'commit')).toHaveLength(1);
    expect(ops.filter((o) => o.sql === 'COMMIT')).toHaveLength(1);
    expect(ops.filter((o) => o.txId === 1 && (o.sql?.startsWith('SELECT ') || o.sql?.startsWith('UPDATE ')))).toHaveLength(6); // 1 set_config + 5 queries
  });

  it('Wave 8 negative control: mid-batch query failure rolls back and releases the shared transaction cleanly', async () => {
    const { factory, ops } = createFakeAdapterFactory({ failOnSql: /^SELECT fail/ });
    const wrapped = createTenantRlsDriverAdapterFactory(factory, () => 'biz_batch_err');
    const adapter = await wrapped.connect();

    await expect(
      runWithRlsTransactionBatch(async () => {
        await adapter.queryRaw({ sql: 'SELECT ok', args: [], argTypes: [] });
        await adapter.queryRaw({ sql: 'SELECT fail', args: [], argTypes: [] });
      }),
    ).rejects.toThrow('simulated failure');

    expect(ops.filter((o) => o.kind === 'startTransaction')).toHaveLength(1);
    expect(ops.filter((o) => o.kind === 'commit')).toHaveLength(0);
    expect(ops.filter((o) => o.kind === 'rollback')).toHaveLength(1);
    expect(ops.filter((o) => o.sql === 'ROLLBACK')).toHaveLength(1);
  });

  it('Wave 8 negative control: mid-batch tenant switch NEVER reuses tenant A bound transaction for tenant B', async () => {
    const als = new AsyncLocalStorage<string>();
    const { factory, ops } = createFakeAdapterFactory();
    const wrapped = createTenantRlsDriverAdapterFactory(factory, () => als.getStore());
    const adapter = await wrapped.connect();

    await als.run('biz_outer_A', async () => {
      await runWithRlsTransactionBatch(async () => {
        await adapter.queryRaw({ sql: 'SELECT a1', args: [], argTypes: [] });
        await als.run('biz_inner_B', async () => {
          await adapter.queryRaw({ sql: 'SELECT b1', args: [], argTypes: [] });
        });
        await adapter.queryRaw({ sql: 'SELECT a2', args: [], argTypes: [] });
      });
    });

    // Tenant A uses txId 1 (a1 + a2), Tenant B runs in isolated standalone txId 2 (b1)
    expect(ops.filter((o) => o.kind === 'startTransaction')).toHaveLength(2);
    const tx1Binds = ops.filter((o) => o.txId === 1 && o.sql === SET_LOCAL_STRICT_AND_TENANT_RLS_SQL);
    const tx2Binds = ops.filter((o) => o.txId === 2 && o.sql === SET_LOCAL_STRICT_AND_TENANT_RLS_SQL);
    expect(tx1Binds.map((o) => o.args?.[0])).toEqual(['biz_outer_A']);
    expect(tx2Binds.map((o) => o.args?.[0])).toEqual(['biz_inner_B']);
    expect(ops.find((o) => o.sql === 'SELECT b1')?.txId).toBe(2);
    expect(ops.find((o) => o.sql === 'SELECT a2')?.txId).toBe(1);
  });

  it('Wave 8: buildPgPoolConfig enables PgBouncer transaction-pooling mode without startup timeout rejection', () => {
    const std = buildPgPoolConfig('postgresql://127.0.0.1:5432/keyflow_test', {});
    expect(std.pgbouncerTransactionMode).toBe(false);
    expect(std.statement_timeout).toBe(30_000);
    expect(std.idle_in_transaction_session_timeout).toBe(15_000);
    expect(std.application_name).toBe('keyflowos-api');

    const pgbEnv = buildPgPoolConfig('postgresql://pgbouncer.internal:6432/keyflow_test', {
      PG_PGBOUNCER_MODE: 'transaction',
      PG_POOL_MAX: '40',
    });
    expect(pgbEnv.pgbouncerTransactionMode).toBe(true);
    expect(pgbEnv.max).toBe(40);
    expect(pgbEnv.statement_timeout).toBeUndefined();
    expect(pgbEnv.idle_in_transaction_session_timeout).toBeUndefined();

    const pgbUrl = buildPgPoolConfig('postgresql://pgbouncer.internal:6432/keyflow_test?pgbouncer=true', {});
    expect(pgbUrl.pgbouncerTransactionMode).toBe(true);
    expect(pgbUrl.statement_timeout).toBeUndefined();
  });
});
