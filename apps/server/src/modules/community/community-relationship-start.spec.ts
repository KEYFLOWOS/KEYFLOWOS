/**
 * V1-AR-ACCESS-2 review round 4 (D-376 sweep): community surfaces that reveal
 * another business the caller picks by id, with no relationship to it yet.
 *   - The providers a new post is matched to are stored on the post with their
 *     name, logo and headline: only listed, live businesses are stored.
 *   - Saving a business to the shortlist returns its card: only a listed, live
 *     business can be saved, and the shortlist shows only listed, live ones.
 *   - Following a business (connections, "from" side) returns its card: only a
 *     listed, live business can be followed, and the "from" list shows only
 *     listed, live ones. The "to" side (who follows the caller) is unchanged.
 */
import { describe, it, expect, vi } from 'vitest';
import { NotFoundException } from '@nestjs/common';
import { CommunityService } from './community.service';

const ME = 'biz_me';
const ROWS: Record<string, { id: string; name: string; logoUrl: null; headline: string; publicListing: boolean; deletedAt: Date | null }> = {
  biz_listed: { id: 'biz_listed', name: 'Listed', logoUrl: null, headline: 'h', publicListing: true, deletedAt: null },
  biz_unlisted: { id: 'biz_unlisted', name: 'Unlisted', logoUrl: null, headline: 'h', publicListing: false, deletedAt: null },
  biz_deleted: { id: 'biz_deleted', name: 'Deleted', logoUrl: null, headline: 'h', publicListing: true, deletedAt: new Date() },
};

function rowMatches(row: Record<string, unknown>, where: Record<string, unknown>): boolean {
  return Object.entries(where).every(([k, v]) => {
    if (k === 'id' && v && typeof v === 'object' && 'in' in v) return Array.isArray(v.in) && v.in.includes(row.id);
    return row[k] === v;
  });
}

/** CommunityService.notifyMatchedProvidersForPost is private: this names it for the one direct call below. */
type PostMatcher = {
  notifyMatchedProvidersForPost: (fromBusinessId: string, postId: string, fromBusinessName: string, args: { content: string }) => Promise<void>;
};

function harness() {
  const postUpdate = vi.fn(async (_args: { data: { matchedProviders: { providers: Array<{ businessId: string }> } } }) => ({}));
  const savedUpsert = vi.fn(async (args: { create: { savedBusinessId: string } }) => ({ id: 'saved_1', savedBusiness: ROWS[args.create.savedBusinessId] }));
  const savedFindMany = vi.fn(async (_args: unknown) => [] as unknown[]);
  const connectionCreate = vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: 'conn_1', ...data }));
  const connectionFindMany = vi.fn(async (_args: unknown) => [] as unknown[]);
  const prisma = {
    client: {
      business: {
        findMany: vi.fn(async ({ where }: { where: Record<string, unknown> }) => Object.values(ROWS).filter((r) => rowMatches(r, where))),
        findFirst: vi.fn(async ({ where }: { where: Record<string, unknown> }) => Object.values(ROWS).find((r) => rowMatches(r, where)) ?? null),
        findUnique: vi.fn(async ({ where }: { where: { id: string } }) => ROWS[where.id] ?? null),
      },
      communityPost: { update: postUpdate },
      communityNotification: { create: vi.fn(async () => ({})) },
      savedBusiness: { upsert: savedUpsert, findMany: savedFindMany },
      networkConnection: { findUnique: vi.fn(async () => null), create: connectionCreate, findMany: connectionFindMany },
    },
  };
  const matching = {
    matchProvidersForPost: vi.fn(async () => Object.keys(ROWS).map((id) => ({ businessId: id, score: 50, explanation: 'fit' }))),
  };
  const svc = new CommunityService(prisma as never, { create: vi.fn(async () => ({})) } as never, {} as never, matching as never);
  return { svc, postUpdate, savedUpsert, savedFindMany, connectionCreate, connectionFindMany };
}

async function refused(p: Promise<unknown>): Promise<boolean> {
  try {
    const value = (await p) as Record<string, unknown> | null;
    return !value || 'error' in value;
  } catch (err) {
    return err instanceof NotFoundException;
  }
}

describe('D-376 review round 4: surfaces that reveal a business picked by id', () => {
  it('ARB-36 RED-BEFORE: the providers stored on a new post are listed, live businesses only', async () => {
    const { svc, postUpdate } = harness();
    await (svc as unknown as PostMatcher).notifyMatchedProvidersForPost(ME, 'post_1', 'Me', { content: 'need a designer for branding' });
    const snapshot = postUpdate.mock.calls[0][0].data.matchedProviders;
    expect(snapshot.providers.map((p: { businessId: string }) => p.businessId)).toEqual(['biz_listed']);
  });

  it('ARB-37 RED-BEFORE: only a listed, live business can be saved, and the shortlist shows only listed, live ones', async () => {
    const { svc, savedUpsert, savedFindMany } = harness();
    for (const id of ['biz_unlisted', 'biz_deleted', 'biz_unknown']) {
      expect(await refused(svc.saveBusiness(ME, id)), id).toBe(true);
    }
    expect(savedUpsert).not.toHaveBeenCalled();
    await svc.saveBusiness(ME, 'biz_listed');
    expect(savedUpsert).toHaveBeenCalledTimes(1);
    await svc.listSavedBusinesses(ME);
    expect((savedFindMany.mock.calls[0][0] as { where: unknown }).where).toMatchObject({ businessId: ME, savedBusiness: { publicListing: true, deletedAt: null } });
  });

  it('ARB-38 RED-BEFORE: only a listed, live business can be followed, and the "from" list shows only listed, live ones; the "to" list is unchanged', async () => {
    const { svc, connectionCreate, connectionFindMany } = harness();
    for (const id of ['biz_unlisted', 'biz_deleted', 'biz_unknown']) {
      expect(await refused(svc.createConnection(ME, id)), id).toBe(true);
    }
    expect(connectionCreate).not.toHaveBeenCalled();
    await svc.createConnection(ME, 'biz_listed');
    expect(connectionCreate).toHaveBeenCalledTimes(1);
    await svc.getConnections(ME, 'from');
    expect((connectionFindMany.mock.calls[0][0] as { where: unknown }).where).toMatchObject({ fromBusinessId: ME, toBusiness: { publicListing: true, deletedAt: null } });
    await svc.getConnections(ME, 'to');
    expect((connectionFindMany.mock.calls[1][0] as { where: unknown }).where).toEqual({ toBusinessId: ME });
  });
});
