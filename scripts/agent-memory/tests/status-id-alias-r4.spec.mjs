/**
 * STATUS-ID-ALIAS round 4: review 2 (correctness) finding 1. Option D counts a commit that names NO id (D-404); a
 * commit whose subject names another plan packet, or a ledger token that resolves only to other plan packets, is that
 * packet's work and never counts for X through a wave, even when it touches X's own path.
 *
 *   SIN-01  a commit naming another plan id, touching X's own path inside X's wave, does not count for X.
 *   SIN-02  a commit naming a ledger token that resolves only to another plan id does not count for X either.
 *   SIN-03  control: a commit naming a token that resolves to no plan id (KTDH-HANDOFF style) still counts.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildStatus } from '../lib.mjs';

const pk = (id, extra = {}) => ({ id, step: 3, priority: 'P1', size: 'S', lane: 'server', track: 'launch', depends_on: [], title: id, ...extra });
const plan = (...packets) => ({ packets, validation: { critical_path: [] } });
const row = (id, aliases) => ({ id, stage: 'merged', aliases, party: 'claude', waiting_on: 'claude', lane: 'server', priority: 'P1', evidence: ['x'] });
const ledgerOf = (...rows) => ({ _about: {}, in_flight: rows, follow_ups: [], owner_queue: [] });
const sha = (n) => String(n).repeat(40).slice(0, 40);
const c = (n, subject, files) => ({ sha: sha(n), date: '2026-12-01T10:00:00Z', subject, body: '', files });
const AB = () => plan(pk('A-ONE', { files: ['apps/server/a.ts'] }), pk('B-TWO', { files: ['apps/server/b.ts'] }));
const waves = [{ name: 'v1-a', packets: ['A-ONE'], commits: [sha(1)] }];
const build = (commits, ledger = null) =>
  buildStatus({ plan: AB(), prior: null, commits, branches: null, mainSha: 'f'.repeat(40), mainDate: '2026-12-04T00:00:00Z', baseSha: null, ledger, waves });
const rowOf = (s, id) => s.packets.find((r) => r.id === id);

test('SIN-01: a wave commit naming another plan id does not count for the listed packet', () => {
  const s = build([c(1, 'fix(core): B-TWO also edits a', ['apps/server/a.ts'])]);
  assert.equal(rowOf(s, 'A-ONE').status, 'todo', JSON.stringify(rowOf(s, 'A-ONE')));
  // The pkt/V1-<id> branch form names it too.
  const s2 = build([c(1, 'feat(wave M9): squashed from pkt/V1-B-TWO at 1234567', ['apps/server/a.ts'])]);
  assert.equal(rowOf(s2, 'A-ONE').status, 'todo');
});

test('SIN-02: a wave commit naming a ledger token of another plan id only does not count either', () => {
  const s = build([c(1, 'fix(core): P902 R2 — edits a', ['apps/server/a.ts'])], ledgerOf(row('P902', ['B-TWO'])));
  assert.equal(rowOf(s, 'A-ONE').status, 'todo');
});

test('SIN-03: a token that resolves to no plan id also stops the wave route (review 3 F1); a subject naming no id counts', () => {
  const s = build([c(1, 'fix(core): KTDH-HANDOFF memberless surfaces', ['apps/server/a.ts'])], ledgerOf(row('KTDH', [])));
  assert.equal(rowOf(s, 'A-ONE').status, 'todo', JSON.stringify(rowOf(s, 'A-ONE')));
  const plain = build([c(1, 'fix(core): memberless surfaces', ['apps/server/a.ts'])]);
  const r = rowOf(plain, 'A-ONE');
  assert.equal(r.status, 'done', JSON.stringify(r));
  assert.deepEqual(r.via, ['wave:v1-a']);
});
