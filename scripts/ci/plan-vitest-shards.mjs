/**
 * CI-SPEED-02D: Graham's LPT (Longest Processing Time First) deterministic
 * Vitest shard planner (Graham 1969, SIAM J. Appl. Math — <= 4/3 - 1/(3m) optimal makespan).
 *
 * Guarantees for ANY input list of test files and ANY shardCount >= 1:
 *   1. Exhaustive: every input file (including brand-new files absent from
 *      `scripts/ci/vitest-timings.json`) is assigned to a shard (0 missing).
 *   2. Disjoint: every input file is assigned to AT MOST ONE shard (0 duplicates).
 *   3. Deterministic: identical across all parallel shard runners (sorted by
 *      durationMs DESC, canonical POSIX path ASC; ties broken by lowest shard index).
 *   4. Bias-aware: supports per-shard fixed overhead bias (e.g., Shard 1 running
 *      server `test:e2e` and Shard 2 running `test:smoke`) so all parallel shards
 *      complete at the same wall-clock second.
 *
 * Pure Node 22 built-ins only (zero external dependencies, D-403 compliant).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const DEFAULT_TIMINGS_PATH = path.join(REPO_ROOT, 'scripts', 'ci', 'vitest-timings.json');
export const DEFAULT_FILE_MS = 2500;

export function normalizePosixRel(filePath, repoRoot = REPO_ROOT) {
  const raw = String(filePath ?? '').replace(/\\/g, '/');
  const rootPosix = path.resolve(repoRoot).replace(/\\/g, '/').replace(/\/+$/, '');
  if (raw.startsWith(`${rootPosix}/`)) {
    return raw.slice(rootPosix.length + 1);
  }
  return raw.replace(/^\.\//, '');
}

export function loadTimingsMap(timingsPath = DEFAULT_TIMINGS_PATH) {
  try {
    if (!fs.existsSync(timingsPath)) {
      return { defaultMs: DEFAULT_FILE_MS, files: {} };
    }
    const parsed = JSON.parse(fs.readFileSync(timingsPath, 'utf8'));
    const defaultMs =
      Number.isFinite(parsed?.defaultMs) && parsed.defaultMs > 0 ? parsed.defaultMs : DEFAULT_FILE_MS;
    const files = parsed?.files && typeof parsed.files === 'object' && !Array.isArray(parsed.files) ? parsed.files : {};
    return { defaultMs, files };
  } catch {
    // Fail-safe to uniform deterministic weights; never drop or crash shard assignment.
    return { defaultMs: DEFAULT_FILE_MS, files: {} };
  }
}

/**
 * Partition `items` across `shardCount` bins via Graham's LPT algorithm.
 * Each item is `{ key, value }` where `key` is a canonical repo-relative POSIX path.
 * Returns an array of `shardCount` arrays of `value`s.
 */
export function partitionLpt(items, { shardCount, timings = {}, defaultMs = DEFAULT_FILE_MS, shardBiasMs = [] } = {}) {
  if (!Number.isInteger(shardCount) || shardCount < 1) {
    throw new Error(`Invalid shardCount: ${shardCount}`);
  }
  const scored = items.map((item) => {
    const rawDuration = timings[item.key];
    const weight = Number.isFinite(rawDuration) && rawDuration > 0 ? rawDuration : defaultMs;
    return { ...item, weight };
  });

  // Deterministic LPT order: longest first, then lexicographical path order.
  scored.sort((a, b) => {
    if (b.weight !== a.weight) return b.weight - a.weight;
    if (a.key < b.key) return -1;
    if (a.key > b.key) return 1;
    return 0;
  });

  const loads = Array.from({ length: shardCount }, (_, idx) => {
    const bias = Number(shardBiasMs[idx] ?? 0);
    return Number.isFinite(bias) && bias > 0 ? bias : 0;
  });
  const bins = Array.from({ length: shardCount }, () => []);

  for (const entry of scored) {
    let bestBin = 0;
    let bestLoad = loads[0];
    for (let i = 1; i < shardCount; i += 1) {
      if (loads[i] < bestLoad) {
        bestLoad = loads[i];
        bestBin = i;
      }
    }
    bins[bestBin].push(entry.value);
    loads[bestBin] += entry.weight;
  }

  return { bins, loads };
}

/**
 * Return the exact subset of `items` belonging to 1-indexed `shardIndex` of `shardCount`.
 */
export function selectLptShard(items, { shardIndex, shardCount, timings, defaultMs, shardBiasMs } = {}) {
  if (!Number.isInteger(shardIndex) || shardIndex < 1 || shardIndex > shardCount) {
    throw new Error(`Invalid shardIndex ${shardIndex} for shardCount ${shardCount}`);
  }
  const { bins } = partitionLpt(items, { shardCount, timings, defaultMs, shardBiasMs });
  return bins[shardIndex - 1];
}

/**
 * Build a Vitest BaseSequencer subclass that balances `--shard=index/count`
 * via Graham's LPT algorithm while preserving Vitest's normal `sort()` behavior.
 */
export function createLptVitestSequencer(BaseSequencer, { repoRoot = REPO_ROOT, timingsPath = DEFAULT_TIMINGS_PATH, shardBiasMs = [] } = {}) {
  return class LptShardSequencer extends BaseSequencer {
    async shard(files) {
      const shardCfg = this.ctx?.config?.shard;
      if (!shardCfg || !Number.isInteger(shardCfg.count) || shardCfg.count <= 1) {
        return files;
      }
      const { defaultMs, files: timings } = loadTimingsMap(timingsPath);
      const items = files.map((spec) => {
        const moduleId = typeof spec === 'string' ? spec : spec?.moduleId ?? spec?.[1] ?? '';
        return { key: normalizePosixRel(moduleId, repoRoot), value: spec };
      });
      return selectLptShard(items, {
        shardIndex: shardCfg.index,
        shardCount: shardCfg.count,
        timings,
        defaultMs,
        shardBiasMs,
      });
    }
  };
}
