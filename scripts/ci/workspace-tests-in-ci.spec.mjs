/**
 * P285 (FG-DB-PKG-TESTS, D-331): every workspace package/app declared in
 * `pnpm-workspace.yaml` that contains tracked test files must run its test
 * suite in an unconditional, fail-closed GATING job of
 * `.github/workflows/ci-cd.yml` (listed in `ci-verdict.needs`).
 *
 * Pure node: builtins + repo-local zero-dep YAML parser (`parseYaml`) — runs
 * in `lint-and-typecheck` before `pnpm install`.
 * Run: node --test scripts/ci/workspace-tests-in-ci.spec.mjs
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseYaml } from '../agent-control/lib/yaml.mjs';

const ROOT = path.resolve(fileURLToPath(new URL('../..', import.meta.url)));
const CI_WORKFLOW = path.join(ROOT, '.github', 'workflows', 'ci-cd.yml');
const SELF_SPEC_REL = 'scripts/ci/workspace-tests-in-ci.spec.mjs';
const TEST_FILE_RE = /\.(spec|test)\.[cm]?[jt]sx?$/;
const EXCLUDED_SEGMENTS_RE = /(?:^|\/)(?:dist|node_modules|\.next|coverage)\//;
const ENV_ASSIGNMENT_RE = /^[A-Za-z_][A-Za-z0-9_]*=/;

const FORBIDDEN_SHELL_KEYWORDS = new Set([
  'if',
  'then',
  'elif',
  'else',
  'fi',
  'for',
  'select',
  'while',
  'until',
  'do',
  'done',
  'case',
  'esac',
  'function',
  '!',
  'coproc',
  'time',
  '{',
  '}',
]);

const FORBIDDEN_META_COMMANDS = new Set([
  'builtin',
  'command',
  'eval',
  'source',
  '.',
  'trap',
  'shopt',
]);

const FORBIDDEN_RUNNER_FLAGS = new Set([
  '--list',
  '--listTests',
  '--list-tests',
  '--dry-run',
  '--show-config',
  '--showConfig',
]);

function hasOwn(obj, key) {
  return obj !== null && typeof obj === 'object' && Object.prototype.hasOwnProperty.call(obj, key);
}

function toPosix(p) {
  return p.replace(/\\/g, '/');
}

function normalizeRelDir(dir) {
  const clean = path.posix.normalize(toPosix(String(dir ?? '')).replace(/^\.\//, '').replace(/\/+$/, ''));
  return clean === '.' ? '' : clean;
}

function escapeRegex(s) {
  return s.replace(/[.+^$|\\()]/g, '\\$&');
}

/**
 * Convert a pnpm-workspace.yaml directory pattern (e.g. `apps/*`, `libs/**`,
 * `**\/pkg`, `workers/foo`) into a RegExp matching relative workspace
 * directories in a single pass. Fails closed on unsupported glob syntax.
 */
export function workspacePatternToRegex(rawPattern) {
  const pat = normalizeRelDir(rawPattern);
  if (!pat || pat.startsWith('..') || /[?{}[\]]/.test(pat)) {
    throw new Error(`Unsupported pnpm-workspace.yaml pattern: ${JSON.stringify(rawPattern)}`);
  }

  const rawSegments = pat.split('/');
  const segments = [];
  for (const seg of rawSegments) {
    if (seg.includes('**') && seg !== '**') {
      throw new Error(`Unsupported pnpm-workspace.yaml pattern: ${JSON.stringify(rawPattern)}`);
    }
    if (seg === '**' && segments[segments.length - 1] === '**') continue;
    segments.push(seg);
  }

  let regex = '';
  for (let i = 0; i < segments.length; i += 1) {
    const seg = segments[i];
    const isFirst = i === 0;
    const isLast = i === segments.length - 1;
    if (seg === '**') {
      if (isFirst && isLast) {
        regex += '.+';
      } else if (isFirst) {
        regex += '(?:.+/)?';
      } else if (isLast) {
        regex += '(?:/.+)?';
      } else {
        regex += '(?:/.+)?/';
      }
    } else {
      const sep = i > 0 && segments[i - 1] !== '**' ? '/' : '';
      const segRegex =
        seg === '*'
          ? '[^/]+'
          : seg.split('*').map(escapeRegex).join('[^/]*');
      regex += sep + segRegex;
    }
  }
  return new RegExp(`^${regex}$`);
}

/**
 * Parse `pnpm-workspace.yaml` and discover all tracked workspace packages
 * matching its `packages:` list, evaluating includes and `!` negations in
 * declared order.
 */
export function discoverWorkspaces(rootDir, workspaceYamlText = null) {
  const rawYaml =
    workspaceYamlText ?? fs.readFileSync(path.join(rootDir, 'pnpm-workspace.yaml'), 'utf8');
  const parsed = parseYaml(rawYaml);
  const patterns = parsed?.packages;
  if (!Array.isArray(patterns) || patterns.length === 0) {
    throw new Error('pnpm-workspace.yaml must declare a non-empty packages: array');
  }

  const rules = [];
  for (const raw of patterns) {
    if (typeof raw !== 'string' || !raw.trim()) {
      throw new Error(`Invalid pnpm-workspace.yaml entry: ${JSON.stringify(raw)}`);
    }
    const trimmed = raw.trim();
    if (trimmed.startsWith('!')) {
      rules.push({ negated: true, re: workspacePatternToRegex(trimmed.slice(1)) });
    } else {
      rules.push({ negated: false, re: workspacePatternToRegex(trimmed) });
    }
  }

  const lsAll = spawnSync('git', ['ls-files', '-z'], { cwd: rootDir, encoding: 'utf8' });
  if (lsAll.status !== 0) {
    throw new Error(`git ls-files failed in ${rootDir}: ${lsAll.stderr}`);
  }
  const trackedFiles = lsAll.stdout.split('\0').filter(Boolean).map(toPosix);

  const pkgDirs = new Set();
  for (const file of trackedFiles) {
    if (!file.endsWith('/package.json')) continue;
    if (EXCLUDED_SEGMENTS_RE.test(file)) continue;
    const dir = file.slice(0, -'/package.json'.length);
    let included = false;
    for (const rule of rules) {
      if (rule.re.test(dir)) included = !rule.negated;
    }
    if (included) pkgDirs.add(dir);
  }

  const workspaces = [];
  for (const relDir of [...pkgDirs].sort()) {
    const pkgAbs = path.join(rootDir, relDir, 'package.json');
    const pkg = JSON.parse(fs.readFileSync(pkgAbs, 'utf8'));
    const prefix = `${relDir}/`;
    const testFiles = trackedFiles
      .filter((f) => f.startsWith(prefix) && TEST_FILE_RE.test(f) && !EXCLUDED_SEGMENTS_RE.test(f))
      .sort();
    workspaces.push({
      dir: relDir,
      name: typeof pkg.name === 'string' && pkg.name.trim() ? pkg.name.trim() : null,
      scripts: pkg.scripts && typeof pkg.scripts === 'object' ? pkg.scripts : {},
      testFiles,
    });
  }
  return workspaces;
}

/**
 * Extract gating job IDs from `ci-verdict.needs` (handles array or single scalar).
 */
function extractGatingJobIds(jobs) {
  const verdict = jobs?.['ci-verdict'];
  assert.ok(verdict && typeof verdict === 'object', 'workflow must define a ci-verdict job');
  const needs = verdict.needs;
  if (typeof needs === 'string') {
    const trimmed = needs.trim();
    if (trimmed) return [trimmed];
  }
  if (Array.isArray(needs) && needs.length > 0) {
    const ids = [];
    for (const item of needs) {
      if (typeof item !== 'string' || !item.trim()) {
        throw new Error(`ci-verdict.needs contains invalid job id: ${JSON.stringify(item)}`);
      }
      ids.push(item.trim());
    }
    if (ids.length > 0) return ids;
  }
  throw new Error('ci-verdict must declare a non-empty needs: list');
}

function isAllowedShell(shell) {
  if (shell === undefined) return true;
  if (typeof shell !== 'string') return false;
  // Default GitHub Actions bash uses `bash --noprofile --norc -eo pipefail {0}`.
  // Reject custom templates like `bash {0}` or `sh {0}` that drop `-e`/`-o pipefail`.
  return shell.trim() === 'bash';
}

function isStrictlyDisabledContinueOnError(obj) {
  if (!hasOwn(obj, 'continue-on-error')) return true;
  return obj['continue-on-error'] === false;
}

function resolveDefaultsRun(defaultsObj) {
  if (defaultsObj === undefined) return { valid: true, hasShell: false, shell: undefined, hasWorkDir: false, workDir: undefined };
  if (defaultsObj === null || typeof defaultsObj !== 'object') return { valid: false };
  if (!hasOwn(defaultsObj, 'run')) return { valid: true, hasShell: false, shell: undefined, hasWorkDir: false, workDir: undefined };
  const run = defaultsObj.run;
  if (run === null || typeof run !== 'object') return { valid: false };
  return {
    valid: true,
    hasShell: hasOwn(run, 'shell'),
    shell: run.shell,
    hasWorkDir: hasOwn(run, 'working-directory'),
    workDir: run['working-directory'],
  };
}

/**
 * Flat, fail-closed, quote-aware linear shell lexer.
 *
 * Returns an array of `{ tokens: string[], sepAfter: 'newline' | ';' | '&&' | 'eof' }`
 * or `null` if the script contains any unclosed/multi-line quote, heredoc (`<<`),
 * pipe (`|`), short-circuit OR (`||`), backgrounding (`&`), subshell/command
 * substitution (`(`, `)`, `` ` ``), brace grouping (`{`, `}` outside `${{ ... }}`),
 * case terminator (`;;`), trailing/empty `&&`, or forbidden shell constructs
 * (`if/then/...`, `set +...`, `shopt`, `builtin`, `eval`, `source`, `trap`).
 */
function parseLinearShellScript(script) {
  if (typeof script !== 'string' || !script.trim()) return null;

  const commands = [];
  let tokens = [];
  let cur = '';
  let inToken = false;
  let quote = null;
  let expectingAfterAnd = false;

  const flushToken = () => {
    if (inToken) {
      tokens.push(cur);
      cur = '';
      inToken = false;
    }
  };

  const flushCommand = (sepAfter) => {
    flushToken();
    if (tokens.length > 0) {
      commands.push({ tokens, sepAfter });
      tokens = [];
      expectingAfterAnd = sepAfter === '&&';
      return true;
    }
    return false;
  };

  let i = 0;
  while (i < script.length) {
    const ch = script[i];

    if (quote === "'") {
      if (ch === '\n' || ch === '\r') return null; // reject multi-line quotes
      if (ch === "'") {
        quote = null;
      } else {
        cur += ch;
      }
      i += 1;
      continue;
    }

    if (quote === '"') {
      if (ch === '\n' || ch === '\r') return null; // reject multi-line quotes
      if (ch === '\\') {
        if (i + 1 >= script.length) return null;
        const next = script[i + 1];
        if (next === '\n' || next === '\r') return null; // reject multi-line quoted continuation
        cur += next;
        i += 2;
        continue;
      }
      if (ch === '`' || (ch === '$' && script[i + 1] === '(')) {
        return null; // reject command substitution inside double quotes
      }
      if (ch === '"') {
        quote = null;
      } else {
        cur += ch;
      }
      i += 1;
      continue;
    }

    // Outside quotes:
    // Line continuation: backslash followed by LF or CRLF.
    if (ch === '\\') {
      if (script[i + 1] === '\n') {
        i += 2;
        continue;
      }
      if (script[i + 1] === '\r' && script[i + 2] === '\n') {
        i += 3;
        continue;
      }
      if (i + 1 >= script.length) return null;
      cur += script[i + 1];
      inToken = true;
      i += 2;
      continue;
    }

    // GitHub Actions expression `${{ ... }}`: treat atomically inside current token.
    if (ch === '$' && script[i + 1] === '{' && script[i + 2] === '{') {
      const closeIdx = script.indexOf('}}', i + 3);
      if (closeIdx === -1) return null;
      const expr = script.slice(i, closeIdx + 2);
      if (expr.includes('\n') || expr.includes('\r')) return null;
      cur += expr;
      inToken = true;
      i = closeIdx + 2;
      continue;
    }

    // Inline `#` comment when at the start of a token.
    if (ch === '#' && !inToken) {
      while (i < script.length && script[i] !== '\n') i += 1;
      continue;
    }

    if (ch === '\r' || ch === '\n') {
      if (expectingAfterAnd && tokens.length === 0 && !inToken) return null;
      flushCommand('newline');
      i += 1;
      continue;
    }

    if (ch === ' ' || ch === '\t') {
      flushToken();
      i += 1;
      continue;
    }

    if (ch === "'" || ch === '"') {
      quote = ch;
      inToken = true;
      i += 1;
      continue;
    }

    // Forbidden shell operators outside quotes: fail closed for the whole script.
    if (
      ch === '|' ||
      ch === '(' ||
      ch === ')' ||
      ch === '`' ||
      ch === '{' ||
      ch === '}'
    ) {
      return null;
    }

    if (ch === '<' && script[i + 1] === '<') {
      return null; // heredoc / here-string
    }

    if (ch === '&') {
      if (script[i + 1] === '&') {
        if (!flushCommand('&&')) return null; // leading or consecutive `&&`
        i += 2;
        continue;
      }
      return null; // single `&` backgrounding or `&>`
    }

    if (ch === ';') {
      if (script[i + 1] === ';') return null; // case terminator
      if (expectingAfterAnd && tokens.length === 0 && !inToken) return null;
      flushCommand(';');
      i += 1;
      continue;
    }

    cur += ch;
    inToken = true;
    i += 1;
  }

  if (quote !== null) return null; // unclosed quote
  flushCommand('eof');
  if (expectingAfterAnd) return null; // trailing `&&`
  if (commands.length === 0) return null;

  // Whole-script safety pre-scan: fail closed on any compound keyword,
  // shell option weakening (`set +...`, `shopt`), or meta-builtin (`builtin`, `eval`, etc.).
  for (const cmd of commands) {
    if (FORBIDDEN_SHELL_KEYWORDS.has(cmd.tokens[0])) return null;
    let idx = 0;
    while (idx < cmd.tokens.length && ENV_ASSIGNMENT_RE.test(cmd.tokens[idx])) idx += 1;
    const word = cmd.tokens[idx];
    if (!word) continue;
    if (FORBIDDEN_SHELL_KEYWORDS.has(word) || FORBIDDEN_META_COMMANDS.has(word)) return null;
    if (word === 'set') {
      for (const arg of cmd.tokens.slice(idx + 1)) {
        if (arg.startsWith('+')) return null;
      }
    }
  }

  return commands;
}

function applyCd(currentDir, cdArgs) {
  // Bare `cd` moves to $HOME; flags, `-`, `~`, `$...`, or multi-arg `cd` make cwd unknown.
  if (cdArgs.length !== 1) return null;
  const target = cdArgs[0];
  if (
    !target ||
    target === '-' ||
    target.startsWith('-') ||
    target.startsWith('~') ||
    target.includes('$')
  ) {
    return null;
  }
  if (target.startsWith('/')) {
    return path.posix.normalize(target);
  }
  if (currentDir === null) return null;
  return normalizeRelDir(currentDir ? `${currentDir}/${target}` : target);
}

/**
 * Determine whether an unconditional flat linear shell script executes a real
 * test command for `ws`, given the step's effective `working-directory`.
 *
 * Fail-closed rules:
 * - Rejects the entire script on unclosed/multi-line quotes, compound control
 *   flow (`if`/`for`/`while`/`until`/`case`/`{}`/`()`), command substitution,
 *   pipes (`|`), failure suppression (`||`), backgrounding (`&`), heredocs
 *   (`<<`), trailing `&&`, `set +...` option disablement, `shopt`, or
 *   meta-builtins (`builtin`, `command`, `eval`, `source`, `.`, `trap`).
 * - Stops scanning when an earlier command executes `exit`, `return`, `exec`,
 *   or standalone `false`; skips the remainder of an `&&` chain after `false &&`.
 * - Tracks `cd` (including after `VAR=val` prefixes) across lines, `;`, and
 *   `&&` chains; marks cwd unknown on bare `cd`, `cd -`, `pushd`, or `popd`.
 * - Requires `pnpm` to be the actual command word targeting `ws` (never falling
 *   back to `effectiveDir` when an explicit `--filter`/`--dir`/`-C` is passed)
 *   and invoking an existing `test`/`test:*` script or `pnpm exec vitest run` /
 *   `pnpm exec playwright test` / `pnpm exec jest` (never `--help`/`-h`/
 *   `--version`/`-v`/`--list`/`--listTests`/`playwright install`).
 */
export function runScriptTestsWorkspace(script, ws, stepWorkingDir = '') {
  const commands = parseLinearShellScript(script);
  if (!commands) return false;

  let currentDir =
    typeof stepWorkingDir === 'string' && stepWorkingDir.trim()
      ? stepWorkingDir.trim().startsWith('/')
        ? path.posix.normalize(stepWorkingDir.trim())
        : normalizeRelDir(stepWorkingDir.trim())
      : '';
  let chainDead = false;

  for (const cmd of commands) {
    if (chainDead) {
      if (cmd.sepAfter !== '&&') chainDead = false;
      continue;
    }

    let idx = 0;
    while (idx < cmd.tokens.length && ENV_ASSIGNMENT_RE.test(cmd.tokens[idx])) idx += 1;
    const word = cmd.tokens[idx];

    if (!word) {
      if (cmd.sepAfter !== '&&') chainDead = false;
      continue;
    }

    if (word === 'exit' || word === 'return' || word === 'exec') {
      return false;
    }

    if (word === 'false') {
      if (cmd.sepAfter === '&&') {
        chainDead = true;
        continue;
      }
      // Under default `bash -eo pipefail`, standalone `false` terminates the step.
      return false;
    }

    if (word === 'cd') {
      currentDir = applyCd(currentDir, cmd.tokens.slice(idx + 1));
      if (cmd.sepAfter !== '&&') chainDead = false;
      continue;
    }

    if (word === 'pushd' || word === 'popd') {
      currentDir = null;
      if (cmd.sepAfter !== '&&') chainDead = false;
      continue;
    }

    if (word === 'pnpm') {
      if (pnpmCommandTestsWorkspace(cmd.tokens.slice(idx + 1), ws, currentDir)) {
        return true;
      }
    }

    if (cmd.sepAfter !== '&&') chainDead = false;
  }

  return false;
}

/**
 * Inspect the arguments after `pnpm` to verify they target `ws` and invoke a
 * real test command (never `playwright install`, `--help`, `-h`, `--version`,
 * `-v`, `--list`, `--listTests`, negated filters, unknown pre-subcommand flags,
 * or a nonexistent script).
 */
function pnpmCommandTestsWorkspace(args, ws, effectiveDir) {
  if (args.length === 0) return false;

  // Reject informational flags anywhere in the invocation (before or after subcommand).
  if (args.some((a) => a === '--help' || a === '-h' || a === '--version' || a === '-v')) {
    return false;
  }

  let hasFilter = false;
  let filterMatches = false;
  let hasNegatedFilter = false;
  let hasDir = false;
  let dirTarget = null;
  let i = 0;

  while (i < args.length) {
    const arg = args[i];
    if (arg === '--filter' || arg === '-F') {
      if (i + 1 >= args.length) return false;
      const val = args[i + 1];
      hasFilter = true;
      if (val.trim().startsWith('!')) {
        hasNegatedFilter = true;
      } else if (matchesWorkspaceTarget(val, ws)) {
        filterMatches = true;
      }
      i += 2;
      continue;
    }
    if (arg.startsWith('--filter=')) {
      const val = arg.slice('--filter='.length);
      if (!val) return false;
      hasFilter = true;
      if (val.trim().startsWith('!')) {
        hasNegatedFilter = true;
      } else if (matchesWorkspaceTarget(val, ws)) {
        filterMatches = true;
      }
      i += 1;
      continue;
    }
    if (arg === '--dir' || arg === '-C') {
      if (i + 1 >= args.length) return false;
      hasDir = true;
      dirTarget = resolveDirRelativeTo(effectiveDir, args[i + 1]);
      i += 2;
      continue;
    }
    if (arg.startsWith('--dir=')) {
      const val = arg.slice('--dir='.length);
      if (!val) return false;
      hasDir = true;
      dirTarget = resolveDirRelativeTo(effectiveDir, val);
      i += 1;
      continue;
    }
    if (arg === '--silent' || arg === '-s') {
      i += 1;
      continue;
    }
    // Fail closed on unknown pre-subcommand flags (e.g. `-r`, `--recursive`, `--dry-run`).
    if (arg.startsWith('-')) {
      return false;
    }
    break;
  }

  if (hasNegatedFilter) return false;

  const hasExplicitTarget = hasFilter || hasDir;
  let targetMatches = false;
  if (hasExplicitTarget) {
    if (hasFilter) {
      const baseDir = hasDir ? dirTarget : effectiveDir;
      const inRepo =
        typeof baseDir === 'string' && !baseDir.startsWith('/') && !baseDir.startsWith('..');
      targetMatches = filterMatches && inRepo;
    } else {
      targetMatches = dirTarget === ws.dir;
    }
  } else {
    targetMatches = effectiveDir === ws.dir;
  }

  if (!targetMatches) return false;

  const rest = args.slice(i);
  if (rest.length === 0) return false;

  if (rest.some((a) => FORBIDDEN_RUNNER_FLAGS.has(a))) {
    return false;
  }

  // Form 1: `pnpm ... exec <runner> <subcommand>`
  if (rest[0] === 'exec') {
    const runner = rest[1];
    const sub = rest[2];
    if (runner === 'vitest') return sub === 'run';
    if (runner === 'playwright') return sub === 'test';
    if (runner === 'jest') return sub !== 'install';
    return false;
  }

  // Form 2: `pnpm ... [run] <scriptName>` — scriptName MUST exist in ws.scripts and be a test* script.
  const scriptName = rest[0] === 'run' ? rest[1] : rest[0];
  if (!scriptName || !(scriptName === 'test' || scriptName.startsWith('test:'))) {
    return false;
  }
  return Object.prototype.hasOwnProperty.call(ws.scripts, scriptName);
}

function resolveDirRelativeTo(baseDir, rawTarget) {
  const target = rawTarget.trim();
  if (!target || target.startsWith('~') || target.includes('$')) return null;
  if (target.startsWith('/')) return path.posix.normalize(target);
  if (baseDir === null) return null;
  return normalizeRelDir(baseDir ? `${baseDir}/${target}` : target);
}

function matchesWorkspaceTarget(filterValue, ws) {
  const clean = filterValue.trim();
  if (!clean) return false;
  if (ws.name && clean === ws.name) return true;
  return normalizeRelDir(clean) === ws.dir;
}

/**
 * Audit a workflow YAML string against discovered workspaces.
 * Returns an array of problem strings (empty === compliant).
 */
export function auditWorkspacesAgainstWorkflow(workspaces, yamlText) {
  const doc = parseYaml(yamlText);
  const jobs = doc?.jobs;
  assert.ok(jobs && typeof jobs === 'object', 'workflow must define jobs:');

  const workflowDefaults = resolveDefaultsRun(doc.defaults);
  const gatingIds = extractGatingJobIds(jobs);
  const problems = [];
  const gatingSteps = [];

  for (const jobId of gatingIds) {
    const job = jobs[jobId];
    if (!job || typeof job !== 'object') {
      problems.push(`ci-verdict.needs references unknown job "${jobId}"`);
      continue;
    }
    if (!workflowDefaults.valid) continue;
    if (hasOwn(job, 'if')) continue;
    if (!isStrictlyDisabledContinueOnError(job)) continue;

    const jobDefaults = resolveDefaultsRun(job.defaults);
    if (!jobDefaults.valid) continue;
    const jobShell = jobDefaults.hasShell ? jobDefaults.shell : workflowDefaults.shell;
    const jobWorkDir = jobDefaults.hasWorkDir ? jobDefaults.workDir : workflowDefaults.workDir;

    const steps = Array.isArray(job.steps) ? job.steps : [];
    for (const step of steps) {
      if (!step || typeof step !== 'object') continue;
      if (typeof step.run !== 'string') continue;
      if (hasOwn(step, 'if')) continue;
      if (!isStrictlyDisabledContinueOnError(step)) continue;

      const effectiveShell = hasOwn(step, 'shell') ? step.shell : jobShell;
      if (!isAllowedShell(effectiveShell)) continue;

      const rawWorkDir = hasOwn(step, 'working-directory') ? step['working-directory'] : jobWorkDir;
      if (rawWorkDir !== undefined && typeof rawWorkDir !== 'string') continue;

      gatingSteps.push({
        jobId,
        run: step.run,
        workingDir: rawWorkDir ?? '',
      });
    }
  }

  for (const ws of workspaces) {
    if (ws.testFiles.length === 0) continue;
    const hasScript = Object.keys(ws.scripts).some((k) => k === 'test' || k.startsWith('test:'));
    if (!hasScript) {
      problems.push(
        `${ws.dir} (${ws.name ?? 'unnamed'}) has ${ws.testFiles.length} test file(s) but no test* script in package.json`,
      );
      continue;
    }
    const covered = gatingSteps.some((s) => runScriptTestsWorkspace(s.run, ws, s.workingDir));
    if (!covered) {
      problems.push(
        `${ws.dir} (${ws.name ?? 'unnamed'}) has ${ws.testFiles.length} tracked test file(s) (${ws.testFiles.slice(0, 3).join(', ')}) that run in NO unconditional gating job of ci-cd.yml (gating jobs: ${gatingIds.join(', ')})`,
      );
    }
  }

  return problems;
}

function runScriptRunsSelfSpec(script) {
  const commands = parseLinearShellScript(script);
  if (!commands) return false;

  let currentDir = '';
  let chainDead = false;

  for (const cmd of commands) {
    if (chainDead) {
      if (cmd.sepAfter !== '&&') chainDead = false;
      continue;
    }

    let idx = 0;
    const envPrefixes = [];
    while (idx < cmd.tokens.length && ENV_ASSIGNMENT_RE.test(cmd.tokens[idx])) {
      envPrefixes.push(cmd.tokens[idx]);
      idx += 1;
    }
    const word = cmd.tokens[idx];
    if (!word) {
      if (cmd.sepAfter !== '&&') chainDead = false;
      continue;
    }

    if (word === 'exit' || word === 'return' || word === 'exec') return false;
    if (word === 'false') {
      if (cmd.sepAfter === '&&') {
        chainDead = true;
        continue;
      }
      return false;
    }
    if (word === 'cd') {
      currentDir = applyCd(currentDir, cmd.tokens.slice(idx + 1));
      if (cmd.sepAfter !== '&&') chainDead = false;
      continue;
    }
    if (word === 'pushd' || word === 'popd') {
      currentDir = null;
      if (cmd.sepAfter !== '&&') chainDead = false;
      continue;
    }

    if (word === 'node' && currentDir === '') {
      // NODE_TEST_CONTEXT=child makes `node --test` skip every file and exit 0.
      if (envPrefixes.some((p) => p.startsWith('NODE_TEST_CONTEXT='))) return false;
      const args = cmd.tokens.slice(idx + 1);
      if (
        args.some((a) => a === '--help' || a === '-h' || a === '--version' || a === '-v')
      ) {
        return false;
      }
      const hasTestFlag = args.includes('--test');
      const namesSelf = args.some((a) => normalizeRelDir(a) === SELF_SPEC_REL);
      if (hasTestFlag && namesSelf) return true;
    }

    if (cmd.sepAfter !== '&&') chainDead = false;
  }

  return false;
}

function runScriptRunsPnpmInstall(script) {
  const commands = parseLinearShellScript(script);
  if (!commands) return false;
  for (const cmd of commands) {
    let idx = 0;
    while (idx < cmd.tokens.length && ENV_ASSIGNMENT_RE.test(cmd.tokens[idx])) idx += 1;
    if (cmd.tokens[idx] === 'pnpm' && cmd.tokens[idx + 1] === 'install') return true;
  }
  return false;
}

/**
 * Verify that this census spec itself runs unconditionally in the gating
 * `lint-and-typecheck` job before `pnpm install`, with default shell, repo-root
 * working-directory, and no `env:` / `NODE_TEST_CONTEXT` override.
 */
export function assertSelfPinned(yamlText) {
  const doc = parseYaml(yamlText);
  const jobs = doc?.jobs;
  assert.ok(jobs && typeof jobs === 'object', 'workflow must define jobs:');

  if (doc.env && typeof doc.env === 'object' && hasOwn(doc.env, 'NODE_TEST_CONTEXT')) {
    throw new Error('workflow env must not set NODE_TEST_CONTEXT');
  }

  const gatingIds = extractGatingJobIds(jobs);
  assert.ok(
    gatingIds.includes('lint-and-typecheck'),
    'lint-and-typecheck must be a gating job in ci-verdict.needs',
  );

  const workflowDefaults = resolveDefaultsRun(doc.defaults);
  assert.ok(workflowDefaults.valid, 'workflow defaults.run must be valid');

  const job = jobs['lint-and-typecheck'];
  assert.ok(job && typeof job === 'object' && Array.isArray(job.steps), 'lint-and-typecheck job must exist with steps');
  assert.equal(hasOwn(job, 'if'), false, 'lint-and-typecheck must not have an if: condition');
  assert.equal(
    isStrictlyDisabledContinueOnError(job),
    true,
    'lint-and-typecheck must not set continue-on-error',
  );
  assert.equal(hasOwn(job, 'env'), false, 'lint-and-typecheck job must not set job-level env:');

  const jobDefaults = resolveDefaultsRun(job.defaults);
  assert.ok(jobDefaults.valid, 'lint-and-typecheck defaults.run must be valid');
  const jobShell = jobDefaults.hasShell ? jobDefaults.shell : workflowDefaults.shell;
  const jobWorkDir = jobDefaults.hasWorkDir ? jobDefaults.workDir : workflowDefaults.workDir;

  const selfIdx = job.steps.findIndex((s) => {
    if (!s || typeof s !== 'object' || typeof s.run !== 'string') return false;
    if (hasOwn(s, 'if')) return false;
    if (!isStrictlyDisabledContinueOnError(s)) return false;
    if (hasOwn(s, 'env')) return false;
    const effectiveShell = hasOwn(s, 'shell') ? s.shell : jobShell;
    if (!isAllowedShell(effectiveShell)) return false;
    const rawWorkDir = hasOwn(s, 'working-directory') ? s['working-directory'] : jobWorkDir;
    if (rawWorkDir !== undefined && (typeof rawWorkDir !== 'string' || normalizeRelDir(rawWorkDir) !== '')) {
      return false;
    }
    return runScriptRunsSelfSpec(s.run);
  });

  const installIdx = job.steps.findIndex(
    (s) => s && typeof s === 'object' && typeof s.run === 'string' && runScriptRunsPnpmInstall(s.run),
  );

  assert.ok(selfIdx >= 0, `lint-and-typecheck must unconditionally run node --test ${SELF_SPEC_REL}`);
  assert.ok(installIdx > selfIdx, `${SELF_SPEC_REL} must run before pnpm install`);
}

describe('P285 FG-DB-PKG-TESTS: every workspace with test files runs in a gating CI job', () => {
  it('P285-01: every workspace declared in pnpm-workspace.yaml with tracked specs runs in an unconditional gating job of ci-cd.yml', () => {
    const workspaces = discoverWorkspaces(ROOT);
    const dbWs = workspaces.find((w) => w.dir === 'packages/db');
    assert.ok(dbWs, 'packages/db workspace must be discovered from pnpm-workspace.yaml');
    assert.ok(dbWs.testFiles.length >= 2, 'packages/db must contain its token-encryption specs (non-vacuous check)');

    const yamlText = fs.readFileSync(CI_WORKFLOW, 'utf8');
    const problems = auditWorkspacesAgainstWorkflow(workspaces, yamlText);
    assert.deepEqual(problems, [], `Ungated workspace test suites found:\n  - ${problems.join('\n  - ')}`);
  });

  it('P285-02 (self-pin): this census spec itself runs in ci-cd.yml lint-and-typecheck before pnpm install', () => {
    const yamlText = fs.readFileSync(CI_WORKFLOW, 'utf8');
    assertSelfPinned(yamlText);

    // Negative controls for assertSelfPinned:
    const makeSelfPinYaml = ({
      verdictNeeds = '[lint-and-typecheck]',
      jobExtra = '',
      stepExtra = '',
      runLine = `node --test ${SELF_SPEC_REL}`,
      selfAfterInstall = false,
      workflowExtra = '',
    } = {}) => {
      const selfStep = `      - name: Self pin\n${stepExtra}        run: ${runLine}`;
      const installStep = `      - name: Install\n        run: pnpm install --frozen-lockfile`;
      const orderedSteps = selfAfterInstall ? `${installStep}\n${selfStep}` : `${selfStep}\n${installStep}`;
      return `${workflowExtra}jobs:\n  lint-and-typecheck:\n${jobExtra}    steps:\n${orderedSteps}\n  ci-verdict:\n    needs: ${verdictNeeds}\n    steps:\n      - run: exit 0\n`;
    };

    // Baseline synthetic fixture passes:
    assertSelfPinned(makeSelfPinYaml());

    const badSelfPins = [
      { label: 'not in ci-verdict.needs', yaml: makeSelfPinYaml({ verdictNeeds: '[other-job]' }) },
      { label: 'job-level if:', yaml: makeSelfPinYaml({ jobExtra: '    if: true\n' }) },
      { label: 'job-level continue-on-error', yaml: makeSelfPinYaml({ jobExtra: '    continue-on-error: true\n' }) },
      { label: 'step-level env:', yaml: makeSelfPinYaml({ stepExtra: '        env:\n          NODE_TEST_CONTEXT: child\n' }) },
      { label: 'workflow NODE_TEST_CONTEXT', yaml: makeSelfPinYaml({ workflowExtra: 'env:\n  NODE_TEST_CONTEXT: child\n' }) },
      { label: 'step working-directory', yaml: makeSelfPinYaml({ stepExtra: '        working-directory: apps/web\n' }) },
      { label: 'custom shell', yaml: makeSelfPinYaml({ stepExtra: '        shell: bash {0}\n' }) },
      { label: 'echo instead of node --test', yaml: makeSelfPinYaml({ runLine: `echo ${SELF_SPEC_REL}` }) },
      { label: 'or-true bypass', yaml: makeSelfPinYaml({ runLine: `node --test ${SELF_SPEC_REL} || true` }) },
      { label: 'inline NODE_TEST_CONTEXT prefix', yaml: makeSelfPinYaml({ runLine: `NODE_TEST_CONTEXT=child node --test ${SELF_SPEC_REL}` }) },
      { label: 'runs after pnpm install', yaml: makeSelfPinYaml({ selfAfterInstall: true }) },
    ];

    for (const tc of badSelfPins) {
      assert.throws(() => assertSelfPinned(tc.yaml), `Expected assertSelfPinned to reject: ${tc.label}`);
    }
  });

  it('P285-03 (negative & positive controls): rejects bypasses and handles YAML/workspace edge cases accurately', () => {
    const dbWs = {
      dir: 'packages/db',
      name: '@keyflow/db',
      scripts: { 'test:unit': 'vitest run' },
      testFiles: ['packages/db/src/middleware/token-encryption.spec.ts'],
    };
    const webWs = {
      dir: 'apps/web',
      name: 'web',
      scripts: { 'test:unit': 'vitest run' },
      testFiles: ['apps/web/src/app/page.test.tsx'],
    };

    const wrap = (body, prefix = '') => `${prefix}
jobs: # top comment
${body}
`;

    // 1. Missing workspace test step -> FAIL
    assert.equal(
      auditWorkspacesAgainstWorkflow(
        [dbWs],
        wrap(`
  test-web-api:
    steps:
      - name: Run web tests
        run: pnpm --filter web test:unit
  ci-verdict:
    needs: [test-web-api]
    steps:
      - run: exit 0`),
      ).length,
      1,
    );

    // 2. Non-gating job -> FAIL
    assert.equal(
      auditWorkspacesAgainstWorkflow(
        [dbWs],
        wrap(`
  optional-db:
    steps:
      - run: pnpm --filter @keyflow/db test:unit
  test-web-api:
    steps:
      - run: pnpm --filter web test:unit
  ci-verdict:
    needs:
      - 'test-web-api'
    steps:
      - run: exit 0`),
      ).length,
      1,
    );

    // 3. Step-level & job-level `if:` (including null/empty `if:`) -> FAIL
    for (const condYaml of [
      wrap(`
  test-web-api:
    steps:
      - name: Conditional db tests
        if: false
        run: pnpm --filter @keyflow/db test:unit
  ci-verdict:
    needs: test-web-api
    steps:
      - run: exit 0`),
      wrap(`
  test-web-api:
    if: \${{ github.ref == 'refs/heads/never' }}
    steps:
      - run: pnpm --filter @keyflow/db test:unit
  ci-verdict:
    needs: [test-web-api]
    steps:
      - run: exit 0`),
      wrap(`
  test-web-api:
    steps:
      - if:
        run: pnpm --filter @keyflow/db test:unit
  ci-verdict:
    needs: [test-web-api]
    steps:
      - run: exit 0`),
    ]) {
      assert.equal(auditWorkspacesAgainstWorkflow([dbWs], condYaml).length, 1);
    }

    // 4. First-key, expression, quoted ('true'/'false'), empty, and job-level `continue-on-error` -> FAIL
    for (const coeYaml of [
      wrap(`
  test-web-api:
    steps:
      - continue-on-error: true
        run: pnpm --filter @keyflow/db test:unit
  ci-verdict:
    needs: [test-web-api]
    steps:
      - run: exit 0`),
      wrap(`
  test-web-api:
    steps:
      - name: Quoted coe
        continue-on-error: 'true'
        run: pnpm --filter @keyflow/db test:unit
  ci-verdict:
    needs: [test-web-api]
    steps:
      - run: exit 0`),
      wrap(`
  test-web-api:
    steps:
      - name: Expression coe
        continue-on-error: \${{ true }}
        run: pnpm --filter @keyflow/db test:unit
  ci-verdict:
    needs: [test-web-api]
    steps:
      - run: exit 0`),
      wrap(`
  test-web-api:
    continue-on-error: true
    steps:
      - run: pnpm --filter @keyflow/db test:unit
  ci-verdict:
    needs: [test-web-api]
    steps:
      - run: exit 0`),
    ]) {
      assert.equal(auditWorkspacesAgainstWorkflow([dbWs], coeYaml).length, 1);
    }

    // 5. Shell, filter, and workflow-default bypasses -> FAIL
    const badSteps = [
      `run: pnpm --filter @keyflow/db test:unit || true`,
      `run: true || pnpm --filter @keyflow/db test:unit`,
      `run: false && pnpm --filter @keyflow/db test:unit`,
      `run: echo "pnpm --filter @keyflow/db test:unit"`,
      `run: echo ok # pnpm --filter @keyflow/db test:unit`,
      `run: |\n          # pnpm --filter @keyflow/db test:unit\n          echo ok`,
      `run: pnpm --filter @keyflow/db test:nonexistent`,
      `run: |\n          set +e\n          pnpm --filter @keyflow/db test:unit\n          exit 0`,
      `run: |\n          set +eu\n          pnpm --filter @keyflow/db test:unit`,
      `run: |\n          set -x +e\n          pnpm --filter @keyflow/db test:unit`,
      `run: |\n          shopt -u errexit\n          pnpm --filter @keyflow/db test:unit`,
      `run: |\n          builtin set +e\n          pnpm --filter @keyflow/db test:unit`,
      `run: |\n          exit 0\n          pnpm --filter @keyflow/db test:unit`,
      `run: |\n          exec true\n          pnpm --filter @keyflow/db test:unit`,
      `run: |\n          cat <<'EOF'\n          pnpm --filter @keyflow/db test:unit\n          EOF`,
      `run: |\n          if false; then\n            pnpm --filter @keyflow/db test:unit\n          fi`,
      `run: "{ pnpm --filter @keyflow/db test:unit; }"`,
      `run: |\n          echo "unclosed\n          pnpm --filter @keyflow/db test:unit"`,
      `run: pnpm --filter @keyflow/db test:unit &&`,
      `run: |\n          cd packages/db && pnpm run build\n          cd apps/web && pnpm test:unit`,
      `run: |\n          cd packages/db\n          cd\n          pnpm test:unit`,
      `run: |\n          cd packages/db\n          VAR=1 cd /tmp\n          pnpm test:unit`,
      `run: |\n          cd packages/db\n          pushd /tmp\n          pnpm test:unit`,
      `run: cd packages/db && pnpm --filter web test:unit`,
      `run: pnpm --filter @keyflow/db --filter '!@keyflow/db' test:unit`,
      `run: pnpm -v --filter @keyflow/db test:unit`,
      `run: pnpm --version --filter @keyflow/db test:unit`,
      `run: pnpm --filter @keyflow/db exec vitest run --list`,
      `run: pnpm --filter @keyflow/db exec jest --listTests`,
      `run: pnpm -r --filter @keyflow/db test:unit`,
      `shell: bash {0}\n        run: pnpm --filter @keyflow/db test:unit`,
      `working-directory: /tmp\n        run: cd packages/db && pnpm test:unit`,
      `working-directory: /tmp\n        run: pnpm --dir packages/db test:unit`,
      `working-directory: /tmp\n        run: pnpm --filter @keyflow/db test:unit`,
    ];
    for (const stepYaml of badSteps) {
      const yaml = wrap(`
  test-web-api:
    steps:
      - name: Bypass attempt
        ${stepYaml}
  ci-verdict:
    needs: [test-web-api]
    steps:
      - run: exit 0`);
      assert.equal(
        auditWorkspacesAgainstWorkflow([dbWs], yaml).length,
        1,
        `Expected bypass to fail closed:\n${stepYaml}`,
      );
    }

    // 5b. Workflow-level defaults.run.shell: bash {0} fails closed; workflow-level working-directory works
    assert.equal(
      auditWorkspacesAgainstWorkflow(
        [dbWs],
        wrap(
          `
  test-web-api:
    steps:
      - run: pnpm --filter @keyflow/db test:unit
  ci-verdict:
    needs: [test-web-api]
    steps:
      - run: exit 0`,
          `defaults:\n  run:\n    shell: bash {0}\n`,
        ),
      ).length,
      1,
    );
    assert.deepEqual(
      auditWorkspacesAgainstWorkflow(
        [dbWs],
        wrap(
          `
  test-web-api:
    steps:
      - run: pnpm test:unit
  ci-verdict:
    needs: [test-web-api]
    steps:
      - run: exit 0`,
          `defaults:\n  run:\n    working-directory: packages/db\n`,
        ),
      ),
      [],
    );

    // 6. `playwright install` and `playwright test --list` must NOT be credited as running web tests -> FAIL
    for (const pwCmd of [
      'cd apps/web && pnpm exec playwright install --with-deps chromium',
      'cd apps/web && pnpm exec playwright test --list',
    ]) {
      assert.equal(
        auditWorkspacesAgainstWorkflow(
          [webWs],
          wrap(`
  e2e-mocked:
    steps:
      - name: Playwright non-run
        run: ${pwCmd}
  ci-verdict:
    needs: [e2e-mocked]
    steps:
      - run: exit 0`),
        ).length,
        1,
      );
    }

    // 7. Workspace with test files but no test* script in package.json -> FAIL
    assert.equal(
      auditWorkspacesAgainstWorkflow(
        [{ dir: 'packages/no-script', name: '@keyflow/no-script', scripts: { build: 'tsc' }, testFiles: ['packages/no-script/a.spec.ts'] }],
        wrap(`
  test-web-api:
    steps:
      - run: pnpm --filter @keyflow/no-script test:unit
  ci-verdict:
    needs: [test-web-api]
    steps:
      - run: exit 0`),
      ).length,
      1,
    );

    // 8. Unknown job ID or blank entry in ci-verdict.needs -> FAIL
    assert.ok(
      auditWorkspacesAgainstWorkflow(
        [dbWs],
        wrap(`
  test-web-api:
    steps:
      - run: pnpm --filter @keyflow/db test:unit
  ci-verdict:
    needs: [test-web-api, nonexistent-job]
    steps:
      - run: exit 0`),
      ).some((p) => p.includes('nonexistent-job')),
    );
    assert.throws(
      () =>
        auditWorkspacesAgainstWorkflow(
          [dbWs],
          wrap(`
  test-web-api:
    steps:
      - run: pnpm --filter @keyflow/db test:unit
  ci-verdict:
    needs: ['   ']
    steps:
      - run: exit 0`),
        ),
      /invalid job id|non-empty needs/,
    );

    // 9. Positive controls: working-directory, relative --dir, multiline needs,
    //    block scalars (|- / |+ / >- / >+) with # comments, playwright test -> PASS
    assert.deepEqual(
      auditWorkspacesAgainstWorkflow(
        [dbWs, webWs],
        wrap(`
  test-web-api:
    steps:
      - name: Run db via relative --dir and |+
        run: |+
          # real comment inside block scalar
          cd packages && pnpm --dir db test:unit
      - name: Run web via playwright test and >+
        run: >+
          cd apps/web && pnpm exec playwright test
          e2e/smoke.spec.ts
  ci-verdict:
    needs: # multiline needs with quotes
      - 'test-web-api'
    steps:
      - run: exit 0`),
      ),
      [],
    );

    // 10. Workspace glob patterns: libs/*, libs/**, **/pkg, a/**/b, ! negation, and missing pkg.name
    const libsStar = workspacePatternToRegex('libs/*');
    assert.equal(libsStar.test('libs/core'), true);
    assert.equal(libsStar.test('libs/core/nested'), false);
    assert.equal(libsStar.test('apps/server'), false);

    const libsDeep = workspacePatternToRegex('libs/**');
    assert.equal(libsDeep.test('libs'), true);
    assert.equal(libsDeep.test('libs/a'), true);
    assert.equal(libsDeep.test('libs/a/b'), true);
    assert.equal(libsDeep.test('libs2/a'), false);

    const anyPkg = workspacePatternToRegex('**/pkg');
    assert.equal(anyPkg.test('pkg'), true);
    assert.equal(anyPkg.test('a/pkg'), true);
    assert.equal(anyPkg.test('a/b/pkg'), true);
    assert.equal(anyPkg.test('a/notpkg'), false);

    const midDeep = workspacePatternToRegex('a/**/b');
    assert.equal(midDeep.test('a/b'), true);
    assert.equal(midDeep.test('a/x/b'), true);
    assert.equal(midDeep.test('a/x/y/b'), true);
    assert.equal(midDeep.test('a/x/b2'), false);

    assert.throws(() => workspacePatternToRegex('libs/{a,b}'), /Unsupported pnpm-workspace\.yaml pattern/);
    assert.throws(() => workspacePatternToRegex('libs/**foo'), /Unsupported pnpm-workspace\.yaml pattern/);

    // End-to-end discoverWorkspaces test in a real temp git repo for sequential
    // `!` negation / re-inclusion, `**` globs, and unnamed packages.
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'p285-ws-'));
    try {
      const writeFile = (rel, content) => {
        const abs = path.join(tmpDir, rel);
        fs.mkdirSync(path.dirname(abs), { recursive: true });
        fs.writeFileSync(abs, content, 'utf8');
      };
      writeFile(
        'pnpm-workspace.yaml',
        "packages:\n  - 'libs/**'\n  - '!libs/excluded'\n  - '**/pkg'\n  - '!libs/reinclude'\n  - 'libs/reinclude'\n",
      );
      writeFile('libs/a/b/package.json', JSON.stringify({ name: '@t/ab', scripts: { test: 'vitest run' } }));
      writeFile('libs/a/b/x.spec.ts', 'export {};\n');
      writeFile('libs/excluded/package.json', JSON.stringify({ name: '@t/ex', scripts: { test: 'vitest run' } }));
      writeFile('libs/excluded/x.spec.ts', 'export {};\n');
      writeFile('libs/reinclude/package.json', JSON.stringify({ scripts: { 'test:unit': 'vitest run' } })); // missing name
      writeFile('libs/reinclude/x.spec.ts', 'export {};\n');
      writeFile('deep/nested/pkg/package.json', JSON.stringify({ name: '@t/pkg', scripts: { test: 'vitest run' } }));
      writeFile('deep/nested/pkg/y.test.ts', 'export {};\n');

      assert.equal(spawnSync('git', ['init', '-q'], { cwd: tmpDir }).status, 0);
      assert.equal(spawnSync('git', ['add', '.'], { cwd: tmpDir }).status, 0);

      const discovered = discoverWorkspaces(tmpDir);
      assert.deepEqual(
        discovered.map((w) => ({ dir: w.dir, name: w.name })),
        [
          { dir: 'deep/nested/pkg', name: '@t/pkg' },
          { dir: 'libs/a/b', name: '@t/ab' },
          { dir: 'libs/reinclude', name: null },
        ],
      );
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
