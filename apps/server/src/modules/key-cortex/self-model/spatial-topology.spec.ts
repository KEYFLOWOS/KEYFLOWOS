import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import {
  SPATIAL_TOPOLOGY_SCHEMA,
  buildOmnidirectionalConstellationGraph,
  computeSpatialBlastRadius,
  computeSpatialManifestHash,
  findSpatialFileByPath,
  getConstellationNeighborhood,
  getSpatialFolderTree,
  parseSpatialTopologyManifest,
  project3DConstellationPositions,
  projectSpatialSelfModelEntities,
  searchSpatialTopology,
  synthesizeSpatialContext,
} from '@keyflow/shared';
import { KeySelfModelDiscoveryService } from './key-self-model-discovery.service';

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
        path.join(dir, 'architecture', 'self-model', 'SPATIAL-TOPOLOGY-MANIFEST.json'),
      )
    ) {
      return dir;
    }
  }
  throw new Error('Could not locate repo root containing SPATIAL-TOPOLOGY-MANIFEST.json');
}

describe('SPATIAL-01 / SPATIAL-02B / SYNTH-01: 3D Omnidirectional Spatial Atlas & Synthesis Engine', () => {
  const repoRoot = resolveRepoRoot();
  const manifestPath = path.join(
    repoRoot,
    'architecture',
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

  it('extracts file-level code outlines, symbols, imports, and constitutional clause bindings', () => {
    const file = findSpatialFileByPath(
      manifest,
      'packages/shared/src/self-model/spatial-topology.ts',
    );
    expect(file).not.toBeNull();
    expect(file?.symbols?.some((s) => s.name === 'project3DConstellationPositions')).toBe(true);
    expect(file?.codeLayout).toContain('export ');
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

  it('builds the 6-layer omnidirectional graph, traverses in/out/both, and projects 3D spherical coordinates', () => {
    const graph = buildOmnidirectionalConstellationGraph(manifest);
    expect(graph.nodes.length).toBeGreaterThan(400);
    expect(graph.edges.length).toBeGreaterThan(400);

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

    const ptsA = project3DConstellationPositions(both.nodes, both.centerId, both.distances, {
      yaw: 0.2,
      pitch: 0.2,
      zoom: 1,
    });
    const ptsB = project3DConstellationPositions(both.nodes, both.centerId, both.distances, {
      yaw: 1.4,
      pitch: -0.3,
      zoom: 1,
    });
    expect(ptsA).toHaveLength(both.nodes.length);
    // Painter's algorithm sorted back-to-front by depthZ
    for (let i = 1; i < ptsA.length; i++) {
      expect(ptsA[i].depthZ).toBeGreaterThanOrEqual(ptsA[i - 1].depthZ);
    }
    // Orbiting camera actually moves projected non-center stars
    const nonCenterA = ptsA.find((p) => p.id !== both.centerId);
    const nonCenterB = ptsB.find((p) => p.id === nonCenterA?.id);
    expect(nonCenterA?.screenX).not.toBeCloseTo(nonCenterB?.screenX ?? 0, 1);

    expect(() => getConstellationNeighborhood(graph, 'module:does-not-exist')).toThrow(
      /Unknown constellation node/i,
    );
  });

  it('produces identical SHA-256 SYNTH-01 context dossiers via shared engine and CLI', () => {
    const d1 = synthesizeSpatialContext(manifest, 'crm');
    const d2 = synthesizeSpatialContext(manifest, 'crm');
    expect(d1.synthesisHash).toBe(d2.synthesisHash);
    expect(d1.resolvedModule).toBe('crm');
    expect(d1.matchingFiles.length).toBeGreaterThan(5);
    expect(d1.matchingTools.length).toBeGreaterThan(0);

    const cliOut = execFileSync(
      process.execPath,
      [path.join(repoRoot, 'scripts/architecture/synthesize-context.mjs'), 'crm', '--json'],
      { cwd: repoRoot, encoding: 'utf8' },
    );
    const parsedCli = JSON.parse(cliOut) as {
      schema: string;
      resolvedModule: string;
      synthesisHash: string;
      counts: { files: number; tools: number };
    };
    expect(parsedCli.schema).toBe('keyflowos.prebuild-synthesis.v1');
    expect(parsedCli.resolvedModule).toBe('crm');
    expect(parsedCli.synthesisHash).toMatch(/^[0-9a-f]{64}$/);
    expect(parsedCli.counts.files).toBeGreaterThan(5);
    expect(parsedCli.counts.tools).toBeGreaterThan(0);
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
      'COPY --from=builder /app/architecture/self-model                   ./architecture/self-model',
    );
    expect(dockerfile).toContain(
      'COPY --from=builder /app/architecture/self-model ./architecture/self-model',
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

  describe('SPATIAL-01C: KeySelfModelDiscoveryService compiled-container manifest fallback', () => {
    it('loads STRUCTURAL and SPATIAL facets from SHA-256 verified SPATIAL-TOPOLOGY-MANIFEST.json when apps/server/src/modules is absent', async () => {
      const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'spatial-01c-prod-'));
      try {
        const selfModelDir = path.join(tmpRoot, 'architecture', 'self-model');
        fs.mkdirSync(selfModelDir, { recursive: true });
        fs.copyFileSync(manifestPath, path.join(selfModelDir, 'SPATIAL-TOPOLOGY-MANIFEST.json'));

        const discovery = new KeySelfModelDiscoveryService(undefined, undefined);
        const { snapshotDraft } = await discovery.discover({
          commitSha: 'spatial-01c-test',
          createdBy: 'unit-test',
          repoRoot: tmpRoot,
        });

        const structural = snapshotDraft.facets.STRUCTURAL;
        const spatial = snapshotDraft.facets.SPATIAL;
        expect(structural.status).toBe('available');
        expect(spatial.status).toBe('available');
        if (structural.status !== 'available' || spatial.status !== 'available') {
          throw new Error('Expected STRUCTURAL and SPATIAL facets to be available');
        }
        expect(structural.entityCount).toBe(manifest.modules.length);
        expect(structural.edgeCount).toBeGreaterThan(0);
        expect(spatial.entityCount).toBe(
          manifest.webRoutes.length + manifest.prismaModels.length,
        );
        expect(spatial.edgeCount).toBeGreaterThan(0);
        expect(snapshotDraft.unavailableFacets).not.toContain('STRUCTURAL');
        expect(snapshotDraft.unavailableFacets).not.toContain('SPATIAL');
        expect(snapshotDraft.edges.some((e) => e.relationType === 'DEPENDS_ON')).toBe(true);

        const moduleClaim = snapshotDraft.epistemicClaims.find(
          (c) => c.subjectKey === 'platform:modules' && c.predicate === 'module_count',
        );
        expect(moduleClaim?.truthValue).toBe('TRUE');
        expect(moduleClaim?.claimedValue).toBe(manifest.modules.length);
        expect(moduleClaim?.provenanceUri).toBe(
          'file://architecture/self-model/SPATIAL-TOPOLOGY-MANIFEST.json',
        );
        expect(moduleClaim?.provenanceHash).toBe(manifest.contentHash);
      } finally {
        fs.rmSync(tmpRoot, { recursive: true, force: true });
      }
    });

    it('negative control (D-141): marks STRUCTURAL and SPATIAL unavailable when both modules dir and manifest are missing', async () => {
      const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'spatial-01c-missing-'));
      try {
        const discovery = new KeySelfModelDiscoveryService(undefined, undefined);
        const { snapshotDraft } = await discovery.discover({
          commitSha: 'spatial-01c-missing',
          createdBy: 'unit-test',
          repoRoot: tmpRoot,
        });

        expect(snapshotDraft.facets.STRUCTURAL.status).toBe('unavailable');
        expect(snapshotDraft.facets.SPATIAL.status).toBe('unavailable');
        expect(snapshotDraft.unavailableFacets).toContain('STRUCTURAL');
        expect(snapshotDraft.unavailableFacets).toContain('SPATIAL');
      } finally {
        fs.rmSync(tmpRoot, { recursive: true, force: true });
      }
    });

    it('negative control (D-141): fails closed and marks STRUCTURAL and SPATIAL unavailable when manifest contentHash is tampered', async () => {
      const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'spatial-01c-tampered-'));
      try {
        const selfModelDir = path.join(tmpRoot, 'architecture', 'self-model');
        fs.mkdirSync(selfModelDir, { recursive: true });
        fs.writeFileSync(
          path.join(selfModelDir, 'SPATIAL-TOPOLOGY-MANIFEST.json'),
          JSON.stringify({ ...manifest, contentHash: '0'.repeat(64) }),
          'utf8',
        );

        const discovery = new KeySelfModelDiscoveryService(undefined, undefined);
        const { snapshotDraft } = await discovery.discover({
          commitSha: 'spatial-01c-tampered',
          createdBy: 'unit-test',
          repoRoot: tmpRoot,
        });

        expect(snapshotDraft.facets.STRUCTURAL.status).toBe('unavailable');
        expect(snapshotDraft.facets.SPATIAL.status).toBe('unavailable');
        expect(snapshotDraft.unavailableFacets).toContain('STRUCTURAL');
        expect(snapshotDraft.unavailableFacets).toContain('SPATIAL');
      } finally {
        fs.rmSync(tmpRoot, { recursive: true, force: true });
      }
    });
  });
});
