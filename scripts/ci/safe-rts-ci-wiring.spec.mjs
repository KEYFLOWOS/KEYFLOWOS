/**
 * B-Wave 4 (BOTTLENECK-OS-01 / CI-SAFE-RTS-01): Verifies fail-closed wiring
 * of `scripts/ci/safe-rts.mjs` into `pull_request` lanes of `.github/workflows/ci-cd.yml`
 * while guaranteeing `merge_group` and `push` to `main` ALWAYS run 100%.
 *
 * Pure Node 22 built-ins only.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseYaml } from '../agent-control/lib/yaml.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

describe('B-Wave 4: Safe-RTS pull_request wiring in ci-cd.yml (D-331 fail-closed)', () => {
  it('build-web and test-python-harvester invoke scripts/ci/safe-rts.mjs and always run on non-PR events', () => {
    const ciText = fs.readFileSync(
      path.join(ROOT, '.github', 'workflows', 'ci-cd.yml'),
      'utf8',
    );
    const doc = parseYaml(ciText);

    for (const [jobId, flag] of [
      ['build-web', 'run_web'],
      ['test-python-harvester', 'run_python'],
    ]) {
      const steps = doc?.jobs?.[jobId]?.steps ?? [];
      const rtsStep = steps.find((s) => s?.id === 'safe_rts');
      assert.ok(rtsStep, `${jobId} must declare a safe_rts step`);
      assert.ok(
        String(rtsStep.run ?? '').includes('scripts/ci/safe-rts.mjs'),
        `${jobId}.safe_rts must invoke scripts/ci/safe-rts.mjs`,
      );
      const gatedSteps = steps.filter(
        (s) => typeof s?.if === 'string' && s.if.includes(`steps.safe_rts.outputs.${flag} == 'true'`),
      );
      assert.ok(gatedSteps.length > 0, `${jobId} must gate heavy steps on ${flag}`);
      for (const s of gatedSteps) {
        assert.ok(
          s.if.includes("github.event_name != 'pull_request'"),
          `${jobId} step "${s.name}" must always run on merge_group/push (github.event_name != 'pull_request')`,
        );
      }
    }
  });

  it('CLI --github-output fails closed to run_all=true on merge_group', () => {
    const tmpOut = path.join(os.tmpdir(), `safe-rts-gha-${Date.now()}.txt`);
    try {
      execFileSync(
        process.execPath,
        [path.join(ROOT, 'scripts', 'ci', 'safe-rts.mjs'), 'HEAD', '--github-output'],
        {
          cwd: ROOT,
          env: {
            ...process.env,
            GITHUB_EVENT_NAME: 'merge_group',
            GITHUB_OUTPUT: tmpOut,
          },
        },
      );
      const written = fs.readFileSync(tmpOut, 'utf8');
      assert.ok(written.includes('run_all=true'));
      assert.ok(written.includes('run_web=true'));
      assert.ok(written.includes('run_python=true'));
    } finally {
      fs.rmSync(tmpOut, { force: true });
    }
  });
});
