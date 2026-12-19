import * as fs from 'fs';
import * as path from 'path';
import * as ts from 'typescript';
import {
  GATEWAY_DIRECT_CALLER_CENSUS,
  type GatewayDirectCallerEntry,
  type GatewayDispatchMethod,
} from './gateway-direct-caller-census';

const REPO_ROOT = path.resolve(__dirname, '../../../../..');
const SERVER_SRC_DIR = path.join(REPO_ROOT, 'apps/server/src');
const AI_USAGE_REL_PATH = 'apps/server/src/modules/ai/ai-usage.service.ts';

const GATEWAY_OWN_FILES = new Set([
  AI_USAGE_REL_PATH,
  'apps/server/src/modules/ai/model-gateway.service.ts',
]);

const SOURCE_FILE_EXT_RE = /\.(?:[cm]?ts|tsx|[cm]?js)$/;
const TEST_OR_DECL_EXT_RE =
  /\.(?:spec|test|e2e-spec)\.(?:[cm]?ts|tsx|[cm]?js)$|\.d\.[cm]?ts$/;

const DISPATCH_METHODS = new Set<string>(['complete', 'streamComplete']);

function walkSourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkSourceFiles(full));
    } else if (
      entry.isFile() &&
      SOURCE_FILE_EXT_RE.test(entry.name) &&
      !TEST_OR_DECL_EXT_RE.test(entry.name)
    ) {
      out.push(full);
    }
  }
  return out;
}

function toRepoRelative(fullPath: string): string {
  return path.relative(REPO_ROOT, fullPath).split(path.sep).join('/');
}

function typeNodeReferencesGateway(node: ts.TypeNode | undefined): boolean {
  if (!node) return false;
  if (ts.isTypeReferenceNode(node)) {
    const name = node.typeName;
    if (ts.isIdentifier(name) && name.text === 'ModelGatewayService') {
      return true;
    }
    if (
      ts.isQualifiedName(name) &&
      name.right.text === 'ModelGatewayService'
    ) {
      return true;
    }
    return false;
  }
  if (ts.isUnionTypeNode(node) || ts.isIntersectionTypeNode(node)) {
    return node.types.some((t) => typeNodeReferencesGateway(t));
  }
  if (ts.isParenthesizedTypeNode(node)) {
    return typeNodeReferencesGateway(node.type);
  }
  return false;
}

function hasInjectGatewayDecorator(node: ts.Node): boolean {
  if (!ts.canHaveDecorators(node)) return false;
  const decorators = ts.getDecorators(node);
  if (!decorators) return false;
  for (const dec of decorators) {
    const expr = dec.expression;
    if (
      ts.isCallExpression(expr) &&
      ts.isIdentifier(expr.expression) &&
      expr.expression.text === 'Inject' &&
      expr.arguments.length > 0
    ) {
      const arg = expr.arguments[0];
      if (ts.isIdentifier(arg) && arg.text === 'ModelGatewayService') {
        return true;
      }
      if (
        ts.isArrowFunction(arg) &&
        ts.isIdentifier(arg.body) &&
        arg.body.text === 'ModelGatewayService'
      ) {
        return true;
      }
    }
  }
  return false;
}

function unwrapReceiver(expr: ts.Expression): ts.Expression {
  let current = expr;
  while (true) {
    if (ts.isParenthesizedExpression(current)) {
      current = current.expression;
    } else if (ts.isAsExpression(current)) {
      current = current.expression;
    } else if (ts.isTypeAssertionExpression(current)) {
      current = current.expression;
    } else if (ts.isNonNullExpression(current)) {
      current = current.expression;
    } else if (ts.isSatisfiesExpression(current)) {
      current = current.expression;
    } else {
      return current;
    }
  }
}

function extractDispatchMethod(
  callee: ts.Expression,
): { receiver: ts.Expression; method: GatewayDispatchMethod } | null {
  if (ts.isPropertyAccessExpression(callee)) {
    const name = callee.name.text;
    if (DISPATCH_METHODS.has(name)) {
      return {
        receiver: callee.expression,
        method: name as GatewayDispatchMethod,
      };
    }
    return null;
  }
  if (
    ts.isElementAccessExpression(callee) &&
    callee.argumentExpression &&
    ts.isStringLiteralLike(callee.argumentExpression)
  ) {
    const name = callee.argumentExpression.text;
    if (DISPATCH_METHODS.has(name)) {
      return {
        receiver: callee.expression,
        method: name as GatewayDispatchMethod,
      };
    }
  }
  return null;
}

/**
 * Uses the TypeScript AST to find every call to `complete()` or
 * `streamComplete()` whose receiver resolves to a `ModelGatewayService`-typed
 * class property, constructor parameter, local variable, or alias, unwrapping
 * parentheses, `as`/`<>` casts (including `as any`), `satisfies`, and `!`.
 */
export function scanGatewayDirectCallers(
  source: string,
  relFile: string,
): GatewayDirectCallerEntry[] {
  const sf = ts.createSourceFile(
    relFile,
    source,
    ts.ScriptTarget.Latest,
    /* setParentNodes */ true,
    relFile.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );

  const gatewayProps = new Set<string>();
  const gatewayIdentifiers = new Set<string>();

  const collectBindings = (node: ts.Node) => {
    if (ts.isParameter(node) && ts.isIdentifier(node.name)) {
      if (
        typeNodeReferencesGateway(node.type) ||
        hasInjectGatewayDecorator(node)
      ) {
        gatewayIdentifiers.add(node.name.text);
        const mods = ts.canHaveModifiers(node) ? ts.getModifiers(node) : undefined;
        const isParamProp =
          mods?.some(
            (m) =>
              m.kind === ts.SyntaxKind.PrivateKeyword ||
              m.kind === ts.SyntaxKind.ProtectedKeyword ||
              m.kind === ts.SyntaxKind.PublicKeyword ||
              m.kind === ts.SyntaxKind.ReadonlyKeyword,
          ) ?? false;
        if (isParamProp) {
          gatewayProps.add(node.name.text);
        }
      }
    } else if (ts.isPropertyDeclaration(node) && ts.isIdentifier(node.name)) {
      if (
        typeNodeReferencesGateway(node.type) ||
        hasInjectGatewayDecorator(node)
      ) {
        gatewayProps.add(node.name.text);
      }
    } else if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name)) {
      if (typeNodeReferencesGateway(node.type)) {
        gatewayIdentifiers.add(node.name.text);
      }
    }
    ts.forEachChild(node, collectBindings);
  };
  collectBindings(sf);

  // Second pass: resolve simple local aliases (e.g. `const gw = this.gateway;`
  // or `const { gateway } = this;`).
  const isGatewayReceiver = (expr: ts.Expression): boolean => {
    const raw = unwrapReceiver(expr);
    if (
      ts.isPropertyAccessExpression(raw) &&
      raw.expression.kind === ts.SyntaxKind.ThisKeyword &&
      gatewayProps.has(raw.name.text)
    ) {
      return true;
    }
    if (ts.isIdentifier(raw) && gatewayIdentifiers.has(raw.text)) {
      return true;
    }
    return false;
  };

  let addedAlias = true;
  while (addedAlias) {
    addedAlias = false;
    const collectAliases = (node: ts.Node) => {
      if (ts.isVariableDeclaration(node) && node.initializer) {
        if (ts.isIdentifier(node.name)) {
          if (
            !gatewayIdentifiers.has(node.name.text) &&
            isGatewayReceiver(node.initializer)
          ) {
            gatewayIdentifiers.add(node.name.text);
            addedAlias = true;
          }
        } else if (
          ts.isObjectBindingPattern(node.name) &&
          unwrapReceiver(node.initializer).kind === ts.SyntaxKind.ThisKeyword
        ) {
          for (const el of node.name.elements) {
            const propName =
              el.propertyName && ts.isIdentifier(el.propertyName)
                ? el.propertyName.text
                : ts.isIdentifier(el.name)
                  ? el.name.text
                  : null;
            if (
              propName &&
              gatewayProps.has(propName) &&
              ts.isIdentifier(el.name) &&
              !gatewayIdentifiers.has(el.name.text)
            ) {
              gatewayIdentifiers.add(el.name.text);
              addedAlias = true;
            }
          }
        }
      }
      ts.forEachChild(node, collectAliases);
    };
    collectAliases(sf);
  }

  const counts = new Map<GatewayDispatchMethod, number>();

  const visitCalls = (node: ts.Node) => {
    if (ts.isCallExpression(node)) {
      const dispatch = extractDispatchMethod(node.expression);
      if (dispatch && isGatewayReceiver(dispatch.receiver)) {
        counts.set(dispatch.method, (counts.get(dispatch.method) ?? 0) + 1);
      }
    }
    ts.forEachChild(node, visitCalls);
  };
  visitCalls(sf);

  const methods: GatewayDispatchMethod[] = ['complete', 'streamComplete'];
  const entries: GatewayDirectCallerEntry[] = [];
  for (const method of methods) {
    const count = counts.get(method) ?? 0;
    if (count > 0) {
      entries.push({ file: relFile, method, count });
    }
  }
  return entries;
}

describe('FU-KEY-DIRECT-GATEWAY-METERING-A: ModelGatewayService direct-caller AST census', () => {
  it('non-vacuity check: resolves ModelGatewayService complete() and streamComplete() inside ai-usage.service.ts', () => {
    const usageFullPath = path.join(REPO_ROOT, AI_USAGE_REL_PATH);
    const usageSource = fs.readFileSync(usageFullPath, 'utf8');
    const resolved = scanGatewayDirectCallers(usageSource, AI_USAGE_REL_PATH);

    const completeEntry = resolved.find((e) => e.method === 'complete');
    const streamEntry = resolved.find((e) => e.method === 'streamComplete');

    expect(completeEntry?.count ?? 0).toBeGreaterThanOrEqual(1);
    expect(streamEntry?.count ?? 0).toBeGreaterThanOrEqual(1);
  });

  it('negative control: catches direct calls even when receiver is cast to any, parenthesized, asserted, or aliased', () => {
    const synthetic = `
      import { Inject } from '@nestjs/common';
      import { ModelGatewayService } from './model-gateway.service';
      export class RogueCaller {
        constructor(
          private readonly gateway: ModelGatewayService,
          @Inject(ModelGatewayService) private readonly untypedGw: unknown,
        ) {}
        async run(subject: { complete: () => void }, cmd: { complete: (x: string) => void }) {
          await (this.gateway as any).complete({ messages: [] });
          await ((this.gateway as unknown as any)!).complete({ messages: [] });
          for await (const c of (<any>this.gateway).streamComplete({ messages: [] })) { void c; }
          const gw = this.gateway;
          await gw?.complete({ messages: [] });
          await (this.untypedGw as any)['streamComplete']({ messages: [] });
          subject.complete();
          cmd.complete('ok');
        }
      }
    `;

    const hits = scanGatewayDirectCallers(synthetic, 'synthetic/rogue-caller.ts');
    expect(hits).toEqual([
      { file: 'synthetic/rogue-caller.ts', method: 'complete', count: 3 },
      { file: 'synthetic/rogue-caller.ts', method: 'streamComplete', count: 2 },
    ]);
  });

  it('matches GATEWAY_DIRECT_CALLER_CENSUS exactly across all non-test server source files', () => {
    const actual: GatewayDirectCallerEntry[] = [];
    for (const fullPath of walkSourceFiles(SERVER_SRC_DIR)) {
      const relFile = toRepoRelative(fullPath);
      if (GATEWAY_OWN_FILES.has(relFile)) continue;
      const source = fs.readFileSync(fullPath, 'utf8');
      if (!source.includes('ModelGatewayService')) continue;
      actual.push(...scanGatewayDirectCallers(source, relFile));
    }

    const sortEntries = (list: readonly GatewayDirectCallerEntry[]) =>
      [...list].sort((a, b) =>
        a.file === b.file
          ? a.method.localeCompare(b.method)
          : a.file.localeCompare(b.file),
      );

    expect(sortEntries(actual)).toEqual(
      sortEntries(GATEWAY_DIRECT_CALLER_CENSUS),
    );
  });
});
