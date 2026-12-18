/**
 * Exact BigInt decimal money arithmetic (half away from zero to cents).
 *
 * Lives in `core/finance/` so any domain module (`payroll`, `site`, `finance`,
 * `reports`, `commerce`) can perform exact monetary rounding, multiplication,
 * percentage, and summation without introducing cross-module DAG edges or
 * IEEE-754 binary floating-point drift (e.g. `(1.005).toFixed(2) === "1.00"`).
 */

interface ExactDecimal {
  m: bigint;
  e: number;
}

const TEN = BigInt(10);
const TWO = BigInt(2);
const ZERO = BigInt(0);
const ONE = BigInt(1);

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

function scaleRounded(m: bigint, shift: number): bigint {
  if (shift >= 0) return m * TEN ** BigInt(shift);
  const d = TEN ** BigInt(-shift);
  const q = m / d;
  const r = m % d;
  const abs = r < ZERO ? -r : r;
  if (abs * TWO >= d) return m < ZERO ? q - ONE : q + ONE;
  return q;
}

function centsNumber(c: bigint): number {
  return c === ZERO ? 0 : Number(c);
}

export function exactToCents(amount: number): number {
  if (!Number.isFinite(amount)) return Number.NaN;
  const { m, e } = toExact(amount);
  return centsNumber(scaleRounded(m, e + 2));
}

export function exactFromCents(cents: number): number {
  return cents === 0 ? 0 : cents / 100;
}

/** Round to 2 decimal places half away from zero on the exact decimal value. */
export function exactRoundMoney(amount: number): number {
  return exactFromCents(exactToCents(amount));
}

/** Exact decimal sum rounded once to cents. */
export function exactSumMoney(amounts: Iterable<number>): number {
  const parts: ExactDecimal[] = [];
  for (const a of amounts) {
    if (!Number.isFinite(a)) return Number.NaN;
    parts.push(toExact(a));
  }
  if (parts.length === 0) return 0;
  const e = Math.min(...parts.map((p) => p.e));
  let total = ZERO;
  for (const p of parts) total += p.m * TEN ** BigInt(p.e - e);
  return exactFromCents(centsNumber(scaleRounded(total, e + 2)));
}

/** Exact subtraction in cents (`a - b`). */
export function exactSubtractMoney(a: number, b: number): number {
  return exactFromCents(exactToCents(a) - exactToCents(b));
}

/** Exact decimal product `a * b` rounded half away from zero to cents. */
export function exactMultiplyMoney(a: number, b: number): number {
  if (!Number.isFinite(a) || !Number.isFinite(b)) return Number.NaN;
  const ea = toExact(a);
  const eb = toExact(b);
  return exactFromCents(centsNumber(scaleRounded(ea.m * eb.m, ea.e + eb.e + 2)));
}

/** Exact `rate` percent of `amount` rounded half away from zero to cents. */
export function exactPercentOf(amount: number, ratePercent: number): number {
  if (!Number.isFinite(amount) || !Number.isFinite(ratePercent)) return Number.NaN;
  const ea = toExact(amount);
  const er = toExact(ratePercent);
  return exactFromCents(centsNumber(scaleRounded(ea.m * er.m, ea.e + er.e)));
}
