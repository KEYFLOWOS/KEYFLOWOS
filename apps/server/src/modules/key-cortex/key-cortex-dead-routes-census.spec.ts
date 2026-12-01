/**
 * P446 (KEY-CORTEX-DEAD-ROUTES, D-342 Phase 1.5) — census & anti-regression pin.
 *
 * Background:
 *   KeyCortexController held five Phase 3/4 services (sandbox, flowStudio,
 *   evolution, phone, document) as `: any`, hiding 23 dead route handlers whose
 *   service calls named methods that do not exist on the injected services
 *   (every request threw a TypeError caught as 503):
 *     - flows/*     (7): flowGenerate, flowCreate, flowList, flowGet,
 *                        flowUpdate, flowDelete, flowToggle
 *     - phone/*     (5): phoneCall, phoneHistory, phoneScript, phoneAnalyze,
 *                        phoneStatus
 *     - documents/* (7): documentUpload, documentList, documentGet,
 *                        documentDelete, documentAsk, documentExtract,
 *                        documentCompare
 *     - evolution/* (4): evolutionProfile, evolutionPatterns, evolutionTune,
 *                        evolutionReport
 *
 * This spec pins:
 *   1. Zero `: any` constructor injections in KeyCortexController.
 *   2. All 23 dead cortex routes and handlers are retired.
 *   3. Every remaining `this.<service>.<method>(...)` call against the five
 *      Phase 3/4 services resolves to a real public method on that service.
 *   4. Positive controls: the live flows/*, evolution/decision, and sandbox/*
 *      routes remain registered.
 *   5. Live flowApplyTemplate forwards `parameterOverrides` (the option
 *      KeyCortexFlowStudioService.applyTemplate actually reads) instead of the
 *      silently-ignored `parameters` key hidden by `: any`.
 */
import 'reflect-metadata';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as ts from 'typescript';
import { BadRequestException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { KeyCortexController } from './key-cortex.controller';
import { KeyCortexFlowStudioService } from './key-cortex-flow-studio.service';

const CORTEX_DIR = __dirname;
const CONTROLLER_PATH = join(CORTEX_DIR, 'key-cortex.controller.ts');

const HTTP_METHOD_DECORATORS = new Set(['Get', 'Post', 'Put', 'Patch', 'Delete', 'Sse', 'All']);

const SERVICE_FILE_BY_PROP: Record<string, string> = {
  sandbox: join(CORTEX_DIR, 'key-cortex-sandbox.service.ts'),
  flowStudio: join(CORTEX_DIR, 'key-cortex-flow-studio.service.ts'),
  evolution: join(CORTEX_DIR, 'key-cortex-evolution.service.ts'),
  _phone: join(CORTEX_DIR, 'key-cortex-phone.service.ts'),
  _document: join(CORTEX_DIR, 'key-cortex-document.service.ts'),
};

const RETIRED_DEAD_ROUTES: ReadonlyArray<{ handler: string; method: string; path: string }> = [
  // flows/* (7)
  { handler: 'flowGenerate', method: 'POST', path: 'flows/generate' },
  { handler: 'flowCreate', method: 'POST', path: 'flows' },
  { handler: 'flowList', method: 'GET', path: 'flows' },
  { handler: 'flowGet', method: 'GET', path: 'flows/:id' },
  { handler: 'flowUpdate', method: 'PUT', path: 'flows/:id' },
  { handler: 'flowDelete', method: 'DELETE', path: 'flows/:id' },
  { handler: 'flowToggle', method: 'POST', path: 'flows/:id/toggle' },
  // phone/* (5)
  { handler: 'phoneCall', method: 'POST', path: 'phone/call' },
  { handler: 'phoneHistory', method: 'GET', path: 'phone/history' },
  { handler: 'phoneScript', method: 'POST', path: 'phone/script' },
  { handler: 'phoneAnalyze', method: 'POST', path: 'phone/analyze' },
  { handler: 'phoneStatus', method: 'GET', path: 'phone/status' },
  // documents/* (7)
  { handler: 'documentUpload', method: 'POST', path: 'documents' },
  { handler: 'documentList', method: 'GET', path: 'documents' },
  { handler: 'documentGet', method: 'GET', path: 'documents/:id' },
  { handler: 'documentDelete', method: 'DELETE', path: 'documents/:id' },
  { handler: 'documentAsk', method: 'POST', path: 'documents/ask' },
  { handler: 'documentExtract', method: 'POST', path: 'documents/extract' },
  { handler: 'documentCompare', method: 'POST', path: 'documents/compare' },
  // evolution/* (4)
  { handler: 'evolutionProfile', method: 'GET', path: 'evolution/profile' },
  { handler: 'evolutionPatterns', method: 'GET', path: 'evolution/patterns' },
  { handler: 'evolutionTune', method: 'POST', path: 'evolution/tune' },
  { handler: 'evolutionReport', method: 'GET', path: 'evolution/report' },
];

const LIVE_ROUTES_TO_KEEP: ReadonlyArray<{ handler: string; method: string; path: string }> = [
  { handler: 'flowTemplates', method: 'GET', path: 'flows/templates' },
  { handler: 'flowNodes', method: 'GET', path: 'flows/nodes' },
  { handler: 'flowExecute', method: 'POST', path: 'flows/:id/execute' },
  { handler: 'flowApplyTemplate', method: 'POST', path: 'flows/apply-template' },
  { handler: 'evolutionExplainDecision', method: 'GET', path: 'evolution/decision' },
  { handler: 'sandboxGenerate', method: 'POST', path: 'sandbox/generate' },
  { handler: 'sandboxExecute', method: 'POST', path: 'sandbox/execute' },
  { handler: 'sandboxAuto', method: 'POST', path: 'sandbox/auto' },
  { handler: 'sandboxTemplates', method: 'GET', path: 'sandbox/templates' },
  { handler: 'sandboxApply', method: 'POST', path: 'sandbox/apply' },
  { handler: 'sandboxExplain', method: 'POST', path: 'sandbox/explain' },
];

function parseSource(filePath: string): ts.SourceFile {
  return ts.createSourceFile(filePath, readFileSync(filePath, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
}

function getControllerClass(sf: ts.SourceFile): ts.ClassDeclaration {
  let found: ts.ClassDeclaration | undefined;
  const visit = (node: ts.Node) => {
    if (ts.isClassDeclaration(node) && node.name?.text === 'KeyCortexController') {
      found = node;
      return;
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  if (!found) throw new Error('KeyCortexController class declaration not found');
  return found;
}

function extractControllerRoutes(cls: ts.ClassDeclaration, sf: ts.SourceFile): Array<{ handler: string; method: string; path: string }> {
  const routes: Array<{ handler: string; method: string; path: string }> = [];
  for (const member of cls.members) {
    if (!ts.isMethodDeclaration(member) || !member.name || !ts.isIdentifier(member.name)) continue;
    const handler = member.name.text;
    const decorators = ts.canHaveDecorators(member) ? (ts.getDecorators(member) ?? []) : [];
    for (const dec of decorators) {
      if (!ts.isCallExpression(dec.expression)) continue;
      const decName = dec.expression.expression.getText(sf);
      if (!HTTP_METHOD_DECORATORS.has(decName)) continue;
      const arg0 = dec.expression.arguments[0];
      const routePath =
        arg0 && (ts.isStringLiteral(arg0) || ts.isNoSubstitutionTemplateLiteral(arg0))
          ? arg0.text.replace(/^\/+|\/+$/g, '')
          : '';
      routes.push({
        handler,
        method: decName === 'Sse' ? 'GET' : decName.toUpperCase(),
        path: routePath,
      });
    }
  }
  return routes;
}

function extractPublicMethods(filePath: string): Set<string> {
  const sf = parseSource(filePath);
  const methods = new Set<string>();
  const visit = (node: ts.Node) => {
    if (ts.isClassDeclaration(node)) {
      for (const member of node.members) {
        if (!ts.isMethodDeclaration(member) || !member.name || !ts.isIdentifier(member.name)) continue;
        const modifiers = ts.canHaveModifiers(member) ? (ts.getModifiers(member) ?? []) : [];
        const isPrivate = modifiers.some(
          (m) => m.kind === ts.SyntaxKind.PrivateKeyword || m.kind === ts.SyntaxKind.ProtectedKeyword,
        );
        if (!isPrivate) methods.add(member.name.text);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return methods;
}

describe('P446 (KEY-CORTEX-DEAD-ROUTES, D-342 Phase 1.5) — census & anti-regression pin', () => {
  const controllerSf = parseSource(CONTROLLER_PATH);
  const controllerClass = getControllerClass(controllerSf);
  const routes = extractControllerRoutes(controllerClass, controllerSf);

  it('[P446-01] RED-BEFORE: KeyCortexController constructor has zero any-typed injections', () => {
    const ctor = controllerClass.members.find(ts.isConstructorDeclaration);
    expect(ctor, 'KeyCortexController constructor must exist').toBeDefined();
    expect(ctor!.parameters.length).toBeGreaterThan(10);

    const anyTypedParams: string[] = [];
    for (const param of ctor!.parameters) {
      if (param.type && param.type.kind === ts.SyntaxKind.AnyKeyword) {
        anyTypedParams.push(param.name.getText(controllerSf));
      }
    }

    expect(anyTypedParams).toEqual([]);
  });

  it('[P446-02] RED-BEFORE: all 23 dead cortex routes (flows/*, phone/*, documents/*, evolution/*) are retired', () => {
    const presentHandlers = new Set(routes.map((r) => r.handler));
    const presentMethodPaths = new Set(routes.map((r) => `${r.method} ${r.path}`));

    const stillPresentHandlers = RETIRED_DEAD_ROUTES.filter((r) => presentHandlers.has(r.handler)).map((r) => r.handler);
    const stillPresentRoutes = RETIRED_DEAD_ROUTES.filter((r) => presentMethodPaths.has(`${r.method} ${r.path}`)).map(
      (r) => `${r.method} ${r.path}`,
    );

    expect(stillPresentHandlers).toEqual([]);
    expect(stillPresentRoutes).toEqual([]);
  });

  it('[P446-03] RED-BEFORE: every this.<service>.<method>() call on the Phase 3/4 services targets a real public method', () => {
    const serviceMethods: Record<string, Set<string>> = {};
    for (const [prop, filePath] of Object.entries(SERVICE_FILE_BY_PROP)) {
      const methods = extractPublicMethods(filePath);
      expect(methods.size, `no public methods found for ${prop} in ${filePath}`).toBeGreaterThan(0);
      serviceMethods[prop] = methods;
    }

    const checkedCalls: string[] = [];
    const missingCalls: string[] = [];

    for (const member of controllerClass.members) {
      if (!ts.isMethodDeclaration(member) || !member.name || !ts.isIdentifier(member.name)) continue;
      const handlerName = member.name.text;
      const visitBody = (node: ts.Node) => {
        if (
          ts.isCallExpression(node) &&
          ts.isPropertyAccessExpression(node.expression) &&
          ts.isPropertyAccessExpression(node.expression.expression) &&
          node.expression.expression.expression.kind === ts.SyntaxKind.ThisKeyword
        ) {
          const prop = node.expression.expression.name.text;
          const method = node.expression.name.text;
          if (serviceMethods[prop]) {
            checkedCalls.push(`${handlerName}: this.${prop}.${method}`);
            if (!serviceMethods[prop].has(method)) {
              missingCalls.push(`${handlerName}: this.${prop}.${method}()`);
            }
          }
        }
        ts.forEachChild(node, visitBody);
      };
      if (member.body) visitBody(member.body);
    }

    // Anti-vacuity: live calls on sandbox, flowStudio, and evolution must still be inspected.
    expect(checkedCalls.length).toBeGreaterThanOrEqual(7);
    expect(missingCalls).toEqual([]);
  });

  it('[P446-04] positive control: live flows/*, evolution/decision, and sandbox/* routes remain registered', () => {
    const routeKeys = new Set(routes.map((r) => `${r.handler}:${r.method}:${r.path}`));
    for (const expected of LIVE_ROUTES_TO_KEEP) {
      expect(
        routeKeys.has(`${expected.handler}:${expected.method}:${expected.path}`),
        `expected live route ${expected.handler} (${expected.method} ${expected.path}) to remain registered`,
      ).toBe(true);
    }
  });

  it('[P446-05] RED-BEFORE: flowApplyTemplate forwards parameterOverrides (not dead parameters key) to flowStudio.applyTemplate', async () => {
    const applyTemplate = vi.fn().mockResolvedValue({ id: 'flow_1', name: 'Welcome' });
    const args: unknown[] = new Array(23).fill({});
    args[13] = { applyTemplate }; // positional index of flowStudio
    const controller = new (KeyCortexController as unknown as new (...a: unknown[]) => KeyCortexController)(...args);

    await controller.flowApplyTemplate({
      templateId: 'tpl_new_lead_welcome',
      businessId: 'biz_1',
      name: 'Welcome Flow',
      parameters: { delayMinutes: 5 },
    });

    expect(applyTemplate).toHaveBeenCalledTimes(1);
    expect(applyTemplate).toHaveBeenCalledWith('tpl_new_lead_welcome', 'biz_1', {
      name: 'Welcome Flow',
      parameterOverrides: { delayMinutes: 5 },
    });
  });

  it('[P446-06] RED-BEFORE: KeyCortexFlowStudioService.applyTemplate merges bounded parameterOverrides with pinned businessId and rejects prototype keys or oversize maps (400 propagated by controller)', async () => {
    const upsert = vi.fn().mockResolvedValue({});
    const emit = vi.fn();
    const flowStudio = new KeyCortexFlowStudioService(
      { client: { flowDefinition: { upsert } } } as never,
      {} as never,
      {} as never,
      {} as never,
      { emit } as never,
    );

    const templates = flowStudio.getTemplates();
    expect(templates.length).toBeGreaterThan(0);
    const tplId = templates[0].id;

    // 1. Valid parameterOverrides merge into cloned nodes while businessId stays pinned to tenant.
    const created = await flowStudio.applyTemplate(tplId, 'biz_tenant_a', {
      name: 'Bounded Welcome Flow',
      parameterOverrides: { delayMinutes: 15, businessId: 'biz_attacker_b' },
    });
    expect(created.businessId).toBe('biz_tenant_a');
    expect(created.nodes.length).toBeGreaterThan(0);
    for (const node of created.nodes) {
      expect(node.data.parameters?.delayMinutes).toBe(15);
      expect(node.data.parameters?.businessId).toBe('biz_tenant_a');
    }
    expect(upsert).toHaveBeenCalledTimes(1);

    // 2. Prototype-pollution keys (__proto__, constructor, prototype) are rejected with BadRequestException before persistence.
    upsert.mockClear();
    const protoPayload = JSON.parse('{"__proto__":{"polluted":true}}') as Record<string, unknown>;
    await expect(
      flowStudio.applyTemplate(tplId, 'biz_tenant_a', { parameterOverrides: protoPayload }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      flowStudio.applyTemplate(tplId, 'biz_tenant_a', { parameterOverrides: { constructor: 'bad' } }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(upsert).not.toHaveBeenCalled();

    // 3. Excessive key count (> 20) or oversized payload (> 8 KB) is rejected with BadRequestException.
    const tooManyKeys: Record<string, unknown> = {};
    for (let i = 0; i < 25; i++) tooManyKeys[`k${i}`] = i;
    await expect(
      flowStudio.applyTemplate(tplId, 'biz_tenant_a', { parameterOverrides: tooManyKeys }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      flowStudio.applyTemplate(tplId, 'biz_tenant_a', { parameterOverrides: { blob: 'x'.repeat(10_000) } }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(upsert).not.toHaveBeenCalled();

    // 4. Controller propagates BadRequestException (400) rather than masking it as 503 ServiceUnavailableException.
    const args: unknown[] = new Array(23).fill({});
    args[13] = flowStudio;
    const controller = new (KeyCortexController as unknown as new (...a: unknown[]) => KeyCortexController)(...args);
    await expect(
      controller.flowApplyTemplate({
        templateId: tplId,
        businessId: 'biz_tenant_a',
        name: 'Bad Overrides',
        parameters: protoPayload,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('[P446-07] RED-BEFORE: sandboxGenerate and sandboxExplain map typescript/json -> javascript, keep supported languages, and reject unknown languages with 400', async () => {
    const generate = vi.fn().mockResolvedValue({ code: '1', language: 'javascript' });
    const explain = vi.fn().mockResolvedValue({ explanation: 'ok' });
    const args: unknown[] = new Array(23).fill({});
    args[12] = { generate, explain }; // positional index of sandbox
    const controller = new (KeyCortexController as unknown as new (...a: unknown[]) => KeyCortexController)(...args);

    await controller.sandboxGenerate({
      description: 'sum numbers',
      language: 'typescript',
      businessId: 'biz_1',
    });
    expect(generate).toHaveBeenLastCalledWith('sum numbers', {
      language: 'javascript',
      context: undefined,
      businessId: 'biz_1',
    });

    await controller.sandboxExplain({
      code: 'SELECT 1',
      language: 'sql',
      businessId: 'biz_1',
    });
    expect(explain).toHaveBeenLastCalledWith('SELECT 1', {
      language: 'sql',
      businessId: 'biz_1',
    });

    await controller.sandboxExplain({
      code: 'console.log(1)',
      businessId: 'biz_1',
    });
    expect(explain).toHaveBeenLastCalledWith('console.log(1)', {
      language: undefined,
      businessId: 'biz_1',
    });

    // Unsupported language must fail closed with 400 BadRequestException instead of silently dropping to undefined.
    explain.mockClear();
    await expect(
      controller.sandboxExplain({
        code: 'puts 1',
        language: 'ruby',
        businessId: 'biz_1',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(explain).not.toHaveBeenCalled();
  });
});
