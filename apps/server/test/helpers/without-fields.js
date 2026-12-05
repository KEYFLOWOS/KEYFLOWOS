/**
 * FU-SERVER-TEST-TS-FIGURES-SWEEP round 1: a value serialized for a figure check, without the named top-level fields
 * that hold a clock (an ISO time such as `generatedAt` carries a 3-digit millisecond run, `….999Z`, that a bare
 * figure such as 999 can match). Every other field, at any depth, is kept. Pinned by test/served-text-figures.test.ts.
 *
 * JavaScript on purpose, like sql-like.js: apps/server/tsconfig.json pins rootDir to ./src and includes test/**.
 */

/**
 * @param {unknown} value
 * @param {string[]} fields
 * @returns {string}
 */
export function withoutFields(value, fields) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return JSON.stringify(value);
  const drop = new Set(fields);
  return JSON.stringify(Object.fromEntries(Object.entries(value).filter(([key]) => !drop.has(key))));
}
