/**
 * V1-AR-ACCESS-2 (C-8): the public customer-referral route
 * (POST /site/storefront/public/:slug/customer-referral).
 *   - It serves an open storefront only (CatalogService.assertPublicStore's
 *     rule: a closed or unknown store is the same 404).
 *   - It answers one uniform body whatever the email: no code, no link, no
 *     counts, nothing that differs between a known customer and anyone else.
 *   - The referral code is stamped onto the contact as a single-key merge of
 *     its custom fields, never by rewriting the whole object.
 */
import { describe, it, expect, vi } from 'vitest';
import { NotFoundException } from '@nestjs/common';
import { CustomerReferralService } from './customer-referral.service';

const OPEN = { id: 'biz_open', name: 'Open Store', slug: 'open-store', logoUrl: null, primaryColor: null, storeEnabled: true, deletedAt: null };
const CLOSED = { ...OPEN, id: 'biz_closed', slug: 'closed-store', storeEnabled: false };
const BUYER = 'buyer@test.local';

function harness() {
  const contactUpdate = vi.fn(async () => ({}));
  const executeRaw = vi.fn(async () => 1);
  const findBusiness = vi.fn(async ({ where }: any) =>
    [OPEN, CLOSED].find((b) =>
      (where.slug === undefined || b.slug === where.slug) &&
      (where.id === undefined || b.id === where.id) &&
      (where.storeEnabled === undefined || b.storeEnabled === where.storeEnabled) &&
      b.deletedAt === null) ?? null);
  const prisma = {
    client: {
      business: { findFirst: findBusiness, findUnique: findBusiness },
      marketplaceOrder: { count: vi.fn(async ({ where }: any) => (String(where.customerEmail?.equals).toLowerCase() === BUYER ? 2 : 0)) },
      booking: { count: vi.fn(async () => 0) },
      contact: {
        findFirst: vi.fn(async ({ where }: any) => (where.emailNormalized === BUYER ? { id: 'contact_buyer', custom: { favourite: 'blue' } } : null)),
        update: contactUpdate,
      },
      $executeRaw: executeRaw,
    },
  };
  const catalog = {
    assertPublicStore: vi.fn(async (businessId: string) => {
      const b = [OPEN, CLOSED].find((x) => x.id === businessId);
      if (!b || !b.storeEnabled) throw new NotFoundException('Storefront not found');
    }),
  };
  const svc = Object.create(CustomerReferralService.prototype) as CustomerReferralService;
  Object.assign(svc as unknown as Record<string, unknown>, {
    prisma,
    catalog,
    logger: { warn: vi.fn(), log: vi.fn(), debug: vi.fn() },
  });
  return { svc, contactUpdate, executeRaw };
}

describe('C-8: customer referral', () => {
  it('ARB-23 RED-BEFORE: a closed storefront answers the 404 of an unknown one', async () => {
    const { svc } = harness();
    await expect(svc.getReferralForCustomer(CLOSED.slug, BUYER)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('ARB-24 RED-BEFORE: a known customer and an unknown email get the same answer, carrying no code, link or counts', async () => {
    const { svc } = harness();
    const known = await svc.getReferralForCustomer(OPEN.slug, BUYER).then((b) => ({ ok: true, b }), (e) => ({ ok: false, b: e?.getStatus?.() }));
    const unknown = await svc.getReferralForCustomer(OPEN.slug, 'stranger@test.local').then((b) => ({ ok: true, b }), (e) => ({ ok: false, b: e?.getStatus?.() }));
    expect(known).toEqual(unknown);
    expect(known.ok).toBe(true);
    const text = JSON.stringify(known.b);
    for (const absent of ['stats', 'paidOrders', 'completedBookings', 'code', 'shareUrl', 'ref=']) {
      expect(text, absent).not.toContain(absent);
    }
  });

  it('ARB-25 RED-BEFORE: the code is stamped on the contact as a single-key merge, not by rewriting its custom fields', async () => {
    const { svc, contactUpdate, executeRaw } = harness();
    await svc.getReferralForCustomer(OPEN.slug, BUYER);
    expect(contactUpdate).not.toHaveBeenCalled();
    expect(executeRaw).toHaveBeenCalledTimes(1);
    const [strings, ...values] = executeRaw.mock.calls[0] as unknown as [TemplateStringsArray, ...unknown[]];
    const sql = strings.join('?');
    expect(sql).toMatch(/jsonb_build_object\(\s*'referralOwnerCode'/);
    expect(values).toContain('contact_buyer');
    expect(JSON.stringify(values)).not.toContain('favourite');
  });
});
