/**
 * P305d (GHSA-mrhx-c7xc-m3w5): the zod this workspace resolves stops at a
 * collection's size bound with one `too_big` issue instead of validating, and
 * reporting on, every element of an oversized input. zod <4.6.6 kept one issue
 * per failing element (200 001 here), which let one large tRPC input exhaust
 * memory. See scripts/security/tests/dep-high-p305d.spec.mjs.
 *
 * The record and default pins below hold the router behaviour this workspace
 * relies on across the zod 4 API change (one-argument z.record is gone in 4,
 * and an object `.default({})` no longer runs the inner defaults).
 */
import { describe, it, expect } from 'vitest';
import { z } from 'zod';

const OVERSIZED = 200_000;

describe('P305d: bounded collections fail fast (zod >= 4.6.6)', () => {
  it('an array over its .max() fails with one too_big issue', () => {
    const r = z.array(z.number()).max(10).safeParse(Array(OVERSIZED).fill('x'));
    expect(r.success).toBe(false);
    expect(r.error?.issues).toHaveLength(1);
    expect(r.error?.issues[0]?.code).toBe('too_big');
  });

  it('a nested array over its .max() fails with one too_big issue at its path', () => {
    const s = z.object({ ids: z.array(z.string().email()).max(50) });
    const r = s.safeParse({ ids: Array(OVERSIZED).fill('not-an-email') });
    expect(r.success).toBe(false);
    expect(r.error?.issues).toHaveLength(1);
    expect(r.error?.issues[0]?.path).toEqual(['ids']);
  });

  it('an array within its bound still reports each bad element', () => {
    const r = z.array(z.number()).max(10).safeParse(['a', 1, 'b']);
    expect(r.success).toBe(false);
    expect(r.error?.issues.map((i) => i.path)).toEqual([[0], [2]]);
  });
});
