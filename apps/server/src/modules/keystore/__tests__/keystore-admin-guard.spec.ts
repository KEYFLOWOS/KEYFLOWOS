import 'reflect-metadata';
import { ForbiddenException } from '@nestjs/common';
import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { describe, expect, it, vi } from 'vitest';
import { AuthGuard } from '../../../core/auth/auth.guard';
import { BusinessGuard } from '../../../core/auth/business.guard';
import { MODULE_SCOPE_KEY, ModuleScopeGuard, type ModuleScopeRequirement } from '../../../core/auth/module-scope.guard';
import { KeystoreAdminController } from '../keystore-admin.controller';

const ALL_ADMIN_HANDLERS = [
  'getStats',
  'getAllOrders',
  'getOrder',
  'updateOrderStatus',
  'sendMessage',
  'deliverFiles',
  'createListing',
  'updateListing',
  'archiveListing',
  'pauseListing',
  'activateListing',
] as const;

function makeContext(
  handlerName: (typeof ALL_ADMIN_HANDLERS)[number],
  req: { user?: { id: string; role?: string }; query?: Record<string, string>; body?: Record<string, string> },
): ExecutionContext {
  const handler = KeystoreAdminController.prototype[handlerName];
  return {
    getHandler: () => handler,
    getClass: () => KeystoreAdminController,
    switchToHttp: () => ({
      getRequest: () => req,
    }),
  } as unknown as ExecutionContext;
}

describe('SEC-KEYSTORE-ADMIN-GUARD (R27): KeystoreAdminController enforces settings:admin on every handler', () => {
  it('attaches AuthGuard, BusinessGuard, ModuleScopeGuard, and @RequireModuleScope("settings", "admin") to all 11 admin endpoints (reads and writes)', () => {
    const classGuards = (Reflect.getMetadata('__guards__', KeystoreAdminController) ?? []) as unknown[];

    for (const method of ALL_ADMIN_HANDLERS) {
      const handler = KeystoreAdminController.prototype[method];
      const methodGuards = (Reflect.getMetadata('__guards__', handler) ?? []) as unknown[];
      const chain = [...classGuards, ...methodGuards];

      expect(chain, `KeystoreAdminController.${method} must run AuthGuard`).toContain(AuthGuard);
      expect(chain, `KeystoreAdminController.${method} must run BusinessGuard`).toContain(BusinessGuard);
      expect(chain, `KeystoreAdminController.${method} must run ModuleScopeGuard`).toContain(ModuleScopeGuard);
      expect(chain.indexOf(AuthGuard)).toBeLessThan(chain.indexOf(BusinessGuard));
      expect(chain.indexOf(BusinessGuard)).toBeLessThan(chain.indexOf(ModuleScopeGuard));

      const scope = Reflect.getMetadata(MODULE_SCOPE_KEY, handler) as ModuleScopeRequirement | undefined;
      expect(scope, `KeystoreAdminController.${method} must declare @RequireModuleScope('settings', 'admin')`).toEqual({
        module: 'settings',
        minLevel: 'admin',
      });
    }
  });

  it('refuses STAFF (none/read/write/storefront:write) and ADMIN with explicit settings:none on GET /keystore/admin/stats and POST /keystore/admin/listings, while admitting OWNER and settings:admin', async () => {
    const memberships = new Map<string, { role: string; permissionScopes: Record<string, string> | null }>([
      ['u_owner', { role: 'OWNER', permissionScopes: null }],
      ['u_admin_default', { role: 'ADMIN', permissionScopes: null }],
      ['u_admin_revoked', { role: 'ADMIN', permissionScopes: { settings: 'none', storefront: 'admin' } }],
      ['u_staff_default', { role: 'STAFF', permissionScopes: null }],
      ['u_staff_storefront_write', { role: 'STAFF', permissionScopes: { storefront: 'write', settings: 'write' } }],
      ['u_staff_settings_admin', { role: 'STAFF', permissionScopes: { settings: 'admin' } }],
    ]);

    const prisma = {
      client: {
        membership: {
          findUnique: vi.fn(
            async ({ where }: { where: { userId_businessId: { userId: string; businessId: string } } }) =>
              memberships.get(where.userId_businessId.userId) ?? null,
          ),
        },
        business: {
          findUnique: vi.fn(async () => ({ ownerId: 'u_owner' })),
        },
      },
    };
    const guard = new ModuleScopeGuard(prisma as never, new Reflector());

    // Denied actors on both GET (getStats) and POST (createListing)
    for (const deniedUserId of ['u_staff_default', 'u_staff_storefront_write', 'u_admin_revoked']) {
      await expect(
        guard.canActivate(makeContext('getStats', { user: { id: deniedUserId }, query: { businessId: 'biz_1' } })),
        `getStats must refuse ${deniedUserId}`,
      ).rejects.toBeInstanceOf(ForbiddenException);

      await expect(
        guard.canActivate(makeContext('createListing', { user: { id: deniedUserId }, body: { businessId: 'biz_1' } })),
        `createListing must refuse ${deniedUserId}`,
      ).rejects.toBeInstanceOf(ForbiddenException);
    }

    // Admitted actors
    for (const allowedUserId of ['u_owner', 'u_admin_default', 'u_staff_settings_admin']) {
      await expect(
        guard.canActivate(makeContext('getStats', { user: { id: allowedUserId }, query: { businessId: 'biz_1' } })),
        `getStats must admit ${allowedUserId}`,
      ).resolves.toBe(true);

      await expect(
        guard.canActivate(makeContext('createListing', { user: { id: allowedUserId }, body: { businessId: 'biz_1' } })),
        `createListing must admit ${allowedUserId}`,
      ).resolves.toBe(true);
    }
  });
});
