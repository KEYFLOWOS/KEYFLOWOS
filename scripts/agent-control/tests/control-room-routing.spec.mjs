/**
 * V1-FU-AUTOPILOT-CONTROL-ROOM: control-room events route to the ACTIVE
 * control room, issue #273, never to the archived issue #80.
 *
 * The control room moved from #80 (read-only, at GitHub's 2,500-comment limit)
 * to #273 (D-319 / Q69). The autopilot's normalize-event job still admitted
 * issue_comment events from #80 only, and the event normalizer still treated
 * #80 as the control issue, so every #273 comment was dropped before it was
 * read. CLAUDE.md's rollover rule says every live reference moves.
 *
 * What this pins:
 *   1. lib/events.mjs names the active control room, and normalizeEvent wakes
 *      on it and ignores #80.
 *   2. Every workflow: an `github.event.issue.number == N` filter and an
 *      `issue_number: N` literal (github-script) name the active control room.
 *   3. The ledger (V1-FU-LEDGER-273): scripts/agent-control/control-room.json
 *      lists every control-room issue, oldest first, and is the only place a
 *      control-room number is defined. Its last entry is the active issue.
 *      Readers fold every listed issue; writers post to the last. No live
 *      script binds a ledger issue number itself, and every workflow literal
 *      (Actions cannot read the file) equals the active issue.
 *
 * This replaces the reviewed LEDGER_80 exceptions (the F9 admission ledger and
 * the local worker reading #80 only): those references now read the ledger,
 * so the exception list is empty and the census is stricter.
 *
 * Run: node --test scripts/agent-control/tests/control-room-routing.spec.mjs
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import * as events from '../lib/events.mjs';
import { parseYaml } from '../lib/yaml.mjs';

const ACTIVE = 273;
const ARCHIVED = 80;
const WORKFLOWS = '.github/workflows';
const AUTOPILOT = `${WORKFLOWS}/agent-control-autopilot.yml`;

const LEDGER_FILE = 'scripts/agent-control/control-room.json';

const lf = (t) => t.replace(/\r\n/g, '\n');
const read = (f) => lf(fs.readFileSync(f, 'utf8'));
const workflowFiles = () => fs.readdirSync(WORKFLOWS).filter((f) => /\.ya?ml$/.test(f)).sort().map((f) => `${WORKFLOWS}/${f}`);

/** Code that binds an issue number: a REST path, an Actions filter, a github-script argument, a constant, a parameter default. */
const ISSUE_BINDINGS = [
  /issues\/(\d+)(?!\d|#issuecomment)/g,
  /issue\??\.number\s*[!=]==?\s*'?(\d+)/g,
  /issue_number\s*:\s*(\d+)/g,
  /\bCONTROL_ISSUE\s*=\s*(\d+)/g,
  /\$IssueNumber\s*=\s*(\d+)/g,
  /--issue[= ](\d+)/g,
];

function bindings(text) {
  const found = [];
  const lines = text.split('\n');
  lines.forEach((line, i) => {
    const code = line.trim();
    // Comments are history, not routing.
    if (/^(\/\/|\*|\/\*|#|<#)/.test(code)) return;
    for (const re of ISSUE_BINDINGS) for (const m of line.matchAll(re)) found.push({ n: Number(m[1]), line: code, at: i + 1 });
  });
  return found;
}

/** Tracked scripts that run: no tests, no fixtures, no recorded data. */
function liveScripts() {
  const out = execFileSync('git', ['ls-files', '-z', 'scripts', '.github'], { encoding: 'utf8' });
  return out.split('\0').filter(Boolean).filter((f) =>
    /\.(mjs|cjs|js|ts|ps1|psm1|sh|py|ya?ml)$/.test(f)
    && !/(^|\/)(tests?|fixtures|__tests__|research)\//.test(f)
    && !/\.(spec|test)\.[cm]?[jt]s$/.test(f)
    && !/_test\.py$|(^|\/)test_[^/]*\.py$/.test(f)
    && f !== 'scripts/agent-control/negative-controls.yaml');
}

test('events.mjs names the active control room, #273 (D-319 / Q69)', () => {
  assert.equal(events.ACTIVE_CONTROL_ISSUE, ACTIVE);
});

test('normalizeEvent wakes on a control-room comment on #273 and ignores the archived #80', () => {
  const at = (n) => events.normalizeEvent('issue_comment', {
    issue: { number: n },
    action: 'created',
    comment: { id: 9001, body: 'message_id: X\nmessage_type: RETURN\npacket_id: P\nstate: PROVING\nhealth: GREEN', html_url: 'https://example/x', user: { login: 'SaCH-PRO' } },
  });
  const active = at(ACTIVE);
  assert.equal(active.actionable, true, JSON.stringify(active));
  assert.equal(active.kind, 'RETURN');
  const archived = at(ARCHIVED);
  assert.equal(archived.actionable, false);
  assert.equal(archived.detail, 'not the control issue');
});

test('the autopilot normalize-event job admits issue_comment events from #273, not #80', () => {
  const job = parseYaml(read(AUTOPILOT)).jobs['normalize-event'];
  assert.match(job.if, new RegExp(`github\\.event\\.issue\\.number == ${ACTIVE}\\b`));
  assert.doesNotMatch(job.if, new RegExp(`== ${ARCHIVED}\\b`));
});

test('every workflow routes issue events and github-script issue calls to the active control room only', () => {
  const wrong = [];
  for (const file of workflowFiles()) {
    for (const b of bindings(read(file))) if (b.n === ARCHIVED) wrong.push(`${file}:${b.at}: ${b.line}`);
  }
  assert.deepEqual(wrong, [], 'a workflow still routes control-room events to the archived #80');
});

test('the ledger file parses, is strictly increasing, and its last entry is the active issue', () => {
  const doc = JSON.parse(read(LEDGER_FILE));
  assert.ok(Array.isArray(doc.ledger) && doc.ledger.length > 0, 'a non-empty ledger');
  for (const n of doc.ledger) assert.ok(Number.isSafeInteger(n) && n > 0, `issue ${n} is a positive integer`);
  for (let i = 1; i < doc.ledger.length; i += 1) assert.ok(doc.ledger[i] > doc.ledger[i - 1], 'oldest first, no repeats');
  assert.deepEqual(doc.ledger.slice(0, 2), [ARCHIVED, ACTIVE], 'the archived #80, then #273');
  assert.equal(doc.ledger.at(-1), ACTIVE);
  assert.equal(doc.ledger.at(-1), events.ACTIVE_CONTROL_ISSUE, 'events.mjs reads the active issue from the ledger');
});

test('events.mjs exports no CONTROL_ISSUE: the archived-only constant is gone', () => {
  assert.equal('CONTROL_ISSUE' in events, false);
  assert.equal('CONTROL_ISSUE' in events.default, false);
});

test('no live script binds a control-room issue number; it reads the ledger', () => {
  const ledger = JSON.parse(read(LEDGER_FILE)).ledger;
  const found = [];
  for (const file of liveScripts()) {
    if (file.startsWith(`${WORKFLOWS}/`)) continue;
    for (const b of bindings(read(file))) if (ledger.includes(b.n)) found.push(`${file}:${b.at}: ${b.line}`);
  }
  assert.deepEqual(found, [], 'a script binds a control-room issue; read scripts/agent-control/control-room.json instead');
});

test('every workflow control-room literal is the active issue, the last ledger entry', () => {
  const ledger = JSON.parse(read(LEDGER_FILE)).ledger;
  const literals = [];
  for (const file of workflowFiles()) for (const b of bindings(read(file))) if (ledger.includes(b.n)) literals.push({ file, ...b });
  assert.ok(literals.length > 0, 'the census sees the workflow literals (not vacuous)');
  const stale = literals.filter((b) => b.n !== ledger.at(-1)).map((b) => `${b.file}:${b.at}: ${b.line}`);
  assert.deepEqual(stale, [], 'a workflow literal names a control-room issue other than the active one; update it with the ledger');
});

test('negative controls: the scan finds each way of routing to #80', () => {
  const cases = {
    'an Actions filter': "    if: github.event_name != 'pull_request' && (github.event_name != 'issue_comment' || github.event.issue.number == 80)",
    'a github-script call': '            await github.rest.issues.createComment({ owner, repo, issue_number: 80, body });',
    'a REST path': "  const pages = run(['api', `repos/${repository}/issues/80/comments`]);",
    'a strict comparison': "  if (payload.issue?.number === 80) return wake();",
    'a constant': 'export const CONTROL_ISSUE = 80;',
    'a PowerShell default': '  [int]$IssueNumber = 80,',
  };
  for (const [how, line] of Object.entries(cases)) {
    assert.ok(bindings(line).some((b) => b.n === ARCHIVED), how);
    assert.ok(!bindings(line.replace(/80/, String(ACTIVE))).some((b) => b.n === ARCHIVED), `${how}: the active issue is not flagged`);
  }
  assert.deepEqual(bindings('# Reconciliation reads #80 (issues)'), [], 'a comment is history, not routing');
  assert.deepEqual(bindings('html_url: https://github.com/o/r/issues/80#issuecomment-1'), [], 'a recorded comment URL is evidence, not routing');
});

