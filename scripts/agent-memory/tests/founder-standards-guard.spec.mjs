/**
 * CI-STANDARDS-01: Automated Founder L0 Standards Gate.
 *
 * Auto-executed on every PR by `.github/workflows/ci-cd.yml` (`scripts/agent-memory/tests/*.spec.mjs`)
 * before `pnpm install` (zero third-party dependencies).
 *
 * Enforces four non-negotiable founder standards across every agent and chat:
 *   1. Repository Hygiene (AGENTS.md): zero tracked `.turbo/` cache artifacts, zero `*.tar.zst`
 *      archives, zero tracked real `.env` files, and zero tracked files exceeding 10 MB.
 *   2. ICM Anti-Amnesia Rule (AGENTS.md): zero new standalone top-level `*ROADMAP*.md` or
 *      `*AUDIT*.md` files in `docs/` — live state belongs in `architecture/CANONICAL-STATE.md`
 *      and `architecture/*.json`.
 *   3. Dependency Discipline (D-403): zero unapproved third-party npm packages added to any
 *      workspace `package.json` without an explicit update to `architecture/FOUNDER-STANDARDS-MANIFEST.json`.
 *   4. Auth-Bypass Ban (Tier 2 hardening): zero `.github/workflows/*.yml` files enabling
 *      `KEYFLOW_DEV_AUTH_BYPASS=true` or `KEYFLOW_DEV_AUTH_BYPASS=1`.
 */
import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../../..');
const MANIFEST_PATH = path.join(ROOT, 'architecture/FOUNDER-STANDARDS-MANIFEST.json');
const MAX_TRACKED_FILE_BYTES = 10 * 1024 * 1024;

function checkRepoHygiene(trackedFiles, statSizeFn) {
  const violations = [];
  for (const rel of trackedFiles) {
    if (rel.startsWith('.turbo/') || rel.endsWith('.tar.zst')) {
      violations.push(`Forbidden cache/archive tracked: ${rel}`);
    }
    const base = path.basename(rel);
    if (
      /^\.env(\..+)?$/i.test(base) &&
      !/\.example$/i.test(base) &&
      !/\.sample$/i.test(base) &&
      !/\.template$/i.test(base)
    ) {
      violations.push(`Forbidden real env file tracked: ${rel}`);
    }
    const size = statSizeFn(rel);
    if (size !== null && size > MAX_TRACKED_FILE_BYTES) {
      violations.push(`Tracked file exceeds 10 MB (${size} bytes): ${rel}`);
    }
  }
  return violations;
}

function checkAntiAmnesiaDocs(trackedFiles, historicalSet) {
  const violations = [];
  for (const rel of trackedFiles) {
    if (!/^docs\/[^/]+\.md$/i.test(rel)) continue;
    const base = path.basename(rel);
    if (/(roadmap|audit)/i.test(base) && !historicalSet.has(rel)) {
      violations.push(
        `New standalone top-level roadmap/audit doc forbidden by AGENTS.md Anti-Amnesia Rule: ${rel} (update architecture/CANONICAL-STATE.md or architecture/*.json instead)`,
      );
    }
  }
  return violations;
}

function checkApprovedDependencies(workspacePkgMap, manifestWorkspaces) {
  const violations = [];
  for (const [rel, pkg] of Object.entries(workspacePkgMap)) {
    const pinned = manifestWorkspaces[rel];
    if (!pinned) {
      violations.push(`Unregistered workspace manifest (D-403): ${rel}`);
      continue;
    }
    const allowedDeps = new Set(pinned.dependencies);
    const allowedDevDeps = new Set(pinned.devDependencies);
    for (const dep of Object.keys(pkg.dependencies ?? {})) {
      if (dep.startsWith('@keyflow/')) continue;
      if (!allowedDeps.has(dep)) {
        violations.push(`Unapproved dependency "${dep}" in ${rel} (requires D-403 approval)`);
      }
    }
    for (const dep of Object.keys(pkg.devDependencies ?? {})) {
      if (dep.startsWith('@keyflow/')) continue;
      if (!allowedDevDeps.has(dep)) {
        violations.push(`Unapproved devDependency "${dep}" in ${rel} (requires D-403 approval)`);
      }
    }
  }
  return violations;
}

function checkWorkflowAuthBypassBan(workflowContents) {
  const violations = [];
  const bypassRe = /^\s*KEYFLOW_DEV_AUTH_BYPASS\s*[:=]\s*['"]?(true|1)['"]?\s*$/im;
  for (const [rel, content] of Object.entries(workflowContents)) {
    if (bypassRe.test(content)) {
      violations.push(`Workflow sets forbidden KEYFLOW_DEV_AUTH_BYPASS=true|1: ${rel}`);
    }
  }
  return violations;
}

describe('CI-STANDARDS-01: Founder L0 Standards Auto-Enforcer', () => {
  let manifest;
  let trackedFiles;
  let workspacePkgs;
  let workflowFiles;

  before(() => {
    manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
    trackedFiles = execFileSync('git', ['ls-files'], { cwd: ROOT, encoding: 'utf8' })
      .split(/\r?\n/)
      .filter(Boolean);

    workspacePkgs = {};
    for (const rel of trackedFiles) {
      if (rel === 'package.json' || /^(apps|packages)\/[^/]+\/package\.json$/.test(rel)) {
        workspacePkgs[rel] = JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
      }
    }

    workflowFiles = {};
    for (const rel of trackedFiles) {
      if (/^\.github\/workflows\/[^/]+\.ya?ml$/.test(rel)) {
        workflowFiles[rel] = fs.readFileSync(path.join(ROOT, rel), 'utf8');
      }
    }
  });

  it('scans non-empty repository, workspace manifests, and workflows (anti-vacuity)', () => {
    assert.ok(trackedFiles.length >= 1000, `Expected >= 1,000 tracked files, got ${trackedFiles.length}`);
    assert.ok(Object.keys(workspacePkgs).length >= 6, `Expected >= 6 package.json files`);
    assert.ok(Object.keys(workflowFiles).length >= 10, `Expected >= 10 workflow files`);
  });

  it('enforces repository hygiene: zero .turbo/ cache, zero *.tar.zst, zero real .env files, zero >10MB blobs', () => {
    const violations = checkRepoHygiene(trackedFiles, (rel) => {
      const full = path.join(ROOT, rel);
      try {
        return fs.statSync(full).size;
      } catch {
        return null;
      }
    });
    assert.deepEqual(violations, []);
  });

  it('enforces AGENTS.md Anti-Amnesia Rule: zero new standalone top-level roadmap/audit docs in docs/', () => {
    const historicalSet = new Set(manifest.legacyTopLevelDocsAuditOrRoadmap);
    const violations = checkAntiAmnesiaDocs(trackedFiles, historicalSet);
    assert.deepEqual(violations, []);
  });

  it('enforces D-403 dependency discipline across every workspace package.json', () => {
    const violations = checkApprovedDependencies(workspacePkgs, manifest.workspaces);
    assert.deepEqual(violations, []);
  });

  it('enforces Tier 2 auth hardening: no GitHub Actions workflow enables KEYFLOW_DEV_AUTH_BYPASS', () => {
    const violations = checkWorkflowAuthBypassBan(workflowFiles);
    assert.deepEqual(violations, []);
  });

  it('negative controls: synthetic violations of every L0 standard fail closed', () => {
    const hygieneHits = checkRepoHygiene(
      ['.turbo/cache/abc.tar.zst', 'apps/server/.env.production', 'big.bin'],
      (rel) => (rel === 'big.bin' ? 12 * 1024 * 1024 : 10),
    );
    assert.equal(hygieneHits.length, 3, 'Expected all 3 synthetic hygiene violations to fail closed');

    const docsHits = checkAntiAmnesiaDocs(
      ['docs/NEW_AGENT_ROADMAP.md', 'docs/RANDOM_AUDIT_2026.md'],
      new Set(manifest.legacyTopLevelDocsAuditOrRoadmap),
    );
    assert.equal(docsHits.length, 2, 'Expected both new standalone docs to fail closed');

    const depHits = checkApprovedDependencies(
      { 'package.json': { dependencies: { 'unapproved-rogue-pkg': '^1.0.0' }, devDependencies: {} } },
      manifest.workspaces,
    );
    assert.equal(depHits.length, 1, 'Expected unapproved npm package to fail closed');

    const bypassHits = checkWorkflowAuthBypassBan({
      '.github/workflows/fake.yml': 'env:\n  KEYFLOW_DEV_AUTH_BYPASS: true\n',
    });
    assert.equal(bypassHits.length, 1, 'Expected KEYFLOW_DEV_AUTH_BYPASS=true in workflow to fail closed');
  });
});
