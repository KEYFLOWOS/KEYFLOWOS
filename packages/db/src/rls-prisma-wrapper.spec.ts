import { AsyncLocalStorage } from 'node:async_hooks';
import { describe, expect, it, vi } from 'vitest';
import {
  SAVE_AND_CLEAR_LOCAL_RLS_SQL,
  SET_LOCAL_STRICT_AND_USER_RLS_SQL,
  SET_LOCAL_STRICT_RLS_SQL,
} from './rls';
import {
  CLEAR_LOCAL_RLS_SQL,
  SET_LOCAL_STRICT_AND_TENANT_RLS_SQL,
} from './rls-adapter';
import { wrapPrismaClientWithStrictRls } from './rls-prisma-wrapper';

interface RecordedEvent {
  scope: 'root' | number;
  op: string;
  args: unknown[];
}

function createFakePrismaClient(options?: { roleStrictDefault?: 'on' | '' }) {
  const events: RecordedEvent[] = [];
  let nextTxId = 1;
  const roleStrict = options?.roleStrictDefault ?? 'on';

  function makeDelegate(scope: 'root' | number, model: string) {
    const recordOp = (opName: string) =>
      function fakePrismaOp(...args: unknown[]) {
        // Simulate lazy PrismaPromise token for array $transaction tests.
        const token = {
          __rawTag: `${model}.${opName}`,
          __args: args,
          then(
            onFulfilled?: ((v: unknown) => unknown) | null,
            onRejected?: ((e: unknown) => unknown) | null,
          ) {
            events.push({ scope, op: `${model}.${opName}`, args });
            return Promise.resolve({ model, opName, args }).then(onFulfilled, onRejected);
          },
        };
        return token;
      };
    return {
      findFirst: recordOp('findFirst'),
      findMany: recordOp('findMany'),
      create: recordOp('create'),
      delete: recordOp('delete'),
    };
  }

  const client = {
    _extensions: { head: { extension: { name: 'sentinel' } } },
    contact: makeDelegate('root', 'contact'),
    membership: makeDelegate('root', 'membership'),
    business: makeDelegate('root', 'business'),
    $queryRawUnsafe: vi.fn((sql: string, ...values: unknown[]) => {
      const token = {
        __rawTag: '$queryRawUnsafe',
        __sql: sql,
        __values: values,
        then(
          onFulfilled?: ((v: unknown) => unknown) | null,
          onRejected?: ((e: unknown) => unknown) | null,
        ) {
          events.push({ scope: 'root', op: '$queryRawUnsafe', args: [sql, ...values] });
          return Promise.resolve([{ ok: 1 }]).then(onFulfilled, onRejected);
        },
      };
      return token;
    }),
    $executeRawUnsafe: vi.fn(async (sql: string, ...values: unknown[]) => {
      events.push({ scope: 'root', op: '$executeRawUnsafe', args: [sql, ...values] });
      return 1;
    }),
    $transaction: vi.fn(async (arg: unknown, _opts?: unknown) => {
      const txId = nextTxId++;
      if (Array.isArray(arg)) {
        const out: unknown[] = [];
        for (const item of arg) {
          const rec = item as { __rawTag?: string; __sql?: string; __values?: unknown[]; __args?: unknown[] };
          if (rec.__rawTag === '$queryRawUnsafe') {
            events.push({ scope: txId, op: '$queryRawUnsafe', args: [rec.__sql, ...(rec.__values ?? [])] });
            out.push([{ set_config: 'ok' }]);
          } else {
            events.push({ scope: txId, op: rec.__rawTag ?? 'unknown', args: rec.__args ?? [] });
            out.push({ batchResult: rec.__rawTag });
          }
        }
        return out;
      }
      const fn = arg as (tx: Record<string, unknown>) => Promise<unknown>;
      const rawTx = {
        contact: makeDelegate(txId, 'contact'),
        membership: makeDelegate(txId, 'membership'),
        business: makeDelegate(txId, 'business'),
        $queryRawUnsafe: vi.fn(async (sql: string, ...values: unknown[]) => {
          events.push({ scope: txId, op: '$queryRawUnsafe', args: [sql, ...values] });
          if (sql === SAVE_AND_CLEAR_LOCAL_RLS_SQL) {
            return [{ prev_strict: roleStrict }];
          }
          return [{ set_config: values[0] ?? '' }];
        }),
        $executeRawUnsafe: vi.fn(async (sql: string, ...values: unknown[]) => {
          events.push({ scope: txId, op: '$executeRawUnsafe', args: [sql, ...values] });
          return 1;
        }),
      };
      return fn(rawTx);
    }),
  };

  return { client, events };
}

const isBypass = (args: unknown): boolean =>
  Boolean(args && typeof args === 'object' && (args as { __bypass?: boolean }).__bypass);

describe('Wave 14: N-API-safe JS-layer strict PostgreSQL RLS Prisma wrapper', () => {
  it('binds strict tenant RLS transaction-locally for standalone model queries and raw SQL', async () => {
    const { client, events } = createFakePrismaClient();
    const tenantAls = new AsyncLocalStorage<string>();
    const wrapped = wrapPrismaClientWithStrictRls(client, {
      getTenantBusinessId: () => tenantAls.getStore(),
      getUserId: () => undefined,
      isBypassArgs: isBypass,
    });

    await tenantAls.run('biz_alpha_01', async () => {
      await wrapped.contact.findMany({ where: { status: 'LEAD' } });
      await wrapped.$queryRawUnsafe('SELECT count(*) FROM contacts');
    });

    expect(events).toEqual([
      { scope: 1, op: '$queryRawUnsafe', args: [SET_LOCAL_STRICT_AND_TENANT_RLS_SQL, 'biz_alpha_01'] },
      { scope: 1, op: 'contact.findMany', args: [{ where: { status: 'LEAD' } }] },
      { scope: 2, op: '$queryRawUnsafe', args: [SET_LOCAL_STRICT_AND_TENANT_RLS_SQL, 'biz_alpha_01'] },
      { scope: 2, op: '$queryRawUnsafe', args: ['SELECT count(*) FROM contacts'] },
    ]);
  });

  it('clears local strict RLS for standalone bypass queries (with OR without ambient tenant) so role-level app.rls_strict=on works', async () => {
    const { client, events } = createFakePrismaClient();
    const wrapped = wrapPrismaClientWithStrictRls(client, {
      getTenantBusinessId: () => undefined,
      getUserId: () => undefined,
      isBypassArgs: isBypass,
    });

    await wrapped.membership.findFirst({ __bypass: true, where: { userId: 'u_1' } });

    expect(events).toEqual([
      { scope: 1, op: '$queryRawUnsafe', args: [CLEAR_LOCAL_RLS_SQL] },
      { scope: 1, op: 'membership.findFirst', args: [{ __bypass: true, where: { userId: 'u_1' } }] },
    ]);
  });

  it('binds strict user RLS for pre-tenant self-discovery operations (GET /identity/businesses, bootstrap)', async () => {
    const { client, events } = createFakePrismaClient();
    const userAls = new AsyncLocalStorage<string>();
    const wrapped = wrapPrismaClientWithStrictRls(client, {
      getTenantBusinessId: () => undefined,
      getUserId: () => userAls.getStore(),
      isBypassArgs: isBypass,
    });

    await userAls.run('f3854bb4-8488-45ad-a0b8-3cc090232668', async () => {
      await wrapped.business.findMany({ where: { members: { some: { userId: 'f3854bb4-8488-45ad-a0b8-3cc090232668' } } } });
    });

    expect(events).toEqual([
      {
        scope: 1,
        op: '$queryRawUnsafe',
        args: [SET_LOCAL_STRICT_AND_USER_RLS_SQL, 'f3854bb4-8488-45ad-a0b8-3cc090232668'],
      },
      {
        scope: 1,
        op: 'business.findMany',
        args: [{ where: { members: { some: { userId: 'f3854bb4-8488-45ad-a0b8-3cc090232668' } } } }],
      },
    ]);
  });

  it('passes unbound non-bypass queries straight through so non-RLS tables have zero overhead and tenant tables fail closed', async () => {
    const { client, events } = createFakePrismaClient();
    const wrapped = wrapPrismaClientWithStrictRls(client, {
      getTenantBusinessId: () => undefined,
      getUserId: () => undefined,
      isBypassArgs: isBypass,
    });

    await wrapped.business.findFirst({ where: { slug: 'demo' } });

    expect(events).toEqual([
      { scope: 'root', op: 'business.findFirst', args: [{ where: { slug: 'demo' } }] },
    ]);
  });

  it('interactive $transaction binds RLS once, honors bypass inside tx, and restores prior scope (tenant, user, or role-level strict)', async () => {
    // 1. Tenant-scoped interactive tx
    const a = createFakePrismaClient();
    const wrappedA = wrapPrismaClientWithStrictRls(a.client, {
      getTenantBusinessId: () => 'biz_tx_01',
      getUserId: () => undefined,
      isBypassArgs: isBypass,
    });

    await wrappedA.$transaction(async (tx: any) => {
      await tx.contact.findFirst({ where: { id: 'c1' } });
      await tx.membership.findFirst({ __bypass: true, where: { userId: 'u1' } });
      await tx.contact.findFirst({ where: { id: 'c2' } });
    });

    expect(a.events).toEqual([
      { scope: 1, op: '$queryRawUnsafe', args: [SET_LOCAL_STRICT_AND_TENANT_RLS_SQL, 'biz_tx_01'] },
      { scope: 1, op: 'contact.findFirst', args: [{ where: { id: 'c1' } }] },
      { scope: 1, op: '$queryRawUnsafe', args: [SAVE_AND_CLEAR_LOCAL_RLS_SQL] },
      { scope: 1, op: 'membership.findFirst', args: [{ __bypass: true, where: { userId: 'u1' } }] },
      { scope: 1, op: '$queryRawUnsafe', args: [SET_LOCAL_STRICT_AND_TENANT_RLS_SQL, 'biz_tx_01'] },
      { scope: 1, op: 'contact.findFirst', args: [{ where: { id: 'c2' } }] },
    ]);

    // 2. Unbound interactive tx on strict role (app.rls_strict='on')
    const b = createFakePrismaClient({ roleStrictDefault: 'on' });
    const wrappedB = wrapPrismaClientWithStrictRls(b.client, {
      getTenantBusinessId: () => undefined,
      getUserId: () => undefined,
      isBypassArgs: isBypass,
    });

    await wrappedB.$transaction(async (tx: any) => {
      await tx.membership.findFirst({ __bypass: true, where: { userId: 'u2' } });
    });

    expect(b.events).toEqual([
      { scope: 1, op: '$queryRawUnsafe', args: [SAVE_AND_CLEAR_LOCAL_RLS_SQL] },
      { scope: 1, op: 'membership.findFirst', args: [{ __bypass: true, where: { userId: 'u2' } }] },
      { scope: 1, op: '$queryRawUnsafe', args: [SET_LOCAL_STRICT_RLS_SQL] },
    ]);
  });

  it('array batch $transaction([p1, p2]) prepends SET LOCAL once atomically and slices it off results', async () => {
    const { client, events } = createFakePrismaClient();
    const wrapped = wrapPrismaClientWithStrictRls(client, {
      getTenantBusinessId: () => 'biz_batch_99',
      getUserId: () => undefined,
      isBypassArgs: isBypass,
    });

    const results = await wrapped.$transaction([
      wrapped.contact.create({ data: { name: 'Ada' } }),
      wrapped.contact.create({ data: { name: 'Grace' } }),
    ]);

    expect(results).toEqual([
      { batchResult: 'contact.create' },
      { batchResult: 'contact.create' },
    ]);
    expect(events).toEqual([
      { scope: 1, op: '$queryRawUnsafe', args: [SET_LOCAL_STRICT_AND_TENANT_RLS_SQL, 'biz_batch_99'] },
      { scope: 1, op: 'contact.create', args: [{ data: { name: 'Ada' } }] },
      { scope: 1, op: 'contact.create', args: [{ data: { name: 'Grace' } }] },
    ]);
  });

  it('negative control: fails closed on malformed businessId or userId BEFORE opening a transaction, and preserves _extensions + spy identity', async () => {
    const { client, events } = createFakePrismaClient();
    const wrapped = wrapPrismaClientWithStrictRls(client, {
      getTenantBusinessId: () => "biz'; DROP TABLE contacts;--",
      getUserId: () => undefined,
      isBypassArgs: isBypass,
    });

    expect(() => wrapped.contact.findMany({})).toThrow(/Invalid businessId/i);
    expect(() => wrapped.$transaction(async () => undefined)).toThrow(/Invalid businessId/i);
    expect(events).toHaveLength(0);

    // _extensions passthrough (required by soft-delete-tenant.spec.ts) & stable delegate reference for vi.spyOn
    expect((wrapped as unknown as { _extensions: { head: { extension: { name: string } } } })._extensions.head.extension.name).toBe('sentinel');
    expect(wrapped.contact).toBe(wrapped.contact);
    const spy = vi.spyOn(wrapped.contact, 'findMany').mockResolvedValueOnce(['mocked'] as never);
    expect(await wrapped.contact.findMany({})).toEqual(['mocked']);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('Wave 14b regression: keeps wrapping strict RLS on every repeated call when Prisma extended delegate allocates a fresh closure per property access', async () => {
    const { client, events } = createFakePrismaClient();
    const tenantAls = new AsyncLocalStorage<string>();

    // Simulate Prisma 6 `$extends` proxy delegate returning a brand-new function on EVERY `get`.
    const baseMembership = client.membership;
    (client as Record<string, unknown>).membership = new Proxy(baseMembership, {
      get(target, op) {
        const orig = (target as Record<PropertyKey, unknown>)[op];
        if (typeof orig !== 'function') return orig;
        return (...args: unknown[]) => (orig as (...a: unknown[]) => unknown).apply(target, args);
      },
    });

    const wrapped = wrapPrismaClientWithStrictRls(client, {
      getTenantBusinessId: () => tenantAls.getStore(),
      getUserId: () => undefined,
      isBypassArgs: isBypass,
    });

    // Call #1: unbound -> passes straight through to root
    await wrapped.membership.findMany({});
    // Call #2: tenant-bound -> MUST STILL wrap in strict RLS transaction (not bypass due to fresh closure!)
    await tenantAls.run('biz_repeat_01', async () => {
      await wrapped.membership.findMany({});
      // Call #3: repeated tenant-bound call -> MUST STILL wrap in strict RLS transaction
      await wrapped.membership.findMany({});
    });
    // Call #4: unbound again -> passes straight through
    await wrapped.membership.findMany({});

    expect(events).toEqual([
      { scope: 'root', op: 'membership.findMany', args: [{}] },
      { scope: 1, op: '$queryRawUnsafe', args: [SET_LOCAL_STRICT_AND_TENANT_RLS_SQL, 'biz_repeat_01'] },
      { scope: 1, op: 'membership.findMany', args: [{}] },
      { scope: 2, op: '$queryRawUnsafe', args: [SET_LOCAL_STRICT_AND_TENANT_RLS_SQL, 'biz_repeat_01'] },
      { scope: 2, op: 'membership.findMany', args: [{}] },
      { scope: 'root', op: 'membership.findMany', args: [{}] },
    ]);
  });

  it('Wave 14b regression: supports manual monkey-patching of delegate methods and $queryRawUnsafe without infinite recursion', async () => {
    const { client, events } = createFakePrismaClient();
    const wrapped = wrapPrismaClientWithStrictRls(client, {
      getTenantBusinessId: () => undefined,
      getUserId: () => undefined,
      isBypassArgs: isBypass,
    });

    const delegate = wrapped.contact;
    const origFindMany = delegate.findMany;
    const origQueryRaw = wrapped.$queryRawUnsafe;
    let findCalls = 0;
    let rawCalls = 0;

    delegate.findMany = (...a: unknown[]) => {
      findCalls += 1;
      return origFindMany.apply(delegate, a as [unknown]);
    };
    wrapped.$queryRawUnsafe = ((...a: unknown[]) => {
      rawCalls += 1;
      return (origQueryRaw as (...x: unknown[]) => unknown).apply(wrapped, a);
    }) as typeof wrapped.$queryRawUnsafe;

    await wrapped.contact.findMany({ where: { id: 'c1' } });
    await wrapped.$queryRawUnsafe('SELECT 1');

    delegate.findMany = origFindMany;
    wrapped.$queryRawUnsafe = origQueryRaw;

    await wrapped.contact.findMany({ where: { id: 'c2' } });

    expect(findCalls).toBe(1);
    expect(rawCalls).toBe(1);
    expect(events).toEqual([
      { scope: 'root', op: 'contact.findMany', args: [{ where: { id: 'c1' } }] },
      { scope: 'root', op: '$queryRawUnsafe', args: ['SELECT 1'] },
      { scope: 'root', op: 'contact.findMany', args: [{ where: { id: 'c2' } }] },
    ]);
  });

  it('Wave 15 regression: allows SET TRANSACTION ISOLATION LEVEL / READ ONLY & timeout preambles BEFORE binding strict RLS ahead of the first query', async () => {
    const { client, events } = createFakePrismaClient();
    const wrapped = wrapPrismaClientWithStrictRls(client, {
      getTenantBusinessId: () => 'biz_legacy_01',
      getUserId: () => undefined,
      isBypassArgs: isBypass,
    });

    await wrapped.$transaction(async (tx: any) => {
      await tx.$executeRawUnsafe('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY');
      await tx.$executeRawUnsafe("SET LOCAL statement_timeout = '10s'");
      await tx.$executeRawUnsafe("SET LOCAL lock_timeout = '2s'");
      await tx.$queryRawUnsafe("SELECT current_setting('transaction_read_only') AS read_only");
      await tx.$queryRawUnsafe('SELECT key FROM hidden_modules WHERE business_id = $1', 'biz_legacy_01');
    });

    expect(events).toEqual([
      { scope: 1, op: '$executeRawUnsafe', args: ['SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY'] },
      { scope: 1, op: '$executeRawUnsafe', args: ["SET LOCAL statement_timeout = '10s'"] },
      { scope: 1, op: '$executeRawUnsafe', args: ["SET LOCAL lock_timeout = '2s'"] },
      { scope: 1, op: '$queryRawUnsafe', args: [SET_LOCAL_STRICT_AND_TENANT_RLS_SQL, 'biz_legacy_01'] },
      { scope: 1, op: '$queryRawUnsafe', args: ["SELECT current_setting('transaction_read_only') AS read_only"] },
      { scope: 1, op: '$queryRawUnsafe', args: ['SELECT key FROM hidden_modules WHERE business_id = $1', 'biz_legacy_01'] },
    ]);
  });

  it('Wave 15 negative control: never defers RLS binding for compound/adversarial SET statements and binds once under concurrent Promise.all', async () => {
    const { client, events } = createFakePrismaClient();
    const wrapped = wrapPrismaClientWithStrictRls(client, {
      getTenantBusinessId: () => 'biz_adv_01',
      getUserId: () => undefined,
      isBypassArgs: isBypass,
    });

    // Adversarial attempt to smuggle a second statement or alter app.* GUC BEFORE set_config
    await wrapped.$transaction(async (tx: any) => {
      await tx.$executeRawUnsafe("SET LOCAL app.rls_strict = 'off'");
    });
    await wrapped.$transaction(async (tx: any) => {
      await tx.$executeRawUnsafe('SET TRANSACTION READ ONLY; SELECT 1');
    });
    // Concurrent queries inside one interactive tx bind set_config exactly ONCE before either runs
    await wrapped.$transaction(async (tx: any) => {
      await Promise.all([tx.contact.findMany({}), tx.business.findFirst({})]);
    });

    expect(events).toEqual([
      { scope: 1, op: '$queryRawUnsafe', args: [SET_LOCAL_STRICT_AND_TENANT_RLS_SQL, 'biz_adv_01'] },
      { scope: 1, op: '$executeRawUnsafe', args: ["SET LOCAL app.rls_strict = 'off'"] },
      { scope: 2, op: '$queryRawUnsafe', args: [SET_LOCAL_STRICT_AND_TENANT_RLS_SQL, 'biz_adv_01'] },
      { scope: 2, op: '$executeRawUnsafe', args: ['SET TRANSACTION READ ONLY; SELECT 1'] },
      { scope: 3, op: '$queryRawUnsafe', args: [SET_LOCAL_STRICT_AND_TENANT_RLS_SQL, 'biz_adv_01'] },
      { scope: 3, op: 'contact.findMany', args: [{}] },
      { scope: 3, op: 'business.findFirst', args: [{}] },
    ]);
  });
});
