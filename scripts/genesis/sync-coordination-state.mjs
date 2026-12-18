#!/usr/bin/env node
/**
 * KEY GENESIS (KEY-GENESIS-001 / KG-09) — Cross-Agent Continuity &
 * Anti-Amnesia Coordination Sync Engine.
 *
 * Pure Node 22 ESM (zero third-party dependencies, D-403).
 * Solves cross-session & cross-agent amnesia by synthesizing ONE deterministic,
 * read-only continuity snapshot across:
 *   1. Exact `origin/main` head SHA
 *   2. All open PRs + cross-PR file collision matrix (detects competing writes!)
 *   3. `.github/branch-divergence-overrides.yml` expiry check (catches midnight CI blockers!)
 *   4. `architecture/genesis/MISSION-STATE.json` packet accountability
 *   5. Live `keyflow-agent-hub-staging` reachability probe (read-only)
 *
 * Usage:
 *   node scripts/genesis/sync-coordination-state.mjs --live
 */

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '..', '..');

function sha256(val) {
  return createHash('sha256')
    .update(typeof val === 'string' ? val : JSON.stringify(val), 'utf8')
    .digest('hex');
}

/**
 * Parses `.github/branch-divergence-overrides.yml` and flags any entry whose
 * `expires:` date is strictly before `todayIsoDate` (YYYY-MM-DD).
 */
export function findExpiredDivergenceOverrides(yamlText, todayIsoDate) {
  const expired = [];
  const lines = String(yamlText ?? '').split(/\r?\n/);
  let currentBranch = null;

  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const branchMatch = /^-\s*branch:\s*(.+)$/.exec(line);
    if (branchMatch) {
      currentBranch = branchMatch[1].replace(/^['"]|['"]$/g, '').trim();
      continue;
    }
    const expMatch = /^expires:\s*(\d{4}-\d{2}-\d{2})\b/.exec(line);
    if (expMatch && currentBranch) {
      const expires = expMatch[1];
      if (expires < todayIsoDate) {
        expired.push({
          branch: currentBranch,
          expires,
          today: todayIsoDate,
          code: 'EXPIRED_DIVERGENCE_OVERRIDE',
        });
      }
      currentBranch = null;
    }
  }
  return expired;
}

/**
 * Computes exact file collisions across open PRs and flags stale PRs (> staleHours).
 */
export function buildContinuitySnapshot({
  mainHeadSha,
  todayIsoDate = new Date().toISOString().slice(0, 10),
  nowMs = Date.now(),
  staleHours = 24,
  overridesYaml = '',
  openPrs = [],
  missionState = null,
  hubStatus = { reachable: false, status: 'not_probed' },
  livingMemory = null,
}) {
  const activePrs = openPrs.filter((pr) => !String(pr.headRefName ?? '').startsWith('dependabot/'));
  const fileOwners = new Map();

  for (const pr of activePrs) {
    for (const f of pr.files ?? []) {
      const list = fileOwners.get(f) ?? [];
      list.push(pr.number);
      fileOwners.set(f, list);
    }
  }

  const collisions = [];
  for (const [file, prNumbers] of Array.from(fileOwners.entries()).sort(([a], [b]) =>
    a.localeCompare(b),
  )) {
    if (prNumbers.length > 1) {
      collisions.push({ file, prNumbers: [...prNumbers].sort((a, b) => a - b) });
    }
  }

  const expiredOverrides = findExpiredDivergenceOverrides(overridesYaml, todayIsoDate);
  const repoWideBlockers = [];

  for (const exp of expiredOverrides) {
    repoWideBlockers.push({
      severity: 'P0',
      code: 'REPO_WIDE_CI_BLOCKER',
      detail: `Expired override "${exp.branch}" (expired ${exp.expires}, today=${exp.today}) breaks ci-misc-hardening.spec.mjs on all PRs.`,
    });
  }

  const staleThresholdMs = staleHours * 60 * 60 * 1000;
  const stalePrs = [];
  for (const pr of activePrs) {
    const updatedMs = pr.updatedAt ? Date.parse(pr.updatedAt) : nowMs;
    if (Number.isFinite(updatedMs) && nowMs - updatedMs > staleThresholdMs) {
      stalePrs.push({
        number: pr.number,
        branch: pr.headRefName,
        hoursSinceUpdate: Number(((nowMs - updatedMs) / 3_600_000).toFixed(1)),
      });
    }
  }

  // Recommend merge order:
  // 1. Override/CI unblockers first
  // 2. Clean PRs with 0 collisions next
  // 3. Remaining PRs ascending by PR number
  const collidingPrSet = new Set(collisions.flatMap((c) => c.prNumbers));
  const recommendedMergeOrder = [...activePrs]
    .sort((a, b) => {
      const aUnblocker = (a.files ?? []).includes('.github/branch-divergence-overrides.yml') ? 0 : 1;
      const bUnblocker = (b.files ?? []).includes('.github/branch-divergence-overrides.yml') ? 0 : 1;
      if (aUnblocker !== bUnblocker) return aUnblocker - bUnblocker;
      const aClean = a.mergeStateStatus === 'CLEAN' ? 0 : 1;
      const bClean = b.mergeStateStatus === 'CLEAN' ? 0 : 1;
      if (aClean !== bClean) return aClean - bClean;
      const aColl = collidingPrSet.has(a.number) ? 1 : 0;
      const bColl = collidingPrSet.has(b.number) ? 1 : 0;
      if (aColl !== bColl) return aColl - bColl;
      return a.number - b.number;
    })
    .map((pr) => ({
      number: pr.number,
      branch: pr.headRefName,
      mergeStateStatus: pr.mergeStateStatus,
      hasCollision: collidingPrSet.has(pr.number),
    }));

  const missionSummary = missionState
    ? {
        missionId: missionState.missionId,
        totalPackets: Array.isArray(missionState.packets) ? missionState.packets.length : 0,
        unmergedPackets: (missionState.packets ?? [])
          .filter((p) => p.state !== 'MERGED')
          .map((p) => ({ packetId: p.packetId, state: p.state })),
      }
    : null;

  const core = {
    schema: 'keyflowos.genesis.continuity-snapshot.v1',
    generatedAt: new Date(nowMs).toISOString(),
    mainHeadSha,
    activePrCount: activePrs.length,
    repoWideBlockers,
    collisions,
    stalePrs,
    recommendedMergeOrder,
    missionSummary,
    hubStatus,
    ...(livingMemory ? { livingMemory } : {}),
  };

  return {
    ...core,
    snapshotSha256: sha256(core),
  };
}

export async function collectLiveContinuitySnapshot(repoRoot = REPO_ROOT) {
  const mainHeadSha = execFileSync('git', ['rev-parse', 'origin/main'], {
    cwd: repoRoot,
    encoding: 'utf8',
  }).trim();

  const overridesPath = path.join(repoRoot, '.github', 'branch-divergence-overrides.yml');
  const overridesYaml = fs.existsSync(overridesPath) ? fs.readFileSync(overridesPath, 'utf8') : '';

  const missionPath = path.join(repoRoot, 'architecture', 'genesis', 'MISSION-STATE.json');
  const missionState = fs.existsSync(missionPath)
    ? JSON.parse(fs.readFileSync(missionPath, 'utf8'))
    : null;

  let openPrs = [];
  try {
    const rawPrs = execFileSync(
      'gh',
      [
        'pr',
        'list',
        '--state',
        'open',
        '--limit',
        '30',
        '--json',
        'number,headRefName,mergeStateStatus,updatedAt',
      ],
      { cwd: repoRoot, encoding: 'utf8' },
    );
    const parsed = JSON.parse(rawPrs);
    for (const pr of parsed) {
      if (String(pr.headRefName ?? '').startsWith('dependabot/')) continue;
      const filesRaw = execFileSync(
        'gh',
        ['pr', 'view', String(pr.number), '--json', 'files', '--jq', '[.files[].path]'],
        { cwd: repoRoot, encoding: 'utf8' },
      );
      openPrs.push({ ...pr, files: JSON.parse(filesRaw) });
    }
  } catch {
    openPrs = [];
  }

  let hubStatus = { reachable: false, status: 'unreachable' };
  try {
    const res = await fetch(
      'https://osbfsyetfhlgxebyjsly.supabase.co/functions/v1/keyflow-agent-hub-staging/health',
      { signal: AbortSignal.timeout(4000) },
    );
    if (res.ok) {
      const body = await res.json();
      hubStatus = { reachable: true, status: body.status ?? 'ok', version: body.version ?? null };
    } else {
      hubStatus = { reachable: false, status: `http_${res.status}` };
    }
  } catch {
    hubStatus = { reachable: false, status: 'offline_or_blocked' };
  }

  const livingMemoryPath = path.join(repoRoot, 'architecture', 'LIVING-MEMORY-GRAPH.json');
  const livingMemoryRaw = fs.existsSync(livingMemoryPath)
    ? JSON.parse(fs.readFileSync(livingMemoryPath, 'utf8'))
    : null;
  const livingMemory = livingMemoryRaw
    ? {
        graphHash: livingMemoryRaw.graphHash,
        totalArtifacts: livingMemoryRaw.totals?.totalArtifacts ?? 0,
        enforcedE3Plus: livingMemoryRaw.totals?.enforcedE3Plus ?? 0,
        openObligationsE0ToE2: livingMemoryRaw.totals?.openObligationsE0ToE2 ?? 0,
        paperGreenViolations: livingMemoryRaw.totals?.paperGreenViolations ?? 0,
      }
    : null;

  return buildContinuitySnapshot({
    mainHeadSha,
    overridesYaml,
    openPrs,
    missionState,
    hubStatus,
    livingMemory,
  });
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain && process.argv.includes('--live')) {
  const snap = await collectLiveContinuitySnapshot();
  process.stdout.write(`${JSON.stringify(snap, null, 2)}\n`);
}
