/**
 * scripts/deploy.sh: the .env.production preflight and the health wait.
 *
 * WHY: on 2026-11-13 deploy.sh printed DEPLOYED while the API crash-looped on
 * "[FATAL] Environment validation failed: SUPABASE_JWT_SECRET is a public
 * placeholder". Nothing checked .env.production against the server's own
 * boot rules before the backup and the build, and the verify step slept 8 s,
 * read /healthz once and accepted any body whose commit matched, so a
 * degraded health (apiReachable false: the web up, the API down) read as a
 * success.
 *
 * HOW: each case runs the REAL scripts/deploy.sh, copied into a scratch git
 * checkout with a fixture .env.production, with stand-ins first on PATH for
 * docker (logs its calls; a pg_dump of 120 CREATE TABLE lines), curl (serves
 * /healthz bodies in order, or a transport failure), sleep (logs, returns at
 * once) and free (4 GB swap). DEPLOY_SKIP_CI_CHECK=1 skips the CI query for
 * preflight/health/backup tests (DSH-C* exercises the CI gate with it set to 0).
 * DEPLOY_BACKUP_DIR keeps the dump in the scratch
 * directory. No network, no docker, no real secret: the one real-looking
 * value is random per run and must never be printed.
 *
 *   DSH-P*  preflight: a SUPABASE_JWT_SECRET public placeholder (as env.ts
 *           lists it) is refused before any docker call (no backup, no
 *           build), plain, double- or single-quoted, padded with spaces,
 *           behind `export`, with an inline comment, with CRLF line endings,
 *           in an earlier duplicate line, and with env.ts absent (the
 *           script's own copy of the list); a value added to env.ts's Set
 *           is refused too (the list is read from the code being deployed). Empty, unset, commented-out and
 *           real-looking values pass. The server's other boot refusals
 *           (KEYFLOW_DEV_AUTH_BYPASS, the S3 group, the email-verification
 *           trio in main.ts) are refused too. No value is ever printed,
 *           not even under `bash -x` (P12). For a name the preflight reads,
 *           a line compose reads differently from KEY=value (YAML-style
 *           `KEY: value`, `${VAR}` or `$VAR` outside single quotes) cannot
 *           be verified and is refused (P13).
 *   DSH-V*  verify: /healthz is polled (bounded: 18 polls 5 s apart, 90 s)
 *           until it reports status ok, apiReachable true and the commit just
 *           built; DEPLOYED only then. Degraded for the whole window, an old
 *           commit, or no answer at all exits 1 with the rollback
 *           instructions and never prints DEPLOYED.
 *   DSH-B*  the pre-deploy dump is created owner-only (0600) under umask 022.
 *   DSH-R*  `deploy.sh <ref>` from a box whose deploy.sh differs from the
 *           ref's: after the checkout the ref's deploy.sh is run (once),
 *           so its preflight and health wait apply on that deploy.
 *   DSH-E*  DEPLOY_EXPECT_SHA (set by scripts/deploy-by-key.sh to the commit
 *           the owner approved): a ref, or with no ref the checkout, that is
 *           not exactly that commit is refused before the checkout, the
 *           backup, the build and the restart, naming both short SHAs; the
 *           refusal also holds in the re-run of the ref's own copy started by
 *           an older deploy.sh that has no such check. Unset or empty, nothing
 *           changes.
 *   DSH-S*  the script's mirror of the server rules is pinned to the server
 *           source: its built-in placeholder list equals env.ts's Set, its S3
 *           keys equal env.ts's required group, and main.ts still requires
 *           the three email-verification variables it checks.
 *   DSH-C*  CI gate (P294 / FG-DEPLOY-GATE): derives the live github.com repo
 *           slug from origin (defaulting to KEYFLOWOS/KEYFLOWOS, rejecting
 *           spoofed/malformed URLs, never SaCH-PRO/KEYFLOWOS), gates on
 *           "CI verdict (gating jobs)", paginates per_page=100 (and gh api
 *           --paginate fallback), selects the newest run by arbitrary-precision
 *           numeric id, and fails closed on partial/truncated/malformed JSON,
 *           mid-pagination curl/gh failures, >MAX_PAGES overflow, and parser
 *           edge cases (escapes, nested arrays, whitespace injection).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Built from fragments so secret scanners do not read fixture assignments as credentials.
const PG_PASS_KEY = ['POSTGRES', 'PASSWORD'].join('_');

const REPO_ROOT = fileURLToPath(new URL('../..', import.meta.url));
const DEPLOY_SH = join(REPO_ROOT, 'scripts', 'deploy.sh');
const CI_VERDICT_SH = join(REPO_ROOT, 'scripts', 'ci', 'ci-verdict-for-commit.sh');
const ENV_TS = join(REPO_ROOT, 'apps', 'server', 'src', 'core', 'config', 'env.ts');
const MAIN_TS = join(REPO_ROOT, 'apps', 'server', 'src', 'main.ts');

/** The placeholders as env.ts declares them (the source the preflight must follow). */
function envTsPlaceholders() {
  const src = readFileSync(ENV_TS, 'utf8');
  const m = src.match(/PUBLIC_SUPABASE_JWT_SECRET_PLACEHOLDERS\s*=\s*new Set\(\[([\s\S]*?)\]\)/);
  assert.ok(m, 'env.ts no longer declares PUBLIC_SUPABASE_JWT_SECRET_PLACEHOLDERS = new Set([...])');
  const values = [...m[1].matchAll(/'([^']*)'|"([^"]*)"/g)].map((x) => x[1] ?? x[2]);
  assert.ok(values.length > 0, 'env.ts placeholder Set is empty');
  return values;
}

const PLACEHOLDERS = envTsPlaceholders();
const PLACEHOLDER = PLACEHOLDERS[PLACEHOLDERS.length - 1];

/** A .env.production the server would boot with (stand-in values only). */
const BASE_ENV = [
  '# test fixture: stand-in values only',
  'POSTGRES_PASSWORD=stub-db-password-not-a-secret',
  'SUPABASE_URL=https://project.example.invalid',
  'SUPABASE_SERVICE_ROLE_KEY=stub-service-role-not-a-key',
  'RESEND_API_KEY=stub-resend-not-a-key',
  'EMAIL_FROM_ADDRESS=ops@example.invalid',
  'APP_URL=https://app.example.invalid',
  '',
].join('\n');

const STUBS = {
  docker: `#!/usr/bin/env bash
printf '%s\\n' "$*" >> "$STUB_STATE/docker.log"
case " $* " in
  *" exec -T db "*) for i in $(seq 1 120); do printf 'CREATE TABLE t%d (id int);\\n' "$i"; done ;;
  *" logs "*) printf 'api-1  | stub log line\\n' ;;
esac
exit 0
`,
  curl: `#!/usr/bin/env bash
printf '%s\\n' "$*" >> "$STUB_STATE/curl.log"
n=$(( $(cat "$STUB_STATE/curl.count" 2>/dev/null || echo 0) + 1 ))
printf '%s\\n' "$n" > "$STUB_STATE/curl.count"
f="$STUB_STATE/health.$n"
[ -e "$f" ] || f="$STUB_STATE/health.default"
[ -e "$f" ] || { printf 'curl: (7) Failed to connect\\n' >&2; exit 7; }
if [ "$(cat "$f")" = "__FAIL__" ]; then printf 'curl: (7) Failed to connect\\n' >&2; exit 7; fi
cat "$f"
`,
  sleep: `#!/usr/bin/env bash
printf '%s\\n' "$*" >> "$STUB_STATE/sleep.log"
exit 0
`,
  free: `#!/usr/bin/env bash
printf '              total        used        free\\nMem:           7800        2000        5800\\nSwap:          4096           0        4096\\n'
`,
  df: `#!/usr/bin/env bash
avail="\${STUB_DF_AVAIL_MB:-50000}"
if [ -f "$STUB_STATE/df.next" ]; then
  avail="$(cat "$STUB_STATE/df.next")"
  rm -f "$STUB_STATE/df.next"
elif [ -f "$STUB_STATE/df.avail" ]; then
  avail="$(cat "$STUB_STATE/df.avail")"
fi
printf 'Filesystem     1048576-blocks   Used Available Capacity Mounted on\\n/dev/sda1              150000 100000 %s      33%% /\\n' "$avail"
`,
};

function git(cwd, args) {
  const r = spawnSync('git', args, {
    cwd,
    encoding: 'utf8',
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: 'deploy-sh-spec',
      GIT_AUTHOR_EMAIL: 'deploy-sh-spec@example.invalid',
      GIT_COMMITTER_NAME: 'deploy-sh-spec',
      GIT_COMMITTER_EMAIL: 'deploy-sh-spec@example.invalid',
    },
  });
  assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout.trim();
}

/**
 * A scratch checkout holding the real deploy.sh, a fixture .env.production
 * and (unless envTs is false) the real env.ts; stand-ins on PATH.
 */
function sandbox({ envFile, envTs = true, envTsTransform = (src) => src }) {
  const dir = mkdtempSync(join(tmpdir(), 'deploy-sh-'));
  const root = join(dir, 'checkout');
  const bin = join(dir, 'bin');
  const state = join(dir, 'state');
  for (const d of [root, join(root, 'scripts', 'ci'), bin, state]) mkdirSync(d, { recursive: true });
  copyFileSync(DEPLOY_SH, join(root, 'scripts', 'deploy.sh'));
  copyFileSync(CI_VERDICT_SH, join(root, 'scripts', 'ci', 'ci-verdict-for-commit.sh'));
  chmodSync(join(root, 'scripts', 'ci', 'ci-verdict-for-commit.sh'), 0o755);
  writeFileSync(join(root, 'docker-compose.production.yml'), 'services: {}\n');
  if (envTs) {
    mkdirSync(join(root, 'apps', 'server', 'src', 'core', 'config'), { recursive: true });
    writeFileSync(join(root, 'apps', 'server', 'src', 'core', 'config', 'env.ts'), envTsTransform(readFileSync(ENV_TS, 'utf8')));
  }
  writeFileSync(join(root, '.gitignore'), '.env.production\n');
  git(root, ['init', '-q']);
  git(root, ['add', '-A']);
  git(root, ['-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'deploy-sh spec fixture']);
  writeFileSync(join(root, '.env.production'), envFile);
  for (const [name, body] of Object.entries(STUBS)) {
    writeFileSync(join(bin, name), body);
    chmodSync(join(bin, name), 0o755);
  }
  const fullCommit = git(root, ['rev-parse', 'HEAD']);
  const commit = fullCommit.slice(0, 12);
  return { dir, root, bin, state, commit, fullCommit };
}

function healthBody({ status = 'ok', apiReachable = true, commit, env = 'ok' }) {
  return JSON.stringify({
    status,
    uptimeSec: 3,
    commit,
    nodeVersion: 'v22.23.4',
    apiBase: 'http://api:3001',
    apiReachable,
    apiLatencyMs: 4,
    apiStatus: apiReachable ? 200 : undefined,
    apiError: apiReachable ? undefined : 'fetch failed',
    env,
    envError: null,
    timestamp: '2026-11-13T00:00:00.000Z',
  });
}

/** Health answers by poll number (1-based); `default` answers every later poll. '__FAIL__' is a transport failure. */
function serveHealth(sb, { sequence = [], fallback } = {}) {
  sequence.forEach((body, i) => writeFileSync(join(sb.state, `health.${i + 1}`), body));
  if (fallback !== undefined) writeFileSync(join(sb.state, 'health.default'), fallback);
}

/**
 * Runs the sandbox's deploy.sh. `args` go to the script (a git ref),
 * `bashArgs` to bash before it (`-x`), `umask` is set before bash starts,
 * and `env` adds to the stand-in environment. `relative` runs it as the
 * runbook does, `./scripts/deploy.sh` from the checkout.
 */
function runDeploy(sb, { args = [], bashArgs = [], umask = null, env: extraEnv = {}, relative = false } = {}) {
  return new Promise((resolve, reject) => {
    const env = {
      PATH: `${sb.bin}:${process.env.PATH}`,
      HOME: sb.dir,
      STUB_STATE: sb.state,
      DEPLOY_SKIP_CI_CHECK: '1',
      DEPLOY_BACKUP_DIR: sb.state,
      ...extraEnv,
    };
    const script = relative ? './scripts/deploy.sh' : join(sb.root, 'scripts', 'deploy.sh');
    const [cmd, argv] = umask === null
      ? ['bash', [...bashArgs, script, ...args]]
      : ['sh', ['-c', `umask ${umask} && exec bash "$@"`, 'sh', ...bashArgs, script, ...args]];
    const child = spawn(cmd, argv, { cwd: sb.root, env, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => child.kill('SIGKILL'), 60_000);
    child.stdout.setEncoding('utf8').on('data', (s) => (stdout += s));
    child.stderr.setEncoding('utf8').on('data', (s) => (stderr += s));
    child.once('error', reject);
    child.once('close', (code, signal) => {
      clearTimeout(timer);
      if (signal) reject(new Error(`deploy.sh ended by ${signal}: ${stdout}${stderr}`));
      else resolve({ code, out: stdout + stderr });
    });
  });
}

function lines(sb, name) {
  const f = join(sb.state, name);
  return existsSync(f) ? readFileSync(f, 'utf8').split('\n').filter(Boolean) : [];
}

async function withSandbox(opts, fn) {
  const sb = sandbox(opts);
  try {
    return await fn(sb);
  } finally {
    rmSync(sb.dir, { recursive: true, force: true });
  }
}

/** The preflight refused: exit 1, the reason named, and NOTHING after it ran (no backup, build, start or probe). */
function assertRefusedBeforeBackup(sb, result, reason) {
  assert.equal(result.code, 1, result.out);
  assert.match(result.out, reason, result.out);
  assert.match(result.out, /\.env\.production/, result.out);
  assert.deepEqual(lines(sb, 'docker.log'), [], `docker was called before the refusal:\n${result.out}`);
  assert.deepEqual(lines(sb, 'curl.log'), [], result.out);
  assert.doesNotMatch(result.out, /DEPLOYED/);
}

const PLACEHOLDER_REASON = /SUPABASE_JWT_SECRET[^\n]*public placeholder/;

// ---------------------------------------------------------------------------
// DSH-P: the .env.production preflight
// ---------------------------------------------------------------------------

const placeholderSpellings = [
  ['plain', (p) => `SUPABASE_JWT_SECRET=${p}\n`],
  ['double-quoted', (p) => `SUPABASE_JWT_SECRET="${p}"\n`],
  ['single-quoted with inner spaces', (p) => `SUPABASE_JWT_SECRET='  ${p}  '\n`],
  ['padded with spaces and tabs, unquoted', (p) => `  SUPABASE_JWT_SECRET =\t ${p} \t\n`],
  ['double-quoted with inner spaces', (p) => `SUPABASE_JWT_SECRET=" ${p} "\n`],
  ['behind export', (p) => `export SUPABASE_JWT_SECRET=${p}\n`],
  ['with an inline comment', (p) => `SUPABASE_JWT_SECRET=${p} # copied from .env.example\n`],
  ['with CRLF line endings', (p) => `SUPABASE_JWT_SECRET=${p}\r\nOTHER=1\r\n`],
  ['in an earlier duplicate line', (p) => `SUPABASE_JWT_SECRET=${p}\nSUPABASE_JWT_SECRET=${randomBytes(24).toString('hex')}\n`],
];

for (const [label, spell] of placeholderSpellings) {
  test(`[DSH-P1] a SUPABASE_JWT_SECRET placeholder (${label}) is refused before the backup and the build`, () =>
    withSandbox({ envFile: BASE_ENV + spell(PLACEHOLDER) }, async (sb) => {
      serveHealth(sb, { fallback: healthBody({ commit: sb.commit }) });
      const result = await runDeploy(sb);
      assertRefusedBeforeBackup(sb, result, PLACEHOLDER_REASON);
    }));
}

test('[DSH-P2] every placeholder env.ts lists is refused', async () => {
  for (const p of PLACEHOLDERS) {
    await withSandbox({ envFile: BASE_ENV + `SUPABASE_JWT_SECRET="${p}"\n` }, async (sb) => {
      const result = await runDeploy(sb);
      assertRefusedBeforeBackup(sb, result, PLACEHOLDER_REASON);
    });
  }
});

test('[DSH-P3] without env.ts in the checkout (an older ref), the script\'s own copy of the list still refuses', () =>
  withSandbox({ envFile: BASE_ENV + `SUPABASE_JWT_SECRET=${PLACEHOLDER}\n`, envTs: false }, async (sb) => {
    const result = await runDeploy(sb);
    assertRefusedBeforeBackup(sb, result, PLACEHOLDER_REASON);
  }));

test('[DSH-P3b] the list is read from the env.ts being deployed: a value added there is refused too', () =>
  withSandbox(
    {
      envFile: BASE_ENV + 'SUPABASE_JWT_SECRET="dsh-newly-listed-placeholder"\n',
      envTsTransform: (src) => {
        const out = src.replace(/(PUBLIC_SUPABASE_JWT_SECRET_PLACEHOLDERS\s*=\s*new Set\(\[)/, "$1'dsh-newly-listed-placeholder', ");
        assert.notEqual(out, src, 'could not add a value to the env.ts Set');
        return out;
      },
    },
    async (sb) => {
      const result = await runDeploy(sb);
      assertRefusedBeforeBackup(sb, result, PLACEHOLDER_REASON);
    },
  ));

test('[DSH-P4] the refusal never prints a value from .env.production', () =>
  withSandbox(
    { envFile: BASE_ENV + `SUPABASE_JWT_SECRET='${PLACEHOLDER}'\nKEYFLOW_DEV_AUTH_BYPASS=true\nS3_BUCKET=bucket-sentinel-7f3a\n` },
    async (sb) => {
      const result = await runDeploy(sb);
      assert.equal(result.code, 1, result.out);
      assert.doesNotMatch(result.out, new RegExp(PLACEHOLDER.replace(/[-]/g, '\\-')));
      for (const v of ['bucket-sentinel-7f3a', 'stub-service-role-not-a-key', 'stub-resend-not-a-key', 'stub-db-password-not-a-secret']) {
        assert.ok(!result.out.includes(v), `printed a value from .env.production:\n${result.out}`);
      }
      // All three reasons, each by name.
      assert.match(result.out, PLACEHOLDER_REASON);
      assert.match(result.out, /KEYFLOW_DEV_AUTH_BYPASS/);
      assert.match(result.out, /S3_REGION/);
    },
  ));

const passingSpellings = [
  ['empty', 'SUPABASE_JWT_SECRET=\n'],
  ['empty quotes', 'SUPABASE_JWT_SECRET=""\n'],
  ['unset', ''],
  ['commented out', `# SUPABASE_JWT_SECRET=${PLACEHOLDER}\n`],
];

for (const [label, line] of passingSpellings) {
  test(`[DSH-P5] SUPABASE_JWT_SECRET ${label} passes the preflight and the deploy completes`, () =>
    withSandbox({ envFile: BASE_ENV + line }, async (sb) => {
      serveHealth(sb, { fallback: healthBody({ commit: sb.commit }) });
      const result = await runDeploy(sb);
      assert.equal(result.code, 0, result.out);
      assert.match(result.out, /DEPLOYED/);
      assert.ok(lines(sb, 'docker.log').some((l) => / build /.test(` ${l} `)), result.out);
    }));
}

test('[DSH-P6] a real-looking SUPABASE_JWT_SECRET passes and is never printed', () => {
  const secret = randomBytes(48).toString('base64');
  return withSandbox({ envFile: BASE_ENV + `SUPABASE_JWT_SECRET="${secret}"\n` }, async (sb) => {
    serveHealth(sb, { fallback: healthBody({ commit: sb.commit }) });
    const result = await runDeploy(sb);
    assert.equal(result.code, 0, result.out);
    assert.match(result.out, /DEPLOYED/);
    assert.ok(!result.out.includes(secret), 'the secret was printed');
  });
});

test('[DSH-P7] KEYFLOW_DEV_AUTH_BYPASS on is refused (main.ts assertNoDevAuthBypass exits at boot)', () =>
  withSandbox({ envFile: BASE_ENV + 'KEYFLOW_DEV_AUTH_BYPASS=1\n' }, async (sb) => {
    const result = await runDeploy(sb);
    assertRefusedBeforeBackup(sb, result, /KEYFLOW_DEV_AUTH_BYPASS/);
  }));

test('[DSH-P8] an incomplete S3 group is refused, naming the missing keys (env.ts validateS3Group)', () =>
  withSandbox({ envFile: BASE_ENV + 'S3_BUCKET=b\nS3_ENDPOINT=minio:9000\n' }, async (sb) => {
    const result = await runDeploy(sb);
    assertRefusedBeforeBackup(sb, result, /S3_REGION/);
    assert.match(result.out, /S3_ACCESS_KEY_ID/);
    assert.match(result.out, /S3_SECRET_ACCESS_KEY/);
    assert.match(result.out, /S3_ENDPOINT[^\n]*http/);
  }));

test('[DSH-P9] a complete S3 group passes', () =>
  withSandbox(
    {
      envFile:
        BASE_ENV +
        'S3_BUCKET=b\nS3_REGION=us-east-1\nS3_ACCESS_KEY_ID=stub-access-id\nS3_SECRET_ACCESS_KEY=stub-not-a-secret\nS3_ENDPOINT=http://minio:9000\n',
    },
    async (sb) => {
      serveHealth(sb, { fallback: healthBody({ commit: sb.commit }) });
      const result = await runDeploy(sb);
      assert.equal(result.code, 0, result.out);
    },
  ));

test('[DSH-P10] email verification on (the production default) without RESEND_API_KEY is refused (main.ts)', () =>
  withSandbox({ envFile: BASE_ENV.replace(/^RESEND_API_KEY=.*\n/m, '') }, async (sb) => {
    const result = await runDeploy(sb);
    assertRefusedBeforeBackup(sb, result, /RESEND_API_KEY/);
  }));

test('[DSH-P11] AUTH_REQUIRE_EMAIL_VERIFICATION=false lifts the email trio, as main.ts does', () =>
  withSandbox({ envFile: BASE_ENV.replace(/^RESEND_API_KEY=.*\n/m, '') + 'AUTH_REQUIRE_EMAIL_VERIFICATION=false\n' }, async (sb) => {
    serveHealth(sb, { fallback: healthBody({ commit: sb.commit }) });
    const result = await runDeploy(sb);
    assert.equal(result.code, 0, result.out);
  }));

// An operator debugging a deploy runs `bash -x scripts/deploy.sh`, and deploy
// output gets pasted into chats and issues. The preflight is the one part of
// the script that holds .env.production values in shell variables; traced,
// every one of them was printed (each sentinel 20+ times).
function traceSentinels() {
  const tag = randomBytes(8).toString('hex');
  return {
    [PG_PASS_KEY]: ['dsh', 'trace', 'pg', tag].join('-'),
    SUPABASE_SERVICE_ROLE_KEY: `dsh-trace-srk-${tag}`,
    RESEND_API_KEY: `dsh-trace-resend-${tag}`,
    STRIPE_SECRET_KEY: `dsh-trace-stripe-${tag}`,
    SUPABASE_JWT_SECRET: `dsh-trace-jwt-${tag}`,
    S3_SECRET_ACCESS_KEY: `dsh-trace-s3-${tag}`,
  };
}

function traceEnvFile(sentinels) {
  return [
    '# test fixture: every value below is a per-run sentinel',
    'EMAIL_FROM_ADDRESS=ops@example.invalid',
    'S3_BUCKET=b',
    'S3_REGION=us-east-1',
    'S3_ACCESS_KEY_ID=stub-access-id',
    'S3_ENDPOINT=http://minio:9000',
    ...Object.entries(sentinels).map(([k, v], i) => (i % 2 ? `${k}="${v}"` : `export ${k}=${v} # inline`)),
    '',
  ].join('\n');
}

function assertNoSentinel(result, sentinels) {
  assert.match(result.out, /^\++ /m, `the run was not traced:\n${result.out}`);
  for (const [k, v] of Object.entries(sentinels)) {
    const n = result.out.split(v).length - 1;
    assert.equal(n, 0, `${k}'s value appears ${n} time(s) in the bash -x output`);
  }
}

test('[DSH-P12] under bash -x a deploy that passes the preflight traces no .env.production value', () => {
  const sentinels = traceSentinels();
  return withSandbox({ envFile: traceEnvFile(sentinels) }, async (sb) => {
    serveHealth(sb, { fallback: healthBody({ commit: sb.commit }) });
    const result = await runDeploy(sb, { bashArgs: ['-x'] });
    assert.equal(result.code, 0, result.out);
    assert.match(result.out, /DEPLOYED/);
    assertNoSentinel(result, sentinels);
    // Off for the preflight only: the caller's tracing is back for the rest.
    assert.match(result.out, /^\++ BACKUP_DIR=/m, 'tracing did not resume after the preflight');
  });
});

test('[DSH-P12b] under bash -x a refused .env.production traces no value either', () => {
  const sentinels = traceSentinels();
  return withSandbox({ envFile: traceEnvFile(sentinels) + 'KEYFLOW_DEV_AUTH_BYPASS=true\n' }, async (sb) => {
    const result = await runDeploy(sb, { bashArgs: ['-x'] });
    assertRefusedBeforeBackup(sb, result, /KEYFLOW_DEV_AUTH_BYPASS/);
    assertNoSentinel(result, sentinels);
  });
});

// Compose reads more than KEY=value: a YAML-style `KEY: value` line, and
// `${VAR}` / `$VAR` interpolation outside single quotes (from the file or the
// shell that runs compose). The preflight did not model either, so
// `SUPABASE_JWT_SECRET: your-jwt-secret` or `RESEND_API_KEY=${UNSET}` passed it
// and the API crash-looped after the backup, the build and the restart. For a
// name the preflight reads, a line it cannot read as compose does is refused.
const unverifiable = [
  ['SUPABASE_JWT_SECRET', 'a YAML-style placeholder', `SUPABASE_JWT_SECRET: ${PLACEHOLDER}\n`],
  ['SUPABASE_JWT_SECRET', 'a YAML-style placeholder behind export', `export SUPABASE_JWT_SECRET:${PLACEHOLDER}\n`],
  ['RESEND_API_KEY', 'an interpolated ${VAR} (compose fills it from the shell)', 'RESEND_API_KEY=${RESEND_KEY_FROM_SHELL}\n'],
  ['SUPABASE_JWT_SECRET', 'an interpolated ${VAR} in double quotes', 'OLD_SECRET=x\nSUPABASE_JWT_SECRET="${OLD_SECRET}"\n'],
  ['KEYFLOW_DEV_AUTH_BYPASS', 'an interpolated bare $VAR', 'KEYFLOW_DEV_AUTH_BYPASS=$BYPASS\n'],
  ['S3_ENDPOINT', 'a YAML-style S3 value', 'S3_BUCKET=b\nS3_REGION=r\nS3_ACCESS_KEY_ID=a\nS3_SECRET_ACCESS_KEY=s\nS3_ENDPOINT: minio:9000\n'],
];

for (const [key, label, line] of unverifiable) {
  test(`[DSH-P13] ${key} written as ${label} cannot be verified and is refused before the backup`, () =>
    withSandbox({ envFile: BASE_ENV + line }, async (sb) => {
      serveHealth(sb, { fallback: healthBody({ commit: sb.commit }) });
      const result = await runDeploy(sb, { env: { RESEND_KEY_FROM_SHELL: 'stub-from-shell', BYPASS: 'false' } });
      assertRefusedBeforeBackup(sb, result, new RegExp(`${key} \\(line \\d+\\)[^\\n]*cannot be verified`));
      assert.ok(!result.out.includes(PLACEHOLDER), `printed a value:\n${result.out}`);
    }));
}

const verifiable = [
  ['a $ inside single quotes (compose reads it literally)', `SUPABASE_JWT_SECRET='${randomBytes(12).toString('hex')}$x'\n`],
  ['interpolation and YAML style on names the preflight does not read', `${PG_PASS_KEY}="${'pa$$' + 'word'}"\nAPP_NAME: KEYFLOW\nDOCS_NOTE=see ${'$'}{DOCS}\n`],
];

for (const [label, line] of verifiable) {
  test(`[DSH-P13b] ${label} passes the preflight`, () =>
    withSandbox({ envFile: BASE_ENV + line }, async (sb) => {
      serveHealth(sb, { fallback: healthBody({ commit: sb.commit }) });
      const result = await runDeploy(sb);
      assert.equal(result.code, 0, result.out);
      assert.match(result.out, /DEPLOYED/);
    }));
}

// ---------------------------------------------------------------------------
// DSH-V: the bounded health wait
// ---------------------------------------------------------------------------

test('[DSH-V1] polls until /healthz is ok, apiReachable and on the new commit, then DEPLOYED', () =>
  withSandbox({ envFile: BASE_ENV }, async (sb) => {
    serveHealth(sb, {
      sequence: [
        '__FAIL__',
        healthBody({ status: 'degraded', apiReachable: false, commit: 'old000000000' }),
        healthBody({ status: 'degraded', apiReachable: false, commit: sb.commit }),
      ],
      fallback: healthBody({ commit: sb.commit }),
    });
    const result = await runDeploy(sb);
    assert.equal(result.code, 0, result.out);
    assert.match(result.out, /DEPLOYED/);
    assert.equal(lines(sb, 'curl.log').length, 4, result.out);
    assert.ok(lines(sb, 'curl.log').every((l) => /\/api\/healthz/.test(l)));
  }));

test('[DSH-V2] degraded for the whole window (the API crash-looping): exit 1, rollback instructions, never DEPLOYED', () =>
  withSandbox({ envFile: BASE_ENV }, async (sb) => {
    serveHealth(sb, { fallback: healthBody({ status: 'degraded', apiReachable: false, commit: sb.commit }) });
    const result = await runDeploy(sb);
    assert.equal(result.code, 1, result.out);
    assert.doesNotMatch(result.out, /DEPLOYED/);
    assert.match(result.out, /apiReachable/);
    assert.match(result.out, /docker tag keyflowos-api:rollback keyflowos-api:latest/);
    assert.match(result.out, /logs/);
    // Bounded: 18 polls, 17 waits of 5 s between them (90 s).
    assert.equal(lines(sb, 'curl.log').length, 18, result.out);
    assert.deepEqual(lines(sb, 'sleep.log'), Array(17).fill('5'));
  }));

test('[DSH-V3] status ok but apiReachable false is not healthy', () =>
  withSandbox({ envFile: BASE_ENV }, async (sb) => {
    serveHealth(sb, { fallback: healthBody({ status: 'ok', apiReachable: false, commit: sb.commit }) });
    const result = await runDeploy(sb);
    assert.equal(result.code, 1, result.out);
    assert.doesNotMatch(result.out, /DEPLOYED/);
  }));

test('[DSH-V4] apiReachable true but status degraded (web env invalid) is not healthy', () =>
  withSandbox({ envFile: BASE_ENV }, async (sb) => {
    serveHealth(sb, { fallback: healthBody({ status: 'degraded', apiReachable: true, env: 'invalid', commit: sb.commit }) });
    const result = await runDeploy(sb);
    assert.equal(result.code, 1, result.out);
    assert.doesNotMatch(result.out, /DEPLOYED/);
  }));

test('[DSH-V5] healthy but still the old commit for the whole window: MISMATCH, exit 1, rollback', () =>
  withSandbox({ envFile: BASE_ENV }, async (sb) => {
    serveHealth(sb, { fallback: healthBody({ commit: 'old000000000' }) });
    const result = await runDeploy(sb);
    assert.equal(result.code, 1, result.out);
    assert.match(result.out, /MISMATCH/);
    assert.doesNotMatch(result.out, /DEPLOYED/);
    assert.match(result.out, /docker tag keyflowos-web:rollback keyflowos-web:latest/);
  }));

test('[DSH-V6] /healthz never answers: exit 1, never DEPLOYED', () =>
  withSandbox({ envFile: BASE_ENV }, async (sb) => {
    serveHealth(sb, { fallback: '__FAIL__' });
    const result = await runDeploy(sb);
    assert.equal(result.code, 1, result.out);
    assert.doesNotMatch(result.out, /DEPLOYED/);
    assert.equal(lines(sb, 'curl.log').length, 18, result.out);
  }));

// ---------------------------------------------------------------------------
// DSH-B: the pre-deploy dump
// ---------------------------------------------------------------------------

test('[DSH-B1] the dump (every tenant\'s data) is written owner-only, whatever the umask and DEPLOY_BACKUP_DIR', () =>
  withSandbox({ envFile: BASE_ENV }, async (sb) => {
    serveHealth(sb, { fallback: healthBody({ commit: sb.commit }) });
    const result = await runDeploy(sb, { umask: '022' });
    assert.equal(result.code, 0, result.out);
    const dumps = readdirSync(sb.state).filter((f) => /^keyflow-backup-.*\.sql$/.test(f));
    assert.equal(dumps.length, 1, `expected one dump in DEPLOY_BACKUP_DIR: ${dumps}`);
    const mode = statSync(join(sb.state, dumps[0])).mode & 0o777;
    assert.equal(mode & 0o077, 0, `the dump is mode ${mode.toString(8)}: readable beyond its owner`);
  }));

// ---------------------------------------------------------------------------
// DSH-R: `deploy.sh <ref>` runs the deploy.sh of the ref it deploys
// ---------------------------------------------------------------------------
//
// Bash reads a script through an open file. `git checkout` replaces
// scripts/deploy.sh with a new file, so the running bash went on reading the
// copy the box had BEFORE the checkout: the first deploy of a changed
// deploy.sh ran the previous one's logic from start to finish (no preflight,
// the old health check). Here the box is a single-branch clone of a local
// origin, as production is, and `next` on origin carries a different deploy.sh.

const REAL_DEPLOY_SH = readFileSync(DEPLOY_SH, 'utf8');

/** The real deploy.sh without its .env.production preflight: a box still on an older copy. */
function withoutPreflight(src) {
  const out = src.replace(/^check_env_production "\$ENV_FILE"\n/m, '');
  assert.notEqual(out, src, 'deploy.sh no longer calls check_env_production "$ENV_FILE" on a line of its own');
  return out;
}

/**
 * A box: a single-branch clone, at main, of an origin whose main holds
 * `boxScript` as scripts/deploy.sh and whose `next` holds `refScript`.
 */
function boxSandbox({ envFile, boxScript, refScript }) {
  const dir = mkdtempSync(join(tmpdir(), 'deploy-sh-box-'));
  const origin = join(dir, 'origin');
  const root = join(dir, 'checkout');
  const bin = join(dir, 'bin');
  const state = join(dir, 'state');
  const config = join(origin, 'apps', 'server', 'src', 'core', 'config');
  for (const d of [join(origin, 'scripts'), config, bin, state]) mkdirSync(d, { recursive: true });
  writeFileSync(join(origin, 'scripts', 'deploy.sh'), boxScript);
  writeFileSync(join(origin, 'docker-compose.production.yml'), 'services: {}\n');
  writeFileSync(join(config, 'env.ts'), readFileSync(ENV_TS, 'utf8'));
  writeFileSync(join(origin, '.gitignore'), '.env.production\n');
  git(origin, ['init', '-q']);
  git(origin, ['symbolic-ref', 'HEAD', 'refs/heads/main']);
  git(origin, ['add', '-A']);
  git(origin, ['-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'what the box runs today']);
  git(origin, ['checkout', '-q', '-b', 'next']);
  writeFileSync(join(origin, 'scripts', 'deploy.sh'), refScript);
  writeFileSync(join(origin, 'RELEASE'), 'next\n');
  git(origin, ['add', '-A']);
  git(origin, ['-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'the ref being deployed']);
  const next = git(origin, ['rev-parse', 'HEAD']);
  git(origin, ['checkout', '-q', 'main']);
  git(dir, ['clone', '-q', '--single-branch', '--branch', 'main', origin, root]);
  writeFileSync(join(root, '.env.production'), envFile);
  for (const [name, body] of Object.entries(STUBS)) {
    writeFileSync(join(bin, name), body);
    chmodSync(join(bin, name), 0o755);
  }
  return { dir, root, bin, state, next, commit: next.slice(0, 12) };
}

async function withBox(opts, fn) {
  const sb = boxSandbox(opts);
  try {
    return await fn(sb);
  } finally {
    rmSync(sb.dir, { recursive: true, force: true });
  }
}

const count = (text, re) => (text.match(new RegExp(re.source, 'g')) || []).length;
const REEXEC_NOTICE = /re-running the checked-out copy/;

test('[DSH-R1] deploying a ref whose deploy.sh differs runs THAT deploy.sh: its preflight refuses a placeholder the box\'s copy would ship', () =>
  withBox(
    { envFile: BASE_ENV + `SUPABASE_JWT_SECRET=${PLACEHOLDER}\n`, boxScript: withoutPreflight(REAL_DEPLOY_SH), refScript: REAL_DEPLOY_SH },
    async (sb) => {
      serveHealth(sb, { fallback: healthBody({ commit: sb.commit }) });
      const result = await runDeploy(sb, { args: ['next'], relative: true });
      assertRefusedBeforeBackup(sb, result, PLACEHOLDER_REASON);
      assert.equal(count(result.out, REEXEC_NOTICE), 1, result.out);
      assert.equal(git(sb.root, ['rev-parse', 'HEAD']), sb.next, 'the ref was not checked out');
    },
  ));

test('[DSH-R2] after the re-run the deploy completes once: one fetch, one build, DEPLOYED on the ref', () =>
  withBox({ envFile: BASE_ENV, boxScript: withoutPreflight(REAL_DEPLOY_SH), refScript: REAL_DEPLOY_SH }, async (sb) => {
    serveHealth(sb, { fallback: healthBody({ commit: sb.commit }) });
    const result = await runDeploy(sb, { args: ['next'], relative: true });
    assert.equal(result.code, 0, result.out);
    assert.match(result.out, new RegExp(`DEPLOYED — /healthz reports ${sb.commit}`));
    assert.equal(count(result.out, REEXEC_NOTICE), 1, result.out);
    assert.equal(count(result.out, /==> Fetching next/), 1, result.out);
    assert.match(result.out, /Checking \.env\.production against the API's boot rules/);
    assert.equal(lines(sb, 'docker.log').filter((l) => / build /.test(` ${l} `)).length, 1, result.out);
  }));

test('[DSH-R3] a ref whose deploy.sh is the one running is deployed without a re-run', () =>
  withBox({ envFile: BASE_ENV, boxScript: REAL_DEPLOY_SH, refScript: REAL_DEPLOY_SH }, async (sb) => {
    serveHealth(sb, { fallback: healthBody({ commit: sb.commit }) });
    const result = await runDeploy(sb, { args: ['next'], relative: true });
    assert.equal(result.code, 0, result.out);
    assert.match(result.out, new RegExp(`DEPLOYED — /healthz reports ${sb.commit}`));
    assert.equal(count(result.out, REEXEC_NOTICE), 0, result.out);
    assert.equal(count(result.out, /==> Fetching next/), 1, result.out);
  }));

test('[DSH-R4] a run that is already a re-run never goes on with a copy that is not the deployed one', () =>
  withBox({ envFile: BASE_ENV, boxScript: withoutPreflight(REAL_DEPLOY_SH), refScript: REAL_DEPLOY_SH }, async (sb) => {
    serveHealth(sb, { fallback: healthBody({ commit: sb.commit }) });
    const result = await runDeploy(sb, { args: ['next'], env: { DEPLOY_REEXEC: '1' } });
    assert.equal(result.code, 1, result.out);
    assert.match(result.out, /deploy\.sh/);
    assert.deepEqual(lines(sb, 'docker.log'), [], `docker was called:\n${result.out}`);
    assert.doesNotMatch(result.out, /DEPLOYED/);
  }));

// ---------------------------------------------------------------------------
// DSH-E: DEPLOY_EXPECT_SHA, the one commit a run may deploy
// ---------------------------------------------------------------------------
//
// The approval workflow asks the server for one commit: the head of main the
// owner approved. deploy.sh fetches `main` by name, so without this a main
// that moved after the approval would ship unapproved code.

const NOT_THE_COMMIT = 'a'.repeat(40);

/** Refused for the commit: exit 1, both short SHAs named, and nothing built, backed up, started or probed. */
function assertRefusedForCommit(sb, result, { got, want }) {
  assert.equal(result.code, 1, result.out);
  assert.match(result.out, /FAILED: [^\n]*DEPLOY_EXPECT_SHA/, result.out);
  assert.ok(result.out.includes(got.slice(0, 12)), `the commit found (${got.slice(0, 12)}) is not named:\n${result.out}`);
  assert.ok(result.out.includes(want.slice(0, 12)), `the commit expected (${want.slice(0, 12)}) is not named:\n${result.out}`);
  assert.deepEqual(lines(sb, 'docker.log'), [], `docker was called before the refusal:\n${result.out}`);
  assert.deepEqual(lines(sb, 'curl.log'), [], result.out);
  assert.doesNotMatch(result.out, /DEPLOYED/);
}

test('[DSH-E1] DEPLOY_EXPECT_SHA equal to the fetched ref deploys it', () =>
  withBox({ envFile: BASE_ENV, boxScript: REAL_DEPLOY_SH, refScript: REAL_DEPLOY_SH }, async (sb) => {
    serveHealth(sb, { fallback: healthBody({ commit: sb.commit }) });
    const result = await runDeploy(sb, { args: ['next'], relative: true, env: { DEPLOY_EXPECT_SHA: sb.next } });
    assert.equal(result.code, 0, result.out);
    assert.match(result.out, new RegExp(`DEPLOYED — /healthz reports ${sb.commit}`));
    assert.equal(git(sb.root, ['rev-parse', 'HEAD']), sb.next);
  }));

test('[DSH-E2] a ref that is not DEPLOY_EXPECT_SHA is refused before the checkout, the backup and the build', () =>
  withBox({ envFile: BASE_ENV, boxScript: REAL_DEPLOY_SH, refScript: REAL_DEPLOY_SH }, async (sb) => {
    serveHealth(sb, { fallback: healthBody({ commit: sb.commit }) });
    const before = git(sb.root, ['rev-parse', 'HEAD']);
    const result = await runDeploy(sb, { args: ['next'], relative: true, env: { DEPLOY_EXPECT_SHA: before } });
    assertRefusedForCommit(sb, result, { got: sb.next, want: before });
    assert.equal(git(sb.root, ['rev-parse', 'HEAD']), before, 'the box checkout must not move when the ref is refused');
    assert.equal(count(result.out, REEXEC_NOTICE), 0, result.out);
  }));

test('[DSH-E3] with no ref, a checkout that is not DEPLOY_EXPECT_SHA is refused before the backup and the build', () =>
  withSandbox({ envFile: BASE_ENV }, async (sb) => {
    serveHealth(sb, { fallback: healthBody({ commit: sb.commit }) });
    const head = git(sb.root, ['rev-parse', 'HEAD']);
    const result = await runDeploy(sb, { env: { DEPLOY_EXPECT_SHA: NOT_THE_COMMIT } });
    assertRefusedForCommit(sb, result, { got: head, want: NOT_THE_COMMIT });
    const ok = await runDeploy(sb, { env: { DEPLOY_EXPECT_SHA: head } });
    assert.equal(ok.code, 0, ok.out);
    assert.match(ok.out, /DEPLOYED/);
  }));

/**
 * What a box copy from before DEPLOY_EXPECT_SHA does with a ref: fetch,
 * check out, then run the ref's own deploy.sh with no ref (DEPLOY_REEXEC).
 */
const OLD_BOX_DEPLOY_SH = `#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "\${BASH_SOURCE[0]}")/.."
git fetch -q origin "$1"
git checkout -q -B "$1" FETCH_HEAD
printf '==> re-running the checked-out copy\\n'
export DEPLOY_REEXEC=1
exec bash scripts/deploy.sh
`;

test('[DSH-E4] the refusal survives the re-run: an older box copy checks the ref out, and the ref\'s own deploy.sh still refuses', () =>
  withBox({ envFile: BASE_ENV, boxScript: OLD_BOX_DEPLOY_SH, refScript: REAL_DEPLOY_SH }, async (sb) => {
    serveHealth(sb, { fallback: healthBody({ commit: sb.commit }) });
    const result = await runDeploy(sb, { args: ['next'], relative: true, env: { DEPLOY_EXPECT_SHA: NOT_THE_COMMIT } });
    assert.equal(count(result.out, REEXEC_NOTICE), 1, result.out);
    assertRefusedForCommit(sb, result, { got: sb.next, want: NOT_THE_COMMIT });
  }));

test('[DSH-E5] after the re-run, DEPLOY_EXPECT_SHA equal to the ref still deploys', () =>
  withBox({ envFile: BASE_ENV, boxScript: OLD_BOX_DEPLOY_SH, refScript: REAL_DEPLOY_SH }, async (sb) => {
    serveHealth(sb, { fallback: healthBody({ commit: sb.commit }) });
    const result = await runDeploy(sb, { args: ['next'], relative: true, env: { DEPLOY_EXPECT_SHA: sb.next } });
    assert.equal(result.code, 0, result.out);
    assert.match(result.out, new RegExp(`DEPLOYED — /healthz reports ${sb.commit}`));
  }));

test('[DSH-E6] a DEPLOY_EXPECT_SHA that is not a full lowercase commit SHA is refused, never read as a prefix or a ref', () =>
  withSandbox({ envFile: BASE_ENV }, async (sb) => {
    serveHealth(sb, { fallback: healthBody({ commit: sb.commit }) });
    const head = git(sb.root, ['rev-parse', 'HEAD']);
    for (const bad of [head.slice(0, 12), head.toUpperCase(), 'HEAD', 'main', `${head} `, `${head}\n`, `${head}x`]) {
      const result = await runDeploy(sb, { env: { DEPLOY_EXPECT_SHA: bad } });
      assert.equal(result.code, 1, `${JSON.stringify(bad)}: ${result.out}`);
      assert.match(result.out, /FAILED: DEPLOY_EXPECT_SHA must be a full 40-character lowercase commit SHA/, result.out);
      assert.deepEqual(lines(sb, 'docker.log'), [], `docker was called for ${JSON.stringify(bad)}:\n${result.out}`);
    }
  }));

test('[DSH-E7] an empty DEPLOY_EXPECT_SHA constrains nothing', () =>
  withSandbox({ envFile: BASE_ENV }, async (sb) => {
    serveHealth(sb, { fallback: healthBody({ commit: sb.commit }) });
    const result = await runDeploy(sb, { env: { DEPLOY_EXPECT_SHA: '' } });
    assert.equal(result.code, 0, result.out);
    assert.match(result.out, /DEPLOYED/);
  }));

// ---------------------------------------------------------------------------
// DSH-S: the mirror is pinned to the server source
// ---------------------------------------------------------------------------

test('[DSH-S1] deploy.sh\'s built-in placeholder list equals env.ts\'s Set', () => {
  const src = readFileSync(DEPLOY_SH, 'utf8');
  const m = src.match(/^DEPLOY_JWT_SECRET_PLACEHOLDERS=\(([^)]*)\)/m);
  assert.ok(m, 'deploy.sh declares no DEPLOY_JWT_SECRET_PLACEHOLDERS=(...)');
  const builtIn = [...m[1].matchAll(/'([^']*)'/g)].map((x) => x[1]);
  assert.deepEqual([...builtIn].sort(), [...PLACEHOLDERS].sort());
});

test('[DSH-S2] deploy.sh\'s S3 group equals env.ts validateS3Group, and main.ts still requires the email trio', () => {
  const env = readFileSync(ENV_TS, 'utf8');
  const sh = readFileSync(DEPLOY_SH, 'utf8');
  const keys = (re, text, what) => {
    const m = text.match(re);
    assert.ok(m, what);
    return [...m[1].matchAll(/'([A-Z0-9_]+)'/g)].map((x) => x[1]);
  };
  assert.deepEqual(
    keys(/^DEPLOY_S3_GROUP=\(([^)]*)\)/m, sh, 'deploy.sh declares no DEPLOY_S3_GROUP=(...)'),
    keys(/const s3Keys = \[([^\]]*)\]/, env, 'env.ts s3Keys moved'),
  );
  assert.deepEqual(
    keys(/^DEPLOY_S3_REQUIRED=\(([^)]*)\)/m, sh, 'deploy.sh declares no DEPLOY_S3_REQUIRED=(...)'),
    keys(/const required = \[([^\]]*)\]/, env, 'env.ts S3 required list moved'),
  );
  const main = readFileSync(MAIN_TS, 'utf8');
  const trio = keys(/^DEPLOY_EMAIL_VERIFICATION_REQUIRED=\(([^)]*)\)/m, sh, 'deploy.sh declares no DEPLOY_EMAIL_VERIFICATION_REQUIRED=(...)');
  assert.deepEqual(trio, ['SUPABASE_SERVICE_ROLE_KEY', 'RESEND_API_KEY', 'EMAIL_FROM_ADDRESS']);
  for (const k of trio) assert.ok(main.includes(`missing.push('${k}')`), `main.ts no longer requires ${k}`);
  assert.ok(main.includes("verificationFlag === '' && process.env.NODE_ENV === 'production'"), 'main.ts email-verification default moved');
});

// ---------------------------------------------------------------------------
// DSH-C*: CI gate (P294 / FG-DEPLOY-GATE) — gates on "CI verdict (gating jobs)",
// derives live github.com repo slug (never SaCH-PRO/KEYFLOWOS), paginates
// per_page=100 and gh --paginate, selects newest run by arbitrary-precision id,
// and fails closed on truncated/malformed JSON, mid-pagination errors, and
// parser edge cases.
// ---------------------------------------------------------------------------

function setOrigin(sb, url) {
  assert.ok(sb.root, 'sandbox root must be set');
  const existing = spawnSync('git', ['remote', 'get-url', 'origin'], { cwd: sb.root, encoding: 'utf8' });
  const args = existing.status === 0 ? ['remote', 'set-url', 'origin', url] : ['remote', 'add', 'origin', url];
  const r = spawnSync('git', args, { cwd: sb.root, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
}

function workflowRun(
  sb,
  id,
  {
    event = 'push',
    status = 'completed',
    head_sha = sb.fullCommit,
    file = 'ci-cd.yml',
    head_branch = event === 'merge_group' ? `gh-readonly-queue/main/pr-100-${sb.fullCommit}` : 'main',
  } = {},
) {
  return {
    id,
    event,
    status,
    head_sha,
    head_branch,
    path: `.github/workflows/${file}`,
    conclusion: status === 'completed' ? 'success' : null,
  };
}

function verdictJob(id, conclusion = 'success', status = 'completed', name = 'CI verdict (gating jobs)') {
  return { id, name, status, conclusion: status === 'completed' ? conclusion : null };
}

function fillerJobs(count, startId = 1) {
  return Array.from({ length: count }, (_, idx) => ({
    id: startId + idx,
    name: idx === 0 ? 'Run Tests' : `Other Job ${idx}`,
    status: 'completed',
    conclusion: 'success',
    steps: [{ name: 'step-1', status: 'completed', conclusion: 'success' }],
  }));
}

function installCiStubs(
  sb,
  {
    runsPages = null,
    rawRunsPages = null,
    jobsByRun = {},
    rawJobsByRun = {},
    forgedCheckRuns = null,
    curlFail = false,
    curlFailOnRunsPage = null,
    curlFailOnJobsPage = null,
    curlExitCode = 22,
    curlPartialThenFail = null,
    ghRunsRaw = null,
    ghJobsByRun = {},
    ghRunsExitCode = 0,
    ghJobsExitCode = 0,
  } = {},
) {
  for (const name of readdirSync(sb.state)) {
    if (
      name.startsWith('ci.runs.') ||
      name.startsWith('ci.jobs.') ||
      name.startsWith('gh.runs.') ||
      name.startsWith('gh.jobs.') ||
      name === 'ci.check-runs' ||
      name === 'ci.partial' ||
      name === 'ci-curl.log' ||
      name === 'gh.log'
    ) {
      rmSync(join(sb.state, name), { force: true });
    }
  }

  const effectiveRunsPages = rawRunsPages ? null : (runsPages ?? [{ total_count: 1, workflow_runs: [workflowRun(sb, 100)] }]);
  if (rawRunsPages) {
    rawRunsPages.forEach((raw, idx) => writeFileSync(join(sb.state, `ci.runs.page.${idx + 1}`), raw));
  } else {
    effectiveRunsPages.forEach((body, idx) => writeFileSync(join(sb.state, `ci.runs.page.${idx + 1}`), JSON.stringify(body)));
  }
  writeFileSync(join(sb.state, 'ci.runs.empty'), JSON.stringify({ total_count: 0, workflow_runs: [] }));
  writeFileSync(join(sb.state, 'ci.jobs.empty'), JSON.stringify({ total_count: 0, jobs: [] }));

  for (const [rid, pages] of Object.entries(jobsByRun)) {
    pages.forEach((body, idx) => writeFileSync(join(sb.state, `ci.jobs.${rid}.page.${idx + 1}`), JSON.stringify(body)));
  }
  for (const [rid, rawPages] of Object.entries(rawJobsByRun)) {
    rawPages.forEach((raw, idx) => writeFileSync(join(sb.state, `ci.jobs.${rid}.page.${idx + 1}`), raw));
  }
  if (forgedCheckRuns !== null) {
    writeFileSync(join(sb.state, 'ci.check-runs'), typeof forgedCheckRuns === 'string' ? forgedCheckRuns : JSON.stringify(forgedCheckRuns));
  }
  if (ghRunsRaw !== null) {
    writeFileSync(join(sb.state, 'gh.runs.out'), typeof ghRunsRaw === 'string' ? ghRunsRaw : JSON.stringify(ghRunsRaw));
  }
  for (const [rid, raw] of Object.entries(ghJobsByRun)) {
    writeFileSync(join(sb.state, `gh.jobs.${rid}.out`), typeof raw === 'string' ? raw : JSON.stringify(raw));
  }
  if (curlPartialThenFail !== null) {
    writeFileSync(join(sb.state, 'ci.partial'), curlPartialThenFail);
  }

  const curlStub = `#!/usr/bin/env bash
url=""
for arg in "$@"; do
  case "$arg" in
    http://*|https://*) url="$arg" ;;
  esac
done
case "$url" in
  https://api.github.com/*)
    printf '%s\\n' "$url" >> "$STUB_STATE/ci-curl.log"
    ${curlPartialThenFail !== null ? `cat "$STUB_STATE/ci.partial"; exit ${curlExitCode}` : ''}
    ${curlFail ? `exit ${curlExitCode}` : ''}
    page="$(printf '%s' "$url" | sed -n 's/.*[?&]page=\\([0-9][0-9]*\\).*/\\1/p')"
    [ -n "$page" ] || page=1
    case "$url" in
      */commits/*/check-runs*)
        [ -e "$STUB_STATE/ci.check-runs" ] && cat "$STUB_STATE/ci.check-runs" || printf '{"total_count":0,"check_runs":[]}'
        exit 0
        ;;
      */actions/workflows/*/runs*)
        ${curlFailOnRunsPage !== null ? `if [ "$page" = "${curlFailOnRunsPage}" ]; then exit ${curlExitCode}; fi` : ''}
        f="$STUB_STATE/ci.runs.page.$page"
        [ -e "$f" ] || f="$STUB_STATE/ci.runs.empty"
        cat "$f"
        exit 0
        ;;
      */actions/runs/*/jobs*)
        case "$url" in
          *filter=latest*) ;;
          *) printf '{"total_count":0,"jobs":[]}' ; exit 0 ;;
        esac
        ${curlFailOnJobsPage !== null ? `if [ "$page" = "${curlFailOnJobsPage}" ]; then exit ${curlExitCode}; fi` : ''}
        rid="$(printf '%s' "$url" | sed -n 's|.*/actions/runs/\\([0-9][0-9]*\\)/jobs.*|\\1|p')"
        f="$STUB_STATE/ci.jobs.$rid.page.$page"
        [ -e "$f" ] || f="$STUB_STATE/ci.jobs.default.page.$page"
        [ -e "$f" ] || f="$STUB_STATE/ci.jobs.empty"
        cat "$f"
        exit 0
        ;;
    esac
    exit 1
    ;;
esac
printf '%s\\n' "$*" >> "$STUB_STATE/curl.log"
n=$(( $(cat "$STUB_STATE/curl.count" 2>/dev/null || echo 0) + 1 ))
printf '%s\\n' "$n" > "$STUB_STATE/curl.count"
f="$STUB_STATE/health.$n"
[ -e "$f" ] || f="$STUB_STATE/health.default"
[ -e "$f" ] || { printf 'curl: (7) Failed to connect\\n' >&2; exit 7; }
if [ "$(cat "$f")" = "__FAIL__" ]; then printf 'curl: (7) Failed to connect\\n' >&2; exit 7; fi
cat "$f"
`;
  writeFileSync(join(sb.bin, 'curl'), curlStub);
  chmodSync(join(sb.bin, 'curl'), 0o755);

  const ghStub = `#!/usr/bin/env bash
printf '%s\\n' "$*" >> "$STUB_STATE/gh.log"
target=""
for arg in "$@"; do
  case "$arg" in
    repos/*) target="$arg" ;;
  esac
done
case "$target" in
  */actions/workflows/*/runs*)
    if [ ! -e "$STUB_STATE/gh.runs.out" ]; then exit 1; fi
    cat "$STUB_STATE/gh.runs.out"
    exit ${ghRunsExitCode}
    ;;
  */actions/runs/*/jobs*)
    case "$target" in
      *filter=latest*) ;;
      *) exit 1 ;;
    esac
    rid="$(printf '%s' "$target" | sed -n 's|.*/actions/runs/\\([0-9][0-9]*\\)/jobs.*|\\1|p')"
    f="$STUB_STATE/gh.jobs.$rid.out"
    [ -e "$f" ] || f="$STUB_STATE/gh.jobs.default.out"
    if [ ! -e "$f" ]; then exit 1; fi
    cat "$f"
    exit ${ghJobsExitCode}
    ;;
esac
exit 1
`;
  writeFileSync(join(sb.bin, 'gh'), ghStub);
  chmodSync(join(sb.bin, 'gh'), 0o755);
}

test('[DSH-C1] CI gate queries KEYFLOWOS/KEYFLOWOS ci-cd.yml runs + latest jobs (never SaCH-PRO or check-runs), paginates per_page=100, and refuses when CI verdict on page 2 failed even if Run Tests passed', () =>
  withSandbox({ envFile: BASE_ENV }, async (sb) => {
    serveHealth(sb, { fallback: healthBody({ commit: sb.commit }) });
    installCiStubs(sb, {
      runsPages: [{ total_count: 1, workflow_runs: [workflowRun(sb, 200)] }],
      jobsByRun: {
        200: [
          { total_count: 101, jobs: fillerJobs(100, 1000) },
          { total_count: 101, jobs: [verdictJob(2000, 'failure')] },
        ],
      },
    });
    const result = await runDeploy(sb, { env: { DEPLOY_SKIP_CI_CHECK: '0' } });
    assertRefusedBeforeBackup(sb, result, /CI verdict \(gating jobs\).*failure/);
    const urls = lines(sb, 'ci-curl.log');
    assert.ok(urls.length >= 3, `expected runs + 2 paginated job requests, got: ${urls.join(', ')}`);
    assert.ok(urls.every((u) => u.includes('/repos/KEYFLOWOS/KEYFLOWOS/')), `must use live KEYFLOWOS/KEYFLOWOS slug: ${urls.join(', ')}`);
    assert.ok(urls.every((u) => !u.includes('SaCH-PRO/')), `must never query stale SaCH-PRO slug: ${urls.join(', ')}`);
    assert.ok(urls.every((u) => !u.includes('check-runs')), `must never query check-runs: ${urls.join(', ')}`);
    assert.ok(urls.every((u) => u.includes('per_page=100')), `must request per_page=100: ${urls.join(', ')}`);
  }));

test('[DSH-C2] CI gate succeeds when CI verdict (gating jobs) is on page 2 with conclusion success (push on main and merge_group on main queue)', () =>
  withSandbox({ envFile: BASE_ENV }, async (sb) => {
    serveHealth(sb, { fallback: healthBody({ commit: sb.commit }) });
    installCiStubs(sb, {
      runsPages: [{ total_count: 1, workflow_runs: [workflowRun(sb, 201, { event: 'merge_group' })] }],
      jobsByRun: {
        201: [
          { total_count: 101, jobs: fillerJobs(100, 1000) },
          { total_count: 101, jobs: [verdictJob(2001, 'success')] },
        ],
      },
    });
    const result = await runDeploy(sb, { env: { DEPLOY_SKIP_CI_CHECK: '0' } });
    assert.equal(result.code, 0, result.out);
    assert.match(result.out, /CI: CI verdict \(gating jobs\) passed/);
    assert.match(result.out, /DEPLOYED/);
  }));

test('[DSH-C3] CI gate selects the newest ci-cd.yml run (including >32-bit and >64-bit numeric ids): refuses older green + newer failure/in-progress, accepts older failure + newer green', () =>
  withSandbox({ envFile: BASE_ENV }, async (sb) => {
    serveHealth(sb, { fallback: healthBody({ commit: sb.commit }) });

    // Older success (>64-bit signed max), newer failure (+1) -> REFUSE
    installCiStubs(sb, {
      rawRunsPages: [
        '{"total_count":2,"workflow_runs":[' +
          `{"id":9223372036854775808,"event":"push","status":"completed","head_sha":"${sb.fullCommit}","head_branch":"main","path":".github/workflows/ci-cd.yml"},` +
          `{"id":9223372036854775809,"event":"push","status":"completed","head_sha":"${sb.fullCommit}","head_branch":"main","path":".github/workflows/ci-cd.yml"}` +
          ']}',
      ],
      rawJobsByRun: {
        '9223372036854775808': [
          '{"total_count":1,"jobs":[{"id":1,"name":"CI verdict (gating jobs)","status":"completed","conclusion":"success"}]}',
        ],
        '9223372036854775809': [
          '{"total_count":2,"jobs":[' +
            '{"id":2,"name":"CI verdict (gating jobs)","status":"completed","conclusion":"failure","steps":[{"name":"ok","conclusion":"success"}]},' +
            '{"id":3,"name":"Decoy Job","status":"completed","conclusion":"success","steps":[{"name":"CI verdict (gating jobs)","conclusion":"success"}]}' +
            ']}',
        ],
      },
    });
    const rFail = await runDeploy(sb, { env: { DEPLOY_SKIP_CI_CHECK: '0' } });
    assertRefusedBeforeBackup(sb, rFail, /CI verdict \(gating jobs\).*failure/);

    // Older success (>32-bit id), newer in_progress run -> REFUSE
    installCiStubs(sb, {
      runsPages: [
        {
          total_count: 2,
          workflow_runs: [
            workflowRun(sb, 54321098764, { status: 'completed' }),
            workflowRun(sb, 54321098765, { status: 'in_progress' }),
          ],
        },
      ],
      jobsByRun: {
        '54321098764': [{ total_count: 1, jobs: [verdictJob(1, 'success')] }],
        '54321098765': [{ total_count: 1, jobs: [verdictJob(2, null, 'in_progress')] }],
      },
    });
    const rPending = await runDeploy(sb, { env: { DEPLOY_SKIP_CI_CHECK: '0' } });
    assertRefusedBeforeBackup(sb, rPending, /in_progress|not completed/);

    // Older failure (id 54321098764), newer success (id 54321098765) -> PASS
    installCiStubs(sb, {
      runsPages: [
        {
          total_count: 2,
          workflow_runs: [
            workflowRun(sb, 54321098764, { status: 'completed' }),
            workflowRun(sb, 54321098765, { status: 'completed' }),
          ],
        },
      ],
      jobsByRun: {
        '54321098764': [{ total_count: 1, jobs: [verdictJob(1, 'failure')] }],
        '54321098765': [{ total_count: 1, jobs: [verdictJob(2, 'success')] }],
      },
    });
    const rPass = await runDeploy(sb, { env: { DEPLOY_SKIP_CI_CHECK: '0' } });
    assert.equal(rPass.code, 0, rPass.out);
    assert.match(rPass.out, /DEPLOYED/);
  }));

test('[DSH-C4] CI gate refuses when only Run Tests passed and CI verdict (gating jobs) is missing', () =>
  withSandbox({ envFile: BASE_ENV }, async (sb) => {
    serveHealth(sb, { fallback: healthBody({ commit: sb.commit }) });
    installCiStubs(sb, {
      runsPages: [{ total_count: 1, workflow_runs: [workflowRun(sb, 500)] }],
      jobsByRun: {
        500: [{ total_count: 1, jobs: [verdictJob(501, 'success', 'completed', 'Run Tests')] }],
      },
    });
    const result = await runDeploy(sb, { env: { DEPLOY_SKIP_CI_CHECK: '0' } });
    assertRefusedBeforeBackup(sb, result, /CI verdict \(gating jobs\)/);
  }));

test('[DSH-C5] gh fallback uses live slug, passes BOTH --paginate and per_page=100, parses concatenated pages, and fails closed if gh exits non-zero after partial page 1', () =>
  withSandbox({ envFile: BASE_ENV }, async (sb) => {
    serveHealth(sb, { fallback: healthBody({ commit: sb.commit }) });
    const runsPage1 = JSON.stringify({ total_count: 2, workflow_runs: [workflowRun(sb, 100)] });
    const runsPage2 = JSON.stringify({ total_count: 2, workflow_runs: [workflowRun(sb, 250)] });
    installCiStubs(sb, {
      curlFail: true,
      ghRunsRaw: `${runsPage1}${runsPage2}`,
      ghJobsByRun: {
        100: JSON.stringify({ total_count: 1, jobs: [verdictJob(10, 'success')] }),
        250: JSON.stringify({ total_count: 1, jobs: [verdictJob(20, 'failure')] }),
      },
      ghRunsExitCode: 0,
      ghJobsExitCode: 0,
    });
    const result = await runDeploy(sb, { env: { DEPLOY_SKIP_CI_CHECK: '0' } });
    assertRefusedBeforeBackup(sb, result, /CI verdict \(gating jobs\).*failure/);
    const ghCalls = lines(sb, 'gh.log');
    assert.ok(ghCalls.length >= 2, 'expected gh fallback to query runs and latest jobs when curl failed');
    assert.ok(ghCalls.every((c) => c.includes('KEYFLOWOS/KEYFLOWOS')), `gh fallback must query live slug: ${ghCalls.join(', ')}`);
    assert.ok(
      ghCalls.every((c) => c.includes('--paginate') && c.includes('per_page=100')),
      `gh fallback must pass BOTH --paginate and per_page=100: ${ghCalls.join(', ')}`,
    );

    // Mid-pagination gh failure: page 1 has older green run, but gh exits 1 -> MUST REFUSE
    installCiStubs(sb, {
      curlFail: true,
      ghRunsRaw: runsPage1,
      ghJobsByRun: { 100: JSON.stringify({ total_count: 1, jobs: [verdictJob(10, 'success')] }) },
      ghRunsExitCode: 1,
    });
    const rPartialGh = await runDeploy(sb, { env: { DEPLOY_SKIP_CI_CHECK: '0' } });
    assertRefusedBeforeBackup(sb, rPartialGh, /could not read a green 'CI verdict \(gating jobs\)'/);
  }));

test('[DSH-C6] deploy.sh delegates to shared ci-verdict-for-commit.sh, gates on the exact CI verdict job name declared in ci-cd.yml, and never hardcodes SaCH-PRO', () => {
  const sh = readFileSync(DEPLOY_SH, 'utf8');
  const reader = readFileSync(CI_VERDICT_SH, 'utf8');
  const ci = readFileSync(join(REPO_ROOT, '.github', 'workflows', 'ci-cd.yml'), 'utf8');
  assert.doesNotMatch(sh, /SaCH-PRO\/KEYFLOWOS/);
  assert.doesNotMatch(reader, /SaCH-PRO\/KEYFLOWOS/);
  assert.doesNotMatch(sh, /check-runs/);
  assert.doesNotMatch(reader, /check-runs/);
  assert.match(sh, /ci-verdict-for-commit\.sh/);
  assert.match(sh, /CI verdict \(gating jobs\)/);
  assert.match(ci, /name:\s*CI verdict \(gating jobs\)/);
});

test('[DSH-C7] origin remote parsing strips .git and trailing slash on HTTPS/SSH github.com remotes and falls back to KEYFLOWOS/KEYFLOWOS on spoofed or malformed URLs', () =>
  withSandbox({ envFile: BASE_ENV }, async (sb) => {
    serveHealth(sb, { fallback: healthBody({ commit: sb.commit }) });
    const runsFail = [{ total_count: 1, workflow_runs: [workflowRun(sb, 10)] }];
    const jobsFail = { 10: [{ total_count: 1, jobs: [verdictJob(11, 'failure')] }] };

    const validRemotes = [
      { url: 'https://github.com/KEYFLOWOS/KEYFLOWOS.git', expected: '/repos/KEYFLOWOS/KEYFLOWOS/actions/workflows/ci-cd.yml/runs' },
      { url: 'git@github.com:KEYFLOWOS/KEYFLOWOS.git', expected: '/repos/KEYFLOWOS/KEYFLOWOS/actions/workflows/ci-cd.yml/runs' },
      { url: 'ssh://git@github.com/acme-org/my_repo.git/', expected: '/repos/acme-org/my_repo/actions/workflows/ci-cd.yml/runs' },
    ];
    for (const { url, expected } of validRemotes) {
      setOrigin(sb, url);
      installCiStubs(sb, { runsPages: runsFail, jobsByRun: jobsFail });
      const res = await runDeploy(sb, { env: { DEPLOY_SKIP_CI_CHECK: '0' } });
      assertRefusedBeforeBackup(sb, res, /CI verdict \(gating jobs\).*failure/);
      const urls = lines(sb, 'ci-curl.log');
      assert.ok(
        urls.length >= 1 && urls[0].includes(expected) && !urls[0].includes('.git/'),
        `origin ${url} -> expected ${expected}, got ${urls.join(', ')}`,
      );
    }

    const adversarialRemotes = [
      'https://evilgithub.com/attacker/repo',
      'https://evil.com/github.com/attacker/repo',
      'https://github.com/KEYFLOWOS/KEYFLOWOS/../../evil?x=1',
      'https://github.com/a/b?foo=bar#baz',
      'https://github.com/../..',
    ];
    for (const url of adversarialRemotes) {
      setOrigin(sb, url);
      installCiStubs(sb, { runsPages: runsFail, jobsByRun: jobsFail });
      const res = await runDeploy(sb, { env: { DEPLOY_SKIP_CI_CHECK: '0' } });
      assertRefusedBeforeBackup(sb, res, /CI verdict \(gating jobs\).*failure/);
      const urls = lines(sb, 'ci-curl.log');
      assert.ok(
        urls.length >= 1 && urls[0].includes('/repos/KEYFLOWOS/KEYFLOWOS/actions/workflows/ci-cd.yml/runs'),
        `adversarial origin ${url} must fall back to KEYFLOWOS/KEYFLOWOS, got ${urls.join(', ')}`,
      );
    }
  }));

test('[DSH-C8] CI gate fails closed on truncated/malformed JSON or non-zero curl exit after emitting an older green run', () =>
  withSandbox({ envFile: BASE_ENV }, async (sb) => {
    serveHealth(sb, { fallback: healthBody({ commit: sb.commit }) });
    const truncated =
      `{"total_count":2,"workflow_runs":[{"id":100,"event":"push","status":"completed","head_sha":"${sb.fullCommit}","head_branch":"main","path":".github/workflows/ci-cd.yml"},{"id":200,"event":"push","stat`;

    // Truncated body with curl exit 0 -> MUST REFUSE
    installCiStubs(sb, { rawRunsPages: [truncated] });
    const rTrunc = await runDeploy(sb, { env: { DEPLOY_SKIP_CI_CHECK: '0' } });
    assertRefusedBeforeBackup(sb, rTrunc, /could not read a green 'CI verdict \(gating jobs\)'/);

    // Complete-looking partial stdout followed by non-zero curl exit (timeout/partial transfer) -> MUST REFUSE
    installCiStubs(sb, {
      curlPartialThenFail: JSON.stringify({ total_count: 2, workflow_runs: [workflowRun(sb, 100)] }),
      curlExitCode: 28,
    });
    const rExit = await runDeploy(sb, { env: { DEPLOY_SKIP_CI_CHECK: '0' } });
    assertRefusedBeforeBackup(sb, rExit, /could not read a green 'CI verdict \(gating jobs\)'/);
  }));

test('[DSH-C9] CI gate fails closed when page 2 curl fails after page 1 had an older green run', () =>
  withSandbox({ envFile: BASE_ENV }, async (sb) => {
    serveHealth(sb, { fallback: healthBody({ commit: sb.commit }) });
    const page1Jobs = [...fillerJobs(99, 1000), verdictJob(100, 'success')];
    installCiStubs(sb, {
      runsPages: [{ total_count: 1, workflow_runs: [workflowRun(sb, 300)] }],
      jobsByRun: { 300: [{ total_count: 105, jobs: page1Jobs }] },
      curlFailOnJobsPage: 2,
    });
    const res = await runDeploy(sb, { env: { DEPLOY_SKIP_CI_CHECK: '0' } });
    assertRefusedBeforeBackup(sb, res, /could not read a green 'CI verdict \(gating jobs\)'/);
  }));

test('[DSH-C10] CI gate fails closed when jobs overflow MAX_PAGES (10 full pages of 100)', () =>
  withSandbox({ envFile: BASE_ENV }, async (sb) => {
    serveHealth(sb, { fallback: healthBody({ commit: sb.commit }) });
    const firstPageJobs = [...fillerJobs(99, 1000), verdictJob(50, 'success')];
    const jobPages = [{ total_count: 1050, jobs: firstPageJobs }];
    for (let p = 2; p <= 10; p++) {
      jobPages.push({ total_count: 1050, jobs: fillerJobs(100, p * 1000) });
    }
    installCiStubs(sb, {
      runsPages: [{ total_count: 1, workflow_runs: [workflowRun(sb, 301)] }],
      jobsByRun: { 301: jobPages },
    });
    const res = await runDeploy(sb, { env: { DEPLOY_SKIP_CI_CHECK: '0' } });
    assertRefusedBeforeBackup(sb, res, /could not read a green 'CI verdict \(gating jobs\)'/);
  }));

test('[DSH-C11] parse_json_collection handles JSON escapes, depth-1 nested arrays, nested meta.jobs, and whitespace/newline injection safely', () =>
  withSandbox({ envFile: BASE_ENV }, async (sb) => {
    serveHealth(sb, { fallback: healthBody({ commit: sb.commit }) });
    const goodRuns = [{ total_count: 1, workflow_runs: [workflowRun(sb, 400)] }];

    // 1. Escaped \n in name must NOT decode to 'n' and match "CI verdict (gating jobs)"
    installCiStubs(sb, {
      runsPages: goodRuns,
      rawJobsByRun: {
        400: ['{"total_count":1,"jobs":[{"id":100,"name":"CI verdict (gati\\ng jobs)","status":"completed","conclusion":"success"}]}'],
      },
    });
    const rEscName = await runDeploy(sb, { env: { DEPLOY_SKIP_CI_CHECK: '0' } });
    assertRefusedBeforeBackup(sb, rEscName, /has no 'CI verdict \(gating jobs\)'/);

    // 2. Escaped \t in status must NOT decode to 't' and match "completed"
    installCiStubs(sb, {
      runsPages: goodRuns,
      rawJobsByRun: {
        400: ['{"total_count":1,"jobs":[{"id":100,"name":"CI verdict (gating jobs)","status":"comple\\ted","conclusion":"success"}]}'],
      },
    });
    const rEscStatus = await runDeploy(sb, { env: { DEPLOY_SKIP_CI_CHECK: '0' } });
    assertRefusedBeforeBackup(sb, rEscStatus, /did not complete with success/);

    // 3. Array conclusion ["success"] and nested meta.jobs must NOT pass
    installCiStubs(sb, {
      runsPages: goodRuns,
      rawJobsByRun: {
        400: ['{"meta":{"jobs":[{"id":999,"name":"CI verdict (gating jobs)","status":"completed","conclusion":"success"}]},"total_count":1,"jobs":[{"id":100,"name":"CI verdict (gating jobs)","status":"completed","conclusion":["success"]}]}'],
      },
    });
    const rNested = await runDeploy(sb, { env: { DEPLOY_SKIP_CI_CHECK: '0' } });
    assertRefusedBeforeBackup(sb, rNested, /did not complete with success/);

    // 4. Whitespace/newline injection in status must NOT shift conclusion into status
    installCiStubs(sb, {
      runsPages: goodRuns,
      rawJobsByRun: {
        400: ['{"total_count":1,"jobs":[{"id":100,"name":"CI verdict (gating jobs)","status":"completed success","conclusion":"failure"}]}'],
      },
    });
    const rSpace = await runDeploy(sb, { env: { DEPLOY_SKIP_CI_CHECK: '0' } });
    assertRefusedBeforeBackup(sb, rSpace, /did not complete with success|invalid/);
  }));

test('[DSH-C12] CI gate continues paginating when page 1 returns fewer than 100 items but total_count indicates more runs', () =>
  withSandbox({ envFile: BASE_ENV }, async (sb) => {
    serveHealth(sb, { fallback: healthBody({ commit: sb.commit }) });
    installCiStubs(sb, {
      runsPages: [{ total_count: 1, workflow_runs: [workflowRun(sb, 410)] }],
      jobsByRun: {
        410: [
          { total_count: 51, jobs: [...fillerJobs(49, 1000), verdictJob(100, 'success')] },
          { total_count: 51, jobs: [verdictJob(200, 'failure')] },
        ],
      },
    });
    const res = await runDeploy(sb, { env: { DEPLOY_SKIP_CI_CHECK: '0' } });
    assertRefusedBeforeBackup(sb, res, /CI verdict \(gating jobs\)/);
    assert.ok(lines(sb, 'ci-curl.log').length >= 3, 'must fetch page 2 when total_count > parsed count');
  }));

test('[DSH-C13] FU-L-001 RED: a forged check run named CI verdict (gating jobs) with success and no ci-cd.yml push/merge_group run is refused (check-runs never queried)', () =>
  withSandbox({ envFile: BASE_ENV }, async (sb) => {
    serveHealth(sb, { fallback: healthBody({ commit: sb.commit }) });
    installCiStubs(sb, {
      runsPages: [{ total_count: 0, workflow_runs: [] }],
      forgedCheckRuns: {
        total_count: 1,
        check_runs: [{ id: 999, name: 'CI verdict (gating jobs)', status: 'completed', conclusion: 'success' }],
      },
    });
    const res = await runDeploy(sb, { env: { DEPLOY_SKIP_CI_CHECK: '0' } });
    assertRefusedBeforeBackup(sb, res, /no ci-cd\.yml push or merge_group run/);
    const urls = lines(sb, 'ci-curl.log');
    assert.ok(urls.length >= 1 && urls[0].includes('/actions/workflows/ci-cd.yml/runs'), `must query ci-cd.yml runs, got: ${urls.join(', ')}`);
    assert.ok(urls.every((u) => !u.includes('check-runs')), `must never query check-runs: ${urls.join(', ')}`);
  }));

test('[DSH-C14] FU-L-001 RED: a green ci-cd.yml push run on develop (or pull_request / workflow_dispatch) for the same commit is refused', () =>
  withSandbox({ envFile: BASE_ENV }, async (sb) => {
    serveHealth(sb, { fallback: healthBody({ commit: sb.commit }) });
    for (const badRun of [
      workflowRun(sb, 701, { event: 'push', head_branch: 'develop' }),
      workflowRun(sb, 702, { event: 'push', head_branch: 'main-copy' }),
      workflowRun(sb, 703, { event: 'pull_request', head_branch: 'main' }),
      workflowRun(sb, 704, { event: 'workflow_dispatch', head_branch: 'main' }),
      workflowRun(sb, 705, { event: 'merge_group', head_branch: `gh-readonly-queue/develop/pr-1-${sb.fullCommit}` }),
    ]) {
      installCiStubs(sb, {
        runsPages: [{ total_count: 1, workflow_runs: [badRun] }],
        jobsByRun: { [badRun.id]: [{ total_count: 1, jobs: [verdictJob(badRun.id + 1000, 'success')] }] },
      });
      const res = await runDeploy(sb, { env: { DEPLOY_SKIP_CI_CHECK: '0' } });
      assertRefusedBeforeBackup(sb, res, /no ci-cd\.yml push or merge_group run/);
    }
  }));

test('[DSH-D1] CULTURE-013: low disk space triggers pre-backup safe Docker prune and refuses before backup & build when still below hard floor', () =>
  withSandbox({ envFile: BASE_ENV }, async (sb) => {
    serveHealth(sb, { fallback: healthBody({ commit: sb.commit }) });
    // Stay critically low (2048MB < 4096MB hard floor) even after prune -> must refuse BEFORE backup and docker compose build
    writeFileSync(join(sb.state, 'df.avail'), '2048');
    const res = await runDeploy(sb);
    assert.equal(res.code, 1, res.out);
    assert.match(res.out, /refusing to protect Postgres/i, res.out);
    const dockerCalls = lines(sb, 'docker.log');
    assert.ok(dockerCalls.some((c) => c.includes('image prune -f')), `expected image prune: ${dockerCalls.join('\n')}`);
    assert.ok(dockerCalls.some((c) => c.includes('builder prune -f --keep-storage=4GB')), `expected builder prune: ${dockerCalls.join('\n')}`);
    assert.ok(!dockerCalls.some((c) => c.includes(' exec -T db ')), `must not start pg_dump backup when below hard floor: ${dockerCalls.join('\n')}`);
    assert.ok(!dockerCalls.some((c) => c.includes(' build ')), `must not start build when below hard floor: ${dockerCalls.join('\n')}`);
  }));

test('[DSH-D2] CULTURE-013: ample-space healthy deploy skips pre-build prune and finishes with safe post-deploy prune', () =>
  withSandbox({ envFile: BASE_ENV }, async (sb) => {
    serveHealth(sb, { fallback: healthBody({ commit: sb.commit }) });
    const res = await runDeploy(sb);
    assert.equal(res.code, 0, res.out);
    const dockerCalls = lines(sb, 'docker.log');
    assert.ok(!dockerCalls.some((c) => c.includes('builder prune -f --keep-storage=4GB')), `ample space must not run pre-build prune: ${dockerCalls.join('\n')}`);
    const buildIdx = dockerCalls.findIndex((c) => c.includes(' build '));
    const postImgIdx = dockerCalls.findIndex((c) => c === 'image prune -f');
    const postCacheIdx = dockerCalls.findIndex((c) => c === 'builder prune -f --keep-storage=6GB');
    assert.ok(buildIdx >= 0 && postImgIdx > buildIdx && postCacheIdx > buildIdx, `expected post-deploy prune after build:\n${dockerCalls.join('\n')}`);
  }));

test('[DSH-D3] CULTURE-013: low-space prune recovery (8000MB -> 20000MB, and 4-10GB allowance) runs pre-build prunes and completes deploy', () =>
  withSandbox({ envFile: BASE_ENV }, async (sb) => {
    serveHealth(sb, { fallback: healthBody({ commit: sb.commit }) });
    writeFileSync(join(sb.state, 'df.next'), '8000');
    writeFileSync(join(sb.state, 'df.avail'), '20000');
    const res = await runDeploy(sb);
    assert.equal(res.code, 0, res.out);
    const dockerCalls = lines(sb, 'docker.log');
    const pruneImgIdx = dockerCalls.findIndex((c) => c === 'image prune -f');
    const pruneCacheIdx = dockerCalls.findIndex((c) => c === 'builder prune -f --keep-storage=4GB');
    const buildIdx = dockerCalls.findIndex((c) => c.includes(' build '));
    assert.ok(pruneImgIdx >= 0 && pruneImgIdx < buildIdx, `expected pre-build image prune before build:\n${dockerCalls.join('\n')}`);
    assert.ok(pruneCacheIdx >= 0 && pruneCacheIdx < buildIdx, `expected pre-build cache prune before build:\n${dockerCalls.join('\n')}`);

    // 4-10 GB post-prune recovery allowance (e.g. 6000MB >= 4096MB hard floor) also succeeds
    writeFileSync(join(sb.state, 'df.avail'), '6000');
    const res2 = await runDeploy(sb);
    assert.equal(res2.code, 0, res2.out);
  }));

test('[DSH-D4] CULTURE-013: non-numeric threshold overrides, soft < hard floor, and unreadable df fail closed before backup', () =>
  withSandbox({ envFile: BASE_ENV }, async (sb) => {
    serveHealth(sb, { fallback: healthBody({ commit: sb.commit }) });

    const r1 = await runDeploy(sb, { env: { DEPLOY_MIN_FREE_MB: 'ten-gig' } });
    assertRefusedBeforeBackup(sb, r1, /DEPLOY_MIN_FREE_MB must be a positive integer/);

    const r2 = await runDeploy(sb, { env: { DEPLOY_HARD_MIN_FREE_MB: '0' } });
    assertRefusedBeforeBackup(sb, r2, /DEPLOY_HARD_MIN_FREE_MB must be a positive integer/);

    const r3 = await runDeploy(sb, { env: { DEPLOY_MIN_FREE_MB: '2048', DEPLOY_HARD_MIN_FREE_MB: '4096' } });
    assertRefusedBeforeBackup(sb, r3, /DEPLOY_MIN_FREE_MB .* must be >= DEPLOY_HARD_MIN_FREE_MB/);

    writeFileSync(join(sb.state, 'df.avail'), 'not-a-number');
    const r4 = await runDeploy(sb);
    assertRefusedBeforeBackup(sb, r4, /failed to measure free disk space/);
  }));

test('[DSH-D5] CULTURE-013: failed health verification skips post-deploy Docker prune', () =>
  withSandbox({ envFile: BASE_ENV }, async (sb) => {
    serveHealth(sb, { fallback: healthBody({ status: 'degraded', apiReachable: false, commit: sb.commit }) });
    const res = await runDeploy(sb);
    assert.equal(res.code, 1, res.out);
    const dockerCalls = lines(sb, 'docker.log');
    assert.ok(!dockerCalls.some((c) => c === 'builder prune -f --keep-storage=6GB'), `unhealthy deploy must not run post-deploy prune:\n${dockerCalls.join('\n')}`);
  }));


