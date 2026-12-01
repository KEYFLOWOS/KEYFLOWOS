/**
 * V1-AR-ACCESS-2 review round 7 (D-376, D-377): GET community/endorsements/:id
 * answers a deleted or unlisted business exactly as an unknown one (no
 * endorsements, no skills, total 0), unless the caller is a member of that
 * business; a listed business keeps its endorsements.
 */
import { describe, it, expect, vi } from 'vitest';
import { CommunityService } from './community.service';
import { CommunityController } from './community.controller';

const ME = 'biz_me';
const BUSINESSES: Record<string, { id: string; publicListing: boolean; deletedAt: Date | null }> = {
  [ME]: { id: ME, publicListing: false, deletedAt: null },
  biz_listed: { id: 'biz_listed', publicListing: true, deletedAt: null },
  biz_unlisted: { id: 'biz_unlisted', publicListing: false, deletedAt: null },
  biz_deleted: { id: 'biz_deleted', publicListing: true, deletedAt: new Date() },
};

/** A where clause that names its row by id and may carry further scalar conditions. */
type ByIdWhere = { id: string; [key: string]: unknown };

function controllerWith() {
  const lookup = vi.fn(async ({ where }: { where: ByIdWhere }) => {
    const row = BUSINESSES[where.id];
    if (!row) return null;
    return Object.entries(where).every(([k, v]) => k === 'id' || (row as Record<string, unknown>)[k] === v) ? row : null;
  });
  const prisma = {
    client: {
      business: { findFirst: lookup, findUnique: lookup, findMany: vi.fn(async ({ where }: { where?: { members?: unknown } }) => (where?.members ? [{ id: ME }] : [])) },
      endorsement: {
        findMany: vi.fn(async ({ where }: { where: { toBusinessId: string } }) =>
          BUSINESSES[where.toBusinessId]
            ? [{ id: 'e1', skill: 'branding', toBusinessId: where.toBusinessId, fromBusiness: { id: 'biz_x', name: 'Endorser' } }]
            : []),
      },
    },
  };
  const controller = Object.create(CommunityController.prototype) as CommunityController;
  Object.assign(controller as unknown as Record<string, unknown>, {
    prisma,
    community: new CommunityService(prisma as never, {} as never, {} as never, {} as never),
  });
  return controller;
}

describe('D-376 review round 7: endorsements of a business picked by id', () => {
  it('ARB-45 RED-BEFORE: a deleted or unlisted business answers the empty endorsements of an unknown one; a listed business and the caller\'s own keep theirs', async () => {
    const controller = controllerWith();
    const req = { user: { id: 'u_me' } };
    const unknown = await controller.getEndorsements('biz_unknown', req);
    expect(unknown).toEqual({ endorsements: [], topSkills: [], total: 0 });
    expect(await controller.getEndorsements('biz_deleted', req)).toEqual(unknown);
    expect(await controller.getEndorsements('biz_unlisted', req)).toEqual(unknown);
    expect((await controller.getEndorsements('biz_listed', req)).total).toBe(1);
    expect((await controller.getEndorsements(ME, req)).total).toBe(1);
  });
});
