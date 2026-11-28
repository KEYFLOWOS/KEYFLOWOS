/**
 * Shrink-only AST census of every production `skipTenantIsolation(...)` /
 * `__skipTenantIsolation` opt-out across `apps/server/src`, `packages/db/src`,
 * and `packages/api/src` (P316 / FG-PRISMA-TENANT-EXT, D-331 / D-334 N-7).
 *
 * Tracked as a shrink-only ledger in `scripts/os/ledger-sizes.mjs`
 * (`tenant.skip_isolation_files` and `tenant.skip_isolation_sites`).
 */
import fs from 'node:fs';
import path from 'node:path';
import * as ts from 'typescript';
import { describe, it, expect } from 'vitest';

const REPO_ROOT = path.resolve(__dirname, '../../../../..');
const SCAN_ROOTS = ['apps/server/src', 'packages/db/src', 'packages/api/src'];
const INFRA_SELF_FILES = new Set(['packages/db/src/client.ts']);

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

function countSkipTenantSites(sourceText: string, fileName = 'file.ts'): number {
  const sf = ts.createSourceFile(fileName, sourceText, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const aliases = new Set<string>(['skipTenantIsolation']);
  const namespaces = new Set<string>();

  for (const stmt of sf.statements) {
    if (!ts.isImportDeclaration(stmt) || !stmt.importClause?.namedBindings) continue;
    const bindings = stmt.importClause.namedBindings;
    if (ts.isNamedImports(bindings)) {
      for (const el of bindings.elements) {
        const orig = el.propertyName ? el.propertyName.text : el.name.text;
        if (orig === 'skipTenantIsolation') aliases.add(el.name.text);
      }
    } else if (ts.isNamespaceImport(bindings)) {
      namespaces.add(bindings.name.text);
    }
  }

  let count = 0;
  function visit(node: ts.Node) {
    if (ts.isCallExpression(node)) {
      let callee: ts.Expression = node.expression;
      while (ts.isParenthesizedExpression(callee)) callee = callee.expression;
      if (ts.isIdentifier(callee) && aliases.has(callee.text)) {
        count += 1;
      } else if (ts.isPropertyAccessExpression(callee) && callee.name.text === 'skipTenantIsolation') {
        count += 1;
      } else if (
        ts.isElementAccessExpression(callee) &&
        ts.isStringLiteral(callee.argumentExpression) &&
        callee.argumentExpression.text === 'skipTenantIsolation'
      ) {
        count += 1;
      } else if (
        ts.isPropertyAccessExpression(callee) &&
        ts.isIdentifier(callee.expression) &&
        namespaces.has(callee.expression.text) &&
        callee.name.text === 'skipTenantIsolation'
      ) {
        count += 1;
      }
    } else if (ts.isPropertyAssignment(node) || ts.isShorthandPropertyAssignment(node)) {
      const name = node.name;
      if (ts.isIdentifier(name) && name.text === '__skipTenantIsolation') {
        count += 1;
      } else if (ts.isStringLiteral(name) && name.text === '__skipTenantIsolation') {
        count += 1;
      } else if (
        ts.isComputedPropertyName(name) &&
        (ts.isStringLiteral(name.expression) || ts.isNoSubstitutionTemplateLiteral(name.expression)) &&
        name.expression.text === '__skipTenantIsolation'
      ) {
        count += 1;
      }
    } else if (
      (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) &&
      node.text === '__skipTenantIsolation'
    ) {
      const parent = node.parent;
      const alreadyCountedAsPropName =
        parent &&
        ((ts.isPropertyAssignment(parent) && parent.name === node) || ts.isComputedPropertyName(parent));
      if (!alreadyCountedAsPropName) {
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
});
