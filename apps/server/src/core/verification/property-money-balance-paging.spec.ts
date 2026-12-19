import { describe, expect, it } from 'vitest';
import { invoiceBalanceOfStoredRows } from '@keyflow/shared';
import {
  computeDocumentAmounts,
  fromCents,
  lineAmount,
  moneyEquals,
  overpaidMoney,
  percentOf,
  remainingMoney,
  roundMoney,
  subtractMoney,
  sumMoney,
  toCents,
} from '../../modules/commerce/money';
import {
  balanceOfStoredRows,
  computeBalance,
  creditAwareBalance,
  type PaymentLike,
} from '../../modules/commerce/invoice-workflow.service';
import { SeededPrng } from './deterministic-sim';

/**
 * RR-PROPERTY-TESTS-MONEY (D-405(a)):
 *
 * Fixed-seed generative property tests covering:
 *   1. Integer-cents money arithmetic (`apps/server/src/modules/commerce/money.ts`)
 *   2. Invoice remaining balance & credit-aware balance
 *      (`invoice-workflow.service.ts` + `@keyflow/shared/invoice-balance`)
 *   3. Total order & page-partition completeness of paged lists (multi-key tie-break
 *      and keyset paging under concurrent boundary deletion)
 *
 * Every section includes an explicit negative control proving the generative
 * property harness catches regressions (float rounding drift, naive balance
 * arithmetic, single-key non-total-order tie drops, and cursor-delete truncation).
 */

const FIXED_SEED = 0x20261219;

interface PropertyResult<T> {
  readonly passed: boolean;
  readonly trials: number;
  readonly counterExample?: { readonly trial: number; readonly input: T; readonly reason: string };
}

function checkProperty<T>(
  seed: number,
  trials: number,
  generate: (prng: SeededPrng, trial: number) => T,
  predicate: (input: T) => string | null,
): PropertyResult<T> {
  const prng = new SeededPrng(seed);
  for (let trial = 0; trial < trials; trial += 1) {
    const input = generate(prng, trial);
    const failure = predicate(input);
    if (failure !== null) {
      return { passed: false, trials: trial + 1, counterExample: { trial, input, reason: failure } };
    }
  }
  return { passed: true, trials };
}

function assertProperty<T>(
  seed: number,
  trials: number,
  generate: (prng: SeededPrng, trial: number) => T,
  predicate: (input: T) => string | null,
): void {
  const result = checkProperty(seed, trials, generate, predicate);
  if (!result.passed && result.counterExample) {
    const { trial, input, reason } = result.counterExample;
    throw new Error(
      `Property failed on seed=0x${seed.toString(16)} trial=${trial}: ${reason}\n` +
        `Counter-example: ${JSON.stringify(input)}`,
    );
  }
  expect(result.passed).toBe(true);
}

describe('RR-PROPERTY-TESTS-MONEY — Seeded Generative Properties (Money, Invoice Balance, Paged Order)', () => {
  // =========================================================================
  // 1. Integer-Cents Money Arithmetic
  // =========================================================================
  describe('1. Integer-cents money arithmetic properties', () => {
    it('bijection, sign symmetry, and no negative zero across 2,500 random cent values', () => {
      assertProperty(
        FIXED_SEED ^ 0x1001,
        2_500,
        (prng) => prng.nextInt(-100_000_000, 100_000_000),
        (cents) => {
          const d = fromCents(cents);
          if (toCents(d) !== cents) return `round-trip failed: fromCents(${cents})=${d} -> ${toCents(d)}`;
          if (toCents(-d) !== -cents) return `sign symmetry failed for ${cents}`;
          if (roundMoney(d) !== d) return `roundMoney not idempotent for ${d}`;
          if (Object.is(d, -0)) return `negative zero emitted for ${cents}`;
          return null;
        },
      );
    });

    it('sumMoney is permutation-invariant, exact in cents, and invertible by subtractMoney (1,500 trials)', () => {
      assertProperty(
        FIXED_SEED ^ 0x1002,
        1_500,
        (prng) => {
          const len = prng.nextInt(1, 25);
          const centsList: number[] = [];
          for (let i = 0; i < len; i += 1) {
            centsList.push(prng.nextInt(-500_000, 500_000));
          }
          const shuffled = prng.shuffle(centsList);
          return { centsList, shuffled };
        },
        ({ centsList, shuffled }) => {
          const amounts = centsList.map(fromCents);
          const shuffledAmounts = shuffled.map(fromCents);
          const expectedCents = centsList.reduce((acc, c) => acc + c, 0);
          const s1 = sumMoney(amounts);
          const s2 = sumMoney(shuffledAmounts);

          if (toCents(s1) !== expectedCents) {
            return `sumMoney cents drift: got ${toCents(s1)}, expected ${expectedCents}`;
          }
          if (!moneyEquals(s1, s2)) {
            return `sumMoney not permutation-invariant: ${s1} !== ${s2}`;
          }
          const head = amounts[0];
          const tailSum = sumMoney(amounts.slice(1));
          if (!moneyEquals(subtractMoney(s1, tailSum), head)) {
            return `subtractMoney failed to invert sumMoney: ${s1} - ${tailSum} !== ${head}`;
          }
          return null;
        },
      );
    });

    it('half-away-from-zero midpoint rounding holds on exact .xx5 decimal traps (1,500 trials)', () => {
      assertProperty(
        FIXED_SEED ^ 0x1003,
        1_500,
        (prng) => {
          const sign = prng.chance(0.5) ? 1 : -1;
          const wholeCents = prng.nextInt(0, 100_000);
          // Construct exact decimal "<whole>.<dd>5" via string parsing
          const dollars = Math.floor(wholeCents / 100);
          const remCents = wholeCents % 100;
          const decimalStr = `${sign < 0 ? '-' : ''}${dollars}.${String(remCents).padStart(2, '0')}5`;
          return { sign, wholeCents, value: Number(decimalStr), decimalStr };
        },
        ({ sign, wholeCents, value, decimalStr }) => {
          const expectedCents = sign * (wholeCents + 1);
          const actual = toCents(value);
          if (actual !== expectedCents) {
            return `midpoint rounding broke for ${decimalStr}: got ${actual}, expected ${expectedCents}`;
          }
          return null;
        },
      );
    });

    it('computeDocumentAmounts satisfies exact cent conservation: total === subtotal + tax - discount (1,500 trials)', () => {
      assertProperty(
        FIXED_SEED ^ 0x1004,
        1_500,
        (prng) => {
          const lineCount = prng.nextInt(1, 12);
          const lines: number[] = [];
          for (let i = 0; i < lineCount; i += 1) {
            const qty = prng.nextInt(1, 25);
            const unitPrice = prng.nextInt(1, 25_000) / 100;
            lines.push(lineAmount(qty, unitPrice));
          }
          const taxRate = prng.pick([0, 7.5, 10, 12.5, 15, 17.5]);
          const discountType = prng.pick([null, 'PERCENT', 'FIXED']);
          const discountValue =
            discountType === 'PERCENT'
              ? prng.pick([0, 5, 10, 12.5, 25])
              : discountType === 'FIXED'
                ? fromCents(prng.nextInt(0, 5_000))
                : null;
          return { lines, taxRate, discountType, discountValue };
        },
        (input) => {
          const doc = computeDocumentAmounts(input);
          const subCents = doc.lineTotals.reduce((acc, v) => acc + toCents(v), 0);
          if (toCents(doc.subtotal) !== subCents) {
            return `subtotal drift: ${toCents(doc.subtotal)} !== ${subCents}`;
          }
          const expectedTax = input.taxRate ? toCents(percentOf(doc.subtotal, input.taxRate)) : 0;
          if (toCents(doc.taxAmount) !== expectedTax) {
            return `taxAmount drift: ${toCents(doc.taxAmount)} !== ${expectedTax}`;
          }
          const expectedTotal = subCents + toCents(doc.taxAmount) - toCents(doc.discountAmount);
          if (toCents(doc.total) !== expectedTotal) {
            return `total conservation violated: ${toCents(doc.total)} !== ${expectedTotal}`;
          }
          return null;
        },
      );
    });

    it('NEGATIVE CONTROL: catches float rounding regression (naive Math.round(x * 100) and binary float sum)', () => {
      // A naive implementation that multiplies IEEE-754 floats by 100 fails on
      // midpoints such as 1.005 (1.005 * 100 === 100.49999999999999 -> 100 instead of 101).
      const naiveToCents = (x: number): number => Math.round(x * 100);
      const midpointResult = checkProperty(
        FIXED_SEED ^ 0x1003,
        500,
        (prng) => {
          const wholeCents = prng.nextInt(0, 5_000);
          const dollars = Math.floor(wholeCents / 100);
          const remCents = wholeCents % 100;
          const decimalStr = `${dollars}.${String(remCents).padStart(2, '0')}5`;
          return { wholeCents, value: Number(decimalStr), decimalStr };
        },
        ({ wholeCents, value, decimalStr }) => {
          const actual = naiveToCents(value);
          return actual === wholeCents + 1
            ? null
            : `float rounding regression on ${decimalStr}: got ${actual}, expected ${wholeCents + 1}`;
        },
      );
      expect(midpointResult.passed).toBe(false);
      expect(midpointResult.counterExample?.reason).toContain('float rounding regression');

      // Naive binary float addition drifts on repeating decimals like 0.1 + 0.2 !== 0.3
      const floatSumResult = checkProperty(
        FIXED_SEED ^ 0x1005,
        500,
        (prng) => [fromCents(prng.nextInt(1, 500)), fromCents(prng.nextInt(1, 500)), fromCents(prng.nextInt(1, 500))],
        (xs) => {
          const naiveSum = xs.reduce((a, b) => a + b, 0);
          const exactSum = sumMoney(xs);
          return naiveSum === exactSum ? null : `float sum drift: ${naiveSum} !== ${exactSum}`;
        },
      );
      expect(floatSumResult.passed).toBe(false);
      expect(floatSumResult.counterExample?.reason).toContain('float sum drift');
    });
  });

  // =========================================================================
  // 2. Invoice Remaining Balance & Credit-Aware Balance
  // =========================================================================
  describe('2. Invoice remaining balance properties', () => {
    interface BalanceTrial {
      readonly total: number;
      readonly rows: Array<{ amount: number; status: string }>;
      readonly shuffledRows: Array<{ amount: number; status: string }>;
      readonly credited: number;
    }

    function generateBalanceTrial(prng: SeededPrng): BalanceTrial {
      const totalCents = prng.nextInt(1, 500_000);
      const total = fromCents(totalCents);
      const rowCount = prng.nextInt(0, 14);
      const rows: Array<{ amount: number; status: string }> = [];
      for (let i = 0; i < rowCount; i += 1) {
        const status = prng.pick(['SUCCESSFUL', 'REFUNDED', 'PENDING', 'FAILED']);
        const rawCents = prng.nextInt(1, Math.max(100, Math.floor(totalCents / 2)));
        // Mix V1-29 negative REFUNDED rows and legacy positive REFUNDED rows
        const amount =
          status === 'REFUNDED' && prng.chance(0.7) ? fromCents(-rawCents) : fromCents(rawCents);
        rows.push({ amount, status });
      }
      const credited = fromCents(prng.nextInt(0, totalCents + 10_000));
      return { total, rows, shuffledRows: prng.shuffle(rows), credited };
    }

    it('conservation, non-negative remaining, order invariance, PENDING/FAILED neutrality, and server/shared parity (1,500 trials)', () => {
      assertProperty(FIXED_SEED ^ 0x2001, 1_500, generateBalanceTrial, ({ total, rows, shuffledRows, credited }) => {
        const serverBal = balanceOfStoredRows(total, rows);
        const shuffledBal = balanceOfStoredRows(total, shuffledRows);
        const sharedBal = invoiceBalanceOfStoredRows(total, rows);

        // 1. Server vs @keyflow/shared parity
        if (
          serverBal.total !== sharedBal.total ||
          serverBal.paid !== sharedBal.paid ||
          serverBal.refunded !== sharedBal.refunded ||
          serverBal.net !== sharedBal.net ||
          serverBal.remaining !== sharedBal.remaining ||
          serverBal.isFullyPaid !== sharedBal.isFullyPaid ||
          serverBal.isOverpaid !== sharedBal.isOverpaid
        ) {
          return `server/shared balance mismatch: server=${JSON.stringify(serverBal)} shared=${JSON.stringify(sharedBal)}`;
        }

        // 2. Permutation invariance
        if (
          serverBal.paid !== shuffledBal.paid ||
          serverBal.refunded !== shuffledBal.refunded ||
          serverBal.net !== shuffledBal.net ||
          serverBal.remaining !== shuffledBal.remaining
        ) {
          return `balance not permutation-invariant`;
        }

        // 3. Exact cent conservation
        const paidCents = toCents(serverBal.paid);
        const refundedCents = toCents(serverBal.refunded);
        const netCents = toCents(serverBal.net);
        const totalCents = toCents(serverBal.total);
        const remCents = toCents(serverBal.remaining);

        if (netCents !== paidCents - refundedCents) {
          return `net !== paid - refunded (${netCents} !== ${paidCents} - ${refundedCents})`;
        }
        if (remCents < 0) return `negative remaining: ${remCents}`;
        if (remCents !== Math.max(0, totalCents - netCents)) {
          return `remaining conservation failed: ${remCents} !== max(0, ${totalCents} - ${netCents})`;
        }
        if (serverBal.isFullyPaid !== (netCents >= totalCents)) {
          return `isFullyPaid mismatch`;
        }
        if (serverBal.isOverpaid !== (netCents > totalCents)) {
          return `isOverpaid mismatch`;
        }
        if (toCents(remainingMoney(total, serverBal.net)) !== remCents) {
          return `remainingMoney helper disagrees with balanceOfStoredRows`;
        }
        const overCents = toCents(overpaidMoney(total, serverBal.net));
        if ((overCents > 0) !== serverBal.isOverpaid) {
          return `overpaidMoney disagrees with isOverpaid`;
        }

        // 4. PENDING and FAILED rows are strictly neutral
        const activeOnly = rows.filter((r) => r.status === 'SUCCESSFUL' || r.status === 'REFUNDED');
        const activeBal = balanceOfStoredRows(total, activeOnly);
        if (activeBal.net !== serverBal.net || activeBal.remaining !== serverBal.remaining) {
          return `PENDING/FAILED row altered balance`;
        }

        // 5. Credit-aware balance monotonicity and bounds
        const credBal = creditAwareBalance(serverBal, credited);
        if (credBal.remainingAfterCredit < 0) {
          return `negative remainingAfterCredit: ${credBal.remainingAfterCredit}`;
        }
        if (toCents(credBal.remainingAfterCredit) > remCents) {
          return `credit increased remaining balance: ${credBal.remainingAfterCredit} > ${serverBal.remaining}`;
        }
        return null;
      });
    });

    it('NEGATIVE CONTROL: catches naive balance evaluator that ignores REFUNDED rows', () => {
      const brokenBalance = (total: number, rows: PaymentLike[]) => {
        const paid = sumMoney(rows.filter((r) => r.status === 'SUCCESSFUL').map((r) => Number(r.amount) || 0));
        return Math.max(0, total - paid);
      };
      const res = checkProperty(FIXED_SEED ^ 0x2002, 500, generateBalanceTrial, ({ total, rows }) => {
        const canonical = computeBalance(total, rows).remaining;
        const broken = brokenBalance(total, rows);
        return moneyEquals(canonical, broken)
          ? null
          : `refund-ignoring balance regression: broken=${broken}, canonical=${canonical}`;
      });
      expect(res.passed).toBe(false);
      expect(res.counterExample?.reason).toContain('refund-ignoring balance regression');
    });
  });

  // =========================================================================
  // 3. Total Order & Completeness of Paged Lists
  // =========================================================================
  describe('3. Total order of paged lists properties', () => {
    interface PagedRow {
      readonly id: string;
      readonly sortKey: number;
    }

    /** Strict total order: `[{ sortKey: 'desc' }, { id: 'desc' }]` (canonical Prisma multi-key pattern). */
    function compareMultiKeyDesc(a: PagedRow, b: PagedRow): number {
      if (a.sortKey !== b.sortKey) return b.sortKey - a.sortKey;
      if (a.id === b.id) return 0;
      return a.id < b.id ? 1 : -1;
    }

    function generateTieHeavyDataset(prng: SeededPrng): { rows: PagedRow[]; pageSize: number } {
      const n = prng.nextInt(5, 60);
      // Small sortKey domain forces dense primary-key ties across page boundaries
      const buckets = prng.nextInt(1, Math.max(2, Math.floor(n / 3)));
      const rows: PagedRow[] = [];
      for (let i = 0; i < n; i += 1) {
        rows.push({
          id: `row_${String(i).padStart(4, '0')}`,
          sortKey: prng.nextInt(1, buckets),
        });
      }
      return { rows: prng.shuffle(rows), pageSize: prng.nextInt(1, 13) };
    }

    it('multi-key comparator satisfies strict weak/total-order axioms and partitions every page without drops or duplicates (1,000 trials)', () => {
      assertProperty(FIXED_SEED ^ 0x3001, 1_000, generateTieHeavyDataset, ({ rows, pageSize }) => {
        const sortedA = [...rows].sort(compareMultiKeyDesc);
        const sortedB = [...rows].reverse().sort(compareMultiKeyDesc);

        // 1. Permutation independence (unique total order)
        for (let i = 0; i < sortedA.length; i += 1) {
          if (sortedA[i].id !== sortedB[i].id) {
            return `total order depended on input permutation at index ${i}`;
          }
        }

        // 2. Strict antisymmetry & transitivity on consecutive triples
        for (let i = 0; i < sortedA.length; i += 1) {
          if (compareMultiKeyDesc(sortedA[i], sortedA[i]) !== 0) return `irreflexivity violated`;
          if (i + 1 < sortedA.length) {
            const c = compareMultiKeyDesc(sortedA[i], sortedA[i + 1]);
            const rev = compareMultiKeyDesc(sortedA[i + 1], sortedA[i]);
            if (!(c < 0 && rev > 0)) return `strict antisymmetry violated at ${i}`;
          }
          if (i + 2 < sortedA.length) {
            if (!(compareMultiKeyDesc(sortedA[i], sortedA[i + 2]) < 0)) {
              return `transitivity violated at ${i}`;
            }
          }
        }

        // 3. Multi-key keyset paging visits every row exactly once in total order
        const collected: PagedRow[] = [];
        let cursor: PagedRow | undefined;
        while (true) {
          const page = sortedA
            .filter((r) => (cursor ? compareMultiKeyDesc(r, cursor) > 0 : true))
            .slice(0, pageSize);
          if (page.length === 0) break;
          collected.push(...page);
          cursor = page[page.length - 1];
        }

        if (collected.length !== sortedA.length) {
          return `keyset paging length mismatch: ${collected.length} !== ${sortedA.length}`;
        }
        const seenIds = new Set(collected.map((r) => r.id));
        if (seenIds.size !== sortedA.length) return `keyset paging produced duplicates`;
        for (let i = 0; i < sortedA.length; i += 1) {
          if (collected[i].id !== sortedA[i].id) return `keyset order diverged at ${i}`;
        }
        return null;
      });
    });

    it('keyset id > afterId paging visits 100% of surviving rows even when the boundary row is deleted between pages (500 trials)', () => {
      assertProperty(
        FIXED_SEED ^ 0x3002,
        500,
        (prng) => {
          const n = prng.nextInt(4, 40);
          const ids = Array.from({ length: n }, (_, i) => `id_${String(i).padStart(4, '0')}`);
          const pageSize = prng.nextInt(1, Math.max(1, Math.floor(n / 2)));
          return { ids, pageSize };
        },
        ({ ids, pageSize }) => {
          const live = new Set(ids);
          const visited: string[] = [];
          let afterId: string | undefined;
          let deletedCount = 0;

          while (true) {
            const page = [...live]
              .sort()
              .filter((id) => (afterId === undefined ? true : id > afterId))
              .slice(0, pageSize);
            if (page.length === 0) break;
            visited.push(...page);
            afterId = page[page.length - 1];
            // Adversarial concurrent mutation: delete the boundary row before the next page
            if (live.size > 1 && live.delete(afterId)) {
              deletedCount += 1;
            }
          }

          const visitedSet = new Set(visited);
          if (visitedSet.size !== visited.length) return `duplicate row visited under boundary delete`;
          for (const survivor of live) {
            if (!visitedSet.has(survivor)) {
              return `surviving row ${survivor} dropped after ${deletedCount} boundary deletes`;
            }
          }
          return null;
        },
      );
    });

    it('NEGATIVE CONTROL: catches single-key non-total-order tie drop and Prisma cursor-delete truncation', () => {
      // (a) Single-key sort without `id` tie-breaker: when tie order flips between
      // page queries (as Postgres heap scans may do), offset paging drops/duplicates rows.
      const singleKeyResult = checkProperty(
        FIXED_SEED ^ 0x3003,
        300,
        generateTieHeavyDataset,
        ({ rows, pageSize }) => {
          const page1Pool = [...rows].sort((a, b) => b.sortKey - a.sortKey);
          const page2Pool = [...rows].reverse().sort((a, b) => b.sortKey - a.sortKey);
          const collected: PagedRow[] = [];
          for (let offset = 0, p = 0; offset < rows.length; offset += pageSize, p += 1) {
            const pool = p % 2 === 0 ? page1Pool : page2Pool;
            collected.push(...pool.slice(offset, offset + pageSize));
          }
          const unique = new Set(collected.map((r) => r.id));
          return unique.size === rows.length
            ? null
            : `single-key tie drop: ${unique.size}/${rows.length} unique rows collected`;
        },
      );
      expect(singleKeyResult.passed).toBe(false);
      expect(singleKeyResult.counterExample?.reason).toContain('single-key tie drop');

      // (b) Prisma `cursor: { id }, skip: 1` returns [] if the cursor row was deleted
      // between pages, truncating all remaining rows.
      const cursorDeleteResult = checkProperty(
        FIXED_SEED ^ 0x3004,
        200,
        (prng) => {
          const n = prng.nextInt(5, 30);
          const ids = Array.from({ length: n }, (_, i) => `id_${String(i).padStart(4, '0')}`);
          const pageSize = prng.nextInt(1, Math.floor(n / 2));
          return { ids, pageSize };
        },
        ({ ids, pageSize }) => {
          const live = new Set(ids);
          const visited: string[] = [];
          let cursorId: string | undefined;
          while (true) {
            const ordered = [...live].sort();
            let startIdx = 0;
            if (cursorId !== undefined) {
              const found = ordered.indexOf(cursorId);
              if (found < 0) break; // Prisma cursor missing -> empty page!
              startIdx = found + 1;
            }
            const page = ordered.slice(startIdx, startIdx + pageSize);
            if (page.length === 0) break;
            visited.push(...page);
            cursorId = page[page.length - 1];
            live.delete(cursorId);
          }
          const missing = [...live].filter((id) => !visited.includes(id));
          return missing.length === 0
            ? null
            : `cursor-delete truncation dropped ${missing.length} surviving rows`;
        },
      );
      expect(cursorDeleteResult.passed).toBe(false);
      expect(cursorDeleteResult.counterExample?.reason).toContain('cursor-delete truncation');
    });
  });
});
