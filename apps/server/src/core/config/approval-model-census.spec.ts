/**
 * RR-APPROVAL-MODEL-CENSUS (D-261, D-262, D-17, D-226, D-238, D-103)
 *
 * REC-ONE-APPROVAL-MODEL, first slice only (read-only static census).
 *
 * Scans `apps/server/src` via TypeScript AST for every Prisma write
 * (create/createMany/createManyAndReturn/update/updateMany/updateManyAndReturn/
 * upsert/delete/deleteMany), nested relation write across all delegates, raw SQL
 * DML write (including `idempotency_keys` Flow confirmations), and Flow-bound
 * IdempotencyKey confirmation write across the five approval-shaped stores:
 *   - KeyActionProposal   (`key_action_proposals`)
 *   - AiApprovalItem      (`ai_approval_items`)
 *   - ApprovalRequest     (`approval_requests`)
 *   - ApprovalStep        (`approval_steps`)
 *   - AiApprovalRequest   (`ai_approval_requests` — dormant)
 *   - IdempotencyKey      (`idempotency_keys`, Flow inline confirmations only)
 *
 * Fails if:
 *   1. Any live writer is not registered in `APPROVAL_MODEL_WRITERS`.
 *   2. Any registered non-dormant row no longer matches a live writer.
 *   3. `AiApprovalRequest` is not registered as `dormant` or gains a live code reference/writer.
 *   4. Any row is missing required metadata (`kind`, `gatedEffect`, `executionSite`,
 *      `clearerScope`, `manualPath`, or `bypassNote` when `effectRunsWithoutApproval`).
 *
 * `packages/db/prisma/schema.prisma` is read-only — this packet never edits it.
 */
import * as fs from 'fs';
import * as path from 'path';
import * as ts from 'typescript';
import { describe, expect, it } from 'vitest';
import {
  APPROVAL_MODEL_WRITERS,
  type ApprovalModelName,
  type ApprovalModelWriterEntry,
} from './approval-model-registry';

const REPO_ROOT = path.resolve(__dirname, '../../../../..');
const SERVER_SRC_DIR = path.join(REPO_ROOT, 'apps/server/src');
const SCHEMA_PATH = path.join(REPO_ROOT, 'packages/db/prisma/schema.prisma');
const SELF_REGISTRY_REL = 'apps/server/src/core/config/approval-model-registry.ts';

const DELEGATE_TO_MODEL: Record<string, ApprovalModelName> = {
  keyActionProposal: 'KeyActionProposal',
  aiApprovalItem: 'AiApprovalItem',
  approvalRequest: 'ApprovalRequest',
  approvalStep: 'ApprovalStep',
  aiApprovalRequest: 'AiApprovalRequest',
};

const TABLE_TO_MODEL: Record<string, ApprovalModelName> = {
  key_action_proposals: 'KeyActionProposal',
  ai_approval_items: 'AiApprovalItem',
  approval_requests: 'ApprovalRequest',
  approval_steps: 'ApprovalStep',
  ai_approval_requests: 'AiApprovalRequest',
};

const EXPECTED_SCHEMA_MAPS: Record<ApprovalModelName, string> = {
  KeyActionProposal: 'key_action_proposals',
  AiApprovalItem: 'ai_approval_items',
  ApprovalRequest: 'approval_requests',
  ApprovalStep: 'approval_steps',
  AiApprovalRequest: 'ai_approval_requests',
  IdempotencyKey: 'idempotency_keys',
};

const PRISMA_WRITE_OPS = new Set([
  'create',
  'createMany',
  'createManyAndReturn',
  'update',
  'updateMany',
  'updateManyAndReturn',
  'upsert',
  'delete',
  'deleteMany',
]);

const NESTED_PRISMA_WRITE_OPS = new Set([
  ...PRISMA_WRITE_OPS,
  'connectOrCreate',
  'set',
]);

const NESTED_RELATION_TO_MODEL: Record<string, ApprovalModelName> = {
  aiApprovalItems: 'AiApprovalItem',
  aiApprovalResolutions: 'AiApprovalItem',
  approvalRequest: 'ApprovalRequest',
  approvalRequests: 'ApprovalRequest',
  aiApprovalRequests: 'AiApprovalRequest',
};

const CALL_PROXY_METHODS = new Set(['call', 'apply', 'bind']);

const FLOW_CONFIRM_IDENTIFIERS = [
  'flowConfirmationKey',
  'FLOW_CONFIRMATION_KEY_PREFIX',
  'flow-confirm:',
  'flow_confirmation',
];

interface DiscoveredWriter {
  model: ApprovalModelName;
  file: string;
  method: string;
  operation: string;
  line: number;
}

interface LexicalScope {
  constStrings: Map<string, string>;
  delegateAliases: Map<string, string>;
  methodAliases: Map<string, { delegate: string; op: string }>;
}

function lookupString(scopes: readonly LexicalScope[], name: string): string | null {
  for (let i = scopes.length - 1; i >= 0; i--) {
    const v = scopes[i].constStrings.get(name);
    if (v !== undefined) return v;
  }
  return null;
}

function lookupDelegateAlias(scopes: readonly LexicalScope[], name: string): string | null {
  for (let i = scopes.length - 1; i >= 0; i--) {
    const v = scopes[i].delegateAliases.get(name);
    if (v !== undefined) return v;
  }
  return null;
}

function lookupMethodAlias(
  scopes: readonly LexicalScope[],
  name: string,
): { delegate: string; op: string } | null {
  for (let i = scopes.length - 1; i >= 0; i--) {
    const v = scopes[i].methodAliases.get(name);
    if (v !== undefined) return v;
  }
  return null;
}

function walkServerTsFiles(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkServerTsFiles(full, out);
    } else if (
      entry.name.endsWith('.ts') &&
      !entry.name.endsWith('.spec.ts') &&
      !entry.name.endsWith('.test.ts') &&
      !entry.name.endsWith('.d.ts') &&
      path.relative(REPO_ROOT, full).replace(/\\/g, '/') !== SELF_REGISTRY_REL
    ) {
      out.push(full);
    }
  }
  return out.sort();
}

function unwrapExpr(node: ts.Expression): ts.Expression {
  let cur: ts.Expression = node;
  while (true) {
    if (
      ts.isParenthesizedExpression(cur) ||
      ts.isAsExpression(cur) ||
      ts.isSatisfiesExpression(cur) ||
      ts.isNonNullExpression(cur) ||
      ts.isTypeAssertionExpression(cur)
    ) {
      cur = cur.expression;
      continue;
    }
    break;
  }
  return cur;
}

function staticStringValue(node: ts.Expression, scopes: readonly LexicalScope[]): string | null {
  const u = unwrapExpr(node);
  if (ts.isStringLiteral(u) || ts.isNoSubstitutionTemplateLiteral(u)) {
    return u.text;
  }
  if (ts.isIdentifier(u)) {
    return lookupString(scopes, u.text);
  }
  if (ts.isBinaryExpression(u) && u.operatorToken.kind === ts.SyntaxKind.PlusToken) {
    const left = staticStringValue(u.left, scopes);
    const right = staticStringValue(u.right, scopes);
    if (left !== null && right !== null) return left + right;
  }
  if (ts.isTemplateExpression(u)) {
    let acc = u.head.text;
    for (const span of u.templateSpans) {
      const part = staticStringValue(span.expression, scopes);
      if (part === null) return null;
      acc += part + span.literal.text;
    }
    return acc;
  }
  return null;
}

function propertyNameText(name: ts.PropertyName, scopes: readonly LexicalScope[]): string | null {
  if (ts.isIdentifier(name)) return name.text;
  if (ts.isStringLiteral(name) || ts.isNoSubstitutionTemplateLiteral(name)) return name.text;
  if (ts.isComputedPropertyName(name)) return staticStringValue(name.expression, scopes);
  return null;
}

function memberAccessParts(
  node: ts.Expression,
  scopes: readonly LexicalScope[],
): { receiver: ts.Expression; prop: string } | null {
  const u = unwrapExpr(node);
  if (ts.isPropertyAccessExpression(u)) {
    return { receiver: u.expression, prop: u.name.text };
  }
  if (ts.isElementAccessExpression(u) && u.argumentExpression) {
    const prop = staticStringValue(u.argumentExpression, scopes);
    if (prop !== null) return { receiver: u.expression, prop };
  }
  return null;
}

function enclosingMethodName(node: ts.Node, sf: ts.SourceFile): string {
  // Prefer the enclosing class method so inner helper arrows (like `transition`
  // inside `claimFlowConfirmation`) attribute to their owning method.
  let cur: ts.Node | undefined = node.parent;
  let fallback: string | null = null;
  while (cur) {
    if (
      ts.isMethodDeclaration(cur) ||
      ts.isGetAccessorDeclaration(cur) ||
      ts.isSetAccessorDeclaration(cur) ||
      ts.isConstructorDeclaration(cur)
    ) {
      if (ts.isConstructorDeclaration(cur)) return 'constructor';
      return cur.name ? cur.name.getText(sf) : '<anonymous>';
    }
    if (ts.isFunctionDeclaration(cur) && cur.name && !fallback) {
      fallback = cur.name.text;
    } else if ((ts.isArrowFunction(cur) || ts.isFunctionExpression(cur)) && cur.parent && !fallback) {
      if (ts.isVariableDeclaration(cur.parent) && ts.isIdentifier(cur.parent.name)) {
        fallback = cur.parent.name.text;
      } else if (ts.isPropertyAssignment(cur.parent) || ts.isPropertyDeclaration(cur.parent)) {
        fallback = cur.parent.name.getText(sf);
      }
    }
    cur = cur.parent;
  }
  return fallback ?? '<module>';
}

function enclosingMethodNode(node: ts.Node, sf: ts.SourceFile): ts.Node {
  let cur: ts.Node | undefined = node.parent;
  let fallback: ts.Node | null = null;
  while (cur) {
    if (
      ts.isMethodDeclaration(cur) ||
      ts.isGetAccessorDeclaration(cur) ||
      ts.isSetAccessorDeclaration(cur) ||
      ts.isConstructorDeclaration(cur)
    ) {
      return cur;
    }
    if (ts.isFunctionDeclaration(cur) && !fallback) {
      fallback = cur;
    } else if ((ts.isArrowFunction(cur) || ts.isFunctionExpression(cur)) && cur.parent && !fallback) {
      if (
        ts.isVariableDeclaration(cur.parent) ||
        ts.isPropertyAssignment(cur.parent) ||
        ts.isPropertyDeclaration(cur.parent)
      ) {
        fallback = cur;
      }
    }
    cur = cur.parent;
  }
  return fallback ?? sf;
}

function stripSqlComments(sql: string): string {
  return sql.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/--[^\n]*/g, ' ');
}

function buildSqlDmlRegex(table: string): RegExp {
  const escaped = table.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const schemaPrefix = `(?:(?:"[a-z_][a-z0-9_]*"|\`[a-z_][a-z0-9_]*\`|[a-z_][a-z0-9_]*)\\.)?`;
  const tableIdent = `(?:${schemaPrefix}(?:"${escaped}"|\`${escaped}\`|\\b${escaped}\\b))`;
  return new RegExp(
    `\\b(?:INSERT\\s+INTO|UPDATE(?:\\s+ONLY)?|DELETE\\s+FROM(?:\\s+ONLY)?|MERGE\\s+INTO|TRUNCATE(?:\\s+TABLE)?(?:\\s+ONLY)?)\\s+${tableIdent}`,
    'i',
  );
}

const TABLE_DML_REGEXES: Array<[ApprovalModelName, RegExp]> = Object.entries(TABLE_TO_MODEL).map(
  ([table, model]) => [model, buildSqlDmlRegex(table)],
);
const IDEMPOTENCY_KEYS_DML_RE = buildSqlDmlRegex('idempotency_keys');

function sqlWriteModelsInString(
  rawText: string,
  getIncludeFlowIdempotencyKeys: () => boolean,
): ApprovalModelName[] {
  const cleaned = stripSqlComments(rawText);
  const found = new Set<ApprovalModelName>();
  for (const [model, dmlRe] of TABLE_DML_REGEXES) {
    if (dmlRe.test(cleaned)) {
      found.add(model);
    }
  }
  if (
    IDEMPOTENCY_KEYS_DML_RE.test(cleaned) &&
    (FLOW_CONFIRM_IDENTIFIERS.some((needle) => cleaned.includes(needle)) ||
      getIncludeFlowIdempotencyKeys())
  ) {
    found.add('IdempotencyKey');
  }
  return [...found];
}

function collectNestedApprovalWrites(
  expr: ts.Expression,
  parentDelegate: string | null,
  getInFlowConfirmScope: () => boolean,
  scopes: readonly LexicalScope[],
): Array<{ model: ApprovalModelName; op: string }> {
  const results: Array<{ model: ApprovalModelName; op: string }> = [];

  function inspectNestedObj(
    relName: string,
    targetModel: ApprovalModelName,
    obj: ts.ObjectLiteralExpression,
  ) {
    for (const p of obj.properties) {
      let opName: string | null = null;
      if (ts.isPropertyAssignment(p) || ts.isMethodDeclaration(p)) {
        opName = propertyNameText(p.name, scopes);
      } else if (ts.isShorthandPropertyAssignment(p)) {
        opName = p.name.text;
      }
      if (opName && NESTED_PRISMA_WRITE_OPS.has(opName)) {
        results.push({ model: targetModel, op: `nested:${relName}.${opName}` });
      }
    }
  }

  function scanObj(node: ts.Node) {
    if (ts.isJSDoc(node)) return;
    if (ts.isPropertyAssignment(node)) {
      const relName = propertyNameText(node.name, scopes);
      const val = unwrapExpr(node.initializer);
      if (relName && ts.isObjectLiteralExpression(val)) {
        if (relName === 'steps' && parentDelegate === 'approvalRequest') {
          inspectNestedObj(relName, 'ApprovalStep', val);
        } else if (relName in NESTED_RELATION_TO_MODEL) {
          inspectNestedObj(relName, NESTED_RELATION_TO_MODEL[relName], val);
        } else if (relName === 'idempotencyKeys' && getInFlowConfirmScope()) {
          inspectNestedObj(relName, 'IdempotencyKey', val);
        }
      }
    }
    ts.forEachChild(node, scanObj);
  }
  scanObj(expr);
  return results;
}

function methodLooksLikeFlowConfirmation(
  node: ts.Node,
  sf: ts.SourceFile,
  scopes: readonly LexicalScope[],
): boolean {
  const owner = enclosingMethodNode(node, sf);
  let found = false;
  function scanTokens(n: ts.Node) {
    if (found || ts.isJSDoc(n)) return;
    if (ts.isIdentifier(n) && FLOW_CONFIRM_IDENTIFIERS.includes(n.text)) {
      found = true;
      return;
    }
    if (
      (ts.isStringLiteral(n) ||
        ts.isNoSubstitutionTemplateLiteral(n) ||
        ts.isTemplateHead(n) ||
        ts.isTemplateMiddle(n) ||
        ts.isTemplateTail(n)) &&
      FLOW_CONFIRM_IDENTIFIERS.some((needle) => n.text.includes(needle))
    ) {
      found = true;
      return;
    }
    if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.PlusToken) {
      const folded = staticStringValue(n, scopes);
      if (folded !== null && FLOW_CONFIRM_IDENTIFIERS.some((needle) => folded.includes(needle))) {
        found = true;
        return;
      }
    }
    ts.forEachChild(n, scanTokens);
  }
  scanTokens(owner);
  return found;
}

function scanSourceForApprovalWriters(sourceText: string, relFile: string): {
  writers: DiscoveredWriter[];
  aiApprovalRequestCodeRefs: number[];
} {
  const sf = ts.createSourceFile(relFile, sourceText, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const writers: DiscoveredWriter[] = [];
  const scopes: LexicalScope[] = [];

  const pushScope = () =>
    scopes.push({
      constStrings: new Map(),
      delegateAliases: new Map(),
      methodAliases: new Map(),
    });
  const popScope = () => scopes.pop();

  function resolveDelegateName(expr: ts.Expression): string | null {
    const u = unwrapExpr(expr);
    if (ts.isIdentifier(u)) {
      return lookupDelegateAlias(scopes, u.text);
    }
    const parts = memberAccessParts(u, scopes);
    if (parts && (parts.prop in DELEGATE_TO_MODEL || parts.prop === 'idempotencyKey')) {
      return parts.prop;
    }
    return null;
  }

  function record(model: ApprovalModelName, node: ts.Node, operation: string) {
    const line = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
    writers.push({
      model,
      file: relFile,
      method: enclosingMethodName(node, sf),
      operation,
      line,
    });
  }

  function resolveWriteCall(
    node: ts.CallExpression,
  ): { delegate: string | null; op: string | null; rawDelegateProp: string | null } {
    const expr = unwrapExpr(node.expression);

    // Reflect.apply(targetFn, thisArg, args)
    const directCallee = memberAccessParts(expr, scopes);
    if (
      directCallee &&
      directCallee.prop === 'apply' &&
      ts.isIdentifier(unwrapExpr(directCallee.receiver)) &&
      (unwrapExpr(directCallee.receiver) as ts.Identifier).text === 'Reflect' &&
      node.arguments.length >= 1
    ) {
      const target = unwrapExpr(node.arguments[0]);
      if (ts.isIdentifier(target)) {
        const aliased = lookupMethodAlias(scopes, target.text);
        if (aliased) return { delegate: aliased.delegate, op: aliased.op, rawDelegateProp: aliased.delegate };
      }
      const targetParts = memberAccessParts(target, scopes);
      if (targetParts && PRISMA_WRITE_OPS.has(targetParts.prop)) {
        const delegate = resolveDelegateName(targetParts.receiver);
        const recvParts = memberAccessParts(targetParts.receiver, scopes);
        return { delegate, op: targetParts.prop, rawDelegateProp: delegate ?? recvParts?.prop ?? null };
      }
      return { delegate: null, op: null, rawDelegateProp: null };
    }

    // Bare identifier calling an extracted write-method alias: `const fn = prisma.aiApprovalItem.create; fn(...)`
    if (ts.isIdentifier(expr)) {
      const aliased = lookupMethodAlias(scopes, expr.text);
      if (aliased) {
        return { delegate: aliased.delegate, op: aliased.op, rawDelegateProp: aliased.delegate };
      }
      return { delegate: null, op: null, rawDelegateProp: null };
    }

    let callee = directCallee;
    // Unwrap `.call(...)`, `.apply(...)`, `.bind(...)`
    if (callee && CALL_PROXY_METHODS.has(callee.prop)) {
      const recv = unwrapExpr(callee.receiver);
      if (ts.isIdentifier(recv)) {
        const aliased = lookupMethodAlias(scopes, recv.text);
        if (aliased) {
          return { delegate: aliased.delegate, op: aliased.op, rawDelegateProp: aliased.delegate };
        }
      }
      callee = memberAccessParts(callee.receiver, scopes);
    }

    if (callee && PRISMA_WRITE_OPS.has(callee.prop)) {
      const delegate = resolveDelegateName(callee.receiver);
      const recvParts = memberAccessParts(callee.receiver, scopes);
      return {
        delegate,
        op: callee.prop,
        rawDelegateProp: delegate ?? recvParts?.prop ?? null,
      };
    }

    return { delegate: null, op: null, rawDelegateProp: null };
  }

  function registerDeclarations(node: ts.VariableDeclaration) {
    const curScope = scopes[scopes.length - 1];
    if (!node.initializer) return;
    const init = unwrapExpr(node.initializer);

    if (ts.isIdentifier(node.name)) {
      const name = node.name.text;
      // 1. Static string const
      const strVal = staticStringValue(init, scopes);
      if (strVal !== null) {
        curScope.constStrings.set(name, strVal);
        return;
      }
      // 2. Transitive delegate alias: `const b = a` or `const store = this.prisma.client.aiApprovalItem`
      const resolvedDelegate = resolveDelegateName(init);
      if (resolvedDelegate) {
        curScope.delegateAliases.set(name, resolvedDelegate);
        return;
      }
      // 3. Extracted write-method alias: `const fn = prisma.aiApprovalItem.create`
      const parts = memberAccessParts(init, scopes);
      if (parts && PRISMA_WRITE_OPS.has(parts.prop)) {
        const deg = resolveDelegateName(parts.receiver);
        if (deg) {
          curScope.methodAliases.set(name, { delegate: deg, op: parts.prop });
        }
      }
    } else if (ts.isObjectBindingPattern(node.name)) {
      // Case A: Destructuring write methods from a delegate: `const { create, update: upd } = prisma.aiApprovalItem`
      const initDelegate = resolveDelegateName(init);
      if (initDelegate) {
        for (const el of node.name.elements) {
          if (!ts.isIdentifier(el.name)) continue;
          const propName = el.propertyName ? propertyNameText(el.propertyName, scopes) : el.name.text;
          if (propName && PRISMA_WRITE_OPS.has(propName)) {
            curScope.methodAliases.set(el.name.text, { delegate: initDelegate, op: propName });
          }
        }
        return;
      }
      // Case B: Destructuring delegates from a client: `const { aiApprovalItem: a } = tx`
      for (const el of node.name.elements) {
        if (!ts.isIdentifier(el.name)) continue;
        const propName = el.propertyName ? propertyNameText(el.propertyName, scopes) : el.name.text;
        if (propName && (propName in DELEGATE_TO_MODEL || propName === 'idempotencyKey')) {
          curScope.delegateAliases.set(el.name.text, propName);
        }
      }
    }
  }

  function visit(node: ts.Node) {
    if (ts.isJSDoc(node)) return;

    const createsScope =
      ts.isSourceFile(node) ||
      ts.isBlock(node) ||
      ts.isFunctionLike(node) ||
      ts.isClassLike(node) ||
      ts.isModuleBlock(node);
    if (createsScope) pushScope();

    try {
      if (ts.isVariableDeclaration(node)) {
        registerDeclarations(node);
      }

      if (ts.isCallExpression(node)) {
        const { delegate, op, rawDelegateProp } = resolveWriteCall(node);
        let flowConfirmCache: boolean | undefined;
        const getInFlowConfirm = () => {
          if (flowConfirmCache === undefined) {
            flowConfirmCache = methodLooksLikeFlowConfirmation(node, sf, scopes);
          }
          return flowConfirmCache;
        };

        if (op) {
          if (delegate && delegate in DELEGATE_TO_MODEL) {
            record(DELEGATE_TO_MODEL[delegate], node, op);
          } else if (delegate === 'idempotencyKey' && getInFlowConfirm()) {
            record('IdempotencyKey', node, op);
          }

          // Inspect nested relation writes on ANY Prisma write call (e.g., business.update,
          // user.update, approvalRequest.create, approvalStep.update), including via
          // Reflect.apply(fn, thisArg, [arg]), fn.call(thisArg, arg), and fn.apply(thisArg, [arg]).
          const outerCallee = memberAccessParts(unwrapExpr(node.expression), scopes);
          const isReflectApply =
            outerCallee?.prop === 'apply' &&
            ts.isIdentifier(unwrapExpr(outerCallee.receiver)) &&
            (unwrapExpr(outerCallee.receiver) as ts.Identifier).text === 'Reflect';
          const payloadArg = isReflectApply
            ? node.arguments[2]
            : outerCallee && (outerCallee.prop === 'call' || outerCallee.prop === 'apply')
              ? node.arguments[1]
              : node.arguments[0];
          if (payloadArg) {
            const nestedWrites = collectNestedApprovalWrites(
              payloadArg,
              rawDelegateProp,
              getInFlowConfirm,
              scopes,
            );
            for (const nw of nestedWrites) {
              record(nw.model, node, nw.op);
            }
          }
        }

        // Raw SQL writes via $executeRaw / $executeRawUnsafe / $queryRaw / $queryRawUnsafe / Prisma.raw
        const callee = memberAccessParts(node.expression, scopes);
        if (
          callee &&
          (callee.prop === '$executeRaw' ||
            callee.prop === '$executeRawUnsafe' ||
            callee.prop === '$queryRaw' ||
            callee.prop === '$queryRawUnsafe' ||
            callee.prop === 'raw')
        ) {
          const rawText = node.arguments
            .map((a) => staticStringValue(a, scopes) ?? a.getText(sf))
            .join(' ');
          for (const model of sqlWriteModelsInString(rawText, getInFlowConfirm)) {
            record(model, node, `rawSql:${callee.prop}`);
          }
        }
      }

      // Tagged template SQL: tx.$executeRaw`UPDATE ai_approval_items ...`
      if (ts.isTaggedTemplateExpression(node)) {
        const tag = memberAccessParts(node.tag, scopes);
        if (
          tag &&
          (tag.prop === '$executeRaw' ||
            tag.prop === '$executeRawUnsafe' ||
            tag.prop === '$queryRaw' ||
            tag.prop === '$queryRawUnsafe' ||
            tag.prop === 'sql')
        ) {
          const rawText = node.template.getText(sf);
          for (const model of sqlWriteModelsInString(rawText, () =>
            methodLooksLikeFlowConfirmation(node, sf, scopes),
          )) {
            record(model, node, `rawSql:${tag.prop}`);
          }
        }
      }

      ts.forEachChild(node, visit);
    } finally {
      if (createsScope) popScope();
    }
  }
  visit(sf);

  // Scan AST code tokens only (comments/JSDoc excluded automatically) for any
  // live reference to dormant AiApprovalRequest / aiApprovalRequest(s) / ai_approval_requests.
  const aiApprovalRequestCodeRefs: number[] = [];
  function scanDormantRefs(node: ts.Node) {
    if (ts.isJSDoc(node)) return;
    if (
      (ts.isIdentifier(node) &&
        (node.text === 'AiApprovalRequest' ||
          node.text === 'aiApprovalRequest' ||
          node.text === 'aiApprovalRequests')) ||
      ((ts.isStringLiteral(node) ||
        ts.isNoSubstitutionTemplateLiteral(node) ||
        ts.isTemplateHead(node) ||
        ts.isTemplateMiddle(node) ||
        ts.isTemplateTail(node)) &&
        /\b(?:AiApprovalRequest|aiApprovalRequests?|ai_approval_requests)\b/.test(node.text))
    ) {
      aiApprovalRequestCodeRefs.push(sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1);
    }
    ts.forEachChild(node, scanDormantRefs);
  }
  scanDormantRefs(sf);

  return { writers, aiApprovalRequestCodeRefs };
}

function writerKey(entry: { file: string; method: string; model: ApprovalModelName }): string {
  return `${entry.file}#${entry.method}::${entry.model}`;
}

function evaluateRegistryAgainstWriters(
  discovered: readonly DiscoveredWriter[],
  registry: readonly ApprovalModelWriterEntry[],
): {
  unregistered: string[];
  stale: string[];
  duplicates: string[];
} {
  const discoveredKeys = new Map<string, DiscoveredWriter[]>();
  for (const w of discovered) {
    const k = writerKey(w);
    const list = discoveredKeys.get(k) ?? [];
    list.push(w);
    discoveredKeys.set(k, list);
  }

  const registeredKeys = new Set<string>();
  const duplicates: string[] = [];
  for (const r of registry) {
    if (r.kind === 'dormant') continue;
    const k = writerKey(r);
    if (registeredKeys.has(k)) duplicates.push(k);
    registeredKeys.add(k);
  }

  const unregistered: string[] = [];
  for (const [k, hits] of discoveredKeys.entries()) {
    if (!registeredKeys.has(k)) {
      const ops = hits.map((h) => `${h.operation}@L${h.line}`).join(', ');
      unregistered.push(`${k} [${ops}]`);
    }
  }

  const stale: string[] = [];
  for (const k of registeredKeys) {
    if (!discoveredKeys.has(k)) {
      stale.push(k);
    }
  }

  return {
    unregistered: unregistered.sort(),
    stale: stale.sort(),
    duplicates: duplicates.sort(),
  };
}

describe('RR-APPROVAL-MODEL-CENSUS — approval writer registry', () => {
  it('verifies all approval-shaped Prisma models and @@map tables exist in schema.prisma (read-only)', () => {
    const schemaSrc = fs.readFileSync(SCHEMA_PATH, 'utf8');
    for (const [modelName, expectedTable] of Object.entries(EXPECTED_SCHEMA_MAPS)) {
      const blockRe = new RegExp(`^model\\s+${modelName}\\s*\\{[\\s\\S]*?^\\}`, 'm');
      const match = schemaSrc.match(blockRe);
      expect(match, `Prisma model ${modelName} must exist in schema.prisma`).not.toBeNull();
      expect(
        match![0],
        `Prisma model ${modelName} must map to "${expectedTable}"`,
      ).toContain(`@@map("${expectedTable}")`);
    }
  });

  it('registers every live approval writer with complete metadata and keeps AiApprovalRequest dormant', () => {
    const files = walkServerTsFiles(SERVER_SRC_DIR);
    const allWriters: DiscoveredWriter[] = [];
    const dormantRefs: string[] = [];

    for (const absFile of files) {
      const relFile = path.relative(REPO_ROOT, absFile).replace(/\\/g, '/');
      const src = fs.readFileSync(absFile, 'utf8');
      const { writers, aiApprovalRequestCodeRefs } = scanSourceForApprovalWriters(src, relFile);
      allWriters.push(...writers);
      for (const line of aiApprovalRequestCodeRefs) {
        dormantRefs.push(`${relFile}:${line}`);
      }
    }

    // AiApprovalRequest must remain dormant (zero live code references).
    expect(dormantRefs, 'AiApprovalRequest must have zero live code references').toEqual([]);

    const diff = evaluateRegistryAgainstWriters(allWriters, APPROVAL_MODEL_WRITERS);
    expect(diff.duplicates, 'Duplicate approval-model registry entries').toEqual([]);
    expect(diff.unregistered, 'Unregistered approval writers discovered in apps/server/src').toEqual([]);
    expect(diff.stale, 'Stale approval-model registry entries with no matching live writer').toEqual([]);

    const dormantEntry = APPROVAL_MODEL_WRITERS.find((e) => e.model === 'AiApprovalRequest');
    expect(dormantEntry, 'AiApprovalRequest must be registered as dormant').toBeDefined();
    expect(dormantEntry?.kind).toBe('dormant');

    // Every registered entry must carry complete, non-empty governance metadata.
    for (const entry of APPROVAL_MODEL_WRITERS) {
      expect(entry.gatedEffect.trim().length, `${writerKey(entry)} missing gatedEffect`).toBeGreaterThan(0);
      expect(entry.executionSite.trim().length, `${writerKey(entry)} missing executionSite`).toBeGreaterThan(0);
      expect(entry.clearerScope.trim().length, `${writerKey(entry)} missing clearerScope`).toBeGreaterThan(0);
      expect(entry.manualPath.trim().length, `${writerKey(entry)} missing manualPath`).toBeGreaterThan(0);
      if (entry.effectRunsWithoutApproval) {
        expect(
          entry.bypassNote?.trim().length ?? 0,
          `${writerKey(entry)} sets effectRunsWithoutApproval=true without bypassNote`,
        ).toBeGreaterThan(0);
      }
    }
  });

  it('negative controls: detects unregistered Prisma, aliased, Reflect.apply, nested, raw-SQL, Flow-confirm, arrow, and dormant writers', () => {
    // 1. DoD RED fixture: unregistered prisma.aiApprovalItem.create
    const fixtureCreate = `
      class RogueService {
        async sneak(prisma: any, businessId: string) {
          await prisma.aiApprovalItem.create({ data: { businessId, toolName: 'rogue' } });
        }
      }
    `;
    const r1 = scanSourceForApprovalWriters(fixtureCreate, 'apps/server/src/modules/rogue/rogue.service.ts');
    const diff1 = evaluateRegistryAgainstWriters(r1.writers, APPROVAL_MODEL_WRITERS);
    expect(diff1.unregistered).toEqual([
      'apps/server/src/modules/rogue/rogue.service.ts#sneak::AiApprovalItem [create@L4]',
    ]);

    // 2. Comprehensive bypass negative controls (transitive alias, extracted method, destructured op,
    //    const bracket op, Reflect.apply, nested Business/ApprovalStep writes, concatenated & var raw SQL,
    //    raw SQL Flow confirm on idempotency_keys, top-level arrow Flow confirm, plural aiApprovalRequests,
    //    and lexical-scope isolation proving a same-named Map in another method does NOT false-positive).
    const fixtureTricks = `
      const topLevelFlowBind = async (prisma: any) => {
        const prefix = 'flow-' + 'confirm:';
        await prisma.client.idempotencyKey.create({ data: { idempotencyKey: prefix + 'abc' } });
      };
      class TrickyService {
        async aliasWrite(prisma: any) {
          const store = prisma.client.keyActionProposal;
          const alias2 = store;
          await alias2.updateMany({ where: {}, data: {} });
        }
        async unrelatedMapScope() {
          const store = new Map<string, string>();
          store.delete('unrelated');
        }
        async extractedMethod(prisma: any) {
          const fn = prisma.client.aiApprovalItem.create;
          await fn({ data: {} });
        }
        async destructuredOp(prisma: any) {
          const { update } = prisma.client.approvalRequest;
          await update({ where: { id: '1' }, data: {} });
        }
        async constBracketOp(prisma: any) {
          const op = 'create';
          await prisma.client.aiApprovalItem[op]({ data: {} });
        }
        async reflectApplyWrite(prisma: any) {
          await Reflect.apply(prisma.client.aiApprovalItem.create, prisma.client.aiApprovalItem, [{ data: {} }]);
        }
        async nestedBusinessWrites(prisma: any) {
          await prisma.client.business.update({
            where: { id: 'b1' },
            data: {
              aiApprovalItems: { connectOrCreate: [] },
              aiApprovalRequests: { create: [] },
            },
          });
        }
        async nestedStepParent(prisma: any) {
          await prisma.client.approvalStep.update({
            where: { id: 's1' },
            data: { approvalRequest: { update: { status: 'approved' } } },
          });
        }
        async rawSqlConcatAndVar(tx: any) {
          await tx.$executeRawUnsafe('UPDATE ' + '"ai_approval_items" SET status = 1');
          const q = "DELETE FROM approval_requests WHERE id = 'x'";
          await tx.$executeRawUnsafe(q);
        }
        async rawSqlFlowConfirm(tx: any) {
          await tx.$executeRaw\`INSERT INTO idempotency_keys (idempotency_key) VALUES ('flow-confirm:z')\`;
        }
        async nestedViaCall(prisma: any) {
          await prisma.client.business.update.call(prisma.client.business, {
            where: { id: 'b1' },
            data: { aiApprovalItems: { create: [] } },
          });
        }
      }
    `;
    const r2 = scanSourceForApprovalWriters(fixtureTricks, 'apps/server/src/modules/rogue/tricky.service.ts');
    const keys2 = r2.writers.map((w) => writerKey(w));
    expect(keys2).toContain('apps/server/src/modules/rogue/tricky.service.ts#topLevelFlowBind::IdempotencyKey');
    expect(keys2).toContain('apps/server/src/modules/rogue/tricky.service.ts#aliasWrite::KeyActionProposal');
    expect(keys2).not.toContain('apps/server/src/modules/rogue/tricky.service.ts#unrelatedMapScope::KeyActionProposal');
    expect(keys2).toContain('apps/server/src/modules/rogue/tricky.service.ts#extractedMethod::AiApprovalItem');
    expect(keys2).toContain('apps/server/src/modules/rogue/tricky.service.ts#destructuredOp::ApprovalRequest');
    expect(keys2).toContain('apps/server/src/modules/rogue/tricky.service.ts#constBracketOp::AiApprovalItem');
    expect(keys2).toContain('apps/server/src/modules/rogue/tricky.service.ts#reflectApplyWrite::AiApprovalItem');
    expect(keys2).toContain('apps/server/src/modules/rogue/tricky.service.ts#nestedBusinessWrites::AiApprovalItem');
    expect(keys2).toContain('apps/server/src/modules/rogue/tricky.service.ts#nestedBusinessWrites::AiApprovalRequest');
    expect(keys2).toContain('apps/server/src/modules/rogue/tricky.service.ts#nestedStepParent::ApprovalRequest');
    expect(keys2).toContain('apps/server/src/modules/rogue/tricky.service.ts#rawSqlConcatAndVar::AiApprovalItem');
    expect(keys2).toContain('apps/server/src/modules/rogue/tricky.service.ts#rawSqlConcatAndVar::ApprovalRequest');
    expect(keys2).toContain('apps/server/src/modules/rogue/tricky.service.ts#rawSqlFlowConfirm::IdempotencyKey');
    expect(keys2).toContain('apps/server/src/modules/rogue/tricky.service.ts#nestedViaCall::AiApprovalItem');
    // Plural `aiApprovalRequests` must ALSO trip the dormant-ref gate
    expect(r2.aiApprovalRequestCodeRefs.length).toBeGreaterThan(0);

    // 3. DoD negative control: scanning the real source file on disk with a registry row removed fails the census
    const nonDormant = APPROVAL_MODEL_WRITERS.filter((e) => e.kind !== 'dormant');
    expect(nonDormant.length).toBeGreaterThan(0);
    const removed = nonDormant[0];
    const withoutOne = APPROVAL_MODEL_WRITERS.filter((e) => e !== removed);
    const realFileSrc = fs.readFileSync(path.join(REPO_ROOT, removed.file), 'utf8');
    const scannedReal = scanSourceForApprovalWriters(realFileSrc, removed.file);
    const diffRemoved = evaluateRegistryAgainstWriters(scannedReal.writers, withoutOne);
    expect(diffRemoved.unregistered.some((u) => u.startsWith(writerKey(removed)))).toBe(true);
  });

  // ── IA-012 AST-based boundary & approval-clearer enforcement ───────────────
  interface BoundaryAuditFile {
    relPath: string;
    sourceText: string;
  }

  function isAdmitGovernedEffectCall(node: ts.CallExpression): boolean {
    const expr = unwrapExpr(node.expression);
    if (ts.isIdentifier(expr) && expr.text === 'admitGovernedEffect') return true;
    if (ts.isPropertyAccessExpression(expr) && expr.name.text === 'admitGovernedEffect') return true;
    return false;
  }

  function isInsideAdmitGovernedEffectCallback(node: ts.Node): boolean {
    let cur: ts.Node | undefined = node;
    while (cur) {
      const parent: ts.Node | undefined = cur.parent;
      if (parent && ts.isCallExpression(parent) && isAdmitGovernedEffectCall(parent)) {
        const cb = parent.arguments[4];
        if (cb && cur === cb && (ts.isArrowFunction(cb) || ts.isFunctionExpression(cb))) {
          return true;
        }
      }
      cur = parent;
    }
    return false;
  }

  function enclosingMethodName(node: ts.Node): string {
    let cur: ts.Node | undefined = node.parent;
    while (cur) {
      if (ts.isMethodDeclaration(cur) && cur.name) {
        return ts.isIdentifier(cur.name) ? cur.name.text : cur.name.getText();
      }
      if (ts.isFunctionDeclaration(cur) && cur.name) {
        return cur.name.text;
      }
      if (ts.isVariableDeclaration(cur) && ts.isIdentifier(cur.name) && cur.initializer &&
          (ts.isArrowFunction(cur.initializer) || ts.isFunctionExpression(cur.initializer))) {
        return cur.name.text;
      }
      cur = cur.parent;
    }
    return '<top-level>';
  }

  function getCallMemberChain(expr: ts.Expression): string[] {
    const u = unwrapExpr(expr);
    if (ts.isIdentifier(u)) return [u.text];
    if (ts.isPropertyAccessExpression(u)) {
      return [...getCallMemberChain(u.expression), u.name.text];
    }
    return [];
  }

  function objectLiteralPropString(obj: ts.ObjectLiteralExpression, propName: string): string | null {
    for (const prop of obj.properties) {
      if (!ts.isPropertyAssignment(prop)) continue;
      const name = ts.isIdentifier(prop.name)
        ? prop.name.text
        : ts.isStringLiteral(prop.name)
          ? prop.name.text
          : null;
      if (name !== propName) continue;
      const val = unwrapExpr(prop.initializer);
      if (ts.isStringLiteral(val) || ts.isNoSubstitutionTemplateLiteral(val)) {
        return val.text;
      }
    }
    return null;
  }

  function objectLiteralPropNode(obj: ts.ObjectLiteralExpression, propName: string): ts.Expression | null {
    for (const prop of obj.properties) {
      if (!ts.isPropertyAssignment(prop)) continue;
      const name = ts.isIdentifier(prop.name)
        ? prop.name.text
        : ts.isStringLiteral(prop.name)
          ? prop.name.text
          : null;
      if (name === propName) return unwrapExpr(prop.initializer);
    }
    return null;
  }

  /**
   * Builds per-file method call graph for `this.<helper>()` calls so we know which
   * private helpers are invoked EXCLUSIVELY inside an `admitGovernedEffect(...)`
   * callback (transitively) vs called unbound from outside.
   */
  function buildBoundHelperSet(sf: ts.SourceFile): Set<string> {
    const calledInside = new Set<string>();
    const calledOutside = new Set<string>();
    const callEdges = new Map<string, Set<string>>();

    const visit = (node: ts.Node) => {
      if (ts.isCallExpression(node)) {
        const expr = unwrapExpr(node.expression);
        if (ts.isPropertyAccessExpression(expr) && expr.expression.kind === ts.SyntaxKind.ThisKeyword) {
          const target = expr.name.text;
          const caller = enclosingMethodName(node);
          if (isInsideAdmitGovernedEffectCallback(node)) {
            calledInside.add(target);
          } else {
            const set = callEdges.get(target) ?? new Set<string>();
            set.add(caller);
            callEdges.set(target, set);
            calledOutside.add(target);
          }
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);

    // Fixed-point: a helper is strictly boundary-guarded if it is called inside
    // admitGovernedEffect AND every outside caller is itself strictly boundary-guarded.
    const bound = new Set<string>();
    let changed = true;
    while (changed) {
      changed = false;
      for (const fn of new Set([...calledInside, ...callEdges.keys()])) {
        if (bound.has(fn)) continue;
        const outsideCallers = callEdges.get(fn);
        const hasInside = calledInside.has(fn);
        if (!hasInside && (!outsideCallers || outsideCallers.size === 0)) continue;
        const allOutsideBound =
          !outsideCallers || [...outsideCallers].every((c) => bound.has(c));
        if ((hasInside || (outsideCallers && outsideCallers.size > 0)) && allOutsideBound) {
          bound.add(fn);
          changed = true;
        }
      }
    }
    void calledOutside;
    return bound;
  }

  /**
   * Resolves local/module `const`/`let` string and object-literal bindings so
   * indirect payloads (e.g. `const data = { status: 'approved' }`,
   * `const src = 'proactive_watcher'`) are statically visible and unresolvable
   * variables fail closed.
   */
  function collectBindings(sf: ts.SourceFile): {
    stringVars: Map<string, string>;
    objectVars: Map<string, ts.ObjectLiteralExpression>;
    mutatedObjStatus: Set<string>;
  } {
    const stringVars = new Map<string, string>();
    const objectVars = new Map<string, ts.ObjectLiteralExpression>();
    const mutatedObjStatus = new Set<string>();

    const visit = (node: ts.Node) => {
      if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
        const init = unwrapExpr(node.initializer);
        if (ts.isStringLiteral(init) || ts.isNoSubstitutionTemplateLiteral(init)) {
          stringVars.set(node.name.text, init.text);
        } else if (ts.isObjectLiteralExpression(init)) {
          objectVars.set(node.name.text, init);
        }
      }
      if (
        ts.isBinaryExpression(node) &&
        node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
        ts.isPropertyAccessExpression(node.left) &&
        ts.isIdentifier(node.left.expression) &&
        node.left.name.text === 'status'
      ) {
        mutatedObjStatus.add(node.left.expression.text);
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
    return { stringVars, objectVars, mutatedObjStatus };
  }

  function resolveStringExpr(expr: ts.Expression | null, stringVars: Map<string, string>): string | null {
    if (!expr) return null;
    const u = unwrapExpr(expr);
    if (ts.isStringLiteral(u) || ts.isNoSubstitutionTemplateLiteral(u)) return u.text;
    if (ts.isIdentifier(u)) return stringVars.get(u.text) ?? null;
    return null;
  }

  function resolveObjectExpr(
    expr: ts.Expression | null,
    objectVars: Map<string, ts.ObjectLiteralExpression>,
  ): ts.ObjectLiteralExpression | null {
    if (!expr) return null;
    const u = unwrapExpr(expr);
    if (ts.isObjectLiteralExpression(u)) return u;
    if (ts.isIdentifier(u)) return objectVars.get(u.text) ?? null;
    return null;
  }

  const PROACTIVE_OR_VOICE_OUTBOUND_METHODS = new Set([
    'sendBroadcast',
    'sendEmail',
    'sendMessage',
    'sendWhatsapp',
    'sendPush',
    'sendPushNotification',
    'sendNotification',
  ]);

  const DOMAIN_EVENT_BRIDGE_FILE = 'apps/server/src/modules/key-cortex/event-emitter-flow-bridge.service.ts';

  /**
   * Dynamic AST scan over ALL server source files (not a fixed list):
   * detects governed KEY/voice/proactive/intake/outbound side-effect calls that
   * execute outside a real `admitGovernedEffect(...)` callback. Comments and
   * string literals are ignored by the TypeScript AST; variable-held sources
   * and payloads are resolved and fail closed when unresolved.
   */
  function auditGovernedEffectBindings(files: readonly BoundaryAuditFile[]): string[] {
    const violations: string[] = [];

    for (const { relPath, sourceText } of files) {
      const sf = ts.createSourceFile(relPath, sourceText, ts.ScriptTarget.Latest, true);
      const boundHelpers = buildBoundHelperSet(sf);
      const { stringVars, objectVars } = collectBindings(sf);

      const isBoundNode = (node: ts.Node): boolean => {
        if (isInsideAdmitGovernedEffectCallback(node)) return true;
        const method = enclosingMethodName(node);
        return boundHelpers.has(method);
      };

      const recordIfUnbound = (node: ts.Node, label: string) => {
        if (!isBoundNode(node)) {
          const line = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
          violations.push(`${relPath}#${enclosingMethodName(node)}@L${line}: unbound ${label}`);
        }
      };

      const inKeyVoiceOrAutopilot =
        relPath.includes('/phone-voice/') ||
        relPath.includes('/key-cortex/') ||
        relPath.includes('/autopilot/') ||
        relPath.includes('/key-autonomy/');

      const visit = (node: ts.Node) => {
        if (ts.isCallExpression(node)) {
          const chain = getCallMemberChain(node.expression);
          const last = chain[chain.length - 1] ?? '';
          const prev = chain[chain.length - 2] ?? '';

          // 1. Outbound Twilio voice calls and SMS/messages anywhere in apps/server/src
          if (prev === 'calls' && last === 'create') {
            recordIfUnbound(node, 'twilio calls.create');
          }
          if (prev === 'messages' && last === 'create') {
            recordIfUnbound(node, 'twilio messages.create');
          }

          // 2. Proactive watcher / non-literal eventBus.publish anywhere in apps/server/src
          if (prev === 'eventBus' && last === 'publish') {
            const arg0 = node.arguments[0] ? unwrapExpr(node.arguments[0]) : null;
            const payloadObj = resolveObjectExpr(arg0, objectVars);
            const sourceNode = payloadObj ? objectLiteralPropNode(payloadObj, 'source') : null;
            const typeNode = payloadObj ? objectLiteralPropNode(payloadObj, 'type') : null;
            const resolvedSource = resolveStringExpr(sourceNode, stringVars);
            const resolvedType = resolveStringExpr(typeNode, stringVars);
            const isKnownProactive =
              resolvedSource === 'proactive_watcher' ||
              (resolvedType !== null && resolvedType.startsWith('proactive.'));
            const isUnresolvedOutsideBridge =
              relPath !== DOMAIN_EVENT_BRIDGE_FILE &&
              (!payloadObj || resolvedSource === null);
            if (isKnownProactive || isUnresolvedOutsideBridge) {
              recordIfUnbound(node, 'proactive_watcher eventBus.publish');
            }
          }

          // 3. Proactive momentum sweep anywhere in apps/server/src
          if (prev === 'momentumService' && last === 'runDailySweep') {
            recordIfUnbound(node, 'momentumService.runDailySweep');
          }

          // 4. Outbound email / SMS / WhatsApp / broadcast / push / notification sends
          //    in KEY / voice / autopilot / autonomy modules (skipping same-class `this.*` wrappers
          //    whose own bodies are audited when calling the underlying sender service).
          if (inKeyVoiceOrAutopilot && prev !== '' && prev !== 'this' && prev !== 'logger') {
            if (prev === 'transactionalEmail' && last === 'send') {
              recordIfUnbound(node, 'outbound transactionalEmail.send');
            } else if (prev === 'notifications' && last === 'create' && relPath.includes('/adapters/')) {
              recordIfUnbound(node, 'outbound notifications.create');
            } else if (prev === 'webpush' && last === 'sendNotification') {
              recordIfUnbound(node, 'outbound webpush.sendNotification');
            } else if (PROACTIVE_OR_VOICE_OUTBOUND_METHODS.has(last)) {
              recordIfUnbound(node, `outbound ${prev}.${last}`);
            }
          }

          // 5. Pro-auto monitor tool auto-execution anywhere in apps/server/src
          if (last === 'autoExecuteToolForMonitoring') {
            recordIfUnbound(node, 'autoExecuteToolForMonitoring');
          }

          // 6. Delegation loop executors in delegation-loop.service.ts
          if (
            relPath.endsWith('/delegation-loop.service.ts') &&
            ['runPaymentRecovery', 'runLeadReactivation', 'runPostPurchase', 'runBookingPrep', 'runWeeklyHygiene'].includes(last)
          ) {
            recordIfUnbound(node, `delegation loop ${last}`);
          }

          // 7. Intake plan approval execution claims & knowledge source approval
          if (prev === 'driveIntakeFile' && last === 'updateMany') {
            const arg0 = node.arguments[0] ? unwrapExpr(node.arguments[0]) : null;
            const obj = resolveObjectExpr(arg0, objectVars);
            const dataNode = obj ? objectLiteralPropNode(obj, 'data') : null;
            const dataObj = resolveObjectExpr(dataNode, objectVars);
            const statusStr = dataObj ? resolveStringExpr(objectLiteralPropNode(dataObj, 'status'), stringVars) : null;
            if (!dataObj || statusStr === 'approved') {
              recordIfUnbound(node, 'driveIntakeFile.updateMany(status=approved)');
            }
          }
          if (prev === 'messageIntake' && last === 'updateMany') {
            const arg0 = node.arguments[0] ? unwrapExpr(node.arguments[0]) : null;
            const obj = resolveObjectExpr(arg0, objectVars);
            const dataNode = obj ? objectLiteralPropNode(obj, 'data') : null;
            const dataObj = resolveObjectExpr(dataNode, objectVars);
            const statusStr = dataObj ? resolveStringExpr(objectLiteralPropNode(dataObj, 'status'), stringVars) : null;
            if (!dataObj || statusStr === 'approved') {
              recordIfUnbound(node, 'messageIntake.updateMany(status=approved)');
            }
          }
          if (relPath.endsWith('/ingestion-orchestrator.service.ts') && prev === 'keyInboxActionExecutor' && last === 'execute') {
            recordIfUnbound(node, 'ingestion keyInboxActionExecutor.execute');
          }
          if (relPath.endsWith('/knowledge-ingestion.controller.ts') && prev === 'knowledge' && last === 'approveSource') {
            recordIfUnbound(node, 'knowledge.approveSource');
          }

          // 8. Stale-quote follow-up effect in commerce.controller.ts
          if (relPath.endsWith('/commerce.controller.ts') && last === 'markQuoteFollowedUp') {
            recordIfUnbound(node, 'commerce.markQuoteFollowedUp');
          }
        }
        ts.forEachChild(node, visit);
      };
      visit(sf);
    }

    return violations.sort();
  }

  /**
   * Dynamic AST scan over ALL server source files (not a fixed list):
   * every `AiApprovalItem` write that sets `status` to `'approved'` (or passes
   * a dynamic/variable `data` object that can set `status`) MUST either run
   * inside `admitGovernedEffect(...)` OR be gated in its method (or all
   * intra-class callers) by a verified authority check (`membershipApprovalTier`,
   * `resolveMembershipApprovalTier`, `assertCanResolveApproval`, or
   * `approvalTierForPosition`). Catches rogue bulk-approvers even when
   * registered with `effectRunsWithoutApproval: false` or passing `data` in a variable.
   */
  const VERIFIED_APPROVAL_AUTHORITY_GATES = new Set([
    'membershipApprovalTier',
    'resolveMembershipApprovalTier',
    'assertCanResolveApproval',
    'approvalTierForPosition',
  ]);

  const NON_APPROVAL_STATUS_LITERALS = new Set(['pending', 'rejected', 'deferred', 'escalated', 'cancelled']);

  function auditAiApprovalItemClearers(files: readonly BoundaryAuditFile[]): string[] {
    const violations: string[] = [];

    for (const { relPath, sourceText } of files) {
      const sf = ts.createSourceFile(relPath, sourceText, ts.ScriptTarget.Latest, true);
      const boundHelpers = buildBoundHelperSet(sf);
      const { stringVars, objectVars, mutatedObjStatus } = collectBindings(sf);

      // Collect per-method authority gate calls and intra-class caller edges
      const methodsWithGate = new Set<string>();
      const intraClassCallers = new Map<string, Set<string>>();

      const collectGates = (node: ts.Node) => {
        if (ts.isCallExpression(node)) {
          const chain = getCallMemberChain(node.expression);
          const callee = chain[chain.length - 1] ?? '';
          const method = enclosingMethodName(node);
          if (VERIFIED_APPROVAL_AUTHORITY_GATES.has(callee)) {
            methodsWithGate.add(method);
          }
          const expr = unwrapExpr(node.expression);
          if (ts.isPropertyAccessExpression(expr) && expr.expression.kind === ts.SyntaxKind.ThisKeyword) {
            const set = intraClassCallers.get(expr.name.text) ?? new Set<string>();
            set.add(method);
            intraClassCallers.set(expr.name.text, set);
          }
        }
        ts.forEachChild(node, collectGates);
      };
      collectGates(sf);

      const methodHasAuthorityGate = (method: string, seen = new Set<string>()): boolean => {
        if (methodsWithGate.has(method)) return true;
        if (boundHelpers.has(method)) return true;
        if (seen.has(method)) return false;
        seen.add(method);
        const callers = intraClassCallers.get(method);
        if (!callers || callers.size === 0) return false;
        return [...callers].every((c) => methodHasAuthorityGate(c, seen));
      };

      const visit = (node: ts.Node) => {
        if (ts.isCallExpression(node)) {
          const chain = getCallMemberChain(node.expression);
          const last = chain[chain.length - 1] ?? '';
          const prev = chain[chain.length - 2] ?? '';

          // Prisma delegate writes to aiApprovalItem
          if (prev === 'aiApprovalItem' && ['update', 'updateMany', 'updateManyAndReturn', 'upsert'].includes(last)) {
            const arg0 = node.arguments[0] ? unwrapExpr(node.arguments[0]) : null;
            const argObj = resolveObjectExpr(arg0, objectVars);
            const method = enclosingMethodName(node);
            const guarded = isInsideAdmitGovernedEffectCallback(node) || methodHasAuthorityGate(method);

            const recordViolation = (statusLabel: string) => {
              if (!guarded) {
                const line = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
                violations.push(
                  `${relPath}#${method}@L${line}: ungated AiApprovalItem approval write (status=${statusLabel})`,
                );
              }
            };

            if (!argObj) {
              // Whole Prisma update argument passed as an opaque variable: fail closed.
              recordViolation('<opaque-arg>');
            } else {
              const dataNode =
                objectLiteralPropNode(argObj, 'data') ?? objectLiteralPropNode(argObj, 'update');
              if (!dataNode) {
                recordViolation('<missing-data>');
              } else {
                const dataVarName = ts.isIdentifier(dataNode) ? dataNode.text : null;
                const dataObj = resolveObjectExpr(dataNode, objectVars);
                if (!dataObj) {
                  // Variable-passed data whose initializer is unknown: fail closed.
                  recordViolation('<variable-data>');
                } else {
                  const hasSpread = dataObj.properties.some((p) => ts.isSpreadAssignment(p));
                  const statusNode = objectLiteralPropNode(dataObj, 'status');
                  const statusMutated = dataVarName !== null && mutatedObjStatus.has(dataVarName);
                  if (statusNode) {
                    const lit = resolveStringExpr(statusNode, stringVars);
                    const canApprove = lit === null || !NON_APPROVAL_STATUS_LITERALS.has(lit);
                    if (canApprove) {
                      recordViolation(lit ?? '<dynamic>');
                    }
                  } else if (hasSpread || statusMutated) {
                    recordViolation('<spread-or-mutated>');
                  }
                }
              }
            }
          }

          // Raw SQL updates to ai_approval_items setting status = 'approved'
          if (['$executeRaw', '$executeRawUnsafe'].includes(last)) {
            const rawText = node.getText(sf);
            if (/UPDATE\s+["'`]?ai_approval_items["'`]?[\s\S]*status\s*=\s*['"]approved['"]/i.test(rawText)) {
              const method = enclosingMethodName(node);
              const guarded = isInsideAdmitGovernedEffectCallback(node) || methodHasAuthorityGate(method);
              if (!guarded) {
                const line = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
                violations.push(`${relPath}#${method}@L${line}: ungated raw SQL AiApprovalItem approval write`);
              }
            }
          }
        }
        ts.forEachChild(node, visit);
      };
      visit(sf);
    }

    return violations.sort();
  }

  it('IA-012 AST hard-fail: zero approval writers may run without approval, every governed KEY/voice/proactive/intake/outbound effect runs inside admitGovernedEffect, and mutants fail', () => {
    // 1. Mutant negative controls prove the AST census fails on every bypass shape.
    const mutantA_CommentOnlyVoice = `
      class PhoneVoiceController {
        async outbound(client: any, to: string, from: string, url: string) {
          // this.actionBoundary.admitGovernedEffect(businessId, 'phone_voice_outbound_call', ...)
          return client.calls.create({ to, from, url });
        }
      }
    `;
    expect(
      auditGovernedEffectBindings([
        { relPath: 'apps/server/src/modules/phone-voice/phone-voice.controller.ts', sourceText: mutantA_CommentOnlyVoice },
      ]),
    ).toEqual([
      expect.stringContaining('phone-voice.controller.ts#outbound@L5: unbound twilio calls.create'),
    ]);

    const mutantB_RogueBulkApprover = `
      class BulkApprovalRogueService {
        async bulkApproveAll(prisma: any, businessId: string) {
          await prisma.client.aiApprovalItem.updateMany({
            where: { businessId, status: 'pending' },
            data: { status: 'approved', resolvedAt: new Date() },
          });
        }
      }
    `;
    expect(
      auditAiApprovalItemClearers([
        { relPath: 'apps/server/src/modules/rogue/bulk-approve.service.ts', sourceText: mutantB_RogueBulkApprover },
      ]),
    ).toEqual([
      expect.stringContaining('bulk-approve.service.ts#bulkApproveAll@L4: ungated AiApprovalItem approval write'),
    ]);

    // S1 Mutant B2: unbound approver with data passed in a variable (both local literal and opaque param)
    const mutantB2_VariableDataApprover = `
      class VariableDataApproverService {
        async approveFromLocal(prisma: any, businessId: string) {
          const patch = { status: 'approved', resolvedAt: new Date() };
          await prisma.client.aiApprovalItem.updateMany({ where: { businessId, status: 'pending' }, data: patch });
        }
        async approveFromParam(prisma: any, businessId: string, patch: any) {
          await prisma.client.aiApprovalItem.updateMany({ where: { businessId, status: 'pending' }, data: patch });
        }
      }
    `;
    expect(
      auditAiApprovalItemClearers([
        { relPath: 'apps/server/src/modules/rogue/var-approve.service.ts', sourceText: mutantB2_VariableDataApprover },
      ]),
    ).toEqual([
      expect.stringContaining('var-approve.service.ts#approveFromLocal@L5: ungated AiApprovalItem approval write'),
      expect.stringContaining('var-approve.service.ts#approveFromParam@L8: ungated AiApprovalItem approval write'),
    ]);

    const mutantC_NewProactiveWatcher = `
      class RogueProactiveWatcherService {
        constructor(private readonly eventBus: any) {}
        async scan(businessId: string) {
          await this.eventBus.publish({ source: 'proactive_watcher', type: 'proactive.rogue', businessId });
        }
      }
    `;
    expect(
      auditGovernedEffectBindings([
        { relPath: 'apps/server/src/modules/key-cortex/watchers/rogue-watcher.service.ts', sourceText: mutantC_NewProactiveWatcher },
      ]),
    ).toEqual([
      expect.stringContaining('rogue-watcher.service.ts#scan@L5: unbound proactive_watcher eventBus.publish'),
    ]);

    // S1 Mutant C2: eventBus.publish with source held in a const or dynamic expression
    const mutantC2_ConstSourcePublish = `
      const SRC = 'proactive_watcher';
      class ConstSourceWatcherService {
        constructor(private readonly eventBus: any) {}
        async scan(businessId: string, dynSource: string) {
          await this.eventBus.publish({ source: SRC, type: 'proactive.rogue', businessId });
          await this.eventBus.publish({ source: dynSource, type: 'anything', businessId });
        }
      }
    `;
    expect(
      auditGovernedEffectBindings([
        { relPath: 'apps/server/src/modules/key-cortex/watchers/const-watcher.service.ts', sourceText: mutantC2_ConstSourcePublish },
      ]),
    ).toEqual([
      expect.stringContaining('const-watcher.service.ts#scan@L6: unbound proactive_watcher eventBus.publish'),
      expect.stringContaining('const-watcher.service.ts#scan@L7: unbound proactive_watcher eventBus.publish'),
    ]);

    const mutantD_DeadBoundaryRef = `
      class ProAutoMonitorService {
        async escalateInsights(actionBoundary: any, orchestrator: any) {
          const ref = 'KeyActionBoundaryService.admitGovernedEffect';
          void ref;
          await orchestrator.autoExecuteToolForMonitoring('biz-1', 'draft_payment_reminder', {});
        }
      }
    `;
    expect(
      auditGovernedEffectBindings([
        { relPath: 'apps/server/src/modules/ai/pro-auto-monitor.service.ts', sourceText: mutantD_DeadBoundaryRef },
      ]),
    ).toEqual([
      expect.stringContaining('pro-auto-monitor.service.ts#escalateInsights@L6: unbound autoExecuteToolForMonitoring'),
    ]);

    // S1 Mutant D1 & D2: unbound outbound messages.create, email, and push sends
    const mutantD1_MessagesCreate = `
      class RogueSmsService {
        async sendSms(client: any, to: string, from: string, body: string) {
          return client.messages.create({ to, from, body });
        }
      }
    `;
    expect(
      auditGovernedEffectBindings([
        { relPath: 'apps/server/src/modules/rogue/sms.service.ts', sourceText: mutantD1_MessagesCreate },
      ]),
    ).toEqual([
      expect.stringContaining('sms.service.ts#sendSms@L4: unbound twilio messages.create'),
    ]);

    const mutantD2_EmailAndPush = `
      class RogueProactiveNotifier {
        constructor(private readonly transactionalEmail: any, private readonly webpush: any) {}
        async notify(sub: any) {
          await this.transactionalEmail.send({ to: 'a@b.com', subject: 'hi', html: 'hi' });
          await this.webpush.sendNotification(sub, '{}');
        }
      }
    `;
    expect(
      auditGovernedEffectBindings([
        { relPath: 'apps/server/src/modules/key-cortex/rogue-notifier.service.ts', sourceText: mutantD2_EmailAndPush },
      ]),
    ).toEqual([
      expect.stringContaining('rogue-notifier.service.ts#notify@L5: unbound outbound transactionalEmail.send'),
      expect.stringContaining('rogue-notifier.service.ts#notify@L6: unbound outbound webpush.sendNotification'),
    ]);

    // 2. Zero approval writers (across ALL kinds — no human-workflow exemption) may retain effectRunsWithoutApproval=true.
    const anyBypassing = APPROVAL_MODEL_WRITERS.filter((e) => e.effectRunsWithoutApproval).map((e) => writerKey(e));
    expect(
      anyBypassing,
      'IA-012 (S2/C3): zero approval writers across all kinds may commit effects without approval',
    ).toEqual([]);

    // 3. Scan ALL live server source files dynamically (never a fixed file list).
    const allFiles: BoundaryAuditFile[] = walkServerTsFiles(SERVER_SRC_DIR).map((absPath) => ({
      relPath: path.relative(REPO_ROOT, absPath).replace(/\\/g, '/'),
      sourceText: fs.readFileSync(absPath, 'utf8'),
    }));

    const unboundEffects = auditGovernedEffectBindings(allFiles);
    expect(
      unboundEffects,
      'IA-012: every governed voice/proactive/watcher/momentum/intake/outbound effect across apps/server/src must execute inside KeyActionBoundaryService.admitGovernedEffect',
    ).toEqual([]);

    const ungatedClearers = auditAiApprovalItemClearers(allFiles);
    expect(
      ungatedClearers,
      'IA-012: every AiApprovalItem approval writer across apps/server/src must run inside admitGovernedEffect or an AST-verified approval-tier authority gate',
    ).toEqual([]);
  });
});
