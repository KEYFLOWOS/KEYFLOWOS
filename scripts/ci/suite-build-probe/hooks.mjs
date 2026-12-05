/**
 * Module hooks for the suite-build probe (FU-CI-SPEC-SUITE-THROW-EXITS-0).
 * Every `node:test` import resolves to ./node-test-shim.mjs, except the
 * shim's own import of the real module. Registered by ./register.mjs.
 */
const SHIM = new URL('./node-test-shim.mjs', import.meta.url).href;

export async function resolve(specifier, context, nextResolve) {
  if ((specifier === 'node:test' || specifier === 'test') && context.parentURL !== SHIM) {
    return { url: SHIM, shortCircuit: true };
  }
  return nextResolve(specifier, context);
}
