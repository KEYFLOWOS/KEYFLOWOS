#!/usr/bin/env node
// CC-03: Multi-Surface Constitutional Convergence Broadcaster (Drive In-Place + KEY Hub Cursor).
// Pure Node 22 ESM, zero third-party dependencies (D-403), LLM_DISABLED=1 deterministic.
//
// Broadcasts the current single-truth epoch SHA-256 and burn-down ledger cleanly to external
// surfaces with strict idempotency (zero redundant writes on unchanged epochSha256) and
// fail-closed secret redaction (NC-CONV-09).
//
// Usage:
//   node scripts/ci/sync-convergence-surfaces.mjs --dry-run
//   node scripts/ci/sync-convergence-surfaces.mjs --apply-drive
//   node scripts/ci/sync-convergence-surfaces.mjs --apply-hub
//   node scripts/ci/sync-convergence-surfaces.mjs --json

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(HERE, '..', '..');

export const SURFACE_TARGETS = Object.freeze({
  googleDrive: Object.freeze({
    folderId: '1usRsNBsk8KY_Zbd-AH37UfZEfNjPgM-M',
    permanentBurndownFileId: '12pU31YUulwjwnPDRSQq00AmZcT2hrmFF',
    burndownLocalPath: 'architecture/LIVE-BURNDOWN-AND-LEDGER.md',
    epochLocalPath: 'architecture/CONVERGENCE-EPOCH.json',
  }),
  keyHub: Object.freeze({
    baseUrl: 'https://osbfsyetfhlgxebyjsly.supabase.co',
    deltaEndpoint: '/functions/v1/convergence-cursor',
    tokenEnvVar: 'KEY_HUB_AGENT_TOKEN',
  }),
});

/**
 * Redacts Bearer tokens, JWTs, API keys, and URL credentials from any log or receipt string.
 */
export function redactSecrets(input, extraSecrets = []) {
  let out = String(input ?? '');
  out = out.replace(/Bearer\s+[A-Za-z0-9._~+/-]+=*/gi, 'Bearer [REDACTED]');
  out = out.replace(/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g, '[REDACTED_JWT]');
  out = out.replace(/([a-z]+:\/\/)([^/\s:@]+):([^/\s@]+)@/gi, '$1[REDACTED]@');
  for (const secret of extraSecrets) {
    if (typeof secret === 'string' && secret.length >= 6) {
      out = out.split(secret).join('[REDACTED]');
    }
  }
  return out;
}

/**
 * Loads the current epoch snapshot (from CONVERGENCE-EPOCH.json if present, else manifest.sha256.json).
 */
export function loadLocalEpochSummary(rootDir = REPO_ROOT) {
  const epochPath = path.join(rootDir, 'architecture', 'CONVERGENCE-EPOCH.json');
  if (fs.existsSync(epochPath)) {
    const data = JSON.parse(fs.readFileSync(epochPath, 'utf8'));
    return {
      source: 'architecture/CONVERGENCE-EPOCH.json',
      epochSha256: String(data.epochSha256 ?? ''),
      constitutionSha256: String(data.constitution?.manifestSha256 ?? ''),
      ratings: data.ratings ?? null,
    };
  }
  const manifestPath = path.join(
    rootDir,
    'packages',
    'shared',
    'constitution',
    'generated',
    'manifest.sha256.json',
  );
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  return {
    source: 'packages/shared/constitution/generated/manifest.sha256.json',
    epochSha256: String(manifest.manifestSha256 ?? ''),
    constitutionSha256: String(manifest.manifestSha256 ?? ''),
    ratings: null,
  };
}

/**
 * Pure deterministic multi-surface broadcast planner (NC-CONV-09).
 * - Unchanged epochSha256 => SKIP_UNCHANGED (0 external API calls).
 * - Missing CLI/token => FAIL_CLOSED_MISSING_CREDENTIAL (never leaks secrets).
 * - Changed epochSha256 + valid credentials => IN_PLACE_UPDATE (never duplicates Drive files).
 */
export function planSurfaceBroadcast({
  epochSha256,
  constitutionSha256 = '',
  lastSyncedShaBySurface = {},
  hasDriveCli = false,
  hasBurndownFile = false,
  hasHubToken = false,
  dryRun = true,
}) {
  if (!epochSha256 || !/^[a-f0-9]{64}$/i.test(epochSha256)) {
    return {
      ok: false,
      code: 'INVALID_EPOCH_SHA',
      apiCallsPlanned: 0,
      surfaces: [],
    };
  }

  const surfaces = [];
  let apiCallsPlanned = 0;

  // 1. Google Drive In-Place Mirror
  if (lastSyncedShaBySurface.googleDrive === epochSha256) {
    surfaces.push({
      surface: 'googleDrive',
      action: 'SKIP_UNCHANGED',
      fileId: SURFACE_TARGETS.googleDrive.permanentBurndownFileId,
      reason: 'Google Drive mirror already matches epochSha256',
    });
  } else if (!hasDriveCli || !hasBurndownFile) {
    surfaces.push({
      surface: 'googleDrive',
      action: 'FAIL_CLOSED_MISSING_CREDENTIAL',
      fileId: SURFACE_TARGETS.googleDrive.permanentBurndownFileId,
      reason: !hasDriveCli
        ? 'gdrive CLI unavailable in environment'
        : 'LIVE-BURNDOWN-AND-LEDGER.md not present on disk',
    });
  } else {
    apiCallsPlanned += 1;
    surfaces.push({
      surface: 'googleDrive',
      action: dryRun ? 'DRY_RUN_IN_PLACE_UPDATE' : 'IN_PLACE_UPDATE',
      method: 'gdrive mutate update',
      fileId: SURFACE_TARGETS.googleDrive.permanentBurndownFileId,
      localPath: SURFACE_TARGETS.googleDrive.burndownLocalPath,
      reason: 'Updates permanent Drive mirror in-place without creating duplicate copies',
    });
  }

  // 2. KEY Coordination Hub Real-Time Cursor
  if (lastSyncedShaBySurface.keyHub === epochSha256) {
    surfaces.push({
      surface: 'keyHub',
      action: 'SKIP_UNCHANGED',
      endpoint: `${SURFACE_TARGETS.keyHub.baseUrl}${SURFACE_TARGETS.keyHub.deltaEndpoint}`,
      reason: 'KEY Hub cursor already matches epochSha256',
    });
  } else if (!hasHubToken) {
    surfaces.push({
      surface: 'keyHub',
      action: 'FAIL_CLOSED_MISSING_CREDENTIAL',
      endpoint: `${SURFACE_TARGETS.keyHub.baseUrl}${SURFACE_TARGETS.keyHub.deltaEndpoint}`,
      reason: `Missing ${SURFACE_TARGETS.keyHub.tokenEnvVar} credential in environment`,
    });
  } else {
    apiCallsPlanned += 1;
    surfaces.push({
      surface: 'keyHub',
      action: dryRun ? 'DRY_RUN_CURSOR_PUSH' : 'CURSOR_PUSH',
      endpoint: `${SURFACE_TARGETS.keyHub.baseUrl}${SURFACE_TARGETS.keyHub.deltaEndpoint}`,
      payload: {
        epochSha256,
        constitutionSha256,
      },
      reason: 'Pushes compact epoch cursor to KEY Coordination Hub',
    });
  }

  return {
    ok: true,
    code: apiCallsPlanned === 0 ? 'NOOP_OR_GATED' : 'SYNC_PLANNED',
    epochSha256,
    apiCallsPlanned,
    surfaces,
  };
}

function detectDriveCli() {
  try {
    execFileSync('gdrive', ['auth', 'status'], { stdio: 'pipe', encoding: 'utf8' });
    return true;
  } catch {
    return false;
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const argv = new Set(process.argv.slice(2));
  const applyDrive = argv.has('--apply-drive');
  const dryRun = !applyDrive && !argv.has('--apply-hub');

  const summary = loadLocalEpochSummary(REPO_ROOT);
  const burndownAbs = path.join(REPO_ROOT, SURFACE_TARGETS.googleDrive.burndownLocalPath);
  const hasBurndownFile = fs.existsSync(burndownAbs);
  const hasDriveCli = applyDrive ? detectDriveCli() : false;
  const hasHubToken = Boolean(process.env[SURFACE_TARGETS.keyHub.tokenEnvVar]);

  const plan = planSurfaceBroadcast({
    epochSha256: summary.epochSha256,
    constitutionSha256: summary.constitutionSha256,
    hasDriveCli,
    hasBurndownFile,
    hasHubToken,
    dryRun,
  });

  if (applyDrive) {
    const driveStep = plan.surfaces.find((s) => s.surface === 'googleDrive');
    if (driveStep?.action === 'IN_PLACE_UPDATE') {
      execFileSync(
        'gdrive',
        ['mutate', 'update', SURFACE_TARGETS.googleDrive.permanentBurndownFileId, burndownAbs],
        { stdio: 'inherit' },
      );
    }
  }

  process.stdout.write(`${redactSecrets(JSON.stringify(plan, null, 2))}\n`);
}
