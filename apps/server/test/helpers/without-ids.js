/**
 * FU-SERVER-TEST-ID-NEEDLES: a value serialized for a short-number figure check, with every generated id masked.
 *
 * A body checked with `JSON.stringify(body)).not.toContain('7777')` fails with no figure served when an id in it
 * spells the needle: a cuid's base36 body about once in 100,000 per id for 4 digits, a uuid's hex body about once in
 * 2,500. withoutIds masks each id-shaped token (ID_SHAPES) in every string and every key, at any depth, and drops
 * only the keys named in dropKeys, at row level (the value itself, or each element of a top-level array; meant for a
 * measured clock such as a log row's durationMs). Every other field is kept, so a figure anywhere else, as a number,
 * a decimal string or inside text (a `_preview`, an error message), is still found.
 *
 * What it never hides (round 2, idn-security.md):
 *   - Keys: id-shaped keys at one level mask to distinct `<id#1>`, `<id#2>`, … in order, so a map keyed by id keeps
 *     every entry (one shared `<id>` merged them and kept only the last value).
 *     A masked key that equals another key of the same object (a payload key that is literally `<id#1>`, or
 *     `total_<id#1>` beside `'total_' + cuid`) throws instead of overwriting (FU-SERVER-TEST-ID-MASK-LITERAL-KEY).
 *   - Glued figures: each shape stands alone (no letter or digit on either side). A hash is exactly 32, 40 or 64 hex
 *     characters with at least one a-f letter, so a figure glued to a hash (`'7777' + sha`) and an all-digit run
 *     are kept. A cuid is `c` + 24 lowercase base36; a uuid is hex 8-4-4-4-12.
 *   - Nested clocks: a key named in dropKeys below the row is payload, and is kept.
 * Pinned by test/figure-without-ids.test.ts.
 *
 * JavaScript on purpose, like sql-like.js: apps/server/tsconfig.json pins rootDir to ./src and includes test/**.
 */

const EDGE_BEFORE = '(?<![A-Za-z0-9])';
const EDGE_AFTER = '(?![A-Za-z0-9])';
const HEX = '[0-9a-fA-F]';

/** The generated-id shapes masked: Prisma `@default(cuid())`, `@default(uuid())` and crypto.randomUUID, md5/sha1/sha256 hex. */
export const ID_SHAPES = [
  new RegExp(`${EDGE_BEFORE}c[a-z0-9]{24}${EDGE_AFTER}`, 'g'),
  new RegExp(`${EDGE_BEFORE}${HEX}{8}-${HEX}{4}-${HEX}{4}-${HEX}{4}-${HEX}{12}${EDGE_AFTER}`, 'g'),
  // The lookahead sees only this run (the edge after it is not hex): it must hold an a-f letter.
  new RegExp(`${EDGE_BEFORE}(?=${HEX}*[a-fA-F])(?:${HEX}{64}|${HEX}{40}|${HEX}{32})${EDGE_AFTER}`, 'g'),
];

/** @param {string} text */
const mask = (text) => ID_SHAPES.reduce((out, shape) => out.replace(shape, '<id>'), text);

/**
 * Each id-shaped key of one object masks to its own `<id#n>`, so no two entries merge.
 * @param {string} key
 * @param {{ n: number }} seen
 */
const maskKey = (key, seen) => ID_SHAPES.reduce((out, shape) => out.replace(shape, () => `<id#${++seen.n}>`), key);

/**
 * @param {unknown} value
 * @param {Set<string>} drop keys dropped at this level only
 * @returns {unknown}
 */
function masked(value, drop) {
  const none = new Set();
  if (typeof value === 'string') return mask(value);
  if (Array.isArray(value)) return value.map((item) => masked(item, none));
  if (value && typeof value === 'object') {
    const seen = { n: 0 };
    /** @type {Map<string, unknown>} */
    const out = new Map();
    for (const [key, item] of Object.entries(value)) {
      if (drop.has(key)) continue;
      const outKey = maskKey(key, seen);
      // Fail closed: a payload key that already reads `<id#n>` would otherwise overwrite (or be overwritten by) a
      // masked id key, and the figure under one of them would be lost.
      if (out.has(outKey)) {
        throw new Error(`withoutIds: masked key ${JSON.stringify(outKey)} (from ${JSON.stringify(key)}) collides with another key in the same object; a value would be lost`);
      }
      out.set(outKey, masked(item, none));
    }
    return Object.fromEntries(out);
  }
  return value;
}

/**
 * @param {unknown} value
 * @param {{ dropKeys?: string[] }} [options] keys dropped at row level: on the value, or on each element of a top-level array
 * @returns {string}
 */
export function withoutIds(value, { dropKeys = [] } = {}) {
  // Through JSON first, so Dates, Decimals and anything with toJSON read as they are served.
  const json = JSON.stringify(value);
  if (json === undefined) return 'null';
  const plain = JSON.parse(json);
  const drop = new Set(dropKeys);
  const out = Array.isArray(plain) ? plain.map((row) => masked(row, drop)) : masked(plain, drop);
  return JSON.stringify(out);
}
