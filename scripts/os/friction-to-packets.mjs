#!/usr/bin/env node
/**
 * OS.md Friction-to-Execution-Packet Bridge (Loop 4 / Phase 3)
 *
 * Reads captured Friction Packets (`*.yaml`) from `architecture/os/inbox/friction/`
 * (or `--dir <path>`), deduplicates by `fingerprint`, ranks by
 * `Priority = Frequency × Severity × RecencyDecay`, and emits bounded
 * Execution Packet drafts conforming to `docs/development/EXECUTION_CONTROL_STANDARD.md`.
 *
 * Respects `architecture/os/OS.md`: read-only synthesis -> human PR gate.
 * Never mutates code, tests, or OS.md directly.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SEVERITY_WEIGHT = {
  low: 1,
  medium: 2,
  high: 3,
  critical: 4,
};

const HALF_LIFE_DAYS = 7;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Minimal flat+1-level YAML parser for friction packets produced by
 * `serializeFrictionPacketYaml` (zero external dependencies).
 */
export function parseFrictionPacketYaml(raw) {
  const result = {};
  let section = null;
  for (const line of raw.split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    const isIndented = /^\s{2,}/.test(line);
    const trimmed = line.trim();
    const colonIdx = trimmed.indexOf(':');
    if (colonIdx === -1) continue;
    const key = trimmed.slice(0, colonIdx).trim();
    let val = trimmed.slice(colonIdx + 1).trim();

    if (!isIndented && val === '') {
      section = key;
      result[section] = {};
      continue;
    }

    if (val.startsWith('"') && val.endsWith('"')) {
      val = val.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, '\\');
    } else if (/^\d+$/.test(val)) {
      val = Number(val);
    }

    if (isIndented && section) {
      result[section][key] = val;
    } else {
      section = null;
      result[key] = val;
    }
  }
  return result;
}

export function clusterFrictionPackets(packets, nowMs = Date.now()) {
  const clusters = new Map();

  for (const p of packets) {
    const fp = p.fingerprint || `fp_unknown_${p.id || '0'}`;
    const severity = SEVERITY_WEIGHT[p.severity] ? p.severity : 'medium';
    const capturedMs = p.captured_at ? Date.parse(p.captured_at) : nowMs;
    const validMs = Number.isFinite(capturedMs) ? capturedMs : nowMs;

    const existing = clusters.get(fp);
    if (!existing) {
      clusters.set(fp, {
        fingerprint: fp,
        category: p.category || 'ux_friction',
        severity,
        route: p.route || '/unknown',
        module: p.module || 'app',
        summary: p.summary || 'Captured friction event',
        frequency: 1,
        firstSeenMs: validMs,
        lastSeenMs: validMs,
        gitShas: new Set(p.git_sha && p.git_sha !== 'unknown' ? [p.git_sha] : []),
        correlationIds: new Set(
          p.correlation_id && p.correlation_id !== 'none' ? [p.correlation_id] : [],
        ),
        serverTrace: p.server_trace || null,
        candidateEvalFixture: p.candidate_eval_fixture || null,
        packetIds: [p.id || fp],
      });
      continue;
    }

    existing.frequency += 1;
    if (SEVERITY_WEIGHT[severity] > SEVERITY_WEIGHT[existing.severity]) {
      existing.severity = severity;
    }
    if (validMs < existing.firstSeenMs) existing.firstSeenMs = validMs;
    if (validMs > existing.lastSeenMs) {
      existing.lastSeenMs = validMs;
      if (p.summary) existing.summary = p.summary;
    }
    if (p.git_sha && p.git_sha !== 'unknown') existing.gitShas.add(p.git_sha);
    if (p.correlation_id && p.correlation_id !== 'none') {
      existing.correlationIds.add(p.correlation_id);
    }
    if (!existing.serverTrace && p.server_trace) existing.serverTrace = p.server_trace;
    if (!existing.candidateEvalFixture && p.candidate_eval_fixture) {
      existing.candidateEvalFixture = p.candidate_eval_fixture;
    }
    existing.packetIds.push(p.id || fp);
  }

  return Array.from(clusters.values())
    .map((c) => {
      const ageDays = Math.max(0, (nowMs - c.lastSeenMs) / MS_PER_DAY);
      const decay = Math.exp(-(Math.LN2 * ageDays) / HALF_LIFE_DAYS);
      const priorityScore = Math.round(c.frequency * SEVERITY_WEIGHT[c.severity] * decay * 100) / 100;
      return {
        fingerprint: c.fingerprint,
        category: c.category,
        severity: c.severity,
        route: c.route,
        module: c.module,
        summary: c.summary,
        frequency: c.frequency,
        priorityScore,
        firstSeenAt: new Date(c.firstSeenMs).toISOString(),
        lastSeenAt: new Date(c.lastSeenMs).toISOString(),
        gitShas: Array.from(c.gitShas),
        correlationIds: Array.from(c.correlationIds),
        serverTrace: c.serverTrace,
        candidateEvalFixture: c.candidateEvalFixture,
        packetIds: c.packetIds,
      };
    })
    .sort((a, b) => b.priorityScore - a.priorityScore || b.frequency - a.frequency);
}

export function renderExecutionPacketDraft(cluster, rank = 1) {
  const lines = [
    `## Execution Packet Draft #${rank}: ${cluster.fingerprint}`,
    '',
    `- **State:** \`CHARACTERIZING\``,
    `- **Health:** \`YELLOW / FRICTION\``,
    `- **Category:** \`${cluster.category}\` | **Severity:** \`${cluster.severity}\` | **Priority Score:** \`${cluster.priorityScore}\` (${cluster.frequency}× observed)`,
    `- **Route / Module:** \`${cluster.route}\` (\`${cluster.module}\`)`,
    `- **Summary:** ${cluster.summary}`,
    `- **Observed Window:** ${cluster.firstSeenAt} → ${cluster.lastSeenAt}`,
    `- **Source Packets:** ${cluster.packetIds.join(', ')}`,
  ];

  if (cluster.correlationIds.length > 0) {
    lines.push(`- **Correlation IDs:** ${cluster.correlationIds.join(', ')}`);
  }
  if (cluster.serverTrace) {
    lines.push(
      `- **Server Trace:** \`${cluster.serverTrace.method} ${cluster.serverTrace.route}\` → HTTP \`${cluster.serverTrace.status}\` (${cluster.serverTrace.duration_ms}ms)`,
    );
  }

  lines.push('');
  lines.push('### Required Ratchet Contract (EXECUTION_CONTROL_STANDARD)');
  lines.push('1. Write a failing deterministic Vitest regression spec (or graduate the fixture into `cortex-trajectory-eval-suite.ts`) reproducing this fingerprint.');
  lines.push('2. Run the negative control (verify the new spec fails before the fix).');
  lines.push('3. Implement the minimal scoped fix on an `impl/*` branch.');
  lines.push('4. Open a PR for human review and merge (never auto-deploy or merge your own PR).');
  lines.push('5. Post-merge 72h verification: confirm zero new occurrences of `' + cluster.fingerprint + '` before marking `VERIFIED_RESOLVED`.');

  if (cluster.candidateEvalFixture) {
    lines.push('');
    lines.push('### Auto-Generated Candidate Eval Fixture');
    lines.push('```json');
    lines.push(JSON.stringify(cluster.candidateEvalFixture, null, 2));
    lines.push('```');
  }

  lines.push('');
  return lines.join('\n');
}

export function loadPacketsFromDir(dirPath) {
  if (!fs.existsSync(dirPath)) return [];
  const files = fs
    .readdirSync(dirPath)
    .filter((f) => f.endsWith('.yaml') || f.endsWith('.yml'))
    .sort();
  return files.map((file) => {
    const raw = fs.readFileSync(path.join(dirPath, file), 'utf8');
    return parseFrictionPacketYaml(raw);
  });
}

function main() {
  const args = process.argv.slice(2);
  let dir = path.resolve(process.cwd(), 'architecture/os/inbox/friction');
  let top = 3;
  let jsonOut = false;

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--dir' && args[i + 1]) dir = path.resolve(args[++i]);
    else if (args[i] === '--top' && args[i + 1]) top = Math.max(1, parseInt(args[++i], 10) || 3);
    else if (args[i] === '--json') jsonOut = true;
  }

  const packets = loadPacketsFromDir(dir);
  const clusters = clusterFrictionPackets(packets).slice(0, top);

  if (jsonOut) {
    console.log(JSON.stringify({ dir, totalPackets: packets.length, clusters }, null, 2));
    return;
  }

  if (clusters.length === 0) {
    console.log(`No friction packets found in ${dir}.`);
    return;
  }

  console.log(`# Ranked Friction Execution Packets (${packets.length} captured packets)\n`);
  clusters.forEach((c, idx) => {
    console.log(renderExecutionPacketDraft(c, idx + 1));
  });
}

const thisFile = fileURLToPath(import.meta.url);
if (process.argv[1] && path.resolve(process.argv[1]) === thisFile) {
  main();
}
