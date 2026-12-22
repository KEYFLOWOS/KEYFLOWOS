#!/usr/bin/env node
/**
 * ORCH-01: Atomic File/Domain Overlap, Capability-Lease & Little's Law WIP Guard.
 *
 * Theoretical foundations (100-year CS & Operations Research):
 *  - Erlang (1917) & Kingman (1961): heavy-traffic queuing latency explodes as rho -> 1.
 *  - Little's Law (1961): W = L / lambda — bounding open PR WIP L bounds merge lead time W.
 *  - Eswaran, Gray, Lorie & Traiger (1976): hierarchical intent/file mutual exclusion.
 *  - Gray & Cheriton (1989): TTL-bounded leases auto-expire on holder crash for liveness.
 *  - Hopp & Spearman (1996): CONWIP pull-based WIP caps.
 *
 * Zero external dependencies (D-403 compliant). Pure Node 22 ESM.
 */

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const DEFAULT_WIP_CAP = 15;

/**
 * Extract explicit stacked-PR dependencies from a PR body.
 * Recognizes `Depends-On: #123` and `Stacked-On: #123` (case-insensitive).
 * @param {string} body
 * @returns {Set<number>}
 */
export function parseDependsOn(body) {
  const deps = new Set();
  if (typeof body !== 'string' || body.length === 0) return deps;
  const re = /\b(?:depends-on|stacked-on)\s*:\s*#(\d+)\b/gi;
  let m;
  while ((m = re.exec(body)) !== null) {
    const n = Number(m[1]);
    if (Number.isInteger(n) && n > 0) deps.add(n);
  }
  return deps;
}

/**
 * Extract canonical capability / packet identifiers from a PR title or body header.
 * Prevents two independent AI chats from implementing duplicate packets.
 * @param {string} title
 * @param {string} [body]
 * @returns {string[]}
 */
export function extractCapabilityIds(title, body = '') {
  const ids = new Set();
  const text = `${title || ''}\n${(body || '').slice(0, 600)}`;
  const re = /\b((?:ORCH|RUN|CD|DM|RR|FU-L|FU|CI-SPEED|CI-STANDARDS|ATLAS|SWP|V1-FU|GATE)-[A-Z0-9]+(?:-[A-Z0-9]+)*)\b/g;
  let m;
  while ((m = re.exec(text)) !== null) {
    ids.add(m[1].toUpperCase());
  }
  return [...ids].sort();
}

/**
 * Normalize a repository-relative POSIX path for exact comparison.
 * @param {string} p
 * @returns {string}
 */
export function normalizePath(p) {
  return String(p || '')
    .replace(/\\/g, '/')
    .replace(/^\.\/+/, '')
    .replace(/\/+/g, '/')
    .trim();
}

/**
 * Check whether a file path falls under a lease prefix (exact file or directory prefix).
 * @param {string} filePath
 * @param {string} leasePattern
 * @returns {boolean}
 */
export function matchesLeasePattern(filePath, leasePattern) {
  const file = normalizePath(filePath);
  const pat = normalizePath(leasePattern).replace(/\/\*\*$/, '/').replace(/\/\*$/, '/');
  if (!file || !pat) return false;
  if (pat.endsWith('/')) return file.startsWith(pat);
  return file === pat || file.startsWith(`${pat}/`);
}

/**
 * Pure conflict, capability-duplication, TTL-lease, and Little's Law WIP evaluator.
 */
export function evaluatePrConflicts(input) {
  const {
    currentPr,
    openPrs = [],
    activeLeases = [],
    nowMs = Date.now(),
    wipCap = DEFAULT_WIP_CAP,
  } = input;

  if (!currentPr || !Number.isInteger(currentPr.number)) {
    throw new TypeError('evaluatePrConflicts: currentPr.number must be an integer');
  }
  if (!Array.isArray(currentPr.files)) {
    throw new TypeError('evaluatePrConflicts: currentPr.files must be an array');
  }

  const currentFiles = [...new Set(currentPr.files.map(normalizePath).filter(Boolean))].sort();
  const currentFileSet = new Set(currentFiles);
  const declaredDeps = parseDependsOn(currentPr.body || '');
  const currentCaps = new Set(extractCapabilityIds(currentPr.title || '', currentPr.body || ''));

  const liveOpenPrs = openPrs.filter(
    (p) => p && (!p.state || String(p.state).toUpperCase() === 'OPEN'),
  );

  const fileConflicts = [];
  const capabilityConflicts = [];

  for (const other of liveOpenPrs) {
    if (other.number === currentPr.number) continue;
    if (declaredDeps.has(other.number)) continue;

    const otherFiles = (other.files || []).map(normalizePath).filter(Boolean);
    const overlapping = otherFiles.filter((f) => currentFileSet.has(f)).sort();
    if (overlapping.length > 0) {
      fileConflicts.push({
        prNumber: other.number,
        title: other.title || '',
        files: [...new Set(overlapping)],
      });
    }

    if (currentCaps.size > 0) {
      const otherCaps = extractCapabilityIds(other.title || '', other.body || '');
      const dupCaps = otherCaps.filter((c) => currentCaps.has(c));
      if (dupCaps.length > 0) {
        capabilityConflicts.push({
          prNumber: other.number,
          title: other.title || '',
          capabilityIds: dupCaps,
        });
      }
    }
  }

  const leaseConflicts = [];
  for (const lease of activeLeases) {
    if (!lease || !Array.isArray(lease.patterns)) continue;
    const expiryMs =
      typeof lease.expiresAt === 'number' ? lease.expiresAt : Date.parse(String(lease.expiresAt));
    if (!Number.isFinite(expiryMs) || expiryMs <= nowMs) continue;
    if (lease.prNumber === currentPr.number) continue;
    if (lease.prNumber && declaredDeps.has(lease.prNumber)) continue;
    if (currentPr.owner && lease.owner && lease.owner === currentPr.owner) continue;

    const hitFiles = currentFiles.filter((f) =>
      lease.patterns.some((pat) => matchesLeasePattern(f, pat)),
    );
    if (hitFiles.length > 0) {
      leaseConflicts.push({
        owner: lease.owner,
        prNumber: lease.prNumber,
        expiresAt: new Date(expiryMs).toISOString(),
        files: hitFiles,
      });
    }
  }

  const openCount = liveOpenPrs.some((p) => p.number === currentPr.number)
    ? liveOpenPrs.length
    : liveOpenPrs.length + 1;
  const utilizationRatio = wipCap > 0 ? Number((openCount / wipCap).toFixed(2)) : 0;
  const wipExceeded = wipCap > 0 && openCount > wipCap;

  const ok =
    fileConflicts.length === 0 &&
    capabilityConflicts.length === 0 &&
    leaseConflicts.length === 0;

  return {
    ok,
    prNumber: currentPr.number,
    checkedFileCount: currentFiles.length,
    declaredDependencies: [...declaredDeps].sort((a, b) => a - b),
    fileConflicts,
    capabilityConflicts,
    leaseConflicts,
    wipStatus: {
      openCount,
      wipCap,
      utilizationRatio,
      wipExceeded,
      queueCycleMultiplier: wipExceeded ? utilizationRatio : 1,
    },
  };
}

export function formatMarkdownSummary(result) {
  const lines = [
    `## ORCH-01 PR Overlap, Capability-Lease & WIP Report (PR #${result.prNumber})`,
    '',
    `- **Conflict Verdict:** ${result.ok ? 'PASS (0 file/capability/lease overlaps)' : 'OVERLAP DETECTED'}`,
    `- **Checked Files:** ${result.checkedFileCount}`,
    `- **Little's Law WIP Pressure:** ${result.wipStatus.openCount} open PRs / cap ${result.wipStatus.wipCap} (${result.wipStatus.utilizationRatio}x${result.wipStatus.wipExceeded ? ' — WIP CAP EXCEEDED, queue wait scales linearly with L/cap' : ' — healthy'})`,
  ];
  if (result.declaredDependencies.length > 0) {
    lines.push(
      `- **Declared Stacked Dependencies:** ${result.declaredDependencies.map((n) => `#${n}`).join(', ')}`,
    );
  }
  if (result.fileConflicts.length > 0) {
    lines.push('', '### Overlapping Open PR Files');
    for (const c of result.fileConflicts) {
      lines.push(`- **PR #${c.prNumber}** (${c.title.slice(0, 70)}): \`${c.files.slice(0, 8).join('`, `')}\`${c.files.length > 8 ? ` (+${c.files.length - 8} more)` : ''}`);
    }
  }
  if (result.capabilityConflicts.length > 0) {
    lines.push('', '### Duplicate Capability / Packet IDs');
    for (const c of result.capabilityConflicts) {
      lines.push(`- **PR #${c.prNumber}** claims identical capability ID(s): \`${c.capabilityIds.join('`, `')}\``);
    }
  }
  if (result.leaseConflicts.length > 0) {
    lines.push('', '### Active TTL Lease Conflicts');
    for (const c of result.leaseConflicts) {
      lines.push(`- **Owner \`${c.owner}\`** (expires ${c.expiresAt}): \`${c.files.join('`, `')}\``);
    }
  }
  return lines.join('\n') + '\n';
}

function runCli() {
  const args = process.argv.slice(2);
  const getFlag = (name) => {
    const idx = args.indexOf(name);
    return idx >= 0 && idx + 1 < args.length ? args[idx + 1] : undefined;
  };
  const prArg = getFlag('--pr');
  const prNumber = Number(prArg);
  if (!Number.isInteger(prNumber) || prNumber <= 0) {
    console.error('Usage: node scripts/orchestration/pr-overlap-lease.mjs --pr <number> [--enforce] [--wip-cap 15] [--leases-file path]');
    process.exit(2);
  }
  const enforce = args.includes('--enforce');
  const wipCap = Number(getFlag('--wip-cap') ?? DEFAULT_WIP_CAP);
  const leasesFile = getFlag('--leases-file');

  const rawPrs = execFileSync(
    'gh',
    ['pr', 'list', '--state', 'open', '--limit', '100', '--json', 'number,title,body,state,headRefName,files'],
    { encoding: 'utf8', maxBuffer: 50 * 1024 * 1024 },
  );
  const parsedPrs = JSON.parse(rawPrs).map((p) => ({
    number: p.number,
    title: p.title,
    body: p.body || '',
    state: p.state || 'OPEN',
    headRefName: p.headRefName || '',
    files: (p.files || []).map((f) => f.path),
  }));

  let currentPr = parsedPrs.find((p) => p.number === prNumber);
  if (!currentPr) {
    const rawSingle = execFileSync(
      'gh',
      ['pr', 'view', String(prNumber), '--json', 'number,title,body,state,headRefName,files'],
      { encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 },
    );
    const s = JSON.parse(rawSingle);
    currentPr = {
      number: s.number,
      title: s.title,
      body: s.body || '',
      state: s.state || 'OPEN',
      headRefName: s.headRefName || '',
      files: (s.files || []).map((f) => f.path),
    };
  }

  let activeLeases = [];
  if (leasesFile && existsSync(leasesFile)) {
    const rawLeases = JSON.parse(readFileSync(leasesFile, 'utf8'));
    activeLeases = Array.isArray(rawLeases.leases) ? rawLeases.leases : [];
  }

  const result = evaluatePrConflicts({
    currentPr,
    openPrs: parsedPrs,
    activeLeases,
    wipCap,
  });

  process.stdout.write(formatMarkdownSummary(result));
  if (enforce && !result.ok) {
    process.exit(1);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runCli();
}
