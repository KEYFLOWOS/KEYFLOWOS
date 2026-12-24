/**
 * BOTTLENECK-OS-01 / B-Wave 2: Deterministic Graham (1969, Theorem 2) Longest Processing Time
 * (LPT) Vitest BaseSequencer factory.
 *
 * Replaces Vitest's duration-blind SHA-1 equal-count sharding with deterministic LPT
 * makespan balancing using live per-file timings from `scripts/ci/vitest-timings.json`
 * (refreshed nightly by `.github/workflows/ci-velocity-telemetry.yml`).
 *
 * Guarantees:
 *  - Worst-case makespan C_max(LPT) <= (4/3 - 1/(3m)) * OPT (Graham 1969, Theorem 2).
 *  - Order-invariant & 100% deterministic: input filesystem order never changes shard membership.
 *  - Mathematically exact disjoint exhaustive partition: every discovered file lands in
 *    EXACTLY ONE shard (0 missing, 0 duplicates), double-checked fail-closed in CI by
 *    `scripts/ci/verify-vitest-shards.mjs`.
 *  - Preserves Vitest's `super.sort(files)` (including `sequence.shuffle: true` on unit tests).
 *  - Pure Node 22 built-ins only (D-403), zero LLM calls (LC-D40a).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DEFAULT_REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const DEFAULT_TIMINGS_PATH = path.join(DEFAULT_REPO_ROOT, 'scripts', 'ci', 'vitest-timings.json');

function toPosix(p) {
  return String(p || '').replace(/\\/g, '/');
}

export function normalizeSpecRelPath(moduleId, repoRoot = DEFAULT_REPO_ROOT) {
  const posixRoot = toPosix(path.resolve(repoRoot)).replace(/\/+$/, '');
  const posixId = toPosix(moduleId);
  if (posixId.startsWith(`${posixRoot}/`)) {
    return posixId.slice(posixRoot.length + 1);
  }
  for (const anchor of ['/apps/', '/packages/', '/scripts/']) {
    const idx = posixId.lastIndexOf(anchor);
    if (idx !== -1) return posixId.slice(idx + 1);
  }
  return posixId.replace(/^\.\//, '');
}

export function loadTimingsMap(timingsPath = DEFAULT_TIMINGS_PATH) {
  try {
    if (!fs.existsSync(timingsPath)) return {};
    const parsed = JSON.parse(fs.readFileSync(timingsPath, 'utf8'));
    if (parsed && typeof parsed.files === 'object' && parsed.files !== null) {
      return parsed.files;
    }
    return {};
  } catch {
    return {};
  }
}

/**
 * Pure Graham LPT partitioner over an arbitrary list of Vitest TestSpecification-like items.
 *
 * @template T
 * @param {T[]} specs
 * @param {{
 *   shardIndex: number,
 *   shardCount: number,
 *   timingsMap?: Record<string, number>,
 *   repoRoot?: string,
 *   getModuleId?: (spec: T) => string,
 *   getFileSizeBytes?: (moduleId: string) => number
 * }} options
 */
export function partitionSpecsGrahamLpt(
  specs,
  {
    shardIndex,
    shardCount,
    timingsMap = {},
    repoRoot = DEFAULT_REPO_ROOT,
    getModuleId = (s) => s.moduleId,
    getFileSizeBytes = (absPath) => {
      try {
        return fs.statSync(absPath).size;
      } catch {
        return 1024;
      }
    },
  },
) {
  if (!Array.isArray(specs)) {
    throw new TypeError('partitionSpecsGrahamLpt: specs must be an array');
  }
  if (!Number.isInteger(shardCount) || shardCount < 1) {
    throw new RangeError(`partitionSpecsGrahamLpt: invalid shardCount ${shardCount}`);
  }
  if (!Number.isInteger(shardIndex) || shardIndex < 1 || shardIndex > shardCount) {
    throw new RangeError(
      `partitionSpecsGrahamLpt: shardIndex ${shardIndex} out of bounds [1..${shardCount}]`,
    );
  }
  if (shardCount === 1) return [...specs];

  // Determine p90 known duration among the discovered specs in this suite
  const matchedDurations = [];
  const entries = specs.map((spec) => {
    const moduleId = String(getModuleId(spec) || '');
    const relPath = normalizeSpecRelPath(moduleId, repoRoot);
    const raw = Number(timingsMap[relPath]);
    const hasTiming = Number.isFinite(raw) && raw > 0;
    if (hasTiming) matchedDurations.push(raw);
    return { spec, moduleId, relPath, raw, hasTiming };
  });

  matchedDurations.sort((a, b) => a - b);
  const hasSuiteTimings = matchedDurations.length > 0;
  const p90Ms = hasSuiteTimings
    ? matchedDurations[
        Math.min(matchedDurations.length - 1, Math.floor(matchedDurations.length * 0.9))
      ]
    : 0;

  const weighted = entries.map((e) => {
    let weight;
    if (e.hasTiming) {
      weight = e.raw;
    } else if (hasSuiteTimings) {
      // Pessimistic p90 prior for newly added specs in a timed suite so new heavy specs
      // never stack onto an already-heavy shard.
      weight = p90Ms;
    } else {
      // Before the first timing harvest for a suite (e.g. initial web run), use file byte size
      // as a deterministic monotonic proxy for test count / complexity.
      weight = Math.max(256, Number(getFileSizeBytes(e.moduleId)) || 1024);
    }
    return { spec: e.spec, relPath: e.relPath, weight };
  });

  // Order-invariant LPT sort: descending weight, deterministic POSIX path tie-breaker
  weighted.sort((a, b) => {
    if (b.weight !== a.weight) return b.weight - a.weight;
    if (a.relPath < b.relPath) return -1;
    if (a.relPath > b.relPath) return 1;
    return 0;
  });

  const buckets = Array.from({ length: shardCount }, () => ({ load: 0, specs: [] }));
  for (const item of weighted) {
    let best = buckets[0];
    for (let i = 1; i < buckets.length; i += 1) {
      if (buckets[i].load < best.load) best = buckets[i];
    }
    best.specs.push(item.spec);
    best.load += item.weight;
  }

  return buckets[shardIndex - 1].specs;
}

/**
 * Create a Vitest BaseSequencer subclass implementing Graham LPT sharding.
 * Preserves `super.sort(files)` and `sequence.shuffle` unchanged.
 */
export function createGrahamLptSequencer(
  BaseSequencerClass,
  { repoRoot = DEFAULT_REPO_ROOT, timingsPath = DEFAULT_TIMINGS_PATH } = {},
) {
  let cachedTimings = null;

  return class GrahamLptSequencer extends BaseSequencerClass {
    async shard(files) {
      const shardCfg = this.ctx?.config?.shard;
      if (!shardCfg || !shardCfg.count || shardCfg.count <= 1) {
        return [...files];
      }
      if (cachedTimings === null) {
        cachedTimings = loadTimingsMap(timingsPath);
      }
      return partitionSpecsGrahamLpt(files, {
        shardIndex: shardCfg.index,
        shardCount: shardCfg.count,
        timingsMap: cachedTimings,
        repoRoot,
      });
    }
  };
}
