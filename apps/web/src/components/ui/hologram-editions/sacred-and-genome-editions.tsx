"use client";

import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { prefersReducedMotionCached, useDisposeThree } from "@/lib/key-avatar/three-gpu-hygiene";
import {
  PHI,
  cuboctahedralSpherePositions,
} from "@/lib/key-avatar/key-geometry-math";
import {
  buildInfallingToroidalStreamGeometry,
  createInfallingMagneticStreamMaterial,
  createGlassAuroraFieldMaterial,
} from "./keyhole-and-stream-shaders";
import {
  LatticeStruts,
  RevolvedKeyholeCore,
  SculptedKeyholeCore,
  type ExtendedEditionProps,
} from "./edition-primitives";

const prefersReducedMotion = prefersReducedMotionCached;

/**
 * V6 — 3D Sri Meru Yantra Keyhole:
 * 9 interlocking 3D triangular Yantra tiers rising symmetrically in Z depth,
 * framed by 8-petal & 16-petal holographic lotus rings and stepped Bhupura gateway.
 */
export function SriMeruYantraAssembly({
  palette,
  sing,
  explodeSpread,
  explodeRef,
  audioEnergyRef,
  hot,
  onClickPortal,
  onHoverPortal,
}: Omit<ExtendedEditionProps, "style">) {
  const yantraRef = useRef<THREE.Group | null>(null);
  const lotusRef = useRef<THREE.Group | null>(null);
  const bhupuraRef = useRef<THREE.Group | null>(null);

  const tiers = useMemo(
    () => [
      { r: 0.62, z: 0.22, rot: Math.PI / 2, primary: true },
      { r: 0.72, z: -0.22, rot: -Math.PI / 2, primary: false },
      { r: 0.84, z: 0.16, rot: Math.PI / 2, primary: true },
      { r: 0.94, z: -0.16, rot: -Math.PI / 2, primary: false },
      { r: 1.05, z: 0.1, rot: Math.PI / 2, primary: true },
      { r: 1.14, z: -0.1, rot: -Math.PI / 2, primary: false },
      { r: 1.24, z: 0.05, rot: Math.PI / 2, primary: true },
      { r: 1.32, z: -0.05, rot: -Math.PI / 2, primary: false },
      { r: 1.4, z: 0, rot: Math.PI / 2, primary: true },
    ],
    [],
  );

  const petals8 = useMemo(
    () => Array.from({ length: 8 }, (_, i) => (i * Math.PI * 2) / 8),
    [],
  );
  const petals16 = useMemo(
    () => Array.from({ length: 16 }, (_, i) => (i * Math.PI * 2) / 16),
    [],
  );

  useFrame((clockState) => {
    const t = prefersReducedMotion() ? 0 : clockState.clock.getElapsedTime();
    const ex = explodeRef.current * explodeSpread;
    const audio = audioEnergyRef.current;

    if (yantraRef.current) {
      yantraRef.current.rotation.z = Math.sin(t * 0.22) * 0.12;
      yantraRef.current.scale.setScalar(sing.lensingRadius * (1 + ex * 0.25 + audio * 0.06));
    }
    if (lotusRef.current) {
      lotusRef.current.rotation.z = t * 0.12;
      lotusRef.current.scale.setScalar(sing.lensingRadius * (1 + ex * 0.35));
    }
    if (bhupuraRef.current) {
      bhupuraRef.current.rotation.z = -t * 0.05;
      bhupuraRef.current.scale.setScalar(sing.lensingRadius * (1 + ex * 0.42));
    }
  });

  return (
    <group>
      <SculptedKeyholeCore
        palette={palette}
        scale={sing.lensingRadius * 0.85}
        hot={hot}
        onClickPortal={onClickPortal}
        onHoverPortal={onHoverPortal}
      />

      {/* 9 Interlocking 3D Sri Meru Triangular Energy Tiers */}
      <group ref={yantraRef}>
        {tiers.map((tier, idx) => (
          <mesh key={idx} position={[0, 0, tier.z]} rotation={[0, 0, tier.rot]}>
            <torusGeometry args={[tier.r, 0.0065, 6, 3]} />
            <meshStandardMaterial
              color={tier.primary ? palette.core : palette.secondary}
              emissive={tier.primary ? palette.primary : palette.secondary}
              emissiveIntensity={1.85}
              toneMapped={false}
            />
          </mesh>
        ))}
      </group>

      {/* 8-Petal & 16-Petal Holographic Lotus Rings */}
      <group ref={lotusRef}>
        <mesh>
          <torusGeometry args={[1.48, 0.006, 8, 96]} />
          <meshStandardMaterial
            color={palette.secondary}
            emissive={palette.secondary}
            emissiveIntensity={1.65}
            toneMapped={false}
          />
        </mesh>
        <mesh>
          <torusGeometry args={[1.68, 0.0065, 8, 96]} />
          <meshStandardMaterial
            color={palette.primary}
            emissive={palette.primary}
            emissiveIntensity={1.75}
            toneMapped={false}
          />
        </mesh>
        {petals8.map((a, i) => (
          <mesh key={`p8-${i}`} position={[Math.cos(a) * 1.48, Math.sin(a) * 1.48, 0]} rotation={[0, 0, a]}>
            <torusGeometry args={[0.16, 0.0045, 6, 20]} />
            <meshStandardMaterial
              color={palette.core}
              emissive={palette.primary}
              emissiveIntensity={1.6}
              toneMapped={false}
            />
          </mesh>
        ))}
        {petals16.map((a, i) => (
          <mesh key={`p16-${i}`} position={[Math.cos(a) * 1.68, Math.sin(a) * 1.68, 0]}>
            <sphereGeometry args={[0.02, 8, 8]} />
            <meshStandardMaterial
              color={palette.ivory}
              emissive={i % 2 === 0 ? palette.primary : palette.secondary}
              emissiveIntensity={2.3}
              toneMapped={false}
            />
          </mesh>
        ))}
      </group>

      {/* Outer Sacred Bhupura Square Enclosure (3D paired frame) */}
      <group ref={bhupuraRef}>
        <mesh rotation={[0, 0, Math.PI / 4]}>
          <torusGeometry args={[2.12, 0.009, 6, 4]} />
          <meshStandardMaterial
            color={palette.core}
            emissive={palette.primary}
            emissiveIntensity={1.55}
            toneMapped={false}
          />
        </mesh>
        <mesh position={[0, 0, -0.06]} rotation={[0, 0, Math.PI / 4]}>
          <torusGeometry args={[2.22, 0.006, 6, 4]} />
          <meshStandardMaterial
            color={palette.secondary}
            emissive={palette.secondary}
            emissiveIntensity={1.45}
            toneMapped={false}
          />
        </mesh>
      </group>
    </group>
  );
}

/**
 * V7 — 64-Tetrahedron Vector Equilibrium Matrix:
 * Nested cuboctahedral Isotropic Vector Matrix struts + glowing star-point vertices.
 */
export function VectorEquilibrium64Assembly({
  palette,
  sing,
  explodeSpread,
  explodeRef,
  audioEnergyRef,
  hot,
  onClickPortal,
  onHoverPortal,
}: Omit<ExtendedEditionProps, "style">) {
  const outerRef = useRef<THREE.Group | null>(null);
  const innerRef = useRef<THREE.Group | null>(null);

  const { outerEdges, innerEdges, radialEdges, allNodes } = useMemo(() => {
    const outerVerts = cuboctahedralSpherePositions(1.48)
      .slice(1)
      .map(([x, y, z]) => new THREE.Vector3(x, y, z));
    const innerVerts = cuboctahedralSpherePositions(0.84)
      .slice(1)
      .map(([x, y, z]) => new THREE.Vector3(x, y, z));

    const oEdges: [THREE.Vector3, THREE.Vector3][] = [];
    const iEdges: [THREE.Vector3, THREE.Vector3][] = [];
    const rEdges: [THREE.Vector3, THREE.Vector3][] = [];

    for (let i = 0; i < outerVerts.length; i += 1) {
      rEdges.push([innerVerts[i], outerVerts[i]]);
      for (let j = i + 1; j < outerVerts.length; j += 1) {
        if (outerVerts[i].distanceTo(outerVerts[j]) < 1.56) {
          oEdges.push([outerVerts[i], outerVerts[j]]);
        }
        if (innerVerts[i].distanceTo(innerVerts[j]) < 0.9) {
          iEdges.push([innerVerts[i], innerVerts[j]]);
        }
      }
    }
    return {
      outerEdges: oEdges,
      innerEdges: iEdges,
      radialEdges: rEdges,
      allNodes: [...outerVerts, ...innerVerts],
    };
  }, []);

  useFrame((clockState) => {
    const t = prefersReducedMotion() ? 0 : clockState.clock.getElapsedTime();
    const ex = explodeRef.current * explodeSpread;
    const audio = audioEnergyRef.current;

    if (outerRef.current) {
      outerRef.current.rotation.y = t * 0.18;
      outerRef.current.rotation.x = t * 0.09;
      outerRef.current.scale.setScalar(sing.lensingRadius * (1 + ex * 0.32 + audio * 0.07));
    }
    if (innerRef.current) {
      innerRef.current.rotation.y = -t * 0.24;
      innerRef.current.rotation.z = t * 0.14;
      innerRef.current.scale.setScalar(sing.lensingRadius * (1 + ex * 0.18 + audio * 0.09));
    }
  });

  return (
    <group>
      <SculptedKeyholeCore
        palette={palette}
        scale={sing.lensingRadius}
        hot={hot}
        onClickPortal={onClickPortal}
        onHoverPortal={onHoverPortal}
      />

      <group ref={outerRef}>
        <LatticeStruts edges={outerEdges} radius={0.006} color={palette.primary} emissiveIntensity={1.75} />
        <LatticeStruts edges={radialEdges} radius={0.0045} color={palette.core} emissiveIntensity={1.5} opacity={0.72} />
        {allNodes.map((v, idx) => (
          <mesh key={idx} position={[v.x, v.y, v.z]}>
            <sphereGeometry args={[idx < 12 ? 0.03 : 0.022, 10, 10]} />
            <meshStandardMaterial
              color={palette.ivory}
              emissive={idx % 2 === 0 ? palette.primary : palette.secondary}
              emissiveIntensity={2.35}
              toneMapped={false}
            />
          </mesh>
        ))}
      </group>

      <group ref={innerRef}>
        <LatticeStruts edges={innerEdges} radius={0.0055} color={palette.secondary} emissiveIntensity={1.9} />
        <mesh>
          <octahedronGeometry args={[1.05, 0]} />
          <meshStandardMaterial
            color={palette.secondary}
            emissive={palette.secondary}
            emissiveIntensity={1.65}
            wireframe
            transparent
            opacity={0.68}
            toneMapped={false}
          />
        </mesh>
      </group>
    </group>
  );
}

/**
 * V8 — 3D Volumetric Metatron's Cube & Nested Platonic Solids:
 * 13 Fruit-of-Life luminous crystal nodes + complete Metatron ray-web + nested Platonic solids.
 */
export function MetatronPlatonicAssembly({
  palette,
  sing,
  explodeSpread,
  explodeRef,
  audioEnergyRef,
  hot,
  onClickPortal,
  onHoverPortal,
}: Omit<ExtendedEditionProps, "style">) {
  const cubeRef = useRef<THREE.Group | null>(null);
  const platonicRef = useRef<THREE.Group | null>(null);

  const { spheres, rayEdges } = useMemo(() => {
    const pts = cuboctahedralSpherePositions(1.42).map(([x, y, z]) => new THREE.Vector3(x, y, z));
    const edges: [THREE.Vector3, THREE.Vector3][] = [];
    for (let i = 1; i < pts.length; i += 1) {
      edges.push([pts[0], pts[i]]);
      for (let j = i + 1; j < pts.length; j += 1) {
        if (pts[i].distanceTo(pts[j]) < 2.08) {
          edges.push([pts[i], pts[j]]);
        }
      }
    }
    return { spheres: pts.slice(1), rayEdges: edges };
  }, []);

  useFrame((clockState) => {
    const t = prefersReducedMotion() ? 0 : clockState.clock.getElapsedTime();
    const ex = explodeRef.current * explodeSpread;
    const audio = audioEnergyRef.current;

    if (cubeRef.current) {
      cubeRef.current.rotation.y = t * 0.16;
      cubeRef.current.rotation.x = Math.sin(t * 0.2) * 0.22;
      cubeRef.current.scale.setScalar(sing.lensingRadius * (1 + ex * 0.3 + audio * 0.06));
    }
    if (platonicRef.current) {
      platonicRef.current.rotation.y = -t * 0.24;
      platonicRef.current.rotation.z = t * 0.14;
      platonicRef.current.scale.setScalar(sing.lensingRadius * (1 + ex * 0.18 + audio * 0.08));
    }
  });

  return (
    <group>
      <SculptedKeyholeCore
        palette={palette}
        scale={sing.lensingRadius * 0.92}
        hot={hot}
        onClickPortal={onClickPortal}
        onHoverPortal={onHoverPortal}
      />

      <group ref={cubeRef}>
        <LatticeStruts edges={rayEdges} radius={0.0042} color={palette.core} emissiveIntensity={1.65} opacity={0.78} />
        {spheres.map((v, idx) => (
          <group key={idx} position={[v.x, v.y, v.z]}>
            {/* Translucent Fruit-of-Life crystal orb */}
            <mesh>
              <sphereGeometry args={[0.24, 18, 18]} />
              <meshStandardMaterial
                color={idx % 2 === 0 ? palette.primary : palette.secondary}
                emissive={idx % 2 === 0 ? palette.primary : palette.secondary}
                emissiveIntensity={0.65}
                transparent
                opacity={0.22}
                roughness={0.12}
                metalness={0.2}
                toneMapped={false}
              />
            </mesh>
            {/* Bright central star vertex */}
            <mesh>
              <sphereGeometry args={[0.042, 10, 10]} />
              <meshStandardMaterial
                color={palette.ivory}
                emissive={palette.ivory}
                emissiveIntensity={2.5}
                toneMapped={false}
              />
            </mesh>
          </group>
        ))}
      </group>

      {/* Nested Translucent Platonic Solid Wireframes */}
      <group ref={platonicRef}>
        <mesh>
          <icosahedronGeometry args={[1.08, 0]} />
          <meshStandardMaterial
            color={palette.secondary}
            emissive={palette.secondary}
            emissiveIntensity={1.75}
            wireframe
            transparent
            opacity={0.72}
            toneMapped={false}
          />
        </mesh>
        <mesh>
          <tetrahedronGeometry args={[0.92, 0]} />
          <meshStandardMaterial
            color={palette.primary}
            emissive={palette.primary}
            emissiveIntensity={1.85}
            wireframe
            toneMapped={false}
          />
        </mesh>
        <mesh rotation={[Math.PI, Math.PI / 3, 0]}>
          <tetrahedronGeometry args={[0.92, 0]} />
          <meshStandardMaterial
            color={palette.core}
            emissive={palette.primary}
            emissiveIntensity={1.85}
            wireframe
            toneMapped={false}
          />
        </mesh>
      </group>
    </group>
  );
}

/**
 * V9 — Three Solid Interacting Components (Canonical KEY):
 *  1. SOLID DARK KEYHOLE SINGULARITY: Vertically-revolved 3D rounded pitch-black void core
 *  2. SOLID TOROIDAL MAGNETIC SPIRAL STREAMS: 12 sculptural tapered 3D magnetic streams
 *     arching around the sphere and plunging/dissolving directly INTO the keyhole's nothingness
 *  3. SOLID GLASS-LIKE AURORA BOREALIS HOLO-GLOW FIELD: Tactile refractive-glass aurora
 *     field closely encasing the keyhole portal, pulsing in rhythmic geometric progression
 */
export function BiophysicalGenomeAssembly({
  palette,
  sing,
  explodeSpread,
  explodeRef,
  audioEnergyRef,
  hot,
  onClickPortal,
  onHoverPortal,
}: Omit<ExtendedEditionProps, "style">) {
  const streamsGroupRef = useRef<THREE.Group | null>(null);
  const glassFieldRef = useRef<THREE.Group | null>(null);
  const innerAuroraRef = useRef<THREE.Mesh | null>(null);
  const genomeIntegrityRef = useRef(0.85);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const onIntegrity = (e: Event) => {
      const detail = (e as CustomEvent<{ score?: number }>).detail;
      if (detail && typeof detail.score === "number" && Number.isFinite(detail.score)) {
        genomeIntegrityRef.current = Math.max(0.15, Math.min(1.0, detail.score > 1 ? detail.score / 100 : detail.score));
      }
    };
    window.addEventListener("kf:genome-integrity", onIntegrity);
    return () => window.removeEventListener("kf:genome-integrity", onIntegrity);
  }, []);

  // Component 2: 12 sculptural tapered 3D toroidal magnetic streams merging INTO the dark keyhole
  const streamGeoms = useMemo(() => {
    const count = 12;
    return Array.from({ length: count }, (_, idx) =>
      buildInfallingToroidalStreamGeometry(idx, count, 1.48, Math.PI * 1.15),
    );
  }, []);

  const primaryStreamMat = useMemo(
    () =>
      createInfallingMagneticStreamMaterial(
        palette.primary,
        palette.core,
        palette.ivory,
        sing.coronaIntensity,
        0,
      ),
    [palette.primary, palette.core, palette.ivory, sing.coronaIntensity],
  );

  const secondaryStreamMat = useMemo(
    () =>
      createInfallingMagneticStreamMaterial(
        palette.secondary,
        palette.primary,
        palette.ivory,
        sing.coronaIntensity,
        Math.PI * 0.65,
      ),
    [palette.secondary, palette.primary, palette.ivory, sing.coronaIntensity],
  );

  // Component 3: Solid glass-like Aurora Borealis holo-glow field around the keyhole portal
  const glassAuroraMat = useMemo(
    () =>
      createGlassAuroraFieldMaterial(
        palette.primary,
        palette.secondary,
        palette.core,
        palette.ivory,
        sing.coronaIntensity,
      ),
    [palette.primary, palette.secondary, palette.core, palette.ivory, sing.coronaIntensity],
  );

  const innerHaloMat = useMemo(
    () =>
      createGlassAuroraFieldMaterial(
        palette.secondary,
        palette.core,
        palette.primary,
        palette.ivory,
        sing.coronaIntensity * 1.1,
      ),
    [palette.secondary, palette.core, palette.primary, palette.ivory, sing.coronaIntensity],
  );
  useDisposeThree([streamGeoms, primaryStreamMat, secondaryStreamMat, glassAuroraMat, innerHaloMat]);

  useFrame((clockState) => {
    const reduced = prefersReducedMotion();
    const t = reduced ? 0.5 : clockState.clock.getElapsedTime();
    const ex = explodeRef.current * explodeSpread;
    const audio = audioEnergyRef.current;
    const integrity = genomeIntegrityRef.current;
    const breath = 1 + Math.sin(t * PHI * 0.85) * 0.02 + audio * 0.075;

    const updateGroupShaders = (grp: THREE.Object3D | null) => {
      if (!grp) return;
      grp.traverse((obj) => {
        if (obj instanceof THREE.Mesh && obj.material instanceof THREE.ShaderMaterial) {
          if (obj.material.uniforms.uTime) obj.material.uniforms.uTime.value = t;
          if (obj.material.uniforms.uAudio) obj.material.uniforms.uAudio.value = audio;
          if (obj.material.uniforms.uIntegrity) obj.material.uniforms.uIntegrity.value = integrity;
        }
      });
    };

    // Component 2: Toroidal magnetic streams smoothly orbiting & flowing into the dark keyhole
    if (streamsGroupRef.current) {
      streamsGroupRef.current.rotation.y = t * 0.22;
      streamsGroupRef.current.rotation.z = Math.sin(t * 0.26) * 0.08;
      streamsGroupRef.current.scale.setScalar(sing.lensingRadius * breath * (1 + ex * 0.36));
      updateGroupShaders(streamsGroupRef.current);
    }

    // Component 3: Glass-Aurora holo-glow field pulsing in rhythmic geometric progression around the keyhole
    if (glassFieldRef.current) {
      glassFieldRef.current.rotation.y = -t * 0.12;
      glassFieldRef.current.rotation.x = Math.sin(t * 0.18) * 0.1;
      glassFieldRef.current.scale.setScalar(sing.lensingRadius * breath * (1 + ex * 0.22));
      updateGroupShaders(glassFieldRef.current);
    }

    if (innerAuroraRef.current) {
      innerAuroraRef.current.rotation.y = t * 0.19;
      innerAuroraRef.current.rotation.z = -t * 0.11;
    }
  });

  return (
    <group>
      {/* COMPONENT 1: SOLID VERTICALLY-REVOLVED 3D DARK KEYHOLE PORTAL SINGULARITY */}
      <RevolvedKeyholeCore
        palette={palette}
        scale={sing.lensingRadius}
        hot={hot}
        onClickPortal={onClickPortal}
        onHoverPortal={onHoverPortal}
      />

      {/* COMPONENT 2: 12 SOLID SCULPTURAL TOROIDAL MAGNETIC STREAMS MERGING INTO THE DARK KEYHOLE */}
      <group ref={streamsGroupRef}>
        {streamGeoms.map((geom, idx) => (
          <mesh
            key={idx}
            geometry={geom}
            material={idx % 2 === 0 ? primaryStreamMat : secondaryStreamMat}
          />
        ))}
      </group>

      {/* COMPONENT 3: SOLID GLASS-LIKE / AURORA BOREALIS HOLO-GLOW FIELD IN RHYTHMIC GEOMETRIC PROGRESSION */}
      <group ref={glassFieldRef}>
        {/* Primary optical-glass aurora containment field closely encasing the keyhole */}
        <mesh material={glassAuroraMat}>
          <sphereGeometry args={[1.08, 64, 64]} />
        </mesh>
        {/* Inner harmonic counter-rotating aurora veil right around the event horizon */}
        <mesh ref={innerAuroraRef} material={innerHaloMat}>
          <sphereGeometry args={[0.84, 48, 48]} />
        </mesh>
      </group>
    </group>
  );
}

/**
 * V10 — Sovereign Celestial Astrolabe & Sacred Runic Instrument:
 * Precision concentric 3D gimbal rings + degree ticks + Vesica Piscis arcs.
 */
export function CelestialAstrolabeAssembly({
  palette,
  sing,
  explodeSpread,
  explodeRef,
  audioEnergyRef,
  hot,
  onClickPortal,
  onHoverPortal,
}: Omit<ExtendedEditionProps, "style">) {
  const outerRingRef = useRef<THREE.Group | null>(null);
  const gimbalARef = useRef<THREE.Group | null>(null);
  const gimbalBRef = useRef<THREE.Group | null>(null);
  const vesicaRef = useRef<THREE.Group | null>(null);

  const tickEdges = useMemo(() => {
    const edges: [THREE.Vector3, THREE.Vector3][] = [];
    const count = 48;
    for (let i = 0; i < count; i += 1) {
      const a = (i / count) * Math.PI * 2;
      const major = i % 4 === 0;
      const rIn = major ? 1.46 : 1.52;
      const rOut = 1.62;
      edges.push([
        new THREE.Vector3(Math.cos(a) * rIn, Math.sin(a) * rIn, 0),
        new THREE.Vector3(Math.cos(a) * rOut, Math.sin(a) * rOut, 0),
      ]);
    }
    return edges;
  }, []);

  useFrame((clockState) => {
    const t = prefersReducedMotion() ? 0 : clockState.clock.getElapsedTime();
    const ex = explodeRef.current * explodeSpread;
    const audio = audioEnergyRef.current;

    if (outerRingRef.current) {
      outerRingRef.current.rotation.z = t * 0.08;
      outerRingRef.current.scale.setScalar(sing.lensingRadius * (1 + ex * 0.34 + audio * 0.05));
    }
    if (gimbalARef.current) {
      gimbalARef.current.rotation.y = t * 0.24;
      gimbalARef.current.rotation.x = 0.42 + Math.sin(t * 0.2) * 0.12;
      gimbalARef.current.scale.setScalar(sing.lensingRadius * (1 + ex * 0.26));
    }
    if (gimbalBRef.current) {
      gimbalBRef.current.rotation.x = -t * 0.21;
      gimbalBRef.current.rotation.z = 0.55;
      gimbalBRef.current.scale.setScalar(sing.lensingRadius * (1 + ex * 0.2));
    }
    if (vesicaRef.current) {
      vesicaRef.current.rotation.z = -t * 0.12;
      vesicaRef.current.scale.setScalar(sing.lensingRadius * (1 + ex * 0.14));
    }
  });

  return (
    <group>
      <SculptedKeyholeCore
        palette={palette}
        scale={sing.lensingRadius}
        hot={hot}
        onClickPortal={onClickPortal}
        onHoverPortal={onHoverPortal}
      />

      {/* Outer Graduated Astrolabe Ring with 48 Precision Degree Ticks */}
      <group ref={outerRingRef}>
        <mesh>
          <torusGeometry args={[1.64, 0.012, 12, 128]} />
          <meshStandardMaterial
            color={palette.core}
            emissive={palette.primary}
            emissiveIntensity={1.65}
            metalness={0.6}
            roughness={0.2}
            toneMapped={false}
          />
        </mesh>
        <mesh>
          <torusGeometry args={[1.44, 0.006, 10, 128]} />
          <meshStandardMaterial
            color={palette.secondary}
            emissive={palette.secondary}
            emissiveIntensity={1.55}
            toneMapped={false}
          />
        </mesh>
        <LatticeStruts edges={tickEdges} radius={0.0045} color={palette.ivory} emissiveIntensity={1.7} />
      </group>

      {/* Tilted 3D Gimbal Ring A */}
      <group ref={gimbalARef}>
        <mesh>
          <torusGeometry args={[1.34, 0.01, 12, 128]} />
          <meshStandardMaterial
            color={palette.secondary}
            emissive={palette.secondary}
            emissiveIntensity={1.75}
            toneMapped={false}
          />
        </mesh>
        {[0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2].map((a, i) => (
          <mesh key={i} position={[Math.cos(a) * 1.34, Math.sin(a) * 1.34, 0]}>
            <sphereGeometry args={[0.028, 10, 10]} />
            <meshStandardMaterial
              color={palette.ivory}
              emissive={palette.primary}
              emissiveIntensity={2.5}
              toneMapped={false}
            />
          </mesh>
        ))}
      </group>

      {/* Tilted 3D Gimbal Ring B */}
      <group ref={gimbalBRef}>
        <mesh>
          <torusGeometry args={[1.18, 0.0085, 12, 128]} />
          <meshStandardMaterial
            color={palette.primary}
            emissive={palette.primary}
            emissiveIntensity={1.75}
            toneMapped={false}
          />
        </mesh>
      </group>

      {/* Inner Vesica Piscis Sacred Arcs */}
      <group ref={vesicaRef}>
        <mesh position={[-0.44, 0, 0]}>
          <torusGeometry args={[0.88, 0.0055, 8, 96]} />
          <meshStandardMaterial
            color={palette.core}
            emissive={palette.core}
            emissiveIntensity={1.45}
            transparent
            opacity={0.78}
            toneMapped={false}
          />
        </mesh>
        <mesh position={[0.44, 0, 0]}>
          <torusGeometry args={[0.88, 0.0055, 8, 96]} />
          <meshStandardMaterial
            color={palette.secondary}
            emissive={palette.secondary}
            emissiveIntensity={1.45}
            transparent
            opacity={0.78}
            toneMapped={false}
          />
        </mesh>
      </group>
    </group>
  );
}

