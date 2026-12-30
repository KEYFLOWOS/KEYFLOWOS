/**
 * V1-22-DM-MONEY-CENTS (M23, CF-54; owner ruling D-13) — integer-cents money
 * arithmetic on the existing Float columns.
 *
 * Canonical shared leaf exported via `@keyflow/shared` and re-exported by
 * `apps/server/src/core/commerce/money.ts` so server and web share one
 * exact-cent implementation with zero cross-workspace server imports.
 */

/** A finite number as an exact decimal: value = m x 10^e. */
interface ExactDecimal {
  m: bigint;
  e: number;
}

function toExact(x: number): ExactDecimal {
  const [coefficient, exponent] = String(x).split('e');
  const negative = coefficient.startsWith('-');
  const digits = negative ? coefficient.slice(1) : coefficient;
  const dot = digits.indexOf('.');
  const whole = dot < 0 ? digits : digits.slice(0, dot) + digits.slice(dot + 1);
  const e = (exponent ? Number(exponent) : 0) - (dot < 0 ? 0 : digits.length - dot - 1);
  const m = BigInt(whole);
  return { m: negative ? -m : m, e };
}

const TEN = BigInt(10);
const TWO = BigInt(2);
const ZERO = BigInt(0);
const ONE = BigInt(1);

/** m x 10^shift as an integer, rounded half away from zero. */
function scaleRounded(m: bigint, shift: number): bigint {
  if (shift >= 0) return m * TEN ** BigInt(shift);
  const d = TEN ** BigInt(-shift);
  const q = m / d;
  const r = m % d;
  const abs = r < ZERO ? -r : r;
  if (abs * TWO >= d) return m < ZERO ? q - ONE : q + ONE;
  return q;
}

/** An integer count of cents as a Number, never negative zero. */
function centsNumber(c: bigint): number {
  return c === ZERO ? 0 : Number(c);
}

export function toCents(amount: number): number {
  if (!Number.isFinite(amount)) return Number.NaN;
  const { m, e } = toExact(amount);
  return centsNumber(scaleRounded(m, e + 2));
}

export function fromCents(cents: number): number {
  return cents === 0 ? 0 : cents / 100;
}

export function roundMoney(amount: number, currency?: string | null): number {
  void currency;
  return fromCents(toCents(amount));
}

export function sumMoney(amounts: Iterable<number>): number {
  const parts: ExactDecimal[] = [];
  for (const a of amounts) {
    if (!Number.isFinite(a)) return Number.NaN;
    parts.push(toExact(a));
  }
  if (parts.length === 0) return 0;
  const e = Math.min(...parts.map((p) => p.e));
  let total = ZERO;
  for (const p of parts) total += p.m * TEN ** BigInt(p.e - e);
  return fromCents(centsNumber(scaleRounded(total, e + 2)));
}

export function subtractMoney(a: number, b: number): number {
  return fromCents(toCents(a) - toCents(b));
}

export function moneyEquals(a: number, b: number): boolean {
  return toCents(a) === toCents(b);
}

export function lineAmount(quantity: number, unitPrice: number): number {
  if (!Number.isFinite(quantity) || !Number.isFinite(unitPrice)) return Number.NaN;
  const q = toExact(quantity);
  const p = toExact(unitPrice);
  return fromCents(centsNumber(scaleRounded(q.m * p.m, q.e + p.e + 2)));
}

export interface TotalCents {
  cents: number;
  settleCents: number;
  maxCents: number;
}

export function readTotalCents(total: number): TotalCents {
  const cents = toCents(total);
  const legacy = Number.isFinite(cents) && fromCents(cents) !== total ? Math.round(total * 100) : cents;
  const positive = [cents, legacy].filter((c) => c > 0);
  return {
    cents,
    settleCents: positive.length > 0 ? Math.min(...positive) : Number.POSITIVE_INFINITY,
    maxCents: Math.max(cents, legacy),
  };
}

export function remainingMoney(total: number, paid: number): number {
  const t = readTotalCents(total);
  const p = toCents(paid);
  if (p >= t.settleCents) return 0;
  return fromCents(Math.max(0, t.cents - p));
}

export function overpaidMoney(total: number, paid: number): number {
  const t = readTotalCents(total);
  const p = toCents(paid);
  return p > t.maxCents ? fromCents(p - t.maxCents) : 0;
}

export function percentOf(amount: number, rate: number): number {
  return fromCents(percentOfCents(toCents(amount), rate));
}

function percentOfCents(cents: number, rate: number): number {
  if (!Number.isFinite(cents) || !Number.isFinite(rate)) return Number.NaN;
  const r = toExact(rate);
  return centsNumber(scaleRounded(BigInt(cents) * r.m, r.e - 2));
}

export interface DocumentAmountsInput {
  lines: number[];
  taxRate?: number | null;
  discountType?: string | null;
  discountValue?: number | null;
}

export interface DocumentAmounts {
  lineTotals: number[];
  subtotal: number;
  taxAmount: number;
  discountAmount: number;
  total: number;
}

export function computeDocumentAmounts(input: DocumentAmountsInput): DocumentAmounts {
  const lineCents = input.lines.map(toCents);
  const subtotalCents = lineCents.reduce((s, c) => s + c, 0);
  const taxCents = input.taxRate ? percentOfCents(subtotalCents, input.taxRate) : 0;
  let discountCents = 0;
  if (input.discountType === 'PERCENT' && input.discountValue) {
    discountCents = percentOfCents(subtotalCents, input.discountValue);
  } else if (input.discountType === 'FIXED' && input.discountValue) {
    discountCents = toCents(input.discountValue);
  }
  return {
    lineTotals: lineCents.map(fromCents),
    subtotal: fromCents(subtotalCents),
    taxAmount: fromCents(taxCents),
    discountAmount: fromCents(discountCents),
    total: fromCents(subtotalCents + taxCents - discountCents),
  };
}
