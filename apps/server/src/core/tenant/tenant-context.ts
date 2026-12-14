import { AsyncLocalStorage } from 'async_hooks';

export interface TenantContext {
  businessId: string;
  userId?: string;
}

const tenantStorage = new AsyncLocalStorage<TenantContext>();

export function getTenantContext(): TenantContext | undefined {
  return tenantStorage.getStore();
}

export function runWithTenant<T>(
  businessId: string,
  userId: string | undefined,
  fn: () => T,
): T {
  return tenantStorage.run({ businessId, userId }, fn);
}

/**
 * Run per-tenant background work (cron, interval, queue worker) inside an
 * AsyncLocalStorage tenant context with no user attribution (`userId: undefined`).
 *
 * Activates the Prisma tenant isolation extension for `businessId` while every
 * ambient-context actor reader keeps its SYSTEM / null answer. Fails closed if
 * `businessId` is empty, whitespace-only, or not a string.
 */
export function runForTenant<T>(businessId: string, fn: () => T): T {
  if (typeof businessId !== 'string' || businessId.trim().length === 0) {
    throw new Error('runForTenant requires a non-empty businessId');
  }
  return tenantStorage.run({ businessId, userId: undefined }, fn);
}

/**
 * Run explicitly platform-global background work (tables with NO `businessId`
 * column, such as GDPR `RiscEvent` retention purge) with any ambient tenant
 * AsyncLocalStorage cleared so it can never accidentally inherit another
 * tenant's scope. Fails closed if `reason` is empty or whitespace-only.
 */
export function runPlatformSystemJob<T>(reason: string, fn: () => T): T {
  if (typeof reason !== 'string' || reason.trim().length === 0) {
    throw new Error('runPlatformSystemJob requires a non-empty platform-global reason');
  }
  return tenantStorage.exit(fn);
}

export function getCurrentBusinessId(): string | undefined {
  return tenantStorage.getStore()?.businessId;
}

export function getCurrentUserId(): string | undefined {
  return tenantStorage.getStore()?.userId;
}
