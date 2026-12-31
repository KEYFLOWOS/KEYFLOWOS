/**
 * UH-01 / Component C4 — Exact Integer-Cent Money Parser & CSV Formula Neutralizer.
 *
 * Aligns with KEYFLOWOS E05 integer-cent arithmetic (`invoice-balance.ts`, D-13):
 * - Zero IEEE-754 floating-point drift (parses exact decimal digits via BigInt)
 * - Zero third-party dependencies, zero LLM calls
 * - Fails closed on non-finite values, multiple decimals, formula payloads, or safe-int overflow
 */

const ZERO = BigInt(0);
const ONE = BigInt(1);
const TWO = BigInt(2);
const TEN = BigInt(10);
const MAX_SAFE = BigInt(Number.MAX_SAFE_INTEGER);

export interface ParseMoneyOptions {
  /**
   * Decimal separator convention. Default '.' (standard ISO/OFX/Caribbean CSV).
   * Pass ',' for SWIFT MT940 amounts where comma is always the decimal separator.
   */
  readonly decimalSeparator?: '.' | ',';
  /**
   * Optional ISO 4217 currency code (e.g. 'TTD', 'USD', 'JPY', 'KWD').
   * Used by `parseMoneyToMinorUnits` to apply normative 0/2/3 decimal exponents.
   */
  readonly currency?: string | null;
}

/**
 * Normative ISO 4217 minor-unit decimal exponents for currencies that differ from
 * the default 2-decimal convention (e.g. TTD, USD, EUR, GBP, JMD, BBD, XCD = 2).
 */
export const ISO_4217_MINOR_UNITS: Readonly<Record<string, 0 | 2 | 3>> = Object.freeze({
  // 0-decimal currencies
  BIF: 0,
  CLP: 0,
  DJF: 0,
  GNF: 0,
  ISK: 0,
  JPY: 0,
  KMF: 0,
  KRW: 0,
  PYG: 0,
  RWF: 0,
  UGX: 0,
  VND: 0,
  VUV: 0,
  XAF: 0,
  XOF: 0,
  XPF: 0,
  // 3-decimal currencies
  BHD: 3,
  IQD: 3,
  JOD: 3,
  KWD: 3,
  LYD: 3,
  OMR: 3,
  TND: 3,
});

/** Returns the normative ISO 4217 minor-unit exponent (`0`, `2`, or `3`) for a currency code. */
export function getCurrencyExponent(currency?: string | null): 0 | 2 | 3 {
  if (!currency) return 2;
  const code = currency.trim().toUpperCase();
  return ISO_4217_MINOR_UNITS[code] ?? 2;
}

function scaleRoundedHalfAway(m: bigint, shift: number): bigint {
  if (shift >= 0) return m * TEN ** BigInt(shift);
  const d = TEN ** BigInt(-shift);
  const q = m / d;
  const r = m % d;
  const absR = r < ZERO ? -r : r;
  if (absR * TWO >= d) {
    return m < ZERO ? q - ONE : q + ONE;
  }
  return q;
}

/**
 * Parses a currency/decimal string or finite number into exact integer cents.
 * Returns `null` on blank, malformed, formula-like, or non-finite input.
 */
export function parseMoneyToMinorUnits(
  raw: string | number | null | undefined,
  opts: ParseMoneyOptions = {},
): number | null {
  const exponent = getCurrencyExponent(opts.currency);
  if (raw === null || raw === undefined) return null;

  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) return null;
    const [coeff, exp] = String(raw).split('e');
    const neg = coeff.startsWith('-');
    const digits = neg ? coeff.slice(1) : coeff;
    const dot = digits.indexOf('.');
    const whole = dot < 0 ? digits : digits.slice(0, dot) + digits.slice(dot + 1);
    if (!/^\d+$/.test(whole)) return null;
    const scale = (exp ? Number(exp) : 0) - (dot < 0 ? 0 : digits.length - dot - 1);
    const m = neg ? -BigInt(whole) : BigInt(whole);
    const minor = scaleRoundedHalfAway(m, scale + exponent);
    if (minor > MAX_SAFE || minor < -MAX_SAFE) return null;
    return minor === ZERO ? 0 : Number(minor);
  }

  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Reject spreadsheet formulas / code injection immediately.
  if (/^[=@\t\r]/.test(trimmed)) return null;

  let s = trimmed;
  let sign = 1;

  // Strip trailing ISO currency code or CR/DR indicator first so formats like
  // "(100.00) DR" or "100.00 DR" normalize cleanly before parentheses/sign parsing.
  let hasDebitSuffix = false;
  const currencyTokenRe = /(?:TTD|USD|GBP|EUR|CAD|JMD|BBD|XCD|JPY|KRW|VND|KWD|BHD|OMR|JOD|CR|DR)$/i;
  s = s.trimEnd().replace(currencyTokenRe, (match) => {
    const token = match.toUpperCase();
    if (token === 'DR') hasDebitSuffix = true;
    return '';
  }).trimEnd();

  // Accounting parentheses e.g. "(1,250.75)", "(TT$50.00)", or "(100.00) DR"
  let hasParensNeg = false;
  if (s.startsWith('(') && s.endsWith(')')) {
    hasParensNeg = true;
    sign *= -1;
    s = s.slice(1, -1).trim();
  }

  // Strip common ISO currency codes and currency symbols (prefix or trailing inside parens).
  const prefixCurrencyRe = /^(?:TT\$|US\$|CA\$|AU\$|EC\$|JM\$|BB\$|TTD|USD|GBP|EUR|CAD|JMD|BBD|XCD|JPY|KRW|VND|KWD|BHD|OMR|JOD|[$£€¥₩])/i;
  s = s.replace(prefixCurrencyRe, '').trimStart();
  s = s.trimEnd().replace(currencyTokenRe, (match) => {
    const token = match.toUpperCase();
    if (token === 'DR') hasDebitSuffix = true;
    return '';
  }).trimEnd();

  // Leading or trailing sign
  let hasExplicitMinus = hasParensNeg;
  if (s.startsWith('-')) {
    hasExplicitMinus = true;
    sign *= -1;
    s = s.slice(1).trim();
  } else if (s.startsWith('+')) {
    s = s.slice(1).trim();
  }
  if (s.endsWith('-')) {
    hasExplicitMinus = true;
    sign *= -1;
    s = s.slice(0, -1).trim();
  }
  // Apply DR suffix as negative without double-negating an already negative amount
  // (e.g. "-100.00 DR" -> -10000, "(100.00) DR" -> -10000).
  if (hasDebitSuffix && !hasExplicitMinus && sign > 0) {
    sign = -1;
  }

  // Re-strip currency code or symbol if it appeared after the minus sign (e.g. "-TT$120.50", "-USD 64305.68")
  s = s.replace(new RegExp(`${prefixCurrencyRe.source}\\s*`, 'i'), '');

  const decimalSep = opts.decimalSeparator ?? '.';
  if (decimalSep === ',') {
    // MT940 style: optional '.' thousands, ',' decimal separator.
    s = s.replace(/\./g, '').replace(/\s+/g, '');
    if (!/^\d+(?:,\d*)?$/.test(s)) return null;
    s = s.replace(',', '.');
  } else {
    // Standard style: ',' thousands separator, '.' decimal separator.
    s = s.replace(/,/g, '').replace(/\s+/g, '');
    if (!/^\d+(?:\.\d*)?$/.test(s)) return null;
  }

  const dot = s.indexOf('.');
  const intPart = dot < 0 ? s : s.slice(0, dot);
  const fracPart = dot < 0 ? '' : s.slice(dot + 1);
  if (!intPart) return null;

  const combined = BigInt(intPart + fracPart);
  const signed = sign < 0 ? -combined : combined;
  const minor = scaleRoundedHalfAway(signed, exponent - fracPart.length);
  if (minor > MAX_SAFE || minor < -MAX_SAFE) return null;
  return minor === ZERO ? 0 : Number(minor);
}

/**
 * Parses a currency/decimal string or finite number into exact integer cents (2-decimal).
 * Returns `null` on blank, malformed, formula-like, or non-finite input.
 */
export function parseMoneyToCents(
  raw: string | number | null | undefined,
  opts: ParseMoneyOptions = {},
): number | null {
  return parseMoneyToMinorUnits(raw, { ...opts, currency: 'USD' });
}

/**
 * Formats exact integer minor units according to ISO 4217 currency precision
 * (e.g. JPY 1500 -> "1500", USD -125075 -> "-1250.75", KWD 12345 -> "12.345").
 */
export function formatMinorUnits(minorUnits: number, currency?: string | null): string {
  if (!Number.isSafeInteger(minorUnits)) {
    throw new Error(`INVALID_MINOR_UNITS_VALUE: ${String(minorUnits)}`);
  }
  const exponent = getCurrencyExponent(currency);
  const neg = minorUnits < 0;
  const abs = Math.abs(minorUnits);
  if (exponent === 0) {
    return `${neg ? '-' : ''}${abs}`;
  }
  const factor = 10 ** exponent;
  const whole = Math.floor(abs / factor);
  const frac = String(abs % factor).padStart(exponent, '0');
  return `${neg ? '-' : ''}${whole}.${frac}`;
}

/**
 * Formats integer cents to an exact 2-decimal string (e.g. -125075 -> "-1250.75").
 */
export function formatCents(cents: number): string {
  if (!Number.isSafeInteger(cents)) {
    throw new Error(`INVALID_CENTS_VALUE: ${String(cents)}`);
  }
  return formatMinorUnits(cents, 'USD');
}

/**
 * Neutralizes CSV/Excel DDE & formula injection in untrusted text cells
 * (`=CMD|...`, `+1+1`, `@SUM(...)`, `\t=...`, `-CMD|...`, `-SUM(...)`)
 * by prefixing a literal single quote while leaving ordinary bank memos untouched.
 */
export function sanitizeSpreadsheetCell(raw: string): string {
  if (!raw) return raw;
  const strippedLeadingCtrl = raw.replace(/^[\t\r\n]+/, (m) => `'${m}`);
  if (strippedLeadingCtrl !== raw) return strippedLeadingCtrl;

  const first = raw[0];
  if (first === '=' || first === '+' || first === '@') {
    return `'${raw}`;
  }
  // Neutralize '-' when followed by spreadsheet formula syntax (not plain negative numbers or spaced dashes)
  if (first === '-' && /^-(?:[A-Za-z_][A-Za-z0-9_.]*[|(]|[0-9.]+[+\-*/^])/.test(raw)) {
    return `'${raw}`;
  }
  return raw;
}
