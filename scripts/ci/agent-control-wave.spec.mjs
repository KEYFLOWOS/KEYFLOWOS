/**
 * P288 (FG-AGENT-CONTROL-WAVE, HIGH, D-331, Owner Ruling Option A #273 7257301298):
 *
 * Ensures `.github/workflows/agent-control-gate.yml` enforces dual independent
 * review records on `wave/*` PRs (`.agent-control/wave-reviews.yaml`) AND fails
 * closed on `merge_group` across every PR in a merge-queue batch — while
 * preserving existing `impl/*`/`pkt/*` F9 #80 grant admission checks, read-only
 * permissions, and runner-image Node pin contract (`runtime-pin.spec.mjs`).
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseYaml } from '../agent-control/lib/yaml.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..', '..');
const GATE_WORKFLOW = path.join(ROOT, '.github', 'workflows', 'agent-control-gate.yml');
const CI_WORKFLOW = path.join(ROOT, '.github', 'workflows', 'ci-cd.yml');
const VERIFIER_PATH = path.join(ROOT, 'scripts', 'ci', 'verify-agent-control-wave.mjs');
const EXAMPLE_PATH = path.join(ROOT, '.agent-control', 'wave-reviews.example.yaml');

const SHA_A = 'a'.repeat(40);
const SHA_B = 'b'.repeat(40);
const SHA_C = 'c'.repeat(40);
const SHA_D = 'd'.repeat(40);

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
    `wave_branch: ${JSON.stringify(fields.wave_branch)}`,
    `reviewed_head: ${JSON.stringify(fields.reviewed_head)}`,
    `control_room_issue: ${typeof fields.control_room_issue === 'string' ? JSON.stringify(fields.control_room_issue) : fields.control_room_issue}`,
    'packets:',
    ...fields.packets.map((p) => `  - ${JSON.stringify(p)}`),
    'return_comments:',
    ...fields.return_comments.map((c) => `  - ${typeof c === 'string' ? JSON.stringify(c) : c}`),
    'reviews:',
  ];
  for (const r of fields.reviews) {
    lines.push(`  - reviewer_id: ${JSON.stringify(r.reviewer_id)}`);
    if (r.role !== undefined) lines.push(`    role: ${JSON.stringify(r.role)}`);
    if (r.verdict !== undefined) lines.push(`    verdict: ${JSON.stringify(r.verdict)}`);
    if (r.reviewed_sha !== undefined) lines.push(`    reviewed_sha: ${JSON.stringify(r.reviewed_sha)}`);
  }
  return `${lines.join('\n')}\n`;
}

function makeTempRepo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'p288-wave-'));
  const g = (...args) =>
    execFileSync('git', args, {
      cwd: dir,
      encoding: 'utf8',
      env: {
        ...process.env,
        GIT_AUTHOR_NAME: 'Test',
        GIT_AUTHOR_EMAIL: 'test@example.com',
        GIT_COMMITTER_NAME: 'Test',
        GIT_COMMITTER_EMAIL: 'test@example.com',
      },
    }).trim();
  g('init', '-b', 'main');
  const write = (rel, content) => {
    const abs = path.join(dir, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content, 'utf8');
  };
  const commit = (msg) => {
    g('add', '-A');
    g('commit', '-m', msg);
    return g('rev-parse', 'HEAD');
  };
  write('README.md', 'initial\n');
  const baseSha = commit('base');
  return {
    dir,
    g,
    write,
    commit,
    baseSha,
    cleanup: () => fs.rmSync(dir, { recursive: true, force: true }),
  };
}

describe('P288 (FG-AGENT-CONTROL-WAVE): workflow contract & fail-closed enforcement', () => {
  it('P288-1: agent-control-gate.yml enforces wave/* dual reviews and merge_group unconditionally (no neutering if: or continue-on-error)', () => {
    const wfText = fs.readFileSync(GATE_WORKFLOW, 'utf8').replace(/\r\n/g, '\n');
    assert.ok(fs.existsSync(VERIFIER_PATH), 'scripts/ci/verify-agent-control-wave.mjs must exist');
    assert.ok(fs.existsSync(EXAMPLE_PATH), '.agent-control/wave-reviews.example.yaml must exist');

    // Example YAML parses cleanly with string SHAs (not integer 0).
    const example = parseYaml(fs.readFileSync(EXAMPLE_PATH, 'utf8'));
    assert.equal(typeof example.reviewed_head, 'string');
    assert.equal(example.reviewed_head.length, 40);

    const parsed = parseYaml(wfText);
    const steps = parsed?.jobs?.['agent-control']?.steps;
    assert.ok(Array.isArray(steps), 'agent-control job steps must exist');
    const waveStep = steps.find((s) => typeof s?.run === 'string' && s.run.includes('verify-agent-control-wave.mjs'));
    assert.ok(waveStep, 'workflow must have a step running scripts/ci/verify-agent-control-wave.mjs');
    assert.equal(waveStep.if, undefined, 'wave/merge_group gate step must not have a conditional if: that could skip merge_group');
    assert.equal(waveStep['continue-on-error'], undefined, 'wave/merge_group gate step must never continue-on-error');
    assert.equal(waveStep.env?.GITHUB_EVENT_NAME, '${{ github.event_name }}');
    assert.equal(waveStep.env?.HEAD_REF, '${{ github.head_ref }}');
    assert.equal(waveStep.env?.PR_HEAD_SHA, '${{ github.event.pull_request.head.sha }}');
    assert.equal(waveStep.env?.PR_BASE_SHA, '${{ github.event.pull_request.base.sha }}');
    assert.equal(waveStep.env?.MERGE_GROUP_HEAD_REF, '${{ github.event.merge_group.head_ref }}');
    assert.equal(waveStep.env?.MERGE_GROUP_HEAD_SHA, '${{ github.event.merge_group.head_sha }}');
    assert.equal(waveStep.env?.MERGE_GROUP_BASE_SHA, '${{ github.event.merge_group.base_sha }}');
    assert.equal(waveStep.env?.GITHUB_REPOSITORY, '${{ github.repository }}');
    assert.equal(waveStep.env?.GITHUB_TOKEN, '${{ github.token }}');
    assert.match(wfText, /wave\/\*/);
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

  it('P288-4: parseMergeGroupPrNumber supports slashed base branches and fails closed on invalid refs', async () => {
    const mod = await import('./verify-agent-control-wave.mjs');
    assert.equal(mod.parseMergeGroupPrNumber('refs/heads/gh-readonly-queue/main/pr-351-a1b2c3d4'), 351);
    assert.equal(mod.parseMergeGroupPrNumber('gh-readonly-queue/main/pr-42-deadbeef'), 42);
    assert.equal(mod.parseMergeGroupPrNumber('refs/heads/gh-readonly-queue/release/v1/pr-99-abcdef01'), 99);
    assert.equal(mod.parseMergeGroupPrNumber(''), null);
    assert.equal(mod.parseMergeGroupPrNumber(' refs/heads/gh-readonly-queue/main/pr-351-a1b2c3d4'), null);
    assert.equal(mod.parseMergeGroupPrNumber('refs/heads/main'), null);
    assert.equal(mod.parseMergeGroupPrNumber('refs/heads/gh-readonly-queue/main/notapr'), null);
    assert.equal(mod.parseMergeGroupPrNumber('refs/heads/gh-readonly-queue/main/pr-0-abc'), null);
  });

  it('P288-5: validateWaveReviewRecord enforces exact binding, distinct reviewers & roles, strict ints, and fail-closed SHAs', async () => {
    const mod = await import('./verify-agent-control-wave.mjs');
    const okGit = { verifyFirstParentTail: () => ({ ok: true }) };
    // FU-PIPE-WAVE-RECORD-PER-FILE: every assertion below runs once per record
    // location (the per-branch file and the legacy transition file), so each
    // negative case still fails for its own reason, not for a missing recordPath.
    for (const recordPath of ['.agent-control/waves/v1-wave-m133.yaml', '.agent-control/wave-reviews.yaml']) {
      const check = (args) => mod.validateWaveReviewRecord({ recordPath, ...args });

      const good = check({
        yamlText: validWaveYaml(),
        expectedBranch: 'wave/v1-wave-m133',
        headSha: SHA_B,
        baseSha: SHA_C,
        git: okGit,
      });
      assert.equal(good.ok, true, `expected valid record to pass, got: ${JSON.stringify(good)}`);

      // Missing/zero headSha or baseSha fails closed (R1-SEC-04)
      for (const [h, b] of [
        ['', SHA_C],
        [SHA_B, ''],
        ['0'.repeat(40), SHA_C],
        [SHA_B, '0'.repeat(40)],
      ]) {
        assert.equal(
          check({ yamlText: validWaveYaml(), expectedBranch: 'wave/v1-wave-m133', headSha: h, baseSha: b, git: okGit }).ok,
          false,
        );
      }

      // Empty suffix "wave/" rejected (R1-SEC-05)
      assert.equal(
        check({
          yamlText: validWaveYaml({ wave_branch: 'wave/' }),
          expectedBranch: 'wave/',
          headSha: SHA_B,
          baseSha: SHA_C,
          git: okGit,
        }).ok,
        false,
      );

      // Padded whitespace on identity fields rejected (R1-SEC-05)
      assert.equal(
        check({
          yamlText: validWaveYaml({ wave_branch: ' wave/v1-wave-m133 ' }),
          expectedBranch: 'wave/v1-wave-m133',
          headSha: SHA_B,
          baseSha: SHA_C,
          git: okGit,
        }).ok,
        false,
      );

      // Boolean coercion for control_room_issue / return_comments rejected (R1-SEC-05)
      assert.equal(
        check({
          yamlText: validWaveYaml({ control_room_issue: true }),
          expectedBranch: 'wave/v1-wave-m133',
          headSha: SHA_B,
          baseSha: SHA_C,
          git: okGit,
        }).ok,
        false,
      );
      assert.equal(
        check({
          yamlText: validWaveYaml({ return_comments: [true] }),
          expectedBranch: 'wave/v1-wave-m133',
          headSha: SHA_B,
          baseSha: SHA_C,
          git: okGit,
        }).ok,
        false,
      );

      // Duplicate reviewer_id rejected
      assert.equal(
        check({
          yamlText: validWaveYaml({
            reviews: [
              { reviewer_id: 'same-rev', role: 'security', verdict: 'CONFIRMED', reviewed_sha: SHA_A },
              { reviewer_id: 'same-rev', role: 'correctness', verdict: 'CONFIRMED', reviewed_sha: SHA_A },
            ],
          }),
          expectedBranch: 'wave/v1-wave-m133',
          headSha: SHA_B,
          baseSha: SHA_C,
          git: okGit,
        }).ok,
        false,
      );

      // Duplicate role rejected (R1-SEC-05)
      assert.equal(
        check({
          yamlText: validWaveYaml({
            reviews: [
              { reviewer_id: 'rev-1', role: 'security', verdict: 'CONFIRMED', reviewed_sha: SHA_A },
              { reviewer_id: 'rev-2', role: 'Security', verdict: 'CONFIRMED', reviewed_sha: SHA_A },
            ],
          }),
          expectedBranch: 'wave/v1-wave-m133',
          headSha: SHA_B,
          baseSha: SHA_C,
          git: okGit,
        }).ok,
        false,
      );

      // Duplicate packets / return_comments rejected
      assert.equal(
        check({
          yamlText: validWaveYaml({ packets: ['P288', 'P288'] }),
          expectedBranch: 'wave/v1-wave-m133',
          headSha: SHA_B,
          baseSha: SHA_C,
          git: okGit,
        }).ok,
        false,
      );
      assert.equal(
        check({
          yamlText: validWaveYaml({ return_comments: [123, 123] }),
          expectedBranch: 'wave/v1-wave-m133',
          headSha: SHA_B,
          baseSha: SHA_C,
          git: okGit,
        }).ok,
        false,
      );

      // Non-CONFIRMED verdict / stale reviewed_sha / short SHA rejected
      assert.equal(
        check({
          yamlText: validWaveYaml({
            reviews: [
              { reviewer_id: 'rev-1', role: 'security', verdict: 'CONFIRMED', reviewed_sha: SHA_A },
              { reviewer_id: 'rev-2', role: 'correctness', verdict: 'REPAIR', reviewed_sha: SHA_A },
            ],
          }),
          expectedBranch: 'wave/v1-wave-m133',
          headSha: SHA_B,
          baseSha: SHA_C,
          git: okGit,
        }).ok,
        false,
      );
      assert.equal(
        check({
          yamlText: validWaveYaml({
            reviews: [
              { reviewer_id: 'rev-1', role: 'security', verdict: 'CONFIRMED', reviewed_sha: SHA_A },
              { reviewer_id: 'rev-2', role: 'correctness', verdict: 'CONFIRMED', reviewed_sha: SHA_D },
            ],
          }),
          expectedBranch: 'wave/v1-wave-m133',
          headSha: SHA_B,
          baseSha: SHA_C,
          git: okGit,
        }).ok,
        false,
      );
    }
  });

  it('P288-6: real-git tests prove clean main merge passes while side-branch merge, reverse merge, conflict/--ours/--theirs, evil revert, symlink, and base-replay all fail closed', async () => {
    const mod = await import('./verify-agent-control-wave.mjs');
    const repo = makeTempRepo();
    try {
      const git = mod.createGitAdapter(repo.dir);

      // Create wave branch with reviewed code commit.
      repo.g('checkout', '-b', 'wave/v1-wave-test');
      repo.write('src/feature.txt', 'reviewed feature\n');
      const reviewedHead = repo.commit('feat: reviewed work');

      // Add wave-reviews.yaml in control-only commit -> MUST PASS.
      repo.write('.agent-control/wave-reviews.yaml', validWaveYaml({ wave_branch: 'wave/v1-wave-test', reviewed_head: reviewedHead, reviews: [
        { reviewer_id: 'rev-1', role: 'security', verdict: 'CONFIRMED', reviewed_sha: reviewedHead },
        { reviewer_id: 'rev-2', role: 'correctness', verdict: 'CONFIRMED', reviewed_sha: reviewedHead },
      ] }));
      const controlHead = repo.commit('chore: record dual reviews');

      const passControl = await mod.evaluateGateEvent({
        eventName: 'pull_request',
        headRef: 'wave/v1-wave-test',
        headSha: controlHead,
        baseSha: repo.baseSha,
        git,
      });
      assert.equal(passControl.ok, true, `control-only tail must pass: ${JSON.stringify(passControl)}`);

      // Advance main with an unrelated file and cleanly merge main into wave -> MUST PASS.
      repo.g('checkout', 'main');
      repo.write('docs/unrelated.txt', 'from main\n');
      const main2 = repo.commit('main: unrelated change');
      repo.g('checkout', 'wave/v1-wave-test');
      repo.g('merge', '--no-edit', 'main');
      const cleanMergeHead = repo.g('rev-parse', 'HEAD');

      const passCleanMerge = await mod.evaluateGateEvent({
        eventName: 'pull_request',
        headRef: 'wave/v1-wave-test',
        headSha: cleanMergeHead,
        baseSha: main2,
        git,
      });
      assert.equal(passCleanMerge.ok, true, `clean main merge must pass: ${JSON.stringify(passCleanMerge)}`);

      // Attack 1 (R1-SEC-01A): clean merge of unreviewed side branch -> MUST FAIL.
      repo.g('checkout', '-b', 'evil-side', repo.baseSha);
      repo.write('src/backdoor.txt', 'pwned\n');
      repo.commit('evil: unreviewed code');
      repo.g('checkout', '-b', 'wave/v1-side-attack', controlHead);
      repo.g('merge', '--no-edit', 'evil-side');
      const sideAttackHead = repo.g('rev-parse', 'HEAD');
      const sideRes = await mod.evaluateGateEvent({
        eventName: 'pull_request',
        headRef: 'wave/v1-wave-test',
        headSha: sideAttackHead,
        baseSha: main2,
        git,
      });
      assert.equal(sideRes.ok, false);
      assert.match(sideRes.reason, /WAVE_UNREVIEWED_SIDE_MERGE/);

      // Attack 2 (Correctness 1b): reverse merge (P1=main, P2=edited-after-review) -> MUST FAIL.
      repo.g('checkout', '-b', 'wave/v1-edited', controlHead);
      repo.write('src/feature.txt', 'tampered after review\n');
      const editedHead = repo.commit('tamper');
      repo.g('checkout', '-b', 'wave/v1-reverse-attack', main2);
      repo.g('merge', '--no-ff', '--no-edit', editedHead);
      const revAttackHead = repo.g('rev-parse', 'HEAD');
      const revRes = await mod.evaluateGateEvent({
        eventName: 'pull_request',
        headRef: 'wave/v1-wave-test',
        headSha: revAttackHead,
        baseSha: main2,
        git,
      });
      assert.equal(revRes.ok, false);
      assert.match(revRes.reason, /WAVE_REVIEWED_HEAD_NOT_FIRST_PARENT/);

      // Attack 3 (R1-SEC-01B): evil merge silently reverting reviewed file back to main -> MUST FAIL.
      repo.g('checkout', '-b', 'wave/v1-evil-revert', controlHead);
      repo.g('merge', '--no-commit', '--no-ff', main2);
      repo.g('rm', '-f', 'src/feature.txt');
      const evilRevertHead = repo.commit('evil merge dropping reviewed file');
      const evilRes = await mod.evaluateGateEvent({
        eventName: 'pull_request',
        headRef: 'wave/v1-wave-test',
        headSha: evilRevertHead,
        baseSha: main2,
        git,
      });
      assert.equal(evilRes.ok, false);
      assert.match(evilRes.reason, /WAVE_EVIL_MERGE_DETECTED/);

      // Attack 4 (R1-SEC-01B / Correctness 1c): conflict merge resolved with --ours -> MUST FAIL.
      repo.g('checkout', 'main');
      repo.write('src/feature.txt', 'main conflicting content\n');
      const main3 = repo.commit('main: conflict on feature.txt');
      repo.g('checkout', '-b', 'wave/v1-conflict-ours', controlHead);
      try {
        repo.g('merge', '--no-edit', main3);
      } catch {
        // expected conflict
      }
      repo.g('checkout', '--ours', 'src/feature.txt');
      repo.g('add', 'src/feature.txt');
      const conflictOursHead = repo.commit('merge resolving conflict with ours');
      const conflictRes = await mod.evaluateGateEvent({
        eventName: 'pull_request',
        headRef: 'wave/v1-wave-test',
        headSha: conflictOursHead,
        baseSha: main3,
        git,
      });
      assert.equal(conflictRes.ok, false);
      assert.match(conflictRes.reason, /WAVE_CONFLICT_MERGE_REQUIRES_REREVIEW/);

      // Attack 5 (R1-SEC-03): symlinked .agent-control/wave-reviews.yaml -> MUST FAIL.
      repo.g('checkout', '-b', 'wave/v1-symlink', reviewedHead);
      fs.mkdirSync(path.join(repo.dir, '.agent-control'), { recursive: true });
      fs.symlinkSync('../README.md', path.join(repo.dir, '.agent-control', 'wave-reviews.yaml'));
      const symHead = repo.commit('symlink wave-reviews');
      const symRes = await mod.evaluateGateEvent({
        eventName: 'pull_request',
        headRef: 'wave/v1-symlink',
        headSha: symHead,
        baseSha: repo.baseSha,
        git,
      });
      assert.equal(symRes.ok, false);
      assert.match(symRes.reason, /BLOB_UNSAFE_MODE/);

      // Attack 6: reviewed_head already on base (replaying old main commit) -> MUST FAIL.
      repo.g('checkout', '-b', 'wave/v1-replay', main2);
      repo.write('.agent-control/wave-reviews.yaml', validWaveYaml({ wave_branch: 'wave/v1-replay', reviewed_head: main2, reviews: [
        { reviewer_id: 'rev-1', role: 'security', verdict: 'CONFIRMED', reviewed_sha: main2 },
        { reviewer_id: 'rev-2', role: 'correctness', verdict: 'CONFIRMED', reviewed_sha: main2 },
      ] }));
      const replayHead = repo.commit('replay base commit');
      const replayRes = await mod.evaluateGateEvent({
        eventName: 'pull_request',
        headRef: 'wave/v1-replay',
        headSha: replayHead,
        baseSha: main2,
        git,
      });
      assert.equal(replayRes.ok, false);
      assert.match(replayRes.reason, /WAVE_REVIEWED_HEAD_ON_BASE/);
    } finally {
      repo.cleanup();
    }
  });

  it('P288-7: real-git merge_group tests judge every PR in a stacked batch, enforce F9 #80 grant on impl/*, and fail closed on unresolvable/draft/ungranted PRs', async () => {
    const mod = await import('./verify-agent-control-wave.mjs');
    const repo = makeTempRepo();
    try {
      const git = mod.createGitAdapter(repo.dir);

      // PR #1: valid wave/* PR.
      repo.g('checkout', '-b', 'wave/v1-pr1', repo.baseSha);
      repo.write('src/pr1.txt', 'pr1\n');
      const pr1Reviewed = repo.commit('pr1 code');
      repo.write('.agent-control/wave-reviews.yaml', validWaveYaml({ wave_branch: 'wave/v1-pr1', reviewed_head: pr1Reviewed, reviews: [
        { reviewer_id: 'rev-1', role: 'security', verdict: 'CONFIRMED', reviewed_sha: pr1Reviewed },
        { reviewer_id: 'rev-2', role: 'correctness', verdict: 'CONFIRMED', reviewed_sha: pr1Reviewed },
      ] }));
      const pr1Head = repo.commit('pr1 reviews');

      // PR #2: harmless chore/* PR queued behind PR #1.
      repo.g('checkout', '-b', 'chore/pr2', repo.baseSha);
      repo.write('docs/pr2.txt', 'pr2\n');
      const pr2Head = repo.commit('pr2 doc');

      // PR #3: unreviewed wave/* PR (missing wave-reviews.yaml).
      repo.g('checkout', '-b', 'wave/v1-bad-pr3', repo.baseSha);
      repo.write('src/pr3.txt', 'unreviewed\n');
      const pr3BadHead = repo.commit('pr3 bad');

      // Simulate stacked merge_group: base -> M1 (PR #1) -> M2 (PR #2).
      repo.g('checkout', '-b', 'mg-ok', repo.baseSha);
      repo.g('merge', '--no-ff', '--no-edit', pr1Head);
      repo.g('merge', '--no-ff', '--no-edit', pr2Head);
      const mgOkHead = repo.g('rev-parse', 'HEAD');

      const okStacked = await mod.evaluateGateEvent({
        eventName: 'merge_group',
        mergeGroupHeadRef: `refs/heads/gh-readonly-queue/main/pr-2-${mgOkHead.slice(0, 8)}`,
        mergeGroupHeadSha: mgOkHead,
        mergeGroupBaseSha: repo.baseSha,
        repo: 'KEYFLOWOS/KEYFLOWOS',
        token: 'tok',
        git,
        fetchPr: async ({ prNumber }) => {
          assert.equal(prNumber, 2);
          return { number: 2, state: 'open', draft: false, head: { ref: 'chore/pr2', sha: pr2Head }, base: { sha: repo.baseSha } };
        },
        fetchPrsForCommit: async ({ commitSha }) => {
          assert.equal(commitSha, pr1Head);
          return [{ number: 1, state: 'open', draft: false, head: { ref: 'wave/v1-pr1', sha: pr1Head }, base: { sha: repo.baseSha } }];
        },
      });
      assert.equal(okStacked.ok, true, `valid stacked merge_group must pass: ${JSON.stringify(okStacked)}`);
      assert.equal(okStacked.evaluatedPrs.length, 2);

      // Stacked batch smuggling bad wave PR #3 behind harmless chore PR #2 -> MUST FAIL (R1-SEC-03B).
      repo.g('checkout', '-b', 'mg-smuggle', repo.baseSha);
      repo.g('merge', '--no-ff', '--no-edit', pr3BadHead);
      repo.g('merge', '--no-ff', '--no-edit', pr2Head);
      const mgSmuggleHead = repo.g('rev-parse', 'HEAD');

      const smuggleRes = await mod.evaluateGateEvent({
        eventName: 'merge_group',
        mergeGroupHeadRef: `refs/heads/gh-readonly-queue/main/pr-2-${mgSmuggleHead.slice(0, 8)}`,
        mergeGroupHeadSha: mgSmuggleHead,
        mergeGroupBaseSha: repo.baseSha,
        repo: 'KEYFLOWOS/KEYFLOWOS',
        token: 'tok',
        git,
        fetchPr: async () => ({
          number: 2,
          state: 'open',
          draft: false,
          head: { ref: 'chore/pr2', sha: pr2Head },
          base: { sha: repo.baseSha },
        }),
        fetchPrsForCommit: async () => [
          { number: 3, state: 'open', draft: false, head: { ref: 'wave/v1-bad-pr3', sha: pr3BadHead }, base: { sha: repo.baseSha } },
        ],
      });
      assert.equal(smuggleRes.ok, false);
      assert.match(smuggleRes.reason, /BLOB_MISSING/);

      // impl/* PR on merge_group MUST invoke runPacketGrantCheck (F9 #80 grant, R1-SEC-02).
      repo.g('checkout', '-b', 'impl/kf-test-001', repo.baseSha);
      repo.write('src/impl.txt', 'impl work\n');
      const implSourceHead = repo.commit('impl code');
      repo.write(
        '.agent-control/active-packet.yaml',
        `packet_id: KF-TEST-001\nsource_main: "${repo.baseSha}"\nimplementation_branch: impl/kf-test-001\nproduction_touched: false\n`,
      );
      repo.write(
        '.agent-control/claude-return.yaml',
        `packet_id: KF-TEST-001\nsource_main: "${repo.baseSha}"\nsource_head: "${implSourceHead}"\nimplementation_branch: impl/kf-test-001\nproduction_touched: false\nreview_status: READY_TO_MERGE\n`,
      );
      const implHead = repo.commit('impl control artifacts');

      repo.g('checkout', '-b', 'mg-impl', repo.baseSha);
      repo.g('merge', '--no-ff', '--no-edit', implHead);
      const mgImplHead = repo.g('rev-parse', 'HEAD');

      let grantCalled = false;
      const ungrantedImpl = await mod.evaluateGateEvent({
        eventName: 'merge_group',
        mergeGroupHeadRef: `refs/heads/gh-readonly-queue/main/pr-9-${mgImplHead.slice(0, 8)}`,
        mergeGroupHeadSha: mgImplHead,
        mergeGroupBaseSha: repo.baseSha,
        repo: 'KEYFLOWOS/KEYFLOWOS',
        token: 'tok',
        git,
        fetchPr: async () => ({
          number: 9,
          state: 'open',
          draft: false,
          head: { ref: 'impl/kf-test-001', sha: implHead },
          base: { sha: repo.baseSha },
        }),
        runPacketGrantCheck: () => {
          grantCalled = true;
          return { ok: false, reason: 'MERGE_GROUP_PACKET_GRANT_FAILED: missing #80 grant' };
        },
      });
      assert.equal(grantCalled, true, 'merge_group must enforce #80 grant on impl/* PRs');
      assert.equal(ungrantedImpl.ok, false);
      assert.match(ungrantedImpl.reason, /MERGE_GROUP_PACKET_GRANT_FAILED/);

      // Unparseable merge_group ref & unsupported event MUST fail closed.
      const badRef = await mod.evaluateGateEvent({
        eventName: 'merge_group',
        mergeGroupHeadRef: 'refs/heads/unknown',
        mergeGroupHeadSha: mgOkHead,
        mergeGroupBaseSha: repo.baseSha,
        repo: 'KEYFLOWOS/KEYFLOWOS',
        token: 'tok',
        git,
      });
      assert.equal(badRef.ok, false);
      assert.match(badRef.reason, /MERGE_GROUP_CANNOT_RESOLVE_PR/);

      const unknownEv = await mod.evaluateGateEvent({
        eventName: 'workflow_dispatch',
        headRef: 'main',
        headSha: repo.baseSha,
        baseSha: repo.baseSha,
        git,
      });
      assert.equal(unknownEv.ok, false);
      assert.match(unknownEv.reason, /UNSUPPORTED_EVENT/);
    } finally {
      repo.cleanup();
    }
  });
});

/**
 * FU-PIPE-WAVE-RECORD-PER-FILE (RND-J, D-398): each `wave/<name>` branch keeps
 * its review record in its own file `.agent-control/waves/<name>.yaml`, so two
 * queued waves never conflict on a shared record. A wave may touch only its own
 * record, the record must be written on the branch itself, and no non-wave PR
 * may touch `.agent-control/waves/`. The legacy shared file is accepted only as
 * a transition path, and only when the branch itself wrote it.
 */
const LEGACY_REL = '.agent-control/wave-reviews.yaml';
const recordFor = (name) => `.agent-control/waves/${name}.yaml`;

function recordYaml(branch, reviewedHead) {
  return validWaveYaml({
    wave_branch: branch,
    reviewed_head: reviewedHead,
    reviews: [
      { reviewer_id: 'rev-1', role: 'security', verdict: 'CONFIRMED', reviewed_sha: reviewedHead },
      { reviewer_id: 'rev-2', role: 'correctness', verdict: 'CONFIRMED', reviewed_sha: reviewedHead },
    ],
  });
}

/** Cut `wave/<name>` from `from`, add one code file (the reviewed head), return its sha. */
function reviewedWave(repo, name, from, extra = {}) {
  repo.g('checkout', '-q', '-b', `wave/${name}`, from);
  repo.write(`src/${name}.txt`, `${name} reviewed code\n`);
  for (const [rel, content] of Object.entries(extra)) repo.write(rel, content);
  return repo.commit(`${name}: reviewed code`);
}

function prEvent(mod, repo, branch, headSha, baseSha) {
  return mod.evaluateGateEvent({
    eventName: 'pull_request',
    headRef: branch,
    headSha,
    baseSha,
    git: mod.createGitAdapter(repo.dir),
  });
}

describe('FU-PIPE-WAVE-RECORD-PER-FILE: one review record per wave branch', () => {
  it('WRPF-1: wave/<name> maps to .agent-control/waves/<name>.yaml and unsafe names fail closed', async () => {
    const mod = await import('./verify-agent-control-wave.mjs');
    assert.equal(mod.waveRecordPathForBranch('wave/v1-wave-m209'), '.agent-control/waves/v1-wave-m209.yaml');
    assert.equal(mod.waveRecordPathForBranch('wave/v1-docs-p19'), '.agent-control/waves/v1-docs-p19.yaml');
    assert.equal(mod.waveRecordPathForBranch('wave/v1.2_x'), '.agent-control/waves/v1.2_x.yaml');
    for (const bad of [
      'wave/', 'wave/a/b', 'wave/.hidden', 'wave/a..b', 'wave/x.lock', 'wave/-x', 'wave/a b',
      ' wave/x', 'wave/x ', 'pkt/x', 'impl/x', 'main', '', null, undefined, 42,
    ]) {
      assert.equal(mod.waveRecordPathForBranch(bad), null, `must refuse ${JSON.stringify(bad)}`);
    }
    assert.equal(mod.isWaveRecordPath(LEGACY_REL), true);
    assert.equal(mod.isWaveRecordPath('.agent-control/waves/v1-x.yaml'), true);
    assert.equal(mod.isWaveRecordPath('.agent-control/waves/nested/odd.txt'), true);
    assert.equal(mod.isWaveRecordPath('.agent-control/wave-reviews.example.yaml'), false);
    assert.equal(mod.isWaveRecordPath('.agent-control/active-packet.yaml'), false);
    assert.equal(mod.isWaveRecordPath('docs/waves/x.yaml'), false);
  });

  it('WRPF-2: validateWaveReviewRecord requires recordPath to be the branch own record (or the legacy file) and allows only that path after reviewed_head', async () => {
    const mod = await import('./verify-agent-control-wave.mjs');
    let seenPredicate = null;
    const spyGit = {
      verifyFirstParentTail: ({ allowPredicate }) => {
        seenPredicate = allowPredicate;
        return { ok: true };
      },
    };
    const base = { yamlText: validWaveYaml(), expectedBranch: 'wave/v1-wave-m133', headSha: SHA_B, baseSha: SHA_C, git: spyGit };

    const own = mod.validateWaveReviewRecord({ ...base, recordPath: recordFor('v1-wave-m133') });
    assert.equal(own.ok, true, JSON.stringify(own));
    assert.equal(own.recordPath, recordFor('v1-wave-m133'));
    assert.equal(seenPredicate(recordFor('v1-wave-m133')), true);
    assert.equal(seenPredicate(LEGACY_REL), false, 'a per-branch wave may not edit the legacy file after review');
    assert.equal(seenPredicate(recordFor('v1-wave-m134')), false, 'nor another wave record');
    assert.equal(seenPredicate('src/x.ts'), false);

    const legacy = mod.validateWaveReviewRecord({ ...base, recordPath: LEGACY_REL });
    assert.equal(legacy.ok, true, JSON.stringify(legacy));
    assert.equal(seenPredicate(LEGACY_REL), true);
    assert.equal(seenPredicate(recordFor('v1-wave-m133')), false);

    for (const bad of [undefined, '', recordFor('v1-wave-m134'), '.agent-control/waves/v1-wave-m133.yml', 'README.md']) {
      const res = mod.validateWaveReviewRecord({ ...base, recordPath: bad });
      assert.equal(res.ok, false, `recordPath ${JSON.stringify(bad)} must fail`);
      assert.match(res.reason, /WAVE_RECORD_PATH_INVALID/);
    }
  });

  it('WRPF-3: pull_request on real git: own record passes; foreign, missing, planted, misnamed, legacy-touching, symlinked and post-review code edits fail', async () => {
    const mod = await import('./verify-agent-control-wave.mjs');
    const repo = makeTempRepo();
    try {
      // Own record in a record-only commit after reviewed_head -> PASS.
      const aReviewed = reviewedWave(repo, 'v1-a', repo.baseSha);
      repo.write(recordFor('v1-a'), recordYaml('wave/v1-a', aReviewed));
      const aHead = repo.commit('record v1-a');
      const pass = await prEvent(mod, repo, 'wave/v1-a', aHead, repo.baseSha);
      assert.equal(pass.ok, true, JSON.stringify(pass));
      assert.equal(pass.recordPath, recordFor('v1-a'));

      // Re-recording (own record only) after review -> PASS.
      repo.write(recordFor('v1-a'), recordYaml('wave/v1-a', aReviewed).replace('7257384702', '7257384703'));
      const aRerecord = repo.commit('re-record v1-a');
      const passRe = await prEvent(mod, repo, 'wave/v1-a', aRerecord, repo.baseSha);
      assert.equal(passRe.ok, true, JSON.stringify(passRe));

      // Code edit after review -> FAIL (unchanged P288 rule, now with the per-branch path).
      repo.write('src/v1-a.txt', 'tampered\n');
      const aTamper = repo.commit('tamper after review');
      const tamper = await prEvent(mod, repo, 'wave/v1-a', aTamper, repo.baseSha);
      assert.equal(tamper.ok, false);
      assert.match(tamper.reason, /WAVE_POST_REVIEW_CODE_EDITED/);

      // Another wave's record written after reviewed_head -> FAIL.
      repo.g('checkout', '-q', '-b', 'wave/v1-b', aHead);
      repo.g('branch', '-q', '-D', 'wave/v1-a');
      repo.write(recordFor('v1-other'), recordYaml('wave/v1-other', aReviewed));
      const foreignTail = repo.commit('plant other record after review');
      const fTail = await prEvent(mod, repo, 'wave/v1-a', foreignTail, repo.baseSha);
      assert.equal(fTail.ok, false);
      assert.match(fTail.reason, /WAVE_FOREIGN_RECORD_EDITED/);

      // Another wave's record inside the reviewed range -> FAIL.
      const cReviewed = reviewedWave(repo, 'v1-c', repo.baseSha, { [recordFor('v1-future')]: 'planted: true\n' });
      repo.write(recordFor('v1-c'), recordYaml('wave/v1-c', cReviewed));
      const cHead = repo.commit('record v1-c');
      const fRange = await prEvent(mod, repo, 'wave/v1-c', cHead, repo.baseSha);
      assert.equal(fRange.ok, false);
      assert.match(fRange.reason, /WAVE_FOREIGN_RECORD_EDITED/);

      // Per-branch wave that also rewrites the legacy shared file -> FAIL (the conflict class).
      const dReviewed = reviewedWave(repo, 'v1-d', repo.baseSha);
      repo.write(recordFor('v1-d'), recordYaml('wave/v1-d', dReviewed));
      repo.write(LEGACY_REL, recordYaml('wave/v1-d', dReviewed));
      const dHead = repo.commit('record v1-d in both places');
      const dRes = await prEvent(mod, repo, 'wave/v1-d', dHead, repo.baseSha);
      assert.equal(dRes.ok, false);
      assert.match(dRes.reason, /WAVE_FOREIGN_RECORD_EDITED/);

      // Missing record -> FAIL.
      const eReviewed = reviewedWave(repo, 'v1-e', repo.baseSha);
      const missing = await prEvent(mod, repo, 'wave/v1-e', eReviewed, repo.baseSha);
      assert.equal(missing.ok, false);
      assert.match(missing.reason, /WAVE_RECORD_MISSING/);
      assert.match(missing.reason, /BLOB_MISSING/);

      // Record in the branch's own file but naming another branch -> FAIL.
      const gReviewed = reviewedWave(repo, 'v1-g', repo.baseSha);
      repo.write(recordFor('v1-g'), recordYaml('wave/v1-a', gReviewed));
      const gHead = repo.commit('misnamed record');
      const misnamed = await prEvent(mod, repo, 'wave/v1-g', gHead, repo.baseSha);
      assert.equal(misnamed.ok, false);
      assert.match(misnamed.reason, /WAVE_BRANCH_MISMATCH/);

      // Symlinked own record -> FAIL.
      reviewedWave(repo, 'v1-h', repo.baseSha);
      fs.mkdirSync(path.join(repo.dir, '.agent-control', 'waves'), { recursive: true });
      fs.symlinkSync('../../README.md', path.join(repo.dir, recordFor('v1-h')));
      const hHead = repo.commit('symlinked record');
      const sym = await prEvent(mod, repo, 'wave/v1-h', hHead, repo.baseSha);
      assert.equal(sym.ok, false);
      assert.match(sym.reason, /BLOB_UNSAFE_MODE/);

      // Record planted on main for a future branch, inherited through a clean merge of main -> FAIL.
      repo.g('checkout', '-q', '-b', 'side-unreviewed', repo.baseSha);
      repo.write('src/backdoor.txt', 'unreviewed\n');
      const unreviewed = repo.commit('unreviewed code');
      repo.g('checkout', '-q', 'main');
      repo.write(recordFor('v1-future2'), recordYaml('wave/v1-future2', unreviewed));
      const mainPlanted = repo.commit('chore: plant a record for a future wave');
      repo.g('checkout', '-q', '-b', 'wave/v1-future2', unreviewed);
      repo.g('merge', '-q', '--no-edit', 'main');
      const plantedHead = repo.g('rev-parse', 'HEAD');
      const planted = await prEvent(mod, repo, 'wave/v1-future2', plantedHead, mainPlanted);
      assert.equal(planted.ok, false);
      assert.match(planted.reason, /WAVE_RECORD_NOT_AUTHORED_ON_BRANCH/);

      // Unsupported wave branch name -> FAIL before any record is read.
      const nested = await prEvent(mod, repo, 'wave/a/b', aHead, repo.baseSha);
      assert.equal(nested.ok, false);
      assert.match(nested.reason, /WAVE_BRANCH_NAME_UNSUPPORTED/);
    } finally {
      repo.cleanup();
    }
  });

  it('WRPF-4: two per-branch waves merge one after the other without conflict, while two legacy-file waves conflict', async () => {
    const mod = await import('./verify-agent-control-wave.mjs');
    const repo = makeTempRepo();
    try {
      const heads = {};
      for (const name of ['v1-p', 'v1-q']) {
        const reviewed = reviewedWave(repo, name, repo.baseSha);
        repo.write(recordFor(name), recordYaml(`wave/${name}`, reviewed));
        heads[name] = repo.commit(`record ${name}`);
      }
      repo.g('checkout', '-q', 'main');
      repo.g('merge', '-q', '--no-ff', '--no-edit', heads['v1-p']);
      const mainAfterP = repo.g('rev-parse', 'HEAD');

      // q still merges into the new main with no conflict (merge-tree exits 0).
      const tree = repo.g('merge-tree', '--write-tree', mainAfterP, heads['v1-q']);
      assert.match(tree, /^[0-9a-f]{40}$/);
      // ...and passes the gate against the new base, before and after merging main.
      const qBefore = await prEvent(mod, repo, 'wave/v1-q', heads['v1-q'], mainAfterP);
      assert.equal(qBefore.ok, true, JSON.stringify(qBefore));
      repo.g('checkout', '-q', 'wave/v1-q');
      repo.g('merge', '-q', '--no-edit', 'main');
      const qMerged = repo.g('rev-parse', 'HEAD');
      const qAfter = await prEvent(mod, repo, 'wave/v1-q', qMerged, mainAfterP);
      assert.equal(qAfter.ok, true, JSON.stringify(qAfter));

      // Root cause reproduced: the same two waves on the legacy shared file conflict.
      const legacyHeads = {};
      for (const name of ['v1-lp', 'v1-lq']) {
        const reviewed = reviewedWave(repo, name, repo.baseSha);
        repo.write(LEGACY_REL, recordYaml(`wave/${name}`, reviewed));
        legacyHeads[name] = repo.commit(`legacy record ${name}`);
      }
      repo.g('checkout', '-q', 'main');
      repo.g('merge', '-q', '--no-ff', '--no-edit', legacyHeads['v1-lp']);
      const mainAfterLp = repo.g('rev-parse', 'HEAD');
      assert.throws(
        () => repo.g('merge-tree', '--write-tree', '--name-only', mainAfterLp, legacyHeads['v1-lq']),
        (err) => String(err.stdout).includes(LEGACY_REL),
      );
    } finally {
      repo.cleanup();
    }
  });

  it('WRPF-5: merge_group finds each PR record from its head.ref and fails closed on missing, foreign, or non-wave record edits', async () => {
    const mod = await import('./verify-agent-control-wave.mjs');
    const repo = makeTempRepo();
    try {
      const git = mod.createGitAdapter(repo.dir);
      const heads = {};
      for (const name of ['v1-m1', 'v1-m2']) {
        const reviewed = reviewedWave(repo, name, repo.baseSha);
        repo.write(recordFor(name), recordYaml(`wave/${name}`, reviewed));
        heads[name] = repo.commit(`record ${name}`);
      }
      heads['v1-m3'] = reviewedWave(repo, 'v1-m3', repo.baseSha); // no record
      // v1-m4 carries v1-m1's record (copied), not its own.
      reviewedWave(repo, 'v1-m4', repo.baseSha);
      repo.write(recordFor('v1-m1'), recordYaml('wave/v1-m1', heads['v1-m1']));
      heads['v1-m4'] = repo.commit('copy another wave record');
      repo.g('checkout', '-q', '-b', 'chore/rec', repo.baseSha);
      repo.write(recordFor('v1-m9'), 'planted: true\n');
      heads['chore/rec'] = repo.commit('chore touching waves/');

      const pr = (number, ref, sha) => ({ number, state: 'open', draft: false, head: { ref, sha }, base: { sha: repo.baseSha } });
      const prs = {
        [heads['v1-m1']]: pr(1, 'wave/v1-m1', heads['v1-m1']),
        [heads['v1-m2']]: pr(2, 'wave/v1-m2', heads['v1-m2']),
        [heads['v1-m3']]: pr(3, 'wave/v1-m3', heads['v1-m3']),
        [heads['v1-m4']]: pr(4, 'wave/v1-m4', heads['v1-m4']),
        [heads['chore/rec']]: pr(5, 'chore/rec', heads['chore/rec']),
      };
      const batch = async (first, tip) => {
        repo.g('checkout', '-q', '--detach', repo.baseSha);
        repo.g('merge', '-q', '--no-ff', '--no-edit', first);
        repo.g('merge', '-q', '--no-ff', '--no-edit', tip);
        const mgHead = repo.g('rev-parse', 'HEAD');
        return mod.evaluateGateEvent({
          eventName: 'merge_group',
          mergeGroupHeadRef: `refs/heads/gh-readonly-queue/main/pr-${prs[tip].number}-${mgHead.slice(0, 8)}`,
          mergeGroupHeadSha: mgHead,
          mergeGroupBaseSha: repo.baseSha,
          repo: 'KEYFLOWOS/KEYFLOWOS',
          token: 'tok',
          git,
          fetchPr: async ({ prNumber }) => Object.values(prs).find((p) => p.number === prNumber),
          fetchPrsForCommit: async ({ commitSha }) => [prs[commitSha]],
        });
      };

      const ok = await batch(heads['v1-m1'], heads['v1-m2']);
      assert.equal(ok.ok, true, JSON.stringify(ok));
      assert.deepEqual(ok.evaluatedPrs.map((p) => p.recordPath), [recordFor('v1-m1'), recordFor('v1-m2')]);

      const missing = await batch(heads['v1-m1'], heads['v1-m3']);
      assert.equal(missing.ok, false);
      assert.match(missing.reason, /PR #3 .*WAVE_RECORD_MISSING/);

      const foreign = await batch(heads['v1-m2'], heads['v1-m4']);
      assert.equal(foreign.ok, false);
      assert.match(foreign.reason, /PR #4 .*WAVE_FOREIGN_RECORD_EDITED/);

      const nonWave = await batch(heads['v1-m1'], heads['chore/rec']);
      assert.equal(nonWave.ok, false);
      assert.match(nonWave.reason, /PR #5 .*NON_WAVE_RECORD_EDITED/);
    } finally {
      repo.cleanup();
    }
  });

  it('WRPF-6: pull_request non-wave branches (chore/*, pkt/*, impl/*) may not touch .agent-control/waves/', async () => {
    const mod = await import('./verify-agent-control-wave.mjs');
    const repo = makeTempRepo();
    try {
      for (const branch of ['chore/x', 'pkt/V1-X', 'impl/kf-x']) {
        repo.g('checkout', '-q', '-b', branch, repo.baseSha);
        repo.write('docs/x.md', `${branch}\n`);
        const clean = repo.commit(`${branch} clean`);
        const okRes = await prEvent(mod, repo, branch, clean, repo.baseSha);
        assert.equal(okRes.ok, true, `${branch} without record edits must pass: ${JSON.stringify(okRes)}`);
        repo.write(recordFor('v1-any'), 'planted: true\n');
        const dirty = repo.commit(`${branch} touches waves/`);
        const bad = await prEvent(mod, repo, branch, dirty, repo.baseSha);
        assert.equal(bad.ok, false, `${branch} touching waves/ must fail`);
        assert.match(bad.reason, /NON_WAVE_RECORD_EDITED/);
      }
    } finally {
      repo.cleanup();
    }
  });

  it('WRPF-7: transition: a legacy-file wave passes only when the branch itself wrote the legacy record', async () => {
    const mod = await import('./verify-agent-control-wave.mjs');
    const repo = makeTempRepo();
    try {
      const reviewed = reviewedWave(repo, 'v1-legacy', repo.baseSha);
      repo.write(LEGACY_REL, recordYaml('wave/v1-legacy', reviewed));
      const head = repo.commit('legacy record');
      const pass = await prEvent(mod, repo, 'wave/v1-legacy', head, repo.baseSha);
      assert.equal(pass.ok, true, JSON.stringify(pass));
      assert.equal(pass.recordPath, LEGACY_REL);

      // A legacy-mode wave may not touch a per-branch record either.
      repo.write(recordFor('v1-other'), 'planted: true\n');
      const dirty = repo.commit('legacy wave touches waves/');
      const dirtyRes = await prEvent(mod, repo, 'wave/v1-legacy', dirty, repo.baseSha);
      assert.equal(dirtyRes.ok, false);
      assert.match(dirtyRes.reason, /WAVE_FOREIGN_RECORD_EDITED/);

      // Legacy record planted on main by a non-wave PR for a future branch, then inherited -> FAIL.
      repo.g('checkout', '-q', '-b', 'side-unreviewed', repo.baseSha);
      repo.write('src/backdoor.txt', 'unreviewed\n');
      const unreviewed = repo.commit('unreviewed code');
      repo.g('checkout', '-q', 'main');
      repo.write(LEGACY_REL, recordYaml('wave/v1-heir', unreviewed));
      const mainPlanted = repo.commit('chore: plant legacy record');
      repo.g('checkout', '-q', '-b', 'wave/v1-heir', unreviewed);
      repo.g('merge', '-q', '--no-edit', 'main');
      const heirHead = repo.g('rev-parse', 'HEAD');
      const heir = await prEvent(mod, repo, 'wave/v1-heir', heirHead, mainPlanted);
      assert.equal(heir.ok, false);
      assert.match(heir.reason, /WAVE_RECORD_MISSING/);
    } finally {
      repo.cleanup();
    }
  });
});

describe('FU-PIPE-WAVE-RECORD-PER-FILE: docs name the per-branch record', () => {
  it('WRPF-8: the template, the .agent-control README, the runbook and the control plane all point at .agent-control/waves/<name>.yaml', () => {
    const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.match(read('.agent-control/wave-reviews.example.yaml'), /\.agent-control\/waves\/<name>\.yaml/);
    assert.match(read('.agent-control/README.md'), /waves\/<name>\.yaml/);
    assert.match(read('docs/development/agent-memory/WAVE-RUNBOOK.md'), /\.agent-control\/waves\/<name>\.yaml/);
    assert.match(read('docs/development/AGENT_CONTROL_PLANE.md'), /\.agent-control\/waves\/<name>\.yaml/);
    // The template itself must stay outside waves/ (no PR but a wave's own may touch that directory).
    assert.equal(fs.existsSync(path.join(ROOT, '.agent-control', 'waves', 'wave-reviews.example.yaml')), false);
  });
});

describe('FU-STATUS-ALIAS-GUARDS (D-404 / OQ-ALIAS-02): wave record kind: docs validation', () => {
  it('accepts kind: docs, kind: code, and omitted kind, and rejects invalid kind values with WAVE_KIND_INVALID', async () => {
    const mod = await import('./verify-agent-control-wave.mjs');
    const okGit = { verifyFirstParentTail: () => ({ ok: true }) };
    const recordPath = '.agent-control/waves/v1-docs-p99.yaml';
    const check = (yamlText) =>
      mod.validateWaveReviewRecord({
        recordPath,
        yamlText,
        expectedBranch: 'wave/v1-docs-p99',
        headSha: SHA_B,
        baseSha: SHA_C,
        git: okGit,
      });

    const baseYaml = validWaveYaml({ wave_branch: 'wave/v1-docs-p99', packets: ['V1-DOCS-P99'] });
    const omitted = check(baseYaml);
    assert.equal(omitted.ok, true, JSON.stringify(omitted));
    assert.equal(omitted.kind, 'code');

    const docsRes = check(`kind: "docs"\n${baseYaml}`);
    assert.equal(docsRes.ok, true, JSON.stringify(docsRes));
    assert.equal(docsRes.kind, 'docs');

    const codeRes = check(`kind: "code"\n${baseYaml}`);
    assert.equal(codeRes.ok, true, JSON.stringify(codeRes));
    assert.equal(codeRes.kind, 'code');

    for (const badLine of ['kind: "other"', 'kind: 123', 'kind: " docs "', 'kind: ""']) {
      const badRes = check(`${badLine}\n${baseYaml}`);
      assert.equal(badRes.ok, false, `expected failure for ${badLine}`);
      assert.match(badRes.reason, /WAVE_KIND_INVALID/);
    }
  });
});

