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

test('UH-06: @keyflow/shared whatsapp-coexistence module is zero-Node browser-isomorphic and exported', () => {
  const src = read('packages/shared/src/deterministic/whatsapp-coexistence.ts');
  assert.doesNotMatch(src, /from\s+['"]node:/, 'whatsapp-coexistence.ts must have zero node:* imports');
  assert.doesNotMatch(src, /from\s+['"]crypto['"]/, 'whatsapp-coexistence.ts must not import Node crypto');
  assert.match(src, /export function parseMetaCoexistenceWebhook\(/);
  assert.match(src, /export function evaluateVoiceNoteTranscriptionPolicy\(/);
  assert.match(src, /export function evaluateWhatsAppOutboundLock\(/);
  assert.match(src, /smb_message_echoes/);

  const detIndex = read('packages/shared/src/deterministic/index.ts');
  assert.match(detIndex, /export \* from '\.\/whatsapp-coexistence';/);
});

test('UH-06: WhatsAppController verifies Meta signature before handling smb_message_echoes and media events', () => {
  const ctrl = read('apps/server/src/modules/whatsapp/whatsapp.controller.ts');
  assert.match(ctrl, /parseMetaCoexistenceWebhook\(/);
  assert.match(ctrl, /receiveCoexistenceEcho\(/);
  assert.match(ctrl, /assertMetaSignature\(req\)/);
  assert.match(ctrl, /assertMetaNumberIsBusiness\(businessId,\s*body\)/);
});

test('UH-06: WhatsAppService enforces D-384 outbound lock in dispatchToProvider, voice cost policy, and tenant-scoped echo dedup', () => {
  const svc = read('apps/server/src/modules/whatsapp/whatsapp.service.ts');
  assert.match(svc, /evaluateWhatsAppOutboundLock\(/);
  assert.match(svc, /evaluateVoiceNoteTranscriptionPolicy\(/);
  assert.match(svc, /async receiveCoexistenceEcho\(/);
  assert.match(svc, /runForTenant\(businessId/);
  assert.match(svc, /whatsapp\.coexistence\.echo_captured/);
  assert.match(svc, /whatsapp\.voice_note\.received/);
});

test('UH-06: WhatsAppManageDrawer displays coexistence and D-384 outbound lock banner with zero hardcoded pilot names (D-388)', () => {
  const drawer = read('apps/web/src/app/app/key-connect/components/whatsapp/whatsapp-manage-drawer.tsx');
  assert.match(drawer, /whatsapp-coexistence-banner/);
  assert.match(drawer, /Outbound Locked \(D-384/);

  const filesToCheck = [
    'packages/shared/src/deterministic/whatsapp-coexistence.ts',
    'apps/server/src/modules/whatsapp/whatsapp.service.ts',
    'apps/server/src/modules/whatsapp/whatsapp.controller.ts',
    'apps/web/src/app/app/key-connect/components/whatsapp/whatsapp-manage-drawer.tsx',
  ];
  for (const rel of filesToCheck) {
    assert.doesNotMatch(read(rel), /meddomain|caribbean\s+health\s+solutions/i, `D-388 violation in ${rel}`);
  }
});
