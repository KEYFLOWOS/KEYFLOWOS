/**
 * V1-AR-ACCESS-2 (AR-05): removing a team member obeys the same authority
 * ceiling as the other team mutators (inviteTeamMember, updateMemberRole,
 * updateMemberPermissions). A requester bounded by its own authority (not the
 * OWNER, not a SUPER_ADMIN) may remove only a member whose authority does not
 * exceed its own; otherwise 403 and the membership stays.
 */
import { describe, it, expect, vi } from 'vitest';
import { ForbiddenException } from '@nestjs/common';
import { IdentityService } from './identity.service';
import { ROLE_DEFAULT_SCOPES } from '../../core/authority/module-vocabulary';

const BIZ = 'biz_ar05';

type MembershipWhere = { id?: string; userId_businessId?: { userId: string; businessId: string } };

type Row = { id: string; userId: string; businessId: string; role: string; permissionScopes: unknown; maxApprovalTier: number };

function harness(rows: Row[]) {
  const membershipDelete = vi.fn(async () => ({}));
  const pushDeleteMany = vi.fn(async () => ({ count: 0 }));
  const tx = { membership: { delete: membershipDelete }, pushSubscription: { deleteMany: pushDeleteMany } };
  const prisma = {
    client: {
      membership: {
        findUnique: vi.fn(async ({ where }: { where: MembershipWhere }) => {
          if (where.id) {
            const row = rows.find((r) => r.id === where.id);
            return row ? { ...row, user: { email: `${row.userId}@test.local` } } : null;
          }
          const k = where.userId_businessId;
          if (!k) throw new TypeError('membership.findUnique double: neither id nor userId_businessId given');
          return rows.find((r) => r.userId === k.userId && r.businessId === k.businessId) ?? null;
        }),
        delete: membershipDelete,
      },
      user: { findUnique: vi.fn(async ({ where }: { where: { id: string } }) => ({ id: where.id, role: 'USER' })) },
      teamActivityLog: { create: vi.fn(async () => ({})) },
      $transaction: vi.fn(async (fn: (t: unknown) => Promise<unknown>) => fn(tx)),
    },
  };
  const svc = new IdentityService(prisma as never, {} as never, {} as never);
  vi.spyOn(svc as unknown as { logTeamActivity: (...args: unknown[]) => Promise<void> }, 'logTeamActivity').mockResolvedValue(undefined);
  return { svc, membershipDelete, pushDeleteMany };
}

const owner: Row = { id: 'mem_owner', userId: 'u_owner', businessId: BIZ, role: 'OWNER', permissionScopes: null, maxApprovalTier: 4 };
const admin: Row = { id: 'mem_admin', userId: 'u_admin', businessId: BIZ, role: 'ADMIN', permissionScopes: null, maxApprovalTier: 3 };
const admin2: Row = { id: 'mem_admin2', userId: 'u_admin2', businessId: BIZ, role: 'ADMIN', permissionScopes: null, maxApprovalTier: 3 };
// A STAFF member whose explicit map grants team write on top of the STAFF defaults.
const staffTeamWrite: Row = {
  id: 'mem_staff_tw',
  userId: 'u_staff_tw',
  businessId: BIZ,
  role: 'STAFF',
  permissionScopes: { ...ROLE_DEFAULT_SCOPES.STAFF, team: 'write' },
  maxApprovalTier: 1,
};
const staffPlain: Row = { id: 'mem_staff', userId: 'u_staff', businessId: BIZ, role: 'STAFF', permissionScopes: null, maxApprovalTier: 1 };

describe('AR-05: removeTeamMember honours the bounded requester ceiling', () => {
  it('ARB-04 RED-BEFORE: a STAFF member with team:write cannot remove an ADMIN (403, membership kept)', async () => {
    const { svc, membershipDelete, pushDeleteMany } = harness([owner, admin, staffTeamWrite]);
    await expect(svc.removeTeamMember(BIZ, admin.id, staffTeamWrite.userId)).rejects.toBeInstanceOf(ForbiddenException);
    expect(membershipDelete).not.toHaveBeenCalled();
    expect(pushDeleteMany).not.toHaveBeenCalled();
  });

  it('ARB-04b control: the OWNER removes an ADMIN; an ADMIN removes a peer ADMIN; a STAFF member with team:write removes a plain STAFF member', async () => {
    for (const [target, requester] of [
      [admin, owner],
      [admin2, admin],
      [staffPlain, staffTeamWrite],
    ] as const) {
      const { svc, membershipDelete } = harness([owner, admin, admin2, staffTeamWrite, staffPlain]);
      await expect(svc.removeTeamMember(BIZ, target.id, requester.userId)).resolves.toEqual({ success: true });
      expect(membershipDelete).toHaveBeenCalledWith({ where: { id: target.id } });
    }
  });
});
