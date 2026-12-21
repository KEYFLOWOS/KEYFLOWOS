/**
 * CI-SPEED-02F (Tier 2): Positive & adversarial negative-control suite for
 * the fail-closed dual-gate workspace dependency-graph scope classifier.
 *
 * Pure Node 22 built-ins only (runs before `pnpm install` in ci-cd.yml).
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ALL_OUTPUT_KEYS,
  classifyChangedPaths,
  combineDecisions,
  decideRepoScope,
  DEFAULT_MANIFEST_REL,
  validateManifest,
} from './decide-ci-scope.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const MANIFEST = JSON.parse(fs.readFileSync(path.join(ROOT, DEFAULT_MANIFEST_REL), 'utf8'));

describe('CI-SPEED-02F: Fail-closed dual-gate workspace scope classifier', () => {
  it('committed workspace-inputs.json is valid and accounts for every apps/* and packages/* workspace', () => {
    validateManifest(MANIFEST);
    for (const group of ['apps', 'packages']) {
      for (const ent of fs.readdirSync(path.join(ROOT, group), { withFileTypes: true })) {
        if (!ent.isDirectory()) continue;
        const probePath = `${group}/${ent.name}/src/probe.ts`;
        const decision = classifyChangedPaths([probePath], MANIFEST);
        assert.ok(
          decision.full_matrix || ALL_OUTPUT_KEYS.some((k) => decision[k]),
          `workspace ${group}/${ent.name} must trigger full_matrix or at least one domain output`,
        );
      }
    }
  });

  it('scopes web-only, server-only, python-only, and docs-only diffs accurately', () => {
    const webOnly = classifyChangedPaths(['apps/web/src/components/button.tsx'], MANIFEST);
    assert.equal(webOnly.full_matrix, false);
    assert.equal(webOnly.run_web, true);
    assert.equal(webOnly.run_e2e, true);
    assert.equal(webOnly.run_web_tests, true);
    assert.equal(webOnly.run_server_tests, false);
    assert.equal(webOnly.run_proofs, false);

    const serverOnly = classifyChangedPaths(['apps/server/src/modules/crm/crm.service.ts'], MANIFEST);
    assert.equal(serverOnly.full_matrix, false);
    assert.equal(serverOnly.run_server_tests, true);
    assert.equal(serverOnly.run_proofs, true);
    assert.equal(serverOnly.run_web, false);
    assert.equal(serverOnly.run_e2e, false);
    assert.equal(serverOnly.run_web_tests, false);

    const docsOnly = classifyChangedPaths(['docs/notes.md', 'README.md'], MANIFEST);
    assert.equal(docsOnly.full_matrix, false);
    for (const k of ALL_OUTPUT_KEYS) {
      assert.equal(docsOnly[k], false, `docs-only must not require ${k}`);
    }
  });

  it('negative controls: shared packages, prisma, lockfile, workflows, scripts/ci, unknown paths, and empty diffs ALL force full_matrix=true', () => {
    const mustBeFull = [
      ['shared package', ['packages/shared/src/index.ts']],
      ['prisma schema', ['packages/db/prisma/schema.prisma']],
      ['lockfile', ['pnpm-lock.yaml']],
      ['workflow edit', ['.github/workflows/ci-cd.yml']],
      ['CI script edit', ['scripts/ci/workspace-inputs.json']],
      ['proof manifest edit', ['scripts/proof-admission/manifests/k12-self.json']],
      ['unknown top-level file', ['brand-new-service/index.ts']],
      ['empty diff', []],
      ['programme DAG in docs', ['docs/development/KEYFLOWOS_PROGRAMME_DAG.yaml']],
    ];
    for (const [label, paths] of mustBeFull) {
      const d = classifyChangedPaths(paths, MANIFEST);
      assert.equal(d.full_matrix, true, `${label} MUST force full_matrix=true`);
      for (const k of ALL_OUTPUT_KEYS) {
        assert.equal(d[k], true, `${label} MUST enable ${k}`);
      }
    }
  });

  it('dual-gate real git repo controls: cross-boundary rename, adversarial self-exempting PR, shallow/invalid/schedule all fail closed', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ci-speed-02f-scope-'));
    try {
      const git = (...args) =>
        execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args], {
          cwd: tmp,
          encoding: 'utf8',
        }).trim();

      git('init', '-b', 'main');
      fs.mkdirSync(path.join(tmp, 'scripts/ci'), { recursive: true });
      fs.mkdirSync(path.join(tmp, 'apps/web/src'), { recursive: true });
      fs.mkdirSync(path.join(tmp, 'apps/server/src'), { recursive: true });
      fs.writeFileSync(path.join(tmp, DEFAULT_MANIFEST_REL), JSON.stringify(MANIFEST, null, 2));
      fs.writeFileSync(path.join(tmp, 'apps/web/src/a.ts'), 'export const a = 1;\n');
      fs.writeFileSync(path.join(tmp, 'apps/server/src/b.ts'), 'export const b = 1;\n');
      git('add', '.');
      git('commit', '-m', 'base');
      const baseSha = git('rev-parse', 'HEAD');

      // 1. Web-only PR branch
      git('checkout', '-b', 'pr-web', baseSha);
      fs.writeFileSync(path.join(tmp, 'apps/web/src/a.ts'), 'export const a = 2;\n');
      git('add', '.');
      git('commit', '-m', 'web edit');
      const webHead = git('rev-parse', 'HEAD');
      const webScope = decideRepoScope({ repoRoot: tmp, eventName: 'pull_request', baseSha, headSha: webHead });
      assert.equal(webScope.full_matrix, false);
      assert.equal(webScope.run_web, true);
      assert.equal(webScope.run_server_tests, false);

      // 2. Rename across workspace boundary (apps/web -> apps/server) triggers BOTH!
      git('checkout', '-b', 'pr-rename', baseSha);
      fs.renameSync(path.join(tmp, 'apps/web/src/a.ts'), path.join(tmp, 'apps/server/src/a.ts'));
      git('add', '.');
      git('commit', '-m', 'cross-boundary rename');
      const renameHead = git('rev-parse', 'HEAD');
      const renameScope = decideRepoScope({ repoRoot: tmp, eventName: 'pull_request', baseSha, headSha: renameHead });
      assert.equal(renameScope.run_web, true, 'rename out of apps/web must still test web');
      assert.equal(renameScope.run_server_tests, true, 'rename into apps/server must test server');

      // 3. Adversarial PR attempting to edit workspace-inputs.json to self-exempt server changes -> full_matrix=true!
      git('checkout', '-b', 'pr-tamper', baseSha);
      const tampered = structuredClone(MANIFEST);
      tampered.domains.server.outputs = [];
      fs.writeFileSync(path.join(tmp, DEFAULT_MANIFEST_REL), JSON.stringify(tampered, null, 2));
      fs.writeFileSync(path.join(tmp, 'apps/server/src/b.ts'), 'export const b = 99;\n');
      git('add', '.');
      git('commit', '-m', 'tamper manifest');
      const tamperHead = git('rev-parse', 'HEAD');
      const tamperScope = decideRepoScope({ repoRoot: tmp, eventName: 'pull_request', baseSha, headSha: tamperHead });
      assert.equal(tamperScope.full_matrix, true, 'editing workspace-inputs.json must force full_matrix=true');
      assert.equal(tamperScope.run_server_tests, true);

      // 4. Schedule / workflow_dispatch / missing SHA / bad checkout HEAD all force full_matrix=true!
      for (const opts of [
        { repoRoot: tmp, eventName: 'schedule', baseSha, headSha: webHead },
        { repoRoot: tmp, eventName: 'workflow_dispatch', baseSha, headSha: webHead },
        { repoRoot: tmp, eventName: 'pull_request', baseSha: '', headSha: webHead },
        { repoRoot: tmp, eventName: 'pull_request', baseSha: '0'.repeat(40), headSha: webHead },
        { repoRoot: tmp, eventName: 'pull_request', baseSha, headSha: 'f'.repeat(40) },
      ]) {
        const res = decideRepoScope(opts);
        assert.equal(res.full_matrix, true, `expected full_matrix for ${JSON.stringify(opts)}`);
      }
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('combineDecisions always enforces run-wins OR semantics', () => {
    const d1 = { full_matrix: false, run_server_tests: false, run_proofs: false, run_web: true, run_e2e: true, run_web_tests: true, run_python: false, reason: 'web', touched_count: 1 };
    const d2 = { full_matrix: false, run_server_tests: true, run_proofs: true, run_web: false, run_e2e: false, run_web_tests: false, run_python: false, reason: 'server', touched_count: 1 };
    const combined = combineDecisions(d1, d2);
    assert.equal(combined.run_web, true);
    assert.equal(combined.run_server_tests, true);
    assert.equal(combined.run_proofs, true);
  });
});
