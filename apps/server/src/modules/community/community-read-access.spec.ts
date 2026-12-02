/**
 * V1-AR-ACCESS-2 (C-3, C-4): community reads.
 *
 * C-3: GET /community/partner-programs/:id returns a program to a member of
 * either party business; any other signed-in account sees it only when it is
 * PUBLIC and ACTIVE, and otherwise gets the unknown-id 404.
 *
 * C-4: the resource marketplace never serves a paid resource's downloadUrl on
 * its listing, detail or my-downloads reads (only a free resource's, or the
 * publishing business's own); the detail read serves active resources only;
 * the download write records a free download (or the publisher's own) and
 * refuses a paid resource, since no purchase path exists: it never writes a
 * download row carrying a price that was not paid.
 */
import { describe, it, expect, vi } from 'vitest';
import { HttpException, NotFoundException } from '@nestjs/common';
import { PartnerProgramService } from './partner-program.service';
import { ResourceMarketplaceService } from './resource-marketplace.service';
import { CommunityController } from './community.controller';

// ---------------------------------------------------------------------------
// C-3
// ---------------------------------------------------------------------------

const PROGRAMS = [
  { id: 'pp_private', initiatorBusinessId: 'biz_a', partnerBusinessId: 'biz_b', visibility: 'PRIVATE', status: 'ACTIVE', commissionRate: 0.2 },
  { id: 'pp_proposed', initiatorBusinessId: 'biz_a', partnerBusinessId: 'biz_b', visibility: 'PUBLIC', status: 'PROPOSED', commissionRate: 0.2 },
  { id: 'pp_public', initiatorBusinessId: 'biz_a', partnerBusinessId: 'biz_b', visibility: 'PUBLIC', status: 'ACTIVE', commissionRate: 0.2 },
];
const MEMBERSHIPS = [
  { userId: 'u_a', businessId: 'biz_a' },
  { userId: 'u_b', businessId: 'biz_b' },
  { userId: 'u_c', businessId: 'biz_c' },
];

type MembershipWhere = { userId: string; businessId: string | { in?: string[] } };

/** The business ids a membership lookup names: one id, or the ids of an `in` list. */
function businessIds(where: MembershipWhere): string[] {
  return typeof where.businessId === 'string' ? [where.businessId] : where.businessId.in ?? [];
}

function partnerHarness() {
  const prisma = {
    client: {
      partnerProgram: {
        findUnique: vi.fn(async ({ where }: { where: { id: string } }) => PROGRAMS.find((p) => p.id === where.id) ?? null),
        findFirst: vi.fn(async ({ where }: { where: { id: string } }) => PROGRAMS.find((p) => p.id === where.id) ?? null),
      },
      membership: {
        findFirst: vi.fn(async ({ where }: { where: MembershipWhere }) => {
          const ids = businessIds(where);
          return MEMBERSHIPS.find((m) => m.userId === where.userId && ids.includes(m.businessId)) ?? null;
        }),
        count: vi.fn(async ({ where }: { where: MembershipWhere }) => {
          const ids = businessIds(where);
          return MEMBERSHIPS.filter((m) => m.userId === where.userId && ids.includes(m.businessId)).length;
        }),
      },
    },
  };
  const svc = new PartnerProgramService(prisma as never, {} as never, {} as never, {} as never);
  return { svc };
}

async function outcome(p: Promise<unknown>): Promise<'ok' | 'not-found' | unknown> {
  try {
    const value = await p;
    return value ? 'ok' : 'not-found';
  } catch (err) {
    if (err instanceof NotFoundException) return 'not-found';
    throw err;
  }
}

describe('C-3: the partner-program read is bound to the caller', () => {
  it('ARB-11 RED-BEFORE: a member of neither party gets the unknown-id answer for a PRIVATE or a not-yet-ACTIVE program', async () => {
    const { svc } = partnerHarness();
    const controller = Object.create(CommunityController.prototype) as CommunityController;
    (controller as unknown as { partners: unknown }).partners = svc;
    for (const id of ['pp_private', 'pp_proposed']) {
      expect(await outcome(controller.getPartnerProgram(id, { user: { id: 'u_c' } })), id).toBe('not-found');
    }
  });

  it('ARB-11b control: a member of either party reads every program; anyone signed in reads a PUBLIC ACTIVE one', async () => {
    const { svc } = partnerHarness();
    const controller = Object.create(CommunityController.prototype) as CommunityController;
    (controller as unknown as { partners: unknown }).partners = svc;
    for (const user of ['u_a', 'u_b']) {
      for (const p of PROGRAMS) {
        expect(await outcome(controller.getPartnerProgram(p.id, { user: { id: user } })), `${user} ${p.id}`).toBe('ok');
      }
    }
    expect(await outcome(controller.getPartnerProgram('pp_public', { user: { id: 'u_c' } }))).toBe('ok');
  });
});

// ---------------------------------------------------------------------------
// C-4
// ---------------------------------------------------------------------------

const PAID = {
  id: 'res_paid', businessId: 'biz_pub', resourceType: 'TEMPLATE', isFree: false, price: 50, currency: 'TTD',
  isActive: true, deletedAt: null, downloadUrl: 'https://files.example/paid', licenseTerms: 'terms',
};
const FREE = { ...PAID, id: 'res_free', isFree: true, price: 0, downloadUrl: 'https://files.example/free' };
const INACTIVE = { ...FREE, id: 'res_inactive', isActive: false, downloadUrl: 'https://files.example/inactive' };
const RESOURCES = [PAID, FREE, INACTIVE];

function rowMatches(row: Record<string, unknown>, where: Record<string, unknown>): boolean {
  return Object.entries(where).every(([k, v]) => {
    if (v && typeof v === 'object' && 'not' in v) return row[k] !== v.not;
    if (v && typeof v === 'object') return true;
    return row[k] === v;
  });
}

/** What a resource read serves: the only field these tests read is the download URL. */
type Served = { downloadUrl?: string | null };

function resourceHarness() {
  const downloadCreate = vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: 'dl_1', ...data }));
  const prisma = {
    client: {
      product: {
        findMany: vi.fn(async ({ where }: { where: Record<string, unknown> }) => RESOURCES.filter((r) => rowMatches(r, where)).map((r) => ({ ...r, business: {}, _count: {} }))),
        count: vi.fn(async ({ where }: { where: Record<string, unknown> }) => RESOURCES.filter((r) => rowMatches(r, where)).length),
        findFirst: vi.fn(async ({ where }: { where: Record<string, unknown> }) => {
          const r = RESOURCES.find((x) => rowMatches(x, where));
          return r ? { ...r, business: {}, _count: {} } : null;
        }),
      },
      resourceDownload: {
        create: downloadCreate,
        findMany: vi.fn(async () => [
          { id: 'dl_old', downloaderBusinessId: 'biz_buyer', pricePaid: 50, product: { ...PAID, business: {} } },
          { id: 'dl_free', downloaderBusinessId: 'biz_buyer', pricePaid: 0, product: { ...FREE, business: {} } },
        ]),
      },
    },
  };
  const svc = new ResourceMarketplaceService(prisma as never, { log: vi.fn(async () => undefined) } as never, {} as never);
  return { svc, downloadCreate };
}

describe('C-4: paid resource content', () => {
  it('ARB-12 RED-BEFORE: the listing serves no downloadUrl for a paid resource, and keeps it for a free one', async () => {
    const { svc } = resourceHarness();
    const { data } = await svc.list({});
    const paid = data.find((r) => r.id === PAID.id) as Served;
    const free = data.find((r) => r.id === FREE.id) as Served;
    expect(paid).toBeTruthy();
    expect(paid.downloadUrl ?? null).toBeNull();
    expect(free.downloadUrl).toBe(FREE.downloadUrl);
  });

  it('ARB-13 RED-BEFORE: the detail read serves no downloadUrl for a paid resource and answers nothing for an inactive one', async () => {
    const { svc } = resourceHarness();
    const paid = (await svc.getById(PAID.id)) as Served;
    expect(paid).toBeTruthy();
    expect(paid.downloadUrl ?? null).toBeNull();
    expect(await outcome(svc.getById(INACTIVE.id))).toBe('not-found');
  });

  it('ARB-14 RED-BEFORE: downloading a paid resource of another business is refused and writes no download row', async () => {
    const { svc, downloadCreate } = resourceHarness();
    let answer: unknown;
    try {
      answer = await svc.recordDownload('biz_buyer', PAID.id);
    } catch (err) {
      expect(err).toBeInstanceOf(HttpException);
      expect((err as HttpException).getStatus()).toBeGreaterThanOrEqual(400);
    }
    expect(JSON.stringify(answer ?? {})).not.toContain(PAID.downloadUrl);
    expect(downloadCreate).not.toHaveBeenCalled();
  });

  it('ARB-15 RED-BEFORE: an inactive resource cannot be downloaded and writes no download row', async () => {
    const { svc, downloadCreate } = resourceHarness();
    const answer = await svc.recordDownload('biz_buyer', INACTIVE.id).catch(() => undefined);
    expect(JSON.stringify(answer ?? {})).not.toContain(INACTIVE.downloadUrl);
    expect(downloadCreate).not.toHaveBeenCalled();
  });

  it('ARB-15b RED-BEFORE: a free resource downloads and records pricePaid 0; the publisher downloads its own paid resource at no charge', async () => {
    const { svc, downloadCreate } = resourceHarness();
    const free = (await svc.recordDownload('biz_buyer', FREE.id)) as Served;
    expect(free.downloadUrl).toBe(FREE.downloadUrl);
    const own = (await svc.recordDownload(PAID.businessId, PAID.id)) as Served;
    expect(own.downloadUrl).toBe(PAID.downloadUrl);
    for (const call of downloadCreate.mock.calls) expect(call[0].data.pricePaid).toBe(0);
  });

  it('ARB-16 RED-BEFORE: my-downloads serves no downloadUrl for a paid resource of another business', async () => {
    const { svc } = resourceHarness();
    const rows = (await svc.listMyDownloads('biz_buyer')) as Array<{ id: string; product: Served }>;
    expect(rows.find((r) => r.id === 'dl_old')!.product.downloadUrl ?? null).toBeNull();
    expect(rows.find((r) => r.id === 'dl_free')!.product.downloadUrl).toBe(FREE.downloadUrl);
  });
});
