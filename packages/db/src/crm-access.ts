/**
 * Shared CRM record-visibility & permission resolution rules.
 *
 * Single source of truth imported by both `apps/server` (REST via
 * `crm-permissions.helper.ts`) and `packages/api` (tRPC via `routers/crm.ts`).
 * Keeping this pure rule in `@keyflow/db` guarantees REST and tRPC apply the
 * exact same ownership/visibility predicate without code duplication (P283 /
 * FG-SEC-CONTACTDETAIL-ITFAILS, V1-08, V1-26).
 */
export type CrmAccess = {
  isOwner: boolean;
  isSuperAdmin: boolean;
  viewAll: boolean;
  editScope: 'any' | 'owned' | 'none';
  reassign: boolean;
  deleteScope: 'any' | 'owned' | 'none';
  level: 'none' | 'read' | 'write' | 'admin';
};

export type CrmAccessResolution =
  | { ok: true; access: CrmAccess }
  | { ok: false; reason: 'USER_NOT_FOUND' | 'NOT_MEMBER' };

export type CrmVisibilityClause = {
  OR: Array<
    | { visibility: { in: ['TEAM', 'SHARED'] } }
    | { ownerId: string }
    | { shares: { some: { userId: string } } }
  >;
};

const FULL_ACCESS: Omit<CrmAccess, 'isOwner' | 'isSuperAdmin'> = {
  viewAll: true,
  editScope: 'any',
  reassign: true,
  deleteScope: 'any',
  level: 'admin',
};

const CRM_SUBPERMISSION_KEYS = new Set(['crm_view', 'crm_edit', 'crm_reassign', 'crm_delete']);

export function defaultCrmAccessForLevel(level: string): Omit<CrmAccess, 'isOwner' | 'isSuperAdmin'> {
  switch (level) {
    case 'admin':
      return { ...FULL_ACCESS, level: 'admin' };
    case 'write':
      return { viewAll: true, editScope: 'any', reassign: false, deleteScope: 'owned', level: 'write' };
    case 'read':
      return { viewAll: true, editScope: 'none', reassign: false, deleteScope: 'none', level: 'read' };
    default:
      return { viewAll: false, editScope: 'none', reassign: false, deleteScope: 'none', level: 'none' };
  }
}

const hasOwn = (obj: Record<string, unknown>, key: string): boolean =>
  Object.prototype.hasOwnProperty.call(obj, key) && obj[key] !== undefined;

export function resolveCrmAccessFromRecords(
  user: { role?: string | null } | null | undefined,
  membership: { role: string; permissionScopes?: unknown } | null | undefined,
): CrmAccessResolution {
  if (!user) {
    return { ok: false, reason: 'USER_NOT_FOUND' };
  }
  if (user.role === 'SUPER_ADMIN') {
    return { ok: true, access: { ...FULL_ACCESS, isOwner: true, isSuperAdmin: true } };
  }
  if (!membership) {
    return { ok: false, reason: 'NOT_MEMBER' };
  }
  if (membership.role === 'OWNER') {
    return { ok: true, access: { ...FULL_ACCESS, isOwner: true, isSuperAdmin: false } };
  }

  // D-71 / SEC-TGSA-1: a JSON array stored in permissionScopes is an explicit empty
  // scope map (every module is 'none'), never a fallback to role defaults.
  if (Array.isArray(membership.permissionScopes)) {
    return {
      ok: true,
      access: { isOwner: false, isSuperAdmin: false, ...defaultCrmAccessForLevel('none') },
    };
  }

  const scopes =
    membership.permissionScopes && typeof membership.permissionScopes === 'object'
      ? (membership.permissionScopes as Record<string, unknown>)
      : null;

  let baseLevel: CrmAccess['level'];
  if (scopes && hasOwn(scopes, 'crm')) {
    const rawLevel = scopes.crm;
    baseLevel =
      rawLevel === 'admin' || rawLevel === 'write' || rawLevel === 'read' ? rawLevel : 'none';
  } else {
    baseLevel = membership.role === 'ADMIN' ? 'admin' : 'read';
  }

  const defaults = defaultCrmAccessForLevel(baseLevel);

  // Preserve K2 parity with JobRolePolicyService.crmWithheld: empty-string crm_view
  // falls back to defaults.viewAll, while non-string or unrecognized non-empty values fail closed.
  const viewAll =
    scopes && hasOwn(scopes, 'crm_view')
      ? typeof scopes.crm_view === 'string'
        ? scopes.crm_view
          ? scopes.crm_view === 'all'
          : defaults.viewAll
        : false
      : defaults.viewAll;

  const editScope: CrmAccess['editScope'] =
    scopes && hasOwn(scopes, 'crm_edit')
      ? scopes.crm_edit === 'any' || scopes.crm_edit === 'owned' || scopes.crm_edit === 'none'
        ? scopes.crm_edit
        : 'none'
      : defaults.editScope;

  const reassign =
    scopes && hasOwn(scopes, 'crm_reassign')
      ? scopes.crm_reassign === 'true' || scopes.crm_reassign === 'yes'
      : defaults.reassign;

  const deleteScope: CrmAccess['deleteScope'] =
    scopes && hasOwn(scopes, 'crm_delete')
      ? scopes.crm_delete === 'any' || scopes.crm_delete === 'owned' || scopes.crm_delete === 'none'
        ? scopes.crm_delete
        : 'none'
      : defaults.deleteScope;

  return {
    ok: true,
    access: {
      isOwner: false,
      isSuperAdmin: false,
      level: baseLevel,
      viewAll,
      editScope,
      reassign,
      deleteScope,
    },
  };
}

/**
 * Resolve the effective CRM module-scope level for module-level gating
 * (parity with REST `ModuleScopeGuard` / D-71 / D-114 / D-140).
 *
 * Unlike `resolveCrmAccessFromRecords` (which assumes `ModuleScopeGuard` already
 * ran on REST), this helper enforces:
 * - JSON arrays or non-object non-null `permissionScopes` -> `'none'` (fail closed).
 * - Explicit scope maps bind OWNER, ADMIN, and STAFF alike (D-140): if `crm` is
 *   present, it must be `'admin' | 'write' | 'read'` (else `'none'`); if `crm` is
 *   omitted on a non-null scope map, it is `'none'` (except non-OWNER maps that
 *   contain exclusively `crm_*` sub-permission overrides, which inherit the role
 *   default so `{ crm_view: 'owned' }` continues to narrow view scope without
 *   silently dropping read access).
 */
export function resolveCrmModuleLevel(
  user: { role?: string | null } | null | undefined,
  membership: { role: string; permissionScopes?: unknown } | null | undefined,
): CrmAccess['level'] {
  if (!user) return 'none';
  if (user.role === 'SUPER_ADMIN') return 'admin';
  if (!membership) return 'none';

  const raw = membership.permissionScopes;
  if (raw === null || raw === undefined) {
    return membership.role === 'OWNER' || membership.role === 'ADMIN' ? 'admin' : 'read';
  }
  if (Array.isArray(raw) || typeof raw !== 'object') {
    return 'none';
  }

  const scopes = raw as Record<string, unknown>;
  if (hasOwn(scopes, 'crm')) {
    const v = scopes.crm;
    return v === 'admin' || v === 'write' || v === 'read' ? v : 'none';
  }

  const keys = Object.keys(scopes);
  if (membership.role !== 'OWNER' && keys.length > 0 && keys.every((k) => CRM_SUBPERMISSION_KEYS.has(k))) {
    return membership.role === 'ADMIN' ? 'admin' : 'read';
  }

  return 'none';
}

/**
 * Build the visibility/ownership clause that must be AND'd onto every
 * Contact `where` for non-bypass users. Returns `null` when the caller
 * has full read access (OWNER or SUPER_ADMIN).
 *
 * Fails closed if `userId` is empty/non-string so Prisma can never drop an
 * `undefined` ownerId/share predicate and fail open.
 */
export function visibilityClause(access: CrmAccess, userId: string): CrmVisibilityClause | null {
  if (access.isOwner || access.isSuperAdmin) return null;

  if (typeof userId !== 'string' || userId.trim().length === 0) {
    throw new Error('visibilityClause requires a non-empty userId');
  }

  if (access.viewAll) {
    // Sees TEAM + SHARED rows for everyone, but PRIVATE is always
    // restricted to owner or explicit share.
    return {
      OR: [
        { visibility: { in: ['TEAM', 'SHARED'] } },
        { ownerId: userId },
        { shares: { some: { userId } } },
      ],
    };
  }

  // "My book" only — owner or explicit share, regardless of visibility.
  return {
    OR: [
      { ownerId: userId },
      { shares: { some: { userId } } },
    ],
  };
}
