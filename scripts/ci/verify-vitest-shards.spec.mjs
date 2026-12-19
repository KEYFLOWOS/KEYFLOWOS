/**
 * FU-CI-SHARD-PARALLEL (P24: CI C3 + C4 + C5):
 *   C3: Shard apps/server vitest 4 ways (`test-server` matrix), aggregated by
 *       `test` (`Run Tests`) running `scripts/ci/verify-vitest-shards.mjs`
 *       (fails closed unless all 4 shards passed and every tracked server test
 *       file ran exactly once).
 *   C4: Move `run-manifests` + `proof:release0` (`test-proofs`, keeping
 *       proof:release0 right after run-manifests per R0-bound [R035-13]) and
 *       `web/api/k12/self-test` (`test-web-api`) into parallel gating jobs,
 *       all required by `ci-verdict`.
 *   C5: Drop `needs: [lint-and-typecheck]` from `build-server`, `build-web`,
 *       `e2e-mocked`, and the test jobs so they start in parallel while
 *       `ci-verdict` still gates on all of them.
 *
 * Run: node --test scripts/ci/verify-vitest-shards.spec.mjs
 */
import { before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const VERIFIER = path.join(ROOT, 'scripts', 'ci', 'verify-vitest-shards.mjs');
const WORKFLOW = path.join(ROOT, '.github', 'workflows', 'ci-cd.yml');

/** Minimal line-based job splitter (avoids importing ci-verdict.spec.mjs and double-running its suites). */
function parseWorkflowJobs(source) {
  const lines = source.split(/\r?\n/);
  const jobsStart = lines.findIndex((line) => /^jobs:\s*(#.*)?$/.test(line));
  assert.ok(jobsStart >= 0, 'ci-cd.yml must have a top-level jobs: section');
  const blocks = new Map();
  let currentId = null;
  for (const line of lines.slice(jobsStart + 1)) {
    if (line.trim() === '' || /^\s*#/.test(line)) {
      if (currentId !== null) blocks.get(currentId).push(line);
      continue;
    }
    if (/^\S/.test(line)) break;
    const head = /^ {2}([A-Za-z_][\w-]*):\s*(#.*)?$/.exec(line);
    if (head) {
      currentId = head[1];
      blocks.set(currentId, [line]);
    } else if (currentId !== null) {
      blocks.get(currentId).push(line);
    }
  }
  return blocks;
}

function jobHeaderField(blockLines, fieldName) {
  const re = new RegExp(`^ {4}${fieldName}:\\s*(.*)$`);
  for (let i = 1; i < blockLines.length; i += 1) {
    if (/^ {4}steps:\s*$/.test(blockLines[i])) break;
    const m = re.exec(blockLines[i]);
    if (m) {
      const rest = [m[1].trim()];
      for (let j = i + 1; j < blockLines.length; j += 1) {
        if (/^ {0,4}\S/.test(blockLines[j])) break;
        if (blockLines[j].trim() && !/^\s*#/.test(blockLines[j])) rest.push(blockLines[j].trim());
      }
      return rest.filter(Boolean).join(' ');
    }
  }
  return '';
}

function makeTempRepo(expectedFiles, shardReports = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-shard-verify-'));
  const git = (args) => {
    const res = spawnSync('git', args, { cwd: dir, encoding: 'utf8' });
    assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
  };
  git(['init', '-q']);
  git(['config', 'user.email', 'test@example.com']);
  git(['config', 'user.name', 'Test']);

  for (const rel of expectedFiles) {
    const full = path.join(dir, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, '// stub test\n');
  }
  git(['add', '.']);
  git(['commit', '-q', '-m', 'seed']);

  const shardsDir = path.join(dir, 'shards');
  fs.mkdirSync(shardsDir, { recursive: true });
  for (const [name, payload] of Object.entries(shardReports)) {
    fs.writeFileSync(path.join(shardsDir, name), typeof payload === 'string' ? payload : JSON.stringify(payload));
  }
  return { dir, shardsDir };
}

function makeReport(rootDir, relFiles, overrides = {}) {
  const testResults = overrides.testResults ?? relFiles.map((rel) => ({
    name: path.join(rootDir, rel),
    status: 'passed',
    assertionResults: [{ fullName: `${rel} > passes`, status: 'passed' }],
  }));
  let numTotalTests = 0;
  let numPassedTests = 0;
  let numPendingTests = 0;
  let numTodoTests = 0;
  if (Array.isArray(testResults)) {
    for (const suite of testResults) {
      if (!Array.isArray(suite?.assertionResults)) continue;
      for (const a of suite.assertionResults) {
        numTotalTests += 1;
        if (a?.status === 'passed') numPassedTests += 1;
        else if (a?.status === 'skipped' || a?.status === 'pending') numPendingTests += 1;
        else if (a?.status === 'todo') numTodoTests += 1;
      }
    }
  }
  return {
    success: true,
    numTotalTestSuites: relFiles.length,
    numPassedTestSuites: relFiles.length,
    numFailedTestSuites: 0,
    numPendingTestSuites: 0,
    numFailedTests: 0,
    numTotalTests,
    numPassedTests,
    numPendingTests,
    numTodoTests,
    testResults,
    ...overrides,
  };
}

function runVerifier(dir, shardsDir, totalShards = 4) {
  return spawnSync(
    process.execPath,
    [VERIFIER, '--root', dir, '--subdir', 'apps/server', '--shards-dir', shardsDir, '--total-shards', String(totalShards)],
    { encoding: 'utf8' },
  );
}

describe('FU-CI-SHARD-PARALLEL (P24): verify-vitest-shards.mjs contract & negative controls', () => {
  const FOUR_FILES = [
    'apps/server/src/a.spec.ts',
    'apps/server/src/b.spec.ts',
    'apps/server/test/c.integration.test.ts',
    'apps/server/test/d.e2e.test.ts',
  ];

  it('RED-BEFORE: verifier script exists and passes on a valid disjoint exhaustive 4-shard union (including alternate CI runner path prefix)', () => {
    assert.ok(fs.existsSync(VERIFIER), 'scripts/ci/verify-vitest-shards.mjs must exist');
    const { dir, shardsDir } = makeTempRepo(FOUR_FILES);
    try {
      for (let i = 0; i < 3; i += 1) {
        fs.writeFileSync(
          path.join(shardsDir, `shard-${i + 1}.json`),
          JSON.stringify(makeReport(dir, [FOUR_FILES[i]])),
        );
      }
      // Shard 4 simulates a different runner workspace root prefix.
      fs.writeFileSync(
        path.join(shardsDir, 'shard-4.json'),
        JSON.stringify(makeReport('/home/runner/work/KEYFLOWOS/KEYFLOWOS', [FOUR_FILES[3]])),
      );
      const res = runVerifier(dir, shardsDir, 4);
      assert.equal(res.status, 0, `expected exit 0, got ${res.status}:\n${res.stdout}\n${res.stderr}`);
      assert.match(res.stdout, /4\/4/);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('RED-BEFORE (negative control): missing shard report exits non-zero', () => {
    const { dir, shardsDir } = makeTempRepo(FOUR_FILES);
    try {
      for (let i = 0; i < 3; i += 1) {
        fs.writeFileSync(path.join(shardsDir, `shard-${i + 1}.json`), JSON.stringify(makeReport(dir, [FOUR_FILES[i]])));
      }
      const res = runVerifier(dir, shardsDir, 4);
      assert.notEqual(res.status, 0, 'missing shard-4.json must fail closed');
      assert.match(res.stderr, /shard-4\.json|missing/i);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('RED-BEFORE (negative control): omitted expected test file exits non-zero', () => {
    const { dir, shardsDir } = makeTempRepo(FOUR_FILES);
    try {
      fs.writeFileSync(path.join(shardsDir, 'shard-1.json'), JSON.stringify(makeReport(dir, [FOUR_FILES[0]])));
      fs.writeFileSync(path.join(shardsDir, 'shard-2.json'), JSON.stringify(makeReport(dir, [FOUR_FILES[1]])));
      fs.writeFileSync(path.join(shardsDir, 'shard-3.json'), JSON.stringify(makeReport(dir, [FOUR_FILES[2]])));
      fs.writeFileSync(path.join(shardsDir, 'shard-4.json'), JSON.stringify(makeReport(dir, [])));
      const res = runVerifier(dir, shardsDir, 4);
      assert.notEqual(res.status, 0, 'omitted test file must fail closed');
      assert.match(res.stderr, /d\.e2e\.test\.ts/);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('RED-BEFORE (negative control): duplicate test file across shards exits non-zero', () => {
    const { dir, shardsDir } = makeTempRepo(FOUR_FILES);
    try {
      fs.writeFileSync(path.join(shardsDir, 'shard-1.json'), JSON.stringify(makeReport(dir, [FOUR_FILES[0], FOUR_FILES[1]])));
      fs.writeFileSync(path.join(shardsDir, 'shard-2.json'), JSON.stringify(makeReport(dir, [FOUR_FILES[1]])));
      fs.writeFileSync(path.join(shardsDir, 'shard-3.json'), JSON.stringify(makeReport(dir, [FOUR_FILES[2]])));
      fs.writeFileSync(path.join(shardsDir, 'shard-4.json'), JSON.stringify(makeReport(dir, [FOUR_FILES[3]])));
      const res = runVerifier(dir, shardsDir, 4);
      assert.notEqual(res.status, 0, 'duplicate file across shards must fail closed');
      assert.match(res.stderr, /duplicate/i);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('RED-BEFORE (negative control): shard with failed suite or success=false exits non-zero', () => {
    const { dir, shardsDir } = makeTempRepo(FOUR_FILES);
    try {
      fs.writeFileSync(path.join(shardsDir, 'shard-1.json'), JSON.stringify(makeReport(dir, [FOUR_FILES[0]])));
      fs.writeFileSync(
        path.join(shardsDir, 'shard-2.json'),
        JSON.stringify(
          makeReport(dir, [FOUR_FILES[1]], {
            success: false,
            numFailedTestSuites: 1,
            testResults: [{ name: path.join(dir, FOUR_FILES[1]), status: 'failed', assertionResults: [{ status: 'failed' }] }],
          }),
        ),
      );
      fs.writeFileSync(path.join(shardsDir, 'shard-3.json'), JSON.stringify(makeReport(dir, [FOUR_FILES[2]])));
      fs.writeFileSync(path.join(shardsDir, 'shard-4.json'), JSON.stringify(makeReport(dir, [FOUR_FILES[3]])));
      const res = runVerifier(dir, shardsDir, 4);
      assert.notEqual(res.status, 0, 'failed suite in shard must fail closed');
      assert.match(res.stderr, /failed|success/i);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('RED-BEFORE (R1 MAJOR-1 negative control): numPendingTestSuites > 0 exits non-zero even when success=true', () => {
    const { dir, shardsDir } = makeTempRepo(FOUR_FILES);
    try {
      fs.writeFileSync(path.join(shardsDir, 'shard-1.json'), JSON.stringify(makeReport(dir, [FOUR_FILES[0]], { numPendingTestSuites: 1 })));
      fs.writeFileSync(path.join(shardsDir, 'shard-2.json'), JSON.stringify(makeReport(dir, [FOUR_FILES[1]])));
      fs.writeFileSync(path.join(shardsDir, 'shard-3.json'), JSON.stringify(makeReport(dir, [FOUR_FILES[2]])));
      fs.writeFileSync(path.join(shardsDir, 'shard-4.json'), JSON.stringify(makeReport(dir, [FOUR_FILES[3]])));
      const res = runVerifier(dir, shardsDir, 4);
      assert.notEqual(res.status, 0, 'numPendingTestSuites > 0 must fail closed');
      assert.match(res.stderr, /numPendingTestSuites/);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('RED-BEFORE (R1 MAJOR-2 negative control): suite status=passed with failed or pending assertionResult exits non-zero', () => {
    for (const badStatus of ['failed', 'pending']) {
      const { dir, shardsDir } = makeTempRepo(FOUR_FILES);
      try {
        fs.writeFileSync(
          path.join(shardsDir, 'shard-1.json'),
          JSON.stringify(
            makeReport(dir, [FOUR_FILES[0]], {
              testResults: [
                {
                  name: path.join(dir, FOUR_FILES[0]),
                  status: 'passed',
                  assertionResults: [{ fullName: 'tampered case', status: badStatus }],
                },
              ],
            }),
          ),
        );
        fs.writeFileSync(path.join(shardsDir, 'shard-2.json'), JSON.stringify(makeReport(dir, [FOUR_FILES[1]])));
        fs.writeFileSync(path.join(shardsDir, 'shard-3.json'), JSON.stringify(makeReport(dir, [FOUR_FILES[2]])));
        fs.writeFileSync(path.join(shardsDir, 'shard-4.json'), JSON.stringify(makeReport(dir, [FOUR_FILES[3]])));
        const res = runVerifier(dir, shardsDir, 4);
        assert.notEqual(res.status, 0, `assertion status=${badStatus} must fail closed`);
        assert.match(res.stderr, new RegExp(badStatus));
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }
  });

  it('RED-BEFORE (R1 MINOR-1 negative controls): corrupt JSON, extra shard-5.json, and path traversal exit non-zero', () => {
    // 1. Corrupt JSON
    {
      const { dir, shardsDir } = makeTempRepo(FOUR_FILES);
      try {
        fs.writeFileSync(path.join(shardsDir, 'shard-1.json'), '{not valid json');
        fs.writeFileSync(path.join(shardsDir, 'shard-2.json'), JSON.stringify(makeReport(dir, [FOUR_FILES[1]])));
        fs.writeFileSync(path.join(shardsDir, 'shard-3.json'), JSON.stringify(makeReport(dir, [FOUR_FILES[2]])));
        fs.writeFileSync(path.join(shardsDir, 'shard-4.json'), JSON.stringify(makeReport(dir, [FOUR_FILES[3]])));
        const res = runVerifier(dir, shardsDir, 4);
        assert.notEqual(res.status, 0, 'corrupt JSON must fail closed');
        assert.match(res.stderr, /Invalid JSON/);
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }

    // 2. Unexpected extra shard-5.json
    {
      const { dir, shardsDir } = makeTempRepo(FOUR_FILES);
      try {
        for (let i = 0; i < 4; i += 1) {
          fs.writeFileSync(path.join(shardsDir, `shard-${i + 1}.json`), JSON.stringify(makeReport(dir, [FOUR_FILES[i]])));
        }
        fs.writeFileSync(path.join(shardsDir, 'shard-5.json'), JSON.stringify(makeReport(dir, [])));
        const res = runVerifier(dir, shardsDir, 4);
        assert.notEqual(res.status, 0, 'extra shard-5.json must fail closed');
        assert.match(res.stderr, /shard-5\.json/);
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }

    // 3. Path traversal escaping subdir
    {
      const { dir, shardsDir } = makeTempRepo(FOUR_FILES);
      try {
        fs.writeFileSync(
          path.join(shardsDir, 'shard-1.json'),
          JSON.stringify(
            makeReport(dir, [FOUR_FILES[0]], {
              testResults: [{ name: 'apps/server/../../etc/passwd', status: 'passed', assertionResults: [] }],
            }),
          ),
        );
        fs.writeFileSync(path.join(shardsDir, 'shard-2.json'), JSON.stringify(makeReport(dir, [FOUR_FILES[1]])));
        fs.writeFileSync(path.join(shardsDir, 'shard-3.json'), JSON.stringify(makeReport(dir, [FOUR_FILES[2]])));
        fs.writeFileSync(path.join(shardsDir, 'shard-4.json'), JSON.stringify(makeReport(dir, [FOUR_FILES[3]])));
        const res = runVerifier(dir, shardsDir, 4);
        assert.notEqual(res.status, 0, 'path traversal must fail closed');
        assert.match(res.stderr, /could not normalize/);
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }
  });
});

describe('FU-CI-SHARD-PARALLEL (P24): ci-cd.yml workflow structure (C3 + C4 + C5)', () => {
  // Read in a before hook, not while the suite is built: under Node 22 a throw
  // in a describe callback exits node --test 0 (FU-CI-SPEC-SUITE-THROW-EXITS-0).
  let source;
  let blocks;
  before(() => {
    source = fs.readFileSync(WORKFLOW, 'utf8');
    blocks = parseWorkflowJobs(source);
  });

  it('RED-BEFORE (C3): test-server runs 6 vitest shards and test (Run Tests) aggregates them with verify-vitest-shards.mjs', () => {
    assert.ok(blocks.has('test-server'), 'ci-cd.yml must define test-server shard job');
    assert.ok(blocks.has('test'), 'ci-cd.yml must retain test aggregate job id');
    const serverText = blocks.get('test-server').join('\n');
    assert.ok(serverText.includes('--shard=${{ matrix.shard }}/6'), 'test-server must run vitest --shard=${{ matrix.shard }}/6');
    const aggLines = blocks.get('test');
    const aggText = aggLines.join('\n');
    assert.equal(jobHeaderField(aggLines, 'name'), 'Run Tests', 'test job display name must stay Run Tests for scripts/deploy.sh');
    assert.ok(jobHeaderField(aggLines, 'needs').includes('test-server'), 'test aggregate job must need test-server');
    assert.ok(aggText.includes('scripts/ci/verify-vitest-shards.mjs'), 'test aggregate job must run verify-vitest-shards.mjs');
    assert.ok(aggText.includes('--total-shards 6'), 'test aggregate job must verify all 6 server shards');
  });

  it('RED-BEFORE (C4): test-proofs (run-manifests + release0 consecutive for R035-13), 4-way sharded test-web + test-web-verify, and test-web-api run in parallel gating jobs', () => {
    for (const id of ['test-proofs', 'test-web', 'test-web-verify', 'test-web-api', 'test-compute-engine']) {
      assert.ok(blocks.has(id), `ci-cd.yml must define parallel gating job ${id}`);
    }
    const proofsText = blocks.get('test-proofs').join('\n');
    const manifestIdx = proofsText.indexOf('node scripts/proof-admission/run-manifests.mjs --skip-build');
    const r0Idx = proofsText.indexOf('pnpm --filter server proof:release0 --skip-build');
    assert.ok(manifestIdx >= 0 && r0Idx > manifestIdx, 'test-proofs must run run-manifests followed by proof:release0');
    assert.equal(
      (proofsText.slice(manifestIdx, r0Idx).match(/\n\s+- name:/g) ?? []).length,
      1,
      'proof:release0 must remain the step immediately after run-manifests ([R035-13])',
    );
    const webText = blocks.get('test-web').join('\n');
    assert.ok(webText.includes('--shard=${{ matrix.shard }}/4'), 'test-web must run vitest --shard=${{ matrix.shard }}/4');
    const webVerifyLines = blocks.get('test-web-verify');
    const webVerifyText = webVerifyLines.join('\n');
    assert.ok(jobHeaderField(webVerifyLines, 'needs').includes('test-web'), 'test-web-verify must need test-web');
    assert.ok(
      webVerifyText.includes('scripts/ci/verify-vitest-shards.mjs --shards-dir .proof/web-shards --total-shards 4 --subdir apps/web/src'),
      'test-web-verify must fail-closed verify all 4 web shards',
    );
    const webApiText = blocks.get('test-web-api').join('\n');
    assert.ok(webApiText.includes('scripts/ci/test-local.selftest.sh'));
    assert.ok(webApiText.includes('proof:k12'));
    assert.ok(webApiText.includes('pnpm --filter @keyflow/api test:unit'));
  });

  it('RED-BEFORE (C5): build, typecheck, and test jobs do not wait on lint-and-typecheck (ci-verdict still gates on all)', () => {
    for (const id of [
      'typecheck-server-tests',
      'typecheck-web',
      'build-server',
      'build-web',
      'e2e-mocked',
      'test-server',
      'test-proofs',
      'test-web',
      'test-web-api',
      'test-compute-engine',
    ]) {
      assert.ok(blocks.has(id), `expected job ${id}`);
      const needsText = jobHeaderField(blocks.get(id), 'needs');
      assert.ok(!needsText.includes('lint-and-typecheck'), `${id} must not wait on lint-and-typecheck`);
    }
  });

  it('CONTROL: lint-and-typecheck still exists and runs the Node runtime pin and script-spec census', () => {
    assert.ok(blocks.has('lint-and-typecheck'));
    const tcText = blocks.get('lint-and-typecheck').join('\n');
    assert.ok(tcText.includes('scripts/ci/runtime-pin.spec.mjs'));
    assert.ok(tcText.includes('scripts/ci/script-specs-in-ci.spec.mjs'));
  });
});

describe('P284 (FG-SHARD-SKIP-TODO): fail closed on any non-passed assertion unless allowlisted in shrink-only ledger', () => {
  const FOUR_FILES = [
    'apps/server/src/a.spec.ts',
    'apps/server/src/b.spec.ts',
    'apps/server/test/c.integration.test.ts',
    'apps/server/test/d.e2e.test.ts',
  ];

  it('P284-01: unallowlisted skipped, todo, disabled, or unknown assertion status exits non-zero even when success=true', () => {
    for (const badStatus of ['skipped', 'todo', 'disabled', 'unknown', '']) {
      const { dir, shardsDir } = makeTempRepo(FOUR_FILES);
      try {
        fs.writeFileSync(
          path.join(shardsDir, 'shard-1.json'),
          JSON.stringify(
            makeReport(dir, [FOUR_FILES[0]], {
              numPendingTests: badStatus === 'skipped' ? 1 : 0,
              numTodoTests: badStatus === 'todo' ? 1 : 0,
              testResults: [
                {
                  name: path.join(dir, FOUR_FILES[0]),
                  status: 'passed',
                  assertionResults: [
                    { fullName: 'passes', status: 'passed' },
                    { fullName: `unlisted ${badStatus}`, status: badStatus },
                  ],
                },
              ],
            }),
          ),
        );
        fs.writeFileSync(path.join(shardsDir, 'shard-2.json'), JSON.stringify(makeReport(dir, [FOUR_FILES[1]])));
        fs.writeFileSync(path.join(shardsDir, 'shard-3.json'), JSON.stringify(makeReport(dir, [FOUR_FILES[2]])));
        fs.writeFileSync(path.join(shardsDir, 'shard-4.json'), JSON.stringify(makeReport(dir, [FOUR_FILES[3]])));
        const res = runVerifier(dir, shardsDir, 4);
        assert.notEqual(res.status, 0, `unlisted assertion status=${JSON.stringify(badStatus)} must fail closed`);
        assert.match(res.stderr, /non-passed status/);
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }
  });

  it('P284-02: shard-level numPendingTests or numTodoTests mismatching assertionResults exits non-zero', () => {
    for (const override of [{ numPendingTests: 1 }, { numTodoTests: 1 }]) {
      const { dir, shardsDir } = makeTempRepo(FOUR_FILES);
      try {
        fs.writeFileSync(path.join(shardsDir, 'shard-1.json'), JSON.stringify(makeReport(dir, [FOUR_FILES[0]], override)));
        fs.writeFileSync(path.join(shardsDir, 'shard-2.json'), JSON.stringify(makeReport(dir, [FOUR_FILES[1]])));
        fs.writeFileSync(path.join(shardsDir, 'shard-3.json'), JSON.stringify(makeReport(dir, [FOUR_FILES[2]])));
        fs.writeFileSync(path.join(shardsDir, 'shard-4.json'), JSON.stringify(makeReport(dir, [FOUR_FILES[3]])));
        const res = runVerifier(dir, shardsDir, 4);
        assert.notEqual(res.status, 0, `counter mismatch ${JSON.stringify(override)} must fail closed`);
        assert.match(res.stderr, /numPendingTests|numTodoTests/);
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }
  });

  it('P284-03: ruled allowlist entry passes at exact count+status, and fails on overflow, wrong status, or stale count', () => {
    const ALLOWLISTED_TODO = 'apps/server/src/main.listen.spec.ts';
    const FILES = [
      ALLOWLISTED_TODO,
      'apps/server/src/b.spec.ts',
      'apps/server/test/c.integration.test.ts',
      'apps/server/test/d.e2e.test.ts',
    ];

    const runCase = (assertions, counters) => {
      const { dir, shardsDir } = makeTempRepo(FILES);
      try {
        fs.writeFileSync(
          path.join(shardsDir, 'shard-1.json'),
          JSON.stringify(
            makeReport(dir, [ALLOWLISTED_TODO], {
              ...counters,
              testResults: [
                {
                  name: path.join(dir, ALLOWLISTED_TODO),
                  status: 'passed',
                  assertionResults: assertions,
                },
              ],
            }),
          ),
        );
        fs.writeFileSync(path.join(shardsDir, 'shard-2.json'), JSON.stringify(makeReport(dir, [FILES[1]])));
        fs.writeFileSync(path.join(shardsDir, 'shard-3.json'), JSON.stringify(makeReport(dir, [FILES[2]])));
        fs.writeFileSync(path.join(shardsDir, 'shard-4.json'), JSON.stringify(makeReport(dir, [FILES[3]])));
        return runVerifier(dir, shardsDir, 4);
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    };

    // Exact match (1 todo) -> PASS
    const exact = runCase(
      [{ fullName: 'ok', status: 'passed' }, { fullName: 'known todo', status: 'todo' }],
      { numPendingTests: 0, numTodoTests: 1 },
    );
    assert.equal(exact.status, 0, `exact allowlisted todo must pass, got:\n${exact.stdout}\n${exact.stderr}`);

    // Overflow (2 todos when only 1 allowlisted) -> FAIL
    const overflow = runCase(
      [
        { fullName: 'ok', status: 'passed' },
        { fullName: 'known todo', status: 'todo' },
        { fullName: 'extra todo', status: 'todo' },
      ],
      { numPendingTests: 0, numTodoTests: 2 },
    );
    assert.notEqual(overflow.status, 0, 'exceeding allowlisted count must fail closed');
    assert.match(overflow.stderr, /exceeding allowlisted count/);

    // Wrong status (1 skipped when entry only allows todo) -> FAIL
    const wrongStatus = runCase(
      [{ fullName: 'ok', status: 'passed' }, { fullName: 'sneaky skip', status: 'skipped' }],
      { numPendingTests: 1, numTodoTests: 0 },
    );
    assert.notEqual(wrongStatus.status, 0, 'wrong non-passed status for allowlisted file must fail closed');
    assert.match(wrongStatus.stderr, /non-passed status "skipped"/);

    // Stale entry (0 todos when entry still claims 1) -> FAIL so ledger shrinks
    const stale = runCase(
      [{ fullName: 'ok', status: 'passed' }],
      { numPendingTests: 0, numTodoTests: 0 },
    );
    assert.notEqual(stale.status, 0, 'stale allowlist entry must fail so ledger is ratcheted down');
    assert.match(stale.stderr, /stale allowlist entry/);
  });

  it('P284-04: NON_PASSED_ASSERTION_ALLOWLIST is registered as a shrink-only ledger in scripts/os/ledger-sizes.mjs', async () => {
    const ledgerSrc = fs.readFileSync(path.join(ROOT, 'scripts', 'os', 'ledger-sizes.mjs'), 'utf8');
    assert.match(ledgerSrc, /verify-vitest-shards\.mjs/, 'ledger-sizes.mjs must register verify-vitest-shards.mjs');
    assert.match(ledgerSrc, /NON_PASSED_ASSERTION_ALLOWLIST/, 'ledger-sizes.mjs must track NON_PASSED_ASSERTION_ALLOWLIST');

    const { NON_PASSED_ASSERTION_ALLOWLIST } = await import('./verify-vitest-shards.mjs');
    const { measure } = await import('../os/ledger-sizes.mjs');
    const { results, errors } = measure();
    assert.deepEqual(errors, [], `ledger-sizes measure() returned errors: ${errors.join('; ')}`);
    const byName = Object.fromEntries(results.map((e) => [e.name, e]));

    const expectedKeys = Object.keys(NON_PASSED_ASSERTION_ALLOWLIST).length;
    const expectedSum = Object.values(NON_PASSED_ASSERTION_ALLOWLIST).reduce((acc, v) => acc + v.count, 0);

    assert.ok(byName['ci.shard_non_passed_allowlist_files'], 'missing ci.shard_non_passed_allowlist_files ledger');
    assert.equal(byName['ci.shard_non_passed_allowlist_files'].direction, 'shrink');
    assert.equal(byName['ci.shard_non_passed_allowlist_files'].value, expectedKeys);

    assert.ok(byName['ci.shard_non_passed_allowlist_count'], 'missing ci.shard_non_passed_allowlist_count ledger');
    assert.equal(byName['ci.shard_non_passed_allowlist_count'].direction, 'shrink');
    assert.equal(byName['ci.shard_non_passed_allowlist_count'].value, expectedSum);
  });

  it('P284-05: every NON_PASSED_ASSERTION_ALLOWLIST key is a real tracked server test file with valid schema', async () => {
    const { NON_PASSED_ASSERTION_ALLOWLIST } = await import('./verify-vitest-shards.mjs');
    const trackedRes = spawnSync('git', ['ls-files', '-z', '--', 'apps/server'], {
      cwd: ROOT,
      encoding: 'utf8',
    });
    assert.equal(trackedRes.status, 0, `git ls-files failed: ${trackedRes.stderr}`);
    const tracked = new Set(trackedRes.stdout.split('\0').filter(Boolean).map((p) => p.replace(/\\/g, '/')));

    for (const [key, entry] of Object.entries(NON_PASSED_ASSERTION_ALLOWLIST)) {
      assert.ok(!key.includes('\\') && path.posix.normalize(key) === key, `non-canonical key: ${key}`);
      assert.ok(tracked.has(key), `allowlist key is not a tracked file in git ls-files: ${key}`);
      assert.ok(
        entry.status === 'skipped' || entry.status === 'todo',
        `invalid status for ${key}: ${JSON.stringify(entry.status)}`,
      );
      assert.ok(Number.isInteger(entry.count) && entry.count >= 1, `invalid count for ${key}: ${entry.count}`);
      assert.ok(typeof entry.reason === 'string' && entry.reason.trim().length > 0, `empty reason for ${key}`);
    }
  });

  it('P284-06: empty assertionResults (e.g. describe.skip suite) fails closed even when success=true and counters are 0', () => {
    const { dir, shardsDir } = makeTempRepo(FOUR_FILES);
    try {
      fs.writeFileSync(
        path.join(shardsDir, 'shard-1.json'),
        JSON.stringify(
          makeReport(dir, [FOUR_FILES[0]], {
            testResults: [
              {
                name: path.join(dir, FOUR_FILES[0]),
                status: 'passed',
                assertionResults: [],
              },
            ],
          }),
        ),
      );
      fs.writeFileSync(path.join(shardsDir, 'shard-2.json'), JSON.stringify(makeReport(dir, [FOUR_FILES[1]])));
      fs.writeFileSync(path.join(shardsDir, 'shard-3.json'), JSON.stringify(makeReport(dir, [FOUR_FILES[2]])));
      fs.writeFileSync(path.join(shardsDir, 'shard-4.json'), JSON.stringify(makeReport(dir, [FOUR_FILES[3]])));
      const res = runVerifier(dir, shardsDir, 4);
      assert.notEqual(res.status, 0, 'suite with 0 assertions must fail closed');
      assert.match(res.stderr, /0 assertions/);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('P284-07: missing, non-integer, or mismatched top-level test counters fail closed', () => {
    const badOverrides = [
      { numPendingTests: undefined },
      { numTodoTests: undefined },
      { numTotalTests: undefined },
      { numPassedTests: undefined },
      { numPendingTests: '0' },
      { numTotalTests: 99 },
      { numPassedTests: 0 },
    ];
    for (const override of badOverrides) {
      const { dir, shardsDir } = makeTempRepo(FOUR_FILES);
      try {
        const report = makeReport(dir, [FOUR_FILES[0]], override);
        for (const [k, v] of Object.entries(override)) {
          if (v === undefined) delete report[k];
        }
        fs.writeFileSync(path.join(shardsDir, 'shard-1.json'), JSON.stringify(report));
        fs.writeFileSync(path.join(shardsDir, 'shard-2.json'), JSON.stringify(makeReport(dir, [FOUR_FILES[1]])));
        fs.writeFileSync(path.join(shardsDir, 'shard-3.json'), JSON.stringify(makeReport(dir, [FOUR_FILES[2]])));
        fs.writeFileSync(path.join(shardsDir, 'shard-4.json'), JSON.stringify(makeReport(dir, [FOUR_FILES[3]])));
        const res = runVerifier(dir, shardsDir, 4);
        assert.notEqual(res.status, 0, `bad counter override ${JSON.stringify(override)} must fail closed`);
        assert.match(res.stderr, /numPendingTests|numTodoTests|numTotalTests|numPassedTests/);
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }
  });

  it('P284-08: synthetic verifyShards allowlist handles skipped, mixed todo+skipped, and orphaned keys independently of live debt', async () => {
    const { verifyShards } = await import('./verify-vitest-shards.mjs');
    const SYNTH_ALLOWLIST = {
      'apps/server/src/a.spec.ts': { status: 'skipped', count: 1, reason: 'synthetic skip' },
      'apps/server/src/b.spec.ts': { status: 'todo', count: 1, reason: 'synthetic todo' },
    };

    const runSynth = (shard1Assertions, shard2Assertions, allowlist = SYNTH_ALLOWLIST) => {
      const { dir, shardsDir } = makeTempRepo(FOUR_FILES);
      try {
        fs.writeFileSync(
          path.join(shardsDir, 'shard-1.json'),
          JSON.stringify(
            makeReport(dir, [FOUR_FILES[0]], {
              testResults: [{ name: path.join(dir, FOUR_FILES[0]), status: 'passed', assertionResults: shard1Assertions }],
            }),
          ),
        );
        fs.writeFileSync(
          path.join(shardsDir, 'shard-2.json'),
          JSON.stringify(
            makeReport(dir, [FOUR_FILES[1]], {
              testResults: [{ name: path.join(dir, FOUR_FILES[1]), status: 'passed', assertionResults: shard2Assertions }],
            }),
          ),
        );
        fs.writeFileSync(path.join(shardsDir, 'shard-3.json'), JSON.stringify(makeReport(dir, [FOUR_FILES[2]])));
        fs.writeFileSync(path.join(shardsDir, 'shard-4.json'), JSON.stringify(makeReport(dir, [FOUR_FILES[3]])));
        return verifyShards({ rootDir: dir, subdir: 'apps/server', shardsDir, totalShards: 4, allowlist });
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    };

    // Exact skipped + exact todo -> PASS
    const exact = runSynth(
      [{ fullName: 'ok', status: 'passed' }, { fullName: 'known skip', status: 'skipped' }],
      [{ fullName: 'ok', status: 'passed' }, { fullName: 'known todo', status: 'todo' }],
    );
    assert.equal(exact.ok, true, `expected synthetic exact match to pass: ${exact.problems.join('; ')}`);

    // Mixed suite (1 allowlisted todo + 1 unallowlisted skipped in same file) -> FAIL
    const mixed = runSynth(
      [{ fullName: 'ok', status: 'passed' }, { fullName: 'known skip', status: 'skipped' }],
      [
        { fullName: 'ok', status: 'passed' },
        { fullName: 'known todo', status: 'todo' },
        { fullName: 'extra skip', status: 'skipped' },
      ],
    );
    assert.equal(mixed.ok, false, 'mixed allowlisted todo + unallowlisted skipped must fail');
    assert.ok(mixed.problems.some((p) => /non-passed status "skipped"/.test(p)));

    // Orphaned allowlist key (deleted/renamed file not in any shard) -> FAIL
    const orphaned = runSynth(
      [{ fullName: 'ok', status: 'passed' }, { fullName: 'known skip', status: 'skipped' }],
      [{ fullName: 'ok', status: 'passed' }, { fullName: 'known todo', status: 'todo' }],
      {
        ...SYNTH_ALLOWLIST,
        'apps/server/src/deleted-file.spec.ts': { status: 'todo', count: 2, reason: 'stale deleted file' },
      },
    );
    assert.equal(orphaned.ok, false, 'orphaned allowlist key must fail closed');
    assert.ok(orphaned.problems.some((p) => /Orphaned allowlist entry/.test(p)));
  });

  it('P284-09: corrupt allowlist entries (NaN/undefined/zero count, invalid status, path traversal) fail closed', async () => {
    const { verifyShards } = await import('./verify-vitest-shards.mjs');
    const corruptAllowlists = [
      { 'apps/server/src/a.spec.ts': { status: 'todo', count: Number.NaN, reason: 'nan' } },
      { 'apps/server/src/a.spec.ts': { status: 'todo', count: undefined, reason: 'undef' } },
      { 'apps/server/src/a.spec.ts': { status: 'todo', count: 0, reason: 'zero' } },
      { 'apps/server/src/a.spec.ts': { status: 'failed', count: 1, reason: 'bad status' } },
      { '../outside.spec.ts': { status: 'todo', count: 1, reason: 'traversal' } },
    ];
    for (const badAllowlist of corruptAllowlists) {
      const { dir, shardsDir } = makeTempRepo(FOUR_FILES);
      try {
        for (let i = 0; i < 4; i += 1) {
          fs.writeFileSync(path.join(shardsDir, `shard-${i + 1}.json`), JSON.stringify(makeReport(dir, [FOUR_FILES[i]])));
        }
        const res = verifyShards({ rootDir: dir, subdir: 'apps/server', shardsDir, totalShards: 4, allowlist: badAllowlist });
        assert.equal(res.ok, false, `corrupt allowlist ${JSON.stringify(badAllowlist)} must fail closed`);
        assert.ok(res.problems.some((p) => /Invalid allowlist/.test(p)));
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }
  });
});

describe('P291 (FG-UNIT-GUARD-NOT-IN-CI): --unit-shards-prefix and --extra-reports enforce unit vs non-unit partition', () => {
  const SPLIT_FILES = [
    'apps/server/src/a.spec.ts',
    'apps/server/test/v.test.ts',
    'apps/server/src/c.integration.test.ts',
    'apps/server/test/d.integration.test.ts',
    'apps/server/test/dto-validation-harness.spec.ts',
    'apps/server/test/e.e2e.test.ts',
    'apps/server/test/f.smoke.test.ts',
  ];

  function runSplit(dir, shardsDir, totalShards = 2, prefix = 'unit-shard', extra = 'e2e-shard.json,smoke-shard.json') {
    const args = [
      VERIFIER,
      '--root',
      dir,
      '--subdir',
      'apps/server',
      '--shards-dir',
      shardsDir,
      '--total-shards',
      String(totalShards),
      '--unit-shards-prefix',
      prefix,
    ];
    if (extra !== null) args.push('--extra-reports', extra);
    return spawnSync(process.execPath, args, { encoding: 'utf8' });
  }

  it('P291-S01: passes when unit specs are in unit-shard-*, integration in shard-*, and e2e/smoke in extra reports', () => {
    const { dir, shardsDir } = makeTempRepo(SPLIT_FILES);
    try {
      fs.writeFileSync(path.join(shardsDir, 'unit-shard-1.json'), JSON.stringify(makeReport(dir, [SPLIT_FILES[0]])));
      fs.writeFileSync(path.join(shardsDir, 'unit-shard-2.json'), JSON.stringify(makeReport(dir, [SPLIT_FILES[1]])));
      fs.writeFileSync(path.join(shardsDir, 'shard-1.json'), JSON.stringify(makeReport(dir, [SPLIT_FILES[2]])));
      fs.writeFileSync(path.join(shardsDir, 'shard-2.json'), JSON.stringify(makeReport(dir, [SPLIT_FILES[3]])));
      fs.writeFileSync(path.join(shardsDir, 'e2e-shard.json'), JSON.stringify(makeReport(dir, [SPLIT_FILES[4], SPLIT_FILES[5]])));
      fs.writeFileSync(path.join(shardsDir, 'smoke-shard.json'), JSON.stringify(makeReport(dir, [SPLIT_FILES[6]])));
      const res = runSplit(dir, shardsDir, 2);
      assert.equal(res.status, 0, `expected exit 0, got ${res.status}:\n${res.stdout}\n${res.stderr}`);
      assert.match(res.stdout, /7\/7/);
      assert.match(res.stdout, /unit \+ non-unit/);
      assert.match(res.stdout, /2 extra report/);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('P291-S02: fails closed when a unit spec runs in a non-unit shard or extra report', () => {
    // Unit spec inside shard-1.json
    {
      const { dir, shardsDir } = makeTempRepo(SPLIT_FILES);
      try {
        fs.writeFileSync(path.join(shardsDir, 'unit-shard-1.json'), JSON.stringify(makeReport(dir, [SPLIT_FILES[0]])));
        fs.writeFileSync(path.join(shardsDir, 'unit-shard-2.json'), JSON.stringify(makeReport(dir, [])));
        fs.writeFileSync(path.join(shardsDir, 'shard-1.json'), JSON.stringify(makeReport(dir, [SPLIT_FILES[1], SPLIT_FILES[2]])));
        fs.writeFileSync(path.join(shardsDir, 'shard-2.json'), JSON.stringify(makeReport(dir, [SPLIT_FILES[3]])));
        fs.writeFileSync(path.join(shardsDir, 'e2e-shard.json'), JSON.stringify(makeReport(dir, [SPLIT_FILES[4], SPLIT_FILES[5]])));
        fs.writeFileSync(path.join(shardsDir, 'smoke-shard.json'), JSON.stringify(makeReport(dir, [SPLIT_FILES[6]])));
        const res = runSplit(dir, shardsDir, 2);
        assert.notEqual(res.status, 0, 'unit spec in non-unit shard must fail closed');
        assert.match(res.stderr, /ran outside unit network guard/);
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }

    // Unit spec inside e2e-shard.json (extra report)
    {
      const { dir, shardsDir } = makeTempRepo(SPLIT_FILES);
      try {
        fs.writeFileSync(path.join(shardsDir, 'unit-shard-1.json'), JSON.stringify(makeReport(dir, [SPLIT_FILES[0]])));
        fs.writeFileSync(path.join(shardsDir, 'unit-shard-2.json'), JSON.stringify(makeReport(dir, [])));
        fs.writeFileSync(path.join(shardsDir, 'shard-1.json'), JSON.stringify(makeReport(dir, [SPLIT_FILES[2]])));
        fs.writeFileSync(path.join(shardsDir, 'shard-2.json'), JSON.stringify(makeReport(dir, [SPLIT_FILES[3]])));
        fs.writeFileSync(path.join(shardsDir, 'e2e-shard.json'), JSON.stringify(makeReport(dir, [SPLIT_FILES[1], SPLIT_FILES[4], SPLIT_FILES[5]])));
        fs.writeFileSync(path.join(shardsDir, 'smoke-shard.json'), JSON.stringify(makeReport(dir, [SPLIT_FILES[6]])));
        const res = runSplit(dir, shardsDir, 2);
        assert.notEqual(res.status, 0, 'unit spec in extra report must fail closed');
        assert.match(res.stderr, /ran outside unit network guard/);
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }
  });

  it('P291-S03: fails closed when a non-unit spec runs inside a unit shard', () => {
    const { dir, shardsDir } = makeTempRepo(SPLIT_FILES);
    try {
      fs.writeFileSync(path.join(shardsDir, 'unit-shard-1.json'), JSON.stringify(makeReport(dir, [SPLIT_FILES[0], SPLIT_FILES[2]])));
      fs.writeFileSync(path.join(shardsDir, 'unit-shard-2.json'), JSON.stringify(makeReport(dir, [SPLIT_FILES[1]])));
      fs.writeFileSync(path.join(shardsDir, 'shard-1.json'), JSON.stringify(makeReport(dir, [])));
      fs.writeFileSync(path.join(shardsDir, 'shard-2.json'), JSON.stringify(makeReport(dir, [SPLIT_FILES[3]])));
      fs.writeFileSync(path.join(shardsDir, 'e2e-shard.json'), JSON.stringify(makeReport(dir, [SPLIT_FILES[4], SPLIT_FILES[5]])));
      fs.writeFileSync(path.join(shardsDir, 'smoke-shard.json'), JSON.stringify(makeReport(dir, [SPLIT_FILES[6]])));
      const res = runSplit(dir, shardsDir, 2);
      assert.notEqual(res.status, 0, 'non-unit spec in unit shard must fail closed');
      assert.match(res.stderr, /ran inside unit shard/);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('P291-S04: fails closed on missing unit/extra report, cross-lane duplicate, stray .JSON, colliding/case-insensitive names, empty CSV slots, or path traversal', () => {
    // Missing smoke-shard.json
    {
      const { dir, shardsDir } = makeTempRepo(SPLIT_FILES);
      try {
        fs.writeFileSync(path.join(shardsDir, 'unit-shard-1.json'), JSON.stringify(makeReport(dir, [SPLIT_FILES[0]])));
        fs.writeFileSync(path.join(shardsDir, 'unit-shard-2.json'), JSON.stringify(makeReport(dir, [SPLIT_FILES[1]])));
        fs.writeFileSync(path.join(shardsDir, 'shard-1.json'), JSON.stringify(makeReport(dir, [SPLIT_FILES[2]])));
        fs.writeFileSync(path.join(shardsDir, 'shard-2.json'), JSON.stringify(makeReport(dir, [SPLIT_FILES[3]])));
        fs.writeFileSync(path.join(shardsDir, 'e2e-shard.json'), JSON.stringify(makeReport(dir, [SPLIT_FILES[4], SPLIT_FILES[5], SPLIT_FILES[6]])));
        const res = runSplit(dir, shardsDir, 2);
        assert.notEqual(res.status, 0, 'missing extra report must fail closed');
        assert.match(res.stderr, /smoke-shard\.json/);
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }

    // Missing unit-shard-2.json
    {
      const { dir, shardsDir } = makeTempRepo(SPLIT_FILES);
      try {
        fs.writeFileSync(path.join(shardsDir, 'unit-shard-1.json'), JSON.stringify(makeReport(dir, [SPLIT_FILES[0], SPLIT_FILES[1]])));
        fs.writeFileSync(path.join(shardsDir, 'shard-1.json'), JSON.stringify(makeReport(dir, [SPLIT_FILES[2]])));
        fs.writeFileSync(path.join(shardsDir, 'shard-2.json'), JSON.stringify(makeReport(dir, [SPLIT_FILES[3]])));
        fs.writeFileSync(path.join(shardsDir, 'e2e-shard.json'), JSON.stringify(makeReport(dir, [SPLIT_FILES[4], SPLIT_FILES[5]])));
        fs.writeFileSync(path.join(shardsDir, 'smoke-shard.json'), JSON.stringify(makeReport(dir, [SPLIT_FILES[6]])));
        const res = runSplit(dir, shardsDir, 2);
        assert.notEqual(res.status, 0, 'missing unit-shard-2.json must fail closed');
        assert.match(res.stderr, /unit-shard-2\.json/);
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }

    // Duplicate across lanes (shard-1.json and e2e-shard.json) + stray uppercase .JSON
    {
      const { dir, shardsDir } = makeTempRepo(SPLIT_FILES);
      try {
        fs.writeFileSync(path.join(shardsDir, 'unit-shard-1.json'), JSON.stringify(makeReport(dir, [SPLIT_FILES[0]])));
        fs.writeFileSync(path.join(shardsDir, 'unit-shard-2.json'), JSON.stringify(makeReport(dir, [SPLIT_FILES[1]])));
        fs.writeFileSync(path.join(shardsDir, 'shard-1.json'), JSON.stringify(makeReport(dir, [SPLIT_FILES[2], SPLIT_FILES[4]])));
        fs.writeFileSync(path.join(shardsDir, 'shard-2.json'), JSON.stringify(makeReport(dir, [SPLIT_FILES[3]])));
        fs.writeFileSync(path.join(shardsDir, 'e2e-shard.json'), JSON.stringify(makeReport(dir, [SPLIT_FILES[4], SPLIT_FILES[5]])));
        fs.writeFileSync(path.join(shardsDir, 'smoke-shard.json'), JSON.stringify(makeReport(dir, [SPLIT_FILES[6]])));
        fs.writeFileSync(path.join(shardsDir, 'stray.JSON'), JSON.stringify(makeReport(dir, [])));
        const res = runSplit(dir, shardsDir, 2);
        assert.notEqual(res.status, 0, 'cross-lane duplicate and stray .JSON must fail closed');
        assert.match(res.stderr, /Duplicate test file across shards/);
        assert.match(res.stderr, /stray\.JSON/);
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }

    // Bad prefix or case-insensitive colliding prefix
    for (const badPrefix of ['../evil', 'shard', 'SHARD', 'a/b']) {
      const { dir, shardsDir } = makeTempRepo(SPLIT_FILES);
      try {
        const res = runSplit(dir, shardsDir, 2, badPrefix);
        assert.notEqual(res.status, 0, `bad prefix ${badPrefix} must fail closed`);
        assert.match(res.stderr, /Invalid --unit-shards-prefix/);
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }

    // Bad, empty-slot, whitespace, or colliding extra report names (including case-insensitive)
    for (const badExtra of [
      '../escape.json',
      'not-json.txt',
      'shard-1.json',
      'SHARD-1.json',
      'unit-shard-1.json',
      'e2e-shard.json,e2e-shard.json',
      'e2e-shard.json,E2E-SHARD.json',
      'e2e-shard.json,,smoke-shard.json',
      'e2e-shard.json,',
      ' e2e-shard.json ',
    ]) {
      const { dir, shardsDir } = makeTempRepo(SPLIT_FILES);
      try {
        const res = runSplit(dir, shardsDir, 2, 'unit-shard', badExtra);
        assert.notEqual(res.status, 0, `bad extra report ${JSON.stringify(badExtra)} must fail closed`);
        assert.match(res.stderr, /Invalid --extra-reports|Duplicate or colliding report filename/);
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }
  });
});


