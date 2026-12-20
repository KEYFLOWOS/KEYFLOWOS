/**
 * V1-TEST-LOCK-PROBE-HELPER (RND-G-DATA-INTEGRITY 2.3, P2.3): the server tests'
 * lock probes go through apps/server/test/helpers/pg-lock-probe.js.
 *
 * WHY. pg_stat_activity is a snapshot of backend status taken once per
 * transaction; pg_blocking_pids reads the live lock table. One statement that
 * reads both can pair a backend's older state or statement text with a lock
 * graph from a moment later, and a sampler that counts that one sighting flakes
 * (an extra holder) or proves nothing (a holder never seen). And a race test
 * that finds its waiter by matching Prisma's generated SQL text fails loudly on
 * a Prisma upgrade that changes quoting, proving nothing about the race. The
 * helper confirms a holder on two consecutive samples and finds a waiter by its
 * locks.
 *
 * WHAT IS SCANNED. Every .ts, .js and .mjs file under apps/server/test (the
 * TypeScript AST; string, template and regular-expression literals; a `+`
 * chain and a template's same-file string constants are read as one statement):
 *   1. MIXED: a SQL literal naming pg_blocking_pids and pg_stat_activity and one
 *      of its state, query or wait_event* columns. Allowed only in the helper,
 *      or in a file on MIXED_PROBE_ALLOW_LIST (file -> number of statements).
 *   2. PROBE FILES: files with a SQL literal naming pg_blocking_pids at all, the
 *      helper aside: HAND_WRITTEN_PROBE_FILES.
 *   3. PRISMA SQL TEXT: a regular-expression literal matching a Prisma-quoted
 *      identifier ("public"\.): PRISMA_SQL_REGEX_ALLOW_LIST, keyed
 *      `<file>::<constant>`.
 *   4. RACE BUDGET (RND-G P2.4), in the race suites: exactly the files that
 *      name pg_blocking_pids or import the helper. A lock race probed another
 *      way (pg_stat_activity.wait_event_type = 'Lock', pg_locks) is not in
 *      scope yet (V1-TEST-LOCK-PROBE-HELPER follow-up, e.g. credit-note-reversal
 *      CN-14). In scope, a case that waits (a polling function of any
 *      name, or a helper wait; see raceCases for exactly what is read) has a
 *      timeout at least the time its waits and holders may take. raceBudget in
 *      the helper is the way to set it. Allowed short only on
 *      RACE_BUDGET_ALLOW_LIST; a wait or loop it cannot read fails the census.
 * Each list is compared for exact equality, so a new site fails and so does a
 * fixed site still listed. The four are shrink-only and registered in
 * scripts/os/ledger-sizes.mjs (RR-GATE-LEDGER-CENSUS). RND-E section 9 form:
 * scanner self-tests (C01, C08a, C08b), a minimum-files-scanned assertion
 * (C02), pinned patterns (below), exact lists (C03 to C05, C08). The race
 * scanner reads statically: it counts lock holders opened inside polling
 * functions, refuses unseen poll shapes (kept async IIFEs that sleep,
 * setInterval, recursive polls, and imported poll helpers) as unresolved, and
 * still cannot see holders or waits hidden inside another module's opaque
 * helpers.
 *
 * RELEASE 0. test/onboarding-manual-complete.integration.test.ts is Release 0
 * evidence (manifest onboarding-manual-complete.json). Its race cases change
 * only on the owner's ruling of OQ-R0-RACE-BARRIER-MECHANICS, unruled when this
 * census was cut: until then the whole file stays listed (C06). Three more bound
 * suites hold a bare probe (pg_blocking_pids, no activity column) and stay on
 * HAND_WRITTEN_PROBE_FILES untouched; one of them,
 * payment-secrets-write-only (manifest whatsapp-config-authority.json), has
 * three race cases on vitest's 5 s default, and contacts-patch-visibility one
 * case over its 30 s as read, both outside that question.
 *
 * Measured on origin/main before this packet (41fbc962, and 9f1b0189 the
 * same): 7 files and 10 mixed statements, 17 probe files, 3 Prisma-text
 * regexes (as RND-G measured on f7341721e), 22 race cases short of their
 * budget as this scanner reads them. After it: business-meta-writers moved both its probes to the helper
 * (MW-06's sampler and waitersBehind); blueprint-lost-update finds its
 * fact-scoring waiter by lock mode; blueprint-concurrent-seed finds its seeds
 * by lock mode and runs BCS-01 one trial per case; the race cases of
 * business-v1-settings (V63E-C01, V63E-AD09), booking-settlement (S-04b,
 * S-16, S-18, S-18b, S-19), autonomy-profile-authority (SEC-V103-1, both
 * pipelines) and marketplace-routing-concurrency (RC-08, RC-11, RC-12, RC-13,
 * RC-24, RC-29) take their budget. Six race cases stay short, all in Release 0 bound suites.
 */
import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import * as ts from 'typescript';
import { raceBudget } from '../../../test/helpers/pg-lock-probe.js';

const SERVER = join(__dirname, '..', '..', '..');
const REPO = join(SERVER, '..', '..');
const TEST_DIR = join(SERVER, 'test');
const HELPER = 'apps/server/test/helpers/pg-lock-probe.js';
const SCANNED = /\.(ts|js|mjs)$/;

/** Pinned patterns. */
const BLOCKING = /\bpg_blocking_pids\b/;
const ACTIVITY = /\bpg_stat_activity\b/;
const ACTIVITY_COLUMN = /\b(state|query|wait_event(?:_type)?)\b/;
const PRISMA_QUOTED = /"public"\\\./;

/**
 * Files allowed a statement mixing pg_stat_activity's state, query or wait
 * columns with pg_blocking_pids, and how many (named by function).
 */
const MIXED_PROBE_ALLOW_LIST: Record<string, number> = {
  // The backend waiting on the copy rewrite.
  'apps/server/test/ai-memory-copies-rewrite.integration.test.ts': 1,
  // blockedBehind and waitForBackendBlocked (they confirm on a second sample, which a scanner cannot see).
  'apps/server/test/blueprint-lost-update.integration.test.ts': 2,
  // Two settlement barrier probes.
  'apps/server/test/booking-settlement.integration.test.ts': 2,
  // The posted-expense barrier probe.
  'apps/server/test/expense-edit-posted.integration.test.ts': 1,
  // blockedBehind. Release 0 bound: waits on OQ-R0-RACE-BARRIER-MECHANICS (the whole file stays listed).
  'apps/server/test/onboarding-manual-complete.integration.test.ts': 1,
};

/** Files with a hand-written pg_blocking_pids probe (the helper aside). */
const HAND_WRITTEN_PROBE_FILES: readonly string[] = [
  'apps/server/test/ai-memory-copies-rewrite.integration.test.ts',
  'apps/server/test/autonomy-profile-authority.integration.test.ts',
  'apps/server/test/blueprint-lost-update.integration.test.ts',
  'apps/server/test/booking-settlement.integration.test.ts',
  'apps/server/test/business-v1-settings.integration.test.ts',
  'apps/server/test/commerce-quote-errors.integration.test.ts',
  'apps/server/test/contact-audit-durable.integration.test.ts',
  'apps/server/test/contacts-patch-visibility.integration.test.ts',
  'apps/server/test/expense-edit-posted.integration.test.ts',
  'apps/server/test/invoice-transition-concurrency.integration.test.ts',
  'apps/server/test/ledger-write-door.integration.test.ts',
  'apps/server/test/marketplace-routing-concurrency.integration.test.ts',
  'apps/server/test/onboarding-manual-complete.integration.test.ts',
  'apps/server/test/payment-secrets-write-only.integration.test.ts',
  'apps/server/test/quote-chain-finish.integration.test.ts',
];

/** Regexes matching Prisma-generated SQL text. */
const PRISMA_SQL_REGEX_ALLOW_LIST: Record<string, string> = {
  'apps/server/test/onboarding-manual-complete.integration.test.ts::SEED_INSERT':
    'Release 0 bound (the waiter filter of both V1-FU-BLUEPRINT-CONCURRENT-SEED race cases): waits on OQ-R0-RACE-BARRIER-MECHANICS.',
};

/** Race cases whose timeout is below the time their barrier waits may take. */
const RACE_BUDGET_ALLOW_LIST: Record<string, string> = {
  'apps/server/test/onboarding-manual-complete.integration.test.ts::with no blueprint row yet, both seed behind a th':
    'Release 0 bound: 60 to 70 s of waits and holders as read (two 20 s barrier waits, a 20 s maxWait) under the file\'s 30 s; waits on OQ-R0-RACE-BARRIER-MECHANICS.',
  "apps/server/test/onboarding-manual-complete.integration.test.ts::with the blueprint row there, the mirror's write":
    'Release 0 bound: 60 to 70 s of waits and holders as read (two 20 s barrier waits, a 20 s maxWait) under the file\'s 30 s; waits on OQ-R0-RACE-BARRIER-MECHANICS.',
  'apps/server/test/payment-secrets-write-only.integration.test.ts::[SEC2c-C01] RED-BEFORE: the owner clears a secre':
    'Release 0 bound (whatsapp-config-authority.json): 30 s of waits and holder as read, on vitest\'s 5 s default; an edit needs an owner ruling (not OQ-R0-RACE-BARRIER-MECHANICS).',
  'apps/server/test/payment-secrets-write-only.integration.test.ts::[SEC2c-C02] RED-BEFORE: a metaData writer that c':
    'Release 0 bound (whatsapp-config-authority.json): 20 s of waits and holder as read, on vitest\'s 5 s default; an edit needs an owner ruling (not OQ-R0-RACE-BARRIER-MECHANICS).',
  'apps/server/test/payment-secrets-write-only.integration.test.ts::[SEC2c-C03] RED-BEFORE: a storefront event (Site':
    'Release 0 bound (whatsapp-config-authority.json): 30 s of waits and holder as read, on vitest\'s 5 s default; an edit needs an owner ruling (not OQ-R0-RACE-BARRIER-MECHANICS).',
  "apps/server/test/contacts-patch-visibility.integration.test.ts::NEGATIVE CONTROL: the owner's and a system (no a":
    'Release 0 bound (contacts-patch-visibility.json): polling waits once per caller, about 44 s as read, under 30 s; an edit needs an owner ruling (not OQ-R0-RACE-BARRIER-MECHANICS).',
};

/** Files bound by Release 0 whose entries must name the open owner question. */
const R0_BOUND_PENDING_OQ = 'OQ-R0-RACE-BARRIER-MECHANICS';

interface FileScan {
  mixed: number[];
  probe: boolean;
  prismaRegexes: Array<{ name: string; line: number }>;
}

/**
 * The SQL text of a literal, a template (a substituted same-file string
 * constant is read in place; anything else reads as `$X`) or a `+` chain with
 * at least one literal or same-file string constant part. Null for anything else.
 */
function sqlText(node: ts.Node, consts: ReadonlyMap<string, string>): string | null {
  if (ts.isParenthesizedExpression(node)) return sqlText(node.expression, consts);
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  if (ts.isTemplateExpression(node)) {
    return node.head.text + node.templateSpans
      .map((s) => ` ${ts.isIdentifier(s.expression) ? consts.get(s.expression.text) ?? '$X' : '$X'} ${s.literal.text}`)
      .join('');
  }
  if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) {
    const parts: ts.Expression[] = [];
    const flatten = (e: ts.Expression): void => {
      if (ts.isBinaryExpression(e) && e.operatorToken.kind === ts.SyntaxKind.PlusToken) {
        flatten(e.left);
        flatten(e.right);
      } else {
        parts.push(e);
      }
    };
    flatten(node);
    const texts = parts.map((p) => sqlText(p, consts) ?? (ts.isIdentifier(p) ? consts.get(p.text) ?? null : null));
    if (texts.every((t) => t === null)) return null;
    return texts.map((t) => t ?? ' $X ').join('');
  }
  return null;
}

/** Same-file `const NAME = <SQL text>` declarations, in source order. */
function stringConstants(sf: ts.SourceFile): Map<string, string> {
  const consts = new Map<string, string>();
  const visit = (node: ts.Node) => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer
      && ts.isVariableDeclarationList(node.parent) && (node.parent.flags & ts.NodeFlags.Const) !== 0) {
      const text = sqlText(node.initializer, consts);
      if (text !== null) consts.set(node.name.text, text);
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return consts;
}

function enclosingName(node: ts.Node): string {
  for (let n: ts.Node | undefined = node.parent; n; n = n.parent) {
    if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name)) return n.name.text;
    if (ts.isPropertyAssignment(n) && (ts.isIdentifier(n.name) || ts.isStringLiteral(n.name))) return n.name.text;
  }
  return '<inline>';
}

/** Scan one file's source. Pure: the self-tests feed it planted sources. */
export function scanSource(fileName: string, text: string): FileScan {
  const sf = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true);
  const out: FileScan = { mixed: [], probe: false, prismaRegexes: [] };
  const consts = stringConstants(sf);
  const line = (n: ts.Node) => sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1;
  const visit = (node: ts.Node) => {
    if (node.kind === ts.SyntaxKind.RegularExpressionLiteral) {
      if (PRISMA_QUOTED.test(node.getText(sf))) out.prismaRegexes.push({ name: enclosingName(node), line: line(node) });
      return;
    }
    const sql = sqlText(node, consts);
    if (sql !== null) {
      if (BLOCKING.test(sql)) {
        out.probe = true;
        if (ACTIVITY.test(sql) && ACTIVITY_COLUMN.test(sql)) out.mixed.push(line(node));
      }
      return;
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return out;
}

/** Vitest's default case timeout: vitest.integration.config.ts sets none. */
const VITEST_DEFAULT_TIMEOUT_MS = 5_000;
/** The helper's barrier-wait default (waitForLockWaiter). */
const HELPER_WAIT_DEFAULT_MS = 20_000;
/** A barrier wait is a call to a function named waitFor*. */
const BARRIER_WAIT = /^waitFor/;

export interface RaceCase {
  key: string;
  line: number;
  budgetMs: number;
  timeoutMs: number | null;
  unresolved: string[];
}

/**
 * The race cases of one file (an `it` whose body calls a barrier wait) with
 * the time their waits may take and their timeout, read statically:
 *  - a wait is a call to a same-file function that polls (its own body has a
 *    `Date.now() + X` deadline or a counted `for` loop, a loop and a
 *    setTimeout sleep; a counted poll waits bound × sleep), whatever its
 *    name, or to a waitFor* function imported from the helper; a waitFor*
 *    call to anything else is a wait whose deadline is unresolved;
 *  - a wait costs its deadline: X (a literal, a constant, or a parameter: the
 *    call's argument or the parameter's default); for a helper wait, its
 *    `timeoutMs` option (the last argument) or 20 s;
 *  - a call to any other same-file function costs that function's body, so
 *    waits and holders inside helpers count;
 *  - a `$transaction(callback, options)` adds its `maxWait` (the holder may
 *    wait that long for its connection) when its callback waits, a helper
 *    opens it, or the case keeps it open (does not await it at once);
 *  - `for` loops (`<` or `<=` a known bound, from a known start; `for…of` a
 *    constant array) multiply their body; a loop that sleeps (setTimeout, a
 *    same-file sleep wrapper, an imported sleep or delay) is a poll, costed by
 *    its count times its sleeps or by the deadline its condition reads
 *    (`d = Date.now() + X`, or `Date.now() - start < X`); vi.waitFor costs its
 *    `timeout` option or 1 s; an async function called at once and not
 *    awaited (a background watcher) costs nothing; any other loop around a
 *    wait or a sleep, and any unread sleep, is reported unresolved;
 *  - a case is `it`, `test` or their .only/.concurrent/.sequential/.fails
 *    forms (it.each is not read);
 *  - the timeout is the case's third argument (a number, a constant, or a
 *    raceBudget({...}) call), else the file's `testTimeout`, else vitest's 5 s.
 * A wait whose deadline cannot be read is reported in `unresolved`.
 */
export function raceCases(fileName: string, text: string, budget: typeof raceBudget): RaceCase[] {
  const sf = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true);
  const consts = new Map<string, ts.Expression>();
  /** Names imported from the helper (its waits take a `timeoutMs` option). */
  const fromHelper = new Set<string>();
  /** Namespaces the helper is imported as (`import * as probe from …`). */
  const helperNamespaces = new Set<string>();
  /** Names imported from modules other than the helper (for refusing imported poll helpers). */
  const importedOther = new Set<string>();
  const fns = new Map<string, ts.SignatureDeclaration & { body?: ts.Node }>();
  const collect = (node: ts.Node) => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
      if (ts.isArrowFunction(node.initializer) || ts.isFunctionExpression(node.initializer)) fns.set(node.name.text, node.initializer);
      else if (ts.isVariableDeclarationList(node.parent) && (node.parent.flags & ts.NodeFlags.Const) !== 0) consts.set(node.name.text, node.initializer);
    }
    if (ts.isFunctionDeclaration(node) && node.name) fns.set(node.name.text, node);
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      const bindings = node.importClause?.namedBindings;
      if (node.moduleSpecifier.text.endsWith('helpers/pg-lock-probe.js')) {
        if (bindings && ts.isNamedImports(bindings)) for (const el of bindings.elements) fromHelper.add(el.name.text);
        if (bindings && ts.isNamespaceImport(bindings)) helperNamespaces.add(bindings.name.text);
      } else {
        if (node.importClause?.name) importedOther.add(node.importClause.name.text);
        if (bindings && ts.isNamedImports(bindings)) for (const el of bindings.elements) importedOther.add(el.name.text);
      }
    }
    ts.forEachChild(node, collect);
  };
  collect(sf);

  const num = (e: ts.Expression | undefined, scope: Map<string, number | null> = new Map(), depth = 0): number | null => {
    if (!e || depth > 8) return null;
    if (ts.isParenthesizedExpression(e) || ts.isAsExpression(e)) return num(e.expression, scope, depth + 1);
    if (ts.isNumericLiteral(e)) return Number(e.text);
    if (ts.isIdentifier(e)) {
      if (scope.has(e.text)) return scope.get(e.text) ?? null;
      return num(consts.get(e.text), scope, depth + 1);
    }
    if (ts.isPropertyAccessExpression(e)) {
      const obj = objectOf(e.expression, depth + 1);
      return obj ? num(prop(obj, e.name.text), scope, depth + 1) : null;
    }
    if (ts.isBinaryExpression(e)) {
      const l = num(e.left, scope, depth + 1);
      const r = num(e.right, scope, depth + 1);
      if (l === null || r === null) return null;
      if (e.operatorToken.kind === ts.SyntaxKind.AsteriskToken) return l * r;
      if (e.operatorToken.kind === ts.SyntaxKind.PlusToken) return l + r;
      return null;
    }
    if (ts.isCallExpression(e) && ts.isIdentifier(e.expression) && e.expression.text === 'raceBudget') {
      const obj = objectOf(e.arguments[0], depth + 1);
      if (!obj) return null;
      const opts: Record<string, number> = {};
      for (const p of obj.properties) {
        const name = ts.isPropertyAssignment(p) || ts.isShorthandPropertyAssignment(p) ? p.name.getText(sf) : null;
        const value = ts.isPropertyAssignment(p) ? num(p.initializer, scope, depth + 1) : ts.isShorthandPropertyAssignment(p) ? num(p.name, scope, depth + 1) : null;
        if (name === null || value === null) return null;
        opts[name] = value;
      }
      return budget(opts as Parameters<typeof raceBudget>[0]);
    }
    return null;
  };
  const objectOf = (e: ts.Expression | undefined, depth = 0): ts.ObjectLiteralExpression | null => {
    if (!e || depth > 8) return null;
    if (ts.isObjectLiteralExpression(e)) return e;
    if (ts.isIdentifier(e)) return objectOf(consts.get(e.text), depth + 1);
    if (ts.isAsExpression(e) || ts.isParenthesizedExpression(e)) return objectOf(e.expression, depth + 1);
    return null;
  };
  const prop = (obj: ts.ObjectLiteralExpression, name: string): ts.Expression | undefined => {
    for (const p of obj.properties) {
      if (ts.isPropertyAssignment(p) && p.name.getText(sf) === name) return p.initializer;
      if (ts.isShorthandPropertyAssignment(p) && p.name.text === name) return p.name;
    }
    return undefined;
  };
  const calleeName = (c: ts.CallExpression) =>
    ts.isIdentifier(c.expression) ? c.expression.text : ts.isPropertyAccessExpression(c.expression) ? c.expression.name.text : '';

  /**
   * The delay of a sleep call: setTimeout(fn, ms), or a call to a same-file
   * sleep wrapper (a function with a setTimeout and no loop), or to an
   * imported `sleep`/`delay`. Undefined when the call is no sleep; null when
   * it is one whose delay cannot be read.
   */
  const sleepDelay = (call: ts.CallExpression, scope: Map<string, number | null> = new Map()): number | null | undefined => {
    if (call.expression.getText(sf) === 'setTimeout') return call.arguments[1] ? num(call.arguments[1], scope) : null;
    if (!ts.isIdentifier(call.expression)) return undefined;
    const name = call.expression.text;
    const fn = fns.get(name);
    if (fn?.body) {
      let timeout: ts.CallExpression | undefined;
      let loop = false;
      const visit = (n: ts.Node) => {
        if (ts.isCallExpression(n) && n.expression.getText(sf) === 'setTimeout') timeout ??= n;
        if (ts.isForStatement(n) || ts.isForOfStatement(n) || ts.isWhileStatement(n) || ts.isDoStatement(n)) loop = true;
        ts.forEachChild(n, visit);
      };
      visit(fn.body);
      if (!timeout || loop) return undefined;
      const inner = new Map<string, number | null>();
      fn.parameters.forEach((p, i) => {
        if (ts.isIdentifier(p.name)) inner.set(p.name.text, call.arguments[i] ? num(call.arguments[i], scope) : num(p.initializer));
      });
      return timeout.arguments[1] ? num(timeout.arguments[1], inner) : null;
    }
    if (!consts.has(name) && /^(sleep|delay)$/.test(name)) return call.arguments[0] ? num(call.arguments[0], scope) : null;
    return undefined;
  };
  /** Whether `node` (arrow functions included) makes a sleep call. */
  const sleeps = (node: ts.Node): boolean => {
    let found = false;
    const visit = (n: ts.Node) => {
      if (ts.isCallExpression(n) && sleepDelay(n) !== undefined) found = true;
      if (!found) ts.forEachChild(n, visit);
    };
    visit(node);
    return found;
  };
  /** The summed delays of the sleep calls in `node`, or null if one cannot be read. */
  const sleepTotal = (node: ts.Node, scope: Map<string, number | null> = new Map()): number | null => {
    let total: number | null = 0;
    const visit = (n: ts.Node) => {
      if (ts.isCallExpression(n)) {
        const d = sleepDelay(n, scope);
        if (d !== undefined) total = d === null || total === null ? null : total + d;
      }
      ts.forEachChild(n, visit);
    };
    visit(node);
    return total;
  };

  /** The deadline of a same-file wait function called with `args`. */
  const deadlineOf = (name: string, args: readonly ts.Expression[], seen: Set<string>): number | null => {
    const fn = fns.get(name);
    if (!fn || !fn.body || seen.has(name)) return null;
    seen.add(name);
    const scope = new Map<string, number | null>();
    fn.parameters.forEach((p, i) => {
      if (ts.isIdentifier(p.name)) scope.set(p.name.text, args[i] ? num(args[i]) : num(p.initializer));
    });
    let found: number | null = null;
    const visit = (n: ts.Node) => {
      if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.PlusToken
        && ts.isCallExpression(n.left) && n.left.expression.getText(sf) === 'Date.now') {
        const v = num(n.right, scope);
        if (v !== null) found = Math.max(found ?? 0, v);
      }
      if (ts.isCallExpression(n) && fns.has(calleeName(n)) && calleeName(n) !== name) {
        const v = deadlineOf(calleeName(n), n.arguments, seen);
        if (v !== null) found = Math.max(found ?? 0, v);
      }
      ts.forEachChild(n, visit);
    };
    visit(fn.body);
    if (found === null) {
      // A counted poll: `for (let i = 0; i < N; i++) { …; await sleep(M) }` waits about N × M.
      const counted = (n: ts.Node) => {
        if (ts.isForStatement(n)) {
          const times = iterations(n);
          const delay = sleeps(n.statement) ? sleepTotal(n.statement, scope) : null;
          if (times !== null && delay !== null) found = Math.max(found ?? 0, times * delay);
        }
        ts.forEachChild(n, counted);
      };
      counted(fn.body);
    }
    return found;
  };

  const cases: RaceCase[] = [];
  const fileTimeout = (() => {
    let t: number | null = null;
    const visit = (n: ts.Node) => {
      if (ts.isCallExpression(n) && n.expression.getText(sf) === 'vi.setConfig') {
        const opts = objectOf(n.arguments[0]);
        const v = opts ? prop(opts, 'testTimeout') : undefined;
        if (v) t = num(v);
      }
      ts.forEachChild(n, visit);
    };
    visit(sf);
    return t;
  })();

  const lineOf = (n: ts.Node) => sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1;

  /** A same-file function polls when its own body has a `Date.now() + X` deadline, a loop and a sleep. */
  const pollMemo = new Map<string, boolean>();
  const polls = (name: string): boolean => {
    if (pollMemo.has(name)) return pollMemo.get(name)!;
    const fn = fns.get(name);
    let deadline = false;
    let loop = false;
    let sleep = false;
    const visit = (n: ts.Node) => {
      if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.PlusToken
        && ts.isCallExpression(n.left) && n.left.expression.getText(sf) === 'Date.now') deadline = true;
      if (ts.isForStatement(n) || ts.isWhileStatement(n) || ts.isDoStatement(n)) loop = true;
      if (ts.isForStatement(n) && iterations(n) !== null) deadline = true; // a counted poll
      if (ts.isCallExpression(n) && sleepDelay(n) !== undefined) sleep = true;
      // A nested function's loop is its own.
      if (n !== fn?.body && (ts.isFunctionDeclaration(n) || ts.isFunctionExpression(n))) return;
      ts.forEachChild(n, visit);
    };
    if (fn?.body) visit(fn.body);
    const result = deadline && loop && sleep;
    pollMemo.set(name, result);
    return result;
  };

  interface Ctx { unresolved: string[]; waits: number; inHelper: boolean; stack: Set<string>; body: ts.Node }

  /**
   * The deadline a poll loop's condition reads: `d` with `const d = Date.now() + X`
   * (in the loop's initializer or the case body), or `Date.now() - start < X`.
   */
  const loopDeadline = (cond: ts.Node | undefined, scopes: Array<ts.Node | undefined>): number | null => {
    let deadline: number | null = null;
    const visit = (n: ts.Node) => {
      if (ts.isIdentifier(n)) {
        for (const scope of scopes) {
          const d = scope ? deadlineConst(scope, n.text) : null;
          if (d !== null) deadline = Math.max(deadline ?? 0, d);
        }
      }
      if (ts.isBinaryExpression(n) && (n.operatorToken.kind === ts.SyntaxKind.LessThanToken || n.operatorToken.kind === ts.SyntaxKind.LessThanEqualsToken)
        && ts.isBinaryExpression(n.left) && n.left.operatorToken.kind === ts.SyntaxKind.MinusToken
        && ts.isCallExpression(n.left.left) && n.left.left.expression.getText(sf) === 'Date.now') {
        const d = num(n.right);
        if (d !== null) deadline = Math.max(deadline ?? 0, d);
      }
      ts.forEachChild(n, visit);
    };
    if (cond) visit(cond);
    return deadline;
  };

  /** X in `const <name> = Date.now() + X` anywhere in `body`. */
  const deadlineConst = (body: ts.Node, name: string): number | null => {
    let found: number | null = null;
    const visit = (n: ts.Node) => {
      if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.name.text === name && n.initializer
        && ts.isBinaryExpression(n.initializer) && n.initializer.operatorToken.kind === ts.SyntaxKind.PlusToken
        && ts.isCallExpression(n.initializer.left) && n.initializer.left.expression.getText(sf) === 'Date.now') {
        found = num(n.initializer.right);
      }
      ts.forEachChild(n, visit);
    };
    visit(body);
    return found;
  };

  /** How many times a loop runs, or null. */
  const iterations = (loop: ts.ForStatement | ts.ForOfStatement): number | null => {
    if (ts.isForOfStatement(loop)) {
      let e: ts.Expression | undefined = loop.expression;
      for (let i = 0; i < 8 && e; i++) {
        if (ts.isIdentifier(e)) e = consts.get(e.text);
        else if (ts.isAsExpression(e) || ts.isParenthesizedExpression(e) || ts.isSatisfiesExpression(e)) e = e.expression;
        else break;
      }
      return e && ts.isArrayLiteralExpression(e) ? e.elements.length : null;
    }
    let cond = loop.condition;
    // `i < N && !done` runs at most N times.
    while (cond && ts.isBinaryExpression(cond) && cond.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken) cond = cond.left;
    if (!cond || !ts.isBinaryExpression(cond)) return null;
    const inclusive = cond.operatorToken.kind === ts.SyntaxKind.LessThanEqualsToken;
    if (!inclusive && cond.operatorToken.kind !== ts.SyntaxKind.LessThanToken) return null;
    const bound = num(cond.right);
    if (bound === null) return null;
    let start = 0;
    const init = loop.initializer;
    if (init && ts.isVariableDeclarationList(init) && init.declarations.length === 1 && init.declarations[0].initializer) {
      const v = num(init.declarations[0].initializer);
      if (v === null) return null;
      start = v;
    }
    return Math.max(0, bound - start + (inclusive ? 1 : 0));
  };

  /**
   * FU-TLP-CENSUS-NESTED-HOLDERS: maxWait of any $transaction holder opened
   * inside a polling function (or a same-file helper it calls).
   */
  const holderMaxWaitIn = (body: ts.Node, seen: Set<string>): number => {
    let total = 0;
    const visit = (n: ts.Node) => {
      if (ts.isCallExpression(n)) {
        const name = calleeName(n);
        if (name === '$transaction' && n.arguments.length >= 2) {
          const opts = objectOf(n.arguments[1]);
          total += opts ? num(prop(opts, 'maxWait')) ?? 0 : 0;
        } else if (ts.isIdentifier(n.expression) && fns.has(name) && !seen.has(name)) {
          seen.add(name);
          const fn = fns.get(name)!;
          if (fn.body) total += holderMaxWaitIn(fn.body, seen);
        }
      }
      ts.forEachChild(n, visit);
    };
    visit(body);
    return total;
  };

  /** FU-TLP-CENSUS-POLL-SHAPES: a same-file function that sleeps and calls itself recursively. */
  const recursivePollMemo = new Map<string, boolean>();
  const isRecursivePoll = (name: string): boolean => {
    if (recursivePollMemo.has(name)) return recursivePollMemo.get(name)!;
    const fn = fns.get(name);
    let callsSelf = false;
    const visit = (n: ts.Node) => {
      if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === name) callsSelf = true;
      if (!callsSelf) ts.forEachChild(n, visit);
    };
    if (fn?.body) visit(fn.body);
    const result = Boolean(fn?.body && callsSelf && sleeps(fn.body));
    recursivePollMemo.set(name, result);
    return result;
  };

  /** Names imported from another module that look like polling helpers (outside pg-lock-probe.js). */
  const IMPORTED_POLL_NAME = /^(?:waitFor|waitUntil|poll[A-Z]|until[A-Z])/;

  /** True when an unawaited IIFE is fire-and-forget (its return value is discarded, not kept to await later). */
  const isDiscardedIife = (call: ts.CallExpression): boolean => {
    let cur: ts.Node = call;
    while (cur.parent && (ts.isParenthesizedExpression(cur.parent) || ts.isVoidExpression(cur.parent))) cur = cur.parent;
    // Allow `(async () => ...)().catch(...)` as a top-level expression statement.
    if (
      cur.parent
      && ts.isPropertyAccessExpression(cur.parent)
      && cur.parent.expression === cur
      && (cur.parent.name.text === 'catch' || cur.parent.name.text === 'finally')
      && cur.parent.parent
      && ts.isCallExpression(cur.parent.parent)
    ) {
      cur = cur.parent.parent;
    }
    return Boolean(cur.parent && ts.isExpressionStatement(cur.parent));
  };

  /** True when an unawaited IIFE is inside a cancellable watcher helper (`return { ..., stop: () => ... }`). */
  const isCancellableWatcherHelper = (call: ts.CallExpression): boolean => {
    let cur: ts.Node | undefined = call.parent;
    while (cur && !ts.isFunctionDeclaration(cur) && !ts.isFunctionExpression(cur) && !ts.isArrowFunction(cur)) {
      cur = cur.parent;
    }
    if (!cur) return false;
    let hasStopReturn = false;
    const visit = (n: ts.Node) => {
      if (ts.isReturnStatement(n) && n.expression) {
        const obj = objectOf(n.expression);
        if (obj && prop(obj, 'stop')) hasStopReturn = true;
      }
      if (!hasStopReturn) ts.forEachChild(n, visit);
    };
    visit(cur);
    return hasStopReturn;
  };

  const costOf = (node: ts.Node, ctx: Ctx): number => {
    if (ts.isForStatement(node) || ts.isForOfStatement(node)) {
      // A loop that sleeps is a poll: each pass costs its waits and its sleeps.
      const polling = sleeps(node.statement);
      if (polling) ctx.waits += 1;
      const bodyCost = costOf(node.statement, ctx);
      const sleepCost = polling ? sleepTotal(node.statement) : 0;
      if (polling && sleepCost === null) ctx.unresolved.push(`poll sleep (line ${lineOf(node)})`);
      const pass = bodyCost + (sleepCost ?? 0);
      if (pass === 0) return 0;
      const times = iterations(node);
      if (times === null) {
        const deadline = polling && ts.isForStatement(node) ? loopDeadline(node.condition, [node.initializer, ctx.body]) : null;
        // FU-TLP-CENSUS-POLL-SHAPES: reuse bodyCost instead of traversing node.statement a second time.
        if (deadline !== null) return deadline + bodyCost;
        ctx.unresolved.push(`loop bound (line ${lineOf(node)})`);
        return pass;
      }
      return times * pass;
    }
    if (ts.isWhileStatement(node) || ts.isDoStatement(node)) {
      const inner = costOf(node.statement, ctx);
      if (sleeps(node.statement)) {
        // An inline poll: its deadline is a `Date.now() + X` constant its condition reads.
        ctx.waits += 1;
        const deadline = loopDeadline(node.expression, [ctx.body]);
        if (deadline === null) ctx.unresolved.push(`poll loop (line ${lineOf(node)})`);
        return (deadline ?? 0) + inner;
      }
      if (inner > 0) ctx.unresolved.push(`loop bound (line ${lineOf(node)})`);
      return inner;
    }
    if (ts.isCallExpression(node)) {
      // FU-TLP-CENSUS-POLL-SHAPES: refuse setInterval-based polls (unbounded/untracked).
      if (node.expression.getText(sf) === 'setInterval') {
        ctx.waits += 1;
        ctx.unresolved.push(`setInterval poll (line ${lineOf(node)})`);
        return 0;
      }
      // A background loop: an async function called at once and discarded (or returned with a stop handle)
      // does not hold the case; if kept and it sleeps without a stop handle, refuse as a deferred async poll.
      let callee: ts.Expression = node.expression;
      while (ts.isParenthesizedExpression(callee)) callee = callee.expression;
      if ((ts.isArrowFunction(callee) || ts.isFunctionExpression(callee)) && !ts.isAwaitExpression(node.parent)) {
        if (isDiscardedIife(node) || (ctx.inHelper && isCancellableWatcherHelper(node))) return 0;
        if (sleeps(callee)) {
          ctx.waits += 1;
          ctx.unresolved.push(`deferred async poll (line ${lineOf(node)})`);
          return 0;
        }
        return costOf(callee, ctx);
      }
      if (node.expression.getText(sf) === 'vi.waitFor') {
        // vitest's own poll: its `timeout` option, 1 s by default.
        ctx.waits += 1;
        const opts = objectOf(node.arguments[1]);
        const t = opts && prop(opts, 'timeout') ? num(prop(opts, 'timeout')) : 1_000;
        if (t === null) ctx.unresolved.push(`vi.waitFor timeout (line ${lineOf(node)})`);
        return (t ?? 0) + node.arguments.reduce((sum, a) => sum + costOf(a, ctx), 0);
      }
      const name = calleeName(node);
      const inArgs = node.arguments.reduce((sum, a) => sum + costOf(a, ctx), 0);
      const local = ts.isIdentifier(node.expression) && fns.has(name);
      const viaNamespace = ts.isPropertyAccessExpression(node.expression) && ts.isIdentifier(node.expression.expression)
        && helperNamespaces.has(node.expression.expression.text);
      const helperWait = BARRIER_WAIT.test(name) && ((ts.isIdentifier(node.expression) && fromHelper.has(name)) || viaNamespace);
      const propertyWait = ts.isPropertyAccessExpression(node.expression) && BARRIER_WAIT.test(name) && !viaNamespace;
      const importedPoll = !local && !fromHelper.has(name) && ts.isIdentifier(node.expression)
        && importedOther.has(name) && IMPORTED_POLL_NAME.test(name);
      if (local && isRecursivePoll(name)) {
        ctx.waits += 1;
        ctx.unresolved.push(`recursive poll ${name} (line ${lineOf(node)})`);
        return inArgs;
      }
      if ((local && polls(name)) || helperWait || propertyWait || importedPoll
        || (!local && !fromHelper.has(name) && ts.isIdentifier(node.expression) && BARRIER_WAIT.test(name))) {
        ctx.waits += 1;
        let ms: number | null;
        let nestedHolders = 0;
        if (local) {
          ms = deadlineOf(name, node.arguments, new Set());
          const fn = fns.get(name);
          if (fn?.body) nestedHolders = holderMaxWaitIn(fn.body, new Set([name]));
        } else if (helperWait) {
          const opts = node.arguments.length > 0 ? objectOf(node.arguments[node.arguments.length - 1]) : null;
          ms = opts && prop(opts, 'timeoutMs') ? num(prop(opts, 'timeoutMs')) : HELPER_WAIT_DEFAULT_MS;
        } else {
          ms = null;
        }
        if (ms === null) ctx.unresolved.push(`${propertyWait ? node.expression.getText(sf) : name} (line ${lineOf(node)})`);
        return (ms ?? 0) + nestedHolders + inArgs;
      }
      if (local && !ctx.stack.has(name)) {
        // A same-file helper: its waits and the holders it opens are the case's.
        const fn = fns.get(name)!;
        ctx.stack.add(name);
        const wasInHelper = ctx.inHelper;
        ctx.inHelper = true;
        const inner = fn.body ? costOf(fn.body, ctx) : 0;
        ctx.inHelper = wasInHelper;
        ctx.stack.delete(name);
        return inArgs + inner;
      }
      const kept = !ts.isAwaitExpression(node.parent) && !(ts.isParenthesizedExpression(node.parent) && ts.isAwaitExpression(node.parent.parent));
      if (name === '$transaction' && node.arguments.length >= 2 && (inArgs > 0 || ctx.inHelper || kept)) {
        // A holder: one whose callback waits, one a helper opens, or one the case keeps open (not awaited at once).
        const opts = objectOf(node.arguments[1]);
        return (opts ? num(prop(opts, 'maxWait')) ?? 0 : 0) + inArgs;
      }
      return inArgs + costOf(node.expression, ctx);
    }
    let sum = 0;
    ts.forEachChild(node, (c) => { sum += costOf(c, ctx); });
    return sum;
  };

  const visit = (node: ts.Node) => {
    const callee = ts.isCallExpression(node) ? node.expression : null;
    const isCase = !!callee && node.kind === ts.SyntaxKind.CallExpression && (
      (ts.isIdentifier(callee) && (callee.text === 'it' || callee.text === 'test'))
      || (ts.isPropertyAccessExpression(callee) && ts.isIdentifier(callee.expression)
        && (callee.expression.text === 'it' || callee.expression.text === 'test')
        && ['only', 'concurrent', 'sequential', 'fails'].includes(callee.name.text)));
    if (isCase && ts.isCallExpression(node) && node.arguments.length >= 2) {
      const ctx: Ctx = { unresolved: [], waits: 0, inHelper: false, stack: new Set(), body: node.arguments[1] };
      const budgetMs = costOf(node.arguments[1], ctx);
      if (ctx.waits > 0) {
        const title = node.arguments[0];
        const titleText = ts.isStringLiteralLike(title) ? title.text : title.getText(sf).replace(/^`|`$/g, '');
        const timeout = node.arguments[2] ? num(node.arguments[2]) : fileTimeout ?? VITEST_DEFAULT_TIMEOUT_MS;
        if (node.arguments[2] && timeout === null) ctx.unresolved.push('the case timeout');
        cases.push({ key: `${fileName}::${titleText.slice(0, 48)}`, line: lineOf(node), budgetMs, timeoutMs: timeout, unresolved: ctx.unresolved });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return cases;
}

function walk(dir: string, out: string[] = []): string[] {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name !== 'node_modules') walk(full, out);
    } else if (SCANNED.test(e.name)) {
      out.push(full);
    }
  }
  return out;
}

function scanTests() {
  const files = walk(TEST_DIR).sort();
  const mixed: Record<string, number> = {};
  const probeFiles: string[] = [];
  const prisma: string[] = [];
  let helper: FileScan | undefined;
  for (const abs of files) {
    const rel = relative(REPO, abs).split(sep).join('/');
    const scan = scanSource(rel, readFileSync(abs, 'utf8'));
    if (rel === HELPER) {
      helper = scan;
      continue;
    }
    if (scan.mixed.length > 0) mixed[rel] = scan.mixed.length;
    if (scan.probe) probeFiles.push(rel);
    for (const r of scan.prismaRegexes) prisma.push(`${rel}::${r.name}`);
  }
  return { filesScanned: files.length, mixed, probeFiles, prisma: prisma.sort(), helper };
}

describe('V1-TEST-LOCK-PROBE-HELPER: lock probes go through test/helpers/pg-lock-probe.js', () => {
  const scan = scanTests();

  it('[C01] scanner self-test: a planted mixed statement, a bare probe and a Prisma-text regex are each found; app SQL and a lone activity read are not', () => {
    const planted = scanSource('apps/server/test/planted.integration.test.ts', [
      'const WAIT = /^INSERT INTO "public"\\."widgets"/;',
      'const OWN = /^SELECT id FROM widgets WHERE id = \\$1 FOR UPDATE/;',
      'async function f(db: any, pid: number) {',
      '  await db.$queryRaw`SELECT a.pid, a.query FROM pg_stat_activity a WHERE ${pid} = ANY(pg_blocking_pids(a.pid))`;',
      "  await db.query('SELECT 1 FROM pg_stat_activity h WHERE h.state = $1 AND EXISTS (SELECT 1 WHERE h.pid = ANY(pg_blocking_pids($2)))');",
      '  await db.query(`SELECT count(*) FROM pg_stat_activity a WHERE $1 = ANY(pg_blocking_pids(a.pid))`);',
      "  await db.query('SELECT pid, wait_event FROM pg_stat_activity');",
      '}',
    ].join('\n'));
    expect(planted.mixed).toEqual([4, 5]);
    expect(planted.probe).toBe(true);
    expect(planted.prismaRegexes).toEqual([{ name: 'WAIT', line: 1 }]);

    const bare = scanSource('apps/server/test/bare.integration.test.ts',
      "const n = (db: any) => db.query('SELECT count(*) FROM pg_stat_activity a WHERE $1 = ANY(pg_blocking_pids(a.pid))');");
    expect(bare).toEqual({ mixed: [], probe: true, prismaRegexes: [] });

    // A statement split across `+` or built from a same-file constant is read whole.
    const split = scanSource('apps/server/test/split.integration.test.ts', [
      "const q = (db: any) => db.query('SELECT a.state FROM pg_stat_activity a ' + 'WHERE $1 = ANY(pg_blocking_pids(a.pid))');",
      'const B = `WITH RECURSIVE b(pid) AS (SELECT a.pid FROM pg_stat_activity a WHERE $1 = ANY(pg_blocking_pids(a.pid)))`;',
      'const r = (db: any) => db.query(`${B} SELECT a.query FROM b JOIN pg_stat_activity a ON a.pid = b.pid`);',
    ].join('\n'));
    expect(split.mixed).toEqual([1, 3]);
    const joined = scanSource('apps/server/test/joined.integration.test.ts', [
      "const A = 'SELECT a.state FROM pg_stat_activity a ';",
      "const W = 'WHERE 1 = ANY(pg_blocking_pids(a.pid))';",
      'const j = (db: any) => db.query(A + W);',
    ].join('\n'));
    expect(joined.mixed).toEqual([3]);
    expect(split.probe).toBe(true);

    const clean = scanSource('apps/server/test/clean.integration.test.ts',
      "const q = (db: any) => db.query('SELECT state FROM pg_stat_activity'); // pg_blocking_pids in a comment is not SQL");
    expect(clean).toEqual({ mixed: [], probe: false, prismaRegexes: [] });
  });

  it('[C02] the scan looked: at least 400 test files, and the helper holds the one allowed mixed statement', () => {
    expect(scan.filesScanned).toBeGreaterThanOrEqual(400);
    expect(scan.helper, `${HELPER} was not scanned`).toBeDefined();
    expect(scan.helper!.mixed.length, 'the helper sampler is the one statement that may mix').toBe(1);
  });

  it('[C03] a statement mixing pg_stat_activity state, query or wait columns with pg_blocking_pids appears only in the helper and the files listed', () => {
    expect(scan.mixed).toEqual(MIXED_PROBE_ALLOW_LIST);
  });

  it('[C04] the files with a hand-written pg_blocking_pids probe are exactly those listed (no new one)', () => {
    expect(scan.probeFiles).toEqual([...HAND_WRITTEN_PROBE_FILES].sort());
  });

  it('[C05] a test regex matching Prisma-quoted SQL ("public"\\.) appears only where listed', () => {
    expect(scan.prisma).toEqual(Object.keys(PRISMA_SQL_REGEX_ALLOW_LIST).sort());
  });

  it('[C06] a listed file bound by Release 0 stays listed whole, its entries naming the open owner question', () => {
    const index = JSON.parse(readFileSync(join(REPO, 'scripts/proof-admission/release0-index.json'), 'utf8'));
    const bound = new Set(Object.keys(index.suites ?? {}).map((f) => `apps/server/${f}`));
    expect(bound.size, 'release0-index.json suites were read').toBeGreaterThan(10);
    const omc = 'apps/server/test/onboarding-manual-complete.integration.test.ts';
    expect(bound.has(omc), `${omc} is Release 0 bound in release0-index.json`).toBe(true);
    // Every bound file the scan finds stays on every list it is found by.
    const boundMixed = Object.keys(scan.mixed).filter((f) => bound.has(f));
    const boundProbe = scan.probeFiles.filter((f) => bound.has(f));
    const boundPrisma = scan.prisma.filter((k) => bound.has(k.split('::')[0]));
    expect(boundMixed).toEqual([omc]);
    // Bare probes (no activity column) in bound suites: listed, never edited by a census packet.
    expect(boundProbe).toEqual([
      'apps/server/test/contacts-patch-visibility.integration.test.ts',
      'apps/server/test/ledger-write-door.integration.test.ts',
      omc,
      'apps/server/test/payment-secrets-write-only.integration.test.ts',
    ]);
    for (const f of boundProbe) expect(HAND_WRITTEN_PROBE_FILES, f).toContain(f);
    expect(boundPrisma).toEqual([`${omc}::SEED_INSERT`]);
    // The mixed list's reasons are comments: the line above a bound file's entry names the question.
    const lines = readFileSync(__filename, 'utf8').split('\n');
    for (const f of boundMixed) {
      const at = lines.findIndex((l) => l.includes(`'${f}': `));
      expect(lines[at - 1], f).toContain(R0_BOUND_PENDING_OQ);
    }
    for (const k of boundPrisma) expect(PRISMA_SQL_REGEX_ALLOW_LIST[k], k).toContain(R0_BOUND_PENDING_OQ);
    // Race cases: only bound suites are allowed short, the OMC ones tied to the question.
    for (const [k, reason] of Object.entries(RACE_BUDGET_ALLOW_LIST)) {
      expect(bound.has(k.split('::')[0]), `${k} is in a Release 0 bound suite`).toBe(true);
      expect(reason).toContain('Release 0 bound');
      if (k.startsWith(`${omc}::`)) expect(reason, k).toContain(R0_BOUND_PENDING_OQ);
    }
  });

  it('[C08a] race-budget scanner self-test: loops multiply, a holder maxWait counts once, parameters and defaults resolve, raceBudget timeouts are read', () => {
    const planted = raceCases('apps/server/test/planted.integration.test.ts', [
      "import { waitForLockWaiter, raceBudget } from './helpers/pg-lock-probe.js';",
      'const BARRIER = 15_000;',
      'const TX = { maxWait: 10_000, timeout: 30_000 };',
      'async function waitForA(pid: number, ms = 20_000) { const deadline = Date.now() + ms; while (Date.now() < deadline + pid) await new Promise((r) => setTimeout(r, 5)); }',
      'async function waitFor<T>(p: () => T) { const d = Date.now() + BARRIER; for (;;) { if (Date.now() > d) return p; await new Promise((r) => setTimeout(r, 5)); } }',
      'async function waitForB() { return waitFor(() => 1); }',
      "it('loops', async () => { for (let i = 0; i < 5; i++) { await db.$transaction(async () => { await waitForB(); }, TX); } }, 60_000);",
      "it('two waits', async () => { await waitForA(1); await waitForA(2, 5_000); });",
      "it('budgeted', async () => { await waitForLockWaiter(run, 1, spec, { timeoutMs: BARRIER }); }, raceBudget({ waits: 1, barrierMs: BARRIER, maxWaitMs: TX.maxWait }));",
      "it('no wait', async () => { await sleep(1); });",
      "it('unknown', async () => { await waitForElsewhere(); await waitForA(1, later()); });",
    ].join('\n'), raceBudget);
    expect(planted.map((c) => [c.key.split('::')[1], c.budgetMs, c.timeoutMs, c.unresolved])).toEqual([
      ['loops', 5 * (10_000 + 15_000), 60_000, []],
      ['two waits', 25_000, VITEST_DEFAULT_TIMEOUT_MS, []],
      ['budgeted', 15_000, raceBudget({ waits: 1, barrierMs: 15_000, maxWaitMs: 10_000 }), []],
      ['unknown', 0, VITEST_DEFAULT_TIMEOUT_MS, ['waitForElsewhere (line 11)', 'waitForA (line 11)']],
    ]);
  });

  it('[C08b] race-budget scanner self-test: a polling wait of any name, a holder opened in a helper, for-of and <= loops count; an unknown loop bound is reported', () => {
    const planted = raceCases('apps/server/test/planted2.integration.test.ts', [
      'const PIPES = [1, 2, 3];',
      'async function untilWaiting(pid: number) { const deadline = Date.now() + 15_000; while (Date.now() < deadline) { await new Promise((r) => setTimeout(r, 25)); } return pid; }',
      'async function hold(id: string) { let ready!: () => void; const p = new Promise<void>((r) => { ready = r; }); db.$transaction(async () => { ready(); await p; }, { maxWait: 10_000, timeout: 30_000 }); return { id, p }; }',
      'async function landBetween(pid: number) { await untilWaiting(pid); return pid; }',
      "it('helper holder and until', async () => { await hold('a'); await untilWaiting(1); await untilWaiting(2); });",
      "it('for of', async () => { for (const p of PIPES) { await hold('b'); await landBetween(p); } }, 60_000);",
      "it('inclusive', async () => { for (let i = 1; i <= 2; i++) await untilWaiting(i); }, 40_000);",
      "it('unknown bound', async () => { for (let i = 0; i < n(); i++) await untilWaiting(i); });",
      "it('not a wait', async () => { const later = new Date(Date.now() + 86_400_000); await save(later); });",
      'async function untilBlocked(pid: number) { for (let i = 0; i < 400; i++) { if (await blocked(pid)) return; await new Promise((r) => setTimeout(r, 25)); } }',
      "it('counted poll', async () => { await untilBlocked(1); });",
      "test('test form', async () => { await untilBlocked(2); });",
      "it.concurrent('concurrent form', async () => { await untilBlocked(3); }, 20_000);",
    ].join('\n'), raceBudget);
    expect(planted.map((c) => [c.key.split('::')[1], c.budgetMs, c.timeoutMs, c.unresolved])).toEqual([
      ['helper holder and until', 10_000 + 2 * 15_000, VITEST_DEFAULT_TIMEOUT_MS, []],
      ['for of', 3 * (10_000 + 15_000), 60_000, []],
      ['inclusive', 2 * 15_000, 40_000, []],
      ['unknown bound', 15_000, VITEST_DEFAULT_TIMEOUT_MS, ['loop bound (line 8)']],
      ['counted poll', 400 * 25, VITEST_DEFAULT_TIMEOUT_MS, []],
      ['test form', 400 * 25, VITEST_DEFAULT_TIMEOUT_MS, []],
      ['concurrent form', 400 * 25, 20_000, []],
    ]);
  });

  it('[C08c] race-budget scanner self-test: an inline poll loop, a poll sleeping through a sleep() helper and a wait called as a property are costed or reported; testTimeout is read from vi.setConfig only', () => {
    const planted = raceCases('apps/server/test/planted3.integration.test.ts', [
      "import * as probe from './helpers/pg-lock-probe.js';",
      'const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));',
      'async function whileRowHeld(pid: number) { for (let i = 0; i < 40; i++) { if (await free(pid)) return; await sleep(50); } }',
      "const OPTS = { testTimeout: 99_000 };",
      "it('inline deadline poll', async () => { await db.$transaction(async () => { const deadline = Date.now() + 5_000; while (Date.now() < deadline) { if (await seen()) break; await new Promise((r) => setTimeout(r, 25)); } }, { maxWait: 10_000 }); });",
      "it('inline counted poll', async () => { for (let i = 0; i < 100; i++) { if (await seen()) break; await sleep(20); } });",
      "it('sleep helper poll', async () => { await whileRowHeld(1); await whileRowHeld(2); });",
      "it('namespace wait', async () => { await probe.waitForLockWaiter(run, 1, spec, { timeoutMs: 7_000 }); });",
      "it('other property wait', async () => { await other.waitForThing(1); });",
      "it('inline poll, deadline unread', async () => { while (!(await seen())) await sleep(10); });",
    ].join('\n'), raceBudget);
    expect(planted.map((c) => [c.key.split('::')[1], c.budgetMs, c.timeoutMs, c.unresolved])).toEqual([
      ['inline deadline poll', 10_000 + 5_000, VITEST_DEFAULT_TIMEOUT_MS, []],
      ['inline counted poll', 100 * 20, VITEST_DEFAULT_TIMEOUT_MS, []],
      ['sleep helper poll', 2 * 40 * 50, VITEST_DEFAULT_TIMEOUT_MS, []],
      ['namespace wait', 7_000, VITEST_DEFAULT_TIMEOUT_MS, []],
      ['other property wait', 0, VITEST_DEFAULT_TIMEOUT_MS, ['other.waitForThing (line 9)']],
      ['inline poll, deadline unread', 0, VITEST_DEFAULT_TIMEOUT_MS, ['poll loop (line 10)']],
    ]);
    // A file's testTimeout is the one vi.setConfig sets, not any object's.
    expect(raceCases('apps/server/test/planted4.integration.test.ts', [
      'vi.setConfig({ testTimeout: 30_000 });',
      'const LATER = { testTimeout: 1 };',
      "it('a', async () => { for (let i = 0; i < 10; i++) await sleep(10); });",
      'const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));',
    ].join('\n'), raceBudget).map((c) => c.timeoutMs)).toEqual([30_000]);
  });

  it('[C08d] race-budget scanner self-test: counts holders inside polling functions, does not double-count deadline for-polls, and refuses unseen poll shapes (FU-TLP-CENSUS-NESTED-HOLDERS, FU-TLP-CENSUS-POLL-SHAPES)', () => {
    const planted = raceCases('apps/server/test/planted5.integration.test.ts', [
      "import { pollUntilLocked } from './other-helper.js';",
      'const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));',
      'async function holdAndWait() { db.$transaction(async () => {}, { maxWait: 10_000 }); const d = Date.now() + 8_000; while (Date.now() < d) await sleep(20); }',
      'async function innerWait() { const d = Date.now() + 3_000; while (Date.now() < d) await sleep(20); }',
      'async function recursiveWait(n: number): Promise<void> { if (n <= 0) return; await sleep(20); return recursiveWait(n - 1); }',
      "it('nested holder', async () => { await holdAndWait(); }, 25_000);",
      "it('deadline for poll no double count', async () => { const d = Date.now() + 5_000; for (; Date.now() < d; ) { await innerWait(); await sleep(25); } }, 15_000);",
      "it('setInterval poll', async () => { const h = setInterval(() => {}, 50); clearInterval(h); });",
      "it('deferred async poll', async () => { const p = (async () => { while (true) await sleep(10); })(); await p; });",
      "it('recursive poll', async () => { await recursiveWait(10); });",
      "it('imported poll', async () => { await pollUntilLocked(1); });",
    ].join('\n'), raceBudget);
    expect(planted.map((c) => [c.key.split('::')[1], c.budgetMs, c.unresolved])).toEqual([
      ['nested holder', 18_000, []],
      ['deadline for poll no double count', 8_000, []],
      ['setInterval poll', 0, ['setInterval poll (line 8)']],
      ['deferred async poll', 0, ['deferred async poll (line 9)']],
      ['recursive poll', 0, ['recursive poll recursiveWait (line 10)']],
      ['imported poll', 0, ['pollUntilLocked (line 11)']],
    ]);
  });

  it('[C08] every race case has a timeout covering its waits and holders, as raceCases reads them (RND-G P2.4)', () => {
    const all: RaceCase[] = [];
    for (const abs of walk(TEST_DIR).filter((f) => f.endsWith('.test.ts')).sort()) {
      const rel = relative(REPO, abs).split(sep).join('/');
      const text = readFileSync(abs, 'utf8');
      // A race suite here: a file naming pg_blocking_pids or importing the helper (see the header for what is not yet in scope).
      if (!BLOCKING.test(text) && !text.includes('helpers/pg-lock-probe.js')) continue;
      all.push(...raceCases(rel, text, raceBudget));
    }
    expect(all.length, 'race cases found (the scan looked)').toBeGreaterThanOrEqual(20);
    // Keys name a case by file and title prefix: two cases must not share one, or one entry could cover both.
    const seen = new Map<string, number>();
    const duplicates = all.flatMap((c) => (seen.has(c.key) ? [`${c.key} (:${seen.get(c.key)} and :${c.line})`] : (seen.set(c.key, c.line), [])));
    expect(duplicates, 'race cases sharing a key').toEqual([]);
    expect(all.flatMap((c) => c.unresolved.map((u) => `${c.key}: ${u}`)), 'barrier waits whose deadline could not be read').toEqual([]);
    const under = all.filter((c) => c.timeoutMs === null || c.timeoutMs < c.budgetMs);
    expect(Object.fromEntries(under.map((c) => [c.key, `:${c.line} needs ${c.budgetMs} ms, has ${c.timeoutMs}`])))
      .toEqual(Object.fromEntries(Object.keys(RACE_BUDGET_ALLOW_LIST).map((k) => [k, expect.any(String)])));
  });

  it('[C07] the four lists are registered as shrink-only ledgers in scripts/os/ledger-sizes.mjs', () => {
    const ledgers = readFileSync(join(REPO, 'scripts/os/ledger-sizes.mjs'), 'utf8');
    for (const constant of ['MIXED_PROBE_ALLOW_LIST', 'HAND_WRITTEN_PROBE_FILES', 'PRISMA_SQL_REGEX_ALLOW_LIST', 'RACE_BUDGET_ALLOW_LIST']) {
      const row = ledgers.split('\n').find((l) => l.includes('pg-lock-probe-census.spec.ts') && l.includes(`constant: '${constant}'`));
      expect(row, `${constant} is not registered`).toBeDefined();
      expect(row).toContain("direction: 'shrink'");
    }
  });
});
