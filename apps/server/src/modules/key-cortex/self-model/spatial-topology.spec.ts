import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  SPATIAL_TOPOLOGY_SCHEMA,
  computeSpatialBlastRadius,
  computeSpatialManifestHash,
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

describe('SPATIAL-01A: Deterministic Monorepo Spatial Topology Self-Model', () => {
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

  it('parses the checked-in manifest with valid SHA-256 structural integrity', () => {
    expect(manifest.schema).toBe(SPATIAL_TOPOLOGY_SCHEMA);
    expect(manifest.contentHash).toMatch(/^[0-9a-f]{64}$/);
    const recomputed = computeSpatialManifestHash({
      schema: manifest.schema,
      summary: manifest.summary,
      graphMetrics: manifest.graphMetrics,
      modules: manifest.modules,
      webRoutes: manifest.webRoutes,
      prismaModels: manifest.prismaModels,
      folders: manifest.folders,
    });
    expect(recomputed).toBe(manifest.contentHash);
    expect(manifest.summary.folderCount).toBeGreaterThan(50);
    expect(manifest.summary.fileCount).toBeGreaterThan(500);
    expect(manifest.summary.moduleCount).toBeGreaterThan(40);
    expect(manifest.summary.moduleEdgeCount).toBeGreaterThan(0);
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

  it('searches across modules, UI routes, Prisma models, folders, and files deterministically', () => {
    const cognitionHits = searchSpatialTopology(manifest, 'cognition', { limit: 25 });
    expect(cognitionHits.some((h) => h.kind === 'WEB_ROUTE' && h.label.includes('/cognition'))).toBe(
      true,
    );

    const modelHits = searchSpatialTopology(manifest, 'Invoice', {
      kind: 'PRISMA_MODEL',
      limit: 10,
    });
    expect(modelHits.some((h) => h.label === 'Invoice')).toBe(true);

    const moduleHits = searchSpatialTopology(manifest, 'key-cortex', {
      kind: 'MODULE',
      limit: 5,
    });
    expect(moduleHits[0]?.label).toBe('key-cortex');
  });

  it('computes O(V+E) reverse-dependency blast radius from module name or file path', () => {
    const byName = computeSpatialBlastRadius(manifest, 'crm');
    const byFile = computeSpatialBlastRadius(
      manifest,
      'apps/server/src/modules/crm/crm.service.ts',
    );
    expect(byFile.resolvedModule).toBe('crm');
    expect(byFile.directDependencies).toEqual(byName.directDependencies);
    expect(byFile.directDependents).toEqual(byName.directDependents);
    expect(byFile.transitiveDependents).toEqual(byName.transitiveDependents);
    expect(byName.transitiveDependentCount).toBe(byName.transitiveDependents.length);
    expect(byName.directDependencies.length + byName.directDependents.length).toBeGreaterThan(0);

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
    expect(projection.entities.some((e) => e.entityType === 'UI_SURFACE')).toBe(true);
    expect(projection.entities.some((e) => e.entityType === 'PRISMA_MODEL')).toBe(true);
  });

  it('pins Dockerfile server runtime stage to compile and copy spatial, CCA, and living-memory artifacts', () => {
    const dockerfile = fs.readFileSync(path.join(repoRoot, 'Dockerfile'), 'utf8');
    expect(dockerfile).toContain('RUN node scripts/architecture/compile-spatial-topology.mjs');
    expect(dockerfile).toContain(
      'COPY --from=builder /app/packages/shared/self-model   ./packages/shared/self-model',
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
