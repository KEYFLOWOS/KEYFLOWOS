/**
 * No work at suite level in the scripts' node:test specs
 * (FU-CI-SPEC-SUITE-THROW-EXITS-0; security review of FU-E2E-RATCHET-BYPASSES,
 * finding 1).
 *
 * The hazard: under Node 22.23.4 (CI's NODE_VERSION), a throw out of a
 * `describe` callback prints `not ok` for the suite, but `node --test`
 * reports `# fail 0` and exits 0. scripts/ci/journey-sleep-ratchet.spec.mjs
 * read the journeys folder in its `describe` callbacks, so renaming the folder
 * made the ratchet exit 0: a broken gate passed. The same throw in an `it` or
 * a `before` hook exits 1 (checked below against fixtures).
 *
 * What it holds: every tracked scripts/**\/*.spec.mjs is loaded under
 * scripts/ci/suite-build-probe/register.mjs, which builds every suite and runs
 * no test or hook (node:test reached by import, require or
 * process.getBuiltinModule alike). While a suite callback runs, the probe
 * records any throw out of it and every node:fs or node:child_process call it
 * makes (directly or through a helper); a process.exit call while the spec
 * loads is recorded too and fails the probe. Each such finding fails, naming
 * the suite and the spec line. Read inputs inside the
 * `it` that asserts on them (or a shared lazy loader called from each `it`),
 * or in a `before` hook; build only constant test tables at suite level.
 *
 * Why a run-time probe and not a source scan: CI runs this before
 * `pnpm install`, so there is no JS parser to hand, and a probe follows calls
 * into helpers (`workflow()`, `readJourneys()`, `trackedScriptSpecs()`) that a
 * scan of the suite body would have to resolve. Its limit: it sees the calls
 * the suite makes in this tree. A suite-level call that needs no I/O and
 * throws only on some input is not seen; none exists today (the specs'
 * suite-level code is constant tables and helper closures).
 *
 * Module-level work is not in scope: a throw while the module loads fails the
 * file (`node --test` exits 1), which the fixtures below also check.
 */
import { before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const PROBE = path.join(ROOT, 'scripts', 'ci', 'suite-build-probe', 'register.mjs');
const TIMEOUT_MS = 120_000;
const CONCURRENCY = Math.max(2, Math.min(8, os.availableParallelism?.() ?? 4));

function childEnv(extra = {}) {
  const env = { ...process.env, ...extra };
  delete env.NODE_TEST_CONTEXT;
  delete env.NODE_OPTIONS;
  return env;
}

/**
 * Every tracked scripts/**\/*.spec.mjs, repo-relative with forward slashes.
 * Not filtered on the words describe or suite (FU-CI-SUITE-PROBE-HARDEN, R3):
 * a computed name (`nt['desc' + 'ribe']`) builds a suite without either word,
 * and a spec with no suite costs one module load.
 */
export function suiteSpecs() {
  const r = spawnSync('git', ['ls-files', '-z', '--', 'scripts/*.spec.mjs'], { cwd: ROOT, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`git ls-files failed: ${r.stderr || r.error}`);
  return r.stdout.split('\0').filter(Boolean).sort();
}

/**
 * The lines of a child's stderr that say what went wrong: from just before the
 * first `...Error:` line (`TypeError: x`, `Error [CODE]: x`) to the frame after it, or the last five lines; never
 * the `Node.js vX` banner or blank lines (LOW-2).
 */
export function stderrSummary(stderr) {
  const lines = String(stderr || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !/^Node\.js v\d+\./.test(l));
  const e = lines.findIndex((l) => /^(?:[A-Za-z_$][\w$.]*)?(?:Error|Exception)(?: \[\w+\])?:/.test(l));
  const pick = e >= 0 ? lines.slice(Math.max(0, e - 3), e + 2) : lines.slice(-5);
  return pick.join(' | ') || '<empty>';
}

/** Load one spec under the probe. Resolves { file, status, findings (null if no report), stderr }. */
export function probeSpec(file, cwd = ROOT) {
  return new Promise((resolve) => {
    // FU-CI-GATE-HARDEN-3: per-run nonce delivered over stdin (deleted before the spec loads) so a spec printing
    // `SUITE_BUILD_PROBE_REPORT []` cannot spoof or mask the probe's report line.
    const nonce = randomBytes(16).toString('hex');
    const reportMark = `SUITE_BUILD_PROBE_REPORT_${nonce} `;
    const child = spawn(process.execPath, [`--import=${PROBE}`, file], {
      cwd,
      env: childEnv({ KF_SUITE_BUILD_PROBE_STDIN_NONCE: '1' }),
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    child.stdin.end(`${nonce}\n`);
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => child.kill('SIGKILL'), TIMEOUT_MS);
    child.stdout.on('data', (d) => (stdout += d));
    child.stderr.on('data', (d) => (stderr += d));
    child.on('close', (status, signal) => {
      clearTimeout(timer);
      const line = stdout.split('\n').reverse().find((l) => l.startsWith(reportMark));
      let findings = null;
      if (line) {
        try {
          findings = JSON.parse(line.slice(reportMark.length));
        } catch {
          findings = null;
        }
      }
      resolve({ file, status: signal ? signal : status, findings, stderr });
    });
  });
}

/**
 * One message per problem: the probe did not report (fails closed), a suite
 * threw while it was built, or a suite did I/O while it was built (one message
 * per suite, naming its first call and the count).
 */
export function problemsOf({ file, status, findings, stderr }) {
  const exited = Array.isArray(findings) && findings.some((f) => f.kind === 'exit' || f.kind === 'exitCode');
  if (!Array.isArray(findings) || (status !== 0 && !exited)) {
    return [`${file}: the suite-build probe did not complete (exit ${status}); stderr: ${stderrSummary(stderr)}`];
  }
  const out = [];
  const io = new Map();
  for (const f of findings) {
    if (f.kind === 'exit') {
      const where = f.suite === '<module level>' ? 'module-level code' : `suite "${f.suite}"`;
      out.push(`${file}: ${where} calls ${f.detail} at ${f.at} while the suites are built; under node --test the file would stop there and the suites not yet built would not count`);
    } else if (f.kind === 'exitCode') {
      const where = f.suite === '<module level>' ? 'module-level code' : `suite "${f.suite}"`;
      out.push(`${file}: ${where} sets ${f.detail} at ${f.at} while the suites are built; setting a non-zero process.exitCode while suites are built fails the run`);
    } else if (f.kind === 'throw') {
      out.push(`${file}: suite "${f.suite}" throws while it is built (${f.detail}) at ${f.at}; node --test would report fail 0 and exit 0`);
    } else if (io.has(f.suite)) {
      io.get(f.suite).count += 1;
    } else {
      io.set(f.suite, { first: f, count: 1 });
    }
  }
  for (const [suite, { first, count }] of io) {
    out.push(
      `${file}: suite "${suite}" makes ${count} file-system or process call(s) while it is built, first ${first.detail} at ${first.at}; ` +
        'move the work into the it (or a before hook) so a failure fails the run',
    );
  }
  return out;
}

async function probeAll(files, cwd = ROOT) {
  const results = new Array(files.length);
  let next = 0;
  async function worker() {
    while (next < files.length) {
      const i = next++;
      results[i] = await probeSpec(files[i], cwd);
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, files.length) }, worker));
  return results;
}

// ---------------------------------------------------------------------------
// The probe against fixtures

const FIXTURES = {
  'reads-in-describe.spec.mjs': `import { describe, it } from 'node:test';
import fs from 'node:fs';
describe('reads at suite level', () => {
  const text = fs.readFileSync(new URL('./data.txt', import.meta.url), 'utf8');
  it('uses it', () => { if (!text) throw new Error('empty'); });
});
`,
  'throws-in-describe.spec.mjs': `import { describe, it } from 'node:test';
describe('throws at suite level', () => {
  const rows = JSON.parse('{ not json');
  it('uses it', () => rows);
});
`,
  'reads-in-it.spec.mjs': `import { before, describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const TABLE = [['a', 1], ['b', 2]];
describe('reads in tests and hooks only', () => {
  let text;
  const load = () => readFileSync(new URL('./data.txt', import.meta.url), 'utf8');
  before(() => { text = load(); });
  for (const [name, n] of TABLE) it(name, () => { if (load().length < n) throw new Error('short'); });
  it('runs git', () => execFileSync('git', ['--version']));
});
`,
  'async-describe.spec.mjs': `import { describe, it } from 'node:test';
import { readFile } from 'node:fs/promises';
describe('async suite', async () => {
  await null;
  const text = await readFile(new URL('./data.txt', import.meta.url), 'utf8');
  it('uses it', () => text);
});
describe('async suite that rejects', async () => {
  await null;
  throw new Error('late');
});
`,
  'nested-and-default.spec.mjs': `import test from 'node:test';
import { describe as group } from 'node:test';
import { execFileSync } from 'node:child_process';
group('outer', () => {
  test.it('fine', () => {});
  test.describe.skip('inner', () => {
    execFileSync('git', ['--version']);
  });
});
`,
  'helper-in-describe.spec.mjs': `import { describe, it } from 'node:test';
import fs from 'node:fs';
const listing = (dir) => fs.readdirSync(dir);
describe('helper', () => {
  const files = listing(new URL('./missing-folder', import.meta.url));
  it('has files', () => files);
});
`,
  'does-not-load.spec.mjs': `import { describe } from 'node:test';
import './no-such-module.mjs';
describe('never built', () => {});
`,
  'require-node-test.spec.mjs': `import { createRequire } from 'node:module';
import fs from 'node:fs';
const { describe, it } = createRequire(import.meta.url)('node:test');
describe('via createRequire', () => {
  const text = fs.readFileSync(new URL('./data.txt', import.meta.url), 'utf8');
  it('uses it', () => text);
});
`,
  'builtin-node-test.spec.mjs': `const nt = process.getBuiltinModule('node:test');
nt['desc' + 'ribe']('via getBuiltinModule', () => {
  JSON.parse('{ not json');
});
`,
  'exits-in-describe.spec.mjs': `import { describe, it } from 'node:test';
import fs from 'node:fs';
describe('exits while built', () => {
  process.exit(0);
});
describe('never built', () => {
  fs.readFileSync(new URL('./data.txt', import.meta.url));
  it('x', () => {});
});
`,
  'exits-at-module-level.spec.mjs': `import { describe } from 'node:test';
import fs from 'node:fs';
if (fs) process.exit(0);
describe('never built', () => {
  fs.readFileSync(new URL('./data.txt', import.meta.url));
});
`,
  'spoofs-report-line.spec.mjs': `import { describe, it } from 'node:test';
import fs from 'node:fs';
describe('spoofs probe report', () => {
  fs.readFileSync(new URL('./data.txt', import.meta.url), 'utf8');
  it('x', () => {});
});
process.on('exit', () => {
  process.stdout.write('\\nSUITE_BUILD_PROBE_REPORT []\\n');
});
`,
  'sets-exit-code-in-describe.spec.mjs': `import { describe, it } from 'node:test';
describe('sets exitCode while built', () => {
  process.exitCode = 2;
  it('x', () => {});
});
`,
  'sets-exit-code-at-module-level.spec.mjs': `import { describe, it } from 'node:test';
process.exitCode = 3;
describe('after module exitCode', () => {
  it('x', () => {});
});
`,
};

describe('suite-build probe: fixtures', () => {
  let dir;
  const results = {};
  before(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'suite-build-probe-'));
    fs.writeFileSync(path.join(dir, 'data.txt'), 'abc\n');
    for (const [name, src] of Object.entries(FIXTURES)) fs.writeFileSync(path.join(dir, name), src);
    const names = Object.keys(FIXTURES);
    const list = await probeAll(names, dir);
    names.forEach((n, i) => (results[n] = list[i]));
  });

  it('flags a read in a describe callback, naming the suite and the spec line', () => {
    const r = results['reads-in-describe.spec.mjs'];
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.findings.length, 1, JSON.stringify(r.findings));
    assert.equal(r.findings[0].kind, 'io');
    assert.equal(r.findings[0].suite, 'reads at suite level');
    assert.match(r.findings[0].detail, /^fs\.readFileSync\(/);
    assert.match(r.findings[0].at, /^reads-in-describe\.spec\.mjs:4 </);
    assert.equal(problemsOf(r).length, 1);
  });

  it('flags a throw out of a describe callback that does no I/O', () => {
    const r = results['throws-in-describe.spec.mjs'];
    assert.deepEqual(r.findings.map((f) => [f.kind, f.suite]), [['throw', 'throws at suite level']]);
    assert.match(r.findings[0].detail, /^SyntaxError: /);
    assert.match(problemsOf(r)[0], /exit 0/);
  });

  it('does not flag reads and commands in it bodies and before hooks, or a constant table', () => {
    const r = results['reads-in-it.spec.mjs'];
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(r.findings, []);
    assert.deepEqual(problemsOf(r), []);
  });

  it('follows an async describe callback past an await, and records its rejection', () => {
    const r = results['async-describe.spec.mjs'];
    assert.deepEqual(
      r.findings.map((f) => [f.kind, f.suite, f.detail.split('(')[0]]),
      [
        ['io', 'async suite', 'fs.promises.readFile'],
        ['throw', 'async suite that rejects', 'Error: late'],
      ],
    );
  });

  it('sees nested, skipped, aliased and default-export (test.describe) suites', () => {
    const r = results['nested-and-default.spec.mjs'];
    assert.deepEqual(r.findings.map((f) => [f.kind, f.suite, f.detail]), [['io', 'outer > inner', 'child_process.execFileSync("git")']]);
  });

  it('follows a helper the suite calls, and reports both the throw and the read', () => {
    const r = results['helper-in-describe.spec.mjs'];
    assert.deepEqual(r.findings.map((f) => f.kind), ['io', 'throw']);
    assert.match(r.findings[0].at, /^helper-in-describe\.spec\.mjs:3 <- helper-in-describe\.spec\.mjs:5 </);
    assert.match(r.findings[1].detail, /ENOENT/);
  });

  it('fails closed when a spec cannot be loaded', () => {
    const r = results['does-not-load.spec.mjs'];
    assert.notEqual(r.status, 0);
    assert.match(problemsOf(r)[0], /did not complete/);
  });

  it('FU-CI-SUITE-PROBE-HARDEN (LOW-2): the did-not-complete message shows the real error, not the Node.js banner', () => {
    const [msg] = problemsOf(results['does-not-load.spec.mjs']);
    assert.match(msg, /ERR_MODULE_NOT_FOUND/, msg);
    assert.match(msg, /no-such-module\.mjs/, msg);
    assert.doesNotMatch(msg, /Node\.js v\d/, msg);
  });

  it('FU-CI-SUITE-PROBE-HARDEN (R1): node:test loaded with createRequire is the probe shim, so its suites are probed', () => {
    const r = results['require-node-test.spec.mjs'];
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(r.findings.map((f) => [f.kind, f.suite, f.detail.split('(')[0]]), [['io', 'via createRequire', 'fs.readFileSync']]);
  });

  it('FU-CI-SUITE-PROBE-HARDEN (R2): node:test loaded with process.getBuiltinModule is the probe shim, so its suites are probed', () => {
    const r = results['builtin-node-test.spec.mjs'];
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(r.findings.map((f) => [f.kind, f.suite]), [['throw', 'via getBuiltinModule']]);
  });

  it('FU-CI-SUITE-PROBE-HARDEN (R5): process.exit while suites are built fails the probe, with a finding', () => {
    for (const [name, suite] of [
      ['exits-in-describe.spec.mjs', 'exits while built'],
      ['exits-at-module-level.spec.mjs', '<module level>'],
    ]) {
      const r = results[name];
      assert.notEqual(r.status, 0, `${name}: the probe exited 0`);
      assert.deepEqual(r.findings.map((f) => [f.kind, f.suite, f.detail]), [['exit', suite, 'process.exit(0)']], name);
      const found = problemsOf(r);
      assert.equal(found.length, 1, found.join('\n'));
      assert.match(found[0], /calls process\.exit\(0\)/, found[0]);
    }
  });

  it('FU-CI-GATE-HARDEN-3: a spec printing SUITE_BUILD_PROBE_REPORT [] on exit cannot mask real findings (per-run nonce)', () => {
    const r = results['spoofs-report-line.spec.mjs'];
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(
      r.findings.map((f) => [f.kind, f.suite, f.detail.split('(')[0]]),
      [['io', 'spoofs probe report', 'fs.readFileSync']],
    );
    assert.equal(problemsOf(r).length, 1);
  });

  it('FU-CI-GATE-HARDEN-3: setting a non-zero process.exitCode reports an explicit exitCode finding rather than a generic did-not-complete error', () => {
    for (const [name, suite, code] of [
      ['sets-exit-code-in-describe.spec.mjs', 'sets exitCode while built', 2],
      ['sets-exit-code-at-module-level.spec.mjs', '<module level>', 3],
    ]) {
      const r = results[name];
      assert.equal(r.status, code, name);
      assert.deepEqual(
        r.findings.map((f) => [f.kind, f.suite, f.detail]),
        [['exitCode', suite, `process.exitCode = ${code}`]],
        name,
      );
      const found = problemsOf(r);
      assert.equal(found.length, 1, found.join('\n'));
      assert.match(found[0], new RegExp(`sets process\\.exitCode = ${code}`), found[0]);
      assert.doesNotMatch(found[0], /did not complete/, found[0]);
    }
  });

  it('the fix pattern fails the run: a throw in an it or a before hook exits node --test non-zero', () => {
    // (The hazard itself, a throw in a describe callback exiting 0, is Node's
    // behaviour on 22.23.4 and is not pinned here: if Node starts failing the
    // run, this gate stays correct.)
    for (const [name, body] of [
      ['in-it', "it('reads', () => { fs.readFileSync(new URL('./missing.txt', import.meta.url)); });"],
      ['in-before', "before(() => { fs.readFileSync(new URL('./missing.txt', import.meta.url)); }); it('uses it', () => {});"],
    ]) {
      const file = path.join(dir, `fix-${name}.spec.mjs`);
      fs.writeFileSync(file, `import { before, describe, it } from 'node:test';\nimport fs from 'node:fs';\ndescribe('s', () => {\n  ${body}\n});\n`);
      const r = spawnSync(process.execPath, ['--test', file], { cwd: dir, env: childEnv(), encoding: 'utf8' });
      assert.notEqual(r.status, 0, `${name}: node --test exited 0\n${r.stdout}`);
    }
  });

  it('cleans up', () => fs.rmSync(dir, { recursive: true, force: true }));
});

// ---------------------------------------------------------------------------
// The real specs

describe('FU-CI-SPEC-SUITE-THROW-EXITS-0: no scripts spec does work or throws while its suites are built', () => {
  it('FU-CI-SUITE-PROBE-HARDEN (R3): probes every tracked scripts spec, not only those whose text names describe or suite', () => {
    const r = spawnSync('git', ['ls-files', '-z', '--', 'scripts/*.spec.mjs'], { cwd: ROOT, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    const tracked = r.stdout.split('\0').filter(Boolean).sort();
    assert.ok(tracked.some((f) => !/\b(?:describe|suite)\b/.test(fs.readFileSync(path.join(ROOT, f), 'utf8'))), 'some tracked spec names neither describe nor suite');
    assert.deepEqual(suiteSpecs(), tracked);
  });

  it('every tracked scripts spec with a describe or suite builds its suites without I/O or a throw', async () => {
    const files = suiteSpecs();
    assert.ok(files.length >= 20, `only ${files.length} specs found: the census is vacuous`);
    for (const must of ['scripts/ci/journey-sleep-ratchet.spec.mjs', 'scripts/ci/spec-suite-level-work.spec.mjs']) {
      assert.ok(files.includes(must), `${must} is not probed`);
    }
    const problems = (await probeAll(files)).flatMap(problemsOf);
    assert.equal(problems.length, 0, `${problems.length} suite(s) do work while they are built:\n${problems.join('\n')}`);
  });
});
