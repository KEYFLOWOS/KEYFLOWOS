#!/usr/bin/env node
// Deterministic next actions for every party (D-391). Same inputs, same output, every time.
//
// Reads docs/reconstruction/WORK-LEDGER.json (work in flight, follow-ups, owner questions),
// docs/reconstruction/handoff/V1-STATUS.json (run status.mjs first) and
// docs/reconstruction/PROGRAMME-PLAN-001.json. Writes docs/reconstruction/handoff/NEXT.md and NEXT.json.
//
//   node scripts/agent-memory/next.mjs            write both files
//   node scripts/agent-memory/next.mjs --stdout   print the Markdown, write nothing
//   node scripts/agent-memory/next.mjs --check    validate the ledger (and the plan's external_ids) only; exit 1 on any error
import { readFileSync, writeFileSync, realpathSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

export const LEDGER_PATH = 'docs/reconstruction/WORK-LEDGER.json';
export const V1_STATUS_PATH = 'docs/reconstruction/handoff/V1-STATUS.json';
export const PROGRAMME_PLAN_PATH = 'docs/reconstruction/PROGRAMME-PLAN-001.json';
export const OUT_JSON = 'docs/reconstruction/handoff/NEXT.json';
export const OUT_MD = 'docs/reconstruction/handoff/NEXT.md';

export const STAGES = ['ready', 'claimed', 'red', 'fix', 'returned', 'review', 'changes_requested', 'queued', 'merged', 'deployed', 'done'];
export const PARTIES = ['claude', 'antigravity', 'owner', 'pc'];
export const CLOSED_STAGES = new Set(['merged', 'deployed', 'done']);
const PRIORITY_RANK = { P0: 0, P1: 1, P2: 2, P3: 3 };
const TRACK_RANK = { launch: 0, 'follow-on': 1 };
const rank = (p) => PRIORITY_RANK[p] ?? 9;
const byId = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/**
 * Ids a ledger item's blocked_by may name besides other ledger items: v1 packets, PROGRAMME-PLAN-001 packets and the
 * plan's external_ids (dependencies tracked outside both plans, Rule A5).
 */
export function ledgerKnownIds(v1Status, plan) {
  return new Set([...v1Status.packets.map((p) => p.id), ...plan.packets.map((p) => p.id), ...Object.keys(plan.external_ids ?? {})]);
}

/** Every rule the ledger must satisfy. Returns a list of error strings; empty means valid. */
export function validateLedger(ledger, { knownIds = new Set() } = {}) {
  const errors = [];
  const seen = new Set();
  const all = [...(ledger.in_flight ?? []), ...(ledger.follow_ups ?? []), ...(ledger.owner_queue ?? [])];
  for (const it of all) {
    if (!it.id) errors.push('an entry has no id');
    else if (seen.has(it.id)) errors.push(`duplicate id ${it.id}`);
    seen.add(it.id);
  }
  for (const it of ledger.in_flight ?? []) {
    if (!STAGES.includes(it.stage)) errors.push(`${it.id}: unknown stage "${it.stage}"`);
    if (!PARTIES.includes(it.party)) errors.push(`${it.id}: unknown party "${it.party}"`);
    if (!PARTIES.includes(it.waiting_on)) errors.push(`${it.id}: unknown waiting_on "${it.waiting_on}"`);
    if (!it.next_action && !CLOSED_STAGES.has(it.stage)) errors.push(`${it.id}: open item with no next_action`);
    if (['returned', 'review', 'changes_requested', 'queued'].includes(it.stage) && !(it.branch && it.head)) {
      errors.push(`${it.id}: stage ${it.stage} needs branch and head`);
    }
    if (['changes_requested', 'queued', 'merged', 'deployed'].includes(it.stage) && !(it.evidence ?? []).length) {
      errors.push(`${it.id}: stage ${it.stage} needs evidence`);
    }
    for (const b of it.blocked_by ?? []) if (!seen.has(b) && !knownIds.has(b)) errors.push(`${it.id}: blocked_by unknown id ${b}`);
  }
  for (const f of ledger.follow_ups ?? []) {
    if (f.rnd?.state === 'done' && !(f.rnd.record && f.rnd.recommendation)) errors.push(`${f.id}: R&D marked done without a record and a recommendation`);
  }
  for (const q of ledger.owner_queue ?? []) {
    for (const b of q.blocking ?? []) if (!seen.has(b) && !knownIds.has(b)) errors.push(`${q.id}: blocking unknown id ${b}`);
  }
  return errors;
}

/**
 * Rule A5 (HB-PLAN-TRUTH): PROGRAMME-PLAN-001's `external_ids` maps every dependency id that is in neither plan
 * (wave or board ids, coarse V2 stage ids, IA-012, KEY-SEC rows) to { status: done | open, evidence, what }.
 * A done id needs evidence (its merge); an open id holds its dependents without being a plan error.
 */
export const EXTERNAL_STATUSES = ['done', 'open'];
const COMMIT_SHA_RE = /\b[0-9a-f]{7,40}\b/g;

/**
 * Returns a predicate checking whether a commit SHA is an ancestor of `ref` (defaults to origin/main,
 * falling back to HEAD). On shallow clones where full history is absent, returns null so callers can
 * skip ancestry checks without false failures.
 */
export function createMainAncestorChecker(root, ref = null) {
  try {
    const shallow = execFileSync('git', ['rev-parse', '--is-shallow-repository'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    if (shallow === 'true') return null;
  } catch {
    return null;
  }
  let target = ref;
  if (!target) {
    for (const cand of ['origin/main', 'main', 'HEAD']) {
      try {
        execFileSync('git', ['rev-parse', '--verify', `${cand}^{commit}`], { cwd: root, stdio: ['ignore', 'ignore', 'ignore'] });
        target = cand;
        break;
      } catch {
        // try next ref
      }
    }
  }
  if (!target) return null;
  const cache = new Map();
  return (sha) => {
    if (cache.has(sha)) return cache.get(sha);
    let ok = false;
    try {
      execFileSync('git', ['merge-base', '--is-ancestor', sha, target], { cwd: root, stdio: ['ignore', 'ignore', 'ignore'] });
      ok = true;
    } catch {
      ok = false;
    }
    cache.set(sha, ok);
    return ok;
  };
}

export function externalIdErrors(plan, { isOnMain } = {}) {
  const errors = [];
  const planIds = new Set((plan.packets ?? []).map((p) => p.id));
  for (const [id, rec] of Object.entries(plan.external_ids ?? {})) {
    if (planIds.has(id)) errors.push(`${id}: is a plan packet, not an external id`);
    if (!EXTERNAL_STATUSES.includes(rec?.status)) errors.push(`${id}: unknown status "${rec?.status}"`);
    else if (rec.status === 'done') {
      const evidence = rec.evidence ?? [];
      if (!evidence.length) {
        errors.push(`${id}: done with no evidence`);
      } else if (typeof isOnMain === 'function') {
        const shas = [];
        for (const item of evidence) {
          for (const m of String(item).matchAll(COMMIT_SHA_RE)) shas.push(m[0]);
        }
        if (shas.length === 0) {
          errors.push(`${id}: done evidence cites no commit SHA verifiable on main`);
        } else {
          for (const sha of shas) {
            if (!isOnMain(sha)) errors.push(`${id}: cited commit SHA ${sha} is not on main`);
          }
        }
      }
    }
  }
  return errors;
}

/** Ordered actions per party, the owner's queue, and what each lane pulls next when it has room. */
export function buildNext({ ledger, v1Status, plan }) {
  const lanes = ledger._about?.lane_to_party ?? {};
  const wip = ledger._about?.wip_limits ?? {};
  const open = (ledger.in_flight ?? []).filter((it) => !CLOSED_STAGES.has(it.stage));
  const closed = (ledger.in_flight ?? []).filter((it) => CLOSED_STAGES.has(it.stage));
  const openIds = new Set(open.map((it) => it.id));
  // FU-PLAN-EXTERNAL-ID-EVIDENCE: an open external_id in blocked_by blocks the item until marked done.
  const openExternalIds = new Set(
    Object.entries(plan.external_ids ?? {})
      .filter(([, rec]) => rec?.status !== 'done')
      .map(([id]) => id),
  );
  const blockingIds = new Set([...openIds, ...openExternalIds]);
  const takenIds = new Set(open.flatMap((it) => [it.id, ...(it.aliases ?? [])]));
  const closedLedgerIds = new Set(closed.flatMap((it) => [it.id, ...(it.aliases ?? [])]));
  const isBlocked = (it) => (it.blocked_by ?? []).some((b) => blockingIds.has(b));
  const order = (a, b) => rank(a.priority) - rank(b.priority) || (a.since ?? '').localeCompare(b.since ?? '') || byId(a, b);

  const actions = {};
  for (const p of PARTIES) {
    const mine = open.filter((it) => it.waiting_on === p).sort(order);
    actions[p] = {
      now: mine.filter((it) => !isBlocked(it)).map((it) => ({ id: it.id, priority: it.priority, stage: it.stage, next_action: it.next_action })),
      blocked: mine.filter(isBlocked).map((it) => ({ id: it.id, blocked_by: (it.blocked_by ?? []).filter((b) => blockingIds.has(b)) })),
    };
  }

  const ownerOpen = (ledger.owner_queue ?? []).filter((q) => q.status !== 'answered');
  const blockingQ = ownerOpen.filter((q) => (q.blocking ?? []).length).sort(byId);
  const otherQ = ownerOpen.filter((q) => !(q.blocking ?? []).length).sort(byId);
  const owner = {
    blocking: blockingQ.map((q) => ({ id: q.id, blocks: q.blocking, default: q.default ?? null })),
    on_default: otherQ.filter((q) => q.default).map((q) => q.id),
    no_default: otherQ.filter((q) => !q.default).map((q) => q.id),
  };

  // Pull lists: what a party starts next when its active count is below its limit.
  const active = {};
  for (const it of open) if (['claimed', 'red', 'fix'].includes(it.stage)) active[it.party] = (active[it.party] ?? 0) + 1;
  const v1Done = new Set(v1Status.packets.filter((p) => p.status === 'done').map((p) => p.id));
  const planDone = new Set(plan.packets.filter((p) => p.status === 'done').map((p) => p.id));
  const external = plan.external_ids ?? {};
  const done = (id) => v1Done.has(id) || planDone.has(id) || external[id]?.status === 'done';
  const candidates = [];
  for (const r of v1Status.ready ?? []) {
    // FU-NEXT-MERGED-UNCOUNTED-READY: do not re-offer a v1 ready packet already named by a closed ledger row.
    if (closedLedgerIds.has(r.id)) continue;
    candidates.push({ id: r.id, source: 'v1', lane: r.lane, priority: r.priority, k1: TRACK_RANK[r.track] ?? 2, k2: -(r.unblocks ?? 0), k3: r.step ?? 0 });
  }
  // D-398: a follow-up is offered for building only once its R&D is done.
  const needsRnd = {};
  for (const f of ledger.follow_ups ?? []) {
    if (f.status === 'todo' && f.rnd && f.rnd.state !== 'done') {
      (needsRnd[f.rnd.cluster ?? 'unclustered'] ??= []).push({ id: f.id, priority: f.priority, state: f.rnd.state });
      continue;
    }
    if (f.status === 'todo') candidates.push({ id: f.id, source: 'follow-up', lane: f.lane, priority: f.priority, k1: 1, k2: 0, k3: 0, title: f.title });
  }
  const knownIds = new Set([...v1Status.packets.map((p) => p.id), ...plan.packets.map((p) => p.id), ...Object.keys(external)]);
  const unresolvable = [];
  for (const p of plan.packets) {
    if (p.status !== 'todo' || p.confidence !== 'firm' || p.kind === 'decision') continue;
    const unknown = (p.depends_on ?? []).filter((d) => !knownIds.has(d));
    if (unknown.length) { unresolvable.push({ id: p.id, unknown_deps: unknown }); continue; }
    if (!(p.depends_on ?? []).every(done)) continue;
    candidates.push({ id: p.id, source: `phase-${p.phase}`, lane: p.lane, priority: p.priority, k1: 2, k2: 0, k3: p.phase });
  }
  const seenC = new Set();
  const pull = {};
  for (const c of candidates
    .filter((c) => !takenIds.has(c.id))
    .sort((a, b) => a.k1 - b.k1 || rank(a.priority) - rank(b.priority) || a.k2 - b.k2 || a.k3 - b.k3 || byId(a, b))) {
    if (seenC.has(c.id)) continue;
    seenC.add(c.id);
    const party = lanes[c.lane] ?? 'claude';
    (pull[party] ??= []).push({ id: c.id, lane: c.lane, priority: c.priority, source: c.source, ...(c.title ? { title: c.title } : {}) });
  }
  const capacity = {};
  for (const p of ['claude', 'antigravity']) capacity[p] = Math.max(0, (wip[p] ?? 3) - (active[p] ?? 0));

  return {
    _generated: { by: 'scripts/agent-memory/next.mjs', v1_main_sha: v1Status._generated?.main_sha ?? null },
    actions,
    owner,
    capacity,
    pull: Object.fromEntries(Object.entries(pull).map(([k, v]) => [k, v.slice(0, 15)])),
    rnd_needed: Object.fromEntries(Object.entries(needsRnd).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => [k, v.sort((x, y) => rank(x.priority) - rank(y.priority) || byId(x, y))])),
    // Firm packets that can never start: a dependency names an id that is in neither plan (fix the plan).
    unresolvable: unresolvable.sort(byId),
    counts: { in_flight_open: open.length, follow_ups_todo: (ledger.follow_ups ?? []).filter((f) => f.status === 'todo').length, owner_open: ownerOpen.length },
  };
}

export function renderNextMd(n) {
  const L = ['# Next actions (generated)', '', `Generated by \`${n._generated.by}\` from WORK-LEDGER.json, V1-STATUS.json (main \`${String(n._generated.v1_main_sha).slice(0, 8)}\`) and PROGRAMME-PLAN-001.json. Do not edit: change the ledger and re-run.`, ''];
  L.push(`Open in flight: ${n.counts.in_flight_open}. Follow-ups to do: ${n.counts.follow_ups_todo}. Owner questions open: ${n.counts.owner_open}.`, '');
  const names = { owner: 'Owner', pc: 'PC session (owner computer)', antigravity: 'Antigravity (server lane)', claude: 'Claude lane' };
  for (const p of ['owner', 'pc', 'antigravity', 'claude']) {
    L.push(`## ${names[p]}`, '');
    const a = n.actions[p];
    if (!a.now.length && !a.blocked.length) L.push('Nothing waiting.', '');
    a.now.forEach((x, i) => L.push(`${i + 1}. **${x.id}** (${x.priority}, ${x.stage}): ${x.next_action}`));
    if (a.blocked.length) L.push('', `Blocked: ${a.blocked.map((x) => `${x.id} (on ${x.blocked_by.join(', ')})`).join('; ')}`);
    if (p === 'owner') {
      if (n.owner.blocking.length) L.push('', 'Questions that block work:', ...n.owner.blocking.map((q) => `- **${q.id}** blocks ${q.blocks.join(', ')}${q.default ? ` (default: ${q.default})` : ''}`));
      L.push('', `On their default until ruled: ${n.owner.on_default.length}. With no default: ${n.owner.no_default.join(', ') || 'none'}.`);
    }
    if (n.pull[p]) {
      L.push('', `Starts next when there is room (capacity now ${n.capacity[p] ?? 0}):`);
      n.pull[p].slice(0, 8).forEach((x) => L.push(`- ${x.id} (${x.lane}, ${x.priority}, ${x.source})${x.title ? `: ${x.title}` : ''}`));
    }
    L.push('');
  }
  const rndClusters = Object.entries(n.rnd_needed ?? {});
  if (rndClusters.length) {
    L.push('## R&D before building (D-398)', '', 'These gaps are not offered for building until their R&D record is done: root cause, prior art inside and outside the repo, options, a recommendation with a failing test first, and a guard that stops the class coming back.', '');
    rndClusters.forEach(([c, items]) => L.push(`- **${c}** (${items.length}): ${items.map((x) => `${x.id} ${x.priority}`).join(', ')}`));
    L.push('');
  }
  if (n.unresolvable?.length) {
    L.push('## Plan errors: packets that can never start', '', 'A dependency names an id found in neither plan nor PROGRAMME-PLAN-001 `external_ids`. Correct the id or record it there (done with its merge, or open).', '');
    n.unresolvable.forEach((u) => L.push(`- ${u.id}: ${u.unknown_deps.join(', ')}`));
    L.push('');
  }
  return L.join('\n');
}

function main() {
  const args = process.argv.slice(2);
  const root = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
  const read = (p) => JSON.parse(readFileSync(join(root, p), 'utf8'));
  const ledger = read(LEDGER_PATH);
  const v1Status = read(V1_STATUS_PATH);
  const plan = read(PROGRAMME_PLAN_PATH);
  const knownIds = ledgerKnownIds(v1Status, plan);
  const errors = validateLedger(ledger, { knownIds });
  const isOnMain = createMainAncestorChecker(root);
  for (const e of externalIdErrors(plan, { isOnMain })) errors.push(`PROGRAMME-PLAN-001.json external_ids: ${e}`);
  if (errors.length) {
    console.error(`WORK-LEDGER.json or PROGRAMME-PLAN-001.json: ${errors.length} error(s)\n${errors.map((e) => `- ${e}`).join('\n')}`);
    process.exit(1);
  }
  if (args.includes('--check')) { console.log('WORK-LEDGER.json: valid'); return; }
  const n = buildNext({ ledger, v1Status, plan });
  const md = renderNextMd(n);
  if (args.includes('--stdout')) { process.stdout.write(md); return; }
  writeFileSync(join(root, OUT_JSON), `${JSON.stringify(n, null, 1)}\n`);
  writeFileSync(join(root, OUT_MD), md);
  console.log(`next: ${n.counts.in_flight_open} in flight, ${n.counts.owner_open} owner questions, capacity claude ${n.capacity.claude} antigravity ${n.capacity.antigravity}`);
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) main();
