import { describe, it, expect } from 'vitest';
import {
  defaultCrmAccessForLevel,
  resolveCrmAccessFromRecords,
  visibilityClause,
  type CrmAccess,
} from './crm-access';

describe('crm-access shared rules (P283)', () => {
  describe('resolveCrmAccessFromRecords', () => {
    it('returns USER_NOT_FOUND when user is null or undefined', () => {
      expect(resolveCrmAccessFromRecords(null, null)).toEqual({ ok: false, reason: 'USER_NOT_FOUND' });
      expect(resolveCrmAccessFromRecords(undefined, { role: 'OWNER' })).toEqual({
        ok: false,
        reason: 'USER_NOT_FOUND',
      });
    });

    it('grants full bypass access to SUPER_ADMIN even without a membership row', () => {
      const res = resolveCrmAccessFromRecords({ role: 'SUPER_ADMIN' }, null);
      expect(res).toEqual({
        ok: true,
        access: {
          isOwner: true,
          isSuperAdmin: true,
          viewAll: true,
          editScope: 'any',
          reassign: true,
          deleteScope: 'any',
          level: 'admin',
        },
      });
    });

    it('returns NOT_MEMBER for regular user without membership', () => {
      expect(resolveCrmAccessFromRecords({ role: 'USER' }, null)).toEqual({
        ok: false,
        reason: 'NOT_MEMBER',
      });
    });

    it('grants owner bypass to OWNER membership', () => {
      const res = resolveCrmAccessFromRecords({ role: 'USER' }, { role: 'OWNER', permissionScopes: null });
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.access.isOwner).toBe(true);
        expect(res.access.isSuperAdmin).toBe(false);
        expect(res.access.level).toBe('admin');
        expect(res.access.viewAll).toBe(true);
      }
    });

    it('defaults ADMIN to admin and STAFF to read, applying explicit permissionScopes overrides', () => {
      const admin = resolveCrmAccessFromRecords({ role: 'USER' }, { role: 'ADMIN', permissionScopes: null });
      expect(admin.ok && admin.access.level).toBe('admin');
      expect(admin.ok && admin.access.isOwner).toBe(false);

      const staffDefault = resolveCrmAccessFromRecords({ role: 'USER' }, { role: 'STAFF', permissionScopes: null });
      expect(staffDefault).toEqual({
        ok: true,
        access: { isOwner: false, isSuperAdmin: false, ...defaultCrmAccessForLevel('read') },
      });

      const staffOwned = resolveCrmAccessFromRecords(
        { role: 'USER' },
        {
          role: 'STAFF',
          permissionScopes: {
            crm: 'write',
            crm_view: 'owned',
            crm_edit: 'owned',
            crm_reassign: 'yes',
            crm_delete: 'none',
          },
        },
      );
      expect(staffOwned).toEqual({
        ok: true,
        access: {
          isOwner: false,
          isSuperAdmin: false,
          level: 'write',
          viewAll: false,
          editScope: 'owned',
          reassign: true,
          deleteScope: 'none',
        },
      });
    });

    it('fails closed on unknown crm level or array permissionScopes', () => {
      const unknownLevel = resolveCrmAccessFromRecords(
        { role: 'USER' },
        { role: 'STAFF', permissionScopes: { crm: 'superpower' } },
      );
      expect(unknownLevel.ok && unknownLevel.access.level).toBe('none');
      expect(unknownLevel.ok && unknownLevel.access.viewAll).toBe(false);

      const arrayScopes = resolveCrmAccessFromRecords(
        { role: 'USER' },
        { role: 'STAFF', permissionScopes: ['crm'] },
      );
      expect(arrayScopes.ok && arrayScopes.access.level).toBe('read');
    });
  });

  describe('visibilityClause', () => {
    const viewAllAccess: CrmAccess = {
      isOwner: false,
      isSuperAdmin: false,
      viewAll: true,
      editScope: 'none',
      reassign: false,
      deleteScope: 'none',
      level: 'read',
    };
    const ownedOnlyAccess: CrmAccess = { ...viewAllAccess, viewAll: false };

    it('returns null for OWNER or SUPER_ADMIN bypass', () => {
      expect(visibilityClause({ ...viewAllAccess, isOwner: true }, '')).toBeNull();
      expect(visibilityClause({ ...viewAllAccess, isSuperAdmin: true }, '')).toBeNull();
    });

    it('throws (fails closed) when userId is empty, whitespace, or non-string for non-bypass callers', () => {
      expect(() => visibilityClause(viewAllAccess, '')).toThrow(/non-empty userId/);
      expect(() => visibilityClause(ownedOnlyAccess, '   ')).toThrow(/non-empty userId/);
      expect(() => visibilityClause(viewAllAccess, undefined as unknown as string)).toThrow(/non-empty userId/);
    });

    it('includes TEAM/SHARED + own + explicit share when viewAll is true, excluding other PRIVATE rows', () => {
      expect(visibilityClause(viewAllAccess, 'u-1')).toEqual({
        OR: [
          { visibility: { in: ['TEAM', 'SHARED'] } },
          { ownerId: 'u-1' },
          { shares: { some: { userId: 'u-1' } } },
        ],
      });
    });

    it('restricts to owner or explicit share when viewAll is false', () => {
      expect(visibilityClause(ownedOnlyAccess, 'u-2')).toEqual({
        OR: [{ ownerId: 'u-2' }, { shares: { some: { userId: 'u-2' } } }],
      });
    });
  });
});
