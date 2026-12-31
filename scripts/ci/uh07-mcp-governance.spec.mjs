import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');

function read(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

test('UH-07: @keyflow/shared mcp-governance module is zero-Node browser-isomorphic and enforces NC-MCP-01..04', () => {
  const src = read('packages/shared/src/deterministic/mcp-governance.ts');
  assert.doesNotMatch(src, /from\s+['"]node:/, 'mcp-governance.ts must have zero node:* imports');
  assert.doesNotMatch(src, /from\s+['"]crypto['"]/, 'mcp-governance.ts must not import Node crypto');
  assert.match(src, /MCP_PROTOCOL_VERSION = '2026-07-28'/);
  assert.match(src, /export function validateMcpEndpointUrl\(/);
  assert.match(src, /export function validateProtectedResourceMetadata\(/);
  assert.match(src, /export function validateAuthorizationServerMetadata\(/);
  assert.match(src, /export function buildMcpOAuthAuthorizeUrl\(/);
  assert.match(src, /export function validateMcpOAuthCallback\(/);
  assert.match(src, /export function computeMcpToolFingerprint\(/);
  assert.match(src, /export function evaluateMcpActionBoundary\(/);
  assert.match(src, /MCP_TOOL_RUG_PULL_DETECTED/);
  assert.match(src, /MCP_TOOL_PROMPT_INJECTION_BLOCKED/);
  assert.match(src, /MCP_WRITE_APPROVAL_REQUIRED/);

  const detIndex = read('packages/shared/src/deterministic/index.ts');
  assert.match(detIndex, /export \* from '\.\/mcp-governance';/);
});

test('UH-07: McpClientManagerService enforces rug-pull pinning, ActionBoundary gate, and output bounds', () => {
  const svc = read('apps/server/src/modules/mcp/mcp-client-manager.service.ts');
  assert.match(svc, /evaluateMcpActionBoundary\(/);
  assert.match(svc, /scanMcpToolForPromptInjection\(/);
  assert.match(svc, /MCP_MAX_OUTPUT_CHARS/);
  assert.match(svc, /approveToolPin\(/);
  assert.match(svc, /getDirectoryForBusiness\(/);
});

test('UH-07: McpController guards all routes with AuthGuard, BusinessGuard, and ModuleScopeGuard', () => {
  const ctrl = read('apps/server/src/modules/mcp/mcp.controller.ts');
  assert.match(ctrl, /@UseGuards\(AuthGuard,\s*BusinessGuard,\s*ModuleScopeGuard\)/);
  assert.match(ctrl, /@Get\(['"]directory['"]\)/);
  assert.match(ctrl, /@Post\(['"]validate-endpoint['"]\)/);
  assert.match(ctrl, /@Post\(['"]pins\/approve['"]\)/);
});

test('UH-07: McpDirectoryCard is wired in /app/key-connect with zero hardcoded pilot names (D-388)', () => {
  const page = read('apps/web/src/app/app/key-connect/page.tsx');
  assert.match(page, /McpDirectoryCard/);

  const filesToCheck = [
    'packages/shared/src/deterministic/mcp-governance.ts',
    'apps/server/src/modules/mcp/mcp-client-manager.service.ts',
    'apps/server/src/modules/mcp/mcp.controller.ts',
    'apps/web/src/app/app/key-connect/components/mcp-directory-card.tsx',
  ];
  for (const rel of filesToCheck) {
    assert.doesNotMatch(read(rel), /meddomain|caribbean\s+health\s+solutions/i, `D-388 violation in ${rel}`);
  }
});
