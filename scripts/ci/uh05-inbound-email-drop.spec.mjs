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

test('UH-05: @keyflow/shared email-drop module is zero-Node browser-isomorphic and exported', () => {
  const src = read('packages/shared/src/deterministic/email-drop.ts');
  assert.doesNotMatch(src, /from\s+['"]node:/, 'email-drop.ts must have zero node:* imports');
  assert.doesNotMatch(src, /from\s+['"]crypto['"]/, 'email-drop.ts must not import Node crypto');
  assert.match(src, /export function hmacSha256Hex\(/);
  assert.match(src, /export function constantTimeEqualString\(/);
  assert.match(src, /export function verifyTenantEmailDropAddress\(/);
  assert.match(src, /export function classifyEmailAuthentication\(/);
  assert.match(src, /export function parseBankAlertEmail\(/);
  assert.match(src, /export function validateEmailDropAttachments\(/);

  const detIndex = read('packages/shared/src/deterministic/index.ts');
  assert.match(detIndex, /export \* from '\.\/email-drop';/);
});

test('UH-05: InboundCommunicationsService enforces HMAC drop routing, DKIM/SPF provenance, attachment validation, and runForTenant isolation', () => {
  const svc = read('apps/server/src/modules/communications/inbound-communications.service.ts');
  assert.match(svc, /verifyTenantEmailDropAddress\(/);
  assert.match(svc, /classifyEmailAuthentication\(/);
  assert.match(svc, /validateEmailDropAttachments\(/);
  assert.match(svc, /parseBankAlertEmail\(/);
  assert.match(svc, /runForTenant\(/);
  assert.match(svc, /securitySignals\.record\(['"]webhook_signature_failed['"],\s*['"]email_drop_hmac['"]\)/);
});

test('UH-05: IngestionOrchestrator quarantines spoofWarning=true emails from auto-execute', () => {
  const orch = read('apps/server/src/modules/ingestion/ingestion-orchestrator.service.ts');
  assert.match(orch, /rawSpoofWarning/);
  assert.match(orch, /!rawSpoofWarning/);
});

test('UH-05: DataInboxController guards email-drop-addresses with AuthGuard+BusinessGuard+ModuleScopeGuard', () => {
  const ctrl = read('apps/server/src/modules/ingestion/data-inbox.controller.ts');
  assert.match(ctrl, /@UseGuards\(AuthGuard,\s*BusinessGuard,\s*ModuleScopeGuard\)/);
  assert.match(ctrl, /@Get\(['"]email-drop-addresses['"]\)/);
});

test('UH-05: TenantEmailDropCard is wired in /app/key-connect with zero hardcoded pilot names (D-388)', () => {
  const page = read('apps/web/src/app/app/key-connect/page.tsx');
  assert.match(page, /TenantEmailDropCard/);

  const filesToCheck = [
    'packages/shared/src/deterministic/email-drop.ts',
    'apps/server/src/modules/communications/inbound-communications.service.ts',
    'apps/server/src/modules/ingestion/data-inbox.service.ts',
    'apps/web/src/app/app/key-connect/components/tenant-email-drop-card.tsx',
  ];
  for (const rel of filesToCheck) {
    assert.doesNotMatch(read(rel), /meddomain|caribbean\s+health\s+solutions/i, `D-388 violation in ${rel}`);
  }
});
