/**
 * E1 CAP-NON-PHI-GUARD — T2 / AC1 registry completeness (static) and PRE-E1-1 (DI).
 *
 * Every id in NON_PHI_SURFACES must have at least one `nonPhiBoundary.enforce({ ... surface: '<id>' ... })`
 * call site in apps/server/src (non-test code), and every enforce call site must name a registry id,
 * so a new person-linked writer cannot be guarded off-registry and a registry entry cannot go stale.
 * Pattern of the rest-scope census (CEN-12a, cited in packages/shared/src/v1-modules.ts): read the
 * source, diff it with the list, fail on either direction.
 */
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { NON_PHI_SURFACES } from '@keyflow/shared';

const SRC = resolve(__dirname, '..', '..');

function sourceFiles(dir: string, acc: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      if (name === 'node_modules' || name === '__tests__') continue;
      sourceFiles(full, acc);
    } else if (name.endsWith('.ts') && !name.endsWith('.spec.ts') && !name.endsWith('.test.ts') && !name.endsWith('.d.ts')) {
      acc.push(full);
    }
  }
  return acc;
}

/** Strips line and block comments so a commented-out call site never counts. */
function codeOnly(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/[^\n]*/g, '$1');
}

/** Each `.enforce({ ... })` argument object, with the surface literal it names (or null when not a literal). */
function enforceCallSurfaces(src: string): Array<string | null> {
  const out: Array<string | null> = [];
  const code = codeOnly(src);
  const re = /\.enforce\(\s*\{/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(code))) {
    // Walk to the matching close brace of the argument object.
    let depth = 0;
    let end = m.index + m[0].length - 1;
    for (let i = end; i < code.length; i++) {
      if (code[i] === '{') depth++;
      else if (code[i] === '}') {
        depth--;
        if (depth === 0) {
          end = i;
          break;
        }
      }
    }
    const body = code.slice(m.index, end + 1);
    const lit = /\bsurface:\s*'([^']+)'/.exec(body);
    out.push(lit ? lit[1] : null);
  }
  return out;
}

function callSitesById(): Map<string, string[]> {
  const sites = new Map<string, string[]>();
  for (const file of sourceFiles(SRC)) {
    const src = readFileSync(file, 'utf8');
    if (!src.includes('.enforce(')) continue;
    for (const id of enforceCallSurfaces(src)) {
      const key = id ?? '<non-literal>';
      const rel = relative(SRC, file).split(sep).join('/');
      sites.set(key, [...(sites.get(key) ?? []), rel]);
    }
  }
  return sites;
}

describe('E1 AC1 / T2 — NON_PHI_SURFACES and enforce() call sites agree', () => {
  const sites = callSitesById();
  const registry = new Set(NON_PHI_SURFACES.map((s) => s.id));

  it('the reader saw its input: server source files, registry ids and enforce() call sites', () => {
    expect(sourceFiles(SRC).length).toBeGreaterThan(500);
    expect(registry.size).toBeGreaterThan(10);
    expect([...sites.values()].flat().length).toBeGreaterThanOrEqual(registry.size);
  });

  it('every registry id has at least one enforce() call site', () => {
    const missing = [...registry].filter((id) => !sites.has(id));
    expect(missing, `registry ids with no enforce({ surface }) call site: ${missing.join(', ')}`).toEqual([]);
  });

  it('every enforce() call site names a registry id as a string literal', () => {
    const offRegistry = [...sites.keys()].filter((id) => !registry.has(id));
    expect(
      offRegistry.map((id) => `${id} @ ${(sites.get(id) ?? []).join(', ')}`),
      'enforce() call sites whose surface is not in NON_PHI_SURFACES (or is not a literal)',
    ).toEqual([]);
  });

  it('negative controls: the reader finds literal, non-literal and commented-out call sites correctly', () => {
    const sample = `
      await this.nonPhiBoundary.enforce({ businessId, surface: 'crm.note.add', payload: { body } });
      await this.nonPhiBoundary.enforce({ businessId, surface: dynamicId, payload: { nested: { a: 1 } } });
      // await this.nonPhiBoundary.enforce({ businessId, surface: 'ghost.surface', payload });
      /* await x.enforce({ surface: 'ghost.two' }) */
    `;
    expect(enforceCallSurfaces(sample)).toEqual(['crm.note.add', null]);
  });
});

describe('E1 PRE-E1-1 — the guard reaches every writer through DI', () => {
  const WRITERS = [
    'modules/crm/crm.service.ts',
    'modules/crm/crm-timeline.service.ts',
    'modules/crm/custom-field-definition.service.ts',
    'modules/ai/ai-memory.service.ts',
    'modules/ai/semantic-memory.service.ts',
    'modules/bookings/bookings.service.ts',
    'modules/lead-forms/lead-forms.service.ts',
    'modules/commerce/commerce.service.ts',
    'modules/capabilities/workspace-capability-store.service.ts',
  ];

  for (const rel of WRITERS) {
    it(`${rel} injects NonPhiBoundaryService and no longer builds it as a bare field`, () => {
      const src = codeOnly(readFileSync(join(SRC, rel), 'utf8'));
      expect(src).toMatch(/@Inject\(NonPhiBoundaryService\)/);
      expect(src).not.toMatch(/=\s*new NonPhiBoundaryService\(\s*\)/);
    });
  }

  it('NonPhiBoundaryModule is global and registered in AppModule', () => {
    const mod = readFileSync(join(SRC, 'core/capabilities/non-phi-boundary.module.ts'), 'utf8');
    expect(mod).toMatch(/@Global\(\)/);
    expect(mod).toMatch(/exports:\s*\[NonPhiBoundaryService\]/);
    const app = codeOnly(readFileSync(join(SRC, 'app.module.ts'), 'utf8'));
    expect(app).toMatch(/\bNonPhiBoundaryModule,/);
  });
});
