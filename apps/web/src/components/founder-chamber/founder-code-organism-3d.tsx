"use client";

import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { Canvas, useFrame } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { WebGLRecoveryHandler } from "@/components/ui/webgl-resilience";
import { fibonacciSphereOffsets, PHI } from "@/lib/key-avatar/key-geometry-math";
import type {
  ChamberModuleCluster,
  CodeNodeHealth,
  FounderChamberGraph,
} from "@/lib/founder-chamber/codebase-scanner";

const HEALTH_COLORS: Record<CodeNodeHealth, string> = {
  healthy: "#14e6cc",
  warning: "#f97316",
  conflict: "#f43f5e",
};

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function OrganismScene({
  graph,
  visibleModules,
  selectedModuleId,
  onSelectModule,
}: {
  graph: FounderChamberGraph;
  visibleModules: ChamberModuleCluster[];
  selectedModuleId: string | null;
  onSelectModule: (id: string) => void;
}) {
  const rootRef = useRef<THREE.Group | null>(null);
  const fileInstRef = useRef<THREE.InstancedMesh | null>(null);

  const modulePositions = useMemo(() => {
    const coords = fibonacciSphereOffsets(Math.max(1, visibleModules.length), 4.4);
    const map = new Map<string, readonly [number, number, number]>();
    visibleModules.forEach((m, i) => {
      map.set(m.id, coords[i] ?? [0, 0, 0]);
    });
    return map;
  }, [visibleModules]);

  // Flatten all visible file stars into 1 GPU InstancedMesh draw call!
  const fileStarInstances = useMemo(() => {
    const items: Array<{ pos: [number, number, number]; color: string; radius: number }> = [];
    for (const mod of visibleModules) {
      const center = modulePositions.get(mod.id) ?? [0, 0, 0];
      const offsets = fibonacciSphereOffsets(Math.max(1, mod.files.length), 0.78);
      mod.files.forEach((f, idx) => {
        const off = offsets[idx] ?? [0, 0, 0];
        items.push({
          pos: [center[0] + off[0], center[1] + off[1], center[2] + off[2]],
          color: HEALTH_COLORS[f.health],
          radius: f.health === "conflict" ? 0.068 : f.health === "warning" ? 0.056 : 0.042,
        });
      });
    }
    return items;
  }, [visibleModules, modulePositions]);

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

  // Real inter-module I/O dependency conduits in 1 LineSegments draw call!
  const edgeGeometry = useMemo(() => {
    const pts: number[] = [];
    for (const edge of graph.edges) {
      const a = modulePositions.get(edge.fromModuleId);
      const b = modulePositions.get(edge.toModuleId);
      if (a && b) {
        pts.push(a[0], a[1], a[2], b[0], b[1], b[2]);
      }
    }
    // Also connect every visible module back to the central KEY nucleus (0,0,0)
    for (const mod of visibleModules) {
      const p = modulePositions.get(mod.id);
      if (p) pts.push(0, 0, 0, p[0], p[1], p[2]);
    }
    const geom = new THREE.BufferGeometry();
    geom.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    return geom;
  }, [graph.edges, modulePositions, visibleModules]);

  // Organic living "heaving" breathing motion along golden ratio
  useFrame((clockState) => {
    if (!rootRef.current || prefersReducedMotion()) return;
    const t = clockState.clock.getElapsedTime();
    rootRef.current.rotation.y = t * 0.055;
    const heave = 1 + Math.sin(t * PHI * 0.65) * 0.018;
    rootRef.current.scale.setScalar(heave);
  });

  return (
    <group>
      <ambientLight intensity={0.45} />
      <pointLight position={[0, 0, 0]} intensity={2.6} color="#ff9b30" distance={14} />
      <pointLight position={[5, 4, 5]} intensity={1.1} color="#14e6cc" />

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
          <icosahedronGeometry args={[5.4, 2]} />
          <meshBasicMaterial color="#14e6cc" wireframe transparent opacity={0.05} />
        </mesh>

        {/* 1-Draw-Call Dependency Conduits */}
        <lineSegments geometry={edgeGeometry}>
          <lineBasicMaterial color="#fbbf24" transparent opacity={0.22} />
        </lineSegments>

        {/* Interactive Module Cluster Orbs */}
        {visibleModules.map((mod) => {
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

        {/* 1-Draw-Call InstancedMesh of ALL Real Repository File Stars */}
        {fileStarInstances.length > 0 && (
          <instancedMesh
            key={fileStarInstances.length}
            ref={fileInstRef}
            args={[undefined, undefined, fileStarInstances.length]}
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
        maxDistance={15}
      />
    </group>
  );
}

export function FounderCodeOrganism3D({
  graph,
  visibleModules,
  selectedModuleId,
  onSelectModule,
}: {
  graph: FounderChamberGraph;
  visibleModules: ChamberModuleCluster[];
  selectedModuleId: string | null;
  onSelectModule: (id: string) => void;
}) {
  const isCompactMobile = typeof window !== "undefined" && window.innerWidth < 768;
  return (
    <Canvas
      dpr={[1, isCompactMobile ? 1.25 : 1.6]}
      camera={{ position: [0, 2.2, 10.2], fov: 46 }}
      gl={{ alpha: true, antialias: true, powerPreference: "high-performance" }}
    >
      <WebGLRecoveryHandler />
      <OrganismScene
        graph={graph}
        visibleModules={visibleModules}
        selectedModuleId={selectedModuleId}
        onSelectModule={onSelectModule}
      />
    </Canvas>
  );
}
