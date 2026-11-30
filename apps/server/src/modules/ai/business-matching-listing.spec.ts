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

/** Answers business.findMany the way Postgres would for the scalar keys it is given. */
function applyWhere(where: Record<string, any>) {
  return BUSINESSES.filter((b: Record<string, any>) => {
    if (where.id?.in && !where.id.in.includes(b.id)) return false;
    if (where.id?.notIn && where.id.notIn.includes(b.id)) return false;
    if ('deletedAt' in where && where.deletedAt === null && b.deletedAt !== null) return false;
    if ('publicListing' in where && b.publicListing !== where.publicListing) return false;
    return true;
  });
}

function harness() {
  const businessFindMany = vi.fn(async (args: any) => applyWhere(args.where));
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
  vi.spyOn(svc as any, 'generateExplanations').mockResolvedValue([]);
  return { svc, businessFindMany };
}

function expectListedLive(args: any) {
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
