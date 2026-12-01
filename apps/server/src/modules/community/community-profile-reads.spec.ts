/**
 * V1-AR-ACCESS-2 review round 6 (D-376, D-377): the last community reads of a
 * business picked by id.
 *   - GET .../community/messages/thread/:otherBusinessId names the other
 *     business only when it is listed and not deleted, or a thread between the
 *     two already exists; otherwise it answers as for an unknown id (no
 *     messages, otherBusiness null).
 *   - GET community/activity/business/:id, GET community/reviews/:id and
 *     GET community/partner-programs/profile/:id answer a deleted or unlisted
 *     business exactly as an unknown one (an empty list), unless the caller is
 *     a member of that business.
 *   - POST community/profile-views/:id records a view only for a listed,
 *     non-deleted business, and answers every call the same way (an empty
 *     body), whatever the target.
 */
import { describe, it, expect, vi } from 'vitest';
import { CommunityService } from './community.service';
import { CommunityController } from './community.controller';
import { NetworkActivityService } from './network-activity.service';
import { ReputationService } from './reputation.service';
import { PartnerProgramService } from './partner-program.service';
import { NetworkAnalyticsService } from './network-analytics.service';

const ME = 'biz_me';
const BUSINESSES: Record<string, { id: string; name: string; publicListing: boolean; deletedAt: Date | null }> = {
  [ME]: { id: ME, name: 'Me', publicListing: false, deletedAt: null },
  biz_listed: { id: 'biz_listed', name: 'Listed', publicListing: true, deletedAt: null },
  biz_unlisted: { id: 'biz_unlisted', name: 'Unlisted', publicListing: false, deletedAt: null },
  biz_deleted: { id: 'biz_deleted', name: 'Deleted', publicListing: true, deletedAt: new Date() },
  biz_thread: { id: 'biz_thread', name: 'Thread', publicListing: false, deletedAt: null },
};

/** A where clause that names its row by id and may carry further scalar conditions. */
type ByIdWhere = { id: string; [key: string]: unknown };

function lookup() {
  return vi.fn(async ({ where }: { where: ByIdWhere }) => {
    const row = BUSINESSES[where.id];
    if (!row) return null;
    return Object.entries(where).every(([k, v]) => k === 'id' || (row as Record<string, unknown>)[k] === v) ? row : null;
  });
}

/** Every per-business list answers rows for any id, as the unfiltered queries do. */
function prismaWith() {
  const profileViewCreate = vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: 'view_1', ...data }));
  return {
    profileViewCreate,
    prisma: {
      client: {
        business: {
          findFirst: lookup(),
          findUnique: lookup(),
          findMany: vi.fn(async ({ where }: { where?: { members?: unknown } }) => (where?.members ? [{ id: ME }] : [])),
        },
        businessMessage: {
          findMany: vi.fn(async ({ where }: { where: { threadId?: unknown } }) =>
            String(where.threadId).includes('biz_thread') ? [{ id: 'm1', content: 'hi', fromBusiness: { name: 'Thread' } }] : []),
          updateMany: vi.fn(async () => ({ count: 0 })),
          count: vi.fn(async () => 0),
        },
        networkActivity: { findMany: vi.fn(async ({ where }: { where: { actorBusinessId?: unknown } }) => [{ id: 'act_1', actorBusinessId: where.actorBusinessId, actor: { name: 'x' } }]) },
        communityReview: { findMany: vi.fn(async ({ where }: { where: { revieweeBusinessId?: unknown } }) => [{ id: 'rev_1', revieweeBusinessId: where.revieweeBusinessId, reviewer: { name: 'r' } }]) },
        partnerProgram: { findMany: vi.fn(async () => [{ id: 'pp_1', initiator: { name: 'i' }, partner: { name: 'p' } }]) },
        profileView: { findFirst: vi.fn(async () => null), create: profileViewCreate },
      },
    },
  };
}

function controllerWith() {
  const { prisma, profileViewCreate } = prismaWith();
  const controller = Object.create(CommunityController.prototype) as CommunityController;
  Object.assign(controller as unknown as Record<string, unknown>, {
    prisma,
    activity: new NetworkActivityService(prisma as never),
    reputation: new ReputationService(prisma as never, {} as never),
    partners: new PartnerProgramService(prisma as never, {} as never, {} as never, {} as never),
    analytics: new NetworkAnalyticsService(prisma as never),
  });
  return { controller, profileViewCreate };
}

const REQ = { user: { id: 'u_me' } };

describe('D-376 review round 6: thread and per-business reads', () => {
  it('ARB-42 RED-BEFORE: a thread read names the other business only when it is listed and live or a thread exists; unknown, deleted and unlisted answer alike', async () => {
    const { prisma } = prismaWith();
    const svc = new CommunityService(prisma as never, {} as never, {} as never, {} as never);
    const unknown = await svc.getThread(ME, 'biz_unknown');
    expect(unknown).toEqual({ messages: [], otherBusiness: null });
    expect(await svc.getThread(ME, 'biz_deleted')).toEqual(unknown);
    expect(await svc.getThread(ME, 'biz_unlisted')).toEqual(unknown);
    expect((await svc.getThread(ME, 'biz_listed')).otherBusiness).toMatchObject({ id: 'biz_listed' });
    expect((await svc.getThread(ME, 'biz_thread')).otherBusiness).toMatchObject({ id: 'biz_thread' });
  });

  it('ARB-43 RED-BEFORE: activity, reviews and partner programs of a deleted or unlisted business answer the empty list of an unknown one; a listed business, or the caller\'s own, keeps its rows', async () => {
    const { controller } = controllerWith();
    const reads: Array<[string, (id: string) => Promise<unknown[]>]> = [
      ['activity', (id) => controller.listActivityForBusiness(id, REQ)],
      ['reviews', (id) => controller.getReviewsForBusiness(id, undefined, REQ)],
      ['partner programs', (id) => controller.listPublicPartnerProgramsForProfile(id, REQ)],
    ];
    for (const [label, read] of reads) {
      for (const id of ['biz_unknown', 'biz_deleted', 'biz_unlisted']) {
        expect(await read(id), `${label} ${id}`).toEqual([]);
      }
      expect((await read('biz_listed')).length, `${label} listed`).toBe(1);
      expect((await read(ME)).length, `${label} own business`).toBe(1);
    }
  });

  it('ARB-44 RED-BEFORE: a profile view is recorded only for a listed, live business, and every call answers the same empty body', async () => {
    const answers: unknown[] = [];
    for (const id of ['biz_unknown', 'biz_deleted', 'biz_unlisted', 'biz_listed']) {
      const { controller, profileViewCreate } = controllerWith();
      answers.push(await controller.recordProfileView(id, {}, REQ));
      expect(profileViewCreate.mock.calls.length, id).toBe(id === 'biz_listed' ? 1 : 0);
    }
    for (const a of answers) expect(a).toBeNull();
  });
});
