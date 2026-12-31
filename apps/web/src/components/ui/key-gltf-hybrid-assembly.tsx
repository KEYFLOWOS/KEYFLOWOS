"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { disposeThreeMaterial } from "@/lib/key-avatar/three-gpu-hygiene";
import type {
  KeyAvatarForgeConfig,
  KeyAvatarPaletteConfig,
  KeyAvatarSingularityConfig,
} from "@/lib/key-avatar/key-avatar-config";
import { readSpatialMeshBuffer } from "@/lib/key-avatar/key-spatial-forge";
import { PHI, fibonacciSphereOffsets } from "@/lib/key-avatar/key-geometry-math";
import { fireSensory } from "@/lib/sensory/sensory-engine";

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function disposeObject3D(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry?.dispose();
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (m && typeof m.dispose === "function") m.dispose();
      }
    }
  });
}

/**
 * KEY Spatial Forge Hybrid Runtime (SPF-01):
 * Loads any validated binary `.glb` from IndexedDB via `GLTFLoader.parse()` (zero external fetches),
 * auto-centers & normalizes bounding-box scale to `2.1` world units, applies live material modes
 * (`pbr | holo-rim | crystal`), and wraps the sculpted mesh in KEY's living sacred-geometry auras
 * (`none | lotus | tesseract-dome | celestial-stars`) with voice/TTS & Explode-View reactivity.
 */
export function KeyGltfHybridAssembly({
  forge,
  palette,
  sing,
  explodeSpread,
  explodeRef,
  audioEnergyRef,
  hot,
  onClickPortal,
  onHoverPortal,
}: {
  forge: KeyAvatarForgeConfig;
  palette: KeyAvatarPaletteConfig;
  sing: KeyAvatarSingularityConfig;
  explodeSpread: number;
  explodeRef: React.MutableRefObject<number>;
  audioEnergyRef: React.MutableRefObject<number>;
  hot: boolean;
  onClickPortal: () => void;
  onHoverPortal: (hovered: boolean) => void;
}) {
  const [loadedScene, setLoadedScene] = useState<THREE.Group | null>(null);
  const modelRootRef = useRef<THREE.Group | null>(null);
  const auraGroupRef = useRef<THREE.Group | null>(null);
  const starsInstRef = useRef<THREE.InstancedMesh | null>(null);

  const lotusAngles = useMemo(() => Array.from({ length: 14 }, (_, i) => (i * Math.PI * 2) / 14), []);
  const starSeeds = useMemo(
    () =>
      fibonacciSphereOffsets(96, 1.75).map(([x, y, z], idx) => ({
        base: new THREE.Vector3(x, y, z),
        phase: idx * PHI * 1.6,
        size: 0.011 + (idx % 3) * 0.004,
      })),
    [],
  );
  const dummy = useMemo(() => new THREE.Object3D(), []);

  useEffect(() => {
    let cancelled = false;
    let activeRoot: THREE.Group | null = null;

    async function load() {
      if (!forge.assetId) {
        setLoadedScene(null);
        return;
      }
      const buffer = await readSpatialMeshBuffer(forge.assetId);
      if (cancelled || !buffer) {
        if (!cancelled) setLoadedScene(null);
        return;
      }

      const loader = new GLTFLoader();
      loader.parse(
        buffer,
        "",
        (gltf) => {
          if (cancelled) {
            disposeObject3D(gltf.scene);
            return;
          }
          const root = gltf.scene;
          // Auto-center and normalize max dimension to 2.1 world units
          const box = new THREE.Box3().setFromObject(root);
          const size = new THREE.Vector3();
          const center = new THREE.Vector3();
          box.getSize(size);
          box.getCenter(center);
          const maxDim = Math.max(size.x, size.y, size.z, 0.001);
          const normScale = 2.1 / maxDim;
          root.scale.setScalar(normScale);
          root.position.set(-center.x * normScale, -center.y * normScale, -center.z * normScale);

          // Apply requested live material augmentation mode
          root.traverse((obj) => {
            if (!(obj instanceof THREE.Mesh)) return;
            if (forge.materialMode === "crystal") {
              disposeThreeMaterial(obj.material);
              obj.material = new THREE.MeshPhysicalMaterial({
                color: new THREE.Color(palette.dome),
                emissive: new THREE.Color(palette.secondary),
                emissiveIntensity: 0.32,
                roughness: 0.08,
                metalness: 0.15,
                transparent: true,
                opacity: 0.62,
                clearcoat: 1.0,
              });
            } else if (forge.materialMode === "holo-rim") {
              const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
              for (const m of mats) {
                if (m instanceof THREE.MeshStandardMaterial) {
                  m.emissive = new THREE.Color(palette.primary);
                  m.emissiveIntensity = Math.max(m.emissiveIntensity, 0.35);
                }
              }
            }
          });

          activeRoot = root;
          setLoadedScene(root);
        },
        () => {
          if (!cancelled) setLoadedScene(null);
        },
      );
    }

    void load();
    return () => {
      cancelled = true;
      if (activeRoot) disposeObject3D(activeRoot);
    };
  }, [forge.assetId, forge.materialMode, palette.dome, palette.primary, palette.secondary]);

  useFrame((clockState) => {
    const reduced = prefersReducedMotion();
    const t = reduced ? 0.5 : clockState.clock.getElapsedTime();
    const ex = explodeRef.current * explodeSpread;
    const audio = audioEnergyRef.current;

    if (modelRootRef.current) {
      modelRootRef.current.rotation.y = t * forge.autoSpinSpeed;
      modelRootRef.current.scale.setScalar(
        forge.modelScale * sing.lensingRadius * (hot ? 1.05 : 1.0) * (1 + audio * 0.07),
      );
    }

    if (auraGroupRef.current) {
      auraGroupRef.current.rotation.y = -t * 0.12;
      auraGroupRef.current.rotation.x = Math.sin(t * 0.18) * 0.1;
      auraGroupRef.current.scale.setScalar(sing.lensingRadius * (1 + ex * 0.42 + audio * 0.06));
    }

    if (starsInstRef.current) {
      const spread = sing.lensingRadius * (1 + ex * 0.48);
      for (let i = 0; i < starSeeds.length; i += 1) {
        const s = starSeeds[i];
        const twinkle = 0.45 + 0.75 * Math.pow(0.5 + 0.5 * Math.sin(t * 2.2 + s.phase), 3);
        dummy.position.copy(s.base).multiplyScalar(spread);
        dummy.scale.setScalar(s.size * twinkle * (1 + audio * 0.4));
        dummy.updateMatrix();
        starsInstRef.current.setMatrixAt(i, dummy.matrix);
      }
      starsInstRef.current.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <group>
      {/* Balanced deep-space studio lighting for PBR .glb assets */}
      <directionalLight position={[3, 4, 5]} intensity={1.65} color={palette.ivory} />
      <directionalLight position={[-4, -2, -3]} intensity={0.95} color={palette.secondary} />
      <directionalLight position={[0, -4, 2]} intensity={0.7} color={palette.primary} />

      {/* 1. AUTO-NORMALIZED SCULPTED .GLB HERO MODEL */}
      <group
        ref={modelRootRef}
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
        {loadedScene ? (
          <primitive object={loadedScene} />
        ) : (
          /* Clean crystalline placeholder octahedron until a .glb is dropped into the 3D Forge tab */
          <mesh>
            <octahedronGeometry args={[0.85, 0]} />
            <meshStandardMaterial
              color={palette.primary}
              emissive={palette.secondary}
              emissiveIntensity={1.25}
              wireframe
              toneMapped={false}
            />
          </mesh>
        )}
      </group>

      {/* 2. LIVE PROCEDURAL SACRED-GEOMETRY AURA WRAPPER */}
      {forge.auraWrapper === "lotus" && (
        <group ref={auraGroupRef}>
          {lotusAngles.map((a, idx) => (
            <mesh
              key={idx}
              position={[Math.cos(a) * 0.76, 0, Math.sin(a) * 0.76]}
              rotation={[0, -a, Math.PI / 9]}
            >
              <torusGeometry args={[0.98, 0.005, 8, 84]} />
              <meshStandardMaterial
                color={idx % 2 === 0 ? palette.secondary : palette.primary}
                emissive={idx % 2 === 0 ? palette.secondary : palette.primary}
                emissiveIntensity={1.6}
                transparent
                opacity={0.62}
                toneMapped={false}
              />
            </mesh>
          ))}
        </group>
      )}

      {forge.auraWrapper === "tesseract-dome" && (
        <group ref={auraGroupRef}>
          <mesh>
            <icosahedronGeometry args={[1.68, 1]} />
            <meshStandardMaterial
              color={palette.ivory}
              emissive={palette.secondary}
              emissiveIntensity={0.85}
              wireframe
              transparent
              opacity={0.32}
              toneMapped={false}
            />
          </mesh>
        </group>
      )}

      {forge.auraWrapper === "celestial-stars" && (
        <instancedMesh ref={starsInstRef} args={[undefined, undefined, starSeeds.length]}>
          <octahedronGeometry args={[1, 0]} />
          <meshStandardMaterial
            color={palette.ivory}
            emissive={palette.core}
            emissiveIntensity={2.5}
            toneMapped={false}
          />
        </instancedMesh>
      )}
    </group>
  );
}
