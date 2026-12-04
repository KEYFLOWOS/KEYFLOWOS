/**
 * BOARD-REFRESH: BOARD.md is generated from docs/reconstruction/WORK-LEDGER.json (board.mjs), not hand-edited.
 *
 *   BD-01  determinism: the same inputs give identical bytes, whatever order the ledger lists its rows in, and two
 *          CLI runs on this tree print identical bytes.
 *   BD-02  every in-flight ledger row appears, once, in a table row that carries its stage (fixture and this tree).
 *   BD-03  an unknown in-flight stage, party or follow-up status fails closed: nothing is rendered.
 *   BD-04  the control-room issue number is read from scripts/agent-control/control-room.json (its last entry), never
 *          a literal: a different ledger file gives a different number, a malformed one throws, and board.mjs binds no
 *          issue number itself.
 *   BD-05  public repo: a rendered cell holding an e-mail address or an IP address fails closed; a "|" or a line
 *          break inside a cell cannot break the table.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loadLedger, activeIssue } from '../../agent-control/lib/control-room.mjs';
import * as board from '../board.mjs';
import * as lib from '../lib.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..', '..', '..');
const SCRIPT = path.join(here, '..', 'board.mjs');
const NODE = process.execPath;

const v1Status = {
  _generated: { main_sha: 'abcdef1234567' },
  packets: [{ id: 'V-DONE', status: 'done' }, { id: 'V-A', status: 'todo' }],
  ready: [{ id: 'V-A', lane: 'web', priority: 'P1', track: 'launch', unblocks: 0, step: 4 }],
};
const plan = { packets: [], external_ids: {} };
const controlRoom = { ledger: [80, 273] };
const ledger = () => ({
  _about: { lane_to_party: { server: 'antigravity', web: 'claude', docs: 'claude' }, wip_limits: { antigravity: 6, claude: 3 } },
  in_flight: [
    { id: 'A-READY', title: 'ready row', lane: 'docs', priority: 'P1', party: 'claude', stage: 'ready', waiting_on: 'claude', branch: null, head: null, evidence: [], blocked_by: [], next_action: 'start it', since: '2026-12-02' },
    { id: 'B-REVIEW', title: 'in review', lane: 'server', priority: 'P0', party: 'antigravity', stage: 'review', waiting_on: 'claude', branch: 'pkt/B', head: 'abc1234', evidence: ['RETURN #1'], blocked_by: [], next_action: 'review it', since: '2026-12-01' },
    { id: 'C-CR', title: 'changes requested', lane: 'server', priority: 'P0', party: 'antigravity', stage: 'changes_requested', waiting_on: 'antigravity', branch: 'pkt/C', head: 'def5678', evidence: ['#2'], blocked_by: ['B-REVIEW'], next_action: 'fix it', since: '2026-12-01' },
    { id: 'D-QUEUED', title: 'queued', lane: 'web', priority: 'P2', party: 'claude', stage: 'queued', waiting_on: 'owner', branch: 'wave/d', head: '1234abc', evidence: ['PR #9'], blocked_by: [], next_action: 'merge it', since: '2026-12-03' },
    { id: 'E-MERGED', title: 'merged', lane: 'web', priority: 'P1', party: 'claude', stage: 'merged', waiting_on: 'claude', branch: 'wave/e', head: '9abc123', evidence: ['PR #10, merge 777aaaa'], blocked_by: [], next_action: 'none', since: '2026-12-01' },
    { id: 'F-DONE', title: 'done', lane: 'docs', priority: 'P3', party: 'owner', stage: 'done', waiting_on: 'owner', branch: null, head: null, evidence: ['#3'], blocked_by: [], next_action: 'none', since: '2026-11-30' },
  ],
  follow_ups: [
    { id: 'FU-2', title: 'second', lane: 'web', size: 'S', priority: 'P2', source: 'M1', status: 'todo', rnd: { cluster: 'RND-X', state: 'needed' } },
    { id: 'FU-1', title: 'first', lane: 'gate', size: 'XS', priority: 'P1', source: 'M1', status: 'done', rnd: { cluster: 'RND-X', state: 'done', record: 'r.md', recommendation: 'do' } },
  ],
  owner_queue: [
    { id: 'OQ-OPEN', question: 'open one', default: 'yes', blocking: ['C-CR'], source: 's', status: 'open' },
    { id: 'OQ-DONE', question: 'answered one', default: null, blocking: [], source: 's', status: 'answered', answer: 'D-1' },
  ],
});
const render = (over = {}) => board.renderBoardMd(board.buildBoard({ ledger: ledger(), v1Status, plan, controlRoom, ...over }));

/** The table row (a line starting "| <id> |") for an id; asserts there is exactly one. */
function rowOf(md, id) {
  const rows = md.split('\n').filter((l) => l.startsWith(`| ${id} |`));
  assert.equal(rows.length, 1, `exactly one table row for ${id}, got ${rows.length}`);
  return rows[0].split(/(?<!\\)\|/).map((c) => c.trim());
}

test('BD-01: determinism: identical bytes, independent of ledger row order', () => {
  const a = render();
  const b = render();
  assert.equal(a, b);
  const shuffled = ledger();
  shuffled.in_flight.reverse();
  shuffled.follow_ups.reverse();
  shuffled.owner_queue.reverse();
  assert.equal(board.renderBoardMd(board.buildBoard({ ledger: shuffled, v1Status, plan, controlRoom })), a);
  assert.doesNotMatch(a, /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/, 'no wall-clock timestamp');
  assert.match(a, /abcdef12/, 'names the V1-STATUS main sha it was built from');
});

test('BD-01: two CLI runs on this tree print identical bytes', () => {
  const run = () => spawnSync(NODE, [SCRIPT, '--stdout'], { cwd: root, encoding: 'utf8' });
  const r1 = run();
  const r2 = run();
  assert.equal(r1.status, 0, r1.stderr);
  assert.equal(r2.status, 0, r2.stderr);
  assert.ok(r1.stdout.length > 0);
  assert.equal(r1.stdout, r2.stdout);
});

test('BD-02: every in-flight row appears once with its stage', () => {
  const md = render();
  for (const it of ledger().in_flight) {
    const cells = rowOf(md, it.id);
    assert.ok(cells.includes(it.stage), `${it.id} row carries stage ${it.stage}: ${cells.join(' | ')}`);
  }
});

test('BD-02: on this tree, every WORK-LEDGER in-flight row appears once with its stage', () => {
  const real = JSON.parse(fs.readFileSync(path.join(root, board.LEDGER_PATH), 'utf8'));
  const r = spawnSync(NODE, [SCRIPT, '--stdout'], { cwd: root, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(real.in_flight.length > 0);
  for (const it of real.in_flight) assert.ok(rowOf(r.stdout, it.id).includes(it.stage), `${it.id} with ${it.stage}`);
});

test('BD-03: an unknown stage fails closed', () => {
  const l = ledger();
  l.in_flight[0].stage = 'shipped-ish';
  assert.throws(() => board.buildBoard({ ledger: l, v1Status, plan, controlRoom }), /A-READY.*unknown stage "shipped-ish"/);
});

test('BD-03: an unknown party or follow-up status fails closed', () => {
  const l = ledger();
  l.in_flight[1].party = 'somebody';
  assert.throws(() => board.buildBoard({ ledger: l, v1Status, plan, controlRoom }), /B-REVIEW.*unknown party "somebody"/);
  const f = ledger();
  f.follow_ups[0].status = 'maybe';
  assert.throws(() => board.buildBoard({ ledger: f, v1Status, plan, controlRoom }), /FU-2.*unknown status "maybe"/);
});

test('BD-04: the control-room number comes from the ledger file', () => {
  const dir = fs.mkdtempSync(path.join(tmpdir(), 'board-cr-'));
  try {
    const file = path.join(dir, 'control-room.json');
    fs.writeFileSync(file, JSON.stringify({ ledger: [80, 273, 612] }));
    assert.equal(board.readControlRoomIssue(file), 612);
    const md = render({ controlRoom: JSON.parse(fs.readFileSync(file, 'utf8')) });
    assert.match(md, /#612\b/);
    assert.doesNotMatch(md, /#273\b/, 'the retired room is not named as the place to post');
    fs.writeFileSync(file, JSON.stringify({ ledger: [] }));
    assert.throws(() => board.readControlRoomIssue(file), /non-empty/);
    fs.writeFileSync(file, JSON.stringify({ ledger: [273, 80] }));
    assert.throws(() => board.readControlRoomIssue(file), /oldest first/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  assert.throws(() => render({ controlRoom: { ledger: 'x' } }), /non-empty/);
});

test('BD-04: board.mjs binds no issue number; the CLI names the active issue from control-room.json', () => {
  const src = fs.readFileSync(SCRIPT, 'utf8');
  assert.doesNotMatch(src, /(?<![\w.-])(273|80)(?![\w.-])/, 'no control-room issue literal in board.mjs');
  const r = spawnSync(NODE, [SCRIPT, '--stdout'], { cwd: root, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, new RegExp(`#${activeIssue(loadLedger())}\\b`));
});

test('BD-05: e-mail and IP addresses fail closed; cells are escaped', () => {
  const e = ledger();
  e.in_flight[0].title = 'ask someone@example.com';
  assert.throws(() => render({ ledger: e }), /e-mail/);
  const ip = ledger();
  ip.in_flight[0].next_action = 'ssh to 10.1.2.3 and deploy';
  assert.throws(() => render({ ledger: ip }), /IP address/);
  const v6 = ledger();
  v6.follow_ups[0].title = 'host 2001:db8::1 is down';
  assert.throws(() => render({ ledger: v6 }), /IP address/);
  const p = ledger();
  p.in_flight[0].title = 'a | b\nc';
  const cells = rowOf(render({ ledger: p }), 'A-READY');
  assert.ok(cells.includes('a \\| b c'), cells.join(' || '));
  assert.equal(lib.mdCell('x|y\r\nz'), 'x\\|y z');
  assert.deepEqual(lib.publicLeaks('v1.2.3.4 and 2026-12-04 and D-222'), [], 'versions, dates and ruling ids are not addresses');
});
