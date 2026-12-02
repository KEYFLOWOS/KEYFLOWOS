/**
 * PUBLIC-BOOKING-SERVICE-INFO (FU-L-063, RND-D section 3.4; journeys F1 and F4): what the public booking page
 * needs on a service card and in its checkout, served by the server.
 *
 * At the base, /book/<slug> could name a service's staff only inside the checkout (and then every staff member, not
 * the service's own), and nothing on the page told a customer a deposit was due before Place Order: the server
 * computed the deposit (CommerceService.computeServiceDeposit) only once the booking was placed.
 *
 * The public storefront read (GET /site/storefront/public/:slug, SiteService.getPublicStorefront) now carries
 * `serviceBookingInfo`, one entry per bookable service: the staff who perform it ({ id, name } only, the public
 * staff projection) and `depositDue`, the deposit in minor units computed by the same rule the booking uses, with
 * the business currency. The public service rows themselves keep their pinned projection (V1-23, M36): no deposit
 * terms, no staff.
 *
 *   PBSI-S1  PERCENT 25 of 120.00 is depositDue 3000 (minor units), currency TTD
 *   PBSI-S2  FIXED, no deposit, and a deposit capped at the price, by the booking's own rule
 *   PBSI-S3  the staff read is the public projection ({ id, name }), live staff only, by name
 *   PBSI-S4  the service rows keep their pinned projection, and the business keeps its keys
 *   PBSI-S5  the rows read are the bookable services only (no listing services, no deleted ones)
 *   PBSI-S6  (review PBSI-SEC F1) a staff member of another business linked to this business's service is not
 *            listed, nor is a deleted one: the staff read is scoped to the business
 *   PBSI-S7  (review PBSI-COR) a service with no linked staff lists the business's live staff ({ id, name }, by
 *            name): never another business's, never a deleted one. Nothing in the app writes the link, and any
 *            live staff member may take any service, so this is what journey F1's seeded service shows.
 *   PBSI-S8  (review PBSI-COR N1) the currency is the one invoices use: normalised, TTD when absent
 */
import { describe, expect, it, vi } from 'vitest';
import { SiteService } from './site.service';
import { PUBLIC_SERVICE_SELECT, PUBLIC_STAFF_SELECT } from '../catalog/catalog.service';
import { publicBusinessStaffArgs } from './public-service-booking-info';
import { CommerceService } from '../commerce/commerce.service';

type StoredStaff = { id: string; name: string; businessId?: string; deletedAt?: Date | null };

type ServiceRow = {
  id: string;
  price: number;
  depositRequired: boolean;
  depositType: string | null;
  depositValue: number | null;
  /** The linked staff rows as stored (businessId defaults to this business, deletedAt to null). */
  staff: StoredStaff[];
};

type FindManyArgs = { where?: Record<string, unknown>; select?: Record<string, unknown>; orderBy?: unknown };

/** A stored row as Prisma answers a read: rows matching every `where` field, then only the selected columns. */
function answer(rows: Array<Record<string, unknown>>, args: FindManyArgs) {
  return rows
    .filter((r) => Object.entries(args.where ?? {}).every(([k, v]) => r[k] === v))
    .map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => args.select?.[k] === true)));
}

const BUSINESS_ID = 'biz_pbsi_1';

function harness(rows: ServiceRow[], currency: string | null = 'TTD', businessStaff: StoredStaff[] = []) {
  const serviceFindMany = vi.fn(async (args: FindManyArgs) => {
    const select = args.select ?? {};
    if ('depositType' in select) {
      // Applies the nested staff read as Prisma does: its where (field equality) and its select.
      const staffArgs = select.staff as { where?: Record<string, unknown>; select?: Record<string, boolean> } | undefined;
      return rows.map((r) => ({
        ...r,
        staff: answer(r.staff.map((st) => ({ businessId: BUSINESS_ID, deletedAt: null, ...st })), staffArgs ?? {}),
      }));
    }
    if ('sourceProductId' in select) return [];
    return rows.map((r) => ({ id: r.id, name: `Service ${r.id}`, description: null, duration: 45, price: r.price }));
  });
  const staffFindMany = vi.fn(async (args: FindManyArgs) =>
    answer(businessStaff.map((st) => ({ businessId: BUSINESS_ID, deletedAt: null, ...st })), args),
  );
  const prisma = {
    client: {
      business: {
        // Answers only the columns the read selects, as Prisma does.
        findFirst: vi.fn(async (args: FindManyArgs) => {
          const stored: Record<string, unknown> = {
            id: BUSINESS_ID,
            name: 'Sample Studio',
            slug: 'sample-studio',
            storeEnabled: true,
            currency,
            metaData: {},
          };
          const select = args.select ?? {};
          return Object.fromEntries(Object.entries(stored).filter(([k]) => select[k] === true));
        }),
      },
      service: { findMany: serviceFindMany },
      staffMember: { findMany: staffFindMany },
      shippingZone: { findMany: vi.fn(async () => []) },
      product: { findMany: vi.fn(async () => []) },
    },
  };
  const legacyModules = { getLegacyModules: vi.fn(async () => [] as string[]) };
  const site = new SiteService(
    prisma as unknown as ConstructorParameters<typeof SiteService>[0],
    {} as unknown as ConstructorParameters<typeof SiteService>[1],
    legacyModules as unknown as ConstructorParameters<typeof SiteService>[2],
  );
  return { site, serviceFindMany, staffFindMany, prisma };
}

const row = (over: Partial<ServiceRow> & { id: string }): ServiceRow => ({
  price: 120,
  depositRequired: false,
  depositType: null,
  depositValue: null,
  staff: [],
  ...over,
});

type StorefrontWithInfo = {
  serviceBookingInfo?: Array<{ serviceId: string; staff: Array<{ id: string; name: string }>; depositDue: number; currency: string }>;
  services: Array<Record<string, unknown>>;
  business: Record<string, unknown>;
};

async function read(rows: ServiceRow[], currency?: string | null, businessStaff?: StoredStaff[]) {
  const h = harness(rows, currency, businessStaff);
  const body = (await h.site.getPublicStorefront('sample-studio')) as unknown as StorefrontWithInfo;
  return { ...h, body };
}

describe('PUBLIC-BOOKING-SERVICE-INFO: the public storefront read carries each service\'s staff and deposit due', () => {
  it('PBSI-S1 PERCENT 25 of 120.00 is depositDue 3000 (minor units) in the business currency', async () => {
    const { body } = await read([
      row({ id: 'svc_cut', depositRequired: true, depositType: 'PERCENT', depositValue: 25, staff: [{ id: 'stf_a', name: 'Stylist One' }] }),
    ]);
    expect(body.serviceBookingInfo).toEqual([
      { serviceId: 'svc_cut', staff: [{ id: 'stf_a', name: 'Stylist One' }], depositDue: 3000, currency: 'TTD' },
    ]);
  });

  it('PBSI-S2 FIXED, no deposit and a deposit above the price follow the booking\'s own rule', async () => {
    const commerce = Object.create(CommerceService.prototype) as CommerceService;
    const rows = [
      row({ id: 'svc_fixed', price: 200, depositRequired: true, depositType: 'FIXED', depositValue: 50 }),
      row({ id: 'svc_none', price: 80 }),
      row({ id: 'svc_off', price: 80, depositRequired: false, depositType: 'PERCENT', depositValue: 50 }),
      row({ id: 'svc_cap', price: 40, depositRequired: true, depositType: 'FIXED', depositValue: 75 }),
      row({ id: 'svc_cents', price: 10.05, depositRequired: true, depositType: 'PERCENT', depositValue: 10 }),
    ];
    const { body } = await read(rows, 'USD');
    const byId = Object.fromEntries((body.serviceBookingInfo ?? []).map((i) => [i.serviceId, i]));
    expect(byId.svc_fixed).toMatchObject({ depositDue: 5000, currency: 'USD' });
    expect(byId.svc_none).toMatchObject({ depositDue: 0 });
    expect(byId.svc_off).toMatchObject({ depositDue: 0 });
    expect(byId.svc_cap).toMatchObject({ depositDue: 4000 });
    expect(byId.svc_cents).toMatchObject({ depositDue: 101 });
    // The same rule the booking bills (CommerceService.computeServiceDeposit), in minor units.
    for (const r of rows) {
      expect(byId[r.id].depositDue, r.id).toBe(Math.round(commerce.computeServiceDeposit(r) * 100));
    }
  });

  it('PBSI-S3 the staff read is the public staff projection, live staff of this business only, ordered by name', async () => {
    const { serviceFindMany } = await read([row({ id: 'svc_cut' })]);
    const infoCall = serviceFindMany.mock.calls.map(([a]) => a).find((a) => a.select && 'depositType' in a.select);
    expect(infoCall, 'a service read selects the deposit terms for the info').toBeDefined();
    expect(infoCall!.select!.staff).toEqual({
      where: { deletedAt: null, businessId: BUSINESS_ID },
      orderBy: { name: 'asc' },
      select: PUBLIC_STAFF_SELECT,
    });
    expect(PUBLIC_STAFF_SELECT).toEqual({ id: true, name: true });
  });

  it('PBSI-S4 the service rows keep their pinned projection and the business keeps its keys', async () => {
    const { body, serviceFindMany } = await read([
      row({ id: 'svc_cut', depositRequired: true, depositType: 'PERCENT', depositValue: 25, staff: [{ id: 'stf_a', name: 'Stylist One' }] }),
    ]);
    const projected = serviceFindMany.mock.calls.map(([a]) => a).filter((a) => a.select === PUBLIC_SERVICE_SELECT);
    expect(projected.length, 'the service rows are still read with PUBLIC_SERVICE_SELECT').toBe(1);
    for (const s of body.services) {
      expect(Object.keys(s).sort()).toEqual(['description', 'duration', 'id', 'name', 'price']);
    }
    expect(body.business).not.toHaveProperty('currency');
    expect(body.business).not.toHaveProperty('metaData');
    const info = JSON.stringify(body.serviceBookingInfo);
    for (const secret of ['depositType', 'depositValue', 'depositRequired', 'hourlyRate', 'maxHoursPerWeek', 'businessId']) {
      expect(info, secret).not.toContain(secret);
    }
  });

  it('PBSI-S5 the info reads the bookable services only: no listing services, no deleted ones', async () => {
    const { serviceFindMany } = await read([row({ id: 'svc_cut' })]);
    const infoCall = serviceFindMany.mock.calls.map(([a]) => a).find((a) => a.select && 'depositType' in a.select);
    expect(infoCall!.where).toEqual({ businessId: BUSINESS_ID, deletedAt: null, sourceProductId: null });
  });

  it('PBSI-S6 a staff member of another business linked to this service is not listed, nor a deleted one', async () => {
    const { body } = await read([
      row({
        id: 'svc_cut',
        staff: [
          { id: 'stf_a', name: 'Stylist One' },
          { id: 'stf_other', name: 'Other Business Stylist', businessId: 'biz_pbsi_other' },
          { id: 'stf_gone', name: 'Former Stylist', deletedAt: new Date('2026-01-01T00:00:00Z') },
        ],
      }),
    ]);
    expect(body.serviceBookingInfo?.[0].staff).toEqual([{ id: 'stf_a', name: 'Stylist One' }]);
    expect(JSON.stringify(body.serviceBookingInfo)).not.toContain('stf_other');
  });

  it('PBSI-S7 a service with no linked staff lists the business\'s live staff only; a linked service keeps its own', async () => {
    const businessStaff: StoredStaff[] = [
      { id: 'stf_a', name: 'Stylist One' },
      { id: 'stf_b', name: 'Stylist Two' },
      { id: 'stf_other', name: 'Other Business Stylist', businessId: 'biz_pbsi_other' },
      { id: 'stf_gone', name: 'Former Stylist', deletedAt: new Date('2026-01-01T00:00:00Z') },
    ];
    const { body, staffFindMany } = await read(
      [row({ id: 'svc_open' }), row({ id: 'svc_linked', staff: [{ id: 'stf_b', name: 'Stylist Two' }] })],
      'TTD',
      businessStaff,
    );
    expect(staffFindMany.mock.calls.map(([a]) => a)).toEqual([publicBusinessStaffArgs(BUSINESS_ID)]);
    expect(publicBusinessStaffArgs(BUSINESS_ID)).toEqual({
      where: { businessId: BUSINESS_ID, deletedAt: null },
      orderBy: { name: 'asc' },
      select: PUBLIC_STAFF_SELECT,
    });
    const byId = Object.fromEntries((body.serviceBookingInfo ?? []).map((i) => [i.serviceId, i.staff]));
    expect(byId.svc_open).toEqual([
      { id: 'stf_a', name: 'Stylist One' },
      { id: 'stf_b', name: 'Stylist Two' },
    ]);
    expect(byId.svc_linked).toEqual([{ id: 'stf_b', name: 'Stylist Two' }]);
    expect(JSON.stringify(body.serviceBookingInfo)).not.toMatch(/stf_other|stf_gone/);
  });

  it('PBSI-S8 the currency is the one invoices use: trimmed, upper-case, TTD when absent', async () => {
    const deposit = { depositRequired: true, depositType: 'PERCENT', depositValue: 25 };
    expect((await read([row({ id: 'svc_cut', ...deposit })], ' usd ')).body.serviceBookingInfo?.[0].currency).toBe('USD');
    expect((await read([row({ id: 'svc_cut', ...deposit })], null)).body.serviceBookingInfo?.[0].currency).toBe('TTD');
  });
});
