"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { Canvas, useFrame } from "@react-three/fiber";
import { OrbitControls, PerformanceMonitor } from "@react-three/drei";
import { EffectComposer, Bloom } from "@react-three/postprocessing";
import { WebGLRecoveryHandler } from "@/components/ui/webgl-resilience";
import type { LatticeMood } from "@/components/ui/key-lattice-field";
import type { KeyNpcState } from "@/components/ui/key-hologram-entity";
import { fireSensory } from "@/lib/sensory/sensory-engine";
import {
  MOOD_PALETTES,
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
  /** Smoothly expands the Seed of Life dome, orbitals, sentinels & 5D penteract into Exploded View. */
  exploded?: boolean;
  /** Optional explicit config override (defaults to live stored KeyAvatarConfig layer). */
  config?: KeyAvatarConfig;
  /** Callback when a user clicks the Keyhole Portal epicenter or an orbital sentinel node. */
  onSelectOrgan?: (organ: KeyOrganId) => void;
  /** Additional container classes. */
  className?: string;
}

const UP_AXIS = new THREE.Vector3(0, 1, 0);

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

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
 * Custom GLSL Black-Hole Keyhole Event-Horizon & Supernova Accretion Shader.
 * Pitch-black gravitational singularity warped into a Keyhole silhouette with a
 * blazing, non-conforming molten supernova corona rim.
 */
function createBlackHoleKeyholeMaterial(
  palette: KeyAvatarPaletteConfig,
  sing: KeyAvatarSingularityConfig,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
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

      // Exact tapered trapezoid SDF for the lower keyhole blade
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
        float head = length(p - vec2(0.0, 0.16)) - 0.20;
        float stem = sdTrapezoid(p - vec2(0.0, -0.16), 0.155, 0.082, 0.25);
        return smin(head, stem, 0.045);
      }

      void main() {
        vec2 p = (vUv - 0.5) * 2.2;
        float r = length(p);
        float angle = atan(p.y, p.x);

        // Swirling gravitational accretion distortion (melting/molding into the keyhole)
        float t = uTime * (0.65 + uAudio * 0.9);
        vec2 swirlUv = vec2(
          p.x * cos(r * 2.4 - t) - p.y * sin(r * 2.4 - t),
          p.x * sin(r * 2.4 - t) + p.y * cos(r * 2.4 - t)
        );
        float n1 = fbm(swirlUv * 3.4 + vec2(t * 0.4, -t * 0.3));
        float n2 = fbm(p * 5.2 - vec2(0.0, t * 0.85));
        float meltDisp = (n1 - 0.5) * 0.085 * uMelt + (n2 - 0.5) * 0.04 * uMelt;

        float d = sdKeyhole(p) + meltDisp;

        // Pure pitch-black gravitational singularity inside the keyhole
        float insideMask = 1.0 - smoothstep(-0.015, 0.012, d);

        // Blazing photon ring right along the event horizon rim
        float photonRing = exp(-abs(d) * 34.0) * (1.25 + n2 * 0.65);

        // Supernova accretion corona & gravitational lensing tendrils radiating outward
        float outerD = max(0.0, d);
        float corona = exp(-outerD * 5.2) * (0.65 + 0.75 * n1);
        float lensingRing = exp(-pow(abs(r - 0.68 + (n1 - 0.5) * 0.08), 2.0) * 95.0) * 0.55;
        float plasmaStreak = pow(max(0.0, 0.5 + 0.5 * sin(angle * 4.0 - t * 2.2 + n1 * 5.0)), 3.0) * exp(-outerD * 3.8) * 0.45;

        // Color gradient: incandescent white-gold rim -> molten amber -> electric secondary corona
        vec3 rimCol = mix(uPrimary, uIvory, clamp(photonRing * 0.95, 0.0, 1.0));
        vec3 coronaCol = mix(uSecondary, uPrimary, clamp(exp(-outerD * 3.2) + n2 * 0.35, 0.0, 1.0));
        vec3 light = (rimCol * photonRing * 1.9 + coronaCol * (corona + plasmaStreak) * 1.15 + uCore * lensingRing) * uCorona;

        // Fade cleanly to zero at the quad perimeter so there is never a hard square edge
        float edgeFade = 1.0 - smoothstep(0.76, 1.06, r);
        light *= edgeFade;

        // Inside the keyhole is pure pitch-black void (opaque) so it ominously swallows light
        vec3 finalCol = mix(light, vec3(0.008, 0.005, 0.004), insideMask);
        float glowAlpha = clamp(length(light) * 0.72, 0.0, 0.96);
        float finalAlpha = max(insideMask, glowAlpha) * edgeFade;

        if (finalAlpha < 0.004) discard;
        gl_FragColor = vec4(finalCol, finalAlpha);
      }
    `,
  });
}

/**
 * Smoked Obsidian-Crystal Fresnel Shader for the 7 Intersected Seed-of-Life Spheres.
 * Smooth dark-glass sculptural mass with crisp vesica-piscis rim highlights & zero wireframe clutter.
 */
function createObsidianSphereGlassMaterial(
  primaryHex: string,
  secondaryHex: string,
  tintOpacity: number,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
    uniforms: {
      uTime: { value: 0 },
      uPrimary: { value: new THREE.Color(primaryHex) },
      uSecondary: { value: new THREE.Color(secondaryHex) },
      uOpacity: { value: tintOpacity },
    },
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vViewDir;
      varying vec3 vWorldPos;
      void main() {
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        vWorldPos = position;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uPrimary;
      uniform vec3 uSecondary;
      uniform float uOpacity;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      varying vec3 vWorldPos;
      void main() {
        float ndv = abs(dot(normalize(vNormal), normalize(vViewDir)));
        float fresnel = pow(1.0 - ndv, 3.4);
        float shimmer = 0.5 + 0.5 * sin(vWorldPos.y * 3.5 - uTime * 1.1 + atan(vWorldPos.z, vWorldPos.x) * 2.0);
        vec3 rim = mix(uPrimary, uSecondary, shimmer * 0.55);
        // Dark smoked obsidian interior + vibrant grazing rim highlight
        vec3 col = mix(vec3(0.025, 0.02, 0.018), rim * 1.45, fresnel);
        float alpha = clamp(uOpacity * 0.22 + fresnel * (0.52 + uOpacity * 0.45), 0.0, 0.76);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

/**
 * Zero-Clutter Black-Hole Keyhole Singularity + 7 Intersected Seed-of-Life Spheres Vault Door
 * + Quiet 6-Sentinel Deep-Space Constellation Halo.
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
  const vaultGroupRef = useRef<THREE.Group | null>(null);
  const keyholePlaneRef = useRef<THREE.Mesh | null>(null);
  const outerSphereRefs = useRef<(THREE.Mesh | null)[]>([]);
  const sentinelHaloRef = useRef<THREE.Group | null>(null);

  const keyholeMat = useMemo(
    () => createBlackHoleKeyholeMaterial(palette, sing),
    [palette, sing],
  );

  const outerGlassMat = useMemo(
    () => createObsidianSphereGlassMaterial(palette.primary, palette.secondary, sing.glassTintOpacity),
    [palette.primary, palette.secondary, sing.glassTintOpacity],
  );

  const innerGlassMat = useMemo(
    () => createObsidianSphereGlassMaterial(palette.core, palette.primary, sing.glassTintOpacity * 0.72),
    [palette.core, palette.primary, sing.glassTintOpacity],
  );

  // Exact 6 equidistant Seed-of-Life outer sphere centers around the central sphere
  const sixSphereAxes = useMemo(() => {
    return Array.from({ length: 6 }, (_, i): [number, number, number] => {
      const a = (i * Math.PI) / 3;
      return [Math.cos(a), 0, Math.sin(a)];
    });
  }, []);

  const R = domeCfg.radius * 0.94;
  const subSphereR = R * 0.56;
  const baseOffset = R * 0.44;

  useFrame((clockState) => {
    const reduced = prefersReducedMotion();
    const t = reduced ? 0.5 : clockState.clock.getElapsedTime();
    const ex = explodeRef.current * explodeSpread;
    const audio = audioEnergyRef.current;

    // Keep the Black-Hole Keyhole Singularity always ominously facing the viewer
    if (keyholePlaneRef.current) {
      keyholePlaneRef.current.quaternion.copy(clockState.camera.quaternion);
      const portalScale = sing.lensingRadius * (hot ? 1.08 : 1.0) * (1 + ex * 0.16 + audio * 0.08);
      keyholePlaneRef.current.scale.setScalar(portalScale);
      const mat = keyholePlaneRef.current.material;
      if (mat instanceof THREE.ShaderMaterial) {
        mat.uniforms.uTime.value = t;
        mat.uniforms.uAudio.value = audio;
      }
    }

    // Gently rotate the 7-Sphere Intersected Vault Door & part the 6 outer spheres in Exploded View
    if (vaultGroupRef.current) {
      vaultGroupRef.current.rotation.y = t * domeCfg.rotationSpeed * 0.85;
      vaultGroupRef.current.rotation.x = Math.sin(t * 0.18) * 0.12;
      vaultGroupRef.current.traverse((obj) => {
        if (obj instanceof THREE.Mesh && obj.material instanceof THREE.ShaderMaterial) {
          const u = obj.material.uniforms.uTime;
          if (u) u.value = t;
        }
      });
    }

    const partedOffset = baseOffset + ex * 0.68;
    for (let i = 0; i < sixSphereAxes.length; i += 1) {
      const m = outerSphereRefs.current[i];
      if (!m) continue;
      const [ax, ay, az] = sixSphereAxes[i];
      m.position.set(ax * partedOffset, ay, az * partedOffset);
    }

    if (sentinelHaloRef.current) {
      sentinelHaloRef.current.rotation.y = -t * 0.14;
      sentinelHaloRef.current.rotation.z = Math.sin(t * 0.2) * 0.12;
      sentinelHaloRef.current.scale.setScalar(1 + ex * 0.22);
    }
  });

  return (
    <group>
      {/* 1. EPICENTER: Ominous Non-Conforming Black-Hole Keyhole Singularity */}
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
        <planeGeometry args={[2.1, 2.1]} />
      </mesh>

      {/* 2. SPHERICAL VAULT DOOR: 7 Clean Intersected Seed-of-Life Smoked Obsidian Spheres */}
      {domeCfg.enabled && (
        <group ref={vaultGroupRef}>
          {/* Central containment sphere */}
          <mesh material={outerGlassMat}>
            <sphereGeometry args={[R, 48, 48]} />
          </mesh>

          {/* 6 Equidistant Intersected Seed-of-Life Spheres (part open like a vault door on Explode) */}
          {sixSphereAxes.map(([ax, ay, az], idx) => (
            <mesh
              key={idx}
              ref={(el) => {
                outerSphereRefs.current[idx] = el;
              }}
              position={[ax * baseOffset, ay, az * baseOffset]}
              material={innerGlassMat}
            >
              <sphereGeometry args={[subSphereR, 36, 36]} />
            </mesh>
          ))}
        </group>
      )}

      {/* 3. QUIET DEEP-SPACE CONSTELLATION HALO: 1 Whisper-Thin Lensing Ring + 6 Pinpoint Sentinels */}
      <group ref={sentinelHaloRef} rotation={[Math.PI / 10, 0, Math.PI / 14]}>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[R * 1.18, 0.0055, 12, 128]} />
          <meshStandardMaterial
            color={palette.primary}
            emissive={palette.primary}
            emissiveIntensity={1.2}
            transparent
            opacity={0.34}
            toneMapped={false}
          />
        </mesh>
        {ORGAN_CYCLE.map((organ, idx) => {
          const a = (idx * Math.PI) / 3;
          const sr = R * 1.18;
          return (
            <group
              key={organ}
              position={[Math.cos(a) * sr, Math.sin(a * 2) * 0.16, Math.sin(a) * sr]}
              onClick={(e) => {
                e.stopPropagation();
                onClickSentinel(organ);
              }}
            >
              <mesh>
                <sphereGeometry args={[0.058, 16, 16]} />
                <meshStandardMaterial
                  color={palette.ivory}
                  emissive={idx % 2 === 0 ? palette.primary : palette.secondary}
                  emissiveIntensity={2.3}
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
  exploded,
  config,
  syncCamera = true,
  showPedestal = true,
  onSelectOrgan,
}: {
  state: KeyNpcState;
  mood: LatticeMood;
  voiceLevel: number;
  outputLevel: number;
  exploded: boolean;
  config: KeyAvatarConfig;
  syncCamera?: boolean;
  showPedestal?: boolean;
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

    const audioEnergy = Math.max(voiceLevel, outputLevel);
    audioEnergyRef.current = audioEnergy;
    const dynamicScale = 1 + audioEnergy * 0.08 + pulseRef.current * 0.07;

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
        {config.renderStyle === "singularity-door" ? (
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
  exploded = false,
  config: configOverride,
  onSelectOrgan,
  className = "",
}: KeyHologram3DProps) {
  const activeConfig = useKeyAvatarConfig(configOverride);
  const [degraded, setDegraded] = useState(false);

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
              WebkitMaskImage: "radial-gradient(circle, black 64%, transparent 98%)",
              maskImage: "radial-gradient(circle, black 64%, transparent 98%)",
            }
      }
      className={`relative shrink-0 select-none overflow-hidden cursor-grab active:cursor-grabbing ${className}`}
    >
      <Canvas
        dpr={degraded ? 1 : [1, 2]}
        camera={{ position: [0, 0.35, activeConfig.stage.cameraDistance], fov: activeConfig.stage.fov }}
        gl={{ alpha: true, antialias: !degraded, powerPreference: "high-performance" }}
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
          exploded={exploded}
          config={activeConfig}
          onSelectOrgan={onSelectOrgan}
        />
        <OrbitControls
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
        {!degraded && (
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
