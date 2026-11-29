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
 *   3. `.github/workflows/e2e-live.yml` is an automatic gate (`push: branches: [main]` with no path/branch filters + valid 5-field `schedule`),
 *      isolates `concurrency.group` by `github.event_name`, has zero `continue-on-error` anywhere, runs `release0-live`,
 *      `harness-self-check`, and `journeys` in active non-swallowed steps without job-level `if:`, and strictly restricts
 *      every job touching paid AI / `e2e-ai-on` / `secrets.*` to `workflow_dispatch && inputs.ai_on` (with `type: boolean, default: false`).
 *   4. `.github/workflows/ci-cd.yml` `e2e-mocked` has no `continue-on-error` or disabling `if:`, and `ci-verdict.needs` includes `e2e-mocked`.
 *
 * Uses `scripts/agent-control/lib/yaml.mjs` (zero-dep, fail-closed on duplicate keys, flow mappings, anchors, and aliases).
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

const CRON_FIELD_RE = /^[0-9*/,-]+$/;
const DIRECT_JOURNEY_SPEC_RE = /^journeys\/[^/]+\.spec\.ts$/;
const CANONICAL_SPEC_RE = /^(?!\/)(?!\.\.?\/)(?!.*\/\.\.?(?:\/|$))[A-Za-z0-9._-]+(?:\/[A-Za-z0-9._-]+)*\.spec\.ts$/;

/**
 * Recursively list every `*.spec.ts` under `e2eDir` relative to `e2eDir` (POSIX separators).
 * Fails closed if any symlink is encountered inside `e2eDir`.
 */
export function listDiskPlaywrightSpecs(e2eDir) {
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
 * Strip shell comments (`# ...`) outside single/double quotes and handle backslash escapes accurately.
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
    if (ch === '"') {
      quote = '"';
      atTokenStart = false;
      continue;
    }
    if (ch === "'" && atTokenStart) {
      quote = "'";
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
 * Split a shell script into logical command segments + following operators (`&&`, `||`, `|`, `;`, `\n`),
 * respecting quotes and backslash line continuations.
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

  const pushCurrent = (nextOp) => {
    const trimmed = current.trim();
    if (trimmed) commands.push({ cmd: trimmed, nextOp });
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
    if (two === '&&' || two === '||') {
      pushCurrent(two);
      i += 1;
      continue;
    }
    if (ch === ';' || ch === '|' || ch === '\n') {
      pushCurrent(ch);
      continue;
    }
    current += ch;
  }
  pushCurrent(null);
  return commands;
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
 * Returns `{ invocations: Array<{ args: string[], swallowed: boolean, reason?: string }> }`.
 * Ignores `echo`/`printf`/non-playwright commands and flags shell swallowing or dry-run flags.
 */
function extractPlaywrightInvocations(runScript) {
  const segments = splitShellCommands(runScript);
  const invocations = [];

  for (let sIdx = 0; sIdx < segments.length; sIdx += 1) {
    const { cmd, nextOp } = segments[sIdx];
    const tokens = tokenizeShellSegment(cmd);
    if (tokens.length < 2) continue;

    // Strip leading VAR=val assignments and known transparent wrappers (`env`, `timeout`, `pnpm ... exec`, `npx`).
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
        // `pnpm` without `exec` is not a direct playwright test invocation
        idx = tokens.length;
        break;
      }
      break;
    }

    if (idx + 1 >= tokens.length) continue;
    const bin = path.posix.basename(tokens[idx]);
    if (bin !== 'playwright' || tokens[idx + 1] !== 'test') continue;

    const args = tokens.slice(idx + 2);
    let swallowed = false;
    let reason;

    // Detect dry-run or pass-on-empty flags
    for (let a = 0; a < args.length; a += 1) {
      const arg = args[a];
      if (arg === '--list' || arg === '--pass-with-no-tests') {
        swallowed = true;
        reason = `disallowed Playwright flag ${arg}`;
        break;
      }
      if (arg === '--grep=NONE' || (arg === '--grep' && args[a + 1] === 'NONE')) {
        swallowed = true;
        reason = 'disallowed --grep=NONE';
        break;
      }
    }

    // Detect shell-level error swallowing (`|| true`, `|| :`, `|| exit 0`, `| cat`, `| true`)
    if (!swallowed && (nextOp === '||' || nextOp === '|') && sIdx + 1 < segments.length) {
      const nextTokens = tokenizeShellSegment(segments[sIdx + 1].cmd);
      const nextCmd = nextTokens[0] ?? '';
      if (nextOp === '||' && (nextCmd === 'true' || nextCmd === ':' || (nextCmd === 'exit' && nextTokens[1] === '0'))) {
        swallowed = true;
        reason = `shell error swallowing (|| ${nextTokens.join(' ')})`;
      } else if (nextOp === '|' && (nextCmd === 'cat' || nextCmd === 'true' || nextCmd === 'tee')) {
        // Without `set -o pipefail`, piping masks Playwright's exit code unless pipefail is active.
        const hasPipefail = /\bset\s+-[a-zA-Z]*o\s+pipefail\b/.test(runScript);
        if (!hasPipefail) {
          swallowed = true;
          reason = `unprotected pipe (| ${nextCmd}) without set -o pipefail`;
        }
      }
    }

    invocations.push({ args, swallowed, reason });
  }

  return invocations;
}

/**
 * Safely parse YAML via the zero-dep fail-closed agent-control YAML codec.
 */
function parseYamlSafe(yamlText) {
  try {
    const doc = parseYaml(yamlText);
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
  if (violations.length > 0) {
    return { specs, violations, doc };
  }

  const steps = Array.isArray(job.steps) ? job.steps : [];
  for (const step of steps) {
    if (!step || typeof step !== 'object' || typeof step.run !== 'string') continue;
    const invocations = extractPlaywrightInvocations(step.run);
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
      for (const arg of inv.args) {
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
    for (const inv of extractPlaywrightInvocations(step.run)) {
      if (inv.swallowed) continue;
      for (const arg of inv.args) {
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

function isValidFiveFieldCron(cron) {
  if (typeof cron !== 'string') return false;
  const parts = cron.trim().split(/\s+/);
  if (parts.length !== 5) return false;
  return parts.every((p) => CRON_FIELD_RE.test(p));
}

/**
 * Validate `.github/workflows/e2e-live.yml` automatic gating, zero continue-on-error,
 * event-isolated concurrency, and strict manual-only guard for every paid-AI job.
 */
export function validateE2eLiveWorkflow(liveYaml) {
  const violations = [];
  const parsed = parseYamlSafe(liveYaml);
  if (!parsed.ok) {
    return [`e2e-live.yml failed strict YAML parse: ${parsed.error}`];
  }
  const { doc } = parsed;

  // 1. Trigger checks: automatic push on main (no path/branch filters) + valid 5-field cron schedule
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
      if (branches.includes('!main')) {
        violations.push('e2e-live.yml `on.push.branches` must not negate `!main`');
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

  // 2. Concurrency group must isolate by github.event_name so push cannot cancel schedule or manual dispatch
  const concGroup = doc.concurrency && typeof doc.concurrency === 'object' ? String(doc.concurrency.group ?? '') : '';
  if (!/github\.event_name/.test(concGroup)) {
    violations.push(
      'e2e-live.yml `concurrency.group` must include `github.event_name` so push merges cannot cancel nightly schedule or manual workflow_dispatch runs',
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
    const steps = Array.isArray(journeysJob.steps) ? journeysJob.steps : [];
    let ranRelease0 = false;
    let ranHarness = false;
    let ranJourneys = false;

    for (const step of steps) {
      if (!step || typeof step !== 'object' || typeof step.run !== 'string') continue;
      const invocations = extractPlaywrightInvocations(step.run);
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
        for (const arg of inv.args) {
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

  // 5. Paid AI guard: journeys-ai-on AND any other job referencing e2e-ai-on / ai-on / secrets.* must carry the exact manual-only guard
  if (!jobs['journeys-ai-on'] || typeof jobs['journeys-ai-on'] !== 'object') {
    violations.push('e2e-live.yml is missing `journeys-ai-on` job');
  }

  for (const [jobId, job] of Object.entries(jobs)) {
    if (!job || typeof job !== 'object') continue;
    const serialized = JSON.stringify(job);
    const touchesPaidAi =
      jobId === 'journeys-ai-on' ||
      /e2e-ai-on|E2E_AI_ON|ai-on|secrets\./i.test(serialized) ||
      /ai[-_]?on/i.test(jobId);
    if (!touchesPaidAi) continue;

    const jobIf = typeof job.if === 'string' ? job.if.trim() : '';
    if (!STRICT_AI_ON_IF_RE.test(jobIf)) {
      violations.push(
        `e2e-live.yml job "${jobId}" touches paid AI / secrets and MUST have strict manual-only guard \`if: \${{ github.event_name == 'workflow_dispatch' && inputs.ai_on == true }}\` (got ${JSON.stringify(job.if)})`,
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
