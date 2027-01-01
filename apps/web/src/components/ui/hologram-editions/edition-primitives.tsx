"use client";

import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { fireSensory } from "@/lib/sensory/sensory-engine";
import { useDisposeThree } from "@/lib/key-avatar/three-gpu-hygiene";
import type {
  KeyAvatarPaletteConfig,
  KeyAvatarSingularityConfig,
  KeyAvatarTasteConfig,
} from "@/lib/key-avatar/key-avatar-config";
import {
  buildSculptedKeyholeGeometry,
  buildRevolvedKeyholeGeometry,
} from "./keyhole-and-stream-shaders";

const UP_AXIS = new THREE.Vector3(0, 1, 0);

export function SculptedKeyholeCore({
  palette,
  scale,
  hot,
  onClickPortal,
  onHoverPortal,
}: {
  palette: KeyAvatarPaletteConfig;
  scale: number;
  hot: boolean;
  onClickPortal: () => void;
  onHoverPortal: (hovered: boolean) => void;
}) {
  const geom = useMemo(() => buildSculptedKeyholeGeometry(), []);
  useDisposeThree([geom]);
  return (
    <group
      scale={scale * (hot ? 1.07 : 1.0)}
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
      <mesh geometry={geom}>
        <meshBasicMaterial color="#000000" />
      </mesh>
      <mesh geometry={geom} scale={[1.055, 1.04, 1.08]}>
        <meshStandardMaterial
          color={palette.ivory}
          emissive={palette.ivory}
          emissiveIntensity={hot ? 2.8 : 1.95}
          side={THREE.BackSide}
          toneMapped={false}
        />
      </mesh>
    </group>
  );
}

/**
 * Reusable InstancedMesh edge-strut renderer for crisp mathematical 3D lattices.
 */
export function LatticeStruts({
  edges,
  radius,
  color,
  emissiveIntensity = 1.65,
  opacity = 0.85,
}: {
  edges: readonly [THREE.Vector3, THREE.Vector3][];
  radius: number;
  color: string;
  emissiveIntensity?: number;
  opacity?: number;
}) {
  const ref = useRef<THREE.InstancedMesh | null>(null);

  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const dummy = new THREE.Object3D();
    const mid = new THREE.Vector3();
    const dir = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    for (let i = 0; i < edges.length; i += 1) {
      const [a, b] = edges[i];
      mid.addVectors(a, b).multiplyScalar(0.5);
      dir.subVectors(b, a);
      const len = dir.length();
      if (len < 1e-5) {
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
  }, [edges, radius]);

  if (edges.length === 0) return null;

  return (
    <instancedMesh ref={ref} args={[undefined, undefined, edges.length]}>
      <cylinderGeometry args={[1, 1, 1, 6, 1]} />
      <meshStandardMaterial
        color={color}
        emissive={color}
        emissiveIntensity={emissiveIntensity}
        transparent
        opacity={opacity}
        toneMapped={false}
      />
    </instancedMesh>
  );
}

export interface ExtendedEditionProps {
  style:
    | "sentient-brain-key-lotus"
    | "celestial-5d-majesty"
    | "omniscient-eye-keyhole"
    | "crystal-geodesic-rift"
    | "sigil-diamond-seal"
    | "sri-meru-yantra"
    | "vector-equilibrium-64"
    | "metatron-platonic"
    | "biophysical-genome"
    | "celestial-astrolabe";
  palette: KeyAvatarPaletteConfig;
  sing: KeyAvatarSingularityConfig;
  taste?: KeyAvatarTasteConfig;
  explodeSpread: number;
  explodeRef: React.MutableRefObject<number>;
  audioEnergyRef: React.MutableRefObject<number>;
  hot: boolean;
  onClickPortal: () => void;
  onHoverPortal: (hovered: boolean) => void;
}

/**
 * Vertically-Revolved 3D Pitch-Black Keyhole Singularity Core with Fresnel Event-Horizon Rim:
 * 100% rounded in 3 dimensions around the vertical Y-axis so every 360° orbit angle shows
 * a smooth pitch-black keyhole void edged in razor-sharp sunlit ivory & warm brand gold.
 */
export function RevolvedKeyholeCore({
  palette,
  scale,
  hot,
  taste,
  onClickPortal,
  onHoverPortal,
}: {
  palette: KeyAvatarPaletteConfig;
  scale: number;
  hot: boolean;
  taste?: KeyAvatarTasteConfig;
  onClickPortal: () => void;
  onHoverPortal: (hovered: boolean) => void;
}) {
  const geom = useMemo(() => buildRevolvedKeyholeGeometry(), []);
  const darkness = taste?.keyholeDarkness ?? 0.9;
  const rimExp = 4.5 + darkness * 12.0;
  const rimMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: {
          uIvory: { value: new THREE.Color(palette.ivory) },
          uPrimary: { value: new THREE.Color(palette.primary) },
          uSecondary: { value: new THREE.Color(palette.secondary) },
          uBoost: { value: hot ? 1.35 : 1.0 },
          uRimExp: { value: rimExp },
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
          uniform vec3 uPrimary;
          uniform vec3 uSecondary;
          uniform float uBoost;
          uniform float uRimExp;
          varying vec3 vNormal;
          varying vec3 vViewDir;
          void main() {
            float ndv = clamp(abs(dot(normalize(vNormal), normalize(vViewDir))), 0.0, 1.0);
            // Deep pitch-black #000000 black-hole void + ultra-fine hairline event-horizon silhouette rim
            float razorRim = pow(1.0 - ndv, uRimExp);
            vec3 rimCol = mix(uPrimary, uIvory, clamp(razorRim * 1.6, 0.0, 1.0)) * razorRim * 2.2;
            gl_FragColor = vec4(rimCol * uBoost, 1.0);
          }
        `,
      }),
    [palette.ivory, palette.primary, palette.secondary, hot, rimExp],
  );
  useDisposeThree([geom, rimMat]);

  return (
    <group
      scale={scale * (hot ? 1.07 : 1.0)}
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
      <mesh geometry={geom} material={rimMat} />
    </group>
  );
}

