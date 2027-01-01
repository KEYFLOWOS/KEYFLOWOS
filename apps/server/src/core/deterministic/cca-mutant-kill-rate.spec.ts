/**
 * Wave 13 Zero-Dependency CCA Deterministic Mutant Kill-Rate Gate (>= 90%).
 *
 * Mutates the REAL shipped TypeScript source code of KEYFLOWOS's 6 core deterministic
 * computational kernels (`packages/shared/src/deterministic/`), transpiles each mutant
 * in memory via TypeScript (`ts.transpileModule`), executes it in an isolated module
 * sandbox, and verifies that our deterministic invariant oracles kill >= 90% of real
 * semantic mutants (zero third-party deps per D-403, zero mock-only theater).
 *
 * Kernels covered (30 real semantic mutants):
 *   1. `financial-ingestion/money-cents.ts` (ISO 4217 exponents, half-away rounding, DR/CR sign, formula blocking)
 *   2. `financial-ingestion/statement-conservation.ts` (BigInt exact conservation, non-integer fail-closed, MT940 DR)
 *   3. `state-machine.ts` (terminal immutability, guard enforcement, INV-SM-03 dual-control)
 *   4. `policy-engine.ts` (priority sort, AND conjunction, fail-closed default-deny, strict operators)
 *   5. `saga-outbox.ts` (RFC 8785 JCS sorting & -0, idempotency conflict/in-flight guards, crash-resume skip)
 *   6. `property-runner.ts` (QuickCheck/Hypothesis structural shrinker & RNG range fail-closed)
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as ts from 'typescript';
import { describe, expect, it } from 'vitest';

const REPO_ROOT = path.resolve(__dirname, '../../../../..');
const DET_ROOT = path.join(REPO_ROOT, 'packages/shared/src/deterministic');
const REQUIRED_KILL_RATE = 0.9;

interface MutantSpec {
  readonly id: string;
  readonly kernel: string;
  readonly description: string;
  readonly find: string;
  readonly replace: string;
}

const moduleSourceCache = new Map<string, string>();
function readKernelSource(relPath: string): string {
  const cached = moduleSourceCache.get(relPath);
  if (cached !== undefined) return cached;
  const full = path.join(DET_ROOT, relPath);
  const src = fs.readFileSync(full, 'utf8').replace(/\r\n/g, '\n');
  moduleSourceCache.set(relPath, src);
  return src;
}

function loadTranspiledKernel(
  relPath: string,
  overrideSources: ReadonlyMap<string, string>,
): Record<string, unknown> {
  const cache = new Map<string, { exports: Record<string, unknown> }>();

  function load(currentRel: string): Record<string, unknown> {
    const norm = currentRel.replace(/\\/g, '/').replace(/\.ts$/, '');
    const hit = cache.get(norm);
    if (hit) return hit.exports;

    const tsRel = `${norm}.ts`;
    const source = overrideSources.get(tsRel) ?? readKernelSource(tsRel);
    const transpiled = ts.transpileModule(source, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        esModuleInterop: true,
      },
      fileName: tsRel,
    });

    const mod: { exports: Record<string, unknown> } = { exports: {} };
    cache.set(norm, mod);

    const localRequire = (specifier: string): unknown => {
      if (specifier.startsWith('.')) {
        const resolved = path.posix.normalize(path.posix.join(path.posix.dirname(norm), specifier));
        return load(resolved);
      }
      throw new Error(`Unexpected non-relative require inside zero-dep deterministic kernel: ${specifier}`);
    };

    const fn = new Function('exports', 'require', 'module', transpiled.outputText);
    fn(mod.exports, localRequire, mod);
    return mod.exports;
  }

  return load(relPath);
}

// ============================================================================
// Real Invariant Oracles (must pass 100% on unmutated production kernels)
// ============================================================================

async function runMoneyCentsOracle(mod: Record<string, unknown>): Promise<void> {
  const parseMoneyToMinorUnits = mod.parseMoneyToMinorUnits as (
    raw: string | number | null | undefined,
    opts?: { decimalSeparator?: '.' | ','; currency?: string | null },
  ) => number | null;
  const parseMoneyToCents = mod.parseMoneyToCents as (
    raw: string | number | null | undefined,
    opts?: { decimalSeparator?: '.' | ',' },
  ) => number | null;
  const formatMinorUnits = mod.formatMinorUnits as (minorUnits: number, currency?: string | null) => string;
  const sanitizeSpreadsheetCell = mod.sanitizeSpreadsheetCell as (raw: string) => string;

  // Half-away rounding on .005 boundary
  if (parseMoneyToMinorUnits('1.005', { currency: 'USD' }) !== 101) {
    throw new Error('half-away positive rounding violated');
  }
  if (parseMoneyToMinorUnits('-1.005', { currency: 'USD' }) !== -101) {
    throw new Error('half-away negative rounding violated');
  }
  // Accounting parentheses negative parsing (e.g. "(1,250.75)" -> -125075)
  if (parseMoneyToCents('(1,250.75)') !== -125075) {
    throw new Error('accounting parentheses negative parsing violated');
  }
  // Formula injection blocked at parser boundary
  if (parseMoneyToCents('=CMD()') !== null || parseMoneyToCents('@SUM(A1)') !== null) {
    throw new Error('CSV formula not rejected');
  }
  // DR/CR debit handling without double-negation
  if (parseMoneyToCents('100.00 DR') !== -10000) {
    throw new Error('DR suffix not treated as negative');
  }
  if (parseMoneyToCents('-100.00 DR') !== -10000 || parseMoneyToCents('(100.00) DR') !== -10000) {
    throw new Error('DR suffix double-negated');
  }
  // ISO 4217 0-decimal (JPY) and 3-decimal (KWD) exponents
  if (parseMoneyToMinorUnits('¥1,500', { currency: 'JPY' }) !== 1500) {
    throw new Error('JPY 0-decimal parsing violated');
  }
  if (formatMinorUnits(1500, 'JPY') !== '1500') {
    throw new Error('JPY formatting violated');
  }
  if (parseMoneyToMinorUnits('KWD 12.345', { currency: 'KWD' }) !== 12345) {
    throw new Error('KWD 3-decimal parsing violated');
  }
  // Spreadsheet sanitizer neutralizes formulas while keeping normal strings untouched
  if (!sanitizeSpreadsheetCell('=1+1').startsWith("'")) {
    throw new Error('spreadsheet formula cell not neutralized');
  }
  if (sanitizeSpreadsheetCell('Invoice 1042') !== 'Invoice 1042') {
    throw new Error('normal spreadsheet cell corrupted');
  }
}

async function runStatementConservationOracle(mod: Record<string, unknown>): Promise<void> {
  const verifyStatementConservation = mod.verifyStatementConservation as (input: {
    openingCents: number | null;
    closingCents: number | null;
    transactionAmountsCents: readonly number[];
    currency?: string | null;
  }) => { status: string; deltaCents: number | null; netChangeCents: number };
  const extractMt940Balances = mod.extractMt940Balances as (content: string) => {
    openingCents: number | null;
    closingCents: number | null;
  };

  // Exact conservation passes
  const ok = verifyStatementConservation({
    openingCents: 10_000,
    closingCents: 12_500,
    transactionAmountsCents: [5_000, -2_500],
    currency: 'TTD',
  });
  if (ok.status !== 'VERIFIED' || ok.deltaCents !== 0 || ok.netChangeCents !== 2_500) {
    throw new Error('exact conservation failed');
  }
  // 1-cent discrepancy MUST return MISMATCH
  const bad = verifyStatementConservation({
    openingCents: 10_000,
    closingCents: 12_501,
    transactionAmountsCents: [5_000, -2_500],
  });
  if (bad.status !== 'MISMATCH' || bad.deltaCents !== 1) {
    throw new Error('1-cent discrepancy not caught as MISMATCH');
  }
  // Unsafe IEEE-754 integer amount (> MAX_SAFE_INTEGER) MUST fail closed before BigInt coercion
  let threw = false;
  try {
    verifyStatementConservation({
      openingCents: 0,
      closingCents: 0,
      transactionAmountsCents: [Number.MAX_SAFE_INTEGER + 2],
    });
  } catch {
    threw = true;
  }
  if (!threw) throw new Error('unsafe integer cent amount did not fail closed');

  // Missing balances MUST return UNVERIFIABLE_NO_BALANCES
  const unv = verifyStatementConservation({
    openingCents: null,
    closingCents: 500,
    transactionAmountsCents: [500],
  });
  if (unv.status !== 'UNVERIFIABLE_NO_BALANCES') {
    throw new Error('missing balance did not return UNVERIFIABLE_NO_BALANCES');
  }
  // MT940 Debit opening balance must be negative
  const mt = extractMt940Balances(':60F:D260101USD125,50\n:62F:C260131USD200,00\n');
  if (mt.openingCents !== -12550 || mt.closingCents !== 20000) {
    throw new Error('MT940 debit sign violated');
  }
}

async function runStateMachineOracle(mod: Record<string, unknown>): Promise<void> {
  const createStateMachine = mod.createStateMachine as (def: unknown) => {
    transition: (s: string, e: string, c: unknown) => { allowed: boolean; code: string; to: string };
  };
  const APPROVAL = mod.APPROVAL_STATE_MACHINE as {
    transition: (s: string, e: string, c: unknown) => { allowed: boolean; code: string; to: string };
  };

  // Definition-time terminal state outgoing transition must throw
  let defThrew = false;
  try {
    createStateMachine({
      name: 'bad',
      initial: 'A',
      states: ['A', 'B'],
      terminalStates: ['B'],
      transitions: [{ from: 'B', event: 'GO', to: 'A' }],
    });
  } catch {
    defThrew = true;
  }
  if (!defThrew) throw new Error('terminal outgoing transition accepted at definition time');

  // Runtime terminal lock
  const termRes = APPROVAL.transition('EXECUTED', 'APPROVE', {
    requesterId: 'u1',
    actorId: 'u2',
    actorAuthorized: true,
    expired: false,
  });
  if (termRes.allowed || termRes.code !== 'TERMINAL_STATE') {
    throw new Error('terminal state not locked at runtime');
  }

  // Runtime unknown state
  const unkRes = APPROVAL.transition('GHOST_STATE', 'APPROVE', {
    requesterId: 'u1',
    actorId: 'u2',
    actorAuthorized: true,
    expired: false,
  });
  if (unkRes.allowed || unkRes.code !== 'UNKNOWN_STATE') {
    throw new Error('unknown state not rejected');
  }

  // INV-SM-03 dual-control self-approval ban
  const selfRes = APPROVAL.transition('PENDING', 'APPROVE', {
    requesterId: 'u1',
    actorId: 'u1',
    actorAuthorized: true,
    expired: false,
  });
  if (selfRes.allowed || selfRes.code !== 'GUARD_FAILED') {
    throw new Error('INV-SM-03 self-approval was not rejected');
  }

  // Expired approval rejected
  const expRes = APPROVAL.transition('PENDING', 'APPROVE', {
    requesterId: 'u1',
    actorId: 'u2',
    actorAuthorized: true,
    expired: true,
  });
  if (expRes.allowed || expRes.code !== 'GUARD_FAILED') {
    throw new Error('expired approval was not rejected');
  }

  // Valid dual-control approval succeeds
  const okRes = APPROVAL.transition('PENDING', 'APPROVE', {
    requesterId: 'u1',
    actorId: 'u2',
    actorAuthorized: true,
    expired: false,
  });
  if (!okRes.allowed || okRes.to !== 'APPROVED') {
    throw new Error('valid approval failed');
  }
}

async function runPolicyEngineOracle(mod: Record<string, unknown>): Promise<void> {
  const evaluatePolicy = mod.evaluatePolicy as (
    pack: unknown,
    fact: Record<string, unknown>,
  ) => { decision: string; matchedRuleId: string | null };
  const DISCOUNT_POLICY = mod.DISCOUNT_AND_REFUND_POLICY;

  const pack = {
    id: 'test-pack',
    version: '1.0',
    defaultDecision: 'deny',
    defaultReason: 'default deny',
    rules: [
      {
        id: 'low-allow',
        description: 'low priority allow',
        priority: 10,
        when: [
          { field: 'role', op: 'not_in', value: ['BANNED'] },
          { field: 'amount', op: 'gt', value: 100 },
        ],
        decision: 'allow',
        reason: 'allowed',
      },
      {
        id: 'high-deny',
        description: 'high priority deny',
        priority: 100,
        when: [{ field: 'suspended', op: 'eq', value: true }],
        decision: 'deny',
        reason: 'suspended',
      },
    ],
  };

  // Higher priority deny beats lower priority allow
  const r1 = evaluatePolicy(pack, { role: 'USER', amount: 200, suspended: true });
  if (r1.decision !== 'deny' || r1.matchedRuleId !== 'high-deny') {
    throw new Error('priority ordering violated');
  }
  // Strict gt: amount === 100 must NOT match > 100
  const r2 = evaluatePolicy(pack, { role: 'USER', amount: 100, suspended: false });
  if (r2.decision !== 'deny' || r2.matchedRuleId !== null) {
    throw new Error('gt strict boundary violated');
  }
  // AND conjunction + not_in: BANNED with amount 200 must NOT match low-allow
  const r3 = evaluatePolicy(pack, { role: 'BANNED', amount: 200, suspended: false });
  if (r3.decision !== 'deny') {
    throw new Error('AND conjunction or not_in violated');
  }
  // Default fail-closed on DISCOUNT_AND_REFUND_POLICY for unmatched action
  const r4 = evaluatePolicy(DISCOUNT_POLICY, { action: 'wire_transfer', amount: 999999 });
  if (r4.decision !== 'deny') {
    throw new Error('DISCOUNT_AND_REFUND_POLICY default fail-closed violated');
  }
}

async function runSagaOutboxOracle(mod: Record<string, unknown>): Promise<void> {
  const canonicalJsonSerialize = mod.canonicalJsonSerialize as (v: unknown) => string;
  const executeIdempotent = mod.executeIdempotent as (params: unknown) => Promise<{ replayed: boolean; response: unknown }>;
  const DurableSagaRunner = mod.DurableSagaRunner as new (store: unknown) => {
    run: (params: unknown) => Promise<{ status: string; executedSteps: string[]; skippedSteps: string[] }>;
  };

  // RFC 8785 JCS sorting & -0 normalization
  if (canonicalJsonSerialize({ b: 1, a: -0 }) !== '{"a":0,"b":1}') {
    throw new Error('RFC 8785 JCS canonicalization violated');
  }

  // Idempotency payload conflict & in-flight checks
  const records = new Map<string, Record<string, unknown>>();
  const store = {
    async find(b: string, k: string) {
      return records.get(`${b}:${k}`) ?? null;
    },
    async claim(rec: { businessId: string; idempotencyKey: string }) {
      const id = `${rec.businessId}:${rec.idempotencyKey}`;
      if (records.has(id)) return { acquired: false, existing: records.get(id) };
      records.set(id, { ...rec });
      return { acquired: true };
    },
    async complete(b: string, k: string, response: unknown) {
      const cur = records.get(`${b}:${k}`)!;
      records.set(`${b}:${k}`, { ...cur, status: 'completed', response });
    },
    async fail(b: string, k: string, error: string) {
      const cur = records.get(`${b}:${k}`)!;
      records.set(`${b}:${k}`, { ...cur, status: 'failed', error });
    },
  };

  await executeIdempotent({
    store,
    businessId: 'biz_1',
    idempotencyKey: 'k1',
    payload: { amount: 100 },
    handler: async () => 'ok',
  });

  // Same key + different payload MUST throw IDEMPOTENCY_PAYLOAD_CONFLICT
  let conflictCode = '';
  try {
    await executeIdempotent({
      store,
      businessId: 'biz_1',
      idempotencyKey: 'k1',
      payload: { amount: 999 },
      handler: async () => 'bad',
    });
  } catch (err: unknown) {
    conflictCode = (err as { code?: string }).code ?? '';
  }
  if (conflictCode !== 'IDEMPOTENCY_PAYLOAD_CONFLICT') {
    throw new Error('idempotency payload conflict not detected');
  }

  // Pending in-flight record MUST throw IDEMPOTENCY_IN_FLIGHT
  records.set('biz_1:k_inflight', {
    businessId: 'biz_1',
    idempotencyKey: 'k_inflight',
    status: 'pending',
    requestHash: (mod.canonicalJsonFingerprint as (v: unknown) => string)({ x: 1 }),
  });
  let inFlightCode = '';
  try {
    await executeIdempotent({
      store,
      businessId: 'biz_1',
      idempotencyKey: 'k_inflight',
      payload: { x: 1 },
      handler: async () => 'bad',
    });
  } catch (err: unknown) {
    inFlightCode = (err as { code?: string }).code ?? '';
  }
  if (inFlightCode !== 'IDEMPOTENCY_IN_FLIGHT') {
    throw new Error('in-flight idempotency conflict not detected');
  }

  // DurableSagaRunner crash-resume MUST skip already-completed step 0
  let step0Calls = 0;
  const runner = new DurableSagaRunner({
    async getOrCreateSaga() {
      return {
        id: 'saga_1',
        businessId: 'biz_1',
        sagaType: 'test',
        status: 'running',
        steps: [{ stepIndex: 0, stepName: 'step0', status: 'completed', output: 'cached' }],
      };
    },
    async recordStepCompleted() {},
    async recordStepFailed() {},
    async recordStepCompensated() {},
    async updateSagaStatus() {},
  });
  const sagaRes = await runner.run({
    sagaId: 'saga_1',
    businessId: 'biz_1',
    sagaType: 'test',
    context: {},
    steps: [
      {
        name: 'step0',
        execute: async () => {
          step0Calls += 1;
          return 'reexecuted';
        },
      },
      {
        name: 'step1',
        execute: async () => 'done',
      },
    ],
  });
  if (step0Calls !== 0 || !sagaRes.skippedSteps.includes('step0')) {
    throw new Error('saga crash-resume re-executed completed step0');
  }
}

async function runPropertyRunnerOracle(mod: Record<string, unknown>): Promise<void> {
  const createSeededRng = mod.createSeededRng as (seed: number) => { int: (a: number, b: number) => number };
  const shrinkInteger = mod.shrinkInteger as (n: number) => number[];
  const shrinkArray = mod.shrinkArray as <T>(items: readonly T[]) => T[][];
  const checkProperty = mod.checkProperty as <T>(
    gen: (rng: { int: (a: number, b: number) => number }) => T,
    pred: (s: T) => boolean,
    opts?: { trials?: number; seed?: number; name?: string },
  ) => unknown;

  // shrinkInteger must include 0 as minimal candidate
  if (!shrinkInteger(42).includes(0)) {
    throw new Error('shrinkInteger omitted 0 candidate');
  }
  // shrinkArray must include [] as minimal candidate
  if (!shrinkArray([1, 2, 3]).some((a) => a.length === 0)) {
    throw new Error('shrinkArray omitted empty array candidate');
  }
  // SeededRng.int rejects hi < lo
  let rangeThrew = false;
  try {
    createSeededRng(1).int(10, 5);
  } catch {
    rangeThrew = true;
  }
  if (!rangeThrew) throw new Error('SeededRng.int accepted invalid range');

  // checkProperty throws PropertyFalsifiedError on falsified property
  let falsified = false;
  try {
    checkProperty(
      (rng) => rng.int(10, 20),
      (x) => x < 10,
      { trials: 10, seed: 7, name: 'always-fails' },
    );
  } catch (err: unknown) {
    falsified = (err as Error).name === 'PropertyFalsifiedError';
  }
  if (!falsified) throw new Error('checkProperty did not throw PropertyFalsifiedError');
}

const KERNEL_ORACLES: Readonly<Record<string, (mod: Record<string, unknown>) => Promise<void>>> = {
  'financial-ingestion/money-cents.ts': runMoneyCentsOracle,
  'financial-ingestion/statement-conservation.ts': runStatementConservationOracle,
  'state-machine.ts': runStateMachineOracle,
  'policy-engine.ts': runPolicyEngineOracle,
  'saga-outbox.ts': runSagaOutboxOracle,
  'property-runner.ts': runPropertyRunnerOracle,
};

const MUTANTS: readonly MutantSpec[] = [
  // Kernel 1: money-cents.ts (6)
  {
    id: 'M01-half-away-rounding',
    kernel: 'financial-ingestion/money-cents.ts',
    description: 'Drop exact half-away rounding boundary (>= -> >)',
    find: 'if (absR * TWO >= d) {',
    replace: 'if (absR * TWO > d) {',
  },
  {
    id: 'M02-accounting-parens-neg',
    kernel: 'financial-ingestion/money-cents.ts',
    description: 'Disable accounting parentheses negative parsing',
    find: "if (s.startsWith('(') && s.endsWith(')')) {",
    replace: 'if (false) {',
  },
  {
    id: 'M03-dr-suffix',
    kernel: 'financial-ingestion/money-cents.ts',
    description: 'Ignore DR debit suffix indicator',
    find: "if (token === 'DR') hasDebitSuffix = true;",
    replace: 'if (false) hasDebitSuffix = true;',
  },
  {
    id: 'M04-dr-double-negation',
    kernel: 'financial-ingestion/money-cents.ts',
    description: 'Break double-negation guard on negative DR amounts',
    find: 'if (hasDebitSuffix && !hasExplicitMinus && sign > 0) {\n    sign = -1;\n  }',
    replace: 'if (hasDebitSuffix) {\n    sign *= -1;\n  }',
  },
  {
    id: 'M05-jpy-exponent',
    kernel: 'financial-ingestion/money-cents.ts',
    description: 'Corrupt ISO 4217 JPY 0-decimal exponent to 2',
    find: '  JPY: 0,',
    replace: '  JPY: 2,',
  },
  {
    id: 'M06-spreadsheet-sanitizer',
    kernel: 'financial-ingestion/money-cents.ts',
    description: 'Disable CSV/Excel DDE formula neutralization',
    find: "if (first === '=' || first === '+' || first === '@') {",
    replace: 'if (false) {',
  },

  // Kernel 2: statement-conservation.ts (5)
  {
    id: 'M07-conservation-mismatch',
    kernel: 'financial-ingestion/statement-conservation.ts',
    description: 'Always emit VERIFIED regardless of deltaCents',
    find: "status: deltaBig === BigInt(0) ? 'VERIFIED' : 'MISMATCH',",
    replace: "status: 'VERIFIED',",
  },
  {
    id: 'M08-non-integer-cents',
    kernel: 'financial-ingestion/statement-conservation.ts',
    description: 'Allow floating-point non-integer transaction amounts',
    find: 'if (!Number.isSafeInteger(amt)) {',
    replace: 'if (false) {',
  },
  {
    id: 'M09-debit-sign-conservation',
    kernel: 'financial-ingestion/statement-conservation.ts',
    description: 'Add debits instead of subtracting from credits',
    find: 'const netBig = creditBig - debitBig;',
    replace: 'const netBig = creditBig + debitBig;',
  },
  {
    id: 'M10-missing-balance-status',
    kernel: 'financial-ingestion/statement-conservation.ts',
    description: 'Return VERIFIED when opening/closing balances are missing',
    find: "status: 'UNVERIFIABLE_NO_BALANCES',",
    replace: "status: 'VERIFIED',",
  },
  {
    id: 'M11-mt940-debit-sign',
    kernel: 'financial-ingestion/statement-conservation.ts',
    description: 'Drop negative sign on MT940 D (debit) balance',
    find: "const signed = dc === 'D' ? -Math.abs(parsed) : Math.abs(parsed);",
    replace: 'const signed = Math.abs(parsed);',
  },

  // Kernel 3: state-machine.ts (5)
  {
    id: 'M12-terminal-def-guard',
    kernel: 'state-machine.ts',
    description: 'Permit outgoing transitions from terminal states at definition time',
    find: 'if (terminalSet.has(rule.from)) {',
    replace: 'if (false) {',
  },
  {
    id: 'M13-terminal-runtime-lock',
    kernel: 'state-machine.ts',
    description: 'Disable runtime terminal state lock',
    find: 'if (terminalSet.has(state)) {',
    replace: 'if (false) {',
  },
  {
    id: 'M14-guard-bypass',
    kernel: 'state-machine.ts',
    description: 'Bypass state transition guard predicates',
    find: 'if (!rule.guard || rule.guard(context)) {',
    replace: 'if (true) {',
  },
  {
    id: 'M15-unknown-state',
    kernel: 'state-machine.ts',
    description: 'Skip unknown state rejection',
    find: 'if (!stateSet.has(state)) {',
    replace: 'if (false) {',
  },
  {
    id: 'M16-inv-sm-03-self-approval',
    kernel: 'state-machine.ts',
    description: 'Allow requester === actor self-approval (breaks INV-SM-03)',
    find: 'c.actorId.trim() !== c.requesterId.trim(),',
    replace: 'true,',
  },

  // Kernel 4: policy-engine.ts (5)
  {
    id: 'M17-priority-sort-order',
    kernel: 'policy-engine.ts',
    description: 'Invert rule priority sorting (lowest wins)',
    find: 'b.rule.priority - a.rule.priority',
    replace: 'a.rule.priority - b.rule.priority',
  },
  {
    id: 'M18-when-conjunction',
    kernel: 'policy-engine.ts',
    description: 'Weaken rule condition AND (every) to OR (some)',
    find: 'const matched = rule.when.every((c) => evaluateCondition(fact, c));',
    replace: 'const matched = rule.when.some((c) => evaluateCondition(fact, c));',
  },
  {
    id: 'M19-default-deny-flip',
    kernel: 'policy-engine.ts',
    description: 'Flip DISCOUNT_AND_REFUND_POLICY fail-closed default to allow',
    find: "  defaultDecision: 'deny',",
    replace: "  defaultDecision: 'allow',",
  },
  {
    id: 'M20-gt-strictness',
    kernel: 'policy-engine.ts',
    description: 'Relax strict gt (>) operator to gte (>=)',
    find: "return typeof actual === 'number' && typeof cond.value === 'number' && actual > cond.value;",
    replace: "return typeof actual === 'number' && typeof cond.value === 'number' && actual >= cond.value;",
  },
  {
    id: 'M21-not-in-inversion',
    kernel: 'policy-engine.ts',
    description: 'Invert not_in operator negation',
    find: 'return Array.isArray(cond.value) && !cond.value.includes(actual);',
    replace: 'return Array.isArray(cond.value) && cond.value.includes(actual);',
  },

  // Kernel 5: saga-outbox.ts (5)
  {
    id: 'M22-jcs-key-sort',
    kernel: 'saga-outbox.ts',
    description: 'Drop RFC 8785 lexicographical object key sorting',
    find: '    .filter((k) => record[k] !== undefined)\n    .sort();',
    replace: '    .filter((k) => record[k] !== undefined);',
  },
  {
    id: 'M23-jcs-neg-zero',
    kernel: 'saga-outbox.ts',
    description: 'Break RFC 8785 -0 normalization',
    find: "return Object.is(value, -0) ? '0' : JSON.stringify(value);",
    replace: "return Object.is(value, -0) ? '-0' : JSON.stringify(value);",
  },
  {
    id: 'M24-idempotency-payload-conflict',
    kernel: 'saga-outbox.ts',
    description: 'Disable idempotency payload hash mismatch rejection',
    find: 'if (existing.requestHash !== requestHash) {',
    replace: 'if (false) {',
  },
  {
    id: 'M25-idempotency-in-flight',
    kernel: 'saga-outbox.ts',
    description: 'Disable concurrent in-flight idempotency rejection',
    find: "if (existing.status === 'pending') {",
    replace: 'if (false) {',
  },
  {
    id: 'M26-saga-crash-resume-skip',
    kernel: 'saga-outbox.ts',
    description: 'Break DurableSagaRunner skip of previously completed steps',
    find: "if (s.status === 'completed') {",
    replace: 'if (false) {',
  },

  // Kernel 6: property-runner.ts (4)
  {
    id: 'M27-shrink-int-zero',
    kernel: 'property-runner.ts',
    description: 'Drop 0 as minimal integer shrink candidate',
    find: 'const out: number[] = [0];',
    replace: 'const out: number[] = [];',
  },
  {
    id: 'M28-shrink-array-empty',
    kernel: 'property-runner.ts',
    description: 'Drop empty array as minimal array shrink candidate',
    find: 'const out: T[][] = [[]];',
    replace: 'const out: T[][] = [];',
  },
  {
    id: 'M29-rng-range-guard',
    kernel: 'property-runner.ts',
    description: 'Disable SeededRng.int invalid range rejection',
    find: 'if (hi < lo) throw new Error(`SeededRng.int: invalid range [${min}, ${max}]`);',
    replace: 'if (false) throw new Error(`SeededRng.int: invalid range [${min}, ${max}]`);',
  },
  {
    id: 'M30-property-falsified-throw',
    kernel: 'property-runner.ts',
    description: 'Swallow falsified property instead of throwing PropertyFalsifiedError',
    find: 'throw new PropertyFalsifiedError({',
    replace: 'return ({ name, seed, trials, passed: true } as unknown as PropertyCheckSummary); void ({',
  },
];

export async function evaluateMutantKillRate(
  mutants: readonly MutantSpec[],
  oracles: Readonly<Record<string, (mod: Record<string, unknown>) => Promise<void>>>,
): Promise<{ killed: number; total: number; killRate: number; survivors: string[] }> {
  let killed = 0;
  const survivors: string[] = [];

  for (const m of mutants) {
    const original = readKernelSource(m.kernel);
    if (!original.includes(m.find)) {
      throw new Error(`Mutant ${m.id} target snippet not found in ${m.kernel}: ${m.find}`);
    }
    const mutated = original.replace(m.find, m.replace);
    if (mutated === original) {
      throw new Error(`Mutant ${m.id} produced no-op source change`);
    }

    const overrides = new Map<string, string>([[m.kernel, mutated]]);
    let mutantKilled = false;
    try {
      const mod = loadTranspiledKernel(m.kernel, overrides);
      await oracles[m.kernel](mod);
    } catch {
      mutantKilled = true;
    }

    if (mutantKilled) {
      killed += 1;
    } else {
      survivors.push(`${m.id} (${m.description})`);
    }
  }

  return {
    killed,
    total: mutants.length,
    killRate: mutants.length === 0 ? 0 : killed / mutants.length,
    survivors,
  };
}

describe('CCA Zero-Dependency Deterministic Mutant Kill-Rate Gate (>= 90%)', () => {
  it('passes 100% of invariant oracles on all 6 unmutated production kernels', async () => {
    const emptyOverrides = new Map<string, string>();
    for (const [kernel, oracle] of Object.entries(KERNEL_ORACLES)) {
      const mod = loadTranspiledKernel(kernel, emptyOverrides);
      await expect(oracle(mod), `Baseline oracle failed on unmutated ${kernel}`).resolves.toBeUndefined();
    }
  });

  it('achieves >= 90% mutant kill rate across 30 real semantic mutations of @keyflow/shared deterministic kernels', async () => {
    const report = await evaluateMutantKillRate(MUTANTS, KERNEL_ORACLES);
    expect(report.total).toBe(30);
    expect(
      report.killRate,
      `Mutant kill rate ${(report.killRate * 100).toFixed(1)}% (${report.killed}/${report.total}) fell below 90%. Survivors: ${report.survivors.join('; ')}`,
    ).toBeGreaterThanOrEqual(REQUIRED_KILL_RATE);
    expect(report.survivors).toEqual([]);
  });

  it('negative control: a vacuous oracle yields 0% kill rate and fails the >= 90% bar', async () => {
    const weakOracles: Record<string, (mod: Record<string, unknown>) => Promise<void>> = {
      'financial-ingestion/money-cents.ts': async () => undefined,
    };
    const report = await evaluateMutantKillRate(MUTANTS.slice(0, 3), weakOracles);
    expect(report.killed).toBe(0);
    expect(report.killRate).toBeLessThan(REQUIRED_KILL_RATE);
  });
});
