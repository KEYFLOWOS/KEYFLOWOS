#!/usr/bin/env node
// The whole programme on one timeline (D-391): v1 (V1-STATUS.json), every phase after it (PROGRAMME-PLAN-001.json),
// the ledger (WORK-LEDGER.json) and what each milestone unlocks (ROADMAP-UNLOCKS.json), projected with the delivery
// speed measured from main's history. Writes docs/reconstruction/handoff/ROADMAP.md and ROADMAP.json.
//
//   node scripts/agent-memory/roadmap.mjs            write both files (run status.mjs first)
//   node scripts/agent-memory/roadmap.mjs --check    exit 1 when the files on disk are stale (writes nothing)
//   node scripts/agent-memory/roadmap.mjs --stdout   print the Markdown, write nothing
//   --today YYYY-MM-DD                               project from this date (default: main's commit date)
import { existsSync, readFileSync, writeFileSync, realpathSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { SIZE_POINTS } from './lib.mjs';

export const OUT_JSON = 'docs/reconstruction/handoff/ROADMAP.json';
export const OUT_MD = 'docs/reconstruction/handoff/ROADMAP.md';
const pts = (size) => SIZE_POINTS[size] ?? 0;
const round1 = (n) => Math.round(n * 10) / 10;
// KEY's seven cognitive kernels (D-365; docs/intelligence/KEY-COGNITIVE-ARCHAEOLOGY-AND-CONVERGENCE-PASS-001.md section 14).
const KERNELS = { K1: 'Self, constitution and authority', K2: 'Reality and epistemic integrity', K3: 'Memory, world model and time', K4: 'Cognition', K5: 'Executive, judgment and specialization', K6: 'Agency, execution and coordination', K7: 'Adaptation, viability and learning' };

/** Points per ISO week from compacted packet commits on main: [{ week: 'YYYY-Www', points }], oldest first. */
export function weeklyPoints(commitLines, sizeById) {
  const seen = new Set();
  const byWeek = new Map();
  for (const line of commitLines) {
    const [date, subject] = [line.slice(0, 10), line.slice(11)];
    const m = /^(?:fix|feat|refactor|perf|test)\([^)]*\): (?:RED for )?pkt\/V1-([A-Z0-9-]+) \(compacted\)/.exec(subject);
    if (!m || !sizeById.has(m[1]) || seen.has(m[1])) continue;
    seen.add(m[1]);
    const wk = isoWeek(date);
    byWeek.set(wk, (byWeek.get(wk) ?? 0) + pts(sizeById.get(m[1])));
  }
  return [...byWeek.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([week, points]) => ({ week, points }));
}

export function isoWeek(isoDate) {
  const d = new Date(`${isoDate}T00:00:00Z`);
  const day = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - day + 3);
  const firstThu = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
  const week = 1 + Math.round(((d - firstThu) / 86400000 - 3 + ((firstThu.getUTCDay() + 6) % 7)) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

/**
 * Low and high speed. Weeks with no delivery count as zero, from the first delivery week up to the current week,
 * so a stall lowers the estimate instead of disappearing. Low: the mean of the last four such weeks. High: the best.
 */
export function speed(weeks, todayWeek) {
  if (!weeks.length) return { low: 0, high: 0, weeks_used: [] };
  const byWeek = new Map(weeks.map((w) => [w.week, w.points]));
  const all = [];
  const d = new Date(`${weekStart(weeks[0].week)}T00:00:00Z`);
  for (let guard = 0; guard < 520; guard += 1) {
    const wk = isoWeek(d.toISOString().slice(0, 10));
    all.push({ week: wk, points: byWeek.get(wk) ?? 0 });
    if (wk >= (todayWeek ?? weeks.at(-1).week)) break;
    d.setUTCDate(d.getUTCDate() + 7);
  }
  const recent = all.slice(-4);
  const mean = recent.reduce((s, w) => s + w.points, 0) / recent.length;
  return { low: round1(mean), high: Math.max(...recent.map((w) => w.points)), weeks_used: recent.map((w) => `${w.week} (${w.points})`) };
}

/** The Monday of an ISO week label. */
export function weekStart(label) {
  const [y, w] = label.split('-W').map(Number);
  const jan4 = new Date(Date.UTC(y, 0, 4));
  const monday = new Date(jan4);
  monday.setUTCDate(jan4.getUTCDate() - ((jan4.getUTCDay() + 6) % 7) + (w - 1) * 7);
  return monday.toISOString().slice(0, 10);
}

function sumPoints(items, range = false) {
  let nominal = 0;
  let lo = 0;
  let hi = 0;
  for (const p of items) {
    const n = pts(p.size);
    nominal += n;
    const [a, b] = range && Array.isArray(p.points_range) ? p.points_range : [n, n];
    lo += a;
    hi += b;
  }
  return { nominal, lo, hi };
}

export function buildRoadmap({ v1Status, plan, ledger, unlocks, weeks, today }) {
  const v1 = v1Status.packets;
  const sp = speed(weeks, isoWeek(today));
  const ms = [];
  const openLedger = (ledger.in_flight ?? []).filter((i) => !['merged', 'deployed', 'done'].includes(i.stage));
  const fuTodo = (ledger.follow_ups ?? []).filter((f) => f.status === 'todo');
  for (const u of unlocks.milestones) {
    let items = [];
    let done = [];
    let extra = {};
    if (u.id === 'M0') {
      extra = { in_flight: openLedger.length, uncertain_done: (v1Status.summary?.uncertain ?? []).length, owner_questions_open: (ledger.owner_queue ?? []).filter((q) => q.status !== 'answered').length };
    } else if (u.id === 'M1' || u.id === 'M2') {
      const track = u.id === 'M1' ? 'launch' : 'follow-on';
      const all = v1.filter((p) => (p.track ?? 'none') === track || (u.id === 'M1' && !p.track));
      items = all.filter((p) => p.status !== 'done');
      done = all.filter((p) => p.status === 'done');
      if (u.id === 'M2') items = items.concat(fuTodo.map((f) => ({ id: f.id, size: f.size, status: 'todo' })));
    } else {
      const phase = { M3: 6, M4: 7, M5: 8 }[u.id];
      const all = plan.packets.filter((p) => p.phase === phase);
      items = all.filter((p) => p.status !== 'done');
      done = all.filter((p) => p.status === 'done');
      const count = (key) => Object.entries(all.flatMap((p) => p[key] ?? []).reduce((a, k) => ({ ...a, [k]: (a[k] ?? 0) + 1 }), {})).sort(([a], [b]) => a.localeCompare(b));
      extra = {
        engines: count('engines').map(([k, n]) => ({ id: k, packets: n })),
        kernels: count('kernels').map(([k, n]) => ({ id: k, name: KERNELS[k] ?? k, packets: n })),
        decisions_open: all.filter((p) => p.kind === 'decision' && p.status !== 'done').length,
        provisional: all.filter((p) => p.confidence === 'provisional').length,
        gates: all.filter((p) => p.kind === 'gate').map((p) => p.id),
      };
    }
    const rem = sumPoints(items, true);
    const fin = sumPoints(done);
    const beta = u.beta_weeks ?? [0, 0];
    ms.push({
      id: u.id,
      name: u.name,
      execution_phases: u.execution_phases,
      key_stage: u.key_stage,
      packets_remaining: items.length,
      packets_done: done.length,
      points_remaining: rem.nominal,
      points_remaining_range: [rem.lo, rem.hi],
      points_done: fin.nominal,
      pct_done: rem.nominal + fin.nominal ? round1((fin.nominal / (rem.nominal + fin.nominal)) * 100) : 0,
      build_weeks: sp.low ? [round1(rem.lo / sp.high), round1(rem.hi / sp.low)] : null,
      beta_weeks: beta,
      unlocks: u.unlocks,
      ...extra,
    });
  }
  // Cumulative window: earliest = fastest speed, smallest estimates, shortest beta; latest = the opposite.
  let early = 0;
  let late = 0;
  const addWeeks = (iso, w) => {
    const d = new Date(`${iso}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + Math.round(w * 7));
    return d.toISOString().slice(0, 10);
  };
  for (const m of ms) {
    if (!m.build_weeks) continue;
    early += m.build_weeks[0] + m.beta_weeks[0];
    late += m.build_weeks[1] + m.beta_weeks[1];
    m.window = { earliest: addWeeks(today, early), latest: addWeeks(today, late) };
  }
  // Overlays: a named set of packets (v1 or plan) that crosses milestones, e.g. one business's path to go-live.
  // Not added to the totals (its packets are already counted); its window starts where its 'after' milestone ends.
  const overlays = [];
  const v1ById = new Map(v1.map((p) => [p.id, p]));
  const planById = new Map(plan.packets.map((p) => [p.id, p]));
  for (const o of unlocks.overlays ?? []) {
    const items = o.packet_ids.map((id) => v1ById.get(id) ?? planById.get(id)).filter(Boolean);
    const unknown = o.packet_ids.filter((id) => !v1ById.has(id) && !planById.has(id));
    const left = items.filter((p) => p.status !== 'done');
    const rem = sumPoints(left, true);
    const fin = sumPoints(items.filter((p) => p.status === 'done'));
    const anchor = ms.find((m) => m.id === o.after)?.window ?? { earliest: today, latest: today };
    const bw = sp.low ? [round1(rem.lo / sp.high), round1(rem.hi / sp.low)] : null;
    const beta = o.beta_weeks ?? [0, 0];
    overlays.push({
      id: o.id, name: o.name, after: o.after, key_stage: o.key_stage, note: o.note,
      packets_remaining: left.length, packets_done: items.length - left.length, unknown_ids: unknown,
      points_remaining: rem.nominal, points_remaining_range: [rem.lo, rem.hi], points_done: fin.nominal,
      pct_done: rem.nominal + fin.nominal ? round1((fin.nominal / (rem.nominal + fin.nominal)) * 100) : 0,
      build_weeks: bw, beta_weeks: beta, unlocks: o.unlocks,
      window: bw ? { earliest: addWeeks(anchor.earliest, bw[0] + beta[0]), latest: addWeeks(anchor.latest, bw[1] + beta[1]) } : null,
    });
  }
  const totalRem = ms.reduce((s, m) => s + m.points_remaining, 0);
  const totalDone = ms.reduce((s, m) => s + m.points_done, 0);
  return {
    _generated: { by: 'scripts/agent-memory/roadmap.mjs', today, v1_main_sha: v1Status._generated?.main_sha ?? null, plan_state: plan._about?.state ?? null },
    speed: { ...sp, unit: 'points per week, v1 compacted packets on main', weeks },
    total: { points_remaining: totalRem, points_done: totalDone, pct_done: round1((totalDone / (totalRem + totalDone)) * 100) },
    milestones: ms,
    overlays,
    calendar_assumption: unlocks._about.calendar_assumption,
  };
}

export function renderRoadmapMd(r) {
  const L = [
    '# KEYFLOWOS and KEY: roadmap (generated)',
    '',
    `Generated by \`${r._generated.by}\` on ${r._generated.today} from V1-STATUS.json (main \`${String(r._generated.v1_main_sha).slice(0, 8)}\`), PROGRAMME-PLAN-001.json, WORK-LEDGER.json and ROADMAP-UNLOCKS.json. Do not edit: change those and re-run.`,
    '',
    `Whole programme: ${r.total.points_remaining} points to go, ${r.total.points_done} done (${r.total.pct_done}% by points).`,
    `Measured speed: ${r.speed.low} to ${r.speed.high} points a week (weeks ${r.speed.weeks_used.join(', ') || 'none'}). ${r.calendar_assumption}`,
    '',
    '## Timeline',
    '',
    '| Milestone | KEY stage | Packets left | Points left | Done | Build weeks | Beta weeks | Window (earliest to latest) |',
    '|---|---|---|---|---|---|---|---|',
    ...r.milestones.map((m) => `| ${m.id} ${m.name} | ${m.key_stage ?? '-'} | ${m.packets_remaining} | ${m.points_remaining}${m.points_remaining_range[1] !== m.points_remaining ? ` (${m.points_remaining_range[0]}-${m.points_remaining_range[1]})` : ''} | ${m.pct_done}% | ${m.build_weeks ? m.build_weeks.join(' to ') : 'runs alongside'} | ${m.beta_weeks.join(' to ')} | ${m.window ? `${m.window.earliest} to ${m.window.latest}` : '-'} |`),
    '',
    'The window assumes the milestones run one after another at the measured speed. Lanes run in parallel inside a milestone, and a later phase may start early where its packets do not depend on an unfinished one, so the earliest dates are reachable only with both lanes at full speed.',
    '',
  ];
  for (const m of r.milestones) {
    L.push(`## ${m.id}: ${m.name}`, '', `Execution phases ${m.execution_phases.join(', ')}. KEY maturity stage reached: ${m.key_stage ?? 'none'}.`, '');
    if (m.in_flight != null) L.push(`In flight: ${m.in_flight}. v1 packets counted done on unchecked evidence: ${m.uncertain_done}. Owner questions open: ${m.owner_questions_open}.`, '');
    L.push('What it unlocks:', ...m.unlocks.map((u) => `- ${u}`), '');
    if (m.engines?.length) L.push(`Engines: ${m.engines.map((e) => `${e.id} (${e.packets})`).join(', ')}.`);
    if (m.kernels?.length) L.push(`Kernels: ${m.kernels.map((k) => `${k.id} ${k.name} (${k.packets})`).join(', ')}.`);
    if (m.gates?.length) L.push(`Closing gates: ${m.gates.join(', ')}.`);
    if (m.decisions_open != null) L.push(`Decision packets open: ${m.decisions_open}. Provisional packets (re-cut when their design lands): ${m.provisional}.`);
    L.push('');
  }
  for (const o of r.overlays ?? []) {
    L.push(`## Overlay ${o.id}: ${o.name}`, '', `${o.note} Starts after ${o.after}. Packets left: ${o.packets_remaining} (${o.points_remaining} points${o.points_remaining_range[1] !== o.points_remaining ? `, ${o.points_remaining_range[0]}-${o.points_remaining_range[1]}` : ''}), ${o.pct_done}% done. Window: ${o.window ? `${o.window.earliest} to ${o.window.latest}` : '-'}.`, '');
    if (o.unknown_ids.length) L.push(`Ids not found in either plan: ${o.unknown_ids.join(', ')}.`, '');
    L.push('What it unlocks:', ...o.unlocks.map((u) => `- ${u}`), '');
  }
  L.push('## Limits', '', '- Speed is measured from v1 packets only; post-v1 packets are larger, need designs first, and more than half are server work done by one lane (Antigravity), so later windows are optimistic: treat the latest date as the planning date.', '- Provisional packets carry a points range; the window uses its ends.', '- Beta weeks are a planning default until the owner sets them.', '');
  return L.join('\n');
}

function main() {
  const args = process.argv.slice(2);
  const root = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
  const read = (p) => JSON.parse(readFileSync(join(root, p), 'utf8'));
  const v1Status = read('docs/reconstruction/handoff/V1-STATUS.json');
  const plan = read('docs/reconstruction/PROGRAMME-PLAN-001.json');
  const ledger = read('docs/reconstruction/WORK-LEDGER.json');
  const unlocks = read('docs/reconstruction/ROADMAP-UNLOCKS.json');
  // The window ends at --today and starts eight weeks before it, so the same inputs give the same output on any day.
  const ti0 = args.indexOf('--today');
  const end = ti0 >= 0 ? args[ti0 + 1] : execFileSync('git', ['log', '-1', '--format=%cs', 'origin/main'], { cwd: root, encoding: 'utf8' }).trim();
  const start = new Date(`${end}T00:00:00Z`); start.setUTCDate(start.getUTCDate() - 56);
  const log = execFileSync('git', ['log', 'origin/main', `--since=${start.toISOString().slice(0, 10)}T00:00:00Z`, `--until=${end}T23:59:59Z`, '--format=%cs %s'], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).split('\n').filter(Boolean);
  const sizeById = new Map(v1Status.packets.map((p) => [p.id, p.size]));
  const ti = args.indexOf('--today');
  const today = ti >= 0 ? args[ti + 1] : execFileSync('git', ['log', '-1', '--format=%cs', 'origin/main'], { cwd: root, encoding: 'utf8' }).trim();
  const r = buildRoadmap({ v1Status, plan, ledger, unlocks, weeks: weeklyPoints(log, sizeById), today });
  const json = `${JSON.stringify(r, null, 1)}\n`;
  const md = renderRoadmapMd(r);
  if (args.includes('--check')) {
    const jp = join(root, OUT_JSON);
    const mp = join(root, OUT_MD);
    const ok = existsSync(jp) && readFileSync(jp, 'utf8') === json && existsSync(mp) && readFileSync(mp, 'utf8') === md;
    console.log(ok ? 'ROADMAP is current.' : 'ROADMAP is stale: run node scripts/agent-memory/roadmap.mjs');
    process.exit(ok ? 0 : 1);
  }
  if (args.includes('--stdout')) { process.stdout.write(md); return; }
  writeFileSync(join(root, OUT_JSON), json);
  writeFileSync(join(root, OUT_MD), md);
  console.log(`roadmap: ${r.total.points_remaining} points to go; speed ${r.speed.low}-${r.speed.high}/week; last window ${r.milestones.at(-1).window?.latest ?? '-'}`);
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) main();
