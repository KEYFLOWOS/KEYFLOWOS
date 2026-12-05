/**
 * FU-SERVER-TEST-ID-NEEDLES: a short-number leak check over a body that carries generated ids.
 *
 * key-crm-visibility.integration.test.ts (CV-08l-a) checked `JSON.stringify(staff.logs)` for '7777', the total of an
 * invoice the STAFF member may not read. Those ai_execution_log rows carry `@default(cuid())` ids, and a cuid's base36
 * body can spell 7777 (about 1 run in 100,000 per row), so the check could fail with no figure served. A uuid's hex
 * body spells a 4-digit needle far more often (about 1 in 2,500 per uuid). withoutIds serializes a value with every
 * id-shaped token (a cuid, a uuid, an md5, sha1 or sha256 hex hash) masked, in every string and key at any depth,
 * and drops only the keys it is told to (a measured clock such as durationMs). Every other field is kept, so a figure
 * anywhere else, at any depth, as a number or inside text, is still found.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';
import { withoutIds, ID_SHAPES } from './helpers/without-ids.js';

/** A cuid v1 (`c` + 24 base36) whose random part spells the needle, as Prisma's `@default(cuid())` can write. */
const CUID_7777 = 'cmibq0x3k00017777zq4lh2vd';
const UUID_7777 = '3f2a7777-9b1c-4e0d-8a7f-0c1d2e3f4a5b';
const SHA256_7777 = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b78527777';

const logs = (extra: Record<string, unknown> = {}) => [
  {
    id: CUID_7777,
    businessId: 'v89k_biz',
    planId: 'v89k_cv08la_staff_inv',
    toolName: 'commerce_list_invoices',
    success: true,
    inputSummary: { limit: 20, sessionId: UUID_7777 },
    outputSummary: null,
    idempotencyKey: SHA256_7777,
    durationMs: 7777,
    createdAt: '2026-12-05T18:49:27.777Z',
    ...extra,
  },
];

describe('withoutIds: a figure check that an id cannot fail', () => {
  it('RED-BEFORE: the old check (JSON.stringify(...) not containing 7777) fails on a body whose only 7777 is in ids and a duration', () => {
    const body = logs();
    expect(CUID_7777).toMatch(/^c[a-z0-9]{24}$/);
    // The old CV-08l-a check would have failed here: no figure is served, yet the text contains 7777.
    expect(JSON.stringify(body)).toContain('7777');
    // The new check passes: ids masked, the measured duration dropped.
    expect(withoutIds(body, { dropKeys: ['durationMs'] })).not.toContain('7777');
  });

  it('each id shape is masked, alone or inside text, as a value or a key', () => {
    for (const id of [CUID_7777, UUID_7777, UUID_7777.toUpperCase(), SHA256_7777]) {
      expect(withoutIds({ id }), id).not.toContain('7777');
      expect(withoutIds({ note: `plan ${id} failed` }), id).not.toContain('7777');
      expect(withoutIds({ [id]: true }), id).not.toContain('7777');
      expect(withoutIds([[{ deep: { deeper: [id] } }]]), id).not.toContain('7777');
    }
    expect(ID_SHAPES.length).toBeGreaterThan(0);
  });

  it('a real 7777 is still caught in a nested field, as a number, a decimal string or inside text', () => {
    const leaks: Array<Record<string, unknown>> = [
      { outputSummary: { invoices: [{ id: CUID_7777, total: 7777 }] } },
      { outputSummary: { invoices: [{ id: CUID_7777, total: '7777.00' }] } },
      { outputSummary: { _truncated: true, _preview: `[{"id":"${CUID_7777}","subtotal":7777,` } },
      { inputSummary: { parameters: { amount: 7777 } } },
      { errorMessage: 'Invoice total 7777 exceeds the limit' },
      { toolResult: [[[{ value: 7777 }]]] },
      { outputSummary: { durationMs: 1, total: 7777 } },
    ];
    for (const extra of leaks) {
      const text = withoutIds(logs(extra), { dropKeys: ['durationMs'] });
      expect(text, JSON.stringify(extra)).toContain('7777');
    }
    // A figure standing beside an id in the same text is kept; only the id is masked.
    expect(withoutIds({ note: `${CUID_7777} 7777` })).toContain(' 7777');
    // A figure next to letters is not an id: a 25-character token that is not `c` + base36 stays.
    expect(withoutIds({ ref: 'INV-7777' })).toContain('7777');
    expect(withoutIds({ ref: 'x7777abcdefghijklmnopqrst' })).toContain('7777');
  });

  it('dropKeys drops the named keys at row level only (the value, or each element of a top-level array); a nested one is kept', () => {
    expect(withoutIds({ durationMs: 7777, kept: 4242 }, { dropKeys: ['durationMs'] })).toBe('{"kept":4242}');
    expect(withoutIds([{ durationMs: 7777 }, { durationMs: 7777, kept: 4242 }], { dropKeys: ['durationMs'] })).toBe('[{},{"kept":4242}]');
    // Below the row, a key named durationMs is payload: a figure under it is still found.
    expect(withoutIds({ nested: { durationMs: 7777 } }, { dropKeys: ['durationMs'] })).toContain('7777');
    expect(withoutIds([{ outputSummary: { durationMs: 'invoice 7777' } }], { dropKeys: ['durationMs'] })).toContain('7777');
    expect(withoutIds([[{ durationMs: 7777 }]], { dropKeys: ['durationMs'] })).toContain('7777');
    // Exact name only.
    expect(withoutIds({ DurationMs: 7777, durationMsTotal: 7777 }, { dropKeys: ['durationMs'] })).toBe('{"DurationMs":7777,"durationMsTotal":7777}');
    expect(withoutIds({ durationMs: 7777 })).toContain('7777');
  });

  it('id-shaped keys at one level stay distinct: a figure under the FIRST of several id keys is still found', () => {
    const cuidA = 'cmibq0x3k0001abcdzq4lh2vd';
    const cuidB = 'cmibq0x3k0002efghzq4lh2ve';
    expect(withoutIds({ [cuidA]: { total: 7777 }, [cuidB]: { total: 1 } })).toContain('7777');
    expect(withoutIds({ [cuidA]: { total: 1 }, [cuidB]: { total: 7777 } })).toContain('7777');
    expect(withoutIds({ [cuidA]: 7777, [UUID_7777]: 1, [SHA256_7777]: 2 })).toContain('7777');
    // Each masked key is distinct, in order, and no id survives.
    const text = withoutIds({ [cuidA]: 1, [cuidB]: 2, [UUID_7777]: 3 });
    expect(JSON.parse(text)).toEqual({ '<id#1>': 1, '<id#2>': 2, '<id#3>': 3 });
  });

  it('a masked key that collides with a key already in the output fails closed (throws) rather than dropping a value', () => {
    const cuidA = 'cmibq0x3k0001abcdzq4lh2vd';
    const cuidB = 'cmibq0x3k0002efghzq4lh2ve';
    const collision = /withoutIds: masked key .* collides/;
    // A literal `<id#n>` key in the payload, before or after the id key it collides with.
    expect(() => withoutIds({ '<id#1>': 7777, [cuidA]: 1 })).toThrow(collision);
    expect(() => withoutIds({ [cuidA]: 7777, '<id#1>': 1 })).toThrow(collision);
    expect(() => withoutIds({ [cuidA]: 1, '<id#2>': 7777, [cuidB]: 2 })).toThrow(collision);
    // An id glued into a key, beside a literal key of the masked form.
    expect(() => withoutIds({ [`total_${cuidA}`]: 7777, 'total_<id#1>': 1 })).toThrow(collision);
    // Nested and inside a top-level array: still checked per object.
    expect(() => withoutIds([{ outputSummary: { [cuidA]: 7777, '<id#1>': 1 } }])).toThrow(collision);
    // No collision: a literal `<id>` key, and the same `<id#1>` in two different objects, keep every value.
    expect(JSON.parse(withoutIds({ '<id>': 7777, [cuidA]: 1 }))).toEqual({ '<id>': 7777, '<id#1>': 1 });
    expect(JSON.parse(withoutIds({ a: { [cuidA]: 7777 }, b: { [cuidB]: 1 } }))).toEqual({ a: { '<id#1>': 7777 }, b: { '<id#1>': 1 } });
  });

  it('a hash is masked only as a 32-, 40- or 64-character hex run with an a-f letter; a figure glued to it, or a long digit run, stays', () => {
    const md5 = 'd41d8cd98f00b204e9800998ecf8427e';
    const sha1 = 'da39a3ee5e6b4b0d3255bfef95601890afd80709';
    for (const hash of [md5, sha1, SHA256_7777]) expect(withoutIds({ hash }), hash).toBe('{"hash":"<id>"}');
    expect(withoutIds({ v: `7777${md5}` })).toContain('7777');
    expect(withoutIds({ v: `${md5}7777` })).toContain('7777');
    expect(withoutIds({ v: `7777${SHA256_7777}` })).toContain('7777');
    expect(withoutIds({ v: `${SHA256_7777.slice(0, 60)}7777x` })).toContain('7777');
    expect(withoutIds({ v: '0000000000000000000000000007777' + '0' })).toContain('7777');
    expect(withoutIds({ v: '7'.repeat(32) })).toContain('7777');
    expect(withoutIds({ v: '7'.repeat(64) })).toContain('7777');
  });

  it('serializes as JSON does: Dates and Decimals by toJSON, undefined dropped, null and primitives kept', () => {
    expect(withoutIds({ at: new Date('2026-12-05T00:00:00.000Z'), gone: undefined, none: null })).toBe('{"at":"2026-12-05T00:00:00.000Z","none":null}');
    expect(withoutIds({ total: { toJSON: () => '7777' } })).toContain('7777');
    expect(withoutIds(7777)).toBe('7777');
    expect(withoutIds(null)).toBe('null');
    expect(withoutIds(undefined)).toBe('null');
  });

  it('key-crm-visibility CV-08l-a checks the STAFF logs for 7777 with ids masked', () => {
    const src = readFileSync(join(__dirname, 'key-crm-visibility.integration.test.ts'), 'utf8');
    expect(src).not.toContain("expect(JSON.stringify(staff.logs)).not.toContain('7777')");
    expect(src).toContain("expect(withoutIds(staff.logs, { dropKeys: ['durationMs'] })).not.toContain('7777')");
  });
});
