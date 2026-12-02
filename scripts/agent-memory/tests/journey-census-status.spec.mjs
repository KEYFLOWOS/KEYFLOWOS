// JOURNEY-STEP-CENSUS status rule (RND-D-V1-JOURNEYS G1, an extension of D-392 rule (1)): a packet is not counted
// done while a census step it owns is red at the latest recorded e2e-live run on main. status.mjs reads only the
// committed census at the ref it reads; it never fetches CI.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { buildStatus } from '../lib.mjs';
import { generate } from '../status.mjs';

const pk = (id, extra = {}) => ({ id, title: `t ${id}`, step: 3, lane: 'web', size: 'S', priority: 'P1', depends_on: [], files: [], journeys: [], definition_of_done: 'dod', track: 'launch', ...extra });
const plan = { packets: [pk('DONE-RED'), pk('DONE-GREEN'), pk('TODO-RED'), pk('DONE-OTHER')] };
const prior = { packets: ['DONE-RED', 'DONE-GREEN', 'DONE-OTHER'].map((id) => ({ id, status: 'merged-main' })).concat([{ id: 'TODO-RED', status: 'todo' }]) };
const census = {
 recorded_run: { run_id: '1', sha: 'abc1234', jobs: { 'ai-disabled': '11' } },
 rows: [
  { id: 'F6', file: 'f.spec.ts', title: 'F6 x', owners: ['DONE-RED', 'TODO-RED'], state_on_main: 'red' },
  { id: 'F7a', file: 'f.spec.ts', title: 'F7a y', owners: ['DONE-RED'], state_on_main: 'red' },
  { id: 'F1', file: 'f.spec.ts', title: 'F1 z', owners: ['DONE-GREEN'], state_on_main: 'green' },
  { id: null, file: 'f.spec.ts', title: 'an unowned red step', owners: [], state_on_main: 'red' },
  { id: 'F9', file: 'f.spec.ts', title: 'F9 w', owners: ['DONE-OTHER'], state_on_main: 'tagged' },
 ],
};
const build = (c) => buildStatus({ plan, prior, commits: [], branches: null, mainSha: 'f'.repeat(40), mainDate: '2026-12-02', baseSha: null, census: c });
const row = (s, id) => s.packets.find((p) => p.id === id);

test('JCS-01: a done packet that owns a red census step is in progress, with the red steps named', () => {
  const s = build(census);
  const r = row(s, 'DONE-RED');
  assert.equal(r.status, 'in-progress');
  assert.equal(r.derived_from, 'prior-status-file+journey-red');
  assert.equal(r.uncertain, false);
  assert.deepEqual(r.journey_red, ['F6', 'F7a']);
  assert.equal(s.summary.by_status.done.packets, 2);
  assert.ok(s._generated.how_status_is_derived['journey-red'], 'the derivation is described');
  assert.ok(s._generated.inputs.includes('docs/reconstruction/journeys/JOURNEY-STEP-CENSUS.json'));
});

test('JCS-02: green, tagged and unowned steps change nothing; a packet not done is left alone', () => {
  const s = build(census);
  assert.equal(row(s, 'DONE-GREEN').status, 'done');
  assert.equal(row(s, 'DONE-OTHER').status, 'done');
  assert.equal(row(s, 'TODO-RED').status, 'todo');
  assert.equal(row(s, 'TODO-RED').journey_red, undefined);
});

test('JCS-03: with no census the status is what it was', () => {
  assert.equal(JSON.stringify(build(null)), JSON.stringify(buildStatus({ plan, prior, commits: [], branches: null, mainSha: 'f'.repeat(40), mainDate: '2026-12-02', baseSha: null })));
  assert.equal(row(build(null), 'DONE-RED').status, 'done');
});

test('JCS-04: status.mjs reads the census committed at the ref, not the working tree', () => {
  const dir = fs.mkdtempSync(path.join(tmpdir(), 'jcs-'));
  const git = (...a) => execFileSync('git', a, { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  try {
    git('init', '-q', '-b', 'main');
    git('config', 'user.email', 't@example.invalid');
    git('config', 'user.name', 't');
    const put = (p, v) => {
      fs.mkdirSync(path.dirname(path.join(dir, p)), { recursive: true });
      fs.writeFileSync(path.join(dir, p), typeof v === 'string' ? v : JSON.stringify(v));
    };
    put('docs/reconstruction/V1-PLAN-RECUT.json', plan);
    put('docs/reconstruction/handoff/V1-STATUS-2026-11-20.json', prior);
    git('add', '.');
    git('commit', '-q', '-m', 'docs: plan');
    assert.equal(row(generate(dir, 'HEAD'), 'DONE-RED').status, 'done', 'no census at the ref: nothing changes');
    put('docs/reconstruction/journeys/JOURNEY-STEP-CENSUS.json', census);
    assert.equal(row(generate(dir, 'HEAD'), 'DONE-RED').status, 'done', 'an uncommitted census is not read');
    git('add', '.');
    git('commit', '-q', '-m', 'docs: census');
    assert.equal(row(generate(dir, 'HEAD'), 'DONE-RED').status, 'in-progress');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
