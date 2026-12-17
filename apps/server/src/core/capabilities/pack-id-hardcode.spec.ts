/**
 * ATLAS-E6 AC11 / T6 (packet Claude-RSCH-20261217-E6-r2; LC-D57b, D-388): no
 * product code outside the pack data names an industry pack id or a pilot slug.
 *
 * Engines ask isCapabilityEnabled / isCapabilityOn and never test a pack id,
 * pilot slug or business id. This reads every non-test .ts/.tsx file under
 * apps/server/src, apps/web/src and packages/shared/src (spec, test, __tests__
 * and __fixtures__ excluded) for a string literal equal to a pack id from
 * INDUSTRY_ARCHETYPE_PACKS or a pilot slug; the one file allowed to hold pack
 * ids is the pack data itself, packages/shared/src/capabilities/archetype-packs.ts.
 * The pilot slugs live in this test only (OQ1=A: a business picks its pack;
 * nothing is coded per pilot). It also pins that NON_PHI_ARCHETYPE_KEYWORDS
 * holds no pack id.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { INDUSTRY_ARCHETYPE_PACKS } from '@keyflow/shared';

const REPO = resolve(__dirname, '../../../../..');
const ROOTS = ['apps/server/src', 'apps/web/src', 'packages/shared/src'];
const PACK_DATA = 'packages/shared/src/capabilities/archetype-packs.ts';
const PILOT_SLUGS = [
  'med_domain',
  'caribbean_hearing_solutions',
  'clinic_ops_non_phi',
  'continental_hvac',
  'hair_by_jill',
  'caoh',
  'hardware_store',
  'accounting_finance',
  'insurance_agency',
];

function productFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = join(dir, d.name);
    if (d.isDirectory()) {
      return ['node_modules', '__tests__', '__fixtures__', '__mocks__', '.next', 'dist'].includes(d.name) ? [] : productFiles(p);
    }
    if (!/\.(ts|tsx)$/.test(d.name) || /\.(spec|test)\.tsx?$/.test(d.name) || d.name.endsWith('.d.ts')) return [];
    return [p];
  });
}

describe('ATLAS-E6 AC11: no pack id or pilot slug in product code', () => {
  const packIds = Object.keys(INDUSTRY_ARCHETYPE_PACKS);
  const tokens = [...packIds, ...PILOT_SLUGS];

  it('reads the pack list', () => {
    expect(packIds.length).toBe(11);
  });

  it('no string literal outside the pack data equals a pack id or a pilot slug', () => {
    const hits: string[] = [];
    for (const root of ROOTS) {
      for (const file of productFiles(join(REPO, root))) {
        const rel = relative(REPO, file).split(sep).join('/');
        if (rel === PACK_DATA) continue;
        const text = readFileSync(file, 'utf8');
        for (const token of tokens) {
          const literal = new RegExp(`(['"\`])${token}\\1`);
          if (literal.test(text)) hits.push(`${rel}: ${token}`);
        }
      }
    }
    expect(hits).toEqual([]);
  });

  it('NON_PHI_ARCHETYPE_KEYWORDS holds no pack id', () => {
    const text = readFileSync(join(REPO, 'apps/server/src/core/capabilities/non-phi-boundary.service.ts'), 'utf8');
    const m = /NON_PHI_ARCHETYPE_KEYWORDS\s*=\s*new Set<string>\(\[([\s\S]*?)\]\)/.exec(text);
    expect(m, 'NON_PHI_ARCHETYPE_KEYWORDS not found').not.toBeNull();
    for (const id of packIds) expect(m![1].includes(`'${id}'`), id).toBe(false);
  });
});
