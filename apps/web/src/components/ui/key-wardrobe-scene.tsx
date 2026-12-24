"use client";

import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import type {
  KeyAvatarConfig,
  KeyAvatarPaletteConfig,
} from "@/lib/key-avatar/key-avatar-config";
import {
  normalizeKeyAvatarWardrobe,
  type AtmosphereVariantId,
  type CoreVariantId,
  type DomeVariantId,
  type FieldVariantId,
  type LatticeVariantId,
  type OrbitalsVariantId,
  type WardrobeSlotConfig,
  type WardrobeSlotId,
} from "@/lib/key-avatar/key-avatar-wardrobe";
import {
  PENTERACT_5D_BRIDGE_EDGES,
  PENTERACT_INTERNAL_4CUBE_EDGES,
  PENTERACT_VERTS,
  PHI,
  cuboctahedralSpherePositions,
  fibonacciSphereOffsets,
  projectVec5To3D,
  rotateVec5,
} from "@/lib/key-avatar/key-geometry-math";
import {
  LatticeStruts,
  RevolvedKeyholeCore,
  SculptedKeyholeCore,
  buildFullereneLiquidGlassDomeGeometry,
  buildInfallingToroidalStreamGeometry,
  buildRevolvedKeyholeGeometry,
  create3DDimensionalWaveShellMaterial,
  createCelestialHaloMaterial,
  createGlassAuroraFieldMaterial,
  createInfallingMagneticStreamMaterial,
  createOmniscientEyeIrisMaterial,
  createSentientBrainMaterial,
  createTesseractCrystalCageMaterial,
} from "./key-hologram-editions";
import { KeyGltfHybridAssembly } from "./key-gltf-hybrid-assembly";

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function slotPalette(
  base: KeyAvatarPaletteConfig,
  colorOverride: string | null,
): KeyAvatarPaletteConfig {
  if (!colorOverride) return base;
  return {
    ...base,
    primary: colorOverride,
    core: colorOverride,
    dome: colorOverride,
  };
}

/**
 * Luminous 3D Selection Ring displayed around whichever Wardrobe Slot is selected in `/key-studio`.
 */
function SlotSelectionHalo({ radius, color }: { radius: number; color: string }) {
  const ringRef = useRef<THREE.Mesh | null>(null);
  useFrame((clockState) => {
    if (!ringRef.current || prefersReducedMotion()) return;
    const t = clockState.clock.getElapsedTime();
    ringRef.current.rotation.z = t * 0.45;
    ringRef.current.scale.setScalar(1 + Math.sin(t * 4.0) * 0.025);
  });
  return (
    <mesh ref={ringRef} rotation={[Math.PI / 2, 0, 0]}>
      <torusGeometry args={[radius, 0.014, 10, 96]} />
      <meshBasicMaterial color={color} transparent opacity={0.78} />
    </mesh>
  );
}

/**
 * Shared transform + selection + explode wrapper for every Wardrobe Slot.
 */
function WardrobeSlotFrame({
  slotId,
  slot,
  explodeFactor,
  explodeRef,
  audioEnergyRef,
  selected,
  selectionRadius,
  onSelectSlot,
  children,
}: {
  slotId: WardrobeSlotId;
  slot: WardrobeSlotConfig;
  explodeFactor: number;
  explodeRef: React.MutableRefObject<number>;
  audioEnergyRef: React.MutableRefObject<number>;
  selected: boolean;
  selectionRadius: number;
  onSelectSlot?: (slotId: WardrobeSlotId) => void;
  children: React.ReactNode;
}) {
  const groupRef = useRef<THREE.Group | null>(null);

  useFrame(() => {
    if (!groupRef.current) return;
    const ex = explodeRef.current * explodeFactor;
    const audio = audioEnergyRef.current;
    const targetScale = slot.scale * (1 + ex * 0.25 + audio * 0.04);
    groupRef.current.scale.setScalar(targetScale);
    groupRef.current.position.set(
      slot.position[0],
      slot.position[1] + ex * 0.08,
      slot.position[2],
    );
    groupRef.current.rotation.set(slot.rotation[0], slot.rotation[1], slot.rotation[2]);
  });

  if (!slot.enabled || slot.variant === "none") return null;

  return (
    <group
      ref={groupRef}
      onClick={
        onSelectSlot
          ? (e) => {
              e.stopPropagation();
              onSelectSlot(slotId);
            }
          : undefined
      }
    >
      {children}
      {selected && <SlotSelectionHalo radius={selectionRadius} color="#f97316" />}
    </group>
  );
}

/* ─────────────────────────── SLOT 1: CORE / EPICENTER ─────────────────────────── */

function CoreSentientBrainKey({
  palette,
  sing,
  taste,
  speed,
  hot,
  onClickPortal,
  onHoverPortal,
}: {
  palette: KeyAvatarPaletteConfig;
  sing: KeyAvatarConfig["singularity"];
  taste: KeyAvatarConfig["taste"];
  speed: number;
  hot: boolean;
  onClickPortal: () => void;
  onHoverPortal: (h: boolean) => void;
}) {
  const brainRef = useRef<THREE.Group | null>(null);
  const leftBrainMat = useMemo(
    () => createSentientBrainMaterial(palette, sing.coronaIntensity, -1),
    [palette, sing.coronaIntensity],
  );
  const rightBrainMat = useMemo(
    () => createSentientBrainMaterial(palette, sing.coronaIntensity, 1),
    [palette, sing.coronaIntensity],
  );

  useFrame((clockState) => {
    if (!brainRef.current) return;
    const t = prefersReducedMotion() ? 0.5 : clockState.clock.getElapsedTime() * speed;
    brainRef.current.rotation.y = Math.sin(t * 0.25) * 0.14;
    brainRef.current.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.material instanceof THREE.ShaderMaterial) {
        if (obj.material.uniforms.uTime) obj.material.uniforms.uTime.value = t;
      }
    });
  });

  return (
    <group ref={brainRef}>
      {/* Left & Right Sculpted Neural Brain Hemispheres */}
      <mesh position={[-0.3, 0.52, 0]} scale={[0.92, 0.98, 1.08]} material={leftBrainMat}>
        <sphereGeometry args={[0.42, 48, 48]} />
      </mesh>
      <mesh position={[0.3, 0.52, 0]} scale={[0.92, 0.98, 1.08]} material={rightBrainMat}>
        <sphereGeometry args={[0.42, 48, 48]} />
      </mesh>
      {/* Pineal Keyhole Core */}
      <group position={[0, 0.44, 0.34]}>
        <RevolvedKeyholeCore
          palette={palette}
          scale={0.54}
          hot={hot}
          taste={taste}
          onClickPortal={onClickPortal}
          onHoverPortal={onHoverPortal}
        />
      </group>
      {/* Obsidian & Gold Sacred Key Shaft + Symmetrical Teeth */}
      <mesh position={[0, -0.04, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.17, 0.03, 12, 32]} />
        <meshStandardMaterial color="#d4a038" emissive={palette.primary} emissiveIntensity={0.45} metalness={0.85} roughness={0.22} />
      </mesh>
      <mesh position={[0, -0.66, 0]}>
        <cylinderGeometry args={[0.092, 0.085, 1.08, 24]} />
        <meshStandardMaterial color="#101318" metalness={0.7} roughness={0.25} />
      </mesh>
      <mesh position={[0, -0.66, 0.09]}>
        <boxGeometry args={[0.022, 0.94, 0.014]} />
        <meshStandardMaterial color={palette.secondary} emissive={palette.secondary} emissiveIntensity={1.9} toneMapped={false} />
      </mesh>
      <mesh position={[0, -1.32, 0]} rotation={[Math.PI, 0, 0]}>
        <coneGeometry args={[0.09, 0.16, 16]} />
        <meshStandardMaterial color="#d4a038" metalness={0.88} roughness={0.2} />
      </mesh>
      {[-1, 1].map((side) => (
        <group key={side} position={[side * 0.23, -1.0, 0]}>
          <mesh position={[0, 0.1, 0]}>
            <boxGeometry args={[0.3, 0.072, 0.068]} />
            <meshStandardMaterial color="#d4a038" emissive={palette.primary} emissiveIntensity={0.35} metalness={0.85} roughness={0.22} />
          </mesh>
          <mesh position={[0, -0.1, 0]}>
            <boxGeometry args={[0.3, 0.072, 0.068]} />
            <meshStandardMaterial color="#d4a038" emissive={palette.primary} emissiveIntensity={0.35} metalness={0.85} roughness={0.22} />
          </mesh>
          <mesh position={[side * 0.14, 0, 0]}>
            <boxGeometry args={[0.022, 0.26, 0.074]} />
            <meshStandardMaterial color={palette.secondary} emissive={palette.secondary} emissiveIntensity={1.65} toneMapped={false} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function CoreOmniscientEye({
  palette,
  sing,
  speed,
  audioEnergyRef,
}: {
  palette: KeyAvatarPaletteConfig;
  sing: KeyAvatarConfig["singularity"];
  speed: number;
  audioEnergyRef: React.MutableRefObject<number>;
}) {
  const meshRef = useRef<THREE.Mesh | null>(null);
  const mat = useMemo(() => createOmniscientEyeIrisMaterial(palette, sing), [palette, sing]);

  useFrame((clockState) => {
    if (!meshRef.current) return;
    const t = prefersReducedMotion() ? 0.5 : clockState.clock.getElapsedTime() * speed;
    const m = meshRef.current.material;
    if (m instanceof THREE.ShaderMaterial) {
      if (m.uniforms.uTime) m.uniforms.uTime.value = t;
      if (m.uniforms.uAudio) m.uniforms.uAudio.value = audioEnergyRef.current;
    }
  });

  return (
    <mesh ref={meshRef} material={mat}>
      <sphereGeometry args={[0.92, 64, 64]} />
    </mesh>
  );
}

function CoreDiamondSigil({
  palette,
  speed,
  hot,
  onClickPortal,
  onHoverPortal,
}: {
  palette: KeyAvatarPaletteConfig;
  speed: number;
  hot: boolean;
  onClickPortal: () => void;
  onHoverPortal: (h: boolean) => void;
}) {
  const diamondRef = useRef<THREE.Mesh | null>(null);
  const keyholeGeom = useMemo(() => buildRevolvedKeyholeGeometry(), []);

  useFrame((clockState) => {
    if (!diamondRef.current || prefersReducedMotion()) return;
    diamondRef.current.rotation.y = Math.sin(clockState.clock.getElapsedTime() * 0.35 * speed) * 0.28;
  });

  return (
    <group>
      <mesh
        geometry={keyholeGeom}
        scale={hot ? 0.92 : 0.85}
        onPointerOver={(e) => {
          e.stopPropagation();
          onHoverPortal(true);
        }}
        onPointerOut={() => onHoverPortal(false)}
        onClick={(e) => {
          e.stopPropagation();
          onClickPortal();
        }}
      >
        <meshStandardMaterial
          color={palette.primary}
          emissive={palette.primary}
          emissiveIntensity={hot ? 2.2 : 1.55}
          roughness={0.22}
          metalness={0.25}
          toneMapped={false}
        />
      </mesh>
      <mesh ref={diamondRef} scale={[0.78, 1.08, 0.78]}>
        <torusGeometry args={[0.92, 0.032, 10, 4]} />
        <meshStandardMaterial
          color={palette.primary}
          emissive={palette.primary}
          emissiveIntensity={1.85}
          toneMapped={false}
        />
      </mesh>
    </group>
  );
}

function CoreLuminousCompanion({
  palette,
  speed,
  audioEnergyRef,
  hot,
  onClickPortal,
  onHoverPortal,
}: {
  palette: KeyAvatarPaletteConfig;
  speed: number;
  audioEnergyRef: React.MutableRefObject<number>;
  hot: boolean;
  onClickPortal: () => void;
  onHoverPortal: (h: boolean) => void;
}) {
  const bodyRef = useRef<THREE.Group | null>(null);
  const leftEyeRef = useRef<THREE.Mesh | null>(null);
  const rightEyeRef = useRef<THREE.Mesh | null>(null);

  useFrame((clockState) => {
    const t = prefersReducedMotion() ? 0 : clockState.clock.getElapsedTime() * speed;
    const audio = audioEnergyRef.current;
    if (bodyRef.current) {
      bodyRef.current.position.y = Math.sin(t * 1.6) * 0.04;
      bodyRef.current.rotation.y = Math.sin(t * 0.55) * 0.16;
    }
    // Periodic friendly blink every ~4.2s
    const cycle = (t % 4.2) / 4.2;
    const blinkScaleY = cycle > 0.94 ? 0.14 : 1.0 + audio * 0.22;
    if (leftEyeRef.current) leftEyeRef.current.scale.set(1, blinkScaleY, 1);
    if (rightEyeRef.current) rightEyeRef.current.scale.set(1, blinkScaleY, 1);
  });

  return (
    <group
      ref={bodyRef}
      scale={hot ? 1.06 : 1.0}
      onPointerOver={(e) => {
        e.stopPropagation();
        onHoverPortal(true);
      }}
      onPointerOut={() => onHoverPortal(false)}
      onClick={(e) => {
        e.stopPropagation();
        onClickPortal();
      }}
    >
      {/* Rounded friendly key-head body (obsidian ceramic + warm golden collar) */}
      <mesh position={[0, 0.24, 0]}>
        <sphereGeometry args={[0.56, 36, 36]} />
        <meshStandardMaterial color="#141720" metalness={0.55} roughness={0.22} />
      </mesh>
      {/* Glowing expressive companion eyes */}
      <mesh ref={leftEyeRef} position={[-0.18, 0.28, 0.49]}>
        <sphereGeometry args={[0.078, 16, 16]} />
        <meshBasicMaterial color={palette.secondary} toneMapped={false} />
      </mesh>
      <mesh ref={rightEyeRef} position={[0.18, 0.28, 0.49]}>
        <sphereGeometry args={[0.078, 16, 16]} />
        <meshBasicMaterial color={palette.secondary} toneMapped={false} />
      </mesh>
      {/* Subtle warm floating halo above head */}
      <mesh position={[0, 0.92, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.36, 0.018, 10, 48]} />
        <meshBasicMaterial color={palette.primary} toneMapped={false} />
      </mesh>
      {/* Cute rounded key-shaft & twin golden wards */}
      <mesh position={[0, -0.52, 0]}>
        <cylinderGeometry args={[0.14, 0.12, 0.84, 24]} />
        <meshStandardMaterial color="#d4a038" emissive={palette.primary} emissiveIntensity={0.35} metalness={0.82} roughness={0.22} />
      </mesh>
      <mesh position={[0.2, -0.68, 0]}>
        <boxGeometry args={[0.24, 0.1, 0.1]} />
        <meshStandardMaterial color="#d4a038" emissive={palette.primary} emissiveIntensity={0.4} metalness={0.82} roughness={0.22} />
      </mesh>
      <mesh position={[0.16, -0.86, 0]}>
        <boxGeometry args={[0.18, 0.09, 0.1]} />
        <meshStandardMaterial color={palette.secondary} emissive={palette.secondary} emissiveIntensity={1.4} toneMapped={false} />
      </mesh>
    </group>
  );
}

function CoreSlotContent({
  variant,
  palette,
  config,
  speed,
  audioEnergyRef,
  explodeRef,
  hot,
  onClickPortal,
  onHoverPortal,
}: {
  variant: CoreVariantId;
  palette: KeyAvatarPaletteConfig;
  config: KeyAvatarConfig;
  speed: number;
  audioEnergyRef: React.MutableRefObject<number>;
  explodeRef: React.MutableRefObject<number>;
  hot: boolean;
  onClickPortal: () => void;
  onHoverPortal: (h: boolean) => void;
}) {
  switch (variant) {
    case "sentient-brain-key":
      return (
        <CoreSentientBrainKey
          palette={palette}
          sing={config.singularity}
          taste={config.taste}
          speed={speed}
          hot={hot}
          onClickPortal={onClickPortal}
          onHoverPortal={onHoverPortal}
        />
      );
    case "revolved-keyhole-void":
      return (
        <RevolvedKeyholeCore
          palette={palette}
          scale={1.0}
          hot={hot}
          taste={config.taste}
          onClickPortal={onClickPortal}
          onHoverPortal={onHoverPortal}
        />
      );
    case "dual-horizon-keyhole":
      return (
        <group>
          <RevolvedKeyholeCore
            palette={palette}
            scale={1.02}
            hot={hot}
            taste={config.taste}
            onClickPortal={onClickPortal}
            onHoverPortal={onHoverPortal}
          />
          <mesh rotation={[Math.PI / 2.35, 0.18, 0]}>
            <torusGeometry args={[0.78, 0.016, 12, 96]} />
            <meshBasicMaterial color={palette.core} transparent opacity={0.85} toneMapped={false} />
          </mesh>
          <mesh rotation={[-Math.PI / 2.5, -0.22, 0]}>
            <torusGeometry args={[0.92, 0.01, 10, 96]} />
            <meshBasicMaterial color={palette.secondary} transparent opacity={0.65} toneMapped={false} />
          </mesh>
        </group>
      );
    case "luminous-companion":
      return (
        <CoreLuminousCompanion
          palette={palette}
          speed={speed}
          audioEnergyRef={audioEnergyRef}
          hot={hot}
          onClickPortal={onClickPortal}
          onHoverPortal={onHoverPortal}
        />
      );
    case "omniscient-eye":
      return (
        <CoreOmniscientEye
          palette={palette}
          sing={config.singularity}
          speed={speed}
          audioEnergyRef={audioEnergyRef}
        />
      );
    case "diamond-sigil-core":
      return (
        <CoreDiamondSigil
          palette={palette}
          speed={speed}
          hot={hot}
          onClickPortal={onClickPortal}
          onHoverPortal={onHoverPortal}
        />
      );
    case "sculpted-keyhole":
      return (
        <SculptedKeyholeCore
          palette={palette}
          scale={1.0}
          hot={hot}
          onClickPortal={onClickPortal}
          onHoverPortal={onHoverPortal}
        />
      );
    case "custom-glb-mesh":
      return (
        <KeyGltfHybridAssembly
          forge={config.forge}
          palette={palette}
          sing={config.singularity}
          explodeSpread={config.stage.explodeSpread}
          explodeRef={explodeRef}
          audioEnergyRef={audioEnergyRef}
          hot={hot}
          onClickPortal={onClickPortal}
          onHoverPortal={onHoverPortal}
        />
      );
    default:
      return null;
  }
}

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

function LatticeSlotContent({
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

/* ─────────────────────────── SLOT 3: ENERGY / WAVE FIELD ─────────────────────────── */

const V1_ANGLES: readonly number[] = [0, Math.PI / 6, Math.PI / 3, Math.PI / 2, (2 * Math.PI) / 3, (5 * Math.PI) / 6];

function FieldSlotContent({
  variant,
  palette,
  config,
  opacity,
  speed,
  audioEnergyRef,
}: {
  variant: FieldVariantId;
  palette: KeyAvatarPaletteConfig;
  config: KeyAvatarConfig;
  opacity: number;
  speed: number;
  audioEnergyRef: React.MutableRefObject<number>;
}) {
  const grpRef = useRef<THREE.Group | null>(null);

  const v1Mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        uniforms: {
          uTime: { value: 0 },
          uPrimary: { value: new THREE.Color(palette.primary) },
          uSecondary: { value: new THREE.Color(palette.secondary) },
          uIvory: { value: new THREE.Color(palette.ivory) },
          uNegSpace: { value: config.taste.negativeSpace },
          uOpacity: { value: opacity },
        },
        vertexShader: `
          varying vec2 vUv;
          varying vec3 vNormal;
          varying vec3 vViewDir;
          void main() {
            vUv = uv;
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            vNormal = normalize(normalMatrix * normal);
            vViewDir = normalize(-mv.xyz);
            gl_Position = projectionMatrix * mv;
          }
        `,
        fragmentShader: `
          uniform float uTime;
          uniform vec3 uPrimary;
          uniform vec3 uSecondary;
          uniform vec3 uIvory;
          uniform float uNegSpace;
          uniform float uOpacity;
          varying vec2 vUv;
          varying vec3 vNormal;
          varying vec3 vViewDir;
          void main() {
            float ndv = abs(dot(normalize(vNormal), normalize(vViewDir)));
            float facing = pow(smoothstep(0.24, 0.84, ndv), 1.65);
            if (facing < 0.004) discard;
            vec2 p = (vUv - 0.5) * 2.2;
            float r = length(p);
            float a = atan(p.y, p.x);
            float outerD = max(0.0, r - 0.24);
            float w = sin(a * 6.0 + uTime * 2.0 + outerD * 7.5) * 0.035;
            float freq = 1.28 - uNegSpace * 0.52;
            float sharp = 9.0 + uNegSpace * 9.5;
            float r1 = pow(max(0.0, 0.5 + 0.5 * cos((outerD + w) * 32.0 * freq - uTime * 3.4)), sharp);
            float r2 = pow(max(0.0, 0.5 + 0.5 * cos((outerD - w) * 24.0 * freq - uTime * 2.6 + 1.5)), sharp - 1.0);
            float env = exp(-outerD * 2.55) * smoothstep(0.22, 0.28, r) * (1.0 - smoothstep(0.76, 1.02, r));
            vec3 col = (mix(uIvory, uPrimary, outerD * 2.0) * r1 * 1.6 + mix(uPrimary, uSecondary, 0.5 + 0.5 * sin(a * 2.0 + uTime)) * r2 * 1.4) * env * facing * uOpacity;
            float alpha = clamp(length(col) * 0.88, 0.0, 0.92);
            if (alpha < 0.004) discard;
            gl_FragColor = vec4(col, alpha);
          }
        `,
      }),
    [palette.primary, palette.secondary, palette.ivory, config.taste.negativeSpace, opacity],
  );

  const torusGeoms = useMemo(
    () =>
      variant === "v9-infalling-torus"
        ? Array.from({ length: 12 }, (_, idx) => buildInfallingToroidalStreamGeometry(idx, 12, 1.48, Math.PI * 1.15))
        : [],
    [variant],
  );
  const torusMatA = useMemo(
    () => createInfallingMagneticStreamMaterial(palette.primary, palette.core, palette.ivory, 1.45 * opacity, 0),
    [palette.primary, palette.core, palette.ivory, opacity],
  );
  const torusMatB = useMemo(
    () => createInfallingMagneticStreamMaterial(palette.secondary, palette.primary, palette.ivory, 1.45 * opacity, Math.PI * 0.65),
    [palette.secondary, palette.primary, palette.ivory, opacity],
  );

  const auroraMat = useMemo(
    () => createGlassAuroraFieldMaterial(palette.primary, palette.secondary, palette.core, palette.ivory, 1.35 * opacity),
    [palette.primary, palette.secondary, palette.core, palette.ivory, opacity],
  );

  const waveShellA = useMemo(() => create3DDimensionalWaveShellMaterial(palette, config.singularity, 0), [palette, config.singularity]);
  const waveShellB = useMemo(() => create3DDimensionalWaveShellMaterial(palette, config.singularity, 2.2), [palette, config.singularity]);

  useFrame((clockState) => {
    if (!grpRef.current) return;
    const t = prefersReducedMotion() ? 0.5 : clockState.clock.getElapsedTime() * speed;
    const audio = audioEnergyRef.current;
    grpRef.current.rotation.y = t * 0.16;
    grpRef.current.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.material instanceof THREE.ShaderMaterial) {
        if (obj.material.uniforms.uTime) obj.material.uniforms.uTime.value = t;
        if (obj.material.uniforms.uAudio) obj.material.uniforms.uAudio.value = audio;
      }
    });
  });

  if (variant === "v1-standing-waves") {
    return (
      <group ref={grpRef}>
        {V1_ANGLES.map((a, idx) => (
          <mesh key={idx} rotation={[0, a, 0]} material={v1Mat}>
            <planeGeometry args={[2.7, 2.7]} />
          </mesh>
        ))}
        <mesh rotation={[Math.PI / 2, 0, 0]} material={v1Mat}>
          <planeGeometry args={[2.7, 2.7]} />
        </mesh>
      </group>
    );
  }

  if (variant === "v9-infalling-torus") {
    return (
      <group ref={grpRef}>
        {torusGeoms.map((g, i) => (
          <mesh key={i} geometry={g} material={i % 2 === 0 ? torusMatA : torusMatB} />
        ))}
      </group>
    );
  }

  if (variant === "v9-glass-aurora") {
    return (
      <group ref={grpRef}>
        <mesh material={auroraMat}>
          <sphereGeometry args={[1.12, 56, 56]} />
        </mesh>
      </group>
    );
  }

  if (variant === "crystal-3d-wave-shells") {
    return (
      <group ref={grpRef}>
        <mesh material={waveShellA}>
          <sphereGeometry args={[0.65, 44, 44]} />
        </mesh>
        <mesh rotation={[0.45, 1.2, 0.25]} material={waveShellB}>
          <sphereGeometry args={[0.88, 44, 44]} />
        </mesh>
      </group>
    );
  }

  if (variant === "horn-torus-spirals") {
    const angles = Array.from({ length: 12 }, (_, i) => (i * Math.PI * 2) / 12);
    return (
      <group ref={grpRef}>
        {angles.map((a, i) => (
          <mesh key={i} position={[Math.cos(a) * 0.62, 0, Math.sin(a) * 0.62]} rotation={[0, -a, Math.PI / 6]}>
            <torusGeometry args={[0.68, 0.0055, 8, 64]} />
            <meshStandardMaterial
              color={i % 2 === 0 ? palette.primary : palette.secondary}
              emissive={i % 2 === 0 ? palette.primary : palette.secondary}
              emissiveIntensity={1.65}
              transparent
              opacity={opacity * 0.85}
              toneMapped={false}
            />
          </mesh>
        ))}
      </group>
    );
  }

  return null;
}

/* ─────────────────────────── SLOT 4: OUTER DOME / ENCLOSURE ─────────────────────────── */

function DomeSlotContent({
  variant,
  palette,
  taste,
  opacity,
  speed,
  audioEnergyRef,
}: {
  variant: DomeVariantId;
  palette: KeyAvatarPaletteConfig;
  taste: KeyAvatarConfig["taste"];
  opacity: number;
  speed: number;
  audioEnergyRef: React.MutableRefObject<number>;
}) {
  const domeRef = useRef<THREE.Group | null>(null);
  const fullereneGeom = useMemo(
    () => (variant === "fullerene-tesseract-crystal" ? buildFullereneLiquidGlassDomeGeometry(1.62) : null),
    [variant],
  );
  const cageScale = Math.max(0.2, (1.45 - taste.domeTransparency * 1.05) * opacity);
  const fullereneOuterMat = useMemo(
    () => createTesseractCrystalCageMaterial(palette, 0, 0.78 * cageScale),
    [palette, cageScale],
  );
  const fullereneInnerMat = useMemo(
    () => createTesseractCrystalCageMaterial(palette, Math.PI, 0.36 * cageScale),
    [palette, cageScale],
  );
  const haloMatA = useMemo(
    () => createCelestialHaloMaterial(palette.core, palette.primary, palette.ivory, 1.35 * opacity, 0),
    [palette.core, palette.primary, palette.ivory, opacity],
  );
  const haloMatB = useMemo(
    () => createCelestialHaloMaterial(palette.secondary, palette.core, palette.ivory, 1.35 * opacity, Math.PI * 0.7),
    [palette.secondary, palette.core, palette.ivory, opacity],
  );

  const lotusAngles = useMemo(() => Array.from({ length: 18 }, (_, i) => (i * Math.PI * 2) / 18), []);
  const seedAngles = useMemo(() => Array.from({ length: 6 }, (_, i) => (i * Math.PI * 2) / 6), []);
  const dashAngles = useMemo(() => Array.from({ length: 16 }, (_, i) => (i * Math.PI * 2) / 16), []);
  const cardinals = useMemo(() => [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2], []);

  useFrame((clockState) => {
    if (!domeRef.current) return;
    const t = prefersReducedMotion() ? 0.5 : clockState.clock.getElapsedTime() * speed;
    domeRef.current.rotation.y = t * 0.12;
    domeRef.current.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.material instanceof THREE.ShaderMaterial) {
        if (obj.material.uniforms.uTime) obj.material.uniforms.uTime.value = t;
        if (obj.material.uniforms.uAudio) obj.material.uniforms.uAudio.value = audioEnergyRef.current;
      }
    });
  });

  if (variant === "lotus-of-life-18") {
    const lotusAlpha = Math.max(0.15, (1.25 - taste.domeTransparency * 0.65) * opacity);
    return (
      <group ref={domeRef}>
        {lotusAngles.map((angle, idx) => (
          <mesh key={idx} position={[Math.cos(angle) * 0.84, -0.1, Math.sin(angle) * 0.84]} rotation={[0, -angle, Math.PI / 9]}>
            <torusGeometry args={[0.98, 0.005, 8, 84]} />
            <meshStandardMaterial
              color={idx % 2 === 0 ? palette.core : palette.secondary}
              emissive={idx % 2 === 0 ? palette.primary : palette.secondary}
              emissiveIntensity={1.65}
              transparent
              opacity={lotusAlpha}
              toneMapped={false}
            />
          </mesh>
        ))}
        <mesh position={[0, -0.1, 0]}>
          <torusGeometry args={[1.82, 0.006, 10, 128]} />
          <meshStandardMaterial
            color={palette.ivory}
            emissive={palette.primary}
            emissiveIntensity={1.45}
            transparent
            opacity={lotusAlpha * 0.85}
            toneMapped={false}
          />
        </mesh>
      </group>
    );
  }

  if (variant === "fullerene-tesseract-crystal" && fullereneGeom) {
    return (
      <group ref={domeRef}>
        <mesh geometry={fullereneGeom} material={fullereneOuterMat} />
        <mesh geometry={fullereneGeom} scale={0.84} rotation={[0.35, 0.6, -0.25]} material={fullereneInnerMat} />
      </group>
    );
  }

  if (variant === "diamond-crystal-sanctuary") {
    const alpha = Math.max(0.18, (1.25 - taste.domeTransparency * 0.65) * opacity);
    return (
      <group ref={domeRef}>
        <mesh scale={[1.15, 1.48, 1.15]}>
          <octahedronGeometry args={[1.26, 0]} />
          <meshBasicMaterial color={palette.core} wireframe transparent opacity={alpha} toneMapped={false} />
        </mesh>
        <mesh scale={[0.92, 1.18, 0.92]} rotation={[0, Math.PI / 4, 0]}>
          <octahedronGeometry args={[1.12, 0]} />
          <meshBasicMaterial color={palette.secondary} wireframe transparent opacity={alpha * 0.75} toneMapped={false} />
        </mesh>
      </group>
    );
  }

  if (variant === "runic-halo-crown") {
    const glyphs = Array.from({ length: 8 }, (_, i) => (i * Math.PI * 2) / 8);
    return (
      <group ref={domeRef} position={[0, 1.15, 0]}>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[1.05, 0.012, 10, 84]} />
          <meshBasicMaterial color={palette.core} transparent opacity={opacity * 0.9} toneMapped={false} />
        </mesh>
        <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0.14, 0]}>
          <torusGeometry args={[0.84, 0.008, 8, 72]} />
          <meshBasicMaterial color={palette.secondary} transparent opacity={opacity * 0.78} toneMapped={false} />
        </mesh>
        {glyphs.map((a, i) => (
          <mesh key={i} position={[Math.cos(a) * 1.05, 0.06, Math.sin(a) * 1.05]}>
            <octahedronGeometry args={[0.048, 0]} />
            <meshBasicMaterial color={i % 2 === 0 ? palette.ivory : palette.primary} transparent opacity={opacity} toneMapped={false} />
          </mesh>
        ))}
      </group>
    );
  }

  if (variant === "celestial-halos") {
    return (
      <group ref={domeRef}>
        <mesh rotation={[Math.PI / 2.25, 0.18, 0]} material={haloMatA}>
          <torusGeometry args={[1.55, 0.011, 10, 128]} />
        </mesh>
        <mesh rotation={[-Math.PI / 2.6, 0.65, 0.25]} material={haloMatB}>
          <torusGeometry args={[1.82, 0.0085, 10, 128]} />
        </mesh>
        <mesh rotation={[0.32, -0.45, Math.PI / 3]} material={haloMatA}>
          <torusGeometry args={[2.08, 0.0065, 10, 128]} />
        </mesh>
      </group>
    );
  }

  if (variant === "astrolabe-gimbals") {
    return (
      <group ref={domeRef}>
        <mesh>
          <torusGeometry args={[1.64, 0.012, 12, 128]} />
          <meshStandardMaterial color={palette.core} emissive={palette.primary} emissiveIntensity={1.6} transparent opacity={opacity} toneMapped={false} />
        </mesh>
        <mesh rotation={[0.5, 0.35, 0]}>
          <torusGeometry args={[1.44, 0.008, 10, 112]} />
          <meshStandardMaterial color={palette.secondary} emissive={palette.secondary} emissiveIntensity={1.55} transparent opacity={opacity * 0.9} toneMapped={false} />
        </mesh>
        <mesh rotation={[-0.45, 0.8, 0.5]}>
          <torusGeometry args={[1.24, 0.007, 10, 96]} />
          <meshStandardMaterial color={palette.ivory} emissive={palette.core} emissiveIntensity={1.4} transparent opacity={opacity * 0.8} toneMapped={false} />
        </mesh>
      </group>
    );
  }

  if (variant === "diamond-seal-rings") {
    return (
      <group ref={domeRef}>
        <mesh>
          <torusGeometry args={[1.38, 0.014, 10, 120]} />
          <meshStandardMaterial color={palette.secondary} emissive={palette.secondary} emissiveIntensity={1.7} transparent opacity={opacity} toneMapped={false} />
        </mesh>
        {dashAngles.map((a, i) => (
          <mesh key={i} rotation={[0, 0, a]}>
            <torusGeometry args={[1.76, 0.018, 8, 12, Math.PI / 14]} />
            <meshStandardMaterial color={palette.primary} emissive={palette.primary} emissiveIntensity={1.75} transparent opacity={opacity} toneMapped={false} />
          </mesh>
        ))}
        {cardinals.map((a, i) => (
          <mesh key={i} position={[Math.cos(a) * 1.76, Math.sin(a) * 1.76, 0]}>
            <torusGeometry args={[0.1, 0.014, 8, 24]} />
            <meshStandardMaterial color={palette.ivory} emissive={palette.primary} emissiveIntensity={2.0} transparent opacity={opacity} toneMapped={false} />
          </mesh>
        ))}
      </group>
    );
  }

  if (variant === "seed-of-life-dome") {
    const alpha = Math.max(0.15, (1.2 - taste.domeTransparency * 0.65) * opacity);
    return (
      <group ref={domeRef}>
        {seedAngles.map((a, i) => (
          <mesh key={i} position={[Math.cos(a) * 0.72, Math.sin(a) * 0.72, 0]}>
            <torusGeometry args={[0.92, 0.006, 8, 72]} />
            <meshStandardMaterial color={palette.dome} emissive={palette.primary} emissiveIntensity={1.35} transparent opacity={alpha} toneMapped={false} />
          </mesh>
        ))}
        <mesh>
          <torusGeometry args={[1.64, 0.007, 10, 96]} />
          <meshStandardMaterial color={palette.secondary} emissive={palette.secondary} emissiveIntensity={1.45} transparent opacity={alpha} toneMapped={false} />
        </mesh>
      </group>
    );
  }

  return null;
}

/* ─────────────────────────── SLOT 5: ORBITALS & SENTINELS ─────────────────────────── */

function OrbitalsSlotContent({
  variant,
  palette,
  opacity,
  speed,
  count = 3,
}: {
  variant: OrbitalsVariantId;
  palette: KeyAvatarPaletteConfig;
  opacity: number;
  speed: number;
  count?: number;
}) {
  const grpRef = useRef<THREE.Group | null>(null);
  const ringCount = Math.max(1, Math.min(6, Math.round(count)));
  const rings = useMemo(
    () =>
      Array.from({ length: ringCount }, (_, i) => ({
        euler: [
          (i * Math.PI) / ringCount + 0.38,
          (i * Math.PI * PHI) / ringCount,
          0.22 * (i % 2 === 0 ? 1 : -1),
        ] as [number, number, number],
        radius: 1.56 + (i % 3) * 0.14,
      })),
    [ringCount],
  );

  useFrame((clockState) => {
    if (!grpRef.current || prefersReducedMotion()) return;
    const t = clockState.clock.getElapsedTime() * 0.28 * speed;
    grpRef.current.children.forEach((child, idx) => {
      child.rotation.z = t * (idx % 2 === 0 ? 1 : -0.82);
    });
  });

  if (variant === "none") return null;

  return (
    <group ref={grpRef}>
      {rings.map((ring, idx) => {
        const col = idx % 2 === 0 ? palette.primary : palette.secondary;
        return (
          <group key={idx} rotation={ring.euler}>
            <mesh>
              <torusGeometry args={[ring.radius, 0.0075, 10, 112]} />
              <meshStandardMaterial color={col} emissive={col} emissiveIntensity={1.7} transparent opacity={opacity * 0.85} toneMapped={false} />
            </mesh>
            {[0, Math.PI].map((ang, sIdx) => (
              <group key={sIdx} position={[Math.cos(ang) * ring.radius, Math.sin(ang) * ring.radius, 0]}>
                {variant === "sacred-rune-orbitals" ? (
                  <mesh rotation={[0, 0, sIdx * 0.5]}>
                    <octahedronGeometry args={[0.095, 0]} />
                    <meshStandardMaterial color={palette.ivory} emissive={col} emissiveIntensity={2.3} wireframe transparent opacity={opacity} toneMapped={false} />
                  </mesh>
                ) : (
                  <mesh>
                    <sphereGeometry args={[0.075, 14, 14]} />
                    <meshStandardMaterial color={palette.ivory} emissive={col} emissiveIntensity={2.4} transparent opacity={opacity} toneMapped={false} />
                  </mesh>
                )}
              </group>
            ))}
          </group>
        );
      })}
    </group>
  );
}

/* ─────────────────────────── SLOT 6: ATMOSPHERE & STARS ─────────────────────────── */

function AtmosphereSlotContent({
  variant,
  palette,
  opacity,
  speed,
}: {
  variant: AtmosphereVariantId;
  palette: KeyAvatarPaletteConfig;
  opacity: number;
  speed: number;
}) {
  const instRef = useRef<THREE.InstancedMesh | null>(null);

  const starCoords = useMemo(() => {
    if (variant === "celestial-star-motes") return fibonacciSphereOffsets(140, 2.35);
    if (variant === "neural-synapses") return fibonacciSphereOffsets(32, 1.35);
    if (variant === "symmetric-6-motes") {
      return [
        [0, 2.15, 0],
        [0, -2.15, 0],
        [2.05, 0.52, 0.2],
        [-2.05, 0.52, -0.2],
        [1.9, -0.92, -0.3],
        [-1.9, -0.92, 0.3],
      ] as [number, number, number][];
    }
    return [] as [number, number, number][];
  }, [variant]);

  // Collapse 140 separate draw calls into ONE GPU InstancedMesh draw call!
  useLayoutEffect(() => {
    const mesh = instRef.current;
    if (!mesh || starCoords.length === 0) return;
    const dummy = new THREE.Object3D();
    const colorA = new THREE.Color(palette.core);
    const colorB = new THREE.Color(palette.secondary);
    const radius = variant === "celestial-star-motes" ? 0.018 : 0.032;
    for (let i = 0; i < starCoords.length; i += 1) {
      const [x, y, z] = starCoords[i];
      dummy.position.set(x, y, z);
      dummy.scale.setScalar(radius);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, i % 2 === 0 ? colorA : colorB);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [starCoords, variant, palette.core, palette.secondary]);

  useFrame((clockState) => {
    if (!instRef.current || prefersReducedMotion()) return;
    instRef.current.rotation.y = clockState.clock.getElapsedTime() * 0.06 * speed;
  });

  if (variant === "none" || starCoords.length === 0) return null;

  return (
    <instancedMesh ref={instRef} args={[undefined, undefined, starCoords.length]}>
      <octahedronGeometry args={[1, 0]} />
      <meshBasicMaterial color={palette.ivory} transparent opacity={opacity} toneMapped={false} />
    </instancedMesh>
  );
}

/* ─────────────────────────── MASTER 6-SLOT SCENE ─────────────────────────── */

export interface KeyWardrobeSceneProps {
  config: KeyAvatarConfig;
  palette: KeyAvatarPaletteConfig;
  explodeRef: React.MutableRefObject<number>;
  audioEnergyRef: React.MutableRefObject<number>;
  hot: boolean;
  selectedSlot?: WardrobeSlotId | null;
  onSelectSlot?: (slotId: WardrobeSlotId) => void;
  onClickPortal: () => void;
  onHoverPortal: (hovered: boolean) => void;
}

export function KeyWardrobeScene({
  config,
  palette,
  explodeRef,
  audioEnergyRef,
  hot,
  selectedSlot = null,
  onSelectSlot,
  onClickPortal,
  onHoverPortal,
}: KeyWardrobeSceneProps) {
  const wardrobe = useMemo(
    () => normalizeKeyAvatarWardrobe(config.wardrobe, config.renderStyle),
    [config.wardrobe, config.renderStyle],
  );

  return (
    <group>
      {/* SLOT 1: CORE / EPICENTER */}
      <WardrobeSlotFrame
        slotId="core"
        slot={wardrobe.core}
        explodeFactor={0.18}
        explodeRef={explodeRef}
        audioEnergyRef={audioEnergyRef}
        selected={selectedSlot === "core"}
        selectionRadius={1.15}
        onSelectSlot={onSelectSlot}
      >
        <CoreSlotContent
          variant={wardrobe.core.variant}
          palette={slotPalette(palette, wardrobe.core.colorOverride)}
          config={config}
          speed={wardrobe.core.speed}
          audioEnergyRef={audioEnergyRef}
          explodeRef={explodeRef}
          hot={hot}
          onClickPortal={onClickPortal}
          onHoverPortal={onHoverPortal}
        />
      </WardrobeSlotFrame>

      {/* SLOT 2: DIMENSIONAL LATTICE */}
      <WardrobeSlotFrame
        slotId="lattice"
        slot={wardrobe.lattice}
        explodeFactor={0.32}
        explodeRef={explodeRef}
        audioEnergyRef={audioEnergyRef}
        selected={selectedSlot === "lattice"}
        selectionRadius={1.48}
        onSelectSlot={onSelectSlot}
      >
        <LatticeSlotContent
          variant={wardrobe.lattice.variant}
          palette={slotPalette(palette, wardrobe.lattice.colorOverride)}
          opacity={wardrobe.lattice.opacity}
          speed={wardrobe.lattice.speed}
        />
      </WardrobeSlotFrame>

      {/* SLOT 3: ENERGY / WAVE FIELD */}
      <WardrobeSlotFrame
        slotId="field"
        slot={wardrobe.field}
        explodeFactor={0.42}
        explodeRef={explodeRef}
        audioEnergyRef={audioEnergyRef}
        selected={selectedSlot === "field"}
        selectionRadius={1.65}
        onSelectSlot={onSelectSlot}
      >
        <FieldSlotContent
          variant={wardrobe.field.variant}
          palette={slotPalette(palette, wardrobe.field.colorOverride)}
          config={config}
          opacity={wardrobe.field.opacity}
          speed={wardrobe.field.speed}
          audioEnergyRef={audioEnergyRef}
        />
      </WardrobeSlotFrame>

      {/* SLOT 4: OUTER DOME / ENCLOSURE */}
      <WardrobeSlotFrame
        slotId="dome"
        slot={wardrobe.dome}
        explodeFactor={0.56}
        explodeRef={explodeRef}
        audioEnergyRef={audioEnergyRef}
        selected={selectedSlot === "dome"}
        selectionRadius={1.92}
        onSelectSlot={onSelectSlot}
      >
        <DomeSlotContent
          variant={wardrobe.dome.variant}
          palette={slotPalette(palette, wardrobe.dome.colorOverride)}
          taste={config.taste}
          opacity={wardrobe.dome.opacity}
          speed={wardrobe.dome.speed}
          audioEnergyRef={audioEnergyRef}
        />
      </WardrobeSlotFrame>

      {/* SLOT 5: ORBITALS & SENTINELS */}
      <WardrobeSlotFrame
        slotId="orbitals"
        slot={wardrobe.orbitals}
        explodeFactor={0.68}
        explodeRef={explodeRef}
        audioEnergyRef={audioEnergyRef}
        selected={selectedSlot === "orbitals"}
        selectionRadius={2.05}
        onSelectSlot={onSelectSlot}
      >
        <OrbitalsSlotContent
          variant={wardrobe.orbitals.variant}
          palette={slotPalette(palette, wardrobe.orbitals.colorOverride)}
          opacity={wardrobe.orbitals.opacity}
          speed={wardrobe.orbitals.speed}
          count={wardrobe.orbitals.count}
        />
      </WardrobeSlotFrame>

      {/* SLOT 6: ATMOSPHERE & STARS */}
      <WardrobeSlotFrame
        slotId="atmosphere"
        slot={wardrobe.atmosphere}
        explodeFactor={0.82}
        explodeRef={explodeRef}
        audioEnergyRef={audioEnergyRef}
        selected={selectedSlot === "atmosphere"}
        selectionRadius={2.28}
        onSelectSlot={onSelectSlot}
      >
        <AtmosphereSlotContent
          variant={wardrobe.atmosphere.variant}
          palette={slotPalette(palette, wardrobe.atmosphere.colorOverride)}
          opacity={wardrobe.atmosphere.opacity}
          speed={wardrobe.atmosphere.speed}
        />
      </WardrobeSlotFrame>
    </group>
  );
}
