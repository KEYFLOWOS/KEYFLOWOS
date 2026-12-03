/**
 * FU-K12-P41-PROBE-RACE (record: docs/reconstruction/rnd/RND-K-K12-P41-PROBE-RACE.md).
 *
 * The K12-P41 negative control in proof-admission.spec.ts (a Release 0 bound
 * suite) writes a probe spec into the REAL apps/server/test for the length of
 * a child proof run. test-coverage-gating.spec.ts walked that directory with
 * readdirSync in a concurrent worker and judged the probe an orphan: CI shard
 * 2/4 failed twice (PR #416, PR #418 job 143917189777) on
 * `test/zz-k12-p41-unhandled-<pid>-<ms>.spec.ts`.
 *
 * Two guarantees here:
 *  1. The coverage census judges the files CI runs: the git index (tracked and
 *     staged), the same set scripts/ci/verify-vitest-shards.mjs checks. A file
 *     that exists on disk only while another spec runs is not in it. It fails
 *     closed outside a git checkout.
 *  2. A census of specs that write into the real checkout's src/ or test/. The
 *     list must equal a reviewed allowlist, so a new writer is a decision, and
 *     removing the K12-P41 write (owner question OQ-K12-P41-CLONE) must also
 *     remove its entry. Static only: a write made by a child process or inside
 *     a helper module is not seen.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, sep } from 'node:path';
import * as ts from 'typescript';
import { afterAll, describe, expect, it } from 'vitest';

const SERVER = join(__dirname, '..', '..', '..');
const HELPER = join(SERVER, 'test', 'helpers', 'tracked-test-files.js');

type TrackedTestFiles = (serverRoot: string, roots: readonly string[]) => string[];
const loadLister = async (): Promise<TrackedTestFiles> =>
  ((await import(HELPER)) as { trackedTestFiles: TrackedTestFiles }).trackedTestFiles;

const scratch: string[] = [];
afterAll(() => {
  for (const dir of scratch) rmSync(dir, { recursive: true, force: true });
});

const git = (cwd: string, ...args: string[]) =>
  execFileSync('git', ['-c', 'user.email=t@example.invalid', '-c', 'user.name=t', ...args], {
    cwd,
    stdio: 'pipe',
  });

const put = (root: string, rel: string, body = "it('x', () => {});\n") => {
  mkdirSync(join(root, rel, '..'), { recursive: true });
  writeFileSync(join(root, rel), body);
};

describe('server test-file census is hermetic (FU-K12-P41-PROBE-RACE)', () => {
  it('lists the committed and staged test files and not an untracked probe that exists only while another spec runs', async () => {
    const trackedTestFiles = await loadLister();
    const repo = mkdtempSync(join(tmpdir(), 'kf-census-'));
    scratch.push(repo);
    const server = join(repo, 'apps', 'server');
    mkdirSync(server, { recursive: true });
    git(repo, 'init', '-q');
    put(server, 'src/a.service.spec.ts');
    put(server, 'test/b.integration.test.ts');
    put(server, 'src/not-a-test.ts', 'export {};\n');
    put(server, 'test/helpers/h.js', 'export {};\n');
    git(repo, 'add', '-A');
    git(repo, 'commit', '-q', '-m', 'base');
    put(server, 'test/c.staged.test.ts');
    git(repo, 'add', 'apps/server/test/c.staged.test.ts');
    // The shape K12-P41 writes: untracked, not ignored, under test/.
    put(server, 'test/zz-k12-p41-unhandled-1-2.spec.ts');
    put(repo, 'other/d.spec.ts'); // outside apps/server: never listed

    expect(trackedTestFiles(server, ['src', 'test'])).toEqual([
      'src/a.service.spec.ts',
      'test/b.integration.test.ts',
      'test/c.staged.test.ts',
    ]);
  });

  it('fails closed outside a git checkout instead of returning nothing', async () => {
    const trackedTestFiles = await loadLister();
    const bare = mkdtempSync(join(tmpdir(), 'kf-census-nogit-'));
    scratch.push(bare);
    put(bare, 'test/x.test.ts');
    expect(() => trackedTestFiles(bare, ['src', 'test'])).toThrow(/git ls-files/);
  });

  it('test-coverage-gating.spec.ts builds its file list from the git index, not from a directory walk', () => {
    const src = readFileSync(join(SERVER, 'src', 'core', 'config', 'test-coverage-gating.spec.ts'), 'utf8');
    expect(src).toMatch(/import \{ trackedTestFiles \} from '\.\.\/\.\.\/\.\.\/test\/helpers\/tracked-test-files\.js'/);
    expect(src).toMatch(/trackedTestFiles\(SERVER, \['src', 'test'\]\)/);
    expect(src, 'the census must not walk apps/server/{src,test} on disk').not.toMatch(
      /walk\(path\.join\(SERVER, '(?:src|test)'\)\)/,
    );
  });

  it('the specs that write into the real checkout’s src/ or test/ are exactly the reviewed allowlist', () => {
    // file -> why it is allowed. Remove an entry in the same commit that removes the write.
    const ALLOWED: Record<string, string> = {
      'src/core/config/proof-admission.spec.ts':
        'K12-P41 probe (Release 0 bound); root fix needs owner ruling OQ-K12-P41-CLONE, RND-K-K12-P41-PROBE-RACE',
    };
    expect(writersIntoCheckout().map((w) => w.file)).toEqual(Object.keys(ALLOWED).sort());
  });

  it('the writer census sees a write through a variable, and ignores a write into a temporary directory', () => {
    const found = writersIn(
      'x.spec.ts',
      [
        "const REPO = resolve(process.cwd(), '../..');",
        "const dir = mkdtempSync(join(tmpdir(), 'x-'));",
        "const TEST_DIR = join(REPO, 'apps', 'server', 'test');",
        "const probe = join(TEST_DIR, 'p.spec.ts');",
        "writeFileSync(probe, 'x');",
        "writeFileSync(join(dir, 'ok.json'), '{}');",
        "fs.mkdirSync(join(__dirname, '..', 'src', 'tmp'), { recursive: true });",
        "copyFileSync(join(REPO, 'README.md'), join(dir, 'README.md'));",
      ].join('\n'),
    );
    expect(found).toEqual([5, 7]);
  });

  // Review K12RACE-correctness finding 1: every shape below writes into the checkout.
  // A spec's __dirname is inside src/ or test/, and a relative path is relative to
  // the cwd (apps/server), so any target rooted there counts unless it goes through
  // tmpdir()/mkdtemp.
  it.each([
    ['__dirname with no src/test segment', "writeFileSync(join(__dirname, 'zz.spec.ts'), 'x');", [1]],
    ['..-relative segment from __dirname', "writeFileSync(resolve(__dirname, '../../../test/zz.spec.ts'), 'x');", [1]],
    ['cwd-relative literal path', "writeFileSync('../../../test/zz.spec.ts', 'x');", [1]],
    ['cwd-relative template literal', 'writeFileSync(`test/zz-${process.pid}.spec.ts`, "x");', [1]],
    ['process.cwd() root', "writeFileSync(join(process.cwd(), 'out.json'), '{}');", [1]],
    [
      'template literal from a root variable',
      ["const S = join(__dirname, '..');", 'writeFileSync(`${S}/test/zz.spec.ts`, "x");'].join('\n'),
      [2],
    ],
    ['createWriteStream', "const w = createWriteStream(join(__dirname, 'zz.log'));", [1]],
    ['openSync with a write flag', "openSync(join(__dirname, 'zz.spec.ts'), 'w');", [1]],
    ['fs.promises.open with an append flag', "await fs.promises.open(join(__dirname, 'zz.log'), 'a+');", [1]],
    ['appendFileSync', "appendFileSync(join(__dirname, 'zz.log'), 'x');", [1]],
    ['copyFileSync target', "copyFileSync(join(tmpdir(), 'a'), join(__dirname, 'b.spec.ts'));", [1]],
    ['cpSync target', "cpSync(join(tmpdir(), 'a'), join(__dirname, 'c'), { recursive: true });", [1]],
    ['renameSync target', "renameSync(join(tmpdir(), 'a'), join(__dirname, 'r.spec.ts'));", [1]],
    ['mkdirSync', "mkdirSync(join(__dirname, 'd'), { recursive: true });", [1]],
    ['openSync read-only is not a write', "openSync(join(__dirname, 'x.json'), 'r');", []],
    ['copy FROM the checkout INTO a temp dir is not a write into it', "copyFileSync(join(__dirname, 'a'), join(mkdtempSync(join(tmpdir(), 'k-')), 'a'));", []],
    [
      'a parameter shadows a root variable of the same name',
      ["const dir = join(__dirname, '..');", "function f(dir: string) { writeFileSync(join(dir, 'x'), 'y'); }"].join('\n'),
      [],
    ],
    [
      'a temp dir variable',
      ["const out = mkdtempSync(join(tmpdir(), 'x-'));", "writeFileSync(join(out, 'a'), 'b');"].join('\n'),
      [],
    ],
  ])('the writer census: %s', (_shape, source, lines) => {
    expect(writersIn('x.spec.ts', source)).toEqual(lines);
  });

  // Review K12RACE-correctness finding 2: keyed by file AND number of writes, so a
  // second write added to the bound proof-admission.spec.ts is caught.
  it('the allowlist is keyed by file and write count: a new, an extra, a missing and a stale writer are all named', () => {
    const allowed = { 'a.spec.ts': { writes: 1, why: 'x' }, 'stale.spec.ts': { writes: 1, why: 'x' } };
    expect(
      allowlistProblems(
        [
          { file: 'a.spec.ts', lines: [3, 9] },
          { file: 'new.spec.ts', lines: [4] },
        ],
        allowed,
      ),
    ).toEqual([
      'a.spec.ts: 2 write(s) into the checkout (lines 3, 9), allowlisted 1',
      'new.spec.ts: 1 write(s) into the checkout (lines 4), allowlisted 0',
      'stale.spec.ts: 0 write(s) into the checkout (lines none), allowlisted 1',
    ]);
    expect(allowlistProblems([{ file: 'a.spec.ts', lines: [3] }], { 'a.spec.ts': { writes: 1, why: 'x' } })).toEqual([]);
  });
});

// ---- writer census ---------------------------------------------------------

const WRITE_TARGET_ARG: Record<string, number> = {
  writeFileSync: 0,
  appendFileSync: 0,
  mkdirSync: 0,
  writeFile: 0,
  appendFile: 0,
  mkdir: 0,
  copyFileSync: 1,
  renameSync: 1,
  cpSync: 1,
  symlinkSync: 1,
  linkSync: 1,
  copyFile: 1,
  rename: 1,
  cp: 1,
  symlink: 1,
};
const WRITE_NAME = new RegExp(`\\b(?:${Object.keys(WRITE_TARGET_ARG).join('|')})\\b`);
const CHECKOUT_ROOT =/__dirname|process\.cwd\(\)|import\.meta\.(?:url|dirname)/;
const TEMP = /mkdtemp|tmpdir\(\)/;
const SOURCE_SEGMENT = /['"`](?:apps\/server\/)?(?:src|test)(?:\/[^'"`]*)?['"`]/;

const mentions = (names: Set<string>, text: string) =>
  [...names].some((n) => new RegExp(`\\b${n.replace(/[$]/g, '\\$')}\\b`).test(text));

/** 1-based lines of fs writes whose target resolves into the checkout's src/ or test/. */
function writersIn(fileName: string, source: string): number[] {
  const sf = ts.createSourceFile(fileName, source, ts.ScriptTarget.ES2022, true);
  const decls: Array<[string, string]> = [];
  const writes: Array<[string, number]> = [];
  const visit = (node: ts.Node) => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
      decls.push([node.name.text, node.initializer.getText(sf)]);
    }
    if (ts.isCallExpression(node)) {
      const callee = node.expression;
      const name = ts.isIdentifier(callee)
        ? callee.text
        : ts.isPropertyAccessExpression(callee)
          ? callee.name.text
          : null;
      const at = name === null ? undefined : WRITE_TARGET_ARG[name];
      const target = at === undefined ? undefined : node.arguments[at];
      if (target) {
        writes.push([target.getText(sf), sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1]);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);

  const roots = new Set(decls.filter(([, init]) => CHECKOUT_ROOT.test(init) && !TEMP.test(init)).map(([n]) => n));
  const intoSource = new Set<string>();
  const reachesSource = (text: string) =>
    ((CHECKOUT_ROOT.test(text) || mentions(roots, text)) && SOURCE_SEGMENT.test(text)) || mentions(intoSource, text);
  for (let changed = true; changed; ) {
    changed = false;
    for (const [name, init] of decls) {
      if (!intoSource.has(name) && !TEMP.test(init) && reachesSource(init)) {
        intoSource.add(name);
        changed = true;
      }
    }
  }
  return writes.filter(([target]) => reachesSource(target)).map(([, line]) => line);
}

function writersIntoCheckout(): Array<{ file: string; lines: number[] }> {
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      if (e.isDirectory()) {
        if (!['node_modules', 'dist', 'coverage'].includes(e.name)) walk(p);
      } else if (/\.(spec|test)\.[cm]?[jt]sx?$/.test(e.name)) {
        files.push(p);
      }
    }
  };
  walk(join(SERVER, 'src'));
  walk(join(SERVER, 'test'));
  return files
    .map((p) => {
      let source: string;
      try {
        source = readFileSync(p, 'utf8');
      } catch (err) {
        // A transient file deleted between list and read (the K12-P41 probe) is not a committed writer.
        if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
        throw err;
      }
      // Parse only files that name a write function at all (the AST pass is the slow part).
      const lines = WRITE_NAME.test(source) ? writersIn(p, source) : [];
      return { file: relative(SERVER, p).split(sep).join('/'), lines };
    })
    .filter((w): w is { file: string; lines: number[] } => w !== null && w.lines.length > 0)
    .sort((a, b) => a.file.localeCompare(b.file));
}
