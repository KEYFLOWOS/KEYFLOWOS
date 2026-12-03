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
 *  2. A census of specs that write into the real checkout. A write target
 *     rooted at __dirname, __filename, import.meta, process.cwd(),
 *     process.env.INIT_CWD/PWD, a zero-argument resolve() or a relative path
 *     (the cwd is apps/server), directly or through variables, template
 *     literals, ternaries or `..` hops, counts. Only a path rooted, by the AST,
 *     in a tmpdir()/os.tmpdir() call or in mkdtemp/mkdtempSync of a temp prefix
 *     is exempt; a name, string or comment that mentions mkdtemp or tmpdir()
 *     exempts nothing. The writes found must equal a reviewed allowlist by file
 *     AND by the source text of each write's target, so a new writer, a second
 *     write, or a different write swapped in for the allowed one is a decision;
 *     and removing the K12-P41 write (owner question OQ-K12-P41-CLONE) must
 *     also remove its entry. These files are owner-reviewed by convention
 *     (CODEOWNERS requests the owner); the main ruleset does not require
 *     code-owner review, so widening the allowlist needs the owner's explicit
 *     sign-off on the PR as a matter of process, not enforcement.
 *
 * LIMITS of the writer census (it is static, one file at a time). It does not see:
 *   - a write made by a child process (spawn/exec of `cp`, `tee`, a script, a
 *     nested vitest or proof runner);
 *   - a write made inside a helper module the spec imports, or in a vitest
 *     setup file (test/unit.setup.js, test/no-keepalive.setup.js and any other
 *     setupFiles entry): only *.spec.* / *.test.* files are parsed;
 *   - a write through a function that receives the path as an argument (a
 *     parameter is not followed back to its callers);
 *   - a root constant imported from another module (an imported name is not
 *     followed into that module), a path built by a helper other than the
 *     path functions it knows (join, resolve, dirname, normalize,
 *     fileURLToPath, pathToFileURL, new URL) that holds no root in its
 *     arguments, or a path held in an object property;
 *   - an fs function reached through element access (`fs['writeFileSync']`),
 *     a re-export, or `const { writeFile } = fs` (a destructured namespace,
 *     as opposed to a destructured import or require of an fs module);
 *   - a user function named tmpdir, which it takes for the real one;
 *   - a file descriptor written after an open the census judged read-only.
 * The allowlist pins each allowed write's target text, not its behaviour: a
 * different path assigned to the same variable name keeps the entry satisfied.
 * The index-based coverage census (guarantee 1) does not depend on this guard:
 * it is immune to any transient writer, however it writes.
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

/**
 * Specs allowed to write into the checkout, keyed by file and by the source text
 * of each write's target (whitespace collapsed). Change an entry in the same
 * commit that changes the writes.
 */
const ALLOWED_CHECKOUT_WRITERS: Record<string, { targets: string[]; why: string }> = {
  'src/core/config/proof-admission.spec.ts': {
    targets: ['probe'],
    why: '[K12-P41] writeFileSync(probe, ...) into apps/server/test (Release 0 bound); root fix needs owner ruling OQ-K12-P41-CLONE (RND-K-K12-P41-PROBE-RACE)',
  },
};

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
    const src = readFileSync(
      join(SERVER, 'src', 'core', 'config', 'test-coverage-gating.spec.ts'),
      'utf8',
    );
    expect(src).toMatch(
      /import \{ trackedTestFiles \} from '\.\.\/\.\.\/\.\.\/test\/helpers\/tracked-test-files\.js'/,
    );
    expect(src).toMatch(/trackedTestFiles\(SERVER, \['src', 'test'\]\)/);
    expect(src, 'the census must not walk apps/server/{src,test} on disk').not.toMatch(
      /walk\(path\.join\(SERVER, '(?:src|test)'\)\)/,
    );
  });

  it('the specs that write into the real checkout are exactly the reviewed allowlist, by file and write target', () => {
    const found = writersIntoCheckout();
    // Gate vacuity: an empty result must not come from a reader that stopped
    // matching. The census must at least see the one reviewed K12-P41 write.
    expect(
      found.length,
      'the writer census found no checkout writes at all, not even the reviewed K12-P41 probe: the reader is broken',
    ).toBeGreaterThan(0);
    expect(allowlistProblems(found, ALLOWED_CHECKOUT_WRITERS)).toEqual([]);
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
    [
      '__dirname with no src/test segment',
      "writeFileSync(join(__dirname, 'zz.spec.ts'), 'x');",
      [1],
    ],
    [
      '..-relative segment from __dirname',
      "writeFileSync(resolve(__dirname, '../../../test/zz.spec.ts'), 'x');",
      [1],
    ],
    ['cwd-relative literal path', "writeFileSync('../../../test/zz.spec.ts', 'x');", [1]],
    ['cwd-relative template literal', 'writeFileSync(`test/zz-${process.pid}.spec.ts`, "x");', [1]],
    ['process.cwd() root', "writeFileSync(join(process.cwd(), 'out.json'), '{}');", [1]],
    [
      'template literal from a root variable',
      ["const S = join(__dirname, '..');", 'writeFileSync(`${S}/test/zz.spec.ts`, "x");'].join(
        '\n',
      ),
      [2],
    ],
    ['createWriteStream', "const w = createWriteStream(join(__dirname, 'zz.log'));", [1]],
    ['openSync with a write flag', "openSync(join(__dirname, 'zz.spec.ts'), 'w');", [1]],
    [
      'fs.promises.open with an append flag',
      "await fs.promises.open(join(__dirname, 'zz.log'), 'a+');",
      [1],
    ],
    ['appendFileSync', "appendFileSync(join(__dirname, 'zz.log'), 'x');", [1]],
    [
      'copyFileSync target',
      "copyFileSync(join(tmpdir(), 'a'), join(__dirname, 'b.spec.ts'));",
      [1],
    ],
    [
      'cpSync target',
      "cpSync(join(tmpdir(), 'a'), join(__dirname, 'c'), { recursive: true });",
      [1],
    ],
    ['renameSync target', "renameSync(join(tmpdir(), 'a'), join(__dirname, 'r.spec.ts'));", [1]],
    ['mkdirSync', "mkdirSync(join(__dirname, 'd'), { recursive: true });", [1]],
    [
      'an aliased async import from fs/promises',
      [
        "import { writeFile as put } from 'node:fs/promises';",
        "await put(join(__dirname, 'zz.spec.ts'), 'x');",
      ].join('\n'),
      [2],
    ],
    [
      'a namespace import',
      [
        "import * as nodeFs from 'node:fs';",
        "nodeFs.mkdirSync(join(__dirname, 'd'));",
        "await nodeFs.promises.mkdir(join(__dirname, 'e'));",
      ].join('\n'),
      [2, 3],
    ],
    [
      'a local function named like an async fs call is not fs',
      "const link = (u: string) => u;\nlink('relative/url');",
      [],
    ],
    ['openSync read-only is not a write', "openSync(join(__dirname, 'x.json'), 'r');", []],
    [
      'copy FROM the checkout INTO a temp dir is not a write into it',
      "copyFileSync(join(__dirname, 'a'), join(mkdtempSync(join(tmpdir(), 'k-')), 'a'));",
      [],
    ],
    [
      'a parameter shadows a root variable of the same name',
      [
        "const dir = join(__dirname, '..');",
        "function f(dir: string) { writeFileSync(join(dir, 'x'), 'y'); }",
      ].join('\n'),
      [],
    ],
    [
      'a temp dir variable',
      [
        "const out = mkdtempSync(join(tmpdir(), 'x-'));",
        "writeFileSync(join(out, 'a'), 'b');",
      ].join('\n'),
      [],
    ],
    // Review K12RACE-delta-gates finding 1 (blocking): "temp" is decided by the
    // AST, never by the words mkdtemp/tmpdir() appearing in a name, string or comment.
    [
      'mkdtemp made INSIDE the checkout is not temp',
      [
        "const d = mkdtempSync(join(__dirname, '..', 'test', 'zz-'));",
        "writeFileSync(join(d, 'p.spec.ts'), 'x');",
      ].join('\n'),
      [2],
    ],
    [
      'a file name containing mkdtemp is not temp',
      "writeFileSync(join(__dirname, 'mkdtemp-probe.spec.ts'), 'x');",
      [1],
    ],
    [
      'a comment naming tmpdir() is not temp',
      "writeFileSync(join(__dirname, /* not tmpdir() */ 'zz.spec.ts'), 'x');",
      [1],
    ],
    [
      'a variable named mkdtempRoot is not temp',
      [
        "const mkdtempRoot = join(__dirname, '..');",
        "writeFileSync(join(mkdtempRoot, 'zz.spec.ts'), 'x');",
      ].join('\n'),
      [2],
    ],
    [
      'mkdtempSync(join(tmpdir(), ...)) stays exempt',
      [
        "const d = mkdtempSync(join(tmpdir(), 'x-'));",
        "writeFileSync(join(d, 'p.spec.ts'), 'x');",
      ].join('\n'),
      [],
    ],
    ['os.tmpdir() stays exempt', "writeFileSync(join(os.tmpdir(), 'x.json'), '{}');", []],
    // Finding 2: more checkout roots and fs aliases.
    ['__filename', "writeFileSync(join(dirname(__filename), 'zz.spec.ts'), 'x');", [1]],
    [
      'a zero-argument resolve() is the cwd',
      "writeFileSync(join(resolve(), 'test', 'zz.spec.ts'), 'x');",
      [1],
    ],
    [
      'process.env.INIT_CWD',
      "writeFileSync(join(process.env.INIT_CWD ?? '.', 'test', 'zz.spec.ts'), 'x');",
      [1],
    ],
    [
      'new URL(..., import.meta.url)',
      "writeFileSync(new URL('./zz.spec.ts', import.meta.url), 'x');",
      [1],
    ],
    [
      'a conditional root',
      [
        "const base = process.env.CI ? '/tmp' : __dirname;",
        "writeFileSync(join(base, 'zz.spec.ts'), 'x');",
      ].join('\n'),
      [2],
    ],
    [
      "require('node:fs') under another name",
      [
        "const nodeFs = require('node:fs');",
        "nodeFs.writeFile(join(__dirname, 'zz.spec.ts'), 'x', () => {});",
      ].join('\n'),
      [2],
    ],
    [
      "a destructured, renamed require('node:fs/promises')",
      [
        "const { writeFile: put } = require('node:fs/promises');",
        "await put(join(__dirname, 'zz.spec.ts'), 'x');",
      ].join('\n'),
      [2],
    ],
    // Review K12RACE-delta-correctness findings 1 and 3.
    [
      'mkdtempSync(join(__dirname, prefix)) is in the checkout',
      "writeFileSync(join(mkdtempSync(join(__dirname, 'zz-')), 'p.spec.ts'), 'x');",
      [1],
    ],
    [
      'a ternary with one tmpdir() branch and one checkout branch counts as checkout',
      "writeFileSync(join(process.env.CI ? tmpdir() : __dirname, 'zz.spec.ts'), 'x');",
      [1],
    ],
    [
      'a function-scoped var used outside its block',
      [
        'function f() {',
        "  if (true) { var p = join(__dirname, 'zz.spec.ts'); }",
        "  writeFileSync(p, 'x');",
        '}',
      ].join('\n'),
      [3],
    ],
  ])('the writer census: %s', (_shape, source, lines) => {
    expect(writersIn('x.spec.ts', source)).toEqual(lines);
  });

  // Review K12RACE-delta-correctness finding 2: a variable reassigned from itself
  // (`p = join(p, ...)`) was resolved once per path through its values: exponential.
  it('the writer census resolves 20 self-reassignments of one variable in well under a second', () => {
    const source = [
      "let p = join(__dirname, 'a');",
      ...Array.from({ length: 20 }, (_, i) => `p = join(p, 'seg${i}');`),
      "writeFileSync(p, 'x');",
    ].join('\n');
    const started = performance.now();
    expect(writersIn('x.spec.ts', source)).toEqual([22]);
    expect(performance.now() - started).toBeLessThan(1000);
  });

  // Review K12RACE-correctness finding 2 and K12RACE-delta-gates finding 4: keyed
  // by file AND the target of each write, so a second write, or a different write
  // swapped in for the allowed one, in the bound proof-admission.spec.ts is caught.
  it('the allowlist is keyed by file and write targets: a new, an extra, a swapped, a missing and a stale writer are all named', () => {
    const allowed = {
      'a.spec.ts': { targets: ['probe'], why: 'x' },
      'swap.spec.ts': { targets: ['probe'], why: 'x' },
      'stale.spec.ts': { targets: ['probe'], why: 'x' },
    };
    expect(
      allowlistProblems(
        [
          {
            file: 'a.spec.ts',
            writes: [
              { line: 3, target: 'probe' },
              { line: 9, target: 'join(__dirname, "b")' },
            ],
          },
          { file: 'new.spec.ts', writes: [{ line: 4, target: "'x'" }] },
          { file: 'swap.spec.ts', writes: [{ line: 5, target: 'elsewhere' }] },
        ],
        allowed,
      ),
    ).toEqual([
      'a.spec.ts: writes into the checkout [probe (line 3), join(__dirname, "b") (line 9)], allowlisted [probe]',
      "new.spec.ts: writes into the checkout ['x' (line 4)], allowlisted []",
      'stale.spec.ts: writes into the checkout [], allowlisted [probe]',
      'swap.spec.ts: writes into the checkout [elsewhere (line 5)], allowlisted [probe]',
    ]);
    expect(
      allowlistProblems([{ file: 'a.spec.ts', writes: [{ line: 3, target: 'probe' }] }], {
        'a.spec.ts': { targets: ['probe'], why: 'x' },
      }),
    ).toEqual([]);
  });
});

// ---- writer census ---------------------------------------------------------
//
// A write target is classified by where its path is rooted, from the AST only
// (names, strings and comments that merely mention a root or a temp dir never count):
//   - 'temp'     : a tmpdir()/os.tmpdir() call, or mkdtemp/mkdtempSync whose own
//                  prefix argument is itself temp;
//   - 'checkout' : __dirname, __filename, import.meta, process.cwd(),
//                  process.env.INIT_CWD/PWD, a zero-argument resolve(), a
//                  relative path (the cwd is apps/server), or a variable or
//                  expression any of whose possible values is one of these;
//   - 'other'    : an absolute literal, a parameter, a property, anything else.
// Identifiers resolve through their innermost enclosing declaration (`var` to
// its function), so a parameter shadows an outer root variable of the same name.

/** fs functions that create or change a file: name -> index of the target argument. */
const WRITE_TARGET_ARG: Record<string, number> = {
  writeFileSync: 0,
  writeFile: 0,
  appendFileSync: 0,
  appendFile: 0,
  createWriteStream: 0,
  truncateSync: 0,
  truncate: 0,
  mkdirSync: 0,
  mkdir: 0,
  copyFileSync: 1,
  copyFile: 1,
  renameSync: 1,
  rename: 1,
  cpSync: 1,
  cp: 1,
  symlinkSync: 1,
  symlink: 1,
  linkSync: 1,
  link: 1,
};
/** open/openSync write only with a flags argument that is not read-only. */
const OPEN = new Set(['open', 'openSync']);
const WRITE_NAME = new RegExp(`\\b(?:${[...Object.keys(WRITE_TARGET_ARG), ...OPEN].join('|')})\\b`);
/** Path functions whose result is rooted where their first argument is. */
const SAME_ROOT_AS_FIRST_ARG = new Set([
  'join',
  'resolve',
  'dirname',
  'normalize',
  'fileURLToPath',
  'pathToFileURL',
]);
const FS_MODULES = new Set(['fs', 'node:fs', 'fs/promises', 'node:fs/promises']);

type Rooted = 'temp' | 'checkout' | 'other';
type Write = { line: number; target: string };

const calleeName = (call: ts.CallExpression): string | null =>
  ts.isIdentifier(call.expression)
    ? call.expression.text
    : ts.isPropertyAccessExpression(call.expression)
      ? call.expression.name.text
      : null;

/** checkout if any value is; temp only if every value is; otherwise other. */
const combine = (kinds: Rooted[]): Rooted =>
  kinds.includes('checkout')
    ? 'checkout'
    : kinds.length > 0 && kinds.every((k) => k === 'temp')
      ? 'temp'
      : 'other';

const isScope = (n: ts.Node) =>
  ts.isSourceFile(n) ||
  ts.isBlock(n) ||
  ts.isFunctionLike(n) ||
  ts.isForStatement(n) ||
  ts.isCaseBlock(n);

const requiredFsModule = (e: ts.Expression | undefined): boolean => {
  while (e && (ts.isAwaitExpression(e) || ts.isParenthesizedExpression(e))) e = e.expression;
  return (
    !!e &&
    ts.isCallExpression(e) &&
    (calleeName(e) === 'require' || e.expression.kind === ts.SyntaxKind.ImportKeyword) &&
    !!e.arguments[0] &&
    ts.isStringLiteral(e.arguments[0]) &&
    FS_MODULES.has(e.arguments[0].text)
  );
};

/** The fs writes in one source file whose target is rooted in the checkout. */
function checkoutWrites(fileName: string, source: string): Write[] {
  const sf = ts.createSourceFile(fileName, source, ts.ScriptTarget.ES2022, true);

  // fs bindings: named imports (aliases followed) and namespaces, from import or require().
  const fsImports = new Map<string, string>(); // local name -> fs export name
  const fsNamespaces = new Set<string>(['fs', 'fsp']);
  const bindFs = (name: ts.BindingName) => {
    if (ts.isIdentifier(name)) fsNamespaces.add(name.text);
    else if (ts.isObjectBindingPattern(name)) {
      for (const el of name.elements) {
        const imported =
          el.propertyName && ts.isIdentifier(el.propertyName) ? el.propertyName.text : null;
        if (ts.isIdentifier(el.name)) fsImports.set(el.name.text, imported ?? el.name.text);
      }
    }
  };
  const collectFs = (node: ts.Node) => {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      if (FS_MODULES.has(node.moduleSpecifier.text) && node.importClause) {
        const { name, namedBindings } = node.importClause;
        if (name) fsNamespaces.add(name.text);
        if (namedBindings && ts.isNamespaceImport(namedBindings))
          fsNamespaces.add(namedBindings.name.text);
        if (namedBindings && ts.isNamedImports(namedBindings)) {
          for (const el of namedBindings.elements)
            fsImports.set(el.name.text, (el.propertyName ?? el.name).text);
        }
      }
    }
    if (ts.isVariableDeclaration(node) && requiredFsModule(node.initializer)) bindFs(node.name);
    ts.forEachChild(node, collectFs);
  };
  collectFs(sf);

  /**
   * The fs function a call invokes, or null. A *Sync name or createWriteStream is
   * taken by name alone. The async names (writeFile, mkdir, link, open, ...) are
   * common words, so they count only when the call is visibly fs: a binding from
   * an fs module (aliases followed), or a member of an fs namespace or `<x>.promises`.
   */
  const fsCallName = (call: ts.CallExpression): string | null => {
    const name = calleeName(call);
    if (name === null) return null;
    if (ts.isIdentifier(call.expression)) {
      const original = fsImports.get(name);
      if (original) return original;
      return name.endsWith('Sync') || name === 'createWriteStream' ? name : null;
    }
    if (name.endsWith('Sync') || name === 'createWriteStream') return name;
    const receiver = (call.expression as ts.PropertyAccessExpression).expression.getText(sf);
    return fsNamespaces.has(receiver) || /(?:^|\.)promises$/.test(receiver) ? name : null;
  };

  // name -> declarations: the scope that owns each, and every value it is given.
  type Decl = { scope: ts.Node; values: ts.Expression[] };
  const decls = new Map<string, Decl[]>();
  const enclosing = (n: ts.Node, isOwner: (p: ts.Node) => boolean): ts.Node => {
    let p = n.parent;
    while (p && !isOwner(p)) p = p.parent;
    return p ?? sf;
  };
  const scopeOf = (n: ts.Node) => enclosing(n, isScope);
  const declare = (name: ts.BindingName, scope: ts.Node, value?: ts.Expression) => {
    if (ts.isIdentifier(name)) {
      const list = decls.get(name.text) ?? [];
      list.push({ scope, values: value ? [value] : [] });
      decls.set(name.text, list);
    } else {
      for (const el of name.elements) if (!ts.isOmittedExpression(el)) declare(el.name, scope);
    }
  };
  const resolveDecl = (id: ts.Identifier): Decl | undefined => {
    const list = decls.get(id.text);
    if (!list) return undefined;
    for (let s: ts.Node | undefined = scopeOf(id); s; s = s.parent) {
      const hit = list.find((d) => d.scope === s);
      if (hit) return hit;
      if (ts.isSourceFile(s)) break;
    }
    return undefined;
  };

  const writes: Array<[ts.Expression, number]> = [];
  const assignments: Array<[ts.Identifier, ts.Expression]> = [];
  const visit = (node: ts.Node) => {
    if (ts.isVariableDeclaration(node)) {
      const list = node.parent;
      const blockScoped =
        ts.isVariableDeclarationList(list) && (list.flags & ts.NodeFlags.BlockScoped) !== 0;
      const scope = blockScoped
        ? scopeOf(node)
        : enclosing(node, (p) => ts.isSourceFile(p) || ts.isFunctionLike(p));
      declare(node.name, scope, node.initializer);
    }
    if (ts.isParameter(node)) declare(node.name, node.parent, undefined);
    if (
      ts.isBinaryExpression(node) &&
      node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
      ts.isIdentifier(node.left)
    ) {
      assignments.push([node.left, node.right]);
    }
    if (ts.isCallExpression(node)) {
      const name = fsCallName(node);
      const line = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
      const at = name === null ? undefined : WRITE_TARGET_ARG[name];
      if (at !== undefined && node.arguments[at]) writes.push([node.arguments[at], line]);
      if (name !== null && OPEN.has(name) && node.arguments.length >= 2) {
        const flags = node.arguments[1];
        const readOnly =
          (ts.isStringLiteral(flags) || ts.isNoSubstitutionTemplateLiteral(flags)) &&
          !/[wa+]/.test(flags.text);
        if (!readOnly) writes.push([node.arguments[0], line]);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  for (const [id, value] of assignments) resolveDecl(id)?.values.push(value);

  // One result per declaration (memoised: `p = join(p, ...)` stays linear). A
  // declaration met again while it is being resolved contributes nothing.
  const resolved = new Map<Decl, Rooted | 'pending'>();
  const classifyDecl = (d: Decl): Rooted | null => {
    const known = resolved.get(d);
    if (known === 'pending') return null;
    if (known) return known;
    resolved.set(d, 'pending');
    const kinds = d.values.map(classify).filter((k): k is Rooted => k !== null);
    const result = combine(kinds);
    resolved.set(d, result);
    return result;
  };

  const fromLiteral = (text: string): Rooted => (text.startsWith('/') ? 'other' : 'checkout');
  const isProcessEnvCwd = (e: ts.Node) =>
    ts.isPropertyAccessExpression(e) &&
    ['INIT_CWD', 'PWD'].includes(e.name.text) &&
    e.expression.getText(sf).replace(/\s+/g, '') === 'process.env';

  /** Any checkout root anywhere inside an expression we cannot follow precisely. */
  const containsRoot = (e: ts.Node): boolean => {
    let found = false;
    const walk = (n: ts.Node) => {
      if (found) return;
      if (ts.isIdentifier(n)) {
        const isMemberName = ts.isPropertyAccessExpression(n.parent) && n.parent.name === n;
        if (!isMemberName && classify(n) === 'checkout') found = true;
        return;
      }
      if (ts.isMetaProperty(n) || isProcessEnvCwd(n)) {
        found = true;
        return;
      }
      if (
        ts.isCallExpression(n) &&
        n.expression.getText(sf).replace(/\s+/g, '') === 'process.cwd'
      ) {
        found = true;
        return;
      }
      ts.forEachChild(n, walk);
    };
    walk(e);
    return found;
  };

  function classify(e: ts.Expression): Rooted | null {
    if (
      ts.isParenthesizedExpression(e) ||
      ts.isAsExpression(e) ||
      ts.isNonNullExpression(e) ||
      ts.isSatisfiesExpression(e) ||
      ts.isAwaitExpression(e)
    ) {
      return classify(e.expression);
    }
    if (ts.isStringLiteral(e) || ts.isNoSubstitutionTemplateLiteral(e)) return fromLiteral(e.text);
    if (ts.isTemplateExpression(e)) {
      return e.head.text ? fromLiteral(e.head.text) : classify(e.templateSpans[0].expression);
    }
    if (ts.isIdentifier(e)) {
      if (e.text === '__dirname' || e.text === '__filename') return 'checkout';
      const d = resolveDecl(e);
      return d ? classifyDecl(d) : 'other';
    }
    if (ts.isConditionalExpression(e)) {
      return combine(
        [classify(e.whenTrue), classify(e.whenFalse)].filter((k): k is Rooted => k !== null),
      );
    }
    if (
      ts.isBinaryExpression(e) &&
      [ts.SyntaxKind.QuestionQuestionToken, ts.SyntaxKind.BarBarToken].includes(
        e.operatorToken.kind,
      )
    ) {
      return combine([classify(e.left), classify(e.right)].filter((k): k is Rooted => k !== null));
    }
    if (ts.isMetaProperty(e) || isProcessEnvCwd(e)) return 'checkout';
    if (ts.isCallExpression(e)) {
      const name = calleeName(e);
      const first = e.arguments[0];
      if (name === 'tmpdir') return 'temp';
      if (name === 'cwd' && e.expression.getText(sf).replace(/\s+/g, '') === 'process.cwd')
        return 'checkout';
      if (name === 'mkdtemp' || name === 'mkdtempSync') return first ? classify(first) : 'other';
      if (name === 'resolve' && e.arguments.length === 0) return 'checkout';
      if (name !== null && SAME_ROOT_AS_FIRST_ARG.has(name) && first) return classify(first);
    }
    if (ts.isNewExpression(e) && ts.isIdentifier(e.expression) && e.expression.text === 'URL') {
      const base = e.arguments?.[1];
      if (base) return classify(base);
    }
    return containsRoot(e) ? 'checkout' : 'other';
  }

  return writes
    .filter(([target]) => classify(target) === 'checkout')
    .map(([target, line]) => ({ line, target: target.getText(sf).replace(/\s+/g, ' ') }));
}

/** 1-based lines of fs writes whose target is rooted in the checkout. */
function writersIn(fileName: string, source: string): number[] {
  return checkoutWrites(fileName, source).map((w) => w.line);
}

type Allowlist = Record<string, { targets: string[]; why: string }>;

/** Every difference between the writers found and the allowlist, by file and write targets. */
function allowlistProblems(
  found: Array<{ file: string; writes: Write[] }>,
  allowed: Allowlist,
): string[] {
  const byFile = new Map(found.map((w) => [w.file, w.writes]));
  return [...new Set([...byFile.keys(), ...Object.keys(allowed)])].sort().flatMap((file) => {
    const writes = byFile.get(file) ?? [];
    const expected = allowed[file]?.targets ?? [];
    const same =
      JSON.stringify(writes.map((w) => w.target).sort()) === JSON.stringify([...expected].sort());
    return same
      ? []
      : [
          `${file}: writes into the checkout [${writes.map((w) => `${w.target} (line ${w.line})`).join(', ')}], allowlisted [${expected.join(', ')}]`,
        ];
  });
}

function writersIntoCheckout(): Array<{ file: string; writes: Write[] }> {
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
      const writes = WRITE_NAME.test(source) ? checkoutWrites(p, source) : [];
      return { file: relative(SERVER, p).split(sep).join('/'), writes };
    })
    .filter((w): w is { file: string; writes: Write[] } => w !== null && w.writes.length > 0)
    .sort((a, b) => a.file.localeCompare(b.file));
}
