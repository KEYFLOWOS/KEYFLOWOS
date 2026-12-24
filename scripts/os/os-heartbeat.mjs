#!/usr/bin/env node
/**
 * Living OS Heartbeat & Anti-Amnesia Drift Guard (`scripts/os/os-heartbeat.mjs`).
 *
 * Theoretical foundations:
 *  - Kephart & Chess (IBM Research, IEEE Computer 2003): MAPE-K Knowledge plane must be
 *    continuously re-derived from live sensors, never hand-quoted from stale prose.
 *  - Winters, Manshreck, Wright (Software Engineering at Google): automated documentation
 *    freshness verification prevents operational state rot.
 *
 * Enforces:
 *  1. `architecture/os/state/STATE.md` frontmatter `derived: YYYY-MM-DD` is within
 *     `maxStaleDays` (default 14 days in PR gate, 3 days in daily audit mode).
 *  2. All shrink/grow ledgers parsed by `scripts/os/ledger-sizes.mjs` respect monotonicity
 *     against the values recorded in `STATE.md` (shrink-direction counts must not increase;
 *     grow-direction floors must not decrease; fixed ledgers require a human decision).
 *  3. `architecture/CANONICAL-STATE.md` exists and declares the canonical L0/L1 front door.
 *
 * Pure Node 22 ESM, zero external dependencies (D-403).
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

/**
 * Parse `derived: YYYY-MM-DD` from STATE.md YAML frontmatter.
 *
 * @param {string} stateText
 * @returns {string | null}
 */
export function parseStateDerivedDate(stateText) {
  const m = String(stateText || '').match(/^derived:\s*(\d{4}-\d{2}-\d{2})\s*$/m);
  return m ? m[1] : null;
}

/**
 * Check whether STATE.md's derived date is within `maxStaleDays` of `nowIso`.
 *
 * @param {{ stateText: string, nowIso?: string, maxStaleDays?: number }} input
 */
export function checkStateFreshness({
  stateText,
  nowIso = new Date().toISOString(),
  maxStaleDays = 14,
}) {
  const derived = parseStateDerivedDate(stateText);
  if (!derived) {
    return {
      ok: false,
      derived: null,
      ageDays: null,
      reason: 'OS_STATE_DERIVED_DATE_MISSING: STATE.md frontmatter missing derived: YYYY-MM-DD',
    };
  }
  const derivedMs = Date.parse(`${derived}T00:00:00Z`);
  const nowMs = Date.parse(nowIso);
  if (!Number.isFinite(derivedMs) || !Number.isFinite(nowMs)) {
    return {
      ok: false,
      derived,
      ageDays: null,
      reason: `OS_STATE_INVALID_DATE: derived='${derived}', now='${nowIso}'`,
    };
  }
  const ageDays = Math.floor((nowMs - derivedMs) / 86_400_000);
  if (ageDays > maxStaleDays) {
    return {
      ok: false,
      derived,
      ageDays,
      reason: `OS_STATE_STALE: STATE.md derived ${derived} is ${ageDays}d old (max ${maxStaleDays}d)`,
    };
  }
  return { ok: true, derived, ageDays, reason: null };
}

/**
 * Parse the markdown Ledger Cardinalities table from STATE.md.
 *
 * @param {string} stateText
 * @returns {Map<string, { direction: string, recorded: number, frozen: boolean }>}
 */
export function parseRecordedStateLedgers(stateText) {
  const map = new Map();
  for (const line of String(stateText || '').split(/\r?\n/)) {
    if (!line.startsWith('|')) continue;
    const cols = line.split('|').slice(1, -1).map((c) => c.trim());
    if (cols.length < 5) continue;
    const [name, , direction, rawValue] = cols;
    if (!name || name === 'Ledger' || name.startsWith('---')) continue;
    if (!['shrink', 'grow', 'fixed'].includes(direction)) continue;
    const frozen = /frozen/i.test(rawValue);
    const numMatch = rawValue.replace(/\*/g, '').match(/-?\d+(?:\.\d+)?/);
    if (!numMatch) continue;
    map.set(name, { direction, recorded: Number(numMatch[0]), frozen });
  }
  return map;
}

/**
 * Evaluate live `ledger-sizes.mjs` measurements against STATE.md recorded ceilings.
 *
 * - `shrink`: live > recorded -> REGRESSION (fail-closed)
 * - `shrink`: live < recorded -> TIGHTEN_AVAILABLE (positive debt reduction!)
 * - `grow`: live < recorded -> REGRESSION (fail-closed)
 * - `grow`: live > recorded -> TIGHTEN_AVAILABLE (positive floor improvement!)
 * - `fixed`: live !== recorded -> FROZEN_ESCALATION (unless already marked frozen for human review)
 *
 * @param {{
 *   liveLedgers: Array<{ name: string, direction: string, value: number }>,
 *   recordedLedgers: Map<string, { direction: string, recorded: number, frozen: boolean }>
 * }} input
 */
export function checkLedgerMonotonicity({ liveLedgers, recordedLedgers }) {
  const regressions = [];
  const tightenOpportunities = [];
  const frozenTracked = [];

  for (const live of liveLedgers || []) {
    const rec = recordedLedgers.get(live.name);
    if (!rec) continue;

    if (live.direction === 'shrink') {
      if (live.value > rec.recorded) {
        regressions.push({
          name: live.name,
          direction: 'shrink',
          recorded: rec.recorded,
          live: live.value,
          delta: live.value - rec.recorded,
        });
      } else if (live.value < rec.recorded) {
        tightenOpportunities.push({
          name: live.name,
          direction: 'shrink',
          recorded: rec.recorded,
          live: live.value,
          delta: live.value - rec.recorded,
        });
      }
    } else if (live.direction === 'grow') {
      if (live.value < rec.recorded) {
        regressions.push({
          name: live.name,
          direction: 'grow',
          recorded: rec.recorded,
          live: live.value,
          delta: live.value - rec.recorded,
        });
      } else if (live.value > rec.recorded) {
        tightenOpportunities.push({
          name: live.name,
          direction: 'grow',
          recorded: rec.recorded,
          live: live.value,
          delta: live.value - rec.recorded,
        });
      }
    } else if (live.direction === 'fixed') {
      if (live.value !== rec.recorded) {
        if (rec.frozen) {
          frozenTracked.push({ name: live.name, recorded: rec.recorded, live: live.value });
        } else {
          regressions.push({
            name: live.name,
            direction: 'fixed',
            recorded: rec.recorded,
            live: live.value,
            delta: live.value - rec.recorded,
          });
        }
      }
    }
  }

  return {
    ok: regressions.length === 0,
    regressions,
    tightenOpportunities,
    frozenTracked,
  };
}

/**
 * Full deterministic OS heartbeat evaluation.
 */
export function evaluateOsHeartbeat({
  stateText,
  canonicalText,
  liveLedgers,
  nowIso = new Date().toISOString(),
  maxStaleDays = 14,
}) {
  const freshness = checkStateFreshness({ stateText, nowIso, maxStaleDays });
  const recordedLedgers = parseRecordedStateLedgers(stateText);
  const monotonicity = checkLedgerMonotonicity({ liveLedgers, recordedLedgers });
  const canonicalOk =
    typeof canonicalText === 'string' &&
    canonicalText.includes('ENFORCEMENT-AND-RD-LEDGER.json') &&
    canonicalText.includes('audit-enforcement-truth.mjs');

  const ok = freshness.ok && monotonicity.ok && canonicalOk;
  return {
    ok,
    freshness,
    canonicalOk,
    trackedStateLedgers: recordedLedgers.size,
    totalLiveLedgers: (liveLedgers || []).length,
    monotonicity,
  };
}

function runCli() {
  const args = process.argv.slice(2);
  const asJson = args.includes('--json');
  const maxStaleIdx = args.indexOf('--max-stale-days');
  const maxStaleDays =
    maxStaleIdx >= 0 && args[maxStaleIdx + 1] ? Number(args[maxStaleIdx + 1]) : 14;

  const statePath = path.join(ROOT, 'architecture', 'os', 'state', 'STATE.md');
  const canonicalPath = path.join(ROOT, 'architecture', 'CANONICAL-STATE.md');
  const stateText = fs.readFileSync(statePath, 'utf8');
  const canonicalText = fs.readFileSync(canonicalPath, 'utf8');
  const liveRaw = execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'os', 'ledger-sizes.mjs')], {
    cwd: ROOT,
    encoding: 'utf8',
    maxBuffer: 10 * 1024 * 1024,
  });
  const liveLedgers = JSON.parse(liveRaw);

  const report = evaluateOsHeartbeat({
    stateText,
    canonicalText,
    liveLedgers,
    maxStaleDays,
  });

  if (asJson) {
    process.stdout.write(JSON.stringify(report, null, 2) + '\n');
  } else {
    const lines = [
      `## Living OS Heartbeat (${report.ok ? 'HEALTHY' : 'DRIFT DETECTED'})`,
      '',
      `- **STATE.md derived:** ${report.freshness.derived ?? 'MISSING'} (age ${report.freshness.ageDays ?? '?'}d, max ${maxStaleDays}d)`,
      `- **CANONICAL-STATE.md intact:** ${report.canonicalOk}`,
      `- **Live ledgers measured:** ${report.totalLiveLedgers} (${report.trackedStateLedgers} tracked in STATE.md)`,
      `- **Monotonic regressions:** ${report.monotonicity.regressions.length}`,
      `- **Auto-tighten opportunities:** ${report.monotonicity.tightenOpportunities.length}`,
      `- **Frozen human-review ledgers:** ${report.monotonicity.frozenTracked.length}`,
    ];
    for (const r of report.monotonicity.regressions) {
      lines.push(`  - REGRESSION: \`${r.name}\` (${r.direction}) moved ${r.recorded} -> ${r.live}`);
    }
    for (const t of report.monotonicity.tightenOpportunities) {
      lines.push(`  - TIGHTEN: \`${t.name}\` (${t.direction}) improved ${t.recorded} -> ${t.live}`);
    }
    process.stdout.write(lines.join('\n') + '\n');
  }

  if (!report.ok) {
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runCli();
}
