import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..', '..');

const sharedRailsSrc = readFileSync(
  resolve(ROOT, 'packages/shared/src/deterministic/sovereign-rails.ts'),
  'utf8',
);
const sharedIndexSrc = readFileSync(
  resolve(ROOT, 'packages/shared/src/deterministic/index.ts'),
  'utf8',
);
const registrySrc = readFileSync(
  resolve(
    ROOT,
    'apps/server/src/modules/key-connector/sovereign-rails/sovereign-rail-adapter.registry.ts',
  ),
  'utf8',
);
const controllerSrc = readFileSync(
  resolve(
    ROOT,
    'apps/server/src/modules/key-connector/sovereign-rails/sovereign-rails.controller.ts',
  ),
  'utf8',
);
const keyConnectPageSrc = readFileSync(
  resolve(ROOT, 'apps/web/src/app/app/key-connect/page.tsx'),
  'utf8',
);

const EXPECTED_PORTS = [
  'identity_calendar_comms',
  'tabular_sheets',
  'commerce_pos',
  'treasury_payout',
];

const EXPECTED_ADAPTERS = [
  'm365_graph',
  'icloud_dav',
  'google_sheets',
  'woocommerce',
  'square_pos',
  'loyverse_pos',
  'wise_business',
  'fac_powertranz',
];

test('UH-08 shared sovereign-rails defines all 4 ports, 8 adapters, and stays browser-safe (no node:* imports)', () => {
  for (const port of EXPECTED_PORTS) {
    assert.ok(sharedRailsSrc.includes(`'${port}'`), `Missing canonical port: ${port}`);
  }
  for (const adapter of EXPECTED_ADAPTERS) {
    assert.ok(sharedRailsSrc.includes(`key: '${adapter}'`), `Missing adapter descriptor: ${adapter}`);
  }
  assert.doesNotMatch(
    sharedRailsSrc,
    /from\s+['"]node:/,
    'packages/shared/src/deterministic/sovereign-rails.ts must not import node:* (bundled into Next.js web)',
  );
  assert.ok(
    sharedIndexSrc.includes("./sovereign-rails"),
    'packages/shared/src/deterministic/index.ts must re-export ./sovereign-rails',
  );
  assert.ok(
    sharedRailsSrc.includes('export function sanitizeSpreadsheetCell'),
    'Must export OWASP formula-injection sanitizer sanitizeSpreadsheetCell',
  );
  assert.ok(
    sharedRailsSrc.includes('export function parseDecimalToExactCents'),
    'Must export exact integer-cent parser parseDecimalToExactCents',
  );
});

test('UH-08 server SovereignRailAdapterRegistry enforces SSRF blocking, READ_ONLY_RAIL, RAW sheet writes, and timingSafeEqual webhooks', () => {
  assert.ok(registrySrc.includes('169\\.254\\.'), 'Registry must block cloud metadata SSRF IP range');
  assert.ok(registrySrc.includes('127\\.'), 'Registry must block loopback SSRF IP range');
  assert.ok(registrySrc.includes('READ_ONLY_RAIL'), 'Registry must refuse outbound writes on read-only rails');
  assert.ok(
    registrySrc.includes("valueInputOption: 'RAW'"),
    'Google Sheets batchUpdate must enforce valueInputOption: RAW',
  );
  assert.ok(
    registrySrc.includes('timingSafeEqual'),
    'Webhook signature verification must use constant-time timingSafeEqual',
  );
});

test('UH-08 SovereignRailsController routes bind @GuardedBusinessId and writer authority, and web UI wires SovereignRailsCard', () => {
  assert.ok(
    controllerSrc.includes("@Controller('key-connector/sovereign-rails')"),
    'Missing @Controller(key-connector/sovereign-rails)',
  );
  assert.ok(
    controllerSrc.includes('@UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard)'),
    'Missing AuthGuard + BusinessGuard + ModuleScopeGuard',
  );
  assert.ok(
    controllerSrc.includes("@RequireModuleScope('settings', 'admin')"),
    'Missing @RequireModuleScope(settings, admin) on validate-config',
  );
  assert.ok(controllerSrc.includes('@Get()'), 'Missing GET /key-connector/sovereign-rails');
  assert.ok(
    controllerSrc.includes("@Post(':adapterKey/validate-config')"),
    'Missing POST /key-connector/sovereign-rails/:adapterKey/validate-config',
  );
  assert.match(
    controllerSrc,
    /validateSovereignRailConfig[\s\S]*?@GuardedBusinessId\(\)[\s\S]*?requireConnectorWriter/,
    'validateSovereignRailConfig must enforce @GuardedBusinessId and requireConnectorWriter',
  );
  assert.ok(
    keyConnectPageSrc.includes('<SovereignRailsCard'),
    'apps/web/src/app/app/key-connect/page.tsx must render SovereignRailsCard',
  );
});
