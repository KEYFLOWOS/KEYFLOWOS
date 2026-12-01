/**
 * scripts/deploy-by-key.sh: what the production deploy key may do.
 *
 * WHY: the key held by .github/workflows/deploy-production.yml is bound on
 * the server to a forced command. That command is this script, so this script
 * is the whole of what a holder of the key can make the server do. It must
 * accept two requests and nothing else, deploy only the approved commit, not
 * die with the connection, and keep the build output off a public log.
 *
 * HOW: each case runs the REAL scripts/deploy-by-key.sh, copied into a
 * scratch tree next to a stand-in scripts/deploy.sh that records how it was
 * called, prints headings, noise and a result line, optionally waits for a
 * release file, and exits with a chosen code. SSH_ORIGINAL_COMMAND carries
 * the request, as sshd passes it. DEPLOY_LOG_DIR keeps the log in the scratch
 * directory. No network, no ssh, no docker.
 *
 *   DBK-P*  `ping` answers deploy-key-ok and starts nothing.
 *   DBK-D*  `deploy <40 hex>` runs scripts/deploy.sh main once, with
 *           DEPLOY_EXPECT_SHA set to that commit and DEPLOY_SKIP_CI_CHECK and
 *           DEPLOY_REEXEC removed; the exit code is deploy.sh's; the client
 *           sees only the step headings, the FAILED line and the result; the
 *           full output is in a 0600 file in a 0700 directory.
 *   DBK-R*  everything else is `refused`, exit 1, with nothing started and
 *           nothing evaluated: malformed commits, extra words, shell
 *           metacharacters, command substitutions, newlines, an empty or
 *           absent request, arguments on the command line.
 *   DBK-L*  a second deploy while one is running is refused with a message
 *           and does not start; a ping still answers.
 *   DBK-S*  the deploy outlives the connection: with the client gone, it
 *           still runs to its end and records its result.
 *   DBK-F*  the file is shaped so bash never reads a copy replaced under it,
 *           and holds no eval.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = fileURLToPath(new URL('../..', import.meta.url));
const WRAPPER = join(REPO_ROOT, 'scripts', 'deploy-by-key.sh');
const SHA = '0123456789abcdef0123456789abcdef01234567';
const SHORT = SHA.slice(0, 12);
const NOISE = 'build-noise-that-must-stay-on-the-server';

/**
 * Stand-in for scripts/deploy.sh. Records one line per call, prints what the
 * real one prints (headings and result in the same escape sequences), waits
 * for $STATE/release when $STATE/hold exists, exits with $STATE/rc (default 0).
 */
const STUB_DEPLOY_SH = `#!/usr/bin/env bash
STATE="$(cd "$(dirname "\${BASH_SOURCE[0]}")/../.." && pwd)/state"
printf 'args=%s expect=%s skip=%s reexec=%s cwd=%s\\n' "$*" "\${DEPLOY_EXPECT_SHA-unset}" "\${DEPLOY_SKIP_CI_CHECK-unset}" "\${DEPLOY_REEXEC-unset}" "$PWD" >> "$STATE/calls"
printf '\\n\\033[1m==> %s\\033[0m\\n' "Preflight"
printf '${NOISE} POSTGRES_PASSWORD=not-a-real-value\\n'
printf '  ==> an indented line is not a heading\\n'
printf '#12 [build 4/9] RUN pnpm install ==> not a heading either\\n'
if [ -e "$STATE/hold" ]; then
  : > "$STATE/started"
  while [ ! -e "$STATE/release" ]; do sleep 0.05; done
fi
printf '\\n\\033[1m==> %s\\033[0m\\n' "Building api web"
rc="$(cat "$STATE/rc" 2>/dev/null || echo 0)"
if [ "$rc" = "0" ]; then
  printf '\\n\\033[32mDEPLOYED — /healthz reports %s, status ok, API reachable: what we just built.\\033[0m\\n' "\${DEPLOY_EXPECT_SHA:0:12}"
  printf 'Rollback, if something surfaces later:\\n  docker tag keyflowos-api:rollback keyflowos-api:latest\\n'
else
  printf '\\n\\033[31mFAILED: %s\\033[0m\\n' "the stand-in was told to fail" >&2
  printf '     second line of the failure, with detail\\n' >&2
fi
: > "$STATE/finished"
exit "$rc"
`;

function sandbox() {
  assert.ok(existsSync(WRAPPER), 'scripts/deploy-by-key.sh must exist');
  const dir = mkdtempSync(join(tmpdir(), 'deploy-by-key-'));
  const root = join(dir, 'checkout');
  const state = join(dir, 'state');
  const logs = join(dir, 'logs');
  mkdirSync(join(root, 'scripts'), { recursive: true });
  mkdirSync(state);
  copyFileSync(WRAPPER, join(root, 'scripts', 'deploy-by-key.sh'));
  chmodSync(join(root, 'scripts', 'deploy-by-key.sh'), 0o755);
  writeFileSync(join(root, 'scripts', 'deploy.sh'), STUB_DEPLOY_SH, { mode: 0o755 });
  return { dir, root, state, logs, wrapper: join(root, 'scripts', 'deploy-by-key.sh') };
}

function envFor(sb, request, extra = {}) {
  const env = { PATH: process.env.PATH, HOME: sb.dir, DEPLOY_LOG_DIR: sb.logs, ...extra };
  if (request !== undefined) env.SSH_ORIGINAL_COMMAND = request;
  return env;
}

/** Runs the wrapper to its end, as sshd would: no arguments, the request in SSH_ORIGINAL_COMMAND. */
function request(sb, req, { env = {}, args = [], cwd = sb.dir } = {}) {
  const r = spawnSync('bash', [sb.wrapper, ...args], { cwd, encoding: 'utf8', env: envFor(sb, req, env), timeout: 60_000 });
  return { code: r.status, signal: r.signal, stdout: r.stdout ?? '', stderr: r.stderr ?? '', out: `${r.stdout ?? ''}${r.stderr ?? ''}` };
}

/** Starts the wrapper and returns at once; `done` resolves when it ends. */
function start(sb, req) {
  const child = spawn('bash', [sb.wrapper], { cwd: sb.dir, env: envFor(sb, req), stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  child.stdout.setEncoding('utf8').on('data', (s) => (out += s));
  child.stderr.setEncoding('utf8').on('data', (s) => (out += s));
  const done = new Promise((resolve) => child.once('close', (code, signal) => resolve({ code, signal, out })));
  return { child, done };
}

async function until(what, predicate, ms = 20_000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (predicate()) return;
    await new Promise((r) => setTimeout(r, 25));
  }
  assert.fail(`timed out waiting for ${what}`);
}

const calls = (sb) => (existsSync(join(sb.state, 'calls')) ? readFileSync(join(sb.state, 'calls'), 'utf8').split('\n').filter(Boolean) : []);
const logFiles = (sb) => (existsSync(sb.logs) ? readdirSync(sb.logs).filter((f) => f.endsWith('.log')) : []);
const mode = (f) => (statSync(f).mode & 0o777).toString(8);

async function withSandbox(fn) {
  const sb = sandbox();
  try {
    return await fn(sb);
  } finally {
    // Let a held stand-in end before its directory goes.
    if (existsSync(join(sb.state, 'hold'))) writeFileSync(join(sb.state, 'release'), '');
    rmSync(sb.dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  }
}

function assertRefused(sb, result, why) {
  assert.equal(result.code, 1, `${why}: exit 1 expected\n${result.out}`);
  assert.equal(result.stdout, 'refused\n', `${why}: the answer is the one word`);
  assert.equal(result.stderr, '', `${why}: nothing on stderr (no shell error, nothing evaluated)`);
  assert.deepEqual(calls(sb), [], `${why}: deploy.sh must not be called`);
  assert.ok(!existsSync(sb.logs), `${why}: no log directory is created for a refused request`);
}

// ---------------------------------------------------------------------------

test('[DBK-P1] ping answers deploy-key-ok and starts nothing', () =>
  withSandbox((sb) => {
    const r = request(sb, 'ping');
    assert.equal(r.code, 0, r.out);
    assert.equal(r.stdout, 'deploy-key-ok\n');
    assert.equal(r.stderr, '');
    assert.deepEqual(calls(sb), []);
    assert.ok(!existsSync(sb.logs));
  }));

test('[DBK-D1] deploy <sha> runs scripts/deploy.sh main once, with DEPLOY_EXPECT_SHA, from the checkout', () =>
  withSandbox((sb) => {
    const r = request(sb, `deploy ${SHA}`);
    assert.equal(r.code, 0, r.out);
    assert.deepEqual(calls(sb), [`args=main expect=${SHA} skip=unset reexec=unset cwd=${sb.root}`]);
  }));

test('[DBK-D2] the client sees only the headings and the result; the full output stays in a 0600 log', () =>
  withSandbox((sb) => {
    const r = request(sb, `deploy ${SHA}`);
    assert.equal(r.code, 0, r.out);
    const shown = r.stdout.split('\n').filter(Boolean);
    assert.equal(shown.length, 5, r.stdout);
    assert.match(shown[0], new RegExp(`^deploy-by-key: deploying ${SHORT}\\. Full output stays on the server: .*\\.log$`));
    assert.deepEqual(shown.slice(1, 4), ['==> Preflight', '==> Building api web', `DEPLOYED — /healthz reports ${SHORT}, status ok, API reachable: what we just built.`]);
    assert.equal(shown[4], `deploy-by-key: OK. scripts/deploy.sh main exited 0 for ${SHORT}.`);
    assert.equal(r.stderr, '');
    assert.ok(!r.out.includes(NOISE), 'build output must not reach the client');
    assert.ok(!r.out.includes('POSTGRES_PASSWORD'), 'build output must not reach the client');
    assert.ok(!r.out.includes('not a heading'), 'only lines that START with ==> are headings');
    assert.ok(!r.out.includes('\u001b'), 'no escape sequences reach the client');
    assert.ok(!r.out.includes('docker tag'), 'the rollback text stays on the server');

    const files = logFiles(sb);
    assert.equal(files.length, 1, `one log per deploy: ${files}`);
    assert.match(files[0], new RegExp(`^deploy-\\d{8}T\\d{6}Z-${SHORT}-\\d+\\.log$`));
    const log = join(sb.logs, files[0]);
    assert.ok(shown[0].endsWith(log), 'the client is told the name of the log file');
    assert.equal(mode(log), '600', 'the log is owner-only');
    assert.equal(mode(sb.logs), '700', 'the log directory is owner-only');
    const full = readFileSync(log, 'utf8');
    assert.ok(full.includes(NOISE) && full.includes('docker tag') && full.includes('==> Preflight'), 'the log holds the full output');
    assert.match(full, /deploy-by-key: scripts\/deploy\.sh main exited 0\n$/);
  }));

test('[DBK-D3] the exit code is deploy.sh\'s, and its FAILED line (stderr included) reaches the client', () =>
  withSandbox((sb) => {
    for (const rc of [1, 7]) {
      writeFileSync(join(sb.state, 'rc'), `${rc}\n`);
      const r = request(sb, `deploy ${SHA}`);
      assert.equal(r.code, rc, r.out);
      assert.match(r.stdout, /^FAILED: the stand-in was told to fail$/m);
      assert.ok(!r.stdout.includes('second line of the failure'), 'only the FAILED line itself');
      assert.match(r.stdout, new RegExp(`deploy-by-key: FAILED\\. scripts/deploy\\.sh main exited ${rc} for ${SHORT}\\. See .*\\.log on the server\\.\\n$`));
      assert.doesNotMatch(r.stdout, /DEPLOYED/);
    }
    assert.equal(calls(sb).length, 2);
    assert.equal(logFiles(sb).length, 2, 'each deploy has its own log');
  }));

test('[DBK-D4] a deploy by key always goes through the CI gate: DEPLOY_SKIP_CI_CHECK and DEPLOY_REEXEC do not pass', () =>
  withSandbox((sb) => {
    const r = request(sb, `deploy ${SHA}`, { env: { DEPLOY_SKIP_CI_CHECK: '1', DEPLOY_REEXEC: '1', DEPLOY_EXPECT_SHA: 'f'.repeat(40) } });
    assert.equal(r.code, 0, r.out);
    assert.deepEqual(calls(sb), [`args=main expect=${SHA} skip=unset reexec=unset cwd=${sb.root}`], 'the commit is the requested one, whatever the environment said');
  }));

test('[DBK-D5] the script finds the checkout from its own path, whatever the working directory', () =>
  withSandbox((sb) => {
    const r = request(sb, `deploy ${SHA}`, { cwd: tmpdir() });
    assert.equal(r.code, 0, r.out);
    assert.deepEqual(calls(sb), [`args=main expect=${SHA} skip=unset reexec=unset cwd=${sb.root}`]);
  }));

test('[DBK-D6] without scripts/deploy.sh nothing is started', () =>
  withSandbox((sb) => {
    rmSync(join(sb.root, 'scripts', 'deploy.sh'));
    const r = request(sb, `deploy ${SHA}`);
    assert.equal(r.code, 1, r.out);
    assert.match(r.stdout, /scripts\/deploy\.sh is missing/);
    assert.ok(!existsSync(sb.logs));
  }));

const REFUSED_REQUESTS = [
  ['an empty request', ''],
  ['deploy with no commit', 'deploy'],
  ['deploy with a trailing space', 'deploy '],
  ['a ref instead of a commit', 'deploy main'],
  ['a short commit', `deploy ${SHA.slice(0, 12)}`],
  ['39 hex characters', `deploy ${SHA.slice(0, 39)}`],
  ['41 hex characters', `deploy ${SHA}0`],
  ['an uppercase commit', `deploy ${SHA.toUpperCase()}`],
  ['a non-hex character', `deploy ${SHA.slice(0, 39)}g`],
  ['two spaces', `deploy  ${SHA}`],
  ['a tab', `deploy\t${SHA}`],
  ['a leading space', ` deploy ${SHA}`],
  ['a trailing space', `deploy ${SHA} `],
  ['an extra argument', `deploy ${SHA} main`],
  ['a second commit', `deploy ${SHA} ${SHA}`],
  ['an option', `deploy --force ${SHA}`],
  ['a command after a semicolon', `deploy ${SHA}; touch INJECTED`],
  ['a command after &&', `deploy ${SHA} && touch INJECTED`],
  ['a pipe', `deploy ${SHA} | touch INJECTED`],
  ['a short commit and a semicolon', 'deploy abc; touch INJECTED'],
  ['a command substitution', 'deploy $(touch INJECTED)'],
  ['a command substitution of the right length', `deploy $(touch INJECTED)${'a'.repeat(23)}`],
  ['backticks', 'deploy `touch INJECTED`'],
  ['a trailing newline', `deploy ${SHA}\n`],
  ['a second line', `deploy ${SHA}\ntouch INJECTED`],
  ['a valid request on the second line', `touch INJECTED\ndeploy ${SHA}`],
  ['a carriage return', `deploy ${SHA}\r`],
  ['a redirection', `deploy ${SHA} > INJECTED`],
  ['a variable', 'deploy $DEPLOY_EXPECT_SHA'],
  ['a glob', 'deploy ????????????????????????????????????????'],
  ['ping with an argument', 'ping now'],
  ['ping with a trailing space', 'ping '],
  ['ping in capitals', 'PING'],
  ['ping and a command', 'ping; touch INJECTED'],
  ['ping on the second line', 'x\nping'],
  ['a shell', 'bash -i'],
  ['a file copy', 'scp -t /tmp'],
  ['the script itself', 'scripts/deploy.sh main'],
  ['a path', '/bin/sh -c "touch INJECTED"'],
];

test('[DBK-R1] every other request is refused: nothing starts, nothing is evaluated', () =>
  withSandbox((sb) => {
    for (const [why, req] of REFUSED_REQUESTS) {
      const r = request(sb, req, { env: { DEPLOY_EXPECT_SHA: SHA } });
      assertRefused(sb, r, why);
      for (const where of [sb.dir, sb.root, join(sb.root, 'scripts')]) {
        assert.ok(!existsSync(join(where, 'INJECTED')), `${why}: a command from the request ran`);
      }
    }
  }));

test('[DBK-R2] no request at all (SSH_ORIGINAL_COMMAND absent, an interactive login) is refused', () =>
  withSandbox((sb) => {
    assertRefused(sb, request(sb, undefined), 'absent request');
  }));

test('[DBK-R3] arguments on the command line are refused: the request comes from SSH_ORIGINAL_COMMAND only', () =>
  withSandbox((sb) => {
    assertRefused(sb, request(sb, undefined, { args: ['deploy', SHA] }), 'deploy as arguments');
    assertRefused(sb, request(sb, `deploy ${SHA}`, { args: ['x'] }), 'a valid request plus an argument');
    assertRefused(sb, request(sb, 'ping', { args: ['ping'] }), 'ping plus an argument');
  }));

test('[DBK-L1] a second deploy while one is running is refused with a message and does not start; ping still answers', () =>
  withSandbox(async (sb) => {
    writeFileSync(join(sb.state, 'hold'), '');
    const first = start(sb, `deploy ${SHA}`);
    await until('the first deploy to start', () => existsSync(join(sb.state, 'started')));

    const second = request(sb, `deploy ${SHA}`);
    assert.equal(second.code, 1, second.out);
    assert.equal(second.stdout, 'refused: a deploy is already running on the server. This one was not started.\n');
    assert.equal(calls(sb).length, 1, 'deploy.sh ran once');
    assert.equal(logFiles(sb).length, 1, 'the refused deploy wrote no log');

    const ping = request(sb, 'ping');
    assert.equal(ping.stdout, 'deploy-key-ok\n', 'ping answers during a deploy');

    writeFileSync(join(sb.state, 'release'), '');
    const done = await first.done;
    assert.equal(done.code, 0, done.out);
    assert.match(done.out, /DEPLOYED/);

    // The lock is released with the run: the next deploy starts.
    rmSync(join(sb.state, 'hold'));
    const third = request(sb, `deploy ${SHA}`);
    assert.equal(third.code, 0, third.out);
    assert.equal(calls(sb).length, 2);
  }));

test('[DBK-S1] the deploy outlives the connection: with the client killed, it runs to its end and records the result', () =>
  withSandbox(async (sb) => {
    writeFileSync(join(sb.state, 'hold'), '');
    writeFileSync(join(sb.state, 'rc'), '0\n');
    const first = start(sb, `deploy ${SHA}`);
    await until('the deploy to start', () => existsSync(join(sb.state, 'started')));

    // The connection goes: sshd closes the pipes and the wrapper is killed.
    first.child.stdout.destroy();
    first.child.stderr.destroy();
    first.child.kill('SIGHUP');
    await new Promise((resolve) => first.child.once('exit', resolve));
    assert.ok(!existsSync(join(sb.state, 'finished')), 'control: the deploy was still running when the client went');

    // Still locked: the run is alive without its client.
    const second = request(sb, `deploy ${SHA}`);
    assert.match(second.stdout, /^refused: a deploy is already running/);
    assert.equal(request(sb, 'ping').stdout, 'deploy-key-ok\n', 'a later ping is fine');

    writeFileSync(join(sb.state, 'release'), '');
    await until('the detached deploy to finish', () => existsSync(join(sb.state, 'finished')));
    const [log] = logFiles(sb);
    await until('the exit code to be recorded', () => existsSync(join(sb.logs, `${log}.exit`)));
    assert.equal(readFileSync(join(sb.logs, `${log}.exit`), 'utf8'), '0\n');
    assert.match(readFileSync(join(sb.logs, log), 'utf8'), /DEPLOYED[^\n]*\n[\s\S]*deploy-by-key: scripts\/deploy\.sh main exited 0\n$/);
    assert.equal(calls(sb).length, 1);

    rmSync(join(sb.state, 'hold'));
    await until('the lock to be released', () => request(sb, `deploy ${SHA}`).code === 0);
  }));

test('[DBK-F1] the file is read whole before it runs, holds no eval, and is executable', () => {
  assert.ok(existsSync(WRAPPER), 'scripts/deploy-by-key.sh must exist');
  const src = readFileSync(WRAPPER, 'utf8');
  const code = src.split('\n').filter((l) => !/^\s*#/.test(l));
  const last = code.filter((l) => l.trim()).pop();
  assert.equal(last, 'main "$@"; exit $?', 'the last line calls main and exits on the same line, so a copy replaced by the deploy is never read');
  const top = code.filter((l) => /^\S/.test(l) && !/^[a-z_]+\(\) \{$/.test(l) && l !== '}');
  assert.deepEqual(top, ['set -uo pipefail', 'main "$@"; exit $?'], 'outside the functions there is only the shell options line and the call');
  assert.doesNotMatch(code.join('\n'), /\beval\b|\bsource\b|^\s*\. /m, 'no eval, no sourcing');
  assert.doesNotMatch(code.join('\n'), /\$SSH_ORIGINAL_COMMAND\b(?!")|\$\{SSH_ORIGINAL_COMMAND[^-}]/, 'the request is only ever read whole, quoted');
  assert.equal((src.match(/SSH_ORIGINAL_COMMAND/g) ?? []).length - (src.split('\n').filter((l) => /^\s*#/.test(l)).join('\n').match(/SSH_ORIGINAL_COMMAND/g) ?? []).length, 1, 'the request is read in exactly one place');
  assert.ok(statSync(WRAPPER).mode & 0o100, 'scripts/deploy-by-key.sh must be executable: sshd runs it directly');
  const tracked = spawnSync('git', ['ls-files', '-s', '--', 'scripts/deploy-by-key.sh'], { cwd: REPO_ROOT, encoding: 'utf8' });
  assert.match(tracked.stdout, /^100755 /, 'and tracked as executable');
  assert.doesNotMatch(src, /\b\d{1,3}(?:\.\d{1,3}){3}\b/, 'no address literal');
});
