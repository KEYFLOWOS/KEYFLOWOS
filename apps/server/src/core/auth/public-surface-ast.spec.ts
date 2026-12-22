import 'reflect-metadata';
import fs from 'node:fs';
import path from 'node:path';
import * as ts from 'typescript';
import { describe, it, expect } from 'vitest';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { AuthGuard } from './auth.guard';
import { AdminGuard } from './admin.guard';
import { OptionalAuthGuard } from './optional-auth.guard';
import { PUBLIC_ROUTE_METADATA_KEY } from './public.decorator';
import { CommunityController } from '../../modules/community/community.controller';
import { IdentityController } from '../../modules/identity/identity.controller';
import { CrmController } from '../../modules/crm/crm.controller';
import { CommerceAiController } from '../../modules/commerce/commerce-ai.controller';

const SRC = path.join(__dirname, '..', '..');
const PUBLIC_SURFACE_SPEC = path.join(__dirname, 'public-surface.spec.ts');
const HTTP_ROUTE_DECORATORS = new Set([
  'Get',
  'Post',
  'Put',
  'Patch',
  'Delete',
  'Head',
  'Options',
  'All',
  'Sse',
]);

function walkControllers(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === 'dist') continue;
      walkControllers(full, out);
    } else if (/\.controller\.ts$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out.sort();
}

function getDecorators(node: ts.Node): readonly ts.Decorator[] {
  return ts.canHaveDecorators(node) ? (ts.getDecorators(node) ?? []) : [];
}

function decoratorName(dec: ts.Decorator): string | null {
  const expr = dec.expression;
  if (ts.isCallExpression(expr) && ts.isIdentifier(expr.expression)) return expr.expression.text;
  if (ts.isIdentifier(expr)) return expr.text;
  return null;
}

function hasExactAuthGuard(decorators: readonly ts.Decorator[], authAliases: Set<string>): boolean {
  for (const dec of decorators) {
    if (decoratorName(dec) !== 'UseGuards') continue;
    if (!ts.isCallExpression(dec.expression)) continue;
    for (const arg of dec.expression.arguments) {
      if (ts.isIdentifier(arg) && authAliases.has(arg.text)) return true;
    }
  }
  return false;
}

function measureWithAst(sourceText: string): { handlers: number; open: number } {
  const sf = ts.createSourceFile('controller.ts', sourceText, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const authAliases = new Set<string>(['AuthGuard']);
  for (const stmt of sf.statements) {
    if (
      ts.isImportDeclaration(stmt) &&
      stmt.importClause?.namedBindings &&
      ts.isNamedImports(stmt.importClause.namedBindings)
    ) {
      for (const el of stmt.importClause.namedBindings.elements) {
        const imported = el.propertyName ? el.propertyName.text : el.name.text;
        if (imported === 'AuthGuard') authAliases.add(el.name.text);
      }
    }
  }

  let handlers = 0;
  let open = 0;
  for (const stmt of sf.statements) {
    if (!ts.isClassDeclaration(stmt)) continue;
    const classDecs = getDecorators(stmt);
    if (!classDecs.some((d) => decoratorName(d) === 'Controller')) continue;
    const classGuarded = hasExactAuthGuard(classDecs, authAliases);
    for (const member of stmt.members) {
      if (!ts.isMethodDeclaration(member)) continue;
      const memberDecs = getDecorators(member);
      const routes = memberDecs.filter((d) => {
        const name = decoratorName(d);
        return name !== null && HTTP_ROUTE_DECORATORS.has(name);
      });
      if (routes.length === 0) continue;
      handlers += routes.length;
      if (!classGuarded && !hasExactAuthGuard(memberDecs, authAliases)) {
        open += routes.length;
      }
    }
  }
  return { handlers, open };
}

function extractAcknowledgedPublic(specSource: string): Record<string, number> {
  const sf = ts.createSourceFile('public-surface.spec.ts', specSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  for (const stmt of sf.statements) {
    if (!ts.isVariableStatement(stmt)) continue;
    for (const decl of stmt.declarationList.declarations) {
      if (!ts.isIdentifier(decl.name) || decl.name.text !== 'ACKNOWLEDGED_PUBLIC') continue;
      if (!decl.initializer || !ts.isObjectLiteralExpression(decl.initializer)) continue;
      const out: Record<string, number> = {};
      for (const prop of decl.initializer.properties) {
        if (!ts.isPropertyAssignment(prop)) continue;
        const key = ts.isStringLiteral(prop.name) ? prop.name.text : prop.name.getText(sf);
        if (ts.isNumericLiteral(prop.initializer)) {
          out[key] = Number(prop.initializer.text);
        }
      }
      return out;
    }
  }
  throw new Error('ACKNOWLEDGED_PUBLIC object literal not found in public-surface.spec.ts');
}

describe('P315 (FG-PUBLIC-SURFACE-AST): AST public-surface gate & previously hidden unauthenticated routes', () => {
  it('[P315-01] recordProfileView, checkSlugAvailability, and crm healthCheck carry AuthGuard (never OptionalAuthGuard)', () => {
    const targets = [
      { label: 'CommunityController.recordProfileView', fn: CommunityController.prototype.recordProfileView },
      { label: 'IdentityController.checkSlugAvailability', fn: IdentityController.prototype.checkSlugAvailability },
      { label: 'CrmController.healthCheck', fn: CrmController.prototype.healthCheck },
    ];
    for (const { label, fn } of targets) {
      const guards: unknown[] = Reflect.getMetadata(GUARDS_METADATA, fn) ?? [];
      expect(guards, `${label} must carry AuthGuard`).toContain(AuthGuard);
      expect(guards, `${label} must not rely on OptionalAuthGuard`).not.toContain(OptionalAuthGuard);
    }
  });

  it('[P315-02] public-surface.spec.ts uses TypeScript AST (not regex), covers @Sse, and has exact non-inflated ACKNOWLEDGED_PUBLIC counts', () => {
    const specSource = fs.readFileSync(PUBLIC_SURFACE_SPEC, 'utf8');
    expect(specSource, 'public-surface.spec.ts must parse controllers via TypeScript AST').toMatch(/createSourceFile/);
    expect(specSource, 'public-surface.spec.ts must not use substring regex for AuthGuard').not.toMatch(
      /\/@UseGuards\\\(\[\^\)\]\*AuthGuard/,
    );
    expect(specSource, 'public-surface.spec.ts must include Sse route decorators').toMatch(/['"]Sse['"]/);

    const acknowledged = extractAcknowledgedPublic(specSource);
    const measured: Record<string, number> = {};
    for (const file of walkControllers(SRC)) {
      const { open } = measureWithAst(fs.readFileSync(file, 'utf8'));
      if (open > 0) {
        measured[path.relative(SRC, file).split(path.sep).join('/')] = open;
      }
    }

    expect(acknowledged).toEqual(measured);
  });

  it('[FU-COMMERCE-HEALTH-ROUTE-AUTH] CommerceAiController.healthCheck requires AuthGuard and AdminGuard (no @Public bypass)', () => {
    const fn = CommerceAiController.prototype.healthCheck;
    const guards: unknown[] = Reflect.getMetadata(GUARDS_METADATA, fn) ?? [];
    expect(guards).toContain(AuthGuard);
    expect(guards).toContain(AdminGuard);
    expect(guards).not.toContain(OptionalAuthGuard);
    expect(Reflect.getMetadata(PUBLIC_ROUTE_METADATA_KEY, fn)).toBeUndefined();
  });
});
