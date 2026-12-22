import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');

const WEB_APP_DIR = path.join(ROOT, 'apps/web/src/app');
const FLOW_TOOLS_PATH = path.join(ROOT, 'apps/server/src/modules/ai/flow-tool-registry.ts');
const CAPABILITY_SEED_PATH = path.join(ROOT, 'apps/server/src/modules/ai/capability-map/capability-map.seed.ts');
const ACTIONS_CONTROLLER_PATH = path.join(ROOT, 'apps/server/src/modules/actions/actions.controller.ts');
const CONNECTOR_NOT_IMPL_SPEC = path.join(ROOT, 'apps/server/src/core/connectors/connector-sync-not-implemented.spec.ts');

function collectWebRoutes(dir) {
  const routes = new Set();
  const walk = (cur) => {
    for (const entry of fs.readdirSync(cur, { withFileTypes: true })) {
      const full = path.join(cur, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.name === 'page.tsx' || entry.name === 'page.ts') {
        const relDir = path.relative(WEB_APP_DIR, path.dirname(full)).split(path.sep).join('/');
        const segments = relDir
          .split('/')
          .filter((seg) => seg && !(seg.startsWith('(') && seg.endsWith(')')));
        routes.add('/' + segments.join('/'));
      }
    }
  };
  walk(dir);
  return routes;
}

function routeExists(candidate, webRoutes) {
  const base = candidate.split('?')[0].split('#')[0].replace(/\/+$/, '') || '/';
  if (webRoutes.has(base)) return true;
  const parts = base.replace(/^\//, '').split('/');
  for (const ar of webRoutes) {
    const aParts = ar.replace(/^\//, '').split('/');
    if (aParts.length !== parts.length) continue;
    if (aParts.every((seg, i) => seg === parts[i] || (seg.startsWith('[') && seg.endsWith(']')))) {
      return true;
    }
  }
  return false;
}

function parseFlowTools() {
  const src = fs.readFileSync(FLOW_TOOLS_PATH, 'utf8');
  const names = new Set([...src.matchAll(/name:\s*'([^']+)'/g)].map((m) => m[1]));
  const routes = [...new Set([...src.matchAll(/manualEquivalentRoute:\s*'([^']+)'/g)].map((m) => m[1]))].sort();
  return { names, routes };
}

function parseCapabilitySeed() {
  const src = fs.readFileSync(CAPABILITY_SEED_PATH, 'utf8');
  const marker = 'CAPABILITY_MAP_SEED: CapabilityModel = ';
  const idx = src.indexOf(marker);
  assert.ok(idx >= 0, 'CAPABILITY_MAP_SEED export marker not found');

  // Modular bounded-context layout (DM-01): domains live in ./domains/*.domain.ts
  if (src.includes('CAPABILITY_DOMAINS')) {
    const domainsDir = path.join(path.dirname(CAPABILITY_SEED_PATH), 'domains');
    const indexSrc = fs.readFileSync(path.join(domainsDir, 'index.ts'), 'utf8');
    const domainFiles = [...indexSrc.matchAll(/from\s+["']\.\/([^"']+\.domain)["']/g)].map(
      (m) => `${m[1]}.ts`,
    );
    assert.ok(domainFiles.length >= 12, `Expected >= 12 capability domain modules, found ${domainFiles.length}`);

    const domains = domainFiles.map((fileName) => {
      const domainSrc = fs.readFileSync(path.join(domainsDir, fileName), 'utf8');
      const eqIdx = domainSrc.indexOf(': CapabilityDomain = ');
      assert.ok(eqIdx >= 0, `CapabilityDomain export marker not found in ${fileName}`);
      const jsonSlice = domainSrc.slice(eqIdx + ': CapabilityDomain = '.length, domainSrc.lastIndexOf('}') + 1);
      return JSON.parse(jsonSlice);
    });
    return { domains };
  }

  const jsonSlice = src.slice(idx + marker.length, src.lastIndexOf('}') + 1);
  return JSON.parse(jsonSlice);
}

test('EG-026 (Wave 21): every FLOW_TOOLS manualEquivalentRoute resolves to a real Next.js page', () => {
  const webRoutes = collectWebRoutes(WEB_APP_DIR);
  const { names, routes } = parseFlowTools();
  assert.ok(webRoutes.size >= 200, `Expected >= 200 Next.js pages, found ${webRoutes.size}`);
  assert.ok(names.size >= 250, `Expected >= 250 FLOW_TOOLS, found ${names.size}`);

  const missing = routes.filter((r) => !routeExists(r, webRoutes));
  assert.deepEqual(
    missing,
    [],
    `FLOW_TOOLS declares doorless/phantom manualEquivalentRoute(s) with no Next.js page.tsx: ${missing.join(', ')}`,
  );
});

test('EG-026 (Wave 21): every CAPABILITY_MAP_SEED uiSurface and tool reference resolves cleanly', () => {
  const webRoutes = collectWebRoutes(WEB_APP_DIR);
  const { names } = parseFlowTools();
  const seed = parseCapabilitySeed();

  const missingRoutes = new Set();
  const missingTools = new Set();
  for (const domain of seed.domains ?? []) {
    for (const surface of domain.uiSurfaces ?? []) {
      if (surface && !routeExists(surface, webRoutes)) missingRoutes.add(surface);
    }
    for (const target of domain.targets ?? []) {
      if (target.uiSurface && !routeExists(target.uiSurface, webRoutes)) {
        missingRoutes.add(target.uiSurface);
      }
      if (target.coveredBy && !names.has(target.coveredBy)) {
        missingTools.add(target.coveredBy);
      }
      for (const reqTool of target.requiredTools ?? []) {
        if (!names.has(reqTool)) missingTools.add(reqTool);
      }
    }
  }

  assert.deepEqual(
    [...missingRoutes].sort(),
    [],
    `CAPABILITY_MAP_SEED references phantom UI surface(s): ${[...missingRoutes].join(', ')}`,
  );
  assert.deepEqual(
    [...missingTools].sort(),
    [],
    `CAPABILITY_MAP_SEED references unknown FLOW_TOOLS name(s): ${[...missingTools].join(', ')}`,
  );
});

test('EG-026 (Wave 21): ActionsController preview endpoints never fake execution and connector pull-sync stubs remain honest', () => {
  const actionsSrc = fs.readFileSync(ACTIONS_CONTROLLER_PATH, 'utf8');
  const postMatches = actionsSrc.match(/@Post\(/g) ?? [];
  const previewMatches = actionsSrc.match(/status:\s*'PREVIEW_ONLY'/g) ?? [];
  const executedFalseMatches = actionsSrc.match(/executed:\s*false/g) ?? [];

  assert.ok(postMatches.length >= 3, 'Expected >= 3 @Post handlers in ActionsController');
  assert.equal(
    previewMatches.length,
    postMatches.length,
    'Every ActionsController preview endpoint must return honest status: PREVIEW_ONLY',
  );
  assert.equal(
    executedFalseMatches.length,
    postMatches.length,
    'Every ActionsController preview endpoint must return honest executed: false',
  );
  assert.doesNotMatch(
    actionsSrc,
    /executed:\s*true|status:\s*'(?:sent|queued|completed)'/,
    'ActionsController preview endpoints must never claim fake execution',
  );

  assert.ok(
    fs.existsSync(CONNECTOR_NOT_IMPL_SPEC),
    'connector-sync-not-implemented.spec.ts must remain present to enforce honest PULL_SYNC_NOT_IMPLEMENTED across all 16 stub connectors',
  );
  const connSpec = fs.readFileSync(CONNECTOR_NOT_IMPL_SPEC, 'utf8');
  assert.match(connSpec, /PULL_SYNC_NOT_IMPLEMENTED/, 'Connector honesty spec must assert PULL_SYNC_NOT_IMPLEMENTED');
});
