/**
 * Stand-in for `node:test` under the suite-build probe. Suites (`describe`,
 * `suite` and their .skip/.only/.todo forms, also as `test.describe`) run
 * their callback at once, inside the probe's suite-build scope; tests and
 * hooks are recorded nowhere and never run. Everything else is the real
 * module (`mock`, `run`, `snapshot`, ...). The default export also stands
 * for the CommonJS module (`require('node:test')`, register.mjs).
 */
import realTest from 'node:test';

export * from 'node:test';

const probe = globalThis[Symbol.for('keyflowos.suiteBuildProbe')];
if (!probe) throw new Error('node-test-shim.mjs loaded without scripts/ci/suite-build-probe/register.mjs');

function suiteFn(...args) {
  const fn = args.find((a) => typeof a === 'function');
  const name = typeof args[0] === 'string' ? args[0] : (fn && fn.name) || '<anonymous suite>';
  if (fn) probe.buildSuite(name, fn);
}
function noop() {}
function variants(fn) {
  return Object.assign(fn, { skip: fn, only: fn, todo: fn });
}

export const describe = variants((...a) => suiteFn(...a));
export const suite = variants((...a) => suiteFn(...a));
export const it = variants(noop);
export const test = variants(function test() {});
export const before = noop;
export const after = noop;
export const beforeEach = noop;
export const afterEach = noop;

Object.assign(test, { describe, suite, it, test, before, after, beforeEach, afterEach, mock: realTest.mock });
// The rest of the real module's properties, so `require('node:test')` and
// `process.getBuiltinModule('node:test')`, which register.mjs answer with this
// object, see the same names an import does.
for (const key of Object.keys(realTest)) if (!(key in test)) test[key] = realTest[key];
export default test;
