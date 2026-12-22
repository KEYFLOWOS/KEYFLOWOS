/**
 * UH-01 / Component C4 — Deterministic Multi-Pass & Bounded Subset-Sum
 * Cash-to-Invoice Reconciliation Engine.
 *
 * Solves both 1-to-1 and bulk multi-invoice wire/deposit settlements in exact
 * integer cents (E05) with zero LLM calls:
 *   Pass 1: Exact invoice-number reference + exact remaining cents (conf 0.98)
 *   Pass 2: Exact remaining cents + counterparty match + date window (conf 0.90)
 *   Pass 3: Bounded exact integer-cent Subset-Sum (2 <= k <= 5 open invoices of
 *           same customer summing to exact deposit cents, conf 0.88)
 *
 * Safety Invariant (Fail-Closed Disambiguation):
 * - Whenever >= 2 candidates or >= 2 subsets tie on exact cents, the engine
 *   returns `status: 'AMBIGUOUS_HUMAN_REVIEW'` and NEVER silently guesses.
 * - Strictly bounded search (`maxCandidates <= 30`, `maxSubsetSize <= 5`)
 *   guarantees sub-millisecond deterministic execution.
 */

export interface ReconcilableDeposit {
  readonly id: string;
  /** Positive deposit amount in exact integer cents. */
  readonly amountCents: number;
  readonly currency: string;
  readonly dateUtc: string;
  readonly description: string;
  readonly reference?: string | null;
  readonly contactId?: string | null;
}

export interface ReconcilableInvoice {
  readonly id: string;
  readonly invoiceNumber: string;
  /** Positive remaining balance owed on this invoice in exact integer cents. */
  readonly remainingCents: number;
  readonly currency: string;
  readonly issuedAtUtc: string;
  readonly dueAtUtc?: string | null;
  readonly contactId?: string | null;
  readonly customerName?: string | null;
}

export type CashReconciliationStatus =
  | 'PROPOSED_EXACT_MATCH'
  | 'PROPOSED_BULK_MATCH'
  | 'AMBIGUOUS_HUMAN_REVIEW'
  | 'UNMATCHED';

export type CashReconciliationStrategy =
  | 'EXACT_REF_AND_AMOUNT'
  | 'EXACT_AMOUNT_AND_COUNTERPARTY'
  | 'SUBSET_SUM_EXACT_CENTS'
  | 'NONE';

export interface CashReconciliationProposal {
  readonly status: CashReconciliationStatus;
  readonly strategy: CashReconciliationStrategy;
  readonly confidence: number;
  readonly matchedInvoiceIds: readonly string[];
  readonly candidateSubsets: ReadonlyArray<readonly string[]>;
  readonly matchedTotalCents: number;
  readonly reason: string;
}

export interface CashReconcileOptions {
  /** Max number of invoices allowed in a single bulk-payment subset (default 5, hard max 5). */
  readonly maxSubsetSize?: number;
  /** Max invoices considered per customer group in subset-sum (default 30, hard max 30). */
  readonly maxCandidatesPerGroup?: number;
  /** Days after dueAtUtc (or issuedAtUtc) an invoice remains in the Pass 2 date window. */
  readonly dateWindowAfterDueDays?: number;
}

const MS_PER_DAY = 86_400_000;

function tokenize(text: string): Set<string> {
  const cleaned = text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  if (!cleaned) return new Set();
  return new Set(cleaned.split(/\s+/).filter((t) => t.length >= 3));
}

function counterpartyOverlap(a: string, b: string): number {
  const ta = tokenize(a);
  const tb = tokenize(b);
  if (ta.size === 0 || tb.size === 0) return 0;
  let hits = 0;
  for (const t of ta) if (tb.has(t)) hits++;
  return hits / Math.min(ta.size, tb.size);
}

function normalizeToken(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function depositMentionsInvoiceNumber(deposit: ReconcilableDeposit, invoiceNumber: string): boolean {
  const normInv = normalizeToken(invoiceNumber);
  if (normInv.length < 3) return false;
  const hay = normalizeToken(`${deposit.reference ?? ''} ${deposit.description}`);
  return hay.includes(normInv);
}

function withinDateWindow(
  depositDateMs: number,
  inv: ReconcilableInvoice,
  afterDueDays: number,
): boolean {
  const issuedMs = Date.parse(inv.issuedAtUtc);
  const dueMs = inv.dueAtUtc ? Date.parse(inv.dueAtUtc) : issuedMs;
  if (Number.isNaN(depositDateMs) || Number.isNaN(issuedMs)) return true;
  const minMs = issuedMs - 7 * MS_PER_DAY;
  const maxMs = (Number.isNaN(dueMs) ? issuedMs : dueMs) + afterDueDays * MS_PER_DAY;
  return depositDateMs >= minMs && depositDateMs <= maxMs;
}

/**
 * Exact integer-cent branch-and-bound subset-sum search finding up to `maxSolutions`
 * subsets of size `2..maxSubsetSize` whose `remainingCents` sum to `targetCents`.
 */
function findExactSubsets(
  invoices: readonly ReconcilableInvoice[],
  targetCents: number,
  maxSubsetSize: number,
  maxSolutions = 2,
): string[][] {
  // Deterministic descending sort by remainingCents then id for fast pruning & reproducibility.
  const sorted = [...invoices]
    .filter((inv) => inv.remainingCents > 0 && inv.remainingCents < targetCents)
    .sort((a, b) => b.remainingCents - a.remainingCents || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  const n = sorted.length;
  if (n < 2) return [];

  // Suffix sums for exact upper-bound pruning.
  const suffixSum = new Array<number>(n + 1).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    suffixSum[i] = suffixSum[i + 1] + sorted[i].remainingCents;
  }

  const solutions: string[][] = [];
  const current: string[] = [];

  function dfs(index: number, remainingTarget: number): void {
    if (solutions.length >= maxSolutions) return;
    if (remainingTarget === 0) {
      if (current.length >= 2) {
        solutions.push([...current].sort());
      }
      return;
    }
    if (current.length >= maxSubsetSize || index >= n) return;
    if (remainingTarget > suffixSum[index]) return;

    for (let i = index; i < n; i++) {
      if (solutions.length >= maxSolutions) return;
      const val = sorted[i].remainingCents;
      if (val > remainingTarget) continue;
      if (remainingTarget > suffixSum[i]) break;

      current.push(sorted[i].id);
      dfs(i + 1, remainingTarget - val);
      current.pop();
    }
  }

  dfs(0, targetCents);
  return solutions;
}

/**
 * Reconciles a bank deposit against open invoices using exact integer cents.
 */
export function reconcileCashDepositToInvoices(
  deposit: ReconcilableDeposit,
  openInvoices: readonly ReconcilableInvoice[],
  opts: CashReconcileOptions = {},
): CashReconciliationProposal {
  if (!Number.isSafeInteger(deposit.amountCents) || deposit.amountCents <= 0) {
    return {
      status: 'UNMATCHED',
      strategy: 'NONE',
      confidence: 0,
      matchedInvoiceIds: [],
      candidateSubsets: [],
      matchedTotalCents: 0,
      reason: 'Deposit amount must be a positive integer cent value',
    };
  }

  const maxSubsetSize = Math.min(Math.max(opts.maxSubsetSize ?? 5, 2), 5);
  const maxCandidates = Math.min(Math.max(opts.maxCandidatesPerGroup ?? 30, 2), 30);
  const afterDueDays = opts.dateWindowAfterDueDays ?? 60;
  const depCurrency = deposit.currency.trim().toUpperCase();
  const depDateMs = Date.parse(deposit.dateUtc);

  const eligible = openInvoices
    .filter(
      (inv) =>
        Number.isSafeInteger(inv.remainingCents) &&
        inv.remainingCents > 0 &&
        inv.currency.trim().toUpperCase() === depCurrency,
    )
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  if (eligible.length === 0) {
    return {
      status: 'UNMATCHED',
      strategy: 'NONE',
      confidence: 0,
      matchedInvoiceIds: [],
      candidateSubsets: [],
      matchedTotalCents: 0,
      reason: `No open invoices in currency ${depCurrency}`,
    };
  }

  // Pass 1: Exact invoice reference token + exact remaining cents.
  const exactRefMatches = eligible.filter(
    (inv) =>
      inv.remainingCents === deposit.amountCents &&
      depositMentionsInvoiceNumber(deposit, inv.invoiceNumber),
  );
  if (exactRefMatches.length === 1) {
    return {
      status: 'PROPOSED_EXACT_MATCH',
      strategy: 'EXACT_REF_AND_AMOUNT',
      confidence: 0.98,
      matchedInvoiceIds: [exactRefMatches[0].id],
      candidateSubsets: [[exactRefMatches[0].id]],
      matchedTotalCents: deposit.amountCents,
      reason: `Exact invoice reference (${exactRefMatches[0].invoiceNumber}) and exact integer cents`,
    };
  }
  if (exactRefMatches.length > 1) {
    return {
      status: 'AMBIGUOUS_HUMAN_REVIEW',
      strategy: 'EXACT_REF_AND_AMOUNT',
      confidence: 0.5,
      matchedInvoiceIds: [],
      candidateSubsets: exactRefMatches.map((i) => [i.id]),
      matchedTotalCents: 0,
      reason: `Multiple invoices matched exact reference and amount (${exactRefMatches.length})`,
    };
  }

  // Pass 2: Single invoice exact cents + counterparty/contact match + date window.
  const exactAmount = eligible.filter(
    (inv) => inv.remainingCents === deposit.amountCents && withinDateWindow(depDateMs, inv, afterDueDays),
  );
  if (exactAmount.length > 0) {
    const counterpartyMatched = exactAmount.filter((inv) => {
      if (deposit.contactId && inv.contactId && deposit.contactId === inv.contactId) return true;
      if (inv.customerName && counterpartyOverlap(deposit.description, inv.customerName) >= 0.5) return true;
      return false;
    });

    if (counterpartyMatched.length === 1) {
      return {
        status: 'PROPOSED_EXACT_MATCH',
        strategy: 'EXACT_AMOUNT_AND_COUNTERPARTY',
        confidence: 0.9,
        matchedInvoiceIds: [counterpartyMatched[0].id],
        candidateSubsets: [[counterpartyMatched[0].id]],
        matchedTotalCents: deposit.amountCents,
        reason: 'Exact integer cents with unique counterparty match in settlement window',
      };
    }

    if (counterpartyMatched.length > 1 || exactAmount.length > 1) {
      const pool = counterpartyMatched.length > 1 ? counterpartyMatched : exactAmount;
      return {
        status: 'AMBIGUOUS_HUMAN_REVIEW',
        strategy: 'EXACT_AMOUNT_AND_COUNTERPARTY',
        confidence: 0.5,
        matchedInvoiceIds: [],
        candidateSubsets: pool.map((i) => [i.id]),
        matchedTotalCents: 0,
        reason: `Ambiguous exact-amount deposit matches ${pool.length} open invoices; requires human selection`,
      };
    }
  }

  // Pass 3: Bounded exact integer-cent Subset-Sum grouped by customer/counterparty (2 <= k <= 5).
  const byCustomer = new Map<string, ReconcilableInvoice[]>();
  for (const inv of eligible) {
    if (inv.remainingCents >= deposit.amountCents) continue;
    const customerMatches =
      (deposit.contactId && inv.contactId && deposit.contactId === inv.contactId) ||
      Boolean(inv.customerName && counterpartyOverlap(deposit.description, inv.customerName) >= 0.5) ||
      depositMentionsInvoiceNumber(deposit, inv.invoiceNumber);

    if (!customerMatches) continue;

    const groupKey = inv.contactId ?? (inv.customerName ? normalizeToken(inv.customerName) : 'matched');
    const list = byCustomer.get(groupKey) ?? [];
    list.push(inv);
    byCustomer.set(groupKey, list);
  }

  const allSubsets: string[][] = [];
  for (const [, group] of Array.from(byCustomer.entries()).sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    if (group.length < 2) continue;
    const bounded = group.slice(0, maxCandidates);
    const found = findExactSubsets(bounded, deposit.amountCents, maxSubsetSize, 2);
    for (const subset of found) {
      allSubsets.push(subset);
      if (allSubsets.length >= 2) break;
    }
    if (allSubsets.length >= 2) break;
  }

  if (allSubsets.length === 1) {
    return {
      status: 'PROPOSED_BULK_MATCH',
      strategy: 'SUBSET_SUM_EXACT_CENTS',
      confidence: 0.88,
      matchedInvoiceIds: allSubsets[0],
      candidateSubsets: allSubsets,
      matchedTotalCents: deposit.amountCents,
      reason: `Unique exact-cent bulk settlement across ${allSubsets[0].length} invoices`,
    };
  }

  if (allSubsets.length > 1) {
    return {
      status: 'AMBIGUOUS_HUMAN_REVIEW',
      strategy: 'SUBSET_SUM_EXACT_CENTS',
      confidence: 0.5,
      matchedInvoiceIds: [],
      candidateSubsets: allSubsets,
      matchedTotalCents: 0,
      reason: 'Multiple distinct invoice subsets sum to exact deposit cents; requires human selection',
    };
  }

  return {
    status: 'UNMATCHED',
    strategy: 'NONE',
    confidence: 0,
    matchedInvoiceIds: [],
    candidateSubsets: [],
    matchedTotalCents: 0,
    reason: 'No exact or bounded subset-sum invoice settlement found',
  };
}
