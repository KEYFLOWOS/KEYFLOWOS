/**
 * V1-AR-ACCESS-2 (AR-09, owner ruling D-376): the anonymous community profile
 * (GET /identity/businesses/community-profile/:businessId) answers only for a
 * business that opted in to a public listing (Business.publicListing, default
 * off), never for a deleted business, and never lists deleted products or
 * services. Anything else is the unknown-id 404.
 */
import { describe, it, expect, vi } from 'vitest';
import { NotFoundException } from '@nestjs/common';
import { IdentityService } from './identity.service';

type Biz = { id: string; name: string; publicListing: boolean; deletedAt: Date | null };

const businesses: Biz[] = [
  { id: 'biz_listed', name: 'Listed', publicListing: true, deletedAt: null },
  { id: 'biz_unlisted', name: 'Unlisted', publicListing: false, deletedAt: null },
  { id: 'biz_deleted', name: 'Deleted', publicListing: true, deletedAt: new Date('2026-01-01T00:00:00.000Z') },
];

function matches(row: Record<string, unknown>, where: Record<string, unknown>): boolean {
  return Object.entries(where).every(([k, v]) => row[k] === v);
}

type LookupArgs = {
  where: Record<string, unknown>;
  select: { products: { where: unknown }; services: { where: unknown } };
};

function harness() {
  const calls: LookupArgs[] = [];
  const lookup = vi.fn(async (args: LookupArgs) => {
    calls.push(args);
    const row = businesses.find((b) => matches(b as unknown as Record<string, unknown>, args.where));
    return row ? { ...row, products: [], services: [], _count: {} } : null;
  });
  const prisma = { client: { business: { findUnique: lookup, findFirst: lookup } } };
  const svc = new IdentityService(prisma as never, {} as never, {} as never);
  return { svc, calls };
}

describe('AR-09 (D-376): the community profile is opt-in', () => {
  it('ARB-08 RED-BEFORE: a business that has not opted in to a public listing answers 404', async () => {
    const { svc } = harness();
    await expect(svc.getBusinessCommunityProfile('biz_unlisted')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('ARB-09 RED-BEFORE: a deleted business answers 404 even when it had opted in', async () => {
    const { svc } = harness();
    await expect(svc.getBusinessCommunityProfile('biz_deleted')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('ARB-10 RED-BEFORE: the listed products and services exclude deleted rows', async () => {
    const { svc, calls } = harness();
    await expect(svc.getBusinessCommunityProfile('biz_listed')).resolves.toMatchObject({ id: 'biz_listed' });
    const select = calls[0].select;
    expect(select.products.where).toMatchObject({ isActive: true, deletedAt: null });
    expect(select.services.where).toMatchObject({ deletedAt: null });
  });
});
