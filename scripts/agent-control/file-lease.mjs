#!/usr/bin/env node
/**
 * Pre-Code Multi-Chat File-Lease Lock (`scripts/agent-control/file-lease.mjs`).
 *
 * Theoretical foundation:
 *  - Coordination as an Architectural Layer for LLM-Based Multi-Agent Systems (arXiv:2605.03310):
 *    explicit TTL resource leasing prevents concurrent agent lanes (Antigravity, Claude,
 *    ChatGPT, Codex) from editing overlapping files and creating duplicate/conflicting PRs.
 *
 * Pure Node 22 ESM, zero external dependencies (D-403).
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const DEFAULT_LEASE_FILE = path.join(ROOT, 'architecture', 'os', 'state', 'ACTIVE_FILE_LEASES.json');
export const MAX_LEASE_TTL_MINUTES = 240;

/**
 * Normalize repository-relative file paths deterministically.
 *
 * @param {string} raw
 */
export function normalizeLeasePath(raw) {
  return String(raw || '')
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\.\//, '')
    .replace(/\/+/g, '/');
}

/**
 * Remove expired leases deterministically against `nowIso`.
 *
 * @param {Array<{ leaseId: string, lane: string, branch: string, files: string[], acquiredAt: string, expiresAt: string }>} leases
 * @param {string} [nowIso]
 */
export function pruneExpiredLeases(leases, nowIso = new Date().toISOString()) {
  const nowMs = Date.parse(nowIso);
  if (!Number.isFinite(nowMs)) {
    throw new RangeError(`Invalid nowIso timestamp: '${nowIso}'`);
  }
  const active = [];
  const expired = [];
  for (const lease of leases || []) {
    const expMs = Date.parse(lease?.expiresAt || '');
    if (Number.isFinite(expMs) && expMs > nowMs) {
      active.push(lease);
    } else {
      expired.push(lease);
    }
  }
  return { active, expired };
}

/**
 * Detect overlapping files held by ANY OTHER active lease (different lane or different branch).
 * Same lane + same branch re-acquiring/extending its own lease is idempotent and permitted.
 *
 * @param {{
 *   leases: Array<{ leaseId: string, lane: string, branch: string, files: string[], acquiredAt: string, expiresAt: string }>,
 *   lane: string,
 *   branch: string,
 *   files: string[],
 *   nowIso?: string
 * }} input
 */
export function checkFileLeaseConflicts({
  leases,
  lane,
  branch,
  files,
  nowIso = new Date().toISOString(),
}) {
  const normalizedLane = String(lane || '').trim().toLowerCase();
  const normalizedBranch = String(branch || '').trim();
  const requestedFiles = [...new Set((files || []).map(normalizeLeasePath).filter(Boolean))].sort();

  if (!normalizedLane) throw new Error('FILE_LEASE_INVALID: lane is required');
  if (!normalizedBranch) throw new Error('FILE_LEASE_INVALID: branch is required');
  if (requestedFiles.length === 0) throw new Error('FILE_LEASE_INVALID: at least one file path is required');

  const { active } = pruneExpiredLeases(leases, nowIso);
  const requestedSet = new Set(requestedFiles);
  const conflicts = [];

  for (const existing of active) {
    const sameOwner =
      String(existing.lane || '').trim().toLowerCase() === normalizedLane &&
      String(existing.branch || '').trim() === normalizedBranch;
    if (sameOwner) continue;

    const existingFiles = (existing.files || []).map(normalizeLeasePath);
    const overlapping = existingFiles.filter((f) => requestedSet.has(f)).sort();
    if (overlapping.length > 0) {
      conflicts.push({
        conflictingLeaseId: existing.leaseId,
        holderLane: existing.lane,
        holderBranch: existing.branch,
        expiresAt: existing.expiresAt,
        overlappingFiles: overlapping,
      });
    }
  }

  return {
    ok: conflicts.length === 0,
    requestedFiles,
    conflicts,
  };
}

/**
 * Acquire (or renew) a bounded-TTL file lease fail-closed.
 * Refuses acquisition if ANY requested file overlaps an active lease held by another lane/branch.
 */
export function acquireFileLease({
  state,
  lane,
  branch,
  files,
  ttlMinutes = 90,
  nowIso = new Date().toISOString(),
}) {
  const boundedTtl = Math.min(Math.max(5, Math.floor(Number(ttlMinutes) || 90)), MAX_LEASE_TTL_MINUTES);
  const currentLeases = Array.isArray(state?.leases) ? state.leases : [];
  const check = checkFileLeaseConflicts({ leases: currentLeases, lane, branch, files, nowIso });

  if (!check.ok) {
    return {
      acquired: false,
      lease: null,
      conflicts: check.conflicts,
      nextState: { schemaVersion: 1, updatedAt: nowIso, leases: pruneExpiredLeases(currentLeases, nowIso).active },
    };
  }

  const normalizedLane = String(lane).trim().toLowerCase();
  const normalizedBranch = String(branch).trim();
  const { active } = pruneExpiredLeases(currentLeases, nowIso);
  const remaining = active.filter(
    (l) => !(String(l.lane).trim().toLowerCase() === normalizedLane && String(l.branch).trim() === normalizedBranch),
  );

  const nowMs = Date.parse(nowIso);
  const lease = {
    leaseId: `${normalizedLane}:${normalizedBranch}`,
    lane: normalizedLane,
    branch: normalizedBranch,
    files: check.requestedFiles,
    acquiredAt: nowIso,
    expiresAt: new Date(nowMs + boundedTtl * 60_000).toISOString(),
  };

  return {
    acquired: true,
    lease,
    conflicts: [],
    nextState: {
      schemaVersion: 1,
      updatedAt: nowIso,
      leases: [...remaining, lease],
    },
  };
}

/**
 * Release a lease by lane and branch.
 */
export function releaseFileLease({ state, lane, branch, nowIso = new Date().toISOString() }) {
  const normalizedLane = String(lane || '').trim().toLowerCase();
  const normalizedBranch = String(branch || '').trim();
  const currentLeases = Array.isArray(state?.leases) ? state.leases : [];
  const { active } = pruneExpiredLeases(currentLeases, nowIso);
  const nextLeases = active.filter(
    (l) => !(String(l.lane).trim().toLowerCase() === normalizedLane && String(l.branch).trim() === normalizedBranch),
  );
  return {
    released: active.length - nextLeases.length,
    nextState: {
      schemaVersion: 1,
      updatedAt: nowIso,
      leases: nextLeases,
    },
  };
}

function readLeaseFile(filePath) {
  if (!fs.existsSync(filePath)) {
    return { schemaVersion: 1, updatedAt: null, leases: [] };
  }
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function runCli() {
  const args = process.argv.slice(2);
  const cmd = args[0] || 'status';
  const getArg = (flag) => {
    const idx = args.indexOf(flag);
    return idx >= 0 ? args[idx + 1] : undefined;
  };
  const leaseFile = getArg('--file') || DEFAULT_LEASE_FILE;
  const state = readLeaseFile(leaseFile);
  const nowIso = new Date().toISOString();

  if (cmd === 'status') {
    const { active, expired } = pruneExpiredLeases(state.leases || [], nowIso);
    process.stdout.write(JSON.stringify({ ok: true, activeCount: active.length, expiredCount: expired.length, active }, null, 2) + '\n');
    return;
  }

  const lane = getArg('--lane');
  const branch = getArg('--branch');
  const filesCsv = getArg('--files') || '';
  const files = filesCsv.split(',').map((s) => s.trim()).filter(Boolean);

  if (cmd === 'check') {
    const res = checkFileLeaseConflicts({ leases: state.leases || [], lane, branch, files, nowIso });
    process.stdout.write(JSON.stringify(res, null, 2) + '\n');
    if (!res.ok) process.exitCode = 1;
    return;
  }

  if (cmd === 'acquire') {
    const ttl = Number(getArg('--ttl') || 90);
    const res = acquireFileLease({ state, lane, branch, files, ttlMinutes: ttl, nowIso });
    if (res.acquired) {
      fs.writeFileSync(leaseFile, JSON.stringify(res.nextState, null, 2) + '\n', 'utf8');
    } else {
      process.exitCode = 1;
    }
    process.stdout.write(JSON.stringify({ acquired: res.acquired, lease: res.lease, conflicts: res.conflicts }, null, 2) + '\n');
    return;
  }

  if (cmd === 'release') {
    const res = releaseFileLease({ state, lane, branch, nowIso });
    fs.writeFileSync(leaseFile, JSON.stringify(res.nextState, null, 2) + '\n', 'utf8');
    process.stdout.write(JSON.stringify({ released: res.released }, null, 2) + '\n');
    return;
  }

  throw new Error(`Unknown command '${cmd}'. Use: status | check | acquire | release`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runCli();
}
