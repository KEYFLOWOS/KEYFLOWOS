"use client";

import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { Canvas, useFrame, type ThreeEvent } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { PHI, fibonacciSphereOffsets } from "@/lib/key-avatar/key-geometry-math";
import { prefersReducedMotionCached, useDisposeThree } from "@/lib/key-avatar/three-gpu-hygiene";
import type {
  ChamberModuleCluster,
  CodeNodeHealth,
  FounderChamberGraph,
} from "@/lib/founder-chamber/codebase-scanner";
import type {
  FullRepoGraphSummary,
  GalaxyId,
  SubgraphBlastRadiusResult,
} from "@/lib/founder-chamber/full-repo-graph-engine";

const HEALTH_COLORS: Record<CodeNodeHealth, string> = {
  healthy: "#14e6cc",
  warning: "#fbbf24",
  conflict: "#fb7185",
};

const prefersReducedMotion = prefersReducedMotionCached;

function OrganismScene({
  graph,
  visibleModules,
  selectedModuleId,
  onSelectModule,
  fullGraph,
  activeSubgraph,
  onSelectFile,
  churnByPath,
  dnaColorByPath,
  liveRipplePaths,
}: {
  graph: FounderChamberGraph;
  visibleModules: ChamberModuleCluster[];
  selectedModuleId: string | null;
  onSelectModule: (id: string) => void;
  fullGraph?: FullRepoGraphSummary | null;
  activeSubgraph?: SubgraphBlastRadiusResult | null;
  onSelectFile?: (relPath: string) => void;
  churnByPath?: Record<string, number> | null;
  dnaColorByPath?: Record<string, string> | null;
  liveRipplePaths?: readonly string[];
}) {
  const rootRef = useRef<THREE.Group | null>(null);
  const fileInstRef = useRef<THREE.InstancedMesh | null>(null);

  const isFullMode = Boolean(fullGraph && fullGraph.nodes.length > 0);

  // Mode A: 15-Pillar Cluster positions
  const modulePositions = useMemo(() => {
    const coords = fibonacciSphereOffsets(Math.max(1, visibleModules.length), 4.4);
    const map = new Map<string, readonly [number, number, number]>();
    visibleModules.forEach((m, i) => {
      map.set(m.id, coords[i] ?? [0, 0, 0]);
    });
    return map;
  }, [visibleModules]);

  // Mode B: 7 Domain Galaxy centers for 100% Full-Codebase 3,573+ star sphere
  const galaxyCenters = useMemo(() => {
    const gals = fullGraph?.galaxies ?? [];
    const coords = fibonacciSphereOffsets(Math.max(1, gals.length), 4.8);
    const map = new Map<GalaxyId, readonly [number, number, number]>();
    gals.forEach((g, i) => {
      map.set(g.id, coords[i] ?? [0, 0, 0]);
    });
    return map;
  }, [fullGraph]);

  // Subgraph highlight sets (O(1) lookup per star)
  const focusSets = useMemo(() => {
    if (!activeSubgraph) return null;
    return {
      origin: activeSubgraph.origin.id,
      upstream: new Set(activeSubgraph.upstreamCallers.map((u) => u.id)),
      downstream: new Set(activeSubgraph.downstreamDeps.map((d) => d.id)),
      reflex: new Set(activeSubgraph.reflexPeers.map((r) => r.id)),
      cycle: new Set(activeSubgraph.cyclePeers),
    };
  }, [activeSubgraph]);

  // Live evolution ripple set (recently mutated files + blast ripple)
  const rippleSet = useMemo(
    () => (liveRipplePaths && liveRipplePaths.length > 0 ? new Set(liveRipplePaths) : null),
    [liveRipplePaths],
  );

  // Compute deterministic 3D star coordinates + colors for 100% of files in 1 GPU InstancedMesh!
  const { fileStarInstances, starPosById } = useMemo(() => {
    const items: Array<{ id: string; pos: [number, number, number]; color: string; radius: number }> = [];
    const posMap = new Map<string, [number, number, number]>();

    if (isFullMode && fullGraph) {
      // Group nodes by galaxy so each galaxy forms a cohesive Fibonacci shell
      const byGal = new Map<GalaxyId, typeof fullGraph.nodes>();
      for (const n of fullGraph.nodes) {
        const list = byGal.get(n.g);
        if (list) list.push(n);
        else byGal.set(n.g, [n]);
      }

      for (const [gid, nodes] of byGal.entries()) {
        const center = galaxyCenters.get(gid) ?? [0, 0, 0];
        const offsets = fibonacciSphereOffsets(Math.max(1, nodes.length), 1.65);
        for (let i = 0; i < nodes.length; i += 1) {
          const n = nodes[i];
          const off = offsets[i] ?? [0, 0, 0];
          // Lakos level subtly expands radial shell from core outward
          const shellBoost = 0.72 + Math.min(0.55, n.lv * 0.045);
          const pos: [number, number, number] = [
            center[0] + off[0] * shellBoost,
            center[1] + off[1] * shellBoost,
            center[2] + off[2] * shellBoost,
          ];
          posMap.set(n.id, pos);

          let color = HEALTH_COLORS[n.h];
          let radius = n.cy
            ? 0.056
            : n.ks
              ? 0.052
              : n.rf > 0
                ? 0.044
                : n.h === "warning"
                  ? 0.036
                  : 0.026;

          // DNA Lineage overlay (colors every star by its Canonical DNA Gene strand)
          if (dnaColorByPath && !focusSets && !churnByPath) {
            const geneColor = dnaColorByPath[n.id];
            if (geneColor) {
              color = geneColor;
              radius = Math.max(radius, 0.044);
            } else {
              color = "#334155"; // Unmapped / outside canonical DNA
              radius = 0.018;
            }
          }

          // 4D Temporal Churn Heatmap overlay (Tornhill Churn × Complexity)
          if (churnByPath && !focusSets) {
            const score = churnByPath[n.id] ?? 0;
            if (score >= 60) {
              color = "#ff2e63"; // Hot crimson hotspot
              radius = 0.085;
            } else if (score >= 30) {
              color = "#ff9f1c"; // Warm amber churn
              radius = 0.062;
            } else if (score > 0) {
              color = "#38bdf8"; // Mild recent activity
              radius = 0.04;
            } else {
              color = "#1e293b"; // Cold/stable file
              radius = 0.018;
            }
          }

          if (rippleSet?.has(n.id)) {
            color = "#fef08a"; // Live Evolution Ripple Aura (mutated right now!)
            radius = Math.max(radius, 0.11);
          }

          if (focusSets) {
            if (n.id === focusSets.origin) {
              color = "#ff7a1a"; // Solar Ember (selected)
              radius = 0.145;
            } else if (focusSets.cycle.has(n.id)) {
              color = "#fb7185"; // Pulsing Rose (Tarjan SCC cycle peer)
              radius = 0.088;
            } else if (focusSets.reflex.has(n.id)) {
              color = "#a855f7"; // Ultraviolet (Reflex / EventBus peer)
              radius = 0.085;
            } else if (focusSets.upstream.has(n.id)) {
              color = "#22d3ee"; // Electric Cyan (Upstream caller)
              radius = 0.072;
            } else if (focusSets.downstream.has(n.id)) {
              color = "#fbbf24"; // Sovereign Gold (Downstream dependency)
              radius = 0.068;
            } else {
              color = "#1e293b"; // Dim unrelated stars in focus mode
              radius = 0.013;
            }
          }

          items.push({ id: n.id, pos, color, radius });
        }
      }
    } else {
      for (const mod of visibleModules) {
        const center = modulePositions.get(mod.id) ?? [0, 0, 0];
        const offsets = fibonacciSphereOffsets(Math.max(1, mod.files.length), 0.78);
        mod.files.forEach((f, idx) => {
          const off = offsets[idx] ?? [0, 0, 0];
          const pos: [number, number, number] = [
            center[0] + off[0],
            center[1] + off[1],
            center[2] + off[2],
          ];
          posMap.set(f.relPath, pos);
          items.push({
            id: f.relPath,
            pos,
            color: HEALTH_COLORS[f.health],
            radius: f.health === "conflict" ? 0.068 : f.health === "warning" ? 0.056 : 0.042,
          });
        });
      }
    }

    return { fileStarInstances: items, starPosById: posMap };
  }, [isFullMode, fullGraph, galaxyCenters, focusSets, churnByPath, dnaColorByPath, rippleSet, visibleModules, modulePositions]);

  useLayoutEffect(() => {
    const mesh = fileInstRef.current;
    if (!mesh || fileStarInstances.length === 0) return;
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    for (let i = 0; i < fileStarInstances.length; i += 1) {
      const item = fileStarInstances[i];
      dummy.position.set(item.pos[0], item.pos[1], item.pos[2]);
      dummy.scale.setScalar(item.radius);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      col.set(item.color);
      mesh.setColorAt(i, col);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [fileStarInstances]);

  // Vertex-colored 1-Draw-Call Dependency & Reflex Conduits
  const edgeGeometry = useMemo(() => {
    const pts: number[] = [];
    const cols: number[] = [];
    const c = new THREE.Color();

    const pushSeg = (
      a: readonly [number, number, number],
      b: readonly [number, number, number],
      hex: string,
    ) => {
      pts.push(a[0], a[1], a[2], b[0], b[1], b[2]);
      c.set(hex);
      cols.push(c.r, c.g, c.b, c.r, c.g, c.b);
    };

    if (isFullMode && activeSubgraph) {
      // Exact subgraph dependency & reflex edges
      for (const e of activeSubgraph.edges) {
        const a = starPosById.get(e.from);
        const b = starPosById.get(e.to);
        if (!a || !b) continue;
        const hex =
          e.kind === "reflex-event"
            ? "#a855f7"
            : e.to === activeSubgraph.origin.id
              ? "#22d3ee"
              : "#fbbf24";
        pushSeg(a, b, hex);
      }
    } else if (isFullMode && fullGraph) {
      // Inter-galaxy aggregated dependency conduits + spokes to KEY nucleus
      for (const ge of fullGraph.galaxyEdges.slice(0, 32)) {
        const a = galaxyCenters.get(ge.from);
        const b = galaxyCenters.get(ge.to);
        if (a && b) {
          pushSeg(a, b, ge.kind === "reflex-event" ? "#a855f7" : "#fbbf24");
        }
      }
      for (const g of fullGraph.galaxies) {
        const p = galaxyCenters.get(g.id);
        if (p) pushSeg([0, 0, 0], p, g.color);
      }
    } else {
      for (const edge of graph.edges) {
        const a = modulePositions.get(edge.fromModuleId);
        const b = modulePositions.get(edge.toModuleId);
        if (a && b) pushSeg(a, b, "#fbbf24");
      }
      for (const mod of visibleModules) {
        const p = modulePositions.get(mod.id);
        if (p) pushSeg([0, 0, 0], p, "#14e6cc");
      }
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    geom.setAttribute("color", new THREE.Float32BufferAttribute(cols, 3));
    return geom;
  }, [isFullMode, activeSubgraph, fullGraph, galaxyCenters, starPosById, graph.edges, modulePositions, visibleModules]);
  useDisposeThree([edgeGeometry]);

  // Organic living "heaving" breathing motion along golden ratio
  useFrame((clockState) => {
    if (!rootRef.current || prefersReducedMotion()) return;
    const t = clockState.clock.getElapsedTime();
    rootRef.current.rotation.y = t * (activeSubgraph ? 0.022 : 0.048);
    const heave = 1 + Math.sin(t * PHI * 0.65) * 0.015;
    rootRef.current.scale.setScalar(heave);
  });

  const handleStarClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (typeof e.instanceId === "number" && fileStarInstances[e.instanceId] && onSelectFile) {
      onSelectFile(fileStarInstances[e.instanceId].id);
    }
  };

  return (
    <group>
      <ambientLight intensity={0.45} />
      <pointLight position={[0, 0, 0]} intensity={2.6} color="#ff9b30" distance={16} />
      <pointLight position={[6, 5, 6]} intensity={1.1} color="#14e6cc" />

      <group ref={rootRef}>
        {/* Central KEY Sovereign Nucleus */}
        <group>
          <mesh>
            <icosahedronGeometry args={[0.56, 2]} />
            <meshStandardMaterial
              color="#050507"
              emissive="#f97316"
              emissiveIntensity={0.65}
              metalness={0.8}
              roughness={0.2}
            />
          </mesh>
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.92, 0.015, 10, 72]} />
            <meshBasicMaterial color="#f97316" transparent opacity={0.85} />
          </mesh>
          <mesh rotation={[Math.PI / 3, 0.6, 0]}>
            <torusGeometry args={[1.18, 0.011, 10, 72]} />
            <meshBasicMaterial color="#14e6cc" transparent opacity={0.68} />
          </mesh>
        </group>

        {/* Outer Geodesic Sovereign Containment Grid */}
        <mesh>
          <icosahedronGeometry args={[6.8, 2]} />
          <meshBasicMaterial color="#14e6cc" wireframe transparent opacity={0.045} />
        </mesh>

        {/* 1-Draw-Call Vertex-Colored Dependency & Reflex Conduits */}
        <lineSegments geometry={edgeGeometry}>
          <lineBasicMaterial
            vertexColors
            transparent
            opacity={activeSubgraph ? 0.72 : 0.24}
          />
        </lineSegments>

        {/* Galaxy Core Beacons (Full Mode) or Module Cluster Orbs (Pillar Mode) */}
        {isFullMode && fullGraph
          ? fullGraph.galaxies.map((gal) => {
              const pos = galaxyCenters.get(gal.id) ?? [0, 0, 0];
              return (
                <group key={gal.id} position={pos}>
                  <mesh>
                    <sphereGeometry args={[0.22, 16, 16]} />
                    <meshStandardMaterial
                      color="#0a0c12"
                      emissive={gal.color}
                      emissiveIntensity={activeSubgraph ? 0.55 : 1.5}
                      roughness={0.25}
                      metalness={0.4}
                      toneMapped={false}
                    />
                  </mesh>
                  <mesh rotation={[Math.PI / 2, 0, 0]}>
                    <torusGeometry args={[0.38, 0.011, 8, 36]} />
                    <meshBasicMaterial
                      color={gal.color}
                      transparent
                      opacity={activeSubgraph ? 0.22 : 0.62}
                    />
                  </mesh>
                </group>
              );
            })
          : visibleModules.map((mod) => {
              const pos = modulePositions.get(mod.id) ?? [0, 0, 0];
              const isSelected = selectedModuleId === mod.id;
              const col = HEALTH_COLORS[mod.health];
              const r = 0.24 + Math.min(0.18, mod.fileCount * 0.006);
              return (
                <group key={mod.id} position={pos}>
                  <mesh
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectModule(mod.id);
                    }}
                  >
                    <sphereGeometry args={[r * (isSelected ? 1.32 : 1.0), 18, 18]} />
                    <meshStandardMaterial
                      color="#0a0c12"
                      emissive={col}
                      emissiveIntensity={isSelected ? 2.4 : 1.35}
                      roughness={0.25}
                      metalness={0.4}
                      toneMapped={false}
                    />
                  </mesh>
                  <mesh rotation={[Math.PI / 2, 0, 0]}>
                    <torusGeometry args={[r * 1.65, isSelected ? 0.018 : 0.01, 8, 42]} />
                    <meshBasicMaterial color={col} transparent opacity={isSelected ? 0.95 : 0.52} />
                  </mesh>
                </group>
              );
            })}

        {/* 1-Draw-Call InstancedMesh of 100% of Repository File Stars (Clickable!) */}
        {fileStarInstances.length > 0 && (
          <instancedMesh
            key={fileStarInstances.length}
            ref={fileInstRef}
            args={[undefined, undefined, fileStarInstances.length]}
            onClick={handleStarClick}
          >
            <octahedronGeometry args={[1, 0]} />
            <meshBasicMaterial color="#ffffff" toneMapped={false} />
          </instancedMesh>
        )}
      </group>

      <OrbitControls
        enablePan={false}
        enableZoom
        enableRotate
        enableDamping
        dampingFactor={0.06}
        minDistance={3.2}
        maxDistance={18}
      />
    </group>
  );
}

export function FounderCodeOrganism3D({
  graph,
  visibleModules,
  selectedModuleId,
  onSelectModule,
  fullGraph,
  activeSubgraph,
  onSelectFile,
  churnByPath,
  dnaColorByPath,
  liveRipplePaths,
}: {
  graph: FounderChamberGraph;
  visibleModules: ChamberModuleCluster[];
  selectedModuleId: string | null;
  onSelectModule: (id: string) => void;
  fullGraph?: FullRepoGraphSummary | null;
  activeSubgraph?: SubgraphBlastRadiusResult | null;
  onSelectFile?: (relPath: string) => void;
  churnByPath?: Record<string, number> | null;
  dnaColorByPath?: Record<string, string> | null;
  liveRipplePaths?: readonly string[];
}) {
  const isCompactMobile = typeof window !== "undefined" && window.innerWidth < 768;
  return (
    <Canvas
      dpr={[1, isCompactMobile ? 1.25 : 1.6]}
      camera={{ position: [0, 2.4, 12.2], fov: 46 }}
      gl={{ alpha: true, antialias: true, powerPreference: "high-performance" }}
    >
      <OrganismScene
        graph={graph}
        visibleModules={visibleModules}
        selectedModuleId={selectedModuleId}
        onSelectModule={onSelectModule}
        fullGraph={fullGraph}
        activeSubgraph={activeSubgraph}
        onSelectFile={onSelectFile}
        churnByPath={churnByPath}
        dnaColorByPath={dnaColorByPath}
        liveRipplePaths={liveRipplePaths}
      />
    </Canvas>
  );
}
