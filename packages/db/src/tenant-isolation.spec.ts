import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import * as dbModule from './client';
import { setTenantContextProvider, skipTenantIsolation } from './client';

type ScopeFn = (model: string, operation: string, args: unknown) => unknown;

let currentTenant: string | undefined;
setTenantContextProvider({ getCurrentBusinessId: () => currentTenant });

afterEach(() => {
  currentTenant = undefined;
});

function getScopeFn(): ScopeFn {
  const fn = (dbModule as unknown as { scopeTenantQueryArgs?: ScopeFn }).scopeTenantQueryArgs;
  expect(typeof fn, 'client.ts must export scopeTenantQueryArgs for direct unit testing').toBe('function');
  return fn!;
}

describe('P316 (FG-PRISMA-TENANT-EXT): tenant isolation extension completeness', () => {
  const BIZ_A = 'biz_tenant_a';
  const BIZ_B = 'biz_tenant_b';

  it('[P316-01] client.ts hooks updateManyAndReturn in $allModels and createManyAndReturn in per-model write extension', () => {
    const src = fs.readFileSync(path.join(__dirname, 'client.ts'), 'utf8');
    expect(src, 'tenantIsolationExtension must hook updateManyAndReturn').toMatch(/async\s+updateManyAndReturn\s*\(/);
    expect(src, 'tenantWriteIsolationExtension must hook createManyAndReturn').toMatch(/createManyAndReturn\s*:/);
  });

  it('[P316-02] create, createMany, and createManyAndReturn force businessId AND nested business.connect to active tenant, failing closed on other relation forms', () => {
    const scope = getScopeFn();
    currentTenant = BIZ_A;

    // Scalar businessId override across create / createMany / createManyAndReturn
    for (const op of ['create', 'createMany', 'createManyAndReturn'] as const) {
      const single = scope('TaxRate', op, { data: { name: 'VAT', businessId: BIZ_B } }) as {
        data: Record<string, unknown>;
      };
      expect(single.data.businessId, `${op} must override foreign scalar businessId`).toBe(BIZ_A);

      if (op !== 'create') {
        const batch = scope('TaxRate', op, {
          data: [
            { name: 'R1', businessId: BIZ_B },
            { name: 'R2', business: { connect: { id: BIZ_B } } },
          ],
        }) as { data: Array<Record<string, unknown>> };
        expect(batch.data[0].businessId).toBe(BIZ_A);
        expect(batch.data[1].business).toEqual({ connect: { id: BIZ_A } });
        expect('businessId' in batch.data[1]).toBe(false);
      }
    }

    // Nested business: { connect: { id: BIZ_B } } on create is rewritten to active tenant (without adding scalar businessId)
    const connected = scope('FlowSignal', 'create', {
      data: { title: 'sig', business: { connect: { id: BIZ_B } } },
    }) as { data: Record<string, unknown> };
    expect(connected.data.business).toEqual({ connect: { id: BIZ_A } });
    expect('businessId' in connected.data).toBe(false);

    // Same-tenant connect stays valid
    const sameConnect = scope('FlowSignal', 'create', {
      data: { title: 'sig', business: { connect: { id: BIZ_A } } },
    }) as { data: Record<string, unknown> };
    expect(sameConnect.data.business).toEqual({ connect: { id: BIZ_A } });

    // Non-id relation forms (slug connect, create, connectOrCreate, null, arbitrary keys) fail closed
    for (const badBusiness of [
      { connect: { slug: 'foreign-slug' } },
      { connect: { id: BIZ_A, slug: 'foreign-slug' } },
      { create: { name: 'new-biz', slug: 'new', ownerId: 'u1' } },
      { connectOrCreate: { where: { id: BIZ_B }, create: { name: 'x', slug: 'x', ownerId: 'u1' } } },
      { connect: null },
      null,
      'invalid',
    ]) {
      expect(
        () => scope('FlowSignal', 'create', { data: { title: 'bad', business: badBusiness } }),
        `business=${JSON.stringify(badBusiness)} must throw fail-closed`,
      ).toThrow(/tenant isolation/i);
    }
  });

  it('[P316-03] update, updateMany, updateManyAndReturn, and upsert scope where AND reject cross-tenant data.businessId / data.business reassignment', () => {
    const scope = getScopeFn();
    currentTenant = BIZ_A;

    for (const op of ['update', 'updateMany', 'updateManyAndReturn'] as const) {
      // Where is scoped and normal data passes through
      const ok = scope('TaxRate', op, { where: { id: 'tr_1' }, data: { name: 'Updated' } }) as {
        where: Record<string, unknown>;
        data: Record<string, unknown>;
      };
      expect(ok.where.businessId, `${op} must inject where.businessId`).toBe(BIZ_A);
      expect(ok.data).toEqual({ name: 'Updated' });

      // Same-tenant no-op businessId / { set } / { connect: { id: BIZ_A } } is allowed
      expect(
        (scope('TaxRate', op, { where: { id: 'tr_1' }, data: { businessId: BIZ_A } }) as { where: Record<string, unknown> })
          .where.businessId,
      ).toBe(BIZ_A);
      expect(
        (
          scope('TaxRate', op, { where: { id: 'tr_1' }, data: { businessId: { set: BIZ_A } } }) as {
            where: Record<string, unknown>;
          }
        ).where.businessId,
      ).toBe(BIZ_A);
      expect(
        (
          scope('TaxRate', op, { where: { id: 'tr_1' }, data: { business: { connect: { id: BIZ_A } } } }) as {
            where: Record<string, unknown>;
          }
        ).where.businessId,
      ).toBe(BIZ_A);

      // Cross-tenant or null reassignment MUST fail closed
      for (const badData of [
        { businessId: BIZ_B },
        { businessId: null },
        { businessId: '' },
        { businessId: { set: BIZ_B } },
        { businessId: { set: null } },
        { business: { connect: { id: BIZ_B } } },
        { business: { connect: { slug: 'other' } } },
        { business: { disconnect: true } },
        { business: { create: { name: 'evil', slug: 'evil', ownerId: 'u1' } } },
        { business: { update: { name: 'hijack' } } },
      ]) {
        expect(
          () => scope('TaxRate', op, { where: { id: 'tr_1' }, data: badData }),
          `${op} with data=${JSON.stringify(badData)} must throw fail-closed`,
        ).toThrow(/tenant isolation/i);
      }
    }

    // upsert: scopes where, forces create into active tenant, AND rejects cross-tenant reassignment in update
    const okUpsert = scope('TaxRate', 'upsert', {
      where: { id: 'tr_1' },
      update: { name: 'Updated' },
      create: { id: 'tr_1', businessId: BIZ_B, name: 'New', rate: 10 },
    }) as { where: Record<string, unknown>; create: Record<string, unknown> };
    expect(okUpsert.where.businessId).toBe(BIZ_A);
    expect(okUpsert.create.businessId).toBe(BIZ_A);

    expect(() =>
      scope('TaxRate', 'upsert', {
        where: { id: 'tr_1' },
        update: { businessId: BIZ_B },
        create: { id: 'tr_1', businessId: BIZ_A, name: 'New', rate: 10 },
      }),
    ).toThrow(/tenant isolation/i);

    expect(() =>
      scope('TaxRate', 'upsert', {
        where: { id: 'tr_1' },
        update: { business: { connect: { id: BIZ_B } } },
        create: { id: 'tr_1', businessId: BIZ_A, name: 'New', rate: 10 },
      }),
    ).toThrow(/tenant isolation/i);
  });

  it('[P316-04] skipTenantIsolation strips marker and opts out cleanly across all operations; unscoped models and absent tenant pass through', () => {
    const scope = getScopeFn();
    currentTenant = BIZ_A;

    const skippedUpdate = scope(
      'TaxRate',
      'updateManyAndReturn',
      skipTenantIsolation({ where: { id: 'tr_1' }, data: { businessId: BIZ_B } }),
    ) as Record<string, unknown>;
    expect('__skipTenantIsolation' in skippedUpdate).toBe(false);
    expect(skippedUpdate.data).toEqual({ businessId: BIZ_B });

    const skippedCreate = scope(
      'TaxRate',
      'createManyAndReturn',
      skipTenantIsolation({ data: [{ name: 'x', businessId: BIZ_B }] }),
    ) as Record<string, unknown>;
    expect('__skipTenantIsolation' in skippedCreate).toBe(false);
    expect((skippedCreate.data as Array<Record<string, unknown>>)[0].businessId).toBe(BIZ_B);

    // Non-tenant model (User) passes through without injecting businessId
    const userQuery = scope('User', 'updateManyAndReturn', { where: { id: 'u1' }, data: { name: 'Bob' } }) as {
      where: Record<string, unknown>;
    };
    expect('businessId' in userQuery.where).toBe(false);

    // Absent tenant context passes through
    currentTenant = undefined;
    const noTenant = scope('TaxRate', 'createManyAndReturn', { data: [{ name: 'x', businessId: BIZ_B }] }) as {
      data: Array<Record<string, unknown>>;
    };
    expect(noTenant.data[0].businessId).toBe(BIZ_B);
  });
});
