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
 * patterns (below), exact lists (C03 to C05).
 *
 * RELEASE 0. test/onboarding-manual-complete.integration.test.ts is Release 0
 * evidence (manifest onboarding-manual-complete.json). Its race cases change
 * only on the owner's ruling of OQ-R0-RACE-BARRIER-MECHANICS, unruled when this
 * census was cut: until then the whole file stays listed (C06). Three more bound
 * suites hold a bare probe (pg_blocking_pids, no activity column) and stay on
 * HAND_WRITTEN_PROBE_FILES untouched.
 * blueprint-concurrent-seed (BCS-01) waits on the same question and stays listed
 * with it.
 *
 * Measured on origin/main 41fbc962 before this packet: 7 files and 10 mixed
 * statements, 17 probe files, 3 Prisma-text regexes (as RND-G measured on
 * f7341721e). After it: business-meta-writers moved both its probes to the
 * helper (MW-06's sampler and waitersBehind), and blueprint-lost-update finds
 * its fact-scoring waiter by lock mode.
 */
import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import * as ts from 'typescript';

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
 * columns with pg_blocking_pids, and how many. Lines as on 41fbc962.
 */
const MIXED_PROBE_ALLOW_LIST: Record<string, number> = {
  // :455, the backend waiting on the copy rewrite.
  'apps/server/test/ai-memory-copies-rewrite.integration.test.ts': 1,
  // :128, :185 (blockedBehind, waitForBackendBlocked; confirms on a second sample, which a scanner cannot see).
  // BCS-01 waits on OQ-R0-RACE-BARRIER-MECHANICS.
  'apps/server/test/blueprint-concurrent-seed.integration.test.ts': 2,
  // :155, :210 (blockedBehind, waitForBackendBlocked; confirms on a second sample).
  'apps/server/test/blueprint-lost-update.integration.test.ts': 2,
  // :1546, :1688.
  'apps/server/test/booking-settlement.integration.test.ts': 2,
  // :296.
  'apps/server/test/expense-edit-posted.integration.test.ts': 1,
  // :966. Release 0 bound: waits on OQ-R0-RACE-BARRIER-MECHANICS (the whole file stays listed).
  'apps/server/test/onboarding-manual-complete.integration.test.ts': 1,
};

/** Files with a hand-written pg_blocking_pids probe (the helper aside). */
const HAND_WRITTEN_PROBE_FILES: readonly string[] = [
  'apps/server/test/ai-memory-copies-rewrite.integration.test.ts',
  'apps/server/test/autonomy-profile-authority.integration.test.ts',
  'apps/server/test/blueprint-concurrent-seed.integration.test.ts',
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
  'apps/server/test/blueprint-concurrent-seed.integration.test.ts::BLUEPRINT_INSERT':
    'BCS-01 barrier filter and assertions (:120); waits on OQ-R0-RACE-BARRIER-MECHANICS with the Release 0 suite.',
  'apps/server/test/onboarding-manual-complete.integration.test.ts::SEED_INSERT':
    'Release 0 bound (:955, race cases :995 and :1055): waits on OQ-R0-RACE-BARRIER-MECHANICS.',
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
 * at least one literal part. Null for anything else.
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
    const texts = parts.map((p) => sqlText(p, consts));
    if (texts.every((t) => t === null)) return null;
    return texts.map((t, i) => t ?? (ts.isIdentifier(parts[i]) ? consts.get((parts[i] as ts.Identifier).text) ?? ' $X ' : ' $X ')).join('');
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
  });

  it('[C07] the three lists are registered as shrink-only ledgers in scripts/os/ledger-sizes.mjs', () => {
    const ledgers = readFileSync(join(REPO, 'scripts/os/ledger-sizes.mjs'), 'utf8');
    for (const constant of ['MIXED_PROBE_ALLOW_LIST', 'HAND_WRITTEN_PROBE_FILES', 'PRISMA_SQL_REGEX_ALLOW_LIST']) {
      const row = ledgers.split('\n').find((l) => l.includes('pg-lock-probe-census.spec.ts') && l.includes(`constant: '${constant}'`));
      expect(row, `${constant} is not registered`).toBeDefined();
      expect(row).toContain("direction: 'shrink'");
    }
  });
});
