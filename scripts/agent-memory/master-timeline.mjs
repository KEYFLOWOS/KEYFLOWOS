#!/usr/bin/env node
// Master timeline (generated): every packet in the programme, in milestone and dependency order, with what each
// rests on (rulings, research or design records, a test-first definition of done) and whether it can be coded now.
// Inputs: V1-PLAN-RECUT.json and V1-STATUS.json (v1, milestones M1 and M2), WORK-LEDGER.json (follow-ups and work in
// flight), PROGRAMME-PLAN-001.json (phases 6 to 8, milestones M3 to M5), ROADMAP.json (milestone windows) and the
// research and design records under docs/reconstruction. Output: docs/reconstruction/handoff/MASTER-TIMELINE.{json,md}.
// Deterministic: the same inputs give the same bytes. Usage: node scripts/agent-memory/master-timeline.mjs [--check]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SIZE_POINTS } from './lib.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const R = (p) => path.join(ROOT, p);
const readJson = (p) => JSON.parse(fs.readFileSync(R(p), 'utf8'));

export const RECORD_DIRS = [
  'docs/reconstruction/rnd',
  'docs/reconstruction/programme-designs',
  'docs/reconstruction/research-recommendations',
  'docs/reconstruction/journeys',
];

const PRIORITY_ORDER = { P0: 0, P1: 1, P2: 2, P3: 3 };
const MILESTONE_ORDER = ['M1', 'M2', 'M3', 'M4', 'M5'];
// A plan packet whose phase is not 6, 7 or 8 lands here and is reported under problems; it never vanishes from a table.
export const UNPLACED = 'UNPLACED';
const PHASE_MILESTONE = new Map([[6, 'M3'], [7, 'M4'], [8, 'M5']]);
const FOLLOW_UP_STATUSES = new Set(['todo', 'in-progress', 'done']);
const CLOSED_STAGES = new Set(['merged', 'deployed', 'done']); // as next.mjs
// Ids, paths and headings are compared by code point, so the same inputs give the same bytes on every machine.
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const own = (o, k) => (o != null && Object.hasOwn(o, k) ? o[k] : undefined);

export const READINESS = {
  DONE: 'done',
  IN_FLIGHT: 'in flight',
  OWNER: 'waits on an owner answer',
  DESIGN: 'design or decision first (provisional)',
  DEPS: 'waits on earlier packets',
  READY: 'ready to code',
};

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// A whole token; the branch and ledger spellings V1-<id> and pkt/V1-<id> name <id> too.
const tokenRe = (id) => new RegExp(`(^|[^A-Za-z0-9_-])(?:V1-)?${escapeRe(id)}(?![A-Za-z0-9_-])`);

// Research and design records that name a packet id as a whole token, as repo-relative paths, sorted.
export function recordIndex(files, ids) {
  const out = new Map(ids.map((id) => [id, []]));
  for (const { file, text } of files) {
    for (const id of ids) if (tokenRe(id).test(text)) out.get(id).push(file);
  }
  for (const v of out.values()) v.sort(cmp);
  return out;
}

export function isDeterministicDod(dod) {
  if (typeof dod !== 'string') return false;
  // Plan packets state RED and GREEN; v1 packets use the v1 standard ("Tests first with a recorded RED ...").
  return (/\bRED\b/.test(dod) && /\bGREEN\b/.test(dod)) || /recorded RED/.test(dod);
}

export function collectItems({ v1Plan, v1Status, ledger, plan }) {
  const statusById = new Map(v1Status.packets.map((p) => [p.id, p]));
  const items = [];
  for (const p of v1Plan.packets) {
    const s = statusById.get(p.id) ?? {};
    const track = s.track ?? p.track ?? null;
    items.push({
      id: p.id,
      title: p.title,
      source: 'V1-PLAN-RECUT',
      milestone: track === 'follow-on' ? 'M2' : 'M1',
      lane: p.lane,
      size: p.size,
      priority: p.priority,
      kind: p.kind,
      status: s.status ?? 'todo',
      depends_on: p.depends_on ?? [],
      decisions: p.decisions ?? [],
      confidence: 'firm',
      definition_of_done: p.definition_of_done,
      existing_state: null,
      rnd: null,
      files: p.files ?? [],
      journeys: p.journeys ?? [],
      engines: [],
      kernels: [],
    });
  }
  for (const f of ledger.follow_ups ?? []) {
    items.push({
      id: f.id,
      title: f.title,
      source: 'WORK-LEDGER follow_ups',
      milestone: 'M2',
      lane: f.lane,
      size: f.size,
      priority: f.priority,
      kind: 'follow-up',
      // A status this file does not know is never read as done: it stays open and is reported under problems.
      status: FOLLOW_UP_STATUSES.has(f.status) ? f.status : 'todo',
      unknown_status: FOLLOW_UP_STATUSES.has(f.status) ? null : f.status ?? null,
      depends_on: f.depends_on ?? [],
      decisions: f.decisions ?? [],
      confidence: f.rnd?.state === 'needed' ? 'provisional' : 'firm',
      definition_of_done: f.definition_of_done ?? null,
      existing_state: null,
      rnd: f.rnd ?? null,
      files: f.files ?? [],
      journeys: f.journeys ?? [],
      engines: [],
      kernels: [],
    });
  }
  for (const p of plan.packets) {
    items.push({
      id: p.id,
      title: p.title,
      source: 'PROGRAMME-PLAN-001',
      milestone: PHASE_MILESTONE.get(p.phase) ?? UNPLACED,
      phase: p.phase ?? null,
      lane: p.lane,
      size: p.size,
      priority: p.priority,
      kind: p.kind,
      status: p.status,
      depends_on: p.depends_on ?? [],
      decisions: p.decisions ?? [],
      confidence: p.confidence,
      definition_of_done: p.definition_of_done,
      existing_state: p.existing_state,
      rnd: null,
      files: p.files ?? [],
      journeys: [],
      engines: p.engines ?? [],
      kernels: p.kernels ?? [],
    });
  }
  return items;
}

// Longest chain of unfinished packets each packet waits on (0 = nothing unfinished ahead of it). Unknown ids and
// external ids count as met here; next.mjs --check is the plan's own validator for them.
export function dependencyDepth(items) {
  const byId = new Map(items.map((i) => [i.id, i]));
  const memo = new Map();
  const visiting = new Set();
  const depth = (id) => {
    if (memo.has(id)) return memo.get(id);
    const it = byId.get(id);
    if (!it || it.status === 'done') return -1;
    if (visiting.has(id)) return 0; // a cycle: reported separately, never loops
    visiting.add(id);
    let d = 0;
    for (const dep of it.depends_on) d = Math.max(d, depth(dep) + 1);
    visiting.delete(id);
    memo.set(id, d);
    return d;
  };
  for (const it of items) it.depth = it.status === 'done' ? null : depth(it.id);
  const cycles = [];
  const color = new Map();
  const walk = (id, stack) => {
    color.set(id, 1);
    for (const dep of byId.get(id)?.depends_on ?? []) {
      if (!byId.has(dep)) continue;
      if (color.get(dep) === 1) cycles.push([...stack.slice(stack.indexOf(dep)), dep].join(' -> '));
      else if (!color.get(dep)) walk(dep, [...stack, dep]);
    }
    color.set(id, 2);
  };
  for (const it of items) if (!color.get(it.id)) walk(it.id, [it.id]);
  return cycles;
}

export function classify(items, { ownerBlocking, inFlightIds, externalIds }) {
  const byId = new Map(items.map((i) => [i.id, i]));
  for (const it of items) {
    const unmet = it.depends_on.filter((d) => {
      const dep = byId.get(d);
      if (dep) return dep.status !== 'done';
      const ext = own(externalIds, d);
      return ext ? ext.status !== 'done' : false;
    });
    it.unmet_deps = unmet;
    it.unknown_deps = it.depends_on.filter((d) => !byId.has(d) && !own(externalIds, d));
    it.deterministic_dod = isDeterministicDod(it.definition_of_done) || it.kind === 'follow-up' && Boolean(it.rnd?.recommendation);
    it.owner_questions = ownerBlocking.get(it.id) ?? [];
    if (it.status === 'done') it.readiness = READINESS.DONE;
    else if (it.status === 'in-progress' || inFlightIds.has(it.id)) it.readiness = READINESS.IN_FLIGHT;
    else if (it.owner_questions.length) it.readiness = READINESS.OWNER;
    else if (it.confidence === 'provisional') it.readiness = READINESS.DESIGN;
    else if (unmet.length) it.readiness = READINESS.DEPS;
    else it.readiness = READINESS.READY;
  }
}

export function sortItems(items) {
  const order = [...MILESTONE_ORDER, UNPLACED];
  return [...items].sort((a, b) =>
    order.indexOf(a.milestone) - order.indexOf(b.milestone)
    || (a.status === 'done') - (b.status === 'done')
    || (a.depth ?? 0) - (b.depth ?? 0)
    || (PRIORITY_ORDER[a.priority] ?? 9) - (PRIORITY_ORDER[b.priority] ?? 9)
    || cmp(a.id, b.id));
}

function listRecordFiles(repoRoot = ROOT) {
  const files = [];
  for (const dir of RECORD_DIRS) {
    const abs = path.join(repoRoot, dir);
    if (!fs.existsSync(abs)) continue;
    const walk = (d) => {
      for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((x, y) => cmp(x.name, y.name))) {
        const p = path.join(d, e.name);
        if (e.isDirectory()) walk(p);
        else if (/\.(md|json)$/.test(e.name)) files.push({ file: path.relative(repoRoot, p).split(path.sep).join('/'), text: fs.readFileSync(p, 'utf8') });
      }
    };
    walk(abs);
  }
  return files;
}

// Where a packet lands in the app and the code: web screens by route folder, server modules, shared packages, CI and
// scripts, docs; plan packets without files are placed by the engines and kernels they build.
export function codeAreas(it) {
  const areas = new Set();
  for (const f of it.files ?? []) {
    let m;
    if (typeof f !== 'string' || /\s/.test(f) || !/^[\w.-]+(\/[\w.\[\]()@-]+)*\/?$/.test(f)) continue; // prose, not a path
    if (!f.includes('/') || /^\.(agents|claude)\//.test(f) || f === 'apps/') { areas.add('repository setup'); continue; }
    if ((m = f.match(/^apps\/web\/src\/app\/app\/([^/]+)/))) areas.add(`web: /app/${m[1]}`);
    else if ((m = f.match(/^apps\/web\/src\/app\/([^/]+)/))) areas.add(`web: /${m[1]}`);
    else if (f.startsWith('apps/web/')) areas.add('web: shared');
    else if ((m = f.match(/^apps\/server\/src\/modules\/([^/]+)/))) areas.add(`server: ${m[1]}`);
    else if (f.startsWith('apps/server/')) areas.add('server: core');
    else if ((m = f.match(/^packages\/([^/]+)/))) areas.add(`package: ${m[1]}`);
    else if (f.startsWith('.github/') || f.startsWith('scripts/')) areas.add('CI and scripts');
    else if (f.startsWith('docs/')) areas.add('docs');
    else areas.add(f.split('/')[0]);
  }
  for (const e of it.engines ?? []) areas.add(`engine: ${e}`);
  for (const k of it.kernels ?? []) areas.add(`kernel: ${k}`);
  if (!areas.size) areas.add(`lane: ${it.lane}`);
  return [...areas].sort(cmp);
}

// What finishing a packet unlocks: the unfinished packets that name it in depends_on (direct), and every unfinished
// packet downstream of it. A done packet is walked through (what waits on it still waits on its chain) and not counted.
export function unlocks(items) {
  const done = new Set(items.filter((i) => i.status === 'done').map((i) => i.id));
  const edges = new Map(items.map((i) => [i.id, []]));
  for (const it of items) for (const d of it.depends_on) if (edges.has(d)) edges.get(d).push(it.id);
  for (const v of edges.values()) v.sort(cmp);
  const dependents = new Map([...edges].map(([id, v]) => [id, v.filter((n) => !done.has(n))]));
  const all = new Map();
  const reach = (id, seen) => {
    for (const n of edges.get(id) ?? []) if (!seen.has(n)) { seen.add(n); reach(n, seen); }
    return seen;
  };
  for (const it of items) all.set(it.id, [...reach(it.id, new Set())].filter((n) => !done.has(n)).length);
  return { dependents, all };
}

export function build(inputs) {
  const { v1Plan, v1Status, ledger, plan, roadmap, records } = inputs;
  const items = collectItems({ v1Plan, v1Status, ledger, plan });
  const seen = new Set();
  const dups = [];
  for (const it of items) { if (seen.has(it.id)) dups.push(it.id); seen.add(it.id); }
  const ownerBlocking = new Map();
  for (const q of ledger.owner_queue ?? []) {
    if (q.status === 'answered') continue;
    for (const id of q.blocking ?? []) ownerBlocking.set(id, [...(ownerBlocking.get(id) ?? []), q.id]);
  }
  // An open row holds its own id and every alias it carries (WORK-LEDGER _about.rules; next.mjs takenIds), in the
  // ledger spelling and without the V1- prefix.
  const inFlightIds = new Set((ledger.in_flight ?? []).filter((r) => !CLOSED_STAGES.has(r.stage))
    .flatMap((r) => [r.id, ...(r.aliases ?? [])]).flatMap((id) => [id, id.replace(/^V1-/, '')]));
  const cycles = dependencyDepth(items);
  classify(items, { ownerBlocking, inFlightIds, externalIds: plan.external_ids ?? {} });
  const unknownStatuses = items.filter((i) => i.unknown_status != null).map((i) => ({ id: i.id, status: i.unknown_status }));
  const unplaced = items.filter((i) => i.milestone === UNPLACED).map((i) => ({ id: i.id, phase: i.phase }));
  const idx = recordIndex(records, items.map((i) => i.id));
  for (const it of items) {
    it.records = idx.get(it.id) ?? [];
    if (it.rnd?.record && !it.records.includes(it.rnd.record)) it.records = [...it.records, it.rnd.record].sort(cmp);
    it.points = own(SIZE_POINTS, it.size) ?? 0;
    it.areas = codeAreas(it);
  }
  const un = unlocks(items);
  for (const it of items) { it.unlocks_direct = un.dependents.get(it.id); it.unlocks_all = un.all.get(it.id); }
  const sorted = sortItems(items);
  const windows = new Map((roadmap.milestones ?? []).map((m) => [m.id, { name: m.name, window: m.window ?? null }]));
  windows.set(UNPLACED, { name: 'Not placed: a plan phase outside 6 to 8', window: null });
  const milestones = [...MILESTONE_ORDER, ...(unplaced.length ? [UNPLACED] : [])].map((id) => {
    const its = sorted.filter((i) => i.milestone === id);
    const left = its.filter((i) => i.status !== 'done');
    const by = (k) => Object.fromEntries(Object.values(READINESS).map((r) => [r, its.filter((i) => i[k] === r).length]));
    return {
      id,
      name: windows.get(id)?.name ?? id,
      window: windows.get(id)?.window ?? null,
      packets: its.length,
      left: left.length,
      points_left: left.reduce((a, i) => a + i.points, 0),
      readiness: by('readiness'),
      left_without_deterministic_dod: left.filter((i) => !i.deterministic_dod).length,
      left_without_record: left.filter((i) => !i.records.length && !i.existing_state).length,
      max_depth: left.reduce((a, i) => Math.max(a, i.depth ?? 0), 0),
    };
  });
  return {
    _generated: 'by scripts/agent-memory/master-timeline.mjs; do not edit, change its inputs and re-run',
    main_sha: v1Status._generated?.main_sha ?? v1Status._generated?.sha ?? null,
    totals: {
      packets: sorted.length,
      left: sorted.filter((i) => i.status !== 'done').length,
      ready: sorted.filter((i) => i.readiness === READINESS.READY).length,
    },
    milestones,
    problems: {
      duplicate_ids: dups,
      dependency_cycles: cycles,
      unknown_dependencies: sorted.filter((i) => i.unknown_deps.length).map((i) => ({ id: i.id, unknown: i.unknown_deps })),
      unknown_statuses: unknownStatuses,
      unplaced_phase: unplaced,
    },
    packets: sorted.map((i) => ({
      milestone: i.milestone, wave: i.depth, id: i.id, title: i.title, source: i.source, lane: i.lane, size: i.size,
      priority: i.priority, kind: i.kind, status: i.status, readiness: i.readiness, confidence: i.confidence,
      deterministic_dod: i.deterministic_dod, depends_on: i.depends_on, unmet_deps: i.unmet_deps,
      owner_questions: i.owner_questions, decisions: i.decisions, records: i.records,
      areas: i.areas, journeys: i.journeys, unlocks_direct: i.unlocks_direct, unlocks_all: i.unlocks_all,
    })),
  };
}

const unlockCell = (p) => (p.unlocks_all ? cell(`${p.unlocks_all} (next: ${p.unlocks_direct.slice(0, 5).join(', ')}${p.unlocks_direct.length > 5 ? `, +${p.unlocks_direct.length - 5}` : ''})`) : '-');
// One table cell or heading: a backslash and a pipe are escaped (the backslash first), a line break becomes a space.
const cell = (s) => String(s ?? '').replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');

export function renderMd(t) {
  const out = [
    '# KEYFLOWOS master timeline (generated)',
    '',
    `Generated by \`scripts/agent-memory/master-timeline.mjs\` from V1-PLAN-RECUT.json, V1-STATUS.json, WORK-LEDGER.json, PROGRAMME-PLAN-001.json, ROADMAP.json and the records under ${RECORD_DIRS.map((d) => `\`${d}\``).join(', ')}. Do not edit: change those and re-run.`,
    '',
    `Every packet: ${t.totals.packets}. Left to code: ${t.totals.left}. Ready to code now: ${t.totals.ready}.`,
    '',
    'How to read it:',
    '- **Wave** is the longest chain of unfinished packets a packet waits on: wave 0 can start now if nothing else holds it, wave 1 after one more merge, and so on. Done packets have no wave.',
    '- **Readiness**: done; in flight; waits on an owner answer; design or decision first (confidence provisional: a design or decision packet must land before it is coded); waits on earlier packets; ready to code.',
    '- **RED/GREEN stated**: the definition of done names a failing test first and the passing state (plan packets), or follows the v1 test-first standard (recorded RED on the base, then GREEN). "no" means its done-check is written as a checkable condition (a gate, a record, a merge) or, for a follow-up, its R&D recommendation is not written yet, not that it has none.',
    '- **Rulings** are owner decisions in BUILD-MAP-001.md section (g). **Records** are the research (R&D), design, recommendation and journey files that name the packet.',
    '',
    '## Summary by milestone',
    '',
    `| Milestone | Window | Packets | Left | Points left | ${Object.values(READINESS).join(' | ')} | Left without RED/GREEN stated | Left without a record or existing-state note | Waves |`,
    `|---|---|---|---|---|${Object.values(READINESS).map(() => '---').join('|')}|---|---|---|`,
    ...t.milestones.map((m) => `| ${m.id} ${cell(m.name)} | ${m.window ? `${m.window.earliest} to ${m.window.latest}` : '-'} | ${m.packets} | ${m.left} | ${m.points_left} | ${Object.values(READINESS).map((r) => m.readiness[r]).join(' | ')} | ${m.left_without_deterministic_dod} | ${m.left_without_record} | ${m.left ? m.max_depth + 1 : 0} |`),
    '',
    'Windows come from ROADMAP.md (measured speed; milestones in sequence).',
    '',
    '## Plan problems found',
    '',
    `- Duplicate ids: ${t.problems.duplicate_ids.length ? t.problems.duplicate_ids.join(', ') : 'none'}`,
    `- Dependency cycles: ${t.problems.dependency_cycles.length ? t.problems.dependency_cycles.join('; ') : 'none'}`,
    `- Dependencies naming no packet and no external id: ${t.problems.unknown_dependencies.length ? cell(t.problems.unknown_dependencies.map((u) => `${u.id} (${u.unknown.join(', ')})`).join('; ')) : 'none'}`,
    `- Follow-ups with a status this file does not know (kept open): ${t.problems.unknown_statuses.length ? cell(t.problems.unknown_statuses.map((u) => `${u.id} (${u.status})`).join('; ')) : 'none'}`,
    `- Plan packets with a phase outside 6 to 8 (listed under ${UNPLACED}): ${t.problems.unplaced_phase.length ? cell(t.problems.unplaced_phase.map((u) => `${u.id} (${u.phase})`).join('; ')) : 'none'}`,
    '',
  ];
  for (const m of t.milestones) {
    const rows = t.packets.filter((p) => p.milestone === m.id);
    out.push(`## ${m.id} ${cell(m.name)}`, '', `${m.left} of ${m.packets} left, ${m.points_left} points.`, '');
    out.push('| Wave | Packet | Title | Lane | Size | Pri | Status | Readiness | RED/GREEN stated | Waits on | Code area | Unlocks | Rulings | Records |', '|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
    for (const p of rows) {
      const waits = [...p.unmet_deps, ...p.owner_questions].join(', ');
      out.push(`| ${p.wave ?? '-'} | ${cell(p.id)} | ${cell(p.title.length > 110 ? `${p.title.slice(0, 107)}...` : p.title)} | ${cell(p.lane)} | ${cell(p.size) || '-'} | ${cell(p.priority) || '-'} | ${cell(p.status)} | ${p.readiness} | ${p.deterministic_dod ? 'yes' : 'no'} | ${cell(waits) || '-'} | ${cell(p.areas.join(', '))} | ${unlockCell(p)} | ${cell(p.decisions.join(', ')) || '-'} | ${p.records.length ? cell(p.records.map((r) => r.replace(/^docs\/reconstruction\//, '')).join(', ')) : '-'} |`);
    }
    out.push('');
  }
  return `${out.join('\n')}\n`;
}

// The same packets seen from the app: grouped by the screen, module, package or engine they change, with what each
// one unlocks downstream and the milestone outcomes (ROADMAP-UNLOCKS.json) its milestone delivers.
export function renderPacketMap(t, unlocksByMilestone = {}) {
  const byArea = new Map();
  for (const p of t.packets) for (const a of p.areas) byArea.set(a, [...(byArea.get(a) ?? []), p]);
  const areas = [...byArea.keys()].sort(cmp);
  const out = [
    '# KEYFLOWOS packet map: every packet by where it lands in the app and the code (generated)',
    '',
    'Generated by `scripts/agent-memory/master-timeline.mjs` with MASTER-TIMELINE.md. Do not edit: change the plans and re-run.',
    '',
    'A packet that changes several areas is listed under each. **Unlocks** counts every packet downstream of it (they wait on it directly or through others); "next" names the ones that wait on it directly. **What its milestone delivers** is in the milestone section at the end.',
    '',
    '## Areas',
    '',
    '| Area | Packets | Done | Left |',
    '|---|---|---|---|',
    ...areas.map((a) => { const ps = byArea.get(a); const d = ps.filter((p) => p.status === 'done').length; return `| ${cell(a)} | ${ps.length} | ${d} | ${ps.length - d} |`; }),
    '',
  ];
  for (const a of areas) {
    out.push(`## ${cell(a)}`, '', '| Packet | Title | Milestone | Status | Journeys | Unlocks |', '|---|---|---|---|---|---|');
    for (const p of byArea.get(a)) out.push(`| ${cell(p.id)} | ${cell(p.title.length > 120 ? `${p.title.slice(0, 117)}...` : p.title)} | ${p.milestone} | ${cell(p.status)} | ${cell((p.journeys ?? []).join(', ')) || '-'} | ${unlockCell(p)} |`);
    out.push('');
  }
  out.push('## What each milestone delivers', '');
  for (const m of t.milestones) {
    out.push(`### ${m.id} ${cell(m.name)}`, '', `${m.left} of ${m.packets} packets left.`, '');
    for (const u of unlocksByMilestone[m.id] ?? []) out.push(`- ${u}`);
    out.push('');
  }
  return `${out.join('\n')}\n`;
}

export const TIMELINE_OUTPUTS = {
  json: 'docs/reconstruction/handoff/MASTER-TIMELINE.json',
  md: 'docs/reconstruction/handoff/MASTER-TIMELINE.md',
  map: 'docs/reconstruction/handoff/PACKET-MAP.md',
};

function readRepoJson(repoRoot, rel) {
  return JSON.parse(fs.readFileSync(path.join(repoRoot, rel), 'utf8'));
}

function renderAllFromInputs({ v1Plan, v1Status, ledger, plan, roadmap, records, unlocksDoc }) {
  const t = build({ v1Plan, v1Status, ledger, plan, roadmap, records });
  const json = `${JSON.stringify(t, null, 1)}\n`;
  const md = renderMd(t);
  const map = renderPacketMap(t, Object.fromEntries((unlocksDoc.milestones ?? []).map((m) => [m.id, m.unlocks ?? []])));
  return { t, json, md, map };
}

function diffOutputs(repoRoot, expected) {
  const staleFiles = [];
  for (const [key, rel] of Object.entries(TIMELINE_OUTPUTS)) {
    const abs = path.join(repoRoot, rel);
    if (!fs.existsSync(abs) || fs.readFileSync(abs, 'utf8') !== expected[key]) staleFiles.push(rel);
  }
  return staleFiles;
}

/**
 * FU-TIMELINE-CHECK-IN-CI: verifies MASTER-TIMELINE.json, MASTER-TIMELINE.md and PACKET-MAP.md
 * match the generator outputs for the committed inputs.
 *
 * With `allowV1StatusAhead: true` (used by CI specs), an open wave that regenerated V1-STATUS.json
 * alone onto a newer `main_sha` does not fail CI; any drift in V1-PLAN-RECUT, WORK-LEDGER,
 * PROGRAMME-PLAN-001, ROADMAP, ROADMAP-UNLOCKS, record files, or the generated outputs themselves
 * still fails closed.
 */
export function checkMasterTimelineFiles(repoRoot = ROOT, { allowV1StatusAhead = false } = {}) {
  const v1Plan = readRepoJson(repoRoot, 'docs/reconstruction/V1-PLAN-RECUT.json');
  const v1Status = readRepoJson(repoRoot, 'docs/reconstruction/handoff/V1-STATUS.json');
  const ledger = readRepoJson(repoRoot, 'docs/reconstruction/WORK-LEDGER.json');
  const plan = readRepoJson(repoRoot, 'docs/reconstruction/PROGRAMME-PLAN-001.json');
  const roadmap = readRepoJson(repoRoot, 'docs/reconstruction/handoff/ROADMAP.json');
  const unlocksDoc = readRepoJson(repoRoot, 'docs/reconstruction/ROADMAP-UNLOCKS.json');
  const records = listRecordFiles(repoRoot);

  const strictExpected = renderAllFromInputs({ v1Plan, v1Status, ledger, plan, roadmap, records, unlocksDoc });
  const strictStale = diffOutputs(repoRoot, strictExpected);
  if (strictStale.length === 0) {
    return { ok: true, mode: 'strict', staleFiles: [] };
  }

  if (allowV1StatusAhead) {
    const jp = path.join(repoRoot, TIMELINE_OUTPUTS.json);
    if (fs.existsSync(jp)) {
      let onDisk = null;
      try {
        onDisk = JSON.parse(fs.readFileSync(jp, 'utf8'));
      } catch {
        onDisk = null;
      }
      const liveMainSha = v1Status._generated?.main_sha ?? v1Status._generated?.sha ?? null;
      if (onDisk && typeof onDisk === 'object' && onDisk.main_sha && liveMainSha && onDisk.main_sha !== liveMainSha) {
        const baselineV1Status = {
          _generated: { main_sha: onDisk.main_sha },
          packets: (onDisk.packets ?? [])
            .filter((p) => p.source === 'V1-PLAN-RECUT')
            .map((p) => ({
              id: p.id,
              status: p.status,
              track: p.milestone === 'M2' ? 'follow-on' : 'launch',
            })),
        };
        const baseExpected = renderAllFromInputs({
          v1Plan,
          v1Status: baselineV1Status,
          ledger,
          plan,
          roadmap,
          records,
          unlocksDoc,
        });
        const baseStale = diffOutputs(repoRoot, baseExpected);
        if (baseStale.length === 0) {
          return { ok: true, mode: 'v1-status-ahead', staleFiles: [] };
        }
        return { ok: false, mode: 'v1-status-ahead', staleFiles: baseStale };
      }
    }
  }

  return { ok: false, mode: 'strict', staleFiles: strictStale };
}

function main() {
  if (process.argv.includes('--check')) {
    const res = checkMasterTimelineFiles(ROOT, { allowV1StatusAhead: false });
    console.log(res.ok ? 'MASTER-TIMELINE is current.' : `MASTER-TIMELINE is stale (${res.staleFiles.join(', ')}): run node scripts/agent-memory/master-timeline.mjs`);
    process.exit(res.ok ? 0 : 1);
  }
  const rendered = renderAllFromInputs({
    v1Plan: readJson('docs/reconstruction/V1-PLAN-RECUT.json'),
    v1Status: readJson('docs/reconstruction/handoff/V1-STATUS.json'),
    ledger: readJson('docs/reconstruction/WORK-LEDGER.json'),
    plan: readJson('docs/reconstruction/PROGRAMME-PLAN-001.json'),
    roadmap: readJson('docs/reconstruction/handoff/ROADMAP.json'),
    records: listRecordFiles(ROOT),
    unlocksDoc: readJson('docs/reconstruction/ROADMAP-UNLOCKS.json'),
  });
  fs.writeFileSync(R(TIMELINE_OUTPUTS.json), rendered.json);
  fs.writeFileSync(R(TIMELINE_OUTPUTS.md), rendered.md);
  fs.writeFileSync(R(TIMELINE_OUTPUTS.map), rendered.map);
  console.log(`master-timeline: ${rendered.t.totals.packets} packets, ${rendered.t.totals.left} left, ${rendered.t.totals.ready} ready to code now`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
