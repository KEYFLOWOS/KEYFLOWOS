"use client";

import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import type {
  KeyAvatarConfig,
  KeyAvatarPaletteConfig,
} from "@/lib/key-avatar/key-avatar-config";
import type {
  AtmosphereVariantId,
  DomeVariantId,
  FieldVariantId,
  OrbitalsVariantId,
} from "@/lib/key-avatar/key-avatar-wardrobe";
import {
  PHI,
  fibonacciSphereOffsets,
} from "@/lib/key-avatar/key-geometry-math";
import {
  buildFullereneLiquidGlassDomeGeometry,
  buildInfallingToroidalStreamGeometry,
  create3DDimensionalWaveShellMaterial,
  createCelestialHaloMaterial,
  createGlassAuroraFieldMaterial,
  createInfallingMagneticStreamMaterial,
  createTesseractCrystalCageMaterial,
} from "../key-hologram-editions";
import { prefersReducedMotionCached, useDisposeThree } from "@/lib/key-avatar/three-gpu-hygiene";

const prefersReducedMotion = prefersReducedMotionCached;

/* ─────────────────────────── SLOT 3: ENERGY / WAVE FIELD ─────────────────────────── */

const V1_ANGLES: readonly number[] = [0, Math.PI / 6, Math.PI / 3, Math.PI / 2, (2 * Math.PI) / 3, (5 * Math.PI) / 6];

export function FieldSlotContent({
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

export function DomeSlotContent({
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

export function OrbitalsSlotContent({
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

export function AtmosphereSlotContent({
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
