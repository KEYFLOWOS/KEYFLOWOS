import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { validateLedger, buildNext, renderNextMd, LEDGER_PATH } from '../next.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

const v1Status = {
  _generated: { main_sha: 'abcdef1234' },
  packets: [{ id: 'V-DONE', status: 'done' }, { id: 'V-A', status: 'todo' }, { id: 'V-B', status: 'todo' }],
  ready: [
    { id: 'V-B', lane: 'server', priority: 'P1', track: 'follow-on', unblocks: 9, step: 3 },
    { id: 'V-A', lane: 'server', priority: 'P2', track: 'launch', unblocks: 0, step: 4 },
  ],
};
const plan = {
  packets: [
    { id: 'G-1', status: 'todo', confidence: 'firm', kind: 'build', lane: 'web', priority: 'P0', phase: 6, depends_on: ['V-DONE'] },
    { id: 'G-2', status: 'todo', confidence: 'firm', kind: 'build', lane: 'web', priority: 'P0', phase: 6, depends_on: ['V-A'] },
    { id: 'G-3', status: 'todo', confidence: 'provisional', kind: 'build', lane: 'web', priority: 'P0', phase: 6, depends_on: [] },
  ],
};
const ledger = () => ({
  _about: { lane_to_party: { server: 'antigravity', web: 'claude' }, wip_limits: { antigravity: 2, claude: 3 } },
  in_flight: [
    { id: 'X', priority: 'P1', party: 'antigravity', waiting_on: 'antigravity', stage: 'claimed', next_action: 'build', since: '2026-12-02' },
    { id: 'Y', priority: 'P0', party: 'antigravity', waiting_on: 'antigravity', stage: 'changes_requested', branch: 'b', head: 'h', evidence: ['#1'], next_action: 'fix', since: '2026-12-02' },
    { id: 'Z', priority: 'P0', party: 'antigravity', waiting_on: 'antigravity', stage: 'claimed', next_action: 'later', blocked_by: ['Y'], since: '2026-12-01' },
    { id: 'D', priority: 'P0', party: 'pc', waiting_on: 'owner', stage: 'ready', next_action: 'say Deploy', since: '2026-12-02' },
  ],
  follow_ups: [{ id: 'F-1', title: 'a follow-up', lane: 'web', priority: 'P1', status: 'todo' }],
  owner_queue: [
    { id: 'Q-B', question: 'blocks', blocking: ['Z'], default: null, status: 'open' },
    { id: 'Q-D', question: 'has default', blocking: [], default: 'yes', status: 'open' },
    { id: 'Q-N', question: 'no default', blocking: [], default: null, status: 'open' },
    { id: 'Q-X', question: 'answered', blocking: [], status: 'answered' },
  ],
});

test('NX-01: a valid ledger has no errors; each rule is enforced', () => {
  assert.deepEqual(validateLedger(ledger()), []);
  const bad = ledger();
  bad.in_flight.push({ id: 'X', priority: 'P1', party: 'nobody', waiting_on: 'claude', stage: 'queued', since: 'x' });
  const errs = validateLedger(bad);
  assert.ok(errs.includes('duplicate id X'));
  assert.ok(errs.some((e) => e.includes('unknown party "nobody"')));
  assert.ok(errs.some((e) => e.includes('stage queued needs branch and head')));
  assert.ok(errs.some((e) => e.includes('stage queued needs evidence')));
  assert.ok(errs.some((e) => e.includes('open item with no next_action')));
});

test('NX-02: blocked_by naming an id nowhere known is an error; a plan id is accepted', () => {
  const l = ledger();
  l.in_flight[0].blocked_by = ['NOPE'];
  assert.ok(validateLedger(l).some((e) => e.includes('blocked_by unknown id NOPE')));
  l.in_flight[0].blocked_by = ['G-1'];
  assert.deepEqual(validateLedger(l, { knownIds: new Set(['G-1']) }), []);
});

test('NX-03: actions are ordered by priority, and blocked work is listed apart', () => {
  const n = buildNext({ ledger: ledger(), v1Status, plan });
  assert.deepEqual(n.actions.antigravity.now.map((x) => x.id), ['Y', 'X']);
  assert.deepEqual(n.actions.antigravity.blocked, [{ id: 'Z', blocked_by: ['Y'] }]);
  assert.deepEqual(n.actions.owner.now.map((x) => x.id), ['D']);
});

test('NX-04: owner questions split into blocking, on-default and no-default; answered ones drop out', () => {
  const n = buildNext({ ledger: ledger(), v1Status, plan });
  assert.deepEqual(n.owner, { blocking: [{ id: 'Q-B', blocks: ['Z'], default: null }], on_default: ['Q-D'], no_default: ['Q-N'] });
  assert.equal(n.counts.owner_open, 3);
});

test('NX-05: pull lists: launch v1 first, then follow-ups, then firm plan packets whose dependencies are done', () => {
  const n = buildNext({ ledger: ledger(), v1Status, plan });
  assert.deepEqual(n.pull.antigravity.map((x) => x.id), ['V-A', 'V-B']);
  assert.deepEqual(n.pull.claude.map((x) => x.id), ['F-1', 'G-1']);
  assert.equal(n.capacity.antigravity, 0); // two claimed items fill a limit of two; changes_requested is not active build
  assert.equal(n.capacity.claude, 3);
});

test('NX-08: a packet in flight under another name (alias) is not offered again', () => {
  const l = ledger();
  l.in_flight[0].aliases = ['V-A'];
  const n = buildNext({ ledger: l, v1Status, plan });
  assert.deepEqual(n.pull.antigravity.map((x) => x.id), ['V-B']);
});

test('NX-09: a firm packet whose dependency is in neither plan is listed as a plan error, not silently dropped', () => {
  const p = { packets: [...plan.packets, { id: 'G-9', status: 'todo', confidence: 'firm', kind: 'build', lane: 'web', priority: 'P0', phase: 6, depends_on: ['NOWHERE-1'] }] };
  const n = buildNext({ ledger: ledger(), v1Status, plan: p });
  assert.deepEqual(n.unresolvable, [{ id: 'G-9', unknown_deps: ['NOWHERE-1'] }]);
  assert.match(renderNextMd(n), /G-9: NOWHERE-1/);
});

test('NX-10: a follow-up waits for its R&D (D-398); done R&D needs a record and a recommendation', () => {
  const l = ledger();
  l.follow_ups.push({ id: 'F-2', title: 'gap', lane: 'web', priority: 'P0', status: 'todo', rnd: { cluster: 'RND-X', state: 'needed' } });
  l.follow_ups.push({ id: 'F-3', title: 'gap 3', lane: 'web', priority: 'P1', status: 'todo', rnd: { cluster: 'RND-X', state: 'done', record: 'docs/reconstruction/rnd/RND-X.md', recommendation: 'do y' } });
  const n = buildNext({ ledger: l, v1Status, plan });
  assert.deepEqual(n.rnd_needed, { 'RND-X': [{ id: 'F-2', priority: 'P0', state: 'needed' }] });
  assert.ok(n.pull.claude.some((x) => x.id === 'F-3'));
  assert.ok(!n.pull.claude.some((x) => x.id === 'F-2'));
  l.follow_ups[2].rnd.record = null;
  assert.ok(validateLedger(l).some((e) => e.includes('F-3: R&D marked done without a record')));
});

test('NX-06: the output is deterministic', () => {
  const a = renderNextMd(buildNext({ ledger: ledger(), v1Status, plan }));
  const l = ledger();
  l.in_flight.reverse();
  l.owner_queue.reverse();
  assert.equal(renderNextMd(buildNext({ ledger: l, v1Status, plan })), a);
});

test('NX-07: the committed ledger is valid against the committed plans', () => {
  const read = (p) => JSON.parse(readFileSync(join(root, p), 'utf8'));
  const v1 = read('docs/reconstruction/handoff/V1-STATUS.json');
  const pp = read('docs/reconstruction/PROGRAMME-PLAN-001.json');
  const known = new Set([...v1.packets.map((p) => p.id), ...pp.packets.map((p) => p.id)]);
  assert.deepEqual(validateLedger(read(LEDGER_PATH), { knownIds: known }), []);
});

test('NX-11 (FU-PLAN-EXTERNAL-ID-EVIDENCE): done external_ids must cite commit SHAs present on main when isOnMain is supplied', async () => {
  const mod = await import('../next.mjs');
  const onMain = new Set(['abcdef123', '123456789']);
  const isOnMain = (sha) => onMain.has(sha);

  assert.deepEqual(
    mod.externalIdErrors(
      { packets: [], external_ids: { OK: { status: 'done', evidence: ['abcdef123 (PR #1)'] } } },
      { isOnMain },
    ),
    [],
  );

  const badSha = mod.externalIdErrors(
    { packets: [], external_ids: { BAD: { status: 'done', evidence: ['deadbeef0 (PR #999)'] } } },
    { isOnMain },
  );
  assert.ok(badSha.some((e) => e.includes('BAD') && e.includes('deadbeef0')), `expected bad sha error, got ${JSON.stringify(badSha)}`);

  const noSha = mod.externalIdErrors(
    { packets: [], external_ids: { NOSHA: { status: 'done', evidence: ['merged yesterday'] } } },
    { isOnMain },
  );
  assert.ok(noSha.some((e) => e.includes('NOSHA') && /commit sha/i.test(e)), `expected missing sha error, got ${JSON.stringify(noSha)}`);

  // Real repo committed PROGRAMME-PLAN-001.json passes against origin/main.
  const pp = JSON.parse(readFileSync(join(root, 'docs/reconstruction/PROGRAMME-PLAN-001.json'), 'utf8'));
  const checker = mod.createMainAncestorChecker(root);
  assert.deepEqual(mod.externalIdErrors(pp, { isOnMain: checker }), []);
});

test('NX-12 (FU-PLAN-EXTERNAL-ID-EVIDENCE): buildNext treats an open external_id in blocked_by as blocking, and a done one as unblocking', () => {
  const l = ledger();
  l.in_flight.push({
    id: 'WAIT-EXT',
    priority: 'P0',
    party: 'antigravity',
    waiting_on: 'antigravity',
    stage: 'claimed',
    next_action: 'proceed after IA-012',
    blocked_by: ['EXT-OPEN'],
    since: '2026-12-02',
  });
  const pWithOpen = {
    ...plan,
    external_ids: { 'EXT-OPEN': { status: 'open', what: 'open dep' } },
  };
  const blocked = buildNext({ ledger: l, v1Status, plan: pWithOpen });
  assert.ok(!blocked.actions.antigravity.now.some((x) => x.id === 'WAIT-EXT'), 'open external_id must keep item out of now');
  assert.deepEqual(
    blocked.actions.antigravity.blocked.find((x) => x.id === 'WAIT-EXT'),
    { id: 'WAIT-EXT', blocked_by: ['EXT-OPEN'] },
  );

  const pWithDone = {
    ...plan,
    external_ids: { 'EXT-OPEN': { status: 'done', evidence: ['abcdef123'], what: 'done dep' } },
  };
  const unblocked = buildNext({ ledger: l, v1Status, plan: pWithDone });
  assert.ok(unblocked.actions.antigravity.now.some((x) => x.id === 'WAIT-EXT'), 'done external_id must unblock item');
  assert.equal(unblocked.actions.antigravity.blocked.find((x) => x.id === 'WAIT-EXT'), undefined);
});

test('NX-13 (FU-NEXT-MERGED-UNCOUNTED-READY): a v1 ready packet already named by a closed ledger row (id or alias) is not offered in pull', () => {
  const l = ledger();
  l.in_flight.push(
    {
      id: 'SWEEP-RERUN-S2',
      title: 'already merged sweep',
      lane: 'gate',
      priority: 'P1',
      party: 'claude',
      waiting_on: 'claude',
      stage: 'merged',
      next_action: 'done',
      since: '2026-12-06',
    },
    {
      id: 'WAVE-ALIAS-PARENT',
      aliases: ['V1-ALIASED-DONE'],
      title: 'merged parent naming an aliased v1 packet',
      lane: 'server',
      priority: 'P1',
      party: 'antigravity',
      waiting_on: 'antigravity',
      stage: 'deployed',
      next_action: 'done',
      since: '2026-12-06',
    },
  );
  const v1 = {
    ...v1Status,
    ready: [
      ...(v1Status.ready ?? []),
      { id: 'SWEEP-RERUN-S2', lane: 'gate', priority: 'P0', track: 'launch', unblocks: 5, step: 1 },
      { id: 'V1-ALIASED-DONE', lane: 'server', priority: 'P0', track: 'launch', unblocks: 5, step: 1 },
      { id: 'V1-STILL-OPEN', lane: 'server', priority: 'P0', track: 'launch', unblocks: 5, step: 1 },
    ],
  };
  const n = buildNext({ ledger: l, v1Status: v1, plan });
  const allPulled = Object.values(n.pull).flat().map((x) => x.id);
  assert.ok(!allPulled.includes('SWEEP-RERUN-S2'), 'merged v1 packet must not be re-offered in pull');
  assert.ok(!allPulled.includes('V1-ALIASED-DONE'), 'v1 packet aliased by a deployed ledger row must not be re-offered');
  assert.ok(allPulled.includes('V1-STILL-OPEN'), 'genuinely open v1 ready packet must still be offered');
});
