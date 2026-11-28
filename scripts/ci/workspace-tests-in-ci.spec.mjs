/**
 * P285 (FG-DB-PKG-TESTS, D-331): every workspace package/app that contains
 * tracked test files must run its test suite in a GATING job of
 * `.github/workflows/ci-cd.yml` (a job listed in `ci-verdict.needs`, without
 * `continue-on-error: true`).
 *
 * Background: `packages/db` carried `token-encryption.spec.ts` and
 * `token-encryption.kdf-cache.spec.ts`, yet no CI job ever executed
 * `pnpm --filter @keyflow/db test:unit`. A broken encryption test could sit on
 * `main` forever with every CI check green.
 *
 * Pure node: builtins only — runs in `lint-and-typecheck` before `pnpm install`.
 * Run: node --test scripts/ci/workspace-tests-in-ci.spec.mjs
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(fileURLToPath(new URL('../..', import.meta.url)));
const CI_WORKFLOW = path.join(ROOT, '.github', 'workflows', 'ci-cd.yml');
const TEST_FILE_RE = /\.(spec|test)\.[cm]?[jt]sx?$/;
const EXCLUDED_SEGMENTS_RE = /(?:^|\/)(?:dist|node_modules|\.next|coverage)\//;

function toPosix(p) {
  return p.replace(/\\/g, '/');
}

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Discover all workspace directories under `apps/*` and `packages/*` that have
 * a `package.json`, returning their relative POSIX dir, package name, scripts,
 * and tracked test files.
 */
function discoverWorkspaces(rootDir) {
  const workspaces = [];
  for (const parent of ['apps', 'packages']) {
    const parentAbs = path.join(rootDir, parent);
    if (!fs.existsSync(parentAbs)) continue;
    for (const entry of fs.readdirSync(parentAbs, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const pkgPath = path.join(parentAbs, entry.name, 'package.json');
      if (!fs.existsSync(pkgPath)) continue;
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
      const relDir = `${parent}/${entry.name}`;
      const res = spawnSync('git', ['ls-files', '-z', '--', relDir], {
        cwd: rootDir,
        encoding: 'utf8',
      });
      if (res.status !== 0) {
        throw new Error(`git ls-files failed for ${relDir}: ${res.stderr}`);
      }
      const testFiles = res.stdout
        .split('\0')
        .filter(Boolean)
        .map(toPosix)
        .filter((f) => TEST_FILE_RE.test(f) && !EXCLUDED_SEGMENTS_RE.test(f))
        .sort();
      workspaces.push({
        dir: relDir,
        name: pkg.name,
        scripts: pkg.scripts ?? {},
        testFiles,
      });
    }
  }
  return workspaces.sort((a, b) => a.dir.localeCompare(b.dir));
}

/**
 * Parse top-level `jobs:` blocks from a GitHub Actions workflow YAML.
 * Returns a Map<jobId, string> of the raw indented body of each job.
 */
function parseWorkflowJobs(yamlText) {
  const lines = yamlText.split(/\r?\n/);
  const jobsIdx = lines.findIndex((l) => /^jobs:\s*$/.test(l));
  assert.ok(jobsIdx >= 0, 'workflow must declare a top-level jobs: section');

  const jobs = new Map();
  let currentId = null;
  let currentLines = [];

  for (let i = jobsIdx + 1; i < lines.length; i += 1) {
    const line = lines[i];
    // Another top-level key ends jobs:
    if (/^[A-Za-z0-9_-]+:/.test(line)) break;
    const jobMatch = /^  ([A-Za-z0-9_-]+):\s*(?:#.*)?$/.exec(line);
    if (jobMatch) {
      if (currentId !== null) jobs.set(currentId, currentLines.join('\n'));
      currentId = jobMatch[1];
      currentLines = [];
    } else if (currentId !== null) {
      currentLines.push(line);
    }
  }
  if (currentId !== null) jobs.set(currentId, currentLines.join('\n'));
  return jobs;
}

/**
 * Extract the job IDs listed in `ci-verdict.needs` (inline `[a, b]` or multiline `- a`).
 */
function extractGatingJobIds(jobs) {
  const verdictBody = jobs.get('ci-verdict');
  assert.ok(verdictBody, 'workflow must define a ci-verdict job');

  const inline = /^\s{4}needs:\s*\[([^\]]+)\]/m.exec(verdictBody);
  if (inline) {
    return inline[1]
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }
  const lines = verdictBody.split(/\r?\n/);
  const needsIdx = lines.findIndex((l) => /^\s{4}needs:\s*$/.test(l));
  assert.ok(needsIdx >= 0, 'ci-verdict must declare needs:');
  const ids = [];
  for (let i = needsIdx + 1; i < lines.length; i += 1) {
    const item = /^\s{6}-\s*([A-Za-z0-9_-]+)/.exec(lines[i]);
    if (item) ids.push(item[1]);
    else if (/^\s{0,4}\S/.test(lines[i])) break;
  }
  return ids;
}

/**
 * Split a job body into step blocks and return active (non-commented,
 * non-`continue-on-error: true`) `run:` command lines.
 */
function activeRunLinesOfJob(jobBody) {
  const lines = jobBody.split(/\r?\n/);
  const stepsIdx = lines.findIndex((l) => /^\s{4}steps:\s*$/.test(l));
  if (stepsIdx === -1) return [];

  // Split into individual `- ...` step blocks at indent 6.
  const stepBlocks = [];
  let current = null;
  for (let i = stepsIdx + 1; i < lines.length; i += 1) {
    const line = lines[i];
    if (/^\s{4}[A-Za-z0-9_-]+:/.test(line)) break;
    if (/^\s{6}-\s/.test(line)) {
      if (current) stepBlocks.push(current);
      current = [line];
    } else if (current) {
      current.push(line);
    }
  }
  if (current) stepBlocks.push(current);

  const activeRuns = [];
  for (const block of stepBlocks) {
    // Reject any step with continue-on-error: true.
    const hasContinueOnError = block.some((l) => /^\s{8}continue-on-error:\s*true\b/.test(l));
    if (hasContinueOnError) continue;

    for (let i = 0; i < block.length; i += 1) {
      const line = block[i];
      const runSingle = /^\s{6,8}(?:-\s+)?run:\s*(.+)$/.exec(line);
      if (!runSingle) continue;
      const rhs = runSingle[1].trim();
      if (rhs === '|' || rhs === '|-' || rhs === '>' || rhs === '>-') {
        const bodyLines = [];
        for (let j = i + 1; j < block.length; j += 1) {
          if (/^\s{8}[A-Za-z0-9_-]+:/.test(block[j])) break;
          const trimmed = block[j].trim();
          if (trimmed && !trimmed.startsWith('#')) bodyLines.push(trimmed);
          i = j;
        }
        if (bodyLines.length > 0) activeRuns.push(bodyLines.join(' '));
      } else if (!rhs.startsWith('#')) {
        activeRuns.push(rhs);
      }
    }
  }
  return activeRuns;
}

/**
 * Determine whether any active run line in a gating job executes tests for `ws`.
 */
function workspaceHasGatingTestRun(ws, gatingRunLines) {
  const pkgEsc = escapeRegExp(ws.name);
  const dirEsc = escapeRegExp(ws.dir);
  const filterByName = new RegExp(
    `\\bpnpm\\b[^#]*--filter(?:=|\\s+)['"]?(?:${pkgEsc}|\\./${dirEsc}|${dirEsc})['"]?\\s+(?:run\\s+)?(?:test(?::[\\w-]+)?|exec\\s+(?:vitest|playwright|jest))\\b`,
  );
  const cdAndTest = new RegExp(
    `\\bcd\\s+['"]?${dirEsc}['"]?\\s*&&[^#]*(?:pnpm\\s+(?:run\\s+)?test(?::[\\w-]+)?|pnpm\\s+exec\\s+(?:vitest|playwright|jest))\\b`,
  );
  const dirFlagTest = new RegExp(
    `\\bpnpm\\s+--dir\\s+['"]?${dirEsc}['"]?\\s+(?:run\\s+)?(?:test(?::[\\w-]+)?|exec\\s+(?:vitest|playwright|jest))\\b`,
  );
  return gatingRunLines.some(
    (line) => filterByName.test(line) || cdAndTest.test(line) || dirFlagTest.test(line),
  );
}

/**
 * Audit a workflow YAML string against a list of discovered workspaces.
 * Returns a list of human-readable problems (empty when compliant).
 */
function auditWorkspacesAgainstWorkflow(workspaces, yamlText) {
  const jobs = parseWorkflowJobs(yamlText);
  const gatingIds = extractGatingJobIds(jobs);
  const gatingRunLines = gatingIds.flatMap((id) => {
    const body = jobs.get(id);
    if (!body) return [];
    // Reject gating jobs with job-level continue-on-error: true.
    if (/^\s{4}continue-on-error:\s*true\b/m.test(body)) return [];
    return activeRunLinesOfJob(body);
  });

  const problems = [];
  for (const ws of workspaces) {
    if (ws.testFiles.length === 0) continue;
    const hasScript = Object.keys(ws.scripts).some((k) => k === 'test' || k.startsWith('test:'));
    if (!hasScript) {
      problems.push(`${ws.dir} (${ws.name}) has ${ws.testFiles.length} test file(s) but no test* script in package.json`);
      continue;
    }
    if (!workspaceHasGatingTestRun(ws, gatingRunLines)) {
      problems.push(
        `${ws.dir} (${ws.name}) has ${ws.testFiles.length} tracked test file(s) (${ws.testFiles.slice(0, 3).join(', ')}) that run in NO gating job of ci-cd.yml (gating jobs: ${gatingIds.join(', ')})`,
      );
    }
  }
  return problems;
}

describe('P285 FG-DB-PKG-TESTS: every workspace with test files runs in a gating CI job', () => {
  it('P285-01: every workspace under apps/* and packages/* with tracked specs is executed in a gating job of ci-cd.yml', () => {
    const workspaces = discoverWorkspaces(ROOT);
    const dbWs = workspaces.find((w) => w.dir === 'packages/db');
    assert.ok(dbWs, 'packages/db workspace must be discovered');
    assert.ok(dbWs.testFiles.length >= 2, 'packages/db must contain its token-encryption specs (non-vacuous check)');

    const yamlText = fs.readFileSync(CI_WORKFLOW, 'utf8');
    const problems = auditWorkspacesAgainstWorkflow(workspaces, yamlText);
    assert.deepEqual(problems, [], `Ungated workspace test suites found:\n  - ${problems.join('\n  - ')}`);
  });

  it('P285-02 (negative controls): missing, non-gating, commented-out, or continue-on-error workspace test steps fail closed', () => {
    const sampleWorkspaces = [
      {
        dir: 'packages/db',
        name: '@keyflow/db',
        scripts: { 'test:unit': 'vitest run' },
        testFiles: ['packages/db/src/middleware/token-encryption.spec.ts'],
      },
    ];

    const missingYaml = `
jobs:
  test-web-api:
    steps:
      - name: Run web tests
        run: pnpm --filter web test:unit
  ci-verdict:
    needs: [test-web-api]
    steps:
      - run: exit 0
`;
    assert.equal(auditWorkspacesAgainstWorkflow(sampleWorkspaces, missingYaml).length, 1);

    const nonGatingYaml = `
jobs:
  optional-db-tests:
    steps:
      - name: Run db tests
        run: pnpm --filter @keyflow/db test:unit
  test-web-api:
    steps:
      - name: Run web tests
        run: pnpm --filter web test:unit
  ci-verdict:
    needs: [test-web-api]
    steps:
      - run: exit 0
`;
    assert.equal(auditWorkspacesAgainstWorkflow(sampleWorkspaces, nonGatingYaml).length, 1);

    const commentedYaml = `
jobs:
  test-web-api:
    steps:
      - name: Run db tests
        run: |
          # pnpm --filter @keyflow/db test:unit
          echo skipped
  ci-verdict:
    needs: [test-web-api]
    steps:
      - run: exit 0
`;
    assert.equal(auditWorkspacesAgainstWorkflow(sampleWorkspaces, commentedYaml).length, 1);

    const continueOnErrorYaml = `
jobs:
  test-web-api:
    steps:
      - name: Run db tests
        continue-on-error: true
        run: pnpm --filter @keyflow/db test:unit
  ci-verdict:
    needs: [test-web-api]
    steps:
      - run: exit 0
`;
    assert.equal(auditWorkspacesAgainstWorkflow(sampleWorkspaces, continueOnErrorYaml).length, 1);

    const validYaml = `
jobs:
  test-web-api:
    steps:
      - name: Run packages/db tests
        run: pnpm --filter @keyflow/db test:unit
  ci-verdict:
    needs: [test-web-api]
    steps:
      - run: exit 0
`;
    assert.deepEqual(auditWorkspacesAgainstWorkflow(sampleWorkspaces, validYaml), []);
  });
});
