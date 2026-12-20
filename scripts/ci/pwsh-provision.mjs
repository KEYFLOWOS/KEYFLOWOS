/**
 * V1-FU-CI-PWSH-PROVISION: the contract for PowerShell on a Linux runner.
 *
 * A job that requires PowerShell (KF_REQUIRE_POWERSHELL=1, a `shell: pwsh`
 * step, a step that runs pwsh, or a step that runs a suite in
 * CI_FAIL_CLOSED_SUITES) and does not run on Windows must install
 * the pinned PowerShell itself, before anything needs it. It may not assume
 * the runner image ships pwsh: on 2026-12-02 a "Portable proof (ubuntu)" run
 * (job 143815884566, image ubuntu-26.04 20261122.9.1) landed on an image
 * without it and 23 control-plane tests failed with "KF_REQUIRE_POWERSHELL=1
 * but neither pwsh nor powershell is available", while main's runs on the
 * same image version had pwsh and passed. A job's verdict must not depend on
 * which runner it lands on. windows-latest jobs have PowerShell built in.
 *
 * The provisioning, in two steps:
 *   PROVISION_STEP  downloads the pinned PowerShell .deb from Microsoft's
 *                   package repository over HTTPS only, checks its SHA-256
 *                   before anything installs it, and installs it with apt
 *                   (which resolves its libicu/libssl dependencies on any
 *                   supported Ubuntu). The .deb is Microsoft's universal
 *                   amd64 package: the same file is published for every
 *                   Ubuntu release. The hash is the one in the repository's
 *                   Packages index, which its signed InRelease covers.
 *   ASSERT_STEP     fails the job, at a step that names the cause, unless
 *                   `pwsh --version` reports exactly the pinned version.
 * Both run under `shell: bash` (-e -o pipefail), unconditionally, and before
 * the first step that sets KF_REQUIRE_POWERSHELL or runs PowerShell.
 *
 * To move the pin, change PWSH_PIN here and the env of both steps in every
 * workflow the census finds (scripts/ci/pwsh-provision.spec.mjs).
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DEFAULT_REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

/** The pinned PowerShell. Every Linux PowerShell job installs exactly this. */
export const PWSH_PIN = Object.freeze({
  version: '7.6.5',
  url: 'https://packages.microsoft.com/ubuntu/24.04/prod/pool/main/p/powershell/powershell_7.6.5-1.deb_amd64.deb',
  sha256: 'dd683d29a5c95ed43e426f4fe1679469d8b89e78ea955455f6238a0b0e6f1a24',
});

/**
 * Suites whose PowerShell-backed proofs fail closed, not skip, under CI: the
 * agent-control worker proofs fail when CI is truthy or GITHUB_ACTIONS=true
 * (tests/worker.spec.mjs isCiEnv), and every GitHub runner sets both. A step
 * that runs one of these specs needs PowerShell even when it never sets
 * KF_REQUIRE_POWERSHELL (V1-FU-AUTOPILOT-CONTROL-ROOM: autopilot
 * normalize-event). pwsh-provision.spec.mjs fails when a source that fails
 * closed on a missing PowerShell lives outside every prefix listed here.
 */
export const CI_FAIL_CLOSED_SUITES = Object.freeze(['scripts/agent-control/tests/']);

export const PROVISION_STEP = 'Provision PowerShell';
export const ASSERT_STEP = 'Assert PowerShell is provisioned';

const asList = (v) => (v === undefined ? [] : Array.isArray(v) ? v : [v]);
const stepsOf = (job) => (Array.isArray(job?.steps) ? job.steps : []);
const runOf = (step) => String(step?.run ?? '');
const hasRequireEnv = (env) => Boolean(env && typeof env === 'object' && Object.hasOwn(env, 'KF_REQUIRE_POWERSHELL'));

const NODE_VALUE_FLAGS = new Set([
  '-r', '--require', '--import', '-C', '--conditions', '--env-file', '--env-file-if-exists',
  '--test-name-pattern', '--test-skip-pattern', '--test-reporter', '--test-reporter-destination',
  '--test-shard', '--test-timeout', '--test-concurrency', '--loader', '--experimental-loader',
]);
const NODE_EVAL_FLAGS = new Set(['-e', '--eval', '-p', '--print']);
const PKG_MANAGER_BUILTINS = new Set([
  'install', 'i', 'ci', 'add', 'remove', 'rm', 'uninstall', 'update', 'up', 'upgrade',
  'exec', 'dlx', 'audit', 'publish', 'pack', 'init', 'login', 'logout', 'whoami',
  'config', 'set', 'get', 'list', 'ls', 'why', 'outdated', 'prune', 'store', 'cache', 'env',
]);

function normalizePosixDir(dir) {
  if (!dir) return '';
  const norm = path.posix.normalize(String(dir).replace(/\\/g, '/')).replace(/^\.\//, '').replace(/\/+$/, '');
  return norm === '.' ? '' : norm;
}

function joinPosix(base, rel) {
  const cleanRel = String(rel ?? '').replace(/\\/g, '/').replace(/^['"]|['"]$/g, '');
  if (!cleanRel) return base;
  const combined = base ? `${base}/${cleanRel}` : cleanRel;
  const norm = path.posix.normalize(combined).replace(/^\.\//, '').replace(/\/+$/, '');
  return norm === '.' ? '' : norm;
}

function pathOverlapsFailClosedSuite(target, cwd) {
  const resolved = joinPosix(cwd, target);
  if (resolved === '' || resolved === '.' || resolved.startsWith('**')) return true;
  return CI_FAIL_CLOSED_SUITES.some((prefix) => {
    const suiteDir = prefix.replace(/\/+$/, '');
    if (resolved === suiteDir || resolved.startsWith(`${suiteDir}/`)) return true;
    if (suiteDir.startsWith(`${resolved}/`)) return true;
    if (resolved.includes('*')) {
      const staticPrefix = resolved.split('*')[0].replace(/\/+$/, '');
      if (staticPrefix === '') return true;
      if (staticPrefix === suiteDir || staticPrefix.startsWith(`${suiteDir}/`)) return true;
      if (suiteDir.startsWith(`${staticPrefix}/`) && resolved.includes('**')) return true;
    }
    return false;
  });
}

function splitShellSegments(script) {
  const segments = [];
  let current = '';
  let quote = null;
  for (let i = 0; i < script.length; i++) {
    const ch = script[i];
    if (quote) {
      if (ch === '\\' && quote === '"' && i + 1 < script.length) {
        current += ch + script[++i];
        continue;
      }
      if (ch === quote) quote = null;
      current += ch;
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
      current += ch;
      continue;
    }
    if (ch === '#') {
      while (i < script.length && script[i] !== '\n') i++;
      if (current.trim()) segments.push(current.trim());
      current = '';
      continue;
    }
    if (ch === '\n' || ch === ';') {
      if (current.trim()) segments.push(current.trim());
      current = '';
      continue;
    }
    if ((ch === '&' && script[i + 1] === '&') || (ch === '|' && script[i + 1] === '|')) {
      if (current.trim()) segments.push(current.trim());
      current = '';
      i++;
      continue;
    }
    if (ch === '|') {
      if (current.trim()) segments.push(current.trim());
      current = '';
      continue;
    }
    current += ch;
  }
  if (current.trim()) segments.push(current.trim());
  return segments;
}

function tokenizeSegment(segment) {
  const tokens = [];
  let cur = '';
  let quote = null;
  for (let i = 0; i < segment.length; i++) {
    const ch = segment[i];
    if (quote) {
      if (ch === '\\' && quote === '"' && i + 1 < segment.length) {
        cur += segment[++i];
        continue;
      }
      if (ch === quote) {
        quote = null;
        continue;
      }
      cur += ch;
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
      continue;
    }
    if (/\s/.test(ch)) {
      if (cur) {
        tokens.push(cur);
        cur = '';
      }
      continue;
    }
    cur += ch;
  }
  if (cur) tokens.push(cur);
  return tokens;
}

function loadPackageScripts(cwd, options, cache) {
  if (options?.packageScripts && cwd === '') return options.packageScripts;
  const repoRoot = options?.repoRoot ?? DEFAULT_REPO_ROOT;
  const key = `${repoRoot}::${cwd}`;
  if (cache.has(key)) return cache.get(key);
  let scripts = {};
  try {
    const pkgPath = cwd ? path.join(repoRoot, cwd, 'package.json') : path.join(repoRoot, 'package.json');
    if (fs.existsSync(pkgPath)) {
      const parsed = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
      if (parsed?.scripts && typeof parsed.scripts === 'object') scripts = parsed.scripts;
    }
  } catch {
    scripts = {};
  }
  cache.set(key, scripts);
  return scripts;
}

function commandNeedsPowerShell(scriptText, initialCwd, options, visited = new Set(), pkgCache = new Map()) {
  if (!scriptText) return false;
  let cwd = normalizePosixDir(initialCwd);
  for (const segment of splitShellSegments(scriptText)) {
    const rawTokens = tokenizeSegment(segment);
    if (rawTokens.length === 0) continue;

    // Strip leading VAR=val env assignments (checking for KF_REQUIRE_POWERSHELL=...).
    let idx = 0;
    while (idx < rawTokens.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(rawTokens[idx])) {
      if (rawTokens[idx].startsWith('KF_REQUIRE_POWERSHELL=')) return true;
      idx++;
    }
    if (idx < rawTokens.length && rawTokens[idx] === 'exec') idx++;
    if (idx >= rawTokens.length) continue;

    const cmd = rawTokens[idx];
    const args = rawTokens.slice(idx + 1);

    if (cmd === 'cd') {
      const target = args.find((a) => !a.startsWith('-'));
      if (target) cwd = joinPosix(cwd, target);
      continue;
    }

    if (/^(pwsh|powershell)(\.exe)?$/i.test(cmd)) return true;

    // Direct `node` invocation (including bare `node --test`, directory targets, and spec globs).
    if (cmd === 'node' || cmd === 'node.exe') {
      let hasTestFlag = false;
      let isEval = false;
      const positionals = [];
      for (let i = 0; i < args.length; i++) {
        const a = args[i];
        if (a === '--') {
          positionals.push(...args.slice(i + 1));
          break;
        }
        if (a === '--test' || a === '-t') {
          hasTestFlag = true;
          continue;
        }
        if (NODE_EVAL_FLAGS.has(a)) {
          isEval = true;
          i++;
          continue;
        }
        if (NODE_VALUE_FLAGS.has(a)) {
          i++;
          continue;
        }
        if (a.startsWith('-')) continue;
        positionals.push(a);
      }
      if (hasTestFlag && !isEval) {
        if (positionals.length === 0) {
          if (pathOverlapsFailClosedSuite('.', cwd)) return true;
        } else if (positionals.some((p) => pathOverlapsFailClosedSuite(p, cwd))) {
          return true;
        }
      }
      if (positionals.some((p) => p.endsWith('.spec.mjs') && pathOverlapsFailClosedSuite(p, cwd))) {
        return true;
      }
      continue;
    }

    // Indirect package-manager runners (npm / pnpm / yarn).
    if (cmd === 'npm' || cmd === 'pnpm' || cmd === 'yarn') {
      let pkgCwd = cwd;
      let subIdx = 0;
      while (subIdx < args.length) {
        const a = args[subIdx];
        if (a === '--prefix' || a === '--dir' || a === '-C' || a === '--cwd') {
          if (args[subIdx + 1]) pkgCwd = joinPosix(pkgCwd, args[subIdx + 1]);
          subIdx += 2;
          continue;
        }
        if (a === '--filter' || a === '-F') {
          // Workspace-filtered invocation targets another package, not root scripts.
          subIdx = args.length;
          break;
        }
        if (a.startsWith('--prefix=') || a.startsWith('--dir=') || a.startsWith('--cwd=')) {
          pkgCwd = joinPosix(pkgCwd, a.slice(a.indexOf('=') + 1));
          subIdx++;
          continue;
        }
        if (a.startsWith('--filter=')) {
          subIdx = args.length;
          break;
        }
        if (a.startsWith('-')) {
          subIdx++;
          continue;
        }
        break;
      }
      if (subIdx >= args.length) continue;
      const sub = args[subIdx];
      let scriptName = null;
      if (sub === 'test' || sub === 't') {
        scriptName = 'test';
      } else if (sub === 'run' || sub === 'run-script') {
        scriptName = args.slice(subIdx + 1).find((a) => !a.startsWith('-')) ?? null;
      } else if ((cmd === 'pnpm' || cmd === 'yarn') && !PKG_MANAGER_BUILTINS.has(sub)) {
        scriptName = sub;
      }
      if (scriptName) {
        const scripts = loadPackageScripts(pkgCwd, options, pkgCache);
        const body = scripts?.[scriptName];
        const visitKey = `${pkgCwd}::${scriptName}`;
        if (typeof body === 'string' && !visited.has(visitKey)) {
          visited.add(visitKey);
          if (commandNeedsPowerShell(body, pkgCwd, options, visited, pkgCache)) return true;
        }
      }
    }
  }
  return false;
}

const runsPwsh = (step, job, options) =>
  /^(pwsh|powershell)\b/i.test(String(step?.shell ?? '').trim()) ||
  /(^|[\s;&|(`$])(pwsh|powershell)(\.exe)?(\s|$)/im.test(runOf(step)) ||
  commandNeedsPowerShell(runOf(step), step?.['working-directory'] ?? job?.defaults?.run?.['working-directory'] ?? '', options);

/** True when the job runs on a Windows runner (and so has PowerShell built in). */
export function isWindowsJob(job) {
  const labels = asList(job?.['runs-on']).map((l) => String(l));
  return labels.length > 0 && labels.every((l) => /^windows(-|$)/i.test(l.trim()));
}

/** True when the step needs PowerShell: it requires it, runs it, or runs a suite that fails closed without it under CI. */
function stepNeedsPowerShell(step, job, options) {
  return step?.name !== ASSERT_STEP && (hasRequireEnv(step?.env) || runsPwsh(step, job, options));
}

/** True when the job needs PowerShell: KF_REQUIRE_POWERSHELL at workflow, job or step level, a step that runs it, or a step that runs a CI fail-closed suite. */
export function needsPowerShell(doc, job, options = {}) {
  if (hasRequireEnv(doc?.env) || hasRequireEnv(job?.env)) return true;
  return stepsOf(job).some((s) => stepNeedsPowerShell(s, job, options));
}

/** [jobId, job] for every job of the parsed workflow that needs PowerShell and does not run on Windows. */
export function linuxPowerShellJobs(doc, options = {}) {
  const jobs = doc?.jobs && typeof doc.jobs === 'object' ? doc.jobs : {};
  return Object.entries(jobs).filter(([, job]) => !isWindowsJob(job) && needsPowerShell(doc, job, options));
}

/** Every way `job` fails to provision the pinned PowerShell before it needs it (an empty list is a pass). */
export function provisionProblems(job, label, doc = {}, options = {}) {
  const problems = [];
  const p = (msg) => problems.push(`${label}: ${msg}`);
  const steps = stepsOf(job);
  const at = (name) => steps.findIndex((s) => s?.name === name);
  const provisionAt = at(PROVISION_STEP);
  const assertAt = at(ASSERT_STEP);

  if (steps.filter((s) => s?.name === PROVISION_STEP).length > 1) p(`more than one "${PROVISION_STEP}" step`);
  if (steps.filter((s) => s?.name === ASSERT_STEP).length > 1) p(`more than one "${ASSERT_STEP}" step`);

  if (provisionAt < 0) {
    p(`no "${PROVISION_STEP}" step: a Linux job that requires PowerShell must install the pinned PowerShell, not assume the runner image has it`);
  } else {
    const step = steps[provisionAt];
    const run = runOf(step);
    const lines = run.split('\n').map((l) => l.trim());
    if (step.shell !== 'bash') p(`"${PROVISION_STEP}" must declare shell: bash (-e -o pipefail)`);
    if (step.if !== undefined) p(`"${PROVISION_STEP}" must run unconditionally`);
    if (step.uses !== undefined) p(`"${PROVISION_STEP}" must be a run step, not an action`);
    if (String(step.env?.PWSH_VERSION) !== PWSH_PIN.version) p(`"${PROVISION_STEP}" must set PWSH_VERSION ${PWSH_PIN.version} (found ${JSON.stringify(step.env?.PWSH_VERSION)})`);
    if (step.env?.PWSH_DEB_URL !== PWSH_PIN.url) p(`"${PROVISION_STEP}" must set PWSH_DEB_URL ${PWSH_PIN.url} (found ${JSON.stringify(step.env?.PWSH_DEB_URL)})`);
    if (step.env?.PWSH_DEB_SHA256 !== PWSH_PIN.sha256) p(`"${PROVISION_STEP}" must set PWSH_DEB_SHA256 ${PWSH_PIN.sha256} (found ${JSON.stringify(step.env?.PWSH_DEB_SHA256)})`);
    const fetchAt = lines.findIndex((l) => /^curl\s/.test(l) && l.includes('"$PWSH_DEB_URL"'));
    const checkAt = lines.findIndex((l) => /\$PWSH_DEB_SHA256\b/.test(l) && /\|\s*sha256sum --check --strict\b/.test(l));
    const installAt = lines.findIndex((l) => /\bapt-get install\b/.test(l));
    if (fetchAt < 0) p(`"${PROVISION_STEP}" must download "$PWSH_DEB_URL" with curl`);
    else {
      const fetch = lines[fetchAt];
      for (const flag of ['--fail', "--proto '=https'"]) if (!fetch.includes(flag)) p(`"${PROVISION_STEP}" must download with curl ${flag}`);
    }
    if (checkAt < 0) p(`"${PROVISION_STEP}" must check the download against "$PWSH_DEB_SHA256" with sha256sum --check --strict`);
    if (installAt < 0) p(`"${PROVISION_STEP}" must install the package with apt-get install`);
    if (fetchAt >= 0 && checkAt >= 0 && checkAt < fetchAt) p(`"${PROVISION_STEP}" checks the hash before it downloads`);
    if (checkAt >= 0 && installAt >= 0 && installAt < checkAt) p(`"${PROVISION_STEP}" installs before it checks the hash`);
    if (/(\|\|\s*true|\|\|\s*:)(\s|$)/m.test(run) || /^\s*set \+e\b/m.test(run)) p(`"${PROVISION_STEP}" may not swallow a failure (|| true, set +e)`);
  }

  if (assertAt < 0) {
    p(`no "${ASSERT_STEP}" step: the job must fail at a step that names a missing or wrong PowerShell, not deep inside its tests`);
  } else {
    const step = steps[assertAt];
    const run = runOf(step);
    if (step.shell !== 'bash') p(`"${ASSERT_STEP}" must declare shell: bash (-e -o pipefail)`);
    if (step.if !== undefined) p(`"${ASSERT_STEP}" must run unconditionally`);
    if (String(step.env?.PWSH_VERSION) !== PWSH_PIN.version) p(`"${ASSERT_STEP}" must set PWSH_VERSION ${PWSH_PIN.version} (found ${JSON.stringify(step.env?.PWSH_VERSION)})`);
    if (!/\bpwsh --version\b/.test(run)) p(`"${ASSERT_STEP}" must run pwsh --version`);
    if (!/PowerShell \$PWSH_VERSION/.test(run)) p(`"${ASSERT_STEP}" must compare pwsh --version with "PowerShell $PWSH_VERSION"`);
    if (/(\|\|\s*true|\|\|\s*:)(\s|$)/m.test(run) || /^\s*set \+e\b/m.test(run)) p(`"${ASSERT_STEP}" may not swallow a failure (|| true, set +e)`);
  }
  if (provisionAt >= 0 && assertAt >= 0 && assertAt < provisionAt) p(`"${ASSERT_STEP}" runs before "${PROVISION_STEP}"`);

  if (hasRequireEnv(doc?.env) || hasRequireEnv(job?.env)) {
    // Workflow- or job-level KF_REQUIRE_POWERSHELL reaches every step; the
    // provisioning steps then only have to come before the first other run step.
    const firstOther = steps.findIndex((s, i) => i !== provisionAt && i !== assertAt && s?.run !== undefined);
    if (firstOther >= 0 && (provisionAt < 0 || assertAt < 0 || firstOther < Math.max(provisionAt, assertAt))) p('a step runs before PowerShell is provisioned and asserted');
  }
  const firstNeed = steps.findIndex((s) => stepNeedsPowerShell(s, job, options));
  if (firstNeed >= 0 && provisionAt >= 0 && assertAt >= 0 && firstNeed < Math.max(provisionAt, assertAt)) {
    p(`step ${JSON.stringify(steps[firstNeed].name ?? runOf(steps[firstNeed]).split('\n')[0])} needs PowerShell before it is provisioned and asserted`);
  }
  return problems;
}
