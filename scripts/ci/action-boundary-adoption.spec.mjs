import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');

const FLOW_TOOLS_PATH = path.join(ROOT, 'apps/server/src/modules/ai/flow-tool-registry.ts');
const ORCHESTRATOR_PATH = path.join(ROOT, 'apps/server/src/modules/ai/flow-orchestrator.service.ts');
const ENVELOPE_PATH = path.join(ROOT, 'apps/server/src/modules/key-autonomy/action-boundary/action-envelope.ts');
const BOUNDARY_PATH = path.join(ROOT, 'apps/server/src/modules/key-autonomy/action-boundary/key-action-boundary.service.ts');
const BASELINE_PATH = path.join(ROOT, 'scripts/ci/action-boundary-baseline.json');

function parseMutatingFlowTools() {
  const src = fs.readFileSync(FLOW_TOOLS_PATH, 'utf8');
  const re = /name:\s*'([^']+)'[\s\S]*?family:\s*'([^']+)'[\s\S]*?riskTier:\s*(\d+)/g;
  const all = [];
  const mutating = [];
  for (const m of src.matchAll(re)) {
    const [, name, family] = m;
    all.push(name);
    if (family === 'execute' || family === 'crud') {
      mutating.push(name);
    }
  }
  return { all, mutating: [...new Set(mutating)].sort() };
}

function parseBoundaryCapabilities() {
  const src = fs.readFileSync(ENVELOPE_PATH, 'utf8');
  const consts = new Map();
  for (const m of src.matchAll(/export const ([A-Z0-9_]+)\s*=\s*'([^']+)'/g)) {
    consts.set(m[1], m[2]);
  }
  const arrMatch = /export const BOUNDARY_CAPABILITIES[^=]*=\s*\[([^\]]*)\]/s.exec(src);
  assert.ok(arrMatch, 'BOUNDARY_CAPABILITIES array not found in action-envelope.ts');
  const caps = [];
  for (const token of arrMatch[1].split(',').map((s) => s.trim()).filter(Boolean)) {
    const lit = /^'([^']+)'$/.exec(token);
    if (lit) caps.push(lit[1]);
    else if (consts.has(token)) caps.push(consts.get(token));
    else assert.fail(`Unrecognized token in BOUNDARY_CAPABILITIES: ${token}`);
  }
  return [...new Set(caps)].sort();
}

test('EG-020 (Wave 31): zero new mutating (execute/crud) FLOW_TOOLS may bypass KeyActionBoundaryService', () => {
  const { all, mutating } = parseMutatingFlowTools();
  assert.ok(all.length >= 250, `FLOW_TOOLS parser blind: expected >= 250 tools, got ${all.length}`);
  assert.ok(mutating.length >= 100, `Expected >= 100 mutating tools, got ${mutating.length}`);

  const adopted = new Set(parseBoundaryCapabilities());
  assert.ok(adopted.has('helpdesk_create_ticket'), 'helpdesk_create_ticket must remain adopted on KeyActionBoundaryService');

  const baseline = JSON.parse(fs.readFileSync(BASELINE_PATH, 'utf8'));
  const allowlist = new Set(baseline.unmigratedMutatingFlowTools ?? []);

  const currentUnmigrated = mutating.filter((t) => !adopted.has(t));
  const newlyBypassing = currentUnmigrated.filter((t) => !allowlist.has(t));
  const staleBaseline = [...allowlist].filter((t) => !currentUnmigrated.includes(t));

  assert.deepEqual(
    newlyBypassing,
    [],
    `New mutating execute/crud FLOW_TOOLS bypass KeyActionBoundaryService (EG-020 / KF-EXEC-ACTION-001): ${newlyBypassing.join(', ')}. Route them through KeyActionBoundaryService.executeFromTool().`,
  );
  assert.deepEqual(
    staleBaseline,
    [],
    `Stale entries in scripts/ci/action-boundary-baseline.json must be removed (shrink-only ratchet): ${staleBaseline.join(', ')}`,
  );
});

test('EG-020 (Wave 31): every BOUNDARY_CAPABILITIES tool routes through getActionBoundary().executeFromTool() and preserves D-336 ethics gate', () => {
  const adopted = parseBoundaryCapabilities();
  const orch = fs.readFileSync(ORCHESTRATOR_PATH, 'utf8');
  for (const cap of adopted) {
    const caseIdx = orch.indexOf(`case '${cap}':`);
    assert.ok(caseIdx >= 0, `Adopted boundary capability '${cap}' has no case in FlowOrchestratorService`);
    const slice = orch.slice(caseIdx, caseIdx + 600);
    assert.match(
      slice,
      /this\.getActionBoundary\(\)\.executeFromTool\(/,
      `Adopted capability '${cap}' must delegate directly to this.getActionBoundary().executeFromTool(...)`,
    );
  }

  const boundary = fs.readFileSync(BOUNDARY_PATH, 'utf8');
  assert.match(
    boundary,
    /evaluateConstitutionalEthicsGate/,
    'KeyActionBoundaryService must retain evaluateConstitutionalEthicsGate (EG-021 / D-336)',
  );
});
