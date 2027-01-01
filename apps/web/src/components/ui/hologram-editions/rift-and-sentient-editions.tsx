"use client";

import { useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { fireSensory } from "@/lib/sensory/sensory-engine";
import { prefersReducedMotionCached, useDisposeThree } from "@/lib/key-avatar/three-gpu-hygiene";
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
import { buildRevolvedKeyholeGeometry } from "./keyhole-and-stream-shaders";
import {
  buildFullereneLiquidGlassDomeGeometry,
  create3DDimensionalWaveShellMaterial,
  createTesseractCrystalCageMaterial,
  createOmniscientEyeIrisMaterial,
} from "./crystal-and-eye-shaders";
import {
  createCelestialHaloMaterial,
  createSentientBrainMaterial,
} from "./celestial-and-brain-shaders";
import {
  RevolvedKeyholeCore,
  type ExtendedEditionProps,
} from "./edition-primitives";

const UP_AXIS = new THREE.Vector3(0, 1, 0);
const prefersReducedMotion = prefersReducedMotionCached;

/**
 * P1 — Crystal Geodesic 5D Rift (True 360° 3D Edition):
 *  - Center: Vertically-revolved 3D rounded pitch-black Keyhole Singularity (zero billboarding!)
 *  - Inner 5D Field: 3 nested 3D undulating ultraviolet-gold, ivory & electric-teal wave shells
 *  - Central Spheroid: Pristine refractive optical-glass crystal sphere
 *  - Outer Dome: True 90-edge Hexagonal/Pentagonal Buckminsterfullerene curved liquid-glass cage
 *  - Outer Motes: 6 symmetrical floating starlight points
 */
export function CrystalGeodesicRiftAssembly({
  palette,
  sing,
  taste,
  explodeSpread,
  explodeRef,
  audioEnergyRef,
  hot,
  onClickPortal,
  onHoverPortal,
}: Omit<ExtendedEditionProps, "style">) {
  const outerCageRef = useRef<THREE.Group | null>(null);
  const innerGlassRef = useRef<THREE.Mesh | null>(null);
  const waveGroupRef = useRef<THREE.Group | null>(null);
  const motesRef = useRef<THREE.Group | null>(null);

  const fullereneGeom = useMemo(() => buildFullereneLiquidGlassDomeGeometry(1.62), []);

  const outerMotes = useMemo<[number, number, number][]>(
    () => [
      [0, 2.22, 0],
      [0, -2.22, 0],
      [2.12, 0.55, 0.25],
      [-2.12, 0.55, -0.25],
      [1.95, -0.95, -0.35],
      [-1.95, -0.95, 0.35],
    ],
    [],
  );

  const waveShellMatA = useMemo(() => create3DDimensionalWaveShellMaterial(palette, sing, 0), [palette, sing]);
  const waveShellMatB = useMemo(() => create3DDimensionalWaveShellMaterial(palette, sing, 2.1), [palette, sing]);
  const waveShellMatC = useMemo(() => create3DDimensionalWaveShellMaterial(palette, sing, 4.2), [palette, sing]);

  const domeTransparency = taste?.domeTransparency ?? 0.78;
  const cageOpacityScale = Math.max(0.22, 1.45 - domeTransparency * 1.05);

  // Dual counter-folding 4D Tesseract liquid-glass cages (ultra-transparent outer + whisper-thin inner phase)
  const liquidGlassCageMatOuter = useMemo(
    () => createTesseractCrystalCageMaterial(palette, 0, 0.78 * cageOpacityScale),
    [palette, cageOpacityScale],
  );
  const liquidGlassCageMatInner = useMemo(
    () => createTesseractCrystalCageMaterial(palette, Math.PI, 0.36 * cageOpacityScale),
    [palette, cageOpacityScale],
  );

  // Whisper-transparent polished optical-glass Fresnel shell for the central spheroid
  const opticalGlassMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.FrontSide,
        uniforms: {
          uIvory: { value: new THREE.Color(palette.ivory) },
          uDome: { value: new THREE.Color(palette.dome) },
          uSecondary: { value: new THREE.Color(palette.secondary) },
        },
        vertexShader: `
          varying vec3 vNormal;
          varying vec3 vViewDir;
          void main() {
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            vNormal = normalize(normalMatrix * normal);
            vViewDir = normalize(-mv.xyz);
            gl_Position = projectionMatrix * mv;
          }
        `,
        fragmentShader: `
          uniform vec3 uIvory;
          uniform vec3 uDome;
          uniform vec3 uSecondary;
          varying vec3 vNormal;
          varying vec3 vViewDir;
          void main() {
            vec3 n = normalize(vNormal);
            vec3 v = normalize(vViewDir);
            float ndv = clamp(abs(dot(n, v)), 0.0, 1.0);
            float fresnel = pow(1.0 - ndv, 6.2);
            float microRim = pow(1.0 - ndv, 13.0);
            vec3 col = mix(uDome, uIvory, clamp(fresnel * 0.75 + microRim, 0.0, 1.0)) + uSecondary * fresnel * 0.28;
            float alpha = clamp(fresnel * 0.2 + microRim * 0.32, 0.0, 0.34);
            if (alpha < 0.003) discard;
            gl_FragColor = vec4(col, alpha);
          }
        `,
      }),
    [palette.ivory, palette.dome, palette.secondary],
  );
  useDisposeThree([
    fullereneGeom,
    waveShellMatA,
    waveShellMatB,
    waveShellMatC,
    liquidGlassCageMatOuter,
    liquidGlassCageMatInner,
    opticalGlassMat,
  ]);

  useFrame((clockState) => {
    const reduced = prefersReducedMotion();
    const t = reduced ? 0.5 : clockState.clock.getElapsedTime();
    const ex = explodeRef.current * explodeSpread;
    const audio = audioEnergyRef.current;

    if (waveGroupRef.current) {
      waveGroupRef.current.rotation.y = t * 0.16;
      waveGroupRef.current.rotation.z = Math.sin(t * 0.22) * 0.1;
      waveGroupRef.current.scale.setScalar(sing.lensingRadius * (1 + ex * 0.2 + audio * 0.08));
      waveGroupRef.current.traverse((obj) => {
        if (obj instanceof THREE.Mesh && obj.material instanceof THREE.ShaderMaterial) {
          if (obj.material.uniforms.uTime) obj.material.uniforms.uTime.value = t;
          if (obj.material.uniforms.uAudio) obj.material.uniforms.uAudio.value = audio;
        }
      });
    }

    if (innerGlassRef.current) {
      innerGlassRef.current.rotation.y = -t * 0.1;
      innerGlassRef.current.scale.setScalar(sing.lensingRadius * (1 + ex * 0.3));
    }

    if (outerCageRef.current) {
      outerCageRef.current.rotation.y = t * 0.18;
      outerCageRef.current.rotation.x = Math.sin(t * 0.24) * 0.18;
      outerCageRef.current.rotation.z = Math.cos(t * 0.19) * 0.12;
      outerCageRef.current.scale.setScalar(sing.lensingRadius * (1 + ex * 0.48));
      outerCageRef.current.traverse((obj) => {
        if (obj instanceof THREE.Mesh && obj.material instanceof THREE.ShaderMaterial) {
          if (obj.material.uniforms.uTime) obj.material.uniforms.uTime.value = t;
          if (obj.material.uniforms.uAudio) obj.material.uniforms.uAudio.value = audio;
        }
      });
    }

    if (motesRef.current) {
      motesRef.current.rotation.y = -t * 0.06;
      motesRef.current.scale.setScalar(sing.lensingRadius * (1 + ex * 0.58));
    }
  });

  return (
    <group>
      {/* 1. EPICENTER: True 3D Vertically-Revolved Pitch-Black Keyhole Singularity (unmistakable & 360° rotatable!) */}
      <RevolvedKeyholeCore
        palette={palette}
        scale={sing.lensingRadius * 1.12}
        hot={hot}
        taste={taste}
        onClickPortal={onClickPortal}
        onHoverPortal={onHoverPortal}
      />

      {/* 2. LAYERED 3D FLICKERING 5D DIMENSIONAL WAVE SHELLS (Ultraviolet-gold, ivory & electric-teal) */}
      <group ref={waveGroupRef}>
        <mesh material={waveShellMatA}>
          <sphereGeometry args={[0.58, 48, 48]} />
        </mesh>
        <mesh rotation={[0.4, 1.1, 0.2]} material={waveShellMatB}>
          <sphereGeometry args={[0.74, 48, 48]} />
        </mesh>
        <mesh rotation={[-0.5, 2.2, -0.3]} material={waveShellMatC}>
          <sphereGeometry args={[0.9, 48, 48]} />
        </mesh>
      </group>

      {/* 3. CENTRAL ULTRA-TRANSPARENT POLISHED OPTICAL-GLASS SPHEROID */}
      <mesh ref={innerGlassRef} material={opticalGlassMat}>
        <sphereGeometry args={[1.04, 56, 56]} />
      </mesh>

      {/* 4. DUAL COUNTER-FOLDING 4D TESSERACT ULTRA-TRANSPARENT FULLERENE CRYSTAL DOMES */}
      <group ref={outerCageRef}>
        <mesh geometry={fullereneGeom} material={liquidGlassCageMatOuter} />
        <mesh geometry={fullereneGeom} scale={0.84} rotation={[0.35, 0.6, -0.25]} material={liquidGlassCageMatInner} />
        <mesh material={opticalGlassMat}>
          <sphereGeometry args={[1.64, 56, 56]} />
        </mesh>
      </group>

      {/* 5. 6 SYMMETRICAL OUTER STARLIGHT MOTES */}
      <group ref={motesRef}>
        {outerMotes.map(([x, y, z], idx) => (
          <mesh key={idx} position={[x, y, z]}>
            <sphereGeometry args={[0.032, 10, 10]} />
            <meshStandardMaterial
              color={palette.ivory}
              emissive={palette.core}
              emissiveIntensity={2.6}
              toneMapped={false}
            />
          </mesh>
        ))}
      </group>
    </group>
  );
}

/**
 * Image 1 — KEYFLOWOS Diamond Sigil 3D:
 * Faithful 3D holographic evolution of the original KEYFLOWOS seal:
 *  - Center: Vertically-revolved glowing Solar-Amber Keyhole
 *  - Inner Frame: Crisp 3D Solar-Amber Diamond / Octahedron
 *  - Sacred Backing: 6 interlocking Seed-of-Life rings
 *  - Middle Ring: Smooth Electric Teal orbital ring
 *  - Outer Ring: 16 curved Solar-Amber dashes + 4 cardinal circular ring nodes
 */
export function SigilDiamondSealAssembly({
  palette,
  sing,
  explodeSpread,
  explodeRef,
  audioEnergyRef,
  hot,
  onClickPortal,
  onHoverPortal,
}: Omit<ExtendedEditionProps, "style">) {
  const diamondRef = useRef<THREE.Group | null>(null);
  const seedRef = useRef<THREE.Group | null>(null);
  const tealRingRef = useRef<THREE.Group | null>(null);
  const dashedOuterRef = useRef<THREE.Group | null>(null);

  const keyholeGeom = useMemo(() => buildRevolvedKeyholeGeometry(), []);
  useDisposeThree([keyholeGeom]);
  const seedAngles = useMemo(() => Array.from({ length: 6 }, (_, i) => (i * Math.PI * 2) / 6), []);
  const dashAngles = useMemo(() => Array.from({ length: 16 }, (_, i) => (i * Math.PI * 2) / 16), []);
  const cardinalAngles = useMemo(() => [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2], []);

  useFrame((clockState) => {
    const reduced = prefersReducedMotion();
    const t = reduced ? 0.5 : clockState.clock.getElapsedTime();
    const ex = explodeRef.current * explodeSpread;
    const audio = audioEnergyRef.current;
    const breath = 1 + Math.sin(t * PHI * 0.9) * 0.02 + audio * 0.08;

    if (diamondRef.current) {
      diamondRef.current.rotation.y = Math.sin(t * 0.35) * 0.25;
      diamondRef.current.scale.setScalar(sing.lensingRadius * breath * (1 + ex * 0.18));
    }
    if (seedRef.current) {
      seedRef.current.rotation.z = t * 0.08;
      seedRef.current.scale.setScalar(sing.lensingRadius * breath * (1 + ex * 0.26));
    }
    if (tealRingRef.current) {
      tealRingRef.current.rotation.y = Math.sin(t * 0.24) * 0.18;
      tealRingRef.current.scale.setScalar(sing.lensingRadius * breath * (1 + ex * 0.34));
    }
    if (dashedOuterRef.current) {
      dashedOuterRef.current.rotation.z = -t * 0.12;
      dashedOuterRef.current.scale.setScalar(sing.lensingRadius * breath * (1 + ex * 0.46));
    }
  });

  return (
    <group>
      {/* 1. CENTER: Glowing Solar-Amber 3D Revolved Keyhole */}
      <mesh
        geometry={keyholeGeom}
        scale={sing.lensingRadius * (hot ? 0.92 : 0.85)}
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
        <meshStandardMaterial
          color={palette.primary}
          emissive={palette.primary}
          emissiveIntensity={hot ? 2.2 : 1.55}
          roughness={0.22}
          metalness={0.25}
          toneMapped={false}
        />
      </mesh>

      {/* 2. INNER FRAME: Crisp 3D Solar-Amber Diamond / Octahedron */}
      <group ref={diamondRef}>
        <mesh scale={[0.78, 1.08, 0.78]}>
          <torusGeometry args={[0.92, 0.032, 10, 4]} />
          <meshStandardMaterial
            color={palette.primary}
            emissive={palette.primary}
            emissiveIntensity={1.65}
            toneMapped={false}
          />
        </mesh>
        <mesh rotation={[0, Math.PI / 2, 0]} scale={[0.78, 1.08, 0.78]}>
          <torusGeometry args={[0.92, 0.022, 10, 4]} />
          <meshStandardMaterial
            color={palette.primary}
            emissive={palette.primary}
            emissiveIntensity={1.1}
            transparent
            opacity={0.55}
            toneMapped={false}
          />
        </mesh>
      </group>

      {/* 3. SEED OF LIFE: 6 Subtle Interlocking Amber Circles */}
      <group ref={seedRef}>
        {seedAngles.map((a, idx) => (
          <mesh key={idx} position={[Math.cos(a) * 0.34, Math.sin(a) * 0.34, -0.04]}>
            <torusGeometry args={[0.42, 0.012, 8, 48]} />
            <meshStandardMaterial
              color={palette.primary}
              emissive={palette.primary}
              emissiveIntensity={0.85}
              transparent
              opacity={0.42}
              toneMapped={false}
            />
          </mesh>
        ))}
      </group>

      {/* 4. MIDDLE RING: Solid Electric Teal Circle */}
      <group ref={tealRingRef}>
        <mesh>
          <torusGeometry args={[1.18, 0.022, 12, 96]} />
          <meshStandardMaterial
            color={palette.secondary}
            emissive={palette.secondary}
            emissiveIntensity={1.55}
            toneMapped={false}
          />
        </mesh>
      </group>

      {/* 5. OUTER RING: 16 Dashed Solar-Amber Arcs + 4 Cardinal Circular Halo Nodes */}
      <group ref={dashedOuterRef}>
        {dashAngles.map((a, idx) => (
          <mesh key={idx} rotation={[0, 0, a]}>
            <torusGeometry args={[1.56, 0.024, 10, 12, 0.22]} />
            <meshStandardMaterial
              color={palette.primary}
              emissive={palette.primary}
              emissiveIntensity={1.45}
              toneMapped={false}
            />
          </mesh>
        ))}
        {cardinalAngles.map((a, idx) => (
          <group key={idx} position={[Math.cos(a) * 1.56, Math.sin(a) * 1.56, 0]}>
            <mesh>
              <torusGeometry args={[0.1, 0.026, 10, 28]} />
              <meshStandardMaterial
                color="#9ca3af"
                emissive={palette.ivory}
                emissiveIntensity={0.75}
                transparent
                opacity={0.72}
                toneMapped={false}
              />
            </mesh>
            <mesh>
              <sphereGeometry args={[0.055, 12, 12]} />
              <meshStandardMaterial color="#18181b" roughness={0.3} metalness={0.5} />
            </mesh>
          </group>
        ))}
      </group>
    </group>
  );
}

/**
 * True 3D Omnidirectional Spherical Eye-Keyhole Shader (ZERO 2D planes!):
 * Rendered directly on a 64x64 3D sphere (`<sphereGeometry args={[0.88, 64, 64]} />`) with:
 *  - True 3D spherical corneal refraction & depth parallax (iris recessed inside cornea,
 *    pitch-black Keyhole Pupil recessed even deeper inside the iris!)
 *  - Omnidirectional 360° presence (rotate from ANY angle — front, side, back, top, bottom —
 *    and the living 3D spherical Eye tracks you smoothly with zero flat plane edges!)
 *  - Curved 3D Vesica-Piscis eyelids blinking smoothly around the sphere
 *  - Radially striated living KEYFLOWOS brand iris (Solar Amber -> Unlock Gold -> Electric Teal)
 */
/**
 * Omniscient 3D Eye-Keyhole Assembly (100% True 3D Omnidirectional — ZERO 2D planes!):
 *  - Center: True 3D curved spherical Eye with recessed 3D optical-parallax Keyhole Pupil,
 *    living radial brand Iris, curved 3D Vesica-Piscis blink, and smooth omnidirectional gaze tracking
 *  - Middle: 3D crisp breathing brand 5D standing-wave shells
 *  - Outer: Whisper-transparent, diamond-polished 4D Tesseract-folding Buckminsterfullerene crystal dome
 */
export function OmniscientEyeKeyholeAssembly({
  palette,
  sing,
  explodeSpread,
  explodeRef,
  audioEnergyRef,
  hot,
  onClickPortal,
  onHoverPortal,
}: Omit<ExtendedEditionProps, "style">) {
  const eyeSphereRef = useRef<THREE.Mesh | null>(null);
  const waveGroupRef = useRef<THREE.Group | null>(null);
  const outerCageRef = useRef<THREE.Group | null>(null);
  const blinkTriggerRef = useRef(0);
  const gazeCurrentRef = useRef(new THREE.Vector2(0, 0));

  const fullereneGeom = useMemo(() => buildFullereneLiquidGlassDomeGeometry(1.62), []);
  const eyeIrisMat = useMemo(() => createOmniscientEyeIrisMaterial(palette, sing), [palette, sing]);
  const waveShellMatA = useMemo(() => create3DDimensionalWaveShellMaterial(palette, sing, 0), [palette, sing]);
  const waveShellMatB = useMemo(() => create3DDimensionalWaveShellMaterial(palette, sing, 2.4), [palette, sing]);
  const liquidGlassCageMatOuter = useMemo(
    () => createTesseractCrystalCageMaterial(palette, 0, 0.72),
    [palette],
  );
  const liquidGlassCageMatInner = useMemo(
    () => createTesseractCrystalCageMaterial(palette, Math.PI, 0.34),
    [palette],
  );
  useDisposeThree([fullereneGeom, eyeIrisMat, waveShellMatA, waveShellMatB, liquidGlassCageMatOuter, liquidGlassCageMatInner]);

  useFrame((clockState, delta) => {
    const reduced = prefersReducedMotion();
    const t = reduced ? 0.5 : clockState.clock.getElapsedTime();
    const dt = Math.min(delta, 0.05);
    const ex = explodeRef.current * explodeSpread;
    const audio = audioEnergyRef.current;

    // 1. Natural periodic blink every ~5.2 seconds (140ms close, 180ms open) + tap blink
    const cycle = t % 5.2;
    let blink = 0;
    if (!reduced) {
      if (cycle > 4.86 && cycle <= 5.0) {
        blink = (cycle - 4.86) / 0.14;
      } else if (cycle > 5.0 && cycle <= 5.18) {
        blink = 1.0 - (cycle - 5.0) / 0.18;
      }
      if (blinkTriggerRef.current > 0.01) {
        blink = Math.max(blink, Math.sin(blinkTriggerRef.current * Math.PI));
        blinkTriggerRef.current = Math.max(0, blinkTriggerRef.current - dt * 3.4);
      }
    }

    // 2. Smooth 3D omnidirectional gaze tracking + subtle autonomous cosmic saccades
    const saccadeX = reduced ? 0 : Math.sin(t * 0.7) * 0.12 + Math.sin(t * 2.3) * 0.05;
    const saccadeY = reduced ? 0 : Math.cos(t * 0.55) * 0.09;
    const targetGazeX = Math.max(-0.55, Math.min(0.55, clockState.pointer.x * 0.45 + saccadeX));
    const targetGazeY = Math.max(-0.45, Math.min(0.45, clockState.pointer.y * 0.38 + saccadeY));
    gazeCurrentRef.current.x += (targetGazeX - gazeCurrentRef.current.x) * Math.min(1, dt * 6.5);
    gazeCurrentRef.current.y += (targetGazeY - gazeCurrentRef.current.y) * Math.min(1, dt * 6.5);

    // 3. Pupil dilation driven by breathing, hover & live voice/TTS amplitude
    const dilation = 1.0 + Math.sin(t * 1.2) * 0.045 + audio * 0.18 + (hot ? 0.09 : 0);

    if (eyeSphereRef.current) {
      eyeSphereRef.current.scale.setScalar(sing.lensingRadius * (hot ? 1.06 : 1.0) * (1 + ex * 0.14 + audio * 0.06));
      const mat = eyeSphereRef.current.material;
      if (mat instanceof THREE.ShaderMaterial) {
        mat.uniforms.uTime.value = t;
        mat.uniforms.uAudio.value = audio;
        mat.uniforms.uBlink.value = blink;
        mat.uniforms.uDilation.value = dilation;
        (mat.uniforms.uGaze.value as THREE.Vector2).copy(gazeCurrentRef.current);
      }
    }

    if (waveGroupRef.current) {
      waveGroupRef.current.rotation.y = t * 0.16;
      waveGroupRef.current.rotation.z = Math.sin(t * 0.22) * 0.1;
      waveGroupRef.current.scale.setScalar(sing.lensingRadius * (1 + ex * 0.28 + audio * 0.08));
      waveGroupRef.current.traverse((obj) => {
        if (obj instanceof THREE.Mesh && obj.material instanceof THREE.ShaderMaterial) {
          if (obj.material.uniforms.uTime) obj.material.uniforms.uTime.value = t;
          if (obj.material.uniforms.uAudio) obj.material.uniforms.uAudio.value = audio;
        }
      });
    }

    if (outerCageRef.current) {
      outerCageRef.current.rotation.y = t * 0.18;
      outerCageRef.current.rotation.x = Math.sin(t * 0.24) * 0.16;
      outerCageRef.current.scale.setScalar(sing.lensingRadius * (1 + ex * 0.48));
      outerCageRef.current.traverse((obj) => {
        if (obj instanceof THREE.Mesh && obj.material instanceof THREE.ShaderMaterial) {
          if (obj.material.uniforms.uTime) obj.material.uniforms.uTime.value = t;
          if (obj.material.uniforms.uAudio) obj.material.uniforms.uAudio.value = audio;
        }
      });
    }
  });

  return (
    <group>
      {/* 1. TRUE 3D OMNIDIRECTIONAL SPHERICAL EYE-KEYHOLE (Curved Cornea + Recessed Keyhole Pupil + 3D Blink!) */}
      <mesh
        ref={eyeSphereRef}
        material={eyeIrisMat}
        onPointerOver={(e) => {
          e.stopPropagation();
          onHoverPortal(true);
          fireSensory("detent");
        }}
        onPointerOut={() => onHoverPortal(false)}
        onClick={(e) => {
          e.stopPropagation();
          blinkTriggerRef.current = 1.0;
          onClickPortal();
        }}
      >
        <sphereGeometry args={[0.88, 64, 64]} />
      </mesh>

      {/* 2. BREATHING 3D BRAND 5D DIMENSIONAL WAVE SHELLS */}
      <group ref={waveGroupRef}>
        <mesh material={waveShellMatA}>
          <sphereGeometry args={[1.02, 48, 48]} />
        </mesh>
        <mesh rotation={[0.45, 1.2, -0.25]} material={waveShellMatB}>
          <sphereGeometry args={[1.18, 48, 48]} />
        </mesh>
      </group>

      {/* 3. WHISPER-TRANSPARENT 4D TESSERACT-FOLDING CRYSTAL GEODESIC DOME */}
      <group ref={outerCageRef}>
        <mesh geometry={fullereneGeom} material={liquidGlassCageMatOuter} />
        <mesh geometry={fullereneGeom} scale={0.84} rotation={[0.35, 0.6, -0.25]} material={liquidGlassCageMatInner} />
      </group>
    </group>
  );
}

/**
 * Celestial 5D Majesty (Ephemeral Edition):
 *  - Center: Vertically-revolved 3D pitch-black Keyhole Singularity with hairline starlight corona
 *  - 5D Core: Real 32-vertex, 80-edge gossamer 5D Penteract hyper-folding through XW/YV/ZV/WV planes
 *  - Majesty: 3 wide, serene golden-ratio celestial halo rings gliding with starlight crests
 *  - Celestial Field: 160 twinkling stardust motes orbiting in Fibonacci harmonic shells + whisper-soft mist
 */
export function Celestial5DMajestyAssembly({
  palette,
  sing,
  explodeSpread,
  explodeRef,
  audioEnergyRef,
  hot,
  onClickPortal,
  onHoverPortal,
}: Omit<ExtendedEditionProps, "style">) {
  const innerStrutsRef = useRef<THREE.InstancedMesh | null>(null);
  const bridgeStrutsRef = useRef<THREE.InstancedMesh | null>(null);
  const verticesRef = useRef<THREE.InstancedMesh | null>(null);
  const halosGroupRef = useRef<THREE.Group | null>(null);
  const penteractGroupRef = useRef<THREE.Group | null>(null);
  const starsInstRef = useRef<THREE.InstancedMesh | null>(null);

  const haloMatA = useMemo(
    () => createCelestialHaloMaterial(palette.core, palette.primary, palette.ivory, sing.coronaIntensity, 0),
    [palette.core, palette.primary, palette.ivory, sing.coronaIntensity],
  );
  const haloMatB = useMemo(
    () => createCelestialHaloMaterial(palette.secondary, palette.core, palette.ivory, sing.coronaIntensity, 2.1),
    [palette.secondary, palette.core, palette.ivory, sing.coronaIntensity],
  );
  const haloMatC = useMemo(
    () => createCelestialHaloMaterial(palette.ivory, palette.secondary, palette.core, sing.coronaIntensity, 4.2),
    [palette.ivory, palette.secondary, palette.core, sing.coronaIntensity],
  );
  useDisposeThree([haloMatA, haloMatB, haloMatC]);

  // 160 celestial stardust motes distributed across 3 concentric Fibonacci shells
  const starSeeds = useMemo(() => {
    const shell1 = fibonacciSphereOffsets(48, 1.32);
    const shell2 = fibonacciSphereOffsets(56, 1.72);
    const shell3 = fibonacciSphereOffsets(56, 2.14);
    return [...shell1, ...shell2, ...shell3].map(([x, y, z], idx) => ({
      base: new THREE.Vector3(x, y, z),
      phase: idx * PHI * 1.7,
      speed: 0.04 + (idx % 5) * 0.014,
      size: 0.008 + (idx % 4) * 0.0045,
    }));
  }, []);

  const scratch = useMemo(
    () => ({
      pts: Array.from({ length: PENTERACT_VERTS.length }, () => new THREE.Vector3()),
      dummy: new THREE.Object3D(),
      mid: new THREE.Vector3(),
      dir: new THREE.Vector3(),
      quat: new THREE.Quaternion(),
      starPos: new THREE.Vector3(),
    }),
    [],
  );

  useFrame((clockState) => {
    const reduced = prefersReducedMotion();
    const t = reduced ? 0.5 : clockState.clock.getElapsedTime();
    const ex = explodeRef.current * explodeSpread;
    const audio = audioEnergyRef.current;

    // 1. Live 5D Penteract hyper-folding (32 vertices, 64 internal 4-cube edges, 16 5D-bridge edges)
    const foldT = t * 0.28 * (1 + audio * 0.7) + 0.55;
    const angles = {
      xw: foldT,
      yv: foldT * 0.78 + 0.4,
      zv: foldT * 0.54 + 0.25,
      wv: foldT * 0.62,
    };
    const pentScale = sing.lensingRadius * (1.1 + ex * 0.34 + audio * 0.08);
    if (penteractGroupRef.current) {
      penteractGroupRef.current.rotation.y = t * 0.12 + 0.45;
      penteractGroupRef.current.rotation.x = 0.28 + Math.sin(t * 0.18) * 0.12;
    }
    for (let i = 0; i < PENTERACT_VERTS.length; i += 1) {
      const r5 = rotateVec5(PENTERACT_VERTS[i], angles);
      const [px, py, pz] = projectVec5To3D(r5, pentScale);
      scratch.pts[i].set(px, py, pz);
    }

    const writeEdges = (
      mesh: THREE.InstancedMesh | null,
      edges: readonly (readonly [number, number])[],
      radius: number,
    ) => {
      if (!mesh) return;
      for (let i = 0; i < edges.length; i += 1) {
        const a = scratch.pts[edges[i][0]];
        const b = scratch.pts[edges[i][1]];
        scratch.mid.addVectors(a, b).multiplyScalar(0.5);
        scratch.dir.subVectors(b, a);
        const len = scratch.dir.length();
        if (len < 1e-5) {
          scratch.dummy.scale.set(0, 0, 0);
        } else {
          scratch.dir.divideScalar(len);
          scratch.quat.setFromUnitVectors(UP_AXIS, scratch.dir);
          scratch.dummy.position.copy(scratch.mid);
          scratch.dummy.quaternion.copy(scratch.quat);
          scratch.dummy.scale.set(radius, len, radius);
        }
        scratch.dummy.updateMatrix();
        mesh.setMatrixAt(i, scratch.dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    };

    writeEdges(innerStrutsRef.current, PENTERACT_INTERNAL_4CUBE_EDGES, 0.0044);
    writeEdges(bridgeStrutsRef.current, PENTERACT_5D_BRIDGE_EDGES, 0.0036);

    if (verticesRef.current) {
      for (let i = 0; i < scratch.pts.length; i += 1) {
        const twinkle = 0.75 + 0.45 * Math.sin(t * 2.4 + i * PHI);
        scratch.dummy.position.copy(scratch.pts[i]);
        scratch.dummy.rotation.set(0, 0, 0);
        scratch.dummy.scale.setScalar(0.017 * twinkle * (1 + audio * 0.35));
        scratch.dummy.updateMatrix();
        verticesRef.current.setMatrixAt(i, scratch.dummy.matrix);
      }
      verticesRef.current.instanceMatrix.needsUpdate = true;
    }

    // 2. Majestic tilted celestial halo rings
    if (halosGroupRef.current) {
      halosGroupRef.current.rotation.y = t * 0.085;
      halosGroupRef.current.rotation.z = Math.sin(t * 0.14) * 0.08;
      halosGroupRef.current.scale.setScalar(sing.lensingRadius * (1 + ex * 0.42 + audio * 0.06));
      halosGroupRef.current.traverse((obj) => {
        if (obj instanceof THREE.Mesh && obj.material instanceof THREE.ShaderMaterial) {
          if (obj.material.uniforms.uTime) obj.material.uniforms.uTime.value = t;
          if (obj.material.uniforms.uAudio) obj.material.uniforms.uAudio.value = audio;
        }
      });
    }

    // 3. 160 twinkling celestial stardust motes orbiting gracefully in 3D space
    if (starsInstRef.current) {
      const starSpread = sing.lensingRadius * (1 + ex * 0.52);
      for (let i = 0; i < starSeeds.length; i += 1) {
        const s = starSeeds[i];
        const a = t * s.speed + s.phase;
        const cosA = Math.cos(a);
        const sinA = Math.sin(a);
        scratch.starPos.set(
          (s.base.x * cosA - s.base.z * sinA) * starSpread,
          (s.base.y + Math.sin(t * 0.6 + s.phase) * 0.06) * starSpread,
          (s.base.x * sinA + s.base.z * cosA) * starSpread,
        );
        const twinkle = 0.35 + 0.85 * Math.pow(0.5 + 0.5 * Math.sin(t * 2.1 + s.phase), 3.0);
        scratch.dummy.position.copy(scratch.starPos);
        scratch.dummy.rotation.set(t * 0.4, s.phase, 0);
        scratch.dummy.scale.setScalar(s.size * twinkle * (1 + audio * 0.45));
        scratch.dummy.updateMatrix();
        starsInstRef.current.setMatrixAt(i, scratch.dummy.matrix);
      }
      starsInstRef.current.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <group>
      {/* 1. SOVEREIGN 3D REVOLVED PITCH-BLACK KEYHOLE SINGULARITY */}
      <RevolvedKeyholeCore
        palette={palette}
        scale={sing.lensingRadius * 0.94}
        hot={hot}
        onClickPortal={onClickPortal}
        onHoverPortal={onHoverPortal}
      />

      {/* 2. GOSSAMER 5D PENTERACT (32 Star-Vertices · 64 4-Cube Filaments · 16 5D-Bridge Filaments) */}
      <group ref={penteractGroupRef}>
        <instancedMesh
          ref={innerStrutsRef}
          args={[undefined, undefined, PENTERACT_INTERNAL_4CUBE_EDGES.length]}
        >
          <cylinderGeometry args={[1, 1, 1, 6, 1]} />
          <meshStandardMaterial
            color={palette.core}
            emissive={palette.primary}
            emissiveIntensity={1.6}
            transparent
            opacity={0.68}
            toneMapped={false}
          />
        </instancedMesh>
        <instancedMesh
          ref={bridgeStrutsRef}
          args={[undefined, undefined, PENTERACT_5D_BRIDGE_EDGES.length]}
        >
          <cylinderGeometry args={[1, 1, 1, 6, 1]} />
          <meshStandardMaterial
            color={palette.secondary}
            emissive={palette.secondary}
            emissiveIntensity={1.85}
            transparent
            opacity={0.6}
            toneMapped={false}
          />
        </instancedMesh>
        <instancedMesh ref={verticesRef} args={[undefined, undefined, PENTERACT_VERTS.length]}>
          <octahedronGeometry args={[1, 0]} />
          <meshStandardMaterial
            color={palette.ivory}
            emissive={palette.ivory}
            emissiveIntensity={2.6}
            toneMapped={false}
          />
        </instancedMesh>
      </group>

      {/* 3. THREE MAJESTIC GOLDEN-RATIO CELESTIAL HALO RINGS */}
      <group ref={halosGroupRef}>
        <mesh rotation={[Math.PI / 2.6, 0.2, 0]} material={haloMatA}>
          <torusGeometry args={[1.64, 0.006, 10, 144]} />
        </mesh>
        <mesh rotation={[-Math.PI / 2.9, Math.PI / 3, 0.35]} material={haloMatB}>
          <torusGeometry args={[1.82, 0.005, 10, 144]} />
        </mesh>
        <mesh rotation={[0.42, -Math.PI / 4, Math.PI / 5]} material={haloMatC}>
          <torusGeometry args={[1.46, 0.0042, 10, 128]} />
        </mesh>
      </group>

      {/* 4. 160 TWINKLING CELESTIAL STARDUST MOTES */}
      <instancedMesh ref={starsInstRef} args={[undefined, undefined, starSeeds.length]}>
        <octahedronGeometry args={[1, 0]} />
        <meshStandardMaterial
          color={palette.ivory}
          emissive={palette.core}
          emissiveIntensity={2.5}
          toneMapped={false}
        />
      </instancedMesh>
    </group>
  );
}

/**
 * Sacred Sentient Brain-Key Encapsulated by a 3D Lotus of Life:
 *  - Bow: Two 3D sculpted sentient neural Brain hemispheres firing cascading brand synapses,
 *    cradling a dark 3D Pineal Keyhole Singularity right at the corpus-callosum center
 *  - Shaft & Wards: Precision dark-obsidian & brushed liquid-gold sacred key shaft with
 *    symmetrical stepped geometric key-teeth and glowing Electric-Teal circuit inlays
 *  - Encapsulation: 18 gossamer 3D Horn-Torus / Lotus-of-Life petal arcs + 12 star-nodes
 */
export function SentientBrainKeyLotusAssembly({
  palette,
  sing,
  explodeSpread,
  explodeRef,
  audioEnergyRef,
  hot,
  onClickPortal,
  onHoverPortal,
}: Omit<ExtendedEditionProps, "style">) {
  const brainGroupRef = useRef<THREE.Group | null>(null);
  const shaftGroupRef = useRef<THREE.Group | null>(null);
  const lotusGroupRef = useRef<THREE.Group | null>(null);
  const synapseInstRef = useRef<THREE.InstancedMesh | null>(null);

  const leftBrainMat = useMemo(
    () => createSentientBrainMaterial(palette, sing.coronaIntensity, -1),
    [palette, sing.coronaIntensity],
  );
  const rightBrainMat = useMemo(
    () => createSentientBrainMaterial(palette, sing.coronaIntensity, 1),
    [palette, sing.coronaIntensity],
  );

  const lotusPetalMatA = useMemo(
    () => createCelestialHaloMaterial(palette.secondary, palette.core, palette.ivory, sing.coronaIntensity, 0),
    [palette.secondary, palette.core, palette.ivory, sing.coronaIntensity],
  );
  const lotusPetalMatB = useMemo(
    () => createCelestialHaloMaterial(palette.primary, palette.secondary, palette.ivory, sing.coronaIntensity, 2.4),
    [palette.primary, palette.secondary, palette.ivory, sing.coronaIntensity],
  );
  useDisposeThree([leftBrainMat, rightBrainMat, lotusPetalMatA, lotusPetalMatB]);

  // 18 symmetric 3D Lotus-of-Life meridian petal angles
  const lotusAngles = useMemo(() => Array.from({ length: 18 }, (_, i) => (i * Math.PI * 2) / 18), []);
  // 12 outer Lotus intersection starlight nodes
  const lotusStars = useMemo(() => cuboctahedralSpherePositions(1.72), []);
  // 32 glowing cortical synapse star-nodes distributed across the left & right brain hemispheres
  const brainSynapses = useMemo(() => {
    const pts = fibonacciSphereOffsets(32, 0.56);
    return pts.map(([x, y, z], idx) => ({
      pos: new THREE.Vector3(x + (x >= 0 ? 0.24 : -0.24), y * 0.85 + 0.44, z * 0.88),
      phase: idx * PHI * 1.9,
    }));
  }, []);

  const dummy = useMemo(() => new THREE.Object3D(), []);

  useFrame((clockState) => {
    const reduced = prefersReducedMotion();
    const t = reduced ? 0.5 : clockState.clock.getElapsedTime();
    const ex = explodeRef.current * explodeSpread;
    const audio = audioEnergyRef.current;

    if (brainGroupRef.current) {
      brainGroupRef.current.position.y = ex * 0.28;
      brainGroupRef.current.scale.setScalar(sing.lensingRadius * (1 + audio * 0.06));
      brainGroupRef.current.traverse((obj) => {
        if (obj instanceof THREE.Mesh && obj.material instanceof THREE.ShaderMaterial) {
          if (obj.material.uniforms.uTime) obj.material.uniforms.uTime.value = t;
          if (obj.material.uniforms.uAudio) obj.material.uniforms.uAudio.value = audio;
        }
      });
    }

    if (shaftGroupRef.current) {
      shaftGroupRef.current.position.y = -ex * 0.24;
      shaftGroupRef.current.scale.setScalar(sing.lensingRadius);
    }

    if (lotusGroupRef.current) {
      lotusGroupRef.current.rotation.y = t * 0.1;
      lotusGroupRef.current.rotation.z = Math.sin(t * 0.15) * 0.06;
      lotusGroupRef.current.scale.setScalar(sing.lensingRadius * (1 + ex * 0.42 + audio * 0.05));
      lotusGroupRef.current.traverse((obj) => {
        if (obj instanceof THREE.Mesh && obj.material instanceof THREE.ShaderMaterial) {
          if (obj.material.uniforms.uTime) obj.material.uniforms.uTime.value = t;
          if (obj.material.uniforms.uAudio) obj.material.uniforms.uAudio.value = audio;
        }
      });
    }

    if (synapseInstRef.current) {
      for (let i = 0; i < brainSynapses.length; i += 1) {
        const s = brainSynapses[i];
        const fire = 0.5 + 0.8 * Math.pow(0.5 + 0.5 * Math.sin(t * (2.8 + audio * 3.5) + s.phase), 4.0);
        dummy.position.copy(s.pos);
        dummy.scale.setScalar(0.016 * fire * (1 + audio * 0.35));
        dummy.updateMatrix();
        synapseInstRef.current.setMatrixAt(i, dummy.matrix);
      }
      synapseInstRef.current.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <group>
      {/* 1. SENTIENT 3D NEURAL BRAIN BOW + PINEAL KEYHOLE CORE */}
      <group ref={brainGroupRef}>
        {/* Left & Right 3D Sculpted Cerebral Hemispheres tightly hugging the Pineal Keyhole */}
        <mesh position={[-0.25, 0.46, 0]} material={leftBrainMat}>
          <sphereGeometry args={[0.5, 48, 48]} />
        </mesh>
        <mesh position={[0.25, 0.46, 0]} material={rightBrainMat}>
          <sphereGeometry args={[0.5, 48, 48]} />
        </mesh>

        {/* Pineal Keyhole Singularity nestled directly at the brain's center */}
        <group position={[0, 0.46, 0.34]}>
          <RevolvedKeyholeCore
            palette={palette}
            scale={0.56}
            hot={hot}
            onClickPortal={onClickPortal}
            onHoverPortal={onHoverPortal}
          />
        </group>

        {/* 32 Firing Cortical Synapse Star-Nodes */}
        <instancedMesh ref={synapseInstRef} args={[undefined, undefined, brainSynapses.length]}>
          <octahedronGeometry args={[1, 0]} />
          <meshStandardMaterial
            color={palette.ivory}
            emissive={palette.core}
            emissiveIntensity={2.8}
            toneMapped={false}
          />
        </instancedMesh>
      </group>

      {/* 2. SACRED OBSIDIAN & LIQUID-GOLD KEY SHAFT + SYMMETRICAL GEOMETRIC TEETH */}
      <group ref={shaftGroupRef}>
        {/* Brain-Stem Ornate Gold Collar Rings */}
        <mesh position={[0, -0.04, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.17, 0.032, 12, 36]} />
          <meshStandardMaterial color="#d4a038" emissive={palette.primary} emissiveIntensity={0.45} metalness={0.85} roughness={0.22} />
        </mesh>
        <mesh position={[0, -0.14, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.13, 0.024, 12, 36]} />
          <meshStandardMaterial color="#d4a038" emissive={palette.core} emissiveIntensity={0.35} metalness={0.85} roughness={0.22} />
        </mesh>

        {/* Central Sculpted Obsidian & Gold Sacred Key Shaft */}
        <mesh position={[0, -0.68, 0]}>
          <cylinderGeometry args={[0.095, 0.088, 1.12, 24]} />
          <meshStandardMaterial color="#101318" metalness={0.7} roughness={0.25} />
        </mesh>
        {/* Glowing Electric-Teal Central Spine Inlay */}
        <mesh position={[0, -0.68, 0.092]}>
          <boxGeometry args={[0.024, 0.96, 0.015]} />
          <meshStandardMaterial color={palette.secondary} emissive={palette.secondary} emissiveIntensity={1.9} toneMapped={false} />
        </mesh>
        <mesh position={[0, -0.68, -0.092]}>
          <boxGeometry args={[0.024, 0.96, 0.015]} />
          <meshStandardMaterial color={palette.secondary} emissive={palette.secondary} emissiveIntensity={1.9} toneMapped={false} />
        </mesh>

        {/* Lower Gold Tip Collar & Pointed Finial */}
        <mesh position={[0, -1.24, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.11, 0.022, 10, 28]} />
          <meshStandardMaterial color="#d4a038" emissive={palette.primary} emissiveIntensity={0.4} metalness={0.85} roughness={0.22} />
        </mesh>
        <mesh position={[0, -1.36, 0]} rotation={[Math.PI, 0, 0]}>
          <coneGeometry args={[0.092, 0.16, 16]} />
          <meshStandardMaterial color="#d4a038" metalness={0.88} roughness={0.2} />
        </mesh>

        {/* Symmetrical Sacred Geometric Key Teeth (Left & Right Stepped Wards) */}
        {[-1, 1].map((side) => (
          <group key={side} position={[side * 0.24, -1.02, 0]}>
            <mesh position={[0, 0.11, 0]}>
              <boxGeometry args={[0.32, 0.075, 0.07]} />
              <meshStandardMaterial color="#d4a038" emissive={palette.primary} emissiveIntensity={0.35} metalness={0.85} roughness={0.22} />
            </mesh>
            <mesh position={[side * 0.06, 0, 0]}>
              <boxGeometry args={[0.2, 0.065, 0.065]} />
              <meshStandardMaterial color="#141820" metalness={0.75} roughness={0.25} />
            </mesh>
            <mesh position={[0, -0.11, 0]}>
              <boxGeometry args={[0.32, 0.075, 0.07]} />
              <meshStandardMaterial color="#d4a038" emissive={palette.primary} emissiveIntensity={0.35} metalness={0.85} roughness={0.22} />
            </mesh>
            <mesh position={[side * 0.15, 0, 0]}>
              <boxGeometry args={[0.022, 0.28, 0.076]} />
              <meshStandardMaterial color={palette.secondary} emissive={palette.secondary} emissiveIntensity={1.65} toneMapped={false} />
            </mesh>
          </group>
        ))}
      </group>

      {/* 3. VOLUMETRIC 3D HOLOGRAPHIC LOTUS OF LIFE ENCAPSULATION (18 Petal Meridians + 12 Nodal Stars) */}
      <group ref={lotusGroupRef}>
        {lotusAngles.map((angle, idx) => (
          <mesh
            key={idx}
            position={[Math.cos(angle) * 0.84, -0.14, Math.sin(angle) * 0.84]}
            rotation={[0, -angle, Math.PI / 9]}
            material={idx % 2 === 0 ? lotusPetalMatA : lotusPetalMatB}
          >
            <torusGeometry args={[0.98, 0.005, 8, 96]} />
          </mesh>
        ))}
        {/* Outer Framing Sacred Halo Ring */}
        <mesh position={[0, -0.14, 0]} material={lotusPetalMatA}>
          <torusGeometry args={[1.82, 0.006, 10, 128]} />
        </mesh>
        {/* 12 Sparkling Lotus Intersection Star-Nodes */}
        {lotusStars.map(([x, y, z], idx) => (
          <mesh key={idx} position={[x, y - 0.12, z]}>
            <octahedronGeometry args={[0.028, 0]} />
            <meshStandardMaterial
              color={palette.ivory}
              emissive={idx % 2 === 0 ? palette.core : palette.secondary}
              emissiveIntensity={2.6}
              toneMapped={false}
            />
          </mesh>
        ))}
      </group>
    </group>
  );
}
