/**
 * Deploy-on-approval workflow contract (V1-FU-DEPLOY-ON-APPROVAL).
 *
 * .github/workflows/deploy-production.yml lets the owner deploy main to
 * production with one approval click. It is the only workflow that holds the
 * production deploy key, so its shape is a security boundary and this spec
 * pins it:
 *
 *   DPA-01  it exists and parses.
 *   DPA-02  the only trigger is workflow_dispatch (no push, schedule,
 *           pull_request, workflow_run or anything else that deploys without a
 *           person asking).
 *   DPA-03  it refuses any ref but refs/heads/main.
 *   DPA-04  one deploy at a time, never cancelled half way.
 *   DPA-05  read-only token permissions.
 *   DPA-06  exactly three jobs: preflight -> deploy -> verify.
 *   DPA-07  environment Production (the owner's approval) is on the deploy job
 *           and on no other.
 *   DPA-08  preflight holds no secret and requires the gating check run, by the
 *           name ci-cd.yml gives it, concluded success on main's exact head.
 *   DPA-09  secrets live in the deploy job only, only in step `env:`, and only
 *           the four deploy secrets.
 *   DPA-10  no `${{ }}` inside any `run:` script and no shell tracing.
 *   DPA-11  ssh verifies the host key and offers only the deploy key.
 *   DPA-12  the only words sent over ssh are `ping` and `deploy`.
 *   DPA-13  order: mask + key install, ping (must answer deploy-key-ok),
 *           re-check that main is still the approved commit, then deploy.
 *   DPA-14  the key file is 0600 under $RUNNER_TEMP and is always removed.
 *   DPA-15  the deploy job tolerates a long build and keeps the link alive.
 *   DPA-16  the deploy job runs no action; other actions are pinned as the
 *           repository's other workflows pin them.
 *   DPA-17  verify fails unless production reports the approved commit, and
 *           runs the existing drift check with zero tolerance.
 *   DPA-18  public repository: no address literal in the workflow.
 *   DPA-19  the runbook says how the owner runs it.
 *
 * The workflow is parsed with the repository's dependency-free YAML subset
 * codec (scripts/agent-control/lib/yaml.mjs), so this runs before
 * `pnpm install` like the other scripts/ci specs. A missing or unparsable
 * workflow is an assertion failure in every case, never a crash.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseYaml } from '../agent-control/lib/yaml.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const WORKFLOW_REL = '.github/workflows/deploy-production.yml';
const CI_REL = '.github/workflows/ci-cd.yml';
const RUNBOOK_REL = 'docs/DEPLOY_RUNBOOK.md';
const DRIFT_SCRIPT_REL = 'scripts/deploy-drift-check.sh';

const MAIN_REF = 'refs/heads/main';
const DEPLOY_SECRETS = ['DEPLOY_HOST', 'DEPLOY_KNOWN_HOSTS', 'DEPLOY_SSH_KEY', 'DEPLOY_USER'];
const SSH_WORDS = ['deploy', 'ping'];
const DESTINATION = '"$DEPLOY_USER@$DEPLOY_HOST"';
const REQUIRED_SSH_OPTIONS = [
  /-o StrictHostKeyChecking=yes(?=\s)/,
  /-o UserKnownHostsFile="?\$\{?RUNNER_TEMP\}?\/[^\s"]+"?(?=\s)/,
  /-o IdentitiesOnly=yes(?=\s)/,
  /-o BatchMode=yes(?=\s)/,
  /-i "?\$\{?RUNNER_TEMP\}?\/[^\s"]+"?(?=\s)/,
];

// ---------------------------------------------------------------------------
// Reading

function readSource() {
  const file = path.join(ROOT, WORKFLOW_REL);
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
}

/** The parsed workflow, or an assertion failure naming why there is none. */
function loadWorkflow() {
  const source = readSource();
  assert.ok(source !== null, `${WORKFLOW_REL} must exist`);
  let parsed = null;
  let problem = '';
  try {
    parsed = parseYaml(source);
  } catch (err) {
    problem = err instanceof Error ? err.message : String(err);
  }
  assert.ok(parsed && typeof parsed === 'object', `${WORKFLOW_REL} must parse as a YAML mapping${problem ? `: ${problem}` : ''}`);
  assert.ok(parsed.jobs && typeof parsed.jobs === 'object', `${WORKFLOW_REL} must define jobs`);
  return { source, wf: parsed };
}

function job(wf, id) {
  const found = wf.jobs[id];
  assert.ok(found && typeof found === 'object', `job '${id}' must exist`);
  assert.ok(Array.isArray(found.steps) && found.steps.length > 0, `job '${id}' must have steps`);
  return found;
}

const asList = (value) => (value == null ? [] : Array.isArray(value) ? value : [value]);
const runOf = (step) => (typeof step.run === 'string' ? step.run : '');
const allSteps = (wf) => Object.entries(wf.jobs).flatMap(([id, j]) => asList(j.steps).map((step, index) => ({ id, index, step })));

/** Every string in a value, with the path that leads to it. */
function strings(value, trail = []) {
  if (typeof value === 'string') return [{ trail, value }];
  if (Array.isArray(value)) return value.flatMap((v, i) => strings(v, [...trail, i]));
  if (value && typeof value === 'object') return Object.entries(value).flatMap(([k, v]) => strings(v, [...trail, k]));
  return [];
}

/** Shell lines of a run script: comments dropped, backslash continuations joined. */
function shellLines(run) {
  const out = [];
  let pending = '';
  for (const raw of run.split(/\r?\n/)) {
    const line = raw.trim();
    if (!pending && line.startsWith('#')) continue;
    if (line.endsWith('\\')) {
      pending += `${line.slice(0, -1).trim()} `;
      continue;
    }
    out.push(`${pending}${line}`.trim());
    pending = '';
  }
  if (pending) out.push(pending.trim());
  return out.filter(Boolean);
}

/**
 * Every place a run script names the ssh program, as the text from `ssh` to
 * the end of its (joined) line. Any occurrence of the word counts, including
 * one inside a message, so nothing can hide an invocation from the checks
 * below; the workflow simply does not use the bare word anywhere else.
 */
function sshInvocations(run) {
  return shellLines(run).flatMap((line) => {
    const hits = [];
    const re = /(?<![\w./-])ssh(?![\w.-])/g;
    let m;
    while ((m = re.exec(line))) hits.push(line.slice(m.index));
    return hits;
  });
}

/** The single word sent to the server, or null when the invocation is not `... <destination> <word>`. */
function sshWord(invocation) {
  const at = invocation.indexOf(DESTINATION);
  if (at < 0) return null;
  const tail = invocation.slice(at + DESTINATION.length);
  const m = /^ ([a-z]+)\)?"?$/.exec(tail);
  return m ? m[1] : null;
}

const stepIndex = (steps, predicate, what) => {
  const hits = steps.map((s, i) => (predicate(s) ? i : -1)).filter((i) => i >= 0);
  assert.equal(hits.length, 1, `the deploy job must have exactly one step that ${what} (found ${hits.length})`);
  return hits[0];
};

// ---------------------------------------------------------------------------

describe('V1-FU-DEPLOY-ON-APPROVAL: deploy-production.yml contract', () => {
  it('[DPA-01] the workflow exists and parses', () => {
    const { wf } = loadWorkflow();
    assert.equal(wf.name, 'Deploy production', 'the owner finds it in Actions under this name');
  });

  it('[DPA-02] the only trigger is workflow_dispatch', () => {
    const { wf, source } = loadWorkflow();
    assert.ok(wf.on && typeof wf.on === 'object' && !Array.isArray(wf.on), '`on:` must be a mapping');
    assert.deepEqual(Object.keys(wf.on), ['workflow_dispatch'], 'workflow_dispatch must be the only trigger');
    for (const banned of ['push', 'schedule', 'pull_request', 'pull_request_target', 'workflow_run', 'workflow_call', 'merge_group', 'repository_dispatch', 'release', 'deployment']) {
      assert.doesNotMatch(source, new RegExp(`^\\s*${banned}:`, 'm'), `no '${banned}:' key anywhere in the workflow`);
    }
    assert.doesNotMatch(source, /^\s*-?\s*cron:/m, 'no cron');
  });

  it('[DPA-03] it refuses any ref but refs/heads/main', () => {
    const { wf } = loadWorkflow();
    const preflight = job(wf, 'preflight');
    const first = preflight.steps[0];
    assert.equal(first.if, `github.ref != '${MAIN_REF}'`, 'the first preflight step must run exactly when the ref is not main');
    assert.match(runOf(first), /^\s*exit 1\s*$/m, 'and that step must fail the run');
    assert.equal(preflight.if, undefined, 'preflight must not be skippable: a skipped job reads as nothing wrong');
    const deploy = job(wf, 'deploy');
    assert.equal(deploy.if, `github.ref == '${MAIN_REF}'`, 'the deploy job must also be conditioned on main');
  });

  it('[DPA-04] one deploy at a time, never cancelled in progress', () => {
    const { wf } = loadWorkflow();
    assert.deepEqual(wf.concurrency, { group: 'deploy-production', 'cancel-in-progress': false });
    for (const [id, j] of Object.entries(wf.jobs)) {
      assert.equal(j.concurrency, undefined, `job '${id}' must not override the workflow concurrency`);
    }
  });

  it('[DPA-05] token permissions are read-only and minimal', () => {
    const { wf, source } = loadWorkflow();
    assert.ok(wf.permissions && typeof wf.permissions === 'object', 'top-level permissions must be a mapping (never read-all/write-all)');
    assert.equal(wf.permissions.contents, 'read', 'contents: read');
    for (const [scope, level] of Object.entries(wf.permissions)) {
      assert.ok(['contents', 'checks', 'actions'].includes(scope), `unexpected permission scope '${scope}'`);
      assert.equal(level, 'read', `permission '${scope}' must be read`);
    }
    for (const [id, j] of Object.entries(wf.jobs)) {
      assert.equal(j.permissions, undefined, `job '${id}' must not widen permissions`);
    }
    assert.doesNotMatch(source, /:\s*write\b/, 'no write permission anywhere');
    assert.doesNotMatch(source, /write-all/, 'no write-all');
  });

  it('[DPA-06] exactly three jobs: preflight -> deploy -> verify', () => {
    const { wf } = loadWorkflow();
    assert.deepEqual(Object.keys(wf.jobs), ['preflight', 'deploy', 'verify']);
    assert.deepEqual(asList(wf.jobs.preflight.needs), [], 'preflight needs nothing');
    assert.deepEqual(asList(wf.jobs.deploy.needs), ['preflight'], 'deploy needs preflight');
    assert.ok(asList(wf.jobs.verify.needs).includes('deploy'), 'verify needs deploy');
    for (const [id, j] of Object.entries(wf.jobs)) {
      assert.equal(j['continue-on-error'], undefined, `job '${id}' must not continue on error`);
      for (const step of asList(j.steps)) {
        assert.equal(step['continue-on-error'], undefined, `no step in '${id}' may continue on error`);
      }
    }
    for (const id of ['preflight', 'verify']) {
      assert.equal(wf.jobs[id].if, undefined, `job '${id}' must not carry an if: (always() would run it past a failed gate)`);
    }
  });

  it('[DPA-07] environment Production is on the deploy job only', () => {
    const { wf } = loadWorkflow();
    assert.equal(job(wf, 'deploy').environment, 'Production', 'the deploy job waits for the Production reviewer');
    for (const id of ['preflight', 'verify']) {
      assert.equal(job(wf, id).environment, undefined, `job '${id}' must not use an environment`);
    }
  });

  it('[DPA-08] preflight holds no secret and requires the gating check on the exact head of main', () => {
    const { wf } = loadWorkflow();
    const preflight = job(wf, 'preflight');
    for (const { trail, value } of strings(preflight)) {
      assert.doesNotMatch(value, /\bsecrets\b/, `preflight must not reference secrets (${trail.join('.')})`);
    }
    const runs = preflight.steps.map(runOf).join('\n');
    assert.match(runs, /gh api [^\n]*repos\/\$\{?REPO\}?\/git\/ref\/heads\/main/, 'must resolve the head of main from the API');
    assert.match(runs, /repos\/\$\{?REPO\}?\/commits\/\$\{?SHA\}?\/check-runs/, 'must read the check runs of that exact commit');
    assert.match(runs, /--paginate/, 'must read every page of check runs');

    // The gate is named exactly as ci-cd.yml names its verdict job.
    const ci = parseYaml(fs.readFileSync(path.join(ROOT, CI_REL), 'utf8'));
    const gateName = ci.jobs['ci-verdict'].name;
    assert.equal(gateName, 'CI verdict (gating jobs)', 'control: ci-cd.yml still names the verdict job this way');
    const envValues = preflight.steps.flatMap((s) => Object.values(s.env ?? {}));
    assert.ok(envValues.includes(gateName), `a preflight step must carry the gate name '${gateName}' in env`);
    assert.match(runs, /"\$run_conclusion" != "success"/, 'any conclusion but success must refuse');
    assert.match(runs, /"\$run_status" != "completed"/, 'a run that has not completed must refuse');
    assert.match(runs, /\[ -z "\$newest" \]/, 'no check run at all must refuse');

    // The SHA is an output and comes from the step that resolved it.
    assert.ok(preflight.outputs && typeof preflight.outputs.sha === 'string', 'preflight must output sha');
    const m = /^\$\{\{ steps\.([a-z_-]+)\.outputs\.sha \}\}$/.exec(preflight.outputs.sha);
    assert.ok(m, 'outputs.sha must be a step output');
    const source = preflight.steps.find((s) => s.id === m[1]);
    assert.ok(source, `step '${m[1]}' must exist`);
    assert.match(runOf(source), /echo "sha=\$\{?sha\}?" >> "\$GITHUB_OUTPUT"/, 'that step must write sha to GITHUB_OUTPUT');
  });

  it('[DPA-09] secrets live only in deploy-job step env, and only the four deploy secrets', () => {
    const { wf, source } = loadWorkflow();
    const seen = new Set();
    for (const [id, j] of Object.entries(wf.jobs)) {
      for (const { trail, value } of strings(j)) {
        if (!/\bsecrets\b/.test(value)) continue;
        assert.equal(id, 'deploy', `only the deploy job may reference secrets (found in ${id}.${trail.join('.')})`);
        assert.ok(
          trail.length === 4 && trail[0] === 'steps' && trail[2] === 'env',
          `a secret may appear only as a step env value (found at deploy.${trail.join('.')})`,
        );
        const m = /^\$\{\{ secrets\.([A-Z_]+) \}\}$/.exec(value);
        assert.ok(m, `a secret must be passed whole, not composed into a string (deploy.${trail.join('.')})`);
        assert.equal(trail[3], m[1], `env name must equal the secret name (${trail[3]} vs ${m[1]})`);
        seen.add(m[1]);
      }
    }
    assert.deepEqual([...seen].sort(), DEPLOY_SECRETS, 'exactly the four deploy secrets are used');
    for (const { trail, value } of strings({ ...wf, jobs: undefined })) {
      assert.doesNotMatch(value, /\bsecrets\b/, `no secret outside the jobs (${trail.join('.')})`);
    }
    assert.doesNotMatch(source, /secrets:\s*inherit/, 'no secrets: inherit');
    // The key itself reaches one step only: the one that writes it to disk.
    const deploy = job(wf, 'deploy');
    const withKey = deploy.steps.filter((s) => s.env && 'DEPLOY_SSH_KEY' in s.env);
    assert.equal(withKey.length, 1, 'DEPLOY_SSH_KEY is passed to exactly one step');
  });

  it('[DPA-10] no expression inside any run script, and no shell tracing', () => {
    const { wf } = loadWorkflow();
    const steps = allSteps(wf);
    assert.ok(steps.some(({ step }) => runOf(step)), 'control: there are run steps to check');
    for (const { id, index, step } of steps) {
      const run = runOf(step);
      assert.doesNotMatch(run, /\$\{\{/, `${id}.steps[${index}].run must not interpolate \${{ }}; pass values through env:`);
      assert.doesNotMatch(run, /\bset\s+-[a-wyz]*x|\bset\s+-o\s+xtrace|\bbash\s+-[a-wyz]*x\b/, `${id}.steps[${index}].run must not trace commands`);
      assert.equal(step.shell, undefined, `${id}.steps[${index}] must use the default shell`);
    }
  });

  it('[DPA-11] every ssh invocation verifies the host key and offers only the deploy key', () => {
    const { wf, source } = loadWorkflow();
    const deploy = job(wf, 'deploy');
    const invocations = deploy.steps.flatMap((s) => sshInvocations(runOf(s)));
    assert.equal(invocations.length, 2, 'the deploy job invokes ssh exactly twice');
    for (const inv of invocations) {
      for (const option of REQUIRED_SSH_OPTIONS) {
        assert.match(inv, option, `ssh must carry ${option} in: ${inv}`);
      }
    }
    assert.doesNotMatch(source, /StrictHostKeyChecking=(?!yes(?:\s|$))/m, 'StrictHostKeyChecking is only ever yes');
    assert.doesNotMatch(source, /ssh-keyscan/, 'the host key comes from DEPLOY_KNOWN_HOSTS, never from a scan at run time');
    assert.doesNotMatch(source, /(?<![\w-])(scp|sftp|rsync|ssh-agent|ssh-add)(?![\w-])/, 'no file copy and no agent');
    assert.doesNotMatch(source, /ForwardAgent|ProxyCommand|ProxyJump|(?<![\w-])-A(?![\w-])/, 'no forwarding or proxying');
    for (const id of ['preflight', 'verify']) {
      assert.deepEqual(job(wf, id).steps.flatMap((s) => sshInvocations(runOf(s))), [], `job '${id}' must not use ssh`);
    }
  });

  it('[DPA-12] the only words sent over ssh are ping and deploy', () => {
    const { wf } = loadWorkflow();
    const deploy = job(wf, 'deploy');
    const invocations = deploy.steps.flatMap((s) => sshInvocations(runOf(s)));
    const words = invocations.map((inv) => {
      const word = sshWord(inv);
      assert.ok(word, `an ssh invocation must end with ${DESTINATION} and one bare word, got: ${inv}`);
      return word;
    });
    assert.deepEqual([...words].sort(), SSH_WORDS, 'exactly one ping and one deploy');
    // Negative controls: the reader refuses a shell command or a chosen ref.
    assert.equal(sshWord(`ssh -o BatchMode=yes ${DESTINATION} deploy`), 'deploy');
    assert.equal(sshWord(`ssh -o BatchMode=yes ${DESTINATION} deploy some-branch`), null);
    assert.equal(sshWord(`ssh -o BatchMode=yes ${DESTINATION} "cd /srv && ./run"`), null);
    assert.equal(sshWord(`ssh -o BatchMode=yes ${DESTINATION} deploy; id`), null);
    assert.equal(sshWord('ssh -o BatchMode=yes "$OTHER" deploy'), null);
    assert.deepEqual(sshInvocations('answer="$(ssh -i k \\\n  -o BatchMode=yes \\\n  host ping)"\n# ssh in a comment'), ['ssh -i k -o BatchMode=yes host ping)"']);
  });

  it('[DPA-13] order: mask and install the key, ping, re-check main, then deploy', () => {
    const { wf } = loadWorkflow();
    const { steps } = job(wf, 'deploy');
    const wordOf = (s) => sshInvocations(runOf(s)).map(sshWord);
    const install = stepIndex(steps, (s) => Boolean(s.env && 'DEPLOY_SSH_KEY' in s.env), 'installs the key');
    const ping = stepIndex(steps, (s) => wordOf(s).includes('ping'), 'sends ping');
    const recheck = stepIndex(steps, (s) => /git\/ref\/heads\/main/.test(runOf(s)), 're-reads the head of main');
    const deploy = stepIndex(steps, (s) => wordOf(s).includes('deploy'), 'sends deploy');
    assert.ok(install < ping && ping < recheck && recheck < deploy, `order must be install < ping < re-check < deploy (got ${install}, ${ping}, ${recheck}, ${deploy})`);

    // Masking the host happens before anything can print it.
    assert.match(runOf(steps[install]), /echo "::add-mask::\$\{?DEPLOY_HOST\}?"/, 'the install step must mask the host');
    assert.equal(install, 0, 'the masking step is the first step of the deploy job');

    // ping: the answer is captured and must be exactly deploy-key-ok.
    const pingRun = runOf(steps[ping]);
    assert.match(pingRun, /answer="\$\(ssh /, 'the ping answer must be captured');
    assert.match(pingRun, /\[ "\$answer" != "deploy-key-ok" \]/, 'the answer must be compared with deploy-key-ok');
    assert.match(pingRun, /^\s*exit 1\s*$/m, 'a wrong answer must fail');

    // re-check: the approved SHA comes from preflight, and a moved main fails.
    const re = steps[recheck];
    assert.equal(re.env?.APPROVED_SHA, '${{ needs.preflight.outputs.sha }}', 'the approved SHA is the preflight output');
    assert.match(runOf(re), /\[ "\$now" != "\$APPROVED_SHA" \]/, 'main now must equal the approved SHA');
    assert.match(runOf(re), /\[ -z "\$APPROVED_SHA" \]/, 'an empty approved SHA must fail');
    assert.match(runOf(re), /^\s*exit 1\s*$/m, 'a moved main must fail');

    // Every step from ping to deploy fails the job on error and none is conditional.
    for (let i = install; i <= deploy; i += 1) {
      assert.equal(steps[i].if, undefined, `deploy.steps[${i}] must not be conditional`);
      assert.match(runOf(steps[i]), /^set -euo pipefail$/m, `deploy.steps[${i}] must set -euo pipefail`);
    }
  });

  it('[DPA-14] the key file is private, under $RUNNER_TEMP, and always removed', () => {
    const { wf } = loadWorkflow();
    const { steps } = job(wf, 'deploy');
    const install = runOf(steps.find((s) => s.env && 'DEPLOY_SSH_KEY' in s.env) ?? {});
    assert.match(install, /^\s*umask 077\s*$/m, 'files are created private');
    const key = /printf '%s\\n' "\$DEPLOY_SSH_KEY" > "(\$RUNNER_TEMP\/[^"\s]+)"/.exec(install);
    assert.ok(key, 'the key is written from env to a file under $RUNNER_TEMP');
    assert.match(install, /printf '%s\\n' "\$DEPLOY_KNOWN_HOSTS" > "\$RUNNER_TEMP\/[^"\s]+"/, 'known_hosts is written from DEPLOY_KNOWN_HOSTS');
    assert.ok(new RegExp(`chmod 600 [^\\n]*"${key[1].replace(/[$/.]/g, '\\$&')}"`).test(install), 'the key file is chmod 600');
    assert.doesNotMatch(install, /\b(cat|echo)\b[^\n]*\$\{?DEPLOY_SSH_KEY/, 'the key is never echoed');

    const last = steps[steps.length - 1];
    assert.equal(last.if, 'always()', 'the last deploy step runs always()');
    const dir = path.posix.dirname(key[1]);
    assert.ok(runOf(last).includes(`rm -rf "${dir}"`) || runOf(last).includes(`rm -f "${key[1]}"`), `the last step removes the key (${key[1]})`);
    const always = steps.filter((s) => typeof s.if === 'string' && /always\(\)/.test(s.if));
    assert.equal(always.length, 1, 'only the cleanup step runs always()');
    assert.equal(last.env, undefined, 'the cleanup step needs no secret');
  });

  it('[DPA-15] the deploy tolerates a long build and keeps the connection alive', () => {
    const { wf } = loadWorkflow();
    const deploy = job(wf, 'deploy');
    const minutes = deploy['timeout-minutes'];
    assert.ok(Number.isInteger(minutes) && minutes >= 45 && minutes <= 90, `deploy timeout-minutes must be about 60 (got ${minutes})`);
    const inv = deploy.steps.flatMap((s) => sshInvocations(runOf(s))).find((i) => sshWord(i) === 'deploy');
    assert.ok(inv, 'the deploy invocation exists');
    assert.match(inv, /-o ServerAliveInterval=\d+(?=\s)/, 'ServerAliveInterval is set on the deploy invocation');
    assert.doesNotMatch(inv, /(?<![\w-])timeout\s+\d/, 'no client-side timeout that would cut a build short; the job timeout governs');
    for (const id of ['preflight', 'verify']) {
      assert.ok(Number.isInteger(job(wf, id)['timeout-minutes']), `job '${id}' must set timeout-minutes`);
    }
  });

  it('[DPA-16] the deploy job runs no action; other actions are pinned the way the repository pins them', () => {
    const { wf } = loadWorkflow();
    for (const step of job(wf, 'deploy').steps) {
      assert.equal(step.uses, undefined, 'no action shares a job with the deploy key');
    }
    const ciSource = fs.readFileSync(path.join(ROOT, CI_REL), 'utf8');
    const used = allSteps(wf).filter(({ step }) => step.uses !== undefined);
    for (const { id, index, step } of used) {
      assert.match(step.uses, /^[\w.-]+\/[\w./-]+@(v\d+(\.\d+){0,2}|[0-9a-f]{40})$/, `${id}.steps[${index}] must pin its action to a version`);
      assert.ok(new RegExp(`uses: ${step.uses.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}(\\s|$)`, 'm').test(ciSource), `${step.uses} must be a pin ci-cd.yml already uses`);
      if (/^actions\/checkout@/.test(step.uses)) {
        assert.equal(step.with?.['persist-credentials'], false, 'checkout must not persist credentials');
      }
    }
  });

  it('[DPA-17] verify fails unless production reports the approved commit, with zero drift', () => {
    const { wf } = loadWorkflow();
    const verify = job(wf, 'verify');
    assert.ok(fs.existsSync(path.join(ROOT, DRIFT_SCRIPT_REL)), `control: ${DRIFT_SCRIPT_REL} exists`);

    // 1. healthz commit against the approved SHA, with a bounded retry.
    const health = verify.steps.find((s) => /\/api\/healthz/.test(runOf(s)));
    assert.ok(health, 'a verify step must read /api/healthz');
    assert.equal(health.env?.API_BASE, '${{ vars.PROD_BASE_URL }}', 'the production base URL is vars.PROD_BASE_URL');
    assert.equal(health.env?.DEPLOYED_SHA, '${{ needs.preflight.outputs.sha }}', 'the expected commit is the preflight output');
    assert.ok(asList(verify.needs).includes('preflight'), 'verify must need preflight to read its output');
    const run = runOf(health);
    assert.match(run, /^set -euo pipefail$/m);
    assert.match(run, /case "\$DEPLOYED_SHA" in\s+"\$running"\*\)/, 'the reported commit must be a prefix of the approved SHA');
    assert.match(run, /\^\[0-9a-f\]\{7,40\}\$/, 'the reported commit must be at least 7 hex characters (an empty value matches every SHA)');
    assert.match(run, /\[ -z "\$\{?API_BASE\}?" \]/, 'an unset base URL must fail, not skip');
    assert.match(run, /for attempt in [\d ]+; do/, 'bounded retry');
    assert.match(run, /sleep \d+/, 'retry waits between attempts');
    const tail = shellLines(run).slice(-1)[0];
    assert.equal(tail, 'exit 1', 'running out of attempts must fail');

    // 2. the existing drift check, against the deployed commit, zero tolerance.
    const drift = verify.steps.find((s) => runOf(s).includes(DRIFT_SCRIPT_REL));
    assert.ok(drift, `a verify step must run ${DRIFT_SCRIPT_REL}`);
    assert.equal(drift.env?.API_BASE, '${{ vars.PROD_BASE_URL }}');
    assert.equal(drift.env?.REPO, '${{ github.repository }}');
    assert.equal(drift.env?.GH_TOKEN, '${{ github.token }}');
    assert.equal(drift.env?.MAIN_REF, '${{ needs.preflight.outputs.sha }}', 'drift is measured against the deployed commit');
    assert.equal(String(drift.env?.DRIFT_DAYS), '0');
    assert.equal(String(drift.env?.DRIFT_COMMITS), '0');
    assert.match(runOf(drift), /^set -euo pipefail$/m);
    assert.deepEqual(shellLines(runOf(drift)).slice(-1), [`bash ${DRIFT_SCRIPT_REL}`], 'the script exit code is the step result: drift (1) and inconclusive (3) both fail');
    assert.doesNotMatch(runOf(drift), /\|\||exit 0/, 'no exit code is mapped to success');
    assert.ok(verify.steps.indexOf(health) < verify.steps.indexOf(drift), 'the direct commit check runs first');
  });

  it('[DPA-18] no address literal in the workflow (public repository)', () => {
    const { source } = loadWorkflow();
    assert.doesNotMatch(source, /\b\d{1,3}(?:\.\d{1,3}){3}\b/, 'no IPv4 literal');
    assert.doesNotMatch(source, /https?:\/\//, 'no URL literal: the production base comes from vars.PROD_BASE_URL');
    assert.doesNotMatch(source, /[\w.-]+@[\w-]+\.[a-z]{2,}/i, 'no user@host literal');
    assert.doesNotMatch(source, /BEGIN [A-Z ]*PRIVATE KEY/, 'no key material');
  });

  it('[DPA-19] the runbook documents the approval deploy', () => {
    const runbook = fs.readFileSync(path.join(ROOT, RUNBOOK_REL), 'utf8');
    const at = runbook.search(/^## Deploy by approval\b/m);
    assert.ok(at >= 0, `${RUNBOOK_REL} must have a "## Deploy by approval" section`);
    const next = runbook.slice(at + 3).search(/^## /m);
    const section = next < 0 ? runbook.slice(at) : runbook.slice(at, at + 3 + next);
    assert.match(section, /deploy-production\.yml/, 'names the workflow file');
    assert.match(section, /Run workflow/, 'says how to start it');
    assert.match(section, /Approve/, 'says how to approve it');
    assert.match(section, /`ping`/, 'says what the forced command allows (ping)');
    assert.match(section, /`deploy`/, 'says what the forced command allows (deploy)');
    assert.match(section, /scripts\/deploy\.sh/, 'says the manual path stays valid');
    assert.doesNotMatch(section, /\b\d{1,3}(?:\.\d{1,3}){3}\b/, 'no IPv4 literal in the section');
  });
});
