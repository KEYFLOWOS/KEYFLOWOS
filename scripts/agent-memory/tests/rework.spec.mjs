import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { buildStatus, renderStatusMd, computePacketRework } from '../lib.mjs';

const mkPlan = (ids) => ({
  packets: ids.map((id) => ({
    id,
    step: 1,
    priority: 'P2',
    size: 'S',
    lane: 'server',
    track: 'launch',
    files: [`apps/server/src/${id.toLowerCase()}.ts`],
    depends_on: [],
    title: `Packet ${id}`,
  })),
});

const mkCommit = (sha, subject, files = ['apps/server/src/a.ts']) => ({
  sha: sha.padEnd(40, '0'),
  subject,
  body: '',
  files,
  date: '2026-12-10T00:00:00Z',
});

test('RR-STATUS-REVIEW-CYCLES: counts repair_commits and post_merge_fixes on newest-first history', () => {
  const plan = mkPlan(['A']);
  // Newest-first (git log order): the two follow-up fixes landed AFTER the compacted commit.
  const commits = [
    mkCommit('3', 'fix(a): A keeps y (Codex P2 on #9)'),
    mkCommit('2', 'fix(a): A review repair - x'),
    mkCommit('1', 'fix(a): pkt/V1-A (compacted)'),
  ];

  const status = buildStatus({
    plan,
    prior: null,
    commits,
    branches: null,
    mainSha: 'f'.repeat(40),
    mainDate: '2026-12-10T00:00:00Z',
    baseSha: null,
  });

  const rowA = status.packets.find((r) => r.id === 'A');
  assert.ok(rowA, 'row A present');
  assert.deepEqual(rowA.rework, { repair_commits: 2, post_merge_fixes: 2 });
  assert.equal(status.summary.rework.repair_commits, 2);
  assert.equal(status.summary.rework.post_merge_fixes, 2);
  assert.deepEqual(status.summary.rework.packets_with_rework, [
    { id: 'A', repair_commits: 2, post_merge_fixes: 2 },
  ]);

  // Rule & lower-bound limit are documented in _generated.how_status_is_derived.
  assert.match(status._generated.how_status_is_derived.rework, /lower bound/i);

  // Markdown renders the "Rework visible on main" table with zero author/session columns.
  const md = renderStatusMd(status);
  assert.match(md, /## Rework visible on main/);
  assert.match(md, /\| A \| 2 \| 2 \|/);
  assert.equal('author' in rowA.rework, false);
  assert.equal('session' in rowA.rework, false);
});

test('RR-STATUS-REVIEW-CYCLES negative controls: docs commits, partial-token ids, and id-internal words are excluded', () => {
  const plan = mkPlan(['A', 'A-10', 'RR-STATUS-REVIEW-CYCLES']);
  const commits = [
    // Non-code type (docs) must NEVER count as repair or post-merge fix.
    mkCommit('6', 'docs: A review notes', ['docs/a.md']),
    // Whole-token match: A-10 must NOT count for A (counts only for A-10).
    mkCommit('5', 'fix: A-10 repair', ['apps/server/src/a-10.ts']),
    // Revert commit must NEVER count.
    mkCommit('4', 'Revert "fix(a): A review repair"', ['apps/server/src/a.ts']),
    // Compacted commit for a packet whose own ID contains "REVIEW" must NOT self-count as repair.
    mkCommit(
      '3',
      'feat(docs): pkt/V1-RR-STATUS-REVIEW-CYCLES (compacted)',
      ['apps/server/src/rr-status-review-cycles.ts'],
    ),
    // Normal code commit for RR-STATUS-REVIEW-CYCLES whose own ID contains "REVIEW" must NOT count as repair.
    mkCommit(
      '2',
      'feat(docs): implement RR-STATUS-REVIEW-CYCLES metrics',
      ['apps/server/src/rr-status-review-cycles.ts'],
    ),
    mkCommit('1', 'fix(a): pkt/V1-A (compacted)', ['apps/server/src/a.ts']),
  ];

  const status = buildStatus({
    plan,
    prior: null,
    commits,
    branches: null,
    mainSha: 'e'.repeat(40),
    mainDate: '2026-12-10T00:00:00Z',
    baseSha: null,
  });

  assert.deepEqual(
    status.packets.find((r) => r.id === 'A').rework,
    { repair_commits: 0, post_merge_fixes: 0 },
  );
  assert.deepEqual(
    status.packets.find((r) => r.id === 'A-10').rework,
    { repair_commits: 1, post_merge_fixes: 0 },
  );
  assert.deepEqual(
    status.packets.find((r) => r.id === 'RR-STATUS-REVIEW-CYCLES').rework,
    { repair_commits: 0, post_merge_fixes: 0 },
  );
});

test('RR-STATUS-REVIEW-CYCLES: status derivation is identical to before (rework is strictly additive)', () => {
  const plan = mkPlan(['A', 'B']);
  const commits = [
    mkCommit('4', 'fix(a): A review repair', ['apps/server/src/a.ts']),
    mkCommit('3', 'fix(a): pkt/V1-A (compacted)', ['apps/server/src/a.ts']),
    mkCommit('2', 'fix(b): B partial patch', ['apps/server/src/b.ts']),
  ];

  const status = buildStatus({
    plan,
    prior: null,
    commits,
    branches: null,
    mainSha: 'd'.repeat(40),
    mainDate: '2026-12-10T00:00:00Z',
    baseSha: null,
  });

  const rowA = status.packets.find((r) => r.id === 'A');
  const rowB = status.packets.find((r) => r.id === 'B');
  assert.equal(rowA.status, 'done');
  assert.equal(rowA.derived_from, 'compacted-commit');
  assert.equal(rowA.uncertain, false);
  assert.deepEqual(rowA.rework, { repair_commits: 1, post_merge_fixes: 1 });

  assert.equal(rowB.status, 'done');
  assert.equal(rowB.derived_from, 'code-commit-subject');
  assert.equal(rowB.uncertain, true);
  assert.deepEqual(rowB.rework, { repair_commits: 0, post_merge_fixes: 0 });
});

test('RR-STATUS-REVIEW-CYCLES: deterministic ordering on ties (count desc, then packet id asc)', () => {
  const plan = mkPlan(['Z-PKT', 'A-PKT', 'M-PKT']);
  const commits = [
    mkCommit('5', 'fix: Z-PKT review fix', ['apps/server/src/z-pkt.ts']),
    mkCommit('4', 'fix: A-PKT codex repair', ['apps/server/src/a-pkt.ts']),
    mkCommit('3', 'fix: M-PKT review fix 2', ['apps/server/src/m-pkt.ts']),
    mkCommit('2', 'fix: M-PKT review fix 1', ['apps/server/src/m-pkt.ts']),
  ];
  const status = buildStatus({
    plan,
    prior: null,
    commits,
    branches: null,
    mainSha: 'c'.repeat(40),
    mainDate: '2026-12-10T00:00:00Z',
    baseSha: null,
  });

  assert.deepEqual(
    status.summary.rework.packets_with_rework.map((r) => r.id),
    ['M-PKT', 'A-PKT', 'Z-PKT'],
  );
  assert.deepEqual(computePacketRework('NONE', commits), { repair_commits: 0, post_merge_fixes: 0 });
});

test('RR-STATUS-REVIEW-CYCLES: committed V1-STATUS.json carries rework fields with no author/session keys', () => {
  const root = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
  const status = JSON.parse(readFileSync(join(root, 'docs/reconstruction/handoff/V1-STATUS.json'), 'utf8'));
  assert.ok(status.summary.rework, 'summary.rework exists');
  assert.equal(typeof status.summary.rework.repair_commits, 'number');
  assert.equal(typeof status.summary.rework.post_merge_fixes, 'number');
  assert.ok(Array.isArray(status.summary.rework.packets_with_rework));
  assert.ok(status.packets.every((p) => p.rework && typeof p.rework.repair_commits === 'number' && typeof p.rework.post_merge_fixes === 'number'));
  assert.ok(status.packets.every((p) => !('author' in p.rework) && !('session' in p.rework)));
});
