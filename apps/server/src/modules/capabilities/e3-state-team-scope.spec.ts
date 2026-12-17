/**
 * ATLAS-E3 (LC-D57d E3; packet Claude-RSCH-20261217-E3-r3 G6 / AC10, EC5 at the REST edge).
 *
 * GET reusable-capabilities/state needs only operations:read, which STAFF holds by default. Staff
 * credential records and commission defaults are team data: a member without team:read gets the
 * state without them; OWNER and ADMIN still see them. POST commissions/calculate answers 400 for
 * input the engine refuses (non-integer amounts, out-of-range rates) instead of truncating.
 */
import { describe, it, expect, vi } from 'vitest';
import { BadRequestException } from '@nestjs/common';
import { ReusableCapabilitiesController } from './reusable-capabilities.controller';
import { NonPhiBoundaryService } from '../../core/capabilities/non-phi-boundary.service';

function controller(roles: Record<string, string>) {
  const prisma = {
    client: {
      business: {
        findUnique: vi.fn(async () => ({
          archetype: null,
          complianceData: {
            complianceMode: 'STANDARD',
            capabilityState: {
              staffCredentials: [
                { staffId: 'staff_a', credentialCode: 'lic', expiresAt: '2027-01-01', verified: true },
              ],
              commissionDefaults: { deductionMinor: 100, flatRateBps: 5000 },
            },
          },
        })),
      },
      membership: {
        findUnique: vi.fn(async (args: { where: { userId_businessId: { userId: string } } }) => {
          const role = roles[args.where.userId_businessId.userId];
          return role ? { role, permissionScopes: null } : null;
        }),
      },
    },
  };
  return new ReusableCapabilitiesController(prisma as never, new NonPhiBoundaryService());
}

describe('ATLAS-E3 G6: GET state hides staff credentials and commission defaults from members without team:read', () => {
  const roles = { owner_1: 'OWNER', admin_1: 'ADMIN', staff_1: 'STAFF' };

  it('OWNER and ADMIN see the credential records and commission defaults', async () => {
    for (const id of ['owner_1', 'admin_1']) {
      const res = await controller(roles).getWorkspaceState('biz_1', { user: { id, role: 'USER' } });
      expect(res.state.staffCredentials, id).toHaveLength(1);
      expect(res.state.commissionDefaults, id).toBeDefined();
    }
  });

  it('STAFF (and a caller with no membership) get the state without them; the rest of the state is intact', async () => {
    for (const id of ['staff_1', 'stranger']) {
      const res = await controller(roles).getWorkspaceState('biz_1', { user: { id, role: 'USER' } });
      expect(res.state, id).not.toHaveProperty('staffCredentials');
      expect(res.state, id).not.toHaveProperty('commissionDefaults');
      expect(res.state, id).toHaveProperty('inventoryLots');
      expect(JSON.stringify(res), id).not.toContain('staff_a');
    }
  });
});

describe('ATLAS-E3 EC5: commissions/calculate refuses inexact input with 400', () => {
  it('fractional cents and out-of-range basis points are 400, a valid split still answers', () => {
    const ctrl = controller({});
    expect(() => ctrl.calculateCommission({ grossAmountMinor: 100.5, flatRateBps: 4500 })).toThrow(BadRequestException);
    expect(() => ctrl.calculateCommission({ grossAmountMinor: 10_000, flatRateBps: 15_000 })).toThrow(BadRequestException);
    expect(() =>
      ctrl.calculateCommission({ grossAmountMinor: 10_000, tiers: [{ fromMinor: 0, rateBps: -5_000 }] }),
    ).toThrow(BadRequestException);
    expect(ctrl.calculateCommission({ grossAmountMinor: 10_000, flatRateBps: 4_000 }).providerPayoutMinor).toBe(4_000);
  });
});
