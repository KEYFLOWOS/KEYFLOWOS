import { percentOf } from './money';

type NumericValue = number | { toNumber(): number };

/** The deposit terms of a service (Service.depositRequired, depositType, depositValue) and its list price. */
export type ServiceDepositTerms = {
  price: NumericValue;
  depositRequired?: boolean | null;
  depositType?: string | null;
  depositValue?: NumericValue | null;
};

/**
 * The deposit a booking of this service bills (D-80), in the price's major units, rounded to cents. 0 when no
 * deposit is required or the terms are invalid. One rule for every reader: the booking's deposit invoice
 * (CommerceService.computeServiceDeposit) and the public booking page's `depositDue`
 * (PUBLIC-BOOKING-SERVICE-INFO) both call this.
 */
export function computeServiceDeposit(service: ServiceDepositTerms): number {
  if (!service.depositRequired) return 0;
  const value = Number(service.depositValue ?? 0);
  if (value <= 0) return 0;
  const price = Number(service.price);
  if (service.depositType === 'PERCENT') {
    const pct = Math.min(Math.max(value, 0), 100);
    // V1-22: exact, rounded to cents (the float form read 10.05 x 10% as 1.00).
    return percentOf(price, pct);
  }
  if (service.depositType === 'FIXED') {
    return Math.min(value, price);
  }
  return 0;
}
