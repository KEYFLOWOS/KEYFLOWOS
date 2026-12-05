/**
 * Script-spec census (RR-SCRIPT-SPECS-IN-CI, owner rulings D-261 and D-262;
 * the "configured but not run" half of REC-ANTI-FAKE-GREEN).
 *
 * The repository carries node:test specs outside apps/ and packages/: the
 * control-plane tests, the security scanner contracts, the launch and deploy
 * contracts, the Node runtime pin, and the agent-memory layer's tests
 * (D-253). A spec gates nothing unless a workflow runs it, and nothing stopped
 * a spec from being added, passing locally and never running in CI. At main
 * 2c4e4bf2 that was true of three: scripts/agent-memory/tests/lib.spec.mjs,
 * scripts/intelligence/open_pr_inventory.spec.mjs and
 * scripts/agent-control/research/tests/compile-context.spec.mjs. Each passed
 * locally; a regression in status.mjs or bundle.mjs merged green.
 *
 * What it holds:
 *   1. Every tracked *.spec.mjs outside apps/ and packages/ (git ls-files) is
 *      named by a `node --test` run line in some .github/workflows/*.yml, as
 *      an exact file or as a `<dir>/*.spec.mjs` glob over its own directory,
 *      or is in EXEMPT with a one-line reason.
 *   2. Every EXEMPT entry still names a tracked file (a stale entry fails),
 *      and none of them is also run by a workflow (a needless entry fails).
 *   3. This census itself runs in ci-cd.yml's lint-and-typecheck job before
 *      `pnpm install`: it, and the specs it brought into CI, need no
 *      dependencies, and a step that moves behind install or out of the job
 *      every other job `needs:` stops gating.
 *
 * What does not count as running a spec (each is a recorded CI trap, see the
 * comments at ci-cd.yml "Verify launch health contract" and "Security scanner
 * contracts"):
 *   - a bare directory (`node --test scripts/x/`): runs zero specs and passes
 *     on Node 20, and fails to start on Node 22 (ci-cd.yml, security step);
 *   - a `<dir>/*.spec.mjs` glob for a file in a subdirectory of <dir>: the
 *     shell expands one level (this is how compile-context.spec.mjs under
 *     research/tests/ escaped `scripts/agent-control/tests/*.spec.mjs`);
 *   - a `**` glob: bash without globstar reads `**` as `*`;
 *   - a `node --test` line inside a YAML or shell comment, or text that only
 *     mentions one (`echo "node --test ..."`, a here-doc body whose line does
 *     not start with `node`): the command word of the simple command must be
 *     `node`. Residual limit of a line-based reader: a `node --test` line on a
 *     line of its own inside a here-doc or inside `if false; then ... fi`, or
 *     after `true ||`, is credited;
 *   - `time` anywhere but the first word of a pipeline (`CI=1 time node`,
 *     `timeout 5 time node`, `true | time node`): there it is the external
 *     program, present on some runners and not others, so it is refused;
 *   - a Node flag with its value in a separate token before `--test`
 *     (`node --import ./setup.mjs --test f`): names nothing, so CI fails
 *     loudly; write `--import=./setup.mjs`;
 *   - an indirection through a package.json script: the workflow line itself
 *     must name the file, so a reader can see what CI runs.
 *
 * Reading is line-based, as scripts/ci/runtime-pin.spec.mjs reads workflows:
 * no YAML parser, no dependency, so it runs before `pnpm install`. Each rule
 * is also checked against fixtures below (negative controls), so the census
 * cannot pass vacuously.
 */
import { before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const WORKFLOWS = path.join('.github', 'workflows');
const SELF = 'scripts/ci/script-specs-in-ci.spec.mjs';
const CENSUS_JOB = 'lint-and-typecheck';

/**
 * Specs that no workflow runs, each with the reason. Keep this list short and
 * every entry dated or ruled: an entry is a decision that a spec is not a gate.
 */
export const EXEMPT = Object.freeze({
  'docs/intelligence/sessions/2026-10-17-h1-review-and-continuation/proof/regression-expectations.spec.mjs':
    'Dated session proof under docs/intelligence: a historical record (D-141), written to FAIL against PR #179, not a gate.',
});

// ---------------------------------------------------------------------------
// Inputs

/** Tracked *.spec.mjs outside apps/ and packages/, repo-relative with forward slashes. */
export function trackedScriptSpecs(root = ROOT) {
  const res = spawnSync('git', ['ls-files', '-z', '--', '*.spec.mjs'], { cwd: root, encoding: 'utf8' });
  assert.equal(res.status, 0, `git ls-files failed: ${res.stderr}`);
  return res.stdout
    .split('\0')
    .filter(Boolean)
    .map((f) => f.replace(/\\/g, '/'))
    .filter((f) => !/^(?:apps|packages)\//.test(f))
    .sort();
}

/** Every workflow file as { name: source }, sorted by name. */
export function workflowSources(root = ROOT) {
  const dir = path.join(root, WORKFLOWS);
  return Object.fromEntries(
    fs
      .readdirSync(dir)
      .filter((f) => /\.ya?ml$/.test(f))
      .sort()
      .map((f) => [f, fs.readFileSync(path.join(dir, f), 'utf8')]),
  );
}

// ---------------------------------------------------------------------------
// Workflow reading (line-based, as runtime-pin.spec.mjs does)

const indentOf = (line) => line.length - line.trimStart().length;
/** Comment lines read as empty, so a commented-out run line neither counts nor fails. */
const codeLines = (source) => source.split(/\r?\n/).map((line) => (/^\s*#/.test(line) ? '' : line));

/** The shell text of every `run:` (inline, block scalar or flow mapping), one entry per run. */
export function runCommands(source) {
  const lines = codeLines(source);
  const out = [];
  for (let i = 0; i < lines.length; i += 1) {
    const m = /^(\s*(?:- )?)run:[ \t]*(.*)$/.exec(lines[i]) || /[{,]\s*run:[ \t]*()(.*)$/.exec(lines[i]);
    if (!m) continue;
    if (m[2] && !/^[|>][+-]?\s*$/.test(m[2])) {
      out.push({ line: i + 1, text: m[2].replace(/\s*[},]\s*$/, '') });
      continue;
    }
    const keyIndent = m[1].length;
    const block = [];
    let j = i + 1;
    for (; j < lines.length && (lines[j].trim() === '' || indentOf(lines[j]) > keyIndent); j += 1) {
      block.push(lines[j]);
    }
    out.push({ line: i + 1, text: block.join('\n') });
    i = j - 1; // the block's lines are shell text, read once: a `run:` inside a here-doc is not a second step
  }
  return out;
}

const unquote = (t) => t.replace(/^(['"])(.*)\1$/, '$2');
const normalise = (t) => unquote(t).replace(/^\.\//, '').replace(/\\/g, '/');

/**
 * Leading tokens read past before the command word, in any order and nesting:
 * `pnpm exec node`, `timeout <n> node`, `time node`. Not `nice`: its `-n 10`
 * form would leave `-n` as the command word, so a nice'd run fails closed.
 * `time` is the shell keyword only as the first word of the pipeline (`headOnly`):
 * after an assignment or another wrapper it is an external program, which would
 * exec a following `CI=1` as a program, so there it stays the command word.
 * Only the keyword reads `CI=1 node` after it (`envAfter`); timeout and pnpm exec
 * exec their next word.
 */
const WRAPPERS = [
  { tokens: [/^pnpm$/, /^exec$/], envAfter: false, headOnly: false },
  { tokens: [/^timeout$/, /^\S+$/], envAfter: false, headOnly: false },
  { tokens: [/^time$/], envAfter: true, headOnly: true },
];
const ENV_ASSIGNMENT = /^[A-Za-z_][A-Za-z0-9_]*=/;

/**
 * The patterns each `node --test` invocation in `shell` names: tokens after
 * `--test` that are not flags, up to the end of the simple command. Line
 * continuations are joined and inline `#` comments dropped first (a comment
 * may hold a separator; a `#` inside quotes is also read as one, which fails
 * closed). `node` must be the command word of its simple command (after env
 * assignments and the wrappers above, nested in any order except that `time`
 * counts only as the first word, and env assignments only where the shell
 * reads them), so `echo "node --test x"` and a here-doc line are not runs. Node
 * flags before `--test` are read past only in `--flag=value` form: a value
 * in its own token (`--import ./setup.mjs`) makes the line name nothing,
 * which fails closed. Every pattern token is returned, bare directories
 * included, so the caller decides what counts.
 */
export function nodeTestPatterns(shell) {
  const joined = shell.replace(/\\\r?\n\s*/g, ' ');
  // A comment runs from a `#` at the start of a word (after whitespace or a separator) to the end of its
  // physical line, separators included. Quotes are not parsed: a quoted `#` also ends the line for this reader,
  // which can only refuse credit (the spec is then reported unrun), never grant it.
  const uncommented = joined
    .split(/\r?\n/)
    .map((line) => line.replace(/(^|[\s;&|()])#.*$/, '$1'))
    .join('\n');
  const patterns = [];
  // A command followed by background `&`, `||` (e.g. `cmd && true || true`), or piped into a later command
  // (`| cat`) can swallow a non-zero exit status, so only the final segment after `&`, the final `||` branch
  // (split on `&&` inside it — `&&` and `||` have equal left-to-right precedence in bash), and the final
  // pipeline stage are credited.
  const commands = uncommented
    .split(/\r?\n|;/)
    .flatMap((stmt) => {
      const bgParts = stmt.split(/(?<![&><|])&(?![&>])/);
      const foreground = bgParts[bgParts.length - 1];
      const orBranches = foreground.split('||');
      const finalOrBranch = orBranches[orBranches.length - 1];
      return finalOrBranch.split('&&').map((pipeline) => {
        const stages = pipeline.split('|');
        return { command: stages[stages.length - 1], head: stages.length === 1 };
      });
    });
  for (const { command, head: atHead } of commands) {
    let tokens = command.trim().split(/\s+/).filter(Boolean);
    let head = atHead; // still at the first word of the pipeline: nothing but the keyword `time` read so far
    const stripEnv = () => {
      while (tokens.length && ENV_ASSIGNMENT.test(tokens[0])) {
        tokens.shift();
        head = false;
      }
    };
    stripEnv();
    for (let stripped = true; stripped; ) {
      stripped = false;
      for (const wrapper of WRAPPERS) {
        if (wrapper.headOnly && !head) continue;
        if (wrapper.tokens.every((re, k) => re.test(tokens[k] ?? ''))) {
          tokens = tokens.slice(wrapper.tokens.length);
          stripped = true;
          if (!wrapper.headOnly) head = false;
          if (wrapper.envAfter) stripEnv();
        }
      }
    }
    if (tokens[0] !== 'node') continue;
    const test = tokens.indexOf('--test');
    if (test < 0 || tokens.slice(1, test).some((t) => !t.startsWith('-'))) continue;
    for (const t of tokens.slice(test + 1)) {
      if (!t.startsWith('-') && !/^(?:\d*[<>]|&>)/.test(t)) patterns.push(normalise(t));
    }
  }
  return patterns;
}

/**
 * Whether `pattern` runs `spec`: an exact file, or `<dir>/*.spec.mjs` where
 * <dir> is exactly the spec's directory. A bare directory, a `**`, or any
 * other wildcard does not count.
 */
export function patternRuns(pattern, spec) {
  if (pattern.includes('**')) return false;
  if (!pattern.includes('*')) return pattern === spec;
  const m = /^(.*)\/\*\.spec\.mjs$/.exec(pattern);
  if (!m) return false;
  return path.posix.dirname(spec) === m[1];
}

const REQUIRED_GATING_WORKFLOWS = Object.freeze(new Set(['ci-cd.yml', 'agent-control-worker-proof.yml']));

const stripInlineComment = (v) => v.replace(/(^|\s)#.*$/, '').trim();
const isAlwaysExpr = (expr) => /^(?:\$\{\{\s*)?always\(\)(?:\s*\}\})?$/.test(expr);
const isNotCancelledExpr = (expr) => /^(?:\$\{\{\s*)?!cancelled\(\)(?:\s*\}\})?$/.test(expr);
const isGateRunTrueExpr = (expr) =>
  /^(?:\$\{\{\s*)?needs\.gate\.outputs\.run\s*==\s*['"]true['"](?:\s*\}\})?$/.test(expr);

/** Return null if a single YAML scalar token uses block-scalar indicators, escapes, anchors/tags, or malformed quotes. */
function parseSimpleYamlScalar(raw) {
  const t = raw.trim();
  if (!t) return null;
  if (t.startsWith('"')) {
    const m = /^"([^"\\]*)"(?:\s+#.*)?$/.exec(t);
    return m ? m[1] : null;
  }
  if (t.startsWith("'")) {
    const m = /^'([^']*)'(?:\s+#.*)?$/.exec(t);
    return m ? m[1] : null;
  }
  const s = stripInlineComment(t);
  if (!s || /^[|>!&*%@`{}\[\],'"]/.test(s) || /["'\\{}\[\]#\s]/.test(s)) return null;
  return s;
}

/** True if the next non-empty line after `idx` is indented deeper than `baseIndent`. */
function hasIndentedContinuation(lines, idx, baseIndent) {
  for (let j = idx + 1; j < lines.length; j += 1) {
    if (lines[j].trim() === '') continue;
    return indentOf(lines[j]) > baseIndent;
  }
  return false;
}

/** Parse an inline `[a, b]` or block `- a` list for a YAML key at `keyIdx` with `keyIndent`. */
function parseYamlList(lines, keyIdx, keyIndent) {
  const rawRest = lines[keyIdx].replace(/^[^:]*:/, '').trim();
  if (rawRest.startsWith('[')) {
    if (hasIndentedContinuation(lines, keyIdx, keyIndent)) return null;
    const fm = /^\[([^\[\]#]*)\](?:\s+#.*)?$/.exec(rawRest);
    if (!fm) return null;
    const items = [];
    for (const part of fm[1].split(',')) {
      const trimmed = part.trim();
      if (!trimmed) continue;
      const val = parseSimpleYamlScalar(trimmed);
      if (val === null) return null;
      items.push(val);
    }
    return items;
  }
  const rawAfterColon = stripInlineComment(rawRest);
  if (rawAfterColon) {
    if (hasIndentedContinuation(lines, keyIdx, keyIndent)) return null;
    const val = parseSimpleYamlScalar(rawRest);
    return val === null ? null : [val];
  }
  const items = [];
  let itemIndent = -1;
  for (let j = keyIdx + 1; j < lines.length; j += 1) {
    const line = lines[j];
    if (line.trim() === '') continue;
    const ind = indentOf(line);
    if (ind <= keyIndent) break;
    if (itemIndent < 0) itemIndent = ind;
    if (ind !== itemIndent) return null;
    const item = /^\s*-\s+(.+?)\s*$/.exec(line);
    if (!item) return null;
    const val = parseSimpleYamlScalar(item[1]);
    if (val === null) return null;
    items.push(val);
  }
  return items;
}

/**
 * Parse a job-level `needs:` (single value, flow array, or block sequence) from
 * a job's code lines.
 */
function parseJobNeeds(jobLinesArr) {
  for (let i = 0; i < jobLinesArr.length; i += 1) {
    if (!/^ {4}needs:(?:[ \t]|$)/.test(jobLinesArr[i])) continue;
    return parseYamlList(jobLinesArr, i, 4) ?? [];
  }
  return [];
}

/**
 * True iff the workflow triggers unconditionally on `pull_request` (covering
 * `main` and opened/synchronize/reopened without path/branch-ignore filters or
 * inline flow filters) AND on `merge_group`.
 */
export function workflowIsGating(source) {
  const lines = codeLines(source);
  const onIdx = lines.findIndex((l) => /^on:[ \t]*/.test(l));
  if (onIdx < 0) return false;
  const inline = stripInlineComment(lines[onIdx].replace(/^on:[ \t]*/, ''));
  if (inline) {
    if (!inline.startsWith('[') || !inline.endsWith(']')) return false;
    const tokens = inline
      .slice(1, -1)
      .split(',')
      .map((s) => s.trim().replace(/^['"]|['"]$/g, ''));
    return tokens.includes('pull_request') && tokens.includes('merge_group');
  }
  let end = onIdx + 1;
  while (end < lines.length && (lines[end].trim() === '' || indentOf(lines[end]) > 0)) end += 1;
  const onLines = lines.slice(onIdx + 1, end);

  const nonEmptyIndents = onLines.filter((l) => l.trim() !== '').map(indentOf);
  if (nonEmptyIndents.length === 0) return false;
  const triggerIndent = Math.min(...nonEmptyIndents);

  let prIdx = -1;
  let mgIdx = -1;
  for (let i = 0; i < onLines.length; i += 1) {
    const l = onLines[i];
    if (l.trim() === '' || indentOf(l) !== triggerIndent) continue;
    if (/^\s*pull_request(?::|$)/.test(l)) prIdx = i;
    if (/^\s*merge_group(?::|$)/.test(l)) mgIdx = i;
  }
  if (prIdx < 0 || mgIdx < 0) return false;

  // Validate pull_request trigger value and subkeys (whitelist only `branches` and `types`, handling quoted keys)
  const prRest = stripInlineComment(onLines[prIdx].replace(/^\s*pull_request:?/, ''));
  if (prRest && prRest !== '{}') return false;
  let prSubIndent = -1;
  for (let i = prIdx + 1; i < onLines.length; i += 1) {
    const l = onLines[i];
    if (l.trim() === '') continue;
    const ind = indentOf(l);
    if (ind <= triggerIndent) break;
    if (prSubIndent < 0) prSubIndent = ind;
    if (ind > prSubIndent) continue;
    const keyM = /^\s*(?:['"]([A-Za-z_][\w-]*)['"]|([A-Za-z_][\w-]*)):/.exec(l);
    if (!keyM) return false;
    const key = keyM[1] ?? keyM[2];
    if (key === 'branches') {
      const branches = parseYamlList(onLines, i, ind);
      if (
        !branches ||
        branches.some((b) => b.startsWith('!')) ||
        (!branches.includes('main') && !branches.includes('*') && !branches.includes('**'))
      ) {
        return false;
      }
    } else if (key === 'types') {
      const types = parseYamlList(onLines, i, ind);
      if (!types || !['opened', 'synchronize', 'reopened'].every((t) => types.includes(t))) {
        return false;
      }
    } else {
      return false;
    }
  }

  // Validate merge_group trigger value and subkeys (whitelist only `types`, handling quoted keys)
  const mgRest = stripInlineComment(onLines[mgIdx].replace(/^\s*merge_group:?/, ''));
  if (mgRest && mgRest !== '{}') return false;
  let mgSubIndent = -1;
  for (let i = mgIdx + 1; i < onLines.length; i += 1) {
    const l = onLines[i];
    if (l.trim() === '') continue;
    const ind = indentOf(l);
    if (ind <= triggerIndent) break;
    if (mgSubIndent < 0) mgSubIndent = ind;
    if (ind > mgSubIndent) continue;
    const keyM = /^\s*(?:['"]([A-Za-z_][\w-]*)['"]|([A-Za-z_][\w-]*)):/.exec(l);
    if (!keyM) return false;
    const key = keyM[1] ?? keyM[2];
    if (key === 'types') {
      const types = parseYamlList(onLines, i, ind);
      if (!types || !types.includes('checks_requested')) return false;
    } else {
      return false;
    }
  }

  return true;
}

/** Parse top-level jobs under `jobs:` with gating metadata. */
export function parseWorkflowJobs(source) {
  const lines = codeLines(source);
  const jobsIdx = lines.findIndex((l) => /^jobs:(?:\s+#.*)?\s*$/.test(l));
  if (jobsIdx < 0) return [];
  const jobs = [];
  for (let i = jobsIdx + 1; i < lines.length; i += 1) {
    const m = /^ {2}([A-Za-z_][\w-]*):(?:\s+#.*)?\s*$/.exec(lines[i]);
    if (!m) {
      if (lines[i].trim() !== '' && indentOf(lines[i]) === 0) break;
      continue;
    }
    const id = m[1];
    let end = i + 1;
    while (
      end < lines.length &&
      !/^ {2}[A-Za-z_][\w-]*:(?:\s+#.*)?\s*$/.test(lines[end]) &&
      !(lines[end].trim() !== '' && indentOf(lines[end]) === 0)
    ) {
      end += 1;
    }
    const block = lines.slice(i, end);
    let continueOnError = false;
    const ifExprs = [];
    for (let k = 1; k < block.length; k += 1) {
      const l = block[k];
      if (l.trim() !== '' && indentOf(l) === 4) {
        if (!/^ {4}(?:['"]([A-Za-z_][\w-]*)['"]|([A-Za-z_][\w-]*)):[ \t]*(.*)$/.test(l)) {
          continueOnError = true;
          continue;
        }
      }
      if (/^ {4}(?:['"]continue-on-error['"]|continue-on-error):/.test(l)) {
        const val = stripInlineComment(l.replace(/^ {4}(?:['"]continue-on-error['"]|continue-on-error):/, ''));
        if (val !== 'false' || hasIndentedContinuation(block, k, 4)) continueOnError = true;
      } else if (/^ {4}(?:['"]if['"]|if):/.test(l)) {
        if (hasIndentedContinuation(block, k, 4)) continueOnError = true;
        ifExprs.push(stripInlineComment(l.replace(/^ {4}(?:['"]if['"]|if):/, '')));
      }
    }
    const needs = parseJobNeeds(block);
    jobs.push({ id, startLine: i, lines: block, continueOnError, ifExprs, needs });
    i = end - 1;
  }
  return jobs;
}

/** True when a YAML value starts a multi-line quoted scalar or uses YAML tags/anchors/flow indicators. */
function hasUnclosedQuoteOrYamlProp(raw, allowBangExpr = false) {
  const t = raw.trim();
  if (!t) return false;
  if (t.startsWith('"')) return !/^"(?:[^"\\]|\\.)*"(?:\s+#.*)?$/.test(t);
  if (t.startsWith("'")) return !/^'(?:[^']|'')*'(?:\s+#.*)?$/.test(t);
  if (/^[&*{\[]/.test(t)) return true;
  if (t.startsWith('!') && !(allowBangExpr && isNotCancelledExpr(stripInlineComment(t)))) return true;
  return false;
}

/** Extract non-swallowed, non-conditionally-skipped run commands from a job block. */
function gatingRunCommandsForJob(job) {
  const stepsIdx = job.lines.findIndex((l) => /^ {4}steps:(?:\s+#.*)?\s*$/.test(l));
  if (stepsIdx < 0) return [];
  const stepBlocks = [];
  let cur = null;
  for (let i = stepsIdx + 1; i < job.lines.length; i += 1) {
    const l = job.lines[i];
    if (l.trim() !== '' && indentOf(l) <= 4) break;
    if (/^ {6}-(?: |$)/.test(l)) {
      if (cur) stepBlocks.push(cur);
      cur = { startOffset: i, lines: [l] };
    } else if (cur) {
      cur.lines.push(l);
    }
  }
  if (cur) stepBlocks.push(cur);

  const runs = [];
  for (const step of stepBlocks) {
    const first = step.lines[0];
    // Handle single-line flow-mapping step: `- { name: flow, run: ... }`.
    // Multi-line flow mappings, quotes, backslashes, nested braces/brackets, comments, or malformed entries fail closed.
    if (/^ {6}-\s*\{/.test(first)) {
      const nonEmptyLines = step.lines.filter((l) => l.trim() !== '');
      if (nonEmptyLines.length !== 1) continue;
      const flowM = /^ {6}-\s*\{([^}]*)\}\s*(?:#.*)?$/.exec(first);
      if (!flowM) continue;
      const inner = flowM[1];
      if (/['"\\{}\[\]#]/.test(inner)) continue;
      let rejected = false;
      const flowRuns = [];
      for (const rawEntry of inner.split(',')) {
        const entry = rawEntry.trim();
        if (!entry) continue;
        const kvM = /^([A-Za-z_][\w-]*)\s*:\s*(.*)$/.exec(entry);
        if (!kvM) {
          rejected = true;
          break;
        }
        const [, key, rawVal] = kvM;
        const val = rawVal.trim();
        if (key === 'continue-on-error') {
          if (val !== 'false') {
            rejected = true;
            break;
          }
        } else if (key === 'if') {
          if (!isNotCancelledExpr(val)) {
            rejected = true;
            break;
          }
        } else if (key === 'run') {
          flowRuns.push({ line: job.startLine + step.startOffset + 1, text: val });
        }
      }
      if (!rejected) runs.push(...flowRuns);
      continue;
    }

    // Block-mapping step: dynamically derive `stepKeyIndent` from the first key line
    // (handles `- key:`, `-   key:`, and `-\n  key:`), skip non-run block scalars,
    // fail closed on folded `run: >`, multi-line plain-scalar continuations, and YAML tags/anchors.
    let stepKeyIndent = -1;
    let rejected = false;
    const stepRuns = [];
    for (let k = 0; k < step.lines.length; k += 1) {
      const rawLine = step.lines[k];
      if (rawLine.trim() === '') continue;
      // Normalize the leading `- ` on line 0 into spaces of identical width so indent matches sibling keys.
      const lineForKey = k === 0 ? rawLine.replace(/^( {6})-/, '$1 ') : rawLine;
      if (lineForKey.trim() === '') continue;
      const ind = indentOf(lineForKey);
      if (stepKeyIndent < 0) stepKeyIndent = ind;
      if (ind !== stepKeyIndent) continue;
      const keyM = /^\s*(?:['"]([A-Za-z_][\w-]*)['"]|([A-Za-z_][\w-]*)):[ \t]*(.*)$/.exec(lineForKey);
      if (!keyM) {
        rejected = true;
        break;
      }
      const key = keyM[1] ?? keyM[2];
      const rawRest = keyM[3];
      // Reject unclosed multi-line quoted scalars and YAML tags/anchors/flow indicators whose continuation could spoof `run:`.
      if (hasUnclosedQuoteOrYamlProp(rawRest, key === 'if')) {
        rejected = true;
        break;
      }
      const val = stripInlineComment(rawRest);
      if (key === 'continue-on-error') {
        if (val !== 'false') {
          rejected = true;
          break;
        }
      } else if (key === 'if') {
        if (!isNotCancelledExpr(val)) {
          rejected = true;
          break;
        }
      }

      if (/^[|>][+-]?$/.test(val) || val === '') {
        const block = [];
        let j = k + 1;
        for (; j < step.lines.length && (step.lines[j].trim() === '' || indentOf(step.lines[j]) > stepKeyIndent); j += 1) {
          block.push(step.lines[j]);
        }
        if (val === '') {
          // For nested mappings (e.g. `env:` / `with:`), reject unclosed quoted scalars or YAML props inside the block.
          for (const bl of block) {
            if (bl.trim() === '') continue;
            const colonIdx = bl.indexOf(':');
            const nestedVal = colonIdx >= 0 ? bl.slice(colonIdx + 1) : '';
            if (hasUnclosedQuoteOrYamlProp(bl) || hasUnclosedQuoteOrYamlProp(nestedVal)) {
              rejected = true;
              break;
            }
          }
          if (rejected) break;
        }
        // Only credit literal block scalars (`|`, `|-`, `|+`) for `run:`; folded scalars (`>`) join lines with spaces
        // so a trailing `|| true` / `| cat` / `&` on the next line would swallow exit status.
        if (key === 'run' && /^\|[+-]?$/.test(val)) {
          stepRuns.push({ line: job.startLine + step.startOffset + k + 1, text: block.join('\n') });
        }
        k = j - 1;
      } else {
        // Non-block-scalar step value: fail closed if an indented continuation line follows (multi-line plain scalar).
        if (hasIndentedContinuation(step.lines, k, stepKeyIndent)) {
          rejected = true;
          break;
        }
        if (key === 'run') {
          stepRuns.push({ line: job.startLine + step.startOffset + k + 1, text: rawRest });
        }
      }
    }
    if (!rejected) runs.push(...stepRuns);
  }
  return runs;
}

/**
 * Return the gating job blocks in a workflow that may credit script specs:
 *   - Workflow name must be in REQUIRED_GATING_WORKFLOWS (`ci-cd.yml` or
 *     `agent-control-worker-proof.yml`) and trigger unconditionally on both
 *     `pull_request` (including `main`) and `merge_group`.
 *   - `agent-control-worker-proof.yml`: `windows` aggregator must have no
 *     `continue-on-error`, `if: always()` (or none), and need `gate`, `suites`,
 *     `negative-controls`; `portable`/`gate` must be unconditional; `suites`
 *     must need `gate` and carry `if: needs.gate.outputs.run == 'true'`.
 *   - `ci-cd.yml`: `ci-verdict` must have no `continue-on-error` and `if: always()`
 *     (or none); ONLY jobs listed in `ci-verdict.needs` with no job-level
 *     `continue-on-error` and no job-level `if:` are credited.
 */
export function gatingJobsForWorkflow(name, source) {
  if (!REQUIRED_GATING_WORKFLOWS.has(name)) return [];
  if (!workflowIsGating(source)) return [];
  const jobs = parseWorkflowJobs(source);
  const byId = new Map(jobs.map((j) => [j.id, j]));

  if (name === 'agent-control-worker-proof.yml') {
    const win = byId.get('windows');
    if (!win || win.continueOnError || !win.ifExprs.every(isAlwaysExpr)) return [];
    const winNeeds = new Set(win.needs);
    if (!winNeeds.has('gate') || !winNeeds.has('suites') || !winNeeds.has('negative-controls')) return [];
    return jobs.filter((j) => {
      if (j.continueOnError) return false;
      if (j.id === 'portable' || j.id === 'gate') return j.ifExprs.length === 0;
      if (j.id === 'suites') {
        return j.needs.includes('gate') && j.ifExprs.length === 1 && isGateRunTrueExpr(j.ifExprs[0]);
      }
      return false;
    });
  }

  const verdict = byId.get('ci-verdict');
  if (!verdict || verdict.continueOnError || !verdict.ifExprs.every(isAlwaysExpr)) return [];
  const needed = new Set(verdict.needs);
  return jobs.filter((j) => needed.has(j.id) && !j.continueOnError && j.ifExprs.length === 0);
}

/** For each spec: the `<workflow>:<line>` gating run lines that run it (empty when none). */
export function coverage(specs, sources) {
  const named = [];
  for (const [name, source] of Object.entries(sources)) {
    for (const job of gatingJobsForWorkflow(name, source)) {
      for (const run of gatingRunCommandsForJob(job)) {
        for (const pattern of nodeTestPatterns(run.text)) {
          named.push({ pattern, where: `${name}:${run.line}` });
        }
      }
    }
  }
  return Object.fromEntries(
    specs.map((spec) => [spec, named.filter((n) => patternRuns(n.pattern, spec)).map((n) => n.where)]),
  );
}

/** The census: problems is empty when every spec is run by a gating job or exempt and EXEMPT is honest. */
export function census(specs, sources, exempt = EXEMPT) {
  const covered = coverage(specs, sources);
  const problems = [];
  for (const spec of specs) {
    if (covered[spec].length) continue;
    if (spec in exempt) continue;
    problems.push(`${spec}: run by no gating workflow job (no gating node --test line names it or <its dir>/*.spec.mjs)`);
  }
  for (const [spec, reason] of Object.entries(exempt)) {
    if (!reason || !reason.trim()) problems.push(`EXEMPT ${spec}: no reason`);
    if (!specs.includes(spec)) problems.push(`EXEMPT ${spec}: not a tracked spec (stale entry; remove it)`);
    else if (covered[spec].length) problems.push(`EXEMPT ${spec}: run by ${covered[spec].join(', ')} (needless entry; remove it)`);
  }
  return { covered, problems };
}

/** The top-level job's line range [start, end) under `jobs:`, or null. */
export function jobLines(source, jobId) {
  const lines = codeLines(source);
  const jobs = lines.findIndex((l) => /^jobs:\s*$/.test(l));
  if (jobs < 0) return null;
  const start = lines.findIndex((l, k) => k > jobs && new RegExp(`^ {2}${jobId}:\\s*$`).test(l));
  if (start < 0) return null;
  let end = start + 1;
  while (end < lines.length && !/^ {2}[A-Za-z_][\w-]*:\s*$/.test(lines[end]) && !/^\S/.test(lines[end])) end += 1;
  return { lines, start, end };
}

// ---------------------------------------------------------------------------
// The repository

describe('script-specs-in-ci: every scripts/** node:test spec runs in a workflow or is exempt with a reason', () => {
  // Read in a before hook, not while the suite is built: under Node 22 a throw
  // in a describe callback exits node --test 0 (FU-CI-SPEC-SUITE-THROW-EXITS-0).
  let specs;
  let sources;
  before(() => {
    specs = trackedScriptSpecs();
    sources = workflowSources();
  });

  it('finds the specs and the workflows it is about to judge', () => {
    assert.ok(specs.includes(SELF), `this census is tracked (${SELF})`);
    assert.ok(specs.includes('scripts/ci/runtime-pin.spec.mjs'));
    assert.ok(Object.keys(sources).includes('ci-cd.yml'));
  });

  it('every tracked *.spec.mjs outside apps/ and packages/ is run by a node --test line or is in EXEMPT', () => {
    const { problems } = census(specs, sources);
    assert.deepEqual(problems, [], `\n${problems.join('\n')}\n`);
  });

  it('EXEMPT holds only the dated session proof', () => {
    assert.deepEqual(Object.keys(EXEMPT), [
      'docs/intelligence/sessions/2026-10-17-h1-review-and-continuation/proof/regression-expectations.spec.mjs',
    ]);
  });

  it(`this census runs in ci-cd.yml's ${CENSUS_JOB} job, before pnpm install`, () => {
    const job = jobLines(sources['ci-cd.yml'], CENSUS_JOB);
    assert.ok(job, `ci-cd.yml has a ${CENSUS_JOB} job`);
    const body = job.lines.slice(job.start, job.end);
    const runs = runCommands(body.join('\n'));
    const self = runs.find((r) => nodeTestPatterns(r.text).some((p) => patternRuns(p, SELF)));
    assert.ok(self, `a run line in ${CENSUS_JOB} names ${SELF}`);
    const install = runs.find((r) => /\bpnpm install\b/.test(r.text));
    assert.ok(install, `${CENSUS_JOB} installs dependencies`);
    assert.ok(self.line < install.line, `the census step (line ${self.line}) comes before pnpm install (line ${install.line})`);
  });
});

// ---------------------------------------------------------------------------
// Negative controls: each rule shown to bite on a fixture

describe('script-specs-in-ci: negative controls', () => {
  let sources;
  before(() => {
    sources = workflowSources();
  });
  const gatingWf = (stepsBlock) => ({
    'ci-cd.yml': [
      'on: [pull_request, merge_group]',
      'jobs:',
      '  j:',
      '    steps:',
      ...stepsBlock,
      '  ci-verdict:',
      '    needs: [j]',
      '    if: always()',
      '    steps:',
      '      - run: echo ok',
      '',
    ].join('\n'),
  });

  it('a spec under a fresh scripts/ directory is reported as run by no gating workflow job', () => {
    const fresh = 'scripts/fresh-census-fixture/a.spec.mjs';
    const { problems } = census([...trackedScriptSpecs(), fresh], sources);
    assert.ok(problems.some((p) => p.startsWith(`${fresh}: run by no gating workflow job`)), problems.join('\n'));
  });

  it('a bare directory does not count as running the specs in it', () => {
    const wf = gatingWf(['      - run: node --test scripts/x/']);
    assert.deepEqual(census(['scripts/x/a.spec.mjs'], wf, {}).problems, [
      'scripts/x/a.spec.mjs: run by no gating workflow job (no gating node --test line names it or <its dir>/*.spec.mjs)',
    ]);
    assert.equal(patternRuns('scripts/x', 'scripts/x/a.spec.mjs'), false);
  });

  it('an exact file and a <dir>/*.spec.mjs glob count; the glob stops at the directory', () => {
    const wf = gatingWf(['      - run: node --test scripts/x/*.spec.mjs scripts/y/b.spec.mjs']);
    const specs = ['scripts/x/a.spec.mjs', 'scripts/x/sub/c.spec.mjs', 'scripts/y/b.spec.mjs'];
    const { covered, problems } = census(specs, wf, {});
    assert.deepEqual(covered['scripts/x/a.spec.mjs'], ['ci-cd.yml:5']);
    assert.deepEqual(covered['scripts/y/b.spec.mjs'], ['ci-cd.yml:5']);
    assert.deepEqual(covered['scripts/x/sub/c.spec.mjs'], []);
    assert.deepEqual(problems, [
      'scripts/x/sub/c.spec.mjs: run by no gating workflow job (no gating node --test line names it or <its dir>/*.spec.mjs)',
    ]);
  });

  it('a ** glob and a commented-out run line do not count', () => {
    assert.equal(patternRuns('scripts/**/*.spec.mjs', 'scripts/x/a.spec.mjs'), false);
    const wf = gatingWf([
      '      # - run: node --test scripts/x/a.spec.mjs',
      '      - run: echo hi',
    ]);
    assert.equal(census(['scripts/x/a.spec.mjs'], wf, {}).problems.length, 1);
  });

  it('block-scalar, flow-mapping and line-continued run lines are read', () => {
    const wf = gatingWf([
      '      - run: |',
      '          echo start',
      '          node --test-reporter=spec --test scripts/a/one.spec.mjs \\',
      '            scripts/b/*.spec.mjs',
      '      - { name: flow, run: node --test scripts/c/three.spec.mjs }',
    ]);
    const specs = ['scripts/a/one.spec.mjs', 'scripts/b/two.spec.mjs', 'scripts/c/three.spec.mjs'];
    const { covered, problems } = census(specs, wf, {});
    assert.deepEqual(problems, []);
    assert.deepEqual(covered['scripts/a/one.spec.mjs'], ['ci-cd.yml:5']);
    assert.deepEqual(covered['scripts/b/two.spec.mjs'], ['ci-cd.yml:5']);
    assert.deepEqual(covered['scripts/c/three.spec.mjs'], ['ci-cd.yml:9']);
  });

  it('an inline shell comment after the patterns is not a pattern', () => {
    const wf = gatingWf(['      - run: node --test scripts/x/a.spec.mjs # not scripts/y/b.spec.mjs']);
    const { covered } = census(['scripts/x/a.spec.mjs', 'scripts/y/b.spec.mjs'], wf, {});
    assert.deepEqual(covered['scripts/x/a.spec.mjs'], ['ci-cd.yml:5']);
    assert.deepEqual(covered['scripts/y/b.spec.mjs'], []);
    assert.deepEqual(nodeTestPatterns('node --test scripts/x/a.spec.mjs # not scripts/y/b.spec.mjs'), ['scripts/x/a.spec.mjs']);
  });

  it('text that merely mentions node --test (echo, a here-doc body) is not a run', () => {
    const wf = gatingWf([
      '      - run: echo "node --test scripts/x/a.spec.mjs"',
      '      - run: |',
      '          cat > note.txt <<EOF',
      '          run: node --test scripts/y/b.spec.mjs',
      '          EOF',
    ]);
    const { covered } = census(['scripts/x/a.spec.mjs', 'scripts/y/b.spec.mjs'], wf, {});
    assert.deepEqual(covered['scripts/x/a.spec.mjs'], []);
    assert.deepEqual(covered['scripts/y/b.spec.mjs'], []);
  });

  it('non-gating jobs, path/branch/type filters, multiline if/continue-on-error, name spoofs, verdict/worker-proof if:false, unrequired workflows, and || true / | cat are never credited (P300)', () => {
    const wf = {
      'ci-cd.yml': [
        'on:',
        '  pull_request:',
        '    branches: [main]',
        '  merge_group: {}',
        'jobs:',
        '  gated:',
        '    steps:',
        '      - run: node --test scripts/x/good.spec.mjs',
        '      - name: swallowed step',
        '        continue-on-error: true',
        '        run: node --test scripts/x/swallowed-step.spec.mjs',
        '      - name: "Run { if: !cancelled() }"',
        '        if: false',
        '        run: node --test scripts/x/spoofed-if.spec.mjs',
        '      - name: multiline if step',
        '        if:',
        '          false',
        '        run: node --test scripts/x/ml-step-if.spec.mjs',
        '      - name: multiline coe step',
        '        continue-on-error:',
        '          true',
        '        run: node --test scripts/x/ml-step-coe.spec.mjs',
        '      - run: node --test scripts/x/or-true.spec.mjs || true',
        '      - run: node --test scripts/x/piped.spec.mjs | cat',
        '  ml-job:',
        '    if:',
        '      false',
        '    steps:',
        '      - run: node --test scripts/x/ml-job-if.spec.mjs',
        '  ml-coe-job:',
        '    continue-on-error:',
        '      true',
        '    steps:',
        '      - run: node --test scripts/x/ml-job-coe.spec.mjs',
        '  advisory:',
        '    steps:',
        '      - run: node --test scripts/x/advisory.spec.mjs',
        '  ci-verdict:',
        '    needs: [gated, ml-job, ml-coe-job]',
        '    if: always()',
        '    steps:',
        '      - run: echo ok',
        '',
      ].join('\n'),
      'unrequired-fake.yml': [
        'on: [pull_request, merge_group]',
        'jobs:',
        '  j:',
        '    steps:',
        '      - run: node --test scripts/x/unrequired.spec.mjs',
        '  ci-verdict:',
        '    needs: [j]',
        '    if: always()',
        '    steps:',
        '      - run: echo ok',
        '',
      ].join('\n'),
      'agent-control-worker-proof.yml': [
        'on:',
        '  pull_request:',
        '    types: [opened, synchronize, reopened]',
        '  merge_group: {}',
        'jobs:',
        '  gate:',
        '    steps:',
        '      - run: echo gate',
        '  suites:',
        '    needs: [gate]',
        '    if: false',
        '    steps:',
        '      - run: node --test scripts/x/wp-suites-false.spec.mjs',
        '  negative-controls:',
        '    steps:',
        '      - run: echo nc',
        '  windows:',
        '    needs: [gate, suites, negative-controls]',
        '    if: always()',
        '    steps:',
        '      - run: echo ok',
        '',
      ].join('\n'),
    };
    const specs = [
      'scripts/x/good.spec.mjs',
      'scripts/x/swallowed-step.spec.mjs',
      'scripts/x/spoofed-if.spec.mjs',
      'scripts/x/ml-step-if.spec.mjs',
      'scripts/x/ml-step-coe.spec.mjs',
      'scripts/x/or-true.spec.mjs',
      'scripts/x/piped.spec.mjs',
      'scripts/x/ml-job-if.spec.mjs',
      'scripts/x/ml-job-coe.spec.mjs',
      'scripts/x/advisory.spec.mjs',
      'scripts/x/unrequired.spec.mjs',
      'scripts/x/wp-suites-false.spec.mjs',
    ];
    const { covered, problems } = census(specs, wf, {});
    assert.equal(covered['scripts/x/good.spec.mjs'].length, 1);
    for (const bad of specs.slice(1)) {
      assert.deepEqual(covered[bad], [], `${bad} must not be credited`);
    }
    assert.equal(problems.length, specs.length - 1);

    // Workflow trigger bypass controls
    assert.equal(workflowIsGating('on:\n  pull_request: { paths: ["scripts/**"] }\n  merge_group: {}\n'), false);
    assert.equal(workflowIsGating('on:\n  pull_request:\n    branches-ignore: [main]\n  merge_group: {}\n'), false);
    assert.equal(workflowIsGating('on:\n  pull_request:\n    branches: [release-only]\n  merge_group: {}\n'), false);
    assert.equal(workflowIsGating('on:\n  pull_request:\n    types: [closed]\n  merge_group: {}\n'), false);
    assert.equal(
      workflowIsGating('on:\n  workflow_dispatch:\n    inputs:\n      pull_request: {}\n      merge_group: {}\n'),
      false,
    );

    // ci-verdict with if: false must not credit any job
    const verdictDisabled = {
      'ci-cd.yml': [
        'on: [pull_request, merge_group]',
        'jobs:',
        '  j:',
        '    steps:',
        '      - run: node --test scripts/x/a.spec.mjs',
        '  ci-verdict:',
        '    needs: [j]',
        '    if: false',
        '    steps:',
        '      - run: echo ok',
        '',
      ].join('\n'),
    };
    assert.deepEqual(coverage(['scripts/x/a.spec.mjs'], verdictDisabled)['scripts/x/a.spec.mjs'], []);

    // R2 PoC negative controls: negated !main, quoted filter keys, && ... || true, background &,
    // multiline flow step, flow matchAll spoof, dynamic step indent, fake run inside name: |
    assert.equal(
      workflowIsGating('on:\n  pull_request:\n    branches:\n      - "**"\n      - "!main"\n  merge_group: {}\n'),
      false,
    );
    assert.equal(
      workflowIsGating('on:\n  pull_request:\n    "paths": ["scripts/**"]\n  merge_group: {}\n'),
      false,
    );
    assert.deepEqual(nodeTestPatterns('node --test scripts/x/a.spec.mjs && true || true'), []);
    assert.deepEqual(nodeTestPatterns('node --test scripts/x/a.spec.mjs &'), []);
    assert.deepEqual(nodeTestPatterns('node --test scripts/x/a.spec.mjs 2>&1'), ['scripts/x/a.spec.mjs']);

    const r2StepBypasses = {
      'ci-cd.yml': [
        'on: [pull_request, merge_group]',
        'jobs:',
        '  j:',
        '    steps:',
        '      - {',
        '          if: false,',
        '          run: node --test scripts/x/ml-flow.spec.mjs',
        '        }',
        '      - { name: "x, if: !cancelled(), continue-on-error: false", if: false, continue-on-error: true, run: node --test scripts/x/flow-spoof.spec.mjs }',
        '      -',
        '          if: false',
        '          run: node --test scripts/x/dash-nl.spec.mjs',
        '      -   if: false',
        '          run: node --test scripts/x/wide-dash.spec.mjs',
        '      - name: |',
        '          run: node --test scripts/x/name-block.spec.mjs',
        '        run: echo noop',
        '  ci-verdict:',
        '    needs: [j]',
        '    if: always()',
        '    steps:',
        '      - run: echo ok',
        '',
      ].join('\n'),
    };
    const r2Specs = [
      'scripts/x/ml-flow.spec.mjs',
      'scripts/x/flow-spoof.spec.mjs',
      'scripts/x/dash-nl.spec.mjs',
      'scripts/x/wide-dash.spec.mjs',
      'scripts/x/name-block.spec.mjs',
    ];
    const r2Cov = coverage(r2Specs, r2StepBypasses);
    for (const s of r2Specs) {
      assert.deepEqual(r2Cov[s], [], `${s} must not be credited`);
    }

    // R3 PoC negative controls: parseYamlList multiline/block-scalar/escaped bypasses
    // + flow-mapping name/uses spoof, escaped flow keys, and block-mapping unclosed quoted scalar.
    assert.equal(
      workflowIsGating('on:\n  pull_request:\n    branches:\n      - "**"\n      -\n        "!main"\n  merge_group: {}\n'),
      false,
    );
    assert.equal(
      workflowIsGating('on:\n  pull_request:\n    branches:\n      - "**"\n      - |-\n        !main\n  merge_group: {}\n'),
      false,
    );
    assert.equal(
      workflowIsGating('on:\n  pull_request:\n    branches: ["**", "\\x21main"]\n  merge_group: {}\n'),
      false,
    );
    const r3StepBypasses = {
      'ci-cd.yml': [
        'on: [pull_request, merge_group]',
        'jobs:',
        '  j:',
        '    steps:',
        '      - { name: "x, run: node --test scripts/x/flow-name-spoof.spec.mjs ", run: echo noop }',
        '      - { name: "x, run: node --test scripts/x/flow-uses-spoof.spec.mjs ", uses: actions/checkout@v4 }',
        '      - { "\\x69f": false, run: node --test scripts/x/flow-esc-if.spec.mjs }',
        '      - { "\\x63ontinue-on-error": true, run: node --test scripts/x/flow-esc-coe.spec.mjs }',
        '      - name: "hello',
        '        run: node --test scripts/x/dq-spoof.spec.mjs "',
        '        run: echo noop',
        '  ci-verdict:',
        '    needs: [j]',
        '    if: always()',
        '    steps:',
        '      - run: echo ok',
        '',
      ].join('\n'),
    };
    const r3Specs = [
      'scripts/x/flow-name-spoof.spec.mjs',
      'scripts/x/flow-uses-spoof.spec.mjs',
      'scripts/x/flow-esc-if.spec.mjs',
      'scripts/x/flow-esc-coe.spec.mjs',
      'scripts/x/dq-spoof.spec.mjs',
    ];
    const r3Cov = coverage(r3Specs, r3StepBypasses);
    for (const s of r3Specs) {
      assert.deepEqual(r3Cov[s], [], `${s} must not be credited`);
    }

    // R4 PoC negative controls: flow-list comment/single-quote escape, YAML anchors,
    // nested env unclosed quote, tag/anchor unclosed quote, flow bracket spoof, escaped job keys.
    assert.equal(
      workflowIsGating('on:\n  pull_request:\n    branches: ["**", \'a\'\'] #\',\n      "!main"]\n  merge_group: {}\n'),
      false,
    );
    assert.equal(
      workflowIsGating('on:\n  pull_request:\n    branches: ["**", \'a\'\'] #\', "!main"]\n  merge_group: {}\n'),
      false,
    );
    assert.equal(
      workflowIsGating('on:\n  pull_request:\n    branches:\n      - "**"\n      - &a "!main"\n  merge_group: {}\n'),
      false,
    );
    assert.equal(
      workflowIsGating('on:\n  pull_request:\n    branches: ["**", &a "!main"]\n  merge_group: {}\n'),
      false,
    );
    const r4StepBypasses = {
      'ci-cd.yml': [
        'on: [pull_request, merge_group]',
        'jobs:',
        '  j:',
        '    steps:',
        '      - env:',
        '          FOO: "hello',
        '        run: node --test scripts/x/env-dq.spec.mjs "',
        '        uses: actions/checkout@v4',
        '      - name: !!str "hello',
        '        run: node --test scripts/x/tag-dq.spec.mjs "',
        '        uses: actions/checkout@v4',
        '      - { env: [a, run: node --test scripts/x/bracket.spec.mjs, x: b], run: echo noop }',
        '  j_esc:',
        '    "\\x69f": false',
        '    steps:',
        '      - run: node --test scripts/x/job-esc-if.spec.mjs',
        '  ci-verdict:',
        '    needs: [j, j_esc]',
        '    if: always()',
        '    steps:',
        '      - run: echo ok',
        '',
      ].join('\n'),
    };
    const r4Specs = [
      'scripts/x/env-dq.spec.mjs',
      'scripts/x/tag-dq.spec.mjs',
      'scripts/x/bracket.spec.mjs',
      'scripts/x/job-esc-if.spec.mjs',
    ];
    const r4Cov = coverage(r4Specs, r4StepBypasses);
    for (const s of r4Specs) {
      assert.deepEqual(r4Cov[s], [], `${s} must not be credited`);
    }

    // R5 PoC negative controls: folded run: >-, multi-line plain scalar step run:/if:,
    // multi-line job if: on ci-verdict/suites, and parseYamlList scalar continuation / uneven sequence indent.
    assert.equal(
      workflowIsGating('on:\n  pull_request:\n    branches: main\n      foo\n  merge_group: {}\n'),
      false,
    );
    assert.equal(
      workflowIsGating('on:\n  pull_request:\n    branches:\n      - main\n        - foo\n  merge_group: {}\n'),
      false,
    );
    const r5StepBypasses = {
      'ci-cd.yml': [
        'on: [pull_request, merge_group]',
        'jobs:',
        '  j:',
        '    steps:',
        '      - run: >-',
        '          node --test scripts/x/folded-or-true.spec.mjs',
        '          || true',
        '      - run: node --test scripts/x/ml-run-or-true.spec.mjs',
        '          || true',
        '      - run: node --test scripts/x/ml-run-pipe.spec.mjs',
        '          | cat',
        '      - run: node --test scripts/x/ml-run-bg.spec.mjs',
        '          &',
        '      - if: !cancelled()',
        '          && false',
        '        run: node --test scripts/x/step-ml-if.spec.mjs',
        '  ci-verdict:',
        '    needs: [j]',
        '    if: always()',
        '    steps:',
        '      - run: echo ok',
        '',
      ].join('\n'),
    };
    const r5Specs = [
      'scripts/x/folded-or-true.spec.mjs',
      'scripts/x/ml-run-or-true.spec.mjs',
      'scripts/x/ml-run-pipe.spec.mjs',
      'scripts/x/ml-run-bg.spec.mjs',
      'scripts/x/step-ml-if.spec.mjs',
    ];
    const r5Cov = coverage(r5Specs, r5StepBypasses);
    for (const s of r5Specs) {
      assert.deepEqual(r5Cov[s], [], `${s} must not be credited`);
    }
    const r5VerdictMlIf = {
      'ci-cd.yml': [
        'on: [pull_request, merge_group]',
        'jobs:',
        '  j:',
        '    steps:',
        '      - run: node --test scripts/x/vml.spec.mjs',
        '  ci-verdict:',
        '    needs: [j]',
        '    if: always()',
        '      && false',
        '    steps:',
        '      - run: echo ok',
        '',
      ].join('\n'),
    };
    assert.deepEqual(coverage(['scripts/x/vml.spec.mjs'], r5VerdictMlIf)['scripts/x/vml.spec.mjs'], []);
    const r5SuitesMlIf = {
      'agent-control-worker-proof.yml': [
        'on: [pull_request, merge_group]',
        'jobs:',
        '  gate:',
        '    steps:',
        '      - run: echo ok',
        '  suites:',
        '    needs: [gate]',
        "    if: needs.gate.outputs.run == 'true'",
        '      && false',
        '    steps:',
        '      - run: node --test scripts/x/sml.spec.mjs',
        '  negative-controls:',
        '    steps:',
        '      - run: echo nc',
        '  windows:',
        '    needs: [gate, suites, negative-controls]',
        '    if: always()',
        '    steps:',
        '      - run: echo ok',
        '',
      ].join('\n'),
    };
    assert.deepEqual(coverage(['scripts/x/sml.spec.mjs'], r5SuitesMlIf)['scripts/x/sml.spec.mjs'], []);
  });

  it('node as the command, behind env assignments, timeout or pnpm exec, counts; node flags with a separate value fail closed', () => {
    assert.deepEqual(nodeTestPatterns('CI=1 timeout 600 node --test scripts/x/a.spec.mjs'), ['scripts/x/a.spec.mjs']);
    assert.deepEqual(nodeTestPatterns('pnpm exec node --test scripts/x/a.spec.mjs'), ['scripts/x/a.spec.mjs']);
    assert.deepEqual(nodeTestPatterns('cd scripts && node --test ci/a.spec.mjs'), ['ci/a.spec.mjs']);
    // `--import ./setup.mjs` (a value in its own token) is not read past: the line names nothing, so CI
    // fails loudly rather than crediting the spec. Use `--import=./setup.mjs` on such a line.
    assert.deepEqual(nodeTestPatterns('node --import ./setup.mjs --test scripts/x/a.spec.mjs'), []);
    assert.deepEqual(nodeTestPatterns('node --import=./setup.mjs --test scripts/x/a.spec.mjs'), ['scripts/x/a.spec.mjs']);
  });

  it('an inline comment that contains a shell separator is still a comment', () => {
    assert.deepEqual(nodeTestPatterns('node --test scripts/x/a.spec.mjs # later; node --test scripts/y/b.spec.mjs'), [
      'scripts/x/a.spec.mjs',
    ]);
    assert.deepEqual(nodeTestPatterns('node --test scripts/x/a.spec.mjs # && node --test scripts/y/b.spec.mjs'), [
      'scripts/x/a.spec.mjs',
    ]);
    // A `#` glued to a token is part of the token, as in bash.
    assert.deepEqual(nodeTestPatterns('node --test scripts/x/a.spec.mjs#frag'), ['scripts/x/a.spec.mjs#frag']);
  });

  it('wrappers nest in any order; nice is not a wrapper (its -n form would hide the command)', () => {
    assert.deepEqual(nodeTestPatterns('timeout 5 pnpm exec node --test scripts/x/a.spec.mjs'), ['scripts/x/a.spec.mjs']);
    assert.deepEqual(nodeTestPatterns('time timeout 5 node --test scripts/x/a.spec.mjs'), ['scripts/x/a.spec.mjs']);
    assert.deepEqual(nodeTestPatterns('nice node --test scripts/x/a.spec.mjs'), []);
    assert.deepEqual(nodeTestPatterns('nice -n 10 node --test scripts/x/a.spec.mjs'), []);
  });

  it('an env assignment is read past only where the shell would: before the command, or after time', () => {
    assert.deepEqual(nodeTestPatterns('CI=1 timeout 5 node --test scripts/x/a.spec.mjs'), ['scripts/x/a.spec.mjs']);
    assert.deepEqual(nodeTestPatterns('time CI=1 node --test scripts/x/a.spec.mjs'), ['scripts/x/a.spec.mjs']);
    // timeout and pnpm exec exec their next word as a program: `CI=1` is no program, node never starts.
    assert.deepEqual(nodeTestPatterns('timeout 5 CI=1 node --test scripts/x/a.spec.mjs'), []);
    assert.deepEqual(nodeTestPatterns('pnpm exec CI=1 node --test scripts/x/a.spec.mjs'), []);
  });

  it('a # straight after a separator is a comment, as in bash; a # inside quotes fails closed', () => {
    assert.deepEqual(nodeTestPatterns('node --test scripts/x/a.spec.mjs;# x; node --test scripts/y/b.spec.mjs'), [
      'scripts/x/a.spec.mjs',
    ]);
    assert.deepEqual(nodeTestPatterns('node --test scripts/x/a.spec.mjs &&# node --test scripts/y/b.spec.mjs'), [
      'scripts/x/a.spec.mjs',
    ]);
    // The reader does not parse quotes: a quoted `#` ends the line for it, so a later command on the same
    // line names nothing and CI fails loudly. Put the run on its own line.
    assert.deepEqual(nodeTestPatterns('echo "a # b"; node --test scripts/x/a.spec.mjs'), []);
  });

  it('time is the shell keyword only as the first word of the pipeline; elsewhere it is the command word', () => {
    assert.deepEqual(nodeTestPatterns('time time node --test scripts/x/a.spec.mjs'), ['scripts/x/a.spec.mjs']);
    assert.deepEqual(nodeTestPatterns('time timeout 5 node --test scripts/x/a.spec.mjs'), ['scripts/x/a.spec.mjs']);
    // After an assignment or another wrapper, `time` is an external program (or absent): an assignment after it
    // would be exec'd as a program, and node never starts. Nothing after such a `time` is credited.
    assert.deepEqual(nodeTestPatterns('CI=1 time CI=2 node --test scripts/x/a.spec.mjs'), []);
    assert.deepEqual(nodeTestPatterns('timeout 5 time CI=1 node --test scripts/x/a.spec.mjs'), []);
    assert.deepEqual(nodeTestPatterns('CI=1 time node --test scripts/x/a.spec.mjs'), []);
    assert.deepEqual(nodeTestPatterns('timeout 5 time node --test scripts/x/a.spec.mjs'), []);
  });

  it('after a single | the command is not a pipeline head: time there is the external program', () => {
    assert.deepEqual(nodeTestPatterns('true | node --test scripts/x/a.spec.mjs'), ['scripts/x/a.spec.mjs']);
    assert.deepEqual(nodeTestPatterns('true | CI=1 node --test scripts/x/a.spec.mjs'), ['scripts/x/a.spec.mjs']);
    assert.deepEqual(nodeTestPatterns('true | time CI=1 node --test scripts/x/a.spec.mjs'), []);
    assert.deepEqual(nodeTestPatterns('true | time node --test scripts/x/a.spec.mjs'), []);
    // The keyword is accepted after `;`, `&&`, `||` and a newline.
    assert.deepEqual(nodeTestPatterns('true && time CI=1 node --test scripts/x/a.spec.mjs'), ['scripts/x/a.spec.mjs']);
    assert.deepEqual(nodeTestPatterns('false || time CI=1 node --test scripts/x/a.spec.mjs'), ['scripts/x/a.spec.mjs']);
  });

  it('a stale EXEMPT path fails, and so does a needless or unexplained one', () => {
    const wf = gatingWf(['      - run: node --test scripts/x/a.spec.mjs']);
    const stale = census(['scripts/x/a.spec.mjs'], wf, { 'scripts/gone/z.spec.mjs': 'was removed' }).problems;
    assert.deepEqual(stale, ['EXEMPT scripts/gone/z.spec.mjs: not a tracked spec (stale entry; remove it)']);
    const needless = census(['scripts/x/a.spec.mjs'], wf, { 'scripts/x/a.spec.mjs': 'no longer true' }).problems;
    assert.deepEqual(needless, ['EXEMPT scripts/x/a.spec.mjs: run by ci-cd.yml:5 (needless entry; remove it)']);
    const silent = census(['scripts/x/a.spec.mjs', 'scripts/q/q.spec.mjs'], wf, { 'scripts/q/q.spec.mjs': '' }).problems;
    assert.deepEqual(silent, ['EXEMPT scripts/q/q.spec.mjs: no reason']);
  });

  it('the real exempt file exists and is not run anywhere', () => {
    const specs = trackedScriptSpecs();
    for (const spec of Object.keys(EXEMPT)) {
      assert.ok(specs.includes(spec), `${spec} is tracked`);
      assert.deepEqual(coverage([spec], sources)[spec], []);
    }
  });
});
