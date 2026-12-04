/**
 * STATUS-ID-ALIAS round 7: review 4 (correctness) finding 2. OQ-ALIAS-02 through the real record reader: a wave
 * record with `kind: docs` counts for nothing, whether the marker is on the merged copy or added on main later, and a
 * record whose merged copy names another wave branch counts for nothing.
 *
 *   SWK-01  kind: docs on the merged copy: todo.
 *   SWK-02  kind: docs added on main after the merge: todo.
 *   SWK-03  control: the same record without the marker: done via the wave.
 *   SWK-04  the merged copy names another wave branch than the file on main: todo.
 *   SWK-05  kind: docs on the merged copy, removed on main later: still todo (a marker is honoured from either copy).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const env = { ...process.env, GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.com' };
const REC = '.agent-control/waves/v1-w.yaml';
const rec = (head, { kind = null, branch = 'wave/v1-w' } = {}) => `wave_branch: "${branch}"\nreviewed_head: "${head}"\ncontrol_room_issue: 273\n${kind ? `kind: ${kind}\n` : ''}packets:\n  - "X"\n`;

function statusOf({ mergedKind = null, laterKind = null, mergedBranch = 'wave/v1-w', editLater = false }) {
  const repo = fs.mkdtempSync(path.join(tmpdir(), 'kf-wave-kind-'));
  const git = (...args) => execFileSync('git', args, { cwd: repo, encoding: 'utf8', env }).trim();
  const put = (rel, v) => {
    fs.mkdirSync(path.dirname(path.join(repo, rel)), { recursive: true });
    fs.writeFileSync(path.join(repo, rel), typeof v === 'string' ? v : `${JSON.stringify(v, null, 1)}\n`);
  };
  try {
    git('init', '-q', '-b', 'main');
    git('config', 'core.autocrlf', 'false');
    const pk = { id: 'X', step: 3, priority: 'P1', size: 'S', lane: 'web', track: 'launch', depends_on: [], title: 'X', files: ['apps/web/x.tsx'] };
    put('docs/reconstruction/V1-PLAN-RECUT.json', { _about: { snapshot: '2026-12-01' }, packets: [pk], validation: { critical_path: [] } });
    put('docs/reconstruction/handoff/V1-VERIFICATION.json', { _about: {}, checks: [] });
    git('add', '.');
    git('commit', '-q', '-m', 'chore: init');
    git('checkout', '-q', '-b', 'wave/v1-w');
    put('apps/web/x.tsx', 'export const x = 1;\n');
    git('add', '.');
    git('commit', '-q', '-m', 'fix(web): render it');
    const head = git('rev-parse', 'HEAD');
    put(REC, rec(head, { kind: mergedKind, branch: mergedBranch }));
    git('add', '.');
    git('commit', '-q', '-m', 'chore(agent-control): wave record v1-w');
    git('checkout', '-q', 'main');
    git('merge', '-q', '--no-ff', '-m', 'Merge pull request #9 from org/wave/v1-w', 'wave/v1-w');
    if (editLater || laterKind || mergedBranch !== 'wave/v1-w') {
      put(REC, rec(head, { kind: laterKind }));
      git('add', '.');
      git('commit', '-q', '-m', 'chore: edit the record on main');
    }
    const r = spawnSync(process.execPath, [path.join(here, '..', 'status.mjs'), '--ref', 'main'], { cwd: repo, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    return JSON.parse(fs.readFileSync(path.join(repo, 'docs/reconstruction/handoff/V1-STATUS.json'), 'utf8')).packets.find((p) => p.id === 'X');
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
  }
}

test('SWK-01: kind: docs on the merged record counts for nothing', () => {
  assert.equal(statusOf({ mergedKind: 'docs' }).status, 'todo');
});

test('SWK-02: kind: docs added on main after the merge counts for nothing', () => {
  assert.equal(statusOf({ laterKind: 'docs' }).status, 'todo');
});

test('SWK-03: control: the same record without the marker counts through the wave', () => {
  const x = statusOf({});
  assert.equal(x.status, 'done', JSON.stringify(x));
  assert.deepEqual(x.via, ['wave:v1-w']);
});

test('SWK-04: a merged copy naming another wave branch counts for nothing', () => {
  assert.equal(statusOf({ mergedBranch: 'wave/v1-other' }).status, 'todo');
});

test('SWK-05: kind: docs on the merged record, removed on main later, still counts for nothing', () => {
  assert.equal(statusOf({ mergedKind: 'docs', editLater: true }).status, 'todo');
});
