import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  auditStagingWorkflowAirGap,
  verifyHealthWithHysteresis,
} from '../../orchestration/staging-airgap-verifier.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const STAGING_WORKFLOW = path.join(REPO_ROOT, '.github', 'workflows', 'deploy-staging-preview.yml');

describe('CD-01: Continuous Staging Preview Air-Gap (D-239/D-240) & Hysteresis Health Probe', () => {
  it('POSITIVE CONTROL: real .github/workflows/deploy-staging-preview.yml passes all D-239/D-240 air-gap invariants', () => {
    const yaml = readFileSync(STAGING_WORKFLOW, 'utf8');
    const res = auditStagingWorkflowAirGap(yaml);
    assert.deepEqual(res.violations, []);
    assert.equal(res.ok, true);
  });

  it('NEGATIVE CONTROL (D-239/D-240 prod secret leak): referencing secrets.PROD_* fails closed', () => {
    const real = readFileSync(STAGING_WORKFLOW, 'utf8');
    const poisoned = `${real}\n          LEAK: \${{ secrets.PROD_DATABASE_URL }}\n`;
    const res = auditStagingWorkflowAirGap(poisoned);
    assert.equal(res.ok, false);
    assert.ok(res.violations.includes('FORBIDDEN_PROD_REFERENCE:PROD_SECRET_REF'));
  });

  it('NEGATIVE CONTROL (D-239/D-240 prod environment hijack): environment: production fails closed', () => {
    const real = readFileSync(STAGING_WORKFLOW, 'utf8');
    const poisoned = real.replace('environment: staging', 'environment: production');
    const res = auditStagingWorkflowAirGap(poisoned);
    assert.equal(res.ok, false);
    assert.ok(res.violations.includes('FORBIDDEN_PROD_REFERENCE:PROD_ENV_DECLARATION'));
    assert.ok(res.violations.includes('MISSING_STAGING_ENVIRONMENT'));
  });

  it('NEGATIVE CONTROL (non-main branch deploy): removing head_branch == main guard fails closed', () => {
    const real = readFileSync(STAGING_WORKFLOW, 'utf8');
    const poisoned = real.replace("head_branch == 'main'", "head_branch != ''");
    const res = auditStagingWorkflowAirGap(poisoned);
    assert.equal(res.ok, false);
    assert.ok(res.violations.includes('MISSING_MAIN_GREEN_GUARD'));
  });

  it('Astrom & Murray (2008) hysteresis probe rejects flapping 200/503/200 and passes only on 3 consecutive 200s', async () => {
    const sequence = [503, 200, 503, 200, 200, 200];
    let idx = 0;
    const res = await verifyHealthWithHysteresis({
      probeFn: async () => {
        const status = sequence[idx++] ?? 503;
        return { ok: status === 200, status };
      },
      requiredConsecutive: 3,
      maxAttempts: 10,
      sleepMs: 0,
    });
    assert.equal(res.healthy, true);
    assert.equal(res.attempts, 6);
    assert.equal(res.consecutive, 3);

    // Flapping host never reaches 3 consecutive 200s -> fails closed
    let flapIdx = 0;
    const flapSeq = [200, 200, 502, 200, 200, 502];
    const flap = await verifyHealthWithHysteresis({
      probeFn: async () => {
        const status = flapSeq[flapIdx++] ?? 502;
        return { ok: status === 200, status };
      },
      requiredConsecutive: 3,
      maxAttempts: 6,
      sleepMs: 0,
    });
    assert.equal(flap.healthy, false);
  });
});
