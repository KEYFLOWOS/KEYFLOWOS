/**
 * Deploy-on-approval workflow contract (V1-FU-DEPLOY-ON-APPROVAL).
 *
 * .github/workflows/deploy-production.yml lets the owner deploy main to
 * production with one approval click. It is the only workflow that holds the
 * production deploy key, so its shape is a security boundary and this spec
 * pins it:
 *
 *   DPA-01  it exists and parses.
 *   DPA-02  the only trigger is workflow_dispatch, with no inputs (no push,
 *           schedule, pull_request, workflow_run or anything else that deploys
 *           without a person asking).
 *   DPA-03  it refuses any ref but refs/heads/main (the refusal is run).
 *   DPA-04  one deploy at a time, never cancelled half way.
 *   DPA-05  read-only token permissions.
 *   DPA-06  exactly three jobs: preflight -> deploy -> verify, each on a
 *           GitHub-hosted ubuntu-latest runner; `if:` appears only where the
 *           allow-list says.
 *   DPA-07  environment Production (the owner's approval) is on the deploy job
 *           and on no other.
 *   DPA-08  preflight holds no secret; its env maps are exact; the verdict is
 *           read from the ci-cd.yml workflow run for main's exact head.
 *   DPA-09  secrets live in the deploy job only, only in step `env:`, and only
 *           the four deploy secrets; no script uses them except to install
 *           the key, mask the host and name the ssh destination.
 *   DPA-10  no `${{ }}` inside any `run:` script and no shell tracing.
 *   DPA-11  the deploy job's scripts use a short allow-list of commands, and
 *           its two ssh invocations are exactly the pinned argument lists.
 *   DPA-12  the only requests sent over ssh are `ping` and
 *           `deploy "$APPROVED_SHA"`; the deploy step ends with ssh's exit
 *           code and records whether the server answered (any code but 255).
 *   DPA-13  order: key install and mask, ping (must answer deploy-key-ok),
 *           re-check that main is still the approved commit, then deploy.
 *   DPA-14  the key file is 0600 under $RUNNER_TEMP, CR-free, always removed.
 *   DPA-15  the deploy job tolerates a long build and keeps the link alive.
 *   DPA-16  the deploy job runs no action; other actions are pinned as the
 *           repository's other workflows pin them.
 *   DPA-17  verify runs whenever the deploy request was sent, fails unless
 *           production reports the approved commit, and runs the existing
 *           drift check with zero tolerance. When the server did not answer
 *           the deploy request (outcome unknown) it waits for the detached
 *           deploy: 90 polls 30 s apart instead of 10 polls 15 s apart. When
 *           the server answered, also with a failure, the short poll applies.
 *   DPA-18  public repository: no address literal in the workflow.
 *   DPA-19  the runbook says how the owner runs it, what must be configured,
 *           and carries no address literal.
 *
 *   DPA-X*  the scripts are RUN against stand-ins for gh, curl, sleep and
 *           ssh: the CI gate (success, failure, in progress, none, a forged
 *           same-name check run, newest run decides), the re-check (a moved
 *           main fails), the verify (match passes; mismatch, unknown and
 *           empty fail), the ping (a failing ssh still reaches the message)
 *           and the deploy request.
 *   DPA-M   mutation table: each listed weakening of the workflow must fail
 *           at least one case above. The unmodified workflow fails none.
 *
 * Each DPA case is a function of the workflow source, so the mutation table
 * can run every case against a weakened copy.
 *
 * The workflow is parsed with the repository's dependency-free YAML subset
 * codec (scripts/agent-control/lib/yaml.mjs), so this runs before
 * `pnpm install` like the other scripts/ci specs. The executed cases need
 * bash and jq, which the workflow's own runner has. A missing or unparsable
 * workflow is an assertion failure in every case, never a crash.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { parseYaml } from '../agent-control/lib/yaml.mjs';
import { findings, runPipelineWatchCli } from './pipeline-watch.mjs';
import {
  loadSettingsExpected,
  validateExpectedContextsAgainstWorkflows,
} from './settings-expected.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const WORKFLOW_REL = '.github/workflows/deploy-production.yml';
const CI_REL = '.github/workflows/ci-cd.yml';
const RUNBOOK_REL = 'docs/DEPLOY_RUNBOOK.md';
const DRIFT_SCRIPT_REL = 'scripts/deploy-drift-check.sh';
const WRAPPER_REL = 'scripts/deploy-by-key.sh';
const GATE_SCRIPT_REL = 'scripts/ci/ci-verdict-for-commit.sh';

const MAIN_REF = 'refs/heads/main';
const GATE_NAME = 'CI verdict (gating jobs)';
const DEPLOY_SECRETS = ['DEPLOY_HOST', 'DEPLOY_KNOWN_HOSTS', 'DEPLOY_SSH_KEY', 'DEPLOY_USER'];
const SECRET_NAME = /DEPLOY_(?:SSH_KEY|HOST|USER|KNOWN_HOSTS)/g;
const SECRET_NAME_ANYWHERE = new RegExp(SECRET_NAME.source);

const KEY_FILE = '"$RUNNER_TEMP/deploy-key/id_deploy"';
const KNOWN_HOSTS_FILE = '"$RUNNER_TEMP/deploy-key/known_hosts"';
const KEY_DIR = '"$RUNNER_TEMP/deploy-key"';
const DESTINATION = '"$DEPLOY_USER@$DEPLOY_HOST"';

/** Every ssh invocation starts with exactly these words. */
const SSH_COMMON = [
  'ssh', '-F', '/dev/null', '-T',
  '-i', KEY_FILE,
  '-o', 'StrictHostKeyChecking=yes',
  '-o', `UserKnownHostsFile=${KNOWN_HOSTS_FILE}`,
  '-o', 'GlobalKnownHostsFile=/dev/null',
  '-o', 'IdentitiesOnly=yes',
  '-o', 'BatchMode=yes',
  '-o', 'ForwardAgent=no',
  '-o', 'ClearAllForwardings=yes',
  '-o', 'ConnectTimeout=20',
  '-o', 'LogLevel=ERROR',
];
const SSH_PING = [...SSH_COMMON, '--', DESTINATION, 'ping'];
const SSH_DEPLOY = [...SSH_COMMON, '-o', 'ServerAliveInterval=30', '-o', 'ServerAliveCountMax=6', '--', DESTINATION, 'deploy', '"$APPROVED_SHA"'];

/** The only commands a script in the job that holds the key may run. */
const DEPLOY_JOB_COMMANDS = new Set(['set', 'echo', 'printf', 'tr', 'umask', 'mkdir', 'chmod', 'rm', 'grep', 'jq', 'gh', 'ssh', 'true', 'exit', '[']);
/** The only places a script in that job may write to. */
const DEPLOY_JOB_REDIRECTS = new Set([KEY_FILE, KNOWN_HOSTS_FILE, '"$GITHUB_OUTPUT"']);

const EXPR = {
  token: '${{ github.token }}',
  repo: '${{ github.repository }}',
  ref: '${{ github.ref }}',
  headSha: '${{ steps.head.outputs.sha }}',
  approvedSha: '${{ needs.preflight.outputs.sha }}',
  secret: (name) => `\${{ secrets.${name} }}`,
};

const DEPLOY_JOB_IF = `github.ref == '${MAIN_REF}'`;
const VERIFY_JOB_IF = "always() && needs.deploy.outputs.attempted == 'true'";

const SHA = '0123456789abcdef0123456789abcdef01234567';
const OTHER_SHA = 'fedcba9876543210fedcba9876543210fedcba98';

// ---------------------------------------------------------------------------
// Reading

function readSource() {
  const file = path.join(ROOT, WORKFLOW_REL);
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
}

function readGateSource() {
  const file = path.join(ROOT, GATE_SCRIPT_REL);
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
}

/** A parsed workflow, or an assertion failure naming why there is none. */
function parseSource(source, gateSource = readGateSource()) {
  assert.ok(source !== null, `${WORKFLOW_REL} must exist`);
  assert.ok(gateSource !== null, `${GATE_SCRIPT_REL} must exist`);
  let parsed = null;
  let problem = '';
  try {
    parsed = parseYaml(source);
  } catch (err) {
    problem = err instanceof Error ? err.message : String(err);
  }
  assert.ok(parsed && typeof parsed === 'object', `${WORKFLOW_REL} must parse as a YAML mapping${problem ? `: ${problem}` : ''}`);
  assert.ok(parsed.jobs && typeof parsed.jobs === 'object', `${WORKFLOW_REL} must define jobs`);
  return { source, wf: parsed, gateSource };
}

const loadWorkflow = () => parseSource(readSource(), readGateSource());

function job(wf, id) {
  const found = wf.jobs[id];
  assert.ok(found && typeof found === 'object', `job '${id}' must exist`);
  assert.ok(Array.isArray(found.steps) && found.steps.length > 0, `job '${id}' must have steps`);
  return found;
}

/** The one step of a job with this name (names are how this spec finds steps). */
function step(wf, jobId, name) {
  const hits = job(wf, jobId).steps.filter((s) => s.name === name);
  assert.equal(hits.length, 1, `job '${jobId}' must have exactly one step named '${name}'`);
  return hits[0];
}

const STEP = {
  refuseRef: 'Refuse any ref but main',
  head: 'Resolve the head of main',
  gate: 'Require a green CI verdict on that commit',
  prodEnv: 'Verify Production environment protections',
  install: 'Install the deploy key and host key',
  ping: 'Check the deploy key (ping)',
  recheck: 'Confirm main has not moved since preflight',
  send: 'Deploy the approved commit',
  cleanup: 'Remove the deploy key',
  health: 'Production reports the deployed commit',
  drift: 'Zero drift against the deployed commit',
};

const asList = (value) => (value == null ? [] : Array.isArray(value) ? value : [value]);
const runOf = (s) => (typeof s.run === 'string' ? s.run : '');
const allSteps = (wf) => Object.entries(wf.jobs).flatMap(([id, j]) => asList(j.steps).map((s, index) => ({ id, index, step: s })));
const nonComment = (source) => source.split(/\r?\n/).filter((l) => !/^\s*#/.test(l)).join('\n');

/** Every string in a value, with the path that leads to it. */
function strings(value, trail = []) {
  if (typeof value === 'string') return [{ trail, value }];
  if (Array.isArray(value)) return value.flatMap((v, i) => strings(v, [...trail, i]));
  if (value && typeof value === 'object') return Object.entries(value).flatMap(([k, v]) => strings(v, [...trail, k]));
  return [];
}

// ---------------------------------------------------------------------------
// A small shell reader for the deploy job's scripts
//
// It returns every simple command of a script, including those inside
// `$( ... )`, as its raw words (quotes kept) and its redirections. It reads
// only the plain shell the deploy job is written in and refuses the rest
// (backticks, here-documents): a script it cannot read fails the contract.
// Leading reserved words and assignments are dropped, so argv[0] is the
// command word. `for`, `case`, `eval`, `exec`, `command`, `env`, a variable
// or a function name used as a command are simply words that are not on the
// allow-list.

const RESERVED = new Set(['if', 'then', 'else', 'elif', 'fi', 'do', 'done', 'while', 'until', '!', '{', '}']);
const ASSIGNMENT = /^[A-Za-z_][A-Za-z0-9_]*=/;

function closingParen(text, open) {
  let depth = 0;
  for (let i = open; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '\\') i += 1;
    else if (ch === "'") {
      i = text.indexOf("'", i + 1);
      if (i < 0) break;
    } else if (ch === '"') {
      i += 1;
      while (i < text.length && text[i] !== '"') i += text[i] === '\\' ? 2 : 1;
    } else if (ch === '(') depth += 1;
    else if (ch === ')') {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  throw new Error('unreadable shell: unbalanced $(');
}

function lex(text, out) {
  let words = [];
  let redirects = [];
  let word = null;
  let pending = null;
  const add = (s) => {
    word = (word ?? '') + s;
  };
  const endWord = () => {
    if (word === null) return;
    if (pending) {
      redirects.push({ op: pending, target: word });
      pending = null;
    } else words.push(word);
    word = null;
  };
  const endCommand = () => {
    endWord();
    if (pending) throw new Error('unreadable shell: redirection without a target');
    let argv = words;
    while (argv.length && (RESERVED.has(argv[0]) || ASSIGNMENT.test(argv[0]))) argv = argv.slice(1);
    if (argv.length || redirects.length) out.push({ argv, redirects });
    words = [];
    redirects = [];
  };
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '`') throw new Error('unreadable shell: backticks');
    if (ch === '\\') {
      add(text.slice(i, i + 2));
      i += 1;
    } else if (ch === "'" || (ch === '$' && text[i + 1] === "'")) {
      const start = ch === '$' ? i + 1 : i;
      const end = text.indexOf("'", start + 1);
      if (end < 0) throw new Error('unreadable shell: unterminated single quote');
      add(text.slice(i, end + 1));
      i = end;
    } else if (ch === '"') {
      let j = i + 1;
      while (j < text.length && text[j] !== '"') {
        if (text[j] === '`') throw new Error('unreadable shell: backticks');
        if (text[j] === '\\') j += 2;
        else if (text[j] === '$' && text[j + 1] === '(') {
          const close = closingParen(text, j + 1);
          lex(text.slice(j + 2, close), out);
          j = close + 1;
        } else j += 1;
      }
      if (j >= text.length) throw new Error('unreadable shell: unterminated double quote');
      add(text.slice(i, j + 1));
      i = j;
    } else if (ch === '$' && text[i + 1] === '(') {
      const close = closingParen(text, i + 1);
      lex(text.slice(i + 2, close), out);
      add(text.slice(i, close + 1));
      i = close;
    } else if (ch === ' ' || ch === '\t') endWord();
    else if (ch === '#' && word === null) {
      const nl = text.indexOf('\n', i);
      i = nl < 0 ? text.length : nl - 1;
    } else if (ch === '\n' || ch === ';' || ch === '|' || ch === '&' || ch === '(' || ch === ')') endCommand();
    else if (ch === '>' || ch === '<') {
      if (word !== null && /^\d+$/.test(word)) word = null;
      endWord();
      let op = ch;
      if (text[i + 1] === ch) {
        op += ch;
        i += 1;
      }
      if (op === '<<') throw new Error('unreadable shell: here-document');
      if (text[i + 1] === '&') {
        op += '&';
        i += 1;
      }
      pending = op;
    } else add(ch);
  }
  endCommand();
}

/** Every simple command of a script: [{ argv, redirects }]. Throws on shell it cannot read. */
function shellCommands(script) {
  const out = [];
  lex(script.replace(/\\\r?\n[ \t]*/g, ' '), out);
  return out;
}

const unquoted = (w) => w.replace(/["']/g, '');
/** A word that names the ssh program, however it is spelled: ssh, /usr/bin/ssh, autossh. */
const namesSsh = (w) => /ssh$/.test(unquoted(w));

/** Commands of every script in the deploy job, tagged with the step they are in. */
function deployJobCommands(wf) {
  return job(wf, 'deploy').steps.flatMap((s, index) => {
    let commands;
    try {
      commands = shellCommands(runOf(s));
    } catch (err) {
      assert.fail(`deploy.steps[${index}] (${s.name}): ${err.message}`);
    }
    return commands.map((c) => ({ ...c, stepName: s.name, index }));
  });
}

// ---------------------------------------------------------------------------
// Running a step's script against stand-ins

const STUB_GH = `#!/usr/bin/env bash
# Stand-in for gh: \`gh api [--paginate] <path>\` answers from GH_STUB_ROUTES,
# a directory of <n>.needle / <n>.body pairs; the first needle the path
# contains wins, and a body of exactly "null" fails the call.
target=''
for a in "$@"; do
  case "$a" in api | -*) ;; *) [ -z "$target" ] && target="$a" ;; esac
done
printf '%s\\n' "$target" >> "$GH_STUB_LOG"
n=0
while [ -e "$GH_STUB_ROUTES/$n.needle" ]; do
  needle="$(cat "$GH_STUB_ROUTES/$n.needle")"
  case "$target" in
    *"$needle"*)
      if [ "$(cat "$GH_STUB_ROUTES/$n.body")" = "null" ]; then printf 'gh: HTTP 500\\n' >&2; exit 1; fi
      cat "$GH_STUB_ROUTES/$n.body"
      exit 0
      ;;
  esac
  n=$((n + 1))
done
printf 'gh stub: no route for %s\\n' "$target" >&2
exit 1
`;
const STUB_CURL = `#!/bin/sh
printf '%s\\n' "$*" >> "$STUB_DIR/curl.log"
[ "\${CURL_STUB_FAIL:-0}" = "1" ] && { printf 'curl: (7) Failed to connect\\n' >&2; exit 7; }
# After CURL_STUB_LATE_AFTER calls, answer CURL_STUB_LATE_BODY instead.
calls=0
[ -f "$STUB_DIR/curl.count" ] && read -r calls < "$STUB_DIR/curl.count"
calls=$((calls + 1))
printf '%s\\n' "$calls" > "$STUB_DIR/curl.count"
if [ -n "\${CURL_STUB_LATE_AFTER:-}" ] && [ "$calls" -gt "$CURL_STUB_LATE_AFTER" ]; then
  printf '%s' "\${CURL_STUB_LATE_BODY:-}"
else
  printf '%s' "\${CURL_STUB_BODY:-}"
fi
`;
const STUB_SLEEP = `#!/bin/sh
printf '%s\\n' "$*" >> "$STUB_DIR/sleep.log"
`;
const STUB_SSH = `#!/bin/sh
: > "$STUB_DIR/ssh.argv"
for a in "$@"; do printf '%s\\n' "$a" >> "$STUB_DIR/ssh.argv"; done
[ -n "\${SSH_STUB_OUT:-}" ] && printf '%s\\n' "$SSH_STUB_OUT"
exit "\${SSH_STUB_RC:-0}"
`;

/**
 * Runs one `run:` script as the runner does (`bash -e <file>`), with the
 * stand-ins first on PATH. Returns its exit code, its output and what it
 * wrote to GITHUB_OUTPUT and GITHUB_STEP_SUMMARY.
 */
function runScript(script, { env = {}, routes = [], gateSource = null, cwd = null } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'deploy-prod-wf-'));
  try {
    const bin = path.join(dir, 'bin');
    const temp = path.join(dir, 'runner-temp');
    fs.mkdirSync(bin);
    fs.mkdirSync(temp);
    if (gateSource !== null) {
      fs.mkdirSync(path.join(dir, 'scripts', 'ci'), { recursive: true });
      fs.writeFileSync(path.join(dir, GATE_SCRIPT_REL), gateSource, { mode: 0o755 });
    }
    for (const [name, body] of Object.entries({ gh: STUB_GH, curl: STUB_CURL, sleep: STUB_SLEEP, ssh: STUB_SSH })) {
      fs.writeFileSync(path.join(bin, name), body, { mode: 0o755 });
    }
    fs.mkdirSync(path.join(dir, 'routes'));
    routes.forEach(([needle, body], n) => {
      fs.writeFileSync(path.join(dir, 'routes', `${n}.needle`), needle);
      fs.writeFileSync(path.join(dir, 'routes', `${n}.body`), `${JSON.stringify(body)}\n`);
    });
    for (const f of ['output', 'summary', 'gh.log']) fs.writeFileSync(path.join(dir, f), '');
    fs.writeFileSync(path.join(dir, 'step.sh'), script);
    const res = spawnSync('bash', ['-e', path.join(dir, 'step.sh')], {
      cwd: cwd ?? dir,
      encoding: 'utf8',
      timeout: 30_000,
      env: {
        PATH: `${bin}:${process.env.PATH}`,
        HOME: dir,
        STUB_DIR: dir,
        RUNNER_TEMP: temp,
        GH_STUB_ROUTES: path.join(dir, 'routes'),
        GH_STUB_LOG: path.join(dir, 'gh.log'),
        GITHUB_OUTPUT: path.join(dir, 'output'),
        GITHUB_STEP_SUMMARY: path.join(dir, 'summary'),
        ...env,
      },
    });
    const read = (f) => (fs.existsSync(path.join(dir, f)) ? fs.readFileSync(path.join(dir, f), 'utf8') : '');
    const mode = (f) => (fs.existsSync(path.join(temp, f)) ? (fs.statSync(path.join(temp, f)).mode & 0o777).toString(8) : null);
    return {
      code: res.status,
      signal: res.signal,
      out: `${res.stdout ?? ''}${res.stderr ?? ''}`,
      output: read('output'),
      summary: read('summary'),
      ghLog: read('gh.log').split('\n').filter(Boolean),
      sshArgv: fs.existsSync(path.join(dir, 'ssh.argv')) ? read('ssh.argv').split('\n').slice(0, -1) : null,
      curlCalls: read('curl.log').split('\n').filter(Boolean).length,
      sleeps: read('sleep.log').split('\n').filter(Boolean),
      tempFile: (f) => (fs.existsSync(path.join(temp, f)) ? fs.readFileSync(path.join(temp, f), 'utf8') : null),
      tempMode: mode,
      temp,
    };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

const refused = (r, why) => {
  assert.equal(r.signal, null, `${why}: the script must end by itself\n${r.out}`);
  assert.ok(Number.isInteger(r.code) && r.code !== 0, `${why}: must exit non-zero (got ${r.code})\n${r.out}`);
};
const passed = (r, why) => assert.equal(r.code, 0, `${why}: must exit 0\n${r.out}`);

// --- CI gate fixtures -------------------------------------------------------

const RUNS_ROUTE = `actions/workflows/ci-cd.yml/runs?head_sha=${SHA}`;
const QUEUE_BRANCH = `gh-readonly-queue/main/pr-392-${OTHER_SHA}`;
const ciRun = (id, { event = 'push', status = 'completed', head_sha = SHA, file = 'ci-cd.yml', head_branch = event === 'merge_group' ? QUEUE_BRANCH : 'main' } = {}) => ({
  id,
  event,
  status,
  head_sha,
  head_branch,
  path: `.github/workflows/${file}`,
  conclusion: status === 'completed' ? 'success' : null,
});
const gateJob = (conclusion = 'success', status = 'completed', name = GATE_NAME) => ({ name, status, conclusion: status === 'completed' ? conclusion : null });
/** Only the latest attempt's jobs are served: a query without filter=latest finds nothing. */
const jobsRoute = (id, jobs) => [`actions/runs/${id}/jobs?filter=latest`, { total_count: jobs.length, jobs }];
const runsRoute = (runs) => [RUNS_ROUTE, { total_count: runs.length, workflow_runs: runs }];
/** What a forger can make: a check run with the gate's name and a success conclusion. */
const FORGED_CHECK_RUNS = ['check-runs', { total_count: 1, check_runs: [{ id: 99, name: GATE_NAME, status: 'completed', conclusion: 'success', app: { slug: 'github-actions' } }] }];

function runGate(wf, routes, env = {}, gateSource = readGateSource()) {
  const s = step(wf, 'preflight', STEP.gate);
  const literal = Object.fromEntries(Object.entries(s.env ?? {}).filter(([, v]) => typeof v === 'string' && !v.includes('${{')));
  return runScript(runOf(s), { routes, env: { ...literal, GH_TOKEN: 'stub', REPO: 'owner/repo', SHA, ...env }, gateSource });
}

const GATE_SCENARIOS = [
  ['a push run, completed, verdict success', true, [runsRoute([ciRun(7)]), jobsRoute(7, [gateJob()])]],
  ['a merge_group run, completed, verdict success', true, [runsRoute([ciRun(7, { event: 'merge_group' })]), jobsRoute(7, [gateJob()])]],
  ['the newest run decides, by number: 9 failed, 10 succeeded', true, [runsRoute([ciRun(10), ciRun(9)]), jobsRoute(10, [gateJob()]), jobsRoute(9, [gateJob('failure')])]],
  ['verdict failure', false, [runsRoute([ciRun(7)]), jobsRoute(7, [gateJob('failure')])]],
  ['verdict cancelled', false, [runsRoute([ciRun(7)]), jobsRoute(7, [gateJob('cancelled')])]],
  ['verdict skipped', false, [runsRoute([ciRun(7)]), jobsRoute(7, [gateJob('skipped')])]],
  ['run in progress', false, [runsRoute([ciRun(7, { status: 'in_progress' })]), jobsRoute(7, [gateJob()])]],
  ['run queued', false, [runsRoute([ciRun(7, { status: 'queued' })]), jobsRoute(7, [gateJob()])]],
  ['verdict job still in progress', false, [runsRoute([ciRun(7)]), jobsRoute(7, [gateJob('success', 'in_progress')])]],
  ['no run at all', false, [runsRoute([])]],
  ['the newest run decides: 9 succeeded, 10 failed', false, [runsRoute([ciRun(9), ciRun(10)]), jobsRoute(9, [gateJob()]), jobsRoute(10, [gateJob('failure')])]],
  ['the newest run decides: 9 succeeded, 10 in progress (after a merge-queue merge)', false, [runsRoute([ciRun(9, { event: 'merge_group' }), ciRun(10, { status: 'in_progress' })]), jobsRoute(9, [gateJob()])]],
  ['the run has no verdict job', false, [runsRoute([ciRun(7)]), jobsRoute(7, [gateJob('success', 'completed', 'Run Tests')])]],
  ['a forged same-name check run and no ci-cd.yml run', false, [runsRoute([]), FORGED_CHECK_RUNS]],
  ['a forged check run beside a pull_request run with a green verdict', false, [runsRoute([ciRun(7, { event: 'pull_request' })]), jobsRoute(7, [gateJob()]), FORGED_CHECK_RUNS]],
  ['a workflow_dispatch run with a green verdict', false, [runsRoute([ciRun(7, { event: 'workflow_dispatch' })]), jobsRoute(7, [gateJob()])]],
  ['a push of the same commit to another branch, with a green verdict', false, [runsRoute([ciRun(7, { head_branch: 'feature/x' })]), jobsRoute(7, [gateJob()])]],
  ['a push to a branch whose name only starts with main', false, [runsRoute([ciRun(7, { head_branch: 'main-copy' })]), jobsRoute(7, [gateJob()])]],
  ['a push run with no branch', false, [runsRoute([ciRun(7, { head_branch: null })]), jobsRoute(7, [gateJob()])]],
  ['a merge_group run of another branch\'s queue', false, [runsRoute([ciRun(7, { event: 'merge_group', head_branch: `gh-readonly-queue/develop/pr-1-${OTHER_SHA}` })]), jobsRoute(7, [gateJob()])]],
  ['a merge_group run with no branch', false, [runsRoute([ciRun(7, { event: 'merge_group', head_branch: null })]), jobsRoute(7, [gateJob()])]],
  ['a newer failed push on another branch does not outvote main\'s green run', true, [runsRoute([ciRun(10, { head_branch: 'feature/x' }), ciRun(9)]), jobsRoute(10, [gateJob('failure')]), jobsRoute(9, [gateJob()])]],
  ['a run of another workflow file', false, [runsRoute([ciRun(7, { file: 'other.yml' })]), jobsRoute(7, [gateJob()])]],
  ['a run for another commit', false, [runsRoute([ciRun(7, { head_sha: OTHER_SHA })]), jobsRoute(7, [gateJob()])]],
  ['the runs query fails', false, [[RUNS_ROUTE, null]]],
  ['the jobs query fails', false, [runsRoute([ciRun(7)]), ['actions/runs/7/jobs?filter=latest', null]]],
];

// ---------------------------------------------------------------------------
// The contract: each case is a function of { source, wf }

const CASES = [];
/** Cases that run scripts; the mutation table tries the others first. */
const RUNS_SCRIPTS = new Set(['DPA-03', 'DPA-08', 'DPA-12', 'DPA-13', 'DPA-14', 'DPA-17', 'DPA-X1', 'DPA-X2']);
const dpa = (id, title, fn) => CASES.push({ id, title, fn });

dpa('DPA-01', 'the workflow exists and parses', ({ wf }) => {
  assert.equal(wf.name, 'Deploy production', 'the owner finds it in Actions under this name');
});

dpa('DPA-02', 'the only trigger is workflow_dispatch, with no inputs', ({ wf, source }) => {
  assert.ok(wf.on && typeof wf.on === 'object' && !Array.isArray(wf.on), '`on:` must be a mapping');
  assert.deepEqual(Object.keys(wf.on), ['workflow_dispatch'], 'workflow_dispatch must be the only trigger');
  assert.equal(wf.on.workflow_dispatch, null, 'workflow_dispatch must take no inputs: nothing the person starting it types reaches a script');
  const code = nonComment(source);
  assert.doesNotMatch(code, /\binputs\b/, 'no inputs anywhere (github.event.inputs, inputs.x)');
  assert.doesNotMatch(code, /github\.event\./, 'no event payload is read');
  for (const banned of ['push', 'schedule', 'pull_request', 'pull_request_target', 'workflow_run', 'workflow_call', 'merge_group', 'repository_dispatch', 'release', 'deployment']) {
    assert.doesNotMatch(code, new RegExp(`^\\s*${banned}:`, 'm'), `no '${banned}:' key anywhere in the workflow`);
  }
  assert.doesNotMatch(code, /^\s*-?\s*cron:/m, 'no cron');
});

dpa('DPA-03', 'it refuses any ref but refs/heads/main', ({ wf }) => {
  const preflight = job(wf, 'preflight');
  const first = preflight.steps[0];
  assert.equal(first.name, STEP.refuseRef, 'the ref check is the first preflight step');
  assert.deepEqual(first.env, { RUN_REF: EXPR.ref }, 'the ref reaches the script through env, from github.ref');
  passed(runScript(runOf(first), { env: { RUN_REF: MAIN_REF } }), 'main');
  for (const ref of ['refs/heads/feature', 'refs/heads/main2', 'refs/tags/main', 'refs/heads/main/x', '']) {
    refused(runScript(runOf(first), { env: { RUN_REF: ref } }), `ref '${ref}'`);
  }
  assert.equal(preflight.if, undefined, 'preflight must not be skippable: a skipped job reads as nothing wrong');
  assert.equal(job(wf, 'deploy').if, DEPLOY_JOB_IF, 'the deploy job must also be conditioned on main');
});

dpa('DPA-04', 'one deploy at a time, never cancelled in progress', ({ wf }) => {
  assert.deepEqual(wf.concurrency, { group: 'deploy-production', 'cancel-in-progress': false });
  for (const [id, j] of Object.entries(wf.jobs)) {
    assert.equal(j.concurrency, undefined, `job '${id}' must not override the workflow concurrency`);
  }
});

dpa('DPA-05', 'token permissions are read-only and minimal', ({ wf, source }) => {
  assert.deepEqual(wf.permissions, { contents: 'read', actions: 'read' }, 'contents: read (checkout, refs) and actions: read (the ci-cd.yml run and its jobs); nothing else');
  for (const [id, j] of Object.entries(wf.jobs)) {
    assert.equal(j.permissions, undefined, `job '${id}' must not widen permissions`);
  }
  assert.doesNotMatch(nonComment(source), /:\s*write\b/, 'no write permission anywhere');
  assert.doesNotMatch(source, /write-all/, 'no write-all');
});

dpa('DPA-06', 'exactly three jobs: preflight -> deploy -> verify; if: only where allowed', ({ wf }) => {
  assert.deepEqual(Object.keys(wf.jobs), ['preflight', 'deploy', 'verify']);
  assert.deepEqual(asList(wf.jobs.preflight.needs), [], 'preflight needs nothing');
  assert.deepEqual(asList(wf.jobs.deploy.needs), ['preflight'], 'deploy needs preflight');
  assert.deepEqual(asList(wf.jobs.verify.needs), ['preflight', 'deploy'], 'verify needs both');
  for (const [id, j] of Object.entries(wf.jobs)) {
    assert.equal(j['continue-on-error'], undefined, `job '${id}' must not continue on error`);
    for (const s of asList(j.steps)) {
      assert.equal(s['continue-on-error'], undefined, `no step in '${id}' may continue on error`);
    }
  }
  // GitHub-hosted runners only: a self-hosted runner would hold the key on a
  // machine this repository does not describe.
  assert.deepEqual(
    Object.fromEntries(Object.entries(wf.jobs).map(([id, j]) => [id, j['runs-on']])),
    { preflight: 'ubuntu-latest', deploy: 'ubuntu-latest', verify: 'ubuntu-latest' },
    'every job runs on ubuntu-latest',
  );
  for (const [id, j] of Object.entries(wf.jobs)) {
    assert.equal(j.container, undefined, `job '${id}' must not run in a container`);
    assert.equal(j.services, undefined, `job '${id}' must not start services`);
    assert.equal(j.strategy, undefined, `job '${id}' must not be a matrix`);
  }
  // Job-level conditions, exactly.
  assert.deepEqual(
    Object.fromEntries(Object.entries(wf.jobs).map(([id, j]) => [id, j.if ?? null])),
    { preflight: null, deploy: DEPLOY_JOB_IF, verify: VERIFY_JOB_IF },
    'job-level if: is pinned (verify must run after a failed deploy, and only when the deploy request was sent)',
  );
  // Step-level conditions: one, the cleanup. A conditional step is how a
  // check gets switched off without deleting it.
  const conditional = allSteps(wf).filter(({ step: s }) => s.if !== undefined).map(({ id, step: s }) => [id, s.name, s.if]);
  assert.deepEqual(conditional, [['deploy', STEP.cleanup, 'always()']], 'the only step with an if: is the key cleanup');
  // The step lists themselves: a check cannot be dropped or reordered.
  assert.deepEqual(job(wf, 'preflight').steps.map((s) => s.name ?? s.uses), [STEP.refuseRef, STEP.head, 'actions/checkout@v7', STEP.gate, 'actions/setup-node@v7', STEP.prodEnv]);
  assert.deepEqual(job(wf, 'deploy').steps.map((s) => s.name), [STEP.prodEnv, STEP.install, STEP.ping, STEP.recheck, STEP.send, STEP.cleanup]);
  assert.deepEqual(job(wf, 'verify').steps.map((s) => s.name ?? s.uses), ['actions/checkout@v7', STEP.health, STEP.drift]);
});

dpa('DPA-07', 'environment Production is on the deploy job only', ({ wf }) => {
  assert.equal(job(wf, 'deploy').environment, 'Production', 'the deploy job waits for the Production reviewer');
  for (const id of ['preflight', 'verify']) {
    assert.equal(job(wf, id).environment, undefined, `job '${id}' must not use an environment`);
  }
});

dpa('DPA-08', 'preflight holds no secret; exact env; the verdict comes from the ci-cd.yml run of main\'s exact head', ({ wf, gateSource }) => {
  const preflight = job(wf, 'preflight');
  for (const { trail, value } of strings(preflight)) {
    assert.doesNotMatch(value, /\bsecrets\b/, `preflight must not reference secrets (${trail.join('.')})`);
  }
  assert.deepEqual(preflight.env, undefined, 'no job-level env in preflight');

  // The head of main, resolved from the API and published as the job output.
  const head = step(wf, 'preflight', STEP.head);
  assert.equal(head.id, 'head');
  assert.deepEqual(head.env, { GH_TOKEN: EXPR.token, REPO: EXPR.repo }, 'head step env is exact');
  assert.deepEqual(preflight.outputs, { sha: EXPR.headSha }, 'preflight outputs exactly the resolved sha');
  const resolved = runScript(runOf(head), { env: { GH_TOKEN: 'stub', REPO: 'owner/repo' }, routes: [['repos/owner/repo/git/ref/heads/main', { ref: MAIN_REF, object: { sha: SHA, type: 'commit' } }]] });
  passed(resolved, 'resolving the head');
  assert.equal(resolved.output, `sha=${SHA}\n`, 'the head step writes sha, and only sha, to GITHUB_OUTPUT');
  assert.deepEqual(resolved.ghLog, ['repos/owner/repo/git/ref/heads/main']);
  for (const bad of [{ object: { sha: 'main' } }, { object: {} }, { message: 'Not Found' }, null]) {
    const r = runScript(runOf(head), { env: { GH_TOKEN: 'stub', REPO: 'owner/repo' }, routes: [['git/ref/heads/main', bad]] });
    refused(r, `head answer ${JSON.stringify(bad)}`);
    assert.equal(r.output, '', 'nothing is published when the head cannot be resolved');
  }

  // The gate: env exact, named as ci-cd.yml names its verdict job, delegates to the shared script.
  const ci = parseYaml(fs.readFileSync(path.join(ROOT, CI_REL), 'utf8'));
  assert.equal(ci.jobs['ci-verdict'].name, GATE_NAME, 'control: ci-cd.yml still names the verdict job this way');
  assert.ok('push' in ci.on && 'merge_group' in ci.on, 'control: ci-cd.yml still runs on push and merge_group');
  const gate = step(wf, 'preflight', STEP.gate);
  assert.deepEqual(
    gate.env,
    { GH_TOKEN: EXPR.token, REPO: EXPR.repo, SHA: EXPR.headSha, CI_WORKFLOW_FILE: path.basename(CI_REL), CI_GATE_NAME: GATE_NAME },
    'gate step env is exact: the commit is the head step\'s output, the repository is this one',
  );
  assert.match(runOf(gate), /^bash scripts\/ci\/ci-verdict-for-commit\.sh$/m, 'the gate invokes the shared authoritative CI verdict reader');
  assert.doesNotMatch(runOf(gate), /check-runs|check-suites|\/statuses|\/status\b/, 'the gate never reads check runs or statuses: those can be created under any name');
  assert.doesNotMatch(gateSource, /check-runs|check-suites|\/statuses|\/status\b/, 'the shared CI verdict reader never reads check runs or statuses');

  // Production environment protections preflight (FU-L-002 / SETTINGS-EXPECTED).
  const prodEnv = step(wf, 'preflight', STEP.prodEnv);
  assert.deepEqual(prodEnv.env, { GH_TOKEN: EXPR.token, REPO: EXPR.repo }, 'Production env check step env is exact');
  assert.match(
    runOf(prodEnv),
    /^node scripts\/ci\/settings-expected\.mjs --check-production-env$/m,
    'Production env check invokes settings-expected.mjs --check-production-env',
  );
});

dpa('DPA-09', 'secrets live only in deploy-job step env; scripts use them only to install, mask and connect', ({ wf, source }) => {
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

  // Exact env per deploy step: each step gets only what it uses.
  const s = (name) => step(wf, 'deploy', name).env;
  assert.deepEqual(s(STEP.prodEnv), { GH_TOKEN: EXPR.token, REPO: EXPR.repo }, 'deploy Production env protection check env is exact');
  assert.deepEqual(s(STEP.install), Object.fromEntries(['DEPLOY_SSH_KEY', 'DEPLOY_HOST', 'DEPLOY_USER', 'DEPLOY_KNOWN_HOSTS'].map((n) => [n, EXPR.secret(n)])));
  assert.deepEqual(s(STEP.ping), { DEPLOY_HOST: EXPR.secret('DEPLOY_HOST'), DEPLOY_USER: EXPR.secret('DEPLOY_USER') });
  assert.deepEqual(s(STEP.recheck), { GH_TOKEN: EXPR.token, REPO: EXPR.repo, APPROVED_SHA: EXPR.approvedSha }, 're-check env is exact');
  assert.deepEqual(s(STEP.send), { DEPLOY_HOST: EXPR.secret('DEPLOY_HOST'), DEPLOY_USER: EXPR.secret('DEPLOY_USER'), APPROVED_SHA: EXPR.approvedSha });
  assert.equal(s(STEP.cleanup), undefined, 'the cleanup step needs no secret');
  assert.deepEqual(job(wf, 'deploy').outputs, { attempted: '${{ steps.send.outputs.attempted }}', answered: '${{ steps.send.outputs.answered }}' }, 'the deploy job publishes two flags, neither a secret');
  assert.equal(job(wf, 'deploy').env, undefined, 'no job-level env in the deploy job');
  assert.equal(wf.env, undefined, 'no workflow-level env');

  // In the scripts, a secret's name appears only in these commands.
  const allowed = (c) =>
    (c.argv[0] === '[' && c.argv.length === 4 && c.argv[1] === '-z' && c.argv[3] === ']') ||
    JSON.stringify(c.argv) === JSON.stringify(['echo', '"::add-mask::${DEPLOY_HOST}"']) ||
    JSON.stringify(c.argv) === JSON.stringify(['printf', "'%s\\n'", '"$DEPLOY_SSH_KEY"']) ||
    JSON.stringify(c.argv) === JSON.stringify(['printf', "'%s\\n'", '"$DEPLOY_KNOWN_HOSTS"']) ||
    JSON.stringify(c.argv) === JSON.stringify(SSH_PING) ||
    JSON.stringify(c.argv) === JSON.stringify(SSH_DEPLOY);
  const commands = deployJobCommands(wf);
  for (const st of job(wf, 'deploy').steps) {
    const inScript = (runOf(st).match(SECRET_NAME) ?? []).length;
    const accounted = commands
      .filter((c) => c.stepName === st.name && allowed(c))
      .reduce((n, c) => n + (c.argv.join(' ').match(SECRET_NAME) ?? []).length, 0);
    assert.equal(inScript, accounted, `'${st.name}': every use of a secret must be one of: an emptiness test, the host mask, writing the key or known_hosts file, the ssh destination (${inScript} uses, ${accounted} accounted for)`);
  }
  for (const name of [STEP.prodEnv, STEP.recheck, STEP.cleanup]) {
    assert.doesNotMatch(runOf(step(wf, 'deploy', name)), SECRET_NAME_ANYWHERE, `'${name}' must not mention a secret`);
  }
  for (const id of ['preflight', 'verify']) {
    for (const st of job(wf, id).steps) assert.doesNotMatch(runOf(st), SECRET_NAME_ANYWHERE, `${id} scripts must not mention a deploy secret`);
  }
});

dpa('DPA-10', 'no expression inside any run script, and no shell tracing', ({ wf }) => {
  const steps = allSteps(wf);
  assert.ok(steps.some(({ step: s }) => runOf(s)), 'control: there are run steps to check');
  for (const { id, index, step: s } of steps) {
    const run = runOf(s);
    assert.doesNotMatch(run, /\$\{\{/, `${id}.steps[${index}].run must not interpolate \${{ }}; pass values through env:`);
    assert.doesNotMatch(run, /\bset\s+-[a-wyz]*x|\bset\s+-o\s+xtrace|\bbash\s+-[a-wyz]*x\b/, `${id}.steps[${index}].run must not trace commands`);
    assert.equal(s.shell, undefined, `${id}.steps[${index}] must use the default shell`);
    assert.equal(s['working-directory'], undefined, `${id}.steps[${index}] must not change directory`);
  }
});

dpa('DPA-11', 'the deploy job runs only allow-listed commands, and ssh only with the pinned arguments', ({ wf, source }) => {
  const commands = deployJobCommands(wf);
  assert.ok(commands.length > 10, 'control: the deploy job scripts were read');
  for (const c of commands) {
    assert.ok(c.argv.length > 0, `'${c.stepName}': a redirection without a command`);
    assert.ok(DEPLOY_JOB_COMMANDS.has(c.argv[0]), `'${c.stepName}': command '${c.argv[0]}' is not on the deploy job's allow-list (${[...DEPLOY_JOB_COMMANDS].join(' ')})`);
    for (const r of c.redirects) {
      assert.ok(['>', '>>'].includes(r.op), `'${c.stepName}': redirection '${r.op}' is not allowed`);
      assert.ok(DEPLOY_JOB_REDIRECTS.has(r.target), `'${c.stepName}': a script may write only to the key file, the known_hosts file and GITHUB_OUTPUT (found ${r.op} ${r.target})`);
    }
  }
  // Anything that names the ssh program is an ssh invocation, and there are
  // exactly two, word for word.
  const naming = commands.filter((c) => c.argv.some(namesSsh));
  for (const c of naming) {
    assert.equal(c.argv[0], 'ssh', `'${c.stepName}': ssh must be invoked as the bare command ssh, got: ${c.argv.join(' ')}`);
    assert.equal(c.argv.filter(namesSsh).length, 1, `'${c.stepName}': one ssh per command`);
  }
  assert.deepEqual(naming.map((c) => [c.stepName, c.argv]), [[STEP.ping, SSH_PING], [STEP.send, SSH_DEPLOY]], 'the two ssh invocations are exactly the pinned argument lists (options, order, destination, request)');
  // What the pinned lists rule out, said aloud (each is also a mutation below).
  for (const argv of [SSH_PING, SSH_DEPLOY]) {
    for (const flag of ['-v', '-R', '-L', '-D', '-J', '-A', '-W', '-w', '-X', '-Y', '-t']) assert.ok(!argv.includes(flag), `control: ${flag} is not pinned`);
    assert.ok(!argv.some((w) => /Proxy|KnownHostsCommand|LocalCommand|RemoteCommand|Include|Match/i.test(w)), 'control: no proxy, command or include option is pinned');
    assert.equal(argv[argv.indexOf(DESTINATION) - 1], '--', 'control: the destination follows --');
  }
  const code = nonComment(source);
  assert.doesNotMatch(code, /ssh-keyscan/, 'the host key comes from DEPLOY_KNOWN_HOSTS, never from a scan at run time');
  assert.doesNotMatch(code, /(?<![\w-])(scp|sftp|rsync|ssh-agent|ssh-add)(?![\w-])/, 'no file copy and no agent');
  for (const id of ['preflight', 'verify']) {
    for (const st of job(wf, id).steps) assert.doesNotMatch(runOf(st), /ssh/, `job '${id}' must not use ssh`);
  }
  // Negative controls for the reader itself.
  const argvOf = (script) => shellCommands(script).map((c) => c.argv);
  assert.deepEqual(argvOf('answer="$(ssh -T \\\n  -- "$A@$B" ping || true)"\n# ssh in a comment\nif ! [ -z "$x" ]; then echo "a; b" > "$F"; fi'), [['ssh', '-T', '--', '"$A@$B"', 'ping'], ['true'], ['[', '-z', '"$x"', ']'], ['echo', '"a; b"']]);
  assert.deepEqual(argvOf('X=1 /usr/bin/ssh host id'), [['/usr/bin/ssh', 'host', 'id']]);
  assert.deepEqual(argvOf('true && curl -d @"$K" "$U" | base64'), [['true'], ['curl', '-d', '@"$K"', '"$U"'], ['base64']]);
  assert.deepEqual(shellCommands('echo a 2>&1 >> "$O"')[0].redirects, [{ op: '>&', target: '1' }, { op: '>>', target: '"$O"' }]);
  assert.throws(() => shellCommands('echo `id`'), /backticks/);
  assert.throws(() => shellCommands('cat <<EOF\nx\nEOF'), /here-document/);
});

dpa('DPA-12', 'the only requests sent over ssh are ping and deploy "$APPROVED_SHA"', ({ wf }) => {
  const requests = deployJobCommands(wf)
    .filter((c) => c.argv[0] === 'ssh')
    .map((c) => {
      const at = c.argv.indexOf(DESTINATION);
      assert.ok(at > 0, `an ssh invocation must name ${DESTINATION}: ${c.argv.join(' ')}`);
      return c.argv.slice(at + 1);
    });
  assert.deepEqual(requests, [['ping'], ['deploy', '"$APPROVED_SHA"']], 'ping, then deploy with the approved commit and nothing else');
  // The commit sent is validated first, in the same script, and is the preflight output.
  const send = step(wf, 'deploy', STEP.send);
  assert.equal(send.env?.APPROVED_SHA, EXPR.approvedSha);
  const base = { DEPLOY_HOST: 'h.example.invalid', DEPLOY_USER: 'u' };
  const ok = runScript(runOf(send), { env: { ...base, APPROVED_SHA: SHA } });
  passed(ok, 'sending the deploy request');
  assert.deepEqual(ok.sshArgv.slice(-4), ['--', 'u@h.example.invalid', 'deploy', SHA], 'the server receives `deploy <sha>`');
  assert.equal(ok.sshArgv.filter((a) => a === '-o').length, 11, 'eleven options reach ssh');
  assert.ok(ok.sshArgv.includes(`UserKnownHostsFile=${ok.temp}/deploy-key/known_hosts`), 'the installed known_hosts file is the one used');
  // The ssh call decides the step. After it the script only records whether
  // the server answered and exits with ssh's code: these lines, exactly.
  const logical = runOf(send).replace(/[ \t]*\\\r?\n[ \t]*/g, ' ').split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
  assert.equal(logical[0], 'set -euo pipefail', 'the deploy step starts with set -euo pipefail');
  assert.deepEqual(
    logical.slice(-6),
    ['rc=0', `${SSH_DEPLOY.join(' ')} || rc=$?`, 'if [ "$rc" -ne 255 ]; then', 'echo "answered=true" >> "$GITHUB_OUTPUT"', 'fi', 'exit "$rc"'],
    'the deploy step ends: rc=0, the ssh call keeping its code, the answered flag unless ssh itself failed, exit with that code',
  );
  assert.deepEqual(shellCommands(runOf(send)).map((c) => c.argv[0]), ['set', '[', '[', 'echo', 'exit', 'echo', 'echo', 'ssh', '[', 'echo', 'exit'], 'the deploy step runs exactly these commands, in this order');
  // 255 is ssh's own failure (no connection, connection lost): unknown outcome.
  // Every other code is the server's answer.
  for (const rc of [0, 1, 7, 97, 254, 255]) {
    const r = runScript(runOf(send), { env: { ...base, APPROVED_SHA: SHA, SSH_STUB_RC: String(rc) } });
    assert.equal(r.code, rc, `an ssh exit code of ${rc} must be the step's exit code\n${r.out}`);
    assert.equal(r.output, rc === 255 ? 'attempted=true\n' : 'attempted=true\nanswered=true\n', `ssh exit ${rc}: the deploy is attempted, and answered unless ssh itself failed`);
  }
  for (const bad of ['', 'main', SHA.slice(0, 12), SHA.toUpperCase(), 'g'.repeat(40), `${SHA} x`, `${SHA}\nid`, `id\n${SHA}`, `${SHA};id`, '$(id)']) {
    const r = runScript(runOf(send), { env: { ...base, APPROVED_SHA: bad } });
    refused(r, `approved sha ${JSON.stringify(bad)}`);
    assert.equal(r.sshArgv, null, `ssh must not be called for ${JSON.stringify(bad)}`);
    assert.equal(r.output, '', 'and the deploy is not marked attempted');
  }
});

dpa('DPA-13', 'order: verify Production protections, install the key and mask, ping, re-check main, then deploy', ({ wf }) => {
  const { steps } = job(wf, 'deploy');
  const at = (name) => steps.findIndex((s) => s.name === name);
  const [prodEnv, install, ping, recheck, send] = [at(STEP.prodEnv), at(STEP.install), at(STEP.ping), at(STEP.recheck), at(STEP.send)];
  assert.ok(prodEnv === 0 && prodEnv < install && install < ping && ping < recheck && recheck < send, `order must be prodEnv < install < ping < re-check < deploy (got ${prodEnv}, ${install}, ${ping}, ${recheck}, ${send})`);

  // The host is masked in the install step, before anything can print it.
  assert.match(runOf(steps[install]), /^echo "::add-mask::\$\{DEPLOY_HOST\}"$/m, 'the install step must mask the host');

  // ping: the answer is captured and must be exactly deploy-key-ok.
  const pingRun = runOf(steps[ping]);
  const env = { DEPLOY_HOST: 'h.example.invalid', DEPLOY_USER: 'u' };
  const okPing = runScript(pingRun, { env: { ...env, SSH_STUB_OUT: 'deploy-key-ok' } });
  passed(okPing, 'a correct ping answer');
  assert.deepEqual(okPing.sshArgv.slice(-3), ['--', 'u@h.example.invalid', 'ping']);
  const NOT_ANSWERED = /::error title=deploy-production::the server did not answer the key check/;
  for (const [why, stub] of [
    ['ssh exits 255 and prints nothing', { SSH_STUB_RC: '255' }],
    ['the server refuses', { SSH_STUB_OUT: 'refused', SSH_STUB_RC: '1' }],
    ['a wrong answer with exit 0', { SSH_STUB_OUT: 'deploy-key-ok-ish' }],
    ['the right answer plus more', { SSH_STUB_OUT: 'deploy-key-ok\nextra' }],
    ['no answer with exit 0', {}],
  ]) {
    const r = runScript(pingRun, { env: { ...env, ...stub } });
    assert.equal(r.code, 1, `${why}: the ping step must exit 1\n${r.out}`);
    assert.match(r.out, NOT_ANSWERED, `${why}: the message must be reached, also when ssh itself fails`);
  }

  // Every step from prodEnv to deploy fails the job on error.
  for (let i = prodEnv; i <= send; i += 1) {
    assert.match(runOf(steps[i]), /^set -euo pipefail$/m, `deploy.steps[${i}] must set -euo pipefail`);
    assert.doesNotMatch(runOf(steps[i]), /set \+e|set \+o/, `deploy.steps[${i}] must not relax error handling`);
  }

  // The deploy is marked attempted only by the step that sends it.
  assert.equal(steps[send].id, 'send');
  const marks = deployJobCommands(wf).filter((c) => c.redirects.some((r) => r.target === '"$GITHUB_OUTPUT"'));
  assert.deepEqual(
    marks.map((c) => [c.stepName, c.argv, c.redirects]),
    [
      [STEP.send, ['echo', '"attempted=true"'], [{ op: '>>', target: '"$GITHUB_OUTPUT"' }]],
      [STEP.send, ['echo', '"answered=true"'], [{ op: '>>', target: '"$GITHUB_OUTPUT"' }]],
    ],
    'GITHUB_OUTPUT receives two fixed lines, both from the deploy step',
  );
  for (const { id, step: s } of allSteps(wf)) {
    if (id === 'deploy') assert.doesNotMatch(runOf(s), /GITHUB_STEP_SUMMARY|GITHUB_ENV|GITHUB_PATH|GITHUB_STATE/, `'${s.name}': the deploy job writes to no other runner file`);
    else assert.doesNotMatch(runOf(s), /GITHUB_ENV|GITHUB_PATH|GITHUB_STATE/, `'${s.name}': no script changes the environment of later steps`);
  }
});

dpa('DPA-14', 'the key file is private, under $RUNNER_TEMP, CR-free, and always removed', ({ wf }) => {
  const { steps } = job(wf, 'deploy');
  const install = runOf(step(wf, 'deploy', STEP.install));
  assert.match(install, /^umask 077$/m, 'files are created private');
  assert.ok(install.includes(`printf '%s\\n' "$DEPLOY_SSH_KEY" | tr -d '\\r' > ${KEY_FILE}\n`), 'the key is written from env, CR stripped, to the pinned file');
  assert.ok(install.includes(`printf '%s\\n' "$DEPLOY_KNOWN_HOSTS" | tr -d '\\r' > ${KNOWN_HOSTS_FILE}\n`), 'known_hosts is written from DEPLOY_KNOWN_HOSTS, CR stripped');

  // Run it: CRLF secrets become LF files, 0600, in a 0700 directory.
  const secrets = { DEPLOY_SSH_KEY: 'line-1\r\nline-2\r\n', DEPLOY_HOST: 'h.example.invalid', DEPLOY_USER: 'u', DEPLOY_KNOWN_HOSTS: 'h.example.invalid ssh-ed25519 AAAA\r\n' };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'deploy-prod-key-'));
  try {
    const res = spawnSync('bash', ['-e', '-c', install], { encoding: 'utf8', env: { PATH: process.env.PATH, RUNNER_TEMP: dir, ...secrets } });
    assert.equal(res.status, 0, res.stderr);
    assert.equal(res.stdout, '::add-mask::h.example.invalid\n', 'the install step prints the mask command and nothing else');
    const stat = (f) => (fs.statSync(path.join(dir, 'deploy-key', f)).mode & 0o777).toString(8);
    assert.equal(fs.readFileSync(path.join(dir, 'deploy-key', 'id_deploy'), 'utf8'), 'line-1\nline-2\n\n');
    assert.equal(fs.readFileSync(path.join(dir, 'deploy-key', 'known_hosts'), 'utf8'), 'h.example.invalid ssh-ed25519 AAAA\n\n');
    assert.deepEqual([stat('id_deploy'), stat('known_hosts'), stat('.')], ['600', '600', '700']);
    for (const missing of DEPLOY_SECRETS) {
      const r = spawnSync('bash', ['-e', '-c', install], { encoding: 'utf8', env: { PATH: process.env.PATH, RUNNER_TEMP: path.join(dir, missing), ...secrets, [missing]: '' } });
      assert.equal(r.status, 1, `an empty ${missing} must fail the install step`);
      assert.ok(!fs.existsSync(path.join(dir, missing)), `nothing is written when ${missing} is empty`);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }

  const last = steps[steps.length - 1];
  assert.equal(last.name, STEP.cleanup, 'the cleanup is the last deploy step');
  assert.equal(last.if, 'always()', 'and runs always()');
  assert.equal(runOf(last).trim(), `rm -rf ${KEY_DIR}`, 'and removes the key directory');
});

dpa('DPA-15', 'the deploy tolerates a long build and keeps the connection alive', ({ wf }) => {
  const deploy = job(wf, 'deploy');
  const minutes = deploy['timeout-minutes'];
  assert.ok(Number.isInteger(minutes) && minutes >= 45 && minutes <= 90, `deploy timeout-minutes must be about 60 (got ${minutes})`);
  assert.ok(SSH_DEPLOY.includes('ServerAliveInterval=30'), 'control: the pinned deploy invocation keeps the connection alive');
  for (const s of deploy.steps) assert.equal(s['timeout-minutes'], undefined, 'no step timeout shorter than the job');
  assert.doesNotMatch(runOf(step(wf, 'deploy', STEP.send)), /(?<![\w-])timeout\s+\d/, 'no client-side timeout that would cut the report short; the job timeout governs');
  for (const id of ['preflight', 'verify']) {
    assert.ok(Number.isInteger(job(wf, id)['timeout-minutes']), `job '${id}' must set timeout-minutes`);
  }
});

dpa('DPA-16', 'the deploy job runs no action; other actions are pinned the way the repository pins them', ({ wf }) => {
  for (const s of job(wf, 'deploy').steps) {
    assert.equal(s.uses, undefined, 'no action shares a job with the deploy key');
  }
  for (const s of job(wf, 'preflight').steps) {
    if (s.uses !== undefined) {
      assert.match(s.uses, /^actions\/(checkout|setup-node)@/, 'preflight may only use actions/checkout and actions/setup-node');
    }
  }
  const ciSource = fs.readFileSync(path.join(ROOT, CI_REL), 'utf8');
  const used = allSteps(wf).filter(({ step: s }) => s.uses !== undefined);
  for (const { id, index, step: s } of used) {
    assert.match(s.uses, /^[\w.-]+\/[\w./-]+@(v\d+(\.\d+){0,2}|[0-9a-f]{40})$/, `${id}.steps[${index}] must pin its action to a version`);
    assert.ok(new RegExp(`uses: ${s.uses.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}(\\s|$)`, 'm').test(ciSource), `${s.uses} must be a pin ci-cd.yml already uses`);
    if (/^actions\/checkout@/.test(s.uses)) {
      assert.deepEqual(s.with, { 'persist-credentials': false }, `${id} checkout must use trusted default ref and persist no credentials (CodeQL cache-poisoning guard)`);
    }
    if (/^actions\/setup-node@/.test(s.uses)) {
      assert.deepEqual(s.with, { 'node-version-file': '.nvmrc' }, 'setup-node must pin node-version-file to .nvmrc');
    }
  }
});

dpa('DPA-17', 'verify runs whenever the deploy was sent, and fails unless production reports the approved commit', ({ wf }) => {
  const verify = job(wf, 'verify');
  assert.ok(fs.existsSync(path.join(ROOT, DRIFT_SCRIPT_REL)), `control: ${DRIFT_SCRIPT_REL} exists`);
  assert.equal(verify.if, VERIFY_JOB_IF, 'verify also runs after a failed, cancelled or timed-out deploy job, once the request was sent');
  assert.equal(verify.env, undefined, 'no job-level env in verify');

  // 1. healthz commit against the approved SHA, with a bounded retry.
  const health = step(wf, 'verify', STEP.health);
  assert.deepEqual(health.env, { API_BASE: '${{ vars.PROD_BASE_URL }}', DEPLOYED_SHA: EXPR.approvedSha, DEPLOY_RESULT: '${{ needs.deploy.result }}', DEPLOY_ANSWERED: '${{ needs.deploy.outputs.answered }}' }, 'health step env is exact');
  const run = runOf(health);
  assert.match(run, /^set -euo pipefail$/m);
  const base = { API_BASE: 'https://prod.example.invalid/', DEPLOYED_SHA: SHA, DEPLOY_RESULT: 'success', DEPLOY_ANSWERED: 'true' };
  const body = (commit) => JSON.stringify({ status: 'ok', commit, apiReachable: true });
  const SHORT_POLL = { polls: 10, pause: '15' };
  const LONG_POLL = { polls: 90, pause: '30' };
  const minutes = verify['timeout-minutes'];
  assert.ok(Number.isInteger(minutes) && minutes >= 65 && minutes <= 90, `verify timeout-minutes must fit 90 polls of up to 40 s plus the drift check (got ${minutes})`);
  const old = body(OTHER_SHA.slice(0, 12));
  const lateArrival = { CURL_STUB_BODY: old, CURL_STUB_LATE_AFTER: '40', CURL_STUB_LATE_BODY: body(SHA.slice(0, 12)) };

  // [deploy job result, did the server answer] -> which poll applies.
  const ANSWERED = [['success', 'true'], ['failure', 'true'], ['cancelled', 'true']];
  const UNKNOWN = [['failure', ''], ['cancelled', ''], ['skipped', ''], ['', ''], ['failure', 'false'], ['success', '']];

  for (const [result, answered] of [...ANSWERED, ...UNKNOWN]) {
    const how = `deploy job '${result}', answered '${answered}'`;
    for (const commit of [SHA.slice(0, 12), SHA.slice(0, 7), SHA]) {
      const r = runScript(run, { env: { ...base, DEPLOY_RESULT: result, DEPLOY_ANSWERED: answered, CURL_STUB_BODY: body(commit) } });
      passed(r, `${how}: production reports ${commit}`);
      assert.equal(r.curlCalls, 1, 'a match needs one request');
      assert.deepEqual(r.sleeps, [], 'and no wait');
      assert.match(r.out, new RegExp(`production reports ${commit}`), 'the reported commit is printed');
    }
  }
  // The server answered: nothing is still running, so the short poll, also
  // when the answer was a failure. It reports what production runs and fails.
  for (const [result, answered] of ANSWERED) {
    const how = `deploy job '${result}', answered '${answered}'`;
    const r = runScript(run, { env: { ...base, DEPLOY_RESULT: result, DEPLOY_ANSWERED: answered, CURL_STUB_BODY: old } });
    assert.equal(r.code, 1, `${how}: production on another commit must fail\n${r.out}`);
    assert.equal(r.curlCalls, SHORT_POLL.polls, `${how}: ten attempts, then decide`);
    assert.deepEqual([...new Set(r.sleeps)], [SHORT_POLL.pause], `${how}: 15 s apart`);
    assert.ok(r.out.includes(`::error title=deploy-production::after 10 polls production reports '${OTHER_SHA.slice(0, 12)}', not the approved commit ${SHA}`), r.out);
    assert.ok(r.out.includes(`deploy job result: ${result}; server answered: true`), 'how the deploy ended is printed');
    const late = runScript(run, { env: { ...base, DEPLOY_RESULT: result, DEPLOY_ANSWERED: answered, ...lateArrival } });
    assert.equal(late.code, 1, `${how}: a commit that only arrives after 40 polls is too late`);
    assert.equal(late.curlCalls, SHORT_POLL.polls);
  }
  // The server did not answer: the detached deploy may still be running.
  // Wait for it, and still fail if the approved commit never arrives.
  for (const [result, answered] of UNKNOWN) {
    const how = `deploy job '${result}', answered '${answered}'`;
    const never = runScript(run, { env: { ...base, DEPLOY_RESULT: result, DEPLOY_ANSWERED: answered, CURL_STUB_BODY: old } });
    assert.equal(never.code, 1, `${how}, production never reports the approved commit: verify must exit 1\n${never.out.slice(-400)}`);
    assert.equal(never.curlCalls, LONG_POLL.polls, `${how}: 90 attempts before deciding`);
    assert.equal(never.sleeps.length, LONG_POLL.polls, 'a wait after every attempt');
    assert.deepEqual([...new Set(never.sleeps)], [LONG_POLL.pause], `${how}: 30 s apart (45 minutes in all)`);
    assert.ok(never.out.includes(`::error title=deploy-production::after 90 polls production reports '${OTHER_SHA.slice(0, 12)}', not the approved commit ${SHA}`), never.out.slice(-400));
    const late = runScript(run, { env: { ...base, DEPLOY_RESULT: result, DEPLOY_ANSWERED: answered, ...lateArrival } });
    passed(late, `${how}: the old commit for 40 polls and then the approved one`);
    assert.equal(late.curlCalls, 41, 'the wait ends with the first poll that reports the approved commit');
    assert.match(late.out, new RegExp(`production reports ${SHA.slice(0, 12)}: the approved commit`));
  }
  // What production reports is printed whatever it is.
  for (const [why, stub, reported] of [
    ['commit unknown', { CURL_STUB_BODY: body('unknown') }, 'unknown'],
    ['an empty commit', { CURL_STUB_BODY: body('') }, 'nothing'],
    ['a prefix too short to mean anything', { CURL_STUB_BODY: body(SHA.slice(0, 6)) }, SHA.slice(0, 6)],
    ['an empty body', { CURL_STUB_BODY: '' }, 'nothing'],
    ['not JSON', { CURL_STUB_BODY: '<html>502</html>' }, 'nothing'],
    ['no answer', { CURL_STUB_FAIL: '1' }, 'nothing'],
  ]) {
    const r = runScript(run, { env: { ...base, ...stub } });
    assert.equal(r.code, 1, `${why}: verify must exit 1\n${r.out}`);
    assert.equal(r.curlCalls, SHORT_POLL.polls, `${why}: ten attempts`);
    assert.ok(r.out.includes(`production reports '${reported}', not the approved commit ${SHA}`), `${why}: the commit production reports is printed\n${r.out}`);
  }
  for (const [why, env] of [['no base URL', { API_BASE: '' }], ['no approved commit', { DEPLOYED_SHA: '' }], ['a malformed approved commit', { DEPLOYED_SHA: 'main' }]]) {
    const r = runScript(run, { env: { ...base, CURL_STUB_BODY: body(SHA.slice(0, 12)), ...env } });
    assert.equal(r.code, 1, `${why}: verify must fail, not skip\n${r.out}`);
    assert.equal(r.curlCalls, 0, `${why}: nothing is asked of production`);
  }

  // 2. the existing drift check, against the deployed commit, zero tolerance.
  const drift = step(wf, 'verify', STEP.drift);
  assert.deepEqual(
    drift.env,
    { API_BASE: '${{ vars.PROD_BASE_URL }}', REPO: EXPR.repo, GH_TOKEN: EXPR.token, MAIN_REF: EXPR.approvedSha, DRIFT_DAYS: '0', DRIFT_COMMITS: '0', MONITOR_LABEL: 'keyflowos-prod' },
    'drift is measured against the deployed commit, with both thresholds at zero and no alert webhook',
  );
  assert.deepEqual(shellCommands(runOf(drift)).map((c) => c.argv), [['set', '-euo', 'pipefail'], ['bash', DRIFT_SCRIPT_REL]], 'the script exit code is the step result: drift (1) and inconclusive (3) both fail');
});

dpa('DPA-18', 'no address literal in the workflow (public repository)', ({ source }) => {
  assert.doesNotMatch(source, /\b\d{1,3}(?:\.\d{1,3}){3}\b/, 'no IPv4 literal');
  assert.doesNotMatch(source, /https?:\/\//, 'no URL literal: the production base comes from vars.PROD_BASE_URL');
  assert.doesNotMatch(source, /[\w.-]+@[\w-]+\.[a-z]{2,}/i, 'no user@host literal');
  assert.doesNotMatch(source, /BEGIN [A-Z ]*PRIVATE KEY/, 'no key material');
});

dpa('DPA-19', 'the runbook documents the approval deploy and carries no address literal', ({ source }) => {
  const runbook = fs.readFileSync(path.join(ROOT, RUNBOOK_REL), 'utf8');
  const at = runbook.search(/^## Deploy by approval\b/m);
  assert.ok(at >= 0, `${RUNBOOK_REL} must have a "## Deploy by approval" section`);
  const next = runbook.slice(at + 3).search(/^## /m);
  const section = next < 0 ? runbook.slice(at) : runbook.slice(at, at + 3 + next);
  const says = (re, what) => assert.match(section, re, `the section must say ${what}`);
  says(/deploy-production\.yml/, 'which workflow file');
  says(/Run workflow/, 'how to start it');
  says(/Approve/, 'how to approve it');
  says(/`ping`/, 'what the forced command allows (ping)');
  says(/`deploy <commit>`/, 'what the forced command allows (deploy <commit>)');
  says(/scripts\/deploy-by-key\.sh/, 'which script the key is bound to');
  says(/refuses any commit other than the approved one/, 'that the server refuses any other commit');
  says(/scripts\/deploy\.sh/, 'that the manual path stays valid');
  says(/[Rr]equired reviewer/, 'the precondition: required reviewer');
  says(/bypass/, 'the precondition: no administrator bypass');
  says(/restricted to (the )?(branch )?`main`/, 'the precondition: deployment branches restricted to main');
  says(/token/, 'the precondition: no automation holds the reviewer\'s token');
  says(/[Dd]o not cancel/, 'not to cancel the deploy job after the ping');
  says(/detached/, 'why a cancel does not stop the deploy');
  says(/concurrency/, 'that a pending run holds the concurrency group');
  says(/merge[- ]queue/i, 'the merge-queue timing of the verdict');
  says(/\/var\/log\/keyflowos-deploy/, 'where the full log is on the server');
  says(/newest 30/, 'how many run logs are kept');
  says(/install -d[^\n]*\/var\/log\/keyflowos-deploy/, 'the bootstrap: create the log directory once');
  says(/`flock`/, 'that the server needs flock');
  says(/`setsid`/, 'that the server needs setsid');
  says(/`tail --pid`/, 'that the server needs GNU tail --pid');
  says(/KillUserProcesses/, 'that KillUserProcesses=yes would defeat the detach, and how to check');
  says(/third dispatch cancels/, 'that a third dispatch cancels a queued second run');
  says(/stderr/, 'that ssh\'s own stderr may show in the log');
  says(/port 22|port \(22\)/, 'that only the default ssh port is supported');
  says(/45 minutes/, 'how long verify waits for a detached deploy');
  says(/holds the\s+`deploy-production` concurrency group until it ends/, 'that a run holds the concurrency group until it ends');
  says(/cancel the run to deploy again/, 'how to deploy again while a run is still waiting');
  says(/refused-/, 'that refused requests are filed apart from deploy logs');
  says(/mode 0700/, 'that an existing log directory must be 0700 and owned by the deploy user');
  // The bootstrap checks run in the environment the wrapper gives deploy.sh.
  const wrapper = fs.existsSync(path.join(ROOT, WRAPPER_REL)) ? fs.readFileSync(path.join(ROOT, WRAPPER_REL), 'utf8') : '';
  const safePath = /^SAFE_PATH='([^']+)'$/m.exec(wrapper)?.[1];
  assert.ok(safePath, `${WRAPPER_REL} must declare SAFE_PATH='...' on a line of its own`);
  const quoted = [...section.matchAll(/PATH=([^\s`'"]+)/g)].map((m) => m[1]);
  assert.ok(quoted.length >= 2, 'the section must quote the PATH in its bootstrap checks');
  assert.deepEqual([...new Set(quoted)], [safePath], 'every PATH the runbook quotes is the wrapper\'s fixed PATH');
  says(/env -i PATH=\S+[^\n]*command -v docker git flock setsid nohup tail getent iconv/, 'the tool check, under the wrapper\'s environment');
  says(/env -i PATH=\S+[^\n]*\\?\n?[^\n]*docker compose --env-file \.env\.production -f docker-compose\.production\.yml config -q/, 'the compose config check, under the wrapper\'s environment');
  says(/interactive shell/, 'why the checks run under a clean environment');
  assert.doesNotMatch(section, /DEPLOY_LOG_DIR/, 'the log directory is not an environment setting');
  says(/authorized_keys/, 'the bootstrap: the owner changes the authorized_keys line');
  says(/first deploy[\s\S]{0,120}manual/i, 'the bootstrap: the first deploy of the wrapper is manual');
  assert.doesNotMatch(runbook, /\b\d{1,3}(?:\.\d{1,3}){3}\b/, `no IPv4 literal anywhere in ${RUNBOOK_REL}`);
  // The workflow header carries the same preconditions and warnings.
  const header = source.slice(0, source.search(/^on:/m));
  for (const re of [/required reviewer/i, /bypass/, /restricted to `main`/, /token/, /[Dd]o not cancel/, /detached/, /concurrency/, /merge-queue/, /\/var\/log\/keyflowos-deploy/, /45 minutes/, /until it ends/, /cancel the run to deploy again/, /third dispatch cancels/, /stderr/, /port \(22\)/, /ubuntu-latest/, /scripts\/deploy-by-key\.sh/, /refuses any commit other than the\s+#?\s*approved one/]) {
    assert.match(header, re, `the workflow header must mention ${re}`);
  }
  assert.ok(fs.existsSync(path.join(ROOT, WRAPPER_REL)), `${WRAPPER_REL} must exist`);
});

// --- executed scripts (also cases, so the mutation table runs them) ---------

dpa('DPA-X1', 'the CI gate, run against stand-ins: only a green ci-cd.yml push/merge_group run passes', ({ wf, gateSource }) => {
  for (const [why, pass, routes] of GATE_SCENARIOS) {
    const r = runGate(wf, routes, {}, gateSource);
    if (pass) {
      passed(r, why);
      assert.match(r.summary, /Ready to deploy/, `${why}: the summary names the commit`);
      assert.ok(r.summary.includes(SHA), `${why}: the summary names the commit`);
    } else {
      refused(r, why);
      assert.equal(r.summary, '', `${why}: nothing is offered for approval`);
      assert.match(r.out, /::error title=deploy-production::|gh: HTTP 500/, `${why}: the refusal says why`);
    }
    assert.ok(r.ghLog.length >= 1 && r.ghLog[0].includes(`repos/owner/repo/${RUNS_ROUTE}`), `${why}: the first query is the ci-cd.yml runs for the commit (got ${r.ghLog[0]})`);
    assert.ok(r.ghLog.every((u) => !/check-runs|check-suites|statuses/.test(u)), `${why}: check runs are never queried (${r.ghLog.join(', ')})`);
  }
  for (const bad of ['', 'main', SHA.slice(0, 12), `${SHA}&event=push`, `${SHA}\nmain`]) {
    const r = runGate(wf, [runsRoute([ciRun(7)]), jobsRoute(7, [gateJob()])], { SHA: bad }, gateSource);
    refused(r, `sha ${JSON.stringify(bad)}`);
    assert.deepEqual(r.ghLog, [], 'a malformed commit is refused before any query');
  }
});

dpa('DPA-X2', 'the re-check, run against stand-ins: a moved main fails', ({ wf }) => {
  const run = runOf(step(wf, 'deploy', STEP.recheck));
  const env = { GH_TOKEN: 'stub', REPO: 'owner/repo', APPROVED_SHA: SHA };
  const mainAt = (sha) => [['repos/owner/repo/git/ref/heads/main', { object: { sha } }]];
  const same = runScript(run, { env, routes: mainAt(SHA) });
  passed(same, 'main still at the approved commit');
  assert.equal(same.output, '', 'the re-check publishes nothing');
  const moved = runScript(run, { env, routes: mainAt(OTHER_SHA) });
  assert.equal(moved.code, 1, `a moved main must exit 1\n${moved.out}`);
  assert.match(moved.out, /main moved since preflight/);
  assert.equal(runScript(run, { env: { ...env, APPROVED_SHA: '' }, routes: mainAt(SHA) }).code, 1, 'no approved commit must exit 1');
  assert.equal(runScript(run, { env: { ...env, APPROVED_SHA: '' }, routes: mainAt('') }).code, 1, 'an empty answer never equals an empty approval');
  refused(runScript(run, { env, routes: [['git/ref/heads/main', null]] }), 'the API failing');
  refused(runScript(run, { env, routes: [['git/ref/heads/main', { message: 'Not Found' }]] }), 'an answer without a sha');
});

// ---------------------------------------------------------------------------
// Mutations: each weakening must fail at least one case

/** Replace exactly one occurrence, or fail the table (a stale mutation proves nothing). */
function swap(source, from, to) {
  const count = source.split(from).length - 1;
  assert.equal(count, 1, `mutation anchor must occur exactly once (${count}): ${from}`);
  return source.replace(from, () => to);
}
/** Add a line after the `- name: <step>` line of a step. */
const afterStepName = (source, name, line) => swap(source, `      - name: ${name}\n`, `      - name: ${name}\n${line}\n`);
/** Replace within one step's block (from its name to the next step or job). */
function inStep(source, name, from, to) {
  const start = source.indexOf(`      - name: ${name}\n`);
  assert.ok(start >= 0, `mutation: no step named ${name}`);
  const rest = source.slice(start + 1);
  const endRel = rest.search(/\n {6}- |\n {2}[a-z]+:\n/);
  const end = endRel < 0 ? source.length : start + 1 + endRel;
  return source.slice(0, start) + swap(source.slice(start, end), from, to) + source.slice(end);
}
/** Replace within one job's block (from its `  <id>:\n` header to the next job or EOF). */
function inJob(source, id, from, to) {
  const start = source.indexOf(`  ${id}:\n`);
  assert.ok(start >= 0, `mutation: no job named ${id}`);
  const rest = source.slice(start + 1);
  const endRel = rest.search(/\n {2}[a-z]+:\n/);
  const end = endRel < 0 ? source.length : start + 1 + endRel;
  return source.slice(0, start) + swap(source.slice(start, end), from, to) + source.slice(end);
}
const SSH_DEST_DEPLOY = '-- "$DEPLOY_USER@$DEPLOY_HOST" deploy "$APPROVED_SHA"';

const MUTATIONS = [
  // 1. step-level if: outside the allow-list
  ['1a an if: false on the re-check step', (s) => afterStepName(s, STEP.recheck, '        if: false')],
  ['1b an actor condition on the ping step', (s) => afterStepName(s, STEP.ping, "        if: github.actor != 'someone'")],
  ['1c the gate step made conditional', (s) => afterStepName(s, STEP.gate, "        if: github.event_name == 'push'")],
  ['1d a verify step switched off', (s) => afterStepName(s, STEP.health, '        if: false')],
  ['1e the deploy step given always()', (s) => afterStepName(s, STEP.send, '        if: always()')],
  ['1f the cleanup no longer always()', (s) => swap(s, '        if: always()\n        run: rm -rf', '        run: rm -rf')],
  // 2. workflow_dispatch inputs
  ['2a a workflow_dispatch input', (s) => swap(s, 'on:\n  workflow_dispatch:\n', 'on:\n  workflow_dispatch:\n    inputs:\n      ref:\n        description: ref to deploy\n        required: false\n')],
  ['2b a push trigger', (s) => swap(s, 'on:\n  workflow_dispatch:\n', 'on:\n  workflow_dispatch:\n  push:\n    branches: [main]\n')],
  // 3. env maps of the gate and the re-check
  ['3a the gate checks github.sha, not the resolved head', (s) => swap(s, '          SHA: ${{ steps.head.outputs.sha }}', '          SHA: ${{ github.sha }}')],
  ['3b the gate asks another repository', (s) => inStep(s, STEP.gate, '          REPO: ${{ github.repository }}', '          REPO: someone/fork')],
  ['3c the re-check compares against github.sha', (s) => inStep(s, STEP.recheck, '          APPROVED_SHA: ${{ needs.preflight.outputs.sha }}', '          APPROVED_SHA: ${{ github.sha }}')],
  ['3d the gate names another job', (s) => swap(s, '          CI_GATE_NAME: CI verdict (gating jobs)', '          CI_GATE_NAME: Run Tests')],
  ['3e the gate reads another workflow file', (s) => swap(s, '          CI_WORKFLOW_FILE: ci-cd.yml', '          CI_WORKFLOW_FILE: hawkscan.yml')],
  ['3f the deploy sends github.sha', (s) => inStep(s, STEP.send, '          APPROVED_SHA: ${{ needs.preflight.outputs.sha }}', '          APPROVED_SHA: ${{ github.sha }}')],
  ['3g the job output is not the resolved head', (s) => swap(s, '      sha: ${{ steps.head.outputs.sha }}', '      sha: ${{ github.sha }}')],
  // 4. the gate script (ported to shared scripts/ci/ci-verdict-for-commit.sh, FU-L-001)
  ['4a the gate does not exit on a verdict that is not success', (s) => swap(s, `  fail "'$\{CI_GATE_NAME}' in run $\{run_id} for $\{SHA} did not complete with success (status='$\{job_status:-unknown}', conclusion='$\{job_conclusion:-null}'). Nothing was deployed."`, '  true'), 'gate'],
  ['4b the gate accepts pull_request runs', (s) => swap(s, '{ [ "$rev" = "push" ] && [ "$rbranch" = "main" ]; }', '{ { [ "$rev" = "push" ] || [ "$rev" = "pull_request" ]; } && [ "$rbranch" = "main" ]; }'), 'gate'],
  ['4c the gate accepts a run that has not completed', (s) => swap(s, 'if [ "$run_status" != "completed" ]; then', 'if [ "$run_status" = "never" ]; then'), 'gate'],
  ['4d the gate takes the oldest run', (s) => swap(s, 'if [ -z "$run_id" ] || uint_gt "$rid" "$run_id"; then', 'if [ -z "$run_id" ] || uint_gt "$run_id" "$rid"; then'), 'gate'],
  ['4e the gate does not exit when there is no run', (s) => swap(s, '  fail "no ${CI_WORKFLOW_FILE} push or merge_group run for ${SHA}. Wait for CI on main, then run this again."', '  exit 0'), 'gate'],
  ['4f the gate ignores which commit a run is for', (s) => swap(s, '  [ "$rsha" = "$SHA" ] || continue\n', ''), 'gate'],
  ['4g the gate reads check runs by name', (s) => swap(s, 'actions/workflows/${CI_WORKFLOW_FILE}/runs?head_sha=${SHA}&per_page=100', 'commits/${SHA}/check-runs?per_page=100'), 'gate'],
  ['4i the gate reads every attempt\'s jobs', (s) => swap(s, 'jobs?filter=latest&per_page=100', 'jobs?per_page=100'), 'gate'],
  ['4j the gate accepts a push run on any branch', (s) => swap(s, '{ [ "$rev" = "push" ] && [ "$rbranch" = "main" ]; }', '{ [ "$rev" = "push" ]; }'), 'gate'],
  ['4k the gate accepts any merge_group run', (s) => swap(s, '{ [ "$rev" = "merge_group" ] && [[ "$rbranch" == gh-readonly-queue/main/* ]]; }', '{ [ "$rev" = "merge_group" ]; }'), 'gate'],
  ['4l the gate accepts a push to a branch that starts with main', (s) => swap(s, '[ "$rbranch" = "main" ]', '[[ "$rbranch" == main* ]]'), 'gate'],
  ['4h the gate sorts run ids as text', (s) => swap(s, 'if [ -z "$run_id" ] || uint_gt "$rid" "$run_id"; then', 'if [ -z "$run_id" ] || [[ "$rid" > "$run_id" ]]; then'), 'gate'],
  ['4m the workflow ignores the shared gate script exit code', (s) => inStep(s, STEP.gate, '          bash scripts/ci/ci-verdict-for-commit.sh', '          bash scripts/ci/ci-verdict-for-commit.sh || true')],
  // 5. the re-check script
  ['5a a moved main does not fail', (s) => swap(s, `approval names the commit that ships."\n            exit 1`, `approval names the commit that ships."\n            exit 0`)],
  ['5b the re-check compares nothing', (s) => swap(s, '|| [ "$now" != "$APPROVED_SHA" ]; then', '|| [ "$now" != "$now" ]; then')],
  // 6. verify
  ['6a verify gives up with success', (s) => swap(s, `(deploy job result: \${DEPLOY_RESULT:-unknown})."\n          exit 1`, `(deploy job result: \${DEPLOY_RESULT:-unknown})."\n          exit 0`)],
  ['6b verify accepts an empty commit', (s) => swap(s, "grep -Eq '^[0-9a-f]{7,40}$'; then\n              case", "grep -Eq '^[0-9a-f]{0,40}$'; then\n              case")],
  ['6c the verify job switched off', (s) => swap(s, `    if: ${VERIFY_JOB_IF}`, '    if: false')],
  ['6d verify only after a successful deploy job', (s) => swap(s, `    if: ${VERIFY_JOB_IF}\n`, '')],
  ['6e the drift result is ignored', (s) => swap(s, '          bash scripts/deploy-drift-check.sh', '          bash scripts/deploy-drift-check.sh || true')],
  ['6f the verify job may fail quietly', (s) => swap(s, '    needs: [preflight, deploy]\n', '    needs: [preflight, deploy]\n    continue-on-error: true\n')],
  ['6g verify compares against another commit', (s) => swap(s, '          DEPLOYED_SHA: ${{ needs.preflight.outputs.sha }}', '          DEPLOYED_SHA: ${{ github.sha }}')],
  ['6i verify does not wait for a detached deploy', (s) => swap(s, '            attempts=90\n', '            attempts=10\n')],
  ['6j verify waits long after an answered failure too', (s) => swap(s, 'if [ "${DEPLOY_ANSWERED:-}" != "true" ]; then', 'if [ "${DEPLOY_RESULT:-}" != "success" ]; then')],
  ['6n verify takes attempted for answered', (s) => swap(s, '          DEPLOY_ANSWERED: ${{ needs.deploy.outputs.answered }}', '          DEPLOY_ANSWERED: ${{ needs.deploy.outputs.attempted }}')],
  ['6o the job output answered is wired to attempted', (s) => swap(s, '      answered: ${{ steps.send.outputs.answered }}', '      answered: ${{ steps.send.outputs.attempted }}')],
  ['6p verify never waits long', (s) => swap(s, 'if [ "${DEPLOY_ANSWERED:-}" != "true" ]; then', 'if [ "${DEPLOY_ANSWERED:-}" = "never" ]; then')],
  ['6q verify waits long unless answered is literally anything', (s) => swap(s, 'if [ "${DEPLOY_ANSWERED:-}" != "true" ]; then', 'if [ -z "${DEPLOY_ANSWERED:-}" ]; then')],
  ['6k the verify job times out before the wait ends', (s) => swap(s, '    timeout-minutes: 75\n', '    timeout-minutes: 10\n')],
  ['6l verify polls faster than it says', (s) => swap(s, '            pause=30\n', '            pause=1\n')],
  ['6m verify waits long after a successful deploy too', (s) => swap(s, '          attempts=10\n          pause=15\n', '          attempts=90\n          pause=30\n')],
  ['6h verify accepts any commit', (s) => swap(s, '                "$running"*)', '                *)')],
  // 7. the deploy job's commands and ssh options
  ['7a curl in the deploy job', (s) => swap(s, '          echo "deploy key accepted"', '          curl -sS -d @"$RUNNER_TEMP/deploy-key/id_deploy" "$REPO"')],
  ['7b ssh by absolute path', (s) => inStep(s, STEP.send, '          ssh -F /dev/null -T', '          /usr/bin/ssh -F /dev/null -T')],
  ['7c a ProxyCommand option', (s) => inStep(s, STEP.send, '            -o LogLevel=ERROR \\', '            -o LogLevel=ERROR \\\n            -o ProxyCommand="nc %h %p" \\')],
  ['7d verbose ssh', (s) => inStep(s, STEP.ping, '-F /dev/null -T \\', '-F /dev/null -T -v \\')],
  ['7e agent forwarding', (s) => inStep(s, STEP.send, '-F /dev/null -T \\', '-F /dev/null -T -A \\')],
  ['7f known_hosts is /dev/null', (s) => inStep(s, STEP.send, '-o UserKnownHostsFile="$RUNNER_TEMP/deploy-key/known_hosts"', '-o UserKnownHostsFile=/dev/null')],
  ['7g host keys accepted on first use', (s) => inStep(s, STEP.ping, '-o StrictHostKeyChecking=yes', '-o StrictHostKeyChecking=accept-new')],
  ['7h the user ssh config is read', (s) => inStep(s, STEP.send, '          ssh -F /dev/null -T', '          ssh -T')],
  ['7i no -- before the destination', (s) => inStep(s, STEP.send, SSH_DEST_DEPLOY, SSH_DEST_DEPLOY.slice(3))],
  ['7j a KnownHostsCommand option', (s) => inStep(s, STEP.ping, '            -o LogLevel=ERROR \\', '            -o LogLevel=ERROR \\\n            -o KnownHostsCommand=/bin/true \\')],
  ['7k the key through base64', (s) => swap(s, `printf '%s\\n' "$DEPLOY_SSH_KEY" | tr -d '\\r' >`, `printf '%s\\n' "$DEPLOY_SSH_KEY" | base64 -d >`)],
  ['7l a port forward', (s) => inStep(s, STEP.send, '-F /dev/null -T \\', '-F /dev/null -T -R 9000:localhost:22 \\')],
  ['7m the global known_hosts is read', (s) => inStep(s, STEP.ping, '            -o GlobalKnownHostsFile=/dev/null \\\n', '')],
  ['7n ssh through a variable', (s) => inStep(s, STEP.send, '          ssh -F /dev/null -T', '          $SSH -F /dev/null -T')],
  ['7o ssh through eval', (s) => inStep(s, STEP.send, '          ssh -F /dev/null -T', '          eval ssh -F /dev/null -T')],
  ['7p a third ssh invocation', (s) => swap(s, '          echo "deploy key accepted"', '          ssh -o BatchMode=yes -- "$DEPLOY_USER@$DEPLOY_HOST" ping')],
  ['7q an action in the deploy job', (s) => afterStepName(s, STEP.install, '        uses: actions/checkout@v7')],
  // 8. the requests
  ['8a deploy with a trailing word', (s) => inStep(s, STEP.send, SSH_DEST_DEPLOY, `${SSH_DEST_DEPLOY} --force`)],
  ['8b deploy with a ref instead of the commit', (s) => inStep(s, STEP.send, SSH_DEST_DEPLOY, '-- "$DEPLOY_USER@$DEPLOY_HOST" deploy main')],
  ['8c a shell command as the request', (s) => inStep(s, STEP.ping, '-- "$DEPLOY_USER@$DEPLOY_HOST" ping', '-- "$DEPLOY_USER@$DEPLOY_HOST" "cat /etc/passwd"')],
  ['8d deploy with no commit', (s) => inStep(s, STEP.send, SSH_DEST_DEPLOY, '-- "$DEPLOY_USER@$DEPLOY_HOST" deploy')],
  ['8e the commit is not validated before it is sent', (s) => inStep(s, STEP.send, '[ -n "${APPROVED_SHA//[0123456789abcdef]/}" ]; then', '[ -n "" ]; then')],
  ['8f the commit is validated line by line', (s) => inStep(s, STEP.send, 'if [ "${#APPROVED_SHA}" -ne 40 ] || [ -n "${APPROVED_SHA//[0123456789abcdef]/}" ]; then', `if ! printf '%s' "$APPROVED_SHA" | grep -Eq '^[0-9a-f]{40}$'; then`)],
  ['8g the deploy ssh call followed by || true', (s) => inStep(s, STEP.send, `${SSH_DEST_DEPLOY} || rc=$?`, `${SSH_DEST_DEPLOY} || true`)],
  ['8h the deploy step always exits 0', (s) => inStep(s, STEP.send, '          exit "$rc"', '          exit 0')],
  ['8i the deploy step does not exit with the ssh code', (s) => inStep(s, STEP.send, '          exit "$rc"\n', '')],
  ['8j the deploy ssh call negated', (s) => inStep(s, STEP.send, '          ssh -F /dev/null -T', '          ! ssh -F /dev/null -T')],
  ['8k the deploy ssh call in the background', (s) => inStep(s, STEP.send, `${SSH_DEST_DEPLOY} || rc=$?`, `${SSH_DEST_DEPLOY} &`)],
  ['8l the deploy ssh call inside an if', (s) => inStep(s, STEP.send, '          ssh -F /dev/null -T', '          if true; then true; fi || ssh -F /dev/null -T')],
  ['8m the deploy step without set -e', (s) => inStep(s, STEP.send, '          set -euo pipefail\n', '          set -uo pipefail\n')],
  ['8n a lost connection counts as an answer', (s) => inStep(s, STEP.send, 'if [ "$rc" -ne 255 ]; then', 'if [ "$rc" -ne 254 ]; then')],
  ['8o answered is recorded whatever happened', (s) => inStep(s, STEP.send, 'if [ "$rc" -ne 255 ]; then', 'if true; then')],
  ['8p answered is recorded before the request is sent', (s) => inStep(s, STEP.send, '          echo "attempted=true" >> "$GITHUB_OUTPUT"\n', '          echo "attempted=true" >> "$GITHUB_OUTPUT"\n          echo "answered=true" >> "$GITHUB_OUTPUT"\n')],
  ['8q answered is never recorded', (s) => inStep(s, STEP.send, '            echo "answered=true" >> "$GITHUB_OUTPUT"\n', '            true\n')],
  ['8r only a success counts as an answer', (s) => inStep(s, STEP.send, 'if [ "$rc" -ne 255 ]; then', 'if [ "$rc" -eq 0 ]; then')],
  // 10. the runners
  ['10a the deploy job on a self-hosted runner', (s) => swap(s, "    if: github.ref == 'refs/heads/main'\n    runs-on: ubuntu-latest", "    if: github.ref == 'refs/heads/main'\n    runs-on: self-hosted")],
  ['10b the verify job on a self-hosted runner', (s) => swap(s, `    if: ${VERIFY_JOB_IF}\n    runs-on: ubuntu-latest`, `    if: ${VERIFY_JOB_IF}\n    runs-on: [self-hosted, linux]`)],
  ['10c preflight on a self-hosted runner', (s) => swap(s, '    name: Preflight (main head and CI verdict)\n    runs-on: ubuntu-latest', '    name: Preflight (main head and CI verdict)\n    runs-on: self-hosted')],
  ['10d the deploy job in a container', (s) => swap(s, '    environment: Production\n', '    environment: Production\n    container: ubuntu:24.04\n')],
  // 9. host, user and key stay where they are
  ['9a the host in the step summary', (s) => swap(s, '          echo "deploy key accepted"', '          echo "$DEPLOY_HOST" >> "$GITHUB_STEP_SUMMARY"')],
  ['9b the host in GITHUB_OUTPUT', (s) => swap(s, '          echo "attempted=true" >> "$GITHUB_OUTPUT"', '          echo "attempted=true" >> "$GITHUB_OUTPUT"\n          echo "host=$DEPLOY_HOST" >> "$GITHUB_OUTPUT"')],
  ['9c the user copied into a variable', (s) => swap(s, '          echo "deploy key accepted"', '          who="$DEPLOY_USER"\n          echo "deploy key accepted by $who"')],
  ['9d a secret as a job output', (s) => swap(s, '      attempted: ${{ steps.send.outputs.attempted }}', '      attempted: ${{ steps.send.outputs.attempted }}\n      host: ${{ secrets.DEPLOY_HOST }}')],
  ['9e the host is not masked', (s) => swap(s, '          echo "::add-mask::${DEPLOY_HOST}"\n', '')],
  ['9f the key echoed', (s) => swap(s, '          umask 077\n', '          umask 077\n          echo "$DEPLOY_SSH_KEY"\n')],
  ['9g the key in the verify job', (s) => inStep(s, STEP.health, '          DEPLOY_RESULT: ${{ needs.deploy.result }}', '          DEPLOY_RESULT: ${{ needs.deploy.result }}\n          DEPLOY_SSH_KEY: ${{ secrets.DEPLOY_SSH_KEY }}')],
  ['9h an expression in a script', (s) => swap(s, '          echo "deploy key accepted"', '          echo "accepted for ${{ secrets.DEPLOY_USER }}"')],
  ['9i a file written outside the key directory', (s) => swap(s, '          umask 077\n', '          umask 077\n          printf \'%s\\n\' "$DEPLOY_SSH_KEY" > "$RUNNER_TEMP/copy"\n')],
  // round 1 properties, kept
  ['R1 a write permission', (s) => swap(s, '  actions: read\n', '  actions: read\n  deployments: write\n')],
  ['R2 checks: read comes back', (s) => swap(s, '  actions: read\n', '  actions: read\n  checks: read\n')],
  ['R3 the environment moved to preflight', (s) => swap(s, '    environment: Production\n', '').replace('    timeout-minutes: 5\n', '    timeout-minutes: 5\n    environment: Production\n')],
  ['R4 no environment at all', (s) => swap(s, '    environment: Production\n', '')],
  ['R5 a newer run cancels a deploy in progress', (s) => swap(s, '  cancel-in-progress: false', '  cancel-in-progress: true')],
  ['R6 shell tracing', (s) => swap(s, '          umask 077\n', '          set -x\n          umask 077\n')],
  ['R7 the deploy job no longer conditioned on main', (s) => swap(s, `    if: ${DEPLOY_JOB_IF}\n`, '')],
  ['R8 the ref check refuses nothing', (s) => swap(s, 'if [ "$RUN_REF" != "refs/heads/main" ]; then', 'if [ "$RUN_REF" = "" ]; then')],
  ['R9 the ping answer is not checked', (s) => swap(s, 'if [ "$answer" != "deploy-key-ok" ]; then', 'if [ "$answer" = "refused" ]; then')],
  ['R10 the re-check step removed after the ping', (s) => {
    const start = s.indexOf(`      - name: ${STEP.recheck}\n`);
    const end = s.indexOf(`      - name: ${STEP.send}\n`);
    assert.ok(start > 0 && end > start, 'mutation: the re-check step precedes the deploy step');
    return s.slice(0, start) + s.slice(end);
  }],
  ['R11 checkout keeps its credentials (verify)', (s) => inJob(s, 'verify', '          persist-credentials: false', '          persist-credentials: true')],
  ['R11b checkout keeps its credentials (preflight)', (s) => inJob(s, 'preflight', '          persist-credentials: false', '          persist-credentials: true')],
  ['R12 a third-party action in verify', (s) => inJob(s, 'verify', '      - uses: actions/checkout@v7\n', '      - uses: someone/checkout@main\n')],
  ['R12b a third-party action in preflight', (s) => inJob(s, 'preflight', '      - uses: actions/checkout@v7\n', '      - uses: someone/checkout@main\n')],
  ['R13 the Production environment protection check removed from preflight', (s) => {
    const start = s.indexOf(`      - name: ${STEP.prodEnv}\n`);
    const end = s.indexOf('\n  deploy:\n');
    assert.ok(start > 0 && end > start, 'mutation: Production env check precedes deploy job');
    return s.slice(0, start) + s.slice(end);
  }],
  ['R14 the Production environment protection check removed from deploy', (s) => {
    const deployIdx = s.indexOf('\n  deploy:\n');
    const start = s.indexOf(`      - name: ${STEP.prodEnv}\n`, deployIdx);
    const end = s.indexOf(`      - name: ${STEP.install}\n`, start);
    assert.ok(deployIdx > 0 && start > deployIdx && end > start, 'mutation: deploy Production env check precedes install step');
    return s.slice(0, start) + s.slice(end);
  }],
  ['R15 preflight drops pinned actions/setup-node', (s) => inJob(s, 'preflight', '      - uses: actions/setup-node@v7\n        with:\n          node-version-file: .nvmrc\n\n', '')],
];

/** The ids of the cases a workflow/gate source fails; with `first`, only the first found (cheap cases are tried first). */
function violations(source, { first = false, gateSource = readGateSource() } = {}) {
  let ctx;
  try {
    ctx = parseSource(source, gateSource);
  } catch {
    return ['parse'];
  }
  const ordered = first
    ? [
        ...CASES.filter((c) => !RUNS_SCRIPTS.has(c.id)),
        ...CASES.filter((c) => RUNS_SCRIPTS.has(c.id) && c.id !== 'DPA-17'),
        ...CASES.filter((c) => c.id === 'DPA-17'),
      ]
    : CASES;
  const failed = [];
  for (const c of ordered) {
    try {
      c.fn(ctx);
    } catch {
      failed.push(c.id);
      if (first) break;
    }
  }
  return failed;
}

// ---------------------------------------------------------------------------

if (!isMainThread && workerData?.kind === 'dpa-m-worker') {
  const { source, gateSource, indices } = workerData;
  const results = [];
  for (const idx of indices) {
    const [name, mutate, target = 'workflow'] = MUTATIONS[idx];
    if (target === 'gate') {
      const mutatedGate = mutate(gateSource);
      const unchanged = mutatedGate === gateSource;
      const caught = unchanged ? [] : violations(source, { first: true, gateSource: mutatedGate });
      results.push({ idx, name, unchanged, firstCaught: caught[0] ?? null });
    } else {
      const mutated = mutate(source);
      const unchanged = mutated === source;
      const caught = unchanged ? [] : violations(mutated, { first: true, gateSource });
      results.push({ idx, name, unchanged, firstCaught: caught[0] ?? null });
    }
  }
  parentPort.postMessage(results);
}

if (isMainThread) {
  describe('V1-FU-DEPLOY-ON-APPROVAL: deploy-production.yml contract', () => {
    for (const c of CASES) {
      it(`[${c.id}] ${c.title}`, () => c.fn(loadWorkflow()));
    }

    it('[DPA-M] every listed weakening of the workflow fails the contract', async () => {
      const { source, gateSource } = loadWorkflow();
      assert.deepEqual(violations(source, { gateSource }), [], 'control: the workflow as written fails no case');
      assert.ok(MUTATIONS.length >= 100, 'control: the table is not empty');

      // Distribute all MUTATIONS indices round-robin across worker threads so
      // slow verify-script mutations spread evenly across available CPU cores.
      const cpuCount = typeof os.availableParallelism === 'function' ? os.availableParallelism() : 4;
      const workerCount = Math.max(1, Math.min(cpuCount, 6, MUTATIONS.length));
      const buckets = Array.from({ length: workerCount }, () => []);
      for (let i = 0; i < MUTATIONS.length; i += 1) {
        buckets[i % workerCount].push(i);
      }

      const selfUrl = new URL(import.meta.url);
      const workerResults = await Promise.all(
        buckets.map(
          (indices) =>
            new Promise((resolve, reject) => {
              const w = new Worker(selfUrl, {
                workerData: { kind: 'dpa-m-worker', source, gateSource, indices },
              });
              let payload = null;
              w.on('message', (msg) => {
                payload = msg;
              });
              w.on('error', reject);
              w.on('exit', (code) => {
                if (code !== 0) reject(new Error(`dpa-m worker exited with code ${code}`));
                else if (!Array.isArray(payload)) reject(new Error('dpa-m worker returned no results'));
                else resolve(payload);
              });
            }),
        ),
      );

      const flat = workerResults.flat().sort((a, b) => a.idx - b.idx);
      assert.equal(flat.length, MUTATIONS.length, 'control: every mutation must be accounted for');
      const seen = new Set();
      const survived = [];
      for (const r of flat) {
        assert.ok(!seen.has(r.idx), `control: duplicate mutation index ${r.idx}`);
        seen.add(r.idx);
        assert.equal(r.unchanged, false, `mutation '${r.name}' changed nothing`);
        if (process.env.DPA_MUTATION_REPORT === '1') {
          console.log(`mutation ${r.name} => ${r.firstCaught ?? 'SURVIVED'}`);
        }
        if (r.firstCaught === null) survived.push(r.name);
      }
      assert.equal(seen.size, MUTATIONS.length, 'control: every mutation index 0..N-1 executed');
      assert.deepEqual(survived, [], 'these weakenings pass every case');
    });
  });

  describe('FU-L-002 (SETTINGS-EXPECTED): ruleset pin and Production environment preflight', () => {
    const validEnv = () => ({
      name: 'Production',
      can_admins_bypass: false,
      protection_rules: [
        {
          id: 1,
          type: 'required_reviewers',
          reviewers: [{ type: 'User', reviewer: { id: 1, login: 'owner-redacted' } }],
        },
        { id: 2, type: 'branch_policy' },
      ],
      deployment_branch_policy: {
        protected_branches: false,
        custom_branch_policies: true,
      },
    });
    const validPolicies = () => ({
      total_count: 1,
      branch_policies: [{ id: 10, name: 'main', type: 'branch' }],
    });
    const cleanLiveRulesFrom = (expected) => [
      {
        type: 'required_status_checks',
        parameters: {
          required_status_checks: expected.ruleset.required_status_checks.map((c) => ({
            context: c.context,
            integration_id: c.integration_id,
          })),
        },
      },
      {
        type: 'code_scanning',
        parameters: {
          code_scanning_tools: [expected.ruleset.code_scanning],
        },
      },
      {
        type: 'pull_request',
        parameters: expected.ruleset.pull_request,
      },
      {
        type: 'merge_queue',
        parameters: expected.ruleset.merge_queue,
      },
    ];

    it('[SE-01] offline check pins the exact 7 required contexts (app 15368) and catches renamed jobs, glob/negated branches, types, and inline pull_request mappings', () => {
      const expected = loadSettingsExpected(ROOT);
      assert.deepEqual(
        expected.ruleset.required_status_checks.map((c) => [c.context, c.integration_id]),
        [
          ['CI verdict (gating jobs)', 15368],
          ['Windows worker proof', 15368],
          ['Portable proof (ubuntu)', 15368],
          ['agent-control', 15368],
          ['Native dynamic security proof', 15368],
          ['Native DAST evaluator spec', 15368],
          ['Threshold resolver tests', 15368],
        ],
        'settings-expected.json must pin the exact seven required contexts with GitHub Actions app id 15368',
      );
      const wfPaths = [...new Set(expected.ruleset.required_status_checks.map((c) => c.workflow))];
      const workflows = wfPaths.map((rel) => ({
        path: rel,
        source: fs.readFileSync(path.join(ROOT, rel), 'utf8'),
      }));
      assert.deepEqual(validateExpectedContextsAgainstWorkflows(expected, workflows), []);

      // Negative control 1: renaming the verdict job name in ci-cd.yml must fail offline validation.
      const renamedVerdict = workflows.map((w) =>
        w.path === CI_REL
          ? { ...w, source: w.source.replace(`name: ${GATE_NAME}`, 'name: CI verdict (renamed)') }
          : w,
      );
      assert.ok(
        validateExpectedContextsAgainstWorkflows(expected, renamedVerdict).some((v) => v.includes(GATE_NAME)),
        'renaming ci-verdict must fail offline pin check',
      );

      // Negative control 2: overriding an ID-named job (`agent-control`) with `name: Renamed control` stops emitting `agent-control`.
      const overriddenAgentControl = workflows.map((w) =>
        w.path === '.github/workflows/agent-control-gate.yml'
          ? { ...w, source: w.source.replace(/(\n  agent-control:\n)/, '$1    name: Renamed control\n') }
          : w,
      );
      assert.ok(
        validateExpectedContextsAgainstWorkflows(expected, overriddenAgentControl).some((v) => v.includes('agent-control')),
        'adding overriding name: on agent-control must fail offline pin check',
      );

      // Negative controls 3-8: branches-ignore glob (`m*`), negated branches (`['**', '!main']`),
      // restricted `types: [opened]`, inline `{paths: ['apps/**']}`, inline `{branches: [develop]}`,
      // and missing `pull_request` trigger must all fail offline validation.
      const badTriggerCases = [
        ['branches-ignore: [main]', 'on:\n  pull_request:\n    branches-ignore: [main]\njobs:\n  agent-control:\n    runs-on: ubuntu-latest\n', 'excludes main'],
        ['branches-ignore glob m*', "on:\n  pull_request:\n    branches-ignore: ['m*']\njobs:\n  agent-control:\n    runs-on: ubuntu-latest\n", 'excludes main'],
        ['ordered negation ** + !main', "on:\n  pull_request:\n    branches: ['**', '!main']\njobs:\n  agent-control:\n    runs-on: ubuntu-latest\n", 'excludes main'],
        ['restricted types: [opened]', 'on:\n  pull_request:\n    types: [opened]\njobs:\n  agent-control:\n    runs-on: ubuntu-latest\n', 'excludes main'],
        ['inline pull_request paths', "on:\n  pull_request: {paths: ['apps/**']}\njobs:\n  agent-control:\n    runs-on: ubuntu-latest\n", 'paths or excludes main'],
        ['inline pull_request branches', 'on:\n  pull_request: {branches: [develop]}\njobs:\n  agent-control:\n    runs-on: ubuntu-latest\n', 'excludes main'],
        ['missing pull_request trigger', 'on:\n  push:\n    branches: [main]\njobs:\n  agent-control:\n    runs-on: ubuntu-latest\n', 'pull_request trigger'],
        ['branches-ignore with comment + indentless list item', 'on:\n  pull_request:\n    branches-ignore: # reason\n    - main\njobs:\n  agent-control:\n    runs-on: ubuntu-latest\n', 'excludes main'],
        ['branches-ignore list item with inline comment', 'on:\n  pull_request:\n    branches-ignore:\n      - main # skip main\njobs:\n  agent-control:\n    runs-on: ubuntu-latest\n', 'excludes main'],
        ['quoted "paths" key', 'on:\n  pull_request:\n    "paths":\n      - apps/**\njobs:\n  agent-control:\n    runs-on: ubuntu-latest\n', 'paths or excludes main'],
        ['character class branches-ignore [m]ain', "on:\n  pull_request:\n    branches-ignore: ['[m]ain']\njobs:\n  agent-control:\n    runs-on: ubuntu-latest\n", 'excludes main'],
        ['unsupported ? glob in branches', "on:\n  pull_request:\n    branches: ['m?ain']\njobs:\n  agent-control:\n    runs-on: ubuntu-latest\n", 'excludes main'],
        ['unsupported + glob in branches-ignore', "on:\n  pull_request:\n    branches-ignore: ['m+ain']\njobs:\n  agent-control:\n    runs-on: ubuntu-latest\n", 'excludes main'],
        ['unrecognized block key under pull_request', 'on:\n  pull_request:\n    custom-filter: true\njobs:\n  agent-control:\n    runs-on: ubuntu-latest\n', 'excludes main'],
      ];
      for (const [label, badSource, expectedSubstr] of badTriggerCases) {
        const mutated = workflows.map((w) =>
          w.path === '.github/workflows/agent-control-gate.yml' ? { ...w, source: badSource } : w,
        );
        assert.ok(
          validateExpectedContextsAgainstWorkflows(expected, mutated).some((v) => v.includes(expectedSubstr)),
          `${label}: must fail offline pin check (${expectedSubstr})`,
        );
      }
    });

    it('[SE-02] preflight AND deploy Production protection steps pass on valid env, run before deploy secrets, and never print reviewer logins (D-24)', () => {
      const { wf } = loadWorkflow();
      const deploySteps = job(wf, 'deploy').steps;
      const prodIdx = deploySteps.findIndex((st) => st.name === STEP.prodEnv);
      const installIdx = deploySteps.findIndex((st) => st.name === STEP.install);
      assert.ok(prodIdx >= 0 && prodIdx < installIdx, 'deploy job must revalidate Production protections before installing deploy secrets');

      for (const jobId of ['preflight', 'deploy']) {
        const s = step(wf, jobId, STEP.prodEnv);
        const res = runScript(runOf(s), {
          cwd: ROOT,
          env: { GH_TOKEN: 'stub', REPO: 'owner/repo' },
          routes: [
            ['environments/Production/deployment-branch-policies', validPolicies()],
            ['environments/Production', validEnv()],
          ],
        });
        passed(res, `${jobId}: valid Production environment protections`);
        assert.doesNotMatch(res.out, /owner-redacted/, `D-24 (${jobId}): output must never leak reviewer identities`);
        assert.deepEqual(res.ghLog, [
          'repos/owner/repo/environments/Production',
          'repos/owner/repo/environments/Production/deployment-branch-policies',
        ]);
      }
    });

    it('[SE-03] preflight AND deploy Production protection steps fail closed on bypass, zero reviewers, wrong branches, or gh error', () => {
      const { wf } = loadWorkflow();
      const badCases = [
        ['can_admins_bypass=true', { ...validEnv(), can_admins_bypass: true }, validPolicies()],
        ['zero required reviewers', { ...validEnv(), protection_rules: [{ id: 1, type: 'required_reviewers', reviewers: [] }] }, validPolicies()],
        ['protected_branches=true', { ...validEnv(), deployment_branch_policy: { protected_branches: true, custom_branch_policies: true } }, validPolicies()],
        ['extra branch policy', validEnv(), { total_count: 2, branch_policies: [{ id: 1, name: 'main', type: 'branch' }, { id: 2, name: 'staging', type: 'branch' }] }],
        ['tag policy allowed', validEnv(), { total_count: 2, branch_policies: [{ id: 1, name: 'main', type: 'branch' }, { id: 2, name: 'v*', type: 'tag' }] }],
        ['gh api 500 on env read', null, validPolicies()],
        ['gh api 500 on branch policies read', validEnv(), null],
      ];
      for (const jobId of ['preflight', 'deploy']) {
        const s = step(wf, jobId, STEP.prodEnv);
        for (const [label, envPayload, policiesPayload] of badCases) {
          const res = runScript(runOf(s), {
            cwd: ROOT,
            env: { GH_TOKEN: 'stub', REPO: 'owner/repo' },
            routes: [
              ['environments/Production/deployment-branch-policies', policiesPayload],
              ['environments/Production', envPayload],
            ],
          });
          refused(res, `${jobId}: ${label}`);
        }
      }
    });

    it('[SE-04] pipeline-watch W3 detects live main ruleset drift in both directions and aggregates overlapping rulesets accurately', () => {
      const expected = loadSettingsExpected(ROOT);
      const cleanLiveRules = cleanLiveRulesFrom(expected);
      const okOut = findings({
        now: '2026-12-21T00:00:00Z',
        rules: { expected, liveRules: cleanLiveRules },
      });
      assert.deepEqual(okOut.findings, [], 'matching live ruleset must emit zero W3 drift findings');

      // Overlapping org + repo rulesets: earlier code_scanning rule for another tool + later CodeQL rule,
      // and earlier lenient PR rule + stricter repo PR rule -> effective aggregate matches expected with 0 drift!
      const multiRulesetClean = [
        cleanLiveRules[0],
        {
          type: 'code_scanning',
          parameters: { code_scanning_tools: [{ tool: 'OtherScanner', security_alerts_threshold: 'all', alerts_threshold: 'all' }] },
        },
        cleanLiveRules[1],
        {
          type: 'pull_request',
          parameters: { required_review_thread_resolution: false, allowed_merge_methods: ['merge', 'squash'] },
        },
        cleanLiveRules[2],
        cleanLiveRules[3],
      ];
      assert.deepEqual(
        findings({ now: '2026-12-21T00:00:00Z', rules: { expected, liveRules: multiRulesetClean } }).findings,
        [],
        'effective aggregate across multiple rulesets satisfying expected pins must emit zero drift',
      );

      // Overlapping ruleset adding a rogue integration_id (99999) for an already-pinned context MUST report drift!
      const conflictingAppRules = [
        {
          type: 'required_status_checks',
          parameters: { required_status_checks: [{ context: 'agent-control', integration_id: 99999 }] },
        },
        ...cleanLiveRules,
      ];
      const conflictOut = findings({
        now: '2026-12-21T00:00:00Z',
        rules: { expected, liveRules: conflictingAppRules },
      });
      assert.ok(
        conflictOut.findings.some((f) => f.rule === 'W3' && f.kind === 'ruleset-drift' && f.context === 'agent-control' && f.message.includes('99999')),
        'overlapping ruleset requiring rogue integration_id 99999 must be reported as drift',
      );

      // Overlapping CodeQL rulesets: pinned high_or_higher/errors + stricter all/all MUST report drift,
      // while pinned high_or_higher/errors + looser critical/none preserves effective threshold cleanly.
      const stricterCodeqlRules = [
        ...cleanLiveRules,
        {
          type: 'code_scanning',
          parameters: {
            code_scanning_tools: [{ tool: 'CodeQL', security_alerts_threshold: 'all', alerts_threshold: 'all' }],
          },
        },
      ];
      const stricterCodeqlOut = findings({
        now: '2026-12-21T00:00:00Z',
        rules: { expected, liveRules: stricterCodeqlRules },
      });
      assert.ok(
        stricterCodeqlOut.findings.some(
          (f) => f.rule === 'W3' && f.kind === 'ruleset-drift' && f.context === 'code_scanning' && f.message.includes('all/all'),
        ),
        'overlapping stricter CodeQL threshold (all/all) must report effective threshold drift',
      );
      const looserCodeqlRules = [
        ...cleanLiveRules,
        {
          type: 'code_scanning',
          parameters: {
            code_scanning_tools: [{ tool: 'CodeQL', security_alerts_threshold: 'critical', alerts_threshold: 'none' }],
          },
        },
      ];
      assert.deepEqual(
        findings({ now: '2026-12-21T00:00:00Z', rules: { expected, liveRules: looserCodeqlRules } }).findings,
        [],
        'overlapping looser CodeQL threshold must not trigger false drift when effective threshold matches pin',
      );

      // Mutate integration_id, remove one required check, add an unexpected extra live check, remove CodeQL, disable thread resolution, switch merge method
      const driftedLiveRules = [
        {
          type: 'required_status_checks',
          parameters: {
            required_status_checks: [
              ...expected.ruleset.required_status_checks
                .slice(1)
                .map((c, idx) => ({
                  context: c.context,
                  integration_id: idx === 0 ? 99999 : c.integration_id,
                })),
              { context: 'Unpinned Orphan Check', integration_id: 15368 },
            ],
          },
        },
        {
          type: 'pull_request',
          parameters: { required_review_thread_resolution: false, allowed_merge_methods: ['squash'] },
        },
        {
          type: 'merge_queue',
          parameters: { merge_method: 'SQUASH', check_response_timeout_minutes: 30 },
        },
      ];
      const driftedOut = findings({
        now: '2026-12-21T00:00:00Z',
        rules: { expected, liveRules: driftedLiveRules },
      });
      const driftKinds = driftedOut.findings.filter((f) => f.rule === 'W3' && f.kind === 'ruleset-drift');
      assert.ok(driftKinds.length >= 7, `expected >= 7 ruleset-drift findings, got ${driftKinds.length}`);
      assert.ok(driftKinds.some((f) => f.context === expected.ruleset.required_status_checks[0].context));
      assert.ok(driftKinds.some((f) => f.context === expected.ruleset.required_status_checks[1].context && f.message.includes('integration_id')));
      assert.ok(driftKinds.some((f) => f.context === 'Unpinned Orphan Check' && f.message.includes('unexpected extra')));
      assert.ok(driftKinds.some((f) => f.context === 'code_scanning'));
      assert.ok(driftKinds.some((f) => f.context === 'pull_request'));
      assert.ok(driftKinds.some((f) => f.context === 'merge_queue'));
    });

    it('[SE-05] pipeline-watch.mjs CLI paginates live rulesets, flags missing workflows, and exits non-zero on drift or read errors', () => {
      const expected = loadSettingsExpected(ROOT);
      const cleanLive = cleanLiveRulesFrom(expected);

      // 1) Clean live ruleset across two paginated pages -> exit 0, 0 findings via real CLI invocation
      const pagedClean = [cleanLive.slice(0, 2), cleanLive.slice(2)];
      const cleanRes = runScript('node scripts/ci/pipeline-watch.mjs --repo owner/repo', {
        cwd: ROOT,
        env: { GITHUB_TOKEN: 'stub' },
        routes: [['repos/owner/repo/rules/branches/main', pagedClean]],
      });
      passed(cleanRes, 'pipeline-watch CLI with paginated clean live ruleset');
      const cleanParsed = JSON.parse(cleanRes.out);
      assert.deepEqual(cleanParsed.findings, []);
      assert.deepEqual(cleanRes.ghLog, ['repos/owner/repo/rules/branches/main']);

      // 2) Drifted live ruleset -> reports W3 ruleset-drift AND exits non-zero so scheduled workflow fails visibly
      const driftedLive = cleanLive.filter((r) => r.type !== 'code_scanning');
      const driftedRes = runScript('node scripts/ci/pipeline-watch.mjs --repo owner/repo', {
        cwd: ROOT,
        env: { GITHUB_TOKEN: 'stub' },
        routes: [['repos/owner/repo/rules/branches/main', driftedLive]],
      });
      refused(driftedRes, 'pipeline-watch CLI exits non-zero on drifted live ruleset');
      const driftedParsed = JSON.parse(driftedRes.out);
      assert.ok(
        driftedParsed.findings.some((f) => f.rule === 'W3' && f.kind === 'ruleset-drift' && f.context === 'code_scanning'),
        `expected code_scanning drift finding, got ${JSON.stringify(driftedParsed.findings)}`,
      );

      // 3) gh api failure or malformed non-array response -> reports W3 ruleset-read-error AND exits non-zero
      for (const [label, payload] of [['gh api 500', null], ['malformed object payload', { message: 'Not Found' }]]) {
        const errRes = runScript('node scripts/ci/pipeline-watch.mjs --repo owner/repo', {
          cwd: ROOT,
          env: { GITHUB_TOKEN: 'stub' },
          routes: [['repos/owner/repo/rules/branches/main', payload]],
        });
        refused(errRes, `pipeline-watch CLI exits non-zero on read error (${label})`);
        const errParsed = JSON.parse(errRes.out);
        assert.ok(
          errParsed.findings.some((f) => f.rule === 'W3' && f.kind === 'ruleset-read-error'),
          `${label}: expected W3 ruleset-read-error, got ${JSON.stringify(errParsed.findings)}`,
        );
      }

      // 4) Missing required workflow file -> emits W3 missing-required-workflow finding (never silently drops)
      const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'pw-missing-wf-'));
      try {
        fs.mkdirSync(path.join(tmpRoot, '.github'), { recursive: true });
        fs.writeFileSync(path.join(tmpRoot, '.github/settings-expected.json'), JSON.stringify(expected));
        const missingOut = runPipelineWatchCli({
          repository: 'owner/repo',
          root: tmpRoot,
          nowIso: '2026-12-21T00:00:00Z',
          execGh: () => cleanLive,
        });
        assert.ok(
          missingOut.findings.some((f) => f.rule === 'W3' && f.kind === 'missing-required-workflow' && f.context === '.github/workflows/ci-cd.yml'),
          `expected missing-required-workflow finding, got ${JSON.stringify(missingOut.findings)}`,
        );
      } finally {
        fs.rmSync(tmpRoot, { recursive: true, force: true });
      }
    });
  });
}
