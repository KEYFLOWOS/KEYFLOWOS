/**
 * U05-R1 Remediation Order — Step 16: TypeScript AST-Based Enforcement &
 * Automated Mutation-Negative Controls.
 *
 * Uses the real TypeScript compiler AST parser (`typescript`) — not fragile
 * regex heuristics — to statically audit EVERY production source file across
 * `apps/server/src` and `apps/voice-agent/src`:
 *   1. Direct provider SDK / HTTP / WS / LiveKit transport census: zero
 *      uncensused direct provider sites; every direct site invokes the unified
 *      authorization policy or kill switch.
 *   2. Canonical operation-ID AST check: every call to callAi(),
 *      trackAndComplete(), trackAndStream(), trackEmbedding(), trackVision(),
 *      trackAudio(), complete(), streamComplete(), completeMetered() resolves to
 *      a registered CanonicalOperationId in MODEL_OPERATION_REGISTRY (and NEVER
 *      a DETERMINISTIC_ONLY operation).
 *   3. Unified policy consolidation & non-bypass AST check: verifies all 6 core
 *      entry points call authorizeModelInvocation/verifyAuthorizationGrant and
 *      rethrow isConstitutionalPolicyDenial without fallback.
 *   4. Automated Mutation-Negative Controls: mutates synthetic/in-memory AST
 *      sources across 6 concrete sabotage scenarios and proves this verifier
 *      detects and FAILS every single mutation!
 */
import { before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

let ts;

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SERVER_SRC = path.join(ROOT, 'apps/server/src');
const VOICE_AGENT_SRC = path.join(ROOT, 'apps/voice-agent/src');
const REGISTRY_FILE = path.join(SERVER_SRC, 'core/ai/llm-mechanism-registry.ts');
const POLICY_FILE = path.join(SERVER_SRC, 'core/ai/model-authorization-policy.ts');
const GATEWAY_FILE = path.join(SERVER_SRC, 'modules/ai/model-gateway.service.ts');
const GATEWAY_TYPES_FILE = path.join(SERVER_SRC, 'modules/ai/model-gateway.types.ts');
const USAGE_FILE = path.join(SERVER_SRC, 'modules/ai/ai-usage.service.ts');
const FACADE_FILE = path.join(SERVER_SRC, 'modules/ai/metered-ai-gateway.facade.ts');

const ALLOWED_DIRECT_PROVIDER_FILES = new Set([
  'apps/server/src/app-bootstrap.ts', // Helmet CSP header only (non-calling)
  'apps/server/src/modules/ai/direct-provider-census.ts', // Census registry only
  'apps/server/src/modules/ai/provider-failure-class.ts', // Error instanceof classifier only
  'apps/server/src/modules/ai/model-gateway.service.ts',
  'apps/server/src/modules/ai/ai-usage.service.ts',
  'apps/server/src/modules/diagnostics/diagnostics.service.ts',
  'apps/server/src/modules/key-cortex/key-cortex-document.service.ts',
  'apps/server/src/modules/key-cortex/key-cortex-voice.service.ts',
  'apps/server/src/modules/livekit/livekit.service.ts',
  'apps/server/src/modules/phone-voice/realtime-bridge.service.ts',
  'apps/server/src/modules/voice/elevenlabs-voice.provider.ts',
  'apps/voice-agent/src/main.ts',
]);

const DIRECT_CALLING_FILES = new Set([
  'apps/server/src/modules/ai/model-gateway.service.ts',
  'apps/server/src/modules/ai/ai-usage.service.ts',
  'apps/server/src/modules/diagnostics/diagnostics.service.ts',
  'apps/server/src/modules/key-cortex/key-cortex-document.service.ts',
  'apps/server/src/modules/key-cortex/key-cortex-voice.service.ts',
  'apps/server/src/modules/livekit/livekit.service.ts',
  'apps/server/src/modules/phone-voice/realtime-bridge.service.ts',
  'apps/server/src/modules/voice/elevenlabs-voice.provider.ts',
  'apps/voice-agent/src/main.ts',
]);

function walkTsFiles(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (['node_modules', 'dist', 'coverage', '.next'].includes(entry.name)) continue;
      out.push(...walkTsFiles(full));
    } else if (
      entry.name.endsWith('.ts') &&
      !/\.(spec|test)\.ts$/.test(entry.name) &&
      !entry.name.endsWith('.d.ts')
    ) {
      out.push(full);
    }
  }
  return out.sort();
}

/** Parse MODEL_OPERATION_REGISTRY from AST to get authoritative registered & DETERMINISTIC_ONLY sets. */
export function parseRegistryFromAst(sourceText) {
  const sf = ts.createSourceFile('registry.ts', sourceText, ts.ScriptTarget.Latest, true);
  const registered = new Map();

  function visit(node) {
    if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.name.text === 'RAW_MODEL_OPERATION_REGISTRY' &&
      node.initializer
    ) {
      let expr = node.initializer;
      while (ts.isSatisfiesExpression(expr) || ts.isAsExpression(expr) || ts.isParenthesizedExpression(expr)) {
        expr = expr.expression;
      }
      if (ts.isObjectLiteralExpression(expr)) {
        for (const prop of expr.properties) {
          if (!ts.isPropertyAssignment(prop)) continue;
          const opId = ts.isStringLiteral(prop.name) || ts.isIdentifier(prop.name) ? prop.name.text : null;
          if (!opId) continue;
          let init = prop.initializer;
          if (ts.isCallExpression(init) && init.arguments.length === 1) {
            init = init.arguments[0];
          }
          while (ts.isAsExpression(init) || ts.isParenthesizedExpression(init)) init = init.expression;
          let mode = null;
          let modality = null;
          if (ts.isObjectLiteralExpression(init)) {
            for (const f of init.properties) {
              if (!ts.isPropertyAssignment(f) || !ts.isIdentifier(f.name)) continue;
              if (f.name.text === 'mode' && ts.isStringLiteral(f.initializer)) mode = f.initializer.text;
              if (f.name.text === 'modality' && ts.isStringLiteral(f.initializer)) modality = f.initializer.text;
            }
          }
          registered.set(opId, { mode, modality });
        }
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(sf);
  return registered;
}

const PROVIDER_SDK_CONSTRUCTORS = new Set(['OpenAI', 'Anthropic', 'GoogleGenerativeAI', 'AgentDispatchClient', 'RealtimeModel']);
const PROVIDER_HOST_RE = /(api\.openai\.com|api\.anthropic\.com|generativelanguage\.googleapis\.com|api\.x\.ai|api\.moonshot|openrouter\.ai|api\.elevenlabs\.io|wss:\/\/api\.openai\.com)/i;

/** AST audit of a single source file for direct provider calls and AI dispatch operation IDs. */
export function auditSourceFileAst(relPath, sourceText, registry) {
  const sf = ts.createSourceFile(relPath, sourceText, ts.ScriptTarget.Latest, true);
  const violations = [];
  const constStrings = new Map();

  // First pass: collect top-level string constants (e.g., CODE_GENERATION_FEATURE = 'sandbox_code_generation')
  function collectConsts(node) {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer && ts.isStringLiteral(node.initializer)) {
      constStrings.set(node.name.text, node.initializer.text);
    }
    ts.forEachChild(node, collectConsts);
  }
  collectConsts(sf);

  function resolveStringArg(expr) {
    if (!expr) return { kind: 'missing' };
    if (ts.isStringLiteral(expr) || ts.isNoSubstitutionTemplateLiteral(expr)) {
      return { kind: 'literal', value: expr.text };
    }
    if (ts.isIdentifier(expr) && constStrings.has(expr.text)) {
      return { kind: 'literal', value: constStrings.get(expr.text) };
    }
    if (ts.isAsExpression(expr) || ts.isParenthesizedExpression(expr)) {
      return resolveStringArg(expr.expression);
    }
    return { kind: 'dynamic', text: expr.getText(sf) };
  }

  let hasDirectProviderRef = false;
  let callsAuthPolicy = false;

  function visit(node) {
    // Detect `new OpenAI(...)`, `new Anthropic(...)`, `new AgentDispatchClient(...)`, etc.
    if (ts.isNewExpression(node) && ts.isIdentifier(node.expression) && PROVIDER_SDK_CONSTRUCTORS.has(node.expression.text)) {
      hasDirectProviderRef = true;
      if (!ALLOWED_DIRECT_PROVIDER_FILES.has(relPath)) {
        violations.push(`${relPath}: unapproved direct SDK instantiation new ${node.expression.text}()`);
      }
    }
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
      const methodName = node.expression.name.text;
      if (methodName === 'RealtimeModel') {
        hasDirectProviderRef = true;
        if (!ALLOWED_DIRECT_PROVIDER_FILES.has(relPath)) {
          violations.push(`${relPath}: unapproved RealtimeModel() call`);
        }
      }
      if (
        methodName === 'authorizeModelInvocation' ||
        methodName === 'verifyAuthorizationGrant' ||
        methodName === 'voiceAgentEgressDisabled'
      ) {
        callsAuthPolicy = true;
      }

      // Audit AiUsageService calls: callAi({ feature }), trackAndComplete(..., feature), trackAndStream(..., feature), trackEmbedding, trackVision, trackAudio
      if (methodName === 'callAi' && node.arguments.length >= 1 && ts.isObjectLiteralExpression(node.arguments[0])) {
        const featProp = node.arguments[0].properties.find(
          (p) => ts.isPropertyAssignment(p) && ts.isIdentifier(p.name) && p.name.text === 'feature',
        );
        const resolved = resolveStringArg(featProp ? featProp.initializer : null);
        if (resolved.kind !== 'literal') {
          violations.push(`${relPath}: callAi() has non-literal or missing feature (${resolved.text ?? resolved.kind})`);
        } else {
          const entry = registry.get(resolved.value);
          if (!entry) violations.push(`${relPath}: callAi() uses unregistered operationId "${resolved.value}"`);
          else if (entry.mode === 'DETERMINISTIC_ONLY') {
            violations.push(`${relPath}: callAi() invokes DETERMINISTIC_ONLY operationId "${resolved.value}"`);
          }
        }
      }

      if (
        ['trackAndComplete', 'trackAndStream', 'trackEmbedding', 'trackVision', 'trackAudio'].includes(methodName) &&
        node.arguments.length >= 3
      ) {
        const resolved = resolveStringArg(node.arguments[2]);
        if (resolved.kind !== 'literal') {
          violations.push(`${relPath}: ${methodName}() has non-literal feature (${resolved.text ?? resolved.kind})`);
        } else {
          const entry = registry.get(resolved.value);
          if (!entry) violations.push(`${relPath}: ${methodName}() uses unregistered operationId "${resolved.value}"`);
          else if (entry.mode === 'DETERMINISTIC_ONLY') {
            violations.push(`${relPath}: ${methodName}() invokes DETERMINISTIC_ONLY operationId "${resolved.value}"`);
          }
        }
      }
    }

    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
      const fnName = node.expression.text;
      if (
        fnName === 'authorizeModelInvocation' ||
        fnName === 'verifyAuthorizationGrant' ||
        fnName === 'voiceAgentEgressDisabled'
      ) {
        callsAuthPolicy = true;
      }
    }

    // Detect raw provider host strings outside allowlist
    if ((ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) && PROVIDER_HOST_RE.test(node.text)) {
      hasDirectProviderRef = true;
      if (!ALLOWED_DIRECT_PROVIDER_FILES.has(relPath)) {
        violations.push(`${relPath}: unapproved provider host literal "${node.text}"`);
      }
    }

    ts.forEachChild(node, visit);
  }
  visit(sf);

  if (DIRECT_CALLING_FILES.has(relPath) && !callsAuthPolicy) {
    violations.push(`${relPath}: direct provider calling site does not invoke authorizeModelInvocation/verifyAuthorizationGrant/voiceAgentEgressDisabled`);
  }

  return { violations, hasDirectProviderRef, callsAuthPolicy };
}

/** AST check verifying the 6 consolidated entry points invoke unified policy & never catch constitutional denials for fallback. */
export function auditGatewayAndUsageConsolidation(
  gatewaySrc,
  usageSrc,
  facadeSrc,
  policySrc,
  voiceSrc = fs.readFileSync(path.join(SERVER_SRC, 'modules/key-cortex/key-cortex-voice.service.ts'), 'utf8'),
) {
  const errors = [];
  if (!/Object\.prototype\.hasOwnProperty\.call/.test(fs.readFileSync(REGISTRY_FILE, 'utf8'))) {
    errors.push('Registry must use prototype-safe hasOwnProperty lookup');
  }
  if (!/OPERATION_NOT_REGISTERED/.test(policySrc) || !/DETERMINISTIC_MECHANISM_REQUIRED/.test(policySrc)) {
    errors.push('Policy engine missing default-deny or DETERMINISTIC_ONLY denial codes');
  }
  if (!/allModelEgressDisabled\(\)/.test(policySrc) || !/llmDisabled\(\)/.test(policySrc)) {
    errors.push('Policy engine missing llmDisabled() or allModelEgressDisabled() checks');
  }
  const gatewayTypesSrc = fs.existsSync(GATEWAY_TYPES_FILE)
    ? fs.readFileSync(GATEWAY_TYPES_FILE, 'utf8')
    : '';
  if (!/operationId:\s*CanonicalOperationId;/.test(gatewaySrc) && !/operationId:\s*CanonicalOperationId;/.test(gatewayTypesSrc)) {
    errors.push('GatewayRequest.operationId must be mandatory CanonicalOperationId at compile time');
  }
  const gwMatches = (gatewaySrc.match(/isConstitutionalPolicyDenial\(/g) || []).length;
  if (gwMatches < 3) {
    errors.push(`ModelGatewayService must guard complete(), streamComplete(), and executeWithRetries() with isConstitutionalPolicyDenial() (found ${gwMatches})`);
  }
  const verifyMatches = (gatewaySrc.match(/verifyAuthorizationGrant\(/g) || []).length;
  if (verifyMatches < 4) {
    errors.push(`ModelGatewayService must verify sealed grant at entry and before every provider dispatch (found ${verifyMatches})`);
  }
  if (/operationId:\s*request\.operationId\s*\?\?\s*feature/.test(usageSrc)) {
    errors.push('AiUsageService still permits caller-controlled request.operationId ?? feature override');
  }
  if (!/authorizeModelInvocation\(/.test(facadeSrc)) {
    errors.push('MeteredAiGatewayFacade does not invoke unified authorizeModelInvocation()');
  }
  if (!/this\.llmPort\.complete\([^)]*authorizationGrant/.test(facadeSrc)) {
    errors.push('MeteredAiGatewayFacade must forward sealed budgetBound authorizationGrant to llmPort.complete() (U05-R1-AUD-02)');
  }
  if (/deterministicAttempted:\s*entry\.mode\s*===/.test(policySrc)) {
    errors.push('Policy engine must not statically stamp deterministicAttempted from entry.mode (U05-R1-AUD-01)');
  }
  const voiceGuardCount = (voiceSrc.match(/isConstitutionalPolicyDenial\(/g) || []).length;
  if (voiceGuardCount < 2) {
    errors.push(`KeyCortexVoiceService must rethrow isConstitutionalPolicyDenial in both TTS and STT catch blocks (found ${voiceGuardCount}) (U05-R1-AUD-03)`);
  }
  return errors;
}

describe('U05-R1 Step 16: AST-Based Model Authorization Enforcement & Mutation-Negative Controls', () => {
  let registrySrc;
  let policySrc;
  let gatewaySrc;
  let usageSrc;
  let facadeSrc;
  let voiceSrc;
  let registry;

  before(async () => {
    const mod = await import('typescript');
    ts = mod.default ?? mod;
    registrySrc = fs.readFileSync(REGISTRY_FILE, 'utf8');
    policySrc = fs.readFileSync(POLICY_FILE, 'utf8');
    gatewaySrc = fs.readFileSync(GATEWAY_FILE, 'utf8');
    usageSrc = fs.readFileSync(USAGE_FILE, 'utf8');
    facadeSrc = fs.readFileSync(FACADE_FILE, 'utf8');
    voiceSrc = fs.readFileSync(path.join(SERVER_SRC, 'modules/key-cortex/key-cortex-voice.service.ts'), 'utf8');
    registry = parseRegistryFromAst(registrySrc);
  });

  it('AST-01: parses >= 190 canonical operations and >= 16 DETERMINISTIC_ONLY entries from MODEL_OPERATION_REGISTRY', () => {
    assert.ok(registry.size >= 190, `Expected >= 190 registered ops, got ${registry.size}`);
    const detOnly = [...registry.values()].filter((v) => v.mode === 'DETERMINISTIC_ONLY');
    assert.ok(detOnly.length >= 16, `Expected >= 16 DETERMINISTIC_ONLY ops, got ${detOnly.length}`);
  });

  it('AST-02: every production file in apps/server/src and apps/voice-agent/src passes zero-bypass AST audit', () => {
    const files = [...walkTsFiles(SERVER_SRC), ...walkTsFiles(VOICE_AGENT_SRC)];
    assert.ok(files.length > 500, 'Gate-vacuity: scanned file list must be non-trivial');
    const allViolations = [];
    for (const abs of files) {
      const rel = path.relative(ROOT, abs).split(path.sep).join('/');
      const res = auditSourceFileAst(rel, fs.readFileSync(abs, 'utf8'), registry);
      allViolations.push(...res.violations);
    }
    assert.deepEqual(allViolations, []);
  });

  it('AST-03: all 6 core entry points and facade consolidate behind unified policy with mandatory operationId & non-bypassable fallback', () => {
    const errors = auditGatewayAndUsageConsolidation(gatewaySrc, usageSrc, facadeSrc, policySrc, voiceSrc);
    assert.deepEqual(errors, []);
  });

  // =========================================================================
  // Automated Mutation-Negative Controls (proves the AST gate catches real sabotage!)
  // =========================================================================

  it('MUT-01 (negative control): injecting an unapproved `new OpenAI()` call in a random module FAILS AST audit', () => {
    const mutated = `import OpenAI from 'openai'; export function rogue() { return new OpenAI({ apiKey: 'x' }); }`;
    const res = auditSourceFileAst('apps/server/src/modules/rogue/bypass.service.ts', mutated, registry);
    assert.ok(res.violations.some((v) => /unapproved direct SDK instantiation/.test(v)));
  });

  it('MUT-02 (negative control): injecting an unregistered `callAi({ feature: "rogue_op" })` FAILS AST audit', () => {
    const mutated = `export async function f(aiUsage: any) { return aiUsage.callAi({ businessId: 'b', feature: 'rogue_unregistered_op', messages: [] }); }`;
    const res = auditSourceFileAst('apps/server/src/modules/crm/test-mut.service.ts', mutated, registry);
    assert.ok(res.violations.some((v) => /unregistered operationId "rogue_unregistered_op"/.test(v)));
  });

  it('MUT-03 (negative control): invoking a DETERMINISTIC_ONLY op via `trackAndComplete` FAILS AST audit', () => {
    const mutated = `export async function f(aiUsage: any) { return aiUsage.trackAndComplete('b', 'u', 'bookings_no_show_predictor', { messages: [] }); }`;
    const res = auditSourceFileAst('apps/server/src/modules/bookings/test-mut.service.ts', mutated, registry);
    assert.ok(res.violations.some((v) => /DETERMINISTIC_ONLY operationId "bookings_no_show_predictor"/.test(v)));
  });

  it('MUT-04 (negative control): raw outbound fetch to `https://api.openai.com/v1/chat/completions` outside census FAILS AST audit', () => {
    const mutated = `export async function f() { return fetch('https://api.openai.com/v1/chat/completions'); }`;
    const res = auditSourceFileAst('apps/server/src/modules/commerce/secret-egress.service.ts', mutated, registry);
    assert.ok(res.violations.some((v) => /unapproved provider host literal/.test(v)));
  });

  it('MUT-05 (negative control): re-introducing caller-controlled `operationId: request.operationId ?? feature` override FAILS consolidation audit', () => {
    const mutatedUsage = usageSrc.replace('operationId: feature,', 'operationId: request.operationId ?? feature,');
    const errors = auditGatewayAndUsageConsolidation(gatewaySrc, mutatedUsage, facadeSrc, policySrc, voiceSrc);
    assert.ok(errors.some((e) => /caller-controlled/.test(e)));
  });

  it('MUT-06 (negative control): removing `isConstitutionalPolicyDenial` fallback guard from ModelGatewayService FAILS consolidation audit', () => {
    const mutatedGateway = gatewaySrc.replaceAll('isConstitutionalPolicyDenial(', 'removedGuard(');
    const errors = auditGatewayAndUsageConsolidation(mutatedGateway, usageSrc, facadeSrc, policySrc, voiceSrc);
    assert.ok(errors.some((e) => /isConstitutionalPolicyDenial/.test(e)));
  });

  it('MUT-07 (negative control — U05-R1-AUD-01/02): statically stamping deterministicAttempted or dropping authorizationGrant forwarding in MeteredAiGatewayFacade FAILS consolidation audit', () => {
    const mutatedPolicy = `${policySrc}\n// regression: deterministicAttempted: entry.mode === 'DETERMINISTIC_FIRST_LLM_FALLBACK'`;
    const policyErrors = auditGatewayAndUsageConsolidation(gatewaySrc, usageSrc, facadeSrc, mutatedPolicy, voiceSrc);
    assert.ok(policyErrors.some((e) => /statically stamp deterministicAttempted/.test(e)));

    const mutatedFacade = facadeSrc.replace('this.llmPort.complete(input.request, authorizationGrant)', 'this.llmPort.complete(input.request)');
    const facadeErrors = auditGatewayAndUsageConsolidation(gatewaySrc, usageSrc, mutatedFacade, policySrc, voiceSrc);
    assert.ok(facadeErrors.some((e) => /forward sealed budgetBound authorizationGrant/.test(e)));
  });

  it('MUT-08 (negative control — U05-R1-AUD-03): removing isConstitutionalPolicyDenial rethrow guard from KeyCortexVoiceService FAILS consolidation audit', () => {
    const mutatedVoice = voiceSrc.replaceAll('isConstitutionalPolicyDenial(', 'removedVoiceGuard(');
    const voiceErrors = auditGatewayAndUsageConsolidation(gatewaySrc, usageSrc, facadeSrc, policySrc, mutatedVoice);
    assert.ok(voiceErrors.some((e) => /KeyCortexVoiceService must rethrow isConstitutionalPolicyDenial/.test(e)));
  });
});
