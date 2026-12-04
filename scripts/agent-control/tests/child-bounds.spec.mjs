/**
 * Bounded children (V1-FU-CI-WINDOWS-PROOF-HANG, RND-CI-WINDOWS-HANG sections 6 and 7).
 *
 * One Windows suites run in about a hundred hung for 86 minutes in worker-lock.spec.mjs with no output: some wait in
 * the Windows proofs had no bound (a harness `git` call, or `child.kill(); await exited` on a live worker), the runner
 * had none, and the job's own bound equalled the merge queue's. The workflow bounds are held by
 * scripts/ci/worker-proof-workflow.spec.mjs; this census holds the waits, so the next stuck wait fails by name.
 *
 * Over the strict set: scripts/agent-control/tests/windows/*.mjs, scripts/agent-control/tests/helpers/*.mjs, and
 * every module any of them imports (the stop helper's killTree included), followed transitively by this spec (so a
 * new import is covered too), comments and string contents masked:
 *   1. every spawnSync, execSync and execFileSync call passes `timeout` in its own argument list;
 *   2. outside the stop helper, nothing awaits a child's exit: no `new Promise` around an 'exit' or 'close'
 *      listener, no `once(<child>, 'exit')`, no `await <x>.exited`. Stop a child with stopChild;
 *   3. every test( in tests/windows/*.spec.mjs passes an options object with `timeout`. A test's timer can only
 *      end an async test whose event loop is free (worker-lock's live workers); a synchronous test is bounded by
 *      rule 1's timeouts and by the runner's --test-timeout on its file;
 *   4. no sync call's `.status` is read straight off the call: a call that timed out has status null, and
 *      `spawnSync(...).status === 0` would read the timeout as a "no" that a negative assertion accepts.
 * Over the rest of scripts/agent-control/tests (every .mjs, recursively), the calls of rule 1 without `timeout`
 * equal UNBOUNDED_CHILD_CALLS_CEILING: more fails, fewer fails too with the number to lower it to. The ceiling is
 * a shrink-only gate ledger in scripts/os/ledger-sizes.mjs (agent_control.unbounded_child_calls), so raising it
 * fails gate-ledger-monotonic against main.
 *
 * And the behaviour of the stop, on every platform: a child that ignores the first kill is ended by
 * stopChild(child, label, ms) within its bound, and one that cannot be ended makes it throw naming the pid and the
 * label, never hang.
 *
 * Known limits (review covers them): the options passed through a variable (`spawnSync(cmd, args, opts)`) count as
 * unbounded even when `opts` has a timeout; a `timeout` key written as a string literal is not seen; a child's exit
 * awaited through an alias of `once` is not seen. The scanner is checked against in-memory sources below, so it
 * cannot pass vacuously.
 */
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { stopChild } from './helpers/stop-child.mjs';
import { yesNo, ranToEnd } from './helpers/child-result.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const TESTS = 'scripts/agent-control/tests';
const STOP_HELPER = `${TESTS}/helpers/stop-child.mjs`;

/** spawnSync/execSync/execFileSync calls without `timeout` in scripts/agent-control/tests outside the strict set; shrink-only. */
export const UNBOUNDED_CHILD_CALLS_CEILING = 32;

// ---------------------------------------------------------------------------------------------------------------
// A small lexer: comments blanked, and (unless keepStrings) the contents of strings, templates and regex literals
// blanked, keeping every offset. Template interpolations are code and are scanned.

const REGEX_AFTER = new Set(['', '(', '[', '{', ',', ';', ':', '=', '!', '?', '&', '|', '^', '~', '+', '-', '*', '%', '<', '>']);
const REGEX_AFTER_WORD = new Set(['return', 'throw', 'case', 'in', 'of', 'typeof', 'void', 'delete', 'yield', 'await', 'else', 'do', 'new']);

export function mask(src, { keepStrings = false } = {}) {
  const out = src.split('');
  const blank = (i) => { if (out[i] !== '\n' && out[i] !== '\r') out[i] = ' '; };
  const hide = (i) => { if (!keepStrings) blank(i); };
  const n = src.length;
  const templates = [];
  let state = 'code';
  let depth = 0;
  let prevSig = '';
  let prevWord = '';
  let inClass = false;
  let i = 0;
  while (i < n) {
    const c = src[i];
    const next = src[i + 1];
    if (state === 'code') {
      if (c === '/' && next === '/') { while (i < n && src[i] !== '\n') blank(i++); continue; }
      if (c === '/' && next === '*') {
        blank(i); blank(i + 1); i += 2;
        while (i < n && !(src[i] === '*' && src[i + 1] === '/')) blank(i++);
        if (i < n) { blank(i); blank(i + 1); i += 2; }
        continue;
      }
      if (c === '/' && (REGEX_AFTER.has(prevSig) || REGEX_AFTER_WORD.has(prevWord))) { state = 'regex'; inClass = false; i++; continue; }
      if (c === "'" || c === '"') { state = c; i++; continue; }
      if (c === '`') { state = 'tpl'; i++; continue; }
      if (c === '}' && templates.length && depth === templates[templates.length - 1]) { templates.pop(); state = 'tpl'; i++; continue; }
      if (c === '{') depth++;
      else if (c === '}') depth--;
      if (/[\w$]/.test(c)) {
        prevWord = /[\w$]/.test(src[i - 1] || '') ? prevWord + c : c;
        prevSig = 'x';
      } else if (!/\s/.test(c)) {
        prevSig = c === ')' || c === ']' ? 'x' : c;
        prevWord = '';
      }
      i++;
      continue;
    }
    if (state === 'regex') {
      if (c === '\\') { hide(i); hide(i + 1); i += 2; continue; }
      if (c === '\n') { state = 'code'; prevSig = ''; prevWord = ''; i++; continue; }
      if (c === '[') inClass = true;
      else if (c === ']') inClass = false;
      else if (c === '/' && !inClass) { state = 'code'; prevSig = 'x'; prevWord = ''; i++; continue; }
      hide(i); i++;
      continue;
    }
    if (state === "'" || state === '"') {
      if (c === '\\') { hide(i); hide(i + 1); i += 2; continue; }
      if (c === state || c === '\n') { state = 'code'; prevSig = 'x'; prevWord = ''; i++; continue; }
      hide(i); i++;
      continue;
    }
    // template literal
    if (c === '\\') { hide(i); hide(i + 1); i += 2; continue; }
    if (c === '`') { state = 'code'; prevSig = 'x'; prevWord = ''; i++; continue; }
    if (c === '$' && next === '{') { templates.push(depth); state = 'code'; prevSig = '{'; prevWord = ''; i += 2; continue; }
    hide(i); i++;
  }
  return out.join('');
}

/** Index of the `)` closing the `(` at `open` in masked text, or -1. */
function closeOf(masked, open) {
  let d = 0;
  for (let i = open; i < masked.length; i++) {
    const c = masked[i];
    if (c === '(' || c === '[' || c === '{') d++;
    else if (c === ')' || c === ']' || c === '}') { d--; if (d === 0) return c === ')' ? i : -1; }
  }
  return -1;
}

/** Top-level arguments of an argument list (masked text between the parens). */
function splitArgs(text) {
  const args = [];
  let d = 0;
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '(' || c === '[' || c === '{') d++;
    else if (c === ')' || c === ']' || c === '}') d--;
    else if (c === ',' && d === 0) { args.push({ text: text.slice(start, i), at: start }); start = i + 1; }
  }
  if (text.slice(start).trim()) args.push({ text: text.slice(start), at: start });
  return args;
}

const lineOf = (src, index) => src.slice(0, index).split('\n').length;

/** Every call matched by `re` (its last char the `(`), with its argument text, in masked and comment-only text. */
function calls(src, re) {
  const masked = mask(src);
  const plain = mask(src, { keepStrings: true });
  const found = [];
  for (const m of masked.matchAll(re)) {
    const open = m.index + m[0].length - 1;
    const close = closeOf(masked, open);
    if (close < 0) throw new Error(`unbalanced call at line ${lineOf(src, m.index)}: ${m[0]}`);
    found.push({ name: m[0].replace(/\s*\($/, ''), at: m.index, line: lineOf(src, m.index), args: masked.slice(open + 1, close), plainArgs: plain.slice(open + 1, close), after: masked.slice(close + 1, close + 200) });
  }
  return found;
}

const SYNC_CALL_RE = /(?<![\w$])(?<!function\s+)(?:spawnSync|execSync|execFileSync)\s*\(/g;
// A `timeout:` key with a value other than a literal 0, undefined or null, or the shorthand `{ timeout }`.
const HAS_TIMEOUT_RE = /(?<![\w$.])timeout\s*(?::(?!\s*(?:0|undefined|null)\s*[,}])|(?=[,}]))/;

/** Rule 1: spawnSync/execSync/execFileSync calls with no `timeout` in their own arguments. */
export function unboundedCalls(src) {
  return calls(src, SYNC_CALL_RE).filter((c) => !HAS_TIMEOUT_RE.test(c.args)).map(({ name, line }) => ({ name, line }));
}

/**
 * Rule 4: a sync call's `.status` read straight off the call. A bounded call that times out has status null, so
 * `spawnSync(...).status === 0` reads a timeout as "no" (a missing task, a probe that said false) and a negative
 * assertion passes. Keep the result and read it with yesNo (helpers/powershell.mjs) or check `error` first.
 */
export function statusReadOffCall(src) {
  return calls(src, SYNC_CALL_RE).filter((c) => /^\s*\.\s*status(?![\w$])/.test(c.after)).map(({ name, line }) => ({ name, line }));
}

const EXIT_EVENT_RE = /(['"`])(?:exit|close)\1/;
const LISTENER_RE = /\.\s*(?:on|once|addListener|prependListener|prependOnceListener)\s*\(/;

/** Rule 2: a child's exit awaited outside the stop helper. */
export function awaitedExits(src) {
  const found = [];
  for (const c of calls(src, /(?<![\w$.])new\s+Promise\s*\(/g)) {
    if (LISTENER_RE.test(c.args) && EXIT_EVENT_RE.test(c.plainArgs)) found.push({ line: c.line, what: 'new Promise around an exit or close listener' });
  }
  for (const c of calls(src, /(?<![\w$.])(?:(?:events|EventEmitter)\s*\.\s*)?once\s*\(/g)) {
    const args = splitArgs(c.plainArgs);
    if (args.length >= 2 && EXIT_EVENT_RE.test(args[1].text.trim())) found.push({ line: c.line, what: 'once(<child>, exit or close)' });
  }
  const masked = mask(src);
  for (const m of masked.matchAll(/(?<![\w$])await\s+[\w$.\s[\]]*?\.\s*exited(?![\w$])/g)) found.push({ line: lineOf(src, m.index), what: 'await <x>.exited' });
  return found.sort((a, b) => a.line - b.line);
}

const TEST_CALL_RE = /(?<![\w$.])(?:test|it)(?:\s*\.\s*(?:skip|only|todo))?\s*\(/g;

/** Rule 3: test( call sites, and those whose options object has no `timeout`. */
export function testSites(src) {
  return calls(src, TEST_CALL_RE).map((c) => {
    const args = splitArgs(c.args);
    const options = args.length >= 3 ? args[1].text.trim() : '';
    const bounded = options.startsWith('{') && HAS_TIMEOUT_RE.test(options);
    return { line: c.line, bounded };
  });
}

// ---------------------------------------------------------------------------------------------------------------
// The files.

const posix = (p) => p.split(path.sep).join('/');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function listMjs(dirRel, recursive) {
  const out = [];
  for (const entry of fs.readdirSync(path.join(ROOT, dirRel), { withFileTypes: true })) {
    const rel = `${dirRel}/${entry.name}`;
    if (entry.isDirectory() && recursive) out.push(...listMjs(rel, true));
    else if (entry.isFile() && entry.name.endsWith('.mjs')) out.push(rel);
  }
  return out.sort();
}

const IMPORT_RE = /(?<![\w$.])(?:import|export)\s[^;]*?\sfrom\s*(['"])([^'"]+)\1|(?<![\w$.])import\s*(['"])([^'"]+)\3|(?<![\w$.])import\s*\(\s*(['"])([^'"]+)\5\s*\)/g;

/** The relative modules `start` imports, transitively (repo-relative). A specifier that resolves to nothing fails. */
export function importClosure(start) {
  const seen = new Set();
  const queue = [...start];
  while (queue.length) {
    const rel = queue.shift();
    if (seen.has(rel)) continue;
    seen.add(rel);
    const plain = mask(read(rel), { keepStrings: true });
    for (const m of plain.matchAll(IMPORT_RE)) {
      const spec = m[2] || m[4] || m[6];
      if (!spec.startsWith('./') && !spec.startsWith('../')) continue;
      const target = posix(path.relative(ROOT, path.resolve(ROOT, path.dirname(rel), spec)));
      if (!fs.existsSync(path.join(ROOT, target))) throw new Error(`${rel} imports ${spec}, which resolves to nothing (${target})`);
      queue.push(target);
    }
  }
  return [...seen].sort();
}

export function strictFiles() {
  // Every relative module any of them imports is held too, transitively: the stop path (killTree) and anything a
  // Windows proof or helper reaches outside tests/windows and tests/helpers.
  return importClosure([...listMjs(`${TESTS}/windows`, false), ...listMjs(`${TESTS}/helpers`, false), STOP_HELPER]);
}

const fmt = (rows) => rows.map((r) => `  ${r}`).join('\n');

// ---------------------------------------------------------------------------------------------------------------
// The scanner, against in-memory sources.

test('scanner: rule 1 sees a sync call with no timeout, and nothing in comments, strings or other names', { timeout: 30000 }, () => {
  const src = [
    "spawnSync('git', ['status'], { cwd });",
    "spawnSync('git', ['status'], { cwd, timeout: 60000 });",
    "execFileSync('a', [], { timeout });",
    "cp.execSync('x');",
    "// spawnSync('in a comment');",
    "/* execSync('in a block comment') */",
    "const fixture = `spawnSync('inside a fixture string')`;",
    "const s = 'execFileSync(\"quoted\")';",
    "const t = `${spawnSync('in an interpolation')}`;",
    "spawnSync('y', [], { encoding: 'utf8' }); // timeout",
    "spawnSync('z', [], { note: 'timeout' });",
    "function spawnSync(a) { return a; }",
    "mySpawnSync('w');",
    "spawnSync(\n  'multi',\n  ['line'],\n  { timeout: 1 },\n);",
    'const r = /spawnSync\\(/.test(x); spawnSync(r);',
    "spawnSync('zero', [], { timeout: 0 });",
    "spawnSync('undef', [], { timeout: undefined, cwd });",
    "spawnSync('positional', [timeout]);",
    "spawnSync('null', [], { timeout: null });",
  ].join('\n');
  assert.deepEqual(unboundedCalls(src), [
    { name: 'spawnSync', line: 1 },
    { name: 'execSync', line: 4 },
    { name: 'spawnSync', line: 9 },
    { name: 'spawnSync', line: 10 },
    { name: 'spawnSync', line: 11 },
    { name: 'spawnSync', line: 19 },
    { name: 'spawnSync', line: 20 },
    { name: 'spawnSync', line: 21 },
    { name: 'spawnSync', line: 22 },
    { name: 'spawnSync', line: 23 },
  ]);
});

test('scanner: rule 2 sees every awaited child exit and no process listener', { timeout: 30000 }, () => {
  const src = [
    "const exited = new Promise((resolve) => { child.on('exit', (code) => resolve(code)); });",
    "await once(child, 'exit');",
    "await events.once(child, 'close');",
    'await c.exited;',
    "process.on('exit', () => {});",
    "child.on('exit', () => log('gone'));",
    "const p = new Promise((r) => setTimeout(r, 10));",
    "// await once(child, 'exit')",
    "const doc = `await x.exited`;",
    "await once(emitter, 'message');",
    'await handle.child.exited;',
  ].join('\n');
  assert.deepEqual(awaitedExits(src).map((f) => f.line), [1, 2, 3, 4, 11]);
});

test('scanner: rule 3 sees every test( call site and whether it passes { timeout }', { timeout: 30000 }, () => {
  const src = [
    "test('a', () => {});",
    "test('b', { timeout: 300000 }, () => {});",
    'test(`c ${name}`, { timeout: T }, async () => {});',
    "test('d', { skip: true }, () => {});",
    "test.skip('e', () => {});",
    'if (/x/.test(name)) {}',
    "it('f', { timeout }, () => {});",
    "// test('g', () => {})",
    "test('h', { timeout: 1, skip: 'x' }, () => {});",
    'test(name, fn);',
    "test('i', { timeout: 0 }, () => {});",
  ].join('\n');
  assert.deepEqual(testSites(src), [
    { line: 1, bounded: false },
    { line: 2, bounded: true },
    { line: 3, bounded: true },
    { line: 4, bounded: false },
    { line: 5, bounded: false },
    { line: 7, bounded: true },
    { line: 9, bounded: true },
    { line: 10, bounded: false },
    { line: 11, bounded: false },
  ]);
});

test('scanner: rule 4 sees a status read straight off a sync call', { timeout: 30000 }, () => {
  const src = [
    "const yes = spawnSync('ps', [], { timeout: 1 }).status === 0;",
    "const run = spawnSync('ps', [], { timeout: 1 });",
    'const ok = run.status === 0;',
    "spawnSync('a', [], { timeout: 1 })\n  .status;",
    "const out = spawnSync('b', [], { timeout: 1 }).stdout;",
  ].join('\n');
  assert.deepEqual(statusReadOffCall(src), [{ name: 'spawnSync', line: 1 }, { name: 'spawnSync', line: 4 }]);
});

test('yesNo: 0 is yes, 1 is no, and anything else (a timeout, a signal, another code) throws naming the probe', { timeout: 30000 }, () => {
  assert.equal(yesNo({ status: 0 }, 'probe'), true);
  assert.equal(yesNo({ status: 1 }, 'probe'), false);
  const timedOut = { status: null, signal: 'SIGTERM', error: Object.assign(new Error('spawnSync powershell ETIMEDOUT'), { code: 'ETIMEDOUT' }) };
  assert.throws(() => yesNo(timedOut, 'task KF-T exists'), /task KF-T exists.*ETIMEDOUT/s);
  assert.throws(() => yesNo({ status: null, signal: 'SIGKILL' }, 'task KF-T exists'), /task KF-T exists.*SIGKILL/s);
  assert.throws(() => yesNo({ status: 2, stderr: 'boom' }, 'task KF-T exists'), /task KF-T exists.*exit 2.*boom/s);
  assert.throws(() => yesNo({ status: 0, error: new Error('spawn powershell ENOENT') }, 'task KF-T exists'), /ENOENT/);
});

test('ranToEnd: a result that ran to its end is returned; a timeout, a spawn error or a signal throws naming the call', { timeout: 30000 }, () => {
  const ok = { status: 3, signal: null, stdout: 'x' };
  assert.equal(ranToEnd(ok, 'worker -Once'), ok);
  const timedOut = { status: null, signal: 'SIGTERM', error: Object.assign(new Error('spawnSync powershell ETIMEDOUT'), { code: 'ETIMEDOUT' }) };
  assert.throws(() => ranToEnd(timedOut, 'worker -Once'), /worker -Once.*ETIMEDOUT/s);
  assert.throws(() => ranToEnd({ status: null, signal: 'SIGKILL' }, 'worker -Once'), /worker -Once.*SIGKILL/s);
  assert.throws(() => ranToEnd({ status: null, error: new Error('spawn powershell ENOENT') }, 'worker -Once'), /ENOENT/);
});

test('the Windows harness reads every worker run through ranToEnd', { timeout: 30000 }, () => {
  const src = mask(read(`${TESTS}/windows/harness.mjs`));
  const body = /export function worker\([^)]*\)\s*\{([\s\S]*?)\n\}/.exec(src);
  assert.ok(body, 'harness.mjs has no worker() function');
  assert.match(body[1], /ranToEnd\s*\(\s*spawnSync\s*\(/, 'worker() must pass its spawnSync result through ranToEnd: a timed-out tick must not read as "nothing happened"');
});

test('scanner: the import closure follows relative imports and fails on one that resolves to nothing', { timeout: 30000 }, () => {
  const closure = importClosure([STOP_HELPER]);
  assert.ok(closure.includes(STOP_HELPER));
  for (const rel of closure) assert.ok(fs.existsSync(path.join(ROOT, rel)), rel);
  const plain = mask("import a from './a.mjs';\nimport './b.mjs';\nconst c = await import('../c.mjs');\nimport fs from 'node:fs';\n// import d from './d.mjs'\n", { keepStrings: true });
  assert.deepEqual([...plain.matchAll(IMPORT_RE)].map((m) => m[2] || m[4] || m[6]), ['./a.mjs', './b.mjs', '../c.mjs', 'node:fs']);
});

// ---------------------------------------------------------------------------------------------------------------
// The census, on the real files.

test('the strict set holds the Windows proofs, their helpers and the stop path, killTree included', { timeout: 30000 }, () => {
  const strict = strictFiles();
  for (const rel of [`${TESTS}/windows/harness.mjs`, `${TESTS}/windows/worker-lock.spec.mjs`, `${TESTS}/helpers/powershell.mjs`, STOP_HELPER, 'scripts/agent-control/proof-supervisor.mjs']) {
    assert.ok(strict.includes(rel), `${rel} is not in the strict set:\n${fmt(strict)}`);
  }
});

test('the strict set is closed under relative imports', { timeout: 30000 }, () => {
  const strict = strictFiles();
  assert.deepEqual(importClosure(strict), strict);
});

test('rule 1: every spawnSync, execSync and execFileSync in the strict set passes a timeout', { timeout: 30000 }, () => {
  const found = [];
  let total = 0;
  for (const rel of strictFiles()) {
    const src = read(rel);
    total += calls(src, SYNC_CALL_RE).length;
    for (const c of unboundedCalls(src)) found.push(`${rel}:${c.line} ${c.name} without timeout`);
  }
  assert.ok(total > 0, 'the strict set has no sync child call at all: the scan looked at nothing');
  assert.deepEqual(found, [], `unbounded child waits (a synchronous wait can only be bounded by its own timeout):\n${fmt(found)}`);
});

test('rule 4: nothing in the strict set reads a sync call\'s status straight off the call', { timeout: 30000 }, () => {
  const found = [];
  for (const rel of strictFiles()) for (const c of statusReadOffCall(read(rel))) found.push(`${rel}:${c.line} ${c.name}(...).status`);
  assert.deepEqual(found, [], `a timed-out call has status null; read the result with yesNo or check error first:\n${fmt(found)}`);
});

test('rule 2: nothing in the strict set awaits a child\'s exit outside stopChild', { timeout: 30000 }, () => {
  const found = [];
  for (const rel of strictFiles()) {
    if (rel === STOP_HELPER) continue;
    for (const f of awaitedExits(read(rel))) found.push(`${rel}:${f.line} ${f.what}`);
  }
  assert.deepEqual(found, [], `use stopChild(child, label, ms) from ${STOP_HELPER}:\n${fmt(found)}`);
});

test('rule 2 saw every strict file to its end: an exit awaited at the end of each would be found', { timeout: 30000 }, () => {
  const planted = "\nconst planted = new Promise((resolve) => { child.on('exit', resolve); });\n";
  for (const rel of strictFiles()) {
    const src = read(rel) + planted;
    const lastLine = src.split('\n').length - 1;
    assert.ok(awaitedExits(src).some((f) => f.line === lastLine), `${rel}: the scan did not reach the end of the file in code (a lexer misstate would hide rule 2)`);
  }
});

test('rule 3: every test in tests/windows passes { timeout }', { timeout: 30000 }, () => {
  const found = [];
  const specs = listMjs(`${TESTS}/windows`, false).filter((rel) => rel.endsWith('.spec.mjs'));
  assert.ok(specs.length > 0, 'no Windows spec found');
  for (const rel of specs) {
    const sites = testSites(read(rel));
    assert.ok(sites.length > 0, `${rel} has no test( call site: the scan looked at nothing`);
    for (const s of sites) if (!s.bounded) found.push(`${rel}:${s.line} test without { timeout }`);
  }
  assert.deepEqual(found, [], `a Windows proof without its own timeout can only be named by the file:\n${fmt(found)}`);
});

test('the rest of tests/: unbounded sync child calls equal the shrink-only ceiling', { timeout: 30000 }, () => {
  const strict = new Set(strictFiles());
  const found = [];
  for (const rel of listMjs(TESTS, true)) {
    if (strict.has(rel)) continue;
    for (const c of unboundedCalls(read(rel))) found.push(`${rel}:${c.line} ${c.name}`);
  }
  assert.ok(found.length <= UNBOUNDED_CHILD_CALLS_CEILING, `${found.length} unbounded sync child calls, the ceiling is ${UNBOUNDED_CHILD_CALLS_CEILING}: pass a timeout to the new one:\n${fmt(found)}`);
  assert.equal(found.length, UNBOUNDED_CHILD_CALLS_CEILING, `${found.length} unbounded sync child calls: lower UNBOUNDED_CHILD_CALLS_CEILING to ${found.length}`);
});

// ---------------------------------------------------------------------------------------------------------------
// The stop, live. On POSIX the probe is detached (its own process group, which killTree ends) and traps SIGTERM, so
// the first kill does nothing; it starts a grandchild in its group that traps SIGTERM too. On Windows child.kill()
// cannot be ignored; the probe still holds a grandchild.

const IS_WINDOWS = process.platform === 'win32';
const STUBBORN = [
  "const { spawn } = require('node:child_process');",
  "process.on('SIGTERM', () => {});",
  "const g = spawn(process.execPath, ['-e', \"process.on('SIGTERM', () => {}); setInterval(() => {}, 1000);\"], { stdio: 'ignore' });",
  "process.stdout.write('ready ' + g.pid + '\\n');",
  'setInterval(() => {}, 1000);',
].join('\n');

const started = [];
after(() => {
  for (const pid of started) {
    try { process.kill(IS_WINDOWS ? pid : -pid, 'SIGKILL'); } catch { /* gone */ }
    try { process.kill(pid, 'SIGKILL'); } catch { /* gone */ }
  }
});

const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === 'EPERM';
  }
};

/** Start the probe and wait, with a deadline, until it has its SIGTERM trap and its grandchild. */
async function stubborn() {
  const child = spawn(process.execPath, ['-e', STUBBORN], { detached: !IS_WINDOWS, stdio: ['ignore', 'pipe', 'inherit'], windowsHide: true });
  started.push(child.pid);
  const grandchild = await new Promise((resolve, reject) => {
    let out = '';
    const timer = setTimeout(() => reject(new Error(`the probe did not start within 10 s: ${out}`)), 10000);
    child.stdout.on('data', (chunk) => {
      out += chunk;
      const m = /ready (\d+)\n/.exec(out);
      if (m) { clearTimeout(timer); resolve(Number(m[1])); }
    });
  });
  started.push(grandchild);
  return { child, grandchild };
}

test('stopChild ends a child that ignores the first kill, and its grandchild, within its bound', { timeout: 20000 }, async () => {
  const { child, grandchild } = await stubborn();
  const t0 = Date.now();
  await stopChild(child, 'probe', 2000);
  const took = Date.now() - t0;
  assert.ok(took <= 2000 + 1000, `stopChild took ${took} ms for a 2000 ms bound`);
  assert.ok(child.exitCode !== null || child.signalCode !== null, 'stopChild returned while the child still runs');
  assert.equal(alive(child.pid), false, `pid ${child.pid} is still alive`);
  const deadline = Date.now() + 5000;
  while (alive(grandchild) && Date.now() < deadline) await new Promise((r) => setTimeout(r, 50));
  assert.equal(alive(grandchild), false, `the grandchild ${grandchild} outlived the stop`);
});

test('stopChild throws naming the pid and the label when the child cannot be ended, within its bound', { timeout: 30000 }, async () => {
  // A child whose exit is never observed: its kill does nothing, and its pid can be no process (above Linux's
  // largest pid_max, and not a multiple of four, which every Windows pid is), so no tree kill can touch anything.
  const ghost = Object.assign(new EventEmitter(), {
    pid: 4194307, exitCode: null, signalCode: null, stdin: null, stdout: null, stderr: null,
    kill: () => false, unref: () => {},
  });
  const t0 = Date.now();
  await assert.rejects(stopChild(ghost, 'ghost probe', 1500), (error) => {
    assert.match(error.message, /ghost probe/);
    assert.match(error.message, /pid 4194307/);
    return true;
  });
  const took = Date.now() - t0;
  // The bound, plus the process listing's own bound (15 s) that the report runs after it.
  assert.ok(took <= 1500 + 16000, `stopChild took ${took} ms for a 1500 ms bound`);
});

test('stopChild returns at once for a child that has already exited', { timeout: 20000 }, async () => {
  const child = spawn(process.execPath, ['-e', ''], { stdio: 'ignore' });
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('the empty child did not exit within 10 s')), 10000);
    child.on('exit', () => { clearTimeout(timer); resolve(); });
  });
  const t0 = Date.now();
  await stopChild(child, 'done probe', 2000);
  assert.ok(Date.now() - t0 < 1000);
});
