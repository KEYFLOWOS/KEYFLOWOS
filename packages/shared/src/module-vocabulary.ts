/**
 * The one canonical human-module vocabulary.
 *
 * Canonical shared leaf exported via `@keyflow/shared` and re-exported by
 * `apps/server/src/core/authority/module-vocabulary.ts` so server and web share
 * one authority key universe with zero cross-workspace server imports.
 */

export const CANONICAL_MODULES = [
  'crm',
  'revenue',
  'bookings',
  'projects',
  'content',
  'expenses',
  'automations',
  'storefront',
  'settings',
  'ai',
  'team',
  'analytics',
  'operations',
  'connect',
] as const;

export type CanonicalModule = (typeof CANONICAL_MODULES)[number];

const CANONICAL_MODULE_SET: ReadonlySet<string> = new Set(CANONICAL_MODULES);

export function isCanonicalModule(key: string): key is CanonicalModule {
  return CANONICAL_MODULE_SET.has(key);
}

export const ACCESS_LEVELS = ['none', 'read', 'write', 'admin'] as const;
export type AccessLevel = (typeof ACCESS_LEVELS)[number];

export const LEVEL_RANK: Readonly<Record<AccessLevel, number>> = {
  none: 0,
  read: 1,
  write: 2,
  admin: 3,
};

export function isAccessLevel(value: unknown): value is AccessLevel {
  return typeof value === 'string' && (ACCESS_LEVELS as readonly string[]).includes(value);
}

export function rankOf(level: string | undefined | null): number {
  return isAccessLevel(level) ? LEVEL_RANK[level] : 0;
}

export function strongest(a: AccessLevel, b: AccessLevel): AccessLevel {
  return LEVEL_RANK[a] >= LEVEL_RANK[b] ? a : b;
}

export function weakest(a: AccessLevel, b: AccessLevel): AccessLevel {
  return LEVEL_RANK[a] <= LEVEL_RANK[b] ? a : b;
}

export const DEFAULT_ROLE = 'STAFF';

const CONNECT_DEFAULT: AccessLevel = 'none';
const STAFF_DENIED = ['settings', 'team', 'ai'] as const;

function buildDefaults(level: (module: CanonicalModule) => AccessLevel): Record<CanonicalModule, AccessLevel> {
  return Object.fromEntries(
    CANONICAL_MODULES.map((m) => [m, m === 'connect' ? CONNECT_DEFAULT : level(m)]),
  ) as Record<CanonicalModule, AccessLevel>;
}

export const ROLE_DEFAULT_SCOPES: Readonly<Record<string, Record<CanonicalModule, AccessLevel>>> = {
  OWNER: buildDefaults(() => 'admin'),
  ADMIN: buildDefaults((m) => (m === 'team' ? 'write' : 'admin')),
  STAFF: buildDefaults((m) => ((STAFF_DENIED as readonly string[]).includes(m) ? 'none' : m === 'bookings' ? 'write' : 'read')),
};

export function defaultScopesForRole(role: string): Record<CanonicalModule, AccessLevel> {
  return ROLE_DEFAULT_SCOPES[role] ?? ROLE_DEFAULT_SCOPES[DEFAULT_ROLE];
}

export const EXPLICIT_MAP_MISSING_KEY: AccessLevel = 'none';

export function memberModuleLevel(
  membership: { role: string; permissionScopes: unknown },
  module: string,
): string {
  const scopes: Record<string, unknown> =
    membership.permissionScopes && typeof membership.permissionScopes === 'object'
      ? (membership.permissionScopes as Record<string, unknown>)
      : defaultScopesForRole(membership.role);
  const level = scopes[module];
  return typeof level === 'string' && level ? level : EXPLICIT_MAP_MISSING_KEY;
}

export function explicitScopeMap(permissionScopes: unknown): Record<string, unknown> | null {
  if (!permissionScopes || typeof permissionScopes !== 'object') return null;
  return Array.isArray(permissionScopes) ? {} : (permissionScopes as Record<string, unknown>);
}

export function memberScopeMap(membership: { role: string; permissionScopes: unknown }): Record<string, string> {
  const explicit = explicitScopeMap(membership.permissionScopes);
  if (!explicit) return { ...defaultScopesForRole(membership.role) };
  const scopes: Record<string, string> = {};
  for (const [module, level] of Object.entries(explicit)) {
    if (typeof level === 'string' && level) scopes[module] = level;
  }
  return scopes;
}

export const DEFAULT_APPROVAL_TIERS: Readonly<Record<string, number>> = {
  OWNER: 4,
  ADMIN: 3,
  STAFF: 0,
};

export const MAX_APPROVAL_TIER = 4;
export const TIER4_GRANT_MIN_TIER = MAX_APPROVAL_TIER;

export function isTier4Scope(scope: string): boolean {
  return scope.startsWith('tier4_');
}

export const CRM_SUBPERMISSION_VALUES: Readonly<Record<string, ReadonlySet<string>>> = {
  crm_view: new Set(['all', 'owned']),
  crm_edit: new Set(['any', 'owned', 'none']),
  crm_reassign: new Set(['true', 'false', 'yes', 'no']),
  crm_delete: new Set(['any', 'owned', 'none']),
};

export function isCrmSubPermission(key: string): boolean {
  return Object.prototype.hasOwnProperty.call(CRM_SUBPERMISSION_VALUES, key);
}
