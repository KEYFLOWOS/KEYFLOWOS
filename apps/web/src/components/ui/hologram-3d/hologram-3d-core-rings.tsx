"use client";

import { useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { fireSensory } from "@/lib/sensory/sensory-engine";
import { prefersReducedMotionCached, useDisposeThree } from "@/lib/key-avatar/three-gpu-hygiene";
import type {
  KeyAvatarDomeConfig,
  KeyAvatarPaletteConfig,
  KeyAvatarPenteractConfig,
  KeyAvatarPortalConfig,
} from "@/lib/key-avatar/key-avatar-config";
import {
  PENTERACT_5D_BRIDGE_EDGES,
  PENTERACT_INTERNAL_4CUBE_EDGES,
  PENTERACT_VERTS,
  PHI,
  projectVec5To3D,
  rotateVec5,
} from "@/lib/key-avatar/key-geometry-math";
import {
  createElectricFilamentMaterial,
  createElectricLotusMaterial,
  SEED_DOME_MERIDIANS,
  writeStrutMatrix,
} from "./hologram-3d-shaders";

const prefersReducedMotion = prefersReducedMotionCached;

export function CameraRigSync({ distance, fov }: { distance: number; fov: number }) {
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

export function KeyholePortalEpicenter({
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

export function VolumetricPenteract5D({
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
export function VolumetricSeedOfLifeOuterDome({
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

export function SacredPedestal({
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
