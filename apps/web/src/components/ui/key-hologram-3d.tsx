"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { Canvas, useFrame } from "@react-three/fiber";
import { OrbitControls, PerformanceMonitor } from "@react-three/drei";
import { EffectComposer, Bloom } from "@react-three/postprocessing";
import { WebGLRecoveryHandler } from "@/components/ui/webgl-resilience";
import {
  isExtendedEditionStyle,
  KeyExtendedEditionAssembly,
  RevolvedKeyholeCore,
} from "@/components/ui/key-hologram-editions";
import { KeyGltfHybridAssembly } from "@/components/ui/key-gltf-hybrid-assembly";
import { KeyWardrobeScene } from "@/components/ui/key-wardrobe-scene";
import type { WardrobeSlotId } from "@/lib/key-avatar/key-avatar-wardrobe";
import type { LatticeMood } from "@/components/ui/key-lattice-field";
import type { KeyNpcState } from "@/components/ui/key-hologram-entity";
import { fireSensory } from "@/lib/sensory/sensory-engine";
import { prefersReducedMotionCached, useDisposeThree } from "@/lib/key-avatar/three-gpu-hygiene";
import {
  MOOD_PALETTES,
  OBSIDIAN_VOID_KEYHOLE_CONFIG,
  useKeyAvatarConfig,
  type KeyAvatarConfig,
  type KeyAvatarDomeConfig,
  type KeyAvatarOrbitalsConfig,
  type KeyAvatarPaletteConfig,
  type KeyAvatarPenteractConfig,
  type KeyAvatarPortalConfig,
  type KeyAvatarSingularityConfig,
} from "@/lib/key-avatar/key-avatar-config";
import {
  PENTERACT_5D_BRIDGE_EDGES,
  PENTERACT_INTERNAL_4CUBE_EDGES,
  PENTERACT_VERTS,
  PHI,
  cuboctahedralSpherePositions,
  projectVec5To3D,
  rotateVec5,
} from "@/lib/key-avatar/key-geometry-math";

export type KeyOrganId =
  | "nucleus"
  | "finance"
  | "people"
  | "temporal"
  | "marketing"
  | "operations"
  | "governance";

export interface KeyHologram3DProps {
  /** Pixel size of the square 3D holographic viewport (ignored if fullBleed is true). */
  size?: number;
  /** Fill parent container 100% (used by /key-studio). */
  fullBleed?: boolean;
  /** Living AI-NPC state (modulates 5D penteract fold speed, orbital velocity & portal pulse). */
  state?: KeyNpcState;
  /** Harmonic palette mood (used unless config.useCustomPalette is true). */
  mood?: LatticeMood;
  /** Allow pinch/scroll zoom in addition to full 360° 3D orbit rotation. */
  enableZoom?: boolean;
  /** Live user voice / microphone input amplitude (0..1) for biophysical reactivity. */
  voiceLevel?: number;
  /** Live KEY TTS / audio output amplitude (0..1) for speaking resonance. */
  outputLevel?: number;
  /** Optional 60fps mutable telemetry ref (zero React re-renders) for real-time FFT audio reactivity. */
  audioTelemetryRef?: { readonly current: { inputLevel: number; outputLevel: number } };
  /** Smoothly expands the Seed of Life dome, orbitals, sentinels & 5D penteract into Exploded View. */
  exploded?: boolean;
  /** Optional explicit config override (defaults to live stored KeyAvatarConfig layer). */
  config?: KeyAvatarConfig;
  /** Optional named built-in avatar preset shorthand (e.g. `"obsidian-void-keyhole"`). */
  preset?: "obsidian-void-keyhole";
  /** Currently selected Wardrobe Slot in `/key-studio` (renders luminous selection ring). */
  selectedSlot?: WardrobeSlotId | null;
  /** Fired when user taps a 3D Wardrobe Slot in `/key-studio`. */
  onSelectSlot?: (slot: WardrobeSlotId) => void;
  /** Temporarily disables OrbitControls while user is finger-sculpting a selected slot. */
  disableOrbitControls?: boolean;
  /** Callback when a user clicks the Keyhole Portal epicenter or an orbital sentinel node. */
  onSelectOrgan?: (organ: KeyOrganId) => void;
  /** Additional container classes. */
  className?: string;
}

const UP_AXIS = new THREE.Vector3(0, 1, 0);

const prefersReducedMotion = prefersReducedMotionCached;

const SEED_DOME_MERIDIANS: readonly [number, number, number][] = [
  [0, 0, 0],
  [0, Math.PI / 3, 0],
  [0, (2 * Math.PI) / 3, 0],
  [Math.PI / 2, 0, 0],
  [Math.PI / 3, Math.PI / 6, Math.PI / 4],
  [-Math.PI / 3, Math.PI / 6, -Math.PI / 4],
];

const ORGAN_CYCLE: readonly KeyOrganId[] = [
  "finance",
  "people",
  "temporal",
  "marketing",
  "operations",
  "governance",
];

function writeStrutMatrix(
  dummy: THREE.Object3D,
  a: THREE.Vector3,
  b: THREE.Vector3,
  radius: number,
  mid: THREE.Vector3,
  dir: THREE.Vector3,
  quat: THREE.Quaternion,
) {
  mid.addVectors(a, b).multiplyScalar(0.5);
  dir.subVectors(b, a);
  const len = dir.length();
  if (len < 1e-5) {
    dummy.scale.set(0, 0, 0);
    dummy.updateMatrix();
    return;
  }
  dir.divideScalar(len);
  quat.setFromUnitVectors(UP_AXIS, dir);
  dummy.position.copy(mid);
  dummy.quaternion.copy(quat);
  dummy.scale.set(radius, len, radius);
  dummy.updateMatrix();
}

/**
 * Crisp Animated Electromagnetic Spiral Filament Shader:
 * Drives razor-sharp 3D sacred-geometry tubes (Torus/Lotus of Life spirals,
 * 3D Seed of Life interlocking circles, Vector Equilibrium edges) with flowing
 * brand-coloured magnetic current pulses and gentle 5D harmonic wave undulation.
 * Zero cloudy blur — 100% crisp, high-definition 3D linework rotatable in 360°.
 */
function createSpiralMagneticFilamentMaterial(
  colorA: string,
  colorB: string,
  ivoryColor: string,
  meltAmount: number,
  coronaIntensity: number,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uAudio: { value: 0 },
      uColorA: { value: new THREE.Color(colorA) },
      uColorB: { value: new THREE.Color(colorB) },
      uIvory: { value: new THREE.Color(ivoryColor) },
      uMelt: { value: meltAmount },
      uCorona: { value: coronaIntensity },
    },
    vertexShader: `
      uniform float uTime;
      uniform float uAudio;
      uniform float uMelt;
      varying vec2 vUv;
      varying vec3 vPos;
      void main() {
        vUv = uv;
        float t = uTime * (1.0 + uAudio * 0.9);
        // Gentle harmonic radial breathing along spherical direction (preserves razor-thin tube cross-section!)
        vec3 radialDir = normalize(position + vec3(0.0001));
        float wave = sin(uv.x * 18.8495 - t * 2.6 + position.y * 3.8) * 0.022 * (0.4 + uMelt);
        float wave2 = cos(uv.x * 12.5663 + t * 1.9 + position.x * 3.5) * 0.014 * (0.4 + uMelt);
        vec3 displaced = position + radialDir * (wave + wave2);
        vPos = displaced;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(displaced, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uAudio;
      uniform vec3 uColorA;
      uniform vec3 uColorB;
      uniform vec3 uIvory;
      uniform float uCorona;
      varying vec2 vUv;
      varying vec3 vPos;
      void main() {
        float t = uTime * (1.0 + uAudio * 1.1);
        // Crisp travelling electromagnetic current pulses along each sacred-geometry line
        float pulse1 = pow(max(0.0, 0.5 + 0.5 * sin(vUv.x * 18.8495 - t * 3.4 + vPos.y * 3.0)), 6.0);
        float pulse2 = pow(max(0.0, 0.5 + 0.5 * cos(vUv.x * 12.5663 + t * 2.4 - vPos.x * 3.0)), 5.0);
        float blend = clamp(0.5 + 0.5 * sin(vUv.x * 6.28318 + t * 0.8 + vPos.z * 1.8), 0.0, 1.0);
        vec3 base = mix(uColorA, uColorB, blend);
        vec3 col = mix(base, uIvory, clamp(pulse1 * 0.72, 0.0, 0.85)) * (0.68 + pulse1 * 0.95 + pulse2 * 0.45) * (0.65 + uCorona * 0.32);
        float alpha = clamp(0.46 + pulse1 * 0.48 + pulse2 * 0.2, 0.0, 0.96);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

/**
 * Generates a single mathematical 3D Horn-Torus / Lotus-of-Life spiral meridian curve
 * sweeping 360° from pole to pole with golden twist around the central axis.
 */
function buildTorusLotusSpiralCurve(
  meridianIndex: number,
  totalMeridians: number,
  majorRadius: number,
  twistTurns: number,
): THREE.CatmullRomCurve3 {
  const basePhi = (meridianIndex / totalMeridians) * Math.PI * 2;
  const pts: THREE.Vector3[] = [];
  const segments = 64;
  for (let i = 0; i < segments; i += 1) {
    const theta = (i / segments) * Math.PI * 2;
    const phi = basePhi + theta * twistTurns;
    // Horn-Torus (Lotus of Life): R_major == R_minor => tight sacred vortex through center,
    // widened slightly by innerClearance so the 3D Keyhole Singularity sits cleanly inside!
    const r = majorRadius * (0.64 + 0.48 * Math.cos(theta));
    const y = majorRadius * 0.94 * Math.sin(theta);
    pts.push(new THREE.Vector3(r * Math.cos(phi), y, r * Math.sin(phi)));
  }
  return new THREE.CatmullRomCurve3(pts, true, "centripetal");
}

/**
 * Builds a true 3D sculpted beveled Keyhole ExtrudeGeometry centered at (0,0,0).
 */
function buildSculptedKeyholeGeometry(): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  const headR = 0.24;
  const headY = 0.21;
  const neckHalfW = 0.095;
  const baseHalfW = 0.185;
  const baseY = -0.44;
  const joinAngle = Math.asin(neckHalfW / headR);
  const startAngle = -Math.PI / 2 + joinAngle;
  const endAngle = (3 * Math.PI) / 2 - joinAngle;

  shape.absarc(0, headY, headR, startAngle, endAngle, false);
  shape.lineTo(-baseHalfW, baseY);
  shape.lineTo(baseHalfW, baseY);
  shape.closePath();

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: 0.22,
    bevelEnabled: true,
    bevelThickness: 0.045,
    bevelSize: 0.032,
    bevelSegments: 5,
    curveSegments: 36,
  });
  geom.translate(0, 0, -0.11);
  return geom;
}

/**
 * 12 equidistant cuboctahedral normal directions for a true 3D spherical Seed/Flower of Life.
 */
const SPHERICAL_SEED_NORMALS: readonly [number, number, number][] = [
  [1, 1, 0],
  [-1, 1, 0],
  [1, -1, 0],
  [-1, -1, 0],
  [1, 0, 1],
  [-1, 0, 1],
  [1, 0, -1],
  [-1, 0, -1],
  [0, 1, 1],
  [0, -1, 1],
  [0, 1, -1],
  [0, -1, -1],
];

const SEED_PETAL_ANGLES: readonly number[] = [
  0,
  Math.PI / 3,
  (2 * Math.PI) / 3,
  Math.PI,
  (4 * Math.PI) / 3,
  (5 * Math.PI) / 3,
];

/**
 * Miniature 3D Sacred-Geometry Rune orbiting along KEY's 3 orbitals.
 * Six authentic sacred geometries (Seed of Life, Merkaba, Vesica Piscis,
 * Seed-of-Life Twin, Vector Equilibrium, Sri Yantra Star) in brand glow.
 */
function SacredGeometryRuneNode({
  runeIndex,
  radius,
  haloRadius,
  showHalo,
  primaryColor,
  secondaryColor,
  ivoryColor,
  hot,
}: {
  runeIndex: number;
  radius: number;
  haloRadius: number;
  showHalo: boolean;
  primaryColor: string;
  secondaryColor: string;
  ivoryColor: string;
  hot: boolean;
}) {
  const spinRef = useRef<THREE.Group | null>(null);
  const kind = runeIndex % 6;
  const stroke = Math.max(0.0045, radius * 0.045);
  const emissiveBoost = hot ? 2.8 : 1.75;

  useFrame((clockState) => {
    if (!spinRef.current || prefersReducedMotion()) return;
    const t = clockState.clock.getElapsedTime();
    const dir = runeIndex % 2 === 0 ? 1 : -1;
    spinRef.current.rotation.z = t * 0.45 * dir + runeIndex;
    spinRef.current.rotation.y = Math.sin(t * 0.6 + runeIndex) * 0.45;
  });

  return (
    <group ref={spinRef}>
      {/* Invisible generous hit target for effortless mobile tap & hover */}
      <mesh visible={false}>
        <sphereGeometry args={[Math.max(radius * 1.45, 0.16), 8, 8]} />
        <meshBasicMaterial />
      </mesh>

      {/* Luminous central bindu point */}
      <mesh>
        <sphereGeometry args={[radius * 0.14, 12, 12]} />
        <meshStandardMaterial
          color={ivoryColor}
          emissive={ivoryColor}
          emissiveIntensity={emissiveBoost * 1.25}
          toneMapped={false}
        />
      </mesh>

      {/* Outer framing halo ring */}
      {showHalo && (
        <mesh>
          <torusGeometry args={[haloRadius, stroke * 0.85, 10, 40]} />
          <meshStandardMaterial
            color={secondaryColor}
            emissive={secondaryColor}
            emissiveIntensity={emissiveBoost * 0.85}
            transparent
            opacity={0.82}
            toneMapped={false}
          />
        </mesh>
      )}

      {/* 0 & 3: Miniature 7-Circle Seed of Life */}
      {(kind === 0 || kind === 3) && (
        <group>
          <mesh>
            <torusGeometry args={[radius * 0.48, stroke, 8, 32]} />
            <meshStandardMaterial
              color={primaryColor}
              emissive={primaryColor}
              emissiveIntensity={emissiveBoost}
              toneMapped={false}
            />
          </mesh>
          {SEED_PETAL_ANGLES.map((a, idx) => (
            <mesh
              key={idx}
              position={[Math.cos(a) * radius * 0.48, Math.sin(a) * radius * 0.48, 0]}
            >
              <torusGeometry args={[radius * 0.48, stroke * 0.9, 8, 28]} />
              <meshStandardMaterial
                color={idx % 2 === 0 ? primaryColor : secondaryColor}
                emissive={idx % 2 === 0 ? primaryColor : secondaryColor}
                emissiveIntensity={emissiveBoost * 0.95}
                toneMapped={false}
              />
            </mesh>
          ))}
        </group>
      )}

      {/* 1: Miniature 3D Merkaba (Interlocked Star Tetrahedron) */}
      {kind === 1 && (
        <group>
          <mesh>
            <tetrahedronGeometry args={[radius * 0.95, 0]} />
            <meshStandardMaterial
              color={primaryColor}
              emissive={primaryColor}
              emissiveIntensity={emissiveBoost}
              wireframe
              toneMapped={false}
            />
          </mesh>
          <mesh rotation={[Math.PI, Math.PI / 3, 0]}>
            <tetrahedronGeometry args={[radius * 0.95, 0]} />
            <meshStandardMaterial
              color={secondaryColor}
              emissive={secondaryColor}
              emissiveIntensity={emissiveBoost}
              wireframe
              toneMapped={false}
            />
          </mesh>
        </group>
      )}

      {/* 2: Miniature Vesica Piscis */}
      {kind === 2 && (
        <group>
          <mesh position={[-radius * 0.34, 0, 0]}>
            <torusGeometry args={[radius * 0.62, stroke, 8, 32]} />
            <meshStandardMaterial
              color={primaryColor}
              emissive={primaryColor}
              emissiveIntensity={emissiveBoost}
              toneMapped={false}
            />
          </mesh>
          <mesh position={[radius * 0.34, 0, 0]}>
            <torusGeometry args={[radius * 0.62, stroke, 8, 32]} />
            <meshStandardMaterial
              color={secondaryColor}
              emissive={secondaryColor}
              emissiveIntensity={emissiveBoost}
              toneMapped={false}
            />
          </mesh>
        </group>
      )}

      {/* 4: Miniature Vector Equilibrium (3 Orthogonal Great Circles + Octahedron) */}
      {kind === 4 && (
        <group>
          <mesh>
            <torusGeometry args={[radius * 0.85, stroke, 8, 32]} />
            <meshStandardMaterial
              color={primaryColor}
              emissive={primaryColor}
              emissiveIntensity={emissiveBoost}
              toneMapped={false}
            />
          </mesh>
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[radius * 0.85, stroke, 8, 32]} />
            <meshStandardMaterial
              color={secondaryColor}
              emissive={secondaryColor}
              emissiveIntensity={emissiveBoost}
              toneMapped={false}
            />
          </mesh>
          <mesh rotation={[0, Math.PI / 2, 0]}>
            <torusGeometry args={[radius * 0.85, stroke, 8, 32]} />
            <meshStandardMaterial
              color={ivoryColor}
              emissive={primaryColor}
              emissiveIntensity={emissiveBoost * 0.85}
              toneMapped={false}
            />
          </mesh>
          <mesh>
            <octahedronGeometry args={[radius * 0.56, 0]} />
            <meshStandardMaterial
              color={ivoryColor}
              emissive={secondaryColor}
              emissiveIntensity={emissiveBoost}
              wireframe
              toneMapped={false}
            />
          </mesh>
        </group>
      )}

      {/* 5: Miniature Sri Yantra / Hexagram Star Triangles */}
      {kind === 5 && (
        <group>
          <mesh rotation={[0, 0, Math.PI / 2]}>
            <torusGeometry args={[radius * 0.88, stroke * 1.05, 6, 3]} />
            <meshStandardMaterial
              color={primaryColor}
              emissive={primaryColor}
              emissiveIntensity={emissiveBoost}
              toneMapped={false}
            />
          </mesh>
          <mesh rotation={[0, 0, -Math.PI / 2]}>
            <torusGeometry args={[radius * 0.88, stroke * 1.05, 6, 3]} />
            <meshStandardMaterial
              color={secondaryColor}
              emissive={secondaryColor}
              emissiveIntensity={emissiveBoost}
              toneMapped={false}
            />
          </mesh>
        </group>
      )}
    </group>
  );
}

/**
 * Pure 5D Keyhole Rift Assembly:
 *  - Continuously Animated Layered Wavy Brand-Coloured 5D Soul Black-Hole Keyhole Rift at (0,0,0)
 *  - Optional Inner Crystal Core (disabled by default for pure zero-globe aesthetic)
 */
function GeodesicRiftAssembly({
  palette,
  sing,
  domeCfg,
  explodeSpread,
  explodeRef,
  audioEnergyRef,
  hot,
  onClickPortal,
  onHoverPortal,
}: {
  palette: KeyAvatarPaletteConfig;
  sing: KeyAvatarSingularityConfig;
  domeCfg: KeyAvatarDomeConfig;
  explodeSpread: number;
  explodeRef: React.MutableRefObject<number>;
  audioEnergyRef: React.MutableRefObject<number>;
  hot: boolean;
  onClickPortal: () => void;
  onHoverPortal: (hovered: boolean) => void;
}) {
  const innerSanctumRef = useRef<THREE.Mesh | null>(null);
  const torusFieldRef = useRef<THREE.Group | null>(null);
  const seedSphereRef = useRef<THREE.Group | null>(null);
  const merkabaRef = useRef<THREE.Group | null>(null);
  const keyholeCoreRef = useRef<THREE.Group | null>(null);

  const keyholeGeom = useMemo(() => buildSculptedKeyholeGeometry(), []);

  // 18 crisp mathematical Horn-Torus / Lotus-of-Life magnetic spiral meridians (integer twistTurns=1 => 100% seamless closed 3D loops!)
  const spiralTubes = useMemo(() => {
    const count = 18;
    const majorR = 1.24;
    return Array.from({ length: count }, (_, idx) => {
      const curve = buildTorusLotusSpiralCurve(idx, count, majorR, 1.0);
      return new THREE.TubeGeometry(curve, 96, 0.0052, 6, true);
    });
  }, []);

  // 12 equidistant 3D spherical Seed-of-Life interlocking ring orientations
  const seedRingQuats = useMemo(() => {
    const zAxis = new THREE.Vector3(0, 0, 1);
    return SPHERICAL_SEED_NORMALS.map(([nx, ny, nz]) => {
      const dir = new THREE.Vector3(nx, ny, nz).normalize();
      const q = new THREE.Quaternion().setFromUnitVectors(zAxis, dir);
      const pos = dir.clone().multiplyScalar(0.72);
      return { q, pos };
    });
  }, []);

  const primarySpiralMat = useMemo(
    () =>
      createSpiralMagneticFilamentMaterial(
        palette.primary,
        palette.core,
        palette.ivory,
        sing.meltAmount,
        sing.coronaIntensity,
      ),
    [palette.primary, palette.core, palette.ivory, sing.meltAmount, sing.coronaIntensity],
  );

  const secondarySpiralMat = useMemo(
    () =>
      createSpiralMagneticFilamentMaterial(
        palette.secondary,
        palette.primary,
        palette.ivory,
        sing.meltAmount,
        sing.coronaIntensity,
      ),
    [palette.secondary, palette.primary, palette.ivory, sing.meltAmount, sing.coronaIntensity],
  );

  const seedRingMat = useMemo(
    () =>
      createSpiralMagneticFilamentMaterial(
        palette.core,
        palette.secondary,
        palette.ivory,
        sing.meltAmount * 0.6,
        sing.coronaIntensity * 0.9,
      ),
    [palette.core, palette.secondary, palette.ivory, sing.meltAmount, sing.coronaIntensity],
  );

  const innerGlassMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.FrontSide,
        uniforms: {
          uIvory: { value: new THREE.Color(palette.ivory) },
          uSecondary: { value: new THREE.Color(palette.secondary) },
          uPrimary: { value: new THREE.Color(palette.primary) },
          uTint: { value: sing.glassTintOpacity },
        },
        vertexShader: `
          varying vec3 vNormal;
          varying vec3 vViewDir;
          void main() {
            vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
            vNormal = normalize(normalMatrix * normal);
            vViewDir = normalize(-mvPos.xyz);
            gl_Position = projectionMatrix * mvPos;
          }
        `,
        fragmentShader: `
          uniform vec3 uIvory;
          uniform vec3 uSecondary;
          uniform vec3 uPrimary;
          uniform float uTint;
          varying vec3 vNormal;
          varying vec3 vViewDir;
          void main() {
            vec3 n = normalize(vNormal);
            vec3 v = normalize(vViewDir);
            float ndv = abs(dot(n, v));
            float rim = pow(1.0 - ndv, 4.2);
            vec3 lDir = normalize(vec3(0.35, 0.85, 0.52));
            float spec = pow(max(0.0, dot(n, normalize(lDir + v))), 48.0);
            vec3 col = mix(uSecondary, uIvory, clamp(rim * 0.8 + spec, 0.0, 1.0)) + uPrimary * rim * 0.3;
            float alpha = clamp((rim * 0.62 + spec * 0.48 + 0.015) * (0.55 + uTint * 0.85), 0.0, 0.72);
            gl_FragColor = vec4(col, alpha);
          }
        `,
      }),
    [palette.ivory, palette.secondary, palette.primary, sing.glassTintOpacity],
  );
  useDisposeThree([keyholeGeom, spiralTubes, primarySpiralMat, secondarySpiralMat, seedRingMat, innerGlassMat]);

  const innerR = domeCfg.radius * 0.74;

  useFrame((clockState) => {
    const reduced = prefersReducedMotion();
    const t = reduced ? 0.5 : clockState.clock.getElapsedTime();
    const ex = explodeRef.current * explodeSpread;
    const audio = audioEnergyRef.current;

    // Update crisp electromagnetic spiral filament shaders
    const updateShader = (grp: THREE.Group | null) => {
      if (!grp) return;
      grp.traverse((obj) => {
        if (obj instanceof THREE.Mesh && obj.material instanceof THREE.ShaderMaterial) {
          if (obj.material.uniforms.uTime) obj.material.uniforms.uTime.value = t;
          if (obj.material.uniforms.uAudio) obj.material.uniforms.uAudio.value = audio;
        }
      });
    };

    if (torusFieldRef.current) {
      torusFieldRef.current.rotation.y = t * 0.18;
      torusFieldRef.current.rotation.x = Math.sin(t * 0.24) * 0.14;
      torusFieldRef.current.scale.setScalar(sing.lensingRadius * (1 + ex * 0.28 + audio * 0.07));
      updateShader(torusFieldRef.current);
    }

    if (seedSphereRef.current) {
      seedSphereRef.current.rotation.y = -t * 0.12;
      seedSphereRef.current.rotation.z = t * 0.07;
      seedSphereRef.current.scale.setScalar(sing.lensingRadius * (1 + ex * 0.42 + audio * 0.05));
      updateShader(seedSphereRef.current);
    }

    if (merkabaRef.current) {
      merkabaRef.current.rotation.y = t * 0.28;
      merkabaRef.current.rotation.x = t * 0.16;
      merkabaRef.current.scale.setScalar(sing.lensingRadius * (1 + ex * 0.18 + audio * 0.09));
    }

    if (keyholeCoreRef.current) {
      keyholeCoreRef.current.scale.setScalar(sing.lensingRadius * (hot ? 1.07 : 1.0) * (1 + audio * 0.06));
    }

    if (innerSanctumRef.current) {
      innerSanctumRef.current.rotation.y = -t * domeCfg.rotationSpeed * 0.65;
      innerSanctumRef.current.scale.setScalar(1 + ex * 0.28);
    }
  });

  return (
    <group>
      {/* 1. EPICENTER: True 3D Sculpted Pitch-Black Keyhole Singularity with Razor-Sharp Ivory Rim */}
      <group
        ref={keyholeCoreRef}
        onPointerOver={(e) => {
          e.stopPropagation();
          onHoverPortal(true);
          fireSensory("detent");
        }}
        onPointerOut={() => onHoverPortal(false)}
        onClick={(e) => {
          e.stopPropagation();
          onClickPortal();
        }}
      >
        {/* Solid pitch-black #000000 3D beveled keyhole core */}
        <mesh geometry={keyholeGeom}>
          <meshBasicMaterial color="#000000" />
        </mesh>
        {/* Razor-sharp sunlit-ivory event-horizon outline shell visible from all 360° angles */}
        <mesh geometry={keyholeGeom} scale={[1.055, 1.04, 1.08]}>
          <meshStandardMaterial
            color={palette.ivory}
            emissive={palette.ivory}
            emissiveIntensity={hot ? 2.8 : 1.95}
            side={THREE.BackSide}
            toneMapped={false}
          />
        </mesh>
      </group>

      {/* 2. INNER SACRED GEOMETRY: Crisp 3D Star Tetrahedron (Merkaba) framing the Keyhole */}
      <group ref={merkabaRef}>
        <mesh>
          <tetrahedronGeometry args={[0.76, 0]} />
          <meshStandardMaterial
            color={palette.primary}
            emissive={palette.primary}
            emissiveIntensity={1.6}
            wireframe
            transparent
            opacity={0.72}
            toneMapped={false}
          />
        </mesh>
        <mesh rotation={[Math.PI, Math.PI / 3, 0]}>
          <tetrahedronGeometry args={[0.76, 0]} />
          <meshStandardMaterial
            color={palette.secondary}
            emissive={palette.secondary}
            emissiveIntensity={1.6}
            wireframe
            transparent
            opacity={0.72}
            toneMapped={false}
          />
        </mesh>
      </group>

      {/* 3. VOLUMETRIC TORUS / LOTUS OF LIFE: 18 Crisp 3D Spiral Magnetic-Field Meridians */}
      <group ref={torusFieldRef}>
        {spiralTubes.map((geom, idx) => (
          <mesh
            key={idx}
            geometry={geom}
            material={idx % 2 === 0 ? primarySpiralMat : secondarySpiralMat}
          />
        ))}
      </group>

      {/* 4. VOLUMETRIC 3D SPHERICAL SEED OF LIFE: 12 Equidistant Cuboctahedral Sacred Rings + Luminous Nodal Stars */}
      <group ref={seedSphereRef}>
        {seedRingQuats.map(({ q, pos }, idx) => (
          <group key={idx}>
            <mesh position={[pos.x, pos.y, pos.z]} quaternion={q} material={seedRingMat}>
              <torusGeometry args={[0.68, 0.0045, 8, 72]} />
            </mesh>
            {/* Luminous star-point node at each cuboctahedral vertex (matches approved V2 catalog) */}
            <mesh position={[pos.x * 1.48, pos.y * 1.48, pos.z * 1.48]}>
              <sphereGeometry args={[0.022, 10, 10]} />
              <meshStandardMaterial
                color={palette.ivory}
                emissive={idx % 2 === 0 ? palette.primary : palette.secondary}
                emissiveIntensity={2.4}
                toneMapped={false}
              />
            </mesh>
          </group>
        ))}
      </group>

      {/* 2. DEDICATED INNER OPTICAL-GLASS CRYSTAL CORE */}
      {domeCfg.enabled && (
        <mesh ref={innerSanctumRef} material={innerGlassMat}>
          <sphereGeometry args={[innerR, 56, 56]} />
        </mesh>
      )}
    </group>
  );
}

const V1_MERIDIAN_ANGLES: readonly number[] = [
  0,
  Math.PI / 6,
  Math.PI / 3,
  Math.PI / 2,
  (2 * Math.PI) / 3,
  (5 * Math.PI) / 6,
];

/**
 * V1 ("Pure 5D Keyhole Rift") — True 360° 3D Omnidirectional Edition:
 *  - Center: Vertically-revolved 3D rounded pitch-black Keyhole Singularity (solid 3D from all angles!)
 *  - Wave Field: 6 radial meridian planes (0°..150°) + 1 equatorial polar wave plane running the
 *    exact crisp V1 brand 5D standing-wave shader with view-angle facing fade (`abs(dot(n, v))`)
 *    so it NEVER collapses into a paper-thin 2D slice at any 360° rotation angle!
 */
function PureWaveRiftAssembly({
  palette,
  sing,
  taste,
  explodeSpread,
  explodeRef,
  audioEnergyRef,
  hot,
  onClickPortal,
  onHoverPortal,
}: {
  palette: KeyAvatarPaletteConfig;
  sing: KeyAvatarSingularityConfig;
  taste: KeyAvatarConfig["taste"];
  explodeSpread: number;
  explodeRef: React.MutableRefObject<number>;
  audioEnergyRef: React.MutableRefObject<number>;
  hot: boolean;
  onClickPortal: () => void;
  onHoverPortal: (hovered: boolean) => void;
}) {
  const waveGroupRef = useRef<THREE.Group | null>(null);

  const createWaveSliceMaterial = useCallback(
    (polarMode: boolean) =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        uniforms: {
          uTime: { value: 0 },
          uPrimary: { value: new THREE.Color(palette.primary) },
          uSecondary: { value: new THREE.Color(palette.secondary) },
          uCore: { value: new THREE.Color(palette.core) },
          uIvory: { value: new THREE.Color(palette.ivory) },
          uMelt: { value: sing.meltAmount },
          uCorona: { value: sing.coronaIntensity },
          uAudio: { value: 0 },
          uPolar: { value: polarMode ? 1.0 : 0.0 },
          uNegSpace: { value: taste.negativeSpace },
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
          uniform vec3 uCore;
          uniform vec3 uIvory;
          uniform float uMelt;
          uniform float uCorona;
          uniform float uAudio;
          uniform float uPolar;
          uniform float uNegSpace;
          varying vec2 vUv;
          varying vec3 vNormal;
          varying vec3 vViewDir;

          float smin(float a, float b, float k) {
            float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
            return mix(b, a, h) - k * h * (1.0 - h);
          }

          float sdTrapezoid(vec2 p, float r1, float r2, float he) {
            vec2 k1 = vec2(r2, he);
            vec2 k2 = vec2(r2 - r1, 2.0 * he);
            p.x = abs(p.x);
            vec2 ca = vec2(p.x - min(p.x, (p.y < 0.0) ? r1 : r2), abs(p.y) - he);
            vec2 cb = p - k1 + k2 * clamp(dot(k1 - p, k2) / dot(k2, k2), 0.0, 1.0);
            float s = (cb.x < 0.0 && ca.y < 0.0) ? -1.0 : 1.0;
            return s * sqrt(min(dot(ca, ca), dot(cb, cb)));
          }

          float sdKeyhole(vec2 p) {
            float head = length(p - vec2(0.0, 0.16)) - 0.19;
            float stem = sdTrapezoid(p - vec2(0.0, -0.16), 0.145, 0.078, 0.245);
            return smin(head, stem, 0.036);
          }

          void main() {
            // Smooth view-angle fade: edge-on slices fade cleanly to 0 (NEVER a flat 2D line!)
            float ndv = abs(dot(normalize(vNormal), normalize(vViewDir)));
            float facing = pow(smoothstep(0.24, 0.84, ndv), 1.65);
            if (facing < 0.004) discard;

            vec2 p = (vUv - 0.5) * 2.2;
            float r = length(p);
            float angle = atan(p.y, p.x);
            float t = uTime * (1.0 + uAudio * 1.2);

            // Meridian slices hug the 3D keyhole contour; polar slice hugs the circular top/bottom silhouette
            float baseD = mix(sdKeyhole(p), r - 0.22, uPolar);
            // Leave interior transparent so the real 3D RevolvedKeyholeCore renders cleanly inside
            float outsideMask = smoothstep(0.0, 0.035, baseD);
            if (outsideMask < 0.004) discard;

            float outerD = max(0.0, baseD);
            float w1 = sin(angle * 6.0 + t * 2.0 + outerD * 7.5) * 0.036 * (0.6 + uMelt);
            float w2 = cos(angle * 10.0 - t * 2.6 - outerD * 11.0) * 0.02 * (0.6 + uMelt);
            float w3 = sin(angle * 4.0 - t * 1.3) * 0.024 * (0.5 + uMelt);
            float warpedD = outerD + w1 + w2 + w3;

            // Live Taste Dial: wider ring spacing + sharper exponents = breathing negative space between moving lines
            float freqScale = 1.28 - uNegSpace * 0.52;
            float sharp = 9.0 + uNegSpace * 9.5;
            float ribbonA = pow(max(0.0, 0.5 + 0.5 * cos(warpedD * 32.0 * freqScale - t * 3.4)), sharp);
            float ribbonB = pow(max(0.0, 0.5 + 0.5 * cos((outerD - w1 * 1.25 + w3) * 24.0 * freqScale - t * 2.6 + 1.5)), sharp - 1.0);
            float ribbonC = pow(max(0.0, 0.5 + 0.5 * cos((outerD + w2 * 1.5) * 40.0 * freqScale - t * 4.0 + 3.1)), sharp + 2.0);

            float radialEnv = exp(-outerD * 2.55) * outsideMask;
            float flicker = 0.92 + 0.08 * sin(t * 6.0 + angle * 3.0);

            vec3 colA = mix(uIvory, uCore, clamp(outerD * 2.4, 0.0, 1.0));
            vec3 colB = mix(uPrimary, uSecondary, clamp(0.5 + 0.5 * sin(angle * 2.0 + t * 0.9 + outerD * 5.0), 0.0, 1.0));
            vec3 colC = mix(uSecondary, uPrimary, clamp(outerD * 2.0, 0.0, 1.0));

            // Pure crisp luminous ribbons with zero milky fill haze so deep-space black stays between lines
            vec3 waves = (
              colA * ribbonA * 1.65 +
              colB * ribbonB * 1.45 +
              colC * ribbonC * 1.15
            ) * radialEnv * flicker * uCorona;

            float edgeFade = 1.0 - smoothstep(0.76, 1.02, r);
            vec3 light = waves * edgeFade * facing;
            float finalAlpha = clamp(length(light) * 0.88, 0.0, 0.94);

            if (finalAlpha < 0.004) discard;
            gl_FragColor = vec4(light, finalAlpha);
          }
        `,
      }),
    [palette, sing, taste.negativeSpace],
  );

  const meridianMat = useMemo(() => createWaveSliceMaterial(false), [createWaveSliceMaterial]);
  const polarMat = useMemo(() => createWaveSliceMaterial(true), [createWaveSliceMaterial]);
  useDisposeThree([meridianMat, polarMat]);

  useFrame((clockState) => {
    const reduced = prefersReducedMotion();
    const t = reduced ? 0.5 : clockState.clock.getElapsedTime();
    const ex = explodeRef.current * explodeSpread;
    const audio = audioEnergyRef.current;

    if (waveGroupRef.current) {
      const portalScale = sing.lensingRadius * (hot ? 1.06 : 1.0) * (1 + ex * 0.24 + audio * 0.08);
      waveGroupRef.current.scale.setScalar(portalScale);
      waveGroupRef.current.traverse((obj) => {
        if (obj instanceof THREE.Mesh && obj.material instanceof THREE.ShaderMaterial) {
          if (obj.material.uniforms.uTime) obj.material.uniforms.uTime.value = t;
          if (obj.material.uniforms.uAudio) obj.material.uniforms.uAudio.value = audio;
        }
      });
    }
  });

  return (
    <group>
      {/* 1. TRUE 3D VERTICALLY-REVOLVED ROUNDED PITCH-BLACK KEYHOLE SINGULARITY */}
      <RevolvedKeyholeCore
        palette={palette}
        scale={sing.lensingRadius * 1.05}
        hot={hot}
        taste={taste}
        onClickPortal={onClickPortal}
        onHoverPortal={onHoverPortal}
      />

      {/* 2. 360° OMNIDIRECTIONAL CRISP V1 5D STANDING-WAVE FIELD (6 Meridians + 1 Polar Equatorial Plane) */}
      <group ref={waveGroupRef}>
        {V1_MERIDIAN_ANGLES.map((angle, idx) => (
          <mesh key={idx} rotation={[0, angle, 0]} renderOrder={5} material={meridianMat}>
            <planeGeometry args={[2.75, 2.75]} />
          </mesh>
        ))}
        <mesh rotation={[Math.PI / 2, 0, 0]} renderOrder={5} material={polarMat}>
          <planeGeometry args={[2.75, 2.75]} />
        </mesh>
      </group>
    </group>
  );
}

/**
 * Custom GLSL 4D/5D Flickering Magnetic Soul Black-Hole Keyhole Event-Horizon Shader.
 * Pure pitch-black gravitational singularity warped into a Keyhole silhouette with
 * continuous flickering, wavy magnetic plasma & 4D/5D dimensional phase-echo silhouettes.
 */
function createBlackHoleKeyholeMaterial(
  palette: KeyAvatarPaletteConfig,
  sing: KeyAvatarSingularityConfig,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
    uniforms: {
      uTime: { value: 0 },
      uPrimary: { value: new THREE.Color(palette.primary) },
      uSecondary: { value: new THREE.Color(palette.secondary) },
      uCore: { value: new THREE.Color(palette.core) },
      uIvory: { value: new THREE.Color(palette.ivory) },
      uMelt: { value: sing.meltAmount },
      uCorona: { value: sing.coronaIntensity },
      uAudio: { value: 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uPrimary;
      uniform vec3 uSecondary;
      uniform vec3 uCore;
      uniform vec3 uIvory;
      uniform float uMelt;
      uniform float uCorona;
      uniform float uAudio;
      varying vec2 vUv;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash(i);
        float b = hash(i + vec2(1.0, 0.0));
        float c = hash(i + vec2(0.0, 1.0));
        float d = hash(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float amp = 0.5;
        for (int i = 0; i < 4; i++) {
          v += amp * noise(p);
          p = p * 2.06 + vec2(1.7, 9.2);
          amp *= 0.5;
        }
        return v;
      }

      float smin(float a, float b, float k) {
        float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
        return mix(b, a, h) - k * h * (1.0 - h);
      }

      float sdTrapezoid(vec2 p, float r1, float r2, float he) {
        vec2 k1 = vec2(r2, he);
        vec2 k2 = vec2(r2 - r1, 2.0 * he);
        p.x = abs(p.x);
        vec2 ca = vec2(p.x - min(p.x, (p.y < 0.0) ? r1 : r2), abs(p.y) - he);
        vec2 cb = p - k1 + k2 * clamp(dot(k1 - p, k2) / dot(k2, k2), 0.0, 1.0);
        float s = (cb.x < 0.0 && ca.y < 0.0) ? -1.0 : 1.0;
        return s * sqrt(min(dot(ca, ca), dot(cb, cb)));
      }

      float sdKeyhole(vec2 p) {
        float head = length(p - vec2(0.0, 0.16)) - 0.195;
        float stem = sdTrapezoid(p - vec2(0.0, -0.16), 0.15, 0.08, 0.245);
        return smin(head, stem, 0.042);
      }

      void main() {
        vec2 p = (vUv - 0.5) * 2.25;
        float r = length(p);
        float angle = atan(p.y, p.x);

        // Living 4D/5D flickering magnetic soul turbulence
        float t = uTime * (0.85 + uAudio * 1.15);
        float flicker = 0.88 + 0.12 * sin(t * 7.3) * cos(t * 4.1 + r * 5.0);
        vec2 swirlUv = vec2(
          p.x * cos(r * 2.6 - t * 1.1) - p.y * sin(r * 2.6 - t * 1.1),
          p.x * sin(r * 2.6 - t * 1.1) + p.y * cos(r * 2.6 - t * 1.1)
        );
        float n1 = fbm(swirlUv * 3.8 + vec2(t * 0.45, -t * 0.36));
        float n2 = fbm(p * 6.2 - vec2(sin(t * 0.7) * 0.4, t * 1.05));
        float meltDisp = (n1 - 0.5) * 0.045 * uMelt + (n2 - 0.5) * 0.025 * uMelt;

        float d = sdKeyhole(p) + meltDisp;

        // 4D/5D phase-shifted dimensional echo silhouettes flickering around the keyhole soul
        vec2 echoShiftA = vec2(sin(t * 1.3) * 0.032, cos(t * 1.7) * 0.026);
        vec2 echoShiftB = vec2(-cos(t * 1.1) * 0.038, sin(t * 1.9) * 0.024);
        float dEchoA = sdKeyhole((p - echoShiftA) * 0.91) + meltDisp * 1.35;
        float dEchoB = sdKeyhole((p - echoShiftB) * 0.83) - meltDisp * 1.1;
        float echoRimA = exp(-abs(dEchoA) * 32.0) * (0.45 + 0.55 * sin(t * 3.4 + angle * 2.0));
        float echoRimB = exp(-abs(dEchoB) * 26.0) * (0.35 + 0.45 * cos(t * 2.7 - angle * 3.0));

        // Hardened pure pitch-black gravitational singularity inside the keyhole
        float insideMask = 1.0 - smoothstep(-0.011, 0.008, d);

        // Razor-sharp incandescent white-gold photon ring tightly hugging the keyhole rim
        float photonRing = exp(-abs(d) * 48.0) * (1.4 + n2 * 0.65) * flicker;

        // Wavy magnetic ferrofluid plasma wisps & supernova accretion corona
        float outerD = max(0.0, d);
        float magWaves = pow(max(0.0, 0.5 + 0.5 * sin(angle * 5.0 - t * 2.6 + n1 * 6.5)), 2.8);
        float corona = exp(-outerD * 7.8) * (0.45 + 0.75 * n1) * flicker;
        float plasmaTendrils = magWaves * exp(-outerD * 4.6) * 0.52;

        // Soul color gradient: incandescent white-gold rim -> molten solar amber -> electric cyan magnetic currents
        vec3 rimCol = mix(uPrimary, uIvory, clamp(photonRing * 0.92, 0.0, 1.0));
        vec3 coronaCol = mix(uSecondary, uPrimary, clamp(exp(-outerD * 3.8) + n2 * 0.35, 0.0, 1.0));
        vec3 echoCol = mix(uSecondary, uCore, 0.45);
        vec3 light = (
          rimCol * photonRing * 1.9 +
          coronaCol * (corona + plasmaTendrils) * 1.05 +
          echoCol * (echoRimA * 0.52 + echoRimB * 0.38)
        ) * uCorona;

        // Clean radial fade inside the central sanctum sphere
        float edgeFade = 1.0 - smoothstep(0.68, 1.02, r);
        light *= edgeFade;

        // Pure pitch-black opaque event horizon inside the keyhole
        vec3 finalCol = mix(light, vec3(0.0, 0.0, 0.0), insideMask);
        float glowAlpha = clamp(length(light) * 0.8, 0.0, 0.96);
        float finalAlpha = max(insideMask, glowAlpha) * edgeFade;

        if (finalAlpha < 0.004) discard;
        gl_FragColor = vec4(finalCol, finalAlpha);
      }
    `,
  });
}

/**
 * Single-Pass Analytical Ray-Sphere Intersection GLSL Shader for the 13-Sphere Crystal Dome
 * (1 central sanctum sphere + 12 equidistant 3D Cuboctahedral spheres).
 *
 * Eliminates WebGL triangle depth-sorting pops & disappearing/reappearing overlapping lines
 * completely: every ray-sphere hit and vesica-piscis rim is solved analytically in ONE pass!
 */
function createAnalyticalCrystalDomeMaterial(
  palette: KeyAvatarPaletteConfig,
  tintOpacity: number,
): THREE.ShaderMaterial {
  const dirs = cuboctahedralSpherePositions(1.0).map(([x, y, z]) => new THREE.Vector3(x, y, z));
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.BackSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uPrimary: { value: new THREE.Color(palette.primary) },
      uSecondary: { value: new THREE.Color(palette.secondary) },
      uIvory: { value: new THREE.Color(palette.ivory) },
      uOpacity: { value: tintOpacity },
      uCentralR: { value: 1.02 },
      uSubR: { value: 0.96 },
      uOffset: { value: 0.92 },
      uDirs: { value: dirs },
    },
    vertexShader: `
      varying vec3 vLocalPos;
      varying vec3 vLocalCam;
      void main() {
        vLocalPos = position;
        vLocalCam = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uPrimary;
      uniform vec3 uSecondary;
      uniform vec3 uIvory;
      uniform float uOpacity;
      uniform float uCentralR;
      uniform float uSubR;
      uniform float uOffset;
      uniform vec3 uDirs[12];
      varying vec3 vLocalPos;
      varying vec3 vLocalCam;

      // Closed-form analytical ray-sphere intersection: returns vec2(tNear, tFar), or (-1,-1) if miss
      vec2 intersectSphere(vec3 ro, vec3 rd, vec3 center, float radius) {
        vec3 oc = ro - center;
        float b = dot(oc, rd);
        float c = dot(oc, oc) - radius * radius;
        float h = b * b - c;
        if (h < 0.0) return vec2(-1.0);
        h = sqrt(h);
        return vec2(-b - h, -b + h);
      }

      // Accumulates crisp unbroken optical-crystal Fresnel rim for one analytical sphere
      vec4 evalSphereGlass(vec3 ro, vec3 rd, vec3 center, float radius, float weight, float isCenter) {
        vec2 hit = intersectSphere(ro, rd, center, radius);
        if (hit.y <= 0.0) return vec4(0.0);

        float t = hit.x > 0.0 ? hit.x : hit.y;
        vec3 p = ro + rd * t;
        vec3 n = normalize(p - center);
        float ndv = abs(dot(n, -rd));

        // Ultra-crisp continuous optical glass silhouette (zero polygon seams, zero disappearing lines!)
        float sharpRim = pow(1.0 - ndv, isCenter > 0.5 ? 5.6 : 6.4);
        float glassBody = pow(1.0 - ndv, 2.2) * 0.085;

        // Subtle cyan/gold optical chromatic dispersion along the crystal edge
        float wave = 0.5 + 0.5 * sin(p.y * 2.4 - uTime * 0.65 + atan(p.z, p.x) * 2.0);
        vec3 tint = mix(uPrimary, uSecondary, wave * 0.36);
        vec3 col = mix(tint, uIvory, clamp(sharpRim * 0.82, 0.0, 1.0));
        float intensity = (sharpRim * 0.95 + glassBody) * weight;
        return vec4(col * intensity, intensity);
      }

      void main() {
        vec3 ro = vLocalCam;
        vec3 rd = normalize(vLocalPos - vLocalCam);

        vec3 accCol = vec3(0.0);
        float accAlpha = 0.0;
        float hitCount = 0.0;

        // 1. Central sanctum sphere framing the Black-Hole Keyhole
        vec4 cHit = evalSphereGlass(ro, rd, vec3(0.0), uCentralR, 1.15, 1.0);
        accCol += cHit.rgb;
        accAlpha += cHit.a;
        if (cHit.a > 0.02) hitCount += 1.0;

        // 2. All 12 equidistant 3D Cuboctahedral intersecting crystal spheres evaluated in ONE pass
        for (int i = 0; i < 12; i++) {
          vec3 center = uDirs[i] * uOffset;
          vec4 sHit = evalSphereGlass(ro, rd, center, uSubR, 0.42, 0.0);
          accCol += sHit.rgb;
          accAlpha += sHit.a;
          if (sHit.a > 0.14) hitCount += 1.0;
        }

        // Subtle vesica-piscis luminosity boost where multiple crystal rims intersect cleanly
        float vesicaBoost = 1.0 + clamp((hitCount - 1.0) * 0.09, 0.0, 0.32);
        vec3 finalCol = accCol * vesicaBoost * (0.65 + uOpacity * 0.7);
        float finalAlpha = clamp(accAlpha * (0.58 + uOpacity * 0.65), 0.0, 0.88);

        if (finalAlpha < 0.004) discard;
        gl_FragColor = vec4(finalCol, finalAlpha);
      }
    `,
  });
}

/**
 * Direction 1 ("Gargantua Keyhole") + Living 5D Magnetic Soul Sanctum in True 3D Space:
 *  - Dedicated central sanctum holding the continuously animated flickering, wavy,
 *    magnetic 4D/5D Soul Black-Hole Keyhole at (0,0,0).
 *  - Encapsulated inside a Single-Pass Analytical Ray-Traced 13-Sphere Crystal Dome
 *    (1 central + 12 Cuboctahedral spheres) — 100% continuous unbroken glass rims with
 *    ZERO WebGL depth-sorting pops or disappearing/reappearing seams!
 *  - 6 quiet deep-space pinpoint sentinel stars.
 */
function SingularityVaultDoorAssembly({
  palette,
  sing,
  domeCfg,
  explodeSpread,
  explodeRef,
  audioEnergyRef,
  hot,
  onClickPortal,
  onHoverPortal,
  onClickSentinel,
}: {
  palette: KeyAvatarPaletteConfig;
  sing: KeyAvatarSingularityConfig;
  domeCfg: KeyAvatarDomeConfig;
  explodeSpread: number;
  explodeRef: React.MutableRefObject<number>;
  audioEnergyRef: React.MutableRefObject<number>;
  hot: boolean;
  onClickPortal: () => void;
  onHoverPortal: (hovered: boolean) => void;
  onClickSentinel: (organ: KeyOrganId) => void;
}) {
  const vaultMeshRef = useRef<THREE.Mesh | null>(null);
  const keyholePlaneRef = useRef<THREE.Mesh | null>(null);
  const sentinelHaloRef = useRef<THREE.Group | null>(null);

  const keyholeMat = useMemo(
    () => createBlackHoleKeyholeMaterial(palette, sing),
    [palette, sing],
  );

  const analyticalDomeMat = useMemo(
    () => createAnalyticalCrystalDomeMaterial(palette, sing.glassTintOpacity),
    [palette, sing.glassTintOpacity],
  );
  useDisposeThree([keyholeMat, analyticalDomeMat]);

  const centralR = domeCfg.radius * 0.54;
  const subSphereR = domeCfg.radius * 0.5;
  const baseOffset = domeCfg.radius * 0.48;
  const boundingR = domeCfg.radius * 2.15;

  useFrame((clockState) => {
    const reduced = prefersReducedMotion();
    const t = reduced ? 0.5 : clockState.clock.getElapsedTime();
    const ex = explodeRef.current * explodeSpread;
    const audio = audioEnergyRef.current;

    // 5D Flickering Magnetic Soul Black-Hole Keyhole always faces the viewer ominously
    if (keyholePlaneRef.current) {
      keyholePlaneRef.current.quaternion.copy(clockState.camera.quaternion);
      const portalScale = sing.lensingRadius * (hot ? 1.07 : 1.0) * (1 + ex * 0.14 + audio * 0.08);
      keyholePlaneRef.current.scale.setScalar(portalScale);
      const mat = keyholePlaneRef.current.material;
      if (mat instanceof THREE.ShaderMaterial) {
        mat.uniforms.uTime.value = t;
        mat.uniforms.uAudio.value = audio;
      }
    }

    // Rotate the Single-Pass Ray-Traced 13-Sphere Crystal Dome & expand radially in Exploded View
    if (vaultMeshRef.current) {
      vaultMeshRef.current.rotation.y = t * domeCfg.rotationSpeed * 0.7;
      vaultMeshRef.current.rotation.x = Math.sin(t * 0.16) * 0.14;
      const mat = vaultMeshRef.current.material;
      if (mat instanceof THREE.ShaderMaterial) {
        mat.uniforms.uTime.value = t;
        mat.uniforms.uCentralR.value = centralR;
        mat.uniforms.uSubR.value = subSphereR;
        mat.uniforms.uOffset.value = baseOffset + ex * 0.68;
      }
    }

    if (sentinelHaloRef.current) {
      sentinelHaloRef.current.rotation.y = -t * 0.08;
      sentinelHaloRef.current.scale.setScalar(1 + ex * 0.18);
    }
  });

  return (
    <group>
      {/* 1. DEDICATED CENTRAL SANCTUM: 5D Flickering Magnetic Soul Black-Hole Keyhole */}
      <mesh
        ref={keyholePlaneRef}
        material={keyholeMat}
        onPointerOver={(e) => {
          e.stopPropagation();
          onHoverPortal(true);
          fireSensory("detent");
        }}
        onPointerOut={() => onHoverPortal(false)}
        onClick={(e) => {
          e.stopPropagation();
          onClickPortal();
        }}
      >
        <planeGeometry args={[1.95, 1.95]} />
      </mesh>

      {/* 2. SINGLE-PASS ANALYTICAL RAY-TRACED 13-SPHERE CRYSTAL DOME (ZERO DISAPPEARING SEAMS!) */}
      {domeCfg.enabled && (
        <mesh ref={vaultMeshRef} material={analyticalDomeMat}>
          <sphereGeometry args={[boundingR, 32, 32]} />
        </mesh>
      )}

      {/* 3. DIRECTION 1 QUIET DEEP-SPACE PINPOINT SENTINEL STARS */}
      <group ref={sentinelHaloRef}>
        {ORGAN_CYCLE.map((organ, idx) => {
          const a = (idx * Math.PI) / 3 + Math.PI / 6;
          const sr = domeCfg.radius * 1.24;
          return (
            <group
              key={organ}
              position={[Math.cos(a) * sr, Math.sin(a) * sr, (idx % 2 === 0 ? 1 : -1) * 0.25]}
              onClick={(e) => {
                e.stopPropagation();
                onClickSentinel(organ);
              }}
            >
              <mesh>
                <sphereGeometry args={[0.042, 14, 14]} />
                <meshStandardMaterial
                  color={palette.ivory}
                  emissive={palette.core}
                  emissiveIntensity={2.6}
                  toneMapped={false}
                />
              </mesh>
            </group>
          );
        })}
      </group>
    </group>
  );
}

function createElectricLotusMaterial(
  colorHex: string,
  rimHex: string,
  baseOpacity: number,
  speed: number,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(colorHex) },
      uRimColor: { value: new THREE.Color(rimHex) },
      uOpacity: { value: baseOpacity },
      uSpeed: { value: speed },
    },
    vertexShader: `
      uniform float uTime;
      uniform float uSpeed;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      varying vec3 vWorldPos;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        // Subtle electromagnetic breathing ripple along the lotus field
        float wave = sin(position.y * 6.0 - uTime * (2.6 + uSpeed * 4.0) + position.x * 4.0) * 0.012;
        vec3 displaced = position + normal * wave;
        vec4 mvPos = modelViewMatrix * vec4(displaced, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        vWorldPos = displaced;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uColor;
      uniform vec3 uRimColor;
      uniform float uOpacity;
      uniform float uSpeed;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      varying vec3 vWorldPos;
      varying vec2 vUv;
      void main() {
        float ndv = abs(dot(normalize(vNormal), normalize(vViewDir)));
        float fresnel = pow(1.0 - ndv, 3.6);
        // Travelling electromagnetic plasma currents & harmonic interference shimmer
        float t = uTime * (1.8 + abs(uSpeed) * 6.0);
        float surgeA = sin(vWorldPos.y * 7.5 - t * 2.1 + atan(vWorldPos.z, vWorldPos.x) * 3.0);
        float surgeB = cos(vWorldPos.x * 6.0 + vWorldPos.z * 6.0 + t * 1.6);
        float current = pow(clamp(0.5 + 0.5 * (surgeA * 0.65 + surgeB * 0.35), 0.0, 1.0), 3.0);
        // Very transparent glass core, surging neon-electric filaments at edges & wave crests
        vec3 col = mix(uColor, uRimColor, clamp(fresnel * 0.7 + current * 0.6, 0.0, 1.0));
        float alpha = clamp((fresnel * 0.68 + current * 0.32 * (0.25 + fresnel)) * uOpacity, 0.0, 0.68);
        gl_FragColor = vec4(col * (1.05 + current * 0.85), alpha);
      }
    `,
  });
}

function createElectricFilamentMaterial(
  colorHex: string,
  accentHex: string,
  baseOpacity: number,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(colorHex) },
      uAccent: { value: new THREE.Color(accentHex) },
      uOpacity: { value: baseOpacity },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vPos;
      void main() {
        vUv = uv;
        vPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uColor;
      uniform vec3 uAccent;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vPos;
      void main() {
        // Surging bi-directional electric pulses travelling continuously around each Lotus torus ring
        float p1 = pow(0.5 + 0.5 * sin(vUv.x * 12.56637 - uTime * 3.8 + vPos.y * 2.2), 5.0);
        float p2 = pow(0.5 + 0.5 * sin(vUv.x * 6.28318 + uTime * 2.4 - vPos.x * 1.8), 4.0);
        float surge = clamp(p1 * 0.75 + p2 * 0.5, 0.0, 1.0);
        vec3 col = mix(uColor, uAccent, surge);
        float alpha = clamp(uOpacity * (0.32 + surge * 0.95), 0.0, 0.92);
        gl_FragColor = vec4(col * (1.1 + surge * 1.45), alpha);
      }
    `,
  });
}

function CameraRigSync({ distance, fov }: { distance: number; fov: number }) {
  const lastRef = useRef<{ distance: number; fov: number } | null>(null);
  useFrame((state) => {
    const prev = lastRef.current;
    if (prev && prev.distance === distance && prev.fov === fov) return;
    lastRef.current = { distance, fov };
    const cam = state.camera;
    if (cam instanceof THREE.PerspectiveCamera) {
      cam.fov = fov;
      const dir = cam.position.clone();
      if (dir.lengthSq() < 1e-4) dir.set(0, 0.35, 1);
      dir.normalize().multiplyScalar(distance);
      cam.position.copy(dir);
      cam.updateProjectionMatrix();
    }
  });
  return null;
}

function KeyholePortalEpicenter({
  palette,
  cfg,
  hot,
  onClick,
  onHoverChange,
}: {
  palette: KeyAvatarPaletteConfig;
  cfg: KeyAvatarPortalConfig;
  hot: boolean;
  onClick: () => void;
  onHoverChange: (hovered: boolean) => void;
}) {
  const keyholeOuterShape = useMemo(() => {
    const s = new THREE.Shape();
    s.absarc(0, 0.105, 0.135, -Math.PI * 0.34, Math.PI * 1.34, false);
    s.lineTo(-0.088, -0.255);
    s.lineTo(0.088, -0.255);
    s.closePath();
    return s;
  }, []);

  const keyholeInnerVoid = useMemo(() => {
    const s = new THREE.Shape();
    s.absarc(0, 0.105, 0.092, -Math.PI * 0.34, Math.PI * 1.34, false);
    s.lineTo(-0.056, -0.215);
    s.lineTo(0.056, -0.215);
    s.closePath();
    return s;
  }, []);

  const outerGeo = useMemo(
    () =>
      new THREE.ExtrudeGeometry(keyholeOuterShape, {
        depth: 0.06,
        bevelEnabled: true,
        bevelSegments: 4,
        bevelSize: 0.014,
        bevelThickness: 0.014,
      }),
    [keyholeOuterShape],
  );

  const innerGeo = useMemo(
    () =>
      new THREE.ExtrudeGeometry(keyholeInnerVoid, {
        depth: 0.085,
        bevelEnabled: false,
      }),
    [keyholeInnerVoid],
  );
  useDisposeThree([outerGeo, innerGeo]);

  const portalRingRef = useRef<THREE.Mesh | null>(null);
  useFrame((clockState) => {
    if (portalRingRef.current) {
      portalRingRef.current.rotation.z = clockState.clock.getElapsedTime() * 0.7;
    }
  });

  if (!cfg.enabled) return null;

  return (
    <group
      scale={cfg.scale}
      onPointerOver={(e) => {
        e.stopPropagation();
        onHoverChange(true);
        fireSensory("detent");
      }}
      onPointerOut={() => onHoverChange(false)}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
    >
      <mesh ref={portalRingRef}>
        <torusGeometry args={[cfg.haloRadius, 0.012, 16, 72]} />
        <meshStandardMaterial
          color={palette.ivory}
          emissive={palette.core}
          emissiveIntensity={hot ? cfg.haloIntensity * 1.45 : cfg.haloIntensity}
          toneMapped={false}
        />
      </mesh>

      <mesh geometry={outerGeo} position={[0, 0.03, -0.03]}>
        <meshStandardMaterial
          color={palette.ivory}
          emissive={palette.primary}
          emissiveIntensity={hot ? cfg.rimIntensity * 1.45 : cfg.rimIntensity}
          metalness={0.35}
          roughness={0.18}
          toneMapped={false}
        />
      </mesh>

      <mesh geometry={innerGeo} position={[0, 0.03, -0.045]}>
        <meshBasicMaterial color={cfg.voidColor} />
      </mesh>
    </group>
  );
}

function VolumetricPenteract5D({
  palette,
  cfg,
  speedMult,
  explodeSpread,
  explodeRef,
}: {
  palette: KeyAvatarPaletteConfig;
  cfg: KeyAvatarPenteractConfig;
  speedMult: number;
  explodeSpread: number;
  explodeRef: React.MutableRefObject<number>;
}) {
  const innerStrutsRef = useRef<THREE.InstancedMesh | null>(null);
  const outerStrutsRef = useRef<THREE.InstancedMesh | null>(null);
  const nodesRef = useRef<THREE.InstancedMesh | null>(null);

  const cylGeo = useMemo(() => new THREE.CylinderGeometry(1, 1, 1, 6, 1), []);
  const nodeGeo = useMemo(() => new THREE.SphereGeometry(1, 10, 10), []);
  useDisposeThree([cylGeo, nodeGeo]);

  // Exact 5D Penteract decomposition: 64 internal 4-cube edges + 16 5th-dimension bridges
  const innerEdges = PENTERACT_INTERNAL_4CUBE_EDGES;
  const bridgeEdges = PENTERACT_5D_BRIDGE_EDGES;

  const scratch = useMemo(
    () => ({
      dummy: new THREE.Object3D(),
      pts: Array.from({ length: 32 }, () => new THREE.Vector3()),
      mid: new THREE.Vector3(),
      dir: new THREE.Vector3(),
      quat: new THREE.Quaternion(),
    }),
    [],
  );

  useFrame((clockState) => {
    if (!cfg.enabled) return;
    const reduced = prefersReducedMotion();
    const t = reduced ? 0.45 : clockState.clock.getElapsedTime() * speedMult;
    const ex = explodeRef.current * explodeSpread;
    const scale = cfg.scale * (1 + ex * 0.42);

    const base = cfg.foldSpeed;
    const angles = {
      xw: t * base,
      yv: t * (base / PHI),
      zv: Math.sin(t * base * 1.24) * 0.55,
      wv: t * (base / (PHI * PHI)),
    };

    for (let i = 0; i < 32; i += 1) {
      const rot = rotateVec5(PENTERACT_VERTS[i], angles);
      const [px, py, pz, v] = projectVec5To3D(rot, scale);
      scratch.pts[i].set(px, py, pz);

      if (nodesRef.current) {
        scratch.dummy.position.copy(scratch.pts[i]);
        scratch.dummy.quaternion.identity();
        scratch.dummy.scale.setScalar(cfg.nodeRadius * (0.85 + 0.3 * ((v + 1) * 0.5)));
        scratch.dummy.updateMatrix();
        nodesRef.current.setMatrixAt(i, scratch.dummy.matrix);
      }
    }

    if (nodesRef.current) {
      nodesRef.current.instanceMatrix.needsUpdate = true;
    }

    if (innerStrutsRef.current) {
      for (let e = 0; e < innerEdges.length; e += 1) {
        const [i, j] = innerEdges[e];
        writeStrutMatrix(
          scratch.dummy,
          scratch.pts[i],
          scratch.pts[j],
          cfg.strutRadius,
          scratch.mid,
          scratch.dir,
          scratch.quat,
        );
        innerStrutsRef.current.setMatrixAt(e, scratch.dummy.matrix);
      }
      innerStrutsRef.current.instanceMatrix.needsUpdate = true;
    }

    if (outerStrutsRef.current && cfg.show5thDimBridges) {
      for (let e = 0; e < bridgeEdges.length; e += 1) {
        const [i, j] = bridgeEdges[e];
        writeStrutMatrix(
          scratch.dummy,
          scratch.pts[i],
          scratch.pts[j],
          cfg.bridgeStrutRadius,
          scratch.mid,
          scratch.dir,
          scratch.quat,
        );
        outerStrutsRef.current.setMatrixAt(e, scratch.dummy.matrix);
      }
      outerStrutsRef.current.instanceMatrix.needsUpdate = true;
    }
  });

  if (!cfg.enabled) return null;

  return (
    <group>
      <instancedMesh ref={innerStrutsRef} args={[cylGeo, undefined, innerEdges.length]}>
        <meshStandardMaterial
          color={palette.core}
          emissive={palette.primary}
          emissiveIntensity={cfg.innerEmissive}
          toneMapped={false}
        />
      </instancedMesh>
      {cfg.show5thDimBridges && (
        <instancedMesh ref={outerStrutsRef} args={[cylGeo, undefined, bridgeEdges.length]}>
          <meshStandardMaterial
            color={palette.secondary}
            emissive={palette.secondary}
            emissiveIntensity={cfg.bridgeEmissive}
            transparent
            opacity={0.72}
            toneMapped={false}
          />
        </instancedMesh>
      )}
      <instancedMesh ref={nodesRef} args={[nodeGeo, undefined, 32]}>
        <meshStandardMaterial
          color={palette.ivory}
          emissive={palette.core}
          emissiveIntensity={cfg.innerEmissive * 1.2}
          toneMapped={false}
        />
      </instancedMesh>
    </group>
  );
}

/**
 * Volumetric Electric / Magnetic-Current Torus (Lotus of Life) Outer Dome:
 * True 3D Horn-Torus Lotus geometry — equidistant torus meridian rings sweeping around
 * the central vortex + ultra-transparent shimmering Fresnel electromagnetic field shell.
 */
function VolumetricSeedOfLifeOuterDome({
  palette,
  cfg,
  explodeSpread,
  explodeRef,
}: {
  palette: KeyAvatarPaletteConfig;
  cfg: KeyAvatarDomeConfig;
  explodeSpread: number;
  explodeRef: React.MutableRefObject<number>;
}) {
  const domeGroupRef = useRef<THREE.Group | null>(null);
  const lotusRingRefs = useRef<(THREE.Mesh | null)[]>([]);

  // True Torus / Lotus of Life: 3 * petalCount equidistant meridian circles (default 18) sweeping in 360°
  const ringCount = Math.max(6, Math.min(24, Math.round(cfg.petalCount) * 3));
  const lotusAngles = useMemo(() => {
    return Array.from({ length: ringCount }, (_, i) => (i * Math.PI * 2) / ringCount);
  }, [ringCount]);

  const outerFieldMat = useMemo(
    () => createElectricLotusMaterial(palette.secondary, palette.dome, cfg.domeOpacity * 0.58, cfg.rotationSpeed),
    [palette.secondary, palette.dome, cfg.domeOpacity, cfg.rotationSpeed],
  );
  const filamentMat = useMemo(
    () => createElectricFilamentMaterial(palette.dome, palette.secondary, Math.max(0.28, cfg.petalOpacity * 1.45)),
    [palette.dome, palette.secondary, cfg.petalOpacity],
  );
  const accentFilamentMat = useMemo(
    () => createElectricFilamentMaterial(palette.primary, palette.ivory, Math.max(0.24, cfg.meridianOpacity * 1.4)),
    [palette.primary, palette.ivory, cfg.meridianOpacity],
  );

  useFrame((clockState) => {
    if (!cfg.enabled) return;
    const reduced = prefersReducedMotion();
    const t = reduced ? 0.5 : clockState.clock.getElapsedTime();
    const ex = explodeRef.current * explodeSpread;

    if (domeGroupRef.current) {
      domeGroupRef.current.rotation.y = t * cfg.rotationSpeed;
      domeGroupRef.current.rotation.x = Math.sin(t * 0.22) * 0.14;
      domeGroupRef.current.scale.setScalar(1 + ex * 0.26);
      domeGroupRef.current.traverse((obj) => {
        if (obj instanceof THREE.Mesh && obj.material instanceof THREE.ShaderMaterial) {
          const u = obj.material.uniforms.uTime;
          if (u) u.value = t;
        }
      });
    }

    // Horn-Torus Lotus of Life offset: each meridian ring sits at radius R/2 from center,
    // expanding gracefully outward in Exploded View like an electric lotus blooming
    const ringOffset = cfg.radius * 0.48 * (cfg.petalOffset / 0.96) + ex * 0.36;
    for (let i = 0; i < lotusAngles.length; i += 1) {
      const m = lotusRingRefs.current[i];
      if (!m) continue;
      const a = lotusAngles[i];
      m.position.set(Math.cos(a) * ringOffset, 0, Math.sin(a) * ringOffset);
    }
  });

  if (!cfg.enabled) return null;

  const torusMeridianRadius = cfg.radius * 0.52 * cfg.petalRadius;

  return (
    <group ref={domeGroupRef}>
      {/* Ultra-transparent surging electromagnetic field shell */}
      <mesh material={outerFieldMat}>
        <sphereGeometry args={[cfg.radius, 48, 48]} />
      </mesh>

      {/* True 3D Volumetric Torus / Lotus of Life: equidistant surging electric meridian rings */}
      {lotusAngles.map((angle, idx) => (
        <mesh
          key={idx}
          ref={(el) => {
            lotusRingRefs.current[idx] = el;
          }}
          position={[Math.cos(angle) * (cfg.radius * 0.48), 0, Math.sin(angle) * (cfg.radius * 0.48)]}
          rotation={[0, -angle, Math.PI / 12]}
          material={idx % 3 === 0 ? accentFilamentMat : filamentMat}
        >
          <torusGeometry args={[torusMeridianRadius, 0.0075, 10, 96]} />
        </mesh>
      ))}

      {/* Equatorial & harmonic magnetic flux framing rings */}
      {SEED_DOME_MERIDIANS.slice(0, 4).map(([rx, ry, rz], idx) => (
        <mesh key={idx} rotation={[rx, ry, rz]} material={idx === 3 ? accentFilamentMat : filamentMat}>
          <torusGeometry args={[cfg.radius, idx === 3 ? 0.012 : 0.0065, 12, 128]} />
        </mesh>
      ))}
    </group>
  );
}

function SacredPedestal({
  palette,
  y,
}: {
  palette: KeyAvatarPaletteConfig;
  y: number;
}) {
  const ringRef = useRef<THREE.Group | null>(null);
  useFrame((clockState) => {
    if (ringRef.current) {
      ringRef.current.rotation.z = clockState.clock.getElapsedTime() * 0.16;
    }
  });

  return (
    <group position={[0, y, 0]} rotation={[-Math.PI / 2, 0, 0]}>
      <group ref={ringRef}>
        <mesh>
          <ringGeometry args={[1.28, 1.33, 72]} />
          <meshBasicMaterial color={palette.primary} transparent opacity={0.3} side={THREE.DoubleSide} />
        </mesh>
        <mesh>
          <ringGeometry args={[0.8, 0.84, 6]} />
          <meshBasicMaterial color={palette.secondary} transparent opacity={0.36} side={THREE.DoubleSide} />
        </mesh>
        <mesh>
          <ringGeometry args={[0.38, 0.42, 36]} />
          <meshBasicMaterial color={palette.primary} transparent opacity={0.25} side={THREE.DoubleSide} />
        </mesh>
      </group>
    </group>
  );
}

export function KeySpiritCoreGroup({
  state,
  mood,
  voiceLevel,
  outputLevel,
  audioTelemetryRef,
  exploded,
  config,
  syncCamera = true,
  showPedestal = true,
  selectedSlot = null,
  onSelectSlot,
  onSelectOrgan,
}: {
  state: KeyNpcState;
  mood: LatticeMood;
  voiceLevel: number;
  outputLevel: number;
  audioTelemetryRef?: { readonly current: { inputLevel: number; outputLevel: number } };
  exploded: boolean;
  config: KeyAvatarConfig;
  syncCamera?: boolean;
  showPedestal?: boolean;
  selectedSlot?: WardrobeSlotId | null;
  onSelectSlot?: (slot: WardrobeSlotId) => void;
  onSelectOrgan?: (organ: KeyOrganId) => void;
}) {
  const palette: KeyAvatarPaletteConfig = config.useCustomPalette
    ? config.palette
    : (MOOD_PALETTES[mood] ?? MOOD_PALETTES.amber);

  const hoverRootRef = useRef<THREE.Group | null>(null);
  const orbitalGroupRefs = useRef<(THREE.Group | null)[]>([]);
  const [hovered, setHovered] = useState<KeyOrganId | null>(null);
  const [pulseSeq, setPulseSeq] = useState(0);
  const explodeRef = useRef(0);
  const pulseRef = useRef(0);
  const lastPulseSeqRef = useRef(0);
  const audioEnergyRef = useRef(0);

  const orbitals = useMemo(() => {
    const count = Math.max(1, Math.min(6, Math.round(config.orbitals.count)));
    return Array.from({ length: count }, (_, idx) => {
      const azimuth = (idx * Math.PI * 2) / count;
      const sign = idx % 2 === 0 ? 1 : -1;
      return {
        id: `orb-${idx}`,
        euler: [Math.PI / 3, azimuth, 0] as [number, number, number],
        speed: sign * (0.34 - idx * 0.03),
        sentinels: [
          {
            id: ORGAN_CYCLE[(idx * 2) % ORGAN_CYCLE.length],
            angle: (idx * Math.PI) / 3,
            isPrimary: idx < 2,
          },
          {
            id: ORGAN_CYCLE[(idx * 2 + 1) % ORGAN_CYCLE.length],
            angle: (idx * Math.PI) / 3 + Math.PI,
            isPrimary: idx < 2,
          },
        ],
      };
    });
  }, [config.orbitals.count]);

  const speedMult =
    state === "thinking"
      ? 1.75
      : state === "speaking"
        ? 1.4
        : state === "listening"
          ? 1.2
          : state === "confirmed"
            ? 1.6
            : 1.0;

  useFrame((clockState, delta) => {
    const reduced = prefersReducedMotion();
    const t = reduced ? 0 : clockState.clock.getElapsedTime() * speedMult;
    const dt = Math.min(delta, 0.05);

    const targetExplode = exploded ? 1 : 0;
    explodeRef.current += (targetExplode - explodeRef.current) * Math.min(1, dt * 6.5);
    const ex = explodeRef.current * config.stage.explodeSpread;

    if (pulseSeq !== lastPulseSeqRef.current) {
      lastPulseSeqRef.current = pulseSeq;
      pulseRef.current = 1;
    }
    if (pulseRef.current > 0.001) {
      pulseRef.current *= Math.pow(0.08, dt);
    }

    const liveIn = audioTelemetryRef?.current?.inputLevel ?? 0;
    const liveOut = audioTelemetryRef?.current?.outputLevel ?? 0;
    const audioEnergy = Math.max(voiceLevel, outputLevel, liveIn, liveOut);
    audioEnergyRef.current = audioEnergy;
    const dynamicScale = 1 + audioEnergy * 0.1 + pulseRef.current * 0.07;

    if (hoverRootRef.current) {
      const amp = config.stage.hoverAmplitude;
      hoverRootRef.current.position.x = Math.sin(t * 0.48) * (amp * 0.78);
      hoverRootRef.current.position.y = Math.sin(t * 0.48 * PHI) * amp + 0.08;
      hoverRootRef.current.position.z = Math.cos(t * 0.31) * (amp * 0.55);
      hoverRootRef.current.scale.setScalar(dynamicScale);
    }

    const orbitalScale = 1 + ex * 0.28;
    for (let i = 0; i < orbitals.length; i += 1) {
      const grp = orbitalGroupRefs.current[i];
      if (!grp) continue;
      grp.scale.setScalar(orbitalScale);
      grp.rotation.z = t * orbitals[i].speed * config.orbitals.orbitSpeed * (1 + audioEnergy * 0.9);
    }
  });

  const handleOrganClick = useCallback(
    (organ: KeyOrganId) => {
      setPulseSeq((n) => n + 1);
      fireSensory(organ === "nucleus" ? "confirm" : "rune");
      onSelectOrgan?.(organ);
    },
    [onSelectOrgan],
  );

  const orbCfg: KeyAvatarOrbitalsConfig = config.orbitals;

  return (
    <group>
      {syncCamera && <CameraRigSync distance={config.stage.cameraDistance} fov={config.stage.fov} />}
      <ambientLight intensity={0.4} />
      <pointLight position={[0, 0, 0]} intensity={3.0} color={palette.core} distance={7} />
      <pointLight position={[3.6, 3.2, 4.2]} intensity={1.15} color={palette.primary} />
      <pointLight position={[-3.6, -2.2, -3.2]} intensity={0.9} color={palette.secondary} />

      {showPedestal && config.stage.pedestalEnabled && (
        <SacredPedestal palette={palette} y={config.stage.pedestalY} />
      )}

      <group ref={hoverRootRef}>
        {config.wardrobe ? (
          <KeyWardrobeScene
            config={config}
            palette={palette}
            explodeRef={explodeRef}
            audioEnergyRef={audioEnergyRef}
            hot={hovered === "nucleus"}
            selectedSlot={selectedSlot}
            onSelectSlot={onSelectSlot}
            onClickPortal={() => handleOrganClick("nucleus")}
            onHoverPortal={(h) => setHovered(h ? "nucleus" : null)}
          />
        ) : config.renderStyle === "custom-glb-hybrid" ? (
          <KeyGltfHybridAssembly
            forge={config.forge}
            palette={palette}
            sing={config.singularity}
            explodeSpread={config.stage.explodeSpread}
            explodeRef={explodeRef}
            audioEnergyRef={audioEnergyRef}
            hot={hovered === "nucleus"}
            onClickPortal={() => handleOrganClick("nucleus")}
            onHoverPortal={(h) => setHovered(h ? "nucleus" : null)}
          />
        ) : isExtendedEditionStyle(config.renderStyle) ? (
          <KeyExtendedEditionAssembly
            style={config.renderStyle}
            palette={palette}
            sing={config.singularity}
            taste={config.taste}
            explodeSpread={config.stage.explodeSpread}
            explodeRef={explodeRef}
            audioEnergyRef={audioEnergyRef}
            hot={hovered === "nucleus"}
            onClickPortal={() => handleOrganClick("nucleus")}
            onHoverPortal={(h) => setHovered(h ? "nucleus" : null)}
          />
        ) : config.renderStyle === "pure-wave-rift" ? (
          <PureWaveRiftAssembly
            palette={palette}
            sing={config.singularity}
            taste={config.taste}
            explodeSpread={config.stage.explodeSpread}
            explodeRef={explodeRef}
            audioEnergyRef={audioEnergyRef}
            hot={hovered === "nucleus"}
            onClickPortal={() => handleOrganClick("nucleus")}
            onHoverPortal={(h) => setHovered(h ? "nucleus" : null)}
          />
        ) : config.renderStyle === "geodesic-rift" ? (
          <>
            <GeodesicRiftAssembly
              palette={palette}
              sing={config.singularity}
              domeCfg={config.dome}
              explodeSpread={config.stage.explodeSpread}
              explodeRef={explodeRef}
              audioEnergyRef={audioEnergyRef}
              hot={hovered === "nucleus"}
              onClickPortal={() => handleOrganClick("nucleus")}
              onHoverPortal={(h) => setHovered(h ? "nucleus" : null)}
            />

            {orbCfg.enabled &&
              orbitals.map((orb, orbIdx) => {
                const ringColor =
                  orbIdx % 3 === 0
                    ? palette.primary
                    : orbIdx % 3 === 1
                      ? palette.secondary
                      : palette.core;
                return (
                  <group key={orb.id} rotation={orb.euler}>
                    <group
                      ref={(el) => {
                        orbitalGroupRefs.current[orbIdx] = el;
                      }}
                    >
                      <mesh>
                        <torusGeometry args={[orbCfg.radius, orbCfg.tubeRadius, 16, 144]} />
                        <meshStandardMaterial
                          color={ringColor}
                          emissive={ringColor}
                          emissiveIntensity={1.65}
                          transparent
                          opacity={0.85}
                          toneMapped={false}
                        />
                      </mesh>

                      {orb.sentinels.map((sentinel, sIdx) => {
                        const sx = Math.cos(sentinel.angle) * orbCfg.radius;
                        const sy = Math.sin(sentinel.angle) * orbCfg.radius;
                        const runeIndex = orbIdx * 2 + sIdx;
                        const isHot = hovered === sentinel.id;
                        return (
                          <group
                            key={`${orb.id}-${sIdx}`}
                            position={[sx, sy, 0]}
                            scale={isHot ? 1.32 : 1}
                            onPointerOver={(e) => {
                              e.stopPropagation();
                              setHovered(sentinel.id);
                              fireSensory("detent");
                            }}
                            onPointerOut={() => setHovered(null)}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleOrganClick(sentinel.id);
                            }}
                          >
                            <SacredGeometryRuneNode
                              runeIndex={runeIndex}
                              radius={orbCfg.sentinelRadius}
                              haloRadius={orbCfg.haloRadius}
                              showHalo={orbCfg.showHalos}
                              primaryColor={sIdx === 0 ? palette.primary : palette.secondary}
                              secondaryColor={sIdx === 0 ? palette.secondary : palette.core}
                              ivoryColor={palette.ivory}
                              hot={isHot}
                            />
                          </group>
                        );
                      })}
                    </group>
                  </group>
                );
              })}
          </>
        ) : config.renderStyle === "singularity-door" ? (
          <SingularityVaultDoorAssembly
            palette={palette}
            sing={config.singularity}
            domeCfg={config.dome}
            explodeSpread={config.stage.explodeSpread}
            explodeRef={explodeRef}
            audioEnergyRef={audioEnergyRef}
            hot={hovered === "nucleus"}
            onClickPortal={() => handleOrganClick("nucleus")}
            onHoverPortal={(h) => setHovered(h ? "nucleus" : null)}
            onClickSentinel={(organ) => handleOrganClick(organ)}
          />
        ) : (
          <>
            <KeyholePortalEpicenter
              palette={palette}
              cfg={config.portal}
              hot={hovered === "nucleus"}
              onClick={() => handleOrganClick("nucleus")}
              onHoverChange={(h) => setHovered(h ? "nucleus" : null)}
            />

            <VolumetricPenteract5D
              palette={palette}
              cfg={config.penteract}
              speedMult={speedMult}
              explodeSpread={config.stage.explodeSpread}
              explodeRef={explodeRef}
            />

            {orbCfg.enabled &&
              orbitals.map((orb, orbIdx) => (
                <group key={orb.id} rotation={orb.euler}>
                  <group
                    ref={(el) => {
                      orbitalGroupRefs.current[orbIdx] = el;
                    }}
                  >
                    <mesh>
                      <torusGeometry args={[orbCfg.radius, orbCfg.tubeRadius, 20, 144]} />
                      <meshStandardMaterial
                        color={orbIdx === 0 ? palette.primary : palette.secondary}
                        emissive={orbIdx === 0 ? palette.primary : palette.secondary}
                        emissiveIntensity={1.9}
                        toneMapped={false}
                      />
                    </mesh>

                    {orb.sentinels.map((sentinel, sIdx) => {
                      const sx = Math.cos(sentinel.angle) * orbCfg.radius;
                      const sy = Math.sin(sentinel.angle) * orbCfg.radius;
                      const isHot = hovered === sentinel.id && sentinel.isPrimary;
                      const r = sentinel.isPrimary ? orbCfg.sentinelRadius : orbCfg.sentinelRadius * 0.8;
                      return (
                        <group
                          key={`${orb.id}-${sIdx}`}
                          position={[sx, sy, 0]}
                          scale={isHot ? 1.32 : 1}
                          onPointerOver={(e) => {
                            e.stopPropagation();
                            setHovered(sentinel.id);
                            fireSensory("detent");
                          }}
                          onPointerOut={() => setHovered(null)}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOrganClick(sentinel.id);
                          }}
                        >
                          <mesh>
                            <sphereGeometry args={[r, 20, 20]} />
                            <meshStandardMaterial
                              color={palette.ivory}
                              emissive={sentinel.isPrimary ? palette.primary : palette.secondary}
                              emissiveIntensity={isHot ? 3.2 : 2.15}
                              toneMapped={false}
                            />
                          </mesh>
                          {orbCfg.showHalos && (
                            <mesh rotation={[Math.PI / 3, sIdx === 0 ? 0.5 : -0.5, 0]}>
                              <torusGeometry
                                args={[
                                  sentinel.isPrimary ? orbCfg.haloRadius : orbCfg.haloRadius * 0.82,
                                  0.011,
                                  12,
                                  36,
                                ]}
                              />
                              <meshStandardMaterial
                                color={sentinel.isPrimary ? palette.secondary : palette.primary}
                                emissive={sentinel.isPrimary ? palette.secondary : palette.primary}
                                emissiveIntensity={1.5}
                                toneMapped={false}
                              />
                            </mesh>
                          )}
                        </group>
                      );
                    })}
                  </group>
                </group>
              ))}

            <VolumetricSeedOfLifeOuterDome
              palette={palette}
              cfg={config.dome}
              explodeSpread={config.stage.explodeSpread}
              explodeRef={explodeRef}
            />
          </>
        )}
      </group>
    </group>
  );
}

/**
 * Canonical 3D/5D Holographic KEY Spirit Orb powered by the portable KeyAvatarConfig layer.
 * Every visual parameter can be tuned live at runtime via `/key-studio` without redeploys.
 */
export function KeyHologram3D({
  size = 240,
  fullBleed = false,
  state = "idle",
  mood = "amber",
  enableZoom = true,
  voiceLevel = 0,
  outputLevel = 0,
  audioTelemetryRef,
  exploded = false,
  config: configOverride,
  preset,
  selectedSlot = null,
  onSelectSlot,
  disableOrbitControls = false,
  onSelectOrgan,
  className = "",
}: KeyHologram3DProps) {
  const resolvedOverride =
    configOverride ?? (preset === "obsidian-void-keyhole" ? OBSIDIAN_VOID_KEYHOLE_CONFIG : undefined);
  const activeConfig = useKeyAvatarConfig(resolvedOverride);
  const [degraded, setDegraded] = useState(false);
  const isCompactMobile = typeof window !== "undefined" && window.innerWidth < 768;
  const maxDpr = degraded ? 1 : isCompactMobile ? 1.25 : 1.75;
  const enablePostFx = !degraded && !isCompactMobile;

  return (
    <div
      aria-hidden="true"
      style={
        fullBleed
          ? { width: "100%", height: "100%", touchAction: "none" }
          : {
              width: `${size}px`,
              height: `${size}px`,
              touchAction: "none",
              WebkitMaskImage:
                "radial-gradient(closest-side, black 44%, rgba(0,0,0,0.72) 64%, transparent 90%)",
              maskImage:
                "radial-gradient(closest-side, black 44%, rgba(0,0,0,0.72) 64%, transparent 90%)",
            }
      }
      className={`relative shrink-0 select-none overflow-hidden cursor-grab active:cursor-grabbing ${className}`}
    >
      <Canvas
        frameloop={prefersReducedMotionCached() ? "demand" : "always"}
        dpr={[1, maxDpr]}
        camera={{ position: [0, 0.35, activeConfig.stage.cameraDistance], fov: activeConfig.stage.fov }}
        gl={{ alpha: true, premultipliedAlpha: true, antialias: !degraded, powerPreference: "high-performance" }}
        style={{ width: "100%", height: "100%", display: "block", background: "transparent" }}
        onCreated={({ gl }) => {
          gl.setClearColor(0x000000, 0);
        }}
      >
        <WebGLRecoveryHandler />
        <PerformanceMonitor
          onDecline={() => setDegraded(true)}
          onIncline={() => setDegraded(false)}
        />
        <KeySpiritCoreGroup
          state={state}
          mood={mood}
          voiceLevel={voiceLevel}
          outputLevel={outputLevel}
          audioTelemetryRef={audioTelemetryRef}
          exploded={exploded}
          config={activeConfig}
          selectedSlot={selectedSlot}
          onSelectSlot={onSelectSlot}
          onSelectOrgan={onSelectOrgan}
        />
        <OrbitControls
          enabled={!disableOrbitControls}
          enablePan={false}
          enableZoom={enableZoom}
          enableRotate
          enableDamping
          dampingFactor={0.06}
          minDistance={2.2}
          maxDistance={9.5}
          rotateSpeed={0.85}
          zoomSpeed={0.75}
        />
        {enablePostFx && (
          <EffectComposer>
            <Bloom
              mipmapBlur
              intensity={activeConfig.stage.bloomIntensity}
              luminanceThreshold={activeConfig.stage.bloomThreshold}
              luminanceSmoothing={0.25}
            />
          </EffectComposer>
        )}
      </Canvas>
    </div>
  );
}
