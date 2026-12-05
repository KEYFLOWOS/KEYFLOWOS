/**
 * FU-SERVER-TEST-ID-NEEDLES: a value serialized for a short-number figure check, with every generated id masked.
 *
 * A body checked with `JSON.stringify(body)).not.toContain('7777')` fails with no figure served when an id in it
 * spells the needle: a cuid's base36 body about once in 100,000 per id for 4 digits, a uuid's hex body about once in
 * 2,500. withoutIds masks each id-shaped token (ID_SHAPES) in every string and every key, at any depth, and drops
 * only the keys named in dropKeys (at any depth; meant for a measured clock such as durationMs). Every other field is
 * kept, so a figure anywhere else, as a number, a decimal string or inside text (a `_preview`, an error message), is
 * still found. An id-shaped token cannot carry a figure: a cuid is `c` + 24 base36, a uuid is hex 8-4-4-4-12, a hash
 * is 32 or more hex characters, each standing alone (not part of a longer run of letters or digits).
 * Pinned by test/figure-without-ids.test.ts.
 *
 * JavaScript on purpose, like sql-like.js: apps/server/tsconfig.json pins rootDir to ./src and includes test/**.
 */

const EDGE_BEFORE = '(?<![A-Za-z0-9])';
const EDGE_AFTER = '(?![A-Za-z0-9])';

/** The generated-id shapes masked: Prisma `@default(cuid())`, `@default(uuid())` and crypto.randomUUID, hex hashes. */
export const ID_SHAPES = [
  new RegExp(`${EDGE_BEFORE}c[a-z0-9]{24}${EDGE_AFTER}`, 'g'),
  new RegExp(`${EDGE_BEFORE}[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}${EDGE_AFTER}`, 'g'),
  new RegExp(`${EDGE_BEFORE}[0-9a-fA-F]{32,}${EDGE_AFTER}`, 'g'),
];

/** @param {string} text */
const mask = (text) => ID_SHAPES.reduce((out, shape) => out.replace(shape, '<id>'), text);

/**
 * @param {unknown} value
 * @param {Set<string>} drop
 * @returns {unknown}
 */
function masked(value, drop) {
  if (typeof value === 'string') return mask(value);
  if (Array.isArray(value)) return value.map((item) => masked(item, drop));
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => !drop.has(key))
        .map(([key, item]) => [mask(key), masked(item, drop)]),
    );
  }
  return value;
}

/**
 * @param {unknown} value
 * @param {{ dropKeys?: string[] }} [options]
 * @returns {string}
 */
export function withoutIds(value, { dropKeys = [] } = {}) {
  // Through JSON first, so Dates, Decimals and anything with toJSON read as they are served.
  const json = JSON.stringify(value);
  if (json === undefined) return 'null';
  return JSON.stringify(masked(JSON.parse(json), new Set(dropKeys)));
}
