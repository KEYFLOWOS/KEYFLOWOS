import 'reflect-metadata';
import { ForbiddenException } from '@nestjs/common';
import type { ExecutionContext } from '@nestjs/common';
import { CUSTOM_ROUTE_ARGS_METADATA, ROUTE_ARGS_METADATA } from '@nestjs/common/constants';
import { RouteParamtypes } from '@nestjs/common/enums/route-paramtypes.enum';
import { describe, expect, it, vi } from 'vitest';
import { KeystoreAdminController } from '../keystore-admin.controller';
import { KeystoreController } from '../keystore.controller';

/**
 * V1-AR-ACCESS-1 (D-373). Each KeyStore handler takes its tenant through
 * @GuardedBusinessId(), the shared resolver BusinessGuard and ModuleScopeGuard
 * ran (params, then body, then query), and refuses a request that names none,
 * rather than reading its own businessId from the query or the body.
 *
 *   KGT-01 RED-BEFORE  no KeyStore handler reads businessId from the query or the body
 *   KGT-02 RED-BEFORE  every KeyStore handler that names a tenant takes it through the guard's resolver
 *                      (body B and query A resolve to B, the tenant the guard checked)
 *   KGT-03 RED-BEFORE  a handler refuses a request whose guarded tenant is missing, before the service runs
 */

type Ctor = { prototype: object; name: string };
type ArgMeta = { index: number; data?: unknown; factory?: (data: unknown, ctx: ExecutionContext) => unknown };

const CONTROLLERS: ReadonlyArray<Ctor> = [KeystoreAdminController, KeystoreController];

function handlersOf(ctor: Ctor): string[] {
  return Object.getOwnPropertyNames(ctor.prototype).filter(
    (name) => name !== 'constructor' && typeof (ctor.prototype as Record<string, unknown>)[name] === 'function',
  );
}

function argsOf(ctor: Ctor, method: string): Record<string, ArgMeta> {
  return (Reflect.getMetadata(ROUTE_ARGS_METADATA, ctor, method) ?? {}) as Record<string, ArgMeta>;
}

function ctxFor(req: unknown): ExecutionContext {
  return { switchToHttp: () => ({ getRequest: () => req }) } as unknown as ExecutionContext;
}

/** The handlers whose service call is tenant-scoped (every handler on both controllers today). */
function tenantHandlers(ctor: Ctor): string[] {
  return handlersOf(ctor).filter((method) => {
    const args = argsOf(ctor, method);
    return Object.entries(args).some(
      ([key, meta]) =>
        key.includes(CUSTOM_ROUTE_ARGS_METADATA) ||
        ((key.startsWith(`${RouteParamtypes.QUERY}:`) || key.startsWith(`${RouteParamtypes.BODY}:`)) && meta.data === 'businessId'),
    );
  });
}

describe('V1-AR-ACCESS-1: the KeyStore handlers serve the tenant the guards checked (AR-01, AR-02)', () => {
  it('KGT-01 RED-BEFORE: no KeyStore handler reads businessId from the query or the body', () => {
    const offenders: string[] = [];
    for (const ctor of CONTROLLERS) {
      for (const method of handlersOf(ctor)) {
        for (const [key, meta] of Object.entries(argsOf(ctor, method))) {
          const isQueryOrBody = key.startsWith(`${RouteParamtypes.QUERY}:`) || key.startsWith(`${RouteParamtypes.BODY}:`);
          if (isQueryOrBody && meta.data === 'businessId') offenders.push(`${ctor.name}.${method}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it('KGT-02 RED-BEFORE: every tenant-scoped KeyStore handler takes the tenant through the guard resolver', () => {
    const req = { params: {}, body: { businessId: 'biz-B' }, query: { businessId: 'biz-A' } };
    let checked = 0;
    for (const ctor of CONTROLLERS) {
      const handlers = tenantHandlers(ctor);
      expect(handlers.length, `${ctor.name} has tenant-scoped handlers`).toBeGreaterThan(0);
      for (const method of handlers) {
        const custom = Object.entries(argsOf(ctor, method)).filter(([key]) => key.includes(CUSTOM_ROUTE_ARGS_METADATA));
        expect(custom.length, `${ctor.name}.${method} takes @GuardedBusinessId()`).toBe(1);
        const factory = custom[0][1].factory!;
        expect(factory(undefined, ctxFor(req)), `${ctor.name}.${method} resolves the guarded tenant`).toBe('biz-B');
        checked += 1;
      }
    }
    expect(checked).toBeGreaterThanOrEqual(20);
  });

  it('KGT-03 RED-BEFORE: a handler refuses a request with no guarded tenant before the service runs', async () => {
    const fns = new Map<string, ReturnType<typeof vi.fn>>();
    const service = new Proxy({} as Record<string, unknown>, {
      get: (_t, prop) => {
        if (typeof prop !== 'string' || prop === 'then') return undefined;
        if (!fns.has(prop)) fns.set(prop, vi.fn().mockResolvedValue({}));
        return fns.get(prop);
      },
    });
    const admin = new KeystoreAdminController(service as never);
    const user = new KeystoreController(service as never);
    await expect(admin.getStats(undefined as never)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(admin.getAllOrders(undefined as never)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(user.getCategories(undefined as never)).rejects.toBeInstanceOf(ForbiddenException);
    for (const key of ['getOrderStats', 'getAllOrders', 'getCategories']) {
      expect((service[key] as ReturnType<typeof vi.fn>).mock.calls.length, `${key} not called`).toBe(0);
    }
  });
});
