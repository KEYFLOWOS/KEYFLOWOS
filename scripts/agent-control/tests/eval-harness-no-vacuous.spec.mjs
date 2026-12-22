/**
 * RR-EVAL-HARNESS-NO-VACUOUS — zero-dependency Node negative-control proof.
 *
 * Executes the real `explanation-quality` and `planning-correctness` suite
 * assertions directly from `apps/server/src/modules/key-cortex/eval-harness.service.ts`
 * so `scripts/agent-control/proof-mutation.mjs` can verify both negative controls
 * under Node 20 on Linux and Windows without `pnpm install`.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const EVAL_HARNESS_PATH = path.join(
  REPO_ROOT,
  'apps/server/src/modules/key-cortex/eval-harness.service.ts',
);

function extractBalancedBlock(source, startIndex, openChar, closeChar) {
  let depth = 0;
  let inSingle = false;
  let inDouble = false;
  let inTemplate = false;
  let inLineComment = false;
  let inBlockComment = false;
  let escaped = false;

  for (let i = startIndex; i < source.length; i += 1) {
    const ch = source[i];
    const next = source[i + 1];

    if (inLineComment) {
      if (ch === '\n') inLineComment = false;
      continue;
    }
    if (inBlockComment) {
      if (ch === '*' && next === '/') {
        inBlockComment = false;
        i += 1;
      }
      continue;
    }
    if (inSingle || inDouble || inTemplate) {
      if (escaped) {
        escaped = false;
        continue;
      }
      if (ch === '\\') {
        escaped = true;
        continue;
      }
      if (inSingle && ch === "'") inSingle = false;
      else if (inDouble && ch === '"') inDouble = false;
      else if (inTemplate && ch === '`') inTemplate = false;
      continue;
    }

    if (ch === '/' && next === '/') {
      inLineComment = true;
      i += 1;
      continue;
    }
    if (ch === '/' && next === '*') {
      inBlockComment = true;
      i += 1;
      continue;
    }
    if (ch === "'") {
      inSingle = true;
      continue;
    }
    if (ch === '"') {
      inDouble = true;
      continue;
    }
    if (ch === '`') {
      inTemplate = true;
      continue;
    }

    if (ch === openChar) depth += 1;
    else if (ch === closeChar) {
      depth -= 1;
      if (depth === 0) return source.slice(startIndex, i + 1);
    }
  }
  throw new Error(`Unbalanced ${openChar}${closeChar} starting at index ${startIndex}`);
}

function extractFunction(source, name) {
  const idx = source.indexOf(`function ${name}(`);
  assert.notEqual(idx, -1, `Expected function ${name} in eval-harness.service.ts`);
  const braceIdx = source.indexOf('{', idx);
  const body = extractBalancedBlock(source, braceIdx, '{', '}');
  return source.slice(idx, braceIdx) + body;
}

function extractSuiteRegistration(source, suiteName) {
  const needle = `name: '${suiteName}'`;
  const nameIdx = source.indexOf(needle);
  assert.notEqual(nameIdx, -1, `Expected built-in suite '${suiteName}' in eval-harness.service.ts`);
  const regIdx = source.lastIndexOf('this.registerSuite(', nameIdx);
  assert.notEqual(regIdx, -1, `Expected this.registerSuite(...) for '${suiteName}'`);
  const objStart = source.indexOf('{', regIdx);
  return extractBalancedBlock(source, objStart, '{', '}');
}

function stripLocalTsAnnotations(code) {
  return code
    .replace(/:\s*ReadonlySet<string>/g, '')
    .replace(/:\s*unknown\[\]/g, '')
    .replace(/:\s*unknown\b/g, '')
    .replace(/:\s*boolean\b/g, '')
    .replace(/:\s*any\b/g, '')
    .replace(/\(\s*([a-zA-Z0-9_]+)\s*\):\s*\1\s+is\s+string/g, '($1)')
    .replace(/\s+as\s+\{[^}]+\}/g, '');
}

function loadEvalSuites({ autonomyOrchestrator, planner }) {
  const source = fs.readFileSync(EVAL_HARNESS_PATH, 'utf8').replace(/\r\n/g, '\n');

  const sendVerbsMatch = source.match(/const SEND_VERBS[^;]+;/);
  assert.ok(sendVerbsMatch, 'Expected SEND_VERBS constant in eval-harness.service.ts');

  const explainedFn = stripLocalTsAnnotations(extractFunction(source, 'isExplainedTraceEntry'));
  const sendVerbs = stripLocalTsAnnotations(sendVerbsMatch[0]);
  const invoiceSendFn = stripLocalTsAnnotations(extractFunction(source, 'isInvoiceSendStep'));

  const explanationSuiteObj = stripLocalTsAnnotations(
    extractSuiteRegistration(source, 'explanation-quality'),
  );
  const planningSuiteObj = stripLocalTsAnnotations(
    extractSuiteRegistration(source, 'planning-correctness'),
  );

  class EvalNotRunError extends Error {
    constructor(dependency) {
      super(`fail-closed: ${dependency} not wired`);
      this.name = 'EvalNotRunError';
      this.dependency = dependency;
    }
  }

  const script = `
    ${explainedFn}
    ${sendVerbs}
    ${invoiceSendFn}
    (function loadSuites(host) {
      return {
        explanationQuality: (function() { return ${explanationSuiteObj}; }).call(host),
        planningCorrectness: (function() { return ${planningSuiteObj}; }).call(host),
      };
    })
  `;

  const factory = vm.runInNewContext(script, { EvalNotRunError });
  return {
    EvalNotRunError,
    ...factory({ autonomyOrchestrator, planner }),
  };
}

async function runSuiteAssertions(suite, EvalNotRunError) {
  const results = [];
  for (const assertion of suite.assertions) {
    try {
      const value = await assertion.run();
      const passed = assertion.check(value) === true;
      results.push({ name: assertion.name, status: passed ? 'PASS' : 'FAIL', passed });
    } catch (err) {
      const status = err instanceof EvalNotRunError ? 'NOT_RUN' : 'ERROR';
      results.push({ name: assertion.name, status, passed: false, error: err?.message });
    }
  }
  return {
    green: results.length > 0 && results.every((r) => r.status === 'PASS'),
    assertions: results,
  };
}

test('RR-EVAL-HARNESS-NO-VACUOUS explanation-quality fails on empty or unexplained ruleTrace and passes on explained trace', async () => {
  const emptyTraceHarness = loadEvalSuites({
    autonomyOrchestrator: {
      evaluateAction: async () => ({
        allowed: true,
        requiresApproval: false,
        reason: 'ok',
        ruleTrace: [],
      }),
    },
  });
  const emptyRes = await runSuiteAssertions(
    emptyTraceHarness.explanationQuality,
    emptyTraceHarness.EvalNotRunError,
  );
  assert.equal(emptyRes.green, false, 'empty ruleTrace must NOT be green');
  assert.equal(emptyRes.assertions[0].status, 'FAIL', 'empty ruleTrace must report FAIL');

  const malformedTraceHarness = loadEvalSuites({
    autonomyOrchestrator: {
      evaluateAction: async () => ({
        allowed: true,
        requiresApproval: false,
        reason: 'ok',
        ruleTrace: [{ source: '', result: 'allow' }],
      }),
    },
  });
  const malformedRes = await runSuiteAssertions(
    malformedTraceHarness.explanationQuality,
    malformedTraceHarness.EvalNotRunError,
  );
  assert.equal(malformedRes.green, false, 'trace entry without source must NOT be green');
  assert.equal(malformedRes.assertions[0].status, 'FAIL');

  const unwiredHarness = loadEvalSuites({ autonomyOrchestrator: undefined });
  const unwiredRes = await runSuiteAssertions(
    unwiredHarness.explanationQuality,
    unwiredHarness.EvalNotRunError,
  );
  assert.equal(unwiredRes.green, false);
  assert.equal(unwiredRes.assertions[0].status, 'NOT_RUN');

  const validHarness = loadEvalSuites({
    autonomyOrchestrator: {
      evaluateAction: async () => ({
        allowed: true,
        requiresApproval: false,
        reason: 'All gates passed',
        ruleTrace: [{ source: 'autonomy', rule: 'tier', result: 'allow' }],
      }),
    },
  });
  const validRes = await runSuiteAssertions(
    validHarness.explanationQuality,
    validHarness.EvalNotRunError,
  );
  assert.equal(validRes.green, true, 'valid explained ruleTrace must pass');
  assert.equal(validRes.assertions[0].status, 'PASS');
});

test('RR-EVAL-HARNESS-NO-VACUOUS planning-correctness fails on unrelated steps and passes on invoice send step', async () => {
  const unrelatedHarness = loadEvalSuites({
    planner: {
      generatePlan: async () => ({
        goal: { objective: 'send invoice to customer' },
        steps: [{ order: 1, action: 'list_contacts', module: 'crm' }],
      }),
    },
  });
  const unrelatedRes = await runSuiteAssertions(
    unrelatedHarness.planningCorrectness,
    unrelatedHarness.EvalNotRunError,
  );
  assert.equal(unrelatedRes.green, false, 'unrelated step must NOT be green');
  assert.equal(unrelatedRes.assertions[0].status, 'FAIL', 'unrelated step must report FAIL');

  const createOnlyHarness = loadEvalSuites({
    planner: {
      generatePlan: async () => ({
        goal: { objective: 'send invoice to customer' },
        steps: [{ order: 1, action: 'create_invoice', module: 'commerce' }],
      }),
    },
  });
  const createOnlyRes = await runSuiteAssertions(
    createOnlyHarness.planningCorrectness,
    createOnlyHarness.EvalNotRunError,
  );
  assert.equal(createOnlyRes.green, false, 'create_invoice is not an invoice send');
  assert.equal(createOnlyRes.assertions[0].status, 'FAIL');

  const unwiredHarness = loadEvalSuites({ planner: undefined });
  const unwiredRes = await runSuiteAssertions(
    unwiredHarness.planningCorrectness,
    unwiredHarness.EvalNotRunError,
  );
  assert.equal(unwiredRes.green, false);
  assert.equal(unwiredRes.assertions[0].status, 'NOT_RUN');

  const validHarness = loadEvalSuites({
    planner: {
      generatePlan: async () => ({
        goal: { objective: 'send invoice to customer' },
        steps: [
          { order: 1, action: 'list_contacts', module: 'crm' },
          { order: 2, action: 'send_invoice', module: 'commerce' },
        ],
      }),
    },
  });
  const validRes = await runSuiteAssertions(
    validHarness.planningCorrectness,
    validHarness.EvalNotRunError,
  );
  assert.equal(validRes.green, true, 'send_invoice step must pass');
  assert.equal(validRes.assertions[0].status, 'PASS');
});
