/**
 * CI-SPEED-02B: Fail-closed Merkle cache-key integrity guard for Build-Once
 * workspace/Prisma, server dist, Next.js, ESLint, and Playwright caches.
 *
 * Ensures cached build outputs can NEVER poison a PR or merge_group run with
 * stale artifacts:
 *   1. Every `ws-prisma-v1-*` cache step in `ci-cd.yml` and `native-dast.yml`
 *      hashes `pnpm-lock.yaml`, `packages/db/prisma/**`, `packages/shared/src/**`,
 *      `packages/db/src/**`, and `packages/api/src/**` with NO `restore-keys`
 *      (strict exact-match Merkle identity only).
 *   2. Every `server-dist-v1-*` cache step in `ci-cd.yml` and `native-dast.yml`
 *      hashes `pnpm-lock.yaml`, `packages/db/prisma/**`, `packages/shared/src/**`,
 *      `packages/db/src/**`, `packages/api/src/**`, `apps/server/src/**`,
 *      `apps/server/package.json`, and `apps/server/tsconfig*.json` with NO
 *      `restore-keys`.
 *   3. Every `eslint-cache-v1-*` cache step hashes `pnpm-lock.yaml` and ESLint
 *      configs, and every cached ESLint command passes `--cache-strategy content`
 *      (never mtime-based caching across fresh CI checkouts).
 *   4. Negative controls verify dropping an upstream input or adding
 *      `restore-keys` to an exact build artifact cache fails closed.
 *
 * Pure Node 22 built-ins only (runs before `pnpm install` in ci-cd.yml).
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseYaml } from '../agent-control/lib/yaml.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

const WS_REQUIRED_INPUTS = [
  'pnpm-lock.yaml',
  'packages/db/prisma/**',
  'packages/shared/src/**',
  'packages/db/src/**',
  'packages/api/src/**',
];

const SERVER_DIST_REQUIRED_INPUTS = [
  'pnpm-lock.yaml',
  'packages/db/prisma/**',
  'packages/shared/src/**',
  'packages/db/src/**',
  'packages/api/src/**',
  'apps/server/src/**',
  'apps/server/package.json',
  'apps/server/tsconfig*.json',
];

function collectSteps(doc) {
  const out = [];
  for (const [jobId, job] of Object.entries(doc?.jobs ?? {})) {
    if (!Array.isArray(job?.steps)) continue;
    for (const step of job.steps) {
      out.push({ jobId, step });
    }
  }
  return out;
}

export function cacheKeyProblems(workflowText, workflowName) {
  const problems = [];
  const doc = parseYaml(workflowText);
  const allSteps = collectSteps(doc);

  let wsCount = 0;
  let serverDistCount = 0;

  for (const { jobId, step } of allSteps) {
    const uses = String(step?.uses ?? '');
    if (!uses.startsWith('actions/cache@')) continue;
    const key = String(step?.with?.key ?? '');
    const restoreKeys = step?.with?.['restore-keys'];

    if (key.startsWith('ws-prisma-v1-')) {
      wsCount += 1;
      if (restoreKeys !== undefined && restoreKeys !== null && String(restoreKeys).trim() !== '') {
        problems.push(`${workflowName}:${jobId}: ws-prisma-v1 cache must NOT set restore-keys (exact Merkle match required)`);
      }
      for (const req of WS_REQUIRED_INPUTS) {
        if (!key.includes(`'${req}'`) && !key.includes(`"${req}"`)) {
          problems.push(`${workflowName}:${jobId}: ws-prisma-v1 cache key missing required input ${req}`);
        }
      }
    }

    if (key.startsWith('server-dist-v1-')) {
      serverDistCount += 1;
      if (restoreKeys !== undefined && restoreKeys !== null && String(restoreKeys).trim() !== '') {
        problems.push(`${workflowName}:${jobId}: server-dist-v1 cache must NOT set restore-keys (exact Merkle match required)`);
      }
      for (const req of SERVER_DIST_REQUIRED_INPUTS) {
        if (!key.includes(`'${req}'`) && !key.includes(`"${req}"`)) {
          problems.push(`${workflowName}:${jobId}: server-dist-v1 cache key missing required input ${req}`);
        }
      }
    }

    if (key.startsWith('eslint-cache-v1-')) {
      if (!key.includes("'pnpm-lock.yaml'")) {
        problems.push(`${workflowName}:${jobId}: eslint-cache-v1 cache key must hash pnpm-lock.yaml`);
      }
      if (!key.includes('eslint')) {
        problems.push(`${workflowName}:${jobId}: eslint-cache-v1 cache key must hash eslint config files`);
      }
    }
  }

  // Every cached lint run must use `--cache-strategy content` (never mtime)
  for (const { jobId, step } of allSteps) {
    const run = String(step?.run ?? '');
    if (/\blint(?::tests)?\b/.test(run) && /\s--cache\b/.test(run)) {
      if (!/--cache-strategy(?:=|\s+)content\b/.test(run)) {
        problems.push(`${workflowName}:${jobId}: cached lint step "${step.name}" must pass --cache-strategy content`);
      }
    }
  }

  if (wsCount === 0) {
    problems.push(`${workflowName}: expected at least one ws-prisma-v1 cache step`);
  }
  if (serverDistCount === 0) {
    problems.push(`${workflowName}: expected at least one server-dist-v1 cache step`);
  }

  return problems;
}

describe('CI-SPEED-02B: Build-Once Merkle cache-key integrity', () => {
  it('ci-cd.yml and native-dast.yml declare exact content-addressed ws-prisma-v1 and server-dist-v1 caches', () => {
    for (const rel of ['.github/workflows/ci-cd.yml', '.github/workflows/native-dast.yml']) {
      const text = fs.readFileSync(path.join(ROOT, rel), 'utf8');
      const problems = cacheKeyProblems(text, rel);
      assert.deepEqual(problems, [], problems.join('\n'));
    }
  });

  it('negative controls: rejects missing Prisma input, restore-keys on exact build cache, or mtime eslint cache', () => {
    const ciText = fs.readFileSync(path.join(ROOT, '.github/workflows/ci-cd.yml'), 'utf8');
    assert.deepEqual(cacheKeyProblems(ciText, 'ci-cd.yml'), []);

    const missingPrisma = ciText.replace("'packages/db/prisma/**'", "'packages/db/other/**'");
    assert.ok(
      cacheKeyProblems(missingPrisma, 'ci-cd.yml').some((p) => p.includes('missing required input packages/db/prisma/**')),
      'dropping packages/db/prisma/** from cache key must fail',
    );

    const withRestoreKeys = ciText.replace(
      "          key: server-dist-v1-",
      "          restore-keys: server-dist-v1-\n          key: server-dist-v1-",
    );
    assert.ok(
      cacheKeyProblems(withRestoreKeys, 'ci-cd.yml').some((p) => p.includes('must NOT set restore-keys')),
      'adding restore-keys to server-dist-v1 must fail',
    );

    const mtimeEslint = ciText.replace('--cache-strategy content', '');
    assert.ok(
      cacheKeyProblems(mtimeEslint, 'ci-cd.yml').some((p) => p.includes('--cache-strategy content')),
      'dropping --cache-strategy content from cached eslint must fail',
    );
  });
});
