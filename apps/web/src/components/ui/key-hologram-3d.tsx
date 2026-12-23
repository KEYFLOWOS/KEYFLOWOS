"use client";

import { useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { Canvas, useFrame } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { EffectComposer, Bloom } from "@react-three/postprocessing";
import type { LatticeMood } from "@/components/ui/key-lattice-field";
import type { KeyNpcState } from "@/components/ui/key-hologram-entity";
import { fireSensory } from "@/lib/sensory/sensory-engine";

export type KeyOrganId = "nucleus" | "finance" | "crm" | "operations" | "autonomy";

export interface KeyHologram3DProps {
  /** Pixel size of the square 3D holographic viewport. */
  size?: number;
  /** Living AI-NPC state (modulates 5D penteract fold speed, orbital velocity & portal pulse). */
  state?: KeyNpcState;
  /** Harmonic palette mood. */
  mood?: LatticeMood;
  /** Allow pinch/scroll zoom in addition to full 360° 3D orbit rotation. */
  enableZoom?: boolean;
  /** Live user voice / microphone input amplitude (0..1) for biophysical reactivity. */
  voiceLevel?: number;
  /** Live KEY TTS / audio output amplitude (0..1) for speaking resonance. */
  outputLevel?: number;
  /** Smoothly expands the Seed of Life dome, 3 orbitals, sentinels & 5D penteract into Exploded View. */
  exploded?: boolean;
  /** Callback when a user clicks the Keyhole Portal epicenter or an orbital sentinel node. */
  onSelectOrgan?: (organ: KeyOrganId) => void;
  /** Additional container classes. */
  className?: string;
}

const PHI = 1.61803398875;
const UP_AXIS = new THREE.Vector3(0, 1, 0);

const PALETTES: Record<
  LatticeMood,
  { primary: string; secondary: string; core: string; ivory: string; dome: string }
> = {
  amber: {
    primary: "#ff8c24",
    secondary: "#14e6cc",
    core: "#ffe27a",
    ivory: "#fff9e6",
    dome: "#ffd899",
  },
  teal: {
    primary: "#14e6cc",
    secondary: "#38bdf8",
    core: "#a5f3fc",
    ivory: "#ecfeff",
    dome: "#99f6e4",
  },
  violet: {
    primary: "#a78bfa",
    secondary: "#ff8c24",
    core: "#e9d5ff",
    ivory: "#faf5ff",
    dome: "#ddd6fe",
  },
  emerald: {
    primary: "#34d399",
    secondary: "#14e6cc",
    core: "#a7f3d0",
    ivory: "#ecfdf5",
    dome: "#bbf7d0",
  },
  rose: {
    primary: "#fb7185",
    secondary: "#ff8c24",
    core: "#fecdd3",
    ivory: "#fff1f2",
    dome: "#ffe4e6",
  },
};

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

/**
 * 3 Equidistant Symmetrical 3D Orbital Planes (mutually inclined at exact 60° / 120° azimuths).
 * Each orbital carries 2 antipodal Sentinel Nodes (6 equidistant sentinels in 3D space).
 */
interface OrbitalConfig {
  id: string;
  euler: [number, number, number];
  speed: number;
  sentinels: readonly [
    { id: KeyOrganId; angle: number; isPrimary: boolean },
    { id: KeyOrganId; angle: number; isPrimary: boolean },
  ];
}

const THREE_ORBITALS: readonly OrbitalConfig[] = [
  {
    id: "orbital-1",
    euler: [Math.PI / 3, 0, 0],
    speed: 0.34,
    sentinels: [
      { id: "finance", angle: 0, isPrimary: true },
      { id: "crm", angle: Math.PI, isPrimary: true },
    ],
  },
  {
    id: "orbital-2",
    euler: [Math.PI / 3, (2 * Math.PI) / 3, 0],
    speed: -0.29,
    sentinels: [
      { id: "operations", angle: Math.PI / 3, isPrimary: true },
      { id: "autonomy", angle: (4 * Math.PI) / 3, isPrimary: true },
    ],
  },
  {
    id: "orbital-3",
    euler: [Math.PI / 3, (4 * Math.PI) / 3, 0],
    speed: 0.24,
    sentinels: [
      { id: "finance", angle: (2 * Math.PI) / 3, isPrimary: false },
      { id: "autonomy", angle: (5 * Math.PI) / 3, isPrimary: false },
    ],
  },
];

/**
 * Volumetric Seed of Life Outer Dome — 6 equidistant petal centers around the sphere
 * (hexagonal equatorial ring + polar dome rings) so the overlapping spherical petals
 * form a translucent sacred-geometry crystal dome around KEY.
 */
const SEED_DOME_PETALS: readonly [number, number, number][] = Array.from({ length: 6 }, (_, i) => {
  const a = (i * Math.PI) / 3;
  return [Math.cos(a), 0, Math.sin(a)];
});

const SEED_DOME_MERIDIANS: readonly [number, number, number][] = [
  [0, 0, 0],
  [0, Math.PI / 3, 0],
  [0, (2 * Math.PI) / 3, 0],
  [Math.PI / 2, 0, 0],
  [Math.PI / 3, Math.PI / 6, Math.PI / 4],
  [-Math.PI / 3, Math.PI / 6, -Math.PI / 4],
];

/** Writes a cylinder strut transform connecting 3D points a and b with radius r. */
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

/** Custom Fresnel crystal-glass dome shader — razor-clear center, luminous sacred rim. */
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
        float alpha = clamp(fresnel * uOpacity + 0.015, 0.0, 0.72);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

/**
 * Epicenter Keyhole Portal — glowing dimensional aperture at exact (0,0,0).
 */
function KeyholePortalEpicenter({
  primary,
  core,
  ivory,
  hot,
  onClick,
  onHoverChange,
}: {
  primary: string;
  core: string;
  ivory: string;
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

  return (
    <group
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
      {/* Radiant portal aura halo */}
      <mesh ref={portalRingRef}>
        <torusGeometry args={[0.36, 0.012, 16, 72]} />
        <meshStandardMaterial
          color={ivory}
          emissive={core}
          emissiveIntensity={hot ? 2.1 : 1.45}
          toneMapped={false}
        />
      </mesh>

      {/* Luminous golden-ivory sculpted keyhole rim */}
      <mesh geometry={outerGeo} position={[0, 0.03, -0.03]}>
        <meshStandardMaterial
          color={ivory}
          emissive={primary}
          emissiveIntensity={hot ? 2.2 : 1.5}
          metalness={0.35}
          roughness={0.18}
          toneMapped={false}
        />
      </mesh>

      {/* Deep obsidian dimensional portal aperture inside the keyhole */}
      <mesh geometry={innerGeo} position={[0, 0.03, -0.045]}>
        <meshBasicMaterial color="#050302" />
      </mesh>
    </group>
  );
}

/**
 * True 5D Tesseract (Penteract / 5-Cube) Nucleus:
 * 32 vertices, 80 volumetric cylinder struts, double-perspective projected 5D -> 4D -> 3D
 * around the Keyhole Portal epicenter.
 */
function VolumetricPenteract5D({
  primary,
  secondary,
  core,
  speedMult,
  explodeRef,
}: {
  primary: string;
  secondary: string;
  core: string;
  speedMult: number;
  explodeRef: React.MutableRefObject<number>;
}) {
  const innerStrutsRef = useRef<THREE.InstancedMesh | null>(null);
  const outerStrutsRef = useRef<THREE.InstancedMesh | null>(null);
  const nodesRef = useRef<THREE.InstancedMesh | null>(null);

  const cylGeo = useMemo(() => new THREE.CylinderGeometry(1, 1, 1, 6, 1), []);
  const nodeGeo = useMemo(() => new THREE.SphereGeometry(0.022, 10, 10), []);

  // Split 80 edges into 40 inner-4D (v-coord same) and 40 5th-dimension bridges for luminous 2-tone depth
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
    const t = clockState.clock.getElapsedTime() * speedMult;
    const ex = explodeRef.current;
    const scale = 1 + ex * 0.42;

    // Coupled golden-ratio 5D rotations across XW, YV, ZV, and WV hyperplanes
    const aXW = t * 0.34;
    const aYV = t * (0.34 / PHI);
    const aZV = Math.sin(t * 0.42) * 0.55;
    const aWV = t * (0.34 / (PHI * PHI));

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

      // 5D rotations
      [x, w] = [x * cXW - w * sXW, x * sXW + w * cXW];
      [y, v] = [y * cYV - v * sYV, y * sYV + v * cYV];
      [z, v] = [z * cZV - v * sZV, z * sZV + v * cZV];
      [w, v] = [w * cWV - v * sWV, w * sWV + v * cWV];

      // Double stereographic/perspective projection: 5D -> 4D -> 3D (expanded cleanly around the Keyhole Portal)
      const p5 = 2.65 / (3.85 - v * 0.62);
      const p4 = (1.58 * scale) / (3.15 - w * 0.56);
      const factor = p5 * p4 * 0.72;

      scratch.pts[i].set(x * factor, y * factor, z * factor);

      if (nodesRef.current) {
        scratch.dummy.position.copy(scratch.pts[i]);
        scratch.dummy.quaternion.identity();
        scratch.dummy.scale.setScalar(0.85 + 0.3 * ((v + 1) * 0.5));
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
          0.01,
          scratch.mid,
          scratch.dir,
          scratch.quat,
        );
        innerStrutsRef.current.setMatrixAt(e, scratch.dummy.matrix);
      }
      innerStrutsRef.current.instanceMatrix.needsUpdate = true;
    }

    if (outerStrutsRef.current) {
      for (let e = 0; e < bridgeEdges.length; e += 1) {
        const [i, j] = bridgeEdges[e];
        writeStrutMatrix(
          scratch.dummy,
          scratch.pts[i],
          scratch.pts[j],
          0.0075,
          scratch.mid,
          scratch.dir,
          scratch.quat,
        );
        outerStrutsRef.current.setMatrixAt(e, scratch.dummy.matrix);
      }
      outerStrutsRef.current.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <group>
      {/* Primary 4D/5D structural crystal struts (molten gold-amber) */}
      <instancedMesh ref={innerStrutsRef} args={[cylGeo, undefined, innerEdges.length]}>
        <meshStandardMaterial
          color={core}
          emissive={primary}
          emissiveIntensity={1.35}
          toneMapped={false}
        />
      </instancedMesh>
      {/* 5th-dimension hyper-bridges (bioluminescent teal) */}
      <instancedMesh ref={outerStrutsRef} args={[cylGeo, undefined, bridgeEdges.length]}>
        <meshStandardMaterial
          color={secondary}
          emissive={secondary}
          emissiveIntensity={1.15}
          transparent
          opacity={0.72}
          toneMapped={false}
        />
      </instancedMesh>
      {/* 32 equidistant 5D vertex star-nodes */}
      <instancedMesh ref={nodesRef} args={[nodeGeo, undefined, 32]}>
        <meshStandardMaterial
          color="#fffbeb"
          emissive={core}
          emissiveIntensity={1.65}
          toneMapped={false}
        />
      </instancedMesh>
    </group>
  );
}

/**
 * Volumetric Seed of Life Outer Dome:
 * Encapsulates the 5D Penteract & 3 Orbitals inside a translucent Fresnel sacred-geometry dome
 * with 6 equidistant volumetric Seed-of-Life petal spheres + interlocking sacred dome rings.
 */
function VolumetricSeedOfLifeOuterDome({
  domeColor,
  primary,
  secondary,
  explodeRef,
}: {
  domeColor: string;
  primary: string;
  secondary: string;
  explodeRef: React.MutableRefObject<number>;
}) {
  const domeGroupRef = useRef<THREE.Group | null>(null);
  const petalRefs = useRef<(THREE.Mesh | null)[]>([]);

  const outerDomeMat = useMemo(
    () => createFresnelDomeMaterial(domeColor, primary, 0.56),
    [domeColor, primary],
  );
  const petalGlassMat = useMemo(
    () => createFresnelDomeMaterial(secondary, domeColor, 0.34),
    [secondary, domeColor],
  );

  useFrame((clockState) => {
    const t = clockState.clock.getElapsedTime();
    const ex = explodeRef.current;

    if (domeGroupRef.current) {
      domeGroupRef.current.rotation.y = t * 0.08;
      domeGroupRef.current.scale.setScalar(1 + ex * 0.24);
    }

    // In Exploded View, the 6 Seed of Life dome petals blossom gently outward along their exact 60° axes
    const petalRadiusOffset = 0.96 + ex * 0.34;
    for (let i = 0; i < SEED_DOME_PETALS.length; i += 1) {
      const m = petalRefs.current[i];
      if (!m) continue;
      const [px, py, pz] = SEED_DOME_PETALS[i];
      m.position.set(px * petalRadiusOffset, py, pz * petalRadiusOffset);
    }
  });

  return (
    <group ref={domeGroupRef}>
      {/* Main translucent Fresnel Outer Containment Dome */}
      <mesh material={outerDomeMat}>
        <sphereGeometry args={[1.96, 48, 48]} />
      </mesh>

      {/* 6 Equidistant Volumetric Seed-of-Life Petal Spheres forming the outer sacred dome lattice */}
      {SEED_DOME_PETALS.map(([px, py, pz], idx) => (
        <mesh
          key={idx}
          ref={(el) => {
            petalRefs.current[idx] = el;
          }}
          position={[px * 0.96, py, pz * 0.96]}
          material={petalGlassMat}
        >
          <sphereGeometry args={[1.0, 32, 32]} />
        </mesh>
      ))}

      {/* Precision Sacred Dome Meridian & Vesica Piscis Framing Rings */}
      {SEED_DOME_MERIDIANS.map(([rx, ry, rz], idx) => (
        <mesh key={idx} rotation={[rx, ry, rz]}>
          <torusGeometry args={[1.96, idx === 3 ? 0.015 : 0.008, 16, 128]} />
          <meshStandardMaterial
            color={idx === 3 ? primary : domeColor}
            emissive={idx === 3 ? primary : secondary}
            emissiveIntensity={idx === 3 ? 1.85 : 0.95}
            transparent
            opacity={idx === 3 ? 0.92 : 0.34}
            toneMapped={false}
          />
        </mesh>
      ))}
    </group>
  );
}

/**
 * Sacred Projection Pedestal underneath the hovering KEY orb.
 */
function SacredPedestal({ primary, secondary }: { primary: string; secondary: string }) {
  const ringRef = useRef<THREE.Group | null>(null);
  useFrame((clockState) => {
    if (ringRef.current) {
      ringRef.current.rotation.z = clockState.clock.getElapsedTime() * 0.16;
    }
  });

  return (
    <group position={[0, -2.18, 0]} rotation={[-Math.PI / 2, 0, 0]}>
      <group ref={ringRef}>
        <mesh>
          <ringGeometry args={[1.28, 1.33, 72]} />
          <meshBasicMaterial color={primary} transparent opacity={0.3} side={THREE.DoubleSide} />
        </mesh>
        <mesh>
          <ringGeometry args={[0.8, 0.84, 6]} />
          <meshBasicMaterial color={secondary} transparent opacity={0.36} side={THREE.DoubleSide} />
        </mesh>
        <mesh>
          <ringGeometry args={[0.38, 0.42, 36]} />
          <meshBasicMaterial color={primary} transparent opacity={0.25} side={THREE.DoubleSide} />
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
  onSelectOrgan,
}: {
  state: KeyNpcState;
  mood: LatticeMood;
  voiceLevel: number;
  outputLevel: number;
  exploded: boolean;
  onSelectOrgan?: (organ: KeyOrganId) => void;
}) {
  const palette = PALETTES[mood] ?? PALETTES.amber;
  const hoverRootRef = useRef<THREE.Group | null>(null);
  const orbitalGroupRefs = useRef<(THREE.Group | null)[]>([]);
  const [hovered, setHovered] = useState<KeyOrganId | null>(null);
  const explodeRef = useRef(0);
  const pulseRef = useRef(0);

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

    // Smooth 60fps Exploded <-> Compact interpolation
    const targetExplode = exploded ? 1 : 0;
    explodeRef.current += (targetExplode - explodeRef.current) * Math.min(1, dt * 6.5);
    const ex = explodeRef.current;

    if (pulseRef.current > 0.001) {
      pulseRef.current *= Math.pow(0.08, dt);
    }

    const audioEnergy = Math.max(voiceLevel, outputLevel);
    const dynamicScale = 1 + audioEnergy * 0.08 + pulseRef.current * 0.07;

    // Bounded golden-ratio Lissajous hover above the sacred pedestal
    if (hoverRootRef.current) {
      hoverRootRef.current.position.x = Math.sin(t * 0.48) * 0.07;
      hoverRootRef.current.position.y = Math.sin(t * 0.48 * PHI) * 0.09 + 0.08;
      hoverRootRef.current.position.z = Math.cos(t * 0.31) * 0.05;
      hoverRootRef.current.scale.setScalar(dynamicScale);
    }

    // Rotate the 3 Orbitals smoothly around their own tilted planes + expand in Exploded View
    const orbitalScale = 1 + ex * 0.28;
    for (let i = 0; i < THREE_ORBITALS.length; i += 1) {
      const grp = orbitalGroupRefs.current[i];
      if (!grp) continue;
      grp.scale.setScalar(orbitalScale);
      grp.rotation.z = t * THREE_ORBITALS[i].speed * (1 + audioEnergy * 0.9);
    }
  });

  const handleOrganClick = (organ: KeyOrganId) => {
    pulseRef.current = 1;
    fireSensory(organ === "nucleus" ? "confirm" : "rune");
    onSelectOrgan?.(organ);
  };

  const ORBITAL_RADIUS = 1.46;

  return (
    <group>
      <ambientLight intensity={0.4} />
      <pointLight position={[0, 0, 0]} intensity={3.2} color={palette.core} distance={7} />
      <pointLight position={[3.6, 3.2, 4.2]} intensity={1.15} color={palette.primary} />
      <pointLight position={[-3.6, -2.2, -3.2]} intensity={0.9} color={palette.secondary} />

      {/* Predetermined Sacred Projection Pedestal */}
      <SacredPedestal primary={palette.primary} secondary={palette.secondary} />

      {/* Living Hovering KEY Entity */}
      <group ref={hoverRootRef}>
        {/* 1. EPICENTER: Sculpted 3D Keyhole Portal */}
        <KeyholePortalEpicenter
          primary={palette.primary}
          core={palette.core}
          ivory={palette.ivory}
          hot={hovered === "nucleus"}
          onClick={() => handleOrganClick("nucleus")}
          onHoverChange={(h) => setHovered(h ? "nucleus" : null)}
        />

        {/* 2. NUCLEUS: True 5D Tesseract (Penteract — 32 vertices, 80 volumetric struts) */}
        <VolumetricPenteract5D
          primary={palette.primary}
          secondary={palette.secondary}
          core={palette.core}
          speedMult={speedMult}
          explodeRef={explodeRef}
        />

        {/* 3. THREE SYMMETRICAL 3D ORBITALS + 6 EQUIDISTANT SENTINEL NODES */}
        {THREE_ORBITALS.map((orb, orbIdx) => (
          <group key={orb.id} rotation={orb.euler}>
            <group
              ref={(el) => {
                orbitalGroupRefs.current[orbIdx] = el;
              }}
            >
              {/* Luminous orbital ring */}
              <mesh>
                <torusGeometry args={[ORBITAL_RADIUS, 0.016, 20, 144]} />
                <meshStandardMaterial
                  color={orbIdx === 0 ? palette.primary : palette.secondary}
                  emissive={orbIdx === 0 ? palette.primary : palette.secondary}
                  emissiveIntensity={1.95}
                  toneMapped={false}
                />
              </mesh>

              {/* Two antipodal Sentinel Nodes riding this orbital */}
              {orb.sentinels.map((sentinel, sIdx) => {
                const sx = Math.cos(sentinel.angle) * ORBITAL_RADIUS;
                const sy = Math.sin(sentinel.angle) * ORBITAL_RADIUS;
                const isHot = hovered === sentinel.id && sentinel.isPrimary;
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
                    {/* Glowing Sentinel Core Orb */}
                    <mesh>
                      <sphereGeometry args={[sentinel.isPrimary ? 0.095 : 0.075, 20, 20]} />
                      <meshStandardMaterial
                        color={palette.ivory}
                        emissive={sentinel.isPrimary ? palette.primary : palette.secondary}
                        emissiveIntensity={isHot ? 3.4 : 2.25}
                        toneMapped={false}
                      />
                    </mesh>
                    {/* Miniature Gyroscopic Sentinel Halo */}
                    <mesh rotation={[Math.PI / 3, sIdx === 0 ? 0.5 : -0.5, 0]}>
                      <torusGeometry args={[sentinel.isPrimary ? 0.165 : 0.135, 0.011, 12, 36]} />
                      <meshStandardMaterial
                        color={sentinel.isPrimary ? palette.secondary : palette.primary}
                        emissive={sentinel.isPrimary ? palette.secondary : palette.primary}
                        emissiveIntensity={1.55}
                        toneMapped={false}
                      />
                    </mesh>
                  </group>
                );
              })}
            </group>
          </group>
        ))}

        {/* 4. OUTER DOME: Volumetric Seed of Life Sacred Geometry Crystal Dome */}
        <VolumetricSeedOfLifeOuterDome
          domeColor={palette.dome}
          primary={palette.primary}
          secondary={palette.secondary}
          explodeRef={explodeRef}
        />
      </group>
    </group>
  );
}

/**
 * Canonical 3D/5D Holographic KEY Spirit Orb (Three.js + R3F + Drei + HDR Bloom):
 *  1. Outer Dome: Volumetric Seed of Life translucent Fresnel crystal dome.
 *  2. Nucleus: True 5D Tesseract (Penteract — 32 vertices, 80 volumetric struts).
 *  3. Epicenter: Sculpted glowing 3D Keyhole Portal at exact (0,0,0).
 *  4. 3 Symmetrical 3D Orbitals carrying 6 equidistant interactive Sentinel Nodes.
 */
export function KeyHologram3D({
  size = 240,
  state = "idle",
  mood = "amber",
  enableZoom = true,
  voiceLevel = 0,
  outputLevel = 0,
  exploded = false,
  onSelectOrgan,
  className = "",
}: KeyHologram3DProps) {
  return (
    <div
      aria-hidden="true"
      style={{
        width: `${size}px`,
        height: `${size}px`,
        touchAction: "none",
        WebkitMaskImage: "radial-gradient(circle, black 64%, transparent 98%)",
        maskImage: "radial-gradient(circle, black 64%, transparent 98%)",
      }}
      className={`relative shrink-0 select-none overflow-hidden cursor-grab active:cursor-grabbing ${className}`}
    >
      <Canvas
        dpr={[1, 2]}
        camera={{ position: [0, 0.35, 6.2], fov: 44 }}
        gl={{ alpha: true, antialias: true, powerPreference: "high-performance" }}
      >
        <KeySpiritScene
          state={state}
          mood={mood}
          voiceLevel={voiceLevel}
          outputLevel={outputLevel}
          exploded={exploded}
          onSelectOrgan={onSelectOrgan}
        />
        <OrbitControls
          enablePan={false}
          enableZoom={enableZoom}
          enableRotate
          enableDamping
          dampingFactor={0.06}
          minDistance={2.2}
          maxDistance={8.0}
          rotateSpeed={0.85}
          zoomSpeed={0.75}
        />
        <EffectComposer>
          <Bloom
            mipmapBlur
            intensity={0.46}
            luminanceThreshold={1.12}
            luminanceSmoothing={0.25}
          />
        </EffectComposer>
      </Canvas>
    </div>
  );
}
