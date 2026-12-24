#!/usr/bin/env node
/**
 * SPATIAL-01A (KEY-GENESIS-001) — Deterministic Monorepo Spatial Topology Compiler.
 *
 * Scans the KEYFLOWOS monorepo (apps/server/src, apps/web/src, packages/*, scripts,
 * architecture) without external dependencies (D-403) and emits a compact,
 * content-hashed manifest at:
 *   packages/shared/self-model/SPATIAL-TOPOLOGY-MANIFEST.json
 *
 * The compiled manifest ships inside the production Docker `server` runtime stage
 * so KEY's Persistent Self-Model (KeySelfModelDiscoveryService) and spatial
 * diagnostics know the exact folder/file tree, Next.js UI routes, Prisma data
 * models, NestJS module graph, Tarjan SCC cycles, and O(V+E) blast radius in both
 * development and production containers.
 *
 * Usage:
 *   node scripts/architecture/compile-spatial-topology.mjs            # write manifest
 *   node scripts/architecture/compile-spatial-topology.mjs --check    # verify freshness
 *   node scripts/architecture/compile-spatial-topology.mjs --out path # custom output
 */

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, posix, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { scanNestModulesGraph } from '../ci/module-dag-lib.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const DEFAULT_REPO_ROOT = resolve(__dirname, '../..');
const DEFAULT_OUT_REL = 'packages/shared/self-model/SPATIAL-TOPOLOGY-MANIFEST.json';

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

/**
 * Curated spatial roots present in BOTH local dev checkouts and the Docker
 * `builder` context (see `.dockerignore`). Order is deterministic.
 */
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
  if (base.endsWith('.spec.ts') || base.endsWith('.test.ts') || base.endsWith('.spec.tsx') || base.endsWith('.test.tsx') || base.endsWith('.spec.mjs') || base.endsWith('.test.mjs')) {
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

function countLines(filePath) {
  try {
    const buf = readFileSync(filePath, 'utf8');
    if (buf.length === 0) return 0;
    let lines = 1;
    for (let i = 0; i < buf.length; i++) {
      if (buf.charCodeAt(i) === 10) lines++;
    }
    return lines;
  } catch {
    return 0;
  }
}

function scanZoneFolders(repoRoot, zoneName, zoneRelRoot) {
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
        subdirectories.push(childRel);
        walk(childAbs);
      } else if (entry.isFile()) {
        const ext = extname(entry.name).toLowerCase();
        if (!ALLOWED_EXTENSIONS.has(ext)) continue;
        // Avoid self-referential manifest hashing loops.
        const fileAbs = join(absDir, entry.name);
        const fileRel = toPosix(relative(repoRoot, fileAbs));
        if (fileRel === DEFAULT_OUT_REL) continue;

        const lines = ext === '.json' ? 0 : countLines(fileAbs);
        directLines += lines;
        files.push({
          name: entry.name,
          path: fileRel,
          ext,
          lines,
          role: classifyFileRole(fileRel),
        });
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
        // Strip Next.js route groups like `(marketing)` from canonical URL path.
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
  const folders = [];
  for (const { zone, root } of SPATIAL_ZONES) {
    folders.push(...scanZoneFolders(repoRoot, zone, root));
  }
  folders.sort((a, b) => a.path.localeCompare(b.path));

  const webRoutes = extractNextJsRoutes(folders);
  const prismaModels = extractPrismaModels(repoRoot);
  const { modules, graphMetrics } = buildModuleEntries(repoRoot);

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
      webRouteCount: webRoutes.length,
      prismaModelCount: prismaModels.length,
      zoneStats,
    },
    graphMetrics,
    modules,
    webRoutes,
    prismaModels,
    folders,
  };

  // Deterministic structural fingerprint over summary + sorted modules/routes/models/folder paths.
  const fingerprintInput = JSON.stringify({
    schema: body.schema,
    summary: body.summary,
    modules: modules.map((m) => [m.name, m.fileCount, m.dependencies]),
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
      console.error(`SPATIAL-01A CHECK FAILED: missing manifest at ${outPath}`);
      process.exit(1);
    }
    const existing = JSON.parse(readFileSync(outPath, 'utf8'));
    if (existing.contentHash !== manifest.contentHash) {
      console.error(
        `SPATIAL-01A CHECK FAILED: stale manifest (existing=${existing.contentHash}, fresh=${manifest.contentHash}). Run: node scripts/architecture/compile-spatial-topology.mjs`,
      );
      process.exit(1);
    }
    console.log(
      `SPATIAL-01A CHECK PASS: ${manifest.summary.folderCount} folders, ${manifest.summary.fileCount} files, ${manifest.summary.moduleCount} modules, ${manifest.summary.webRouteCount} routes, ${manifest.summary.prismaModelCount} prisma models (sha256=${manifest.contentHash.slice(0, 12)})`,
    );
    return;
  }

  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, serialized, 'utf8');
  console.log(
    `Compiled ${toPosix(relative(DEFAULT_REPO_ROOT, outPath))}: ${manifest.summary.folderCount} folders, ${manifest.summary.fileCount} files, ${manifest.summary.moduleCount} NestJS modules (${manifest.summary.moduleEdgeCount} edges), ${manifest.summary.webRouteCount} Next.js routes, ${manifest.summary.prismaModelCount} Prisma models (sha256=${manifest.contentHash.slice(0, 12)})`,
  );
}

if (process.argv[1] && resolve(process.argv[1]) === __filename) {
  main();
}
