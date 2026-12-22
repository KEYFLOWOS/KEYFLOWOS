#!/usr/bin/env node
/**
 * CI-SPEED-02F (Tier 2, owner-approved extension of D-279 worker-proof-inputs.mjs):
 * Fail-closed workspace dependency-graph scope classifier for `.github/workflows/ci-cd.yml`.
 *
 * Security & Correctness Guarantees:
 *   1. Dual-gate evaluation: evaluates BOTH `HEAD` and `<merge-base>` copies of
 *      `scripts/ci/workspace-inputs.json` (run wins on every domain output!), so a
 *      PR can NEVER edit `workspace-inputs.json` to skip its own tests.
 *   2. Fail-closed default: ANY unrecognized path (outside declared domains),
 *      ANY `fullMatrixInputs` match (`packages/**`, lockfiles, `.github/**`,
 *      `scripts/ci/**`, `scripts/proof-admission/**`, Docker/infra), ANY shallow
 *      clone, git error, missing/invalid base SHA, `schedule`, or `workflow_dispatch`
 *      event forces `full_matrix=true` (all domains `true`).
 *   3. Rename-aware (`git diff --name-status -M`): tracks both old and new paths
 *      so a rename across workspace boundaries triggers BOTH domains.
 *   4. Pure Node 22 built-ins only (zero external dependencies, D-403 compliant).
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(SCRIPT_DIR, '..', '..');
export const DEFAULT_MANIFEST_REL = 'scripts/ci/workspace-inputs.json';
export const ALL_OUTPUT_KEYS = Object.freeze([
  'run_server_tests',
  'run_proofs',
  'run_web',
  'run_e2e',
  'run_web_tests',
  'run_python',
]);

const SHA_40_RE = /^[0-9a-f]{40}$/i;

/**
 * Compile a case-insensitive POSIX glob (`**`, `*`, `{a,b}`) to a RegExp.
 */
export function globToRegExp(pattern) {
  if (typeof pattern !== 'string' || pattern.trim() === '') {
    throw new Error(`Invalid empty glob pattern: ${JSON.stringify(pattern)}`);
  }
  let re = '^';
  let i = 0;
  while (i < pattern.length) {
    const ch = pattern[i];
    if (ch === '{') {
      const close = pattern.indexOf('}', i + 1);
      if (close < 0) throw new Error(`Unclosed brace in glob pattern: ${pattern}`);
      const alts = pattern
        .slice(i + 1, close)
        .split(',')
        .map((a) => globToRegExp(a).source.slice(1, -1));
      re += `(?:${alts.join('|')})`;
      i = close + 1;
      continue;
    }
    if (ch === '*' && pattern[i + 1] === '*') {
      if (pattern[i + 2] === '/') {
        re += '(?:.*/)?';
        i += 3;
      } else {
        re += '.*';
        i += 2;
      }
      continue;
    }
    if (ch === '*') {
      re += '[^/]*';
      i += 1;
      continue;
    }
    if ('\\^$+?.()|[]{}'.includes(ch)) {
      re += `\\${ch}`;
    } else {
      re += ch;
    }
    i += 1;
  }
  re += '$';
  return new RegExp(re, 'i');
}

export function validateManifest(manifest) {
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
    throw new Error('workspace-inputs.json must be a JSON object');
  }
  if (manifest.schemaVersion !== 1) {
    throw new Error(`Unsupported workspace-inputs.json schemaVersion: ${manifest.schemaVersion}`);
  }
  if (!Array.isArray(manifest.fullMatrixInputs) || manifest.fullMatrixInputs.length === 0) {
    throw new Error('workspace-inputs.json must declare non-empty fullMatrixInputs');
  }
  const fullMatchers = manifest.fullMatrixInputs.map((entry) => {
    if (!entry || typeof entry.pattern !== 'string' || !entry.pattern.trim() || typeof entry.why !== 'string' || !entry.why.trim()) {
      throw new Error(`Invalid fullMatrixInputs entry: ${JSON.stringify(entry)}`);
    }
    return { pattern: entry.pattern, regex: globToRegExp(entry.pattern) };
  });

  if (!manifest.domains || typeof manifest.domains !== 'object' || Array.isArray(manifest.domains)) {
    throw new Error('workspace-inputs.json must declare domains object');
  }
  const domains = [];
  for (const [name, cfg] of Object.entries(manifest.domains)) {
    if (!cfg || !Array.isArray(cfg.outputs) || !Array.isArray(cfg.patterns) || cfg.patterns.length === 0) {
      throw new Error(`Invalid domain "${name}" in workspace-inputs.json`);
    }
    for (const outKey of cfg.outputs) {
      if (!ALL_OUTPUT_KEYS.includes(outKey)) {
        throw new Error(`Unknown output key "${outKey}" in domain "${name}"`);
      }
    }
    const matchers = cfg.patterns.map((entry) => {
      if (!entry || typeof entry.pattern !== 'string' || !entry.pattern.trim() || typeof entry.why !== 'string' || !entry.why.trim()) {
        throw new Error(`Invalid pattern entry in domain "${name}": ${JSON.stringify(entry)}`);
      }
      return { pattern: entry.pattern, regex: globToRegExp(entry.pattern) };
    });
    domains.push({ name, outputs: cfg.outputs, matchers });
  }
  return { fullMatchers, domains };
}

export function fullMatrixDecision(reason, touchedCount = 0) {
  const outputs = Object.fromEntries(ALL_OUTPUT_KEYS.map((k) => [k, true]));
  return {
    full_matrix: true,
    ...outputs,
    reason,
    touched_count: touchedCount,
  };
}

/**
 * Pure classification of `changedPaths` against a validated manifest.
 * Fails closed to fullMatrix on empty list, fullMatrixInputs match, or any
 * path not covered by a declared domain.
 */
export function classifyChangedPaths(changedPaths, manifest) {
  const { fullMatchers, domains } = validateManifest(manifest);
  const paths = [...new Set((changedPaths ?? []).map((p) => String(p).replace(/\\/g, '/').replace(/^\.\//, '')).filter(Boolean))].sort();
  if (paths.length === 0) {
    return fullMatrixDecision('fail-closed: empty diff path list', 0);
  }

  const outputs = Object.fromEntries(ALL_OUTPUT_KEYS.map((k) => [k, false]));
  const matchedDomains = new Set();

  for (const filePath of paths) {
    const fullHit = fullMatchers.find((m) => m.regex.test(filePath));
    if (fullHit) {
      return fullMatrixDecision(`full-matrix input matched (${fullHit.pattern} <- ${filePath})`, paths.length);
    }

    let covered = false;
    for (const domain of domains) {
      if (domain.matchers.some((m) => m.regex.test(filePath))) {
        covered = true;
        matchedDomains.add(domain.name);
        for (const outKey of domain.outputs) {
          outputs[outKey] = true;
        }
      }
    }
    if (!covered) {
      return fullMatrixDecision(`fail-closed: unmapped path (${filePath})`, paths.length);
    }
  }

  return {
    full_matrix: false,
    ...outputs,
    reason: `scoped domains=[${[...matchedDomains].sort().join(',')}] (${paths.length} path(s))`,
    touched_count: paths.length,
  };
}

/**
 * Combine two scope decisions (HEAD and merge-base) with RUN-WINS OR semantics.
 */
export function combineDecisions(headDecision, baseDecision) {
  if (!headDecision || !baseDecision) {
    return fullMatrixDecision('fail-closed: missing head or merge-base decision');
  }
  if (headDecision.full_matrix || baseDecision.full_matrix) {
    const reason = headDecision.full_matrix ? headDecision.reason : `merge-base ${baseDecision.reason}`;
    return fullMatrixDecision(reason, Math.max(headDecision.touched_count ?? 0, baseDecision.touched_count ?? 0));
  }
  const outputs = {};
  for (const k of ALL_OUTPUT_KEYS) {
    outputs[k] = Boolean(headDecision[k] || baseDecision[k]);
  }
  return {
    full_matrix: false,
    ...outputs,
    reason: headDecision.reason === baseDecision.reason ? headDecision.reason : `${headDecision.reason} | merge-base: ${baseDecision.reason}`,
    touched_count: Math.max(headDecision.touched_count ?? 0, baseDecision.touched_count ?? 0),
  };
}

function gitRun(args, cwd) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

/**
 * Evaluate CI scope on a real git repository with dual-gate (HEAD + merge-base)
 * tamper resistance and strict fail-closed semantics.
 */
export function decideRepoScope({
  repoRoot = REPO_ROOT,
  eventName = 'pull_request',
  baseSha = '',
  headSha = '',
  manifestRel = DEFAULT_MANIFEST_REL,
} = {}) {
  if (eventName !== 'pull_request' && eventName !== 'merge_group') {
    return fullMatrixDecision(`event=${eventName} runs full matrix`);
  }
  if (!SHA_40_RE.test(baseSha) || !SHA_40_RE.test(headSha)) {
    return fullMatrixDecision(`fail-closed: invalid SHAs (base=${baseSha || 'empty'}, head=${headSha || 'empty'})`);
  }
  if (baseSha === '0'.repeat(40)) {
    return fullMatrixDecision('fail-closed: all-zero base SHA');
  }

  let headManifest;
  try {
    headManifest = JSON.parse(fs.readFileSync(path.join(repoRoot, manifestRel), 'utf8'));
    validateManifest(headManifest);
  } catch (err) {
    return fullMatrixDecision(`fail-closed: invalid HEAD ${manifestRel} (${err instanceof Error ? err.message : String(err)})`);
  }

  try {
    const isShallow = gitRun(['rev-parse', '--is-shallow-repository'], repoRoot);
    if (isShallow === 'true') {
      return fullMatrixDecision('fail-closed: shallow git clone');
    }
    const checkedOutHead = gitRun(['rev-parse', 'HEAD'], repoRoot);
    if (checkedOutHead.toLowerCase() !== headSha.toLowerCase()) {
      return fullMatrixDecision(`fail-closed: checkout HEAD (${checkedOutHead}) != expected headSha (${headSha})`);
    }
    gitRun(['cat-file', '-e', `${baseSha}^{commit}`], repoRoot);
    const mergeBase = gitRun(['merge-base', baseSha, headSha], repoRoot);
    if (!SHA_40_RE.test(mergeBase)) {
      return fullMatrixDecision('fail-closed: unable to resolve single merge-base');
    }

    // Read changed files (rename-aware: emits BOTH old and new paths!)
    const rawDiff = gitRun(['diff', '--name-status', '-z', '-M', `${mergeBase}..${headSha}`], repoRoot);
    const tokens = rawDiff.split('\0').filter((t) => t.length > 0);
    const changedPaths = [];
    for (let i = 0; i < tokens.length; i += 1) {
      const status = tokens[i];
      if (/^[RC]\d*$/.test(status)) {
        const oldPath = tokens[i + 1];
        const newPath = tokens[i + 2];
        if (oldPath) changedPaths.push(oldPath);
        if (newPath) changedPaths.push(newPath);
        i += 2;
      } else {
        const filePath = tokens[i + 1];
        if (filePath) changedPaths.push(filePath);
        i += 1;
      }
    }

    const headDecision = classifyChangedPaths(changedPaths, headManifest);

    // Dual-gate: load merge-base's manifest (if absent on first adoption or malformed -> fail closed to fullMatrix!)
    let baseManifest;
    try {
      const baseText = gitRun(['show', `${mergeBase}:${manifestRel}`], repoRoot);
      baseManifest = JSON.parse(baseText);
      validateManifest(baseManifest);
    } catch (err) {
      return fullMatrixDecision(
        `fail-closed: merge-base ${manifestRel} missing or invalid (first adoption or tampered): ${err instanceof Error ? err.message : String(err)}`,
        changedPaths.length,
      );
    }

    const baseDecision = classifyChangedPaths(changedPaths, baseManifest);
    return combineDecisions(headDecision, baseDecision);
  } catch (err) {
    return fullMatrixDecision(`fail-closed: git evaluation error (${err instanceof Error ? err.message : String(err)})`);
  }
}

/**
 * Strict fail-closed verifier used by CI gate specs (`workspace-tests-in-ci`,
 * `unit-guard-in-ci`, `playwright-spec-census`) to recognize ONLY an authentic
 * `ci-scope` (`D-279`-style dual-gate) step condition.
 *
 * Returns true ONLY when ALL of the following hold:
 *   1. `doc.jobs['ci-scope']` exists, has no job-level `if:`, no `continue-on-error: true`,
 *      is listed in `doc.jobs['ci-verdict'].needs`, and has an unconditional step running
 *      `node scripts/ci/decide-ci-scope.mjs`.
 *   2. `job.needs` explicitly includes `'ci-scope'`.
 *   3. `step.if` matches strictly `needs.ci-scope.outputs.<outputKey> == 'true'`
 *      (optionally followed by ` && <extraSuffix>`, e.g. `matrix.shard == 1`).
 */
export function isVerifiedCiScopeStepIf(doc, job, step, outputKey, extraSuffix = null) {
  if (!doc || typeof doc !== 'object' || !job || typeof job !== 'object' || !step || typeof step !== 'object') {
    return false;
  }
  if (!ALL_OUTPUT_KEYS.includes(outputKey)) return false;
  const jobs = doc.jobs;
  if (!jobs || typeof jobs !== 'object') return false;

  const scopeJob = jobs['ci-scope'];
  if (!scopeJob || typeof scopeJob !== 'object') return false;
  if (Object.prototype.hasOwnProperty.call(scopeJob, 'if')) return false;
  if (scopeJob['continue-on-error'] === true) return false;

  const scopeSteps = Array.isArray(scopeJob.steps) ? scopeJob.steps : [];
  const runsDecider = scopeSteps.some(
    (s) =>
      s &&
      typeof s.run === 'string' &&
      !Object.prototype.hasOwnProperty.call(s, 'if') &&
      s['continue-on-error'] !== true &&
      /(?:^|\n)\s*node\s+scripts\/ci\/decide-ci-scope\.mjs\s*(?:$|\n)/.test(s.run),
  );
  if (!runsDecider) return false;

  const verdictNeeds = jobs['ci-verdict']?.needs;
  const verdictNeedList = Array.isArray(verdictNeeds) ? verdictNeeds : typeof verdictNeeds === 'string' ? [verdictNeeds] : [];
  if (!verdictNeedList.includes('ci-scope')) return false;

  const jobNeedList = Array.isArray(job.needs) ? job.needs : typeof job.needs === 'string' ? [job.needs] : [];
  if (!jobNeedList.includes('ci-scope')) return false;

  if (typeof step.if !== 'string') return false;
  const expr = step.if.trim().replace(/^\$\{\{\s*/, '').replace(/\s*\}\}$/, '').trim();
  const basePattern = `needs\\.ci-scope\\.outputs\\.${outputKey}\\s*==\\s*['"]true['"]`;
  if (extraSuffix) {
    const fullRe = new RegExp(`^${basePattern}\\s*&&\\s*${extraSuffix}$`);
    return fullRe.test(expr);
  }
  return new RegExp(`^${basePattern}$`).test(expr);
}

function main() {
  const eventName = process.env.GITHUB_EVENT_NAME || 'pull_request';
  const baseSha = (
    process.env.CI_SCOPE_BASE_SHA ||
    process.env.CI_SCOPE_PR_BASE_SHA ||
    process.env.CI_SCOPE_MG_BASE_SHA ||
    ''
  ).trim();
  const headSha = (
    process.env.CI_SCOPE_HEAD_SHA ||
    process.env.CI_SCOPE_PR_HEAD_SHA ||
    process.env.CI_SCOPE_MG_HEAD_SHA ||
    process.env.GITHUB_SHA ||
    ''
  ).trim();
  const decision = decideRepoScope({ repoRoot: REPO_ROOT, eventName, baseSha, headSha });

  const outLines = [
    `full_matrix=${decision.full_matrix}`,
    ...ALL_OUTPUT_KEYS.map((k) => `${k}=${decision[k]}`),
    `touched_count=${decision.touched_count}`,
    `reason=${String(decision.reason).replace(/[\r\n]+/g, ' ')}`,
  ];

  console.log(`CI Scope Decision: ${JSON.stringify(decision)}`);
  if (process.env.GITHUB_OUTPUT) {
    fs.appendFileSync(process.env.GITHUB_OUTPUT, `${outLines.join('\n')}\n`, 'utf8');
  }
  if (process.env.GITHUB_STEP_SUMMARY) {
    const md = [
      '### CI Scope Decision (D-279 Fail-Closed Workspace Graph)',
      '',
      `- **Event:** \`${eventName}\``,
      `- **Full Matrix:** \`${decision.full_matrix}\``,
      `- **Reason:** ${decision.reason}`,
      '',
      '| Domain Output | Active |',
      '| --- | :---: |',
      ...ALL_OUTPUT_KEYS.map((k) => `| \`${k}\` | ${decision[k] ? 'RUN' : 'FAST-PASS (untouched)'} |`),
    ];
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${md.join('\n')}\n`, 'utf8');
  }
}

const isDirectExecution =
  typeof process.argv[1] === 'string' && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectExecution) {
  main();
}
