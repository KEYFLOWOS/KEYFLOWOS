/**
 * P300 (FG-CI-MISC, D-331) hardening pins:
 *   1. TruffleHog must not run with `--only-verified` (must fail closed on
 *      both `verified` and `unknown` outcomes with `--results=verified,unknown`).
 *   2. Branch-divergence threshold resolution must reject expired, missing, or
 *      malformed `expires` overrides and fall back to strict workflow defaults;
 *      the committed `.github/branch-divergence-overrides.yml` must have no
 *      expired or undated entries.
 *   3. `gate-ledger-census.spec.mjs` must discover shrink-only allowlists and
 *      ratchets structurally (constant declarations), not only by magic comment
 *      phrases, and `ledger-sizes.mjs` must measure the discovered ledgers.
 *   4. `script-specs-in-ci.spec.mjs` must credit only gating jobs (jobs wired
 *      into `ci-verdict` or pinned required workflow jobs without
 *      `continue-on-error: true`), never non-gating jobs or workflows.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const CI_YML = path.join(ROOT, '.github', 'workflows', 'ci-cd.yml');
const OVERRIDES_YML = path.join(ROOT, '.github', 'branch-divergence-overrides.yml');
const RESOLVE_SH = path.join(ROOT, 'scripts', 'ci', 'resolve-divergence-thresholds.sh');

function runResolver(workDir, branch) {
  const outFile = path.join(workDir, 'github_output.env');
  fs.writeFileSync(outFile, '', 'utf8');
  const res = spawnSync('bash', [RESOLVE_SH], {
    cwd: workDir,
    encoding: 'utf8',
    env: {
      ...process.env,
      BRANCH: branch,
      DEFAULT_MAX_COMMITS: '50',
      DEFAULT_MAX_FILES: '100',
      DEFAULT_MAX_LINES: '0',
      GITHUB_OUTPUT: outFile,
    },
  });
  const out = fs.readFileSync(outFile, 'utf8');
  const kv = Object.fromEntries(
    out
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => {
        const idx = line.indexOf('=');
        return [line.slice(0, idx), line.slice(idx + 1)];
      }),
  );
  return { status: res.status, stdout: res.stdout, stderr: res.stderr, kv };
}

describe('P300-1: TruffleHog does not silently drop unknown outcomes via --only-verified', () => {
  it('ci-cd.yml configures TruffleHog with --results=verified,unknown and without --only-verified', () => {
    const ci = fs.readFileSync(CI_YML, 'utf8');
    const match = ci.match(/name:\s*Secret scanning \(trufflehog\)[\s\S]*?extra_args:\s*([^\n]+)/);
    assert.ok(match, 'expected TruffleHog step with extra_args in ci-cd.yml');
    const args = match[1].trim().split(/\s+/);
    assert.ok(!args.includes('--only-verified'), `TruffleHog must not use --only-verified (found: ${match[1].trim()})`);
    assert.ok(
      args.includes('--results=verified,unknown'),
      `TruffleHog must pass --results=verified,unknown (found: ${match[1].trim()})`,
    );
    assert.ok(
      args.includes('--fail-on-scan-errors'),
      `TruffleHog must retain --fail-on-scan-errors (found: ${match[1].trim()})`,
    );
  });

  it('secret-scan-contract.spec.mjs forbids --only-verified and --results=verified', () => {
    const specSrc = fs.readFileSync(
      path.join(ROOT, 'scripts', 'security', 'tests', 'secret-scan-contract.spec.mjs'),
      'utf8',
    );
    assert.ok(
      specSrc.includes('--results=verified,unknown'),
      'secret-scan-contract.spec.mjs must pin --results=verified,unknown',
    );
    const run = spawnSync(
      process.execPath,
      ['--test', path.join(ROOT, 'scripts', 'security', 'tests', 'secret-scan-contract.spec.mjs')],
      { cwd: ROOT, encoding: 'utf8' },
    );
    assert.equal(run.status, 0, `secret-scan-contract.spec.mjs failed:\n${run.stdout}\n${run.stderr}`);
  });
});

describe('P300-2: Branch-divergence overrides fail closed when expired, undated, or malformed', () => {
  it('rejects expired exact, expired glob, undated, and malformed overrides without widening via globs', () => {
    const work = fs.mkdtempSync(path.join(tmpdir(), 'kf-p300-div-'));
    try {
      fs.mkdirSync(path.join(work, '.github'), { recursive: true });
      fs.writeFileSync(
        path.join(work, '.github', 'branch-divergence-overrides.yml'),
        [
          'overrides:',
          '  - branch: legacy/expired-exact',
          '    max_commits: 999',
          '    max_files: 999',
          '    reason: "expired exact override"',
          '    owner: testbot',
          '    expires: 2020-01-01',
          '  - branch: legacy/*',
          '    max_commits: 777',
          '    max_files: 777',
          '    reason: "valid future glob that must not rescue an expired exact entry"',
          '    owner: testbot',
          '    expires: 2099-12-31',
          '  - branch: stale-glob/*',
          '    max_commits: 888',
          '    reason: "expired glob override"',
          '    owner: testbot',
          '    expires: 2020-01-01',
          '  - branch: feature/no-expiry',
          '    max_commits: 555',
          '    reason: "undated override"',
          '    owner: testbot',
          '  - branch: feature/bad-date',
          '    max_commits: 444',
          '    reason: "malformed date"',
          '    owner: testbot',
          '    expires: 2099-99-99',
          '  - branch: feature/active',
          '    max_commits: 333',
          '    max_files: 444',
          '    reason: "active future override"',
          '    owner: testbot',
          '    expires: 2099-12-31',
          '',
        ].join('\n'),
        'utf8',
      );

      // Expired exact override must NOT apply and must NOT fall through to `legacy/*`
      const expiredExact = runResolver(work, 'legacy/expired-exact');
      assert.equal(expiredExact.status, 0);
      assert.equal(expiredExact.kv.max_commits, '50');
      assert.equal(expiredExact.kv.max_files, '100');
      assert.equal(expiredExact.kv.reason, '');

      // Expired glob override must NOT apply
      const expiredGlob = runResolver(work, 'stale-glob/foo');
      assert.equal(expiredGlob.status, 0);
      assert.equal(expiredGlob.kv.max_commits, '50');
      assert.equal(expiredGlob.kv.reason, '');

      // Undated override must NOT apply
      const undated = runResolver(work, 'feature/no-expiry');
      assert.equal(undated.status, 0);
      assert.equal(undated.kv.max_commits, '50');
      assert.equal(undated.kv.reason, '');

      // Malformed expires date must NOT apply
      const malformed = runResolver(work, 'feature/bad-date');
      assert.equal(malformed.status, 0);
      assert.equal(malformed.kv.max_commits, '50');
      assert.equal(malformed.kv.reason, '');

      // Valid future override still applies
      const active = runResolver(work, 'feature/active');
      assert.equal(active.status, 0);
      assert.equal(active.kv.max_commits, '333');
      assert.equal(active.kv.max_files, '444');
      assert.match(active.kv.reason, /branch=feature\/active/);
    } finally {
      fs.rmSync(work, { recursive: true, force: true });
    }
  });

  it('committed .github/branch-divergence-overrides.yml contains no expired or undated overrides', () => {
    const raw = fs.readFileSync(OVERRIDES_YML, 'utf8');
    const lines = raw.split(/\r?\n/);
    const today = new Date().toISOString().slice(0, 10);
    const entries = [];
    let current = null;
    for (const line of lines) {
      if (/^\s*#/.test(line)) continue;
      const b = line.match(/^\s*-\s+branch:\s*(.+)$/);
      if (b) {
        if (current) entries.push(current);
        current = { branch: b[1].trim().replace(/^['"]|['"]$/g, ''), expires: '' };
        continue;
      }
      const e = line.match(/^\s+expires:\s*(.+)$/);
      if (e && current) {
        current.expires = e[1].trim().replace(/^['"]|['"]$/g, '');
      }
    }
    if (current) entries.push(current);

    for (const entry of entries) {
      assert.match(
        entry.expires,
        /^\d{4}-\d{2}-\d{2}$/,
        `override '${entry.branch}' must declare YYYY-MM-DD expires`,
      );
      assert.ok(
        entry.expires >= today,
        `override '${entry.branch}' expired on ${entry.expires} (today=${today}); remove or renew it`,
      );
    }
  });
});

function evalModuleJson(script, payload) {
  const res = spawnSync(process.execPath, ['--input-type=module', '-e', script], {
    cwd: ROOT,
    encoding: 'utf8',
    env: { ...process.env, P300_PAYLOAD: JSON.stringify(payload) },
  });
  const markerLine = (res.stdout || '')
    .split(/\r?\n/)
    .find((l) => l.startsWith('P300_JSON:'));
  assert.ok(
    markerLine,
    `expected P300_JSON marker from helper (status=${res.status}):\nstdout:\n${res.stdout}\nstderr:\n${res.stderr}`,
  );
  return JSON.parse(markerLine.slice('P300_JSON:'.length));
}

describe('P300-3: Gate-ledger census discovers ledgers structurally, not by phrase only', () => {
  it('catches an unregistered *_ALLOWLIST constant even with zero shrink-only comment phrases', () => {
    const tmp = fs.mkdtempSync(path.join(tmpdir(), 'kf-p300-ledger-'));
    try {
      const fixtureRel = 'apps/server/src/example/silent-allowlist.spec.ts';
      const target = path.join(tmp, fixtureRel);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(
        target,
        "const SILENT_BYPASS_ALLOWLIST = ['item-a'];\nexport default SILENT_BYPASS_ALLOWLIST;\n",
        'utf8',
      );
      const git = (args) => {
        const r = spawnSync('git', args, { cwd: tmp, encoding: 'utf8' });
        assert.equal(r.status, 0, `git ${args.join(' ')} failed: ${r.stderr}`);
      };
      git(['init', '-q']);
      git(['add', fixtureRel]);

      const { found, problems } = evalModuleJson(
        `
          import { matchingFiles, census } from './scripts/ci/gate-ledger-census.spec.mjs';
          const { tmp } = JSON.parse(process.env.P300_PAYLOAD);
          const found = matchingFiles(tmp);
          const problems = census(found, [], {});
          console.log('P300_JSON:' + JSON.stringify({ found, problems }));
        `,
        { tmp },
      );
      assert.ok(
        found.includes(fixtureRel),
        `matchingFiles must discover ${fixtureRel} structurally without a magic phrase (found: ${JSON.stringify(found)})`,
      );
      assert.equal(problems.length, 1);
      assert.ok(problems[0].includes(fixtureRel));
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('ledger-sizes.mjs measures the structurally discovered shrink-only ledgers', async () => {
    const ledgerMod = await import('../os/ledger-sizes.mjs');
    const names = new Set(ledgerMod.LEDGERS.map((l) => l.name));
    assert.ok(names.has('schedulers.known_ungated'), 'missing schedulers.known_ungated');
    assert.ok(names.has('security.committed_credential_outside'), 'missing security.committed_credential_outside');
    assert.ok(names.has('web.whatsapp_url_exempt'), 'missing web.whatsapp_url_exempt');
  });
});

describe('P300-4: Script-spec census credits only gating jobs, never non-gating jobs or workflows', () => {
  it('refuses credit for a spec run only in a non-gating ci-cd.yml job, a continue-on-error job, or a non-gating workflow', () => {
    const nonGatingJobWf = {
      'ci-cd.yml': [
        'on:',
        '  pull_request:',
        '    branches: [main]',
        '  merge_group: {}',
        'jobs:',
        '  lint-and-typecheck:',
        '    runs-on: ubuntu-latest',
        '    steps:',
        '      - run: node --test scripts/x/gated.spec.mjs',
        '  advisory-only:',
        '    runs-on: ubuntu-latest',
        '    steps:',
        '      - run: node --test scripts/x/ungated.spec.mjs',
        '  swallowed:',
        '    runs-on: ubuntu-latest',
        '    continue-on-error: true',
        '    steps:',
        '      - run: node --test scripts/x/swallowed.spec.mjs',
        '  ci-verdict:',
        '    needs: [lint-and-typecheck, swallowed]',
        '    if: always()',
        '    runs-on: ubuntu-latest',
        '    steps:',
        '      - run: echo ok',
        '',
      ].join('\n'),
      'advisory-workflow.yml': [
        'on:',
        '  workflow_dispatch: {}',
        'jobs:',
        '  j:',
        '    runs-on: ubuntu-latest',
        '    steps:',
        '      - run: node --test scripts/x/manual.spec.mjs',
        '',
      ].join('\n'),
    };

    const specs = [
      'scripts/x/gated.spec.mjs',
      'scripts/x/ungated.spec.mjs',
      'scripts/x/swallowed.spec.mjs',
      'scripts/x/manual.spec.mjs',
    ];
    const { covered, problems } = evalModuleJson(
      `
        import { census } from './scripts/ci/script-specs-in-ci.spec.mjs';
        const { specs, wf } = JSON.parse(process.env.P300_PAYLOAD);
        console.log('P300_JSON:' + JSON.stringify(census(specs, wf, {})));
      `,
      { specs, wf: nonGatingJobWf },
    );

    assert.equal(covered['scripts/x/gated.spec.mjs'].length, 1, 'gated spec must be credited');
    assert.deepEqual(covered['scripts/x/ungated.spec.mjs'], [], 'non-gating job must NOT be credited');
    assert.deepEqual(covered['scripts/x/swallowed.spec.mjs'], [], 'continue-on-error job must NOT be credited');
    assert.deepEqual(covered['scripts/x/manual.spec.mjs'], [], 'non-gating workflow must NOT be credited');
    assert.equal(problems.length, 3, `expected 3 uncredited specs, got: ${JSON.stringify(problems)}`);
  });
});

/**
 * V1-FU-DOCKER-BUILD-HEAP: the production image builds the server with the Dockerfile's NODE_OPTIONS. CI builds and
 * type-checks the same server with --max-old-space-size=6144 (ci-cd.yml, e2e-live.yml); the Dockerfile's 4096 ran out
 * of heap during `pnpm --filter server build` in the 2026-11-30 production deploy. The image's build heap may not be
 * lower than the largest heap CI's server builds use.
 *
 *   DBH-01 RED-BEFORE  the Dockerfile's build heap is at least the largest --max-old-space-size CI's workflows set
 */
describe('V1-FU-DOCKER-BUILD-HEAP: the image build heap is not lower than CI\'s server builds', () => {
  it('DBH-01 RED-BEFORE: Dockerfile NODE_OPTIONS --max-old-space-size >= the largest one in ci-cd.yml and e2e-live.yml', () => {
    const heapsIn = (text) => [...text.matchAll(/--max-old-space-size=(\d+)/g)].map((m) => Number(m[1]));
    const dockerfile = fs.readFileSync(path.join(ROOT, 'Dockerfile'), 'utf8');
    const dockerEnv = dockerfile.split('\n').filter((l) => /^\s*ENV\s+NODE_OPTIONS=/.test(l));
    assert.equal(dockerEnv.length, 1, 'the Dockerfile sets NODE_OPTIONS exactly once');
    const [dockerHeap] = heapsIn(dockerEnv[0]);
    assert.ok(Number.isInteger(dockerHeap), `the Dockerfile NODE_OPTIONS sets --max-old-space-size (${dockerEnv[0]})`);
    const ciHeaps = ['ci-cd.yml', 'e2e-live.yml'].flatMap((f) =>
      heapsIn(fs.readFileSync(path.join(ROOT, '.github', 'workflows', f), 'utf8')),
    );
    assert.ok(ciHeaps.length > 0, 'CI sets a build heap');
    const ciMax = Math.max(...ciHeaps);
    assert.ok(dockerHeap >= ciMax, `Dockerfile build heap ${dockerHeap} MB is below CI's ${ciMax} MB`);
  });
});
