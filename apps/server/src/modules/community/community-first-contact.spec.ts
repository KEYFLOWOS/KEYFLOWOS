/**
 * V1-AR-ACCESS-2 review round 5 (owner ruling D-377): community first contact
 * (messages, quote requests, referrals, collaborations, collaboration
 * requests) needs a target that is listed and not deleted, or one that has
 * already contacted the caller. Otherwise the answer is the not-found of an
 * unknown id, given before anything is written, the same for an unknown, a
 * deleted and an unlisted business.
 *
 * The public reputation read (GET community/reputation/:businessId) answers an
 * unknown, deleted or unlisted business with the same empty snapshot, as the
 * trust signals do.
 */
import { describe, it, expect, vi } from 'vitest';
import { CommunityService } from './community.service';
import { CommunityController } from './community.controller';
import { ReputationService } from './reputation.service';

const ME = 'biz_me';
const BUSINESSES: Record<string, { id: string; publicListing: boolean; deletedAt: Date | null; name: string }> = {
  [ME]: { id: ME, publicListing: false, deletedAt: null, name: 'Me' },
  biz_listed: { id: 'biz_listed', publicListing: true, deletedAt: null, name: 'Listed' },
  biz_unlisted: { id: 'biz_unlisted', publicListing: false, deletedAt: null, name: 'Unlisted' },
  biz_deleted: { id: 'biz_deleted', publicListing: true, deletedAt: new Date(), name: 'Deleted' },
  biz_contacted_me: { id: 'biz_contacted_me', publicListing: false, deletedAt: null, name: 'Contacted me' },
};

/** Inbound contact: only biz_contacted_me has sent the caller something (a quote request). */
type ContactWhere = { fromBusinessId?: string; toBusinessId?: string };
type ByIdWhere = { id: string; [key: string]: unknown };

const inbound = (where: ContactWhere) => (where.fromBusinessId === 'biz_contacted_me' && where.toBusinessId === ME ? 1 : 0);

function harness() {
  const created: string[] = [];
  const create = (model: string) =>
    vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
      created.push(model);
      return { id: `${model}_1`, ...data, type: data.type ?? 'COLLABORATION', fromBusiness: { name: 'Me' }, toBusiness: { name: 'x' } };
    });
  const lookup = vi.fn(async ({ where }: { where: ByIdWhere }) => {
    const row = BUSINESSES[where.id];
    if (!row) return null;
    return Object.entries(where).every(([k, v]) => k === 'id' || (row as Record<string, unknown>)[k] === v) ? row : null;
  });
  const prisma = {
    client: {
      business: { findFirst: lookup, findUnique: lookup },
      businessMessage: { create: create('message'), count: vi.fn(async () => 0), findFirst: vi.fn(async () => null) },
      communityQuoteRequest: {
        create: create('quote'),
        count: vi.fn(async ({ where }: { where: ContactWhere }) => inbound(where)),
        findFirst: vi.fn(async ({ where }: { where: ContactWhere }) => (inbound(where) ? { id: 'q_in' } : null)),
      },
      communityReferral: { create: create('referral'), count: vi.fn(async () => 0), findFirst: vi.fn(async () => null) },
      communityCollaboration: { create: create('collaboration'), count: vi.fn(async () => 0), findFirst: vi.fn(async () => null) },
      collaborationRequest: {
        create: create('collabRequest'),
        count: vi.fn(async () => 0),
        findFirst: vi.fn(async () => null),
      },
      communityNotification: { create: vi.fn(async () => ({})) },
    },
  };
  const svc = new CommunityService(
    prisma as never,
    { create: vi.fn(async () => ({})) } as never,
    {} as never,
    { recordSuggestionEvent: vi.fn(async () => null) } as never,
  );
  return { svc, created };
}

const ACTIONS: Array<[string, (svc: CommunityService, to: string) => Promise<unknown>]> = [
  ['message', (svc, to) => svc.sendMessage(ME, { toBusinessId: to, content: 'hello' })],
  ['quote request', (svc, to) => svc.createQuoteRequest(ME, { toBusinessId: to, title: 't', description: 'd' })],
  ['referral', (svc, to) => svc.createReferral(ME, { toBusinessId: to, referredToName: 'n', opportunity: 'o' })],
  ['collaboration', (svc, to) => svc.createCollaboration(ME, { toBusinessId: to, title: 't', scope: 's' })],
  ['collaboration request', (svc, to) => svc.createCollabRequest(ME, to, { title: 't' })],
];

async function answer(p: Promise<unknown>): Promise<{ ok: boolean; status?: number; message?: string }> {
  try {
    const value = (await p) as Record<string, unknown> | null;
    return { ok: !!value && !('error' in value) };
  } catch (err) {
    const e = err as { getStatus?: () => number; message?: string };
    return { ok: false, status: e.getStatus?.(), message: e.message };
  }
}

describe('D-377 review round 5: community first contact', () => {
  it('ARB-39 RED-BEFORE: an unknown, a deleted and an unlisted business never contacted before get one identical not-found, and nothing is written', async () => {
    for (const [label, act] of ACTIONS) {
      const answers = [];
      for (const target of ['biz_unknown', 'biz_deleted', 'biz_unlisted']) {
        const { svc, created } = harness();
        const a = await answer(act(svc, target));
        expect(a.status, `${label} ${target}`).toBe(404);
        expect(created, `${label} ${target}: nothing written`).toEqual([]);
        answers.push(a);
      }
      expect(answers[1], `${label}: deleted as unknown`).toEqual(answers[0]);
      expect(answers[2], `${label}: unlisted as unknown`).toEqual(answers[0]);
    }
  });

  it('ARB-39b control: a listed business, and an unlisted one that already contacted the caller, can be contacted', async () => {
    for (const [label, act] of ACTIONS) {
      for (const target of ['biz_listed', 'biz_contacted_me']) {
        const { svc, created } = harness();
        expect((await answer(act(svc, target))).ok, `${label} ${target}`).toBe(true);
        expect(created.length, `${label} ${target}`).toBe(1);
      }
    }
  });
});

describe('D-377 review round 5: the public reputation read', () => {
  it('ARB-40 RED-BEFORE: an unknown, a deleted and an unlisted business answer the same empty snapshot; a listed one answers its own', async () => {
    const stored = {
      businessId: '', averageRating: 4.5, totalReviews: 7, totalCompleted: 9, completedQuotes: 3, completedCollabs: 2,
      completedReferrals: 1, onTimeRate: 0.9, responseTimeHours: 5, repeatClientRate: 0.3, referralsSent: 1,
      referralsConverted: 1, referralsReceived: 1, referralsAccepted: 1, reputationScore: 77, isVerified: false,
      verifiedAt: null, lastCalculatedAt: new Date(),
    };
    const lookup = vi.fn(async ({ where }: { where: ByIdWhere }) => {
      const row = BUSINESSES[where.id];
      if (!row) return null;
      return Object.entries(where).every(([k, v]) => k === 'id' || (row as Record<string, unknown>)[k] === v) ? row : null;
    });
    const prisma = {
      client: {
        business: { findFirst: lookup, findUnique: lookup },
        businessReputation: {
          findUnique: vi.fn(async ({ where }: { where: { businessId: string } }) => (BUSINESSES[where.businessId] ? { ...stored, businessId: where.businessId } : null)),
        },
      },
    };
    const reputation = new ReputationService(prisma as never, {} as never);
    const controller = Object.create(CommunityController.prototype) as CommunityController;
    Object.assign(controller as unknown as Record<string, unknown>, { reputation, prisma });

    const read = async (id: string) => {
      try {
        return { value: await controller.getReputation(id) };
      } catch (err) {
        return { error: (err as Error).message };
      }
    };
    const unknown = await read('biz_unknown');
    expect(unknown).toHaveProperty('value');
    expect(await read('biz_deleted')).toEqual(unknown);
    expect(await read('biz_unlisted')).toEqual(unknown);
    expect((unknown as { value: { totalReviews: number } }).value.totalReviews).toBe(0);
    const listed = (await read('biz_listed')) as { value: { totalReviews: number } };
    expect(listed.value.totalReviews).toBe(7);
  });
});
