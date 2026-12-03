import type { Prisma } from '@prisma/client';
import { PUBLIC_STAFF_SELECT } from '../catalog/catalog.service';
import { toCents } from '../commerce/money';
import { computeServiceDeposit } from '../commerce/service-deposit';

/*
 * PUBLIC-BOOKING-SERVICE-INFO (FU-L-063, RND-D section 3.4; journeys F1 and F4): what the public booking page shows
 * on a service card and in its checkout, beside the pinned public service row (PUBLIC_SERVICE_SELECT, V1-23).
 *
 * The deposit terms are read here only to compute the deposit the booking will bill; they are never sent. The
 * public booking page shows the public list price and the deposit due, as the business's own public booking-page
 * configuration (RND-B section 6); a booking's own price and amounts paid stay behind revenue read (OQ-RND-A-02).
 * Staff are the public staff projection ({ id, name }), live staff of the same business only. A service with no
 * linked staff lists every live staff member of the business: nothing in the app writes the service-to-staff link,
 * and any live staff member may take any service (the checkout offers them all and the booking accepts them all).
 */
export function publicServiceBookingInfoSelect(businessId: string) {
  return {
    id: true,
    price: true,
    depositRequired: true,
    depositType: true,
    depositValue: true,
    // Review PBSI-SEC F1: the service-to-staff link table does not require both rows to belong to one business,
    // so the staff read names this business too; another business's staff member is never listed here.
    staff: { where: { deletedAt: null, businessId }, orderBy: { name: 'asc' }, select: PUBLIC_STAFF_SELECT },
  } as const satisfies Prisma.ServiceSelect;
}

type ServiceBookingInfoRow = Prisma.ServiceGetPayload<{ select: ReturnType<typeof publicServiceBookingInfoSelect> }>;

/** The business's live staff, the list a service with no linked staff falls back to. */
export function publicBusinessStaffArgs(businessId: string) {
  return {
    where: { businessId, deletedAt: null },
    orderBy: { name: 'asc' },
    select: PUBLIC_STAFF_SELECT,
  } as const satisfies Prisma.StaffMemberFindManyArgs;
}

type PublicStaff = { id: string; name: string };

export type PublicServiceBookingInfo = {
  serviceId: string;
  /** The staff who perform the service: id and display name only. */
  staff: Array<{ id: string; name: string }>;
  /** The deposit due when booking, in minor units of `currency` (0: none), by the booking's own rule. */
  depositDue: number;
  currency: string;
};

/**
 * @param businessStaff the business's live staff (publicBusinessStaffArgs), used for a service with no live linked
 *   staff of its own.
 * @param currency the business currency as invoices use it (normalised, TTD when absent).
 */
export function publicServiceBookingInfo(
  rows: ServiceBookingInfoRow[],
  businessStaff: PublicStaff[],
  currency: string,
): PublicServiceBookingInfo[] {
  return rows.map((row) => ({
    serviceId: row.id,
    staff: (row.staff.length > 0 ? row.staff : businessStaff).map((s) => ({ id: s.id, name: s.name })),
    depositDue: toCents(computeServiceDeposit(row)),
    currency,
  }));
}
