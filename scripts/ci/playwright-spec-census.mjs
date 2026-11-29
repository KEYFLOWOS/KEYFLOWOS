#!/usr/bin/env node
/**
 * P287 (FG-E2E-NEVER-RUN, CRITICAL, D-331):
 * Exhaustive Playwright spec census and E2E gate verifier.
 *
 * Verifies:
 *   1. `.github/workflows/ci-cd.yml` runs `e2e-mocked` (and includes it in
 *      `ci-verdict` needs) with explicit mocked Playwright specs.
 *   2. `.github/workflows/e2e-live.yml` triggers automatically on `push` to
 *      `main` and on a `schedule` cron, runs `release0-live.spec.ts`,
 *      `e2e/journeys/harness-self-check.spec.ts`, and `e2e/journeys/` with
 *      zero `continue-on-error`, and keeps `journeys-ai-on` strictly manual
 *      (`workflow_dispatch` + `inputs.ai_on`).
 *   3. Every `.spec.ts` file under `apps/web/e2e/` is accounted for in
 *      EXACTLY ONE of:
 *        - `ci-cd.yml` `e2e-mocked`
 *        - `e2e-live.yml` (`release0-live.spec.ts`, `journeys/*.spec.ts`)
 *        - the shrink-only exemption ledger `scripts/ci/playwright-spec-exemptions.json`
 */
import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const DEFAULT_ROOT = resolve(HERE, '..', '..');

export const ALLOWED_EXEMPTION_CATEGORIES = new Set([
  'live-sweep',
  'stale-mocked-p236',
  'toast-overlap-followup',
]);

function stripYamlComment(line) {
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === "'" && !inDouble) {
      inSingle = !inSingle;
    } else if (ch === '"' && !inSingle && line[i - 1] !== '\\') {
      inDouble = !inDouble;
    } else if (ch === '#' && !inSingle && !inDouble && (i === 0 || /\s/.test(line[i - 1]))) {
      return line.slice(0, i);
    }
  }
  return line;
}

function cleanYamlLines(yaml) {
  return yaml.split(/\r?\n/).map(stripYamlComment);
}

/**
 * Extract the indented block belonging to a top-level section (e.g. `on:`) or
 * a specific job under `jobs:` (e.g. `e2e-mocked:`, `journeys:`, `journeys-ai-on:`).
 */
function extractBlock(lines, headerRegex, baseIndent) {
  let start = -1;
  for (let i = 0; i < lines.length; i++) {
    if (headerRegex.test(lines[i])) {
      start = i;
      break;
    }
  }
  if (start < 0) return null;
  const block = [lines[start]];
  for (let i = start + 1; i < lines.length; i++) {
    const raw = lines[i];
    if (raw.trim() === '') {
      block.push(raw);
      continue;
    }
    const indent = raw.match(/^(\s*)/)[1].length;
    if (indent <= baseIndent) break;
    block.push(raw);
  }
  return block;
}

export function listDiskPlaywrightSpecs(rootDir = DEFAULT_ROOT) {
  const e2eRoot = join(rootDir, 'apps', 'web', 'e2e');
  if (!existsSync(e2eRoot)) {
    throw new Error(`apps/web/e2e directory not found at ${e2eRoot}`);
  }
  const specs = [];
  function walk(dir) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === 'node_modules' || entry.name === 'test-results') continue;
        walk(full);
      } else if (entry.name.endsWith('.spec.ts')) {
        specs.push(relative(e2eRoot, full).replace(/\\/g, '/'));
      }
    }
  }
  walk(e2eRoot);
  return specs.sort();
}

/**
 * Extract all `e2e/<path>.spec.ts` arguments invoked by `playwright test` inside
 * the `e2e-mocked:` job of `.github/workflows/ci-cd.yml`.
 */
export function parseMockedWorkflowSpecs(ciYaml) {
  const lines = cleanYamlLines(ciYaml);
  const jobBlock = extractBlock(lines, /^ {2}e2e-mocked:\s*$/, 2);
  if (!jobBlock) {
    throw new Error('ci-cd.yml is missing the `e2e-mocked:` job');
  }
  const text = jobBlock.join('\n');
  if (!/playwright\s+test\b/.test(text)) {
    throw new Error('ci-cd.yml `e2e-mocked:` job has no `playwright test` invocation');
  }
  const found = new Set();
  for (const m of text.matchAll(/\be2e\/([A-Za-z0-9._/-]+\.spec\.ts)\b/g)) {
    found.add(m[1]);
  }
  return [...found].sort();
}

/**
 * Extract all Playwright specs executed by `.github/workflows/e2e-live.yml`'s
 * automatic `journeys:` job (expanding `e2e/journeys/` against disk specs).
 */
export function parseLiveWorkflowSpecs(liveYaml, diskSpecs) {
  const lines = cleanYamlLines(liveYaml);
  const jobBlock = extractBlock(lines, /^ {2}journeys:\s*$/, 2);
  if (!jobBlock) {
    return [];
  }
  const text = jobBlock.join('\n');
  const found = new Set();
  for (const m of text.matchAll(/\be2e\/([A-Za-z0-9._/-]+\.spec\.ts)\b/g)) {
    found.add(m[1]);
  }
  if (/\bplaywright\s+test[^\n]*\be2e\/journeys\/(?:\s|$)/.test(text)) {
    for (const s of diskSpecs) {
      if (s.startsWith('journeys/')) found.add(s);
    }
  }
  return [...found].sort();
}

/**
 * Validate `.github/workflows/e2e-live.yml` trigger and honesty invariants:
 *   - Must trigger automatically on `push` to `main` AND on a `schedule` cron.
 *   - Must NOT use `continue-on-error` anywhere in the workflow.
 *   - Must run `e2e/release0-live.spec.ts`, `e2e/journeys/harness-self-check.spec.ts`,
 *     and `e2e/journeys/` in the automatic `journeys` job.
 *   - If `journeys-ai-on` exists, its `if:` condition MUST require both
 *     `workflow_dispatch` and `inputs.ai_on` (never runs automatically on push/schedule).
 */
export function validateE2eLiveWorkflow(liveYaml) {
  const violations = [];
  const lines = cleanYamlLines(liveYaml);

  const onBlock = extractBlock(lines, /^on:\s*$/, 0);
  if (!onBlock) {
    violations.push('e2e-live.yml is missing top-level `on:` trigger block');
  } else {
    const onText = onBlock.join('\n');
    const pushBlock = extractBlock(onBlock, /^ {2}push:\s*$/, 2);
    if (!pushBlock) {
      violations.push('e2e-live.yml must trigger automatically on `push` to `main` (missing `on.push`)');
    } else {
      const pushText = pushBlock.join('\n');
      const hasMain =
        /branches:\s*\[[^\]]*\bmain\b[^\]]*\]/.test(pushText) ||
        /branches:\s*\n(?:\s*-\s*[^\n]+\n)*\s*-\s*['"]?main['"]?\s*(?:\n|$)/.test(pushText);
      if (!hasMain) {
        violations.push('e2e-live.yml `on.push.branches` must include `main`');
      }
    }

    const scheduleBlock = extractBlock(onBlock, /^ {2}schedule:\s*$/, 2);
    if (!scheduleBlock || !/-\s*cron:\s*['"][^'"]+['"]/.test(scheduleBlock.join('\n'))) {
      violations.push('e2e-live.yml must include an automatic `on.schedule` cron trigger');
    }

    if (!/^ {2}workflow_dispatch:/m.test(onText)) {
      violations.push('e2e-live.yml should retain `workflow_dispatch` for manual runs');
    }
  }

  for (let i = 0; i < lines.length; i++) {
    if (/^\s*continue-on-error\s*:/.test(lines[i])) {
      violations.push(
        `e2e-live.yml line ${i + 1} has \`continue-on-error\` (P287 forbids swallowing live E2E/journey failures)`,
      );
    }
  }

  const journeysBlock = extractBlock(lines, /^ {2}journeys:\s*$/, 2);
  if (!journeysBlock) {
    violations.push('e2e-live.yml is missing required `journeys:` job');
  } else {
    const jt = journeysBlock.join('\n');
    if (!/\be2e\/release0-live\.spec\.ts\b/.test(jt)) {
      violations.push('e2e-live.yml `journeys` job must run e2e/release0-live.spec.ts');
    }
    if (!/\be2e\/journeys\/harness-self-check\.spec\.ts\b/.test(jt)) {
      violations.push('e2e-live.yml `journeys` job must run e2e/journeys/harness-self-check.spec.ts');
    }
    if (!/\bplaywright\s+test[^\n]*\be2e\/journeys\/(?:\s|$)/.test(jt)) {
      violations.push('e2e-live.yml `journeys` job must run e2e/journeys/');
    }
  }

  const aiOnBlock = extractBlock(lines, /^ {2}journeys-ai-on:\s*$/, 2);
  if (aiOnBlock) {
    const ifLine = aiOnBlock.find((l) => /^ {4}if\s*:/.test(l)) ?? '';
    const hasDispatchGuard =
      /github\.event_name\s*==\s*['"]workflow_dispatch['"]/.test(ifLine) &&
      /\binputs\.ai_on\b/.test(ifLine);
    if (!hasDispatchGuard) {
      violations.push(
        `e2e-live.yml \`journeys-ai-on\` must require \`github.event_name == 'workflow_dispatch' && inputs.ai_on\` so provider traffic never runs automatically; got: ${ifLine.trim() || '(missing if:)'}`,
      );
    }
  }

  return violations;
}

/**
 * Pure census evaluator across disk specs, mocked CI specs, live CI specs,
 * and ruled exemptions.
 */
export function evaluatePlaywrightCensus({ diskSpecs, mockedSpecs, liveSpecs, exemptions }) {
  const violations = [];
  const diskSet = new Set(diskSpecs);
  const mockedSet = new Set(mockedSpecs);
  const liveSet = new Set(liveSpecs);

  // Verify every spec named in mockedSpecs / liveSpecs actually exists on disk
  for (const s of mockedSet) {
    if (!diskSet.has(s)) {
      violations.push(`ci-cd.yml e2e-mocked references nonexistent spec: ${s}`);
    }
  }
  for (const s of liveSet) {
    if (!diskSet.has(s)) {
      violations.push(`e2e-live.yml references nonexistent spec: ${s}`);
    }
  }

  // Validate exemption entries
  const exemptMap = new Map();
  if (!Array.isArray(exemptions)) {
    violations.push('playwright-spec-exemptions.json `exemptions` must be an array');
  } else {
    for (let i = 0; i < exemptions.length; i++) {
      const entry = exemptions[i];
      if (!entry || typeof entry !== 'object') {
        violations.push(`exemption[${i}] must be an object`);
        continue;
      }
      const { spec, category, packet, reason } = entry;
      if (typeof spec !== 'string' || !spec.endsWith('.spec.ts')) {
        violations.push(`exemption[${i}] has invalid spec path: ${JSON.stringify(spec)}`);
        continue;
      }
      if (!ALLOWED_EXEMPTION_CATEGORIES.has(category)) {
        violations.push(
          `exemption[${spec}] has invalid category ${JSON.stringify(category)} (allowed: ${[...ALLOWED_EXEMPTION_CATEGORIES].join(', ')})`,
        );
      }
      if (typeof packet !== 'string' || !/^P\d+[a-z0-9-]*$/i.test(packet.trim())) {
        violations.push(`exemption[${spec}] must name a valid owning board packet id (e.g. P236, P287), got: ${JSON.stringify(packet)}`);
      }
      if (typeof reason !== 'string' || reason.trim().length < 8) {
        violations.push(`exemption[${spec}] must provide a clear non-empty reason (>= 8 chars)`);
      }
      if (!diskSet.has(spec)) {
        violations.push(`stale exemption: ${spec} does not exist under apps/web/e2e/ (remove from ledger)`);
      }
      if (mockedSet.has(spec) || liveSet.has(spec)) {
        violations.push(`redundant exemption: ${spec} already runs in CI (remove from shrink-only ledger)`);
      }
      if (exemptMap.has(spec)) {
        violations.push(`duplicate exemption entry for ${spec}`);
      }
      exemptMap.set(spec, entry);
    }
  }

  // Verify every spec on disk is covered
  for (const spec of diskSpecs) {
    if (!mockedSet.has(spec) && !liveSet.has(spec) && !exemptMap.has(spec)) {
      violations.push(
        `un-run Playwright spec: apps/web/e2e/${spec} is not executed by ci-cd.yml e2e-mocked or e2e-live.yml and is not in the shrink-only exemption ledger`,
      );
    }
  }

  return violations;
}

export function runPlaywrightCensus(rootDir = DEFAULT_ROOT) {
  const ciYaml = readFileSync(join(rootDir, '.github', 'workflows', 'ci-cd.yml'), 'utf8');
  const liveYaml = readFileSync(join(rootDir, '.github', 'workflows', 'e2e-live.yml'), 'utf8');
  const exemptionsRaw = JSON.parse(
    readFileSync(join(rootDir, 'scripts', 'ci', 'playwright-spec-exemptions.json'), 'utf8'),
  );

  const diskSpecs = listDiskPlaywrightSpecs(rootDir);
  const mockedSpecs = parseMockedWorkflowSpecs(ciYaml);
  const liveSpecs = parseLiveWorkflowSpecs(liveYaml, diskSpecs);

  const violations = [];

  // Ensure e2e-mocked is actually required by ci-verdict
  const ciLines = cleanYamlLines(ciYaml);
  const verdictBlock = extractBlock(ciLines, /^ {2}ci-verdict:\s*$/, 2);
  if (!verdictBlock || !/\be2e-mocked\b/.test(verdictBlock.join('\n'))) {
    violations.push('ci-cd.yml `ci-verdict` job must include `e2e-mocked` in `needs:`');
  }

  violations.push(...validateE2eLiveWorkflow(liveYaml));
  violations.push(
    ...evaluatePlaywrightCensus({
      diskSpecs,
      mockedSpecs,
      liveSpecs,
      exemptions: exemptionsRaw?.exemptions,
    }),
  );

  return {
    totalDiskSpecs: diskSpecs.length,
    mockedSpecs,
    liveSpecs,
    exemptionCount: Array.isArray(exemptionsRaw?.exemptions) ? exemptionsRaw.exemptions.length : 0,
    violations,
  };
}

function isMainModule() {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return resolve(process.argv[1]) === fileURLToPath(import.meta.url);
  }
}

if (isMainModule()) {
  const report = runPlaywrightCensus(DEFAULT_ROOT);
  if (report.violations.length > 0) {
    console.error('[playwright-spec-census] FAILED:');
    for (const v of report.violations) {
      console.error(`  - ${v}`);
    }
    process.exit(1);
  }
  console.log(
    `[playwright-spec-census] OK: ${report.totalDiskSpecs} specs accounted for (${report.mockedSpecs.length} gating e2e-mocked, ${report.liveSpecs.length} automatic e2e-live, ${report.exemptionCount} ruled shrink-only exemptions).`,
  );
}
