import { describe, expect, it, vi } from 'vitest';
import {
  assertValidRlsBusinessId,
  BAN_005_EXCLUDED_RLS_TABLES,
  RLS_STRICT_SETTING_KEY,
  RLS_TENANT_SETTING_KEY,
  RLS_USER_SETTING_KEY,
  SAVE_AND_CLEAR_LOCAL_RLS_SQL,
  SET_LOCAL_STRICT_AND_USER_RLS_SQL,
  SET_LOCAL_STRICT_RLS_SQL,
  SET_LOCAL_TENANT_RLS_SQL,
  TENANT_RLS_TABLES,
  withStrictTenantRlsContext,
  withTenantRlsContext,
} from './rls';

describe('PostgreSQL RLS tenant context helpers (LC-D41 EG-011)', () => {
  it('accepts valid tenant identifiers and rejects empty, padded, or unsafe strings', () => {
    expect(assertValidRlsBusinessId('biz_01JABC123')).toBe('biz_01JABC123');
    expect(assertValidRlsBusinessId('cm1234567890-tenant')).toBe('cm1234567890-tenant');

    for (const bad of ['', '   ', ' biz_1', 'biz_1 ', "biz'; DROP TABLE contacts;--", 'biz\u00001', 123, null, undefined]) {
      expect(() => assertValidRlsBusinessId(bad)).toThrow();
    }
  });

  it('never includes BAN-005 excluded tables in TENANT_RLS_TABLES', () => {
    const rlsSet = new Set<string>(TENANT_RLS_TABLES);
    for (const excluded of BAN_005_EXCLUDED_RLS_TABLES) {
      expect(rlsSet.has(excluded)).toBe(false);
    }
    expect(TENANT_RLS_TABLES.length).toBe(29);
  });

  it('binds app.current_business_id transaction-locally via set_config(..., true) before executing callback', async () => {
    const calls: Array<{ sql: string; args: unknown[] }> = [];
    const tx = {
      $queryRawUnsafe: vi.fn(async (sql: string, ...args: unknown[]) => {
        calls.push({ sql, args });
        return [{ set_config: args[0] }];
      }),
    };
    const client = {
      $transaction: async <R>(cb: (innerTx: typeof tx) => Promise<R>): Promise<R> => cb(tx),
    };

    const result = await withTenantRlsContext(client, 'biz_tenant_alpha', async (innerTx) => {
      expect(innerTx).toBe(tx);
      return 'scoped-ok';
    });

    expect(result).toBe('scoped-ok');
    expect(calls).toHaveLength(1);
    expect(calls[0].sql).toBe(SET_LOCAL_TENANT_RLS_SQL);
    expect(calls[0].sql).toContain(RLS_TENANT_SETTING_KEY);
    expect(calls[0].sql).toContain(', true)');
    expect(calls[0].args).toEqual(['biz_tenant_alpha']);
  });

  it('fails closed before starting a transaction when businessId is invalid', async () => {
    const txSpy = vi.fn();
    await expect(
      withTenantRlsContext({ $transaction: txSpy }, 'invalid id with spaces', async () => 'nope'),
    ).rejects.toThrow();
    expect(txSpy).not.toHaveBeenCalled();
  });

  it('withStrictTenantRlsContext binds app.rls_strict=on and app.current_business_id transaction-locally', async () => {
    const calls: Array<{ sql: string; args: unknown[] }> = [];
    const tx = {
      $queryRawUnsafe: vi.fn(async (sql: string, ...args: unknown[]) => {
        calls.push({ sql, args });
        return [];
      }),
    };
    const client = {
      $transaction: async <R>(cb: (innerTx: typeof tx) => Promise<R>): Promise<R> => cb(tx),
    };

    const res = await withStrictTenantRlsContext(client, 'biz_strict_01', async () => 'strict-ok');
    expect(res).toBe('strict-ok');
    expect(calls).toHaveLength(2);
    expect(calls[0].sql).toBe(SET_LOCAL_STRICT_RLS_SQL);
    expect(calls[0].sql).toContain(RLS_STRICT_SETTING_KEY);
    expect(calls[1].sql).toBe(SET_LOCAL_TENANT_RLS_SQL);
    expect(calls[1].args).toEqual(['biz_strict_01']);
  });

  it('exports transaction-local user RLS and save-and-clear SQL statements (Wave 14)', () => {
    expect(RLS_USER_SETTING_KEY).toBe('app.current_user_id');
    expect(SET_LOCAL_STRICT_AND_USER_RLS_SQL).toContain(RLS_STRICT_SETTING_KEY);
    expect(SET_LOCAL_STRICT_AND_USER_RLS_SQL).toContain(RLS_USER_SETTING_KEY);
    expect(SET_LOCAL_STRICT_AND_USER_RLS_SQL).toContain(', true)');
    expect(SAVE_AND_CLEAR_LOCAL_RLS_SQL).toContain('prev_strict');
    expect(SAVE_AND_CLEAR_LOCAL_RLS_SQL).toContain(RLS_TENANT_SETTING_KEY);
  });
});
