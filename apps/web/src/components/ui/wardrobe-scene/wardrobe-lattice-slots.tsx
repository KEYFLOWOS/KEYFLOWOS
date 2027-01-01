"use client";

import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import type { KeyAvatarPaletteConfig } from "@/lib/key-avatar/key-avatar-config";
import type { LatticeVariantId } from "@/lib/key-avatar/key-avatar-wardrobe";
import {
  PENTERACT_5D_BRIDGE_EDGES,
  PENTERACT_INTERNAL_4CUBE_EDGES,
  PENTERACT_VERTS,
  cuboctahedralSpherePositions,
  projectVec5To3D,
  rotateVec5,
} from "@/lib/key-avatar/key-geometry-math";
import { LatticeStruts } from "../key-hologram-editions";
import { prefersReducedMotionCached, useDisposeThree } from "@/lib/key-avatar/three-gpu-hygiene";

const prefersReducedMotion = prefersReducedMotionCached;

/* ─────────────────────────── SLOT 2: DIMENSIONAL LATTICE ─────────────────────────── */

const UP_AXIS = new THREE.Vector3(0, 1, 0);

function LatticePenteract5D({
  palette,
  opacity,
  speed,
}: {
  palette: KeyAvatarPaletteConfig;
  opacity: number;
  speed: number;
}) {
  const innerRef = useRef<THREE.InstancedMesh | null>(null);
  const bridgeRef = useRef<THREE.InstancedMesh | null>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const aVec = useMemo(() => new THREE.Vector3(), []);
  const bVec = useMemo(() => new THREE.Vector3(), []);
  const mid = useMemo(() => new THREE.Vector3(), []);
  const dir = useMemo(() => new THREE.Vector3(), []);
  const quat = useMemo(() => new THREE.Quaternion(), []);

  useFrame((clockState) => {
    const t = prefersReducedMotion() ? 0.4 : clockState.clock.getElapsedTime() * 0.32 * speed;
    const projected = PENTERACT_VERTS.map((v) => {
      const r = rotateVec5(v, { xw: t * 0.85, yv: t * 0.62, zv: t * 0.45, wv: t * 0.31 });
      return projectVec5To3D(r, 0.86, 2.75, 2.55);
    });

    const writeEdges = (
      mesh: THREE.InstancedMesh | null,
      edges: readonly (readonly [number, number])[],
      radius: number,
    ) => {
      if (!mesh) return;
      for (let i = 0; i < edges.length; i += 1) {
        const [ia, ib] = edges[i];
        aVec.set(projected[ia][0], projected[ia][1], projected[ia][2]);
        bVec.set(projected[ib][0], projected[ib][1], projected[ib][2]);
        mid.addVectors(aVec, bVec).multiplyScalar(0.5);
        dir.subVectors(bVec, aVec);
        const len = dir.length();
        if (len < 1e-4) {
          dummy.scale.set(0, 0, 0);
        } else {
          dir.divideScalar(len);
          quat.setFromUnitVectors(UP_AXIS, dir);
          dummy.position.copy(mid);
          dummy.quaternion.copy(quat);
          dummy.scale.set(radius, len, radius);
        }
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    };

    writeEdges(innerRef.current, PENTERACT_INTERNAL_4CUBE_EDGES, 0.008);
    writeEdges(bridgeRef.current, PENTERACT_5D_BRIDGE_EDGES, 0.0055);
  });

  return (
    <group>
      <instancedMesh ref={innerRef} args={[undefined, undefined, PENTERACT_INTERNAL_4CUBE_EDGES.length]}>
        <cylinderGeometry args={[1, 1, 1, 6, 1]} />
        <meshStandardMaterial
          color={palette.core}
          emissive={palette.primary}
          emissiveIntensity={1.65}
          transparent
          opacity={opacity * 0.9}
          toneMapped={false}
        />
      </instancedMesh>
      <instancedMesh ref={bridgeRef} args={[undefined, undefined, PENTERACT_5D_BRIDGE_EDGES.length]}>
        <cylinderGeometry args={[1, 1, 1, 6, 1]} />
        <meshStandardMaterial
          color={palette.secondary}
          emissive={palette.secondary}
          emissiveIntensity={1.45}
          transparent
          opacity={opacity * 0.72}
          toneMapped={false}
        />
      </instancedMesh>
    </group>
  );
}

/**
 * Option A × Sovereign Aurora Geodesic Constellation Web:
 * Dual-layer faceted icosahedral geodesic lattice rendered via GPU InstancedMesh
 * hairline struts (graded smoothly between Solar Amber & Sovereign Teal) with
 * twinkling luminous star-vertex nodes and a whisper-thin Fresnel aurora sheen.
 */
function LatticeObsidianGeodesicWeb({
  palette,
  opacity,
  speed,
}: {
  palette: KeyAvatarPaletteConfig;
  opacity: number;
  speed: number;
}) {
  const outerGroupRef = useRef<THREE.Group | null>(null);
  const innerGroupRef = useRef<THREE.Group | null>(null);
  const outerStrutRef = useRef<THREE.InstancedMesh | null>(null);
  const innerStrutRef = useRef<THREE.InstancedMesh | null>(null);
  const nodeCoreRef = useRef<THREE.InstancedMesh | null>(null);
  const nodeHaloRef = useRef<THREE.InstancedMesh | null>(null);
  const shellMatRef = useRef<THREE.ShaderMaterial | null>(null);

  const geoData = useMemo(() => {
    const extractUnique = (radius: number, detail: number) => {
      const ico = new THREE.IcosahedronGeometry(radius, detail);
      const pos = ico.attributes.position;
      const vertMap = new Map<string, number>();
      const verts: THREE.Vector3[] = [];
      const triIndices: number[] = [];

      for (let i = 0; i < pos.count; i += 1) {
        const vx = pos.getX(i);
        const vy = pos.getY(i);
        const vz = pos.getZ(i);
        const key = `${Math.round(vx * 1000)},${Math.round(vy * 1000)},${Math.round(vz * 1000)}`;
        let idx = vertMap.get(key);
        if (idx === undefined) {
          idx = verts.length;
          vertMap.set(key, idx);
          verts.push(new THREE.Vector3(vx, vy, vz));
        }
        triIndices.push(idx);
      }

      const edgeSet = new Set<string>();
      const edges: [number, number][] = [];
      for (let i = 0; i < triIndices.length; i += 3) {
        const tri = [triIndices[i], triIndices[i + 1], triIndices[i + 2]];
        for (let k = 0; k < 3; k += 1) {
          const a = tri[k];
          const b = tri[(k + 1) % 3];
          const lo = Math.min(a, b);
          const hi = Math.max(a, b);
          const eKey = `${lo}-${hi}`;
          if (!edgeSet.has(eKey)) {
            edgeSet.add(eKey);
            edges.push([lo, hi]);
          }
        }
      }
      ico.dispose();
      return { verts, edges };
    };

    const outer = extractUnique(1.32, 1);
    const inner = extractUnique(1.02, 0);

    const auroraShellMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.FrontSide,
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: opacity },
        uPrimary: { value: new THREE.Color(palette.primary) },
        uSecondary: { value: new THREE.Color(palette.secondary) },
        uCore: { value: new THREE.Color(palette.core) },
      },
      vertexShader: `
        varying vec3 vNormalDir;
        varying vec3 vViewDir;
        varying vec3 vLocalPos;
        void main() {
          vLocalPos = position;
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vNormalDir = normalize(normalMatrix * normal);
          vViewDir = normalize(-mvPos.xyz);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        varying vec3 vNormalDir;
        varying vec3 vViewDir;
        varying vec3 vLocalPos;
        uniform float uTime;
        uniform float uOpacity;
        uniform vec3 uPrimary;
        uniform vec3 uSecondary;
        uniform vec3 uCore;
        void main() {
          float ndv = clamp(dot(normalize(vNormalDir), normalize(vViewDir)), 0.0, 1.0);
          float fresnel = pow(1.0 - ndv, 3.2);
          float diag = clamp((vLocalPos.x * 0.55 + vLocalPos.y * 0.65) * 0.55 + 0.5, 0.0, 1.0);
          float wave = 0.5 + 0.5 * sin(vLocalPos.y * 2.4 - uTime * 0.9 + vLocalPos.x * 1.6);
          vec3 col = mix(uSecondary, uPrimary, smoothstep(0.22, 0.82, diag * 0.72 + wave * 0.28));
          col = mix(col, uCore, fresnel * 0.35);
          gl_FragColor = vec4(col, fresnel * 0.22 * uOpacity);
        }
      `,
    });

    return { outer, inner, auroraShellMat };
  }, [opacity, palette.core, palette.primary, palette.secondary]);
  useDisposeThree([geoData.auroraShellMat]);

  useLayoutEffect(() => {
    const dummy = new THREE.Object3D();
    const mid = new THREE.Vector3();
    const dir = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const colAmber = new THREE.Color(palette.primary);
    const colGold = new THREE.Color(palette.core);
    const colTeal = new THREE.Color(palette.secondary);
    const colIvory = new THREE.Color(palette.ivory);
    const tmpCol = new THREE.Color();

    const populateStruts = (
      mesh: THREE.InstancedMesh | null,
      verts: THREE.Vector3[],
      edges: [number, number][],
      radius: number,
    ) => {
      if (!mesh) return;
      for (let i = 0; i < edges.length; i += 1) {
        const [ia, ib] = edges[i];
        const a = verts[ia];
        const b = verts[ib];
        mid.addVectors(a, b).multiplyScalar(0.5);
        dir.subVectors(b, a);
        const len = dir.length();
        dir.divideScalar(Math.max(1e-4, len));
        quat.setFromUnitVectors(UP_AXIS, dir);
        dummy.position.copy(mid);
        dummy.quaternion.copy(quat);
        dummy.scale.set(radius, len, radius);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);

        // Diagonal Option A × Aurora color flow: warm amber-gold top-left & bottom-right, sovereign teal flanks
        const diagScore = (mid.y * 0.65 - mid.x * 0.58) / 1.45;
        const mixFactor = Math.max(0, Math.min(1, diagScore * 0.65 + 0.5));
        if (Math.abs(mid.y) > 0.85 || mid.x * mid.y < -0.25) {
          tmpCol.copy(colAmber).lerp(colGold, 0.35);
        } else {
          tmpCol.copy(colTeal).lerp(colAmber, mixFactor * 0.55);
        }
        mesh.setColorAt(i, tmpCol);
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    };

    populateStruts(outerStrutRef.current, geoData.outer.verts, geoData.outer.edges, 0.0085);
    populateStruts(innerStrutRef.current, geoData.inner.verts, geoData.inner.edges, 0.0045);

    const coreMesh = nodeCoreRef.current;
    const haloMesh = nodeHaloRef.current;
    if (coreMesh && haloMesh) {
      for (let i = 0; i < geoData.outer.verts.length; i += 1) {
        const v = geoData.outer.verts[i];
        dummy.position.copy(v);
        dummy.rotation.set(0, 0, 0);
        const isWarmNode = v.y > 0.55 || (v.x > 0.35 && v.y < -0.25);
        const starScale = isWarmNode ? 0.036 : 0.03;
        dummy.scale.setScalar(starScale);
        dummy.updateMatrix();
        coreMesh.setMatrixAt(i, dummy.matrix);
        tmpCol.copy(isWarmNode ? colGold : colTeal).lerp(colIvory, 0.45);
        coreMesh.setColorAt(i, tmpCol);

        dummy.scale.setScalar(starScale * 2.45);
        dummy.updateMatrix();
        haloMesh.setMatrixAt(i, dummy.matrix);
        haloMesh.setColorAt(i, isWarmNode ? colAmber : colTeal);
      }
      coreMesh.instanceMatrix.needsUpdate = true;
      if (coreMesh.instanceColor) coreMesh.instanceColor.needsUpdate = true;
      haloMesh.instanceMatrix.needsUpdate = true;
      if (haloMesh.instanceColor) haloMesh.instanceColor.needsUpdate = true;
    }
  }, [geoData, palette.core, palette.ivory, palette.primary, palette.secondary]);

  useFrame((clockState) => {
    if (prefersReducedMotion()) return;
    const t = clockState.clock.getElapsedTime() * speed;
    if (outerGroupRef.current) {
      outerGroupRef.current.rotation.y = t * 0.14;
      outerGroupRef.current.rotation.x = Math.sin(t * 0.18) * 0.14;
      outerGroupRef.current.rotation.z = Math.cos(t * 0.12) * 0.06;
    }
    if (innerGroupRef.current) {
      innerGroupRef.current.rotation.y = -t * 0.1;
      innerGroupRef.current.rotation.x = -Math.sin(t * 0.15) * 0.1;
    }
    if (shellMatRef.current) {
      shellMatRef.current.uniforms.uTime.value = t;
    }
  });

  return (
    <group>
      {/* Outer faceted geodesic wireframe + sparkling star-vertex nodes + whisper aurora rim */}
      <group ref={outerGroupRef}>
        <instancedMesh ref={outerStrutRef} args={[undefined, undefined, geoData.outer.edges.length]}>
          <cylinderGeometry args={[1, 1, 1, 6, 1]} />
          <meshBasicMaterial
            color="#ffffff"
            transparent
            opacity={opacity * 0.86}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            toneMapped={false}
          />
        </instancedMesh>

        {/* Bright crisp star-vertex cores */}
        <instancedMesh ref={nodeCoreRef} args={[undefined, undefined, geoData.outer.verts.length]}>
          <octahedronGeometry args={[1, 0]} />
          <meshBasicMaterial
            color="#ffffff"
            transparent
            opacity={opacity}
            toneMapped={false}
          />
        </instancedMesh>

        {/* Soft luminous star halos */}
        <instancedMesh ref={nodeHaloRef} args={[undefined, undefined, geoData.outer.verts.length]}>
          <sphereGeometry args={[1, 10, 10]} />
          <meshBasicMaterial
            color="#ffffff"
            transparent
            opacity={opacity * 0.34}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            toneMapped={false}
          />
        </instancedMesh>

        {/* Ultra-subtle Sovereign Aurora Fresnel edge sheen */}
        <mesh>
          <icosahedronGeometry args={[1.315, 1]} />
          <primitive object={geoData.auroraShellMat} ref={shellMatRef} attach="material" />
        </mesh>
      </group>

      {/* Subtle counter-rotating inner geodesic depth web */}
      <group ref={innerGroupRef}>
        <instancedMesh ref={innerStrutRef} args={[undefined, undefined, geoData.inner.edges.length]}>
          <cylinderGeometry args={[1, 1, 1, 5, 1]} />
          <meshBasicMaterial
            color="#ffffff"
            transparent
            opacity={opacity * 0.32}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            toneMapped={false}
          />
        </instancedMesh>
      </group>
    </group>
  );
}

export function LatticeSlotContent({
  variant,
  palette,
  opacity,
  speed,
}: {
  variant: LatticeVariantId;
  palette: KeyAvatarPaletteConfig;
  opacity: number;
  speed: number;
}) {
  const spinRef = useRef<THREE.Group | null>(null);

  const cuboctaEdges = useMemo(() => {
    const pts = cuboctahedralSpherePositions(1.22).map(([x, y, z]) => new THREE.Vector3(x, y, z));
    const edges: [THREE.Vector3, THREE.Vector3][] = [];
    for (let i = 0; i < pts.length; i += 1) {
      for (let j = i + 1; j < pts.length; j += 1) {
        if (pts[i].distanceTo(pts[j]) <= 1.32) edges.push([pts[i], pts[j]]);
      }
    }
    return edges;
  }, []);

  const metatronEdges = useMemo(() => {
    const centers = cuboctahedralSpherePositions(1.18).map(([x, y, z]) => new THREE.Vector3(x, y, z));
    const edges: [THREE.Vector3, THREE.Vector3][] = [];
    for (let i = 0; i < centers.length; i += 1) {
      for (let j = i + 1; j < centers.length; j += 1) {
        if (i === 0 || j === 0 || centers[i].distanceTo(centers[j]) < 1.9) {
          edges.push([centers[i], centers[j]]);
        }
      }
    }
    return edges;
  }, []);

  const seedAngles = useMemo(() => Array.from({ length: 12 }, (_, i) => (i * Math.PI) / 6), []);

  useFrame((clockState) => {
    if (!spinRef.current || prefersReducedMotion()) return;
    const t = clockState.clock.getElapsedTime() * speed;
    spinRef.current.rotation.y = t * 0.16;
    spinRef.current.rotation.z = Math.sin(t * 0.2) * 0.08;
  });

  if (variant === "obsidian-geodesic-web") {
    return <LatticeObsidianGeodesicWeb palette={palette} opacity={opacity} speed={speed} />;
  }

  if (variant === "penteract-5d") {
    return <LatticePenteract5D palette={palette} opacity={opacity} speed={speed} />;
  }

  if (variant === "flower-of-life-19") {
    const r = 0.42;
    const offsets: [number, number][] = [[0, 0]];
    for (let i = 0; i < 6; i += 1) {
      const a = (i * Math.PI) / 3;
      offsets.push([Math.cos(a) * r, Math.sin(a) * r]);
      offsets.push([Math.cos(a) * r * 2, Math.sin(a) * r * 2]);
      const a2 = a + Math.PI / 6;
      offsets.push([Math.cos(a2) * r * Math.sqrt(3), Math.sin(a2) * r * Math.sqrt(3)]);
    }
    return (
      <group ref={spinRef}>
        {offsets.map(([x, y], idx) => (
          <mesh key={idx} position={[x, y, 0]}>
            <torusGeometry args={[r, 0.006, 6, 42]} />
            <meshBasicMaterial
              color={idx === 0 ? palette.ivory : idx % 2 === 0 ? palette.primary : palette.secondary}
              transparent
              opacity={opacity * 0.8}
              toneMapped={false}
            />
          </mesh>
        ))}
      </group>
    );
  }

  if (variant === "dna-double-helix") {
    const rungs = Array.from({ length: 14 }, (_, i) => {
      const u = (i / 13) * 2 - 1;
      const angle = u * Math.PI * 2.2;
      return { y: u * 1.35, angle };
    });
    return (
      <group ref={spinRef}>
        {rungs.map((r, i) => (
          <group key={i} position={[0, r.y, 0]} rotation={[0, r.angle, 0]}>
            <mesh rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[0.008, 0.008, 0.92, 6]} />
              <meshBasicMaterial color={i % 2 === 0 ? palette.core : palette.secondary} transparent opacity={opacity * 0.72} toneMapped={false} />
            </mesh>
            <mesh position={[0.46, 0, 0]}>
              <sphereGeometry args={[0.036, 10, 10]} />
              <meshBasicMaterial color={palette.primary} transparent opacity={opacity} toneMapped={false} />
            </mesh>
            <mesh position={[-0.46, 0, 0]}>
              <sphereGeometry args={[0.036, 10, 10]} />
              <meshBasicMaterial color={palette.secondary} transparent opacity={opacity} toneMapped={false} />
            </mesh>
          </group>
        ))}
      </group>
    );
  }

  if (variant === "sri-meru-yantra") {
    const tiers = [0.68, 0.82, 0.96, 1.1, 1.24, 1.38];
    return (
      <group ref={spinRef}>
        {tiers.map((r, i) => (
          <mesh key={i} position={[0, 0, (i - 2.5) * 0.06]} rotation={[0, 0, i % 2 === 0 ? Math.PI / 2 : -Math.PI / 2]}>
            <torusGeometry args={[r, 0.007, 6, 3]} />
            <meshStandardMaterial
              color={i % 2 === 0 ? palette.primary : palette.secondary}
              emissive={i % 2 === 0 ? palette.primary : palette.secondary}
              emissiveIntensity={1.75}
              transparent
              opacity={opacity}
              toneMapped={false}
            />
          </mesh>
        ))}
      </group>
    );
  }

  if (variant === "vector-equilibrium-64") {
    return (
      <group ref={spinRef}>
        <LatticeStruts edges={cuboctaEdges} radius={0.007} color={palette.primary} opacity={opacity * 0.88} />
      </group>
    );
  }

  if (variant === "metatron-platonic") {
    return (
      <group ref={spinRef}>
        <LatticeStruts edges={metatronEdges} radius={0.0055} color={palette.secondary} opacity={opacity * 0.72} />
        <mesh>
          <icosahedronGeometry args={[0.92, 0]} />
          <meshStandardMaterial
            color={palette.primary}
            emissive={palette.primary}
            emissiveIntensity={1.6}
            wireframe
            transparent
            opacity={opacity * 0.85}
            toneMapped={false}
          />
        </mesh>
      </group>
    );
  }

  if (variant === "seed-of-life-12") {
    return (
      <group ref={spinRef}>
        {seedAngles.map((a, idx) => (
          <mesh key={idx} rotation={[a * 0.5, a, 0]}>
            <torusGeometry args={[1.05, 0.0055, 8, 72]} />
            <meshStandardMaterial
              color={idx % 2 === 0 ? palette.primary : palette.secondary}
              emissive={idx % 2 === 0 ? palette.primary : palette.secondary}
              emissiveIntensity={1.55}
              transparent
              opacity={opacity * 0.78}
              toneMapped={false}
            />
          </mesh>
        ))}
      </group>
    );
  }

  return null;
}
