/**
 * P288 (FG-AGENT-CONTROL-WAVE, HIGH, D-331, Owner Ruling Option A #273 7257301298):
 *
 * Ensures `.github/workflows/agent-control-gate.yml` enforces dual independent
 * review records on `wave/*` PRs (`.agent-control/wave-reviews.yaml`) AND fails
 * closed on `merge_group` whenever it cannot resolve or judge the queued PR —
 * while preserving existing `impl/*`/`pkt/*` packet admission checks, read-only
 * permissions, and runner-image Node pin contract (`runtime-pin.spec.mjs`).
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..', '..');
const GATE_WORKFLOW = path.join(ROOT, '.github', 'workflows', 'agent-control-gate.yml');
const CI_WORKFLOW = path.join(ROOT, '.github', 'workflows', 'ci-cd.yml');
const VERIFIER_PATH = path.join(ROOT, 'scripts', 'ci', 'verify-agent-control-wave.mjs');
const EXAMPLE_PATH = path.join(ROOT, '.agent-control', 'wave-reviews.example.yaml');

const SHA_A = 'a'.repeat(40);
const SHA_B = 'b'.repeat(40);
const SHA_C = 'c'.repeat(40);

function validWaveYaml(overrides = {}) {
  const fields = {
    wave_branch: 'wave/v1-wave-m133',
    reviewed_head: SHA_A,
    control_room_issue: 273,
    packets: ['P288'],
    return_comments: [7257384702],
    reviews: [
      {
        reviewer_id: 'rev-sec-001',
        role: 'security',
        verdict: 'CONFIRMED',
        reviewed_sha: SHA_A,
      },
      {
        reviewer_id: 'rev-cor-002',
        role: 'correctness',
        verdict: 'CONFIRMED',
        reviewed_sha: SHA_A,
      },
    ],
    ...overrides,
  };
  const lines = [
    `wave_branch: ${fields.wave_branch}`,
    `reviewed_head: ${fields.reviewed_head}`,
    `control_room_issue: ${fields.control_room_issue}`,
    'packets:',
    ...fields.packets.map((p) => `  - ${p}`),
    'return_comments:',
    ...fields.return_comments.map((c) => `  - ${c}`),
    'reviews:',
  ];
  for (const r of fields.reviews) {
    lines.push(`  - reviewer_id: ${r.reviewer_id}`);
    if (r.role !== undefined) lines.push(`    role: ${r.role}`);
    if (r.verdict !== undefined) lines.push(`    verdict: ${r.verdict}`);
    if (r.reviewed_sha !== undefined) lines.push(`    reviewed_sha: ${r.reviewed_sha}`);
  }
  return `${lines.join('\n')}\n`;
}

describe('P288 (FG-AGENT-CONTROL-WAVE): workflow contract & fail-closed enforcement', () => {
  it('P288-1: agent-control-gate.yml enforces wave/* dual reviews and merge_group via verify-agent-control-wave.mjs', () => {
    const wf = fs.readFileSync(GATE_WORKFLOW, 'utf8').replace(/\r\n/g, '\n');
    assert.ok(fs.existsSync(VERIFIER_PATH), 'scripts/ci/verify-agent-control-wave.mjs must exist');
    assert.ok(fs.existsSync(EXAMPLE_PATH), '.agent-control/wave-reviews.example.yaml must exist');
    assert.match(wf, /node scripts\/ci\/verify-agent-control-wave\.mjs/);
    assert.match(wf, /GITHUB_EVENT_NAME:\s*\$\{\{\s*github\.event_name\s*\}\}/);
    assert.match(wf, /MERGE_GROUP_HEAD_REF:\s*\$\{\{\s*github\.event\.merge_group\.head_ref\s*\}\}/);
    assert.match(wf, /MERGE_GROUP_HEAD_SHA:\s*\$\{\{\s*github\.event\.merge_group\.head_sha\s*\}\}/);
    assert.match(wf, /MERGE_GROUP_BASE_SHA:\s*\$\{\{\s*github\.event\.merge_group\.base_sha\s*\}\}/);
    assert.match(wf, /wave\/\*/);
  });

  it('P288-2: agent-control-gate.yml preserves impl/*|pkt/* admission step, read-only permissions, and no setup-node', () => {
    const wf = fs.readFileSync(GATE_WORKFLOW, 'utf8').replace(/\r\n/g, '\n');
    assert.match(wf, /impl\/\*\|pkt\/\*/);
    assert.match(wf, /- name: Require ChatGPT admission before non-draft merge readiness/);
    assert.match(wf, /node scripts\/agent-control\/auto-merge-admitted\.mjs --grant-only/);
    const permissions = wf.slice(wf.indexOf('permissions:'), wf.indexOf('jobs:'));
    assert.match(permissions, /\n\s+issues: read\n/);
    assert.match(permissions, /\n\s+pull-requests: read\n/);
    assert.doesNotMatch(permissions, /write/);
    assert.doesNotMatch(wf, /actions\/setup-node/);
  });

  it('P288-3: ci-cd.yml registers scripts/ci/agent-control-wave.spec.mjs in the gating script-specs step', () => {
    const ci = fs.readFileSync(CI_WORKFLOW, 'utf8');
    assert.match(ci, /scripts\/ci\/agent-control-wave\.spec\.mjs/);
  });

  it('P288-4: parseMergeGroupPrNumber extracts PR numbers and fails closed on missing/unparseable refs', async () => {
    assert.ok(fs.existsSync(VERIFIER_PATH), 'verifier script must exist');
    const mod = await import('./verify-agent-control-wave.mjs');
    assert.equal(mod.parseMergeGroupPrNumber('refs/heads/gh-readonly-queue/main/pr-351-a1b2c3d4'), 351);
    assert.equal(mod.parseMergeGroupPrNumber('gh-readonly-queue/main/pr-42-deadbeef'), 42);
    assert.equal(mod.parseMergeGroupPrNumber(''), null);
    assert.equal(mod.parseMergeGroupPrNumber('refs/heads/main'), null);
    assert.equal(mod.parseMergeGroupPrNumber('refs/heads/gh-readonly-queue/main/notapr'), null);
    assert.equal(mod.parseMergeGroupPrNumber('refs/heads/gh-readonly-queue/main/pr-0-abc'), null);
  });

  it('P288-5: validateWaveReviewRecord enforces dual distinct CONFIRMED reviewers, SHA binding, and control-only tail', async () => {
    assert.ok(fs.existsSync(VERIFIER_PATH), 'verifier script must exist');
    const mod = await import('./verify-agent-control-wave.mjs');

    const okGit = {
      isAncestor: () => true,
      nonMergeTailFiles: () => ['.agent-control/wave-reviews.yaml'],
    };

    const good = mod.validateWaveReviewRecord({
      yamlText: validWaveYaml(),
      expectedBranch: 'wave/v1-wave-m133',
      headSha: SHA_B,
      git: okGit,
    });
    assert.equal(good.ok, true, `expected valid record to pass, got: ${JSON.stringify(good)}`);

    // Missing / empty YAML
    assert.equal(
      mod.validateWaveReviewRecord({ yamlText: '', expectedBranch: 'wave/v1-wave-m133', headSha: SHA_B, git: okGit }).ok,
      false,
    );

    // Branch mismatch
    assert.equal(
      mod.validateWaveReviewRecord({
        yamlText: validWaveYaml({ wave_branch: 'wave/v1-wave-other' }),
        expectedBranch: 'wave/v1-wave-m133',
        headSha: SHA_B,
        git: okGit,
      }).ok,
      false,
    );

    // Only 1 review
    assert.equal(
      mod.validateWaveReviewRecord({
        yamlText: validWaveYaml({
          reviews: [{ reviewer_id: 'rev-1', role: 'security', verdict: 'CONFIRMED', reviewed_sha: SHA_A }],
        }),
        expectedBranch: 'wave/v1-wave-m133',
        headSha: SHA_B,
        git: okGit,
      }).ok,
      false,
    );

    // Duplicate reviewer_id (same reviewer counted twice)
    assert.equal(
      mod.validateWaveReviewRecord({
        yamlText: validWaveYaml({
          reviews: [
            { reviewer_id: 'same-rev', role: 'security', verdict: 'CONFIRMED', reviewed_sha: SHA_A },
            { reviewer_id: 'same-rev', role: 'correctness', verdict: 'CONFIRMED', reviewed_sha: SHA_A },
          ],
        }),
        expectedBranch: 'wave/v1-wave-m133',
        headSha: SHA_B,
        git: okGit,
      }).ok,
      false,
    );

    // Non-CONFIRMED verdict
    assert.equal(
      mod.validateWaveReviewRecord({
        yamlText: validWaveYaml({
          reviews: [
            { reviewer_id: 'rev-1', role: 'security', verdict: 'CONFIRMED', reviewed_sha: SHA_A },
            { reviewer_id: 'rev-2', role: 'correctness', verdict: 'REPAIR', reviewed_sha: SHA_A },
          ],
        }),
        expectedBranch: 'wave/v1-wave-m133',
        headSha: SHA_B,
        git: okGit,
      }).ok,
      false,
    );

    // Stale reviewed_sha mismatch
    assert.equal(
      mod.validateWaveReviewRecord({
        yamlText: validWaveYaml({
          reviews: [
            { reviewer_id: 'rev-1', role: 'security', verdict: 'CONFIRMED', reviewed_sha: SHA_A },
            { reviewer_id: 'rev-2', role: 'correctness', verdict: 'CONFIRMED', reviewed_sha: SHA_C },
          ],
        }),
        expectedBranch: 'wave/v1-wave-m133',
        headSha: SHA_B,
        git: okGit,
      }).ok,
      false,
    );

    // Short SHA rejected
    assert.equal(
      mod.validateWaveReviewRecord({
        yamlText: validWaveYaml({ reviewed_head: 'abcdef123' }),
        expectedBranch: 'wave/v1-wave-m133',
        headSha: SHA_B,
        git: okGit,
      }).ok,
      false,
    );

    // reviewed_head not an ancestor of HEAD
    assert.equal(
      mod.validateWaveReviewRecord({
        yamlText: validWaveYaml(),
        expectedBranch: 'wave/v1-wave-m133',
        headSha: SHA_B,
        git: { ...okGit, isAncestor: () => false },
      }).ok,
      false,
    );

    // Code file edited in non-merge commit after reviewed_head
    assert.equal(
      mod.validateWaveReviewRecord({
        yamlText: validWaveYaml(),
        expectedBranch: 'wave/v1-wave-m133',
        headSha: SHA_B,
        git: { ...okGit, nonMergeTailFiles: () => ['.agent-control/wave-reviews.yaml', 'apps/server/src/main.ts'] },
      }).ok,
      false,
    );
  });

  it('P288-6: evaluateGateEvent fails closed on unresolvable merge_group, unknown events, and wave/* without record', async () => {
    assert.ok(fs.existsSync(VERIFIER_PATH), 'verifier script must exist');
    const mod = await import('./verify-agent-control-wave.mjs');

    // merge_group with unparseable head_ref MUST fail closed
    const badMgRef = await mod.evaluateGateEvent({
      eventName: 'merge_group',
      mergeGroupHeadRef: 'refs/heads/unknown',
      mergeGroupHeadSha: SHA_B,
      repo: 'KEYFLOWOS/KEYFLOWOS',
      token: 'tok',
      readFile: () => null,
      fetchPr: async () => {
        throw new Error('should not be called');
      },
      git: { isAncestor: () => true, nonMergeTailFiles: () => [] },
    });
    assert.equal(badMgRef.ok, false);
    assert.match(badMgRef.reason, /MERGE_GROUP_CANNOT_RESOLVE_PR/);

    // merge_group where GitHub API fails MUST fail closed
    const badApi = await mod.evaluateGateEvent({
      eventName: 'merge_group',
      mergeGroupHeadRef: 'refs/heads/gh-readonly-queue/main/pr-351-a1b2c3d4',
      mergeGroupHeadSha: SHA_B,
      repo: 'KEYFLOWOS/KEYFLOWOS',
      token: 'tok',
      readFile: () => null,
      fetchPr: async () => {
        throw new Error('HTTP 500');
      },
      git: { isAncestor: () => true, nonMergeTailFiles: () => [] },
    });
    assert.equal(badApi.ok, false);
    assert.match(badApi.reason, /MERGE_GROUP_CANNOT_FETCH_PR/);

    // merge_group resolving to a wave/* PR without .agent-control/wave-reviews.yaml MUST fail closed
    const mgWaveMissing = await mod.evaluateGateEvent({
      eventName: 'merge_group',
      mergeGroupHeadRef: 'refs/heads/gh-readonly-queue/main/pr-351-a1b2c3d4',
      mergeGroupHeadSha: SHA_B,
      repo: 'KEYFLOWOS/KEYFLOWOS',
      token: 'tok',
      readFile: () => null,
      fetchPr: async () => ({
        number: 351,
        draft: false,
        head: { ref: 'wave/v1-wave-m133', sha: SHA_B },
        base: { ref: 'main', sha: SHA_C },
      }),
      git: { isAncestor: () => true, nonMergeTailFiles: () => [] },
    });
    assert.equal(mgWaveMissing.ok, false);
    assert.match(mgWaveMissing.reason, /wave-reviews\.yaml/i);

    // merge_group resolving to a valid wave/* PR passes
    const mgWaveOk = await mod.evaluateGateEvent({
      eventName: 'merge_group',
      mergeGroupHeadRef: 'refs/heads/gh-readonly-queue/main/pr-351-a1b2c3d4',
      mergeGroupHeadSha: SHA_B,
      repo: 'KEYFLOWOS/KEYFLOWOS',
      token: 'tok',
      readFile: (p) => (p.endsWith('wave-reviews.yaml') ? validWaveYaml() : null),
      fetchPr: async () => ({
        number: 351,
        draft: false,
        head: { ref: 'wave/v1-wave-m133', sha: SHA_B },
        base: { ref: 'main', sha: SHA_C },
      }),
      git: { isAncestor: () => true, nonMergeTailFiles: () => ['.agent-control/wave-reviews.yaml'] },
    });
    assert.equal(mgWaveOk.ok, true, `expected valid merge_group wave to pass, got: ${JSON.stringify(mgWaveOk)}`);

    // pull_request with empty head_ref MUST fail closed
    const emptyPrRef = await mod.evaluateGateEvent({
      eventName: 'pull_request',
      headRef: '',
      headSha: SHA_B,
      readFile: () => null,
      git: { isAncestor: () => true, nonMergeTailFiles: () => [] },
    });
    assert.equal(emptyPrRef.ok, false);

    // Unknown event MUST fail closed
    const unknownEv = await mod.evaluateGateEvent({
      eventName: 'workflow_dispatch',
      headRef: 'main',
      headSha: SHA_B,
      readFile: () => null,
      git: { isAncestor: () => true, nonMergeTailFiles: () => [] },
    });
    assert.equal(unknownEv.ok, false);
    assert.match(unknownEv.reason, /UNSUPPORTED_EVENT/);
  });
});
