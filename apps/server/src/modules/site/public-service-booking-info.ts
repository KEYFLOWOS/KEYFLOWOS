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
 * Staff are the public staff projection ({ id, name }), live staff only.
 */
export const PUBLIC_SERVICE_BOOKING_INFO_SELECT = {
  id: true,
  price: true,
  depositRequired: true,
  depositType: true,
  depositValue: true,
  staff: { where: { deletedAt: null }, orderBy: { name: 'asc' }, select: PUBLIC_STAFF_SELECT },
} as const satisfies Prisma.ServiceSelect;

type ServiceBookingInfoRow = Prisma.ServiceGetPayload<{ select: typeof PUBLIC_SERVICE_BOOKING_INFO_SELECT }>;

export type PublicServiceBookingInfo = {
  serviceId: string;
  /** The staff who perform the service: id and display name only. */
  staff: Array<{ id: string; name: string }>;
  /** The deposit due when booking, in minor units of `currency` (0: none), by the booking's own rule. */
  depositDue: number;
  currency: string;
};

export function publicServiceBookingInfo(rows: ServiceBookingInfoRow[], currency: string): PublicServiceBookingInfo[] {
  return rows.map((row) => ({
    serviceId: row.id,
    staff: row.staff.map((s) => ({ id: s.id, name: s.name })),
    depositDue: toCents(computeServiceDeposit(row)),
    currency,
  }));
}
