"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { Canvas, useFrame } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { EffectComposer, Bloom } from "@react-three/postprocessing";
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
} from "@/lib/key-avatar/key-avatar-config";

export type KeyOrganId = "nucleus" | "finance" | "crm" | "operations" | "autonomy";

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

const PHI = 1.61803398875;
const UP_AXIS = new THREE.Vector3(0, 1, 0);

/**
 * Exact 5D Hypercube (Penteract / 5-cube):
 *  - 2^5 = 32 vertices at (±1, ±1, ±1, ±1, ±1)
 *  - 5 * 2^4 = 80 edges connecting vertices differing in exactly 1 of the 5 dimensions.
 */
type Vec5 = [number, number, number, number, number];

const PENTERACT_VERTS: readonly Vec5[] = Array.from({ length: 32 }, (_, i): Vec5 => [
  i & 1 ? 1 : -1,
  i & 2 ? 1 : -1,
  i & 4 ? 1 : -1,
  i & 8 ? 1 : -1,
  i & 16 ? 1 : -1,
]);

const PENTERACT_EDGES: readonly [number, number][] = (() => {
  const edges: [number, number][] = [];
  for (let i = 0; i < 32; i += 1) {
    for (let bit = 0; bit < 5; bit += 1) {
      const j = i ^ (1 << bit);
      if (j > i) edges.push([i, j]);
    }
  }
  return edges;
})();

const SEED_DOME_MERIDIANS: readonly [number, number, number][] = [
  [0, 0, 0],
  [0, Math.PI / 3, 0],
  [0, (2 * Math.PI) / 3, 0],
  [Math.PI / 2, 0, 0],
  [Math.PI / 3, Math.PI / 6, Math.PI / 4],
  [-Math.PI / 3, Math.PI / 6, -Math.PI / 4],
];

const ORGAN_CYCLE: readonly KeyOrganId[] = ["finance", "crm", "operations", "autonomy"];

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

function createFresnelDomeMaterial(colorHex: string, rimHex: string, baseOpacity: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uRimColor: { value: new THREE.Color(rimHex) },
      uOpacity: { value: baseOpacity },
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
      uniform vec3 uColor;
      uniform vec3 uRimColor;
      uniform float uOpacity;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        float ndv = abs(dot(normalize(vNormal), normalize(vViewDir)));
        float fresnel = pow(1.0 - ndv, 3.2);
        vec3 col = mix(uColor, uRimColor, fresnel);
        float alpha = clamp(fresnel * uOpacity + 0.015, 0.0, 0.78);
        gl_FragColor = vec4(col, alpha);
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

  const { innerEdges, bridgeEdges } = useMemo(() => {
    const inner: [number, number][] = [];
    const bridge: [number, number][] = [];
    for (const edge of PENTERACT_EDGES) {
      const [i, j] = edge;
      if ((i ^ j) === 16 || (i ^ j) === 8) {
        bridge.push(edge);
      } else {
        inner.push(edge);
      }
    }
    return { innerEdges: inner, bridgeEdges: bridge };
  }, []);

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
    const t = clockState.clock.getElapsedTime() * speedMult;
    const ex = explodeRef.current * explodeSpread;
    const scale = 1 + ex * 0.42;

    const base = cfg.foldSpeed;
    const aXW = t * base;
    const aYV = t * (base / PHI);
    const aZV = Math.sin(t * base * 1.24) * 0.55;
    const aWV = t * (base / (PHI * PHI));

    const cXW = Math.cos(aXW);
    const sXW = Math.sin(aXW);
    const cYV = Math.cos(aYV);
    const sYV = Math.sin(aYV);
    const cZV = Math.cos(aZV);
    const sZV = Math.sin(aZV);
    const cWV = Math.cos(aWV);
    const sWV = Math.sin(aWV);

    for (let i = 0; i < 32; i += 1) {
      const [vx, vy, vz, vw, vv] = PENTERACT_VERTS[i];
      let x = vx;
      let y = vy;
      let z = vz;
      let w = vw;
      let v = vv;

      [x, w] = [x * cXW - w * sXW, x * sXW + w * cXW];
      [y, v] = [y * cYV - v * sYV, y * sYV + v * cYV];
      [z, v] = [z * cZV - v * sZV, z * sZV + v * cZV];
      [w, v] = [w * cWV - v * sWV, w * sWV + v * cWV];

      const p5 = 2.65 / (3.85 - v * 0.62);
      const p4 = (1.58 * scale) / (3.15 - w * 0.56);
      const factor = p5 * p4 * cfg.scale;

      scratch.pts[i].set(x * factor, y * factor, z * factor);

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
  const petalRefs = useRef<(THREE.Mesh | null)[]>([]);

  const petalCount = Math.max(0, Math.min(12, Math.round(cfg.petalCount)));
  const petals = useMemo(() => {
    return Array.from({ length: petalCount }, (_, i): [number, number, number] => {
      const a = (i * Math.PI * 2) / Math.max(1, petalCount);
      return [Math.cos(a), 0, Math.sin(a)];
    });
  }, [petalCount]);

  const outerDomeMat = useMemo(
    () => createFresnelDomeMaterial(palette.dome, palette.primary, cfg.domeOpacity),
    [palette.dome, palette.primary, cfg.domeOpacity],
  );
  const petalGlassMat = useMemo(
    () => createFresnelDomeMaterial(palette.secondary, palette.dome, cfg.petalOpacity),
    [palette.secondary, palette.dome, cfg.petalOpacity],
  );

  useFrame((clockState) => {
    if (!cfg.enabled) return;
    const t = clockState.clock.getElapsedTime();
    const ex = explodeRef.current * explodeSpread;

    if (domeGroupRef.current) {
      domeGroupRef.current.rotation.y = t * cfg.rotationSpeed;
      domeGroupRef.current.scale.setScalar(1 + ex * 0.24);
    }

    const offset = cfg.petalOffset + ex * 0.34;
    for (let i = 0; i < petals.length; i += 1) {
      const m = petalRefs.current[i];
      if (!m) continue;
      const [px, py, pz] = petals[i];
      m.position.set(px * offset, py, pz * offset);
    }
  });

  if (!cfg.enabled) return null;

  return (
    <group ref={domeGroupRef}>
      <mesh material={outerDomeMat}>
        <sphereGeometry args={[cfg.radius, 48, 48]} />
      </mesh>

      {petals.map(([px, py, pz], idx) => (
        <mesh
          key={idx}
          ref={(el) => {
            petalRefs.current[idx] = el;
          }}
          position={[px * cfg.petalOffset, py, pz * cfg.petalOffset]}
          material={petalGlassMat}
        >
          <sphereGeometry args={[cfg.petalRadius, 32, 32]} />
        </mesh>
      ))}

      {SEED_DOME_MERIDIANS.map(([rx, ry, rz], idx) => (
        <mesh key={idx} rotation={[rx, ry, rz]}>
          <torusGeometry args={[cfg.radius, idx === 3 ? 0.015 : 0.008, 16, 128]} />
          <meshStandardMaterial
            color={idx === 3 ? palette.primary : palette.dome}
            emissive={idx === 3 ? palette.primary : palette.secondary}
            emissiveIntensity={idx === 3 ? 1.8 : 0.95}
            transparent
            opacity={idx === 3 ? Math.min(1, cfg.meridianOpacity * 2.5) : cfg.meridianOpacity}
            toneMapped={false}
          />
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

function KeySpiritScene({
  state,
  mood,
  voiceLevel,
  outputLevel,
  exploded,
  config,
  onSelectOrgan,
}: {
  state: KeyNpcState;
  mood: LatticeMood;
  voiceLevel: number;
  outputLevel: number;
  exploded: boolean;
  config: KeyAvatarConfig;
  onSelectOrgan?: (organ: KeyOrganId) => void;
}) {
  const palette: KeyAvatarPaletteConfig = config.useCustomPalette
    ? config.palette
    : (MOOD_PALETTES[mood] ?? MOOD_PALETTES.amber);

  const hoverRootRef = useRef<THREE.Group | null>(null);
  const orbitalGroupRefs = useRef<(THREE.Group | null)[]>([]);
  const [hovered, setHovered] = useState<KeyOrganId | null>(null);
  const explodeRef = useRef(0);
  const pulseRef = useRef(0);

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
    const t = clockState.clock.getElapsedTime() * speedMult;
    const dt = Math.min(delta, 0.05);

    const targetExplode = exploded ? 1 : 0;
    explodeRef.current += (targetExplode - explodeRef.current) * Math.min(1, dt * 6.5);
    const ex = explodeRef.current * config.stage.explodeSpread;

    if (pulseRef.current > 0.001) {
      pulseRef.current *= Math.pow(0.08, dt);
    }

    const audioEnergy = Math.max(voiceLevel, outputLevel);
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
      pulseRef.current = 1;
      fireSensory(organ === "nucleus" ? "confirm" : "rune");
      onSelectOrgan?.(organ);
    },
    [onSelectOrgan],
  );

  const orbCfg: KeyAvatarOrbitalsConfig = config.orbitals;

  return (
    <group>
      <CameraRigSync distance={config.stage.cameraDistance} fov={config.stage.fov} />
      <ambientLight intensity={0.4} />
      <pointLight position={[0, 0, 0]} intensity={3.0} color={palette.core} distance={7} />
      <pointLight position={[3.6, 3.2, 4.2]} intensity={1.15} color={palette.primary} />
      <pointLight position={[-3.6, -2.2, -3.2]} intensity={0.9} color={palette.secondary} />

      {config.stage.pedestalEnabled && <SacredPedestal palette={palette} y={config.stage.pedestalY} />}

      <group ref={hoverRootRef}>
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
        dpr={[1, 2]}
        camera={{ position: [0, 0.35, activeConfig.stage.cameraDistance], fov: activeConfig.stage.fov }}
        gl={{ alpha: true, antialias: true, powerPreference: "high-performance" }}
      >
        <KeySpiritScene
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
        <EffectComposer>
          <Bloom
            mipmapBlur
            intensity={activeConfig.stage.bloomIntensity}
            luminanceThreshold={activeConfig.stage.bloomThreshold}
            luminanceSmoothing={0.25}
          />
        </EffectComposer>
      </Canvas>
    </div>
  );
}
