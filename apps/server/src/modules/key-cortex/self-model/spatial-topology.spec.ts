import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  SPATIAL_TOPOLOGY_SCHEMA,
  buildOmnidirectionalConstellationGraph,
  computeSpatialBlastRadius,
  computeSpatialManifestHash,
  getConstellationNeighborhood,
  getSpatialFolderTree,
  parseSpatialTopologyManifest,
  projectSpatialSelfModelEntities,
  searchSpatialTopology,
} from '@keyflow/shared';

function resolveRepoRoot(): string {
  const candidates = [
    process.cwd(),
    path.resolve(process.cwd(), '..'),
    path.resolve(process.cwd(), '../..'),
    path.resolve(__dirname, '../../../../../../..'),
  ];
  for (const dir of candidates) {
    if (
      fs.existsSync(
        path.join(dir, 'packages', 'shared', 'self-model', 'SPATIAL-TOPOLOGY-MANIFEST.json'),
      )
    ) {
      return dir;
    }
  }
  throw new Error('Could not locate repo root containing SPATIAL-TOPOLOGY-MANIFEST.json');
}

describe('SPATIAL-01 / SPATIAL-02: Deterministic Omnidirectional Spatial Constellation Self-Model', () => {
  const repoRoot = resolveRepoRoot();
  const manifestPath = path.join(
    repoRoot,
    'packages',
    'shared',
    'self-model',
    'SPATIAL-TOPOLOGY-MANIFEST.json',
  );
  const rawManifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as unknown;
  const manifest = parseSpatialTopologyManifest(rawManifest);

  it('parses the checked-in manifest with valid SHA-256 integrity across all 7 layers', () => {
    expect(manifest.schema).toBe(SPATIAL_TOPOLOGY_SCHEMA);
    expect(manifest.contentHash).toMatch(/^[0-9a-f]{64}$/);
    const recomputed = computeSpatialManifestHash({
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
    expect(recomputed).toBe(manifest.contentHash);
    expect(manifest.summary.folderCount).toBeGreaterThan(50);
    expect(manifest.summary.fileCount).toBeGreaterThan(500);
    expect(manifest.summary.moduleCount).toBeGreaterThan(40);
    expect(manifest.summary.moduleEdgeCount).toBeGreaterThan(0);
    expect(manifest.summary.keyToolCount).toBeGreaterThan(30);
    expect(manifest.summary.connectorCount).toBeGreaterThan(15);
    expect(manifest.summary.engineCount).toBeGreaterThanOrEqual(10);
    expect(manifest.summary.webRouteCount).toBeGreaterThan(20);
    expect(manifest.summary.prismaModelCount).toBeGreaterThan(50);
  });

  it('fails closed on tampered contentHash or malformed schema', () => {
    expect(() => parseSpatialTopologyManifest(null)).toThrow(/expected object/i);
    expect(() => parseSpatialTopologyManifest({ schema: 'wrong' })).toThrow(/Unsupported/i);
    expect(() =>
      parseSpatialTopologyManifest({
        ...manifest,
        contentHash: '0'.repeat(64),
      }),
    ).toThrow(/integrity mismatch/i);
  });

  it('navigates monorepo folder trees at root and specific subpaths', () => {
    const roots = getSpatialFolderTree(manifest, { maxDepth: 1, includeFiles: false });
    const rootPaths = roots.map((r) => r.path);
    expect(rootPaths).toContain('apps/server/src');
    expect(rootPaths).toContain('apps/web/src/app');
    expect(rootPaths).toContain('packages/shared/src');
    expect(rootPaths).toContain('packages/db/prisma');

    const keyCortexTree = getSpatialFolderTree(manifest, {
      rootPath: 'apps/server/src/modules/key-cortex',
      maxDepth: 2,
      includeFiles: true,
    });
    expect(keyCortexTree).toHaveLength(1);
    expect(keyCortexTree[0].totalFileCount).toBeGreaterThan(5);
    const childPaths = keyCortexTree[0].children.map((c) => c.path);
    expect(childPaths).toContain('apps/server/src/modules/key-cortex/self-model');
  });

  it('searches across modules, KEY tools, connectors, engines, UI routes, and Prisma models', () => {
    const constellationHits = searchSpatialTopology(manifest, 'constellation', { limit: 25 });
    expect(
      constellationHits.some(
        (h) => h.kind === 'WEB_ROUTE' && h.label === '/admin/cognition/constellation',
      ),
    ).toBe(true);

    const connectorHits = searchSpatialTopology(manifest, 'whatsapp', {
      kind: 'CONNECTOR',
      limit: 10,
    });
    expect(connectorHits.length).toBeGreaterThan(0);

    const toolHits = searchSpatialTopology(manifest, 'crm_create_contact', {
      kind: 'TOOL',
      limit: 5,
    });
    expect(toolHits[0]?.label).toBe('crm_create_contact');

    const modelHits = searchSpatialTopology(manifest, 'Invoice', {
      kind: 'PRISMA_MODEL',
      limit: 10,
    });
    expect(modelHits.some((h) => h.label === 'Invoice')).toBe(true);
  });

  it('builds the 6-layer omnidirectional constellation graph and traverses in, out, and both directions', () => {
    const graph = buildOmnidirectionalConstellationGraph(manifest);
    expect(graph.nodes.length).toBeGreaterThan(400);
    expect(graph.edges.length).toBeGreaterThan(400);
    expect(graph.layerCounts.MODULE).toBe(manifest.modules.length);
    expect(graph.layerCounts.TOOL).toBe(manifest.keyTools.length);
    expect(graph.layerCounts.CONNECTOR).toBe(manifest.connectors.length);
    expect(graph.layerCounts.ENGINE).toBe(manifest.engines.length);

    const both = getConstellationNeighborhood(graph, 'module:crm', {
      depth: 1,
      direction: 'both',
    });
    expect(both.incomingIds.length).toBeGreaterThan(0);
    expect(both.outgoingIds.length).toBeGreaterThan(0);

    const incomingOnly = getConstellationNeighborhood(graph, 'module:crm', {
      depth: 1,
      direction: 'in',
    });
    expect(incomingOnly.incomingIds.length).toBeGreaterThan(0);
    expect(incomingOnly.outgoingIds).toHaveLength(0);

    const outgoingOnly = getConstellationNeighborhood(graph, 'module:crm', {
      depth: 1,
      direction: 'out',
    });
    expect(outgoingOnly.outgoingIds.length).toBeGreaterThan(0);
    expect(outgoingOnly.incomingIds).toHaveLength(0);

    expect(() => getConstellationNeighborhood(graph, 'module:does-not-exist')).toThrow(
      /Unknown constellation node/i,
    );
  });

  it('computes O(V+E) reverse-dependency blast radius enriched with tools and connectors', () => {
    const byName = computeSpatialBlastRadius(manifest, 'crm');
    const byFile = computeSpatialBlastRadius(
      manifest,
      'apps/server/src/modules/crm/crm.service.ts',
    );
    expect(byFile.resolvedModule).toBe('crm');
    expect(byFile.directDependencies).toEqual(byName.directDependencies);
    expect(byFile.directDependents).toEqual(byName.directDependents);
    expect(byFile.transitiveDependents).toEqual(byName.transitiveDependents);
    expect(byName.relatedTools.length).toBeGreaterThan(0);
    expect(byName.relatedConnectors.length).toBeGreaterThan(0);

    expect(() => computeSpatialBlastRadius(manifest, 'nonexistent-module-xyz')).toThrow(
      /Unknown spatial module/i,
    );
  });

  it('projects non-empty STRUCTURAL + SPATIAL entities and real DEPENDS_ON edges (eliminating edgeCount=0)', () => {
    const projection = projectSpatialSelfModelEntities(manifest);
    expect(projection.structuralEntityCount).toBe(manifest.modules.length);
    expect(projection.spatialEntityCount).toBe(
      manifest.webRoutes.length + manifest.prismaModels.length,
    );
    expect(projection.edgeCount).toBeGreaterThan(0);
    expect(projection.edges.every((e) => e.dimension === 'SPATIAL')).toBe(true);
  });

  it('pins Dockerfile server and web runtime stages to compile and ship self-model artifacts', () => {
    const dockerfile = fs.readFileSync(path.join(repoRoot, 'Dockerfile'), 'utf8');
    expect(dockerfile).toContain('RUN node scripts/architecture/compile-spatial-topology.mjs');
    expect(dockerfile).toContain(
      'COPY --from=builder /app/packages/shared/self-model   ./packages/shared/self-model',
    );
    expect(dockerfile).toContain(
      'COPY --from=builder /app/packages/shared/self-model ./packages/shared/self-model',
    );
    expect(dockerfile).toContain(
      'COPY --from=builder /app/architecture/cca/CCA-REGISTRY.json        ./architecture/cca/CCA-REGISTRY.json',
    );
    expect(dockerfile).toContain(
      'COPY --from=builder /app/architecture/LIVING-MEMORY-GRAPH.json     ./architecture/LIVING-MEMORY-GRAPH.json',
    );
    expect(dockerfile).toContain(
      'COPY --from=builder /app/architecture/LIVING-MEMORY-BASELINE.json  ./architecture/LIVING-MEMORY-BASELINE.json',
    );
  });
});
