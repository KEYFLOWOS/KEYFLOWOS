/**
 * Shrink-only AST census of every production `skipTenantIsolation(...)` /
 * `__skipTenantIsolation` opt-out across `apps/server/src`, `apps/voice-agent/src`,
 * `packages/db/src`, and `packages/api/src` (P316 / FG-PRISMA-TENANT-EXT, D-331 / D-334 N-7).
 *
 * Tracked as a shrink-only ledger in `scripts/os/ledger-sizes.mjs`
 * (`tenant.skip_isolation_files` and `tenant.skip_isolation_sites`).
 */
import fs from 'node:fs';
import path from 'node:path';
import * as ts from 'typescript';
import { describe, it, expect } from 'vitest';

const REPO_ROOT = path.resolve(__dirname, '../../../../..');
const SCAN_ROOTS = ['apps/server/src', 'apps/voice-agent/src', 'packages/db/src', 'packages/api/src'];
const INFRA_SELF_FILES = new Set(['packages/db/src/client.ts', 'packages/db/src/index.ts']);

/**
 * Shrink-only ledger of production files permitted to call `skipTenantIsolation`
 * or reference `__skipTenantIsolation`, with exact site counts.
 */
const ACKNOWLEDGED_SKIP_TENANT_ISOLATION: Record<string, number> = {
  'apps/server/src/modules/admin-analytics/admin-analytics.service.ts': 3,
  'apps/server/src/modules/ai/cross-business-intelligence.service.ts': 1,
  'apps/server/src/modules/diagnostics/diagnostics.service.ts': 2,
  'apps/server/src/modules/education/education.service.ts': 1,
  'apps/server/src/modules/finance/posting.service.ts': 2,
  'apps/server/src/modules/identity/founding-membership.service.ts': 2,
  'apps/server/src/modules/identity/identity.service.ts': 5,
  'apps/server/src/modules/key-connector/health/health-check.service.ts': 1,
  'apps/server/src/modules/keystore/keystore.service.ts': 1,
  'apps/server/src/modules/site/presence/presence.service.ts': 1,
  'apps/server/src/modules/site/presence/storefront-intelligence.service.ts': 1,
};

function walkProductionTs(dir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === '__tests__') continue;
      walkProductionTs(full, out);
    } else if (/\.ts$/.test(entry.name) && !/\.(spec|test)\.ts$/.test(entry.name) && !entry.name.endsWith('.d.ts')) {
      out.push(full);
    }
  }
  return out.sort();
}

const TARGET_NAMES = new Set(['skipTenantIsolation', '__skipTenantIsolation']);

function isInsideImportDeclaration(node: ts.Node): boolean {
  let cur: ts.Node | undefined = node.parent;
  while (cur) {
    if (ts.isImportDeclaration(cur)) return true;
    cur = cur.parent;
  }
  return false;
}

function isPropertyOrMemberName(node: ts.Node): boolean {
  const p = node.parent;
  if (!p) return false;
  if (ts.isPropertyAccessExpression(p) && p.name === node) return true;
  if (ts.isPropertyAssignment(p) && p.name === node) return true;
  if (ts.isGetAccessorDeclaration(p) && p.name === node) return true;
  if (ts.isSetAccessorDeclaration(p) && p.name === node) return true;
  if (ts.isMethodDeclaration(p) && p.name === node) return true;
  if (ts.isPropertyDeclaration(p) && p.name === node) return true;
  if (ts.isPropertySignature(p) && p.name === node) return true;
  if (ts.isBindingElement(p) && (p.propertyName === node || p.name === node)) return true;
  if (ts.isExportSpecifier(p) && (p.propertyName === node || p.name === node)) return true;
  return false;
}

function countSkipTenantSites(sourceText: string, fileName = 'file.ts'): number {
  if (!sourceText.includes('skipTenantIsolation') && !sourceText.includes('\\u') && !sourceText.includes('\\x')) {
    return 0;
  }
  const sf = ts.createSourceFile(fileName, sourceText, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const aliases = new Set<string>(['skipTenantIsolation']);

  for (const stmt of sf.statements) {
    if (!ts.isImportDeclaration(stmt) || !stmt.importClause?.namedBindings) continue;
    const bindings = stmt.importClause.namedBindings;
    if (ts.isNamedImports(bindings)) {
      for (const el of bindings.elements) {
        const orig = el.propertyName ? el.propertyName.text : el.name.text;
        if (orig === 'skipTenantIsolation') aliases.add(el.name.text);
      }
    }
  }

  let count = 0;
  function visit(node: ts.Node) {
    // 1. Any non-import identifier referencing skipTenantIsolation (or import alias) or __skipTenantIsolation:
    //    catches direct calls, local aliases (`const f = skipTenantIsolation`), shorthand object properties
    //    (`const o = { alias }`), indirect calls (`.call`, `.map`), type assertions (`(skipTenantIsolation as any)(...)`),
    //    and comma expressions (`(0, skipTenantIsolation)(...)`).
    if (ts.isIdentifier(node)) {
      if (!isInsideImportDeclaration(node) && !isPropertyOrMemberName(node)) {
        if (aliases.has(node.text) || node.text === '__skipTenantIsolation') {
          count += 1;
        }
      }
    } else if (ts.isPropertyAccessExpression(node)) {
      // 2. Property reads & writes (`dbPkg.skipTenantIsolation`, `args.__skipTenantIsolation = true`)
      if (TARGET_NAMES.has(node.name.text)) {
        count += 1;
      }
    } else if (
      ts.isPropertyAssignment(node) ||
      ts.isGetAccessorDeclaration(node) ||
      ts.isSetAccessorDeclaration(node) ||
      ts.isMethodDeclaration(node) ||
      ts.isPropertyDeclaration(node)
    ) {
      // 3. Object/class member declarations (`{ __skipTenantIsolation: true }`, `get __skipTenantIsolation()`, etc.)
      const name = node.name;
      if (ts.isIdentifier(name) && TARGET_NAMES.has(name.text)) {
        count += 1;
      } else if (ts.isStringLiteral(name) && TARGET_NAMES.has(name.text)) {
        count += 1;
      } else if (
        ts.isComputedPropertyName(name) &&
        (ts.isStringLiteral(name.expression) || ts.isNoSubstitutionTemplateLiteral(name.expression)) &&
        TARGET_NAMES.has(name.expression.text)
      ) {
        count += 1;
      }
    } else if (ts.isBindingElement(node)) {
      // 4. Object destructuring (`const { skipTenantIsolation: f } = ns`, `const { __skipTenantIsolation } = obj`)
      const prop = node.propertyName ?? node.name;
      if (ts.isIdentifier(prop) && TARGET_NAMES.has(prop.text)) {
        count += 1;
      } else if (ts.isStringLiteral(prop) && TARGET_NAMES.has(prop.text)) {
        count += 1;
      } else if (
        ts.isComputedPropertyName(prop) &&
        (ts.isStringLiteral(prop.expression) || ts.isNoSubstitutionTemplateLiteral(prop.expression)) &&
        TARGET_NAMES.has(prop.expression.text)
      ) {
        count += 1;
      }
    } else if (ts.isExportSpecifier(node)) {
      // 5. Re-exports (`export { skipTenantIsolation as x } from '@keyflow/db'`)
      const exported = node.propertyName ?? node.name;
      if (TARGET_NAMES.has(exported.text) || aliases.has(exported.text)) {
        count += 1;
      }
    } else if (
      (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) &&
      (TARGET_NAMES.has(node.text) || node.text.includes('__skipTenantIsolation'))
    ) {
      // 6. Any string or no-substitution template literal naming either symbol
      //    (bracket access `ns['skipTenantIsolation']`, ``ns[`skipTenantIsolation`]``, Reflect.set, etc.)
      const parent = node.parent;
      const alreadyCountedAsMemberOrBindingName =
        parent &&
        ((ts.isPropertyAssignment(parent) && parent.name === node) ||
          (ts.isGetAccessorDeclaration(parent) && parent.name === node) ||
          (ts.isSetAccessorDeclaration(parent) && parent.name === node) ||
          (ts.isMethodDeclaration(parent) && parent.name === node) ||
          (ts.isPropertyDeclaration(parent) && parent.name === node) ||
          (ts.isBindingElement(parent) && parent.propertyName === node) ||
          ts.isComputedPropertyName(parent) ||
          ts.isImportDeclaration(parent));
      if (!alreadyCountedAsMemberOrBindingName) {
        count += 1;
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(sf);
  return count;
}

function measureSkipTenantIsolation(): Record<string, number> {
  const out: Record<string, number> = {};
  for (const relRoot of SCAN_ROOTS) {
    for (const file of walkProductionTs(path.join(REPO_ROOT, relRoot))) {
      const rel = path.relative(REPO_ROOT, file).split(path.sep).join('/');
      if (INFRA_SELF_FILES.has(rel)) continue;
      const sites = countSkipTenantSites(fs.readFileSync(file, 'utf8'), rel);
      if (sites > 0) out[rel] = sites;
    }
  }
  return out;
}

describe('P316 (FG-PRISMA-TENANT-EXT): shrink-only skipTenantIsolation census', () => {
  it('[P316-C01] AST parser catches direct calls, aliased imports, property/bracket calls, and raw __skipTenantIsolation keys (ignoring comments)', () => {
    expect(
      countSkipTenantSites(`
        // skipTenantIsolation({ where: {} })
        /* __skipTenantIsolation: true */
        export const clean = 1;
      `),
    ).toBe(0);

    expect(
      countSkipTenantSites(`
        import { skipTenantIsolation as bypass } from '@keyflow/db';
        import * as dbPkg from '@keyflow/db';
        const a = bypass({ where: {} });
        const b = dbPkg.skipTenantIsolation({ where: {} });
        const c = dbPkg['skipTenantIsolation']({ where: {} });
        const d = { __skipTenantIsolation: true };
        const e = { ['__skipTenantIsolation']: true };
      `),
    ).toBe(5);
  });

  it('[P316-C02] production skipTenantIsolation / __skipTenantIsolation usage matches the exact shrink-only ledger', () => {
    const measured = measureSkipTenantIsolation();
    expect(measured).toEqual(ACKNOWLEDGED_SKIP_TENANT_ISOLATION);
  });

  it('[P316-C03] ACKNOWLEDGED_SKIP_TENANT_ISOLATION is registered as a shrink-only ledger in scripts/os/ledger-sizes.mjs', () => {
    const ledgerSrc = fs.readFileSync(path.join(REPO_ROOT, 'scripts/os/ledger-sizes.mjs'), 'utf8');
    expect(ledgerSrc).toMatch(/skip-tenant-isolation-census\.spec\.ts/);
    expect(ledgerSrc).toMatch(/ACKNOWLEDGED_SKIP_TENANT_ISOLATION/);
  });

  it('[P316-C04] AST parser catches R1 evasion vectors (property writes, local aliases, destructuring, indirect calls, template brackets, type assertions, getters, re-exports)', () => {
    const vectors = [
      `const args: any = { where: {} }; args.__skipTenantIsolation = true;`,
      `import { skipTenantIsolation } from '@keyflow/db'; const f = skipTenantIsolation; f({ where: {} });`,
      `import * as ns from '@keyflow/db'; const { skipTenantIsolation: f } = ns; f({ where: {} });`,
      `import { skipTenantIsolation } from '@keyflow/db'; skipTenantIsolation.call(null, { where: {} });`,
      `import { skipTenantIsolation } from '@keyflow/db'; (0, skipTenantIsolation)({ where: {} });`,
      `import { skipTenantIsolation } from '@keyflow/db'; [{ where: {} }].map(skipTenantIsolation);`,
      `import * as ns from '@keyflow/db'; ns[\`skipTenantIsolation\`]({ where: {} });`,
      `import { skipTenantIsolation } from '@keyflow/db'; (skipTenantIsolation as any)({ where: {} });`,
      `const args = { where: {}, get __skipTenantIsolation() { return true; } };`,
      `export { skipTenantIsolation as x } from '@keyflow/db';`,
      `import { skipTenantIsolation as s } from '@keyflow/db'; const o = { s }; o.s({ where: {} });`,
      `const args = JSON.parse('{"where":{},"__skipTenantIsolation":true}');`,
    ];
    for (const code of vectors) {
      expect(countSkipTenantSites(code), `evasion vector must be detected: ${code}`).toBeGreaterThanOrEqual(1);
    }
  });
});
