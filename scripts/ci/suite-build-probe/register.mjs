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
 * FU-CI-SUITE-PROBE-HARDEN: `node:test` reached without an ESM import
 * (`createRequire(...)('node:test')`, `require('node:test')`,
 * `process.getBuiltinModule('node:test')`) is the shim too, so those suites
 * are built under the probe as well (the ESM resolve hook alone does not see a
 * CJS require or getBuiltinModule). A `process.exit` call while the spec loads
 * or its suites are built is a finding and the probe exits 1: under
 * `node --test` it would stop the file there, and the suites not yet built
 * would vanish from the count with the run passing.
 *
 * Why: under Node 22 (CI's NODE_VERSION), a throw in a `describe` callback
 * prints `not ok` for the suite but `node --test` reports `# fail 0` and
 * exits 0, so a gate whose inputs are read at suite level passes when it
 * cannot read them. The same throw in an `it` or a `before` hook exits 1.
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import childProcess from 'node:child_process';
import fs from 'node:fs';
import Module, { register, syncBuiltinESMExports } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const USE_STDIN_NONCE = process.env.KF_SUITE_BUILD_PROBE_STDIN_NONCE === '1';
delete process.env.KF_SUITE_BUILD_PROBE_STDIN_NONCE;
const REPORT_NONCE = USE_STDIN_NONCE ? fs.readFileSync(0, 'utf8').trim() : '';
const REPORT_MARK = REPORT_NONCE ? `SUITE_BUILD_PROBE_REPORT_${REPORT_NONCE} ` : 'SUITE_BUILD_PROBE_REPORT ';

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
  const chain = scope.getStore();
  findings.push({ suite: chain ? chain.join(' > ') : '<module level>', kind, detail, at: callerFrames(stack) });
}

function thrown(e) {
  return `${(e && e.name) || 'Error'}: ${String((e && e.message) || e).split('\n')[0]}`;
}

function isNonZeroExitCode(code) {
  return code !== undefined && code !== null && Number(code) !== 0;
}

globalThis[Symbol.for('keyflowos.suiteBuildProbe')] = {
  buildSuite(name, fn) {
    const chain = [...(scope.getStore() || []), name];
    scope.run(chain, () => {
      const prevExitCode = process.exitCode;
      try {
        const r = fn({ name, signal: new AbortController().signal });
        if (r && typeof r.then === 'function') {
          Promise.resolve(r)
            .then(() => {
              if (process.exitCode !== prevExitCode && isNonZeroExitCode(process.exitCode)) {
                record('exitCode', `process.exitCode = ${String(process.exitCode)}`, new Error().stack);
              }
            })
            .catch((e) => record('throw', thrown(e), e && e.stack));
        } else if (process.exitCode !== prevExitCode && isNonZeroExitCode(process.exitCode)) {
          record('exitCode', `process.exitCode = ${String(process.exitCode)}`, new Error().stack);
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

// node:test by require or getBuiltinModule is the shim (R1, R2). The shim is
// imported by path, so the resolve hook hands it the real module.
const NODE_TEST = new Set(['node:test', 'test']);
const { default: shimTest } = await import('./node-test-shim.mjs');
const load = Module._load;
Module._load = function probedLoad(request, ...rest) {
  if (NODE_TEST.has(request)) return shimTest;
  return load.call(this, request, ...rest);
};
if (typeof process.getBuiltinModule === 'function') {
  const getBuiltin = process.getBuiltinModule;
  process.getBuiltinModule = function probedGetBuiltinModule(id) {
    if (NODE_TEST.has(id)) return shimTest;
    return getBuiltin.call(process, id);
  };
}

// process.exit while the spec loads or its suites are built is a finding, and fails the probe (R5).
const exit = process.exit;
process.exit = function probedExit(code) {
  record('exit', `process.exit(${code === undefined ? '' : String(code)})`, new Error().stack);
  return exit.call(process, 1);
};

// FU-CI-GATE-HARDEN-3: `beforeExit` runs only when the spec finished loading without an uncaught error, so a
// non-zero `process.exitCode` here came from the spec itself rather than Node's ESM loader failing.
process.on('beforeExit', () => {
  if (isNonZeroExitCode(process.exitCode) && !findings.some((f) => f.kind === 'exit' || f.kind === 'exitCode')) {
    findings.push({
      suite: '<module level>',
      kind: 'exitCode',
      detail: `process.exitCode = ${String(process.exitCode)}`,
      at: '<module level>',
    });
  }
});

process.on('exit', () => {
  process.stdout.write(`\n${REPORT_MARK}${JSON.stringify(findings)}\n`);
});
