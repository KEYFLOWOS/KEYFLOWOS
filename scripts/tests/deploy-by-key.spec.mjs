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
 * the request, as sshd passes it. `--log-dir <dir>`, the one argument the
 * forced command line may carry, keeps the log in the scratch directory.
 * No network, no ssh, no docker.
 *
 *   DBK-P*  `ping` answers deploy-key-ok and starts nothing.
 *   DBK-D*  `deploy <40 hex>` runs scripts/deploy.sh main once, with
 *           DEPLOY_EXPECT_SHA set to that commit; the exit code is deploy.sh's; the client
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
 *   DBK-E*  nothing from the caller's environment reaches deploy.sh: it gets
 *           a fixed PATH, HOME/USER/LOGNAME from the account database, LANG
 *           and DEPLOY_EXPECT_SHA, and nothing else; the log directory is not
 *           read from the environment; commands are not looked up on the
 *           caller's PATH.
 *   DBK-C*  forwarded lines are valid UTF-8 with no escape sequence and no
 *           control character but tab: OSC titles and hyperlinks, CSI, CR,
 *           BEL, DEL, a lone 0x9b and other invalid bytes, and the C1 range
 *           U+0080..U+009F are removed; an em dash, accented text and emoji
 *           are not.
 *   DBK-K*  the newest 30 deploy logs are kept; older ones go with their
 *           .pid and .exit files, and nothing else in the directory is
 *           touched. A run deploy.sh refused because main was not the
 *           requested commit is filed as refused-*.log (newest 10 kept) and
 *           never evicts a deploy log.
 *   DBK-G*  the log directory is created 0700 when absent; one that exists
 *           is used only when it is a real directory, owned by the user,
 *           mode 0700, and its mode is never changed.
 *   DBK-F*  the file is shaped so bash never reads a copy replaced under it,
 *           and holds no eval.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir, userInfo } from 'node:os';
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
env > "$STATE/env"
printf '\\n\\033[1m==> %s\\033[0m\\n' "Preflight"
[ -e "$STATE/extra-output" ] && cat "$STATE/extra-output"
printf '${NOISE} POSTGRES_PASSWORD=not-a-real-value\\n'
printf '  ==> an indented line is not a heading\\n'
printf '#12 [build 4/9] RUN pnpm install ==> not a heading either\\n'
if [ -e "$STATE/refuse-sha" ]; then
  printf '\\n\\033[1m==> %s\\033[0m\\n' "Fetching main"
  printf '\\n\\033[31mFAILED: %s\\033[0m\\n' "main is aaaaaaaaaaaa, but DEPLOY_EXPECT_SHA asks for \${DEPLOY_EXPECT_SHA:0:12}.
     The ref moved since that commit was chosen (or it was never the head of the ref)." >&2
  exit 1
fi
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
  const env = { PATH: process.env.PATH, HOME: sb.dir, ...extra };
  if (request !== undefined) env.SSH_ORIGINAL_COMMAND = request;
  return env;
}

/** Runs the wrapper to its end, as sshd would: no arguments, the request in SSH_ORIGINAL_COMMAND. */
function request(sb, req, { env = {}, args = ['--log-dir', sb.logs], cwd = sb.dir, raw = false } = {}) {
  if (raw) {
    // Bytes as they are, for the cases that are about bytes.
    const b = spawnSync('bash', [sb.wrapper, ...args], { cwd, env: envFor(sb, req, env), timeout: 60_000 });
    return { code: b.status, stdoutBytes: b.stdout, stderrBytes: b.stderr };
  }
  const r = spawnSync('bash', [sb.wrapper, ...args], { cwd, encoding: 'utf8', env: envFor(sb, req, env), timeout: 60_000 });
  return { code: r.status, signal: r.signal, stdout: r.stdout ?? '', stderr: r.stderr ?? '', out: `${r.stdout ?? ''}${r.stderr ?? ''}` };
}

/** Starts the wrapper and returns at once; `done` resolves when it ends. */
function start(sb, req) {
  const child = spawn('bash', [sb.wrapper, '--log-dir', sb.logs], { cwd: sb.dir, env: envFor(sb, req), stdio: ['ignore', 'pipe', 'pipe'] });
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

const SAFE_PATH = '/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin';
/** What bash itself adds to an empty environment. */
const BASH_OWN = new Set(['PWD', 'OLDPWD', 'SHLVL', '_']);
const HOSTILE = 'hostile-value-from-the-caller';

/** The environment the stand-in deploy.sh saw, as a name -> value map. */
function seenEnv(sb) {
  const out = {};
  for (const line of readFileSync(join(sb.state, 'env'), 'utf8').split('\n')) {
    const at = line.indexOf('=');
    if (at > 0) out[line.slice(0, at)] = line.slice(at + 1);
  }
  return out;
}

test('[DBK-E1] deploy.sh gets a fixed environment: nothing the caller set reaches it', () =>
  withSandbox((sb) => {
    const hostileLogs = join(sb.dir, 'hostile-logs');
    const hostileBin = join(sb.dir, 'hostile-bin');
    mkdirSync(hostileBin);
    // If the wrapper looked anything up on the caller's PATH, one of these would run.
    for (const name of ['flock', 'setsid', 'nohup', 'tail', 'date', 'env', 'id', 'getent', 'cut', 'mkdir', 'chmod', 'rm', 'sleep', 'dirname', 'docker', 'git']) {
      writeFileSync(join(hostileBin, name), `#!/bin/sh\n: > "${join(sb.dir, 'INJECTED-PATH')}"\nexit 1\n`, { mode: 0o755 });
    }
    const r = request(sb, `deploy ${SHA}`, {
      env: {
        PATH: `${hostileBin}:${process.env.PATH}`,
        HOME: `/${HOSTILE}`,
        USER: HOSTILE,
        LOGNAME: HOSTILE,
        LANG: HOSTILE,
        DEPLOY_SKIP_CI_CHECK: '1',
        DEPLOY_REEXEC: '1',
        DEPLOY_EXPECT_SHA: 'f'.repeat(40),
        DEPLOY_BACKUP_DIR: `/${HOSTILE}`,
        DEPLOY_LOG_DIR: hostileLogs,
        GIT_DIR: `/${HOSTILE}`,
        GIT_SSH_COMMAND: HOSTILE,
        GIT_CONFIG_GLOBAL: `/${HOSTILE}`,
        DOCKER_HOST: `tcp://${HOSTILE}:2375`,
        DOCKER_CONFIG: `/${HOSTILE}`,
        COMPOSE_FILE: HOSTILE,
        GH_TOKEN: HOSTILE,
        SOME_OTHER_VARIABLE: HOSTILE,
      },
    });
    assert.equal(r.code, 0, r.out);
    assert.ok(!existsSync(join(sb.dir, 'INJECTED-PATH')), 'a command was looked up on the caller\'s PATH');
    const env = seenEnv(sb);
    const names = Object.keys(env).filter((n) => !BASH_OWN.has(n)).sort();
    assert.deepEqual(names, ['DEPLOY_EXPECT_SHA', 'HOME', 'LANG', 'LOGNAME', 'PATH', 'USER'], 'deploy.sh sees exactly the allow-listed variables');
    assert.equal(env.PATH, SAFE_PATH, 'PATH is the fixed one');
    assert.equal(env.DEPLOY_EXPECT_SHA, SHA, 'the commit is the requested one, whatever the environment said');
    assert.equal(env.HOME, userInfo().homedir, 'HOME comes from the account database');
    assert.equal(env.USER, userInfo().username);
    assert.equal(env.LOGNAME, userInfo().username);
    assert.equal(env.LANG, 'C.UTF-8');
    assert.ok(!JSON.stringify(env).includes(HOSTILE), 'no hostile value reached deploy.sh');
    assert.deepEqual(calls(sb), [`args=main expect=${SHA} skip=unset reexec=unset cwd=${sb.root}`]);
    assert.ok(!existsSync(hostileLogs), 'DEPLOY_LOG_DIR from the environment is not used');
    assert.equal(logFiles(sb).length, 1, 'the log is where the command line said');
  }));

test('[DBK-E2] the log directory comes from the command line or the built-in default, never from the environment', () => {
  assert.ok(existsSync(WRAPPER), 'scripts/deploy-by-key.sh must exist');
  const code = readFileSync(WRAPPER, 'utf8').split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
  assert.doesNotMatch(code, /DEPLOY_LOG_DIR/, 'DEPLOY_LOG_DIR is not read');
  assert.match(code, /^DEFAULT_LOG_DIR='\/var\/log\/keyflowos-deploy'$/m, 'the default is a fixed path');
  assert.match(code, /^SAFE_PATH='\/usr\/local\/sbin:\/usr\/local\/bin:\/usr\/sbin:\/usr\/bin:\/sbin:\/bin'$/m, 'the PATH is a fixed list');
  assert.match(code, /\benv -i PATH="\$SAFE_PATH" HOME="\$home" USER="\$user" LOGNAME="\$user" LANG=C\.UTF-8 DEPLOY_EXPECT_SHA="\$sha" \\\n\s+setsid nohup bash -c /, 'deploy.sh is started under env -i with the fixed list');
  assert.doesNotMatch(code, /\$\{?(HOME|USER|LOGNAME)\b/, 'HOME, USER and LOGNAME are never read from the environment');
});

const ESC = '\u001b';
const BEL = '\u0007';

test('[DBK-C1] forwarded lines carry no escape sequence and no control character but tab', () =>
  withSandbox((sb) => {
    writeFileSync(
      join(sb.state, 'extra-output'),
      [
        `${ESC}]0;window title set from the build${BEL}==> osc title`,
        `==> csi ${ESC}[2J${ESC}[1;31mred${ESC}[0m cursor${ESC}[10A${ESC}[?25l`,
        `==> link ${ESC}]8;;https://evil.example.invalid/${ESC}\\text${ESC}]8;;${ESC}\\`,
        `==> bell${BEL} back\bspace del\u007f cr\rFAKE: overwritten ff\f vt\u000b tab\there`,
        `${ESC}[8m==> hidden heading`,
        `==> lone esc ${ESC}c reset ${ESC}`,
        `==> unterminated osc ${ESC}]0;never closed`,
        `${ESC}[31mFAILED: coloured${ESC}[0m${ESC}[K`,
        `==> c1-free \u0001\u0002\u0003\u001f end`,
        '',
      ].join('\n'),
    );
    const r = request(sb, `deploy ${SHA}`);
    assert.equal(r.code, 0, r.out);
    const shown = r.stdout.split('\n');
    for (const expected of [
      '==> osc title',
      '==> csi red cursor',
      '==> link text',
      '==> bell backspace del crFAKE: overwritten ff vt tab\there',
      '==> hidden heading',
      '==> lone esc  reset ',
      '==> unterminated osc ',
      'FAILED: coloured',
      '==> c1-free  end',
    ]) {
      assert.ok(shown.includes(expected), `expected the line ${JSON.stringify(expected)} in:\n${JSON.stringify(shown, null, 1)}`);
    }
    // eslint-disable-next-line no-control-regex
    assert.doesNotMatch(r.stdout, /[\u0000-\u0008\u000b-\u001f\u007f]/, 'no control character but tab and newline reaches the client');
    assert.ok(!r.stdout.includes('evil.example.invalid'), 'a hyperlink target does not reach the client');
    assert.ok(!r.stdout.includes('window title'), 'a title sequence does not reach the client');
    // The log on the server keeps the bytes as they were written.
    const [log] = logFiles(sb);
    assert.ok(readFileSync(join(sb.logs, log), 'utf8').includes(`${ESC}]0;window title set from the build${BEL}`));
  }));

test('[DBK-K1] the newest 30 run logs are kept; older ones go with their .pid and .exit files', () =>
  withSandbox((sb) => {
    mkdirSync(sb.logs, { mode: 0o700 });
    const old = [];
    for (let i = 0; i < 35; i += 1) {
      const name = `deploy-20200101T0000${String(i).padStart(2, '0')}Z-aaaaaaaaaaaa-${1000 + i}.log`;
      old.push(name);
      for (const suffix of ['', '.pid', '.exit']) writeFileSync(join(sb.logs, `${name}${suffix}`), `${i}\n`);
    }
    for (const other of ['notes.txt', 'deploy-notes.txt', 'deploy.lock', 'other.log']) writeFileSync(join(sb.logs, other), 'keep\n');

    const r = request(sb, `deploy ${SHA}`);
    assert.equal(r.code, 0, r.out);
    const runLogs = readdirSync(sb.logs).filter((f) => /^deploy-.*\.log$/.test(f)).sort();
    assert.equal(runLogs.length, 30, `30 run logs are kept (found ${runLogs.length})`);
    assert.deepEqual(runLogs.slice(0, 29), old.slice(6), 'the 29 newest earlier logs are kept, the 6 oldest are gone');
    assert.match(runLogs[29], new RegExp(`^deploy-\\d{8}T\\d{6}Z-${SHORT}-\\d+\\.log$`), 'and the run just made is the newest');
    for (const gone of old.slice(0, 6)) {
      for (const suffix of ['', '.pid', '.exit']) assert.ok(!existsSync(join(sb.logs, `${gone}${suffix}`)), `${gone}${suffix} must be removed`);
    }
    for (const kept of old.slice(6)) {
      for (const suffix of ['.pid', '.exit']) assert.ok(existsSync(join(sb.logs, `${kept}${suffix}`)), `${kept}${suffix} must stay`);
    }
    for (const other of ['notes.txt', 'deploy-notes.txt', 'deploy.lock', 'other.log']) assert.ok(existsSync(join(sb.logs, other)), `${other} is not a run log and must stay`);

    // It stays at 30, and a refused request neither prunes nor adds.
    assert.equal(request(sb, `deploy ${SHA}`).code, 0);
    assert.equal(request(sb, 'deploy main').stdout, 'refused\n');
    assert.equal(readdirSync(sb.logs).filter((f) => /^deploy-.*\.log$/.test(f)).length, 30);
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

/** Thirty earlier deploy logs with their exit files, oldest first. */
function seedDeployLogs(sb, n = 30) {
  if (!existsSync(sb.logs)) mkdirSync(sb.logs, { mode: 0o700 });
  const names = [];
  for (let i = 0; i < n; i += 1) {
    const name = `deploy-20200101T0000${String(i).padStart(2, '0')}Z-aaaaaaaaaaaa-${1000 + i}.log`;
    names.push(name);
    writeFileSync(join(sb.logs, name), `real deploy ${i}\n`);
    writeFileSync(join(sb.logs, `${name}.exit`), '0\n');
  }
  return names;
}
const named = (sb, re) => readdirSync(sb.logs).filter((f) => re.test(f)).sort();

test('[DBK-K2] forty requests for a commit that is not main leave the thirty deploy logs alone', () =>
  withSandbox((sb) => {
    const real = seedDeployLogs(sb);
    writeFileSync(join(sb.state, 'refuse-sha'), '');
    let last;
    for (let i = 0; i < 40; i += 1) {
      last = request(sb, `deploy ${SHA}`);
      assert.equal(last.code, 1, last.out);
    }
    assert.equal(calls(sb).length, 40, 'each request reached deploy.sh, which refused it');
    assert.deepEqual(named(sb, /^deploy-.*\.log$/), real, 'the thirty deploy logs are all still there, and nothing was added to them');
    for (const name of real) {
      assert.equal(readFileSync(join(sb.logs, name), 'utf8'), `real deploy ${real.indexOf(name)}\n`, `${name} is untouched`);
      assert.ok(existsSync(join(sb.logs, `${name}.exit`)), `${name}.exit is still there`);
    }
    const refused = named(sb, /^refused-.*\.log$/);
    assert.equal(refused.length, 10, `the newest 10 refused logs are kept (found ${refused.length})`);
    for (const name of refused) {
      assert.match(name, new RegExp(`^refused-\\d{8}T\\d{6}Z-${SHORT}-\\d+\\.log$`));
      assert.equal(mode(join(sb.logs, name)), '600');
      assert.equal(readFileSync(join(sb.logs, `${name}.exit`), 'utf8'), '1\n', 'each keeps its exit code');
      assert.match(readFileSync(join(sb.logs, name), 'utf8'), /DEPLOY_EXPECT_SHA asks for/);
    }
    assert.deepEqual(named(sb, /\.(pid|exit)$/).filter((f) => !real.includes(f.replace(/\.exit$/, '')) && !refused.includes(f.replace(/\.exit$/, ''))), [], 'no pid or exit file is left without its log');
    assert.deepEqual(named(sb, /\.pid$/), [], 'no pid file outlives its run');

    // The client is told why, and where the log ended up.
    assert.match(last.stdout, new RegExp(`^FAILED: main is aaaaaaaaaaaa, but DEPLOY_EXPECT_SHA asks for ${SHORT}\\.$`, 'm'));
    const tail = last.stdout.trim().split('\n').pop();
    assert.ok(tail.startsWith(`deploy-by-key: FAILED. scripts/deploy.sh main exited 1 for ${SHORT}. See ${join(sb.logs, 'refused-')}`), tail);
    assert.ok(existsSync(tail.replace(/^.*See /, '').replace(/ on the server\.$/, '')), 'the log the client is pointed at exists');
  }));

test('[DBK-K3] a deploy that fails for any other reason is a deploy log, and a passing one evicts only the oldest deploy log', () =>
  withSandbox((sb) => {
    const real = seedDeployLogs(sb);
    writeFileSync(join(sb.state, 'rc'), '1\n');
    const failed = request(sb, `deploy ${SHA}`);
    assert.equal(failed.code, 1, failed.out);
    assert.deepEqual(named(sb, /^refused-/), [], 'an ordinary failure is not filed as refused');
    let logs = named(sb, /^deploy-.*\.log$/);
    assert.equal(logs.length, 30);
    assert.deepEqual(logs.slice(0, 29), real.slice(1), 'the oldest deploy log made room');
    assert.ok(!existsSync(join(sb.logs, `${real[0]}.exit`)), 'with its exit file');

    writeFileSync(join(sb.state, 'rc'), '0\n');
    assert.equal(request(sb, `deploy ${SHA}`).code, 0);
    logs = named(sb, /^deploy-.*\.log$/);
    assert.equal(logs.length, 30);
    assert.deepEqual(logs.slice(0, 28), real.slice(2));
  }));

test('[DBK-K4] the wrapper recognises a refusal by the line scripts/deploy.sh really prints', () => {
  assert.ok(existsSync(WRAPPER), 'scripts/deploy-by-key.sh must exist');
  const deploySh = readFileSync(join(REPO_ROOT, 'scripts', 'deploy.sh'), 'utf8');
  assert.ok(deploySh.includes('die "$what is ${got:0:12}, but DEPLOY_EXPECT_SHA asks for ${want:0:12}.'), 'control: deploy.sh still words its refusal this way');
  const wrapper = readFileSync(WRAPPER, 'utf8');
  assert.ok(wrapper.includes('grep -aEq "FAILED: .* is [0-9a-f]{12}, but DEPLOY_EXPECT_SHA asks for [0-9a-f]{12}\\."'), 'the wrapper looks for exactly that line');
  assert.match(wrapper, /^KEEP_LOGS=30$/m);
  assert.match(wrapper, /^KEEP_REFUSED_LOGS=10$/m);
});

test('[DBK-G1] an absent log directory is created 0700, parents included', () =>
  withSandbox((sb) => {
    const dir = join(sb.dir, 'var', 'log', 'deploys');
    const r = request(sb, `deploy ${SHA}`, { args: ['--log-dir', dir] });
    assert.equal(r.code, 0, r.out);
    assert.equal(mode(dir), '700');
    assert.equal(mode(join(sb.dir, 'var')), '700', 'a parent the wrapper had to create is private too');
    assert.equal(readdirSync(dir).filter((f) => f.endsWith('.log')).length, 1);
  }));

test('[DBK-G2] an existing log directory is used only as it should be: owned by the user, mode 0700, never chmod-ed', () =>
  withSandbox((sb) => {
    const NOT_USABLE = /^deploy-by-key: the log directory must be a directory owned by the deploy user with mode 0700 \(it is created when absent\)\. Nothing was started\.\n$/;
    for (const bits of [0o755, 0o750, 0o770, 0o777, 0o711, 0o500]) {
      const dir = join(sb.dir, `logs-${bits.toString(8)}`);
      mkdirSync(dir);
      chmodSync(dir, bits);
      const r = request(sb, `deploy ${SHA}`, { args: ['--log-dir', dir] });
      assert.equal(r.code, 1, `mode ${bits.toString(8)}: ${r.out}`);
      assert.match(r.stdout, NOT_USABLE, `mode ${bits.toString(8)}`);
      assert.equal(mode(dir), bits.toString(8), `mode ${bits.toString(8)} must be left as it was`);
      chmodSync(dir, 0o700);
      assert.deepEqual(readdirSync(dir), [], `mode ${bits.toString(8)}: nothing is written into a refused directory`);
    }
    // A symlink to a good directory, and a file, are not directories to use.
    const good = join(sb.dir, 'good');
    mkdirSync(good, { mode: 0o700 });
    const link = join(sb.dir, 'link');
    spawnSync('ln', ['-s', good, link]);
    assert.match(request(sb, `deploy ${SHA}`, { args: ['--log-dir', link] }).stdout, NOT_USABLE, 'a symlink');
    const file = join(sb.dir, 'a-file');
    writeFileSync(file, '');
    assert.match(request(sb, `deploy ${SHA}`, { args: ['--log-dir', file] }).stdout, NOT_USABLE, 'a file');
    assert.deepEqual(calls(sb), [], 'deploy.sh is never started without a usable log directory');
    assert.deepEqual(readdirSync(good), []);

    // The same directory at 0700 is fine, and stays 0700.
    const ok = request(sb, `deploy ${SHA}`, { args: ['--log-dir', good] });
    assert.equal(ok.code, 0, ok.out);
    assert.equal(mode(good), '700');

    const code = readFileSync(WRAPPER, 'utf8').split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
    assert.doesNotMatch(code, /chmod\s+(-\S+\s+)*0?7\d\d\b/, 'the wrapper never sets a directory mode');
    assert.match(code, /\[ -O "\$dir" \]/, 'ownership is checked');
  }));

test('[DBK-C2] forwarded lines are valid UTF-8 without C1 controls; real text survives', () =>
  withSandbox((sb) => {
    const b = (...parts) => Buffer.concat(parts.map((x) => (typeof x === 'string' ? Buffer.from(x, 'utf8') : Buffer.from(x))));
    writeFileSync(
      join(sb.state, 'extra-output'),
      Buffer.concat([
        b('==> lone csi ', [0x9b], '31mred\n'),
        b('==> c1 csi ', [0xc2, 0x9b], '31mred\n'),
        b('==> c1 others ', [0xc2, 0x80], [0xc2, 0x85], [0xc2, 0x90], [0xc2, 0x9d], [0xc2, 0x9f], ' end\n'),
        b('==> text — café naïve Łódź 日本語 🚀 ok\n'),
        b('==> nbsp ', [0xc2, 0xa0], 'kept\n'),
        b('==> invalid ', [0xff], [0xfe], [0xc3], '(x', [0x80], '\n'),
        b('==> overlong ', [0xc0, 0xaf], ' end\n'),
        b('==> cut! ', 'é'.repeat(200), '\n'),
      ]),
    );
    const r = request(sb, `deploy ${SHA}`, { raw: true });
    assert.equal(r.code, 0, r.stdoutBytes.toString('latin1'));
    let text;
    assert.doesNotThrow(() => {
      text = new TextDecoder('utf-8', { fatal: true }).decode(r.stdoutBytes);
    }, 'what reaches the client must be valid UTF-8');
    // eslint-disable-next-line no-control-regex
    assert.doesNotMatch(text, /[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/, 'no C0 (but tab, newline), DEL or C1 character reaches the client');
    const shown = text.split('\n');
    for (const expected of [
      '==> lone csi 31mred',
      '==> c1 csi 31mred',
      '==> c1 others  end',
      '==> text — café naïve Łódź 日本語 🚀 ok',
      '==> nbsp  kept',
      '==> invalid (x',
      '==> overlong  end',
      // 300 bytes at most: the 9-byte prefix, 145 two-byte letters, and the
      // half letter that the cut leaves is dropped, not sent.
      `==> cut! ${'é'.repeat(145)}`,
      `DEPLOYED — /healthz reports ${SHORT}, status ok, API reachable: what we just built.`,
    ]) {
      assert.ok(shown.includes(expected), `expected the line ${JSON.stringify(expected)} in:\n${JSON.stringify(shown, null, 1)}`);
    }
    assert.equal(r.stderrBytes.length, 0);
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

test('[DBK-R3] the command line takes nothing, or exactly --log-dir and an absolute directory; the request comes from SSH_ORIGINAL_COMMAND only', () =>
  withSandbox((sb) => {
    for (const args of [['deploy', SHA], ['ping'], ['x'], ['--log-dir'], ['--log-dir', 'relative/dir'], ['--log-dir', ''], ['--log-dir', sb.logs, 'extra'], ['--logs', sb.logs], [sb.logs, '--log-dir'], ['--log-dir', sb.logs, '--log-dir', sb.logs]]) {
      assertRefused(sb, request(sb, `deploy ${SHA}`, { args }), `arguments ${JSON.stringify(args)} with a valid deploy request`);
      assertRefused(sb, request(sb, 'ping', { args }), `arguments ${JSON.stringify(args)} with ping`);
      assertRefused(sb, request(sb, undefined, { args }), `arguments ${JSON.stringify(args)} and no request`);
    }
    // No arguments at all is the normal forced command: ping answers.
    assert.equal(request(sb, 'ping', { args: [] }).stdout, 'deploy-key-ok\n');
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
  assert.deepEqual(
    top,
    ['set -uo pipefail', `SAFE_PATH='${SAFE_PATH}'`, "DEFAULT_LOG_DIR='/var/log/keyflowos-deploy'", 'KEEP_LOGS=30', 'KEEP_REFUSED_LOGS=10', "RUNNER='", "'", 'main "$@"; exit $?'],
    'outside the functions there are only the shell options, the constants (the detached run\'s script among them) and the call',
  );
  assert.doesNotMatch(code.join('\n'), /\beval\b|\bsource\b|^\s*\. /m, 'no eval, no sourcing');
  assert.doesNotMatch(code.join('\n'), /\$SSH_ORIGINAL_COMMAND\b(?!")|\$\{SSH_ORIGINAL_COMMAND[^-}]/, 'the request is only ever read whole, quoted');
  assert.equal((src.match(/SSH_ORIGINAL_COMMAND/g) ?? []).length - (src.split('\n').filter((l) => /^\s*#/.test(l)).join('\n').match(/SSH_ORIGINAL_COMMAND/g) ?? []).length, 1, 'the request is read in exactly one place');
  assert.ok(statSync(WRAPPER).mode & 0o100, 'scripts/deploy-by-key.sh must be executable: sshd runs it directly');
  const tracked = spawnSync('git', ['ls-files', '-s', '--', 'scripts/deploy-by-key.sh'], { cwd: REPO_ROOT, encoding: 'utf8' });
  assert.match(tracked.stdout, /^100755 /, 'and tracked as executable');
  assert.doesNotMatch(src, /\b\d{1,3}(?:\.\d{1,3}){3}\b/, 'no address literal');
});
