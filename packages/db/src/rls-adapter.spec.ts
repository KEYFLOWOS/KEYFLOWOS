import { AsyncLocalStorage } from 'node:async_hooks';
import { describe, expect, it, vi } from 'vitest';
import {
  CLEAR_LOCAL_RLS_SQL,
  createTenantRlsDriverAdapterFactory,
  isRlsBypassActive,
  runWithRlsBypass,
  SET_LOCAL_STRICT_AND_TENANT_RLS_SQL,
  type DriverAdapter,
  type DriverAdapterFactory,
  type DriverSqlQuery,
  type DriverTransaction,
} from './rls-adapter';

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
      { txId: null, kind: 'queryRaw', sql: 'SELECT id FROM contacts', args: [] },
      { txId: 1, kind: 'startTransaction' },
      { txId: 1, kind: 'queryRaw', sql: SET_LOCAL_STRICT_AND_TENANT_RLS_SQL, args: ['biz_bypass_03'] },
      { txId: 1, kind: 'queryRaw', sql: CLEAR_LOCAL_RLS_SQL, args: [] },
      { txId: 1, kind: 'queryRaw', sql: 'SELECT id FROM financial_transactions WHERE id = $1', args: ['ft_1'] },
      { txId: 1, kind: 'queryRaw', sql: SET_LOCAL_STRICT_AND_TENANT_RLS_SQL, args: ['biz_bypass_03'] },
      { txId: 1, kind: 'queryRaw', sql: 'SELECT id FROM contacts', args: [] },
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
});
