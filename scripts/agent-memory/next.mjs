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
import { existsSync, readdirSync, readFileSync, writeFileSync, realpathSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { parseYaml } from '../agent-control/lib/yaml.mjs';
import {
  ALIAS_TOKEN_DENY,
  ALIAS_TOKEN_RE,
  CODE_TYPES,
  isRevertCommit,
  packetTrailers,
  planAliases,
  subjectNamesPacket,
  subjectType,
} from './lib.mjs';

export const LEDGER_PATH = 'docs/reconstruction/WORK-LEDGER.json';
export const V1_STATUS_PATH = 'docs/reconstruction/handoff/V1-STATUS.json';
export const V1_VERIFICATION_PATH = 'docs/reconstruction/handoff/V1-VERIFICATION.json';
export const PROGRAMME_PLAN_PATH = 'docs/reconstruction/PROGRAMME-PLAN-001.json';
export const WAVES_DIR = '.agent-control/waves';
export const OUT_JSON = 'docs/reconstruction/handoff/NEXT.json';
export const OUT_MD = 'docs/reconstruction/handoff/NEXT.md';

/**
 * Shrink-only baseline of pre-G-ALIAS-1 historical wave records whose packet token
 * never appeared in a plan or ledger row (and the 14 pre-OQ-ALIAS-02 docs waves before
 * `kind: "docs"` was introduced on v1-docs-p35; non-wave PRs may not edit `.agent-control/waves/`
 * per WRPF-6). Entries must be removed once resolved; never add new entries.
 */
export const LEGACY_UNRESOLVED_WAVE_PACKETS = {
  'v1-docs-p19.yaml': ['V1-DOCS-P19'],
  'v1-docs-p21.yaml': ['V1-DOCS-P21'],
  'v1-docs-p22.yaml': ['V1-DOCS-P22'],
  'v1-docs-p23.yaml': ['V1-DOCS-P23'],
  'v1-docs-p24.yaml': ['V1-DOCS-P24'],
  'v1-docs-p25.yaml': ['V1-DOCS-P25'],
  'v1-docs-p26.yaml': ['V1-DOCS-P26'],
  'v1-docs-p27.yaml': ['V1-DOCS-P27'],
  'v1-docs-p28.yaml': ['V1-DOCS-P28'],
  'v1-docs-p29.yaml': ['V1-DOCS-P29'],
  'v1-docs-p30.yaml': ['V1-DOCS-P30'],
  'v1-docs-p32.yaml': ['V1-DOCS-P32'],
  'v1-docs-p33.yaml': ['V1-DOCS-P33'],
  'v1-docs-p34.yaml': ['V1-DOCS-P34'],
  'v1-wave-m217.yaml': ['V1-DOCS-P20'],
  'v1-fu-dompurify-advisory.yaml': ['V1-FU-DOMPURIFY-ADVISORY'],
  'v1-p161.yaml': ['V1-P161-RR-KEY-SAFETY-POLICY'],
};

/**
 * Shrink-only baseline of pre-G-ALIAS-2 closed in-flight rows whose v1/follow-up closure
 * had not yet landed when FU-STATUS-ALIAS-GUARDS was added. All historical rows are now
 * reconciled on main; never add new entries (stale entries fail G-ALIAS-2).
 */
export const LEGACY_UNCLOSED_CLOSED_ROWS = {};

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

/** Read all committed `.agent-control/waves/*.yaml` records as `{ file, kind, packets }`. */
export function readWaveRecords(root) {
  const dir = join(root, WAVES_DIR);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith('.yaml'))
    .sort()
    .map((file) => {
      const doc = parseYaml(readFileSync(join(dir, file), 'utf8')) ?? {};
      return {
        file,
        kind: typeof doc.kind === 'string' ? doc.kind : 'code',
        packets: Array.isArray(doc.packets) ? doc.packets : [],
      };
    });
}

/**
 * Guard G-ALIAS-1 (RND-STATUS-ID-ALIAS section 6): every merged non-docs wave record's
 * `packets` entries must resolve to a v1 plan id, PROGRAMME-PLAN-001 packet id, external_ids
 * key, ledger in_flight row id/alias, or follow_ups id. Docs waves (`kind: docs`) are skipped
 * (D-404 / OQ-ALIAS-02). Stale entries in `acknowledgedWaves` also fail so the baseline only shrinks.
 */
export function wavePacketErrors(waves, { knownIds = new Set(), acknowledgedWaves = {} } = {}) {
  const errors = [];
  const waveByFile = new Map();
  for (const w of waves ?? []) {
    waveByFile.set(w.file, w);
    if (w.kind === 'docs') continue;
    const ack = new Set(acknowledgedWaves[w.file] ?? []);
    for (const pkt of w.packets ?? []) {
      if (knownIds.has(pkt)) continue;
      if (ack.has(pkt)) continue;
      errors.push(`G-ALIAS-1: ${WAVES_DIR}/${w.file} lists unresolved packet "${pkt}" (not in plans, external_ids, or WORK-LEDGER.json, and record is not kind: docs)`);
    }
  }
  for (const [file, ackList] of Object.entries(acknowledgedWaves)) {
    const w = waveByFile.get(file);
    for (const pkt of ackList ?? []) {
      if (!w || w.kind === 'docs' || !(w.packets ?? []).includes(pkt) || knownIds.has(pkt)) {
        errors.push(`G-ALIAS-1: stale acknowledgedWaves entry ${file}:${pkt} (remove it from LEGACY_UNRESOLVED_WAVE_PACKETS)`);
      }
    }
  }
  return errors;
}

/**
 * Guard G-ALIAS-2 (RND-STATUS-ID-ALIAS section 6): for every closed (`merged`, `deployed`, `done`)
 * `in_flight` row, every member (row id or alias) that is a v1 plan id must read `done` in
 * V1-STATUS.json or carry a V1-VERIFICATION.json check; every PROGRAMME-PLAN-001 member must
 * read `done` (unless in `partialCloseAllowlist`); and every follow-up member or follow-up whose
 * `rnd.closed_by` names the row must not still be `todo` or `in-progress`.
 */
export function closedRowStatusErrors({
  ledger,
  v1Status,
  verification = { checks: [] },
  plan = { packets: [] },
  partialCloseAllowlist = new Set(),
  acknowledgedRows = {},
} = {}) {
  const errors = [];
  const v1ById = new Map((v1Status?.packets ?? []).map((p) => [p.id, p]));
  const verifIds = new Set((verification?.checks ?? []).map((c) => c.id));
  const planById = new Map((plan?.packets ?? []).map((p) => [p.id, p]));
  const fuById = new Map((ledger?.follow_ups ?? []).map((f) => [f.id, f]));
  const closedById = new Map();
  const seenHits = new Set();

  for (const r of ledger?.in_flight ?? []) {
    if (!CLOSED_STAGES.has(r.stage)) continue;
    closedById.set(r.id, r);
    const ack = new Set(acknowledgedRows[r.id] ?? []);
    const members = [...new Set([r.id, ...(Array.isArray(r.aliases) ? r.aliases : [])])];
    for (const m of members) {
      const vp = v1ById.get(m);
      if (vp && vp.status !== 'done' && !verifIds.has(m)) {
        seenHits.add(`${r.id}:${m}`);
        if (!ack.has(m)) {
          errors.push(`G-ALIAS-2: closed row ${r.id} (${r.stage}) aliases v1 packet ${m}, which is ${vp.status} with no V1-VERIFICATION.json check`);
        }
      }
      const pp = planById.get(m);
      if (pp && pp.status !== 'done' && !partialCloseAllowlist.has(`${r.id}:${m}`) && !partialCloseAllowlist.has(m)) {
        seenHits.add(`${r.id}:${m}`);
        if (!ack.has(m)) {
          errors.push(`G-ALIAS-2: closed row ${r.id} (${r.stage}) aliases PROGRAMME-PLAN-001 packet ${m}, which is ${pp.status}`);
        }
      }
      const fu = fuById.get(m);
      if (fu && (fu.status === 'todo' || fu.status === 'in-progress')) {
        seenHits.add(`${r.id}:${m}`);
        if (!ack.has(m)) {
          errors.push(`G-ALIAS-2: closed row ${r.id} (${r.stage}) names follow-up ${m}, which is still ${fu.status}`);
        }
      }
    }
  }
  for (const fu of ledger?.follow_ups ?? []) {
    const cb = fu.rnd?.closed_by;
    if (!cb || (fu.status !== 'todo' && fu.status !== 'in-progress')) continue;
    const row = closedById.get(cb);
    if (!row) continue;
    const ack = new Set(acknowledgedRows[cb] ?? []);
    seenHits.add(`${cb}:${fu.id}`);
    if (!ack.has(fu.id)) {
      errors.push(`G-ALIAS-2: follow-up ${fu.id} has rnd.closed_by=${cb} (${row.stage}), but status is still ${fu.status}`);
    }
  }
  for (const [rowId, ids] of Object.entries(acknowledgedRows)) {
    for (const targetId of ids ?? []) {
      if (!seenHits.has(`${rowId}:${targetId}`)) {
        errors.push(`G-ALIAS-2: stale acknowledgedRows entry ${rowId}:${targetId} (remove it from LEGACY_UNCLOSED_CLOSED_ROWS)`);
      }
    }
  }
  return errors;
}

/**
 * Guard G-ALIAS-3 (RND-STATUS-ID-ALIAS section 6): every alias token on EVERY `in_flight` row
 * (not only rows aliasing a v1 plan id) must be id-shaped (`ALIAS_TOKEN_RE`, >= 3 chars, not in
 * `ALIAS_TOKEN_DENY`), and no non-plan token (row id or alias) may appear on two rows.
 */
export function aliasTokenErrors(ledger, { planIds = new Set() } = {}) {
  const errors = [];
  const rowsByToken = new Map();
  for (const r of ledger?.in_flight ?? []) {
    if (!r?.id) continue;
    for (const a of Array.isArray(r.aliases) ? r.aliases : []) {
      if (typeof a !== 'string' || !ALIAS_TOKEN_RE.test(a) || a.length < 3 || ALIAS_TOKEN_DENY.has(a)) {
        errors.push(`G-ALIAS-3: alias token "${String(a)}" on row ${r.id} is not an id (upper-case words joined by "-", >= 3 chars, not a common word)`);
      }
    }
    const members = [...new Set([r.id, ...(Array.isArray(r.aliases) ? r.aliases : [])])].filter((m) => typeof m === 'string' && m);
    for (const m of members) {
      if (planIds.has(m)) continue;
      rowsByToken.set(m, [...(rowsByToken.get(m) ?? []), r.id]);
    }
  }
  for (const [tok, rows] of rowsByToken) {
    if (rows.length > 1) {
      errors.push(`G-ALIAS-3: alias token "${tok}" appears on multiple rows (${rows.join(', ')})`);
    }
  }
  return errors;
}

/**
 * Guard G-ALIAS-4 (RND-STATUS-ID-ALIAS section 6): warning-only check for stale PARTIAL verdicts.
 * Reports any PARTIAL check in V1-VERIFICATION.json whose `checked_at_main` precedes a later
 * non-revert code commit naming that packet (directly in subject, via `Packet:` trailer, or via
 * a ledger alias token). `commits` is newest-first: `[{ sha, subject, body? }]`.
 */
export function stalePartialWarnings({ verification = { checks: [] }, commits = [], aliasesById = new Map() } = {}) {
  const warnings = [];
  const shaIndex = new Map();
  for (let i = 0; i < commits.length; i += 1) {
    const full = String(commits[i].sha ?? '').toLowerCase();
    if (!full) continue;
    shaIndex.set(full, i);
    for (const len of [7, 8, 9, 10, 12]) {
      const pfx = full.slice(0, len);
      if (!shaIndex.has(pfx)) shaIndex.set(pfx, i);
    }
  }
  for (const check of verification?.checks ?? []) {
    if (check?.verdict !== 'PARTIAL' || !check.checked_at_main) continue;
    const refKey = String(check.checked_at_main).toLowerCase();
    const idx = shaIndex.get(refKey);
    if (idx === undefined || idx === 0) continue;
    const aliases = aliasesById.get(check.id) ?? [];
    const newer = commits.slice(0, idx).filter((c) => {
      if (isRevertCommit(c) || !CODE_TYPES.has(subjectType(c.subject))) return false;
      if (subjectNamesPacket(c.subject, check.id)) return true;
      const trailers = packetTrailers(c.body);
      if (trailers.includes(check.id)) return true;
      return aliases.some((a) => subjectNamesPacket(c.subject, a.token) || trailers.includes(a.token));
    });
    if (newer.length) {
      warnings.push(
        `G-ALIAS-4 warning: ${check.id} has PARTIAL verdict at ${check.checked_at_main}, but ${newer.length} later code commit(s) name it (${newer.slice(0, 3).map((c) => c.sha.slice(0, 9)).join(', ')}); re-check`,
      );
    }
  }
  return warnings;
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

function recentCommitsForPartials(root, verification) {
  const partials = (verification?.checks ?? []).filter((c) => c?.verdict === 'PARTIAL' && c.checked_at_main);
  if (!partials.length) return [];
  try {
    const raw = execFileSync('git', ['-C', root, 'log', '--format=%H%x1f%s%x1f%b%x1e', '-n', '400'], {
      encoding: 'utf8',
      maxBuffer: 16 * 1024 * 1024,
    });
    return raw
      .split('\x1e')
      .map((rec) => rec.trim())
      .filter(Boolean)
      .map((rec) => {
        const [sha = '', subject = '', body = ''] = rec.split('\x1f');
        return { sha: sha.trim(), subject: subject.trim(), body };
      });
  } catch {
    return [];
  }
}

function main() {
  const args = process.argv.slice(2);
  const root = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
  const read = (p) => JSON.parse(readFileSync(join(root, p), 'utf8'));
  const ledger = read(LEDGER_PATH);
  const v1Status = read(V1_STATUS_PATH);
  const plan = read(PROGRAMME_PLAN_PATH);
  const verification = existsSync(join(root, V1_VERIFICATION_PATH)) ? read(V1_VERIFICATION_PATH) : { checks: [] };
  const knownIds = ledgerKnownIds(v1Status, plan);
  const planIds = new Set([...v1Status.packets.map((p) => p.id), ...plan.packets.map((p) => p.id)]);
  const waveKnownIds = new Set([
    ...knownIds,
    ...(ledger.in_flight ?? []).flatMap((r) => [r.id, ...(Array.isArray(r.aliases) ? r.aliases : [])]),
    ...(ledger.follow_ups ?? []).map((f) => f.id),
  ]);
  const waves = readWaveRecords(root);
  const isOnMain = createMainAncestorChecker(root);
  const errors = [
    ...validateLedger(ledger, { knownIds }),
    ...externalIdErrors(plan, { isOnMain }).map((e) => `PROGRAMME-PLAN-001.json external_ids: ${e}`),
    ...aliasTokenErrors(ledger, { planIds }),
    ...wavePacketErrors(waves, { knownIds: waveKnownIds, acknowledgedWaves: LEGACY_UNRESOLVED_WAVE_PACKETS }),
    ...closedRowStatusErrors({ ledger, v1Status, verification, plan, acknowledgedRows: LEGACY_UNCLOSED_CLOSED_ROWS }),
  ];
  if (errors.length) {
    console.error(`WORK-LEDGER.json or PROGRAMME-PLAN-001.json: ${errors.length} error(s)\n${errors.map((e) => `- ${e}`).join('\n')}`);
    process.exit(1);
  }
  const aliasesById = planAliases(ledger, new Set(v1Status.packets.map((p) => p.id)));
  const partialWarnings = stalePartialWarnings({
    verification,
    commits: recentCommitsForPartials(root, verification),
    aliasesById,
  });
  for (const w of partialWarnings) console.warn(w);
  if (args.includes('--check')) { console.log('WORK-LEDGER.json: valid'); return; }
  const n = buildNext({ ledger, v1Status, plan });
  const md = renderNextMd(n);
  if (args.includes('--stdout')) { process.stdout.write(md); return; }
  writeFileSync(join(root, OUT_JSON), `${JSON.stringify(n, null, 1)}\n`);
  writeFileSync(join(root, OUT_MD), md);
  console.log(`next: ${n.counts.in_flight_open} in flight, ${n.counts.owner_open} owner questions, capacity claude ${n.capacity.claude} antigravity ${n.capacity.antigravity}`);
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) main();
