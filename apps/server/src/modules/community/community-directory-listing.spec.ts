/**
 * V1-AR-ACCESS-2 review round 2 (D-376, AR-09 siblings): every community
 * listing a non-member can reach shows a business only when it opted in to the
 * public listing (Business.publicListing) and is not deleted, and shows only
 * products and services that are not deleted (products also active).
 *   - GET /community/directory (searchDirectory), including its service-type
 *     and price filters;
 *   - listDirectory;
 *   - GET /community/trust-signals/:businessId (getTrustSignals): an unlisted
 *     or deleted business answers the same empty signals as an unknown id.
 */
import { describe, it, expect, vi } from 'vitest';
import { CommunityService } from './community.service';

type CatalogueSelect = { products: { where: unknown }; services: { where: unknown } };
type RelationBranch = Record<string, { some?: unknown } | undefined>;
type DirectoryArgs = { where: { AND?: Array<{ OR?: RelationBranch[] }> }; select: CatalogueSelect };

function harness(businessRows: Array<Record<string, unknown>> = []) {
  const findMany = vi.fn(async (_args: unknown) => [] as unknown[]);
  const count = vi.fn(async (_args: unknown) => 0);
  const lookup = vi.fn(async (args: { where: Record<string, unknown> }) =>
    businessRows.find((b) => Object.entries(args.where).every(([k, v]) => b[k] === v)) ?? null);
  const prisma = {
    client: {
      business: { findMany, count, findFirst: lookup, findUnique: lookup },
      endorsement: { findMany: vi.fn(async () => []), count: vi.fn(async () => 0), groupBy: vi.fn(async () => []) },
      businessReputation: { findUnique: vi.fn(async () => null) },
    },
  };
  const reputation = {
    getOrCompute: vi.fn(async () => ({
      isVerified: false, verifiedAt: null, averageRating: 0, totalReviews: 0, totalCompleted: 0, reputationScore: 0,
      completedQuotes: 0, completedCollabs: 0, completedReferrals: 0, onTimeRate: 0, responseTimeHours: null,
      repeatClientRate: 0, referralsSent: 0, referralsConverted: 0, referralsReceived: 0, referralsAccepted: 0,
    })),
  };
  const svc = new CommunityService(prisma as never, {} as never, reputation as never, {} as never);
  vi.spyOn(svc, 'getEndorsements').mockResolvedValue({ total: 2, topSkills: [] } as never);
  return { svc, findMany, count, lookup };
}

function expectListedOnly(where: unknown) {
  expect(where).toMatchObject({ publicListing: true, deletedAt: null });
}

function expectLiveCatalogue(select: CatalogueSelect) {
  expect(select.products.where).toMatchObject({ isActive: true, deletedAt: null });
  expect(select.services.where).toMatchObject({ deletedAt: null });
}

describe('D-376 review round 2: community listings show opted-in, live businesses only', () => {
  it('ARB-28 RED-BEFORE: searchDirectory lists only listed, live businesses with live products and services, in the list and in its count', async () => {
    const { svc, findMany, count } = harness();
    await svc.searchDirectory({ search: 'x', serviceType: 'design', priceMin: 1, priceMax: 100 } as never);
    const args = findMany.mock.calls[0][0] as DirectoryArgs;
    expectListedOnly(args.where);
    expectLiveCatalogue(args.select);
    expectListedOnly((count.mock.calls[0][0] as { where: unknown }).where);
    // The service-type and price filters match live catalogue rows only.
    const relationFilters: Array<[string, unknown]> = [];
    for (const clause of args.where.AND ?? []) {
      for (const branch of clause.OR ?? []) {
        for (const rel of ['products', 'services']) {
          const some = branch[rel]?.some;
          if (some) relationFilters.push([rel, some]);
        }
      }
    }
    expect(relationFilters.map(([rel]) => rel).sort()).toEqual(['products', 'products', 'services', 'services']);
    for (const [rel, some] of relationFilters) {
      expect(some, rel).toMatchObject(rel === 'products' ? { isActive: true, deletedAt: null } : { deletedAt: null });
    }
  });

  it('ARB-29 RED-BEFORE: listDirectory lists only listed, live businesses with live products and services', async () => {
    const { svc, findMany, count } = harness();
    await svc.listDirectory({});
    const args = findMany.mock.calls[0][0] as DirectoryArgs;
    expectListedOnly(args.where);
    if (args.select?.products) expectLiveCatalogue(args.select);
    expectListedOnly((count.mock.calls[0][0] as { where: unknown }).where);
  });

  it('ARB-30 RED-BEFORE: trust signals of an unlisted or deleted business are the empty answer of an unknown id', async () => {
    const counts = { communityPosts: 4, cohortMembers: 1, networkConnectionsTo: 9, endorsementsReceived: 2, products: 3, services: 1 };
    const rows = [
      { id: 'biz_unlisted', publicListing: false, deletedAt: null, profileCompleteness: 90, acceptingWork: true, _count: counts },
      { id: 'biz_deleted', publicListing: true, deletedAt: new Date(), profileCompleteness: 90, acceptingWork: true, _count: counts },
    ];
    const { svc } = harness(rows);
    const unknown = await svc.getTrustSignals('biz_unknown');
    for (const id of ['biz_unlisted', 'biz_deleted']) {
      expect(await svc.getTrustSignals(id), id).toEqual(unknown);
    }
  });
});
