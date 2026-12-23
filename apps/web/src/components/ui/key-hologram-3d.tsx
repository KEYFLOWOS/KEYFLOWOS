"use client";

import { useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { Canvas, useFrame } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { EffectComposer, Bloom } from "@react-three/postprocessing";
import type { LatticeMood } from "@/components/ui/key-lattice-field";
import type { KeyNpcState } from "@/components/ui/key-hologram-entity";
import { armSensoryOnFirstGesture, fireSensory } from "@/lib/sensory/sensory-engine";

export type KeyOrganId = "nucleus" | "commerce" | "genome" | "bookings" | "reports";

export interface KeyHologram3DProps {
  /** Pixel size of the square 3D WebGL viewport. */
  size?: number;
  /** Living AI-NPC behavioral state. */
  state?: KeyNpcState;
  /** Harmonic palette mood. */
  mood?: LatticeMood;
  /** Enable pinch-to-zoom and scroll zoom (dive into the nucleus). */
  enableZoom?: boolean;
  /** Live user voice / mic input amplitude [0, 1] driving listening orbital expansion. */
  voiceLevel?: number;
  /** Live KEY TTS / audio output amplitude [0, 1] driving nucleus bloom & 4D fold resonance. */
  outputLevel?: number;
  /** Exploded architectural inspection view (separates all concentric organs smoothly). */
  exploded?: boolean;
  /** Called when the user clicks the Keyhole Bindu or one of the 4 cardinal sentinel orbs. */
  onSelectOrgan?: (organ: KeyOrganId) => void;
  /** Additional classes. */
  className?: string;
}

type Vec4 = [number, number, number, number];

const PHI = 1.61803398875;

const MOOD_HEX: Record<LatticeMood, { primary: string; secondary: string; core: string }> = {
  amber: { primary: "#f97316", secondary: "#14b8a6", core: "#fde047" },
  teal: { primary: "#14b8a6", secondary: "#38bdf8", core: "#99f6e4" },
  violet: { primary: "#a78bfa", secondary: "#f97316", core: "#e9d5ff" },
  emerald: { primary: "#34d399", secondary: "#14b8a6", core: "#a7f3d0" },
  rose: { primary: "#fb7185", secondary: "#f97316", core: "#fecdd3" },
};

// True 4D Tesseract (8-cell): 16 vertices, 32 edges
const TESSERACT_VERTS: readonly Vec4[] = Array.from({ length: 16 }, (_, i): Vec4 => [
  i & 1 ? 1 : -1,
  i & 2 ? 1 : -1,
  i & 4 ? 1 : -1,
  i & 8 ? 1 : -1,
]);

const TESSERACT_EDGES: readonly [number, number][] = (() => {
  const edges: [number, number][] = [];
  for (let i = 0; i < 16; i += 1) {
    for (let bit = 0; bit < 4; bit += 1) {
      const j = i ^ (1 << bit);
      if (j > i) edges.push([i, j]);
    }
  }
  return edges;
})();

const CARDINAL_SENTINELS: readonly { id: KeyOrganId; pos: [number, number, number]; dir: number }[] = [
  { id: "commerce", pos: [0, 1.88, 0], dir: 1 },
  { id: "genome", pos: [1.88, 0, 0], dir: -1 },
  { id: "bookings", pos: [0, -1.88, 0], dir: 1 },
  { id: "reports", pos: [-1.88, 0, 0], dir: -1 },
];

const SEED_ANGLES = [0, 1, 2, 3, 4, 5] as const;

/** Extruded 3D Keyhole Bindu Nucleus geometry centered at (0, 0, 0). */
function buildKeyholeGeometry(): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  const r = 0.19;
  const headY = 0.11;
  const stemTop = headY - r * 0.65;
  const stemBot = -0.32;
  const wTop = 0.085;
  const wBot = 0.145;

  shape.absarc(0, headY, r, -Math.PI * 0.28, Math.PI * 1.28, false);
  shape.lineTo(-wTop, stemTop);
  shape.lineTo(-wBot, stemBot);
  shape.lineTo(wBot, stemBot);
  shape.lineTo(wTop, stemTop);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.09,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.02,
    bevelSegments: 3,
    curveSegments: 24,
  });
  geo.center();
  return geo;
}

/** Real-time folding 4D Tesseract (8-cell) rendered as HDR-emissive 3D line segments. */
function Tesseract4D({ color, speedMult }: { color: string; speedMult: number }) {
  const lineRef = useRef<THREE.LineSegments | null>(null);
  const geometry = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    const positions = new Float32Array(TESSERACT_EDGES.length * 2 * 3);
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    return geo;
  }, []);

  useFrame((clockState) => {
    const t = clockState.clock.getElapsedTime() * speedMult;
    const aXW = Math.sin(t * 0.55) * 0.9 + t * 0.28;
    const aYW = Math.cos((t * 0.55) / PHI) * 0.65;
    const cXW = Math.cos(aXW);
    const sXW = Math.sin(aXW);
    const cYW = Math.cos(aYW);
    const sYW = Math.sin(aYW);

    const projected: [number, number, number][] = TESSERACT_VERTS.map((v) => {
      const z = v[2];
      let x = v[0];
      let y = v[1];
      let w = v[3];
      [x, w] = [x * cXW - w * sXW, x * sXW + w * cXW];
      [y, w] = [y * cYW - w * sYW, y * sYW + w * cYW];
      const wFactor = 1.65 / (2.75 - w * 0.62);
      return [x * wFactor, y * wFactor, z * wFactor];
    });

    const attr = geometry.getAttribute("position") as THREE.BufferAttribute;
    let ptr = 0;
    for (let e = 0; e < TESSERACT_EDGES.length; e += 1) {
      const [i, j] = TESSERACT_EDGES[e];
      const a = projected[i];
      const b = projected[j];
      attr.setXYZ(ptr++, a[0], a[1], a[2]);
      attr.setXYZ(ptr++, b[0], b[1], b[2]);
    }
    attr.needsUpdate = true;
  });

  return (
    <lineSegments ref={lineRef} geometry={geometry}>
      <lineBasicMaterial color={color} transparent opacity={0.88} toneMapped={false} />
    </lineSegments>
  );
}

/** 3D Sri Yantra / Meru Chakra interlocking upward (Shiva) + downward (Shakti) tetrahedral pyramids. */
function MeruSriYantra({
  primary,
  core,
  speedMult,
  explodeRef,
}: {
  primary: string;
  core: string;
  speedMult: number;
  explodeRef: React.MutableRefObject<number>;
}) {
  const upRef = useRef<THREE.Group | null>(null);
  const downRef = useRef<THREE.Group | null>(null);

  const tetraEdges = useMemo(() => {
    const base = new THREE.TetrahedronGeometry(0.92, 0);
    return new THREE.EdgesGeometry(base);
  }, []);

  useFrame((clockState) => {
    const t = clockState.clock.getElapsedTime() * speedMult;
    const sway = Math.sin(t / PHI) * 0.24;
    const ex = explodeRef.current;
    if (upRef.current) {
      upRef.current.rotation.y = t * 0.22;
      upRef.current.rotation.x = sway * 0.5;
      upRef.current.position.y = ex * 0.42;
    }
    if (downRef.current) {
      downRef.current.rotation.y = -t * 0.22;
      downRef.current.rotation.x = Math.PI - sway * 0.5;
      downRef.current.position.y = -ex * 0.42;
    }
  });

  return (
    <group>
      <group ref={upRef}>
        <lineSegments geometry={tetraEdges}>
          <lineBasicMaterial color={core} transparent opacity={0.92} toneMapped={false} />
        </lineSegments>
      </group>
      <group ref={downRef}>
        <lineSegments geometry={tetraEdges}>
          <lineBasicMaterial color={primary} transparent opacity={0.85} toneMapped={false} />
        </lineSegments>
      </group>
    </group>
  );
}

/** Complete symmetrical biophysical 3D/4D KEY Spirit Orb scene. */
function KeySpiritScene({
  state,
  mood,
  voiceLevel = 0,
  outputLevel = 0,
  exploded = false,
  onSelectOrgan,
}: {
  state: KeyNpcState;
  mood: LatticeMood;
  voiceLevel?: number;
  outputLevel?: number;
  exploded?: boolean;
  onSelectOrgan?: (organ: KeyOrganId) => void;
}) {
  const palette = MOOD_HEX[mood] ?? MOOD_HEX.amber;
  const hoverGroupRef = useRef<THREE.Group | null>(null);
  const plinthRef = useRef<THREE.Group | null>(null);
  const nucleusRef = useRef<THREE.Group | null>(null);
  const nucleusMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const tesseractWrapRef = useRef<THREE.Group | null>(null);
  const seedRef = useRef<THREE.Group | null>(null);
  const seedSphereRefs = useRef<Array<THREE.Mesh | null>>([]);
  const atomicARef = useRef<THREE.Mesh | null>(null);
  const atomicBRef = useRef<THREE.Mesh | null>(null);
  const outerRingRef = useRef<THREE.Group | null>(null);
  const sentinelGroupRefs = useRef<Array<THREE.Group | null>>([]);
  const vocalRingRef = useRef<THREE.Mesh | null>(null);
  const explodeRef = useRef(0);
  const [hovered, setHovered] = useState<KeyOrganId | null>(null);

  const keyholeGeo = useMemo(() => buildKeyholeGeometry(), []);

  const clampedVoice = Math.max(0, Math.min(1, voiceLevel));
  const clampedOutput = Math.max(0, Math.min(1, outputLevel));
  const speedMult =
    (state === "thinking"
      ? 1.9
      : state === "speaking"
        ? 1.45
        : state === "listening"
          ? 1.2
          : 1.0) +
    clampedVoice * 0.55 +
    clampedOutput * 0.95;

  useFrame((clockState) => {
    const t = clockState.clock.getElapsedTime() * speedMult;
    explodeRef.current = THREE.MathUtils.lerp(explodeRef.current, exploded ? 1 : 0, 0.08);
    const ex = explodeRef.current;

    const cycle = (t * 0.42) % 1;
    const systole = Math.exp(-Math.pow((cycle - 0.18) / 0.08, 2));
    const diastole = 0.55 * Math.exp(-Math.pow((cycle - 0.35) / 0.09, 2));
    const heartbeat = (systole + diastole) * (state === "speaking" ? 1.5 : 1.0);
    const bioScale = 1 + Math.sin(t / PHI) * 0.025 + heartbeat * 0.045 + clampedOutput * 0.16;

    // Bounded Golden-Ratio Lissajous hover progression over the predetermined projection space
    if (hoverGroupRef.current) {
      hoverGroupRef.current.position.x = Math.sin(t / PHI) * 0.07;
      hoverGroupRef.current.position.y = 0.16 + Math.sin(t * 0.9) * 0.11 + Math.sin(t * PHI) * 0.035 + clampedOutput * 0.08;
      hoverGroupRef.current.position.z = Math.cos(t / PHI) * 0.05;
    }

    if (plinthRef.current) {
      plinthRef.current.rotation.z = -t * 0.12;
      const plinthPulse = 1 + heartbeat * 0.06 + (clampedVoice + clampedOutput) * 0.12 + ex * 0.22;
      plinthRef.current.scale.set(plinthPulse, plinthPulse, 1);
    }

    if (nucleusRef.current) {
      nucleusRef.current.scale.setScalar(bioScale);
      nucleusRef.current.rotation.y = Math.sin(t * 0.4) * 0.18;
    }
    if (nucleusMatRef.current) {
      nucleusMatRef.current.emissiveIntensity =
        (hovered === "nucleus" ? 3.0 : 2.1) + heartbeat * 0.65 + clampedOutput * 2.4;
    }
    if (tesseractWrapRef.current) {
      tesseractWrapRef.current.scale.setScalar(1 + ex * 0.34);
    }
    if (seedRef.current) {
      seedRef.current.rotation.z = Math.sin(t / (PHI * 2)) * 0.15;
      seedRef.current.scale.setScalar(1 + Math.sin(t / PHI) * 0.02 + clampedVoice * 0.12);
    }
    for (let k = 0; k < SEED_ANGLES.length; k += 1) {
      const m = seedSphereRefs.current[k];
      if (!m) continue;
      const ang = (k * Math.PI) / 3;
      const r = 0.58 + ex * 0.58;
      m.position.set(Math.cos(ang) * r, Math.sin(ang) * r, ex * (k % 2 === 0 ? 0.28 : -0.28));
    }
    if (atomicARef.current) {
      atomicARef.current.rotation.z = t * 0.36;
      atomicARef.current.scale.setScalar(1 + clampedVoice * 0.18 + clampedOutput * 0.08 + ex * 0.28);
    }
    if (atomicBRef.current) {
      atomicBRef.current.rotation.z = -t * 0.36;
      atomicBRef.current.scale.setScalar(1 + clampedVoice * 0.18 + clampedOutput * 0.08 + ex * 0.28);
    }
    if (outerRingRef.current) {
      outerRingRef.current.rotation.z = t * 0.09;
      outerRingRef.current.scale.setScalar(1 + ex * 0.28);
    }
    for (let k = 0; k < CARDINAL_SENTINELS.length; k += 1) {
      const sg = sentinelGroupRefs.current[k];
      if (!sg) continue;
      const base = CARDINAL_SENTINELS[k].pos;
      const mult = 1 + ex * 0.28;
      sg.position.set(base[0] * mult, base[1] * mult, base[2] * mult);
    }
    if (vocalRingRef.current) {
      const voiceEnergy = Math.max(clampedOutput, state === "speaking" ? 0.45 : clampedVoice * 0.6);
      const ringPhase = (t * 0.9) % 1;
      vocalRingRef.current.visible = voiceEnergy > 0.04;
      vocalRingRef.current.scale.setScalar(0.55 + ringPhase * (1.2 + voiceEnergy * 0.6));
      const mat = vocalRingRef.current.material as THREE.MeshBasicMaterial;
      mat.opacity = Math.max(0, (1 - ringPhase) * voiceEnergy * 0.72);
    }
  });

  const handleOrganClick = (id: KeyOrganId) => {
    armSensoryOnFirstGesture();
    fireSensory(id === "nucleus" ? "confirm" : "rune");
    onSelectOrgan?.(id);
  };

  return (
    <group>
      {/* Ambient + warm obsidian key/rim lighting */}
      <ambientLight intensity={0.45} />
      <pointLight position={[0, 0.2, 0]} color={palette.core} intensity={3.2} distance={6} />
      <pointLight position={[3, 3, 4]} color={palette.primary} intensity={1.8} />
      <pointLight position={[-3, -2, 3]} color={palette.secondary} intensity={1.5} />

      {/* Predetermined Sacred-Geometry Projection Pedestal (Golden-Ratio Rings under KEY) */}
      <group ref={plinthRef} position={[0, -2.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        {[0.58, 0.94, 1.52].map((rad, idx) => (
          <mesh key={rad}>
            <ringGeometry args={[rad - 0.016, rad, 64]} />
            <meshBasicMaterial
              color={idx === 1 ? palette.secondary : palette.primary}
              transparent
              opacity={idx === 0 ? 0.52 : idx === 1 ? 0.36 : 0.22}
              side={THREE.DoubleSide}
              toneMapped={false}
            />
          </mesh>
        ))}
      </group>

      {/* Levitating 3D/4D KEY Spirit Orb (Bounded Lissajous Mathematical Progression) */}
      <group ref={hoverGroupRef}>
      {/* 1. Sculpted 3D Keyhole Bindu Nucleus */}
      <group
        ref={nucleusRef}
        onPointerOver={() => setHovered("nucleus")}
        onPointerOut={() => setHovered(null)}
        onClick={(e) => {
          e.stopPropagation();
          handleOrganClick("nucleus");
        }}
      >
        <mesh geometry={keyholeGeo}>
          <meshStandardMaterial
            ref={nucleusMatRef}
            color={palette.core}
            emissive={palette.primary}
            emissiveIntensity={hovered === "nucleus" ? 3.0 : 2.1}
            roughness={0.18}
            metalness={0.5}
            toneMapped={false}
          />
        </mesh>
      </group>

      {/* Voice / Output Reactive Harmonic Wave Ring */}
      <mesh ref={vocalRingRef} visible={false}>
        <torusGeometry args={[0.9, 0.014, 12, 64]} />
        <meshBasicMaterial color={palette.core} transparent opacity={0} toneMapped={false} />
      </mesh>

      {/* 2. 3D Sri Yantra / Meru Chakra Interlocking Pyramids */}
      <MeruSriYantra primary={palette.primary} core={palette.core} speedMult={speedMult} explodeRef={explodeRef} />

      {/* 3. True 4D Tesseract (8-Cell) Wireframe */}
      <group ref={tesseractWrapRef}>
        <Tesseract4D color={palette.secondary} speedMult={speedMult} />
      </group>

      {/* 4. Volumetric 3D Seed of Life (6 exact 60deg translucent Fresnel glass spheres) */}
      <group ref={seedRef}>
        {SEED_ANGLES.map((k) => {
          const ang = (k * Math.PI) / 3;
          return (
            <mesh
              key={k}
              ref={(el) => {
                seedSphereRefs.current[k] = el;
              }}
              position={[Math.cos(ang) * 0.58, Math.sin(ang) * 0.58, 0]}
            >
              <sphereGeometry args={[0.58, 28, 28]} />
              <meshPhysicalMaterial
                color="#fff7ed"
                emissive={palette.primary}
                emissiveIntensity={0.08}
                transparent
                opacity={0.14}
                roughness={0.08}
                metalness={0.1}
                clearcoat={1}
                clearcoatRoughness={0.08}
                depthWrite={false}
              />
            </mesh>
          );
        })}
      </group>

      {/* 5. Mirrored Symmetrical Bioluminescent Teal Atomic / Ophanim Orbitals (+36deg / -36deg) */}
      <mesh ref={atomicARef} rotation={[0.64, 0.56, 0]}>
        <torusGeometry args={[1.58, 0.018, 14, 96]} />
        <meshStandardMaterial
          color={palette.secondary}
          emissive={palette.secondary}
          emissiveIntensity={1.9}
          toneMapped={false}
        />
      </mesh>
      <mesh ref={atomicBRef} rotation={[0.64, -0.56, 0]}>
        <torusGeometry args={[1.58, 0.018, 14, 96]} />
        <meshStandardMaterial
          color={palette.secondary}
          emissive={palette.secondary}
          emissiveIntensity={1.9}
          toneMapped={false}
        />
      </mesh>

      {/* 6. Outer Molten-Amber Astrolabe Containment Ring */}
      <group ref={outerRingRef}>
        <mesh>
          <torusGeometry args={[1.88, 0.022, 16, 112]} />
          <meshStandardMaterial
            color={palette.primary}
            emissive={palette.primary}
            emissiveIntensity={1.45}
            roughness={0.25}
            metalness={0.7}
            toneMapped={false}
          />
        </mesh>
      </group>

      {/* 7. Four Exact Cardinal Sentinel Orbs (N, E, S, W — Individually Clickable 3D Nodes) */}
      {CARDINAL_SENTINELS.map((s, idx) => {
        const isHot = hovered === s.id;
        return (
          <group
            key={s.id}
            ref={(el) => {
              sentinelGroupRefs.current[idx] = el;
            }}
            position={s.pos}
            scale={isHot ? 1.28 : 1}
            onPointerOver={(e) => {
              e.stopPropagation();
              setHovered(s.id);
              fireSensory("detent");
            }}
            onPointerOut={() => setHovered(null)}
            onClick={(e) => {
              e.stopPropagation();
              handleOrganClick(s.id);
            }}
          >
            <mesh>
              <sphereGeometry args={[0.1, 20, 20]} />
              <meshStandardMaterial
                color={palette.core}
                emissive={palette.primary}
                emissiveIntensity={isHot ? 3.2 : 2.1}
                toneMapped={false}
              />
            </mesh>
            <mesh rotation={[Math.PI / 3, s.dir * 0.4, 0]}>
              <torusGeometry args={[0.17, 0.011, 10, 36]} />
              <meshStandardMaterial
                color={palette.secondary}
                emissive={palette.secondary}
                emissiveIntensity={1.4}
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

/**
 * True Game-Engine 3D/4D Holographic KEY Spirit Orb (Three.js + R3F + Drei + HDR Bloom).
 *
 * - Hovering in a bounded golden-ratio Lissajous mathematical progression over its projection plinth
 * - Responsive to live voiceLevel (listening) & outputLevel (speaking/AI output)
 * - All-axis 3D rotation with smooth inertia (`OrbitControls`)
 * - Pinch-to-zoom & scroll-zoom (`minDistance=2.1` to dive inside the Seed of Life into the Keyhole Bindu)
 * - Individually raycasted Keyhole Nucleus + 4 Cardinal Sentinel Orbs
 * - Real HDR Bloom post-processing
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
      style={{ width: `${size}px`, height: `${size}px`, touchAction: "none" }}
      className={`relative shrink-0 select-none overflow-hidden rounded-full cursor-grab active:cursor-grabbing ${className}`}
    >
      <Canvas
        dpr={[1, 2]}
        camera={{ position: [0, 0.2, 5.4], fov: 44 }}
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
          minDistance={2.1}
          maxDistance={7.4}
          rotateSpeed={0.85}
          zoomSpeed={0.75}
        />
        <EffectComposer>
          <Bloom
            mipmapBlur
            intensity={0.78}
            luminanceThreshold={0.9}
            luminanceSmoothing={0.25}
          />
        </EffectComposer>
      </Canvas>
    </div>
  );
}
