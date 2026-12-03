import { formatPrice } from "@/lib/format";
import type { ServiceBookingInfo, Staff } from "./types";

/*
 * PUBLIC-BOOKING-SERVICE-INFO (FU-L-063, RND-D section 3.4): reading the public storefront read's
 * `serviceBookingInfo`. The deposit is the server's (`depositDue`, minor units, by the booking's own rule); this file
 * only checks the shape and formats it. A malformed entry is dropped, so the page shows nothing rather than a wrong
 * amount.
 */

function isStaff(value: unknown): value is Staff {
  if (!value || typeof value !== "object") return false;
  const s = value as Record<string, unknown>;
  return typeof s.id === "string" && typeof s.name === "string";
}

function isServiceBookingInfo(value: unknown): value is ServiceBookingInfo {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.serviceId === "string" &&
    Array.isArray(v.staff) &&
    typeof v.depositDue === "number" &&
    Number.isInteger(v.depositDue) &&
    v.depositDue >= 0 &&
    typeof v.currency === "string" &&
    v.currency.length > 0
  );
}

/** The well-formed entries of a storefront read's `serviceBookingInfo`, by service id. */
export function serviceBookingInfoById(value: unknown): Record<string, ServiceBookingInfo> {
  const out: Record<string, ServiceBookingInfo> = {};
  if (!Array.isArray(value)) return out;
  for (const entry of value) {
    if (!isServiceBookingInfo(entry)) continue;
    out[entry.serviceId] = {
      serviceId: entry.serviceId,
      staff: entry.staff.filter(isStaff).map((s) => ({ id: s.id, name: s.name })),
      depositDue: entry.depositDue,
      currency: entry.currency,
    };
  }
  return out;
}

/** A deposit in minor units, as the page prints money ("TTD 30.00"). */
export function formatDepositDue(minorUnits: number, currency: string): string {
  return formatPrice(minorUnits / 100, currency);
}
