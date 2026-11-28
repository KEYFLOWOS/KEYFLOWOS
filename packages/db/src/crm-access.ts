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

  const scopes =
    membership.permissionScopes &&
    typeof membership.permissionScopes === 'object' &&
    !Array.isArray(membership.permissionScopes)
      ? (membership.permissionScopes as Record<string, unknown>)
      : null;

  const rawLevel =
    typeof scopes?.crm === 'string'
      ? scopes.crm
      : membership.role === 'ADMIN'
        ? 'admin'
        : 'read';
  const baseLevel: CrmAccess['level'] =
    rawLevel === 'admin' || rawLevel === 'write' || rawLevel === 'read' ? rawLevel : 'none';

  const defaults = defaultCrmAccessForLevel(baseLevel);

  const viewOverride = typeof scopes?.crm_view === 'string' ? scopes.crm_view : undefined;
  const editOverride =
    scopes?.crm_edit === 'any' || scopes?.crm_edit === 'owned' || scopes?.crm_edit === 'none'
      ? scopes.crm_edit
      : undefined;
  const reassignOverride = typeof scopes?.crm_reassign === 'string' ? scopes.crm_reassign : undefined;
  const deleteOverride =
    scopes?.crm_delete === 'any' || scopes?.crm_delete === 'owned' || scopes?.crm_delete === 'none'
      ? scopes.crm_delete
      : undefined;

  return {
    ok: true,
    access: {
      isOwner: false,
      isSuperAdmin: false,
      level: baseLevel,
      viewAll: viewOverride !== undefined ? viewOverride === 'all' : defaults.viewAll,
      editScope: editOverride ?? defaults.editScope,
      reassign:
        reassignOverride !== undefined
          ? reassignOverride === 'true' || reassignOverride === 'yes'
          : defaults.reassign,
      deleteScope: deleteOverride ?? defaults.deleteScope,
    },
  };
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
