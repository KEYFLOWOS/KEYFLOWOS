/**
 * LC-D41 Phase 3 (EG-011 / M02): PostgreSQL Row-Level Security (RLS) Context Helpers.
 *
 * Sets transaction-local `app.current_business_id` via `set_config(..., true)` so
 * pooled PostgreSQL connections can never leak tenant context across requests.
 */

export const RLS_TENANT_SETTING_KEY = 'app.current_business_id' as const;
export const RLS_USER_SETTING_KEY = 'app.current_user_id' as const;
export const RLS_STRICT_SETTING_KEY = 'app.rls_strict' as const;
export const SET_LOCAL_STRICT_RLS_SQL =
  `SELECT set_config('${RLS_STRICT_SETTING_KEY}', 'on', true)` as const;
export const SET_LOCAL_STRICT_AND_USER_RLS_SQL =
  `SELECT set_config('${RLS_STRICT_SETTING_KEY}', 'on', true), set_config('${RLS_USER_SETTING_KEY}', $1, true)` as const;
export const SAVE_AND_CLEAR_LOCAL_RLS_SQL =
  `SELECT current_setting('${RLS_STRICT_SETTING_KEY}', true) AS prev_strict, set_config('${RLS_STRICT_SETTING_KEY}', '', true), set_config('${RLS_TENANT_SETTING_KEY}', '', true)` as const;

/**
 * The 29 core tenant-scoped PostgreSQL tables protected by `tenant_isolation_policy`
 * (see migration `20261210161000_tenant_rls_defense_in_depth`).
 */
export const TENANT_RLS_TABLES = Object.freeze([
  'contracts',
  'contacts',
  'deals',
  'calendar_events',
  'products',
  'quotes',
  'invoices',
  'staff_members',
  'services',
  'bookings',
  'social_posts',
  'automations',
  'projects',
  'project_tasks',
  'support_tickets',
  'sites',
  'notifications',
  'expenses',
  'email_campaigns',
  'document_instances',
  'ai_execution_logs',
  'ai_goals',
  'key_cortex_memories',
  'command_items',
  'ai_plans',
  'approval_requests',
  'assets',
  'cortex_sessions',
  'documents',
] as const);

/**
 * Tables explicitly excluded from tenant RLS policies per BAN-005
 * (provider callbacks and cross-tenant marketplace/payment lookups).
 */
export const BAN_005_EXCLUDED_RLS_TABLES = Object.freeze([
  'payments',
  'marketplace_orders',
  'webhook_events',
] as const);

const VALID_TENANT_ID_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;

/**
 * Fail-closed validator for `businessId` before binding PostgreSQL RLS context.
 * Rejects empty strings, whitespace, control characters, SQL metacharacters, and surrogates.
 */
export function assertValidRlsBusinessId(businessId: unknown): string {
  if (typeof businessId !== 'string') {
    throw new Error('RLS tenant context requires a non-empty string businessId');
  }
  const trimmed = businessId.trim();
  if (!trimmed || trimmed !== businessId || !VALID_TENANT_ID_RE.test(trimmed)) {
    throw new Error('Invalid businessId format for PostgreSQL RLS tenant context');
  }
  return trimmed;
}

export interface RlsTransactionExecutor {
  $executeRawUnsafe?: (query: string, ...values: unknown[]) => Promise<unknown>;
  $queryRawUnsafe?: (query: string, ...values: unknown[]) => Promise<unknown>;
}

export interface RlsTransactionalClient {
  $transaction: <T>(fn: (tx: RlsTransactionExecutor) => Promise<T>) => Promise<T>;
}

/**
 * Parameterized `set_config` statement setting `app.current_business_id` with
 * `is_local = true` (transaction-scoped, automatically cleared at COMMIT/ROLLBACK).
 */
export const SET_LOCAL_TENANT_RLS_SQL =
  `SELECT set_config('${RLS_TENANT_SETTING_KEY}', $1, true)` as const;

/**
 * Runs `fn` inside a Prisma transaction with PostgreSQL RLS tenant context bound
 * locally to that transaction (`is_local = true`).
 */
export async function withTenantRlsContext<T, Tx extends RlsTransactionExecutor = RlsTransactionExecutor>(
  client: { $transaction: <R>(cb: (tx: Tx) => Promise<R>) => Promise<R> },
  businessId: string,
  fn: (tx: Tx) => Promise<T>,
): Promise<T> {
  const safeBusinessId = assertValidRlsBusinessId(businessId);
  return client.$transaction(async (tx) => {
    if (typeof tx.$queryRawUnsafe === 'function') {
      await tx.$queryRawUnsafe(SET_LOCAL_TENANT_RLS_SQL, safeBusinessId);
    } else if (typeof tx.$executeRawUnsafe === 'function') {
      await tx.$executeRawUnsafe(SET_LOCAL_TENANT_RLS_SQL, safeBusinessId);
    } else {
      throw new Error('Transaction client does not support parameterized raw SQL for RLS binding');
    }
    return fn(tx);
  });
}

/**
 * Audit Finding 3: Runs `fn` inside a Prisma transaction with BOTH
 * `app.rls_strict = 'on'` (fail closed on unset tenant) and
 * `app.current_business_id = $1` bound transaction-locally (`is_local = true`).
 */
export async function withStrictTenantRlsContext<T, Tx extends RlsTransactionExecutor = RlsTransactionExecutor>(
  client: { $transaction: <R>(cb: (tx: Tx) => Promise<R>) => Promise<R> },
  businessId: string,
  fn: (tx: Tx) => Promise<T>,
): Promise<T> {
  const safeBusinessId = assertValidRlsBusinessId(businessId);
  return client.$transaction(async (tx) => {
    const exec =
      typeof tx.$queryRawUnsafe === 'function'
        ? tx.$queryRawUnsafe.bind(tx)
        : typeof tx.$executeRawUnsafe === 'function'
          ? tx.$executeRawUnsafe.bind(tx)
          : null;
    if (!exec) {
      throw new Error('Transaction client does not support parameterized raw SQL for RLS binding');
    }
    await exec(SET_LOCAL_STRICT_RLS_SQL);
    await exec(SET_LOCAL_TENANT_RLS_SQL, safeBusinessId);
    return fn(tx);
  });
}
