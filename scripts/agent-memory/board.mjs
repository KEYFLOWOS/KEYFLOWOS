#!/usr/bin/env node
// Deterministic V1 board (BOARD-REFRESH). Same inputs, same bytes, every time: no clock, no git log.
//
// Reads docs/reconstruction/WORK-LEDGER.json (work in flight, follow-ups, owner questions),
// docs/reconstruction/handoff/V1-STATUS.json (run status.mjs first), docs/reconstruction/PROGRAMME-PLAN-001.json and
// scripts/agent-control/control-room.json (the active control-room issue is its last entry). Writes
// docs/reconstruction/handoff/BOARD.md, which is not yet copied onto branch coord/board (programme-status.mjs still parses the hand-kept board there).
//
//   node scripts/agent-memory/board.mjs            write BOARD.md
//   node scripts/agent-memory/board.mjs --stdout   print it, write nothing
//   node scripts/agent-memory/board.mjs --check    exit 1 when the BOARD.md on disk is not what the inputs give
//
// Fails closed (exit 1, nothing written) on any ledger error next.mjs --check reports, on an in-flight stage or
// party, follow-up status or owner-question status it does not know, on a malformed control-room.json, and when the
// rendered board would carry an e-mail or an IP address (the repo is public).
import { readFileSync, writeFileSync, existsSync, realpathSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { mdCell, publicLeaks } from './lib.mjs';
import { buildNext, validateLedger, ledgerKnownIds, externalIdErrors, STAGES, PARTIES, LEDGER_PATH, V1_STATUS_PATH, PROGRAMME_PLAN_PATH } from './next.mjs';
import { parseLedger, loadLedger, activeIssue } from '../agent-control/lib/control-room.mjs';

export { LEDGER_PATH };
export const CONTROL_ROOM_PATH = 'scripts/agent-control/control-room.json';
export const BOARD_OUT_MD = 'docs/reconstruction/handoff/BOARD.md';

export const FOLLOW_UP_STATUSES = ['todo', 'in-progress', 'done'];
export const OWNER_QUESTION_STATUSES = ['open', 'answered'];
const CLOSED_STAGES = new Set(['merged', 'deployed', 'done']);
const PRIORITY_RANK = { P0: 0, P1: 1, P2: 2, P3: 3 };
const rank = (p) => PRIORITY_RANK[p] ?? 9;
// Code-point order, never locale order: the same bytes on every machine.
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const byId = (a, b) => cmp(a.id, b.id);
const openOrder = (a, b) => rank(a.priority) - rank(b.priority) || cmp(a.since ?? '', b.since ?? '') || byId(a, b);
const PARTY_NAMES = { claude: 'Claude lane', antigravity: 'Antigravity (server lane)', owner: 'Owner', pc: 'PC session (owner computer)' };

/** The active control-room issue named by a control-room.json file (its last ledger entry). */
export function readControlRoomIssue(file) {
  return activeIssue(loadLedger(file));
}

/** Every input rule the board relies on; empty means valid. */
export function boardInputErrors({ ledger, v1Status, plan }) {
  const errors = validateLedger(ledger, { knownIds: ledgerKnownIds(v1Status, plan) });
  for (const e of externalIdErrors(plan)) errors.push(`PROGRAMME-PLAN-001.json external_ids: ${e}`);
  for (const f of ledger.follow_ups ?? []) {
    if (!FOLLOW_UP_STATUSES.includes(f.status)) errors.push(`${f.id}: unknown status "${f.status}"`);
  }
  for (const q of ledger.owner_queue ?? []) {
    if (!OWNER_QUESTION_STATUSES.includes(q.status)) errors.push(`${q.id}: unknown status "${q.status}"`);
  }
  // A branch or head is shown verbatim in a code span; a backtick would end it early.
  for (const it of ledger.in_flight ?? []) {
    if (/`/.test(`${it.branch ?? ''}${it.head ?? ''}`)) errors.push(`${it.id}: backtick in branch or head`);
  }
  const sha = v1Status._generated?.main_sha;
  if (typeof sha !== 'string' || !/^[0-9a-f]{7,40}$/.test(sha)) errors.push('V1-STATUS.json: _generated.main_sha missing or not a sha (run status.mjs)');
  return errors;
}

/** The board model. Throws on any input error: an unrecognised row is never rendered as if it were known. */
export function buildBoard({ ledger, v1Status, plan, controlRoom }) {
  const issues = parseLedger(controlRoom);
  const errors = boardInputErrors({ ledger, v1Status, plan });
  if (errors.length) throw new Error(`WORK-LEDGER.json: ${errors.length} error(s): ${errors.join('; ')}`);

  const inFlight = ledger.in_flight ?? [];
  const open = inFlight.filter((it) => !CLOSED_STAGES.has(it.stage)).sort(openOrder);
  const ledgerIds = new Set(inFlight.map((it) => it.id));
  const openIds = new Set(open.map((it) => it.id));
  // A blocker holds a row while it is an open ledger row, or, outside the ledger, while neither plan nor the plan's
  // external_ids records it done (an id next.mjs knows as todo or open is shown, not hidden).
  const doneElsewhere = new Set([
    ...v1Status.packets.filter((p) => p.status === 'done').map((p) => p.id),
    ...(plan.packets ?? []).filter((p) => p.status === 'done').map((p) => p.id),
    ...Object.entries(plan.external_ids ?? {}).filter(([, r]) => r?.status === 'done').map(([id]) => id),
  ]);
  const holds = (b) => openIds.has(b) || (!ledgerIds.has(b) && !doneElsewhere.has(b));
  const closed = inFlight.filter((it) => CLOSED_STAGES.has(it.stage)).sort((a, b) => cmp(b.since ?? '', a.since ?? '') || byId(a, b));
  const next = buildNext({ ledger, v1Status, plan });
  const laneToParty = ledger._about?.lane_to_party ?? {};
  const wip = ledger._about?.wip_limits ?? {};
  const active = {};
  for (const it of open) if (['claimed', 'red', 'fix'].includes(it.stage)) active[it.party] = (active[it.party] ?? 0) + 1;

  const ownerOpen = (ledger.owner_queue ?? []).filter((q) => q.status === 'open')
    .sort((a, b) => ((b.blocking ?? []).length > 0) - ((a.blocking ?? []).length > 0) || byId(a, b));
  const heldByOwner = new Map();
  for (const q of ownerOpen) {
    for (const target of q.blocking ?? []) {
      const list = heldByOwner.get(target) ?? [];
      if (!list.includes(q.id)) list.push(q.id);
      heldByOwner.set(target, list);
    }
  }
  for (const list of heldByOwner.values()) list.sort(cmp);

  const row = (it) => ({
    id: it.id,
    title: `${it.title ?? ''}${(it.aliases ?? []).length ? ` (also ${it.aliases.join(', ')})` : ''}`,
    lane: it.lane ?? '',
    priority: it.priority ?? '',
    party: it.party,
    stage: it.stage,
    waiting_on: it.waiting_on,
    blocked_by: (it.blocked_by ?? []).filter(holds),
    owner_questions: heldByOwner.get(it.id) ?? [],
    branch: it.branch ?? null,
    head: it.head ?? null,
    next_action: it.next_action ?? '',
    last_evidence: (it.evidence ?? []).at(-1) ?? '',
  });
  const followUps = [...(ledger.follow_ups ?? [])].sort((a, b) => rank(a.priority) - rank(b.priority) || byId(a, b));

  return {
    _generated: { by: 'scripts/agent-memory/board.mjs', v1_main_sha: v1Status._generated.main_sha },
    control_room: activeIssue(issues),
    lanes: PARTIES.map((p) => ({
      party: p,
      lanes: Object.keys(laneToParty).filter((l) => laneToParty[l] === p).sort(cmp),
      wip_limit: wip[p] ?? null,
      active: active[p] ?? 0,
      now: next.actions[p].now.map((x) => x.id),
      blocked: next.actions[p].blocked.map((x) => `${x.id} (on ${x.blocked_by.join(', ')})`),
    })),
    merge_queue: open.filter((it) => it.stage === 'queued').map(row),
    open: open.map(row),
    closed: closed.map(row),
    follow_ups: followUps.map((f) => ({
      id: f.id,
      title: f.title ?? '',
      lane: f.lane ?? '',
      size: f.size ?? '',
      priority: f.priority ?? '',
      status: f.status,
      owner_questions: heldByOwner.get(f.id) ?? [],
      rnd: f.rnd?.state ?? '',
      source: f.source ?? '',
    })),
    owner_open: ownerOpen.map((q) => ({ id: q.id, question: q.question ?? '', default: q.default ?? '', blocking: q.blocking ?? [] })),
    counts: {
      open: open.length,
      closed: closed.length,
      follow_ups: Object.fromEntries(FOLLOW_UP_STATUSES.map((s) => [s, followUps.filter((f) => f.status === s).length])),
      owner_open: ownerOpen.length,
      owner_answered: (ledger.owner_queue ?? []).filter((q) => q.status === 'answered').length,
    },
  };
}

const table = (head, rows) => [`| ${head.join(' | ')} |`, `| ${head.map(() => '---').join(' | ')} |`, ...rows.map((r) => `| ${r.map(mdCell).join(' | ')} |`)];
const code = (s) => (s ? `\`${String(s).replace(/`/g, '')}\`` : '');
const branchCell = (r) => (r.branch ? `${code(r.branch)}${r.head ? ` @ ${code(r.head)}` : ''}` : '');
const waitsCell = (r) => [
  r.waiting_on,
  r.blocked_by.length ? `after ${r.blocked_by.join(', ')}` : '',
  r.owner_questions?.length ? `held by ${r.owner_questions.join(', ')}` : '',
].filter(Boolean).join('; ');
const followUpStatusCell = (f) =>
  f.status !== 'done' && f.owner_questions?.length
    ? `${f.status} (held by ${f.owner_questions.join(', ')})`
    : f.status;

/** BOARD.md text. Throws when the text would carry an e-mail or an IP address (public repo, D-24). */
export function renderBoardMd(b) {
  const room = `#${b.control_room}`;
  const L = [
    '# V1 board (generated from the ledger)',
    '',
    `Generated by \`${b._generated.by}\` from \`${LEDGER_PATH}\`, V1-STATUS.json (main \`${String(b._generated.v1_main_sha).slice(0, 8)}\`), PROGRAMME-PLAN-001.json and \`${CONTROL_ROOM_PATH}\`. **Do not edit this file**: change the ledger on main (in the same commit as the evidence), and re-run the generator. **Do not copy it onto \`coord/board\` yet**: \`programme-status.mjs\` still parses the hand-kept board there (FU-BOARD-PROGRAMME-STATUS-SOURCE).`,
    '',
    '**One owner per row.** This is the one place that says who does what next. It is not the plan of record: that is',
    '`docs/reconstruction/V1-PLAN-RECUT.json` and `docs/reconstruction/PROGRAMME-PLAN-001.json`, under the rulings. The',
    'checklists each row follows are in `docs/development/agent-memory/CHECKLISTS.md`.',
    '',
    `In flight: ${b.counts.open} open, ${b.counts.closed} closed. Follow-ups: ${FOLLOW_UP_STATUSES.map((s) => `${b.counts.follow_ups[s]} ${s}`).join(', ')}. Owner questions: ${b.counts.owner_open} open, ${b.counts.owner_answered} answered.`,
    '',
    '## How lanes work together',
    '',
    `- **Control room.** Issue ${room} (the last entry of \`${CONTROL_ROOM_PATH}\`; earlier rooms there are archived and read-only).`,
    `- **Taking a row.** Post a CLAIM on ${room}, then record the claim in the ledger (party, stage \`claimed\`). If two lanes claim the same row, the earlier CLAIM comment wins.`,
    `- **Messages on ${room}.** Each one starts with its type in bold and names the row id.`,
    '',
    ...table(['Type', 'When'], [
      ['**CLAIM**', 'Taking a row'],
      ['**DELEGATE**', "The owner, or a lane with the owner's go, gives a row to a lane. The receiver ACKs it"],
      ['**HANDOFF**', 'Stopping; the next step is in the row'],
      ['**RETURN**', 'A packet is done'],
      ['**PROGRESS**', 'A wave or merge step is done'],
      ['**BLOCKED**', 'Waiting on the owner or another row'],
      ['**REVIEW**', 'A finding, including advisory ones'],
    ]),
    '',
    '- **Every session starts with CHECKLISTS A**, and ends with E if it may not come back.',
    `- **Stages:** ${STAGES.map(code).join(', ')}. **Parties:** ${PARTIES.map(code).join(', ')}. A row is open until it is merged, deployed or done.`,
    '',
    '## Lanes and work, in order',
    '',
    'Lanes, WIP limit and Active are by party (who does the work): Active counts its rows at claimed, red or fix against the limit. The two work columns are by waiting_on (who must act next), as `next.mjs` orders them: priority, then the date the row entered the ledger, then id.',
    '',
    ...table(['Party', 'Lanes', 'WIP limit', 'Active', 'Waiting on this party, in order', 'Blocked, waiting on this party'], b.lanes.map((l) => [
      PARTY_NAMES[l.party] ?? l.party, l.lanes.join(', '), l.wip_limit ?? '', String(l.active),
      l.now.map((id, i) => `${i + 1}. ${id}`).join(' '), l.blocked.join('; '),
    ])),
    '',
    `## Merge order (one at a time, CI green at the exact head)`,
    '',
  ];
  if (b.merge_queue.length) {
    L.push(...table(['#', 'Row', 'Branch', 'Owner', 'Waits on', 'Evidence', 'Next step'], b.merge_queue.map((r, i) => [
      String(i + 1), r.id, branchCell(r), r.party, waitsCell(r), r.last_evidence, r.next_action,
    ])));
  } else L.push('Nothing queued.');
  L.push('', '## Packets and tasks in flight', '');
  if (b.open.length) {
    L.push(...table(['Row', 'Item', 'Lane', 'Priority', 'Owner', 'Stage', 'Waits on', 'Branch', 'Next step'], b.open.map((r) => [
      r.id, r.title, r.lane, r.priority, r.party, r.stage, waitsCell(r), branchCell(r), r.next_action,
    ])));
  } else L.push('Nothing in flight.');
  L.push('', '## Closed (merged, deployed or done)', '', 'Newest first by the date the row entered the ledger (`since`), then id. The last evidence entry names the PR or merge.', '');
  if (b.closed.length) {
    L.push(...table(['Row', 'Item', 'Lane', 'Owner', 'Stage', 'Branch', 'Evidence'], b.closed.map((r) => [
      r.id, r.title, r.lane, r.party, r.stage, branchCell(r), r.last_evidence,
    ])));
  } else L.push('None.');
  L.push('', '## Owner questions open', '', 'Questions that block work first. Answered questions stay in the ledger.', '');
  if (b.owner_open.length) {
    L.push(...table(['Question', 'What', 'Default', 'Blocks'], b.owner_open.map((q) => [q.id, q.question, q.default, q.blocking.join(', ')])));
  } else L.push('None.');
  L.push('', '## Follow-ups', '', 'A follow-up is offered for building only once its R&D is done (D-398). Priority, then id.', '');
  if (b.follow_ups.length) {
    L.push(...table(['Follow-up', 'Item', 'Lane', 'Size', 'Priority', 'Status', 'R&D', 'Source'], b.follow_ups.map((f) => [
      f.id, f.title, f.lane, f.size, f.priority, followUpStatusCell(f), f.rnd, f.source,
    ])));
  } else L.push('None.');
  L.push('');
  const md = L.join('\n');
  const leaks = publicLeaks(md);
  if (leaks.length) throw new Error(`BOARD.md would carry ${leaks.map((x) => `an ${x.kind} on line ${x.line}`).join(', ')}; fix the ledger (public repo, D-24)`);
  return md;
}

const FLAGS = new Set(['--check', '--stdout']);

function main() {
  const args = process.argv.slice(2);
  for (const a of args) {
    if (!FLAGS.has(a)) {
      console.error(`unknown argument: ${a}\nusage: node scripts/agent-memory/board.mjs [--check | --stdout]`);
      process.exit(2);
    }
  }
  const root = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
  const read = (p) => JSON.parse(readFileSync(join(root, p), 'utf8').replace(/^\uFEFF/, ''));
  let md;
  try {
    md = renderBoardMd(buildBoard({
      ledger: read(LEDGER_PATH),
      v1Status: read(V1_STATUS_PATH),
      plan: read(PROGRAMME_PLAN_PATH),
      controlRoom: read(CONTROL_ROOM_PATH),
    }));
  } catch (e) {
    console.error(`board: ${e.message}`);
    process.exit(1);
  }
  if (args.includes('--stdout')) { process.stdout.write(md); return; }
  const out = join(root, BOARD_OUT_MD);
  if (args.includes('--check')) {
    const current = existsSync(out) && readFileSync(out, 'utf8') === md;
    console.log(`${BOARD_OUT_MD}: ${current ? 'current' : 'STALE: run node scripts/agent-memory/board.mjs'}`);
    if (!current) process.exit(1);
    return;
  }
  writeFileSync(out, md);
  console.log(`board: ${BOARD_OUT_MD} written`);
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) main();
