/**
 * SPATIAL-01 / SPATIAL-02B / SYNTH-01 (KEY-GENESIS-001) — Pure Deterministic
 * 3D Omnidirectional Constellation Graph, Code-Outline Lookup, Context Synthesis
 * & Self-Model Projection Engine.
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

export interface SpatialFileSymbol {
  kind: 'class' | 'function' | 'interface' | 'type' | 'const' | 'model';
  name: string;
  line: number;
}

export interface SpatialFileEntry {
  name: string;
  path: string;
  ext: string;
  lines: number;
  role: SpatialFileRole;
  imports?: string[];
  symbols?: SpatialFileSymbol[];
  decorators?: string[];
  codeLayout?: string;
  constitutionClauses?: string[];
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

export interface SpatialKeyToolEntry {
  name: string;
  family: string;
  effectClass: string;
  riskLevel: string;
  riskTier: number;
  manualEquivalentRoute: string | null;
  targetModule: string | null;
  sourcePath: string;
}

export interface SpatialConnectorEntry {
  key: string;
  name: string;
  kind: 'EXTERNAL' | 'INTERNAL';
  category: string;
  authType: string;
  capabilityCount: number;
  targetModule: string | null;
  sourcePath: string;
}

export interface SpatialEngineEntry {
  ccaId: string;
  engineId: string;
  name: string;
  mechanism: string;
  status: string;
  zeroAi: boolean;
  codePaths: string[];
  proofPaths: string[];
}

export interface SpatialTemporalCommit {
  sha: string;
  dateIso: string;
  subject: string;
}

export interface SpatialTemporalProvenance {
  headCommitSha: string;
  recentCommits: SpatialTemporalCommit[];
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
  keyToolCount: number;
  connectorCount: number;
  engineCount: number;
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
  keyTools: SpatialKeyToolEntry[];
  connectors: SpatialConnectorEntry[];
  engines: SpatialEngineEntry[];
  webRoutes: SpatialWebRouteEntry[];
  prismaModels: SpatialPrismaModelEntry[];
  folders: SpatialFolderNode[];
  temporal?: SpatialTemporalProvenance;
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

export type SpatialSearchMatchKind =
  | 'FOLDER'
  | 'FILE'
  | 'MODULE'
  | 'TOOL'
  | 'CONNECTOR'
  | 'ENGINE'
  | 'WEB_ROUTE'
  | 'PRISMA_MODEL';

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
  relatedTools: SpatialKeyToolEntry[];
  relatedConnectors: SpatialConnectorEntry[];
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

export type ConstellationNodeLayer =
  | 'MODULE'
  | 'TOOL'
  | 'CONNECTOR'
  | 'ENGINE'
  | 'WEB_ROUTE'
  | 'PRISMA_MODEL';

export type ConstellationEdgeRelation =
  | 'DEPENDS_ON'
  | 'INVOKES_MODULE'
  | 'CONNECTS_MODULE'
  | 'POWERS_ROUTE'
  | 'ENFORCES_MODULE'
  | 'PERSISTS_MODEL';

export interface ConstellationNode {
  id: string;
  layer: ConstellationNodeLayer;
  label: string;
  subtitle: string;
  sourcePath: string;
  degree: number;
  inDegree: number;
  outDegree: number;
  highlight?: 'cycle' | 'high-risk' | 'external' | 'proven' | 'normal';
  metadata: Record<string, unknown>;
}

export interface ConstellationEdge {
  id: string;
  from: string;
  to: string;
  relation: ConstellationEdgeRelation;
}

export interface OmnidirectionalConstellationGraph {
  nodes: ConstellationNode[];
  edges: ConstellationEdge[];
  nodeById: Record<string, ConstellationNode>;
  outgoingById: Record<string, ConstellationEdge[]>;
  incomingById: Record<string, ConstellationEdge[]>;
  layerCounts: Record<ConstellationNodeLayer, number>;
}

export type TraversalDirection = 'in' | 'out' | 'both';

export interface ConstellationNeighborhood {
  centerId: string;
  center: ConstellationNode;
  direction: TraversalDirection;
  depth: number;
  nodes: ConstellationNode[];
  edges: ConstellationEdge[];
  incomingIds: string[];
  outgoingIds: string[];
  distances: Record<string, number>;
}

export interface Projected3DPoint {
  id: string;
  screenX: number;
  screenY: number;
  depthZ: number;
  scale: number;
  opacity: number;
}

export interface SpatialSynthesisDossier {
  schema: 'keyflowos.context-synthesis.v1';
  target: string;
  manifestHash: string;
  synthesisHash: string;
  resolvedModule: string | null;
  blastRadius: SpatialBlastRadiusResult | null;
  matchingFiles: SpatialFileEntry[];
  matchingTools: SpatialKeyToolEntry[];
  matchingConnectors: SpatialConnectorEntry[];
  matchingEngines: SpatialEngineEntry[];
  matchingRoutes: SpatialWebRouteEntry[];
  matchingPrismaModels: SpatialPrismaModelEntry[];
  boundConstitutionClauses: string[];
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
    keyTools: manifest.keyTools.map((t) => [t.name, t.effectClass, t.riskTier, t.targetModule]),
    connectors: manifest.connectors.map((c) => [c.key, c.kind, c.targetModule]),
    engines: manifest.engines.map((e) => [e.ccaId, e.engineId, e.status]),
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
    !Array.isArray(raw.keyTools) ||
    !Array.isArray(raw.connectors) ||
    !Array.isArray(raw.engines) ||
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
      keyTools: manifest.keyTools,
      connectors: manifest.connectors,
      engines: manifest.engines,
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
  const cleaned = input.trim().replaceAll('\\', '/');
  let start = 0;
  let end = cleaned.length;
  while (start < end && cleaned.charCodeAt(start) === 47) start += 1;
  while (end > start && cleaned.charCodeAt(end - 1) === 47) end -= 1;
  return cleaned.slice(start, end);
}

function stripTrailingLineNumber(normalizedPath: string): string {
  const colonIdx = normalizedPath.lastIndexOf(':');
  if (colonIdx <= 0 || colonIdx === normalizedPath.length - 1) return normalizedPath;
  for (let i = colonIdx + 1; i < normalizedPath.length; i += 1) {
    const code = normalizedPath.charCodeAt(i);
    if (code < 48 || code > 57) return normalizedPath;
  }
  return normalizedPath.slice(0, colonIdx);
}

/**
 * Looks up a single compiled file entry (including its extracted code layout,
 * symbols, imports, decorators, and constitutional clauses) by repo-relative path.
 */
export function findSpatialFileByPath(
  manifest: SpatialTopologyManifest,
  filePath: string,
): SpatialFileEntry | null {
  const norm = stripTrailingLineNumber(normalizePosixPath(filePath));
  for (const folder of manifest.folders) {
    for (const file of folder.files) {
      if (file.path === norm) return file;
    }
  }
  return null;
}

/**
 * Returns all files belonging to a given folder prefix (e.g. `apps/server/src/modules/crm`).
 */
export function listSpatialFilesUnderPath(
  manifest: SpatialTopologyManifest,
  folderPrefix: string,
  limit = 60,
): SpatialFileEntry[] {
  const norm = normalizePosixPath(folderPrefix);
  const out: SpatialFileEntry[] = [];
  for (const folder of manifest.folders) {
    if (folder.path === norm || folder.path.startsWith(`${norm}/`)) {
      for (const f of folder.files) {
        out.push(f);
        if (out.length >= limit) return out;
      }
    }
  }
  return out;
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
 * Deterministic ranked search across folders, files, NestJS modules, KEY AI
 * tools, external & internal connectors, specialist engines, Next.js UI routes,
 * and Prisma schema models.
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
          score: s + 10,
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

  if (wantKind('CONNECTOR') && (!options?.zone || options.zone === 'server')) {
    for (const conn of manifest.connectors) {
      const s = Math.max(
        scoreMatch(conn.key, needle, tokens),
        scoreMatch(conn.name, needle, tokens),
        scoreMatch(conn.category, needle, tokens),
      );
      if (s > 0) {
        hits.push({
          kind: 'CONNECTOR',
          key: `connector:${conn.key}`,
          label: conn.name,
          path: conn.sourcePath,
          zone: 'server',
          role: conn.kind.toLowerCase(),
          score: s + 9,
          metadata: {
            kind: conn.kind,
            category: conn.category,
            authType: conn.authType,
            targetModule: conn.targetModule,
          },
        });
      }
    }
  }

  if (wantKind('TOOL') && (!options?.zone || options.zone === 'server')) {
    for (const tool of manifest.keyTools) {
      const s = Math.max(
        scoreMatch(tool.name, needle, tokens),
        tool.targetModule ? scoreMatch(tool.targetModule, needle, tokens) : 0,
      );
      if (s > 0) {
        hits.push({
          kind: 'TOOL',
          key: `tool:${tool.name}`,
          label: tool.name,
          path: tool.sourcePath,
          zone: 'server',
          role: tool.effectClass,
          score: s + 8,
          metadata: {
            family: tool.family,
            riskTier: tool.riskTier,
            targetModule: tool.targetModule,
          },
        });
      }
    }
  }

  if (wantKind('ENGINE') && (!options?.zone || options.zone === 'architecture')) {
    for (const eng of manifest.engines) {
      const s = Math.max(
        scoreMatch(eng.ccaId, needle, tokens),
        scoreMatch(eng.engineId, needle, tokens),
        scoreMatch(eng.name, needle, tokens),
      );
      if (s > 0) {
        hits.push({
          kind: 'ENGINE',
          key: `engine:${eng.ccaId}`,
          label: `${eng.engineId} · ${eng.name}`,
          path: eng.codePaths[0] ?? 'architecture/cca/CCA-REGISTRY.json',
          zone: 'architecture',
          role: eng.status,
          score: s + 8,
          metadata: {
            ccaId: eng.ccaId,
            engineId: eng.engineId,
            zeroAi: eng.zeroAi,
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
 * or server file path, enriched with KEY tools, connectors, UI routes, and Prisma models.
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

  const relatedTools = manifest.keyTools.filter((t) => t.targetModule === rootMod.name);
  const relatedConnectors = manifest.connectors.filter((c) => c.targetModule === rootMod.name);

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
    relatedTools,
    relatedConnectors,
    relatedWebRoutes,
    relatedPrismaModels,
  };
}

/**
 * Builds the unified 6-layer Omnidirectional Constellation Graph connecting
 * NestJS Modules <-> KEY AI Tools <-> External/Internal Connectors <->
 * Specialist Engines E01-E10 <-> Next.js UI Routes <-> Prisma Models.
 */
export function buildOmnidirectionalConstellationGraph(
  manifest: SpatialTopologyManifest,
): OmnidirectionalConstellationGraph {
  const nodeById: Record<string, ConstellationNode> = {};
  const outgoingById: Record<string, ConstellationEdge[]> = {};
  const incomingById: Record<string, ConstellationEdge[]> = {};
  const edgeDedup = new Set<string>();
  const edges: ConstellationEdge[] = [];

  const layerCounts: Record<ConstellationNodeLayer, number> = {
    MODULE: 0,
    TOOL: 0,
    CONNECTOR: 0,
    ENGINE: 0,
    WEB_ROUTE: 0,
    PRISMA_MODEL: 0,
  };

  const addNode = (node: Omit<ConstellationNode, 'degree' | 'inDegree' | 'outDegree'>) => {
    if (nodeById[node.id]) return;
    nodeById[node.id] = {
      ...node,
      degree: 0,
      inDegree: 0,
      outDegree: 0,
    };
    outgoingById[node.id] = [];
    incomingById[node.id] = [];
    layerCounts[node.layer] += 1;
  };

  const addEdge = (from: string, to: string, relation: ConstellationEdgeRelation) => {
    if (!nodeById[from] || !nodeById[to] || from === to) return;
    const id = `${from}|${relation}|${to}`;
    if (edgeDedup.has(id)) return;
    edgeDedup.add(id);
    const edge: ConstellationEdge = { id, from, to, relation };
    edges.push(edge);
    outgoingById[from].push(edge);
    incomingById[to].push(edge);
    nodeById[from].outDegree += 1;
    nodeById[from].degree += 1;
    nodeById[to].inDegree += 1;
    nodeById[to].degree += 1;
  };

  for (const mod of manifest.modules) {
    addNode({
      id: `module:${mod.name}`,
      layer: 'MODULE',
      label: mod.name,
      subtitle: `${mod.fileCount} files · ${mod.dependencies.length} out / ${mod.dependents.length} in`,
      sourcePath: mod.sourcePath,
      highlight: mod.inCycle ? 'cycle' : 'normal',
      metadata: {
        fileCount: mod.fileCount,
        forwardRefs: mod.forwardRefs,
        inCycle: mod.inCycle,
        sccSize: mod.sccSize,
      },
    });
  }
  for (const mod of manifest.modules) {
    for (const dep of mod.dependencies) {
      addEdge(`module:${mod.name}`, `module:${dep}`, 'DEPENDS_ON');
    }
  }

  const routeByPath = new Map<string, string>();
  for (const route of manifest.webRoutes) {
    const id = `route:${route.kind}:${route.route}`;
    routeByPath.set(route.route, id);
    addNode({
      id,
      layer: 'WEB_ROUTE',
      label: route.route,
      subtitle: route.kind === 'API_ROUTE' ? 'Next.js API route' : 'Next.js UI surface',
      sourcePath: route.sourcePath,
      highlight: 'normal',
      metadata: { kind: route.kind },
    });
  }

  for (const tool of manifest.keyTools) {
    const id = `tool:${tool.name}`;
    addNode({
      id,
      layer: 'TOOL',
      label: tool.name,
      subtitle: `${tool.effectClass} · Tier ${tool.riskTier} (${tool.family})`,
      sourcePath: tool.sourcePath,
      highlight:
        tool.riskTier >= 3 || tool.effectClass === 'MONEY' || tool.effectClass === 'DESTRUCTIVE'
          ? 'high-risk'
          : 'normal',
      metadata: {
        family: tool.family,
        effectClass: tool.effectClass,
        riskLevel: tool.riskLevel,
        riskTier: tool.riskTier,
        manualEquivalentRoute: tool.manualEquivalentRoute,
      },
    });
    if (tool.targetModule) {
      addEdge(id, `module:${tool.targetModule}`, 'INVOKES_MODULE');
    }
    if (tool.manualEquivalentRoute) {
      const routeId = routeByPath.get(tool.manualEquivalentRoute);
      if (routeId) {
        addEdge(id, routeId, 'POWERS_ROUTE');
      }
    }
  }

  for (const conn of manifest.connectors) {
    const id = `connector:${conn.key}`;
    addNode({
      id,
      layer: 'CONNECTOR',
      label: conn.name,
      subtitle: `${conn.kind} · ${conn.authType} · ${conn.capabilityCount} capabilities`,
      sourcePath: conn.sourcePath,
      highlight: conn.kind === 'EXTERNAL' ? 'external' : 'normal',
      metadata: {
        kind: conn.kind,
        category: conn.category,
        authType: conn.authType,
        capabilityCount: conn.capabilityCount,
      },
    });
    if (conn.targetModule) {
      addEdge(id, `module:${conn.targetModule}`, 'CONNECTS_MODULE');
    }
    if (nodeById['module:key-connector']) {
      addEdge('module:key-connector', id, 'CONNECTS_MODULE');
    }
  }

  for (const eng of manifest.engines) {
    const id = `engine:${eng.ccaId}`;
    addNode({
      id,
      layer: 'ENGINE',
      label: `${eng.engineId} · ${eng.name}`,
      subtitle: `${eng.ccaId} · ${eng.status}${eng.zeroAi ? ' · Zero-LLM' : ''}`,
      sourcePath: eng.codePaths[0] ?? 'architecture/cca/CCA-REGISTRY.json',
      highlight: eng.status === 'PROVEN' ? 'proven' : 'normal',
      metadata: {
        ccaId: eng.ccaId,
        engineId: eng.engineId,
        mechanism: eng.mechanism,
        status: eng.status,
        zeroAi: eng.zeroAi,
        codePaths: eng.codePaths,
        proofPaths: eng.proofPaths,
      },
    });
    for (const cp of eng.codePaths) {
      const m = cp.match(/apps\/server\/src\/modules\/([^/]+)\//);
      if (m && nodeById[`module:${m[1]}`]) {
        addEdge(id, `module:${m[1]}`, 'ENFORCES_MODULE');
      }
    }
  }

  const moduleNames = manifest.modules.map((m) => m.name);
  for (const model of manifest.prismaModels) {
    const id = `prisma:${model.name}`;
    addNode({
      id,
      layer: 'PRISMA_MODEL',
      label: model.name,
      subtitle: `${model.fieldCount} fields · ${model.hasBusinessId ? 'Tenant-scoped' : 'Platform/Shared'}`,
      sourcePath: `${model.sourcePath}:${model.line}`,
      highlight: 'normal',
      metadata: {
        line: model.line,
        fieldCount: model.fieldCount,
        hasBusinessId: model.hasBusinessId,
      },
    });
    const lowerModel = model.name.toLowerCase();
    for (const modName of moduleNames) {
      const compactMod = modName.replace(/-/g, '').toLowerCase();
      if (
        compactMod.length >= 4 &&
        (lowerModel === compactMod ||
          lowerModel.startsWith(compactMod) ||
          compactMod.startsWith(lowerModel))
      ) {
        addEdge(`module:${modName}`, id, 'PERSISTS_MODEL');
      }
    }
  }

  for (const route of manifest.webRoutes) {
    const routeId = `route:${route.kind}:${route.route}`;
    const segs = route.route.toLowerCase().split('/').filter(Boolean);
    for (const seg of segs) {
      if (seg === 'app' || seg === 'admin' || seg.startsWith('[')) continue;
      if (nodeById[`module:${seg}`]) {
        addEdge(routeId, `module:${seg}`, 'POWERS_ROUTE');
      }
    }
  }

  const nodes = Object.values(nodeById).sort(
    (a, b) => b.degree - a.degree || a.id.localeCompare(b.id),
  );

  return {
    nodes,
    edges,
    nodeById,
    outgoingById,
    incomingById,
    layerCounts,
  };
}

/**
 * Omnidirectional BFS neighborhood query from any Constellation node.
 */
export function getConstellationNeighborhood(
  graph: OmnidirectionalConstellationGraph,
  centerId: string,
  options?: { depth?: number; direction?: TraversalDirection; maxNodes?: number },
): ConstellationNeighborhood {
  const center = graph.nodeById[centerId];
  if (!center) {
    throw new Error(`Unknown constellation node "${centerId}"`);
  }
  const maxDepth = Math.max(1, Math.min(options?.depth ?? 1, 3));
  const direction: TraversalDirection = options?.direction ?? 'both';
  const maxNodes = Math.max(8, Math.min(options?.maxNodes ?? 72, 200));

  const distances: Record<string, number> = { [centerId]: 0 };
  const incomingSet = new Set<string>();
  const outgoingSet = new Set<string>();
  const activeEdgesMap = new Map<string, ConstellationEdge>();
  const queue: Array<{ id: string; dist: number }> = [{ id: centerId, dist: 0 }];

  while (queue.length > 0 && Object.keys(distances).length < maxNodes) {
    const cur = queue.shift() as { id: string; dist: number };
    if (cur.dist >= maxDepth) continue;

    if (direction === 'out' || direction === 'both') {
      for (const edge of graph.outgoingById[cur.id] ?? []) {
        if (Object.keys(distances).length >= maxNodes && distances[edge.to] === undefined) {
          continue;
        }
        activeEdgesMap.set(edge.id, edge);
        outgoingSet.add(edge.to);
        if (distances[edge.to] === undefined) {
          distances[edge.to] = cur.dist + 1;
          queue.push({ id: edge.to, dist: cur.dist + 1 });
        }
      }
    }

    if (direction === 'in' || direction === 'both') {
      for (const edge of graph.incomingById[cur.id] ?? []) {
        if (Object.keys(distances).length >= maxNodes && distances[edge.from] === undefined) {
          continue;
        }
        activeEdgesMap.set(edge.id, edge);
        incomingSet.add(edge.from);
        if (distances[edge.from] === undefined) {
          distances[edge.from] = cur.dist + 1;
          queue.push({ id: edge.from, dist: cur.dist + 1 });
        }
      }
    }
  }

  incomingSet.delete(centerId);
  outgoingSet.delete(centerId);

  const nodes = Object.keys(distances)
    .map((id) => graph.nodeById[id])
    .filter((n): n is ConstellationNode => Boolean(n))
    .sort((a, b) => (distances[a.id] ?? 99) - (distances[b.id] ?? 99) || b.degree - a.degree);

  const includedSet = new Set(nodes.map((n) => n.id));
  const edges = Array.from(activeEdgesMap.values()).filter(
    (e) => includedSet.has(e.from) && includedSet.has(e.to),
  );

  return {
    centerId,
    center,
    direction,
    depth: maxDepth,
    nodes,
    edges,
    incomingIds: Array.from(incomingSet).sort(),
    outgoingIds: Array.from(outgoingSet).sort(),
    distances,
  };
}

/**
 * Pure deterministic 3D Fibonacci-sphere omnidirectional perspective projection.
 * Places the focused center star at (0,0,0), hop-1 neighbors on inner 3D sphere
 * (radius R1), and hop-2/3 neighbors on outer 3D sphere (radius R2), rotates by
 * camera (yaw, pitch), and returns painter-sorted 2D perspective coordinates.
 */
export function project3DConstellationPositions(
  nodes: readonly ConstellationNode[],
  centerId: string,
  distances: Record<string, number>,
  camera: { yaw: number; pitch: number; zoom: number; width?: number; height?: number },
): Projected3DPoint[] {
  const cx = (camera.width ?? 880) / 2;
  const cy = (camera.height ?? 620) / 2;
  const focal = 720;
  const cosY = Math.cos(camera.yaw);
  const sinY = Math.sin(camera.yaw);
  const cosP = Math.cos(camera.pitch);
  const sinP = Math.sin(camera.pitch);

  const ring1 = nodes
    .filter((n) => n.id !== centerId && (distances[n.id] ?? 1) === 1)
    .sort((a, b) => a.layer.localeCompare(b.layer) || b.degree - a.degree || a.id.localeCompare(b.id));
  const ring2 = nodes
    .filter((n) => n.id !== centerId && (distances[n.id] ?? 2) >= 2)
    .sort((a, b) => a.layer.localeCompare(b.layer) || b.degree - a.degree || a.id.localeCompare(b.id));

  const coords3D = new Map<string, { x: number; y: number; z: number }>();
  coords3D.set(centerId, { x: 0, y: 0, z: 0 });

  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  const placeFibonacciSphere = (items: ConstellationNode[], radius: number, phaseOffset: number) => {
    const n = items.length;
    if (n === 0) return;
    for (let i = 0; i < n; i++) {
      const yNorm = n === 1 ? 0 : 1 - (i / (n - 1)) * 1.68 - 0.16;
      const clampedY = Math.max(-0.92, Math.min(0.92, yNorm));
      const rAtY = Math.sqrt(Math.max(0.01, 1 - clampedY * clampedY));
      const theta = goldenAngle * i + phaseOffset;
      coords3D.set(items[i].id, {
        x: Math.cos(theta) * rAtY * radius,
        y: clampedY * radius,
        z: Math.sin(theta) * rAtY * radius,
      });
    }
  };

  placeFibonacciSphere(ring1, 195, 0);
  placeFibonacciSphere(ring2, 295, 0.75);

  const projected: Projected3DPoint[] = [];
  for (const node of nodes) {
    const p = coords3D.get(node.id) ?? { x: 0, y: 0, z: 0 };
    // Rotate around Y (yaw) then X (pitch)
    const x1 = p.x * cosY - p.z * sinY;
    const z1 = p.x * sinY + p.z * cosY;
    const y2 = p.y * cosP - z1 * sinP;
    const z2 = p.y * sinP + z1 * cosP;

    const perspective = (focal / Math.max(180, focal - z2)) * camera.zoom;
    const depthNorm = Math.max(0.32, Math.min(1, (z2 + 340) / 680));

    projected.push({
      id: node.id,
      screenX: cx + x1 * perspective,
      screenY: cy + y2 * perspective,
      depthZ: z2,
      scale: perspective,
      opacity: node.id === centerId ? 1 : Number(depthNorm.toFixed(3)),
    });
  }

  // Painter's algorithm: farthest first (lowest depthZ), closest last
  projected.sort((a, b) => a.depthZ - b.depthZ || a.id.localeCompare(b.id));
  return projected;
}

/**
 * SYNTH-01: Hard, repeatable context synthesis over the compiled Spatial Atlas.
 * Given any module name, path, or topic, returns a SHA-256-anchored dossier of
 * matching files, blast radius, KEY tools, connectors, specialist engines,
 * UI routes, Prisma models, and bound constitutional clauses.
 */
export function synthesizeSpatialContext(
  manifest: SpatialTopologyManifest,
  target: string,
  options?: { maxFiles?: number },
): SpatialSynthesisDossier {
  const maxFiles = Math.max(5, Math.min(options?.maxFiles ?? 40, 150));
  const trimmed = target.trim();
  if (!trimmed) {
    throw new Error('Synthesis target must be non-empty');
  }

  let blastRadius: SpatialBlastRadiusResult | null = null;
  let resolvedModule: string | null = null;
  try {
    blastRadius = computeSpatialBlastRadius(manifest, trimmed);
    resolvedModule = blastRadius.resolvedModule;
  } catch {
    const modHits = searchSpatialTopology(manifest, trimmed, { kind: 'MODULE', limit: 1 });
    if (modHits[0]) {
      try {
        blastRadius = computeSpatialBlastRadius(manifest, modHits[0].label);
        resolvedModule = blastRadius.resolvedModule;
      } catch {
        blastRadius = null;
      }
    }
  }

  const fileMap = new Map<string, SpatialFileEntry>();
  if (resolvedModule) {
    for (const f of listSpatialFilesUnderPath(
      manifest,
      `apps/server/src/modules/${resolvedModule}`,
      maxFiles,
    )) {
      fileMap.set(f.path, f);
    }
  }
  for (const hit of searchSpatialTopology(manifest, trimmed, { kind: 'FILE', limit: maxFiles })) {
    if (fileMap.size >= maxFiles) break;
    const entry = findSpatialFileByPath(manifest, hit.path);
    if (entry) fileMap.set(entry.path, entry);
  }
  const matchingFiles = Array.from(fileMap.values()).sort((a, b) => a.path.localeCompare(b.path));

  const clauseSet = new Set<string>();
  for (const f of matchingFiles) {
    for (const c of f.constitutionClauses ?? []) clauseSet.add(c);
  }

  const lower = trimmed.toLowerCase();
  const matchingTools = blastRadius
    ? blastRadius.relatedTools
    : manifest.keyTools.filter(
        (t) =>
          t.name.toLowerCase().includes(lower) ||
          (t.targetModule?.toLowerCase().includes(lower) ?? false),
      );

  const matchingConnectors = blastRadius
    ? blastRadius.relatedConnectors
    : manifest.connectors.filter(
        (c) =>
          c.key.toLowerCase().includes(lower) ||
          c.name.toLowerCase().includes(lower) ||
          (c.targetModule?.toLowerCase().includes(lower) ?? false),
      );

  const matchingEngines = manifest.engines.filter(
    (e) =>
      e.name.toLowerCase().includes(lower) ||
      e.engineId.toLowerCase() === lower ||
      e.ccaId.toLowerCase() === lower ||
      (resolvedModule !== null && e.codePaths.some((p) => p.includes(`/${resolvedModule}/`))),
  );

  const matchingRoutes = blastRadius
    ? blastRadius.relatedWebRoutes
    : manifest.webRoutes.filter((r) => r.route.toLowerCase().includes(lower));

  const matchingPrismaModels = blastRadius
    ? blastRadius.relatedPrismaModels
    : manifest.prismaModels.filter((m) => m.name.toLowerCase().includes(lower));

  const boundConstitutionClauses = Array.from(clauseSet).sort();

  const synthesisHash = sha256Hex(
    JSON.stringify({
      target: trimmed,
      manifestHash: manifest.contentHash,
      resolvedModule,
      files: matchingFiles.map((f) => f.path),
      tools: matchingTools.map((t) => t.name),
      connectors: matchingConnectors.map((c) => c.key),
      clauses: boundConstitutionClauses,
    }),
  );

  return {
    schema: 'keyflowos.context-synthesis.v1',
    target: trimmed,
    manifestHash: manifest.contentHash,
    synthesisHash,
    resolvedModule,
    blastRadius,
    matchingFiles,
    matchingTools,
    matchingConnectors,
    matchingEngines,
    matchingRoutes,
    matchingPrismaModels,
    boundConstitutionClauses,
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
