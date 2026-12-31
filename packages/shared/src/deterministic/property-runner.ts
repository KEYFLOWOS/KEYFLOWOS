/**
 * CCA-014 / E10a — Zero-Dependency Seeded Property-Based Testing Engine (MECH:M09, Zero-AI).
 *
 * Runs deterministic randomized property trials over generated inputs, reporting the exact
 * failing seed, trial index, and counterexample payload whenever an invariant is falsified.
 *
 * Zero third-party dependencies. Zero LLM calls. Reproducible across CI and local runs.
 */

export interface SeededRng {
  next(): number;
  int(min: number, max: number): number;
  float(min: number, max: number): number;
  bool(trueProbability?: number): boolean;
  pick<T>(items: readonly T[]): T;
  subset<T>(items: readonly T[], minSize?: number, maxSize?: number): T[];
}

export function createSeededRng(seed: number): SeededRng {
  let state = seed >>> 0;
  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const int = (min: number, max: number): number => {
    const lo = Math.ceil(min);
    const hi = Math.floor(max);
    if (hi < lo) throw new Error(`SeededRng.int: invalid range [${min}, ${max}]`);
    return lo + Math.floor(next() * (hi - lo + 1));
  };

  const float = (min: number, max: number): number => {
    if (max < min) throw new Error(`SeededRng.float: invalid range [${min}, ${max}]`);
    return min + next() * (max - min);
  };

  const bool = (trueProbability = 0.5): boolean => next() < trueProbability;

  const pick = <T>(items: readonly T[]): T => {
    if (items.length === 0) throw new Error('SeededRng.pick: empty array');
    return items[Math.floor(next() * items.length)];
  };

  const subset = <T>(items: readonly T[], minSize = 0, maxSize = items.length): T[] => {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(next() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    const size = int(Math.max(0, minSize), Math.min(copy.length, maxSize));
    return copy.slice(0, size);
  };

  return { next, int, float, bool, pick, subset };
}

export interface PropertyCheckOptions<T = unknown> {
  readonly trials?: number;
  readonly seed?: number;
  readonly name?: string;
  /**
   * Optional custom shrinker yielding strictly simpler candidates for a failing sample
   * (Claessen & Hughes ICFP 2000 / MacIver Hypothesis / fast-check minimization).
   * When omitted, `shrinkStructurally` minimizes numbers, strings, arrays, and objects automatically.
   */
  readonly shrink?: (sample: T) => Iterable<T>;
  /** Maximum shrinking steps per falsified property (default 200; pass 0 to disable). */
  readonly maxShrinkSteps?: number;
}

export interface PropertyCheckSummary {
  readonly name: string;
  readonly seed: number;
  readonly trials: number;
  readonly passed: true;
}

export class PropertyFalsifiedError<T = unknown> extends Error {
  readonly propertyName: string;
  readonly seed: number;
  readonly trial: number;
  readonly rawCounterexample: T;
  readonly shrunkCounterexample: T;
  readonly shrinkSteps: number;

  constructor(params: {
    readonly propertyName: string;
    readonly seed: number;
    readonly trial: number;
    readonly rawCounterexample: T;
    readonly shrunkCounterexample: T;
    readonly shrinkSteps: number;
    readonly failureDetail?: string;
  }) {
    const detailPart = params.failureDetail ? ` error="${params.failureDetail}"` : '';
    const shrinkPart = params.shrinkSteps > 0 ? ` shrinkSteps=${params.shrinkSteps}` : '';
    super(
      `PROPERTY_FALSIFIED[${params.propertyName}] seed=${params.seed} trial=${params.trial}${detailPart}${shrinkPart} counterexample=${JSON.stringify(params.shrunkCounterexample)}`,
    );
    this.name = 'PropertyFalsifiedError';
    this.propertyName = params.propertyName;
    this.seed = params.seed;
    this.trial = params.trial;
    this.rawCounterexample = params.rawCounterexample;
    this.shrunkCounterexample = params.shrunkCounterexample;
    this.shrinkSteps = params.shrinkSteps;
  }
}

/** Binary-search integer shrinker toward 0 (QuickCheck / fast-check semantics). */
export function shrinkInteger(n: number): number[] {
  if (!Number.isFinite(n) || n === 0) return [];
  const out: number[] = [0];
  if (n < 0) out.push(-n);
  let diff = n;
  while (Math.abs(diff) > 1) {
    diff = diff > 0 ? Math.floor(diff / 2) : Math.ceil(diff / 2);
    const candidate = n - diff;
    if (candidate !== n && candidate !== 0 && !out.includes(candidate)) {
      out.push(candidate);
    }
  }
  const stepTowardZero = n > 0 ? n - 1 : n + 1;
  if (stepTowardZero !== 0 && !out.includes(stepTowardZero)) {
    out.push(stepTowardZero);
  }
  return out;
}

/** Shrinks arrays by halving, dropping individual items, and shrinking elements in place. */
export function shrinkArray<T>(items: readonly T[], shrinkItem: (item: T) => Iterable<T> = shrinkStructurally): T[][] {
  if (items.length === 0) return [];
  const out: T[][] = [[]];
  if (items.length > 1) {
    const mid = Math.floor(items.length / 2);
    out.push(items.slice(0, mid));
    out.push(items.slice(mid));
  }
  for (let i = 0; i < items.length; i++) {
    out.push([...items.slice(0, i), ...items.slice(i + 1)]);
  }
  for (let i = 0; i < items.length; i++) {
    let perElem = 0;
    for (const smaller of shrinkItem(items[i])) {
      const next = items.slice();
      next[i] = smaller;
      out.push(next);
      perElem += 1;
      if (perElem >= 16) break;
    }
  }
  return out;
}

/**
 * Default zero-dependency structural shrinker for JSON-like values:
 * numbers -> toward 0; strings -> shorter substrings; arrays -> bisection + element drop/shrink;
 * plain objects -> per-field value shrink.
 */
export function shrinkStructurally<T>(value: T): T[] {
  if (value === null || value === undefined || typeof value === 'boolean') {
    return value === true ? ([false] as unknown as T[]) : [];
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value === 0) return [];
    if (Number.isInteger(value)) return shrinkInteger(value) as unknown as T[];
    const truncated = Math.trunc(value);
    const out: number[] = [0];
    if (truncated !== value && truncated !== 0) out.push(truncated);
    out.push(value / 2);
    return out as unknown as T[];
  }
  if (typeof value === 'string') {
    if (value.length === 0) return [];
    const out: string[] = [''];
    if (value.length > 1) {
      const mid = Math.floor(value.length / 2);
      out.push(value.slice(0, mid), value.slice(mid));
      out.push(value.slice(0, -1), value.slice(1));
    }
    return out as unknown as T[];
  }
  if (Array.isArray(value)) {
    return shrinkArray(value) as unknown as T[];
  }
  if (typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const out: Record<string, unknown>[] = [];
    for (const key of Object.keys(record)) {
      for (const smaller of shrinkStructurally(record[key])) {
        out.push({ ...record, [key]: smaller });
      }
    }
    return out as unknown as T[];
  }
  return [];
}

function evaluatePredicate<T>(
  predicate: (sample: T, trialIndex: number) => boolean | void,
  sample: T,
  trialIndex: number,
): { failed: boolean; detail?: string } {
  try {
    const outcome = predicate(sample, trialIndex);
    return { failed: outcome === false };
  } catch (err) {
    return { failed: true, detail: err instanceof Error ? err.message : String(err) };
  }
}

/**
 * Executes `trials` randomized deterministic test cases generated by `generator`
 * and verifies `predicate` holds for every single trial.
 * On failure, shrinks the failing counterexample deterministically to a minimal
 * reproducible witness and throws `PropertyFalsifiedError`.
 */
export function checkProperty<T>(
  generator: (rng: SeededRng) => T,
  predicate: (sample: T, trialIndex: number) => boolean | void,
  options: PropertyCheckOptions<T> = {},
): PropertyCheckSummary {
  const trials = options.trials ?? 500;
  const seed = options.seed ?? 20261213;
  const name = options.name ?? 'unnamed-property';
  const maxShrinkSteps = options.maxShrinkSteps ?? 200;
  const shrinker = options.shrink ?? shrinkStructurally;

  if (!Number.isInteger(trials) || trials < 1) {
    throw new Error(`checkProperty(${name}): trials must be a positive integer`);
  }

  const rng = createSeededRng(seed);
  for (let i = 0; i < trials; i++) {
    const sample = generator(rng);
    const initial = evaluatePredicate(predicate, sample, i);
    if (initial.failed) {
      let best = sample;
      let bestDetail = initial.detail;
      let shrinkSteps = 0;

      if (maxShrinkSteps > 0) {
        let improved = true;
        while (improved && shrinkSteps < maxShrinkSteps) {
          improved = false;
          for (const candidate of shrinker(best)) {
            if (shrinkSteps >= maxShrinkSteps) break;
            const probe = evaluatePredicate(predicate, candidate, i);
            if (probe.failed) {
              best = candidate;
              bestDetail = probe.detail;
              shrinkSteps += 1;
              improved = true;
              break;
            }
          }
        }
      }

      throw new PropertyFalsifiedError({
        propertyName: name,
        seed,
        trial: i,
        rawCounterexample: sample,
        shrunkCounterexample: best,
        shrinkSteps,
        failureDetail: bestDetail,
      });
    }
  }

  return { name, seed, trials, passed: true };
}
