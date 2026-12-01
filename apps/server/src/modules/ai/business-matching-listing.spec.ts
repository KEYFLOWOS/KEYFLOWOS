/**
 * V1-AR-ACCESS-2 review round 3 (D-376): community recommendations
 * (GET businesses/:businessId/community/recommendations, BusinessMatchingService.
 * getRecommendations) show another business only when it opted in to the
 * public listing and is not deleted, with its live products (active, not
 * deleted) and live services (not deleted). This holds for freshly computed
 * candidates and for stored recommendations: a stored match whose business has
 * since left the listing or been deleted is not returned.
 */
import { describe, it, expect, vi } from 'vitest';
import { BusinessMatchingService } from './business-matching.service';

const SOURCE = 'biz_source';

function profile(id: string, publicListing: boolean, deletedAt: Date | null = null) {
  return {
    id, name: id, slug: id, logoUrl: null, headline: null, bio: 'bio', industry: 'design', skills: ['branding', 'web'],
    businessStage: 'GROWTH', city: 'Port of Spain', country: 'TT', tagline: null, acceptingWork: true,
    currentCapacity: 'OPEN', leadTime: null, preferredProjectTypes: [], budgetFit: null, positioningStatement: null,
    profileCompleteness: 80, products: [], services: [], _count: { communityPosts: 0, cohortMembers: 0, networkConnectionsTo: 0 },
    publicListing, deletedAt,
  };
}

const BUSINESSES = [profile('biz_listed', true), profile('biz_unlisted', false), profile('biz_deleted', true, new Date())];

type BusinessWhere = { id?: { in?: string[]; notIn?: string[] }; deletedAt?: unknown; publicListing?: boolean };
type CatalogueSelect = { products: { where: unknown }; services: { where: unknown } };
type BusinessFindManyArgs = { where: BusinessWhere; select: CatalogueSelect };
/** A where clause that names its row by id and may carry further scalar conditions. */
type ByIdWhere = { id: string; [key: string]: unknown };

/** Answers business.findMany the way Postgres would for the scalar keys it is given. */
function applyWhere(where: BusinessWhere) {
  return BUSINESSES.filter((b) => {
    if (where.id?.in && !where.id.in.includes(b.id)) return false;
    if (where.id?.notIn && where.id.notIn.includes(b.id)) return false;
    if ('deletedAt' in where && where.deletedAt === null && b.deletedAt !== null) return false;
    if ('publicListing' in where && b.publicListing !== where.publicListing) return false;
    return true;
  });
}

function harness() {
  const businessFindMany = vi.fn(async (args: BusinessFindManyArgs) => applyWhere(args.where));
  const prisma = {
    client: {
      businessMatch: {
        findMany: vi.fn(async () =>
          BUSINESSES.map((b, i) => ({ targetBusinessId: b.id, score: 90 - i, reasons: ['r'], explanation: 'e', matchType: 'general' }))),
      },
      business: {
        findMany: businessFindMany,
        findUnique: vi.fn(async () => ({ ...profile(SOURCE, true), skills: ['branding'] })),
      },
      matchFeedback: { findMany: vi.fn(async () => []) },
      $transaction: vi.fn(async () => undefined),
    },
  };
  const svc = new BusinessMatchingService(prisma as never, {} as never);
  vi.spyOn(svc as unknown as { generateExplanations: (...args: unknown[]) => Promise<string[]> }, 'generateExplanations').mockResolvedValue([]);
  return { svc, businessFindMany };
}

function expectListedLive(args: BusinessFindManyArgs) {
  expect(args.where).toMatchObject({ publicListing: true, deletedAt: null });
  expect(args.select.products.where).toMatchObject({ isActive: true, deletedAt: null });
  expect(args.select.services.where).toMatchObject({ deletedAt: null });
}

describe('D-376 review round 3: recommendations show opted-in, live businesses only', () => {
  it('ARB-32 RED-BEFORE: stored recommendations drop a business that is unlisted or deleted, and read live products and services', async () => {
    const { svc, businessFindMany } = harness();
    const result = await svc.getRecommendations(SOURCE);
    expect(result.map((r) => r.businessId)).toEqual(['biz_listed']);
    expectListedLive(businessFindMany.mock.calls[0][0]);
  });

  it('ARB-33 RED-BEFORE: freshly computed candidates are listed, live businesses with live products and services', async () => {
    const { svc, businessFindMany } = harness();
    const result = await svc.getRecommendations(SOURCE, true);
    expect(result.map((r) => r.businessId)).toEqual(['biz_listed']);
    expectListedLive(businessFindMany.mock.calls[0][0]);
  });
});

/**
 * V1-AR-ACCESS-2 review round 4 (D-376 sweep): need matching
 * (POST .../community/need-matches, and the post-match notifications built on
 * it) and the intro draft (POST .../community/intro-draft).
 */
describe('D-376 review round 4: need matching and intro drafts', () => {
  it('ARB-34 RED-BEFORE: need matches (and the post matches built on them) are listed, live businesses with live products and services', async () => {
    const { svc, businessFindMany } = harness();
    const need = await svc.matchProvidersForNeed(SOURCE, { description: 'branding website design work' });
    expect(need.map((r) => r.businessId)).toEqual(['biz_listed']);
    expectListedLive(businessFindMany.mock.calls[0][0]);
    const post = await svc.matchProvidersForPost({ fromBusinessId: SOURCE, postId: 'post_1', content: 'branding website design work' });
    expect(post.map((r) => r.businessId)).toEqual(['biz_listed']);
  });

  function introHarness(priorMessages: number) {
    const rows: Record<string, Record<string, unknown>> = {
      [SOURCE]: { ...profile(SOURCE, true) },
      biz_listed: profile('biz_listed', true),
      biz_unlisted: profile('biz_unlisted', false),
      biz_deleted: profile('biz_deleted', true, new Date()),
    };
    const callAi = vi.fn(async () => ({ content: '{"draft":"Hello there","tone":"warm"}' }));
    const prisma = {
      client: {
        business: {
          findUnique: vi.fn(async ({ where }: { where: ByIdWhere }) => rows[where.id] ?? null),
          findFirst: vi.fn(async ({ where }: { where: ByIdWhere }) => {
            const row = rows[where.id];
            if (!row) return null;
            return Object.entries(where).every(([k, v]) => k === 'id' || row[k] === v) ? row : null;
          }),
        },
        businessMessage: { count: vi.fn(async () => priorMessages) },
      },
    };
    const svc = new BusinessMatchingService(prisma as never, { callAi } as never);
    vi.spyOn(svc, 'recordSuggestionEvent').mockResolvedValue(null);
    return { svc, callAi };
  }

  it('ARB-35 RED-BEFORE: an intro draft to an unlisted business with no prior messages, or to a deleted business, answers the 404 of an unknown one and calls no model', async () => {
    for (const target of ['biz_unlisted', 'biz_deleted', 'biz_unknown']) {
      const { svc, callAi } = introHarness(0);
      let status: number | undefined;
      try {
        await svc.draftIntroMessage(SOURCE, target);
      } catch (err) {
        status = (err as { getStatus?: () => number }).getStatus?.();
      }
      expect(status, target).toBe(404);
      expect(callAi, target).not.toHaveBeenCalled();
    }
    // A deleted business stays closed even with prior messages.
    const { svc } = introHarness(3);
    await expect(svc.draftIntroMessage(SOURCE, 'biz_deleted')).rejects.toMatchObject({ status: 404 });
  });

  it('ARB-35b control: a listed business, or an unlisted one the caller has already exchanged messages with, gets a draft', async () => {
    expect((await introHarness(0).svc.draftIntroMessage(SOURCE, 'biz_listed')).draft).toBe('Hello there');
    expect((await introHarness(2).svc.draftIntroMessage(SOURCE, 'biz_unlisted')).draft).toBe('Hello there');
  });
});

describe('D-377 review round 5: the intro-draft exception counts only contact from the target', () => {
  function oneWayHarness(outbound: number, inboundCount: number) {
    const rows: Record<string, Record<string, unknown>> = {
      [SOURCE]: { ...profile(SOURCE, true) },
      biz_unlisted: profile('biz_unlisted', false),
    };
    const callAi = vi.fn(async () => ({ content: '{"draft":"Hello there","tone":"warm"}' }));
    const count = vi.fn(async ({ where }: { where: { OR?: unknown; fromBusinessId?: string; toBusinessId?: string } }) => {
      if (where.OR) return outbound + inboundCount;
      if (where.fromBusinessId === 'biz_unlisted' && where.toBusinessId === SOURCE) return inboundCount;
      if (where.fromBusinessId === SOURCE && where.toBusinessId === 'biz_unlisted') return outbound;
      return 0;
    });
    const prisma = {
      client: {
        business: {
          findUnique: vi.fn(async ({ where }: { where: ByIdWhere }) => rows[where.id] ?? null),
          findFirst: vi.fn(async ({ where }: { where: ByIdWhere }) => {
            const row = rows[where.id];
            if (!row) return null;
            return Object.entries(where).every(([k, v]) => k === 'id' || row[k] === v) ? row : null;
          }),
        },
        businessMessage: { count },
      },
    };
    const svc = new BusinessMatchingService(prisma as never, { callAi } as never);
    const recorded = vi.spyOn(svc, 'recordSuggestionEvent').mockResolvedValue(null);
    return { svc, callAi, recorded };
  }

  it('ARB-41 RED-BEFORE: the caller\'s own messages to an unlisted business do not open a draft; the refusal records no suggestion event and calls no model', async () => {
    const { svc, callAi, recorded } = oneWayHarness(3, 0);
    await expect(svc.draftIntroMessage(SOURCE, 'biz_unlisted')).rejects.toMatchObject({ status: 404 });
    expect(callAi).not.toHaveBeenCalled();
    expect(recorded).not.toHaveBeenCalled();
  });

  it('ARB-41b control: a message from the unlisted business to the caller opens a draft, and the draft is recorded', async () => {
    const { svc, recorded } = oneWayHarness(0, 1);
    expect((await svc.draftIntroMessage(SOURCE, 'biz_unlisted')).draft).toBe('Hello there');
    expect(recorded).toHaveBeenCalledTimes(1);
  });
});
