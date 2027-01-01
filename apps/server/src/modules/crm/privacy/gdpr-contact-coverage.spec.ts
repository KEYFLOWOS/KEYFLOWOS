/**
 * Wave 13 Permanent GDPR Art. 17 Schema-AST CI Gate (Zero Uncovered Contact Models).
 *
 * Parses `packages/db/prisma/schema.prisma` to discover EVERY Prisma model carrying
 * a `contactId`, `fromContactId`, or `toContactId` column, then parses
 * `ContactPrivacyService` via the TypeScript Compiler API to verify that EVERY SINGLE
 * model has an explicit live transactional disposition (`tx.<delegate>.deleteMany`,
 * `tx.<delegate>.updateMany`, or `tx.<delegate>.aggregate` inside `eraseForgottenContact`
 * / `purgeOne`) — zero allowlist, zero comment-matching, zero silent drift.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as ts from 'typescript';
import { describe, expect, it } from 'vitest';

const REPO_ROOT = path.resolve(__dirname, '../../../../../..');
const SCHEMA_PATH = path.join(REPO_ROOT, 'packages/db/prisma/schema.prisma');
const PRIVACY_SERVICE_PATH = path.join(__dirname, 'contact-privacy.service.ts');

const MUTATING_OR_RETAINED_OPS = new Set(['deleteMany', 'updateMany', 'aggregate']);

export function extractContactReferencingModels(schemaText: string): string[] {
  const normalized = schemaText.replace(/\r\n/g, '\n');
  const models: string[] = [];
  const modelRe = /^model\s+(\w+)\s*\{([\s\S]*?)^\}/gm;
  let match: RegExpExecArray | null;
  while ((match = modelRe.exec(normalized)) !== null) {
    const modelName = match[1];
    const body = match[2];
    const hasContactFk = body
      .split('\n')
      .map((l) => l.trim())
      .some((l) => !l.startsWith('//') && /^(?:contactId|fromContactId|toContactId)\s+String\b/.test(l));
    if (hasContactFk) {
      models.push(modelName);
    }
  }
  return models.sort();
}

export function extractHandledDelegatesFromService(serviceSource: string): Set<string> {
  const sf = ts.createSourceFile('contact-privacy.service.ts', serviceSource, ts.ScriptTarget.Latest, true);
  const handled = new Set<string>();

  function visitNode(node: ts.Node) {
    // Match `tx.<delegate>.<op>(...)` where op ∈ {deleteMany, updateMany, aggregate}
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      MUTATING_OR_RETAINED_OPS.has(node.expression.name.text) &&
      ts.isPropertyAccessExpression(node.expression.expression) &&
      ts.isIdentifier(node.expression.expression.expression) &&
      node.expression.expression.expression.text === 'tx'
    ) {
      handled.add(node.expression.expression.name.text);
    }
    ts.forEachChild(node, visitNode);
  }

  // Restrict scan strictly to `purgeOne` and `eraseForgottenContact` method bodies so export/settings queries never count as erasure!
  function walk(node: ts.Node) {
    if (
      ts.isMethodDeclaration(node) &&
      node.name &&
      ts.isIdentifier(node.name) &&
      (node.name.text === 'eraseForgottenContact' || node.name.text === 'purgeOne') &&
      node.body
    ) {
      visitNode(node.body);
      return;
    }
    ts.forEachChild(node, walk);
  }

  walk(sf);
  return handled;
}

export function findUncoveredContactModels(schemaText: string, serviceSource: string): string[] {
  const schemaModels = extractContactReferencingModels(schemaText);
  const handledDelegates = extractHandledDelegatesFromService(serviceSource);
  return schemaModels.filter((model) => {
    const delegate = model[0].toLowerCase() + model.slice(1);
    return !handledDelegates.has(delegate);
  });
}

describe('GDPR Art. 17 Exhaustive Schema-AST Contact Coverage Gate (100% / Zero Uncovered Models)', () => {
  it('handles 100% of Prisma models carrying contactId/fromContactId/toContactId inside ContactPrivacyService.eraseForgottenContact / purgeOne', () => {
    const schemaText = fs.readFileSync(SCHEMA_PATH, 'utf8');
    const serviceSource = fs.readFileSync(PRIVACY_SERVICE_PATH, 'utf8');

    const contactModels = extractContactReferencingModels(schemaText);
    expect(contactModels.length).toBeGreaterThanOrEqual(72);

    const uncovered = findUncoveredContactModels(schemaText, serviceSource);
    expect(
      uncovered,
      `GDPR Art. 17 coverage gap — every Prisma model with contactId/fromContactId/toContactId MUST have an explicit tx.<delegate>.(deleteMany|updateMany|aggregate) disposition in ContactPrivacyService.eraseForgottenContact. Uncovered: ${uncovered.join(', ')}`,
    ).toEqual([]);
  });

  it('negative control: fails closed if a new Prisma model adds contactId without a purge disposition (comments never satisfy coverage)', () => {
    const syntheticSchema = `
model ContactNote {
  id String @id
  contactId String
}

model UncoveredContactPreference {
  id String @id
  contactId String
}
`;
    const serviceWithOnlyComment = `
class ContactPrivacyService {
  private async eraseForgottenContact(tx: any) {
    // UncoveredContactPreference is mentioned in a comment only, NOT executed on tx!
    await tx.contactNote.deleteMany({ where: {} });
  }
}
`;
    expect(findUncoveredContactModels(syntheticSchema, serviceWithOnlyComment)).toEqual([
      'UncoveredContactPreference',
    ]);
  });
});
