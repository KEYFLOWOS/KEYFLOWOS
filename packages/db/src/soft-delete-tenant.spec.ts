import { describe, it, expect, vi, afterEach } from 'vitest';
import { Prisma } from '@prisma/client';
import {
  db,
  setTenantContextProvider,
  skipTenantIsolation,
} from './client';
import { softDelete } from './middleware/soft-delete';

describe('P316 R1 (F1): softDeleteExtension runs AFTER tenantIsolationExtension on delete / deleteMany', () => {
  afterEach(() => {
    setTenantContextProvider({ getCurrentBusinessId: () => undefined });
    vi.restoreAllMocks();
  });

  it('[P316-SD01] softDelete delegates delete/deleteMany to baseClient with already-scoped args.where and never mutates caller where objects', async () => {
    const updateCalls: unknown[] = [];
    const updateManyCalls: unknown[] = [];
    const fakeBaseClient = {
      contact: {
        update: vi.fn(async (args: unknown) => {
          updateCalls.push(args);
          return { id: 'c1', deletedAt: new Date() };
        }),
        updateMany: vi.fn(async (args: unknown) => {
          updateManyCalls.push(args);
          return { count: 1 };
        }),
      },
    } as unknown as Parameters<typeof softDelete>[1];

    let capturedHooks: Record<
      string,
      (p: { model: string; args: unknown; query: (a: unknown) => Promise<unknown> }) => Promise<unknown>
    > = {};
    const fakeClient = {
      $extends(cfg: { query: { $allModels: typeof capturedHooks } }) {
        capturedHooks = cfg.query.$allModels;
        return fakeClient;
      },
    };
    const ext = softDelete(['Contact' as Prisma.ModelName], fakeBaseClient);
    (ext as unknown as (c: typeof fakeClient) => unknown)(fakeClient);

    await capturedHooks.delete({
      model: 'Contact',
      args: { where: { id: 'contact_B', businessId: 'biz_A' } },
      query: vi.fn(),
    });
    expect(updateCalls).toHaveLength(1);
    expect(updateCalls[0]).toMatchObject({
      where: { id: 'contact_B', businessId: 'biz_A' },
      data: { deletedAt: expect.any(Date) },
    });

    await capturedHooks.deleteMany({
      model: 'Contact',
      args: { where: { businessId: 'biz_A' } },
      query: vi.fn(),
    });
    expect(updateManyCalls).toHaveLength(1);
    expect(updateManyCalls[0]).toMatchObject({
      where: { businessId: 'biz_A' },
      data: { deletedAt: expect.any(Date) },
    });

    const callerWhere = { email: 'a@example.com' };
    const querySpy = vi.fn(async (a: unknown) => a);
    const result = await capturedHooks.findMany({
      model: 'Contact',
      args: { where: callerWhere },
      query: querySpy,
    });
    expect(callerWhere).toEqual({ email: 'a@example.com' });
    expect((result as { where: Record<string, unknown> }).where).toEqual({
      email: 'a@example.com',
      deletedAt: null,
    });
  });

  it('[P316-SD02] exported db chains tenantIsolationExtension BEFORE softDeleteExtension and composes delete/deleteMany tenant scoping + skipTenantIsolation stripping', async () => {
    // 1. Inspect the live Prisma 6 extension linked list on exported `db` in entry
    //    execution order (tail-to-head: `$extends(E1).$extends(E2)` executes E1 first).
    type AllModelHook = (params: {
      model: string;
      args: Record<string, unknown>;
      query: (a: Record<string, unknown>) => Promise<unknown>;
    }) => Promise<unknown>;
    type RuntimeExtNode = {
      extension?: {
        name?: string;
        query?: {
          $allModels?: {
            delete?: AllModelHook;
            deleteMany?: AllModelHook;
            updateManyAndReturn?: AllModelHook;
          };
        };
      };
      previous?: RuntimeExtNode;
    };
    const chain: Array<NonNullable<RuntimeExtNode['extension']>> = [];
    let cur = (db as unknown as { _extensions?: { head?: RuntimeExtNode } })._extensions?.head;
    while (cur) {
      if (cur.extension) chain.unshift(cur.extension);
      cur = cur.previous;
    }

    const tenantIsoIdx = chain.findIndex(
      (ext) =>
        ext.name !== 'soft-delete' &&
        typeof ext.query?.$allModels?.delete === 'function' &&
        typeof ext.query?.$allModels?.deleteMany === 'function' &&
        typeof ext.query?.$allModels?.updateManyAndReturn === 'function',
    );
    const softDeleteIdx = chain.findIndex((ext) => ext.name === 'soft-delete');
    expect(tenantIsoIdx).toBeGreaterThanOrEqual(0);
    expect(softDeleteIdx).toBeGreaterThan(tenantIsoIdx);

    // 2. Compose the live tenantIsolationExtension hooks BEFORE softDelete(['Contact'], fakeBaseClient)
    //    and prove that `delete` / `deleteMany` inject `where.businessId` under active tenant context,
    //    while `skipTenantIsolation(...)` strips `__skipTenantIsolation` and bypasses injection.
    const tenantIsoDelete = chain[tenantIsoIdx].query!.$allModels!.delete!;
    const tenantIsoDeleteMany = chain[tenantIsoIdx].query!.$allModels!.deleteMany!;
    const updateCalls: unknown[] = [];
    const updateManyCalls: unknown[] = [];
    const fakeBaseClient = {
      contact: {
        update: vi.fn(async (args: unknown) => {
          updateCalls.push(args);
          return { id: 'contact_B', deletedAt: new Date() };
        }),
        updateMany: vi.fn(async (args: unknown) => {
          updateManyCalls.push(args);
          return { count: 1 };
        }),
      },
    } as unknown as Parameters<typeof softDelete>[1];

    let softDeleteHooks: Record<
      string,
      (p: { model: string; args: Record<string, unknown>; query: (a: unknown) => Promise<unknown> }) => Promise<unknown>
    > = {};
    const fakeClient = {
      $extends(cfg: { query: { $allModels: typeof softDeleteHooks } }) {
        softDeleteHooks = cfg.query.$allModels;
        return fakeClient;
      },
    };
    (softDelete(['Contact' as Prisma.ModelName], fakeBaseClient) as unknown as (c: typeof fakeClient) => unknown)(
      fakeClient,
    );

    setTenantContextProvider({ getCurrentBusinessId: () => 'biz_A' });

    // (a) Contact.delete injects businessId = 'biz_A' before softDelete calls baseClient.contact.update
    await tenantIsoDelete({
      model: 'Contact',
      args: { where: { id: 'contact_B' } },
      query: (nextArgs) =>
        softDeleteHooks.delete({ model: 'Contact', args: nextArgs, query: vi.fn() }),
    });
    expect(updateCalls).toHaveLength(1);
    expect(updateCalls[0]).toEqual({
      where: { id: 'contact_B', businessId: 'biz_A' },
      data: { deletedAt: expect.any(Date) },
    });

    // (b) Contact.deleteMany injects businessId = 'biz_A' before softDelete calls baseClient.contact.updateMany
    await tenantIsoDeleteMany({
      model: 'Contact',
      args: { where: { email: 'victim@example.com' } },
      query: (nextArgs) =>
        softDeleteHooks.deleteMany({ model: 'Contact', args: nextArgs, query: vi.fn() }),
    });
    expect(updateManyCalls).toHaveLength(1);
    expect(updateManyCalls[0]).toEqual({
      where: { email: 'victim@example.com', businessId: 'biz_A' },
      data: { deletedAt: expect.any(Date) },
    });

    // (c) skipTenantIsolation strips `__skipTenantIsolation` and skips businessId injection
    await tenantIsoDelete({
      model: 'Contact',
      args: skipTenantIsolation({ where: { id: 'contact_B' } }) as unknown as Record<string, unknown>,
      query: (nextArgs) => {
        expect(Object.prototype.hasOwnProperty.call(nextArgs, '__skipTenantIsolation')).toBe(false);
        return softDeleteHooks.delete({ model: 'Contact', args: nextArgs, query: vi.fn() });
      },
    });
    expect(updateCalls).toHaveLength(2);
    expect(updateCalls[1]).toEqual({
      where: { id: 'contact_B' },
      data: { deletedAt: expect.any(Date) },
    });
  });
});
