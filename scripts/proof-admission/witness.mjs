/**
 * CI-SPEED-02C: Cryptographic HEAD-bound proof witness helper shared by
 * `scripts/proof-admission/run-manifests.mjs` and `scripts/proof-admission/release0.mjs`.
 *
 * Allows `proof:release0` inside the same CI job to reuse the exact Vitest JSON
 * report just produced by `run-manifests.mjs` (~196s saved per run) ONLY when
 * EVERY cryptographic & completeness invariant holds:
 *   - schemaVersion === 1
 *   - clean git tree (`sourceTreeState().clean === true`)
 *   - witness.gitHead === current HEAD commit SHA
 *   - witness.gitTree === current HEAD^{tree} Merkle SHA
 *   - witness.manifestsDigest === SHA-256 over all manifests/*.json + release0-index.json
 *   - witness.vitestExit === 0
 *   - witness age <= maxAgeSeconds (default 1800s, never future-dated > 60s)
 *   - every manifest in release0-index.json is in witness.satisfiedManifests AND
 *     independently re-evaluates to SATISFIED_AT_DECLARED_SCOPE via evaluateProof()
 *
 * Fails closed on ANY mismatch or corruption (never turns a rejection into a pass).
 * Pure Node 22 built-ins only.
 */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { evaluateProof, sourceHead, sourceTreeState } from './evaluate.mjs';

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(SCRIPT_DIR, '..', '..');
const SHA_40_RE = /^[0-9a-f]{40}$/i;
export const WITNESS_SCHEMA_VERSION = 1;
export const DEFAULT_MAX_WITNESS_AGE_SECONDS = 1800;

export function currentTreeSha(repoRoot = REPO_ROOT) {
  try {
    const out = execFileSync('git', ['rev-parse', 'HEAD^{tree}'], {
      cwd: repoRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    return SHA_40_RE.test(out) ? out.toLowerCase() : null;
  } catch {
    return null;
  }
}

/**
 * Deterministic SHA-256 digest of `release0-index.json` + every `*.json` file
 * under `scripts/proof-admission/manifests/`.
 */
export function computeManifestsDigest(scriptDir = SCRIPT_DIR) {
  const hash = createHash('sha256');
  const indexPath = join(scriptDir, 'release0-index.json');
  if (existsSync(indexPath)) {
    hash.update('release0-index.json\0');
    hash.update(readFileSync(indexPath));
    hash.update('\0');
  }
  const manifestsDir = join(scriptDir, 'manifests');
  const files = readdirSync(manifestsDir)
    .filter((f) => f.endsWith('.json'))
    .sort();
  for (const file of files) {
    hash.update(`manifests/${file}\0`);
    hash.update(readFileSync(join(manifestsDir, file)));
    hash.update('\0');
  }
  return hash.digest('hex');
}

export function buildManifestsWitness({
  gitHead,
  gitTree,
  manifestsDigest,
  satisfiedManifests,
  vitestExit,
  vitestReport,
  createdAt = new Date().toISOString(),
}) {
  return {
    schemaVersion: WITNESS_SCHEMA_VERSION,
    gitHead: String(gitHead ?? '').toLowerCase(),
    gitTree: String(gitTree ?? '').toLowerCase(),
    manifestsDigest: String(manifestsDigest ?? '').toLowerCase(),
    vitestExit,
    createdAt,
    reportStartTime: Number.isFinite(vitestReport?.startTime) ? vitestReport.startTime : null,
    satisfiedManifests: [...satisfiedManifests].sort(),
    vitestReport,
  };
}

/**
 * Fail-closed verification of a proof witness for `release0.mjs`.
 * Returns `{ ok: true, report }` ONLY when every cryptographic check AND every
 * Release 0 manifest re-evaluation succeeds; otherwise `{ ok: false, reasons }`.
 */
export function verifyRelease0Witness(
  witness,
  {
    index,
    scriptDir = SCRIPT_DIR,
    expectedHead = sourceHead(),
    expectedTree = currentTreeSha(),
    expectedDigest = computeManifestsDigest(scriptDir),
    treeClean = sourceTreeState().clean,
    nowMs = Date.now(),
    maxAgeSeconds = DEFAULT_MAX_WITNESS_AGE_SECONDS,
    loadManifest = (file) => JSON.parse(readFileSync(join(scriptDir, 'manifests', file), 'utf8')),
  } = {},
) {
  const reasons = [];

  if (!witness || typeof witness !== 'object' || Array.isArray(witness)) {
    return { ok: false, reasons: ['KF_WITNESS_MALFORMED'] };
  }
  if (witness.schemaVersion !== WITNESS_SCHEMA_VERSION) {
    reasons.push(`KF_WITNESS_SCHEMA_UNSUPPORTED:${witness.schemaVersion}`);
  }
  if (!treeClean) {
    reasons.push('KF_WITNESS_TREE_DIRTY');
  }
  if (!expectedHead || !SHA_40_RE.test(expectedHead)) {
    reasons.push('KF_WITNESS_NO_EXPECTED_HEAD');
  } else if (String(witness.gitHead ?? '').toLowerCase() !== expectedHead.toLowerCase()) {
    reasons.push(`KF_WITNESS_HEAD_MISMATCH:${witness.gitHead}!=${expectedHead}`);
  }
  if (!expectedTree || !SHA_40_RE.test(expectedTree)) {
    reasons.push('KF_WITNESS_NO_EXPECTED_TREE');
  } else if (String(witness.gitTree ?? '').toLowerCase() !== expectedTree.toLowerCase()) {
    reasons.push(`KF_WITNESS_TREE_MISMATCH:${witness.gitTree}!=${expectedTree}`);
  }
  if (!expectedDigest || String(witness.manifestsDigest ?? '').toLowerCase() !== expectedDigest.toLowerCase()) {
    reasons.push('KF_WITNESS_MANIFESTS_DIGEST_MISMATCH');
  }
  if (witness.vitestExit !== 0) {
    reasons.push(`KF_WITNESS_VITEST_NONZERO:${witness.vitestExit}`);
  }

  const createdMs = Date.parse(String(witness.createdAt ?? ''));
  if (!Number.isFinite(createdMs)) {
    reasons.push('KF_WITNESS_BAD_TIMESTAMP');
  } else {
    const ageSec = (nowMs - createdMs) / 1000;
    if (ageSec > maxAgeSeconds) {
      reasons.push(`KF_WITNESS_EXPIRED:${Math.round(ageSec)}s>${maxAgeSeconds}s`);
    } else if (ageSec < -60) {
      reasons.push(`KF_WITNESS_FUTURE_DATED:${Math.round(ageSec)}s`);
    }
  }

  const report = witness.vitestReport;
  if (!report || typeof report !== 'object' || !Array.isArray(report.testResults)) {
    reasons.push('KF_WITNESS_REPORT_MISSING');
  }

  const requiredManifests = Array.isArray(index?.manifests) ? index.manifests : [];
  if (requiredManifests.length === 0) {
    reasons.push('KF_WITNESS_EMPTY_INDEX');
  }

  const satisfiedSet = new Set(Array.isArray(witness.satisfiedManifests) ? witness.satisfiedManifests : []);
  for (const file of requiredManifests) {
    if (!satisfiedSet.has(file)) {
      reasons.push(`KF_WITNESS_MANIFEST_NOT_SATISFIED:${file}`);
    }
  }

  if (reasons.length > 0) {
    return { ok: false, reasons };
  }

  // Independently re-evaluate every Release 0 manifest against the embedded Vitest report.
  for (const file of requiredManifests) {
    let manifestObj;
    try {
      manifestObj = loadManifest(file);
    } catch {
      reasons.push(`KF_WITNESS_MANIFEST_UNREADABLE:${file}`);
      continue;
    }
    const verdict = evaluateProof(manifestObj, report, {
      expectHead: expectedHead,
      sourceHead: expectedHead,
      maxReportAgeSeconds: maxAgeSeconds,
    });
    if (verdict.status !== 'SATISFIED_AT_DECLARED_SCOPE') {
      reasons.push(`KF_WITNESS_MANIFEST_REEVAL_FAILED:${file}:${(verdict.reasons ?? []).join(',')}`);
    }
  }

  if (reasons.length > 0) {
    return { ok: false, reasons };
  }

  return { ok: true, report, reasons: [] };
}
