/**
 * V1-FU-CI-PWSH-PROVISION: no Linux job assumes the runner image ships pwsh.
 *
 *   1. Census: every job in .github/workflows/*.yml that needs PowerShell
 *      (KF_REQUIRE_POWERSHELL at any level, a `shell: pwsh` step, a step that
 *      runs pwsh, or a step that runs a suite whose PowerShell proofs fail
 *      closed under CI=true, which every GitHub runner sets: see
 *      CI_FAIL_CLOSED_SUITES) and does not run on Windows provisions the pinned
 *      PowerShell and asserts it before anything needs it
 *      (scripts/ci/pwsh-provision.mjs). The census cannot pass vacuously: it
 *      must find the jobs these packets were cut for (V1-FU-AUTOPILOT-CONTROL-ROOM
 *      added autopilot#normalize-event, which runs the agent-control suite
 *      under CI=true without KF_REQUIRE_POWERSHELL).
 *   2. The contract rejects each way found to fall back to the image's pwsh,
 *      or to install something unverified (negative controls on the real
 *      workflow text).
 *   3. The steps do what they say: their `run` text, taken from the real
 *      workflow, is executed under GitHub's `shell: bash` line against stand-ins
 *      for curl, sudo, apt-get and pwsh. A download whose hash differs is never
 *      installed, and the assert step fails, naming the cause, when pwsh is
 *      missing or reports another version.
 *
 * Run: node --test scripts/ci/pwsh-provision.spec.mjs
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseYaml } from '../agent-control/lib/yaml.mjs';
import { PWSH_PIN, PROVISION_STEP, ASSERT_STEP, linuxPowerShellJobs, provisionProblems, isWindowsJob } from './pwsh-provision.mjs';
import * as provision from './pwsh-provision.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const WORKFLOWS = path.join(ROOT, '.github', 'workflows');
/**
 * The jobs these packets were cut for, on ubuntu-latest: self-test and portable
 * set KF_REQUIRE_POWERSHELL=1; normalize-event runs the agent-control suite,
 * whose PowerShell proofs fail closed under CI=true (V1-FU-AUTOPILOT-CONTROL-ROOM).
 */
const EXPECTED = ['agent-control-autopilot.yml#normalize-event', 'agent-control-autopilot.yml#self-test', 'agent-control-worker-proof.yml#portable'];
const AUTOPILOT = 'agent-control-autopilot.yml';
const WORKER_PROOF = 'agent-control-worker-proof.yml';
const GITHUB_BASH_ARGS = ['--noprofile', '--norc', '-e', '-o', 'pipefail'];

const lf = (t) => t.replace(/\r\n/g, '\n');
const workflowFiles = () => fs.readdirSync(WORKFLOWS).filter((f) => /\.ya?ml$/.test(f)).sort();
const readWorkflow = (f) => lf(fs.readFileSync(path.join(WORKFLOWS, f), 'utf8'));

/** Every problem of every Linux PowerShell job of the given workflow texts, and the jobs found. */
function census(texts) {
  const problems = [];
  const found = [];
  for (const [file, text] of Object.entries(texts)) {
    const doc = parseYaml(text) || {};
    for (const [id, job] of linuxPowerShellJobs(doc)) {
      found.push(`${file}#${id}`);
      problems.push(...provisionProblems(job, `${file}#${id}`, doc));
    }
  }
  return { problems, found: found.sort() };
}

const realTexts = () => Object.fromEntries(workflowFiles().map((f) => [f, readWorkflow(f)]));

describe('PowerShell is provisioned on every Linux job that needs it (V1-FU-CI-PWSH-PROVISION)', () => {
  it('census: every Linux PowerShell job installs and asserts the pinned PowerShell first', () => {
    const { problems, found } = census(realTexts());
    for (const want of EXPECTED) assert.ok(found.includes(want), `the census must find ${want} (found ${JSON.stringify(found)})`);
    assert.deepEqual(problems, []);
  });

  it('the pin is a pinned, verifiable download', () => {
    assert.match(PWSH_PIN.version, /^\d+\.\d+\.\d+$/);
    assert.match(PWSH_PIN.sha256, /^[0-9a-f]{64}$/);
    const url = new URL(PWSH_PIN.url);
    assert.equal(url.protocol, 'https:');
    assert.equal(url.hostname, 'packages.microsoft.com');
    assert.equal(path.posix.basename(url.pathname), `powershell_${PWSH_PIN.version}-1.deb_amd64.deb`, 'the URL names the pinned version');
  });

  it('Windows jobs are left alone: their PowerShell is built in', () => {
    const doc = parseYaml(readWorkflow(WORKER_PROOF));
    for (const id of ['suites', 'negative-controls']) assert.equal(isWindowsJob(doc.jobs[id]), true, id);
    assert.ok(!linuxPowerShellJobs(doc).some(([id]) => id === 'suites'), 'the Windows suites leg is not a Linux PowerShell job');
  });

  it('negative controls: each mutation of the real workflows breaks the contract', () => {
    const texts = realTexts();
    assert.deepEqual(census(texts).problems, [], 'baseline must pass first');
    const portable = (t) => t.match(/\n {2}portable:\n[\s\S]*?(?=\n {2}[a-z][\w-]*:\n)/)[0];
    const inPortable = (from, to) => (t) => t.replace(portable(t), portable(t).replace(from, to));
    const mutations = [
      ['the provisioning step is removed', inPortable(/\n {6}- name: Provision PowerShell\n[\s\S]*?(?=\n {6}- )/, ''), /no "Provision PowerShell" step/],
      ['the assert step is removed', inPortable(/\n {6}- name: Assert PowerShell is provisioned\n[\s\S]*?(?=\n {6}- )/, ''), /no "Assert PowerShell is provisioned" step/],
      ['the hash check is dropped', inPortable(/\n {10}echo "\$PWSH_DEB_SHA256[^\n]*/, ''), /sha256sum --check/],
      ['the hash check is non-strict', inPortable('sha256sum --check --strict', 'sha256sum --check'), /sha256sum --check --strict/],
      ['another hash is pinned', inPortable(PWSH_PIN.sha256, '0'.repeat(64)), /PWSH_DEB_SHA256/],
      ['another URL is fetched', inPortable(PWSH_PIN.url, 'http://example.com/powershell.deb'), /PWSH_DEB_URL/],
      ['another version is asserted', inPortable(/PWSH_VERSION: '[^']*'\n(?![\s\S]*PWSH_DEB_URL)/, "PWSH_VERSION: '7.4.0'\n"), /PWSH_VERSION/],
      ['curl may fall back to http', inPortable(" --proto '=https'", ''), /--proto '=https'/],
      ['curl ignores an HTTP error', inPortable('curl --fail ', 'curl '), /--fail/],
      ['the provisioning swallows a failure', inPortable(/(apt-get install[^\n]*)/, '$1 || true'), /swallow/],
      ['the assert step is skipped when pwsh exists', inPortable(/(- name: Assert PowerShell is provisioned\n)/, "$1        if: env.NO_PWSH == '1'\n"), /unconditionally/],
      ['the assert step does not run under bash -e -o pipefail', inPortable(/(- name: Assert PowerShell is provisioned\n) {8}shell: bash\n/, '$1'), /shell: bash/],
      ['the suite runs before PowerShell is provisioned', (t) => {
        const block = portable(t);
        const steps = block.split(/(?=\n {6}- )/);
        const suite = steps.findIndex((s) => s.includes('KF_REQUIRE_POWERSHELL'));
        const prov = steps.findIndex((s) => s.includes('name: Provision PowerShell'));
        const moved = [...steps];
        const [suiteStep] = moved.splice(suite, 1);
        moved.splice(prov, 0, suiteStep);
        return t.replace(block, moved.join(''));
      }, /needs PowerShell before it is provisioned/],
    ];
    for (const [what, mutate, expected] of mutations) {
      const mutated = mutate(texts[WORKER_PROOF]);
      assert.notEqual(mutated, texts[WORKER_PROOF], `${what}: the mutation must apply to the real workflow`);
      const { problems } = census({ ...texts, [WORKER_PROOF]: mutated });
      assert.ok(problems.some((m) => expected.test(m)), `${what}: expected ${expected}, got ${JSON.stringify(problems)}`);
    }
  });

  it('negative controls: the census finds a new Linux PowerShell job however it asks for PowerShell', () => {
    const job = (body) => `name: x\non: push\njobs:\n  j:\n    runs-on: ubuntu-latest\n${body}`;
    const cases = {
      'step env': job("    steps:\n      - run: node --test x.spec.mjs\n        env:\n          KF_REQUIRE_POWERSHELL: '1'\n"),
      'job env': job("    env:\n      KF_REQUIRE_POWERSHELL: '1'\n    steps:\n      - run: node --test x.spec.mjs\n"),
      'workflow env': `name: x\non: push\nenv:\n  KF_REQUIRE_POWERSHELL: '1'\njobs:\n  j:\n    runs-on: ubuntu-22.04\n    steps:\n      - run: node x.mjs\n`,
      'shell: pwsh': job('    steps:\n      - shell: pwsh\n        run: Write-Host hi\n'),
      'runs pwsh': job('    steps:\n      - run: pwsh -NoProfile -File x.ps1\n'),
      'a matrix runner': `name: x\non: push\njobs:\n  j:\n    runs-on: \${{ matrix.os }}\n    steps:\n      - run: pwsh -File x.ps1\n`,
      // CI=true (set on every GitHub runner) makes these suites fail closed without PowerShell.
      'runs the agent-control suite': job('    steps:\n      - run: node --test scripts/agent-control/tests/*.spec.mjs\n'),
      'runs one agent-control spec': job('    steps:\n      - name: proofs\n        run: |\n          set -e\n          node --test scripts/agent-control/tests/worker.spec.mjs\n'),
      'runs the suite with CI set explicitly': job("    env:\n      CI: 'true'\n    steps:\n      - run: node --test scripts/agent-control/tests/events.spec.mjs scripts/ci/x.spec.mjs\n"),
    };
    for (const [how, text] of Object.entries(cases)) {
      const { problems, found } = census({ 'x.yml': text });
      assert.deepEqual(found, ['x.yml#j'], how);
      assert.ok(problems.some((m) => /no "Provision PowerShell" step/.test(m)), `${how}: ${JSON.stringify(problems)}`);
    }
    const windows = job('').replace('ubuntu-latest', 'windows-latest') + '    steps:\n      - shell: pwsh\n        run: Write-Host hi\n';
    assert.deepEqual(census({ 'x.yml': windows }).found, [], 'a Windows job needs no provisioning');
    const none = job('    steps:\n      - run: node x.mjs\n');
    assert.deepEqual(census({ 'x.yml': none }).found, [], 'a job that never asks for PowerShell needs none');
    const research = job('    steps:\n      - run: node --test scripts/agent-control/research/tests/*.spec.mjs\n');
    assert.deepEqual(census({ 'x.yml': research }).found, [], 'the research specs are not the agent-control suite and need no PowerShell');
    const ciOnly = job("    env:\n      CI: 'true'\n    steps:\n      - run: node x.mjs\n");
    assert.deepEqual(census({ 'x.yml': ciOnly }).found, [], 'CI=true alone needs PowerShell only for a suite that fails closed on it');
  });

  it('every suite whose PowerShell proofs fail closed under CI is registered, so the census sees the jobs that run it', () => {
    assert.ok(Array.isArray(provision.CI_FAIL_CLOSED_SUITES) && provision.CI_FAIL_CLOSED_SUITES.length > 0, 'CI_FAIL_CLOSED_SUITES must be exported');
    // A source that fails closed on a missing PowerShell (it reads KF_REQUIRE_POWERSHELL or uses the
    // agent-control PowerShell helper) is a suite a CI job needs PowerShell to run.
    const tracked = spawnSync('git', ['ls-files', '-z', '--', '*.mjs', '*.js', '*.cjs'], { cwd: ROOT, encoding: 'utf8' }).stdout.split('\0').filter(Boolean);
    const failClosed = tracked.filter((f) => !f.startsWith('scripts/ci/') && !f.includes('node_modules/'))
      .filter((f) => /KF_REQUIRE_POWERSHELL|helpers\/powershell\.mjs/.test(fs.readFileSync(path.join(ROOT, f), 'utf8')));
    assert.ok(failClosed.includes('scripts/agent-control/tests/worker.spec.mjs'), JSON.stringify(failClosed));
    const unregistered = failClosed.filter((f) => !provision.CI_FAIL_CLOSED_SUITES.some((prefix) => f.startsWith(prefix)));
    assert.deepEqual(unregistered, [], 'register the suite in CI_FAIL_CLOSED_SUITES (scripts/ci/pwsh-provision.mjs)');
  });

  it('negative control: normalize-event without its provisioning breaks the contract', () => {
    const texts = realTexts();
    const job = (t) => t.match(/\n {2}normalize-event:\n[\s\S]*?(?=\n {2}[a-z][\w-]*:\n)/)[0];
    const mutated = texts[AUTOPILOT].replace(job(texts[AUTOPILOT]), job(texts[AUTOPILOT]).replace(/\n {6}- name: Provision PowerShell\n[\s\S]*?(?=\n {6}- )/, ''));
    assert.notEqual(mutated, texts[AUTOPILOT], 'the mutation must apply to the real workflow');
    const { problems } = census({ ...texts, [AUTOPILOT]: mutated });
    assert.ok(problems.some((m) => /normalize-event: no "Provision PowerShell" step/.test(m)), JSON.stringify(problems));
  });

  it('FU-APCR-PWSH-DETECT: detects bare node --test, directory targets, and indirect package-script runners without false positives', () => {
    const job = (body) => `name: x\non: push\njobs:\n  j:\n    runs-on: ubuntu-latest\n${body}`;
    const detect = (yamlText, options) => {
      const doc = parseYaml(yamlText) || {};
      return linuxPowerShellJobs(doc, options).map(([id]) => id);
    };

    // Bare node --test (with or without flags) discovers scripts/agent-control/tests/ from repo root.
    assert.deepEqual(detect(job('    steps:\n      - run: node --test\n')), ['j'], 'bare node --test');
    assert.deepEqual(detect(job('    steps:\n      - run: node --test --test-timeout=60000\n')), ['j'], 'bare node --test with flag');
    assert.deepEqual(detect(job('    steps:\n      - run: node --test scripts/agent-control/tests\n')), ['j'], 'directory target');
    assert.deepEqual(detect(job('    steps:\n      - run: node --test scripts/agent-control\n')), ['j'], 'ancestor directory target');
    assert.deepEqual(detect(job('    steps:\n      - run: node --test .\n')), ['j'], 'dot directory target');

    // Scoped working-directory outside CI_FAIL_CLOSED_SUITES must not false-positive.
    assert.deepEqual(
      detect(job('    steps:\n      - working-directory: apps/web\n        run: node --test\n')),
      [],
      'bare node --test inside apps/web does not reach scripts/agent-control/tests/',
    );
    assert.deepEqual(
      detect(job('    steps:\n      - run: cd apps/web && node --test\n')),
      [],
      'cd apps/web && node --test does not reach scripts/agent-control/tests/',
    );

    // Indirect package-manager runners resolved through package.json scripts (including transitive chains and cycles).
    const scripts = {
      test: 'node --test',
      'agent-suite': 'node --test scripts/agent-control/tests/*.spec.mjs',
      'check-all': 'pnpm run agent-suite',
      'pwsh-script': 'pwsh -NoProfile -File scripts/check.ps1',
      'env-script': 'KF_REQUIRE_POWERSHELL=1 node scripts/ci/check.mjs',
      'safe-security': 'node --test scripts/security/tests/*.spec.mjs',
      'cycle-a': 'npm run cycle-b',
      'cycle-b': 'npm run cycle-a',
    };
    const opts = { packageScripts: scripts };
    assert.deepEqual(detect(job('    steps:\n      - run: npm test\n'), opts), ['j'], 'npm test -> bare node --test');
    assert.deepEqual(detect(job('    steps:\n      - run: pnpm test\n'), opts), ['j'], 'pnpm test -> bare node --test');
    assert.deepEqual(detect(job('    steps:\n      - run: yarn test\n'), opts), ['j'], 'yarn test -> bare node --test');
    assert.deepEqual(detect(job('    steps:\n      - run: pnpm run check-all\n'), opts), ['j'], 'transitive pnpm run');
    assert.deepEqual(detect(job('    steps:\n      - run: npm run pwsh-script\n'), opts), ['j'], 'npm run invoking pwsh');
    assert.deepEqual(detect(job('    steps:\n      - run: pnpm env-script\n'), opts), ['j'], 'pnpm shorthand setting KF_REQUIRE_POWERSHELL');
    assert.deepEqual(detect(job('    steps:\n      - run: pnpm run safe-security\n'), opts), [], 'safe package script must not false-positive');
    assert.deepEqual(detect(job('    steps:\n      - run: npm run cycle-a\n'), opts), [], 'cyclic scripts terminate safely without false positive');
  });
});

// ---------------------------------------------------------------------------
// 3. Behaviour: the real step text, executed against stand-ins.

function realStep(file, jobId, name) {
  const doc = parseYaml(readWorkflow(file));
  const step = (doc.jobs[jobId].steps || []).find((s) => s.name === name);
  assert.ok(step, `${file}#${jobId} must have a step named "${name}"`);
  assert.equal(step.shell, 'bash');
  return step;
}

function sandbox(stubs) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-pwsh-'));
  const bin = path.join(dir, 'bin');
  const temp = path.join(dir, 'runner-temp');
  fs.mkdirSync(bin);
  fs.mkdirSync(temp);
  for (const [name, body] of Object.entries(stubs)) fs.writeFileSync(path.join(bin, name), `#!/bin/bash\n${body}\n`, { mode: 0o755 });
  // Only the stand-ins and the tools the steps use: the host's own curl, apt-get or pwsh must never be reached.
  for (const tool of ['sha256sum', 'env', 'cat', 'printf', 'echo', 'test', 'tr', 'head']) {
    const real = spawnSync('bash', ['-c', `command -v ${tool}`], { encoding: 'utf8' }).stdout.trim();
    if (real && real.startsWith('/')) fs.symlinkSync(real, path.join(bin, tool));
  }
  return { dir, bin, temp, log: path.join(dir, 'calls.log') };
}

function runStep(step, box, extraEnv = {}) {
  const script = path.join(box.dir, 'step.sh');
  fs.writeFileSync(script, step.run);
  const env = { PATH: box.bin, RUNNER_TEMP: box.temp, CALLS: box.log, ...step.env, ...extraEnv };
  const r = spawnSync('/bin/bash', [...GITHUB_BASH_ARGS, script], { encoding: 'utf8', env });
  const calls = fs.existsSync(box.log) ? fs.readFileSync(box.log, 'utf8').split('\n').filter(Boolean) : [];
  return { status: r.status, out: `${r.stdout}${r.stderr}`, calls };
}

// curl writes PAYLOAD to its --output; sudo runs its command (VAR=value words included, as sudo does); apt-get records its arguments.
const STUBS = {
  curl: 'out=""; while [ $# -gt 0 ]; do if [ "$1" = "--output" ] || [ "$1" = "-o" ]; then out="$2"; shift; fi; shift; done\nprintf \'%s\' "$PAYLOAD" > "$out"\necho "curl" >> "$CALLS"',
  sudo: 'echo "sudo $*" >> "$CALLS"\nexec env "$@"',
  'apt-get': 'echo "apt-get $*" >> "$CALLS"',
};
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');

const canRunBash = process.platform !== 'win32' && fs.existsSync('/bin/bash');

for (const [file, jobId] of EXPECTED.map((e) => e.split('#'))) {
  describe(`${file}#${jobId}: the provisioning steps do what they say`, { skip: canRunBash ? false : 'needs /bin/bash' }, () => {
    it('a download with the pinned hash is installed with apt-get', () => {
      const box = sandbox(STUBS);
      const payload = 'the pinned package';
      const r = runStep(realStep(file, jobId, PROVISION_STEP), box, { PAYLOAD: payload, PWSH_DEB_SHA256: sha(payload) });
      assert.equal(r.status, 0, r.out);
      assert.ok(r.calls.some((c) => /^apt-get install .*powershell\.deb/.test(c)), JSON.stringify(r.calls));
    });

    it('a download whose hash differs fails the step and is never installed', () => {
      const box = sandbox(STUBS);
      const r = runStep(realStep(file, jobId, PROVISION_STEP), box, { PAYLOAD: 'a tampered package' });
      assert.notEqual(r.status, 0, r.out);
      assert.ok(r.calls.includes('curl'), 'it was downloaded');
      assert.ok(!r.calls.some((c) => /apt-get install/.test(c)), `nothing may be installed: ${JSON.stringify(r.calls)}`);
    });

    it('a failed download fails the step and installs nothing', () => {
      const box = sandbox({ ...STUBS, curl: 'echo "curl: (22) The requested URL returned error: 404" >&2; exit 22' });
      const r = runStep(realStep(file, jobId, PROVISION_STEP), box);
      assert.notEqual(r.status, 0, r.out);
      assert.ok(!r.calls.some((c) => /apt-get install/.test(c)), JSON.stringify(r.calls));
    });

    it('the assert step passes for the pinned version only, and names the cause otherwise', () => {
      const step = realStep(file, jobId, ASSERT_STEP);
      const good = runStep(step, sandbox({ pwsh: `echo "PowerShell ${PWSH_PIN.version}"` }));
      assert.equal(good.status, 0, good.out);
      const other = runStep(step, sandbox({ pwsh: 'echo "PowerShell 7.4.0"' }));
      assert.notEqual(other.status, 0, other.out);
      assert.match(other.out, /PowerShell 7\.4\.0/);
      assert.ok(other.out.includes(PWSH_PIN.version), other.out);
      const missing = runStep(step, sandbox({}));
      assert.notEqual(missing.status, 0, missing.out);
      assert.match(missing.out, /pwsh/);
    });
  });
}
