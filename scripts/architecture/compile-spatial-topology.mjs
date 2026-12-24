#!/usr/bin/env node
/**
 * SPATIAL-01 / SPATIAL-02B (KEY-GENESIS-001) — Deterministic Monorepo Spatial
 * Topology, Code-Outline, Constitutional-Binding & Temporal Atlas Compiler.
 *
 * Scans the KEYFLOWOS monorepo without external dependencies (D-403) and emits
 * a compact, content-hashed manifest at:
 *   architecture/self-model/SPATIAL-TOPOLOGY-MANIFEST.json
 *
 * Captures all 7 interconnected architectural layers + file-level code outlines:
 *   1. Folders & Files (11 monorepo zones, symbols, imports, decorators, codeLayout, constitutionClauses)
 *   2. NestJS Modules (dependency graph, Tarjan SCC cycles, Lakos NCCD, forwardRefs)
 *   3. KEY AI Tools (FLOW_TOOLS registry: family, effectClass, riskTier, route, module)
 *   4. External & Internal Connectors (provider catalogs: authType, category, capabilities)
 *   5. Specialist Engines E01-E10 (CCA-REGISTRY.json capabilities & codePaths)
 *   6. Next.js UI Routes & API Routes (apps/web/src/app)
 *   7. Prisma Data Models (packages/db/prisma/schema.prisma with tenant businessId flag)
 *   + Temporal Git Timeline (recent commits & commit SHA when .git is present)
 *
 * Usage:
 *   node scripts/architecture/compile-spatial-topology.mjs            # write manifest
 *   node scripts/architecture/compile-spatial-topology.mjs --check    # verify freshness
 *   node scripts/architecture/compile-spatial-topology.mjs --out path # custom output
 */

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, posix, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { scanNestModulesGraph } from '../ci/module-dag-lib.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const DEFAULT_REPO_ROOT = resolve(__dirname, '../..');
const DEFAULT_OUT_REL = 'architecture/self-model/SPATIAL-TOPOLOGY-MANIFEST.json';

const IGNORED_DIRS = new Set([
  'node_modules',
  'dist',
  '.next',
  '.git',
  'coverage',
  '.turbo',
  '.cache',
  '__pycache__',
]);

const ALLOWED_EXTENSIONS = new Set([
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.prisma',
  '.json',
  '.sql',
  '.yml',
  '.yaml',
  '.sh',
]);

const SPATIAL_ZONES = [
  { zone: 'server', root: 'apps/server/src' },
  { zone: 'web-app', root: 'apps/web/src/app' },
  { zone: 'web-components', root: 'apps/web/src/components' },
  { zone: 'web-lib', root: 'apps/web/src/lib' },
  { zone: 'voice-agent', root: 'apps/voice-agent/src' },
  { zone: 'shared', root: 'packages/shared/src' },
  { zone: 'db', root: 'packages/db/prisma' },
  { zone: 'api', root: 'packages/api/src' },
  { zone: 'ui', root: 'packages/ui/src' },
  { zone: 'scripts', root: 'scripts' },
  { zone: 'architecture', root: 'architecture' },
];

function toPosix(p) {
  return p.split(sep).join(posix.sep);
}

function classifyFileRole(relPath) {
  const lower = relPath.toLowerCase();
  const base = posix.basename(lower);
  if (
    base.endsWith('.spec.ts') ||
    base.endsWith('.test.ts') ||
    base.endsWith('.spec.tsx') ||
    base.endsWith('.test.tsx') ||
    base.endsWith('.spec.mjs') ||
    base.endsWith('.test.mjs')
  ) {
    return 'test';
  }
  if (base.endsWith('.controller.ts')) return 'controller';
  if (base.endsWith('.service.ts')) return 'service';
  if (base.endsWith('.module.ts')) return 'module';
  if (base.endsWith('.dto.ts')) return 'dto';
  if (base.endsWith('.guard.ts')) return 'guard';
  if (base.endsWith('.listener.ts')) return 'listener';
  if (base.endsWith('.scheduler.ts')) return 'scheduler';
  if (base === 'page.tsx' || base === 'page.ts') return 'ui-page';
  if (base === 'layout.tsx' || base === 'layout.ts') return 'ui-layout';
  if (base === 'route.ts' || base === 'route.tsx') return 'api-route';
  if (base.endsWith('.prisma')) return 'prisma-schema';
  if (base.endsWith('.sql')) return 'sql-migration';
  if (base.endsWith('.json')) return 'registry-json';
  if (base.endsWith('.tsx')) return 'ui-component';
  if (base.endsWith('.mjs') || base.endsWith('.js') || base.endsWith('.sh')) return 'script';
  return 'source';
}

function loadConstitutionalFileBindings(repoRoot) {
  const bindings = new Map();
  const regPath = resolve(
    repoRoot,
    'packages/shared/constitution/CONSTITUTION-EVIDENCE-REGISTRY.json',
  );
  if (!existsSync(regPath)) return bindings;
  try {
    const raw = JSON.parse(readFileSync(regPath, 'utf8'));
    const clauses = Array.isArray(raw.clauses)
      ? raw.clauses
      : Array.isArray(raw.entries)
        ? raw.entries
        : [];
    for (const c of clauses) {
      const ruleId = typeof c.ruleId === 'string' ? c.ruleId : null;
      if (!ruleId) continue;
      const paths = [
        ...(Array.isArray(c.productionFiles) ? c.productionFiles : []),
        ...(Array.isArray(c.proofSpecFiles) ? c.proofSpecFiles : []),
      ];
      for (const rawPath of paths) {
        const norm = toPosix(String(rawPath).trim()).replace(/^\.\//, '');
        if (!norm) continue;
        let set = bindings.get(norm);
        if (!set) {
          set = new Set();
          bindings.set(norm, set);
        }
        set.add(ruleId);
      }
    }
  } catch {
    // Graceful degradation if registry is unreadable
  }
  return bindings;
}

const CODE_OUTLINE_EXTS = new Set(['.ts', '.tsx', '.mjs', '.js', '.jsx', '.cjs', '.prisma']);

function extractCodeOutline(rawContent, ext, role) {
  const lines = rawContent.split(/\r?\n/);
  const lineCount = rawContent.length === 0 ? 0 : lines.length;
  if (!CODE_OUTLINE_EXTS.has(ext) || role === 'registry-json') {
    return { lineCount };
  }

  const imports = [];
  const runtimeSymbols = [];
  const typeSymbols = [];
  const decorators = [];
  const previewLines = [];
  const wantPreview = role !== 'test' && role !== 'sql-migration';

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();
    const lineNo = i + 1;

    if (imports.length < 8) {
      const impMatch = trimmed.match(/^import\s+[\s\S]*?from\s+['"]([^'"]+)['"]/);
      if (impMatch) {
        imports.push(impMatch[1]);
      }
    }

    if (decorators.length < 8) {
      const decMatch = trimmed.match(/^@(Controller|Injectable|UseGuards|Get|Post|Patch|Put|Delete|Module)\s*\(([^)]*)\)/);
      if (decMatch) {
        const arg = decMatch[2].trim().slice(0, 48);
        decorators.push(`@${decMatch[1]}(${arg})`);
      }
    }

    if (runtimeSymbols.length < 14) {
      const cls = trimmed.match(/^(?:export\s+)?(?:default\s+)?(?:abstract\s+)?class\s+([A-Za-z_][A-Za-z0-9_]*)/);
      const fn = trimmed.match(/^(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s+([A-Za-z_][A-Za-z0-9_]*)/);
      const mdl = ext === '.prisma' ? trimmed.match(/^model\s+([A-Za-z_][A-Za-z0-9_]*)\s*\{/) : null;
      if (cls) runtimeSymbols.push({ kind: 'class', name: cls[1], line: lineNo });
      else if (fn) runtimeSymbols.push({ kind: 'function', name: fn[1], line: lineNo });
      else if (mdl) runtimeSymbols.push({ kind: 'model', name: mdl[1], line: lineNo });
    }

    if (typeSymbols.length < 6) {
      const iface = trimmed.match(/^export\s+interface\s+([A-Za-z_][A-Za-z0-9_]*)/);
      const typ = trimmed.match(/^export\s+type\s+([A-Za-z_][A-Za-z0-9_]*)/);
      const cst = trimmed.match(/^export\s+const\s+([A-Z][A-Z0-9_]{2,}|[a-z][A-Za-z0-9_]*)\s*(?::|=)/);
      if (iface) typeSymbols.push({ kind: 'interface', name: iface[1], line: lineNo });
      else if (typ) typeSymbols.push({ kind: 'type', name: typ[1], line: lineNo });
      else if (cst) typeSymbols.push({ kind: 'const', name: cst[1], line: lineNo });
    }

    if (wantPreview && previewLines.length < 10) {
      const isStructuralLine =
        trimmed.startsWith('export ') ||
        trimmed.startsWith('@Controller(') ||
        trimmed.startsWith('@UseGuards(') ||
        trimmed.startsWith('@Get(') ||
        trimmed.startsWith('@Post(') ||
        trimmed.startsWith('@Patch(') ||
        trimmed.startsWith('@Delete(') ||
        trimmed.startsWith('class ') ||
        trimmed.startsWith('function ') ||
        trimmed.startsWith('async ') ||
        (ext === '.prisma' && trimmed.startsWith('model '));
      if (isStructuralLine) {
        const clipped = line.length > 100 ? `${line.slice(0, 97)}...` : line;
        previewLines.push(`${String(lineNo).padStart(4, ' ')} | ${clipped}`);
      }
    }
  }

  const symbols = [...runtimeSymbols, ...typeSymbols].slice(0, 16);
  const result = { lineCount };
  if (imports.length > 0) result.imports = imports;
  if (symbols.length > 0) result.symbols = symbols;
  if (decorators.length > 0) result.decorators = decorators;
  if (previewLines.length > 0) result.codeLayout = previewLines.join('\n');
  return result;
}

function scanZoneFolders(repoRoot, zoneName, zoneRelRoot, constitutionBindings) {
  const absRoot = resolve(repoRoot, zoneRelRoot);
  if (!existsSync(absRoot)) return [];

  const foldersByPath = new Map();

  function walk(absDir) {
    const relDir = toPosix(relative(repoRoot, absDir));
    const depth = relDir.split('/').length;
    const parentPath = relDir === zoneRelRoot ? null : posix.dirname(relDir);

    const entries = readdirSync(absDir, { withFileTypes: true }).sort((a, b) =>
      a.name.localeCompare(b.name),
    );

    const subdirectories = [];
    const files = [];
    let directLines = 0;

    for (const entry of entries) {
      if (entry.isDirectory()) {
        if (IGNORED_DIRS.has(entry.name)) continue;
        const childAbs = join(absDir, entry.name);
        const childRel = toPosix(relative(repoRoot, childAbs));
        if (childRel === 'architecture/self-model') continue;
        subdirectories.push(childRel);
        walk(childAbs);
      } else if (entry.isFile()) {
        const ext = extname(entry.name).toLowerCase();
        if (!ALLOWED_EXTENSIONS.has(ext)) continue;
        const fileAbs = join(absDir, entry.name);
        const fileRel = toPosix(relative(repoRoot, fileAbs));
        if (fileRel === DEFAULT_OUT_REL) continue;

        const role = classifyFileRole(fileRel);
        let outline = { lineCount: 0 };
        if (ext !== '.json') {
          try {
            const raw = readFileSync(fileAbs, 'utf8');
            outline = extractCodeOutline(raw, ext, role);
          } catch {
            outline = { lineCount: 0 };
          }
        }
        directLines += outline.lineCount;

        const clausesSet = constitutionBindings.get(fileRel);
        const fileEntry = {
          name: entry.name,
          path: fileRel,
          ext,
          lines: outline.lineCount,
          role,
        };
        if (outline.imports) fileEntry.imports = outline.imports;
        if (outline.symbols) fileEntry.symbols = outline.symbols;
        if (outline.decorators) fileEntry.decorators = outline.decorators;
        if (outline.codeLayout) fileEntry.codeLayout = outline.codeLayout;
        if (clausesSet && clausesSet.size > 0) {
          fileEntry.constitutionClauses = Array.from(clausesSet).sort().slice(0, 12);
        }

        files.push(fileEntry);
      }
    }

    let totalFileCount = files.length;
    let totalLines = directLines;
    for (const subRel of subdirectories) {
      const subNode = foldersByPath.get(subRel);
      if (subNode) {
        totalFileCount += subNode.totalFileCount;
        totalLines += subNode.totalLines;
      }
    }

    foldersByPath.set(relDir, {
      path: relDir,
      parentPath,
      zone: zoneName,
      depth,
      directFileCount: files.length,
      totalFileCount,
      totalLines,
      subdirectories,
      files,
    });
  }

  walk(absRoot);

  return Array.from(foldersByPath.values()).sort((a, b) => a.path.localeCompare(b.path));
}

function extractNextJsRoutes(folders) {
  const routes = [];
  const prefix = 'apps/web/src/app';

  for (const folder of folders) {
    if (folder.zone !== 'web-app') continue;
    for (const file of folder.files) {
      if (file.role !== 'ui-page' && file.role !== 'api-route') continue;
      const relDir = folder.path === prefix ? '' : folder.path.slice(prefix.length);
      const segments = relDir
        .split('/')
        .filter(Boolean)
        .filter((seg) => !(seg.startsWith('(') && seg.endsWith(')')));
      const routePath = `/${segments.join('/')}`;
      routes.push({
        route: routePath,
        kind: file.role === 'api-route' ? 'API_ROUTE' : 'PAGE',
        sourcePath: file.path,
      });
    }
  }

  return routes.sort((a, b) => a.route.localeCompare(b.route) || a.kind.localeCompare(b.kind));
}

function extractPrismaModels(repoRoot) {
  const schemaPath = resolve(repoRoot, 'packages/db/prisma/schema.prisma');
  if (!existsSync(schemaPath)) return [];
  const content = readFileSync(schemaPath, 'utf8');
  const lines = content.split(/\r?\n/);
  const models = [];

  for (let i = 0; i < lines.length; i++) {
    const match = lines[i].match(/^\s*model\s+([A-Za-z_][A-Za-z0-9_]*)\s*\{/);
    if (!match) continue;
    const name = match[1];
    const startLine = i + 1;
    let fieldCount = 0;
    let hasBusinessId = false;
    let j = i + 1;
    while (j < lines.length && !/^\s*\}/.test(lines[j])) {
      const trimmed = lines[j].trim();
      if (trimmed && !trimmed.startsWith('//') && !trimmed.startsWith('@@')) {
        fieldCount++;
        if (/^businessId\b/.test(trimmed)) {
          hasBusinessId = true;
        }
      }
      j++;
    }
    models.push({
      name,
      sourcePath: 'packages/db/prisma/schema.prisma',
      line: startLine,
      fieldCount,
      hasBusinessId,
    });
    i = j;
  }

  return models.sort((a, b) => a.name.localeCompare(b.name));
}

function inferToolModule(toolName, manualRoute, knownModules) {
  const prefixAliases = {
    crm: 'crm',
    contact: 'crm',
    client: 'crm',
    deals: 'crm',
    commerce: 'commerce',
    invoice: 'commerce',
    quote: 'commerce',
    payment: 'commerce',
    bookings: 'bookings',
    booking: 'bookings',
    schedule: 'bookings',
    calendar: 'calendar',
    expenses: 'expenses',
    expense: 'expenses',
    finance: 'finance',
    ledger: 'finance',
    statement: 'finance',
    inventory: 'inventory',
    supplier: 'procurement',
    purchase: 'procurement',
    procurement: 'procurement',
    storefront: 'store',
    store: 'store',
    project: 'projects',
    projects: 'projects',
    task: 'projects',
    social: 'social',
    campaign: 'email-marketing',
    marketing: 'email-marketing',
    retainer: 'retainers',
    contract: 'contracts',
    contracts: 'contracts',
    asset: 'assets',
    assets: 'assets',
    call: 'communications',
    message: 'communications',
    followup: 'communications',
    helpdesk: 'helpdesk',
    portal: 'portal',
    people: 'team',
    staff: 'team',
    payroll: 'payroll',
    goal: 'goals',
    goals: 'goals',
    report: 'reports',
    reports: 'reports',
    governance: 'compliance',
    compliance: 'compliance',
    obligation: 'obligations',
    flow: 'flow',
    autopilot: 'autopilot',
  };

  const firstToken = toolName.split('_')[0]?.toLowerCase() ?? '';
  if (prefixAliases[firstToken] && knownModules.has(prefixAliases[firstToken])) {
    return prefixAliases[firstToken];
  }
  for (const token of toolName.toLowerCase().split('_')) {
    if (prefixAliases[token] && knownModules.has(prefixAliases[token])) {
      return prefixAliases[token];
    }
    if (knownModules.has(token)) {
      return token;
    }
  }
  if (manualRoute) {
    const segs = manualRoute.toLowerCase().split('/').filter(Boolean);
    for (const seg of segs) {
      if (seg === 'app') continue;
      if (knownModules.has(seg)) return seg;
      if (prefixAliases[seg] && knownModules.has(prefixAliases[seg])) {
        return prefixAliases[seg];
      }
    }
  }
  return knownModules.has('ai') ? 'ai' : null;
}

function extractKeyTools(repoRoot, knownModules) {
  const registryPath = resolve(repoRoot, 'apps/server/src/modules/ai/flow-tool-registry.ts');
  if (!existsSync(registryPath)) return [];
  const src = readFileSync(registryPath, 'utf8');
  const startIdx = src.indexOf('export const FLOW_TOOLS');
  if (startIdx === -1) return [];
  const body = src.slice(startIdx);

  const tools = [];
  const seen = new Set();
  const nameRe = /^\s{2,4}name:\s*'([a-z0-9_]+)'/gm;
  const matches = [];
  let m;
  while ((m = nameRe.exec(body)) !== null) {
    matches.push({ name: m[1], index: m.index });
  }

  for (let i = 0; i < matches.length; i++) {
    const cur = matches[i];
    if (seen.has(cur.name)) continue;
    seen.add(cur.name);
    const end = i + 1 < matches.length ? matches[i + 1].index : body.length;
    const chunk = body.slice(cur.index, Math.min(end, cur.index + 1600));

    const family = chunk.match(/family:\s*'([^']+)'/)?.[1] ?? 'read';
    const effectClass = chunk.match(/effectClass:\s*'([^']+)'/)?.[1] ?? 'READ';
    const riskLevel = chunk.match(/riskLevel:\s*'([^']+)'/)?.[1] ?? 'low';
    const riskTierRaw = chunk.match(/riskTier:\s*(\d+)/)?.[1];
    const riskTier = riskTierRaw ? Number(riskTierRaw) : 1;
    const manualEquivalentRoute =
      chunk.match(/manualEquivalentRoute:\s*'([^']+)'/)?.[1] ?? null;

    tools.push({
      name: cur.name,
      family,
      effectClass,
      riskLevel,
      riskTier,
      manualEquivalentRoute,
      targetModule: inferToolModule(cur.name, manualEquivalentRoute, knownModules),
      sourcePath: 'apps/server/src/modules/ai/flow-tool-registry.ts',
    });
  }

  return tools.sort((a, b) => a.name.localeCompare(b.name));
}

function inferExternalConnectorModule(key, category, knownModules) {
  const direct = {
    google_forms: 'connect',
    google_contacts: 'connect',
    google_business: 'connect',
    google_calendar: 'calendar',
    google_drive: 'drive',
    gmail: 'gmail',
    outlook_contacts: 'connect',
    outlook_calendar: 'calendar',
    whatsapp_business: 'communications',
    stripe: 'payments',
    wipay: 'payments',
    paypal: 'payments',
    shopify: 'shopify',
    meta: 'social',
    facebook: 'social',
    instagram: 'social',
    linkedin: 'social',
    twitter: 'social',
    typeform: 'lead-forms',
    twilio: 'communications',
    livekit: 'voice',
  };
  if (direct[key] && knownModules.has(direct[key])) return direct[key];
  if (category === 'payment' && knownModules.has('payments')) return 'payments';
  if (category === 'communication' && knownModules.has('communications')) return 'communications';
  if (category === 'google' && knownModules.has('connect')) return 'connect';
  if (category === 'microsoft' && knownModules.has('connect')) return 'connect';
  return knownModules.has('key-connector') ? 'key-connector' : null;
}

function extractConnectors(repoRoot, knownModules) {
  const connectors = [];
  const extPath = resolve(
    repoRoot,
    'apps/server/src/modules/key-connector/providers/catalog/external-providers.catalog.ts',
  );
  if (existsSync(extPath)) {
    const src = readFileSync(extPath, 'utf8');
    const blocks = src.split(/register\(\s*\{/);
    for (let i = 1; i < blocks.length; i++) {
      const chunk = blocks[i];
      const key = chunk.match(/^\s*key:\s*'([^']+)'/m)?.[1];
      if (!key) continue;
      const name = chunk.match(/^\s*name:\s*'([^']+)'/m)?.[1] ?? key;
      const category = chunk.match(/^\s*category:\s*'([^']+)'/m)?.[1] ?? 'external';
      const authType = chunk.match(/^\s*authType:\s*'([^']+)'/m)?.[1] ?? 'api_key';
      const capMatches = chunk.match(/type:\s*'(?:read|write|sync|webhook|trigger)'/g) ?? [];
      connectors.push({
        key,
        name,
        kind: 'EXTERNAL',
        category,
        authType,
        capabilityCount: capMatches.length,
        targetModule: inferExternalConnectorModule(key, category, knownModules),
        sourcePath:
          'apps/server/src/modules/key-connector/providers/catalog/external-providers.catalog.ts',
      });
    }
  }

  const intPath = resolve(
    repoRoot,
    'apps/server/src/modules/key-connector/providers/catalog/internal-providers.catalog.ts',
  );
  if (existsSync(intPath)) {
    const src = readFileSync(intPath, 'utf8');
    const entryRe = /^\s{6}\{\s*\n\s*key:\s*'([^']+)'/gm;
    const matches = [];
    let m;
    while ((m = entryRe.exec(src)) !== null) {
      matches.push({ key: m[1], index: m.index });
    }
    const internalModuleMap = {
      inbox: 'key-inbox',
      temporal: 'temporal-flow',
      genome: 'business-genome',
      content: 'content-ops',
    };
    for (let i = 0; i < matches.length; i++) {
      const cur = matches[i];
      const end = i + 1 < matches.length ? matches[i + 1].index : src.length;
      const chunk = src.slice(cur.index, end);
      const name = chunk.match(/^\s*name:\s*'([^']+)'/m)?.[1] ?? cur.key;
      const actionsBlock = chunk.match(/actions:\s*\[([\s\S]*?)\]/)?.[1] ?? '';
      const queriesBlock = chunk.match(/queries:\s*\[([\s\S]*?)\]/)?.[1] ?? '';
      const actionCount = (actionsBlock.match(/'[^']+'/g) ?? []).length;
      const queryCount = (queriesBlock.match(/'[^']+'/g) ?? []).length;
      const mappedMod = internalModuleMap[cur.key] ?? cur.key;
      connectors.push({
        key: `internal:${cur.key}`,
        name: `${name} (Internal Organ)`,
        kind: 'INTERNAL',
        category: 'internal',
        authType: 'internal_bus',
        capabilityCount: actionCount + queryCount,
        targetModule: knownModules.has(mappedMod) ? mappedMod : 'key-connector',
        sourcePath:
          'apps/server/src/modules/key-connector/providers/catalog/internal-providers.catalog.ts',
      });
    }
  }

  return connectors.sort((a, b) => a.key.localeCompare(b.key));
}

function extractSpecialistEngines(repoRoot) {
  const ccaPath = resolve(repoRoot, 'architecture/cca/CCA-REGISTRY.json');
  if (!existsSync(ccaPath)) return [];
  const raw = JSON.parse(readFileSync(ccaPath, 'utf8'));
  const capabilities = Array.isArray(raw.capabilities) ? raw.capabilities : [];
  return capabilities
    .map((cap) => ({
      ccaId: String(cap.ccaId ?? cap.id ?? ''),
      engineId: String(cap.engineId ?? cap.engine ?? 'E00'),
      name: String(cap.name ?? cap.ccaId ?? ''),
      mechanism: String(cap.mechanism ?? ''),
      status: String(cap.status ?? 'UNKNOWN'),
      zeroAi: Boolean(cap.zeroAi),
      codePaths: Array.isArray(cap.codePaths) ? cap.codePaths.map(String) : [],
      proofPaths: Array.isArray(cap.proofPaths) ? cap.proofPaths.map(String) : [],
    }))
    .filter((e) => e.ccaId.length > 0)
    .sort((a, b) => a.ccaId.localeCompare(b.ccaId));
}

function extractTemporalTimeline(repoRoot) {
  const fallbackSha = (process.env.GIT_COMMIT ?? '').trim() || 'unknown';
  try {
    const headCommitSha = execFileSync('git', ['rev-parse', '--short=10', 'HEAD'], {
      cwd: repoRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    const rawLog = execFileSync(
      'git',
      ['log', '-n', '15', '--format=%H%x1f%aI%x1f%s'],
      {
        cwd: repoRoot,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      },
    ).trim();
    const recentCommits = rawLog
      ? rawLog.split(/\r?\n/).map((line) => {
          const [sha, dateIso, subject] = line.split('\x1f');
          return {
            sha: (sha ?? '').slice(0, 10),
            dateIso: dateIso ?? '',
            subject: (subject ?? '').slice(0, 140),
          };
        })
      : [];
    return {
      headCommitSha: headCommitSha || fallbackSha,
      recentCommits,
    };
  } catch {
    return {
      headCommitSha: fallbackSha,
      recentCommits: [],
    };
  }
}

function buildModuleEntries(repoRoot) {
  const modulesRoot = resolve(repoRoot, 'apps/server/src/modules');
  if (!existsSync(modulesRoot)) {
    return {
      modules: [],
      graphMetrics: {
        moduleCount: 0,
        totalModuleEdges: 0,
        cyclicSccCount: 0,
        maxSccSize: 0,
        circularityIndex: 0,
        lakosNccd: 0,
        forwardRefCount: 0,
        cyclicSccs: [],
      },
    };
  }

  const graph = scanNestModulesGraph(repoRoot, 'apps/server/src/modules');
  const sccByModule = new Map();
  for (const comp of graph.cyclicSccs) {
    for (const m of comp) sccByModule.set(m, comp);
  }

  const modules = Object.keys(graph.adjacency)
    .sort()
    .map((name) => {
      const scc = sccByModule.get(name) ?? null;
      return {
        name,
        sourcePath: `apps/server/src/modules/${name}`,
        fileCount: graph.fileCounts[name] ?? 0,
        forwardRefs: graph.forwardRefsByModule[name] ?? 0,
        dependencies: [...(graph.adjacency[name] ?? [])].sort(),
        dependents: [...(graph.reverseAdjacency[name] ?? [])].sort(),
        inCycle: scc !== null,
        sccSize: scc ? scc.length : 1,
      };
    });

  return {
    modules,
    graphMetrics: {
      moduleCount: graph.moduleCount,
      totalModuleEdges: graph.totalModuleEdges,
      cyclicSccCount: graph.cyclicSccCount,
      maxSccSize: graph.maxSccSize,
      circularityIndex: graph.circularityIndex,
      lakosNccd: graph.lakosNccd,
      forwardRefCount: graph.forwardRefCount,
      cyclicSccs: graph.cyclicSccs,
    },
  };
}

export function compileSpatialTopology(repoRoot = DEFAULT_REPO_ROOT) {
  const constitutionBindings = loadConstitutionalFileBindings(repoRoot);
  const folders = [];
  for (const { zone, root } of SPATIAL_ZONES) {
    folders.push(...scanZoneFolders(repoRoot, zone, root, constitutionBindings));
  }
  folders.sort((a, b) => a.path.localeCompare(b.path));

  const webRoutes = extractNextJsRoutes(folders);
  const prismaModels = extractPrismaModels(repoRoot);
  const { modules, graphMetrics } = buildModuleEntries(repoRoot);
  const knownModules = new Set(modules.map((m) => m.name));
  const keyTools = extractKeyTools(repoRoot, knownModules);
  const connectors = extractConnectors(repoRoot, knownModules);
  const engines = extractSpecialistEngines(repoRoot);
  const temporal = extractTemporalTimeline(repoRoot);

  let totalFiles = 0;
  let totalLines = 0;
  const zoneStats = {};
  for (const f of folders) {
    totalFiles += f.directFileCount;
    for (const file of f.files) totalLines += file.lines;
    if (!zoneStats[f.zone]) {
      zoneStats[f.zone] = { folders: 0, files: 0, lines: 0 };
    }
    zoneStats[f.zone].folders += 1;
    zoneStats[f.zone].files += f.directFileCount;
    zoneStats[f.zone].lines += f.files.reduce((sum, item) => sum + item.lines, 0);
  }

  const body = {
    schema: 'keyflowos.spatial-topology.v1',
    summary: {
      zoneCount: Object.keys(zoneStats).length,
      folderCount: folders.length,
      fileCount: totalFiles,
      totalLines,
      moduleCount: modules.length,
      moduleEdgeCount: graphMetrics.totalModuleEdges,
      keyToolCount: keyTools.length,
      connectorCount: connectors.length,
      engineCount: engines.length,
      webRouteCount: webRoutes.length,
      prismaModelCount: prismaModels.length,
      zoneStats,
    },
    graphMetrics,
    modules,
    keyTools,
    connectors,
    engines,
    webRoutes,
    prismaModels,
    folders,
    temporal,
  };

  // Structural fingerprint intentionally excludes volatile git timeline so Docker builds
  // (where .git is ignored) and --check runs stay 100% deterministic.
  const fingerprintInput = JSON.stringify({
    schema: body.schema,
    summary: body.summary,
    modules: modules.map((m) => [m.name, m.fileCount, m.dependencies]),
    keyTools: keyTools.map((t) => [t.name, t.effectClass, t.riskTier, t.targetModule]),
    connectors: connectors.map((c) => [c.key, c.kind, c.targetModule]),
    engines: engines.map((e) => [e.ccaId, e.engineId, e.status]),
    webRoutes: webRoutes.map((r) => [r.route, r.kind, r.sourcePath]),
    prismaModels: prismaModels.map((p) => [p.name, p.fieldCount, p.hasBusinessId]),
    folders: folders.map((f) => [f.path, f.directFileCount, f.totalLines]),
  });
  const contentHash = createHash('sha256').update(fingerprintInput, 'utf8').digest('hex');

  return {
    ...body,
    contentHash,
  };
}

function main() {
  const args = process.argv.slice(2);
  const checkOnly = args.includes('--check');
  const outIdx = args.indexOf('--out');
  const outPath =
    outIdx !== -1 && args[outIdx + 1]
      ? resolve(process.cwd(), args[outIdx + 1])
      : resolve(DEFAULT_REPO_ROOT, DEFAULT_OUT_REL);

  const manifest = compileSpatialTopology(DEFAULT_REPO_ROOT);
  const serialized = `${JSON.stringify(manifest)}\n`;

  if (checkOnly) {
    if (!existsSync(outPath)) {
      console.error(`SPATIAL-01 CHECK FAILED: missing manifest at ${outPath}`);
      process.exit(1);
    }
    const existing = JSON.parse(readFileSync(outPath, 'utf8'));
    if (existing.contentHash !== manifest.contentHash) {
      console.error(
        `SPATIAL-01 CHECK FAILED: stale manifest (existing=${existing.contentHash}, fresh=${manifest.contentHash}). Run: node scripts/architecture/compile-spatial-topology.mjs`,
      );
      process.exit(1);
    }
    console.log(
      `SPATIAL-01 CHECK PASS: ${manifest.summary.folderCount} folders, ${manifest.summary.fileCount} files, ${manifest.summary.moduleCount} modules, ${manifest.summary.keyToolCount} KEY tools, ${manifest.summary.connectorCount} connectors, ${manifest.summary.engineCount} engines, ${manifest.summary.webRouteCount} routes, ${manifest.summary.prismaModelCount} prisma models (sha256=${manifest.contentHash.slice(0, 12)})`,
    );
    return;
  }

  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, serialized, 'utf8');
  console.log(
    `Compiled ${toPosix(relative(DEFAULT_REPO_ROOT, outPath))}: ${manifest.summary.folderCount} folders, ${manifest.summary.fileCount} files, ${manifest.summary.moduleCount} modules (${manifest.summary.moduleEdgeCount} edges), ${manifest.summary.keyToolCount} KEY tools, ${manifest.summary.connectorCount} connectors, ${manifest.summary.engineCount} engines, ${manifest.summary.webRouteCount} routes, ${manifest.summary.prismaModelCount} Prisma models (sha256=${manifest.contentHash.slice(0, 12)})`,
  );
}

if (process.argv[1] && resolve(process.argv[1]) === __filename) {
  main();
}
