/**
 * ATLAS-E6 T6 (packet Claude-RSCH-20261217-E6-r2, PRE-E6-1, migration M2) —
 * Business.complianceData writer census.
 *
 * Business.complianceData is one jsonb bag that the pack activation and owner
 * adjustments, WorkspaceCapabilityStoreService (capabilityState, FEFO consume
 * included), ForgeService.saveBlueprint and the owner's profile PATCH each
 * read, change and write back whole. A writer that reads it without the
 * business row lock undoes every write that committed in between. Every
 * writer takes the lock through lockBusinessComplianceData
 * (core/prisma/compliance-data.ts) before it reads; the profile PATCH takes the
 * same `FOR NO KEY UPDATE` inline (it also locks for metaData).
 *
 * WHAT IS READ (typescript AST, every non-test .ts file under apps/server/src):
 * every `<x>.business.update|updateMany|upsert(...)` call whose source text
 * names complianceData, or that sits in a function that assigns
 * `<name>.complianceData = ...`; its writer is the enclosing class method (or
 * top-level function), keyed `<file under src>#<Class>.<method>`.
 *
 * WHAT IS REQUIRED:
 *   CDW-01 the writers found are exactly COMPLIANCE_DATA_WRITERS: a new writer
 *          fails, naming it, and an entry whose writer moved fails too.
 *   CDW-02 in every writer, a call to lockBusinessComplianceData (or, for the
 *          inline owners, the `FOR NO KEY UPDATE` statement) comes before the
 *          first complianceData write.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import * as ts from 'typescript';

const SRC = resolve(__dirname, '../..');

/** Every Business.complianceData writer, and how it locks the row first. */
const COMPLIANCE_DATA_WRITERS: Record<string, 'helper' | 'inline'> = {
  'modules/capabilities/business-capability-profile.service.ts#BusinessCapabilityProfileService.activatePack': 'helper',
  'modules/capabilities/business-capability-profile.service.ts#BusinessCapabilityProfileService.adjustCapability': 'helper',
  'modules/capabilities/workspace-capability-store.service.ts#WorkspaceCapabilityStoreService.patchState': 'helper',
  'modules/forge/forge.service.ts#ForgeService.saveBlueprint': 'helper',
  'modules/identity/identity.service.ts#IdentityService.updateBusiness': 'inline',
};

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = join(dir, d.name);
    if (d.isDirectory()) return d.name === 'node_modules' || d.name === '__tests__' ? [] : sourceFiles(p);
    return d.name.endsWith('.ts') && !d.name.endsWith('.spec.ts') && !d.name.endsWith('.test.ts') && !d.name.endsWith('.d.ts')
      ? [p]
      : [];
  });
}

interface WriterSite {
  key: string;
  body: ts.Node;
  writeStart: number;
}

const WRITE_OPS = new Set(['update', 'updateMany', 'upsert']);

function isBusinessWrite(n: ts.Node): n is ts.CallExpression {
  if (!ts.isCallExpression(n) || !ts.isPropertyAccessExpression(n.expression)) return false;
  const op = n.expression;
  if (!WRITE_OPS.has(op.name.text)) return false;
  const recv = op.expression;
  return ts.isPropertyAccessExpression(recv) && recv.name.text === 'business';
}

function collectWriters(): WriterSite[] {
  const out: WriterSite[] = [];
  for (const file of sourceFiles(SRC)) {
    const text = readFileSync(file, 'utf8');
    if (!text.includes('complianceData')) continue;
    const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
    const rel = relative(SRC, file).split(sep).join('/');
    const visitUnit = (key: string, body: ts.Node) => {
      const bodyText = body.getText(sf);
      const assignsField = /\b[A-Za-z_$][\w$]*\.complianceData\s*=/.test(bodyText);
      let first: number | undefined;
      const walk = (n: ts.Node) => {
        if (isBusinessWrite(n) && (assignsField || n.getText(sf).includes('complianceData'))) {
          if (first === undefined || n.getStart(sf) < first) first = n.getStart(sf);
        }
        ts.forEachChild(n, walk);
      };
      walk(body);
      if (first !== undefined) out.push({ key, body, writeStart: first });
    };
    const top = (n: ts.Node) => {
      if (ts.isClassDeclaration(n) && n.name) {
        for (const m of n.members) {
          if ((ts.isMethodDeclaration(m) || ts.isPropertyDeclaration(m)) && m.name && ts.isIdentifier(m.name)) {
            const body = ts.isMethodDeclaration(m) ? m.body : m.initializer;
            if (body) visitUnit(`${rel}#${n.name.text}.${m.name.text}`, body);
          }
        }
      } else if (ts.isFunctionDeclaration(n) && n.name && n.body) {
        visitUnit(`${rel}#${n.name.text}`, n.body);
      } else {
        ts.forEachChild(n, top);
      }
    };
    top(sf);
  }
  return out;
}

describe('ATLAS-E6 T6: Business.complianceData writer census (PRE-E6-1)', () => {
  const writers = collectWriters();

  it('[CDW-01] the complianceData writers are exactly the listed ones', () => {
    expect(writers.map((w) => w.key).sort()).toEqual(Object.keys(COMPLIANCE_DATA_WRITERS).sort());
  });

  it('[CDW-02] every writer takes the business row lock before its first complianceData write', () => {
    const unlocked: string[] = [];
    for (const w of writers) {
      const how = COMPLIANCE_DATA_WRITERS[w.key];
      let locked = false;
      const walk = (n: ts.Node) => {
        if (n.getStart() < w.writeStart) {
          if (
            how === 'helper' &&
            ts.isCallExpression(n) &&
            ts.isIdentifier(n.expression) &&
            n.expression.text === 'lockBusinessComplianceData'
          ) {
            locked = true;
          }
          if (how === 'inline' && ts.isTaggedTemplateExpression(n) && n.template.getText().includes('FOR NO KEY UPDATE')) {
            locked = true;
          }
        }
        ts.forEachChild(n, walk);
      };
      walk(w.body);
      if (!locked) unlocked.push(w.key);
    }
    expect(unlocked).toEqual([]);
  });

  it('[CDW-03] the helper takes FOR NO KEY UPDATE on the business row before it reads', () => {
    const text = readFileSync(join(SRC, 'core/prisma/compliance-data.ts'), 'utf8');
    const lock = text.indexOf('FOR NO KEY UPDATE');
    const read = text.indexOf('tx.business.findUnique');
    expect(lock).toBeGreaterThan(0);
    expect(read).toBeGreaterThan(lock);
  });
});
