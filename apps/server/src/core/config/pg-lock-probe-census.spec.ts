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
 * Each list is compared for exact equality, so a new site fails and so does a
 * fixed site still listed. The three are shrink-only and registered in
 * scripts/os/ledger-sizes.mjs (RR-GATE-LEDGER-CENSUS). RND-E section 9 form:
 * scanner self-tests (C01), a minimum-files-scanned assertion (C02), pinned
 *   4. RACE BUDGET (RND-G P2.4), in the race suites (files with a lock probe):
 *      a case that calls a barrier wait (waitFor*) has a timeout at least the
 *      time its waits may take (raceCases below; raceBudget in the helper is
 *      the way to set it). Allowed short only on RACE_BUDGET_ALLOW_LIST.
 * patterns (below), exact lists (C03 to C05, C08).
 *
 * RELEASE 0. test/onboarding-manual-complete.integration.test.ts is Release 0
 * evidence (manifest onboarding-manual-complete.json). Its race cases change
 * only on the owner's ruling of OQ-R0-RACE-BARRIER-MECHANICS, unruled when this
 * census was cut: until then the whole file stays listed (C06). Three more bound
 * suites hold a bare probe (pg_blocking_pids, no activity column) and stay on
 * HAND_WRITTEN_PROBE_FILES untouched; one of them,
 * payment-secrets-write-only (manifest whatsapp-config-authority.json), has
 * three race cases on vitest's 5 s default, outside that question.
 *
 * Measured on origin/main before this packet (41fbc962, and 9f1b0189 the
 * same): 7 files and 10 mixed statements, 17 probe files, 3 Prisma-text
 * regexes (as RND-G measured on f7341721e), 7 race cases short of their
 * budget. After it: business-meta-writers moved both its probes to the helper
 * (MW-06's sampler and waitersBehind); blueprint-lost-update finds its
 * fact-scoring waiter by lock mode; blueprint-concurrent-seed finds its seeds
 * by lock mode and runs BCS-01 one trial per case; business-v1-settings'
 * V63E-C01 takes its budget.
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
    'Release 0 bound: two 20 s waits and a 20 s maxWait under the file\'s 30 s; waits on OQ-R0-RACE-BARRIER-MECHANICS.',
  "apps/server/test/onboarding-manual-complete.integration.test.ts::with the blueprint row there, the mirror's write":
    'Release 0 bound: two 20 s waits and a 20 s maxWait under the file\'s 30 s; waits on OQ-R0-RACE-BARRIER-MECHANICS.',
  'apps/server/test/payment-secrets-write-only.integration.test.ts::[SEC2c-C01] RED-BEFORE: the owner clears a secre':
    'Release 0 bound (whatsapp-config-authority.json): two 10 s waits on vitest\'s 5 s default; an edit needs an owner ruling (not OQ-R0-RACE-BARRIER-MECHANICS).',
  'apps/server/test/payment-secrets-write-only.integration.test.ts::[SEC2c-C02] RED-BEFORE: a metaData writer that c':
    'Release 0 bound (whatsapp-config-authority.json): one 10 s wait on vitest\'s 5 s default; an edit needs an owner ruling (not OQ-R0-RACE-BARRIER-MECHANICS).',
  'apps/server/test/payment-secrets-write-only.integration.test.ts::[SEC2c-C03] RED-BEFORE: a storefront event (Site':
    'Release 0 bound (whatsapp-config-authority.json): two 10 s waits on vitest\'s 5 s default; an edit needs an owner ruling (not OQ-R0-RACE-BARRIER-MECHANICS).',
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
 *  - a wait costs its deadline: `Date.now() + X` in the same-file function it
 *    calls (X a literal, a constant, or a parameter: the call's argument or the
 *    parameter's default), followed into same-file functions that function
 *    calls; for a wait imported from the helper, its `timeoutMs` option (the
 *    last argument) or 20 s; any other wait is unresolved;
 *  - a `$transaction(callback, options)` whose callback waits adds its
 *    `maxWait` once (the holder may wait that long for its connection);
 *  - a `for` loop bounded by `i < N` multiplies its body;
 *  - the timeout is the case's third argument (a number, a constant, or a
 *    raceBudget({...}) call), else the file's `testTimeout`, else vitest's 5 s.
 * A wait whose deadline cannot be read is reported in `unresolved`.
 */
export function raceCases(fileName: string, text: string, budget: typeof raceBudget): RaceCase[] {
  const sf = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true);
  const consts = new Map<string, ts.Expression>();
  /** Names imported from the helper (its waits take a `timeoutMs` option). */
  const fromHelper = new Set<string>();
  const fns = new Map<string, ts.SignatureDeclaration & { body?: ts.Node }>();
  const collect = (node: ts.Node) => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
      if (ts.isArrowFunction(node.initializer) || ts.isFunctionExpression(node.initializer)) fns.set(node.name.text, node.initializer);
      else if (ts.isVariableDeclarationList(node.parent) && (node.parent.flags & ts.NodeFlags.Const) !== 0) consts.set(node.name.text, node.initializer);
    }
    if (ts.isFunctionDeclaration(node) && node.name) fns.set(node.name.text, node);
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier) && node.moduleSpecifier.text.endsWith('helpers/pg-lock-probe.js')) {
      const bindings = node.importClause?.namedBindings;
      if (bindings && ts.isNamedImports(bindings)) for (const el of bindings.elements) fromHelper.add(el.name.text);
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
    return found;
  };

  const cases: RaceCase[] = [];
  const fileTimeout = (() => {
    let t: number | null = null;
    const visit = (n: ts.Node) => {
      if (ts.isPropertyAssignment(n) && n.name.getText(sf) === 'testTimeout') t = num(n.initializer);
      ts.forEachChild(n, visit);
    };
    visit(sf);
    return t;
  })();

  const costOf = (node: ts.Node, unresolved: string[]): number => {
    if (ts.isForStatement(node) && node.condition && ts.isBinaryExpression(node.condition)
      && node.condition.operatorToken.kind === ts.SyntaxKind.LessThanToken) {
      const bound = num(node.condition.right);
      const inner = costOf(node.statement, unresolved);
      return bound !== null ? bound * inner : inner;
    }
    if (ts.isCallExpression(node)) {
      const name = calleeName(node);
      const inArgs = node.arguments.reduce((sum, a) => sum + costOf(a, unresolved), 0);
      if (BARRIER_WAIT.test(name)) {
        let ms: number | null;
        if (fns.has(name)) {
          ms = deadlineOf(name, node.arguments, new Set());
        } else if (fromHelper.has(name)) {
          const opts = node.arguments.length > 0 ? objectOf(node.arguments[node.arguments.length - 1]) : null;
          ms = opts && prop(opts, 'timeoutMs') ? num(prop(opts, 'timeoutMs')) : HELPER_WAIT_DEFAULT_MS;
        } else {
          ms = null;
        }
        if (ms === null) unresolved.push(`${name} (line ${sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1})`);
        return (ms ?? 0) + inArgs;
      }
      if (name === '$transaction' && node.arguments.length >= 2 && inArgs > 0) {
        const opts = objectOf(node.arguments[1]);
        return (opts ? num(prop(opts, 'maxWait')) ?? 0 : 0) + inArgs;
      }
      return inArgs + costOf(node.expression, unresolved);
    }
    let sum = 0;
    ts.forEachChild(node, (c) => { sum += costOf(c, unresolved); });
    return sum;
  };

  const visit = (node: ts.Node) => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'it' && node.arguments.length >= 2) {
      let waits = false;
      const find = (n: ts.Node) => {
        if (ts.isCallExpression(n) && BARRIER_WAIT.test(calleeName(n))) waits = true;
        if (!waits) ts.forEachChild(n, find);
      };
      find(node.arguments[1]);
      if (waits) {
        const unresolved: string[] = [];
        const title = node.arguments[0];
        const titleText = ts.isStringLiteralLike(title) ? title.text : title.getText(sf).replace(/^`|`$/g, '');
        const timeout = node.arguments[2] ? num(node.arguments[2]) : fileTimeout ?? VITEST_DEFAULT_TIMEOUT_MS;
        if (node.arguments[2] && timeout === null) unresolved.push('the case timeout');
        cases.push({
          key: `${fileName}::${titleText.slice(0, 48)}`,
          line: sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1,
          budgetMs: costOf(node.arguments[1], unresolved),
          timeoutMs: timeout,
          unresolved,
        });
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
      'async function waitForA(pid: number, ms = 20_000) { const deadline = Date.now() + ms; return deadline + pid; }',
      'async function waitFor<T>(p: () => T) { const d = Date.now() + BARRIER; return [d, p]; }',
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
    ].join('\n'), raceBudget);
    expect(planted.map((c) => [c.key.split('::')[1], c.budgetMs, c.timeoutMs, c.unresolved])).toEqual([
      ['helper holder and until', 10_000 + 2 * 15_000, VITEST_DEFAULT_TIMEOUT_MS, []],
      ['for of', 3 * (10_000 + 15_000), 60_000, []],
      ['inclusive', 2 * 15_000, 40_000, []],
      ['unknown bound', 15_000, VITEST_DEFAULT_TIMEOUT_MS, ['loop bound (line 8)']],
    ]);
  });

  it('[C08] every race case has a timeout covering its barrier waits (RND-G P2.4)', () => {
    const all: RaceCase[] = [];
    for (const abs of walk(TEST_DIR).filter((f) => f.endsWith('.test.ts')).sort()) {
      const rel = relative(REPO, abs).split(sep).join('/');
      const text = readFileSync(abs, 'utf8');
      // A race suite holds a lock and waits for backends to queue behind it.
      if (!BLOCKING.test(text) && !text.includes('helpers/pg-lock-probe.js')) continue;
      all.push(...raceCases(rel, text, raceBudget));
    }
    expect(all.length, 'race cases found (the scan looked)').toBeGreaterThanOrEqual(20);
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
