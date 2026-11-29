#!/usr/bin/env node
/**
 * P287 (FG-E2E-NEVER-RUN): Exhaustive Playwright E2E spec census & gate verifier.
 *
 * Guarantees that:
 *   1. Every `apps/web/e2e/**\/*.spec.ts` file on disk is accounted for in EXACTLY ONE of:
 *        - `.github/workflows/ci-cd.yml` gating `e2e-mocked` job (active non-swallowed `playwright test`), OR
 *        - `.github/workflows/e2e-live.yml` automatic `journeys` job (direct children of `e2e/journeys/` + `e2e/release0-live.spec.ts`), OR
 *        - `scripts/ci/playwright-spec-exemptions.json` (shrink-only ledger registered in `scripts/os/ledger-sizes.mjs`).
 *   2. No stale, duplicate, traversal/non-canonical, overlapping, or unexplained exemption entries exist.
 *   3. `.github/workflows/e2e-live.yml` is an automatic gate (`push: branches: [main]` with no `!` negations or path/branch filters
 *      + valid 5-field `schedule`), isolates `concurrency.group` via `${{ github.event_name }}` (workflow & job level), has zero
 *      `continue-on-error` anywhere, has no empty `strategy.matrix`, runs `release0-live`, `harness-self-check`, and `journeys`
 *      in active non-swallowed linear shell steps without job-level `if:`, and strictly restricts every job touching paid AI /
 *      `secrets` / `environment:` to `workflow_dispatch && inputs.ai_on` (with `type: boolean, default: false` and `environment: e2e-ai-on`).
 *   4. `.github/workflows/ci-cd.yml` `e2e-mocked` has no `continue-on-error`, disabling `if:`, or empty `strategy.matrix`,
 *      and `ci-verdict.needs` includes `e2e-mocked`.
 *
 * Uses `scripts/agent-control/lib/yaml.mjs` with `{ strictPlainComments: true }` (zero-dep, YAML 1.2 plain-scalar
 * comment semantics, fail-closed on duplicate keys, flow mappings, anchors, and aliases).
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseYaml } from '../agent-control/lib/yaml.mjs';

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
const EVENT_NAME_EXPR_RE = /\$\{\{[^}]*\bgithub\.event_name\b[^}]*\}\}/;

const DIRECT_JOURNEY_SPEC_RE = /^journeys\/[^/]+\.spec\.ts$/;
const CANONICAL_SPEC_RE = /^(?!\/)(?!\.\.?\/)(?!.*\/\.\.?(?:\/|$))[A-Za-z0-9._-]+(?:\/[A-Za-z0-9._-]+)*\.spec\.ts$/;

const CONTROL_FLOW_KEYWORDS = new Set([
  'if',
  'then',
  'elif',
  'else',
  'fi',
  'while',
  'until',
  'for',
  'do',
  'done',
  'case',
  'esac',
  'select',
  'function',
]);

const PLAYWRIGHT_VALUE_FLAGS = new Set([
  '--project',
  '--output',
  '--config',
  '-c',
  '--reporter',
  '--grep',
  '-g',
  '--grep-invert',
  '--workers',
  '-j',
  '--retries',
  '--shard',
  '--timeout',
  '--global-timeout',
  '--max-failures',
  '-x',
  '--repeat-each',
  '--tsconfig',
  '--trace',
  '--test-ignore',
]);

const FORBIDDEN_PLAYWRIGHT_FLAGS = new Set([
  '--list',
  '--pass-with-no-tests',
  '--help',
  '-h',
  '--version',
  '-v',
  '-g',
  '--grep',
  '--only-changed',
  '--test-ignore',
]);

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
 * Strip shell comments (`# ...`) outside single/double quotes (matching bash quoting rules).
 */
function stripShellComment(line) {
  let quote = null;
  let atTokenStart = true;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (quote === '"') {
      if (ch === '\\') {
        i += 1;
      } else if (ch === '"') {
        quote = null;
      }
      continue;
    }
    if (quote === "'") {
      if (ch === "'") quote = null;
      continue;
    }
    if (ch === '\\') {
      i += 1;
      atTokenStart = false;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      atTokenStart = false;
      continue;
    }
    if (ch === '#' && atTokenStart) {
      return line.slice(0, i);
    }
    atTokenStart = /\s|[;|&()]/.test(ch);
  }
  return line;
}

/**
 * Split a shell script into logical command segments with `prevOp` and `nextOp` (`&&`, `||`, `|`, `|&`, `;`, `&`, `\n`),
 * respecting quotes, backslash escapes, and redirections (`>&`, `<&`).
 */
function splitShellCommands(script) {
  const joined = String(script).replace(/\\\r?\n/g, ' ');
  const cleaned = joined
    .split(/\r?\n/)
    .map((line) => stripShellComment(line))
    .join('\n');

  const commands = [];
  let current = '';
  let quote = null;
  let lastOp = null;

  const pushCurrent = (nextOp) => {
    const trimmed = current.trim();
    if (trimmed) {
      commands.push({ cmd: trimmed, prevOp: lastOp, nextOp });
    }
    lastOp = nextOp;
    current = '';
  };

  for (let i = 0; i < cleaned.length; i += 1) {
    const ch = cleaned[i];
    if (quote === '"') {
      if (ch === '\\' && i + 1 < cleaned.length) {
        current += ch + cleaned[i + 1];
        i += 1;
      } else {
        if (ch === '"') quote = null;
        current += ch;
      }
      continue;
    }
    if (quote === "'") {
      if (ch === "'") quote = null;
      current += ch;
      continue;
    }
    if (ch === '\\' && i + 1 < cleaned.length) {
      current += ch + cleaned[i + 1];
      i += 1;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      current += ch;
      continue;
    }
    const two = cleaned.slice(i, i + 2);
    if (two === '&&' || two === '||' || two === '|&') {
      pushCurrent(two);
      i += 1;
      continue;
    }
    if (ch === '&') {
      // Allow redirections like `2>&1` or `<&0`; treat standalone `&` as backgrounding operator.
      const prev = i > 0 ? cleaned[i - 1] : '';
      if (prev === '>' || prev === '<') {
        current += ch;
        continue;
      }
      pushCurrent('&');
      continue;
    }
    if (ch === ';' || ch === '|' || ch === '\n') {
      pushCurrent(ch);
      continue;
    }
    current += ch;
  }
  pushCurrent(null);
  return { cleaned, commands };
}

/**
 * Tokenize a single shell command segment (respecting quotes).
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
 * Parse active `playwright test` invocations from a workflow step's `run:` script.
 * Returns `Array<{ positionalArgs: string[], rawArgs: string[], swallowed: boolean, reason?: string }>`.
 * Fails closed on shell swallowing (`||`, `|`, `|&`, `&`, `set +e`, `; true`, `exit`), dead-code
 * constructs (control flow, heredocs, function definitions), zero-test CLI flags, and flag-value spoofing.
 */
function extractPlaywrightInvocations(runScript, { allowHarnessGrepInvert = false } = {}) {
  const { cleaned, commands: segments } = splitShellCommands(runScript);
  const invocations = [];

  // Script-level safety checks applied to any step that actually contains a playwright test command.
  let scriptViolation = null;
  if (/<<-?\s*\S/.test(cleaned)) {
    scriptViolation = 'heredoc in Playwright step';
  } else if (/\b[A-Za-z_][A-Za-z0-9_]*\s*\(\s*\)\s*\{/.test(cleaned)) {
    scriptViolation = 'shell function definition in Playwright step';
  }

  for (const seg of segments) {
    if (scriptViolation) break;
    const toks = tokenizeShellSegment(seg.cmd);
    if (toks.length === 0) continue;
    const first = toks[0];
    if (CONTROL_FLOW_KEYWORDS.has(first)) {
      scriptViolation = `shell control-flow keyword "${first}" in Playwright step`;
      break;
    }
    if (first === 'exit') {
      scriptViolation = 'early or explicit `exit` in Playwright step';
      break;
    }
    if (first === 'set') {
      const rest = toks.slice(1).join(' ');
      if (/\+[a-zA-Z]*e\b|\+o\s+errexit\b|\+o\s+pipefail\b/.test(rest)) {
        scriptViolation = `shell error suppression (\`set ${rest}\`) in Playwright step`;
        break;
      }
    }
    if (seg.nextOp === '&') {
      scriptViolation = 'backgrounded command (`&`) in Playwright step';
      break;
    }
  }

  for (let sIdx = 0; sIdx < segments.length; sIdx += 1) {
    const { cmd, prevOp, nextOp } = segments[sIdx];
    const tokens = tokenizeShellSegment(cmd);
    if (tokens.length < 2) continue;

    // Strip leading VAR=val assignments and known transparent wrappers (`env`, `npx`, `pnpm ... exec`).
    let idx = 0;
    while (idx < tokens.length) {
      const t = tokens[idx];
      if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(t)) {
        idx += 1;
        continue;
      }
      if (t === 'env') {
        idx += 1;
        while (idx < tokens.length && (tokens[idx].startsWith('-') || /^[A-Za-z_][A-Za-z0-9_]*=/.test(tokens[idx]))) {
          idx += 1;
        }
        continue;
      }
      if (t === 'npx') {
        idx += 1;
        while (idx < tokens.length && tokens[idx].startsWith('-')) idx += 1;
        continue;
      }
      if (t === 'pnpm') {
        idx += 1;
        while (idx < tokens.length && tokens[idx] !== 'exec') {
          if (tokens[idx] === '--filter' || tokens[idx] === '-C' || tokens[idx] === '--dir') {
            idx += 2;
          } else if (tokens[idx].startsWith('-')) {
            idx += 1;
          } else {
            break;
          }
        }
        if (tokens[idx] === 'exec') {
          idx += 1;
          continue;
        }
        idx = tokens.length;
        break;
      }
      break;
    }

    if (idx + 1 >= tokens.length) continue;
    const bin = path.posix.basename(tokens[idx]);
    if (bin !== 'playwright' || tokens[idx + 1] !== 'test') continue;

    const rawArgs = tokens.slice(idx + 2);
    let swallowed = Boolean(scriptViolation);
    let reason = scriptViolation ?? undefined;

    // Reject any `||`, `|`, `|&`, or `&` attached to a Playwright command (preceding or following)
    if (!swallowed && (prevOp === '||' || prevOp === '|' || prevOp === '|&')) {
      swallowed = true;
      reason = `disallowed preceding operator (${prevOp}) before playwright test`;
    }
    if (!swallowed && (nextOp === '||' || nextOp === '|' || nextOp === '|&' || nextOp === '&')) {
      swallowed = true;
      reason = `disallowed trailing operator (${nextOp}) after playwright test`;
    }

    // Reject trailing `; true` / `; :` / `; /bin/true` after playwright test
    if (!swallowed && nextOp === ';' && sIdx + 1 < segments.length) {
      const nextTokens = tokenizeShellSegment(segments[sIdx + 1].cmd);
      const nextBase = path.posix.basename(nextTokens[0] ?? '');
      if (nextBase === 'true' || nextBase === ':' || nextBase === 'exit') {
        swallowed = true;
        reason = `trailing shell error mask (; ${nextTokens.join(' ')})`;
      }
    }

    // Parse CLI flags vs positional spec paths (preventing option-value spoofing and zero-test flags)
    const positionalArgs = [];
    for (let a = 0; a < rawArgs.length; a += 1) {
      const arg = rawArgs[a];
      if (arg === '--') {
        positionalArgs.push(...rawArgs.slice(a + 1));
        break;
      }
      if (arg.startsWith('-')) {
        const eqIdx = arg.indexOf('=');
        const flagName = eqIdx === -1 ? arg : arg.slice(0, eqIdx);
        const inlineVal = eqIdx === -1 ? null : arg.slice(eqIdx + 1);

        if (FORBIDDEN_PLAYWRIGHT_FLAGS.has(flagName)) {
          swallowed = true;
          reason = `disallowed Playwright flag ${arg}`;
          break;
        }
        if (flagName === '--grep-invert') {
          const val = inlineVal !== null ? inlineVal : rawArgs[a + 1];
          if (inlineVal === null) a += 1;
          if (!allowHarnessGrepInvert || val !== '@harness') {
            swallowed = true;
            reason = `disallowed --grep-invert ${val ?? '<missing>'}`;
            break;
          }
          continue;
        }
        if (inlineVal === null && PLAYWRIGHT_VALUE_FLAGS.has(flagName)) {
          a += 1; // skip option's separate value so it is never credited as a spec path
        }
        continue;
      }
      positionalArgs.push(arg);
    }

    invocations.push({ positionalArgs, rawArgs, swallowed, reason });
  }

  return invocations;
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
 * Fail closed if a job declares `strategy.matrix` with any empty axis (which produces 0 job runs).
 */
function validateMatrix(job, label) {
  const matrix = job?.strategy?.matrix;
  if (matrix === undefined) return [];
  if (!matrix || typeof matrix !== 'object' || Array.isArray(matrix)) {
    return [`${label} strategy.matrix must be a non-empty mapping`];
  }
  const violations = [];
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
  if (violations.length > 0) {
    return { specs, violations, doc };
  }

  const steps = Array.isArray(job.steps) ? job.steps : [];
  for (const step of steps) {
    if (!step || typeof step !== 'object' || typeof step.run !== 'string') continue;
    const invocations = extractPlaywrightInvocations(step.run, { allowHarnessGrepInvert: false });
    if (invocations.length === 0) continue;

    if (Object.prototype.hasOwnProperty.call(step, 'continue-on-error') && step['continue-on-error'] !== false) {
      violations.push(`ci-cd.yml e2e-mocked Playwright step "${step.name ?? '<unnamed>'}" sets continue-on-error`);
      continue;
    }
    if (Object.prototype.hasOwnProperty.call(step, 'if')) {
      violations.push(`ci-cd.yml e2e-mocked Playwright step "${step.name ?? '<unnamed>'}" sets conditional if:`);
      continue;
    }
    for (const inv of invocations) {
      if (inv.swallowed) {
        violations.push(`ci-cd.yml e2e-mocked Playwright invocation is neutered (${inv.reason})`);
        continue;
      }
      for (const arg of inv.positionalArgs) {
        const m = /^e2e\/([A-Za-z0-9._/-]+\.spec\.ts)$/.exec(arg);
        if (m) specs.add(m[1]);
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
 * Note: `e2e/journeys/` only matches direct children (`journeys/<file>.spec.ts`), matching
 * `JOURNEY_TEST_MATCH` in `apps/web/playwright.config.ts`.
 */
export function parseLiveWorkflowSpecs(liveYaml, diskSpecs) {
  const specs = new Set();
  const parsed = parseYamlSafe(liveYaml);
  if (!parsed.ok) return specs;

  const job = parsed.doc.jobs?.journeys;
  if (!job || typeof job !== 'object' || Array.isArray(job)) return specs;
  if (Object.prototype.hasOwnProperty.call(job, 'continue-on-error') && job['continue-on-error'] !== false) {
    return specs;
  }
  if (Object.prototype.hasOwnProperty.call(job, 'if')) return specs;
  if (validateMatrix(job, 'e2e-live.yml journeys').length > 0) return specs;

  const steps = Array.isArray(job.steps) ? job.steps : [];
  for (const step of steps) {
    if (!step || typeof step !== 'object' || typeof step.run !== 'string') continue;
    if (Object.prototype.hasOwnProperty.call(step, 'continue-on-error') && step['continue-on-error'] !== false) {
      continue;
    }
    if (Object.prototype.hasOwnProperty.call(step, 'if')) {
      const stepIf = String(step.if).trim();
      if (!ALLOWED_LIVE_STEP_IF_RE.test(stepIf)) continue;
    }
    for (const inv of extractPlaywrightInvocations(step.run, { allowHarnessGrepInvert: true })) {
      if (inv.swallowed) continue;
      for (const arg of inv.positionalArgs) {
        const m = /^e2e\/([A-Za-z0-9._/-]+\.spec\.ts)$/.exec(arg);
        if (m) {
          specs.add(m[1]);
        } else if (arg === 'e2e/journeys/' || arg === 'e2e/journeys') {
          for (const d of diskSpecs) {
            if (DIRECT_JOURNEY_SPEC_RE.test(d)) specs.add(d);
          }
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

  // Ensure at least one (month, dom) pair is a real calendar date (rejects e.g. `0 0 31 2 *`).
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
 * event-isolated concurrency, non-empty matrix, and strict manual-only guard for every paid-AI/secret/env job.
 */
export function validateE2eLiveWorkflow(liveYaml) {
  const violations = [];
  const parsed = parseYamlSafe(liveYaml);
  if (!parsed.ok) {
    return [`e2e-live.yml failed strict YAML parse: ${parsed.error}`];
  }
  const { doc } = parsed;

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

    // workflow_dispatch.inputs.ai_on must be strictly boolean, default false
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

  // 2. Concurrency group must isolate via `${{ github.event_name }}` expression so push cannot cancel schedule or manual dispatch
  const concGroup = doc.concurrency && typeof doc.concurrency === 'object' ? String(doc.concurrency.group ?? '') : '';
  if (!EVENT_NAME_EXPR_RE.test(concGroup)) {
    violations.push(
      'e2e-live.yml `concurrency.group` must include a `${{ github.event_name }}` expression so push merges cannot cancel nightly schedule or manual workflow_dispatch runs',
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

  const journeysJob = jobs.journeys;
  if (!journeysJob || typeof journeysJob !== 'object' || Array.isArray(journeysJob)) {
    violations.push('e2e-live.yml is missing the `journeys` job');
  } else {
    if (Object.prototype.hasOwnProperty.call(journeysJob, 'if')) {
      violations.push('e2e-live.yml `journeys` job must not have a job-level `if:` condition');
    }
    if (Object.prototype.hasOwnProperty.call(journeysJob, 'concurrency')) {
      const jobConcGroup =
        typeof journeysJob.concurrency === 'string'
          ? journeysJob.concurrency
          : String(journeysJob.concurrency?.group ?? '');
      if (!EVENT_NAME_EXPR_RE.test(jobConcGroup)) {
        violations.push('e2e-live.yml `journeys.concurrency.group` must include `${{ github.event_name }}`');
      }
    }
    violations.push(...validateMatrix(journeysJob, 'e2e-live.yml journeys'));

    const steps = Array.isArray(journeysJob.steps) ? journeysJob.steps : [];
    let ranRelease0 = false;
    let ranHarness = false;
    let ranJourneys = false;

    for (const step of steps) {
      if (!step || typeof step !== 'object' || typeof step.run !== 'string') continue;
      const invocations = extractPlaywrightInvocations(step.run, { allowHarnessGrepInvert: true });
      if (invocations.length === 0) continue;

      if (Object.prototype.hasOwnProperty.call(step, 'if')) {
        const stepIf = String(step.if).trim();
        if (!ALLOWED_LIVE_STEP_IF_RE.test(stepIf)) {
          violations.push(`e2e-live.yml journeys Playwright step "${step.name ?? step.id ?? '<unnamed>'}" has disallowed if: ${stepIf}`);
          continue;
        }
      }

      for (const inv of invocations) {
        if (inv.swallowed) {
          violations.push(`e2e-live.yml journeys Playwright invocation is neutered (${inv.reason})`);
          continue;
        }
        for (const arg of inv.positionalArgs) {
          if (arg === 'e2e/release0-live.spec.ts') ranRelease0 = true;
          if (arg === 'e2e/journeys/harness-self-check.spec.ts') ranHarness = true;
          if (arg === 'e2e/journeys/' || arg === 'e2e/journeys') ranJourneys = true;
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

  // 5. Paid AI / secrets / environment guard:
  //    `journeys-ai-on` MUST exist and target `environment: e2e-ai-on`, AND any job referencing
  //    `secrets`, `e2e-ai-on`, `ai-on`, provider API keys, or declaring `environment:` must carry
  //    the exact manual-only `if:` guard.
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

  // Every spec in mockedSet must exist on disk and must not overlap liveSet
  for (const spec of mockedSet) {
    if (!diskSet.has(spec)) {
      violations.push(`ci-cd.yml e2e-mocked references non-existent spec: ${spec}`);
    }
    if (liveSet.has(spec)) {
      violations.push(`Spec is listed in both e2e-mocked and e2e-live.yml (must be in exactly one): ${spec}`);
    }
  }

  // Every spec in liveSet must exist on disk
  for (const spec of liveSet) {
    if (!diskSet.has(spec)) {
      violations.push(`e2e-live.yml references non-existent spec: ${spec}`);
    }
  }

  // Every exemption must exist on disk and must NOT also run in a gating job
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

  // Every spec on disk must be in mockedSet, liveSet, or exemptMap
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
 * Run the full repository Playwright spec census.
 */
export function runPlaywrightCensus(repoRoot = REPO_ROOT) {
  const e2eDir = path.join(repoRoot, E2E_DIR_REL_PATH);
  const ciYaml = fs.readFileSync(path.join(repoRoot, CI_WORKFLOW_REL_PATH), 'utf8');
  const liveYaml = fs.readFileSync(path.join(repoRoot, E2E_LIVE_WORKFLOW_REL_PATH), 'utf8');
  const exemptionDoc = JSON.parse(fs.readFileSync(path.join(repoRoot, EXEMPTIONS_REL_PATH), 'utf8'));

  const diskSpecs = listDiskPlaywrightSpecs(e2eDir);
  const mockedInspection = inspectMockedWorkflow(ciYaml);
  const mockedSpecs = [...mockedInspection.specs].sort();
  const liveSpecs = [...parseLiveWorkflowSpecs(liveYaml, diskSpecs)].sort();

  const census = evaluatePlaywrightCensus({ diskSpecs, mockedSpecs, liveSpecs, exemptionDoc });
  const liveWorkflowViolations = validateE2eLiveWorkflow(liveYaml);

  // Verify ci-cd.yml ci-verdict explicitly needs e2e-mocked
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
