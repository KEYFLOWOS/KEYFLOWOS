/**
 * Suite-build probe (FU-CI-SPEC-SUITE-THROW-EXITS-0). Preload with
 * `node --import=<this file> <spec>`: the spec's module is evaluated with
 * `node:test` replaced by ./node-test-shim.mjs, which builds every suite and
 * runs no test or hook. While a suite callback runs, this records
 *   - any throw out of it (also a rejection of an async callback), and
 *   - every file-system or child-process call it makes (the work that can
 *     throw on a moved folder, a missing file or a failing command),
 * and on exit prints one line: SUITE_BUILD_PROBE_REPORT followed by the JSON
 * list of findings. scripts/ci/spec-suite-level-work.spec.mjs reads it.
 *
 * Why: under Node 22 (CI's NODE_VERSION), a throw in a `describe` callback
 * prints `not ok` for the suite but `node --test` reports `# fail 0` and
 * exits 0, so a gate whose inputs are read at suite level passes when it
 * cannot read them. The same throw in an `it` or a `before` hook exits 1.
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import childProcess from 'node:child_process';
import fs from 'node:fs';
import { register, syncBuiltinESMExports } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPORT_MARK = 'SUITE_BUILD_PROBE_REPORT ';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const scope = new AsyncLocalStorage();
const findings = [];

/** The stack frames outside this probe and Node's internals (innermost first, at most three): the spec lines that made the call. */
function callerFrames(stack) {
  const frames = [];
  for (const line of String(stack || '').split('\n').slice(1)) {
    const m = line.match(/\(?((?:file:\/\/)?[^\s()]+):(\d+):\d+\)?\s*$/);
    if (!m) continue;
    const file = m[1].startsWith('file://') ? fileURLToPath(m[1]) : m[1];
    if (file.startsWith('node:') || !path.isAbsolute(file) || file.startsWith(HERE + path.sep)) continue;
    frames.push(`${path.relative(process.cwd(), file).split(path.sep).join('/')}:${m[2]}`);
    if (frames.length === 3) break;
  }
  return frames.length ? frames.join(' <- ') : '<unknown>';
}

function record(kind, detail, stack) {
  findings.push({ suite: scope.getStore().join(' > '), kind, detail, at: callerFrames(stack) });
}

function thrown(e) {
  return `${(e && e.name) || 'Error'}: ${String((e && e.message) || e).split('\n')[0]}`;
}

globalThis[Symbol.for('keyflowos.suiteBuildProbe')] = {
  buildSuite(name, fn) {
    const chain = [...(scope.getStore() || []), name];
    scope.run(chain, () => {
      try {
        const r = fn({ name, signal: new AbortController().signal });
        if (r && typeof r.then === 'function') {
          Promise.resolve(r).catch((e) => record('throw', thrown(e), e && e.stack));
        }
      } catch (e) {
        record('throw', thrown(e), e && e.stack);
      }
    });
  },
};

function arg0(a) {
  if (a instanceof URL && a.protocol === 'file:') a = fileURLToPath(a);
  if (typeof a === 'string' && path.isAbsolute(a)) a = path.relative(process.cwd(), a).split(path.sep).join('/') || '.';
  if (typeof a === 'string') return JSON.stringify(a.length > 80 ? `${a.slice(0, 77)}...` : a);
  if (a instanceof URL) return JSON.stringify(a.href);
  return typeof a;
}

function wrap(obj, label, names) {
  for (const name of names) {
    const orig = obj[name];
    if (typeof orig !== 'function') continue;
    obj[name] = function probed(...args) {
      if (scope.getStore()) record('io', `${label}.${name}(${arg0(args[0])})`, new Error().stack);
      return orig.apply(this, args);
    };
  }
}

const FS_SYNC = Object.keys(fs).filter((k) => k.endsWith('Sync'));
const FS_ASYNC = ['readFile', 'readdir', 'stat', 'lstat', 'access', 'exists', 'opendir', 'open', 'realpath', 'readlink'];
wrap(fs, 'fs', [...FS_SYNC, ...FS_ASYNC]);
wrap(fs.promises, 'fs.promises', Object.keys(fs.promises));
wrap(childProcess, 'child_process', ['exec', 'execFile', 'execFileSync', 'execSync', 'fork', 'spawn', 'spawnSync']);
syncBuiltinESMExports();

register('./hooks.mjs', import.meta.url);

process.on('exit', () => {
  process.stdout.write(`\n${REPORT_MARK}${JSON.stringify(findings)}\n`);
});
