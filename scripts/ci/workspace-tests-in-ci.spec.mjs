/**
 * P285 (FG-DB-PKG-TESTS, D-331): every workspace package/app declared in
 * `pnpm-workspace.yaml` that contains tracked test files must run its test
 * suite in an unconditional, fail-closed GATING job of
 * `.github/workflows/ci-cd.yml` (listed in `ci-verdict.needs`).
 *
 * Pure node: builtins + repo-local zero-dep YAML parser (`parseYaml`) — runs
 * in `lint-and-typecheck` before `pnpm install`.
 * Run: node --test scripts/ci/workspace-tests-in-ci.spec.mjs
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseYaml } from '../agent-control/lib/yaml.mjs';

const ROOT = path.resolve(fileURLToPath(new URL('../..', import.meta.url)));
const CI_WORKFLOW = path.join(ROOT, '.github', 'workflows', 'ci-cd.yml');
const WORKSPACE_YAML = path.join(ROOT, 'pnpm-workspace.yaml');
const SELF_SPEC_REL = 'scripts/ci/workspace-tests-in-ci.spec.mjs';
const TEST_FILE_RE = /\.(spec|test)\.[cm]?[jt]sx?$/;
const EXCLUDED_SEGMENTS_RE = /(?:^|\/)(?:dist|node_modules|\.next|coverage)\//;
const ENV_ASSIGNMENT_RE = /^[A-Za-z_][A-Za-z0-9_]*=/;

function toPosix(p) {
  return p.replace(/\\/g, '/');
}

function normalizeRelDir(dir) {
  const clean = path.posix.normalize(toPosix(String(dir ?? '')).replace(/^\.\//, '').replace(/\/+$/, ''));
  return clean === '.' ? '' : clean;
}

/**
 * Convert a pnpm-workspace.yaml directory pattern (e.g. `apps/*`, `libs/**`,
 * `workers/foo`) into a RegExp matching relative workspace directories.
 * Fails closed on unsupported glob syntax.
 */
function workspacePatternToRegex(rawPattern) {
  const pat = normalizeRelDir(rawPattern);
  if (!pat || pat.startsWith('..') || /[?{}[\]]/.test(pat)) {
    throw new Error(`Unsupported pnpm-workspace.yaml pattern: ${JSON.stringify(rawPattern)}`);
  }
  const escaped = pat
    .replace(/[.+^$|\\()]/g, '\\$&')
    .replace(/\/\*\*$/g, '(?:/.*)?')
    .replace(/\*\*\//g, '(?:.*/)?')
    .replace(/\*\*/g, '.*')
    .replace(/\*/g, '[^/]+');
  return new RegExp(`^${escaped}$`);
}

/**
 * Parse `pnpm-workspace.yaml` and discover all tracked workspace packages
 * matching its `packages:` list (supporting `!` negations).
 */
export function discoverWorkspaces(rootDir, workspaceYamlText = null) {
  const rawYaml =
    workspaceYamlText ?? fs.readFileSync(path.join(rootDir, 'pnpm-workspace.yaml'), 'utf8');
  const parsed = parseYaml(rawYaml);
  const patterns = parsed?.packages;
  if (!Array.isArray(patterns) || patterns.length === 0) {
    throw new Error('pnpm-workspace.yaml must declare a non-empty packages: array');
  }

  const includes = [];
  const excludes = [];
  for (const raw of patterns) {
    if (typeof raw !== 'string' || !raw.trim()) {
      throw new Error(`Invalid pnpm-workspace.yaml entry: ${JSON.stringify(raw)}`);
    }
    const trimmed = raw.trim();
    if (trimmed.startsWith('!')) {
      excludes.push(workspacePatternToRegex(trimmed.slice(1)));
    } else {
      includes.push(workspacePatternToRegex(trimmed));
    }
  }

  const lsAll = spawnSync('git', ['ls-files', '-z'], { cwd: rootDir, encoding: 'utf8' });
  if (lsAll.status !== 0) {
    throw new Error(`git ls-files failed in ${rootDir}: ${lsAll.stderr}`);
  }
  const trackedFiles = lsAll.stdout.split('\0').filter(Boolean).map(toPosix);

  const pkgDirs = new Set();
  for (const file of trackedFiles) {
    if (!file.endsWith('/package.json')) continue;
    if (EXCLUDED_SEGMENTS_RE.test(file)) continue;
    const dir = file.slice(0, -'/package.json'.length);
    if (includes.some((re) => re.test(dir)) && !excludes.some((re) => re.test(dir))) {
      pkgDirs.add(dir);
    }
  }

  const workspaces = [];
  for (const relDir of [...pkgDirs].sort()) {
    const pkgAbs = path.join(rootDir, relDir, 'package.json');
    const pkg = JSON.parse(fs.readFileSync(pkgAbs, 'utf8'));
    const prefix = `${relDir}/`;
    const testFiles = trackedFiles
      .filter((f) => f.startsWith(prefix) && TEST_FILE_RE.test(f) && !EXCLUDED_SEGMENTS_RE.test(f))
      .sort();
    workspaces.push({
      dir: relDir,
      name: typeof pkg.name === 'string' && pkg.name.trim() ? pkg.name.trim() : null,
      scripts: pkg.scripts && typeof pkg.scripts === 'object' ? pkg.scripts : {},
      testFiles,
    });
  }
  return workspaces;
}

/**
 * Extract gating job IDs from `ci-verdict.needs` (handles array or single scalar).
 */
function extractGatingJobIds(jobs) {
  const verdict = jobs?.['ci-verdict'];
  assert.ok(verdict && typeof verdict === 'object', 'workflow must define a ci-verdict job');
  const needs = verdict.needs;
  if (typeof needs === 'string' && needs.trim()) return [needs.trim()];
  if (Array.isArray(needs) && needs.length > 0) {
    return needs.map((n) => String(n).trim()).filter(Boolean);
  }
  throw new Error('ci-verdict must declare a non-empty needs: list');
}

function isAllowedShell(shell) {
  if (shell === undefined || shell === null) return true;
  if (typeof shell !== 'string') return false;
  const trimmed = shell.trim();
  // Default GitHub Actions bash uses `bash --noprofile --norc -eo pipefail {0}`.
  // Reject custom templates like `bash {0}` or `sh {0}` that drop `-e`/`-o pipefail`.
  return trimmed === 'bash';
}

function isStrictlyDisabledContinueOnError(val) {
  return val === undefined || val === null || val === false;
}

/**
 * Tokenize a single physical shell command string into unquoted tokens while
 * rejecting unclosed quotes and stripping inline `#` comments (fail-closed,
 * matching script-specs-in-ci.spec.mjs).
 */
function stripInlineShellComment(line) {
  return line.replace(/(^|[\s;&|()])#.*$/, '$1');
}

function unquoteToken(tok) {
  if (
    (tok.startsWith("'") && tok.endsWith("'") && tok.length >= 2) ||
    (tok.startsWith('"') && tok.endsWith('"') && tok.length >= 2)
  ) {
    return tok.slice(1, -1);
  }
  return tok;
}

/**
 * Determine whether an unconditional shell script in a step executes a real
 * test command for `ws`, given the step's effective `working-directory`.
 *
 * Fail-closed rules:
 * - Disqualifies any script disabling errexit/pipefail (`set +e`, `set +o errexit`, `set +o pipefail`).
 * - Disqualifies any line containing failure suppression (`||`), backgrounding (`&`),
 *   negation (`!`), conditionals (`if`/`then`), or heredocs (`<<`).
 * - Stops scanning a script if an earlier line executes `exit 0` / `return 0`.
 * - Tracks `cd <dir>` within a single `&&` chain or preceding line within the same script.
 * - Requires `pnpm` to be the actual command word (after optional `VAR=val` env prefixes)
 *   — never an argument to `echo`, `printf`, etc.
 * - Requires either an existing `test` / `test:*` script in `ws.scripts`, or
 *   `pnpm exec vitest run` / `pnpm exec playwright test` / `pnpm exec jest`
 *   (never `playwright install`, `--version`, or `--help`).
 */
export function runScriptTestsWorkspace(script, ws, stepWorkingDir = '') {
  if (typeof script !== 'string' || !script.trim()) return false;

  // Join explicit shell line continuations (`\` + newline) while preserving real newlines.
  const joined = script.replace(/\\\r?\n[ \t]*/g, ' ');
  const rawLines = joined.split(/\r?\n/);

  // Fail closed on any errexit/pipefail disablement anywhere in the script.
  for (const rawLine of rawLines) {
    const clean = stripInlineShellComment(rawLine).trim();
    if (!clean) continue;
    if (/\bset\s+(?:\+[a-zA-Z]*e|\+o\s+(?:errexit|pipefail))\b/.test(clean)) {
      return false;
    }
  }

  let currentDir = normalizeRelDir(stepWorkingDir);
  let insideHeredoc = null;

  for (const rawLine of rawLines) {
    if (insideHeredoc !== null) {
      if (rawLine.trim() === insideHeredoc) insideHeredoc = null;
      continue;
    }
    const clean = stripInlineShellComment(rawLine).trim();
    if (!clean) continue;

    // Detect heredoc start (e.g. `cat <<'EOF'` or `cat <<EOF`) and skip its body.
    const heredocMatch = /<<-?\s*['"]?([A-Za-z0-9_]+)['"]?/.exec(clean);
    if (heredocMatch) {
      insideHeredoc = heredocMatch[1];
      continue;
    }

    // Disqualify lines with failure suppression, short-circuit OR, negation,
    // backgrounding, conditionals, or subshell grouping.
    if (/\|\||(^|[\s;])!\s|(^|[^&])&(?!&)|\b(?:if|then|elif|while|until)\b/.test(clean)) {
      continue;
    }

    // Split sequentially on `;` while keeping `&&` chains together to check order & `cd`.
    const statements = clean.split(';').map((s) => s.trim()).filter(Boolean);
    for (const stmt of statements) {
      const chain = stmt.split('&&').map((s) => s.trim()).filter(Boolean);
      let chainDir = currentDir;
      let chainReachable = true;

      for (const part of chain) {
        if (!chainReachable) break;
        // Reject piped commands where test exit code could be masked if pipefail were off,
        // or commands whose output is piped away as part of a non-test construct.
        if (part.includes('|')) {
          chainReachable = false;
          break;
        }
        const tokens = part.split(/\s+/).filter(Boolean).map(unquoteToken);
        let idx = 0;
        while (idx < tokens.length && ENV_ASSIGNMENT_RE.test(tokens[idx])) idx += 1;
        const cmd = tokens[idx];
        if (!cmd) continue;

        if (cmd === 'exit' || cmd === 'return') {
          // Anything after an unconditional exit/return in this script is unreachable.
          return false;
        }
        if (cmd === 'false') {
          chainReachable = false;
          break;
        }
        if (cmd === 'cd') {
          const target = tokens[idx + 1];
          if (!target) {
            chainDir = '';
          } else if (target.startsWith('/')) {
            chainDir = target;
          } else {
            chainDir = normalizeRelDir(chainDir ? `${chainDir}/${target}` : target);
          }
          continue;
        }
        if (cmd !== 'pnpm') continue;

        if (pnpmCommandTestsWorkspace(tokens.slice(idx + 1), ws, chainDir)) {
          return true;
        }
      }

      // Persist top-level `cd <dir>` across subsequent lines when not inside a conditional.
      if (chain.length === 1) {
        const tokens = chain[0].split(/\s+/).filter(Boolean).map(unquoteToken);
        if (tokens[0] === 'cd' && tokens[1]) {
          currentDir = tokens[1].startsWith('/')
            ? tokens[1]
            : normalizeRelDir(currentDir ? `${currentDir}/${tokens[1]}` : tokens[1]);
        }
      }
    }
  }

  return false;
}

/**
 * Inspect the arguments after `pnpm` to verify they target `ws` and invoke a
 * real test command (never `playwright install`, `--help`, `--version`, or a
 * nonexistent script).
 */
function pnpmCommandTestsWorkspace(args, ws, effectiveDir) {
  let targetMatches = false;
  let i = 0;

  while (i < args.length) {
    const arg = args[i];
    if (arg === '--filter' && i + 1 < args.length) {
      const val = args[i + 1];
      if (matchesWorkspaceTarget(val, ws)) targetMatches = true;
      i += 2;
      continue;
    }
    if (arg.startsWith('--filter=')) {
      if (matchesWorkspaceTarget(arg.slice('--filter='.length), ws)) targetMatches = true;
      i += 1;
      continue;
    }
    if ((arg === '--dir' || arg === '-C') && i + 1 < args.length) {
      if (normalizeRelDir(args[i + 1]) === ws.dir) targetMatches = true;
      i += 2;
      continue;
    }
    if (arg.startsWith('--dir=')) {
      if (normalizeRelDir(arg.slice('--dir='.length)) === ws.dir) targetMatches = true;
      i += 1;
      continue;
    }
    if (arg.startsWith('-')) {
      i += 1;
      continue;
    }
    break;
  }

  // If no explicit --filter / --dir was passed, match via effective working directory.
  if (!targetMatches && effectiveDir === ws.dir) {
    targetMatches = true;
  }
  if (!targetMatches) return false;

  const rest = args.slice(i);
  if (rest.length === 0) return false;

  // Reject informational flags.
  if (rest.includes('--help') || rest.includes('-h') || rest.includes('--version')) {
    return false;
  }

  // Form 1: `pnpm ... exec <runner> <subcommand>`
  if (rest[0] === 'exec') {
    const runner = rest[1];
    const sub = rest[2];
    if (runner === 'vitest') return sub === 'run';
    if (runner === 'playwright') return sub === 'test';
    if (runner === 'jest') return sub !== 'install' && sub !== '--listTests';
    return false;
  }

  // Form 2: `pnpm ... [run] <scriptName>` — scriptName MUST exist in ws.scripts and be a test* script.
  const scriptName = rest[0] === 'run' ? rest[1] : rest[0];
  if (!scriptName || !(scriptName === 'test' || scriptName.startsWith('test:'))) {
    return false;
  }
  return Object.prototype.hasOwnProperty.call(ws.scripts, scriptName);
}

function matchesWorkspaceTarget(filterValue, ws) {
  const clean = filterValue.trim();
  if (ws.name && clean === ws.name) return true;
  return normalizeRelDir(clean) === ws.dir;
}

/**
 * Audit a workflow YAML string against discovered workspaces.
 * Returns an array of problem strings (empty === compliant).
 */
export function auditWorkspacesAgainstWorkflow(workspaces, yamlText) {
  const doc = parseYaml(yamlText);
  const jobs = doc?.jobs;
  assert.ok(jobs && typeof jobs === 'object', 'workflow must define jobs:');

  const gatingIds = extractGatingJobIds(jobs);
  const problems = [];
  const gatingSteps = [];

  for (const jobId of gatingIds) {
    const job = jobs[jobId];
    if (!job || typeof job !== 'object') {
      problems.push(`ci-verdict.needs references unknown job "${jobId}"`);
      continue;
    }
    // Disqualify conditional or continue-on-error gating jobs.
    if (job.if !== undefined && job.if !== null) continue;
    if (!isStrictlyDisabledContinueOnError(job['continue-on-error'])) continue;
    const defaultShell = job.defaults?.run?.shell;
    if (!isAllowedShell(defaultShell)) continue;
    const defaultWorkDir = job.defaults?.run?.['working-directory'] ?? '';

    const steps = Array.isArray(job.steps) ? job.steps : [];
    for (const step of steps) {
      if (!step || typeof step !== 'object') continue;
      if (typeof step.run !== 'string') continue;
      // Disqualify conditional, continue-on-error, or non-default-shell steps.
      if (step.if !== undefined && step.if !== null) continue;
      if (!isStrictlyDisabledContinueOnError(step['continue-on-error'])) continue;
      if (!isAllowedShell(step.shell)) continue;
      const workDir = step['working-directory'] ?? defaultWorkDir;
      gatingSteps.push({
        jobId,
        run: step.run,
        workingDir: typeof workDir === 'string' ? workDir : '',
      });
    }
  }

  for (const ws of workspaces) {
    if (ws.testFiles.length === 0) continue;
    const hasScript = Object.keys(ws.scripts).some((k) => k === 'test' || k.startsWith('test:'));
    if (!hasScript) {
      problems.push(
        `${ws.dir} (${ws.name ?? 'unnamed'}) has ${ws.testFiles.length} test file(s) but no test* script in package.json`,
      );
      continue;
    }
    const covered = gatingSteps.some((s) => runScriptTestsWorkspace(s.run, ws, s.workingDir));
    if (!covered) {
      problems.push(
        `${ws.dir} (${ws.name ?? 'unnamed'}) has ${ws.testFiles.length} tracked test file(s) (${ws.testFiles.slice(0, 3).join(', ')}) that run in NO unconditional gating job of ci-cd.yml (gating jobs: ${gatingIds.join(', ')})`,
      );
    }
  }

  return problems;
}

describe('P285 FG-DB-PKG-TESTS: every workspace with test files runs in a gating CI job', () => {
  it('P285-01: every workspace declared in pnpm-workspace.yaml with tracked specs runs in an unconditional gating job of ci-cd.yml', () => {
    const workspaces = discoverWorkspaces(ROOT);
    const dbWs = workspaces.find((w) => w.dir === 'packages/db');
    assert.ok(dbWs, 'packages/db workspace must be discovered from pnpm-workspace.yaml');
    assert.ok(dbWs.testFiles.length >= 2, 'packages/db must contain its token-encryption specs (non-vacuous check)');

    const yamlText = fs.readFileSync(CI_WORKFLOW, 'utf8');
    const problems = auditWorkspacesAgainstWorkflow(workspaces, yamlText);
    assert.deepEqual(problems, [], `Ungated workspace test suites found:\n  - ${problems.join('\n  - ')}`);
  });

  it('P285-02 (self-pin): this census spec itself runs in ci-cd.yml lint-and-typecheck before pnpm install', () => {
    const doc = parseYaml(fs.readFileSync(CI_WORKFLOW, 'utf8'));
    const job = doc?.jobs?.['lint-and-typecheck'];
    assert.ok(job && Array.isArray(job.steps), 'lint-and-typecheck job must exist with steps');
    const selfIdx = job.steps.findIndex(
      (s) =>
        s &&
        typeof s.run === 'string' &&
        s.if === undefined &&
        isStrictlyDisabledContinueOnError(s['continue-on-error']) &&
        s.run.includes(SELF_SPEC_REL),
    );
    const installIdx = job.steps.findIndex(
      (s) => s && typeof s.run === 'string' && /\bpnpm\s+install\b/.test(s.run),
    );
    assert.ok(selfIdx >= 0, `lint-and-typecheck must run ${SELF_SPEC_REL}`);
    assert.ok(installIdx > selfIdx, `${SELF_SPEC_REL} must run before pnpm install`);
  });

  it('P285-03 (negative & positive controls): rejects bypasses and handles YAML/workspace edge cases accurately', () => {
    const dbWs = {
      dir: 'packages/db',
      name: '@keyflow/db',
      scripts: { 'test:unit': 'vitest run' },
      testFiles: ['packages/db/src/middleware/token-encryption.spec.ts'],
    };
    const webWs = {
      dir: 'apps/web',
      name: 'web',
      scripts: { 'test:unit': 'vitest run' },
      testFiles: ['apps/web/src/app/page.test.tsx'],
    };

    const wrap = (body) => `
jobs: # top comment
${body}
`;

    // 1. Missing workspace test step -> FAIL
    assert.equal(
      auditWorkspacesAgainstWorkflow(
        [dbWs],
        wrap(`
  test-web-api:
    steps:
      - name: Run web tests
        run: pnpm --filter web test:unit
  ci-verdict:
    needs: [test-web-api]
    steps:
      - run: exit 0`),
      ).length,
      1,
    );

    // 2. Non-gating job -> FAIL
    assert.equal(
      auditWorkspacesAgainstWorkflow(
        [dbWs],
        wrap(`
  optional-db:
    steps:
      - run: pnpm --filter @keyflow/db test:unit
  test-web-api:
    steps:
      - run: pnpm --filter web test:unit
  ci-verdict:
    needs:
      - 'test-web-api'
    steps:
      - run: exit 0`),
      ).length,
      1,
    );

    // 3. Step-level & job-level `if:` -> FAIL
    for (const condYaml of [
      wrap(`
  test-web-api:
    steps:
      - name: Conditional db tests
        if: false
        run: pnpm --filter @keyflow/db test:unit
  ci-verdict:
    needs: test-web-api
    steps:
      - run: exit 0`),
      wrap(`
  test-web-api:
    if: \${{ github.ref == 'refs/heads/never' }}
    steps:
      - run: pnpm --filter @keyflow/db test:unit
  ci-verdict:
    needs: [test-web-api]
    steps:
      - run: exit 0`),
    ]) {
      assert.equal(auditWorkspacesAgainstWorkflow([dbWs], condYaml).length, 1);
    }

    // 4. First-key, expression, quoted, and job-level `continue-on-error` -> FAIL
    for (const coeYaml of [
      wrap(`
  test-web-api:
    steps:
      - continue-on-error: true
        run: pnpm --filter @keyflow/db test:unit
  ci-verdict:
    needs: [test-web-api]
    steps:
      - run: exit 0`),
      wrap(`
  test-web-api:
    steps:
      - name: Expression coe
        continue-on-error: \${{ true }}
        run: pnpm --filter @keyflow/db test:unit
  ci-verdict:
    needs: [test-web-api]
    steps:
      - run: exit 0`),
      wrap(`
  test-web-api:
    continue-on-error: true
    steps:
      - run: pnpm --filter @keyflow/db test:unit
  ci-verdict:
    needs: [test-web-api]
    steps:
      - run: exit 0`),
    ]) {
      assert.equal(auditWorkspacesAgainstWorkflow([dbWs], coeYaml).length, 1);
    }

    // 5. Shell bypasses: || true, set +e, true ||, echo mention, inline # comment, heredoc,
    //    custom shell: bash {0}, cross-line cd bleed, nonexistent script, playwright install -> FAIL
    const badSteps = [
      `run: pnpm --filter @keyflow/db test:unit || true`,
      `run: true || pnpm --filter @keyflow/db test:unit`,
      `run: false && pnpm --filter @keyflow/db test:unit`,
      `run: echo "pnpm --filter @keyflow/db test:unit"`,
      `run: echo ok # pnpm --filter @keyflow/db test:unit`,
      `run: pnpm --filter @keyflow/db test:nonexistent`,
      `run: |\n          set +e\n          pnpm --filter @keyflow/db test:unit\n          exit 0`,
      `run: |\n          exit 0\n          pnpm --filter @keyflow/db test:unit`,
      `run: |\n          cat <<'EOF'\n          pnpm --filter @keyflow/db test:unit\n          EOF`,
      `run: |\n          cd packages/db && pnpm run build\n          cd apps/web && pnpm test:unit`,
      `shell: bash {0}\n        run: pnpm --filter @keyflow/db test:unit`,
      `working-directory: /tmp\n        run: cd packages/db && pnpm test:unit`,
    ];
    for (const stepYaml of badSteps) {
      const yaml = wrap(`
  test-web-api:
    steps:
      - name: Bypass attempt
        ${stepYaml}
  ci-verdict:
    needs: [test-web-api]
    steps:
      - run: exit 0`);
      assert.equal(
        auditWorkspacesAgainstWorkflow([dbWs], yaml).length,
        1,
        `Expected bypass to fail closed:\n${stepYaml}`,
      );
    }

    // 6. `playwright install` must NOT be credited as running web tests -> FAIL
    assert.equal(
      auditWorkspacesAgainstWorkflow(
        [webWs],
        wrap(`
  e2e-mocked:
    steps:
      - name: Install Playwright Chromium
        run: cd apps/web && pnpm exec playwright install --with-deps chromium
  ci-verdict:
    needs: [e2e-mocked]
    steps:
      - run: exit 0`),
      ).length,
      1,
    );

    // 7. Workspace with test files but no test* script in package.json -> FAIL
    assert.equal(
      auditWorkspacesAgainstWorkflow(
        [{ dir: 'packages/no-script', name: '@keyflow/no-script', scripts: { build: 'tsc' }, testFiles: ['packages/no-script/a.spec.ts'] }],
        wrap(`
  test-web-api:
    steps:
      - run: pnpm --filter @keyflow/no-script test:unit
  ci-verdict:
    needs: [test-web-api]
    steps:
      - run: exit 0`),
      ).length,
      1,
    );

    // 8. Unknown job ID in ci-verdict.needs -> FAIL
    assert.ok(
      auditWorkspacesAgainstWorkflow(
        [dbWs],
        wrap(`
  test-web-api:
    steps:
      - run: pnpm --filter @keyflow/db test:unit
  ci-verdict:
    needs: [test-web-api, nonexistent-job]
    steps:
      - run: exit 0`),
      ).some((p) => p.includes('nonexistent-job')),
    );

    // 9. Positive controls: working-directory, multiline needs, block scalars (| / >-), playwright test -> PASS
    assert.deepEqual(
      auditWorkspacesAgainstWorkflow(
        [dbWs, webWs],
        wrap(`
  test-web-api:
    steps:
      - name: Run db via working-directory
        working-directory: packages/db
        run: |-
          pnpm test:unit
      - name: Run web via playwright test
        run: >-
          cd apps/web && pnpm exec playwright test
          e2e/smoke.spec.ts
  ci-verdict:
    needs: # multiline needs with quotes
      - 'test-web-api'
    steps:
      - run: exit 0`),
      ),
      [],
    );

    // 10. Non-apps/packages pattern in pnpm-workspace.yaml is respected (not hardcoded).
    const customRe = workspacePatternToRegex('libs/*');
    assert.equal(customRe.test('libs/core'), true);
    assert.equal(customRe.test('apps/server'), false);
    assert.throws(() => workspacePatternToRegex('libs/{a,b}'), /Unsupported pnpm-workspace\.yaml pattern/);
  });
});
