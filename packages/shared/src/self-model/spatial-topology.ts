/**
 * SPATIAL-01A (KEY-GENESIS-001) — Pure Deterministic Spatial Topology Query &
 * Self-Model Projection Engine.
 *
 * Browser + Node safe (zero Node stdlib imports, zero third-party deps, zero LLM calls).
 * Consumes `SPATIAL-TOPOLOGY-MANIFEST.json` produced by
 * `scripts/architecture/compile-spatial-topology.mjs`.
 */

import { sha256Hex } from './bitemporal';
import type { SelfModelEdgeRecord, SelfModelEntityRecord } from './types';

export const SPATIAL_TOPOLOGY_SCHEMA = 'keyflowos.spatial-topology.v1' as const;

export type SpatialFileRole =
  | 'controller'
  | 'service'
  | 'module'
  | 'dto'
  | 'guard'
  | 'listener'
  | 'scheduler'
  | 'ui-page'
  | 'ui-layout'
  | 'api-route'
  | 'prisma-schema'
  | 'sql-migration'
  | 'registry-json'
  | 'ui-component'
  | 'script'
  | 'test'
  | 'source';

export interface SpatialFileEntry {
  name: string;
  path: string;
  ext: string;
  lines: number;
  role: SpatialFileRole;
}

export interface SpatialFolderNode {
  path: string;
  parentPath: string | null;
  zone: string;
  depth: number;
  directFileCount: number;
  totalFileCount: number;
  totalLines: number;
  subdirectories: string[];
  files: SpatialFileEntry[];
}

export interface SpatialWebRouteEntry {
  route: string;
  kind: 'PAGE' | 'API_ROUTE';
  sourcePath: string;
}

export interface SpatialPrismaModelEntry {
  name: string;
  sourcePath: string;
  line: number;
  fieldCount: number;
  hasBusinessId: boolean;
}

export interface SpatialModuleNode {
  name: string;
  sourcePath: string;
  fileCount: number;
  forwardRefs: number;
  dependencies: string[];
  dependents: string[];
  inCycle: boolean;
  sccSize: number;
}

export interface SpatialGraphMetrics {
  moduleCount: number;
  totalModuleEdges: number;
  cyclicSccCount: number;
  maxSccSize: number;
  circularityIndex: number;
  lakosNccd: number;
  forwardRefCount: number;
  cyclicSccs: string[][];
}

export interface SpatialZoneSummary {
  folders: number;
  files: number;
  lines: number;
}

export interface SpatialTopologySummary {
  zoneCount: number;
  folderCount: number;
  fileCount: number;
  totalLines: number;
  moduleCount: number;
  moduleEdgeCount: number;
  webRouteCount: number;
  prismaModelCount: number;
  zoneStats: Record<string, SpatialZoneSummary>;
}

export interface SpatialTopologyManifest {
  schema: typeof SPATIAL_TOPOLOGY_SCHEMA;
  contentHash: string;
  summary: SpatialTopologySummary;
  graphMetrics: SpatialGraphMetrics;
  modules: SpatialModuleNode[];
  webRoutes: SpatialWebRouteEntry[];
  prismaModels: SpatialPrismaModelEntry[];
  folders: SpatialFolderNode[];
}

export interface SpatialTreeNode {
  path: string;
  name: string;
  zone: string;
  depth: number;
  directFileCount: number;
  totalFileCount: number;
  totalLines: number;
  files: SpatialFileEntry[];
  children: SpatialTreeNode[];
  truncatedChildrenCount: number;
}

export type SpatialSearchMatchKind = 'FOLDER' | 'FILE' | 'MODULE' | 'WEB_ROUTE' | 'PRISMA_MODEL';

export interface SpatialSearchHit {
  kind: SpatialSearchMatchKind;
  key: string;
  label: string;
  path: string;
  zone?: string;
  role?: string;
  score: number;
  metadata?: Record<string, unknown>;
}

export interface SpatialSearchOptions {
  zone?: string;
  kind?: SpatialSearchMatchKind;
  role?: SpatialFileRole;
  limit?: number;
}

export interface SpatialBlastRadiusResult {
  target: string;
  resolvedModule: string;
  sourcePath: string;
  inCycle: boolean;
  sccSize: number;
  forwardRefs: number;
  directDependencies: string[];
  directDependents: string[];
  transitiveDependentCount: number;
  transitiveDependents: string[];
  relatedWebRoutes: SpatialWebRouteEntry[];
  relatedPrismaModels: SpatialPrismaModelEntry[];
}

export interface SpatialSelfModelProjection {
  entities: SelfModelEntityRecord[];
  edges: SelfModelEdgeRecord[];
  structuralEntityCount: number;
  spatialEntityCount: number;
  edgeCount: number;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Computes the deterministic SHA-256 structural fingerprint of a manifest.
 * Matches `compile-spatial-topology.mjs` byte-for-byte.
 */
export function computeSpatialManifestHash(
  manifest: Omit<SpatialTopologyManifest, 'contentHash'>,
): string {
  const fingerprintInput = JSON.stringify({
    schema: manifest.schema,
    summary: manifest.summary,
    modules: manifest.modules.map((m) => [m.name, m.fileCount, m.dependencies]),
    webRoutes: manifest.webRoutes.map((r) => [r.route, r.kind, r.sourcePath]),
    prismaModels: manifest.prismaModels.map((p) => [p.name, p.fieldCount, p.hasBusinessId]),
    folders: manifest.folders.map((f) => [f.path, f.directFileCount, f.totalLines]),
  });
  return sha256Hex(fingerprintInput);
}

/**
 * Strictly validates an untrusted JSON payload as a SpatialTopologyManifest.
 * Fails closed on schema mismatch, missing arrays, or hash tamper.
 */
export function parseSpatialTopologyManifest(
  raw: unknown,
  options?: { verifyHash?: boolean },
): SpatialTopologyManifest {
  if (!isPlainRecord(raw)) {
    throw new Error('Invalid spatial topology manifest: expected object');
  }
  if (raw.schema !== SPATIAL_TOPOLOGY_SCHEMA) {
    throw new Error(`Unsupported spatial topology schema: ${String(raw.schema ?? 'missing')}`);
  }
  if (typeof raw.contentHash !== 'string' || !/^[0-9a-f]{64}$/.test(raw.contentHash)) {
    throw new Error('Invalid spatial topology manifest: missing or malformed contentHash');
  }
  if (!isPlainRecord(raw.summary) || !isPlainRecord(raw.graphMetrics)) {
    throw new Error('Invalid spatial topology manifest: missing summary or graphMetrics');
  }
  if (
    !Array.isArray(raw.modules) ||
    !Array.isArray(raw.webRoutes) ||
    !Array.isArray(raw.prismaModels) ||
    !Array.isArray(raw.folders)
  ) {
    throw new Error('Invalid spatial topology manifest: missing required topology arrays');
  }

  const manifest = raw as unknown as SpatialTopologyManifest;
  if (options?.verifyHash !== false) {
    const expected = computeSpatialManifestHash({
      schema: manifest.schema,
      summary: manifest.summary,
      graphMetrics: manifest.graphMetrics,
      modules: manifest.modules,
      webRoutes: manifest.webRoutes,
      prismaModels: manifest.prismaModels,
      folders: manifest.folders,
    });
    if (expected !== manifest.contentHash) {
      throw new Error(
        `Spatial topology manifest integrity mismatch (expected=${expected.slice(0, 12)}, got=${manifest.contentHash.slice(0, 12)})`,
      );
    }
  }
  return manifest;
}

function normalizePosixPath(input: string): string {
  return input
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
    .replace(/\/+$/, '');
}

/**
 * Returns a bounded hierarchical folder tree rooted at `rootPath` (or all
 * top-level zones when omitted).
 */
export function getSpatialFolderTree(
  manifest: SpatialTopologyManifest,
  options?: { rootPath?: string; maxDepth?: number; includeFiles?: boolean },
): SpatialTreeNode[] {
  const maxDepth = Math.max(0, Math.min(options?.maxDepth ?? 3, 12));
  const includeFiles = options?.includeFiles ?? true;
  const byPath = new Map<string, SpatialFolderNode>(manifest.folders.map((f) => [f.path, f]));

  const buildNode = (folder: SpatialFolderNode, currentDepth: number): SpatialTreeNode => {
    const parts = folder.path.split('/');
    const name = parts[parts.length - 1] ?? folder.path;
    const childFolders = folder.subdirectories
      .map((p) => byPath.get(p))
      .filter((n): n is SpatialFolderNode => Boolean(n));

    if (currentDepth >= maxDepth) {
      return {
        path: folder.path,
        name,
        zone: folder.zone,
        depth: folder.depth,
        directFileCount: folder.directFileCount,
        totalFileCount: folder.totalFileCount,
        totalLines: folder.totalLines,
        files: includeFiles ? folder.files : [],
        children: [],
        truncatedChildrenCount: childFolders.length,
      };
    }

    return {
      path: folder.path,
      name,
      zone: folder.zone,
      depth: folder.depth,
      directFileCount: folder.directFileCount,
      totalFileCount: folder.totalFileCount,
      totalLines: folder.totalLines,
      files: includeFiles ? folder.files : [],
      children: childFolders.map((child) => buildNode(child, currentDepth + 1)),
      truncatedChildrenCount: 0,
    };
  };

  if (options?.rootPath) {
    const target = normalizePosixPath(options.rootPath);
    const exact = byPath.get(target);
    if (!exact) {
      return [];
    }
    return [buildNode(exact, 0)];
  }

  const roots = manifest.folders.filter((f) => f.parentPath === null);
  return roots.map((r) => buildNode(r, 0));
}

function scoreMatch(haystack: string, needle: string, tokens: string[]): number {
  const lower = haystack.toLowerCase();
  if (lower === needle) return 100;
  if (lower.endsWith(`/${needle}`) || lower.startsWith(needle)) return 85;
  if (lower.includes(needle)) return 70;
  if (tokens.length > 1 && tokens.every((t) => lower.includes(t))) return 55;
  return 0;
}

/**
 * Deterministic ranked search across folders, files, NestJS modules, Next.js UI
 * routes, and Prisma schema models.
 */
export function searchSpatialTopology(
  manifest: SpatialTopologyManifest,
  query: string,
  options?: SpatialSearchOptions,
): SpatialSearchHit[] {
  const needle = query.trim().toLowerCase();
  const limit = Math.max(1, Math.min(options?.limit ?? 30, 200));
  if (!needle) return [];

  const tokens = needle.split(/[\s/_-]+/).filter(Boolean);
  const hits: SpatialSearchHit[] = [];

  const wantKind = (kind: SpatialSearchMatchKind) => !options?.kind || options.kind === kind;

  if (wantKind('MODULE') && (!options?.zone || options.zone === 'server')) {
    for (const mod of manifest.modules) {
      const s = Math.max(
        scoreMatch(mod.name, needle, tokens),
        scoreMatch(mod.sourcePath, needle, tokens),
      );
      if (s > 0) {
        hits.push({
          kind: 'MODULE',
          key: `module:${mod.name}`,
          label: mod.name,
          path: mod.sourcePath,
          zone: 'server',
          score: s + 8,
          metadata: {
            fileCount: mod.fileCount,
            dependencies: mod.dependencies.length,
            dependents: mod.dependents.length,
            inCycle: mod.inCycle,
          },
        });
      }
    }
  }

  if (wantKind('WEB_ROUTE') && (!options?.zone || options.zone === 'web-app')) {
    for (const route of manifest.webRoutes) {
      const s = Math.max(
        scoreMatch(route.route, needle, tokens),
        scoreMatch(route.sourcePath, needle, tokens),
      );
      if (s > 0) {
        hits.push({
          kind: 'WEB_ROUTE',
          key: `route:${route.kind}:${route.route}`,
          label: route.route,
          path: route.sourcePath,
          zone: 'web-app',
          role: route.kind === 'API_ROUTE' ? 'api-route' : 'ui-page',
          score: s + 6,
          metadata: { kind: route.kind },
        });
      }
    }
  }

  if (wantKind('PRISMA_MODEL') && (!options?.zone || options.zone === 'db')) {
    for (const model of manifest.prismaModels) {
      const s = scoreMatch(model.name, needle, tokens);
      if (s > 0) {
        hits.push({
          kind: 'PRISMA_MODEL',
          key: `prisma:${model.name}`,
          label: model.name,
          path: `${model.sourcePath}:${model.line}`,
          zone: 'db',
          role: 'prisma-schema',
          score: s + 7,
          metadata: {
            line: model.line,
            fieldCount: model.fieldCount,
            hasBusinessId: model.hasBusinessId,
          },
        });
      }
    }
  }

  for (const folder of manifest.folders) {
    if (options?.zone && folder.zone !== options.zone) continue;

    if (wantKind('FOLDER') && !options?.role) {
      const s = scoreMatch(folder.path, needle, tokens);
      if (s > 0) {
        hits.push({
          kind: 'FOLDER',
          key: `folder:${folder.path}`,
          label: folder.path,
          path: folder.path,
          zone: folder.zone,
          score: s + 2,
          metadata: {
            directFileCount: folder.directFileCount,
            totalFileCount: folder.totalFileCount,
            totalLines: folder.totalLines,
          },
        });
      }
    }

    if (wantKind('FILE')) {
      for (const file of folder.files) {
        if (options?.role && file.role !== options.role) continue;
        const s = Math.max(
          scoreMatch(file.name, needle, tokens),
          scoreMatch(file.path, needle, tokens),
        );
        if (s > 0) {
          hits.push({
            kind: 'FILE',
            key: `file:${file.path}`,
            label: file.name,
            path: file.path,
            zone: folder.zone,
            role: file.role,
            score: s,
            metadata: { lines: file.lines, ext: file.ext },
          });
        }
      }
    }
  }

  hits.sort((a, b) => b.score - a.score || a.path.localeCompare(b.path) || a.key.localeCompare(b.key));
  return hits.slice(0, limit);
}

/**
 * Computes O(V+E) reverse-dependency blast radius for any NestJS module name
 * or server file path, enriched with domain-matching UI routes and Prisma models.
 */
export function computeSpatialBlastRadius(
  manifest: SpatialTopologyManifest,
  target: string,
): SpatialBlastRadiusResult {
  const norm = normalizePosixPath(target);
  if (!norm) {
    throw new Error('Blast-radius target must be a non-empty module name or path');
  }

  const moduleMap = new Map<string, SpatialModuleNode>(manifest.modules.map((m) => [m.name, m]));

  let resolvedName = norm;
  const marker = 'apps/server/src/modules/';
  const idx = norm.indexOf(marker);
  if (idx !== -1) {
    resolvedName = norm.slice(idx + marker.length).split('/')[0] ?? '';
  } else if (norm.includes('/')) {
    resolvedName = norm.split('/')[0] ?? '';
  }

  const rootMod = moduleMap.get(resolvedName);
  if (!rootMod) {
    throw new Error(`Unknown spatial module "${target}" (resolved "${resolvedName}")`);
  }

  const visited = new Set<string>([rootMod.name]);
  const queue: string[] = [...rootMod.dependents];
  for (const dep of rootMod.dependents) visited.add(dep);

  while (queue.length > 0) {
    const cur = queue.shift() as string;
    const node = moduleMap.get(cur);
    if (!node) continue;
    for (const next of node.dependents) {
      if (!visited.has(next)) {
        visited.add(next);
        queue.push(next);
      }
    }
  }
  visited.delete(rootMod.name);
  const transitiveDependents = Array.from(visited).sort();

  const domainTokens = rootMod.name
    .toLowerCase()
    .split(/[-_]+/)
    .filter((t) => t.length >= 3);

  const relatedWebRoutes = manifest.webRoutes.filter((r) => {
    const low = r.route.toLowerCase();
    return low.includes(rootMod.name.toLowerCase()) || domainTokens.some((t) => low.includes(`/${t}`));
  });

  const relatedPrismaModels = manifest.prismaModels.filter((p) => {
    const low = p.name.toLowerCase();
    return low.includes(rootMod.name.toLowerCase().replace(/-/g, '')) || domainTokens.some((t) => low.includes(t));
  });

  return {
    target,
    resolvedModule: rootMod.name,
    sourcePath: rootMod.sourcePath,
    inCycle: rootMod.inCycle,
    sccSize: rootMod.sccSize,
    forwardRefs: rootMod.forwardRefs,
    directDependencies: [...rootMod.dependencies].sort(),
    directDependents: [...rootMod.dependents].sort(),
    transitiveDependentCount: transitiveDependents.length,
    transitiveDependents,
    relatedWebRoutes,
    relatedPrismaModels,
  };
}

/**
 * Projects a compiled SpatialTopologyManifest into KEY-GENESIS SelfModelEntityRecord[]
 * and SelfModelEdgeRecord[] so both STRUCTURAL and SPATIAL awareness dimensions are
 * populated with full monorepo entities and real inter-module dependency edges.
 */
export function projectSpatialSelfModelEntities(
  manifest: SpatialTopologyManifest,
): SpatialSelfModelProjection {
  const entities: SelfModelEntityRecord[] = [];
  const edges: SelfModelEdgeRecord[] = [];
  let structuralEntityCount = 0;
  let spatialEntityCount = 0;

  for (const mod of manifest.modules) {
    entities.push({
      entityKey: `module:${mod.name}`,
      entityType: 'NEST_MODULE',
      dimension: 'STRUCTURAL',
      label: mod.name,
      sourcePath: mod.sourcePath,
      metadata: {
        fileCount: mod.fileCount,
        forwardRefs: mod.forwardRefs,
        inCycle: mod.inCycle,
        sccSize: mod.sccSize,
        dependencyCount: mod.dependencies.length,
        dependentCount: mod.dependents.length,
      },
    });
    structuralEntityCount++;

    for (const dep of mod.dependencies) {
      edges.push({
        fromKey: `module:${mod.name}`,
        toKey: `module:${dep}`,
        relationType: 'DEPENDS_ON',
        dimension: 'SPATIAL',
        metadata: {
          cyclic: mod.inCycle,
        },
      });
    }
  }

  for (const route of manifest.webRoutes) {
    entities.push({
      entityKey: `ui:${route.kind.toLowerCase()}:${route.route}`,
      entityType: 'UI_SURFACE',
      dimension: 'SPATIAL',
      label: route.route,
      sourcePath: route.sourcePath,
      metadata: {
        kind: route.kind,
      },
    });
    spatialEntityCount++;
  }

  for (const model of manifest.prismaModels) {
    entities.push({
      entityKey: `prisma:${model.name}`,
      entityType: 'PRISMA_MODEL',
      dimension: 'SPATIAL',
      label: model.name,
      sourcePath: `${model.sourcePath}:${model.line}`,
      metadata: {
        line: model.line,
        fieldCount: model.fieldCount,
        hasBusinessId: model.hasBusinessId,
      },
    });
    spatialEntityCount++;
  }

  return {
    entities,
    edges,
    structuralEntityCount,
    spatialEntityCount,
    edgeCount: edges.length,
  };
}
