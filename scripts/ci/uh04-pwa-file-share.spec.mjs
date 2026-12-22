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

test('UH-04: @keyflow/shared mobile-share module is pure zero-Node browser-isomorphic and exported', () => {
  const sharedSrc = read('packages/shared/src/deterministic/mobile-share.ts');
  assert.doesNotMatch(sharedSrc, /from\s+['"]node:/, 'mobile-share.ts must stay browser-isomorphic (no node:* imports)');
  assert.doesNotMatch(sharedSrc, /from\s+['"]crypto['"]/, 'mobile-share.ts must not import Node crypto');
  assert.match(sharedSrc, /export function validateMobileShareFile\(/);
  assert.match(sharedSrc, /export function validateMobileShareBatch\(/);
  assert.match(sharedSrc, /export function buildMobileShareExternalId\(/);
  assert.match(sharedSrc, /export function buildIosShortcutRecipe\(/);
  assert.match(sharedSrc, /DISALLOWED_EXECUTABLE/);
  assert.match(sharedSrc, /DISALLOWED_ACTIVE_CONTENT/);
  assert.match(sharedSrc, /MIME_SPOOF_DETECTED/);

  const detIndex = read('packages/shared/src/deterministic/index.ts');
  assert.match(detIndex, /export \* from '\.\/mobile-share';/);
});

test('UH-04: PWA manifest declares POST multipart/form-data file share_target on /app/share-intake', () => {
  const manifestSrc = read('apps/web/src/app/manifest.ts');
  assert.match(manifestSrc, /action:\s*['"]\/app\/share-intake['"]/);
  assert.match(manifestSrc, /method:\s*['"]POST['"]/);
  assert.match(manifestSrc, /enctype:\s*['"]multipart\/form-data['"]/);
  assert.match(manifestSrc, /PWA_SHARE_TARGET_ACCEPT/);
});

test('UH-04: sw.js delegates POST /app/share-intake to non-credential sw-share-intake.js and preserves cross-origin guard', () => {
  const swSrc = read('apps/web/public/sw.js');
  assert.match(swSrc, /if \(url\.origin !== self\.location\.origin\) return;/);
  assert.match(swSrc, /importScripts\(['"]\/sw-share-intake\.js['"]\)/);
  assert.match(swSrc, /url\.pathname === ['"]\/app\/share-intake['"]/);
  assert.match(swSrc, /kfHandleShareTargetPost/);

  const helperSrc = read('apps/web/public/sw-share-intake.js');
  const helperCode = helperSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  assert.match(helperCode, /const SHARE_INTAKE_DB = 'kf-share-intake'/);
  assert.match(helperCode, /Response\.redirect\(`/);
  assert.doesNotMatch(helperCode, /request\.headers/i, 'sw-share-intake.js must never touch or persist request headers');
  assert.doesNotMatch(helperCode, /authorization/i, 'sw-share-intake.js must never reference Authorization');
});

test('UH-04: DataInboxController guards POST mobile-share with AuthGuard+BusinessGuard+ModuleScopeGuard and bounded FilesInterceptor', () => {
  const ctrlSrc = read('apps/server/src/modules/ingestion/data-inbox.controller.ts');
  assert.match(ctrlSrc, /@UseGuards\(AuthGuard,\s*BusinessGuard,\s*ModuleScopeGuard\)/);
  assert.match(ctrlSrc, /@Post\(['"]mobile-share['"]\)/);
  assert.match(ctrlSrc, /@Get\(['"]ios-shortcut-recipe['"]\)/);
  assert.match(ctrlSrc, /FilesInterceptor\(['"]files['"],\s*MOBILE_SHARE_MAX_FILES/);
  assert.match(ctrlSrc, /memoryStorage\(\)/);
  assert.match(ctrlSrc, /@Headers\(['"]idempotency-key['"]\)/);

  const svcSrc = read('apps/server/src/modules/ingestion/data-inbox.service.ts');
  assert.match(svcSrc, /validateMobileShareBatch\(/);
  assert.match(svcSrc, /buildMobileShareExternalId\(/);
  assert.match(svcSrc, /parseBankTransferSlip\(/);
  assert.match(svcSrc, /parseVCard\(/);
});

test('UH-04: MobileShareCard is wired in /app/key-connect with zero hardcoded pilot names (D-388)', () => {
  const pageSrc = read('apps/web/src/app/app/key-connect/page.tsx');
  assert.match(pageSrc, /MobileShareCard/);

  const filesToCheck = [
    'packages/shared/src/deterministic/mobile-share.ts',
    'apps/server/src/modules/ingestion/data-inbox.service.ts',
    'apps/web/src/app/app/share-intake/page.tsx',
    'apps/web/src/app/app/key-connect/components/mobile-share-card.tsx',
  ];
  for (const rel of filesToCheck) {
    const content = read(rel);
    assert.doesNotMatch(content, /meddomain|caribbean\s+health\s+solutions/i, `D-388 violation in ${rel}`);
  }
});
