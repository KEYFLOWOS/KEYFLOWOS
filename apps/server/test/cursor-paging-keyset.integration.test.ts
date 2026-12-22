/**
 * FU-L-006 (CURSOR-PAGING-KEYSET, RND-F-PIPELINE packet 10):
 *
 * Real PostgreSQL 16 proof that deleting the last row returned by page 1
 * between page fetches does NOT silently truncate authority resolution or
 * authority inventory scans.
 *
 * With Prisma's `cursor: { id: lastId }, skip: 1`, if the cursor row is deleted
 * before page 2 runs, Prisma returns `[]` and every subsequent row is dropped.
 * With keyset paging (`where: { ..., id: { gt: afterId } }`, `pageAllById`),
 * every remaining row after the deleted boundary is returned cleanly.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { PrismaClient } from '@keyflow/db';
import { EffectiveAuthorityResolver } from '../src/core/authority/effective-authority.resolver';
import type { PrismaService } from '../src/core/prisma/prisma.service';

describe('FU-L-006 (CURSOR-PAGING-KEYSET): keyset pagination survives deleted cursor row on real Postgres', () => {
  const prisma = new PrismaClient();
  const P = 'v06k_';
  const suffix = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const ownerId = `${P}own_${suffix}`;
  const staffId = `${P}stf_${suffix}`;
  const businessId = `${P}biz_${suffix}`;
  let ownerMembershipId = '';

  beforeAll(async () => {
    await prisma.$connect();
    await prisma.user.createMany({
      data: [
        { id: ownerId, email: `${P}own_${suffix}@example.test`, name: 'Owner' },
        { id: staffId, email: `${P}stf_${suffix}@example.test`, name: 'Staff' },
      ],
    });
    await prisma.business.create({
      data: {
        id: businessId,
        name: 'FU-L-006 Keyset Business',
        slug: `${P}biz-${suffix}`,
        ownerId,
      },
    });
    const ownerMem = await prisma.membership.create({
      data: { userId: ownerId, businessId, role: 'OWNER', maxApprovalTier: 4 },
    });
    ownerMembershipId = ownerMem.id;
    await prisma.membership.create({
      data: { userId: staffId, businessId, role: 'STAFF' },
    });
  });

  afterAll(async () => {
    await prisma.authorityGrant.deleteMany({ where: { businessId } }).catch(() => {});
    await prisma.membership.deleteMany({ where: { businessId } }).catch(() => {});
    await prisma.$executeRaw`DELETE FROM businesses WHERE id = ${businessId}`.catch(() => {});
    await prisma.user.deleteMany({ where: { id: { in: [ownerId, staffId] } } }).catch(() => {});
    await prisma.$disconnect();
  });

  it('EffectiveAuthorityResolver returns all remaining grants when the page-1 boundary grant is deleted before page 2', async () => {
    // Seed 5 deterministically ordered grants (pageSize = 2 -> page 1 = [g1, g2], page 2 = [g3, g4], page 3 = [g5]).
    const grantIds = [1, 2, 3, 4, 5].map((i) => `ag_${suffix}_0${i}`);
    await prisma.authorityGrant.createMany({
      data: grantIds.map((id, idx) => ({
        id,
        businessId,
        granteeType: 'USER',
        granteeId: staffId,
        grantorId: ownerMembershipId,
        scope: `scope_keyset_${idx + 1}`,
        validFrom: new Date(Date.now() - 60_000),
      })),
    });

    // Intercept authorityGrant.findMany to delete the boundary row (g2) immediately after page 1 returns.
    let pageCalls = 0;
    const wrappedClient = new Proxy(prisma, {
      get(target, prop, receiver) {
        if (prop === 'authorityGrant') {
          return new Proxy(target.authorityGrant, {
            get(agTarget, agProp, agReceiver) {
              if (agProp === 'findMany') {
                return async (args: Parameters<typeof target.authorityGrant.findMany>[0]) => {
                  const rows = await agTarget.findMany(args);
                  pageCalls += 1;
                  if (pageCalls === 1 && rows.length === 2) {
                    // Delete the cursor boundary row between page 1 and page 2
                    await target.authorityGrant.delete({ where: { id: rows[1].id } });
                  }
                  return rows;
                };
              }
              return Reflect.get(agTarget, agProp, agReceiver);
            },
          });
        }
        return Reflect.get(target, prop, receiver);
      },
    });

    const resolver = new EffectiveAuthorityResolver(
      { client: wrappedClient } as unknown as PrismaService,
      2,
    );

    const resolved = await resolver.resolve(businessId, staffId);
    const seenIds = resolved.grants.map((g) => g.grantId).sort();

    // Must contain page 1 ([g1, g2]) PLUS every row after the deleted boundary ([g3, g4, g5])
    expect(seenIds).toEqual(grantIds);
    expect(resolved.validity.truncated).toBe(false);
  });
});
