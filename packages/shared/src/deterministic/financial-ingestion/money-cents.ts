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
export function parseMoneyToCents(
  raw: string | number | null | undefined,
  opts: ParseMoneyOptions = {},
): number | null {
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
    const cents = scaleRoundedHalfAway(m, scale + 2);
    if (cents > MAX_SAFE || cents < -MAX_SAFE) return null;
    return cents === ZERO ? 0 : Number(cents);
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
  s = s.trimEnd().replace(/(?:TTD|USD|GBP|EUR|CAD|JMD|BBD|XCD|CR|DR)$/i, (match) => {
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
  s = s.replace(/^(?:TT\$|US\$|CA\$|AU\$|EC\$|JM\$|BB\$|TTD|USD|GBP|EUR|CAD|JMD|BBD|XCD|[$£€])/i, '').trimStart();
  s = s.trimEnd().replace(/(?:TTD|USD|GBP|EUR|CAD|JMD|BBD|XCD|CR|DR)$/i, (match) => {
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
  s = s.replace(/^(?:TT\$|US\$|CA\$|AU\$|EC\$|JM\$|BB\$|TTD|USD|GBP|EUR|CAD|JMD|BBD|XCD|[$£€])\s*/i, '');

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
  const cents = scaleRoundedHalfAway(signed, 2 - fracPart.length);
  if (cents > MAX_SAFE || cents < -MAX_SAFE) return null;
  return cents === ZERO ? 0 : Number(cents);
}

/**
 * Formats integer cents to an exact 2-decimal string (e.g. -125075 -> "-1250.75").
 */
export function formatCents(cents: number): string {
  if (!Number.isSafeInteger(cents)) {
    throw new Error(`INVALID_CENTS_VALUE: ${String(cents)}`);
  }
  const neg = cents < 0;
  const abs = Math.abs(cents);
  const whole = Math.floor(abs / 100);
  const frac = String(abs % 100).padStart(2, '0');
  return `${neg ? '-' : ''}${whole}.${frac}`;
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
