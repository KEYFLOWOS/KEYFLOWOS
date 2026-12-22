/**
 * V1-FU-LEDGER-273: the control-room ledger.
 *
 * The control room rolled over from #80 (at GitHub's 2,500-comment cap) to
 * #273, but the readers of authority (merge grants, holds, the reconcile fold,
 * AUTO_MERGE records and their audit) still read #80 only, so nothing posted
 * on #273 counted. scripts/agent-control/control-room.json is now the one list
 * of control-room issues, oldest first:
 *   - readers fold every listed issue, one listing per issue, and any issue
 *     they cannot read makes the whole snapshot unverified, never "empty";
 *   - grant provenance accepts a comment on a listed issue and nothing else;
 *   - writers post to the last listed issue only.
 *
 * The rollover simulation injects [80, 273, 4000] to prove that the next
 * rollover is a data change, not a code change.
 *
 * Run: node --test scripts/agent-control/tests/control-room.spec.mjs
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchComments } from '../lib/truth.mjs';
import { recordMerge, buildMergeRecord, RECORD_OUTCOMES } from '../lib/merge-record.mjs';

/** Imported per test, so a missing module fails each test rather than the file. */
const ledgerModule = () => import('../lib/control-room.mjs');

const ROLLED = Object.freeze([80, 273, 4000]);

/** A `gh api --paginate --slurp` stand-in: per issue, a page list or a failure. */
function ghFor(byIssue) {
  const calls = [];
  const run = (args) => {
    calls.push(args.join(' '));
    const n = args.join(' ').match(/issues\/(\d+)\/comments/)?.[1];
    const answer = byIssue[n];
    if (answer === undefined || answer instanceof Error) {
      throw Object.assign(new Error('HTTP 502'), { stderr: `gh: HTTP 502 (issue ${n})` });
    }
    return JSON.stringify(answer);
  };
  return { run, calls };
}

const c = (id, issue) => ({ id, body: `comment ${id}`, html_url: `https://github.com/o/r/issues/${issue}#issuecomment-${id}` });

// ------------------------------------------------------------------ the file

test('ledger: the module reads the repository ledger, [80, 273], and the active issue is the last', async () => {
  const m = await ledgerModule();
  assert.deepEqual([...m.LEDGER_ISSUES], [80, 273]);
  assert.equal(m.ACTIVE_CONTROL_ISSUE, 273);
  assert.equal(m.activeIssue(ROLLED), 4000);
});

test('ledger: a malformed ledger is refused, never guessed', async () => {
  const { parseLedger } = await ledgerModule();
  assert.deepEqual(parseLedger({ ledger: [80, 273] }), [80, 273]);
  for (const bad of [null, {}, { ledger: [] }, { ledger: 273 }, { ledger: [273, 80] }, { ledger: [80, 80] }, { ledger: [80, '273'] }, { ledger: [0] }, { ledger: [1.5] }, { ledger: 'x' }]) {
    assert.throws(() => parseLedger(bad), undefined, JSON.stringify(bad));
  }
});

// ------------------------------------------------- the reconcile fold (truth)

test('truth: fetchComments reads every ledger issue, one listing each, oldest first', () => {
  const gh = ghFor({ 80: [[c(1, 80), c(2, 80)]], 273: [[c(3, 273)]] });
  const got = fetchComments('o/r', gh.run);
  assert.equal(got.ok, true, got.reason);
  assert.deepEqual(got.comments.map((x) => x.id), [1, 2, 3]);
  assert.equal(gh.calls.length, 2);
  assert.match(gh.calls[0], /repos\/o\/r\/issues\/80\/comments/);
  assert.match(gh.calls[1], /repos\/o\/r\/issues\/273\/comments/);
});

test('truth: an unreadable ledger issue makes the whole authority snapshot unverified, not empty', () => {
  for (const [byIssue, bad] of [[{ 80: [[c(1, 80)]] }, 273], [{ 273: [[c(3, 273)]] }, 80], [{ 80: [[c(1, 80)]], 273: { not: 'a list' } }, 273]]) {
    const got = fetchComments('o/r', ghFor(byIssue).run);
    assert.equal(got.ok, false, JSON.stringify(got));
    assert.equal(got.comments, undefined);
    assert.match(got.reason, new RegExp(`#${bad}\\b`));
  }
});

// --------------------------------------------------------- rollover simulation

test('rollover: with [80, 273, 4000] the fold reads all three issues', () => {
  const gh = ghFor({ 80: [[c(1, 80)]], 273: [[c(2, 273)]], 4000: [[c(3, 4000)]] });
  const got = fetchComments('o/r', gh.run, ROLLED);
  assert.equal(got.ok, true, got.reason);
  assert.deepEqual(got.comments.map((x) => x.id), [1, 2, 3]);
  assert.deepEqual(gh.calls.map((x) => x.match(/issues\/(\d+)\//)[1]), ['80', '273', '4000']);
});

test('rollover: readers list every issue and writers post to the newest only', async () => {
  const m = await ledgerModule();
  assert.deepEqual(m.ledgerReadPaths('o/r', ROLLED), ['/repos/o/r/issues/80/comments', '/repos/o/r/issues/273/comments', '/repos/o/r/issues/4000/comments']);
  assert.equal(m.ledgerWritePath('o/r', ROLLED), '/repos/o/r/issues/4000/comments');
  assert.equal(m.ledgerWritePath('o/r'), '/repos/o/r/issues/273/comments');
  for (const issue of ROLLED) assert.equal(m.onLedgerIssue(`https://github.com/o/r/issues/${issue}#issuecomment-1`, 'o/r', ROLLED), true, `#${issue}`);
  for (const url of [
    'https://github.com/o/r/issues/4001#issuecomment-1',
    'https://github.com/o/r/issues/27#issuecomment-1',
    'https://github.com/o/r/pull/273#issuecomment-1',
    'https://github.com/x/r/issues/273#issuecomment-1',
    'https://github.com/o/r/issues/273',
    // A leading zero is not the issue's canonical URL (I2): refused, not read as #273.
    'https://github.com/o/r/issues/0273#issuecomment-1',
    null,
  ]) assert.equal(m.onLedgerIssue(url, 'o/r', ROLLED), false, String(url));
  assert.equal(m.issueOfCommentUrl('https://github.com/o/r/issues/0273#issuecomment-1', 'o/r'), null);
});

test('rollover: readLedgerComments folds every issue and fails whole on any failure', async () => {
  const { readLedgerComments } = await ledgerModule();
  const seen = [];
  const read = async (path) => { seen.push(path); return [{ id: Number(path.match(/issues\/(\d+)\//)[1]) }]; };
  assert.deepEqual((await readLedgerComments(read, 'o/r', ROLLED)).map((x) => x.id), [80, 273, 4000]);
  assert.equal(seen.length, 3);
  const failing = async (path) => { if (path.includes('/273/')) throw new Error('502'); return []; };
  await assert.rejects(readLedgerComments(failing, 'o/r', ROLLED), /502|273/);
  await assert.rejects(readLedgerComments(async () => ({ not: 'a list' }), 'o/r', ROLLED), /273|80|list/);
});

test('rollover: the recorder reports the issue it wrote to', async () => {
  const result = { eligible: true, head_sha: 'd'.repeat(40), base_sha: 'e'.repeat(40), title: 't', pr: 159, merge: { sha: 'c'.repeat(40), merged: true } };
  const record = buildMergeRecord(result);
  const posted = [];
  const out = await recordMerge(result, {
    listComments: async () => [],
    createComment: async (body) => { posted.push(body); return { id: 1, body, html_url: 'https://github.com/o/r/issues/4000#issuecomment-1' }; },
    issue: 4000,
  });
  assert.equal(out.outcome, RECORD_OUTCOMES.RECORDED);
  assert.equal(out.issue, 4000);
  assert.deepEqual(posted, [record.body]);
});

test('rollover (FU-WORKER-LOCK-ROLLOVER): control-plane and operations docs require stopping and restarting the local worker on rollover', async () => {
  const { readFileSync } = await import('node:fs');
  const controlPlane = readFileSync('docs/development/AGENT_CONTROL_PLANE.md', 'utf8');
  const ops = readFileSync('docs/development/AGENT_AUTOPILOT_OPERATIONS.md', 'utf8');
  assert.match(controlPlane, /rollover[\s\S]*stop every\s+running `claude-worker\.ps1`[\s\S]*restarting the worker/i);
  assert.match(ops, /control-room ledger rollover[\s\S]*stop every running `claude-worker\.ps1`[\s\S]*restart the worker/i);
});
