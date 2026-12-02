#!/usr/bin/env node
// JOURNEY-STEP-CENSUS (RND-D-V1-JOURNEYS guard G1, closes FU-L-029). Keeps the committed per-step census of the
// live journeys (docs/reconstruction/journeys/JOURNEY-STEP-CENSUS.json) and checks it against the journey specs,
// the plan and the file-to-route map (JOURNEY-FILE-ROUTES.json). Local files only: it never fetches CI.
//
//   node scripts/agent-memory/journey-census.mjs sync
//       refresh file:line, tags, journey, track and goto() surfaces from apps/web/e2e/journeys/*.spec.ts, and add
//       a row (no owner yet, state unrecorded) for a test that has none
//   node scripts/agent-memory/journey-census.mjs record --run <run id> --sha <main sha>
//         --report <variant>:<job id>:<path> [--report ...]
//       write state_on_main from the journeys step's per-step results: a Playwright JSON report
//       (the e2e-live artifact journeys-report-<variant>, file journeys-report.json), or, with --list-log, the
//       journeys step's `list` reporter lines from that job's log (runs from before the JSON report existed)
//   node scripts/agent-memory/journey-census.mjs check     exit 1 on any census error (the spec runs the same check)
//   node scripts/agent-memory/journey-census.mjs measure   print the rule counts and the violations by rule
//
// Rules (RND-D-V1-JOURNEYS section 1, G1). The census is wrong when:
//   1. a test in apps/web/e2e/journeys/*.spec.ts has no row, or a row names a test that does not exist;
//   2. a red launch step (A-F, H-J) has no owner, or no owner whose track is launch, unless the row cites a ruling;
//   3. a follow-on packet writes a file under a route that a launch step drives (surfaces), unless a ruling is cited;
//   4. a plan packet has no track.
// Rules 2 to 4 are ratchets: the violations on the committed plan are listed in known_violations, each awaiting
// the owner decision or plan admission its note names. A new violation fails, and so does a listed one that has
// gone (the list only shrinks). Also checked: every owner is a plan packet and every proposed owner is not yet one,
// and a packet whose definition of done names "journey <step>" is an owner of that step.
import { readFileSync, writeFileSync, readdirSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { PLAN_PATH, extractWriteSetPatterns, isTestFilePath, isDocOnlyPath, writeSetMatch } from './lib.mjs';
import {
  CENSUS_PATH,
  ROUTE_MAP_PATH,
  JOURNEYS_DIR,
  STATES,
  scanJourneySource,
  resultsFromPlaywrightJson,
  resultsFromListLog,
  recordRun,
  syncCensus,
  rowLabel,
  launchCovered,
} from './journey-census-lib.mjs';
import { repoRoot } from './git.mjs';

/**
 * The routes a written file serves: an explicit route-map entry first, else the Next.js App Router path under
 * app_router.root (route groups dropped, [x] read as a parameter, cut at the first non-route folder).
 * Returns [] for a file that serves no route (tests, docs, server code, shared code with no entry).
 */
export function routesOfFile(file, routeMap) {
  if (isTestFilePath(file) || isDocOnlyPath(file)) return [];
  for (const e of routeMap.entries ?? []) {
    if (writeSetMatch(file, [e.files]).inside) return [...e.routes];
  }
  const root = routeMap.app_router?.root;
  if (!root || !file.startsWith(`${root}/`)) return [];
  const stop = new Set(routeMap.app_router.non_route_dirs ?? []);
  const segs = file.slice(root.length + 1).split('/');
  const isDir = file.endsWith('/') || segs.at(-1).includes('*');
  const dirs = isDir ? segs.filter(Boolean) : segs.slice(0, -1);
  const route = [];
  for (const s of dirs) {
    if (stop.has(s) || s.startsWith('_') || s.includes('*')) break;
    if (/^\(.*\)$/.test(s)) continue;
    route.push(/^\[.*\]$/.test(s) ? '<param>' : s);
  }
  return [`/${route.join('/')}`];
}

/** Whether a file's route takes part in a surface a step drives: the same path, or a layout/segment above it. */
export function routeCovers(route, surface) {
  if (route === '*') return true;
  const r = route.split('/').filter(Boolean);
  const s = surface.split('/').filter(Boolean);
  if (r.length > s.length) return false;
  return r.every((seg, i) => seg === s[i] || seg === '<param>' || s[i] === '<param>');
}

const DOD_STEP_RE = /\bjourney ((?:[A-L](?:-WA)?\d+[a-z]?))\b/g;

/** Violations of rules 2, 3 and 4 on the current inputs, each as a stable string. */
export function censusViolations({ census, plan, routeMap }) {
  const trackById = new Map(plan.packets.map((p) => [p.id, p.track ?? null]));
  const rule2 = [];
  for (const row of census.rows) {
    if (row.track !== 'launch' || row.state_on_main !== 'red' || row.ruling) continue;
    if (!launchCovered(row, trackById)) rule2.push(`${rowLabel(row)} @ ${row.file}`);
  }
  const launchRows = census.rows.filter((r) => r.track === 'launch');
  const exempt3 = new Set((census.rulings?.rule3 ?? []).map((x) => x.packet));
  const rule3 = [];
  for (const p of plan.packets) {
    if (p.track !== 'follow-on' || exempt3.has(p.id)) continue;
    for (const entry of p.files ?? []) {
      if (/\((?:read|read[- ]only\b[^)]*)\)\s*$/i.test(entry)) continue;
      for (const file of extractWriteSetPatterns(entry)) {
        const routes = routesOfFile(file, routeMap);
        const hit = launchRows.filter((row) => routes.some((rt) => (row.surfaces ?? []).some((s) => routeCovers(rt, s))));
        if (hit.length) rule3.push(`${p.id} -> ${file}`);
      }
    }
  }
  const rule4 = plan.packets.filter((p) => !p.track).map((p) => p.id);
  const uniqSorted = (xs) => [...new Set(xs)].sort();
  return { rule2: uniqSorted(rule2), rule3: uniqSorted(rule3), rule4: uniqSorted(rule4) };
}

/** Every census error, as plain sentences. Empty when the census is consistent with the specs, plan and map. */
export function censusErrors({ census, sources, plan, routeMap }) {
  const errors = [];
  if (!Array.isArray(census?.rows)) return ['the census has no rows array'];
  const planIds = new Set(plan.packets.map((p) => p.id));
  const trackById = new Map(plan.packets.map((p) => [p.id, p.track ?? null]));
  const scanned = sources.flatMap((s) => scanJourneySource(s.file, s.text));
  const seen = new Set();
  for (const row of census.rows) {
    const key = `${row.file} :: ${row.title}`;
    if (seen.has(key)) errors.push(`duplicate row for ${key}`);
    seen.add(key);
    if (!STATES.includes(row.state_on_main)) errors.push(`${rowLabel(row)} (${row.file}): unknown state "${row.state_on_main}"`);
    for (const o of row.owners ?? []) {
      if (!planIds.has(o)) errors.push(`${rowLabel(row)} (${row.file}): owner ${o} is not a plan packet (list it in proposed_owners until the plan admits it)`);
    }
    for (const o of row.proposed_owners ?? []) {
      if (planIds.has(o)) errors.push(`${rowLabel(row)} (${row.file}): proposed owner ${o} is a plan packet now: move it to owners`);
    }
    if (row.launch_covered !== launchCovered(row, trackById)) errors.push(`${rowLabel(row)} (${row.file}): launch_covered should be ${launchCovered(row, trackById)} (run: node scripts/agent-memory/journey-census.mjs sync)`);
    if (row.ruling && !/^D-\d+/.test(row.ruling)) errors.push(`${rowLabel(row)} (${row.file}): ruling "${row.ruling}" is not a ruling id (D-nnn)`);
  }
  // Rule 1: every test has a row, and every row names a test.
  for (const s of scanned) {
    if (s.title != null) {
      if (!census.rows.some((r) => r.file === s.file && r.title === s.title)) {
        errors.push(`rule 1: ${s.file}:${s.line} "${s.title}" has no census row (run: node scripts/agent-memory/journey-census.mjs sync)`);
      }
    } else if (!census.rows.some((r) => r.file === s.file && r.template && r.title.startsWith(s.title_prefix))) {
      errors.push(`rule 1: ${s.file}:${s.line} the templated test "${s.title_prefix}..." has no census row (add one row per title it expands to, with "template": true)`);
    }
  }
  for (const r of census.rows) {
    const exists = r.template
      ? scanned.some((s) => s.file === r.file && s.title_prefix != null && r.title.startsWith(s.title_prefix))
      : scanned.some((s) => s.file === r.file && s.title === r.title);
    if (!exists) errors.push(`rule 1: the row ${rowLabel(r)} (${r.file}) names a test that does not exist: "${r.title}"`);
  }
  // A definition of done that names "journey <step>" makes that packet an owner of the step.
  for (const p of plan.packets) {
    for (const m of String(p.definition_of_done ?? '').matchAll(DOD_STEP_RE)) {
      const rows = census.rows.filter((r) => r.id === m[1]);
      if (!rows.length) errors.push(`${p.id}'s definition of done names journey ${m[1]}, which has no census row`);
      else if (!rows.some((r) => (r.owners ?? []).includes(p.id))) errors.push(`${p.id}'s definition of done names journey ${m[1]}, but the census does not list ${p.id} among its owners`);
    }
  }
  // Rules 2 to 4: ratchets against known_violations.
  const actual = censusViolations({ census, plan, routeMap });
  for (const rule of ['rule2', 'rule3', 'rule4']) {
    const known = new Set(census.known_violations?.[rule] ?? []);
    for (const v of actual[rule]) if (!known.has(v)) errors.push(`${rule.replace('rule', 'rule ')}: new violation: ${v}`);
    for (const v of known) if (!actual[rule].includes(v)) errors.push(`${rule.replace('rule', 'rule ')}: ${v} is listed in known_violations but no longer happens: remove it`);
  }
  return errors;
}

/** The rule counts that `measure` prints. */
export function measureCensus({ census, plan, routeMap }) {
  const v = censusViolations({ census, plan, routeMap });
  const states = {};
  for (const r of census.rows) states[r.state_on_main] = (states[r.state_on_main] ?? 0) + 1;
  const followOn = plan.packets.filter((p) => p.track === 'follow-on');
  return {
    rows: census.rows.length,
    states,
    plan_packets: plan.packets.length,
    packets_without_track: v.rule4.length,
    follow_on_packets: followOn.length,
    follow_on_packets_writing_a_launch_route: new Set(v.rule3.map((x) => x.split(' -> ')[0])).size,
    violations: v,
  };
}

function readSources(root) {
  const dir = join(root, JOURNEYS_DIR);
  return readdirSync(dir)
    .filter((f) => f.endsWith('.spec.ts'))
    .sort()
    .map((file) => ({ file, text: readFileSync(join(dir, file), 'utf8') }));
}

const readJson = (root, p) => JSON.parse(readFileSync(join(root, p), 'utf8'));
const writeJson = (root, p, v) => writeFileSync(join(root, p), `${JSON.stringify(v, null, 1)}\n`);

function main() {
  const [cmd, ...args] = process.argv.slice(2);
  const usage = 'usage: node scripts/agent-memory/journey-census.mjs sync | check | measure | record --run <id> --sha <sha> --report <variant>:<job id>:<path> [--report ...] [--list-log]';
  const root = repoRoot();
  const census = readJson(root, CENSUS_PATH);
  if (cmd === 'sync') {
    const plan = readJson(root, PLAN_PATH);
    const trackById = new Map(plan.packets.map((p) => [p.id, p.track ?? null]));
    const next = syncCensus(census, readSources(root).flatMap((s) => scanJourneySource(s.file, s.text)), trackById);
    writeJson(root, CENSUS_PATH, next);
    console.log(`synced ${next.rows.length} rows into ${CENSUS_PATH}`);
    return;
  }
  if (cmd === 'record') {
    const opt = { reports: [] };
    for (let i = 0; i < args.length; i += 1) {
      if (args[i] === '--run') opt.run = args[(i += 1)];
      else if (args[i] === '--sha') opt.sha = args[(i += 1)];
      else if (args[i] === '--report') opt.reports.push(args[(i += 1)]);
      else if (args[i] === '--list-log') opt.listLog = true;
      else throw new Error(`unknown argument ${args[i]}\n${usage}`);
    }
    if (!opt.run || !/^[0-9a-f]{7,40}$/.test(opt.sha ?? '') || !opt.reports.length) throw new Error(usage);
    const jobs = {};
    const results = [];
    for (const spec of opt.reports) {
      const m = spec.match(/^([\w-]+):(\d+):(.+)$/);
      if (!m) throw new Error(`--report wants <variant>:<job id>:<path>, got ${spec}`);
      jobs[m[1]] = m[2];
      const text = readFileSync(m[3], 'utf8');
      results.push(...(opt.listLog ? resultsFromListLog(text, m[1]) : resultsFromPlaywrightJson(JSON.parse(text), m[1])));
    }
    if (!results.length) throw new Error('no per-step results found in the reports');
    const { census: next, unmatched } = recordRun(census, results, {
      run_id: String(opt.run),
      sha: opt.sha,
      jobs,
      source: opt.listLog ? 'list-reporter lines in the job logs' : 'Playwright JSON report (journeys-report-<variant>)',
    });
    if (unmatched.length) {
      const names = [...new Set(unmatched.map((u) => `${u.file} "${u.title}"`))];
      throw new Error(`results with no census row (run sync, or add the template rows):\n${names.join('\n')}`);
    }
    writeJson(root, CENSUS_PATH, next);
    const states = {};
    for (const r of next.rows) states[r.state_on_main] = (states[r.state_on_main] ?? 0) + 1;
    console.log(`recorded run ${opt.run} (${opt.sha.slice(0, 9)}): ${JSON.stringify(states)}`);
    return;
  }
  const plan = readJson(root, PLAN_PATH);
  const routeMap = readJson(root, ROUTE_MAP_PATH);
  if (cmd === 'check') {
    const errors = censusErrors({ census, sources: readSources(root), plan, routeMap });
    for (const e of errors) console.error(e);
    console.log(errors.length ? `${errors.length} census error(s)` : `census consistent: ${census.rows.length} rows`);
    process.exit(errors.length ? 1 : 0);
  }
  if (cmd === 'measure') {
    console.log(JSON.stringify(measureCensus({ census, plan, routeMap }), null, 1));
    return;
  }
  console.error(usage);
  process.exit(2);
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) main();
