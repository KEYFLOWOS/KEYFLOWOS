/**
 * P299 (FG-STATUS-MJS, D-331) immutable RED pins:
 *   1. A compacted RED-only commit (`test(...): RED for pkt/V1-<ID> (compacted)`)
 *      must NEVER mark a non-tests-only packet (or a packet with empty `files`)
 *      as `done`; only genuinely tests-only packets (all declared `files` are
 *      test/spec paths, or `tests_only: true`) may close on a compacted RED commit.
 *   2. Loose `fix:`/`feat:` commit subjects naming a packet must be backed by
 *      tree evidence (changed files touching non-test product code for code
 *      packets, and overlapping the packet's declared `files` when declared);
 *      a passing mention in another packet's commit or a test/doc-only commit
 *      must not mark a code packet `done`.
 *   3. Reverted commits (`Revert "..."` / `This reverts commit <sha>.`) must
 *      not leave a packet marked `done` (unless subsequently re-reverted or
 *      re-landed by a newer un-reverted FIX commit), proven both in pure unit
 *      logic and via `commitsSince` on a real git repository.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { deriveStatus, buildStatus } from '../lib.mjs';
import { commitsSince } from '../git.mjs';

const pk = (id, extra = {}) => ({
  id,
  title: `title ${id}`,
  kind: 'new',
  step: 3,
  lane: 'server',
  size: 'S',
  priority: 'P2',
  depends_on: [],
  files: ['apps/server/src/modules/example/example.service.ts', 'apps/server/src/modules/example/example.spec.ts'],
  decisions: [],
  scope: 'scope',
  definition_of_done: 'dod',
  journeys: [],
  bugs: [],
  ...extra,
});

test('P299-1: compacted RED-only commit never marks a non-tests-only packet done, but closes genuinely tests-only packets', () => {
  const base = { wave2bOnMain: false, branches: [] };
  const redCommit = {
    sha: '1'.repeat(40),
    subject: 'test(server): RED for pkt/V1-CODE-PKT (compacted)',
    files: ['apps/server/src/modules/example/example.spec.ts'],
  };

  // Code packet with product files in packet.files must NOT be done from RED alone
  const codeStatus = deriveStatus(pk('CODE-PKT'), { ...base, commits: [redCommit] });
  assert.notEqual(codeStatus.status, 'done', 'code packet must not be marked done on RED-only commit');
  assert.equal(codeStatus.status, 'in-progress');
  assert.equal(codeStatus.derived_from, 'red-without-fix');

  // Packet with empty files list fails closed (not assumed tests-only)
  const emptyFilesStatus = deriveStatus(pk('CODE-PKT', { files: [] }), { ...base, commits: [redCommit] });
  assert.notEqual(emptyFilesStatus.status, 'done', 'packet with empty files must not be assumed tests-only');

  // Genuinely tests-only packet (all declared files are test/spec paths, even with `(new)` note) closes on compacted RED
  const testsOnlyPkt = pk('CENSUS-PKT', {
    files: ['apps/web/src/lib/__tests__/credential-storage-census.spec.ts (new)'],
  });
  const testsOnlyStatus = deriveStatus(testsOnlyPkt, {
    ...base,
    commits: [
      {
        sha: '2'.repeat(40),
        subject: 'test(web): RED for pkt/V1-CENSUS-PKT (compacted)',
        files: ['apps/web/src/lib/__tests__/credential-storage-census.spec.ts'],
      },
    ],
  });
  assert.equal(testsOnlyStatus.status, 'done');
  assert.equal(testsOnlyStatus.derived_from, 'compacted-tests-only');
});

test('P299-2: code-commit-subject requires tree evidence (product files + overlap with declared packet files)', () => {
  const base = { wave2bOnMain: false, branches: [] };
  const packet = pk('REAL-FIX', {
    files: ['apps/server/src/modules/billing/billing.service.ts', 'apps/server/src/modules/billing/billing.spec.ts'],
  });

  // Unrelated packet commit mentioning REAL-FIX in subject touches completely different files -> NOT done
  const unrelatedMention = deriveStatus(packet, {
    ...base,
    commits: [
      {
        sha: '3'.repeat(40),
        subject: 'fix(other): repair unrelated bug (REAL-FIX follow-up)',
        files: ['apps/server/src/modules/crm/contacts.service.ts'],
      },
    ],
  });
  assert.notEqual(unrelatedMention.status, 'done', 'unrelated commit mentioning packet id must not mark it done');

  // Test-only or docs-only fix commit naming a code packet -> NOT done
  const testOnlyFix = deriveStatus(packet, {
    ...base,
    commits: [
      {
        sha: '4'.repeat(40),
        subject: 'fix(billing): REAL-FIX adjust assertion',
        files: ['apps/server/src/modules/billing/billing.spec.ts', 'docs/notes.md'],
      },
    ],
  });
  assert.notEqual(testOnlyFix.status, 'done', 'test/doc-only fix commit must not mark code packet done');

  // Genuine product fix touching declared file -> done
  const realFix = deriveStatus(packet, {
    ...base,
    commits: [
      {
        sha: '5'.repeat(40),
        subject: 'fix(billing): enforce REAL-FIX check',
        files: ['apps/server/src/modules/billing/billing.service.ts', 'apps/server/src/modules/billing/billing.spec.ts'],
      },
    ],
  });
  assert.equal(realFix.status, 'done');
});

test('P299-3: reverted FIX commits are never marked done, and re-reverts or fresh FIX commits restore done', () => {
  const base = { wave2bOnMain: false, branches: [] };
  const packet = pk('REV-PKT', {
    files: ['apps/server/src/modules/example/example.service.ts'],
  });
  const fixSha = 'a'.repeat(40);
  const revertSha = 'b'.repeat(40);
  const reRevertSha = 'c'.repeat(40);
  const fix2Sha = 'd'.repeat(40);

  // Commits are newest-first (git log order)
  const reverted = deriveStatus(packet, {
    ...base,
    commits: [
      {
        sha: revertSha,
        subject: 'Revert "fix(server): pkt/V1-REV-PKT (compacted)"',
        body: `This reverts commit ${fixSha}.\n`,
        files: ['apps/server/src/modules/example/example.service.ts'],
      },
      {
        sha: fixSha,
        subject: 'fix(server): pkt/V1-REV-PKT (compacted)',
        body: '',
        files: ['apps/server/src/modules/example/example.service.ts'],
      },
    ],
  });
  assert.notEqual(reverted.status, 'done', 'reverted compacted commit must not stay done');
  assert.equal(reverted.status, 'todo');
  assert.equal(reverted.derived_from, 'reverted');

  // Re-revert restores done
  const reReverted = deriveStatus(packet, {
    ...base,
    commits: [
      {
        sha: reRevertSha,
        subject: 'Revert "Revert \\"fix(server): pkt/V1-REV-PKT (compacted)\\""',
        body: `This reverts commit ${revertSha}.\n`,
        files: ['apps/server/src/modules/example/example.service.ts'],
      },
      {
        sha: revertSha,
        subject: 'Revert "fix(server): pkt/V1-REV-PKT (compacted)"',
        body: `This reverts commit ${fixSha}.\n`,
        files: ['apps/server/src/modules/example/example.service.ts'],
      },
      {
        sha: fixSha,
        subject: 'fix(server): pkt/V1-REV-PKT (compacted)',
        body: '',
        files: ['apps/server/src/modules/example/example.service.ts'],
      },
    ],
  });
  assert.equal(reReverted.status, 'done');

  // Fresh un-reverted FIX after revert restores done
  const relanded = deriveStatus(packet, {
    ...base,
    commits: [
      {
        sha: fix2Sha,
        subject: 'fix(server): pkt/V1-REV-PKT (compacted)',
        body: '',
        files: ['apps/server/src/modules/example/example.service.ts'],
      },
      {
        sha: revertSha,
        subject: 'Revert "fix(server): pkt/V1-REV-PKT (compacted)"',
        body: `This reverts commit ${fixSha}.\n`,
        files: ['apps/server/src/modules/example/example.service.ts'],
      },
      {
        sha: fixSha,
        subject: 'fix(server): pkt/V1-REV-PKT (compacted)',
        body: '',
        files: ['apps/server/src/modules/example/example.service.ts'],
      },
    ],
  });
  assert.equal(relanded.status, 'done');
  assert.deepEqual(relanded.evidence, [fix2Sha.slice(0, 8)]);
});

test('P299-4: end-to-end commitsSince + buildStatus reads real git trees and reverts', () => {
  const repo = fs.mkdtempSync(path.join(tmpdir(), 'kf-p299-git-'));
  const git = (...args) =>
    execFileSync('git', args, {
      cwd: repo,
      encoding: 'utf8',
      env: {
        ...process.env,
        GIT_AUTHOR_NAME: 'Test',
        GIT_AUTHOR_EMAIL: 'test@example.com',
        GIT_COMMITTER_NAME: 'Test',
        GIT_COMMITTER_EMAIL: 'test@example.com',
      },
    }).trim();

  try {
    git('init', '-q');
    fs.mkdirSync(path.join(repo, 'apps/server/src'), { recursive: true });
    fs.writeFileSync(path.join(repo, 'apps/server/src/app.ts'), 'export const v = 0;\n');
    git('add', '.');
    git('commit', '-q', '-m', 'chore: init');
    const baseSha = git('rev-parse', 'HEAD');

    // Commit FIX for GIT-PKT touching product file
    fs.writeFileSync(path.join(repo, 'apps/server/src/app.ts'), 'export const v = 1;\n');
    git('add', '.');
    git('commit', '-q', '-m', 'fix(server): pkt/V1-GIT-PKT (compacted)');
    const fixSha = git('rev-parse', 'HEAD');

    const plan = {
      packets: [pk('GIT-PKT', { files: ['apps/server/src/app.ts'] })],
      validation: { critical_path: [] },
    };

    const commitsAfterFix = commitsSince(repo, baseSha, 'HEAD');
    assert.ok(Array.isArray(commitsAfterFix[0].files), 'commitsSince must populate commit.files from git tree');
    assert.ok(commitsAfterFix[0].files.includes('apps/server/src/app.ts'));
    const stDone = buildStatus({
      plan,
      prior: null,
      commits: commitsAfterFix,
      branches: null,
      mainSha: fixSha,
      mainDate: '2026-11-29T00:00:00Z',
      baseSha,
    });
    assert.equal(stDone.packets[0].status, 'done');

    // Now git revert the FIX commit -> status MUST drop out of done!
    git('revert', '--no-edit', fixSha);
    const revertSha = git('rev-parse', 'HEAD');
    const commitsAfterRevert = commitsSince(repo, baseSha, 'HEAD');
    const stReverted = buildStatus({
      plan,
      prior: null,
      commits: commitsAfterRevert,
      branches: null,
      mainSha: revertSha,
      mainDate: '2026-11-29T00:01:00Z',
      baseSha,
    });
    assert.notEqual(stReverted.packets[0].status, 'done', 'reverted commit must not report done via commitsSince + buildStatus');
    assert.equal(stReverted.packets[0].derived_from, 'reverted');
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
  }
});
