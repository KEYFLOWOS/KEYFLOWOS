"use client";

import { useCallback, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { fireSensory } from "@/lib/sensory/sensory-engine";
import { prefersReducedMotionCached, useDisposeThree } from "@/lib/key-avatar/three-gpu-hygiene";
import type {
  KeyAvatarConfig,
  KeyAvatarDomeConfig,
  KeyAvatarPaletteConfig,
  KeyAvatarSingularityConfig,
} from "@/lib/key-avatar/key-avatar-config";
import type { KeyOrganId } from "../key-hologram-3d";
import { RevolvedKeyholeCore } from "../key-hologram-editions";
import {
  buildSculptedKeyholeGeometry,
  buildTorusLotusSpiralCurve,
  createAnalyticalCrystalDomeMaterial,
  createBlackHoleKeyholeMaterial,
  createSpiralMagneticFilamentMaterial,
  ORGAN_CYCLE,
  SEED_PETAL_ANGLES,
  SPHERICAL_SEED_NORMALS,
} from "./hologram-3d-shaders";

const prefersReducedMotion = prefersReducedMotionCached;

/**
 * Miniature 3D Sacred-Geometry Rune orbiting along KEY's 3 orbitals.
 * Six authentic sacred geometries (Seed of Life, Merkaba, Vesica Piscis,
 * Seed-of-Life Twin, Vector Equilibrium, Sri Yantra Star) in brand glow.
 */
export function SacredGeometryRuneNode({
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
export function GeodesicRiftAssembly({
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
export function PureWaveRiftAssembly({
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
 * Direction 1 ("Gargantua Keyhole") + Living 5D Magnetic Soul Sanctum in True 3D Space:
 *  - Dedicated central sanctum holding the continuously animated flickering, wavy,
 *    magnetic 4D/5D Soul Black-Hole Keyhole at (0,0,0).
 *  - Encapsulated inside a Single-Pass Analytical Ray-Traced 13-Sphere Crystal Dome
 *    (1 central + 12 Cuboctahedral spheres) — 100% continuous unbroken glass rims with
 *    ZERO WebGL depth-sorting pops or disappearing/reappearing seams!
 *  - 6 quiet deep-space pinpoint sentinel stars.
 */
export function SingularityVaultDoorAssembly({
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
