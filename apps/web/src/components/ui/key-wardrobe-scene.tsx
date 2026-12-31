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
import { prefersReducedMotionCached, useDisposeThree } from "@/lib/key-avatar/three-gpu-hygiene";

const prefersReducedMotion = prefersReducedMotionCached;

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

/**
 * Generates smooth 2D perimeter points for the iconic Option A Sacred Keyhole silhouette:
 * circular upper bow seamlessly joined to a crisply tapered trapezoidal slot.
 */
function buildObsidianKeyholeContour(bowRadius = 0.27, bowY = 0.21, baseY = -0.49): THREE.Vector2[] {
  const neckHalfW = 0.125;
  const baseHalfW = 0.205;
  const neckDy = Math.sqrt(Math.max(0.001, bowRadius * bowRadius - neckHalfW * neckHalfW));
  const startAngle = Math.atan2(-neckDy, neckHalfW);
  const endAngle = Math.PI - Math.atan2(-neckDy, neckHalfW) + Math.PI * 2;
  // Counter-clockwise arc from right neck over top of bow to left neck
  const arcSteps = 44;
  const pts: THREE.Vector2[] = [];
  const rightTheta = Math.atan2(-neckDy, neckHalfW);
  const leftTheta = Math.PI - rightTheta; // > PI/2, wraps over top
  const totalSweep = leftTheta - rightTheta;
  for (let i = 0; i <= arcSteps; i += 1) {
    const theta = rightTheta + (totalSweep * i) / arcSteps;
    pts.push(new THREE.Vector2(Math.cos(theta) * bowRadius, bowY + Math.sin(theta) * bowRadius));
  }
  void startAngle;
  void endAngle;
  // Left slanted edge down to bottom-left rounded corner
  const sideSteps = 10;
  const neckY = bowY - neckDy;
  for (let i = 1; i <= sideSteps; i += 1) {
    const u = i / sideSteps;
    pts.push(
      new THREE.Vector2(
        -neckHalfW - (baseHalfW - neckHalfW) * u,
        neckY + (baseY - neckY) * u,
      ),
    );
  }
  // Bottom horizontal edge from left to right
  const baseSteps = 8;
  for (let i = 1; i <= baseSteps; i += 1) {
    const u = i / baseSteps;
    pts.push(new THREE.Vector2(-baseHalfW + baseHalfW * 2 * u, baseY));
  }
  // Right slanted edge back up toward right neck
  for (let i = 1; i < sideSteps; i += 1) {
    const u = i / sideSteps;
    pts.push(
      new THREE.Vector2(
        baseHalfW - (baseHalfW - neckHalfW) * u,
        baseY + (neckY - baseY) * u,
      ),
    );
  }
  return pts;
}

/**
 * Option A Sacred Obsidian Keyhole Halo:
 * Abyssal #000000 keyhole portal outlined by a dual-layered glowing golden-amber
 * filament rim with warm radial inner light cast into the surrounding geodesic lattice.
 */
function CoreObsidianKeyholeHalo({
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
  const groupRef = useRef<THREE.Group | null>(null);
  const glowMatRef = useRef<THREE.ShaderMaterial | null>(null);

  const { extrudeGeom, innerRimFront, innerRimBack, outerHaloRim, glowMaterial } = useMemo(() => {
    const pts2D = buildObsidianKeyholeContour(0.265, 0.21, -0.47);
    const shape = new THREE.Shape(pts2D);
    const extrude = new THREE.ExtrudeGeometry(shape, {
      depth: 0.11,
      bevelEnabled: true,
      bevelThickness: 0.018,
      bevelSize: 0.012,
      bevelSegments: 3,
      curveSegments: 24,
    });
    extrude.translate(0, 0, -0.055);

    const makeRimCurve = (zOffset: number, radialScale: number) =>
      new THREE.CatmullRomCurve3(
        pts2D.map((p) => new THREE.Vector3(p.x * radialScale, p.y * radialScale, zOffset)),
        true,
        "catmullrom",
        0.15,
      );

    const frontTube = new THREE.TubeGeometry(makeRimCurve(0.068, 1.01), 120, 0.022, 10, true);
    const backTube = new THREE.TubeGeometry(makeRimCurve(-0.068, 1.01), 120, 0.018, 8, true);
    const haloTube = new THREE.TubeGeometry(makeRimCurve(0.0, 1.065), 120, 0.046, 10, true);

    const glowMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uColorInner: { value: new THREE.Color(palette.core) },
        uColorOuter: { value: new THREE.Color(palette.primary) },
        uColorAurora: { value: new THREE.Color(palette.secondary) },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        varying vec2 vUv;
        uniform float uTime;
        uniform vec3 uColorInner;
        uniform vec3 uColorOuter;
        uniform vec3 uColorAurora;
        void main() {
          vec2 p = (vUv - 0.5) * 2.0;
          float d = length(p);
          if (d >= 1.0) discard;
          float pulse = 0.92 + 0.08 * sin(uTime * 1.8);
          float coreGlow = exp(-d * d * 4.4) * 0.56 * pulse;
          float outerHaze = pow(max(0.0, 1.0 - d), 2.8) * 0.24;
          vec3 col = mix(uColorInner, uColorOuter, smoothstep(0.12, 0.65, d));
          float sideBias = smoothstep(0.05, 0.85, p.x * 0.6 - p.y * 0.35 + 0.25);
          col = mix(col, uColorAurora, sideBias * 0.22 * smoothstep(0.32, 0.9, d));
          float alpha = (coreGlow + outerHaze) * smoothstep(1.0, 0.72, d);
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });

    return {
      extrudeGeom: extrude,
      innerRimFront: frontTube,
      innerRimBack: backTube,
      outerHaloRim: haloTube,
      glowMaterial: glowMat,
    };
  }, [palette.core, palette.primary, palette.secondary]);
  useDisposeThree([extrudeGeom, innerRimFront, innerRimBack, outerHaloRim, glowMaterial]);

  useFrame((clockState) => {
    const t = prefersReducedMotion() ? 0 : clockState.clock.getElapsedTime() * speed;
    const audio = audioEnergyRef.current;
    if (groupRef.current) {
      groupRef.current.rotation.y = Math.sin(t * 0.42) * 0.18;
      groupRef.current.rotation.x = Math.cos(t * 0.31) * 0.06;
      const s = (hot ? 1.06 : 1.0) + audio * 0.05;
      groupRef.current.scale.setScalar(s);
    }
    if (glowMatRef.current) {
      glowMatRef.current.uniforms.uTime.value = t;
    }
  });

  return (
    <group ref={groupRef}>
      {/* Soft warm radial golden-aurora aura behind the keyhole */}
      <mesh position={[0, -0.05, -0.09]}>
        <planeGeometry args={[2.15, 2.15]} />
        <primitive object={glowMaterial} ref={glowMatRef} attach="material" />
      </mesh>

      {/* Abyssal #000000 3D keyhole interior void */}
      <mesh
        geometry={extrudeGeom}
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
          color="#020203"
          roughness={0.85}
          metalness={0.15}
        />
      </mesh>

      {/* Crisp luminous inner front & back golden-ivory rims */}
      <mesh geometry={innerRimFront}>
        <meshStandardMaterial
          color={palette.ivory}
          emissive={palette.core}
          emissiveIntensity={hot ? 2.8 : 2.2}
          roughness={0.18}
          metalness={0.1}
          toneMapped={false}
        />
      </mesh>
      <mesh geometry={innerRimBack}>
        <meshStandardMaterial
          color={palette.core}
          emissive={palette.primary}
          emissiveIntensity={1.85}
          roughness={0.22}
          metalness={0.1}
          toneMapped={false}
        />
      </mesh>

      {/* Warm additive outer amber halo rim */}
      <mesh geometry={outerHaloRim}>
        <meshBasicMaterial
          color={palette.primary}
          transparent
          opacity={hot ? 0.56 : 0.4}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
    </group>
  );
}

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
    case "obsidian-keyhole-halo":
      return (
        <CoreObsidianKeyholeHalo
          palette={palette}
          speed={speed}
          audioEnergyRef={audioEnergyRef}
          hot={hot}
          onClickPortal={onClickPortal}
          onHoverPortal={onHoverPortal}
        />
      );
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
  useDisposeThree([v1Mat, torusGeoms, torusMatA, torusMatB, auroraMat, waveShellA, waveShellB]);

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
