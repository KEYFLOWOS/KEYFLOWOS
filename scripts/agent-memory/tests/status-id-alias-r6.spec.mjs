/**
 * STATUS-ID-ALIAS round 6: review 3 (correctness) finding 1. Pins for option D's fail-closed guards, each of which a
 * mutation removed without any spec failing.
 *
 *   SWG-01  only merge^1..reviewed_head counts: a no-id fix on main before the wave was cut is not X's evidence.
 *   SWG-02  a reviewed_head that is not in the merge's second parent gives nothing, even once it reaches main.
 *   SWG-03  two merges of the same wave branch give nothing.
 *   SWG-04  the write is refused while a wave record differs between the tree and the ref, or exists only in the tree.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const STATUS = path.join(here, '..', 'status.mjs');
const env = { ...process.env, GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.com' };
const pk = (id, files) => ({ id, step: 3, priority: 'P1', size: 'S', lane: 'web', track: 'launch', depends_on: [], title: id, files });
const REC = '.agent-control/waves/v1-w.yaml';
const rec = (head, packet = 'X') => `wave_branch: "wave/v1-w"\nreviewed_head: "${head}"\ncontrol_room_issue: 273\npackets:\n  - "${packet}"\n`;

/** A repo whose main has an early no-id fix of X's file, then wave/v1-w (one reviewed fix and its record) merged. */
function fixture({ headOverride = null, mergeTwice = false } = {}) {
  const repo = fs.mkdtempSync(path.join(tmpdir(), 'kf-wave-guard-'));
  const git = (...args) => execFileSync('git', args, { cwd: repo, encoding: 'utf8', env }).trim();
  const put = (rel, v) => {
    fs.mkdirSync(path.dirname(path.join(repo, rel)), { recursive: true });
    fs.writeFileSync(path.join(repo, rel), typeof v === 'string' ? v : `${JSON.stringify(v, null, 1)}\n`);
  };
  git('init', '-q', '-b', 'main');
  git('config', 'core.autocrlf', 'false');
  put('docs/reconstruction/V1-PLAN-RECUT.json', { _about: { snapshot: '2026-12-01' }, packets: [pk('X', ['apps/web/x.tsx'])], validation: { critical_path: [] } });
  put('docs/reconstruction/handoff/V1-VERIFICATION.json', { _about: {}, checks: [] });
  git('add', '.');
  git('commit', '-q', '-m', 'chore: init');
  put('apps/web/x.tsx', 'export const x = 0;\n');
  git('add', '.');
  git('commit', '-q', '-m', 'fix(web): early change');
  const early = git('rev-parse', 'HEAD');
  // An unrelated side branch, never merged: its head is not in the wave merge.
  git('checkout', '-q', '-b', 'side');
  put('apps/web/x.tsx', 'export const x = 9;\n');
  git('add', '.');
  git('commit', '-q', '-m', 'fix(web): side change');
  const side = git('rev-parse', 'HEAD');
  git('checkout', '-q', 'main');
  git('checkout', '-q', '-b', 'wave/v1-w');
  put('apps/web/x.tsx', 'export const x = 1;\n');
  git('add', '.');
  git('commit', '-q', '-m', 'fix(web): render it');
  const reviewed = git('rev-parse', 'HEAD');
  put(REC, rec(headOverride === 'side' ? side : reviewed));
  git('add', '.');
  git('commit', '-q', '-m', 'chore(agent-control): wave record v1-w');
  git('checkout', '-q', 'main');
  git('merge', '-q', '--no-ff', '-m', 'Merge pull request #9 from org/wave/v1-w', 'wave/v1-w');
  if (headOverride === 'side') {
    // The side branch reaches main later through its own merge: only the ancestor check keeps it out of the wave.
    git('merge', '-q', '--no-ff', '-X', 'theirs', '-m', 'Merge pull request #11 from org/side', 'side');
  }
  if (mergeTwice) {
    // A second round of the same wave, with its own reviewed fix of X's file and a re-recorded head: neither merge
    // may be picked (round 4 review: taking either the oldest or the newest must fail SWG-03).
    git('checkout', '-q', 'wave/v1-w');
    put('apps/web/x.tsx', 'export const x = 2;\n');
    git('add', '.');
    git('commit', '-q', '-m', 'fix(web): second round');
    put(REC, rec(git('rev-parse', 'HEAD')));
    git('add', '.');
    git('commit', '-q', '-m', 'chore(agent-control): wave record v1-w, round 2');
    git('checkout', '-q', 'main');
    git('merge', '-q', '--no-ff', '-m', 'Merge pull request #10 from org/wave/v1-w', 'wave/v1-w');
  }
  return { repo, put, early, reviewed };
}

const statusOf = (repo) => {
  const r = spawnSync(process.execPath, [STATUS, '--ref', 'main'], { cwd: repo, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(fs.readFileSync(path.join(repo, 'docs/reconstruction/handoff/V1-STATUS.json'), 'utf8')).packets.find((p) => p.id === 'X');
};
const cleanup = (f) => fs.rmSync(f.repo, { recursive: true, force: true });

test('SWG-01: only the reviewed range counts: an early no-id fix on main is not the wave evidence', () => {
  const f = fixture();
  try {
    const x = statusOf(f.repo);
    assert.equal(x.status, 'done', JSON.stringify(x));
    assert.deepEqual(x.evidence, [f.reviewed.slice(0, 8)]);
    assert.deepEqual(x.via, ['wave:v1-w']);
  } finally {
    cleanup(f);
  }
});

test('SWG-02: a reviewed_head outside the merge gives nothing, even after it reaches main by another merge', () => {
  const f = fixture({ headOverride: 'side' });
  try {
    assert.equal(statusOf(f.repo).status, 'todo');
  } finally {
    cleanup(f);
  }
});

test('SWG-03: two merges of the same wave branch give nothing', () => {
  const f = fixture({ mergeTwice: true });
  try {
    assert.equal(statusOf(f.repo).status, 'todo');
  } finally {
    cleanup(f);
  }
});

test('SWG-04: a wave record that differs from the ref, or exists only in the tree, refuses the write', () => {
  const f = fixture();
  try {
    f.put(REC, rec(f.reviewed, 'OTHER'));
    const r = spawnSync(process.execPath, [STATUS, '--ref', 'main'], { cwd: f.repo, encoding: 'utf8' });
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, /v1-w\.yaml differs/);
    execFileSync('git', ['checkout', '-q', '--', REC], { cwd: f.repo, env });
    f.put('.agent-control/waves/v1-new.yaml', rec(f.reviewed));
    const r2 = spawnSync(process.execPath, [STATUS, '--ref', 'main'], { cwd: f.repo, encoding: 'utf8' });
    assert.notEqual(r2.status, 0);
    assert.match(r2.stderr, /v1-new\.yaml is in the working tree but absent/);
  } finally {
    cleanup(f);
  }
});
