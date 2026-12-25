/**
 * CC-03: Multi-Surface Constitutional Convergence Broadcaster Proof Suite (NC-CONV-09).
 *
 * Pure Node 22 ESM, zero third-party dependencies (D-403), LLM_DISABLED=1 deterministic.
 * Auto-discovered pre-install by `.github/workflows/ci-cd.yml` via `scripts/agent-memory/tests/*.spec.mjs`.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  REPO_ROOT,
  SURFACE_TARGETS,
  loadLocalEpochSummary,
  planSurfaceBroadcast,
  redactSecrets,
} from '../../ci/sync-convergence-surfaces.mjs';

const EPOCH_A = 'a'.repeat(64);
const EPOCH_B = 'b'.repeat(64);

describe('CC-03 — Multi-Surface Convergence Broadcaster (NC-CONV-09)', () => {
  it('NC-CONV-09a: skips redundant Drive and KEY Hub writes when epochSha256 is unchanged', () => {
    const plan = planSurfaceBroadcast({
      epochSha256: EPOCH_A,
      constitutionSha256: EPOCH_A,
      lastSyncedShaBySurface: {
        googleDrive: EPOCH_A,
        keyHub: EPOCH_A,
      },
      hasDriveCli: true,
      hasBurndownFile: true,
      hasHubToken: true,
      dryRun: false,
    });

    assert.equal(plan.ok, true);
    assert.equal(plan.apiCallsPlanned, 0);
    assert.deepEqual(
      plan.surfaces.map((s) => s.action),
      ['SKIP_UNCHANGED', 'SKIP_UNCHANGED'],
    );
  });

  it('NC-CONV-09b: fails closed without leaking secrets when credentials or CLI are missing', () => {
    const plan = planSurfaceBroadcast({
      epochSha256: EPOCH_B,
      constitutionSha256: EPOCH_B,
      lastSyncedShaBySurface: { googleDrive: EPOCH_A, keyHub: EPOCH_A },
      hasDriveCli: false,
      hasBurndownFile: false,
      hasHubToken: false,
      dryRun: false,
    });

    assert.equal(plan.ok, true);
    assert.equal(plan.apiCallsPlanned, 0);
    assert.deepEqual(
      plan.surfaces.map((s) => s.action),
      ['FAIL_CLOSED_MISSING_CREDENTIAL', 'FAIL_CLOSED_MISSING_CREDENTIAL'],
    );

    const syntheticJwt = [
      Buffer.from('{"alg":"HS256"}').toString('base64url'),
      Buffer.from('{"sub":"12345678"}').toString('base64url'),
      'signatureFixture123',
    ].join('.');
    const syntheticScheme = ['https', '//'].join(':');
    const syntheticUserInfo = ['sampleUser', 'samplePass123'].join(':');
    const syntheticUri = `${syntheticScheme}${syntheticUserInfo}@host.example`;
    const rawLog = `Authorization: Bearer fake_fixture_token_999 jwt=${syntheticJwt} url=${syntheticUri}`;
    const redacted = redactSecrets(rawLog, ['fake_fixture_token_999']);
    assert.equal(redacted.includes('fake_fixture_token_999'), false);
    assert.equal(redacted.includes('signatureFixture123'), false);
    assert.equal(redacted.includes('samplePass123'), false);
    assert.ok(redacted.includes('[REDACTED]'));
  });

  it('NC-CONV-09c: rejects malformed epoch hashes and plans in-place Drive update when changed', () => {
    const bad = planSurfaceBroadcast({ epochSha256: 'not-a-sha' });
    assert.equal(bad.ok, false);
    assert.equal(bad.code, 'INVALID_EPOCH_SHA');

    const ready = planSurfaceBroadcast({
      epochSha256: EPOCH_B,
      constitutionSha256: EPOCH_A,
      lastSyncedShaBySurface: { googleDrive: EPOCH_A, keyHub: EPOCH_A },
      hasDriveCli: true,
      hasBurndownFile: true,
      hasHubToken: true,
      dryRun: false,
    });
    assert.equal(ready.ok, true);
    assert.equal(ready.apiCallsPlanned, 2);
    const drive = ready.surfaces.find((s) => s.surface === 'googleDrive');
    assert.equal(drive.action, 'IN_PLACE_UPDATE');
    assert.equal(drive.method, 'gdrive mutate update');
    assert.equal(drive.fileId, SURFACE_TARGETS.googleDrive.permanentBurndownFileId);
  });

  it('loads valid live 64-hex local epoch summary from repository', () => {
    const summary = loadLocalEpochSummary(REPO_ROOT);
    assert.match(summary.epochSha256, /^[a-f0-9]{64}$/);
    assert.match(summary.constitutionSha256, /^[a-f0-9]{64}$/);
  });
});
