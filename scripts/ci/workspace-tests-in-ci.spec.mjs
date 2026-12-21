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
import { isVerifiedCiScopeStepIf } from './decide-ci-scope.mjs';

const ROOT = path.resolve(fileURLToPath(new URL('../..', import.meta.url)));
const CI_WORKFLOW = path.join(ROOT, '.github', 'workflows', 'ci-cd.yml');
const SELF_SPEC_REL = 'scripts/ci/workspace-tests-in-ci.spec.mjs';
const TEST_FILE_RE = /\.(spec|test)\.[cm]?[jt]sx?$/;
const EXCLUDED_SEGMENTS_RE = /(?:^|\/)(?:dist|node_modules|\.next|coverage)\//;
const ENV_ASSIGNMENT_RE = /^[A-Za-z_][A-Za-z0-9_]*=/;
const SAFE_MATRIX_EXPR_RE = /^\$\{\{\s*matrix\.([A-Za-z_][A-Za-z0-9_]*)\s*\}\}$/;
const SAFE_MATRIX_SCALAR_RE = /^[A-Za-z0-9._-]+$/;
const SAFE_SELF_ARG_RE = /^[A-Za-z0-9._/*-]+$/;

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
  '[[',
  ']]',
]);

const FORBIDDEN_META_COMMANDS = new Set([
  'builtin',
  'command',
  'eval',
  'source',
  '.',
  'trap',
  'shopt',
  'export',
  'declare',
  'typeset',
  'hash',
  'enable',
  'alias',
  'unalias',
  'readonly',
  'printf',
  'read',
  'mapfile',
  'readarray',
  'unset',
  'getopts',
  'let',
  'fc',
  'local',
  'logout',
  'wait',
]);

const FORBIDDEN_ENV_KEYS = new Set([
  'NODE_OPTIONS',
  'NODE_TEST_CONTEXT',
  'NODE_PATH',
  'NODE_EXTRA_CA_CERTS',
  'PATH',
  'HOME',
  'PNPM_HOME',
  'BASH_ENV',
  'ENV',
  'CDPATH',
  'IFS',
  'SHELLOPTS',
  'BASHOPTS',
  'PS4',
  'ZDOTDIR',
  'TMPDIR',
  'TEMP',
  'TMP',
]);

const VALID_ENV_KEY_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;

function isForbiddenEnvKey(key) {
  if (typeof key !== 'string' || !VALID_ENV_KEY_RE.test(key)) return true;
  if (FORBIDDEN_ENV_KEYS.has(key.toUpperCase())) return true;
  if (/^(?:npm|pnpm)_config_/i.test(key)) return true;
  if (/^BASH_FUNC_/i.test(key)) return true;
  if (/^(?:LD|DYLD)_/i.test(key)) return true;
  if (/^INPUT_/i.test(key)) return true;
  if (/^GIT_/i.test(key)) return true;
  if (/^RUNNER_/i.test(key)) return true;
  if (/^XDG_/i.test(key)) return true;
  if (/^ACTIONS_/i.test(key)) return true;
  if (/^GITHUB_/i.test(key)) return true;
  if (/^COREPACK_/i.test(key)) return true;
  return false;
}

// Strict allowlist for workflow-level `env:` in assertSelfPinned so no unknown env var
// can smuggle config/tool-cache/action-input behavior before the self-pin step runs.
const ALLOWED_SELF_PIN_WORKFLOW_ENV_KEYS = new Set(['NODE_VERSION', 'PNPM_VERSION']);
const SAFE_SEMVER_ENV_VAL_RE = /^\d+\.\d+\.\d+$/;

function isAllowedSelfPinWorkflowEnv(doc) {
  if (!hasOwn(doc, 'env')) return true;
  if (!isSafeEnvObject(doc)) return false;
  for (const [key, val] of Object.entries(doc.env)) {
    if (!ALLOWED_SELF_PIN_WORKFLOW_ENV_KEYS.has(key)) return false;
    if (typeof val !== 'string' || !SAFE_SEMVER_ENV_VAL_RE.test(val)) return false;
  }
  return true;
}

const INFORMATIONAL_FLAGS = new Set(['--help', '-h', '--version', '-v', '-V']);

// Canonical long runner flags (lowercased with all hyphens removed after `--`) so
// mixed kebab/camelCase forms accepted by Vitest (`cac`) and Jest (`yargs`), e.g.
// `--test-namePattern` or `--passWith-no-tests`, can never slip past exact lookup.
const FORBIDDEN_LONG_RUNNER_FLAGS = new Set([
  'list',
  'listtests',
  'dryrun',
  'showconfig',
  'passwithnotests',
  'testfailureexitcode',
  'clearcache',
  'init',
  'changed',
  'changedsince',
  'changedfileswithancestor',
  'onlychanged',
  'lastcommit',
  'filter',
  'testnamepattern',
  'grep',
  'grepinvert',
  'allowonly',
  'exclude',
  'findrelatedtests',
  'related',
  'dangerouslyignoreunhandlederrors',
  'config',
  'root',
  'rootdir',
  'roots',
  'dir',
  'project',
  'projects',
  'selectprojects',
  'ignoreprojects',
  'onlyfailures',
  'lastfailed',
  'testpathpattern',
  'testpathpatterns',
  'testpathignorepatterns',
  'testmatch',
  'testregex',
  'testlist',
  'testlistinvert',
  'testsequencer',
  'runner',
  'testrunner',
  'runtestsbypath',
  'workspace',
  'mergereports',
  'standalone',
  'typecheck.only',
]);

function isForbiddenRunnerFlag(arg) {
  const flag = arg.split('=')[0];
  if (flag.startsWith('--')) {
    const canonical = flag.slice(2).toLowerCase().replace(/-/g, '');
    return FORBIDDEN_LONG_RUNNER_FLAGS.has(canonical);
  }
  // Reject any single-dash short option token (single, attached, or bundled like `-ut`, `-xgNONE`, `-uh`, `-if`)
  // containing a forbidden short flag letter (`t`, `g`, `c`, `r`, `o`, `f`, `h`, `v`, `V`).
  if (/^-[A-Za-z]*[tgcorfhvV]/.test(flag)) return true;
  return false;
}

function hasOwn(obj, key) {
  return obj !== null && typeof obj === 'object' && Object.prototype.hasOwnProperty.call(obj, key);
}

function toPosix(p) {
  return p.replace(/\\/g, '/');
}

function normalizeRelDir(dir) {
  const normalized = path.posix.normalize(toPosix(String(dir ?? '')));
  if (normalized === '/') return '/';
  const clean = normalized.replace(/\/+$/, '');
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
  if (!pat || pat.startsWith('/') || pat.startsWith('..') || /[?{}[\]]/.test(pat)) {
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
 * declared order. Nested workspace files belong only to their deepest
 * containing workspace.
 */
export function discoverWorkspaces(rootDir, workspaceYamlText = null) {
  const rawYaml =
    workspaceYamlText ?? fs.readFileSync(path.join(rootDir, 'pnpm-workspace.yaml'), 'utf8');
  const parsed = parseYaml(rawYaml, { strict: true });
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

  const sortedDirs = [...pkgDirs].sort();
  const workspaces = [];
  for (const relDir of sortedDirs) {
    const pkgAbs = path.join(rootDir, relDir, 'package.json');
    const pkg = JSON.parse(fs.readFileSync(pkgAbs, 'utf8'));
    const prefix = `${relDir}/`;
    const childPrefixes = sortedDirs
      .filter((other) => other !== relDir && other.startsWith(prefix))
      .map((other) => `${other}/`);
    const testFiles = trackedFiles
      .filter(
        (f) =>
          f.startsWith(prefix) &&
          !childPrefixes.some((cp) => f.startsWith(cp)) &&
          TEST_FILE_RE.test(f) &&
          !EXCLUDED_SEGMENTS_RE.test(f),
      )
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
    if (needs.length > 0 && needs === needs.trim()) return [needs];
  }
  if (Array.isArray(needs) && needs.length > 0) {
    const ids = [];
    for (const item of needs) {
      if (typeof item !== 'string' || item.length === 0 || item !== item.trim()) {
        throw new Error(`ci-verdict.needs contains invalid job id: ${JSON.stringify(item)}`);
      }
      ids.push(item);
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
  return shell === 'bash';
}

function isStrictlyDisabledContinueOnError(obj) {
  if (!hasOwn(obj, 'continue-on-error')) return true;
  return obj['continue-on-error'] === false;
}

function isSafeEnvObject(ownerObj) {
  if (!hasOwn(ownerObj, 'env')) return true;
  const env = ownerObj.env;
  if (env === null || typeof env !== 'object' || Array.isArray(env)) return false;
  for (const key of Object.keys(env)) {
    if (isForbiddenEnvKey(key)) return false;
  }
  return true;
}

function resolveDefaultsRun(defaultsObj) {
  if (defaultsObj === undefined) return { valid: true, hasShell: false, shell: undefined, hasWorkDir: false, workDir: undefined };
  if (defaultsObj === null || typeof defaultsObj !== 'object' || Array.isArray(defaultsObj)) return { valid: false };
  if (!hasOwn(defaultsObj, 'run')) return { valid: true, hasShell: false, shell: undefined, hasWorkDir: false, workDir: undefined };
  const run = defaultsObj.run;
  if (run === null || typeof run !== 'object' || Array.isArray(run)) return { valid: false };
  return {
    valid: true,
    hasShell: hasOwn(run, 'shell'),
    shell: run.shell,
    hasWorkDir: hasOwn(run, 'working-directory'),
    workDir: run['working-directory'],
  };
}

/**
 * Validate `job.strategy.matrix` (when present): must be a non-empty object,
 * reject `exclude:` and `include:`, and ensure every dimension is a non-empty
 * array of safe scalars. Also verifies every referenced `matrix.<key>` is declared.
 */
function hasValidJobMatrix(job, matrixKeys = new Set()) {
  const hasStrategy = hasOwn(job, 'strategy');
  const strategy = job?.strategy;
  if (hasStrategy && (strategy === null || typeof strategy !== 'object' || Array.isArray(strategy))) {
    return false;
  }
  const hasMatrix = strategy && hasOwn(strategy, 'matrix');
  if (!hasMatrix) {
    return matrixKeys.size === 0;
  }
  const matrix = strategy.matrix;
  if (matrix === null || typeof matrix !== 'object' || Array.isArray(matrix)) return false;
  if (hasOwn(matrix, 'exclude') || hasOwn(matrix, 'include')) return false;

  const dimensionKeys = Object.keys(matrix);
  if (dimensionKeys.length === 0) return false;
  for (const key of dimensionKeys) {
    const values = matrix[key];
    if (!Array.isArray(values) || values.length === 0) return false;
    for (const v of values) {
      if ((typeof v !== 'string' && typeof v !== 'number') || !SAFE_MATRIX_SCALAR_RE.test(String(v))) {
        return false;
      }
    }
  }
  for (const key of matrixKeys) {
    if (!dimensionKeys.includes(key)) return false;
  }
  return true;
}

/**
 * Flat, fail-closed, quote-aware linear shell lexer.
 *
 * Returns `{ commands, matrixKeys }` where each command is
 * `{ tokens: string[], sepAfter: 'newline' | ';' | '&&' | 'eof' }`, or `null`
 * if the script contains any unclosed/multi-line quote, unescaped `$`
 * variable/parameter/ANSI-C expansion (outside strictly allowlisted embedded
 * `${{ matrix.<key> }}`), `${{` inside quotes/comments or preceded by `\`,
 * redirection (`<`, `>`), pipe (`|`), short-circuit OR (`||`), backgrounding
 * (`&`), subshell/command substitution (`(`, `)`, `` ` ``), brace grouping
 * (`{`, `}`), case terminator (`;;`), trailing/empty `&&`, standalone variable
 * assignment, or forbidden shell constructs (`if/then/...`, `set +...`,
 * `set -a`, `shopt`, `export`, `declare`, `builtin`, `eval`, etc.).
 */
function parseLinearShellScript(script, { allowMatrixExprs = false } = {}) {
  if (typeof script !== 'string' || !script.trim()) return null;
  // Reject NUL bytes and any CR (`\r`): parseYaml already splits file CRLF endings into `\n`,
  // so any `\r` here came from a YAML escape (`\r`/`\u000d`). On Linux, bash treats `\\\r\n`
  // as an escaped literal CR followed by a command-terminating newline, NOT a continuation.
  if (script.includes('\0') || script.includes('\r')) return null;

  const commands = [];
  const matrixKeys = new Set();
  let tokens = [];
  let cur = '';
  let inToken = false;
  let curIsOnlyMatrixExpr = false;
  let quote = null;
  let expectingAfterAnd = false;

  const flushToken = () => {
    if (inToken) {
      if (curIsOnlyMatrixExpr) return false; // reject standalone `${{ matrix.* }}` tokens
      tokens.push(cur);
      cur = '';
      inToken = false;
      curIsOnlyMatrixExpr = false;
    }
    return true;
  };

  const flushCommand = (sepAfter) => {
    if (!flushToken()) return null;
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
      if (script.startsWith('${{', i)) return null; // reject GHA expr inside single quotes
      if (ch === "'") {
        quote = null;
      } else {
        cur += ch;
        curIsOnlyMatrixExpr = false;
      }
      i += 1;
      continue;
    }

    if (quote === '"') {
      if (ch === '\n' || ch === '\r') return null; // reject multi-line quotes
      // GitHub Actions expands `${{ ... }}` before bash processes quotes or backslash escapes.
      if (script.startsWith('${{', i) || script.startsWith('\\${{', i)) return null;
      // Reject any unescaped `$` (variable/parameter/command expansion) or backtick inside double quotes.
      if (ch === '$' || ch === '`') return null;
      if (ch === '\\') {
        if (i + 1 >= script.length) return null;
        const next = script[i + 1];
        if (next === '\n' || next === '\r') return null; // reject multi-line quoted continuation
        // POSIX 2.2.3: inside double quotes, `\` only escapes `$`, `` ` ``, `"`, and `\`.
        cur += next === '$' || next === '`' || next === '"' || next === '\\' ? next : `\\${next}`;
        curIsOnlyMatrixExpr = false;
        i += 2;
        continue;
      }
      if (ch === '"') {
        quote = null;
      } else {
        cur += ch;
        curIsOnlyMatrixExpr = false;
      }
      i += 1;
      continue;
    }

    // Outside quotes:
    // Reject `\` immediately before `${{` (GHA expands `${{` before bash processes escapes).
    if (script.startsWith('\\${{', i)) return null;

    // Line continuation: backslash followed by LF.
    if (ch === '\\') {
      if (script[i + 1] === '\n') {
        i += 2;
        continue;
      }
      if (i + 1 >= script.length) return null;
      cur += script[i + 1];
      inToken = true;
      curIsOnlyMatrixExpr = false;
      i += 2;
      continue;
    }

    // GitHub Actions expression `${{ ... }}`: fail closed unless strictly an embedded `${{ matrix.<key> }}`.
    if (script.startsWith('${{', i)) {
      if (!allowMatrixExprs) return null;
      const closeIdx = script.indexOf('}}', i + 3);
      if (closeIdx === -1) return null;
      const expr = script.slice(i, closeIdx + 2);
      const match = SAFE_MATRIX_EXPR_RE.exec(expr);
      if (!match) return null;
      matrixKeys.add(match[1]);
      curIsOnlyMatrixExpr = !inToken;
      cur += expr;
      inToken = true;
      i = closeIdx + 2;
      continue;
    }

    // Reject any other unescaped `$` outside quotes ($VAR, ${VAR}, $'...', $"...", $(...)).
    if (ch === '$') {
      return null;
    }

    // Inline `#` comment when at the start of a token; reject `${{` even inside comments
    // because GitHub Actions expands expressions before bash sees comments.
    if (ch === '#' && !inToken) {
      const nl = script.indexOf('\n', i);
      const commentSlice = nl === -1 ? script.slice(i) : script.slice(i, nl);
      if (commentSlice.includes('${{')) return null;
      i = nl === -1 ? script.length : nl;
      continue;
    }

    if (ch === '\n') {
      if (expectingAfterAnd && tokens.length === 0 && !inToken) return null;
      if (flushCommand('newline') === null) return null;
      i += 1;
      continue;
    }

    if (ch === ' ' || ch === '\t') {
      if (!flushToken()) return null;
      i += 1;
      continue;
    }

    if (ch === "'" || ch === '"') {
      quote = ch;
      inToken = true;
      curIsOnlyMatrixExpr = false;
      i += 1;
      continue;
    }

    // Forbidden shell operators outside quotes: fail closed for the whole script
    // (pipes, OR, subshells, command substitution, brace grouping, and redirections).
    if (
      ch === '|' ||
      ch === '(' ||
      ch === ')' ||
      ch === '`' ||
      ch === '{' ||
      ch === '}' ||
      ch === '<' ||
      ch === '>'
    ) {
      return null;
    }

    if (ch === '&') {
      if (script[i + 1] === '&') {
        const flushed = flushCommand('&&');
        if (!flushed) return null; // leading, consecutive, or invalid `&&`
        i += 2;
        continue;
      }
      return null; // single `&` backgrounding or `&>`
    }

    if (ch === ';') {
      if (script[i + 1] === ';') return null; // case terminator
      if (expectingAfterAnd && tokens.length === 0 && !inToken) return null;
      if (flushCommand(';') === null) return null;
      i += 1;
      continue;
    }

    cur += ch;
    inToken = true;
    curIsOnlyMatrixExpr = false;
    i += 1;
  }

  if (quote !== null) return null; // unclosed quote
  if (flushCommand('eof') === null) return null;
  if (expectingAfterAnd) return null; // trailing `&&`
  if (commands.length === 0) return null;

  // Whole-script safety pre-scan: fail closed on any compound keyword,
  // standalone variable assignment, forbidden inline env prefix, shell option
  // weakening (`set` outside strict `-e`/`-u`/`-x`/`-o pipefail|errexit|nounset|xtrace`),
  // meta builtins (`hash`/`enable`/`alias`/`eval`/etc.), or `${{ matrix.* }}`
  // anywhere outside `--flag=<value>` / `-f=<value>` option values.
  const SAFE_SET_OPTIONS = new Set(['pipefail', 'errexit', 'nounset', 'xtrace']);
  for (const cmd of commands) {
    if (FORBIDDEN_SHELL_KEYWORDS.has(cmd.tokens[0])) return null;
    let idx = 0;
    while (idx < cmd.tokens.length && ENV_ASSIGNMENT_RE.test(cmd.tokens[idx])) {
      const envTok = cmd.tokens[idx];
      if (envTok.includes('${{')) return null;
      const envKey = envTok.slice(0, envTok.indexOf('='));
      if (isForbiddenEnvKey(envKey)) return null;
      idx += 1;
    }
    const word = cmd.tokens[idx];
    if (!word) return null; // reject standalone variable assignments (e.g. PATH=/tmp, X=--help)
    if (word.includes('=')) return null; // reject +=, indexed VAR[0]=..., or any non-plain assignment syntax
    if (word.includes('${{')) return null; // reject matrix-smuggled command words (e.g. `ex${{ matrix.b }} 0`)
    if (FORBIDDEN_SHELL_KEYWORDS.has(word) || FORBIDDEN_META_COMMANDS.has(word)) return null;
    const cmdArgs = cmd.tokens.slice(idx + 1);
    if (word === 'set') {
      if (cmdArgs.length === 0) return null;
      for (let aIdx = 0; aIdx < cmdArgs.length; aIdx += 1) {
        const arg = cmdArgs[aIdx];
        if (arg.includes('${{')) return null;
        if (arg === '-o') {
          const opt = cmdArgs[aIdx + 1];
          if (!opt || !SAFE_SET_OPTIONS.has(opt)) return null;
          aIdx += 1;
          continue;
        }
        if (/^-[eux]+$/.test(arg)) continue;
        return null;
      }
    }
    for (const tok of cmdArgs) {
      if (tok.includes('${{')) {
        const eqIdx = tok.indexOf('=');
        if (
          eqIdx <= 1 ||
          !/^--?[A-Za-z0-9][A-Za-z0-9-]*=/.test(tok) ||
          tok.slice(0, eqIdx).includes('${{')
        ) {
          return null;
        }
      }
    }
  }

  return { commands, matrixKeys };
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

function resolveDirRelativeTo(baseDir, rawTarget) {
  if (typeof rawTarget !== 'string' || rawTarget === '') return null;
  if (rawTarget !== rawTarget.trim()) return null;
  const target = rawTarget;
  if (target.startsWith('~') || target.includes('$')) return null;
  if (target.startsWith('/')) return path.posix.normalize(target);
  if (baseDir === null) return null;
  return normalizeRelDir(baseDir ? `${baseDir}/${target}` : target);
}

/**
 * Determine whether an unconditional flat linear shell script executes a real
 * test command for `ws`, given the step's effective `working-directory`.
 *
 * Fail-closed rules:
 * - Rejects the entire script on unclosed/multi-line quotes, unescaped `$`
 *   expansions (variable/parameter/ANSI-C), arbitrary `${{ ... }}` expressions
 *   (allowing only embedded `${{ matrix.<key> }}` in static flag values validated
 *   against `job.strategy.matrix`), redirections (`<`, `>`), compound control
 *   flow, command substitution, pipes (`|`), failure suppression (`||`),
 *   backgrounding (`&`), trailing `&&`, standalone variable assignments,
 *   `set +...`/`set -a`, `shopt`, or env/meta builtins.
 * - Requires the matched `pnpm` command NOT to sit on the LHS of `&&`, and if
 *   on the RHS of `&&`, every prior command in that chain must be a valid `cd`
 *   and the `pnpm` command must be the final command (`cmdIdx === parsed.commands.length - 1`).
 * - Rejects dangerous inline env overrides (`NODE_OPTIONS`, `PATH`, `CDPATH`,
 *   `npm_config_*`, `pnpm_config_*`, `BASH_FUNC_*`, etc.).
 * - Stops scanning when an earlier command executes `exit`, `return`, `exec`,
 *   or standalone `false`.
 * - Enforces pnpm `--filter` semantics (package name or explicit `./`/`../`/`{...}`
 *   directory selector resolved relative to `baseDir`), never falls back to
 *   `effectiveDir` when an explicit `--filter`/`--dir`/`-C` is passed, and
 *   rejects informational/dry-run/filter runner flags (including `=value` and attached short-flag forms).
 */
export function runScriptTestsWorkspace(script, ws, stepWorkingDir = '', job = null) {
  const parsed = parseLinearShellScript(script, { allowMatrixExprs: true });
  if (!parsed) return false;
  if (parsed.matrixKeys.size > 0 && (!job || !hasValidJobMatrix(job, parsed.matrixKeys))) {
    return false;
  }

  let currentDir = '';
  if (stepWorkingDir !== undefined && stepWorkingDir !== '') {
    if (typeof stepWorkingDir !== 'string') return false;
    currentDir = resolveDirRelativeTo('', stepWorkingDir);
    if (currentDir === null) return false;
  }
  let inAndChain = false;
  let andChainOnlyValidCd = true;
  let andChainHadCd = false;
  let chainDead = false;

  for (let cmdIdx = 0; cmdIdx < parsed.commands.length; cmdIdx += 1) {
    const cmd = parsed.commands[cmdIdx];
    if (chainDead) {
      if (cmd.sepAfter !== '&&') {
        if (andChainHadCd) currentDir = null;
        chainDead = false;
        inAndChain = false;
        andChainOnlyValidCd = true;
        andChainHadCd = false;
      }
      continue;
    }

    let idx = 0;
    const envPrefixes = [];
    while (idx < cmd.tokens.length && ENV_ASSIGNMENT_RE.test(cmd.tokens[idx])) {
      envPrefixes.push(cmd.tokens[idx]);
      idx += 1;
    }
    const word = cmd.tokens[idx];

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
      const hasForbiddenEnv = envPrefixes.some((p) => isForbiddenEnvKey(p.split('=')[0]));
      // If `cd` sits on the RHS of a non-`cd` `&&` chain, or finishes an `&&` chain before EOF
      // (where an earlier `cd` on the LHS may have failed without aborting `bash -e`), cwd is unknown.
      if (hasForbiddenEnv || (inAndChain && !andChainOnlyValidCd) || (inAndChain && cmd.sepAfter !== '&&')) {
        currentDir = null;
      } else {
        currentDir = applyCd(currentDir, cmd.tokens.slice(idx + 1));
      }
      if (cmd.sepAfter === '&&') {
        inAndChain = true;
        andChainHadCd = true;
        andChainOnlyValidCd = andChainOnlyValidCd && currentDir !== null;
      } else {
        inAndChain = false;
        andChainOnlyValidCd = true;
        andChainHadCd = false;
      }
      continue;
    }

    if (word === 'pushd' || word === 'popd') {
      currentDir = null;
      if (cmd.sepAfter === '&&') {
        inAndChain = true;
        andChainOnlyValidCd = false;
      } else {
        inAndChain = false;
        andChainOnlyValidCd = true;
        andChainHadCd = false;
      }
      continue;
    }

    // Any non-`cd` command on the LHS of `&&` poisons the chain for `pnpm` (since `&&`
    // suppresses `bash -e` on failure), while still inspecting RHS commands (`exit 0`, `cd /tmp`).
    if (cmd.sepAfter === '&&') {
      inAndChain = true;
      andChainOnlyValidCd = false;
      continue;
    }

    if (word === 'pnpm') {
      const hasForbiddenEnv = envPrefixes.some((p) => isForbiddenEnvKey(p.split('=')[0]));
      const isLastCommand = cmdIdx === parsed.commands.length - 1;
      const chainSafe = !inAndChain || (andChainOnlyValidCd && isLastCommand);
      if (
        !hasForbiddenEnv &&
        chainSafe &&
        pnpmCommandTestsWorkspace(cmd.tokens.slice(idx + 1), ws, currentDir, job)
      ) {
        return true;
      }
    }

    if (inAndChain && andChainHadCd) {
      currentDir = null;
    }
    inAndChain = false;
    andChainOnlyValidCd = true;
    andChainHadCd = false;
  }

  return false;
}

const MATRIX_SHARD_FLAG_RE = /^--shard=\$\{\{\s*matrix\.([A-Za-z_][A-Za-z0-9_]*)\s*\}\}\/([1-9]\d*)$/;

function isCompleteMatrixShardArg(arg, job) {
  const match = MATRIX_SHARD_FLAG_RE.exec(arg);
  if (!match) return false;
  const [, key, totalStr] = match;
  const total = Number(totalStr);
  if (!Number.isSafeInteger(total) || total < 1) return false;
  const values = job?.strategy?.matrix?.[key];
  if (!Array.isArray(values)) return false;
  const covered = new Set(values.map((v) => String(v)));
  for (let s = 1; s <= total; s += 1) {
    if (!covered.has(String(s))) return false;
  }
  return true;
}

/**
 * Inspect the arguments after `pnpm` to verify they target `ws` and invoke a
 * real test command (never `playwright install`, `--help`, `-h`, `--version`,
 * `-v`, `-V`, `--list`, `--listTests`, `--passWithNoTests`, `--clearCache`,
 * `--test-name-pattern`, `-t`, `--grep`, partial/static `--shard`, matrix-smuggled
 * flag names, negated filters, unknown pre-subcommand flags, or a nonexistent script).
 */
function pnpmCommandTestsWorkspace(args, ws, effectiveDir, job = null) {
  if (args.length === 0) return false;

  // Matrix expressions in pnpm args may only appear inside option values after `=`
  // (e.g. `--shard=${{ matrix.shard }}/4`), never in flag names, filters, or subcommands.
  for (const a of args) {
    if (a.includes('${{')) {
      const eqIdx = a.indexOf('=');
      if (!a.startsWith('-') || eqIdx <= 1 || a.slice(0, eqIdx).includes('${{')) {
        return false;
      }
    }
  }

  // Reject informational flags anywhere in the invocation (including `=value` forms).
  if (args.some((a) => INFORMATIONAL_FLAGS.has(a.split('=')[0]))) {
    return false;
  }

  const filterValues = [];
  let hasNegatedFilter = false;
  let hasDir = false;
  let dirTarget = null;
  let i = 0;

  while (i < args.length) {
    const arg = args[i];
    if (arg === '--filter' || arg === '-F') {
      if (i + 1 >= args.length) return false;
      const val = args[i + 1];
      if (!val || val !== val.trim() || val.includes('${{')) return false;
      if (val.startsWith('!')) hasNegatedFilter = true;
      else filterValues.push(val);
      i += 2;
      continue;
    }
    if (arg.startsWith('--filter=')) {
      const val = arg.slice('--filter='.length);
      if (!val || val !== val.trim() || val.includes('${{')) return false;
      if (val.startsWith('!')) hasNegatedFilter = true;
      else filterValues.push(val);
      i += 1;
      continue;
    }
    if (arg === '--dir' || arg === '-C') {
      if (i + 1 >= args.length) return false;
      if (args[i + 1].includes('${{')) return false;
      hasDir = true;
      dirTarget = resolveDirRelativeTo(effectiveDir, args[i + 1]);
      i += 2;
      continue;
    }
    if (arg.startsWith('--dir=')) {
      const val = arg.slice('--dir='.length);
      if (!val || val.includes('${{')) return false;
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

  const hasFilter = filterValues.length > 0;
  const hasExplicitTarget = hasFilter || hasDir;
  let targetMatches = false;
  if (hasExplicitTarget) {
    if (hasFilter) {
      const baseDir = hasDir ? dirTarget : effectiveDir;
      const inRepo =
        typeof baseDir === 'string' && !baseDir.startsWith('/') && !baseDir.startsWith('..');
      targetMatches =
        inRepo && filterValues.some((val) => matchesWorkspaceTarget(val, ws, baseDir));
    } else {
      targetMatches = dirTarget === ws.dir;
    }
  } else {
    targetMatches = effectiveDir === ws.dir;
  }

  if (!targetMatches) return false;

  const rest = args.slice(i);
  if (rest.length === 0) return false;

  if (rest.some((a) => isForbiddenRunnerFlag(a))) {
    return false;
  }

  for (const a of rest) {
    if (a === '--shard' || a.startsWith('--shard=')) {
      if (!isCompleteMatrixShardArg(a, job)) return false;
    }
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

/**
 * Match a pnpm `--filter` selector against `ws`.
 * pnpm matches bare strings by package name only; directory selectors MUST use
 * `./...`, `../...`, or `{...}` syntax and resolve relative to `baseDir`.
 */
function matchesWorkspaceTarget(filterValue, ws, baseDir) {
  if (typeof filterValue !== 'string' || !filterValue || filterValue !== filterValue.trim()) {
    return false;
  }
  const clean = filterValue;
  if (ws.name && clean === ws.name) return true;

  let dirSelector = null;
  if (clean.startsWith('./') || clean.startsWith('../')) {
    dirSelector = clean;
  } else if (clean.startsWith('{') && clean.endsWith('}') && clean.length > 2) {
    dirSelector = clean.slice(1, -1);
  }
  if (
    !dirSelector ||
    dirSelector !== dirSelector.trim() ||
    /[*?[\]{}]|\.\.\./.test(dirSelector)
  ) {
    return false;
  }

  const resolved = resolveDirRelativeTo(baseDir, dirSelector);
  return resolved === ws.dir;
}

function assertStrictLowercaseObjectKeys(obj, context) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return;
  for (const key of Object.keys(obj)) {
    if (!/^[a-z0-9_-]+$/.test(key)) {
      throw new Error(`workflow schema key ${JSON.stringify(key)} in ${context} must be ASCII lowercase`);
    }
  }
}

function isAllowedRunner(job) {
  if (!hasOwn(job, 'runs-on')) return true;
  const runner = job['runs-on'];
  return typeof runner === 'string' && /^(?:ubuntu|macos)-[A-Za-z0-9._-]+$/.test(runner);
}

/**
 * GitHub Actions resolves workflow/job/step/defaults/strategy/matrix/with schema
 * keys case-insensitively (OrdinalIgnoreCase). Reject any non-lowercase schema
 * key fail-closed so `IF:`, `ENV:`, `Continue-On-Error:`, `WITH:`, etc. cannot
 * bypass exact-lowercase checks.
 */
function assertStrictLowercaseWorkflowKeys(doc) {
  assertStrictLowercaseObjectKeys(doc, 'workflow root');
  assertStrictLowercaseObjectKeys(doc?.defaults, 'workflow defaults');
  assertStrictLowercaseObjectKeys(doc?.defaults?.run, 'workflow defaults.run');
  if (doc?.jobs && typeof doc.jobs === 'object' && !Array.isArray(doc.jobs)) {
    assertStrictLowercaseObjectKeys(doc.jobs, 'jobs');
    for (const [jobId, job] of Object.entries(doc.jobs)) {
      if (!job || typeof job !== 'object' || Array.isArray(job)) continue;
      assertStrictLowercaseObjectKeys(job, `jobs.${jobId}`);
      assertStrictLowercaseObjectKeys(job.defaults, `jobs.${jobId}.defaults`);
      assertStrictLowercaseObjectKeys(job.defaults?.run, `jobs.${jobId}.defaults.run`);
      assertStrictLowercaseObjectKeys(job.strategy, `jobs.${jobId}.strategy`);
      assertStrictLowercaseObjectKeys(job.strategy?.matrix, `jobs.${jobId}.strategy.matrix`);
      if (Array.isArray(job.steps)) {
        for (let idx = 0; idx < job.steps.length; idx += 1) {
          const step = job.steps[idx];
          if (!step || typeof step !== 'object' || Array.isArray(step)) continue;
          assertStrictLowercaseObjectKeys(step, `jobs.${jobId}.steps[${idx}]`);
          assertStrictLowercaseObjectKeys(step.with, `jobs.${jobId}.steps[${idx}].with`);
        }
      }
    }
  }
}

/**
 * Audit a workflow YAML string against discovered workspaces.
 * Returns an array of problem strings (empty === compliant).
 */
export function auditWorkspacesAgainstWorkflow(workspaces, yamlText) {
  const doc = parseYaml(yamlText, { strict: true });
  assertStrictLowercaseWorkflowKeys(doc);
  const jobs = doc?.jobs;
  assert.ok(jobs && typeof jobs === 'object', 'workflow must define jobs:');

  const workflowEnvSafe = isSafeEnvObject(doc);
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
    if (!workflowEnvSafe || !workflowDefaults.valid) continue;
    if (hasOwn(job, 'if')) continue;
    if (!isStrictlyDisabledContinueOnError(job)) continue;
    if (!isSafeEnvObject(job)) continue;
    if (hasOwn(job, 'container')) continue;
    if (!isAllowedRunner(job)) continue;
    if (!hasValidJobMatrix(job)) continue;

    const jobDefaults = resolveDefaultsRun(job.defaults);
    if (!jobDefaults.valid) continue;
    const jobShell = jobDefaults.hasShell ? jobDefaults.shell : workflowDefaults.shell;
    const jobWorkDir = jobDefaults.hasWorkDir ? jobDefaults.workDir : workflowDefaults.workDir;

    const steps = Array.isArray(job.steps) ? job.steps : [];
    for (const step of steps) {
      if (!step || typeof step !== 'object') continue;
      if (typeof step.run !== 'string' || hasOwn(step, 'uses')) continue;
      let verifiedScopeWorkspace = null;
      if (hasOwn(step, 'if')) {
        if (isVerifiedCiScopeStepIf(doc, job, step, 'run_server_tests')) {
          verifiedScopeWorkspace = 'apps/server';
        } else if (isVerifiedCiScopeStepIf(doc, job, step, 'run_web_tests')) {
          verifiedScopeWorkspace = 'apps/web';
        } else {
          continue;
        }
      }
      if (!isStrictlyDisabledContinueOnError(step)) continue;
      if (!isSafeEnvObject(step)) continue;

      const effectiveShell = hasOwn(step, 'shell') ? step.shell : jobShell;
      if (!isAllowedShell(effectiveShell)) continue;

      const rawWorkDir = hasOwn(step, 'working-directory') ? step['working-directory'] : jobWorkDir;
      if (rawWorkDir !== undefined && typeof rawWorkDir !== 'string') continue;

      gatingSteps.push({
        jobId,
        job,
        run: step.run,
        workingDir: rawWorkDir ?? '',
        verifiedScopeWorkspace,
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
    const covered = gatingSteps.some(
      (s) =>
        (s.verifiedScopeWorkspace === null || s.verifiedScopeWorkspace === ws.dir) &&
        runScriptTestsWorkspace(s.run, ws, s.workingDir, s.job),
    );
    if (!covered) {
      problems.push(
        `${ws.dir} (${ws.name ?? 'unnamed'}) has ${ws.testFiles.length} tracked test file(s) (${ws.testFiles.slice(0, 3).join(', ')}) that run in NO unconditional gating job of ci-cd.yml (gating jobs: ${gatingIds.join(', ')})`,
      );
    }
  }

  return problems;
}

/**
 * Strict single-command verifier for a plain `node --test <spec-paths...>` step:
 * no env prefixes, no `${{ ... }}` expressions, no `$` expansions, no redirections,
 * no extra flags, and no leading `*` option-injection globs.
 */
function parseSafeNodeTestArgs(script) {
  const parsed = parseLinearShellScript(script, { allowMatrixExprs: false });
  if (!parsed || parsed.commands.length !== 1) return null;
  const cmd = parsed.commands[0];
  if (cmd.sepAfter === '&&') return null;
  const tokens = cmd.tokens;
  if (tokens.length < 3) return null;
  if (tokens[0] !== 'node' || tokens[1] !== '--test') return null;
  const fileArgs = tokens.slice(2);
  if (fileArgs.some((a) => !a || a.startsWith('-') || a.startsWith('*') || !SAFE_SELF_ARG_RE.test(a))) {
    return null;
  }
  return fileArgs;
}

function runScriptRunsSelfSpec(script) {
  const fileArgs = parseSafeNodeTestArgs(script);
  if (!fileArgs) return false;
  return fileArgs.some((a) => normalizeRelDir(a) === SELF_SPEC_REL);
}

function stepInstallsPnpmDeps(step) {
  if (!step || typeof step !== 'object') return false;
  // Detect pnpm/action-setup (case-insensitive slug) with run_install enabled or non-object `with:`.
  if (typeof step.uses === 'string' && /^pnpm\/action-setup(?:@|$)/i.test(step.uses.trim())) {
    if (hasOwn(step, 'with')) {
      const withObj = step.with;
      if (withObj === null || typeof withObj !== 'object' || Array.isArray(withObj)) {
        return true; // fail closed on non-object `with:` (e.g. expression or array)
      }
      for (const k of Object.keys(withObj)) {
        if (k.toLowerCase() === 'run_install' && withObj[k] !== false && withObj[k] !== null) {
          return true;
        }
      }
    }
  }
  if (typeof step.run !== 'string') return false;
  const parsed = parseLinearShellScript(step.run, { allowMatrixExprs: false });
  if (!parsed) {
    // Normalize line continuations before checking complex scripts for pnpm install/i/add/ci.
    const joined = step.run.replace(/\\\r?\n[ \t]*/g, ' ');
    return /\bpnpm\b[^\n]*\b(?:install|i|add|ci)\b/.test(joined);
  }
  for (const cmd of parsed.commands) {
    let idx = 0;
    while (idx < cmd.tokens.length && ENV_ASSIGNMENT_RE.test(cmd.tokens[idx])) idx += 1;
    if (cmd.tokens[idx] !== 'pnpm') continue;
    for (let j = idx + 1; j < cmd.tokens.length; j += 1) {
      const tok = cmd.tokens[j];
      if (tok === '--') break;
      if (tok === 'install' || tok === 'i' || tok === 'add' || tok === 'ci') return true;
    }
  }
  return false;
}

function isAllowedSelfPinPreStep(step, jobShell, jobWorkDir) {
  if (!step || typeof step !== 'object' || Array.isArray(step)) return false;
  if (hasOwn(step, 'if')) return false;
  if (!isStrictlyDisabledContinueOnError(step)) return false;
  if (hasOwn(step, 'env')) return false;

  const hasRun = hasOwn(step, 'run');
  const hasUses = hasOwn(step, 'uses');
  if (hasRun === hasUses) return false; // must be exclusively run: or uses:

  if (hasRun) {
    if (typeof step.run !== 'string') return false;
    const effectiveShell = hasOwn(step, 'shell') ? step.shell : jobShell;
    if (!isAllowedShell(effectiveShell)) return false;
    const rawWorkDir = hasOwn(step, 'working-directory') ? step['working-directory'] : jobWorkDir;
    if (rawWorkDir !== undefined) {
      if (typeof rawWorkDir !== 'string') return false;
      if (rawWorkDir !== '' && rawWorkDir !== '.') return false;
    }
    return parseSafeNodeTestArgs(step.run) !== null;
  }

  // `uses:` pre-step allowlist (matches ci-verdict.spec.mjs A1 controls):
  if (typeof step.uses !== 'string') return false;
  const uses = step.uses;
  if (/^actions\/checkout@[A-Za-z0-9._-]+$/.test(uses)) {
    return !hasOwn(step, 'with');
  }
  if (/^pnpm\/action-setup@[A-Za-z0-9._-]+$/.test(uses)) {
    if (!hasOwn(step, 'with')) return true;
    const w = step.with;
    if (!w || typeof w !== 'object' || Array.isArray(w)) return false;
    return Object.keys(w).every((k) => k === 'version');
  }
  if (/^actions\/setup-node@[A-Za-z0-9._-]+$/.test(uses)) {
    if (!hasOwn(step, 'with')) return true;
    const w = step.with;
    if (!w || typeof w !== 'object' || Array.isArray(w)) return false;
    return Object.keys(w).every((k) => k === 'node-version' || k === 'cache');
  }
  return false;
}

/**
 * Verify that this census spec itself runs unconditionally in the gating
 * `lint-and-typecheck` job before `pnpm install`, with no `strategy:`/`matrix:`,
 * default shell, repo-root working-directory, strictly allowlisted pre-steps,
 * and no `env:` / forbidden env key overrides.
 */
export function assertSelfPinned(yamlText) {
  const doc = parseYaml(yamlText, { strict: true });
  assertStrictLowercaseWorkflowKeys(doc);
  const jobs = doc?.jobs;
  assert.ok(jobs && typeof jobs === 'object', 'workflow must define jobs:');
  assert.equal(
    isAllowedSelfPinWorkflowEnv(doc),
    true,
    'workflow env must be a safe mapping without forbidden keys (only NODE_VERSION/PNPM_VERSION semver allowed for self-pin)',
  );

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
  assert.equal(hasOwn(job, 'container'), false, 'lint-and-typecheck job must not set container:');
  assert.equal(isAllowedRunner(job), true, 'lint-and-typecheck job must use an allowed POSIX GitHub-hosted runner');
  assert.equal(hasOwn(job, 'strategy'), false, 'lint-and-typecheck job must not declare strategy/matrix');

  const jobDefaults = resolveDefaultsRun(job.defaults);
  assert.ok(jobDefaults.valid, 'lint-and-typecheck defaults.run must be valid');
  const jobShell = jobDefaults.hasShell ? jobDefaults.shell : workflowDefaults.shell;
  const jobWorkDir = jobDefaults.hasWorkDir ? jobDefaults.workDir : workflowDefaults.workDir;

  const selfIdx = job.steps.findIndex((s) => {
    if (!s || typeof s !== 'object' || typeof s.run !== 'string' || hasOwn(s, 'uses')) return false;
    if (hasOwn(s, 'if')) return false;
    if (!isStrictlyDisabledContinueOnError(s)) return false;
    if (hasOwn(s, 'env')) return false;
    const effectiveShell = hasOwn(s, 'shell') ? s.shell : jobShell;
    if (!isAllowedShell(effectiveShell)) return false;
    const rawWorkDir = hasOwn(s, 'working-directory') ? s['working-directory'] : jobWorkDir;
    if (rawWorkDir !== undefined) {
      if (typeof rawWorkDir !== 'string') return false;
      if (rawWorkDir !== '' && rawWorkDir !== '.') return false;
    }
    return runScriptRunsSelfSpec(s.run);
  });

  assert.ok(selfIdx >= 0, `lint-and-typecheck must unconditionally run node --test ${SELF_SPEC_REL}`);

  // Every pre-step before selfIdx must satisfy the strict allowlist so no prior step
  // can poison GITHUB_ENV/GITHUB_PATH, mutate scripts, or check out a different ref.
  for (let idx = 0; idx < selfIdx; idx += 1) {
    assert.ok(
      isAllowedSelfPinPreStep(job.steps[idx], jobShell, jobWorkDir),
      `pre-step #${idx} before self-pin is not in the strict allowlist (checkout/pnpm-setup/setup-node or plain node --test)`,
    );
  }

  const firstInstallIdx = job.steps.findIndex((s) => stepInstallsPnpmDeps(s));
  assert.ok(firstInstallIdx > selfIdx, `${SELF_SPEC_REL} must run before any pnpm install step`);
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
      preSteps = '',
      runLine = `node --test ${SELF_SPEC_REL}`,
      selfAfterInstall = false,
      workflowExtra = '',
    } = {}) => {
      const selfStep = `      - name: Self pin\n${stepExtra}        run: ${runLine}`;
      const installStep = `      - name: Install\n        run: pnpm install --frozen-lockfile`;
      const orderedSteps = selfAfterInstall ? `${installStep}\n${selfStep}` : `${preSteps}${selfStep}\n${installStep}`;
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
      { label: 'workflow NODE_OPTIONS', yaml: makeSelfPinYaml({ workflowExtra: 'env:\n  NODE_OPTIONS: --import=foo\n' }) },
      { label: 'workflow non-object env scalar', yaml: makeSelfPinYaml({ workflowExtra: 'env: ${{ vars.ENV }}\n' }) },
      { label: 'step working-directory', yaml: makeSelfPinYaml({ stepExtra: '        working-directory: apps/web\n' }) },
      { label: 'step working-directory $X/..', yaml: makeSelfPinYaml({ stepExtra: "        working-directory: '$X/..'\n" }) },
      { label: 'custom shell', yaml: makeSelfPinYaml({ stepExtra: '        shell: bash {0}\n' }) },
      { label: 'echo instead of node --test', yaml: makeSelfPinYaml({ runLine: `echo ${SELF_SPEC_REL}` }) },
      { label: 'or-true bypass', yaml: makeSelfPinYaml({ runLine: `node --test ${SELF_SPEC_REL} || true` }) },
      { label: 'and-chain errexit suppression', yaml: makeSelfPinYaml({ runLine: `|\n          node --test ${SELF_SPEC_REL} && echo ok\n          echo done` }) },
      { label: 'inline NODE_TEST_CONTEXT prefix', yaml: makeSelfPinYaml({ runLine: `NODE_TEST_CONTEXT=child node --test ${SELF_SPEC_REL}` }) },
      { label: 'export NODE_TEST_CONTEXT prior line', yaml: makeSelfPinYaml({ runLine: `|\n          export NODE_TEST_CONTEXT=child\n          node --test ${SELF_SPEC_REL}` }) },
      { label: 'set -a prior line', yaml: makeSelfPinYaml({ runLine: `|\n          set -a\n          NODE_TEST_CONTEXT=child\n          node --test ${SELF_SPEC_REL}` }) },
      { label: 'node --test --test-name-pattern filter', yaml: makeSelfPinYaml({ runLine: `node --test --test-name-pattern=NONE ${SELF_SPEC_REL}` }) },
      { label: 'node --test --test-only filter', yaml: makeSelfPinYaml({ runLine: `node --test --test-only ${SELF_SPEC_REL}` }) },
      { label: 'node positional ordering bypass', yaml: makeSelfPinYaml({ runLine: `node noop.mjs --test ${SELF_SPEC_REL}` }) },
      { label: 'GHA expression injection', yaml: makeSelfPinYaml({ runLine: `node --test ${SELF_SPEC_REL} \${{ '|| true' }}` }) },
      { label: 'escaped GHA expression inside double quotes', yaml: makeSelfPinYaml({ runLine: `node --test ${SELF_SPEC_REL} "\\\${{ vars.PAYLOAD }}"` }) },
      { label: 'shell parameter expansion in double quotes', yaml: makeSelfPinYaml({ runLine: `node --test "\${X:---test-name-pattern=NONE}" ${SELF_SPEC_REL}` }) },
      { label: 'redirection file truncation', yaml: makeSelfPinYaml({ runLine: `node --test ${SELF_SPEC_REL} > ${SELF_SPEC_REL}` }) },
      { label: 'ANSI-C quote smuggling', yaml: makeSelfPinYaml({ runLine: `echo $'foo\\' ; node --test ${SELF_SPEC_REL} # '` }) },
      { label: 'runs after pnpm install', yaml: makeSelfPinYaml({ selfAfterInstall: true }) },
      { label: 'earlier pnpm i before self-pin', yaml: makeSelfPinYaml({ preSteps: '      - run: pnpm i\n' }) },
      { label: 'earlier flagged pnpm --loglevel info install', yaml: makeSelfPinYaml({ preSteps: '      - run: pnpm --loglevel info install\n' }) },
      { label: 'earlier multiline complex pnpm install', yaml: makeSelfPinYaml({ preSteps: '      - run: |\n          true || pnpm \\\n            install\n' }) },
      { label: 'earlier GITHUB_ENV poisoning pre-step', yaml: makeSelfPinYaml({ preSteps: '      - run: echo NODE_TEST_CONTEXT=child >> "$GITHUB_ENV"\n' }) },
      {
        label: 'PNPM/action-setup (uppercase) run_install before self-pin',
        yaml: makeSelfPinYaml({
          preSteps: '      - uses: PNPM/action-setup@v3\n        with:\n          run_install: true\n',
        }),
      },
      {
        label: 'pnpm/action-setup non-object with: expression before self-pin',
        yaml: makeSelfPinYaml({
          preSteps: '      - uses: pnpm/action-setup@v3\n        with: ${{ vars.PNPM_WITH }}\n',
        }),
      },
      {
        label: 'workflow BASH_FUNC_node%% function hijack',
        yaml: makeSelfPinYaml({ workflowExtra: "env:\n  'BASH_FUNC_node%%': '() { return 0; }'\n" }),
      },
      {
        label: 'workflow npm_config_script_shell',
        yaml: makeSelfPinYaml({ workflowExtra: 'env:\n  npm_config_script_shell: /bin/true\n' }),
      },
      {
        label: 'lint-and-typecheck empty strategy.matrix',
        yaml: makeSelfPinYaml({ jobExtra: '    strategy:\n      matrix:\n        x: []\n' }),
      },
      {
        label: 'arbitrary pre-step run: node -e poisoning GITHUB_ENV indirectly',
        yaml: makeSelfPinYaml({
          preSteps: '      - run: node -e "console.log(1)"\n',
        }),
      },
      {
        label: 'arbitrary pre-step run: cp /dev/null overwriting self spec',
        yaml: makeSelfPinYaml({
          preSteps: `      - run: cp /dev/null ${SELF_SPEC_REL}\n`,
        }),
      },
      {
        label: 'arbitrary pre-step uses: actions/github-script@v7',
        yaml: makeSelfPinYaml({
          preSteps: '      - uses: actions/github-script@v7\n',
        }),
      },
      {
        label: 'pre-step actions/checkout with custom ref',
        yaml: makeSelfPinYaml({
          preSteps: '      - uses: actions/checkout@v7\n        with:\n          ref: main\n',
        }),
      },
      {
        label: 'leading * option-injection glob in node --test',
        yaml: makeSelfPinYaml({ runLine: `node --test * ${SELF_SPEC_REL}` }),
      },
      {
        label: 'folded scalar (>) with more-indented cp /dev/null line in pre-step',
        yaml: makeSelfPinYaml({
          preSteps: `      - name: Pre-step\n        run: >\n          node --test scripts/ci/runtime-pin.spec.mjs\n            cp /dev/null ${SELF_SPEC_REL}\n`,
        }),
      },
      {
        label: 'double-quoted \\x0a newline injection in pre-step',
        yaml: makeSelfPinYaml({
          preSteps: `      - name: Pre-step\n        run: "node --test scripts/ci/runtime-pin.spec.mjs\\x0acp /dev/null ${SELF_SPEC_REL}"\n`,
        }),
      },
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

    // 4. First-key, quoted ('true'/'false'), empty, expression, and job-level `continue-on-error` -> FAIL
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
      - name: Quoted true coe
        continue-on-error: 'true'
        run: pnpm --filter @keyflow/db test:unit
  ci-verdict:
    needs: [test-web-api]
    steps:
      - run: exit 0`),
      wrap(`
  test-web-api:
    steps:
      - name: Quoted false coe
        continue-on-error: 'false'
        run: pnpm --filter @keyflow/db test:unit
  ci-verdict:
    needs: [test-web-api]
    steps:
      - run: exit 0`),
      wrap(`
  test-web-api:
    steps:
      - name: Empty coe
        continue-on-error:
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

    // 5. Shell, expansion, redirection, GHA-expression, filter, flag, env, and working-directory bypasses -> FAIL
    const badSteps = [
      `run: pnpm --filter @keyflow/db test:unit || true`,
      `run: true || pnpm --filter @keyflow/db test:unit`,
      `run: false && pnpm --filter @keyflow/db test:unit`,
      `run: |\n          test -f /nonexistent && pnpm --filter @keyflow/db test:unit\n          echo done`,
      `run: |\n          pnpm --filter @keyflow/db test:unit && echo ok\n          echo done`,
      `run: |\n          cd packages/db && pnpm test:unit\n          echo done`,
      `run: echo "pnpm --filter @keyflow/db test:unit"`,
      `run: echo $'foo\\' ; pnpm --filter @keyflow/db test:unit # '`,
      `run: echo ok # pnpm --filter @keyflow/db test:unit`,
      `run: |\n          # pnpm --filter @keyflow/db test:unit\n          echo ok`,
      `run: pnpm --filter @keyflow/db test:unit \${{ '|| true' }}`,
      `run: |\n          \${{ 'exit 0' }}\n          pnpm --filter @keyflow/db test:unit`,
      `run: "pnpm --filter @keyflow/db test:unit '\${{ \\"' || true #\\" }}'"`,
      `run: 'pnpm --filter @keyflow/db test:unit "\\\${{ vars.PAYLOAD }}"'`,
      `run: 'pnpm --filter @keyflow/db test:unit "\${X:---help}"'`,
      `run: |\n          X=--help\n          pnpm --filter @keyflow/db test:unit $X`,
      `run: pnpm --filter @keyflow/db test:unit > packages/db/src/middleware/token-encryption.spec.ts`,
      `run: NODE_OPTIONS="--import data:text/javascript,process.exit(0)" pnpm --filter @keyflow/db test:unit`,
      `run: PATH=/tmp pnpm --filter @keyflow/db test:unit`,
      `run: |\n          PATH=/tmp\n          pnpm --filter @keyflow/db test:unit`,
      `env:\n          NODE_OPTIONS: --import=data:text/javascript,process.exit(0)\n        run: pnpm --filter @keyflow/db test:unit`,
      `run: pnpm --filter @keyflow/db test:nonexistent`,
      `run: pnpm --filter packages/db test:unit`,
      `run: cd apps/web && pnpm --filter ./packages/db test:unit`,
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
      `run: pnpm -V --filter @keyflow/db test:unit`,
      `run: pnpm --version --filter @keyflow/db test:unit`,
      `run: pnpm --filter @keyflow/db exec vitest run --list`,
      `run: pnpm --filter @keyflow/db exec vitest run --list=true`,
      `run: pnpm --filter @keyflow/db exec vitest run --passWithNoTests`,
      `run: pnpm --filter @keyflow/db exec vitest run --test-name-pattern=NONE`,
      `run: pnpm --filter @keyflow/db exec vitest run -t=nonexistent`,
      `run: pnpm --filter @keyflow/db exec jest --listTests`,
      `run: pnpm --filter @keyflow/db exec jest --clearCache`,
      `run: pnpm -r --filter @keyflow/db test:unit`,
      `shell: bash {0}\n        run: pnpm --filter @keyflow/db test:unit`,
      `working-directory: /tmp\n        run: cd packages/db && pnpm test:unit`,
      `working-directory: /tmp\n        run: pnpm --dir packages/db test:unit`,
      `working-directory: /tmp\n        run: pnpm --filter @keyflow/db test:unit`,
      `working-directory: '~'\n        run: pnpm --filter @keyflow/db test:unit`,
      `working-directory: \${{ runner.temp }}\n        run: pnpm --filter @keyflow/db test:unit`,
      `working-directory: '$TMPDIR'\n        run: cd ../packages/db && pnpm test:unit`,
      // R5 negative controls (Correctness F1-F3 + Security #1-#5, #8):
      `run: npm_config_script_shell=/bin/true pnpm --filter @keyflow/db test:unit`,
      `run: PNPM_CONFIG_SCRIPT_SHELL=/bin/true pnpm --filter @keyflow/db test:unit`,
      `env:\n          npm_config_script_shell: /bin/true\n        run: pnpm --filter @keyflow/db test:unit`,
      `env:\n          'BASH_FUNC_pnpm%%': '() { return 0; }'\n        run: pnpm --filter @keyflow/db test:unit`,
      `run: |\n          hash -p /bin/true pnpm\n          pnpm --filter @keyflow/db test:unit`,
      `run: |\n          enable -n test\n          pnpm --filter @keyflow/db test:unit`,
      `run: |\n          alias pnpm=true\n          pnpm --filter @keyflow/db test:unit`,
      `run: |\n          set -n\n          pnpm --filter @keyflow/db test:unit`,
      `run: |\n          set -o noexec\n          pnpm --filter @keyflow/db test:unit`,
      `run: |\n          set -t\n          echo ok\n          pnpm --filter @keyflow/db test:unit`,
      `run: |\n          set -o onecmd\n          echo ok\n          pnpm --filter @keyflow/db test:unit`,
      `run: "echo ok\\rpnpm --filter @keyflow/db test:unit"`,
      `run: |\n          true && exit 0\n          pnpm --filter @keyflow/db test:unit`,
      `run: |\n          cd packages/db\n          true && cd /tmp\n          pnpm test:unit`,
      `run: |\n          pushd /tmp && exit 0\n          pnpm --filter @keyflow/db test:unit`,
      `run: |\n          test -f /nonexistent && cd packages/db\n          pnpm test:unit`,
      `run: |\n          CDPATH=/tmp cd packages/db\n          pnpm test:unit`,
      `run: 'pnpm --filter "\\@keyflow/db" test:unit'`,
      `run: pnpm --filter @keyflow/db exec vitest run -tNONE`,
      `run: pnpm --filter @keyflow/db exec playwright test -gNONE`,
      `run: pnpm --filter @keyflow/db exec vitest run --dangerouslyIgnoreUnhandledErrors`,
      `run: pnpm --filter @keyflow/db exec vitest run --config=/tmp/empty.ts`,
      `run: pnpm --filter @keyflow/db exec vitest run --project=none`,
      `run: pnpm --filter @keyflow/db exec jest --testPathPattern=NONE`,
      // R6 negative controls (Correctness #1-#3 + Security #1-#4, NIT 1):
      `run: |\n          printf -v PATH /tmp\n          pnpm --filter @keyflow/db test:unit`,
      `run: |\n          readonly PATH=/tmp\n          pnpm --filter @keyflow/db test:unit`,
      `env:\n          LD_AUDIT: /tmp/evil.so\n        run: pnpm --filter @keyflow/db test:unit`,
      `run: |\n          cd apps/web\n          cd nonexistent && cd ../../../packages/db\n          pnpm test:unit`,
      `run: |\n          cd nonexistent && echo ok\n          cd ../packages/db\n          pnpm test:unit`,
      `run: |\n          cd nonexistent && false && echo ok\n          cd ../packages/db\n          pnpm test:unit`,
      `run: |\n          cd packages/db && echo ok\n          pnpm test:unit`,
      `run: |\n          cd packages/api/src\n          cd ../../db/nonexistent && true\n          cd ..\n          pnpm test:unit`,
      `run: pnpm --filter @keyflow/db test:unit -ut NONE`,
      `run: pnpm --filter @keyflow/db exec playwright test -xgNONE`,
      `run: pnpm --filter @keyflow/db exec jest -itNONE`,
      `run: pnpm --filter @keyflow/db exec jest -f`,
      `run: pnpm --filter @keyflow/db exec jest --onlyFailures`,
      `run: pnpm --filter @keyflow/db exec vitest run --changedSince=HEAD`,
      `run: pnpm --filter @keyflow/db exec vitest run --workspace=/tmp/empty.ts`,
      `run: pnpm --filter @keyflow/db exec vitest run --mergeReports=/tmp/empty`,
      `run: pnpm --filter @keyflow/db test:unit --shard=3/4`,
      `run: pnpm --filter @keyflow/db test:unit --shard 3/4`,
      `uses: actions/checkout@v7\n        run: pnpm --filter @keyflow/db test:unit`,
      // R7 negative controls (Correctness #1-#2 + Security #1-#3):
      `run: |\n          [[ "PATH=0" -eq 0 ]]\n          pnpm --filter @keyflow/db test:unit`,
      `run: |\n          PATH[0]=/tmp\n          pnpm --filter @keyflow/db test:unit`,
      `run: |\n          CDPATH+=/tmp\n          cd packages/db\n          pnpm test:unit`,
      `run: |\n          NODE_OPTIONS+=" --import=data:text/javascript,process.exit(0)"\n          pnpm --filter @keyflow/db test:unit`,
      `run: PATH[0]=/tmp pnpm --filter @keyflow/db test:unit`,
      `run: pnpm --filter @keyflow/db exec vitest run --test-namePattern=NONE`,
      `run: pnpm --filter @keyflow/db exec vitest run --testName-pattern=NONE`,
      `run: pnpm --filter @keyflow/db exec vitest run --passWith-no-tests`,
      `run: pnpm --filter @keyflow/db exec playwright test --test-list=/dev/null`,
      `run: pnpm --filter @keyflow/db exec playwright test --test-list-invert=all.txt`,
      `run: pnpm --filter @keyflow/db exec jest --ignoreProjects=all`,
      `run: pnpm --filter @keyflow/db exec jest --roots=/tmp`,
      `run: pnpm --filter @keyflow/db exec jest --projects=/tmp`,
      `run: pnpm --filter @keyflow/db exec jest --runTestsByPath /tmp/none.test.ts`,
      // R8 negative controls (YAML 1.2 folded scalar + \xXX/\UXXXXXXXX escapes + wait -p + Jest flags):
      `run: >\n          echo\n            exit 0\n\n          pnpm --filter @keyflow/db test:unit`,
      `run: "pnpm --filter @keyflow/db test:unit \\x7c\\x7c true"`,
      `run: "pnpm --filter @keyflow/db test:unit \\U0000007c\\U0000007c true"`,
      `"\\x69f": false\n        run: pnpm --filter @keyflow/db test:unit`,
      `run: |\n          wait -p CI\n          pnpm --filter @keyflow/db test:unit`,
      `run: pnpm --filter @keyflow/db exec jest --testFailureExitCode=0`,
      `run: pnpm --filter @keyflow/db exec jest --changedFilesWithAncestor`,
      `run: pnpm --filter @keyflow/db exec jest --filter /tmp/empty.js`,
      `run: pnpm --filter @keyflow/db exec jest --rootDir=/tmp`,
      `run: pnpm --filter @keyflow/db exec jest --testRunner=/tmp/noop.js`,
      `run: pnpm --filter @keyflow/db exec jest --testSequencer=/tmp/empty.js`,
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

    // 5b. Matrix flag smuggling, command-word smuggling, partial shard matrix, matrix.include, empty matrix dimension, and unvalidated matrix -> FAIL
    assert.equal(
      auditWorkspacesAgainstWorkflow(
        [dbWs],
        wrap(`
  test-web-api:
    strategy:
      matrix:
        shard: [3]
    steps:
      - run: pnpm --filter @keyflow/db test:unit --shard=\${{ matrix.shard }}/4
  ci-verdict:
    needs: [test-web-api]
    steps:
      - run: exit 0`),
      ).length,
      1,
    );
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
          `defaults:\n  - foo\n`,
        ),
      ).length,
      1,
    );
    assert.equal(
      auditWorkspacesAgainstWorkflow(
        [dbWs],
        wrap(`
  test-web-api:
    strategy:
      matrix:
        flag: [list]
    steps:
      - run: pnpm --filter @keyflow/db exec vitest run --\${{ matrix.flag }}
  ci-verdict:
    needs: [test-web-api]
    steps:
      - run: exit 0`),
      ).length,
      1,
    );
    assert.equal(
      auditWorkspacesAgainstWorkflow(
        [dbWs],
        wrap(`
  test-web-api:
    strategy:
      matrix:
        b: [it]
    steps:
      - run: |
          ex\${{ matrix.b }} 0
          pnpm --filter @keyflow/db test:unit
  ci-verdict:
    needs: [test-web-api]
    steps:
      - run: exit 0`),
      ).length,
      1,
    );
    assert.equal(
      auditWorkspacesAgainstWorkflow(
        [dbWs],
        wrap(`
  test-web-api:
    strategy:
      matrix:
        shard: [1]
        include:
          - extra: evil
    steps:
      - run: pnpm --filter @keyflow/db test:unit
  ci-verdict:
    needs: [test-web-api]
    steps:
      - run: exit 0`),
      ).length,
      1,
    );
    assert.equal(
      auditWorkspacesAgainstWorkflow(
        [dbWs],
        wrap(`
  test-web-api:
    strategy:
      matrix:
        shard: []
    steps:
      - run: pnpm --filter @keyflow/db test:unit
  ci-verdict:
    needs: [test-web-api]
    steps:
      - run: exit 0`),
      ).length,
      1,
    );
    assert.equal(
      runScriptTestsWorkspace('pnpm --filter @keyflow/db test:unit --shard=${{ matrix.bogus }}', dbWs),
      false,
    );
    assert.equal(
      runScriptTestsWorkspace('echo ok\0pnpm --filter @keyflow/db test:unit', dbWs),
      false,
    );

    // 5c. Workflow-level env.NODE_OPTIONS and defaults.run.shell: bash {0} fail closed; workflow-level working-directory works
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
          `env:\n  NODE_OPTIONS: --import=foo\n`,
        ),
      ).length,
      1,
    );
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

    // 6. `playwright install`, `playwright test --list`, and `--grep` must NOT be credited -> FAIL
    for (const pwCmd of [
      'cd apps/web && pnpm exec playwright install --with-deps chromium',
      'cd apps/web && pnpm exec playwright test --list',
      'cd apps/web && pnpm exec playwright test --grep=nothing',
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

    // 9. Positive controls: step working-directory, explicit `./` filter, relative --dir,
    //    multiline needs, block scalars (|- / |+ / >- / >+) with # comments, and playwright test -> PASS
    assert.deepEqual(
      auditWorkspacesAgainstWorkflow(
        [dbWs, webWs],
        wrap(`
  test-web-api:
    steps:
      - name: Run db via working-directory and |-
        working-directory: packages/db
        run: |-
          # real comment inside block scalar
          pnpm test:unit
      - name: Run web via >- and playwright test
        run: >-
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
    assert.deepEqual(
      auditWorkspacesAgainstWorkflow(
        [dbWs, webWs],
        wrap(`
  test-web-api:
    steps:
      - name: Run db via relative --dir and |+
        run: |+
          cd packages && pnpm --dir db test:unit
      - name: Run web via explicit ./ filter and >+
        run: >+
          pnpm --filter ./apps/web test:unit
  ci-verdict:
    needs: [test-web-api]
    steps:
      - run: exit 0`),
      ),
      [],
    );

    // 10. Workspace glob patterns: libs/*, libs/**, **/pkg, a/**/b, leading `/` rejection,
    //     sequential `!` negation/re-inclusion, nested workspace ownership, and missing pkg.name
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

    assert.throws(() => workspacePatternToRegex('/apps/*'), /Unsupported pnpm-workspace\.yaml pattern/);
    assert.throws(() => workspacePatternToRegex('libs/{a,b}'), /Unsupported pnpm-workspace\.yaml pattern/);
    assert.throws(() => workspacePatternToRegex('libs/**foo'), /Unsupported pnpm-workspace\.yaml pattern/);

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
      // Nested workspaces: libs/a has NO tests of its own, libs/a/b has x.spec.ts.
      writeFile('libs/a/package.json', JSON.stringify({ name: '@t/a', scripts: {} }));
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
        discovered.map((w) => ({ dir: w.dir, name: w.name, testFiles: w.testFiles })),
        [
          { dir: 'deep/nested/pkg', name: '@t/pkg', testFiles: ['deep/nested/pkg/y.test.ts'] },
          { dir: 'libs/a', name: '@t/a', testFiles: [] },
          { dir: 'libs/a/b', name: '@t/ab', testFiles: ['libs/a/b/x.spec.ts'] },
          { dir: 'libs/reinclude', name: null, testFiles: ['libs/reinclude/x.spec.ts'] },
        ],
      );
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('P285-10 (R9): bare CR, multi-line quoted # smuggling, and Vitest --related fail closed', () => {
    const dbWs = [{ dir: 'packages/db', name: '@keyflow/db', scripts: { 'test:unit': 'vitest run' }, testFiles: ['packages/db/src/a.spec.ts'] }];
    // 1. Bare CR comment hiding if: false
    const crYaml =
      'jobs:\n  test-web-api:\n    steps:\n      - name: Bypass\n        # comment\r        if: false\n        run: pnpm --filter @keyflow/db test:unit\n  ci-verdict:\n    needs: [test-web-api]\n    steps:\n      - run: echo ok\n';
    assert.throws(() => auditWorkspacesAgainstWorkflow(dbWs, crYaml), /bare CR/);

    // 2. Multi-line double-quoted # smuggling
    const dqSmuggleYaml = [
      'jobs:',
      '  test-web-api:',
      '    steps:',
      '      - name: Bypass',
      '        run: "echo',
      '          ok # \\nexit 0\\n',
      '          ; pnpm --filter @keyflow/db test:unit"',
      '  ci-verdict:',
      '    needs: [test-web-api]',
      '    steps:',
      '      - run: echo ok',
    ].join('\n');
    assert.throws(() => auditWorkspacesAgainstWorkflow(dbWs, dqSmuggleYaml), /double-quoted scalar/);

    // 3. Multi-line single-quoted # smuggling
    const sqSmuggleYaml = [
      'jobs:',
      '  test-web-api:',
      '    steps:',
      '      - name: Bypass',
      '        run: \'echo "a',
      '          b # "; exit 0; echo "',
      '          "; pnpm --filter @keyflow/db test:unit\'',
      '  ci-verdict:',
      '    needs: [test-web-api]',
      '    steps:',
      '      - run: echo ok',
    ].join('\n');
    assert.throws(() => auditWorkspacesAgainstWorkflow(dbWs, sqSmuggleYaml), /single-quoted scalar/);

    // 4. Vitest --related scoping flag rejected
    const relatedYaml = [
      'jobs:',
      '  test-web-api:',
      '    steps:',
      '      - name: Scoped',
      '        run: pnpm --filter @keyflow/db test:unit -- --related src/foo.ts',
      '  ci-verdict:',
      '    needs: [test-web-api]',
      '    steps:',
      '      - run: echo ok',
    ].join('\n');
    const relatedProblems = auditWorkspacesAgainstWorkflow(dbWs, relatedYaml);
    assert.ok(relatedProblems.length > 0, 'Vitest --related must not satisfy full workspace test coverage');
  });

  it('P285-11 (R10): plain-scalar quote+# smuggling, non-ASCII/control whitespace, duplicate keys, and comment-terminated continuations fail closed', () => {
    const dbWs = [{ dir: 'packages/db', name: '@keyflow/db', scripts: { 'test:unit': 'vitest run' }, testFiles: ['packages/db/src/a.spec.ts'] }];

    // 1. Plain scalar with single/double quotes before ` #` comment (YAML 1.2 strips the comment, so zero tests run)
    const sqPlainSmuggle = [
      'jobs:',
      '  test-web-api:',
      '    steps:',
      '      - name: Bypass',
      "        run: echo \\' \\ # ' \\' ; pnpm --filter @keyflow/db test:unit",
      '  ci-verdict:',
      '    needs: [test-web-api]',
      '    steps:',
      '      - run: echo ok',
    ].join('\n');
    assert.ok(
      auditWorkspacesAgainstWorkflow(dbWs, sqPlainSmuggle).length > 0,
      'plain scalar with single quote before # must strip comment and fail audit',
    );

    const dqPlainSmuggle = [
      'jobs:',
      '  test-web-api:',
      '    steps:',
      '      - name: Bypass',
      '        run: echo \\" \\ # " " ; pnpm --filter @keyflow/db test:unit',
      '  ci-verdict:',
      '    needs: [test-web-api]',
      '    steps:',
      '      - run: echo ok',
    ].join('\n');
    assert.ok(
      auditWorkspacesAgainstWorkflow(dbWs, dqPlainSmuggle).length > 0,
      'plain scalar with double quote before # must strip comment and fail audit',
    );

    // 2. Non-YAML whitespace (\u00a0, \f, \v) before # and trailing shell whitespace
    for (const wsChar of ['\u00a0', '\f', '\v']) {
      const nbspAudit = [
        'jobs:',
        '  test-web-api:',
        '    steps:',
        '      - name: Bypass',
        `        run: pnpm --filter @keyflow/db test:unit ${wsChar}# || true`,
        '  ci-verdict:',
        '    needs: [test-web-api]',
        '    steps:',
        '      - run: echo ok',
      ].join('\n');
      assert.ok(
        auditWorkspacesAgainstWorkflow(dbWs, nbspAudit).length > 0,
        `non-YAML whitespace U+${wsChar.charCodeAt(0).toString(16)} before # must not strip || true`,
      );

      const nbspSelfPin = [
        'jobs:',
        '  lint-and-typecheck:',
        '    steps:',
        '      - name: Self',
        `        run: node --test scripts/ci/workspace-tests-in-ci.spec.mjs ${wsChar}# || true`,
        '  ci-verdict:',
        '    needs: [lint-and-typecheck]',
        '    steps:',
        '      - run: echo ok',
      ].join('\n');
      assert.throws(
        () => assertSelfPinned(nbspSelfPin),
        /unconditionally run node --test/,
        `non-YAML whitespace U+${wsChar.charCodeAt(0).toString(16)} before # must fail assertSelfPinned`,
      );
    }

    const nbspShell = [
      'jobs:',
      '  test-web-api:',
      '    steps:',
      '      - name: BadShell',
      '        shell: bash\u00a0',
      '        run: pnpm --filter @keyflow/db test:unit',
      '  ci-verdict:',
      '    needs: [test-web-api]',
      '    steps:',
      '      - run: echo ok',
    ].join('\n');
    assert.ok(
      auditWorkspacesAgainstWorkflow(dbWs, nbspShell).length > 0,
      'shell: bash\\u00a0 must not be trimmed to bash',
    );

    // 3. Duplicate mapping keys fail closed
    const dupKeys = [
      'jobs:',
      '  test-web-api:',
      '    steps:',
      '      - name: Dup',
      '        continue-on-error: true',
      '        continue-on-error: false',
      '        run: pnpm --filter @keyflow/db test:unit',
      '  ci-verdict:',
      '    needs: [test-web-api]',
      '    steps:',
      '      - run: echo ok',
    ].join('\n');
    assert.throws(() => auditWorkspacesAgainstWorkflow(dbWs, dupKeys), /duplicate mapping key/);

    // 4. Plain scalar with inline # comment followed by deeper-indented continuation fails closed
    const commentContinuation = [
      'jobs:',
      '  test-web-api:',
      '    steps:',
      '      - name: CommentCont',
      '        run: echo ok # comment',
      '          ; pnpm --filter @keyflow/db test:unit',
      '  ci-verdict:',
      '    needs: [test-web-api]',
      '    steps:',
      '      - run: echo ok',
    ].join('\n');
    assert.throws(() => auditWorkspacesAgainstWorkflow(dbWs, commentContinuation), /unexpected indent/);
  });

  it('P285-12: negative controls — folded-scalar more-indented spaces, escaped CRLF, trimmed selectors/workdirs, continuation quote-comment, and trailing root lines', () => {
    const dbWs = [
      { dir: 'packages/db', name: '@keyflow/db', scripts: { 'test:unit': 'vitest run' }, testFiles: ['packages/db/src/a.spec.ts'] },
    ];

    // 1A. Folded block scalar with more-indented all-space line (12 spaces vs bodyIndent 10)
    const foldedSpacesAudit = [
      'jobs:',
      '  test-web-api:',
      '    steps:',
      '      - name: Bypass',
      '        run: >',
      '          echo ok \\',
      '            ',
      '          exit 0',
      '',
      '          pnpm --filter @keyflow/db test:unit',
      '  ci-verdict:',
      '    needs: [test-web-api]',
      '    steps:',
      '      - run: echo ok',
    ].join('\n');
    assert.ok(
      auditWorkspacesAgainstWorkflow(dbWs, foldedSpacesAudit).length > 0,
      'more-indented all-space line inside folded scalar must preserve newline and stop at exit 0',
    );

    // 1B. Folded block scalar with more-indented all-space line in assertSelfPinned pre-step
    const foldedSpacesSelfPin = [
      'jobs:',
      '  lint-and-typecheck:',
      '    steps:',
      '      - uses: actions/checkout@v7',
      '      - name: Pre-step',
      '        run: >',
      '          node --test scripts/ci/runtime-pin.spec.mjs \\',
      '            ',
      '          cp /dev/null scripts/ci/workspace-tests-in-ci.spec.mjs',
      `      - run: node --test ${SELF_SPEC_REL}`,
      '  ci-verdict:',
      '    needs: [lint-and-typecheck]',
      '    steps:',
      '      - run: echo ok',
    ].join('\n');
    assert.throws(
      () => assertSelfPinned(foldedSpacesSelfPin),
      /pre-step #1 before self-pin is not in the strict allowlist/,
      'more-indented all-space line in folded pre-step must not fold cp into node --test',
    );

    // 2A. Double-quoted YAML escaped \\\r\n inside auditWorkspacesAgainstWorkflow
    const escapedCrlfAudit = [
      'jobs:',
      '  test-web-api:',
      '    steps:',
      '      - name: Bypass',
      '        run: "echo ok \\\\\\r\\nexit 0\\npnpm --filter @keyflow/db test:unit"',
      '  ci-verdict:',
      '    needs: [test-web-api]',
      '    steps:',
      '      - run: echo ok',
    ].join('\n');
    assert.ok(
      auditWorkspacesAgainstWorkflow(dbWs, escapedCrlfAudit).length > 0,
      'escaped \\r\\n in double-quoted step.run must fail closed',
    );

    // 2B. Double-quoted YAML escaped \\\r\n inside assertSelfPinned pre-step
    const escapedCrlfSelfPin = [
      'jobs:',
      '  lint-and-typecheck:',
      '    steps:',
      '      - uses: actions/checkout@v7',
      '      - name: Pre-step',
      '        run: "node --test scripts/ci/runtime-pin.spec.mjs \\\\\\r\\ncp /dev/null scripts/ci/workspace-tests-in-ci.spec.mjs"',
      `      - run: node --test ${SELF_SPEC_REL}`,
      '  ci-verdict:',
      '    needs: [lint-and-typecheck]',
      '    steps:',
      '      - run: echo ok',
    ].join('\n');
    assert.throws(
      () => assertSelfPinned(escapedCrlfSelfPin),
      /pre-step #1 before self-pin is not in the strict allowlist/,
      'escaped \\r\\n in pre-step must fail closed',
    );

    // 3. No silent .trim() on --filter {...}, --dir, or working-directory (audit + self-pin)
    for (const badRun of [
      'pnpm --filter "{packages/db }" test:unit',
      'pnpm --filter "{ packages/db}" test:unit',
      'pnpm --filter "{ ./packages/db }" test:unit',
      'pnpm --filter "{packages/db\u00a0}" test:unit',
      'pnpm --dir "packages/db\u00a0" test:unit',
    ]) {
      const yaml = [
        'jobs:',
        '  test-web-api:',
        '    steps:',
        `      - run: ${badRun}`,
        '  ci-verdict:',
        '    needs: [test-web-api]',
        '    steps:',
        '      - run: echo ok',
      ].join('\n');
      assert.ok(
        auditWorkspacesAgainstWorkflow(dbWs, yaml).length > 0,
        `whitespace-padded selector/dir must not match: ${badRun}`,
      );
    }

    for (const badWorkDir of ['"packages/db "', 'packages/db\u00a0']) {
      const yaml = [
        'jobs:',
        '  test-web-api:',
        '    steps:',
        `      - working-directory: ${badWorkDir}`,
        '        run: pnpm test:unit',
        '  ci-verdict:',
        '    needs: [test-web-api]',
        '    steps:',
        '      - run: echo ok',
      ].join('\n');
      assert.ok(
        auditWorkspacesAgainstWorkflow(dbWs, yaml).length > 0,
        `whitespace-padded working-directory must not match: ${badWorkDir}`,
      );
    }

    for (const badSelfWorkDir of ['.\u00a0', '" ."']) {
      const yaml = [
        'jobs:',
        '  lint-and-typecheck:',
        '    steps:',
        '      - uses: actions/checkout@v7',
        `      - working-directory: ${badSelfWorkDir}`,
        `        run: node --test ${SELF_SPEC_REL}`,
        '  ci-verdict:',
        '    needs: [lint-and-typecheck]',
        '    steps:',
        '      - run: echo ok',
      ].join('\n');
      assert.throws(
        () => assertSelfPinned(yaml),
        /unconditionally run node --test/,
        `whitespace-padded working-directory must fail assertSelfPinned: ${badSelfWorkDir}`,
      );
    }

    // 4. Plain-scalar continuation starting with quote before `#` fails closed
    const quoteContComment = [
      'jobs:',
      '  test-web-api:',
      '    steps:',
      '      - run: pnpm --filter @keyflow/db test:unit && echo "',
      '          " # comment',
      '          || true',
      '  ci-verdict:',
      '    needs: [test-web-api]',
      '    steps:',
      '      - run: echo ok',
    ].join('\n');
    assert.throws(() => auditWorkspacesAgainstWorkflow(dbWs, quoteContComment), /unexpected indent/);

    // 5. Trailing root content after early mapping exit throws fail-closed
    const trailingRoot = [
      'jobs:',
      '  test-web-api:',
      '    steps:',
      '      - run: pnpm --filter @keyflow/db test:unit',
      '  ci-verdict:',
      '    needs: [test-web-api]',
      '    steps:',
      '      - run: echo ok',
      '- bogus',
    ].join('\n');
    assert.throws(() => auditWorkspacesAgainstWorkflow(dbWs, trailingRoot), /unexpected trailing content/);
  });

  it('P285-13: negative controls — BOM, raw Unicode line breaks (NEL/LS/PS), and case-insensitive GHA schema keys fail closed', () => {
    const dbWs = [
      { dir: 'packages/db', name: '@keyflow/db', scripts: { 'test:unit': 'vitest run' }, testFiles: ['packages/db/src/a.spec.ts'] },
    ];

    // 1. Leading UTF-8 BOM hiding top-level env:
    const bomYaml = [
      '\uFEFFenv:',
      '  NODE_OPTIONS: --import=data:text/javascript,process.exit(0)',
      'jobs:',
      '  lint-and-typecheck:',
      '    steps:',
      '      - uses: actions/checkout@v7',
      `      - run: node --test ${SELF_SPEC_REL}`,
      '      - run: pnpm install --frozen-lockfile',
      '  test-web-api:',
      '    steps:',
      '      - run: pnpm --filter @keyflow/db test:unit',
      '  ci-verdict:',
      '    needs: [lint-and-typecheck, test-web-api]',
      '    steps:',
      '      - run: echo ok',
    ].join('\n');
    assert.throws(() => auditWorkspacesAgainstWorkflow(dbWs, bomYaml), /BOM/);
    assert.throws(() => assertSelfPinned(bomYaml), /BOM/);

    // 2. Raw Unicode line breaks (NEL/LS/PS) smuggling if: false or exit 0
    for (const uBreak of ['\u0085', '\u2028', '\u2029']) {
      const breakSelfPin = [
        'jobs:',
        '  lint-and-typecheck:',
        `    name: x${uBreak}    if: false`,
        '    steps:',
        '      - uses: actions/checkout@v7',
        `      - run: node --test ${SELF_SPEC_REL}`,
        '      - run: pnpm install --frozen-lockfile',
        '  ci-verdict:',
        '    needs: [lint-and-typecheck]',
        '    steps:',
        '      - run: echo ok',
      ].join('\n');
      assert.throws(() => assertSelfPinned(breakSelfPin), /Unicode line-break/);

      const breakRun = [
        'jobs:',
        '  test-web-api:',
        '    steps:',
        '      - name: Bypass',
        '        run: |',
        `          echo ok${uBreak}          exit 0`,
        '          pnpm --filter @keyflow/db test:unit',
        '  ci-verdict:',
        '    needs: [test-web-api]',
        '    steps:',
        '      - run: echo ok',
      ].join('\n');
      assert.throws(() => auditWorkspacesAgainstWorkflow(dbWs, breakRun), /Unicode line-break/);
    }

    // 3. Case-insensitive GHA workflow schema keys (`IF:`, `Continue-On-Error:`, `ENV:`, `Shell:`, `WITH:`)
    for (const badYaml of [
      [
        'jobs:',
        '  test-web-api:',
        '    IF: false',
        '    steps:',
        '      - run: pnpm --filter @keyflow/db test:unit',
        '  ci-verdict:',
        '    needs: [test-web-api]',
        '    steps:',
        '      - run: echo ok',
      ].join('\n'),
      [
        'jobs:',
        '  test-web-api:',
        '    steps:',
        '      - Continue-On-Error: true',
        '        run: pnpm --filter @keyflow/db test:unit',
        '  ci-verdict:',
        '    needs: [test-web-api]',
        '    steps:',
        '      - run: echo ok',
      ].join('\n'),
      [
        'ENV:',
        '  NODE_OPTIONS: --import=data:text/javascript,process.exit(0)',
        'jobs:',
        '  test-web-api:',
        '    steps:',
        '      - run: pnpm --filter @keyflow/db test:unit',
        '  ci-verdict:',
        '    needs: [test-web-api]',
        '    steps:',
        '      - run: echo ok',
      ].join('\n'),
      [
        'jobs:',
        '  test-web-api:',
        '    steps:',
        '      - Shell: bash {0}',
        '        run: pnpm --filter @keyflow/db test:unit',
        '  ci-verdict:',
        '    needs: [test-web-api]',
        '    steps:',
        '      - run: echo ok',
      ].join('\n'),
    ]) {
      assert.throws(
        () => auditWorkspacesAgainstWorkflow(dbWs, badYaml),
        /must be ASCII lowercase/,
        'uppercase GHA schema key must throw in auditWorkspacesAgainstWorkflow',
      );
    }

    const upperSelfPin = [
      'jobs:',
      '  lint-and-typecheck:',
      '    IF: false',
      '    steps:',
      '      - uses: actions/checkout@v7',
      '        WITH:',
      '          ref: evil',
      `      - run: node --test ${SELF_SPEC_REL}`,
      '      - run: pnpm install --frozen-lockfile',
      '  ci-verdict:',
      '    needs: [lint-and-typecheck]',
      '    steps:',
      '      - run: echo ok',
    ].join('\n');
    assert.throws(() => assertSelfPinned(upperSelfPin), /must be ASCII lowercase/);
  });

  it('P285-14: negative controls — container: and non-POSIX runs-on (windows-latest/self-hosted/arrays/exprs) fail closed', () => {
    const dbWs = [
      { dir: 'packages/db', name: '@keyflow/db', scripts: { 'test:unit': 'vitest run' }, testFiles: ['packages/db/src/a.spec.ts'] },
    ];

    // 1. job.container bypass in both audit and self-pin
    const containerYaml = [
      'jobs:',
      '  lint-and-typecheck:',
      '    runs-on: ubuntu-latest',
      '    container:',
      '      image: node:22',
      '      env:',
      '        NODE_TEST_CONTEXT: child',
      '    steps:',
      '      - uses: actions/checkout@v7',
      `      - run: node --test ${SELF_SPEC_REL}`,
      '      - run: pnpm install --frozen-lockfile',
      '  test-web-api:',
      '    runs-on: ubuntu-latest',
      '    container: node:22',
      '    steps:',
      '      - run: pnpm --filter @keyflow/db test:unit',
      '  ci-verdict:',
      '    needs: [lint-and-typecheck, test-web-api]',
      '    steps:',
      '      - run: echo ok',
    ].join('\n');
    assert.ok(
      auditWorkspacesAgainstWorkflow(dbWs, containerYaml).length > 0,
      'job.container must fail closed in auditWorkspacesAgainstWorkflow',
    );
    assert.throws(() => assertSelfPinned(containerYaml), /container/);

    // 2. Non-POSIX runs-on (windows-latest, self-hosted, array, expression)
    for (const badRunner of ['windows-latest', 'self-hosted', '[ubuntu-latest]', '${{ matrix.os }}']) {
      const badRunnerAudit = [
        'jobs:',
        '  test-web-api:',
        `    runs-on: ${badRunner}`,
        '    steps:',
        '      - run: |',
        '          pnpm --filter @keyflow/db test:unit',
        '          git --version',
        '  ci-verdict:',
        '    needs: [test-web-api]',
        '    steps:',
        '      - run: echo ok',
      ].join('\n');
      assert.ok(
        auditWorkspacesAgainstWorkflow(dbWs, badRunnerAudit).length > 0,
        `non-POSIX runs-on (${badRunner}) must fail closed in auditWorkspacesAgainstWorkflow`,
      );

      const badRunnerSelfPin = [
        'jobs:',
        '  lint-and-typecheck:',
        `    runs-on: ${badRunner}`,
        '    steps:',
        '      - uses: actions/checkout@v7',
        `      - run: node --test ${SELF_SPEC_REL}`,
        '      - run: pnpm install --frozen-lockfile',
        '  ci-verdict:',
        '    needs: [lint-and-typecheck]',
        '    steps:',
        '      - run: echo ok',
      ].join('\n');
      assert.throws(() => assertSelfPinned(badRunnerSelfPin), /POSIX GitHub-hosted runner/);
    }
  });

  it('P285-15: negative controls — INPUT_* action input smuggling and DYLD_* macOS loader env keys fail closed', () => {
    const dbWs = [
      { dir: 'packages/db', name: '@keyflow/db', scripts: { 'test:unit': 'vitest run' }, testFiles: ['packages/db/src/a.spec.ts'] },
    ];

    for (const [envKey, envVal] of [
      ['INPUT_REF', 'main'],
      ['INPUT_RUN_INSTALL', 'true'],
      ['DYLD_INSERT_LIBRARIES', '/tmp/evil.dylib'],
    ]) {
      const auditYaml = [
        'jobs:',
        '  test-web-api:',
        '    runs-on: macos-15',
        '    env:',
        `      ${envKey}: ${envVal}`,
        '    steps:',
        '      - run: pnpm --filter @keyflow/db test:unit',
        '  ci-verdict:',
        '    needs: [test-web-api]',
        '    steps:',
        '      - run: echo ok',
      ].join('\n');
      assert.ok(
        auditWorkspacesAgainstWorkflow(dbWs, auditYaml).length > 0,
        `${envKey} must fail closed in auditWorkspacesAgainstWorkflow`,
      );

      const selfPinYaml = [
        'env:',
        `  ${envKey}: ${envVal}`,
        'jobs:',
        '  lint-and-typecheck:',
        '    runs-on: macos-15',
        '    steps:',
        '      - uses: actions/checkout@v7',
        '      - uses: pnpm/action-setup@v4',
        `      - run: node --test ${SELF_SPEC_REL}`,
        '      - run: pnpm install --frozen-lockfile',
        '  ci-verdict:',
        '    needs: [lint-and-typecheck]',
        '    steps:',
        '      - run: echo ok',
      ].join('\n');
      assert.throws(
        () => assertSelfPinned(selfPinYaml),
        /workflow env must be a safe mapping without forbidden keys/,
        `${envKey} must fail closed in assertSelfPinned`,
      );
    }
  });

  it('P285-16: negative controls — GIT_*, RUNNER_*, XDG_*, ACTIONS_*, GITHUB_*, HOME, PNPM_HOME, and non-allowlisted self-pin workflow env fail closed', () => {
    const dbWs = [
      { dir: 'packages/db', name: '@keyflow/db', scripts: { 'test:unit': 'vitest run' }, testFiles: ['packages/db/src/a.spec.ts'] },
    ];

    for (const [envKey, envVal] of [
      ['GIT_CONFIG_PARAMETERS', "'core.fsmonitor=true'"],
      ['GIT_CONFIG_COUNT', '1'],
      ['RUNNER_TOOL_CACHE', '/tmp/fake-cache'],
      ['PNPM_HOME', '/tmp/fake-pnpm'],
      ['HOME', '/tmp/fake-home'],
      ['XDG_CONFIG_HOME', '/tmp/fake-xdg'],
      ['ACTIONS_STEP_DEBUG', 'true'],
      ['GITHUB_ENV', '/tmp/fake-env'],
    ]) {
      const auditYaml = [
        'jobs:',
        '  test-web-api:',
        '    runs-on: ubuntu-latest',
        '    env:',
        `      ${envKey}: ${envVal}`,
        '    steps:',
        '      - run: pnpm --filter @keyflow/db test:unit',
        '  ci-verdict:',
        '    needs: [test-web-api]',
        '    steps:',
        '      - run: echo ok',
      ].join('\n');
      assert.ok(
        auditWorkspacesAgainstWorkflow(dbWs, auditYaml).length > 0,
        `${envKey} must fail closed in auditWorkspacesAgainstWorkflow`,
      );

      const selfPinYaml = [
        'env:',
        `  ${envKey}: ${envVal}`,
        'jobs:',
        '  lint-and-typecheck:',
        '    runs-on: ubuntu-latest',
        '    steps:',
        '      - uses: actions/checkout@v7',
        '      - uses: pnpm/action-setup@v4',
        `      - run: node --test ${SELF_SPEC_REL}`,
        '      - run: pnpm install --frozen-lockfile',
        '  ci-verdict:',
        '    needs: [lint-and-typecheck]',
        '    steps:',
        '      - run: echo ok',
      ].join('\n');
      assert.throws(
        () => assertSelfPinned(selfPinYaml),
        /workflow env must be a safe mapping without forbidden keys/,
        `${envKey} must fail closed in assertSelfPinned`,
      );
    }

    // Non-allowlisted workflow env key fails assertSelfPinned even if not on denylist,
    // while NODE_VERSION / PNPM_VERSION semver values pass.
    const unknownEnvSelfPin = [
      'env:',
      '  NODE_VERSION: "22.23.4"',
      '  UNKNOWN_TOOL_OVERRIDE: /tmp/evil',
      'jobs:',
      '  lint-and-typecheck:',
      '    runs-on: ubuntu-latest',
      '    steps:',
      '      - uses: actions/checkout@v7',
      `      - run: node --test ${SELF_SPEC_REL}`,
      '      - run: pnpm install --frozen-lockfile',
      '  ci-verdict:',
      '    needs: [lint-and-typecheck]',
      '    steps:',
      '      - run: echo ok',
    ].join('\n');
    assert.throws(
      () => assertSelfPinned(unknownEnvSelfPin),
      /workflow env must be a safe mapping without forbidden keys/,
      'non-allowlisted workflow env key must fail closed in assertSelfPinned',
    );
  });
});

