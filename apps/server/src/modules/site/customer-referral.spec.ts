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

type ContactWhere = { emailNormalized?: string };
type PrismaDouble = { client: { contact: { findFirst: unknown }; $executeRaw: unknown } };

function harness() {
  const contactUpdate = vi.fn(async () => ({}));
  const executeRaw = vi.fn(async () => 1);
  const findBusiness = vi.fn(async ({ where }: { where: { slug?: string; id?: string; storeEnabled?: boolean } }) =>
    [OPEN, CLOSED].find((b) =>
      (where.slug === undefined || b.slug === where.slug) &&
      (where.id === undefined || b.id === where.id) &&
      (where.storeEnabled === undefined || b.storeEnabled === where.storeEnabled) &&
      b.deletedAt === null) ?? null);
  const prisma = {
    client: {
      business: { findFirst: findBusiness, findUnique: findBusiness },
      marketplaceOrder: { count: vi.fn(async ({ where }: { where: { customerEmail?: { equals?: unknown } } }) => (String(where.customerEmail?.equals).toLowerCase() === BUYER ? 2 : 0)) },
      booking: { count: vi.fn(async () => 0) },
      contact: {
        findFirst: vi.fn(async ({ where }: { where: ContactWhere }) => (where.emailNormalized === BUYER ? { id: 'contact_buyer', custom: { favourite: 'blue' } } : null)),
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
    // The stamp runs off the response path (ARB-31): let it settle before reading what it wrote.
    await new Promise((resolve) => setImmediate(resolve));
    expect(contactUpdate).not.toHaveBeenCalled();
    expect(executeRaw).toHaveBeenCalledTimes(1);
    const [strings, ...values] = executeRaw.mock.calls[0] as unknown as [TemplateStringsArray, ...unknown[]];
    const sql = strings.join('?');
    expect(sql).toMatch(/jsonb_build_object\(\s*'referralOwnerCode'/);
    expect(values).toContain('contact_buyer');
    expect(JSON.stringify(values)).not.toContain('favourite');
  });

  it('ARB-31 RED-BEFORE: the answer does not wait for the contact stamp, so a known customer and an unknown email are answered after the same work; a failing stamp is logged, not answered', async () => {
    const { svc, executeRaw } = harness();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const prisma = (svc as unknown as { prisma: PrismaDouble }).prisma;
    prisma.client.contact.findFirst = vi.fn(async ({ where }: { where: ContactWhere }) => {
      await gate;
      return where.emailNormalized === BUYER ? { id: 'contact_buyer' } : null;
    });
    const pending = Symbol('pending');
    const raced = await Promise.race([
      svc.getReferralForCustomer(OPEN.slug, BUYER),
      new Promise((resolve) => setTimeout(() => resolve(pending), 50)),
    ]);
    expect(raced).not.toBe(pending);
    expect(raced).toEqual(await svc.getReferralForCustomer(OPEN.slug, 'stranger@test.local').catch(() => 'refused'));
    release();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await new Promise((resolve) => setImmediate(resolve));
    expect(executeRaw).toHaveBeenCalled();

    // A stamp that fails is caught and logged; the answer is unchanged.
    const failing = harness();
    (failing.svc as unknown as { prisma: PrismaDouble }).prisma.client.$executeRaw = vi.fn(async () => {
      throw new Error('write failed');
    });
    const logger = (failing.svc as unknown as { logger: { warn: ReturnType<typeof vi.fn> } }).logger;
    await expect(failing.svc.getReferralForCustomer(OPEN.slug, BUYER)).resolves.toEqual(raced);
    await new Promise((resolve) => setImmediate(resolve));
    expect(logger.warn).toHaveBeenCalled();
  });
});
