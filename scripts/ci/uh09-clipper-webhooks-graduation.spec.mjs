import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = resolve(import.meta.dirname, '..', '..');

const manifestJson = JSON.parse(
  readFileSync(resolve(ROOT, 'apps/browser-clipper/manifest.json'), 'utf8'),
);
const clipperExtractSrc = readFileSync(
  resolve(ROOT, 'apps/browser-clipper/clipper-extract.js'),
  'utf8',
);
const clipperPopupSrc = readFileSync(
  resolve(ROOT, 'apps/browser-clipper/popup.js'),
  'utf8',
);
const sharedWebhooksSrc = readFileSync(
  resolve(ROOT, 'packages/shared/src/deterministic/standard-webhooks.ts'),
  'utf8',
);
const sharedGraduationSrc = readFileSync(
  resolve(ROOT, 'packages/shared/src/deterministic/app-graduation.ts'),
  'utf8',
);
const sharedIndexSrc = readFileSync(
  resolve(ROOT, 'packages/shared/src/deterministic/index.ts'),
  'utf8',
);
const serverServiceSrc = readFileSync(
  resolve(
    ROOT,
    'apps/server/src/modules/key-connector/graduation/standard-webhooks-graduation.service.ts',
  ),
  'utf8',
);
const controllerSrc = readFileSync(
  resolve(
    ROOT,
    'apps/server/src/modules/key-connector/graduation/app-graduation.controller.ts',
  ),
  'utf8',
);
const keyConnectPageSrc = readFileSync(
  resolve(ROOT, 'apps/web/src/app/app/key-connect/page.tsx'),
  'utf8',
);

function stripComments(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
}

test('UH-09 MV3 Browser Clipper enforces strict minimal permissions (activeTab + scripting only, zero <all_urls> or background scrapers)', () => {
  assert.equal(manifestJson.manifest_version, 3);
  assert.deepEqual(manifestJson.permissions, ['activeTab', 'scripting']);
  assert.equal(manifestJson.host_permissions, undefined, 'Must not declare host_permissions wildcards');
  assert.equal(manifestJson.content_scripts, undefined, 'Must not auto-inject content_scripts');
  assert.equal(manifestJson.background, undefined, 'Must not run background scrapers');
  assert.ok(
    String(manifestJson.content_security_policy?.extension_pages ?? '').includes("script-src 'self'"),
    'Must pin extension_pages CSP to self',
  );

  for (const [name, src] of [
    ['clipper-extract.js', clipperExtractSrc],
    ['popup.js', clipperPopupSrc],
  ]) {
    const code = stripComments(src);
    assert.doesNotMatch(code, /localStorage|sessionStorage|chrome\.storage|document\.cookie/, `${name} must not persist credentials or read cookies`);
    assert.doesNotMatch(code, /<all_urls>/, `${name} must not reference <all_urls>`);
  }
});

test('UH-09 MV3 Browser Clipper runtime extractor enforces HTTPS/SSRF blocks and bounds extracted payloads', async () => {
  const mod = await import(
    pathToFileURL(resolve(ROOT, 'apps/browser-clipper/clipper-extract.js')).href
  );

  assert.equal(mod.validateClipperEndpointUrl('https://api.keyflowos.com').ok, true);
  assert.equal(mod.validateClipperEndpointUrl('http://api.keyflowos.com').ok, false);
  assert.equal(mod.validateClipperEndpointUrl('https://169.254.169.254/meta').ok, false);
  assert.equal(mod.validateClipperEndpointUrl('https://127.0.0.1:3001').ok, false);

  const clip = mod.extractActiveTabClip(
    {
      title: 'Invoice #1042 — Client Quote',
      URL: 'https://vendor.example.tt/quote/1042',
      querySelector: () => null,
      body: { innerText: 'Contact billing@vendor.example.tt or +1-868-555-0199 for TT$ 1,250.00' },
    },
    {
      location: { href: 'https://vendor.example.tt/quote/1042' },
      getSelection: () => ({ toString: () => '' }),
    },
  );
  assert.equal(clip.source, 'browser_clipper_mv3');
  assert.deepEqual(clip.signals.emails, ['billing@vendor.example.tt']);
  assert.ok(clip.signals.amounts.includes('TT$ 1,250.00'));
});

test('UH-09 shared Standard Webhooks and App Graduation modules stay browser-safe, zero-eval, and cover all 15 categories', () => {
  for (const [name, src] of [
    ['standard-webhooks.ts', sharedWebhooksSrc],
    ['app-graduation.ts', sharedGraduationSrc],
  ]) {
    const code = stripComments(src);
    assert.doesNotMatch(code, /from\s+['"]node:/, `${name} must stay browser-safe (no node:* imports)`);
    assert.doesNotMatch(code, /\bnew\s+Function\b|\beval\s*\(/, `${name} must never invoke eval or new Function`);
  }
  assert.ok(sharedWebhooksSrc.includes("'__proto__'"), 'Must explicitly block __proto__ traversal');
  assert.ok(sharedIndexSrc.includes('./standard-webhooks'), 'index.ts must export ./standard-webhooks');
  assert.ok(sharedIndexSrc.includes('./app-graduation'), 'index.ts must export ./app-graduation');

  const categoryMatches = sharedGraduationSrc.match(/monthlyLowCents:\s*\d+/g) ?? [];
  assert.equal(categoryMatches.length, 15, 'Must define all 15 Zone 1 replaceable SaaS categories');
});

test('UH-09 server service, guarded controller routes, and web AppGraduationCard are wired end-to-end', () => {
  assert.ok(serverServiceSrc.includes('timingSafeEqual'), 'Standard Webhooks verification must use timingSafeEqual');
  assert.ok(serverServiceSrc.includes('169\\.254\\.'), 'Outbound webhook dispatch must block SSRF metadata IPs');
  assert.ok(serverServiceSrc.includes('GRADUATION_GATES_UNMET'), 'Decommission must fail closed on unmet gates');

  assert.ok(controllerSrc.includes("@Get('graduation/catalog')"), 'Missing GET /key-connector/graduation/catalog');
  assert.ok(controllerSrc.includes("@Post('graduation/evaluate')"), 'Missing POST /key-connector/graduation/evaluate');
  assert.ok(controllerSrc.includes("@Post('graduation/decommission')"), 'Missing POST /key-connector/graduation/decommission');
  assert.ok(controllerSrc.includes("@Post('webhooks/map-preview')"), 'Missing POST /key-connector/webhooks/map-preview');
  assert.match(
    controllerSrc,
    /requestAppDecommission[\s\S]*?@GuardedBusinessId\(\)[\s\S]*?requireConnectorAdmin/,
    'requestAppDecommission must enforce @GuardedBusinessId and requireConnectorAdmin',
  );
  assert.ok(
    keyConnectPageSrc.includes('<AppGraduationCard'),
    'apps/web/src/app/app/key-connect/page.tsx must render AppGraduationCard',
  );
});
