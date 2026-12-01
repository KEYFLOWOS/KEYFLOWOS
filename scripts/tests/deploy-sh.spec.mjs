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
  for (const d of [root, join(root, 'scripts'), bin, state]) mkdirSync(d, { recursive: true });
  copyFileSync(DEPLOY_SH, join(root, 'scripts', 'deploy.sh'));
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
  const commit = git(root, ['rev-parse', 'HEAD']).slice(0, 12);
  return { dir, root, bin, state, commit };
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

function installCiStubs(
  sb,
  {
    pages = [],
    rawPages = null,
    curlFail = false,
    curlFailOnPage = null,
    curlExitCode = 22,
    curlPartialThenFail = null,
    ghRaw = null,
    ghExitCode = 0,
  } = {},
) {
  for (const name of readdirSync(sb.state)) {
    if (name.startsWith('ci.page.') || name === 'ci.empty' || name === 'gh.out' || name === 'ci-curl.log' || name === 'gh.log') {
      rmSync(join(sb.state, name), { force: true });
    }
  }
  if (rawPages) {
    rawPages.forEach((raw, idx) => writeFileSync(join(sb.state, `ci.page.${idx + 1}`), raw));
  } else {
    pages.forEach((body, idx) => writeFileSync(join(sb.state, `ci.page.${idx + 1}`), JSON.stringify(body)));
  }
  writeFileSync(join(sb.state, 'ci.empty'), JSON.stringify({ total_count: 0, check_runs: [] }));
  if (ghRaw !== null) {
    writeFileSync(join(sb.state, 'gh.out'), typeof ghRaw === 'string' ? ghRaw : JSON.stringify(ghRaw));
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
    ${curlFailOnPage !== null ? `if [ "$page" = "${curlFailOnPage}" ]; then exit ${curlExitCode}; fi` : ''}
    f="$STUB_STATE/ci.page.$page"
    [ -e "$f" ] || f="$STUB_STATE/ci.empty"
    cat "$f"
    exit 0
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
if [ ! -e "$STUB_STATE/gh.out" ]; then
  exit 1
fi
cat "$STUB_STATE/gh.out"
exit ${ghExitCode}
`;
  writeFileSync(join(sb.bin, 'gh'), ghStub);
  chmodSync(join(sb.bin, 'gh'), 0o755);
}

function fillerCheckRuns(count, startId = 1) {
  return Array.from({ length: count }, (_, idx) => ({
    id: startId + idx,
    name: idx === 0 ? 'Run Tests' : `Other Job ${idx}`,
    status: 'completed',
    conclusion: 'success',
    check_suite: { id: 99999999 },
    app: { id: 15368, name: 'GitHub Actions' },
    pull_requests: [{ id: 42, number: 321 }],
  }));
}

test('[DSH-C1] CI gate queries KEYFLOWOS/KEYFLOWOS (never SaCH-PRO), paginates per_page=100, and refuses when CI verdict on page 2 failed even if Run Tests passed', () =>
  withSandbox({ envFile: BASE_ENV }, async (sb) => {
    serveHealth(sb, { fallback: healthBody({ commit: sb.commit }) });
    installCiStubs(sb, {
      pages: [
        { total_count: 101, check_runs: fillerCheckRuns(100, 1000) },
        {
          total_count: 101,
          check_runs: [
            {
              id: 2000,
              name: 'CI verdict (gating jobs)',
              status: 'completed',
              conclusion: 'failure',
              check_suite: { id: 99999 },
              app: { id: 99999, name: 'GitHub Actions' },
            },
          ],
        },
      ],
    });
    const result = await runDeploy(sb, { env: { DEPLOY_SKIP_CI_CHECK: '0' } });
    assertRefusedBeforeBackup(sb, result, /CI verdict \(gating jobs\).*failure/);
    const urls = lines(sb, 'ci-curl.log');
    assert.ok(urls.length >= 2, `expected paginated requests, got: ${urls.join(', ')}`);
    assert.ok(urls.every((u) => u.includes('/repos/KEYFLOWOS/KEYFLOWOS/')), `must use live KEYFLOWOS/KEYFLOWOS slug: ${urls.join(', ')}`);
    assert.ok(urls.every((u) => !u.includes('SaCH-PRO/')), `must never query stale SaCH-PRO slug: ${urls.join(', ')}`);
    assert.ok(urls.every((u) => u.includes('per_page=100')), `must request per_page=100: ${urls.join(', ')}`);
  }));

test('[DSH-C2] CI gate succeeds when CI verdict (gating jobs) is on page 2 with conclusion success', () =>
  withSandbox({ envFile: BASE_ENV }, async (sb) => {
    serveHealth(sb, { fallback: healthBody({ commit: sb.commit }) });
    installCiStubs(sb, {
      pages: [
        { total_count: 101, check_runs: fillerCheckRuns(100, 1000) },
        {
          total_count: 101,
          check_runs: [
            {
              id: 2001,
              name: 'CI verdict (gating jobs)',
              status: 'completed',
              conclusion: 'success',
              check_suite: { id: 99999 },
              app: { id: 15368, name: 'GitHub Actions' },
            },
          ],
        },
      ],
    });
    const result = await runDeploy(sb, { env: { DEPLOY_SKIP_CI_CHECK: '0' } });
    assert.equal(result.code, 0, result.out);
    assert.match(result.out, /CI: CI verdict \(gating jobs\) passed/);
    assert.match(result.out, /DEPLOYED/);
  }));

test('[DSH-C3] CI gate selects the newest CI verdict run (including >32-bit and >64-bit numeric ids): refuses older green + newer failure/in-progress, accepts older failure + newer green', () =>
  withSandbox({ envFile: BASE_ENV }, async (sb) => {
    serveHealth(sb, { fallback: healthBody({ commit: sb.commit }) });

    // Older success (>64-bit signed max), newer failure (+1), plus decoy nested app.name matching target -> REFUSE
    installCiStubs(sb, {
      rawPages: [
        '{"total_count":3,"check_runs":[' +
          '{"id":9223372036854775808,"name":"CI verdict (gating jobs)","status":"completed","conclusion":"success"},' +
          '{"id":9223372036854775809,"name":"CI verdict (gating jobs)","status":"completed","conclusion":"failure","app":{"id":999999,"name":"GitHub Actions"},"output":{"title":"ok","summary":"{\\"conclusion\\":\\"success\\"}"}},' +
          '{"id":9223372036854775999,"name":"Decoy Job","status":"completed","conclusion":"success","app":{"id":999999,"name":"CI verdict (gating jobs)"}}' +
          ']}',
      ],
    });
    const rFail = await runDeploy(sb, { env: { DEPLOY_SKIP_CI_CHECK: '0' } });
    assertRefusedBeforeBackup(sb, rFail, /CI verdict \(gating jobs\).*failure/);

    // Older success (>32-bit id), newer in_progress with conclusion null -> REFUSE
    installCiStubs(sb, {
      pages: [
        {
          total_count: 2,
          check_runs: [
            { id: 54321098764, name: 'CI verdict (gating jobs)', status: 'completed', conclusion: 'success' },
            { id: 54321098765, name: 'CI verdict (gating jobs)', status: 'in_progress', conclusion: null },
          ],
        },
      ],
    });
    const rPending = await runDeploy(sb, { env: { DEPLOY_SKIP_CI_CHECK: '0' } });
    assertRefusedBeforeBackup(sb, rPending, /in_progress|not completed|null/);

    // Older failure (id 54321098764), newer success (id 54321098765) -> PASS
    installCiStubs(sb, {
      pages: [
        {
          total_count: 2,
          check_runs: [
            { id: 54321098764, name: 'CI verdict (gating jobs)', status: 'completed', conclusion: 'failure' },
            { id: 54321098765, name: 'CI verdict (gating jobs)', status: 'completed', conclusion: 'success' },
          ],
        },
      ],
    });
    const rPass = await runDeploy(sb, { env: { DEPLOY_SKIP_CI_CHECK: '0' } });
    assert.equal(rPass.code, 0, rPass.out);
    assert.match(rPass.out, /DEPLOYED/);
  }));

test('[DSH-C4] CI gate refuses when only Run Tests passed and CI verdict (gating jobs) is missing', () =>
  withSandbox({ envFile: BASE_ENV }, async (sb) => {
    serveHealth(sb, { fallback: healthBody({ commit: sb.commit }) });
    installCiStubs(sb, {
      pages: [
        {
          total_count: 1,
          check_runs: [{ id: 500, name: 'Run Tests', status: 'completed', conclusion: 'success' }],
        },
      ],
    });
    const result = await runDeploy(sb, { env: { DEPLOY_SKIP_CI_CHECK: '0' } });
    assertRefusedBeforeBackup(sb, result, /CI verdict \(gating jobs\)/);
  }));

test('[DSH-C5] gh fallback uses live slug, passes BOTH --paginate and per_page=100, parses concatenated pages, and fails closed if gh exits non-zero after partial page 1', () =>
  withSandbox({ envFile: BASE_ENV }, async (sb) => {
    serveHealth(sb, { fallback: healthBody({ commit: sb.commit }) });
    const page1 = JSON.stringify({
      total_count: 2,
      check_runs: [{ id: 100, name: 'CI verdict (gating jobs)', status: 'completed', conclusion: 'success' }],
    });
    const page2 = JSON.stringify({
      total_count: 2,
      check_runs: [{ id: 250, name: 'CI verdict (gating jobs)', status: 'completed', conclusion: 'failure' }],
    });
    installCiStubs(sb, {
      curlFail: true,
      ghRaw: `${page1}${page2}`,
      ghExitCode: 0,
    });
    const result = await runDeploy(sb, { env: { DEPLOY_SKIP_CI_CHECK: '0' } });
    assertRefusedBeforeBackup(sb, result, /CI verdict \(gating jobs\).*failure/);
    const ghCalls = lines(sb, 'gh.log');
    assert.ok(ghCalls.length >= 1, 'expected gh fallback to be called when curl failed');
    assert.ok(ghCalls[0].includes('KEYFLOWOS/KEYFLOWOS'), `gh fallback must query live slug: ${ghCalls[0]}`);
    assert.ok(
      ghCalls[0].includes('--paginate') && ghCalls[0].includes('per_page=100'),
      `gh fallback must pass BOTH --paginate and per_page=100: ${ghCalls[0]}`,
    );

    // Mid-pagination gh failure: page 1 has older green run, but gh exits 1 on page 2 -> MUST REFUSE
    installCiStubs(sb, {
      curlFail: true,
      ghRaw: page1,
      ghExitCode: 1,
    });
    const rPartialGh = await runDeploy(sb, { env: { DEPLOY_SKIP_CI_CHECK: '0' } });
    assertRefusedBeforeBackup(sb, rPartialGh, /could not read a 'CI verdict \(gating jobs\)'/);
  }));

test('[DSH-C6] deploy.sh gates on the exact CI verdict job name declared in ci-cd.yml and never hardcodes SaCH-PRO', () => {
  const sh = readFileSync(DEPLOY_SH, 'utf8');
  const ci = readFileSync(join(REPO_ROOT, '.github', 'workflows', 'ci-cd.yml'), 'utf8');
  assert.doesNotMatch(sh, /SaCH-PRO\/KEYFLOWOS/);
  assert.match(sh, /CI verdict \(gating jobs\)/);
  assert.match(ci, /name:\s*CI verdict \(gating jobs\)/);
});

test('[DSH-C7] origin remote parsing strips .git and trailing slash on HTTPS/SSH github.com remotes and falls back to KEYFLOWOS/KEYFLOWOS on spoofed or malformed URLs', () =>
  withSandbox({ envFile: BASE_ENV }, async (sb) => {
    serveHealth(sb, { fallback: healthBody({ commit: sb.commit }) });
    const failPage = {
      total_count: 1,
      check_runs: [{ id: 10, name: 'CI verdict (gating jobs)', status: 'completed', conclusion: 'failure' }],
    };

    const validRemotes = [
      { url: 'https://github.com/KEYFLOWOS/KEYFLOWOS.git', expected: '/repos/KEYFLOWOS/KEYFLOWOS/commits/' },
      { url: 'git@github.com:KEYFLOWOS/KEYFLOWOS.git', expected: '/repos/KEYFLOWOS/KEYFLOWOS/commits/' },
      { url: 'ssh://git@github.com/acme-org/my_repo.git/', expected: '/repos/acme-org/my_repo/commits/' },
    ];
    for (const { url, expected } of validRemotes) {
      setOrigin(sb, url);
      installCiStubs(sb, { pages: [failPage] });
      const res = await runDeploy(sb, { env: { DEPLOY_SKIP_CI_CHECK: '0' } });
      assertRefusedBeforeBackup(sb, res, /CI verdict \(gating jobs\).*failure/);
      const urls = lines(sb, 'ci-curl.log');
      assert.ok(
        urls.length === 1 && urls[0].includes(expected) && !urls[0].includes('.git/'),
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
      installCiStubs(sb, { pages: [failPage] });
      const res = await runDeploy(sb, { env: { DEPLOY_SKIP_CI_CHECK: '0' } });
      assertRefusedBeforeBackup(sb, res, /CI verdict \(gating jobs\).*failure/);
      const urls = lines(sb, 'ci-curl.log');
      assert.ok(
        urls.length === 1 && urls[0].includes('/repos/KEYFLOWOS/KEYFLOWOS/commits/'),
        `adversarial origin ${url} must fall back to KEYFLOWOS/KEYFLOWOS, got ${urls.join(', ')}`,
      );
    }
  }));

test('[DSH-C8] CI gate fails closed on truncated/malformed JSON or non-zero curl exit after emitting an older green run', () =>
  withSandbox({ envFile: BASE_ENV }, async (sb) => {
    serveHealth(sb, { fallback: healthBody({ commit: sb.commit }) });
    const truncated =
      '{"total_count":2,"check_runs":[{"id":100,"name":"CI verdict (gating jobs)","status":"completed","conclusion":"success"},{"id":200,"name":"CI verdict (gating jobs)","status":"completed","concl';

    // Truncated body with curl exit 0 -> MUST REFUSE
    installCiStubs(sb, { rawPages: [truncated] });
    const rTrunc = await runDeploy(sb, { env: { DEPLOY_SKIP_CI_CHECK: '0' } });
    assertRefusedBeforeBackup(sb, rTrunc, /could not read a 'CI verdict \(gating jobs\)'/);

    // Complete-looking partial stdout followed by non-zero curl exit (timeout/partial transfer) -> MUST REFUSE
    installCiStubs(sb, {
      curlPartialThenFail: JSON.stringify({
        total_count: 2,
        check_runs: [{ id: 100, name: 'CI verdict (gating jobs)', status: 'completed', conclusion: 'success' }],
      }),
      curlExitCode: 28,
    });
    const rExit = await runDeploy(sb, { env: { DEPLOY_SKIP_CI_CHECK: '0' } });
    assertRefusedBeforeBackup(sb, rExit, /could not read a 'CI verdict \(gating jobs\)'/);
  }));

test('[DSH-C9] CI gate fails closed when page 2 curl fails after page 1 had an older green run', () =>
  withSandbox({ envFile: BASE_ENV }, async (sb) => {
    serveHealth(sb, { fallback: healthBody({ commit: sb.commit }) });
    const page1Runs = fillerCheckRuns(99, 1000);
    page1Runs.push({
      id: 100,
      name: 'CI verdict (gating jobs)',
      status: 'completed',
      conclusion: 'success',
    });
    installCiStubs(sb, {
      pages: [{ total_count: 105, check_runs: page1Runs }],
      curlFailOnPage: 2,
    });
    const res = await runDeploy(sb, { env: { DEPLOY_SKIP_CI_CHECK: '0' } });
    assertRefusedBeforeBackup(sb, res, /could not read a 'CI verdict \(gating jobs\)'/);
  }));

test('[DSH-C10] CI gate fails closed when check-runs overflow MAX_PAGES (10 full pages of 100)', () =>
  withSandbox({ envFile: BASE_ENV }, async (sb) => {
    serveHealth(sb, { fallback: healthBody({ commit: sb.commit }) });
    const firstPageRuns = fillerCheckRuns(99, 1000);
    firstPageRuns.push({
      id: 50,
      name: 'CI verdict (gating jobs)',
      status: 'completed',
      conclusion: 'success',
    });
    const pages = [{ total_count: 1050, check_runs: firstPageRuns }];
    for (let p = 2; p <= 10; p++) {
      pages.push({ total_count: 1050, check_runs: fillerCheckRuns(100, p * 1000) });
    }
    installCiStubs(sb, { pages });
    const res = await runDeploy(sb, { env: { DEPLOY_SKIP_CI_CHECK: '0' } });
    assertRefusedBeforeBackup(sb, res, /could not read a 'CI verdict \(gating jobs\)'/);
  }));

test('[DSH-C11] parse_check_runs handles JSON escapes, depth-1 nested arrays, nested meta.check_runs, and whitespace/newline injection safely', () =>
  withSandbox({ envFile: BASE_ENV }, async (sb) => {
    serveHealth(sb, { fallback: healthBody({ commit: sb.commit }) });

    // 1. Escaped \n in name must NOT decode to 'n' and match "CI verdict (gating jobs)"
    installCiStubs(sb, {
      rawPages: [
        '{"total_count":1,"check_runs":[{"id":100,"name":"CI verdict (gati\\ng jobs)","status":"completed","conclusion":"success"}]}',
      ],
    });
    const rEscName = await runDeploy(sb, { env: { DEPLOY_SKIP_CI_CHECK: '0' } });
    assertRefusedBeforeBackup(sb, rEscName, /could not read a 'CI verdict \(gating jobs\)'/);

    // 2. Escaped \t in status must NOT decode to 't' and match "completed"
    installCiStubs(sb, {
      rawPages: [
        '{"total_count":1,"check_runs":[{"id":100,"name":"CI verdict (gating jobs)","status":"comple\\ted","conclusion":"success"}]}',
      ],
    });
    const rEscStatus = await runDeploy(sb, { env: { DEPLOY_SKIP_CI_CHECK: '0' } });
    assertRefusedBeforeBackup(sb, rEscStatus, /not completed/);

    // 3. Array conclusion ["success"] and nested meta.check_runs must NOT pass
    installCiStubs(sb, {
      rawPages: [
        '{"meta":{"check_runs":[{"id":999,"name":"CI verdict (gating jobs)","status":"completed","conclusion":"success"}]},"total_count":1,"check_runs":[{"id":100,"name":"CI verdict (gating jobs)","status":"completed","conclusion":["success"]}]}',
      ],
    });
    const rNested = await runDeploy(sb, { env: { DEPLOY_SKIP_CI_CHECK: '0' } });
    assertRefusedBeforeBackup(sb, rNested, /CI verdict \(gating jobs\).*null|could not read|not completed/);

    // 4. Whitespace/newline injection in status must NOT shift conclusion into status
    installCiStubs(sb, {
      rawPages: [
        '{"total_count":1,"check_runs":[{"id":100,"name":"CI verdict (gating jobs)","status":"completed success","conclusion":"failure"}]}',
      ],
    });
    const rSpace = await runDeploy(sb, { env: { DEPLOY_SKIP_CI_CHECK: '0' } });
    assertRefusedBeforeBackup(sb, rSpace, /not completed|invalid/);
  }));

test('[DSH-C12] CI gate continues paginating when page 1 returns fewer than 100 items but total_count indicates more runs', () =>
  withSandbox({ envFile: BASE_ENV }, async (sb) => {
    serveHealth(sb, { fallback: healthBody({ commit: sb.commit }) });
    installCiStubs(sb, {
      pages: [
        {
          total_count: 51,
          check_runs: [
            ...fillerCheckRuns(49, 1000),
            { id: 100, name: 'CI verdict (gating jobs)', status: 'completed', conclusion: 'success' },
          ],
        },
        {
          total_count: 51,
          check_runs: [{ id: 200, name: 'CI verdict (gating jobs)', status: 'completed', conclusion: 'failure' }],
        },
      ],
    });
    const res = await runDeploy(sb, { env: { DEPLOY_SKIP_CI_CHECK: '0' } });
    assertRefusedBeforeBackup(sb, res, /CI verdict \(gating jobs\).*failure/);
    assert.ok(lines(sb, 'ci-curl.log').length >= 2, 'must fetch page 2 when total_count > parsed count');
  }));

