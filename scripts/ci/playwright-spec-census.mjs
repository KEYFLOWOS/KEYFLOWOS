#!/usr/bin/env node
/**
 * P287 (FG-E2E-NEVER-RUN): Exhaustive Playwright E2E spec census & gate verifier.
 *
 * Guarantees that:
 *   1. Every `apps/web/e2e/**\/*.spec.ts` file on disk is accounted for in EXACTLY ONE of:
 *        - `.github/workflows/ci-cd.yml` gating `e2e-mocked` job (strictly allowlisted linear `playwright test`), OR
 *        - `.github/workflows/e2e-live.yml` automatic `journeys` job (direct children of `e2e/journeys/` + `e2e/release0-live.spec.ts`), OR
 *        - `scripts/ci/playwright-spec-exemptions.json` (shrink-only ledger registered in `scripts/os/ledger-sizes.mjs`).
 *   2. No stale, duplicate, traversal/non-canonical, overlapping, or unexplained exemption entries exist.
 *   3. `.github/workflows/e2e-live.yml` is an automatic gate (`push: branches: [main]` with no `!` negations or path/branch filters
 *      + valid 5-field `schedule`), isolates `concurrency.group` via standalone `${{ github.event_name }}` (workflow & any job level),
 *      has zero `continue-on-error` anywhere, has no empty or `exclude`-weakened `strategy.matrix`, runs `release0-live`,
 *      `harness-self-check`, and `journeys` in strictly allowlisted linear shell/CLI steps without job-level `if:` or custom `shell:`,
 *      and strictly restricts every job touching paid AI / `secrets` / `environment:` to `workflow_dispatch && inputs.ai_on`
 *      (with `type: boolean, default: false` and `environment: e2e-ai-on`).
 *   4. `.github/workflows/ci-cd.yml` `e2e-mocked` has no `continue-on-error`, disabling `if:`, custom `shell:`, or empty/`exclude`
 *      `strategy.matrix`, and `ci-verdict.needs` includes `e2e-mocked`.
 *
 * Uses `scripts/agent-control/lib/yaml.mjs` with `{ strictPlainComments: true }` (zero-dep, YAML 1.2 plain-scalar
 * comment semantics, fail-closed on duplicate keys, flow mappings, anchors, and aliases).
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseYaml } from '../agent-control/lib/yaml.mjs';
import { isVerifiedCiScopeStepIf } from './decide-ci-scope.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../..');

export const EXEMPTIONS_REL_PATH = 'scripts/ci/playwright-spec-exemptions.json';
export const CI_WORKFLOW_REL_PATH = '.github/workflows/ci-cd.yml';
export const E2E_LIVE_WORKFLOW_REL_PATH = '.github/workflows/e2e-live.yml';
export const E2E_DIR_REL_PATH = 'apps/web/e2e';

const ALLOWED_CATEGORIES = new Set([
  'live-sweep',
  'stale-mocked-p236',
  'toast-overlap-followup',
]);

const STRICT_AI_ON_IF_RE =
  /^(?:\$\{\{\s*)?github\.event_name\s*==\s*['"]workflow_dispatch['"]\s*&&\s*inputs\.ai_on(?:\s*==\s*true)?(?:\s*\}\})?$/;

const ALLOWED_LIVE_STEP_IF_RE = /^(?:\$\{\{\s*)?!cancelled\(\)(?:\s*\}\})?$/;

/**
 * Top-level GitHub Actions `${{ ... }}` lexer for `concurrency.group`.
 * Tracks single-quoted string literals (`'...'` with `''` escapes), fails closed on any
 * unclosed `${{` expression, and returns true iff at least one TOP-LEVEL expression's
 * trimmed body is exact `github.event_name`.
 */
function hasTopLevelEventNameExpr(str) {
  const s = String(str ?? '');
  let found = false;
  let i = 0;
  while (i < s.length) {
    const open = s.indexOf('${{', i);
    if (open === -1) break;
    let j = open + 3;
    let inSingle = false;
    let closedAt = -1;
    while (j < s.length) {
      const ch = s[j];
      if (inSingle) {
        if (ch === "'") {
          if (s[j + 1] === "'") {
            j += 2;
            continue;
          }
          inSingle = false;
        }
        j += 1;
        continue;
      }
      if (ch === "'") {
        inSingle = true;
        j += 1;
        continue;
      }
      if (ch === '}' && s[j + 1] === '}') {
        closedAt = j;
        break;
      }
      j += 1;
    }
    if (closedAt === -1) {
      return false; // unclosed ${{ expression — fail closed
    }
    const body = s.slice(open + 3, closedAt).trim();
    if (body === 'github.event_name') {
      found = true;
    }
    i = closedAt + 2;
  }
  return found;
}

const DIRECT_JOURNEY_SPEC_RE = /^journeys\/[^/]+\.spec\.ts$/;
const CANONICAL_SPEC_RE = /^(?!\/)(?!\.\.?\/)(?!.*\/\.\.?(?:\/|$))[A-Za-z0-9._-]+(?:\/[A-Za-z0-9._-]+)*\.spec\.ts$/;

/** Strict allowlist of safe Playwright CLI boolean flags. */
const ALLOWED_PLAYWRIGHT_BOOL_FLAGS = new Set([
  '--forbid-only',
  '--fully-parallel',
  '--fail-on-flaky-tests',
  '--quiet',
  '--headed',
]);

/** Strict allowlist of safe Playwright CLI value-taking flags (values are never credited as specs). */
const ALLOWED_PLAYWRIGHT_VALUE_FLAGS = new Set([
  '--project',
  '--output',
  '--reporter',
  '--workers',
  '-j',
  '--retries',
  '--timeout',
  '--global-timeout',
  '--trace',
]);

const ALLOWED_PNPM_FILTERS = new Set(['web', '@keyflow/web']);
const ALLOWED_PNPM_DIRS = new Set(['apps/web', './apps/web']);
const FORBIDDEN_MOCKED_ENV_KEYS = new Set(['NODE_OPTIONS', 'PATH', 'BASH_ENV', 'ENV']);

/**
 * Recursively list every `*.spec.ts` under `e2eDir` relative to `e2eDir` (POSIX separators).
 * Fails closed if the root `e2eDir` or any descendant is a symlink.
 */
export function listDiskPlaywrightSpecs(e2eDir) {
  if (fs.lstatSync(e2eDir).isSymbolicLink()) {
    throw new Error(`Refusing symlinked Playwright e2e root directory: ${e2eDir}`);
  }
  const specs = [];
  function walk(absDir, relPrefix) {
    const entries = fs.readdirSync(absDir, { withFileTypes: true });
    for (const entry of entries) {
      const rel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
      if (entry.isSymbolicLink()) {
        throw new Error(`Refusing symlink inside Playwright e2e directory: ${rel}`);
      }
      const full = path.join(absDir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === 'node_modules') continue;
        walk(full, rel);
      } else if (entry.isFile() && entry.name.endsWith('.spec.ts')) {
        specs.push(rel);
      }
    }
  }
  walk(e2eDir, '');
  specs.sort();
  return specs;
}

/**
 * Strip `# ...` shell comments across the entire script while tracking quote state across lines.
 * Returns `{ ok: false, error }` on unclosed quotes (fail-closed).
 */
function stripShellCommentsAcrossLines(script) {
  const joined = String(script).replace(/\\\r?\n/g, ' ');
  let out = '';
  let quote = null;
  let atTokenStart = true;

  for (let i = 0; i < joined.length; i += 1) {
    const ch = joined[i];
    if (quote === '"') {
      if (ch === '\\' && i + 1 < joined.length) {
        out += ch + joined[i + 1];
        i += 1;
      } else {
        if (ch === '"') quote = null;
        out += ch;
      }
      continue;
    }
    if (quote === "'") {
      if (ch === "'") quote = null;
      out += ch;
      continue;
    }
    if (ch === '\\' && i + 1 < joined.length) {
      out += ch + joined[i + 1];
      i += 1;
      atTokenStart = false;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      out += ch;
      atTokenStart = false;
      continue;
    }
    if (ch === '#' && atTokenStart) {
      while (i < joined.length && joined[i] !== '\n') i += 1;
      if (i < joined.length && joined[i] === '\n') {
        out += '\n';
        atTokenStart = true;
      }
      continue;
    }
    out += ch;
    atTokenStart = /\s|[;|&()]/.test(ch);
  }

  if (quote !== null) {
    return { ok: false, error: `unclosed shell quote (${quote})` };
  }
  return { ok: true, text: out };
}

/**
 * Tokenize a single simple shell command segment (respecting quotes/escapes).
 */
function tokenizeShellSegment(cmd) {
  const tokens = [];
  let cur = '';
  let quote = null;
  let hasToken = false;

  for (let i = 0; i < cmd.length; i += 1) {
    const ch = cmd[i];
    if (quote === '"') {
      if (ch === '\\' && i + 1 < cmd.length) {
        cur += cmd[i + 1];
        i += 1;
      } else if (ch === '"') {
        quote = null;
      } else {
        cur += ch;
      }
      hasToken = true;
      continue;
    }
    if (quote === "'") {
      if (ch === "'") quote = null;
      else cur += ch;
      hasToken = true;
      continue;
    }
    if (ch === '\\' && i + 1 < cmd.length) {
      cur += cmd[i + 1];
      i += 1;
      hasToken = true;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      hasToken = true;
      continue;
    }
    if (/\s/.test(ch)) {
      if (hasToken) {
        tokens.push(cur);
        cur = '';
        hasToken = false;
      }
      continue;
    }
    cur += ch;
    hasToken = true;
  }
  if (hasToken) tokens.push(cur);
  return tokens;
}

/**
 * Strictly validate a Playwright test step's `run:` script against an allowlist of linear shell shape:
 *   `[cd <dir> &&] [pnpm [--filter web | -C apps/web] exec | npx] playwright test <allowlisted-flags-and-specs>`
 *
 * Returns `null` if the step does not mention `playwright test` at all; otherwise returns
 * `{ ok: true, positionalArgs: string[], projects: string[] }` or `{ ok: false, reason: string }`.
 */
function parseStrictPlaywrightStep(runScript, { allowHarnessGrepInvert = false, mode = 'mocked' } = {}) {
  const raw = String(runScript);
  const rawNormalized = raw.replace(/\\\r?\n/g, ' ');
  // GitHub Actions expands `${{ ... }}` before bash parses comments or single quotes.
  if (/\bplaywright\s+test\b/.test(rawNormalized) && raw.includes('${{')) {
    return { ok: false, reason: 'disallowed GitHub Actions `${{ }}` expression inside Playwright step' };
  }

  const stripped = stripShellCommentsAcrossLines(raw);
  if (!stripped.ok) {
    if (/\bplaywright\s+test\b/.test(rawNormalized)) {
      return { ok: false, reason: stripped.error };
    }
    return null;
  }

  const trimmed = stripped.text.trim();
  if (!/\bplaywright\s+test\b/.test(trimmed)) {
    return null;
  }
  if (raw.includes('${{')) {
    return { ok: false, reason: 'disallowed GitHub Actions `${{ }}` expression inside Playwright step' };
  }

  const segments = [];
  let cur = '';
  let quote = null;

  for (let i = 0; i < trimmed.length; i += 1) {
    const ch = trimmed[i];
    if (quote === '"') {
      if (ch === '\\' && i + 1 < trimmed.length) {
        cur += ch + trimmed[i + 1];
        i += 1;
      } else {
        if (ch === '"') quote = null;
        if (ch === '$' || ch === '`') {
          return { ok: false, reason: `disallowed double-quoted expansion (${ch}) in Playwright step` };
        }
        cur += ch;
      }
      continue;
    }
    if (quote === "'") {
      if (ch === "'") quote = null;
      cur += ch;
      continue;
    }
    if (ch === '\\' && i + 1 < trimmed.length) {
      cur += ch + trimmed[i + 1];
      i += 1;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      cur += ch;
      continue;
    }
    if (ch === '\n' || ch === '\r') {
      return { ok: false, reason: 'multi-command newline script is not allowed in a gating Playwright step' };
    }
    if (ch === '&' && trimmed[i + 1] === '&' && trimmed[i + 2] !== '&') {
      const seg = cur.trim();
      if (!seg) return { ok: false, reason: 'empty segment before && in Playwright step' };
      segments.push(seg);
      cur = '';
      i += 1;
      continue;
    }
    if ('(){}`$<>|;!&'.includes(ch)) {
      return { ok: false, reason: `disallowed shell metacharacter (${ch}) in gating Playwright step` };
    }
    cur += ch;
  }
  const tail = cur.trim();
  if (!tail) return { ok: false, reason: 'empty trailing command in Playwright step' };
  segments.push(tail);

  let pwSegment;
  if (segments.length === 1) {
    pwSegment = segments[0];
  } else if (segments.length === 2) {
    const cdTokens = tokenizeShellSegment(segments[0]);
    if (cdTokens.length !== 2 || cdTokens[0] !== 'cd' || !ALLOWED_PNPM_DIRS.has(cdTokens[1])) {
      return {
        ok: false,
        reason: `leading command before && in Playwright step must be \`cd apps/web\` (got \`${segments[0]}\`)`,
      };
    }
    pwSegment = segments[1];
  } else {
    return {
      ok: false,
      reason: `Playwright step must contain only \`[cd <dir> &&] playwright test ...\` (found ${segments.length} chained segments)`,
    };
  }

  const tokens = tokenizeShellSegment(pwSegment);
  let idx = 0;

  // Reject inline VAR=val prefixes (e.g. E2E_LIVE=1, NODE_OPTIONS=..., PATH=...)
  if (idx < tokens.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(tokens[idx])) {
    return { ok: false, reason: `disallowed inline environment assignment (${tokens[idx]}) in Playwright step` };
  }

  // Allow plain `pnpm exec`, or at most ONE allowlisted `--filter web` / `-C apps/web` / `--dir apps/web`, or `npx`
  if (tokens[idx] === 'pnpm') {
    idx += 1;
    let seenScopeFlag = false;
    while (idx < tokens.length && tokens[idx] !== 'exec') {
      const flag = tokens[idx];
      const val = tokens[idx + 1];
      if (seenScopeFlag) {
        return { ok: false, reason: `multiple pnpm scope flags before exec are not allowed (${flag})` };
      }
      if (flag === '--filter' && val && ALLOWED_PNPM_FILTERS.has(val)) {
        seenScopeFlag = true;
        idx += 2;
      } else if ((flag === '-C' || flag === '--dir') && val && ALLOWED_PNPM_DIRS.has(val)) {
        seenScopeFlag = true;
        idx += 2;
      } else {
        return { ok: false, reason: `disallowed pnpm argument "${flag}${val ? ` ${val}` : ''}" before exec in Playwright step` };
      }
    }
    if (tokens[idx] !== 'exec') {
      return { ok: false, reason: 'pnpm invocation in Playwright step must use `exec playwright test`' };
    }
    idx += 1;
  } else if (tokens[idx] === 'npx') {
    idx += 1;
  }

  // Require exact bare `playwright` binary (never `/tmp/playwright`)
  if (idx + 1 >= tokens.length || tokens[idx] !== 'playwright' || tokens[idx + 1] !== 'test') {
    return { ok: false, reason: `Playwright step command must invoke bare \`playwright test\` directly (got \`${pwSegment}\`)` };
  }

  const rawArgs = tokens.slice(idx + 2);
  const positionalArgs = [];
  const projects = [];
  let hasHarnessGrepInvert = false;
  let workers = null;
  for (let a = 0; a < rawArgs.length; a += 1) {
    const arg = rawArgs[a];
    if (arg.startsWith('-')) {
      const eqIdx = arg.indexOf('=');
      const flagName = eqIdx === -1 ? arg : arg.slice(0, eqIdx);
      const inlineVal = eqIdx === -1 ? null : arg.slice(eqIdx + 1);

      if (ALLOWED_PLAYWRIGHT_BOOL_FLAGS.has(flagName) && inlineVal === null) {
        continue;
      }
      if (ALLOWED_PLAYWRIGHT_VALUE_FLAGS.has(flagName)) {
        const val = inlineVal !== null ? inlineVal : rawArgs[a + 1];
        if (inlineVal === null) a += 1;
        if (!val || val.startsWith('-')) {
          return { ok: false, reason: `missing or invalid value for Playwright flag ${flagName}` };
        }
        if (flagName === '--project') {
          projects.push(val);
        } else if (flagName === '--workers' || flagName === '-j') {
          workers = val;
        }
        continue;
      }
      if (flagName === '--grep-invert') {
        const val = inlineVal !== null ? inlineVal : rawArgs[a + 1];
        if (inlineVal === null) a += 1;
        if (!allowHarnessGrepInvert || val !== '@harness') {
          return { ok: false, reason: `disallowed --grep-invert ${val ?? '<missing>'}` };
        }
        hasHarnessGrepInvert = true;
        continue;
      }
      return { ok: false, reason: `Playwright CLI flag "${arg}" is not in the safe allowlist` };
    }
    positionalArgs.push(arg);
  }

  // Enforce per-workflow project invariants (prevents `chromium` testIgnore from silently skipping `e2e/journeys/`)
  if (mode === 'mocked') {
    for (const p of projects) {
      if (p !== 'chromium') {
        return { ok: false, reason: `e2e-mocked Playwright step must only target --project=chromium (got --project=${p})` };
      }
    }
  } else if (mode === 'live') {
    const projSet = new Set(projects);
    for (const p of projSet) {
      if (p !== 'phone' && p !== 'desktop') {
        return { ok: false, reason: `e2e-live journeys step must only target phone/desktop projects (got --project=${p})` };
      }
    }
    if (!projSet.has('phone') || !projSet.has('desktop')) {
      return { ok: false, reason: 'e2e-live journeys step must explicitly pass both --project=phone and --project=desktop' };
    }
  }

  return { ok: true, positionalArgs, projects, hasHarnessGrepInvert, workers };
}

/**
 * Validate workflow/job/step `shell:` setting: only omitted or exact `'bash'` is permitted.
 */
function checkAllowedShell(doc, job, step, label) {
  const candidates = [
    ['workflow defaults.run.shell', doc?.defaults?.run?.shell],
    ['job defaults.run.shell', job?.defaults?.run?.shell],
    ['step shell', step?.shell],
  ];
  for (const [where, val] of candidates) {
    if (val !== undefined && val !== 'bash') {
      return `${label}: disallowed custom ${where} (${JSON.stringify(val)}); only default or exact "bash" is permitted`;
    }
  }
  return null;
}

/**
 * Validate workflow/job/step `env:` on `e2e-mocked`: forbid non-falsy `E2E_LIVE`
 * (including GHA `${{ ... }}` expressions) and dangerous runtime-override env vars
 * (`NODE_OPTIONS`, `PATH`, `BASH_ENV`, `ENV`).
 */
function checkMockedEnv(envObj, label) {
  if (!envObj || typeof envObj !== 'object' || Array.isArray(envObj)) return [];
  const violations = [];
  for (const [k, v] of Object.entries(envObj)) {
    if (FORBIDDEN_MOCKED_ENV_KEYS.has(k)) {
      violations.push(`${label} must not set ${k}`);
    }
    if (k === 'E2E_LIVE') {
      const isExplicitlyOff =
        v === false ||
        v === 0 ||
        (typeof v === 'string' && /^(?:|0|false)$/i.test(v.trim()));
      if (!isExplicitlyOff) {
        violations.push(`${label} must not set E2E_LIVE=${JSON.stringify(v)} (fails closed against mocked spec skip)`);
      }
    }
  }
  return violations;
}

/**
 * Validate workflow/job/Playwright-step `env:` on `e2e-live.yml` `journeys`:
 * forbid dangerous runtime-override env vars (`NODE_OPTIONS`, `PATH`, `BASH_ENV`, `ENV`).
 */
function checkLiveEnv(envObj, label) {
  if (!envObj || typeof envObj !== 'object' || Array.isArray(envObj)) return [];
  const violations = [];
  for (const k of Object.keys(envObj)) {
    if (FORBIDDEN_MOCKED_ENV_KEYS.has(k)) {
      violations.push(`${label} must not set ${k}`);
    }
  }
  return violations;
}

/**
 * Safely parse YAML via the zero-dep fail-closed agent-control YAML codec
 * with YAML 1.2 plain-scalar comment semantics (`strictPlainComments: true`).
 */
function parseYamlSafe(yamlText) {
  try {
    const doc = parseYaml(yamlText, { strictPlainComments: true });
    if (!doc || typeof doc !== 'object' || Array.isArray(doc)) {
      return { ok: false, error: 'YAML root is not a mapping' };
    }
    return { ok: true, doc };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/**
 * Recursively find any `continue-on-error` key anywhere in a parsed YAML value.
 */
function findContinueOnErrorKeys(value, trail = []) {
  const hits = [];
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) {
      hits.push(...findContinueOnErrorKeys(value[i], [...trail, `[${i}]`]));
    }
    return hits;
  }
  if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      if (k === 'continue-on-error') {
        hits.push(`${trail.join('.') || '<root>'}.continue-on-error=${JSON.stringify(v)}`);
      }
      hits.push(...findContinueOnErrorKeys(v, [...trail, k]));
    }
  }
  return hits;
}

/**
 * Fail closed if a gating job declares a malformed `strategy` or `strategy.matrix` with any empty axis or `exclude` list.
 */
function validateMatrix(job, label) {
  if (job?.strategy === undefined) return [];
  if (!job.strategy || typeof job.strategy !== 'object' || Array.isArray(job.strategy)) {
    return [`${label} strategy must be a mapping`];
  }
  const matrix = job.strategy.matrix;
  if (matrix === undefined) return [];
  if (!matrix || typeof matrix !== 'object' || Array.isArray(matrix)) {
    return [`${label} strategy.matrix must be a non-empty mapping`];
  }
  const violations = [];
  if (Object.prototype.hasOwnProperty.call(matrix, 'exclude')) {
    violations.push(`${label} strategy.matrix must not use \`exclude\` (can silently drop gating runs)`);
  }
  const axisEntries = Object.entries(matrix).filter(([k]) => k !== 'exclude');
  if (axisEntries.length === 0) {
    violations.push(`${label} strategy.matrix must define at least one non-empty axis`);
    return violations;
  }
  for (const [axis, values] of axisEntries) {
    if (!Array.isArray(values) || values.length === 0) {
      violations.push(`${label} strategy.matrix.${axis} must be a non-empty array`);
    }
  }
  return violations;
}

/**
 * Validate `.github/workflows/ci-cd.yml`'s `e2e-mocked` job and extract active gating specs.
 */
export function inspectMockedWorkflow(ciYaml) {
  const violations = [];
  const specs = new Set();
  const parsed = parseYamlSafe(ciYaml);
  if (!parsed.ok) {
    violations.push(`ci-cd.yml failed strict YAML parse: ${parsed.error}`);
    return { specs, violations, doc: null };
  }
  const { doc } = parsed;
  const jobs = doc.jobs;
  if (!jobs || typeof jobs !== 'object' || Array.isArray(jobs)) {
    violations.push('ci-cd.yml is missing top-level jobs mapping');
    return { specs, violations, doc };
  }
  const job = jobs['e2e-mocked'];
  if (!job || typeof job !== 'object' || Array.isArray(job)) {
    violations.push('ci-cd.yml is missing e2e-mocked job');
    return { specs, violations, doc };
  }
  if (Object.prototype.hasOwnProperty.call(job, 'continue-on-error') && job['continue-on-error'] !== false) {
    violations.push('ci-cd.yml e2e-mocked job must not set continue-on-error');
  }
  if (Object.prototype.hasOwnProperty.call(job, 'if')) {
    violations.push('ci-cd.yml e2e-mocked job must not set job-level if:');
  }
  violations.push(...validateMatrix(job, 'ci-cd.yml e2e-mocked'));
  violations.push(...checkMockedEnv(doc.env, 'ci-cd.yml workflow env'));
  violations.push(...checkMockedEnv(job.env, 'ci-cd.yml e2e-mocked job env'));
  if (violations.length > 0) {
    return { specs, violations, doc };
  }

  const steps = Array.isArray(job.steps) ? job.steps : [];
  for (const step of steps) {
    if (!step || typeof step !== 'object' || typeof step.run !== 'string') continue;
    const pw = parseStrictPlaywrightStep(step.run, { allowHarnessGrepInvert: false, mode: 'mocked' });
    if (pw === null) continue;

    const stepEnvViolations = checkMockedEnv(step.env, `ci-cd.yml e2e-mocked step "${step.name ?? '<unnamed>'}" env`);
    if (stepEnvViolations.length > 0) {
      violations.push(...stepEnvViolations);
      continue;
    }
    const shellErr = checkAllowedShell(doc, job, step, `ci-cd.yml e2e-mocked step "${step.name ?? '<unnamed>'}"`);
    if (shellErr) {
      violations.push(shellErr);
      continue;
    }
    if (Object.prototype.hasOwnProperty.call(step, 'continue-on-error') && step['continue-on-error'] !== false) {
      violations.push(`ci-cd.yml e2e-mocked Playwright step "${step.name ?? '<unnamed>'}" sets continue-on-error`);
      continue;
    }
    if (Object.prototype.hasOwnProperty.call(step, 'if') && !isVerifiedCiScopeStepIf(doc, job, step, 'run_e2e')) {
      violations.push(`ci-cd.yml e2e-mocked Playwright step "${step.name ?? '<unnamed>'}" sets conditional if:`);
      continue;
    }
    if (!pw.ok) {
      violations.push(`ci-cd.yml e2e-mocked Playwright step rejected (${pw.reason})`);
      continue;
    }
    for (const arg of pw.positionalArgs) {
      const m = /^e2e\/([A-Za-z0-9._/-]+\.spec\.ts)$/.exec(arg);
      if (m) {
        if (/^journeys\//.test(m[1])) {
          violations.push(
            `ci-cd.yml e2e-mocked must not list journey spec "${arg}" (chromium project testIgnore skips e2e/journeys/)`,
          );
          continue;
        }
        specs.add(m[1]);
      }
    }
  }

  return { specs, violations, doc };
}

/**
 * Extract the sorted list of Playwright spec paths (relative to `apps/web/e2e/`) actively run by
 * the gating `e2e-mocked` job in `.github/workflows/ci-cd.yml`.
 */
export function parseMockedWorkflowSpecs(ciYaml) {
  const arr = [...inspectMockedWorkflow(ciYaml).specs].sort();
  Object.defineProperties(arr, {
    size: { get: () => arr.length },
    has: { value: (v) => arr.includes(v) },
  });
  return arr;
}

/**
 * Extract the set of Playwright spec paths (relative to `apps/web/e2e/`) actively run by
 * the automatic `journeys` job in `.github/workflows/e2e-live.yml`.
 *
 * Note: `phone`/`desktop` projects use `testMatch: JOURNEY_TEST_MATCH`, which only matches
 * `release0-live.spec.ts` and direct `journeys/<file>.spec.ts` children.
 */
export function parseLiveWorkflowSpecs(liveYaml, diskSpecs) {
  const specs = new Set();
  const parsed = parseYamlSafe(liveYaml);
  if (!parsed.ok) return specs;

  const { doc } = parsed;
  const job = doc.jobs?.journeys;
  if (!job || typeof job !== 'object' || Array.isArray(job)) return specs;
  if (Object.prototype.hasOwnProperty.call(job, 'continue-on-error') && job['continue-on-error'] !== false) {
    return specs;
  }
  if (Object.prototype.hasOwnProperty.call(job, 'if')) return specs;
  if (Object.prototype.hasOwnProperty.call(job, 'needs')) return specs;
  if (validateMatrix(job, 'e2e-live.yml journeys').length > 0) return specs;
  if (checkLiveEnv(doc.env, 'e2e-live.yml workflow env').length > 0) return specs;
  if (checkLiveEnv(job.env, 'e2e-live.yml journeys env').length > 0) return specs;

  const steps = Array.isArray(job.steps) ? job.steps : [];
  for (const step of steps) {
    if (!step || typeof step !== 'object' || typeof step.run !== 'string') continue;
    if (checkAllowedShell(doc, job, step, 'e2e-live.yml journeys')) continue;
    if (checkLiveEnv(step.env, 'e2e-live.yml journeys step env').length > 0) continue;
    if (Object.prototype.hasOwnProperty.call(step, 'continue-on-error') && step['continue-on-error'] !== false) {
      continue;
    }
    if (Object.prototype.hasOwnProperty.call(step, 'if')) {
      const stepIf = String(step.if).trim();
      if (!ALLOWED_LIVE_STEP_IF_RE.test(stepIf)) continue;
    }
    const pw = parseStrictPlaywrightStep(step.run, { allowHarnessGrepInvert: true, mode: 'live' });
    if (!pw || !pw.ok) continue;
    for (const arg of pw.positionalArgs) {
      const m = /^e2e\/([A-Za-z0-9._/-]+\.spec\.ts)$/.exec(arg);
      if (m) {
        const spec = m[1];
        if (spec !== 'release0-live.spec.ts' && !DIRECT_JOURNEY_SPEC_RE.test(spec)) {
          continue;
        }
        if (pw.hasHarnessGrepInvert && spec === 'journeys/harness-self-check.spec.ts') {
          continue;
        }
        specs.add(spec);
      } else if (arg === 'e2e/journeys/' || arg === 'e2e/journeys') {
        for (const d of diskSpecs) {
          if (!DIRECT_JOURNEY_SPEC_RE.test(d)) continue;
          if (pw.hasHarnessGrepInvert && d === 'journeys/harness-self-check.spec.ts') continue;
          specs.add(d);
        }
      }
    }
  }
  return specs;
}

/**
 * Parse a single 5-field cron field and return the set of matched integer values, or `null` if invalid.
 */
function parseCronField(field, min, max) {
  const values = new Set();
  const segments = field.split(',');
  if (segments.length === 0) return null;

  for (const seg of segments) {
    if (!seg) return null;
    const slashParts = seg.split('/');
    if (slashParts.length > 2) return null;
    const [rangePart, stepStr] = slashParts;

    let step = 1;
    if (stepStr !== undefined) {
      if (!/^\d+$/.test(stepStr)) return null;
      step = Number(stepStr);
      if (!Number.isInteger(step) || step <= 0 || step > max - min + 1) return null;
    }

    let start;
    let end;
    if (rangePart === '*') {
      start = min;
      end = max;
    } else if (/^\d+$/.test(rangePart)) {
      start = Number(rangePart);
      end = stepStr !== undefined ? max : start;
    } else if (/^\d+-\d+$/.test(rangePart)) {
      const [a, b] = rangePart.split('-').map(Number);
      if (a > b) return null;
      start = a;
      end = b;
    } else {
      return null;
    }

    if (start < min || end > max) return null;
    for (let v = start; v <= end; v += step) {
      values.add(v);
    }
  }
  return values.size > 0 ? values : null;
}

const MAX_DAYS_IN_MONTH = [0, 31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

function isValidFiveFieldCron(cron) {
  if (typeof cron !== 'string') return false;
  const parts = cron.trim().split(/\s+/);
  if (parts.length !== 5) return false;
  const mins = parseCronField(parts[0], 0, 59);
  const hours = parseCronField(parts[1], 0, 23);
  const doms = parseCronField(parts[2], 1, 31);
  const months = parseCronField(parts[3], 1, 12);
  const dows = parseCronField(parts[4], 0, 7);
  if (!mins || !hours || !doms || !months || !dows) return false;

  let hasValidCalendarDay = false;
  for (const m of months) {
    const maxDay = MAX_DAYS_IN_MONTH[m];
    for (const d of doms) {
      if (d <= maxDay) {
        hasValidCalendarDay = true;
        break;
      }
    }
    if (hasValidCalendarDay) break;
  }
  return hasValidCalendarDay;
}

/**
 * Validate `.github/workflows/e2e-live.yml` automatic gating, zero continue-on-error,
 * event-isolated concurrency, non-empty/non-excluded matrix, and strict manual-only guard
 * for every paid-AI/secret/env job.
 */
export function validateE2eLiveWorkflow(liveYaml) {
  const violations = [];
  const parsed = parseYamlSafe(liveYaml);
  if (!parsed.ok) {
    return [`e2e-live.yml failed strict YAML parse: ${parsed.error}`];
  }
  const { doc } = parsed;

  // Defense-in-depth: forbid paid-AI provider keys/markers in workflow-level env
  if (doc.env && typeof doc.env === 'object') {
    const envStr = JSON.stringify(doc.env);
    if (/OPENAI_API_KEY|ANTHROPIC_API_KEY|E2E_AI_ON|e2e-ai-on|ai[-_]?on|\bsecrets\b/i.test(envStr)) {
      violations.push('e2e-live.yml workflow-level `env:` must not reference paid-AI keys or secrets');
    }
  }

  // 1. Trigger checks: automatic push on main (no `!` negations or path/branch filters) + valid 5-field cron schedule
  const onCfg = doc.on;
  if (!onCfg || typeof onCfg !== 'object' || Array.isArray(onCfg)) {
    violations.push('e2e-live.yml is missing an `on:` mapping');
  } else {
    const pushCfg = onCfg.push;
    if (!pushCfg || typeof pushCfg !== 'object' || Array.isArray(pushCfg)) {
      violations.push('e2e-live.yml must trigger automatically on `push` to `main` (P287)');
    } else {
      const branches = Array.isArray(pushCfg.branches) ? pushCfg.branches.map(String) : [];
      if (!branches.includes('main')) {
        violations.push('e2e-live.yml `on.push.branches` must include exact branch `main` (P287)');
      }
      const negated = branches.filter((b) => b.startsWith('!'));
      if (negated.length > 0) {
        violations.push(`e2e-live.yml \`on.push.branches\` must not contain branch negations (${negated.join(', ')})`);
      }
      if (Object.prototype.hasOwnProperty.call(pushCfg, 'branches-ignore')) {
        violations.push('e2e-live.yml `on.push` must not set `branches-ignore`');
      }
      if (Object.prototype.hasOwnProperty.call(pushCfg, 'paths') || Object.prototype.hasOwnProperty.call(pushCfg, 'paths-ignore')) {
        violations.push('e2e-live.yml `on.push` must not restrict runs with `paths` or `paths-ignore`');
      }
    }

    const sched = onCfg.schedule;
    if (!Array.isArray(sched) || sched.length === 0) {
      violations.push('e2e-live.yml must declare a `schedule:` cron trigger (P287)');
    } else {
      for (let i = 0; i < sched.length; i += 1) {
        const entry = sched[i];
        if (!entry || typeof entry !== 'object' || !isValidFiveFieldCron(entry.cron)) {
          violations.push(`e2e-live.yml schedule[${i}] has missing or invalid 5-field cron expression`);
        }
      }
    }

    const aiOnInput = onCfg.workflow_dispatch?.inputs?.ai_on;
    if (!aiOnInput || typeof aiOnInput !== 'object') {
      violations.push('e2e-live.yml must declare `on.workflow_dispatch.inputs.ai_on`');
    } else {
      if (aiOnInput.type !== 'boolean') {
        violations.push(`e2e-live.yml \`workflow_dispatch.inputs.ai_on.type\` must be boolean (got ${JSON.stringify(aiOnInput.type)})`);
      }
      if (aiOnInput.default !== false) {
        violations.push(`e2e-live.yml \`workflow_dispatch.inputs.ai_on.default\` must be false (got ${JSON.stringify(aiOnInput.default)})`);
      }
    }
  }

  // 2. Concurrency group must isolate via top-level standalone `${{ github.event_name }}` token
  const concGroup = doc.concurrency && typeof doc.concurrency === 'object' ? String(doc.concurrency.group ?? '') : '';
  if (!hasTopLevelEventNameExpr(concGroup)) {
    violations.push(
      'e2e-live.yml `concurrency.group` must include a top-level standalone `${{ github.event_name }}` token so push merges cannot cancel nightly schedule or manual workflow_dispatch runs',
    );
  }

  // 3. Zero continue-on-error anywhere in the workflow
  for (const hit of findContinueOnErrorKeys(doc)) {
    violations.push(`e2e-live.yml must not contain \`continue-on-error\` (P287): found ${hit}`);
  }

  // 4. Jobs checks
  const jobs = doc.jobs;
  if (!jobs || typeof jobs !== 'object' || Array.isArray(jobs)) {
    violations.push('e2e-live.yml is missing top-level `jobs:` mapping');
    return violations;
  }

  for (const [jobId, job] of Object.entries(jobs)) {
    if (!job || typeof job !== 'object') continue;
    if (Object.prototype.hasOwnProperty.call(job, 'concurrency')) {
      const jobConcGroup =
        typeof job.concurrency === 'string'
          ? job.concurrency
          : String(job.concurrency?.group ?? '');
      if (!hasTopLevelEventNameExpr(jobConcGroup)) {
        violations.push(`e2e-live.yml \`jobs.${jobId}.concurrency.group\` must include top-level standalone \`\${{ github.event_name }}\``);
      }
    }
  }

  const journeysJob = jobs.journeys;
  if (!journeysJob || typeof journeysJob !== 'object' || Array.isArray(journeysJob)) {
    violations.push('e2e-live.yml is missing the `journeys` job');
  } else {
    if (Object.prototype.hasOwnProperty.call(journeysJob, 'if')) {
      violations.push('e2e-live.yml `journeys` job must not have a job-level `if:` condition');
    }
    if (Object.prototype.hasOwnProperty.call(journeysJob, 'needs')) {
      violations.push('e2e-live.yml `journeys` job must not declare `needs:` (cannot be gated behind another job)');
    }
    violations.push(...validateMatrix(journeysJob, 'e2e-live.yml journeys'));
    violations.push(...checkLiveEnv(doc.env, 'e2e-live.yml workflow env'));
    violations.push(...checkLiveEnv(journeysJob.env, 'e2e-live.yml journeys env'));

    const steps = Array.isArray(journeysJob.steps) ? journeysJob.steps : [];
    let ranRelease0 = false;
    let ranHarness = false;
    let ranJourneys = false;

    for (const step of steps) {
      if (!step || typeof step !== 'object' || typeof step.run !== 'string') continue;
      const pw = parseStrictPlaywrightStep(step.run, { allowHarnessGrepInvert: true, mode: 'live' });
      if (pw === null) continue;

      const stepLabel = `e2e-live.yml journeys step "${step.name ?? step.id ?? '<unnamed>'}"`;
      const shellErr = checkAllowedShell(doc, journeysJob, step, stepLabel);
      if (shellErr) {
        violations.push(shellErr);
        continue;
      }
      const stepEnvErrs = checkLiveEnv(step.env, `${stepLabel} env`);
      if (stepEnvErrs.length > 0) {
        violations.push(...stepEnvErrs);
        continue;
      }
      if (Object.prototype.hasOwnProperty.call(step, 'if')) {
        const stepIf = String(step.if).trim();
        if (!ALLOWED_LIVE_STEP_IF_RE.test(stepIf)) {
          violations.push(`${stepLabel} has disallowed if: ${stepIf}`);
          continue;
        }
      }
      if (!pw.ok) {
        violations.push(`e2e-live.yml journeys Playwright step rejected (${pw.reason})`);
        continue;
      }
      for (const arg of pw.positionalArgs) {
        if (arg === 'e2e/release0-live.spec.ts') {
          ranRelease0 = true;
          continue;
        }
        if (arg === 'e2e/journeys/harness-self-check.spec.ts') {
          if (pw.hasHarnessGrepInvert) {
            violations.push(`${stepLabel} cannot run harness-self-check.spec.ts with --grep-invert @harness`);
          } else {
            ranHarness = true;
          }
          continue;
        }
        if (arg === 'e2e/journeys/' || arg === 'e2e/journeys') {
          ranJourneys = true;
          continue;
        }
        const m = /^e2e\/([A-Za-z0-9._/-]+\.spec\.ts)$/.exec(arg);
        if (m && !DIRECT_JOURNEY_SPEC_RE.test(m[1])) {
          violations.push(
            `${stepLabel} lists non-journey spec "${arg}" (phone/desktop project testMatch silently ignores it)`,
          );
        }
      }
    }

    if (!ranRelease0) {
      violations.push('e2e-live.yml `journeys` job must actively run `playwright test e2e/release0-live.spec.ts`');
    }
    if (!ranHarness) {
      violations.push('e2e-live.yml `journeys` job must actively run `playwright test e2e/journeys/harness-self-check.spec.ts`');
    }
    if (!ranJourneys) {
      violations.push('e2e-live.yml `journeys` job must actively run `playwright test e2e/journeys/`');
    }
  }

  // 5. Paid AI / secrets / environment guard
  const aiOnJob = jobs['journeys-ai-on'];
  if (!aiOnJob || typeof aiOnJob !== 'object') {
    violations.push('e2e-live.yml is missing `journeys-ai-on` job');
  } else {
    const aiEnv = typeof aiOnJob.environment === 'string' ? aiOnJob.environment : aiOnJob.environment?.name;
    if (aiEnv !== 'e2e-ai-on') {
      violations.push(`e2e-live.yml \`journeys-ai-on\` must target \`environment: e2e-ai-on\` (got ${JSON.stringify(aiOnJob.environment)})`);
    }
  }

  for (const [jobId, job] of Object.entries(jobs)) {
    if (!job || typeof job !== 'object') continue;
    const serialized = JSON.stringify(job);
    const hasEnvironment = Object.prototype.hasOwnProperty.call(job, 'environment');
    const touchesPaidAi =
      jobId === 'journeys-ai-on' ||
      hasEnvironment ||
      /\bsecrets\b|e2e-ai-on|E2E_AI_ON|ai[-_]?on|OPENAI_API_KEY|ANTHROPIC_API_KEY/i.test(serialized) ||
      /ai[-_]?on/i.test(jobId);
    if (!touchesPaidAi) continue;

    const jobIf = typeof job.if === 'string' ? job.if.trim() : '';
    if (!STRICT_AI_ON_IF_RE.test(jobIf)) {
      violations.push(
        `e2e-live.yml job "${jobId}" touches paid AI / secrets / environment and MUST have strict manual-only guard \`if: \${{ github.event_name == 'workflow_dispatch' && inputs.ai_on == true }}\` (got ${JSON.stringify(job.if)})`,
      );
    }
  }

  return violations;
}

/**
 * Core pure census evaluator (unit-testable with synthetic fixtures).
 * Supports both `{ exemptions }` (returns `string[]` violations) and `{ exemptionDoc }` (returns `{ ok, violations, summary }`).
 */
export function evaluatePlaywrightCensus({ diskSpecs, mockedSpecs, liveSpecs, exemptionDoc, exemptions }) {
  const returnStructured = exemptionDoc !== undefined;
  const violations = [];

  let exemptionList;
  if (returnStructured) {
    if (!exemptionDoc || typeof exemptionDoc !== 'object' || Array.isArray(exemptionDoc)) {
      return { ok: false, violations: ['Exemption ledger JSON root must be an object'], summary: null };
    }
    if (!Array.isArray(exemptionDoc.exemptions)) {
      return { ok: false, violations: ['Exemption ledger JSON must contain an `exemptions` array'], summary: null };
    }
    exemptionList = exemptionDoc.exemptions;
  } else {
    if (!Array.isArray(exemptions)) {
      return ['Exemption ledger must provide an `exemptions` array'];
    }
    exemptionList = exemptions;
  }

  const diskSet = new Set(diskSpecs);
  const mockedSet = mockedSpecs instanceof Set ? mockedSpecs : new Set(mockedSpecs);
  const liveSet = liveSpecs instanceof Set ? liveSpecs : new Set(liveSpecs);
  const exemptMap = new Map();

  for (let i = 0; i < exemptionList.length; i += 1) {
    const entry = exemptionList[i];
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      violations.push(`exemptions[${i}] must be an object`);
      continue;
    }
    const { spec, category, packet, reason } = entry;
    if (typeof spec !== 'string' || !spec.trim()) {
      violations.push(`exemptions[${i}] is missing a non-empty \`spec\` path`);
      continue;
    }
    if (!CANONICAL_SPEC_RE.test(spec)) {
      violations.push(`exemptions[${i}] (${spec}): spec path must be a canonical relative POSIX *.spec.ts path without traversal`);
      continue;
    }
    if (typeof category !== 'string' || !ALLOWED_CATEGORIES.has(category)) {
      violations.push(`exemptions[${i}] (${spec}): invalid category "${category}"`);
    }
    if (typeof packet !== 'string' || !packet.trim()) {
      violations.push(`exemptions[${i}] (${spec}): missing non-empty \`packet\` reference`);
    }
    if (typeof reason !== 'string' || reason.trim().length < 5) {
      violations.push(`exemptions[${i}] (${spec}): reason must be a non-empty explanation`);
    }
    if (exemptMap.has(spec)) {
      violations.push(`Duplicate exemption entry for ${spec}`);
      continue;
    }
    exemptMap.set(spec, entry);
  }

  for (const spec of mockedSet) {
    if (!diskSet.has(spec)) {
      violations.push(`ci-cd.yml e2e-mocked references non-existent spec: ${spec}`);
    }
    if (liveSet.has(spec)) {
      violations.push(`Spec is listed in both e2e-mocked and e2e-live.yml (must be in exactly one): ${spec}`);
    }
  }

  for (const spec of liveSet) {
    if (!diskSet.has(spec)) {
      violations.push(`e2e-live.yml references non-existent spec: ${spec}`);
    }
  }

  for (const spec of exemptMap.keys()) {
    if (!diskSet.has(spec)) {
      violations.push(`Stale exemption entry (spec does not exist on disk): ${spec}`);
    }
    if (mockedSet.has(spec)) {
      violations.push(`Redundant exemption entry (spec already runs in gating e2e-mocked): ${spec}`);
    }
    if (liveSet.has(spec)) {
      violations.push(`Redundant exemption entry (spec already runs in gating e2e-live.yml): ${spec}`);
    }
  }

  for (const spec of diskSpecs) {
    if (!mockedSet.has(spec) && !liveSet.has(spec) && !exemptMap.has(spec)) {
      violations.push(`Unaccounted Playwright spec (neither in gating e2e-mocked, e2e-live.yml, nor ruled exemption): ${spec}`);
    }
  }

  if (!returnStructured) return violations;
  return {
    ok: violations.length === 0,
    violations,
    summary: {
      totalOnDisk: diskSpecs.length,
      gatingMocked: mockedSet.size,
      gatingLive: liveSet.size,
      ruledExemptions: exemptMap.size,
    },
  };
}

/**
 * FU-L-065 (RND-D-V1-JOURNEYS G2 R0-A): verify that every `e2e/release0-live.spec.ts`
 * invocation in `e2e-live.yml` (covering both `journeys` and `journeys-ai-on`)
 * runs serially with `--workers=1` so phone and desktop projects cannot collide
 * on the closedBy spec's `Date.now()` RUN prefix.
 */
export function validateRelease0LiveWorkers(liveYaml) {
  const violations = [];
  const parsed = parseYamlSafe(liveYaml);
  if (!parsed.ok) {
    return [`e2e-live.yml failed strict YAML parse: ${parsed.error}`];
  }
  const jobs = parsed.doc?.jobs;
  if (!jobs || typeof jobs !== 'object' || Array.isArray(jobs)) {
    return ['e2e-live.yml is missing top-level `jobs:` mapping'];
  }

  const requiredJobs = ['journeys', 'journeys-ai-on'];
  const seenRequired = new Set();

  for (const [jobId, job] of Object.entries(jobs)) {
    if (!job || typeof job !== 'object') continue;
    const steps = Array.isArray(job.steps) ? job.steps : [];
    for (const step of steps) {
      if (!step || typeof step !== 'object' || typeof step.run !== 'string') continue;
      if (!step.run.includes('e2e/release0-live.spec.ts')) continue;
      const stepLabel = `e2e-live.yml ${jobId} step "${step.name ?? step.id ?? '<unnamed>'}"`;
      const pw = parseStrictPlaywrightStep(step.run, { allowHarnessGrepInvert: true, mode: 'live' });
      if (!pw || !pw.ok) {
        violations.push(`${stepLabel} runs release0-live.spec.ts in an unparseable Playwright command (${pw?.reason ?? 'not a playwright test step'})`);
        continue;
      }
      if (!pw.positionalArgs.includes('e2e/release0-live.spec.ts')) continue;
      if (requiredJobs.includes(jobId)) {
        seenRequired.add(jobId);
      }
      if (pw.workers !== '1') {
        violations.push(
          `${stepLabel} must pass --workers=1 for e2e/release0-live.spec.ts (got ${JSON.stringify(pw.workers)}) to prevent phone/desktop RUN timestamp collision (FU-L-065)`,
        );
      }
    }
  }

  for (const jobId of requiredJobs) {
    if (!seenRequired.has(jobId)) {
      violations.push(`e2e-live.yml job "${jobId}" must invoke e2e/release0-live.spec.ts with --workers=1 (FU-L-065)`);
    }
  }

  return violations;
}

/**
 * Run the full repository Playwright spec census.
 */
export function runPlaywrightCensus(repoRoot = REPO_ROOT) {
  const e2eDir = path.join(repoRoot, E2E_DIR_REL_PATH);
  const expectedRealE2eDir = path.join(fs.realpathSync(repoRoot), E2E_DIR_REL_PATH);
  if (fs.realpathSync(e2eDir) !== expectedRealE2eDir) {
    throw new Error(`Refusing symlinked ancestor path for Playwright e2e directory: ${e2eDir}`);
  }
  const ciYaml = fs.readFileSync(path.join(repoRoot, CI_WORKFLOW_REL_PATH), 'utf8');
  const liveYaml = fs.readFileSync(path.join(repoRoot, E2E_LIVE_WORKFLOW_REL_PATH), 'utf8');
  const exemptionDoc = JSON.parse(fs.readFileSync(path.join(repoRoot, EXEMPTIONS_REL_PATH), 'utf8'));

  const diskSpecs = listDiskPlaywrightSpecs(e2eDir);
  const mockedInspection = inspectMockedWorkflow(ciYaml);
  const mockedSpecs = [...mockedInspection.specs].sort();
  const liveSpecs = [...parseLiveWorkflowSpecs(liveYaml, diskSpecs)].sort();

  const census = evaluatePlaywrightCensus({ diskSpecs, mockedSpecs, liveSpecs, exemptionDoc });
  const liveWorkflowViolations = validateE2eLiveWorkflow(liveYaml);
  const release0WorkerViolations = validateRelease0LiveWorkers(liveYaml);

  const verdictViolations = [];
  const verdictNeeds = mockedInspection.doc?.jobs?.['ci-verdict']?.needs;
  const needsList = Array.isArray(verdictNeeds)
    ? verdictNeeds.map(String)
    : typeof verdictNeeds === 'string'
      ? [verdictNeeds]
      : [];
  if (!needsList.includes('e2e-mocked')) {
    verdictViolations.push('ci-cd.yml ci-verdict job `needs:` must include `e2e-mocked`');
  }

  const allViolations = [
    ...mockedInspection.violations,
    ...census.violations,
    ...liveWorkflowViolations,
    ...release0WorkerViolations,
    ...verdictViolations,
  ];
  return {
    ok: allViolations.length === 0,
    violations: allViolations,
    mockedSpecs,
    liveSpecs,
    totalDiskSpecs: diskSpecs.length,
    summary: census.summary,
  };
}

function isMainModule() {
  if (!process.argv[1]) return false;
  try {
    return fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
  }
}

if (isMainModule()) {
  const res = runPlaywrightCensus(REPO_ROOT);
  if (!res.ok) {
    console.error(`[playwright-spec-census] FAIL (${res.violations.length} violation(s)):`);
    for (const v of res.violations) {
      console.error(`  - ${v}`);
    }
    process.exit(1);
  }
  const s = res.summary;
  console.log(
    `[playwright-spec-census] OK: ${s.totalOnDisk} specs accounted for (${s.gatingMocked} gating e2e-mocked, ${s.gatingLive} automatic e2e-live, ${s.ruledExemptions} ruled shrink-only exemptions).`,
  );
}
