"use client";

import { useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import type {
  KeyAvatarConfig,
  KeyAvatarPaletteConfig,
} from "@/lib/key-avatar/key-avatar-config";
import type { CoreVariantId } from "@/lib/key-avatar/key-avatar-wardrobe";
import {
  RevolvedKeyholeCore,
  SculptedKeyholeCore,
  buildRevolvedKeyholeGeometry,
  createOmniscientEyeIrisMaterial,
  createSentientBrainMaterial,
} from "../key-hologram-editions";
import { KeyGltfHybridAssembly } from "../key-gltf-hybrid-assembly";
import { prefersReducedMotionCached, useDisposeThree } from "@/lib/key-avatar/three-gpu-hygiene";

const prefersReducedMotion = prefersReducedMotionCached;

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

export function CoreSlotContent({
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
