// JOURNEY-STEP-CENSUS (RND-D-V1-JOURNEYS guard G1, closes FU-L-029): pure functions for the per-step census of the
// live journeys. No I/O. The status rule itself (redStepsByPacket, applyJourneyCensus) and CENSUS_PATH live in
// lib.mjs, which imports nothing: .claude/hooks/session-guard.mjs loads lib.mjs on its own.
//
// The census (CENSUS_PATH) holds one row per journey test in apps/web/e2e/journeys/*.spec.ts: where it is, its
// journey letter and that letter's track (D-263), the plan packets whose definition of done turns it green
// (`owners`), the routes it drives (`surfaces`), and its state at the latest recorded e2e-live run on main
// (`state_on_main`). journey-census.mjs records a run into it from the journeys step's Playwright JSON report.
// status.mjs reads only the committed file: it never fetches CI.

import { CENSUS_PATH } from './lib.mjs';

export { CENSUS_PATH };
export const ROUTE_MAP_PATH = 'docs/reconstruction/journeys/JOURNEY-FILE-ROUTES.json';
export const JOURNEYS_DIR = 'apps/web/e2e/journeys';

/** D-263: journeys G, K and L are the follow-on track; every other journey letter is launch. */
export const JOURNEY_TRACK = Object.freeze({
  A: 'launch', B: 'launch', C: 'launch', D: 'launch', E: 'launch', F: 'launch',
  G: 'follow-on', H: 'launch', I: 'launch', J: 'launch', K: 'follow-on', L: 'follow-on',
});

/** Journey letter of the specs whose step ids do not carry one (sweeps and repros kept in the folder). */
export const FILE_JOURNEY = Object.freeze({
  'accountant-box-keys.spec.ts': 'H', // H9's "Send to my accountant" box (P348)
  'sweep-public-booking-methods.spec.ts': 'F', // BUG-037 on /book/<slug>'s Payment step
});

export const STATES = Object.freeze(['green', 'red', 'tagged', 'not-run', 'unrecorded']);

const STEP_ID_RE = /^([A-Z]{1,2}(?:-[A-Z]+)?-?\d+[a-z]?)(?=[\s:]|$)/;

/** The step id a journey test title starts with ("A1", "E8a", "C-WA1", "AK-01"), or null. */
export function parseStepId(title) {
  return String(title ?? '').match(STEP_ID_RE)?.[1] ?? null;
}

/** The journey letter of a step: from the id ("C-WA1" is C), else from the file (FILE_JOURNEY), else null. */
export function journeyOf(file, stepId) {
  const fromId = stepId?.match(/^([A-L])(?:\d|-WA)/)?.[1];
  return fromId ?? FILE_JOURNEY[file] ?? null;
}

export const trackOf = (journey) => (journey ? JOURNEY_TRACK[journey] ?? null : null);

/** A row's display label: its step id, or its title for a test without one. */
export const rowLabel = (row) => row.id ?? row.title;

const lineAt = (text, index) => text.slice(0, index).split('\n').length;

/** Read one JS string or template literal starting at text[i]; returns { value, end, templated } or null. */
function readLiteral(text, i) {
  const q = text[i];
  if (q !== '"' && q !== "'" && q !== '`') return null;
  let out = '';
  let templated = false;
  let j = i + 1;
  while (j < text.length) {
    const c = text[j];
    if (c === '\\') {
      out += text[j + 1];
      j += 2;
      continue;
    }
    if (c === q) return { value: out, end: j + 1, templated };
    if (q === '`' && c === '$' && text[j + 1] === '{') {
      templated = true;
      let depth = 1;
      j += 2;
      while (j < text.length && depth > 0) {
        if (text[j] === '{') depth += 1;
        else if (text[j] === '}') depth -= 1;
        j += 1;
      }
      out += '${}';
      continue;
    }
    out += c;
    j += 1;
  }
  return null;
}

/** Route literals a block of spec code navigates to: the first argument of goto(...), `${...}` read as a parameter. */
export function gotoRoutes(code) {
  const routes = new Set();
  const re = /\bgoto\(\s*/g;
  let m;
  while ((m = re.exec(code))) {
    const lit = readLiteral(code, m.index + m[0].length);
    if (!lit) continue;
    const route = normalizeRoute(lit.value);
    if (route) routes.add(route);
  }
  return [...routes].sort();
}

/** "/book/${}/product/${}?x=1" -> "/book/<param>/product/<param>"; null for anything that is not an app path. */
export function normalizeRoute(raw) {
  const path = String(raw).split(/[?#]/)[0];
  if (!path.startsWith('/') || path.startsWith('//')) return null;
  const segs = path.split('/').filter(Boolean).map((s) => (/\$\{\}|^\[.*\]$|^<.*>$/.test(s) ? '<param>' : s));
  return `/${segs.join('/')}`;
}

/**
 * The tests a journey spec declares: { file, line, title, title_prefix, tags, surfaces }. A title built from a
 * template literal (E8a/E8b) has title null and title_prefix set to its static start. `surfaces` are the goto()
 * routes of the test body plus those of the same-file helpers the body calls.
 */
export function scanJourneySource(file, text) {
  // Helpers: function declarations and `const x = (async) (` arrows, at any indent. A helper ends at the first
  // closing brace at its own indent (prettier's layout in these specs). Routes reach a test through helpers that
  // call helpers, so they are closed transitively.
  const fnRe = /^([ \t]*)(?:export\s+)?(?:async\s+)?function\s+(\w+)|^([ \t]*)(?:export\s+)?const\s+(\w+)\s*=\s*(?:async\s*)?\(/gm;
  const helpers = new Map();
  let f;
  while ((f = fnRe.exec(text))) {
    const indent = f[1] ?? f[3] ?? '';
    const name = f[2] ?? f[4];
    const rest = text.slice(f.index);
    const close = rest.search(new RegExp(`\\n${indent}\\}`));
    const firstLine = rest.split('\n', 1)[0];
    const end = /;\s*$/.test(firstLine) ? f.index + firstLine.length : close < 0 ? text.length : f.index + close + indent.length + 2;
    const code = text.slice(f.index + firstLine.length, end);
    if (!helpers.has(name)) helpers.set(name, { code, routes: new Set(gotoRoutes(code)) });
  }
  const callsHelper = (code, name) => new RegExp(`(?<![\\w.])${name}\\(`).test(code);
  for (let changed = true; changed; ) {
    changed = false;
    for (const [, h] of helpers) {
      for (const [other, o] of helpers) {
        if (o === h || !callsHelper(h.code, other)) continue;
        for (const r of o.routes) if (!h.routes.has(r)) (h.routes.add(r), (changed = true));
      }
    }
  }
  const helperRoutes = new Map([...helpers].filter(([, h]) => h.routes.size).map(([n, h]) => [n, [...h.routes]]));
  const fileTags = new Set();
  for (const d of text.matchAll(/test\.describe(?:\.\w+)?\([^\n]*?\{\s*tag:\s*(\[[^\]]*\]|"[^"]*"|'[^']*')/g)) {
    for (const t of d[1].matchAll(/@[\w-]+/g)) fileTags.add(t[0]);
  }
  const calls = [];
  const testRe = /(^|[^\w.])test(?:\.(?:skip|fixme|fail|only|slow))?\(\s*/g;
  let t;
  while ((t = testRe.exec(text))) {
    const at = t.index + t[0].length;
    const lit = readLiteral(text, at);
    if (!lit) continue;
    calls.push({ index: t.index + t[1].length, lit });
  }
  return calls.map((c, k) => {
    const body = text.slice(c.lit.end, calls[k + 1]?.index ?? text.length);
    const head = body.slice(0, 200);
    const tags = new Set(fileTags);
    const tagMatch = head.match(/^\s*,\s*\{\s*tag:\s*(\[[^\]]*\]|"[^"]*"|'[^']*')/);
    if (tagMatch) for (const x of tagMatch[1].matchAll(/@[\w-]+/g)) tags.add(x[0]);
    const surfaces = new Set(gotoRoutes(body));
    for (const [name, routes] of helperRoutes) {
      if (callsHelper(body, name)) routes.forEach((r) => surfaces.add(r));
    }
    return {
      file,
      line: lineAt(text, c.index),
      title: c.lit.templated ? null : c.lit.value,
      title_prefix: c.lit.templated ? c.lit.value.split('${}')[0] : null,
      tags: [...tags].sort(),
      surfaces: [...surfaces].sort(),
    };
  });
}

const fileOfReportPath = (p) => String(p ?? '').replace(/\\/g, '/').split('/').pop();

/**
 * Per-test results from a Playwright JSON report (reporter "json"): [{ file, title, project, variant, outcome }].
 * outcome is passed, failed or skipped. A flaky test counts as failed: it failed once in the run.
 */
export function resultsFromPlaywrightJson(report, variant) {
  const out = [];
  const OUTCOME = { expected: 'passed', unexpected: 'failed', flaky: 'failed', skipped: 'skipped' };
  const walk = (suite) => {
    for (const spec of suite.specs ?? []) {
      for (const t of spec.tests ?? []) {
        const outcome = OUTCOME[t.status];
        if (!outcome) throw new Error(`unknown Playwright test status "${t.status}" for ${spec.title}`);
        out.push({ file: fileOfReportPath(spec.file ?? suite.file), title: spec.title, project: t.projectName, variant, outcome });
      }
    }
    for (const s of suite.suites ?? []) walk(s);
  };
  for (const s of report?.suites ?? []) walk(s);
  return out;
}

const LIST_LINE_RE = /^(?:\S+Z\s+)?\s*(✓|✘|-)\s+\d+\s+\[([\w-]+)\]\s+›\s+(\S+?\.spec\.ts):\d+:\d+\s+›\s+(.*)$/;

/**
 * Per-test results from the `list` reporter's lines in a CI job log (the journeys step's only output before this
 * packet added the JSON report). Same shape as resultsFromPlaywrightJson.
 */
export function resultsFromListLog(text, variant) {
  const out = [];
  const lines = String(text).split('\n');
  // In a GitHub job log each step opens with "##[group]Run <command>": read only the journeys step's lines (not
  // Release 0's or the harness self-check's), as its JSON report would. Plain list output is read whole.
  const grouped = lines.some((l) => /##\[group\]Run /.test(l));
  let inJourneys = !grouped;
  for (const raw of lines) {
    if (grouped && /##\[group\]Run /.test(raw)) inJourneys = /playwright test e2e\/journeys\/ /.test(raw);
    if (!inJourneys) continue;
    const m = raw.replace(/\r$/, '').match(LIST_LINE_RE);
    if (!m) continue;
    const path = m[4].replace(/\s+\((?:[\d.]+(?:ms|s|m|h))\)\s*$/, '').trimEnd();
    const parts = path.split(' › ');
    out.push({
      file: fileOfReportPath(m[3]),
      title: parts[parts.length - 1].replace(/\s+\(retry #\d+\)$/, ''),
      project: m[2],
      variant,
      outcome: m[1] === '✓' ? 'passed' : m[1] === '✘' ? 'failed' : 'skipped',
    });
  }
  return out;
}

/**
 * Why a Playwright JSON report must not be recorded (gate review F2): top-level errors (a web server that never
 * started, a config error), no results, or per-test statuses that disagree with the report's own stats.
 */
export function playwrightReportProblems(report, results, label) {
  const problems = [];
  const errors = report?.errors ?? [];
  if (errors.length) problems.push(`${label}: the report has ${errors.length} top-level error(s): ${String(errors[0]?.message ?? JSON.stringify(errors[0])).split('\n')[0]}`);
  if (!results.length) problems.push(`${label}: the report holds no test results`);
  const st = report?.stats;
  if (st && ['expected', 'unexpected', 'flaky', 'skipped'].every((k) => Number.isFinite(st[k]))) {
    const n = (o) => results.filter((r) => r.outcome === o).length;
    const want = { passed: st.expected, failed: st.unexpected + st.flaky, skipped: st.skipped };
    for (const [o, w] of Object.entries(want)) if (n(o) !== w) problems.push(`${label}: ${n(o)} ${o} result(s) read, but the report's stats say ${w}`);
  } else {
    problems.push(`${label}: the report has no stats to check the results against`);
  }
  return problems;
}

/**
 * The same for a job log's list output: the journeys step must have printed its summary ("N passed", "N failed",
 * ...), the counts read must match it, and nothing may be "interrupted" or "did not run".
 */
export function listLogProblems(text, results, label) {
  const problems = [];
  const lines = String(text).split('\n');
  const grouped = lines.some((l) => /##\[group\]Run /.test(l));
  let inJourneys = !grouped;
  const summary = {};
  for (const raw of lines) {
    if (grouped && /##\[group\]Run /.test(raw)) inJourneys = /playwright test e2e\/journeys\/ /.test(raw);
    if (!inJourneys || /##\[notice\]/.test(raw)) continue;
    const m = raw.replace(/\r$/, '').match(/^(?:\S+Z)?\s+(\d+) (failed|passed|skipped|flaky|interrupted|did not run)\b/);
    if (m) summary[m[2]] = Number(m[1]);
  }
  if (!Object.keys(summary).length) problems.push(`${label}: no Playwright summary for the journeys step (the run did not finish)`);
  for (const k of ['interrupted', 'did not run']) if (summary[k]) problems.push(`${label}: ${summary[k]} test(s) ${k}`);
  if (!results.length) problems.push(`${label}: no test results in the log`);
  const n = (o) => results.filter((r) => r.outcome === o).length;
  if (Object.keys(summary).length) {
    const want = { passed: summary.passed ?? 0, failed: (summary.failed ?? 0) + (summary.flaky ?? 0), skipped: summary.skipped ?? 0 };
    for (const [o, w] of Object.entries(want)) if (n(o) !== w) problems.push(`${label}: ${n(o)} ${o} result(s) read, but the summary says ${w}`);
  }
  return problems;
}

/** Whole-run refusals: a missing required variant, or a sha that is not given or not on main. */
export function runProblems({ variants, sha, shaOnMain }) {
  const problems = [];
  for (const v of REQUIRED_VARIANTS) if (!variants.includes(v)) problems.push(`the run has no ${v} report: record both ${REQUIRED_VARIANTS.join(' and ')}`);
  if (!/^[0-9a-f]{40}$/.test(sha ?? '')) problems.push(`--sha must be the run's full 40-character commit sha, got "${sha ?? ''}"`);
  else if (!shaOnMain) problems.push(`${sha} is not on main: only a run on main is recorded`);
  return problems;
}

/** The row a result belongs to: same file and same title (a template row stores its expanded title). */
export function rowMatches(row, file, title) {
  return row.file === file && row.title === title;
}

/** The variants a run must carry to be recorded: the two automatic journeys jobs of e2e-live.yml. */
export const REQUIRED_VARIANTS = Object.freeze(['ai-disabled', 'key-disabled']);

/**
 * A row's state from its stored per-variant results: red when any result failed, green when any passed (and none
 * failed), else tagged (the test carries a tag) or not-run. recordRun writes it and the census check recomputes it,
 * so a hand edit of state_on_main cannot pass. A row with no results at all may also read "unrecorded".
 */
export function stateFromResults(results, tags) {
  const outcomes = Object.values(results ?? {}).flatMap((v) => Object.values(v ?? {}));
  if (outcomes.includes('failed')) return 'red';
  if (outcomes.includes('passed')) return 'green';
  return (tags ?? []).length ? 'tagged' : 'not-run';
}

/**
 * Write one run's results into the census. Each row's state comes from stateFromResults. A row recorded red stays
 * red (with the results and run that showed it) until a run shows it passing: a step the new run skipped, filtered
 * out or never reached does not clear red. `run` is { run_id, sha, jobs: { <variant>: <job id> }, source }.
 * Returns { census, unmatched }.
 */
export function recordRun(census, results, run) {
  const byRow = new Map();
  const unmatched = [];
  for (const r of results) {
    const row = census.rows.find((x) => rowMatches(x, r.file, r.title));
    if (!row) {
      unmatched.push(r);
      continue;
    }
    if (!byRow.has(row)) byRow.set(row, []);
    byRow.get(row).push(r);
  }
  const rows = census.rows.map((row) => {
    const rs = byRow.get(row) ?? [];
    const results_by_variant = {};
    for (const r of rs) {
      const v = (results_by_variant[r.variant] ??= {});
      // The same test can run twice in one project (a describe loop): failed beats skipped beats passed.
      const rank = { failed: 2, skipped: 1, passed: 0 };
      if (!v[r.project] || rank[r.outcome] > rank[v[r.project]]) v[r.project] = r.outcome;
    }
    const state = stateFromResults(results_by_variant, row.tags);
    // Sticky red (gate review F2): only a pass clears it.
    if (row.state_on_main === 'red' && state !== 'red' && state !== 'green') return { ...row, state_run: row.state_run ?? null };
    const wanted = state === 'red' ? 'failed' : state === 'green' ? 'passed' : null;
    const jobs = [...new Set(rs.filter((r) => wanted && r.outcome === wanted).map((r) => run.jobs?.[r.variant]).filter(Boolean))].map(String).sort();
    return { ...row, state_on_main: state, state_jobs: jobs, results: results_by_variant, state_run: String(run.run_id) };
  });
  return {
    census: { ...census, recorded_run: { ...run, jobs: run.jobs ?? {} }, rows },
    unmatched,
  };
}

/**
 * Bring the census rows in line with the spec sources: refresh file:line, tags, journey, track and the derived
 * surfaces of every row whose test still exists; add a row (no owner, state unrecorded) for a test with none.
 * Owners, proposed owners, extra surfaces and recorded states are kept. A row whose test is gone is kept, so the
 * census spec reports it rather than the script dropping it. With the plan's tracks (trackById), launch_covered is
 * refreshed too. A templated test (E8a/E8b) gets no new row here:
 * its rows carry the expanded titles a run reports.
 */
export function syncCensus(census, scanned, trackById = null) {
  const covered = (row) => (trackById ? { ...row, launch_covered: launchCovered(row, trackById) } : row);
  const rows = census.rows.map((row) => {
    const src = scanned.find((s) => s.file === row.file && (s.title === row.title || (s.title_prefix != null && row.template && row.title.startsWith(s.title_prefix))));
    if (!src) return covered(row);
    return covered(withDerived({ ...row, line: src.line, tags: src.tags, surfaces_auto: src.surfaces }));
  });
  for (const s of scanned) {
    if (s.title == null) continue;
    if (rows.some((r) => rowMatches(r, s.file, s.title))) continue;
    rows.push(
      covered(withDerived({
        id: parseStepId(s.title),
        file: s.file,
        line: s.line,
        title: s.title,
        tags: s.tags,
        owners: [],
        proposed_owners: [],
        surfaces_auto: s.surfaces,
        surfaces_extra: [],
        state_on_main: 'unrecorded',
        state_jobs: [],
        results: {},
      })),
    );
  }
  rows.sort((a, b) => (a.file === b.file ? a.line - b.line || a.title.localeCompare(b.title) : a.file.localeCompare(b.file)));
  return { ...census, rows };
}

/** Fill the fields computed from others: journey, track, surfaces (auto plus extra). */
export function withDerived(row) {
  const id = row.id ?? parseStepId(row.title);
  const journey = journeyOf(row.file, id);
  const surfaces = [...new Set([...(row.surfaces_auto ?? []), ...(row.surfaces_extra ?? [])])].sort();
  return { ...row, id, journey, track: trackOf(journey), surfaces };
}

/** launch_covered (G1): true when any owner is a launch-track plan packet. Needs the plan, so it is computed here. */
export function launchCovered(row, trackById) {
  return (row.owners ?? []).some((o) => trackById.get(o) === 'launch');
}
