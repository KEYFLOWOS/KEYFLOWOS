/**
 * LC-D41 Wave 6 (EG-018 / M01 & M04): Exact Fixed-Scale Money Math & Double-Entry Ledger Invariants.
 *
 * Eliminates IEEE-754 floating-point drift (`0.1 + 0.2 !== 0.3`) across money-touching
 * modules by operating strictly in integer minor units (scale = 10^4 = 0.0001 precision,
 * matching Prisma `Decimal(18, 4)`), and verifies double-entry trial balances deterministically.
 *
 * Zero third-party dependencies. Zero LLM calls.
 */

export const MONEY_SCALE = 10_000n;
export const MONEY_SCALE_DIGITS = 4;

/**
 * Parses a decimal string or finite number into exact fixed-scale BigInt units (scale 10^4).
 * Rejects NaN, Infinity, malformed strings, or precision exceeding 4 decimal places unless truncated explicitly.
 */
export function parseMoneyToScaled(value: string | number | bigint): bigint {
  if (typeof value === 'bigint') {
    return value * MONEY_SCALE;
  }
  const raw = typeof value === 'number' ? formatFiniteNumber(value) : String(value).trim();
  if (!/^-?\d+(?:\.\d+)?$/.test(raw)) {
    throw new Error(`Invalid monetary amount: "${String(value)}"`);
  }
  const negative = raw.startsWith('-');
  const unsigned = negative ? raw.slice(1) : raw;
  const [intPart, fracRaw = ''] = unsigned.split('.');
  if (fracRaw.length > MONEY_SCALE_DIGITS) {
    throw new Error(`Monetary amount exceeds ${MONEY_SCALE_DIGITS} decimal places: "${raw}"`);
  }
  const fracPadded = fracRaw.padEnd(MONEY_SCALE_DIGITS, '0');
  const scaled = BigInt(intPart) * MONEY_SCALE + BigInt(fracPadded);
  return negative ? -scaled : scaled;
}

function formatFiniteNumber(value: number): string {
  if (!Number.isFinite(value)) {
    throw new Error(`Non-finite monetary value: ${String(value)}`);
  }
  // Round to 4 decimal places cleanly when converting legacy Float columns
  return value.toFixed(MONEY_SCALE_DIGITS).replace(/\.?0+$/, '') || '0';
}

/**
 * Formats an exact fixed-scale BigInt (scale 10^4) back to canonical decimal string (`"123.4500"`).
 */
export function formatScaledMoney(scaled: bigint, decimals: 2 | 4 = 2): string {
  const negative = scaled < 0n;
  const abs = negative ? -scaled : scaled;
  const divisor = decimals === 2 ? 100n : 1n;
  // Half-up rounding when projecting 4dp -> 2dp
  const rounded = decimals === 2 ? (abs + 50n) / divisor : abs;
  const unitFactor = decimals === 2 ? 100n : MONEY_SCALE;
  const whole = rounded / unitFactor;
  const frac = (rounded % unitFactor).toString().padStart(decimals, '0');
  return `${negative ? '-' : ''}${whole.toString()}.${frac}`;
}

export interface LedgerEntryAmount {
  accountId: string;
  debit?: string | number | bigint | null;
  credit?: string | number | bigint | null;
}

export interface DoubleEntryVerification {
  balanced: boolean;
  totalDebitScaled: bigint;
  totalCreditScaled: bigint;
  imbalanceScaled: bigint;
  errors: string[];
}

/**
 * Deterministically validates a double-entry ledger journal batch in exact BigInt arithmetic:
 *   1. At least 2 lines
 *   2. Non-empty accountId on every line
 *   3. Non-negative debit/credit amounts
 *   4. Strict debit XOR credit per line (one positive side, other zero)
 *   5. Exact balance: sum(debit) === sum(credit) with ZERO float drift
 */
export function verifyDoubleEntryBalance(entries: readonly LedgerEntryAmount[]): DoubleEntryVerification {
  const errors: string[] = [];
  if (!Array.isArray(entries) || entries.length < 2) {
    errors.push('Double-entry posting requires at least 2 ledger lines');
    return {
      balanced: false,
      totalDebitScaled: 0n,
      totalCreditScaled: 0n,
      imbalanceScaled: 0n,
      errors,
    };
  }

  let totalDebit = 0n;
  let totalCredit = 0n;

  for (let i = 0; i < entries.length; i++) {
    const line = entries[i];
    if (!line.accountId || !line.accountId.trim()) {
      errors.push(`Line ${i}: accountId is required`);
    }
    let dr: bigint;
    let cr: bigint;
    try {
      dr = line.debit == null ? 0n : parseMoneyToScaled(line.debit);
      cr = line.credit == null ? 0n : parseMoneyToScaled(line.credit);
    } catch (err) {
      errors.push(`Line ${i}: ${err instanceof Error ? err.message : String(err)}`);
      continue;
    }
    if (dr < 0n || cr < 0n) {
      errors.push(`Line ${i}: debit and credit amounts must be non-negative`);
    }
    if ((dr > 0n && cr > 0n) || (dr === 0n && cr === 0n)) {
      errors.push(`Line ${i}: exactly one of debit or credit must be > 0`);
    }
    totalDebit += dr;
    totalCredit += cr;
  }

  const imbalance = totalDebit - totalCredit;
  if (imbalance !== 0n) {
    errors.push(
      `Unbalanced journal entry: debit=${formatScaledMoney(totalDebit, 4)} credit=${formatScaledMoney(totalCredit, 4)} diff=${formatScaledMoney(imbalance, 4)}`,
    );
  }

  return {
    balanced: errors.length === 0,
    totalDebitScaled: totalDebit,
    totalCreditScaled: totalCredit,
    imbalanceScaled: imbalance,
    errors,
  };
}

/**
 * Deterministic penny-exact proportional allocation (largest-remainder method).
 * Guarantees `sum(allocations) === totalScaled` with ZERO lost cents.
 */
export function allocateProportionally(
  totalScaled: bigint,
  weights: readonly bigint[],
): bigint[] {
  if (!Array.isArray(weights) || weights.length === 0) {
    throw new Error('allocateProportionally requires at least one weight');
  }
  let weightSum = 0n;
  for (const w of weights) {
    if (w < 0n) throw new Error('Allocation weights must be non-negative');
    weightSum += w;
  }
  if (weightSum === 0n) {
    throw new Error('Allocation weight sum must be positive');
  }

  const negative = totalScaled < 0n;
  const absTotal = negative ? -totalScaled : totalScaled;

  const floors: bigint[] = [];
  const remainders: Array<{ index: number; rem: bigint }> = [];
  let allocated = 0n;

  for (let i = 0; i < weights.length; i++) {
    const num = absTotal * weights[i];
    const q = num / weightSum;
    const rem = num % weightSum;
    floors.push(q);
    remainders.push({ index: i, rem });
    allocated += q;
  }

  let leftover = absTotal - allocated;
  remainders.sort((a, b) => {
    if (b.rem !== a.rem) return b.rem > a.rem ? 1 : -1;
    return a.index - b.index;
  });

  for (let i = 0; leftover > 0n && i < remainders.length; i++, leftover -= 1n) {
    floors[remainders[i].index] += 1n;
  }

  return negative ? floors.map((v) => -v) : floors;
}
