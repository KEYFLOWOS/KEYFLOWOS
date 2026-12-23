"use client";

import { useEffect, useMemo, useRef, useState } from "react";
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
  /** Called when the user clicks the Keyhole Bindu or one of the cardinal sentinel orbs. */
  onSelectOrgan?: (organ: KeyOrganId) => void;
  /** Additional classes. */
  className?: string;
}

type Vec4 = [number, number, number, number];
type Vec3 = [number, number, number];

const PHI = 1.61803398875;
const UP_AXIS = new THREE.Vector3(0, 1, 0);

const MOOD_HEX: Record<LatticeMood, { primary: string; secondary: string; core: string; ivory: string }> = {
  amber: { primary: "#f97316", secondary: "#14b8a6", core: "#fbbf24", ivory: "#fff7dc" },
  teal: { primary: "#14b8a6", secondary: "#38bdf8", core: "#5eead4", ivory: "#ecfeff" },
  violet: { primary: "#a78bfa", secondary: "#f97316", core: "#ddd6fe", ivory: "#faf5ff" },
  emerald: { primary: "#34d399", secondary: "#14b8a6", core: "#a7f3d0", ivory: "#ecfdf5" },
  rose: { primary: "#fb7185", secondary: "#f97316", core: "#fecdd3", ivory: "#fff1f2" },
};

// 1. Exact 3D Equidistant Star Tetrahedron (Merkaba / 3D Meru Chakra):
//    Two dual regular tetrahedra whose 8 vertices lie equidistant on the unit sphere (r = 1).
const INV_SQRT3 = 1 / Math.sqrt(3);
const TETRA_UP_VERTS: readonly Vec3[] = [
  [INV_SQRT3, INV_SQRT3, INV_SQRT3],
  [INV_SQRT3, -INV_SQRT3, -INV_SQRT3],
  [-INV_SQRT3, INV_SQRT3, -INV_SQRT3],
  [-INV_SQRT3, -INV_SQRT3, INV_SQRT3],
];
const TETRA_DOWN_VERTS: readonly Vec3[] = TETRA_UP_VERTS.map(([x, y, z]) => [-x, -y, -z]);
const TETRA_EDGES: readonly [number, number][] = [
  [0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [2, 3],
];

// 2. Exact 4D Tesseract (8-cell): 16 equidistant vertices on the 4-sphere, 32 edges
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

// 3. Exact 3D Equidistant Octahedral Axes (±X, ±Y, ±Z) — 100% symmetrical from EVERY 3D angle
const EQUIDISTANT_6_AXES: readonly Vec3[] = [
  [0, 1, 0],
  [0, -1, 0],
  [1, 0, 0],
  [-1, 0, 0],
  [0, 0, 1],
  [0, 0, -1],
];

const CARDINAL_SENTINELS: readonly { id: KeyOrganId; axis: Vec3 }[] = [
  { id: "commerce", axis: [0, 1, 0] },
  { id: "genome", axis: [1, 0, 0] },
  { id: "bookings", axis: [0, -1, 0] },
  { id: "reports", axis: [-1, 0, 0] },
];

const POLAR_SENTINELS: readonly Vec3[] = [
  [0, 0, 1],
  [0, 0, -1],
];

/** Helper: orient an instanced cylinder strut between two 3D points. */
function writeStrutMatrix(
  dummyObj: THREE.Object3D,
  a: THREE.Vector3,
  b: THREE.Vector3,
  radius: number,
  tmpMid: THREE.Vector3,
  tmpDir: THREE.Vector3,
  tmpQuat: THREE.Quaternion,
) {
  tmpMid.addVectors(a, b).multiplyScalar(0.5);
  tmpDir.subVectors(b, a);
  const len = tmpDir.length();
  if (len < 0.0001) {
    dummyObj.scale.set(0, 0, 0);
  } else {
    tmpDir.divideScalar(len);
    tmpQuat.setFromUnitVectors(UP_AXIS, tmpDir);
    dummyObj.position.copy(tmpMid);
    dummyObj.quaternion.copy(tmpQuat);
    dummyObj.scale.set(radius, len, radius);
  }
  dummyObj.updateMatrix();
}

/** Sculpted 3D Keyhole Bindu Nucleus geometry centered at (0, 0, 0). */
function buildKeyholeGeometry(): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  const r = 0.18;
  const headY = 0.1;
  const stemTop = headY - r * 0.65;
  const stemBot = -0.3;
  const wTop = 0.08;
  const wBot = 0.14;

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
    bevelSize: 0.018,
    bevelSegments: 3,
    curveSegments: 28,
  });
  geo.center();
  return geo;
}

/** Volumetric 3D Dual Star Tetrahedron (Merkaba / 3D Meru Chakra) using real glowing crystal struts. */
function VolumetricMerkaba({
  primary,
  ivory,
  speedMult,
  explodeRef,
}: {
  primary: string;
  ivory: string;
  speedMult: number;
  explodeRef: React.MutableRefObject<number>;
}) {
  const upRef = useRef<THREE.InstancedMesh | null>(null);
  const downRef = useRef<THREE.InstancedMesh | null>(null);
  const groupUpRef = useRef<THREE.Group | null>(null);
  const groupDownRef = useRef<THREE.Group | null>(null);

  const cylGeo = useMemo(() => new THREE.CylinderGeometry(1, 1, 1, 8, 1), []);

  useEffect(() => {
    const dummy = new THREE.Object3D();
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const mid = new THREE.Vector3();
    const dir = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const radius = 0.96;

    if (upRef.current) {
      TETRA_EDGES.forEach(([i, j], idx) => {
        a.set(...TETRA_UP_VERTS[i]).multiplyScalar(radius);
        b.set(...TETRA_UP_VERTS[j]).multiplyScalar(radius);
        writeStrutMatrix(dummy, a, b, 0.014, mid, dir, quat);
        upRef.current!.setMatrixAt(idx, dummy.matrix);
      });
      upRef.current.instanceMatrix.needsUpdate = true;
    }
    if (downRef.current) {
      TETRA_EDGES.forEach(([i, j], idx) => {
        a.set(...TETRA_DOWN_VERTS[i]).multiplyScalar(radius);
        b.set(...TETRA_DOWN_VERTS[j]).multiplyScalar(radius);
        writeStrutMatrix(dummy, a, b, 0.014, mid, dir, quat);
        downRef.current!.setMatrixAt(idx, dummy.matrix);
      });
      downRef.current.instanceMatrix.needsUpdate = true;
    }
  }, []);

  useFrame((clockState) => {
    const t = clockState.clock.getElapsedTime() * speedMult;
    const ex = explodeRef.current;
    // Exact mirror-symmetrical counter-rotation around Y
    if (groupUpRef.current) {
      groupUpRef.current.rotation.y = t * 0.24;
      groupUpRef.current.position.y = ex * 0.36;
    }
    if (groupDownRef.current) {
      groupDownRef.current.rotation.y = -t * 0.24;
      groupDownRef.current.position.y = -ex * 0.36;
    }
  });

  return (
    <group>
      <group ref={groupUpRef}>
        <instancedMesh ref={upRef} args={[cylGeo, undefined, TETRA_EDGES.length]}>
          <meshStandardMaterial
            color={ivory}
            emissive={ivory}
            emissiveIntensity={1.7}
            roughness={0.2}
            metalness={0.4}
            toneMapped={false}
          />
        </instancedMesh>
      </group>
      <group ref={groupDownRef}>
        <instancedMesh ref={downRef} args={[cylGeo, undefined, TETRA_EDGES.length]}>
          <meshStandardMaterial
            color={primary}
            emissive={primary}
            emissiveIntensity={1.65}
            roughness={0.2}
            metalness={0.4}
            toneMapped={false}
          />
        </instancedMesh>
      </group>
    </group>
  );
}

/** True 4D Tesseract (8-cell) rendered with 32 volumetric 3D crystal struts + 16 glowing vertex orbs. */
function VolumetricTesseract4D({
  color,
  coreColor,
  speedMult,
  explodeRef,
}: {
  color: string;
  coreColor: string;
  speedMult: number;
  explodeRef: React.MutableRefObject<number>;
}) {
  const strutsRef = useRef<THREE.InstancedMesh | null>(null);
  const nodesRef = useRef<THREE.InstancedMesh | null>(null);

  const cylGeo = useMemo(() => new THREE.CylinderGeometry(1, 1, 1, 6, 1), []);
  const nodeGeo = useMemo(() => new THREE.SphereGeometry(0.026, 10, 10), []);

  const scratch = useMemo(
    () => ({
      dummy: new THREE.Object3D(),
      pts: Array.from({ length: 16 }, () => new THREE.Vector3()),
      mid: new THREE.Vector3(),
      dir: new THREE.Vector3(),
      quat: new THREE.Quaternion(),
    }),
    [],
  );

  useFrame((clockState) => {
    const t = clockState.clock.getElapsedTime() * speedMult;
    const ex = explodeRef.current;
    const scale = 1 + ex * 0.36;

    // Symmetrical coupled golden-ratio 4D hyperplane fold
    const aXW = Math.sin(t * 0.48) * 0.85 + t * 0.22;
    const aYW = Math.cos((t * 0.48) / PHI) * 0.6;
    const cXW = Math.cos(aXW);
    const sXW = Math.sin(aXW);
    const cYW = Math.cos(aYW);
    const sYW = Math.sin(aYW);

    for (let i = 0; i < 16; i += 1) {
      const v = TESSERACT_VERTS[i];
      const z = v[2];
      let x = v[0];
      let y = v[1];
      let w = v[3];
      [x, w] = [x * cXW - w * sXW, x * sXW + w * cXW];
      [y, w] = [y * cYW - w * sYW, y * sYW + w * cYW];
      const wf = (1.62 * scale) / (2.8 - w * 0.58);
      scratch.pts[i].set(x * wf, y * wf, z * wf);

      if (nodesRef.current) {
        scratch.dummy.position.copy(scratch.pts[i]);
        scratch.dummy.quaternion.identity();
        scratch.dummy.scale.setScalar(1);
        scratch.dummy.updateMatrix();
        nodesRef.current.setMatrixAt(i, scratch.dummy.matrix);
      }
    }

    if (nodesRef.current) {
      nodesRef.current.instanceMatrix.needsUpdate = true;
    }

    if (strutsRef.current) {
      for (let e = 0; e < TESSERACT_EDGES.length; e += 1) {
        const [i, j] = TESSERACT_EDGES[e];
        writeStrutMatrix(
          scratch.dummy,
          scratch.pts[i],
          scratch.pts[j],
          0.011,
          scratch.mid,
          scratch.dir,
          scratch.quat,
        );
        strutsRef.current.setMatrixAt(e, scratch.dummy.matrix);
      }
      strutsRef.current.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <group>
      <instancedMesh ref={strutsRef} args={[cylGeo, undefined, TESSERACT_EDGES.length]}>
        <meshStandardMaterial
          color={color}
          emissive={color}
          emissiveIntensity={1.55}
          transparent
          opacity={0.86}
          toneMapped={false}
        />
      </instancedMesh>
      <instancedMesh ref={nodesRef} args={[nodeGeo, undefined, 16]}>
        <meshStandardMaterial
          color={coreColor}
          emissive={coreColor}
          emissiveIntensity={2.0}
          toneMapped={false}
        />
      </instancedMesh>
    </group>
  );
}

/** Precision 72-tick degree-graduated astrolabe outer ring (Concept 1 mathematical linework). */
function AstrolabeGraduatedRing({ color, radius }: { color: string; radius: number }) {
  const ticksRef = useRef<THREE.InstancedMesh | null>(null);
  const tickGeo = useMemo(() => new THREE.BoxGeometry(0.01, 0.08, 0.01), []);

  useEffect(() => {
    if (!ticksRef.current) return;
    const dummy = new THREE.Object3D();
    for (let i = 0; i < 72; i += 1) {
      const ang = (i / 72) * Math.PI * 2;
      const isMajor = i % 6 === 0;
      const r = radius - (isMajor ? 0.08 : 0.05);
      dummy.position.set(Math.cos(ang) * r, Math.sin(ang) * r, 0);
      dummy.rotation.set(0, 0, ang - Math.PI / 2);
      dummy.scale.set(isMajor ? 1.4 : 0.85, isMajor ? 1.35 : 0.72, 1);
      dummy.updateMatrix();
      ticksRef.current.setMatrixAt(i, dummy.matrix);
    }
    ticksRef.current.instanceMatrix.needsUpdate = true;
  }, [radius]);

  return (
    <group>
      <mesh>
        <torusGeometry args={[radius, 0.016, 14, 128]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={1.35} toneMapped={false} />
      </mesh>
      <mesh>
        <torusGeometry args={[radius - 0.11, 0.008, 10, 128]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.95} transparent opacity={0.65} toneMapped={false} />
      </mesh>
      <instancedMesh ref={ticksRef} args={[tickGeo, undefined, 72]}>
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={1.15} toneMapped={false} />
      </instancedMesh>
    </group>
  );
}

/** Complete 3D Equidistant Symmetrical Biophysical KEY Spirit Orb scene. */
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
  const seedRef = useRef<THREE.Group | null>(null);
  const seedSphereRefs = useRef<Array<THREE.Mesh | null>>([]);
  const atomicARef = useRef<THREE.Mesh | null>(null);
  const atomicBRef = useRef<THREE.Mesh | null>(null);
  const atomicCRef = useRef<THREE.Mesh | null>(null);
  const outerRingRef = useRef<THREE.Group | null>(null);
  const sentinelGroupRefs = useRef<Array<THREE.Group | null>>([]);
  const polarGroupRefs = useRef<Array<THREE.Group | null>>([]);
  const vocalRingRef = useRef<THREE.Mesh | null>(null);
  const explodeRef = useRef(0);
  const [hovered, setHovered] = useState<KeyOrganId | null>(null);

  const keyholeGeo = useMemo(() => buildKeyholeGeometry(), []);

  const clampedVoice = Math.max(0, Math.min(1, voiceLevel));
  const clampedOutput = Math.max(0, Math.min(1, outputLevel));
  const speedMult =
    (state === "thinking"
      ? 1.8
      : state === "speaking"
        ? 1.4
        : state === "listening"
          ? 1.18
          : 1.0) +
    clampedVoice * 0.5 +
    clampedOutput * 0.9;

  useFrame((clockState) => {
    const t = clockState.clock.getElapsedTime() * speedMult;
    explodeRef.current = THREE.MathUtils.lerp(explodeRef.current, exploded ? 1 : 0, 0.08);
    const ex = explodeRef.current;

    const cycle = (t * 0.42) % 1;
    const systole = Math.exp(-Math.pow((cycle - 0.18) / 0.08, 2));
    const diastole = 0.55 * Math.exp(-Math.pow((cycle - 0.35) / 0.09, 2));
    const heartbeat = (systole + diastole) * (state === "speaking" ? 1.5 : 1.0);
    const bioScale = 1 + Math.sin(t / PHI) * 0.024 + heartbeat * 0.045 + clampedOutput * 0.15;

    // Bounded Golden-Ratio Lissajous hover progression over predetermined pedestal
    if (hoverGroupRef.current) {
      hoverGroupRef.current.position.x = Math.sin(t / PHI) * 0.06;
      hoverGroupRef.current.position.y = 0.14 + Math.sin(t * 0.9) * 0.1 + Math.sin(t * PHI) * 0.03 + clampedOutput * 0.07;
      hoverGroupRef.current.position.z = Math.cos(t / PHI) * 0.04;
    }

    if (plinthRef.current) {
      plinthRef.current.rotation.z = -t * 0.11;
      const plinthPulse = 1 + heartbeat * 0.05 + (clampedVoice + clampedOutput) * 0.1 + ex * 0.22;
      plinthRef.current.scale.set(plinthPulse, plinthPulse, 1);
    }

    if (nucleusRef.current) {
      nucleusRef.current.scale.setScalar(bioScale);
      nucleusRef.current.rotation.y = Math.sin(t * 0.35) * 0.16;
    }
    if (nucleusMatRef.current) {
      nucleusMatRef.current.emissiveIntensity =
        (hovered === "nucleus" ? 3.2 : 2.3) + heartbeat * 0.6 + clampedOutput * 2.2;
    }

    // True 3D Equidistant 6-axis Seed-of-Life spheres (±X, ±Y, ±Z)
    if (seedRef.current) {
      seedRef.current.rotation.y = t * 0.12;
      seedRef.current.scale.setScalar(1 + Math.sin(t / PHI) * 0.02 + clampedVoice * 0.1);
    }
    for (let k = 0; k < EQUIDISTANT_6_AXES.length; k += 1) {
      const m = seedSphereRefs.current[k];
      if (!m) continue;
      const [ax, ay, az] = EQUIDISTANT_6_AXES[k];
      const r = 0.62 + ex * 0.56;
      m.position.set(ax * r, ay * r, az * r);
    }

    // 3 Mirrored Symmetrical Atomic / Ophanim Teal Orbitals
    const atomicScale = 1 + clampedVoice * 0.16 + clampedOutput * 0.08 + ex * 0.28;
    if (atomicARef.current) {
      atomicARef.current.rotation.z = t * 0.34;
      atomicARef.current.scale.setScalar(atomicScale);
    }
    if (atomicBRef.current) {
      atomicBRef.current.rotation.z = -t * 0.34;
      atomicBRef.current.scale.setScalar(atomicScale);
    }
    if (atomicCRef.current) {
      atomicCRef.current.rotation.y = t * 0.28;
      atomicCRef.current.scale.setScalar(atomicScale);
    }

    if (outerRingRef.current) {
      outerRingRef.current.rotation.z = t * 0.08;
      outerRingRef.current.scale.setScalar(1 + ex * 0.26);
    }

    const sentinelRadius = 1.92 * (1 + ex * 0.26);
    for (let k = 0; k < CARDINAL_SENTINELS.length; k += 1) {
      const sg = sentinelGroupRefs.current[k];
      if (!sg) continue;
      const [ax, ay, az] = CARDINAL_SENTINELS[k].axis;
      sg.position.set(ax * sentinelRadius, ay * sentinelRadius, az * sentinelRadius);
    }
    for (let k = 0; k < POLAR_SENTINELS.length; k += 1) {
      const pg = polarGroupRefs.current[k];
      if (!pg) continue;
      const [ax, ay, az] = POLAR_SENTINELS[k];
      pg.position.set(ax * sentinelRadius, ay * sentinelRadius, az * sentinelRadius);
    }

    if (vocalRingRef.current) {
      const voiceEnergy = Math.max(clampedOutput, state === "speaking" ? 0.45 : clampedVoice * 0.6);
      const ringPhase = (t * 0.9) % 1;
      vocalRingRef.current.visible = voiceEnergy > 0.04;
      vocalRingRef.current.scale.setScalar(0.55 + ringPhase * (1.25 + voiceEnergy * 0.6));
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
      <ambientLight intensity={0.45} />
      <pointLight position={[0, 0.2, 0]} color={palette.core} intensity={3.4} distance={6.5} />
      <pointLight position={[3, 3, 4]} color={palette.primary} intensity={1.8} />
      <pointLight position={[-3, -2, 3]} color={palette.secondary} intensity={1.6} />

      {/* Predetermined Sacred-Geometry Projection Pedestal */}
      <group ref={plinthRef} position={[0, -2.08, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        {[0.58, 0.94, 1.52].map((rad, idx) => (
          <mesh key={rad}>
            <ringGeometry args={[rad - 0.015, rad, 72]} />
            <meshBasicMaterial
              color={idx === 1 ? palette.secondary : palette.primary}
              transparent
              opacity={idx === 0 ? 0.5 : idx === 1 ? 0.34 : 0.2}
              side={THREE.DoubleSide}
              toneMapped={false}
            />
          </mesh>
        ))}
      </group>

      {/* Levitating 3D/4D KEY Spirit Orb */}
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
              color={palette.ivory}
              emissive={palette.primary}
              emissiveIntensity={hovered === "nucleus" ? 3.2 : 2.3}
              roughness={0.16}
              metalness={0.45}
              toneMapped={false}
            />
          </mesh>
        </group>

        {/* Voice / Output Reactive Harmonic Wave Ring */}
        <mesh ref={vocalRingRef} visible={false}>
          <torusGeometry args={[0.92, 0.013, 12, 72]} />
          <meshBasicMaterial color={palette.ivory} transparent opacity={0} toneMapped={false} />
        </mesh>

        {/* 2. True 3D Equidistant Dual Star Tetrahedron (Merkaba / 3D Meru Chakra) */}
        <VolumetricMerkaba
          primary={palette.primary}
          ivory={palette.ivory}
          speedMult={speedMult}
          explodeRef={explodeRef}
        />

        {/* 3. True 4D Volumetric Tesseract (32 crystal struts + 16 vertex orbs) */}
        <VolumetricTesseract4D
          color={palette.secondary}
          coreColor={palette.core}
          speedMult={speedMult}
          explodeRef={explodeRef}
        />

        {/* 4. True 3D Equidistant Volumetric Seed of Life (6 exact ±X/±Y/±Z Fresnel glass spheres) */}
        <group ref={seedRef}>
          {EQUIDISTANT_6_AXES.map(([ax, ay, az], k) => (
            <mesh
              key={k}
              ref={(el) => {
                seedSphereRefs.current[k] = el;
              }}
              position={[ax * 0.62, ay * 0.62, az * 0.62]}
            >
              <sphereGeometry args={[0.56, 28, 28]} />
              <meshPhysicalMaterial
                color="#fff7ed"
                emissive={palette.primary}
                emissiveIntensity={0.07}
                transparent
                opacity={0.12}
                roughness={0.06}
                metalness={0.1}
                clearcoat={1}
                clearcoatRoughness={0.06}
                depthWrite={false}
              />
            </mesh>
          ))}
        </group>

        {/* 5. Three Symmetrical Inclined Bioluminescent Teal Atomic Orbitals */}
        <mesh ref={atomicARef} rotation={[Math.PI / 4, Math.PI / 4, 0]}>
          <torusGeometry args={[1.6, 0.016, 20, 144]} />
          <meshStandardMaterial color={palette.secondary} emissive={palette.secondary} emissiveIntensity={1.95} toneMapped={false} />
        </mesh>
        <mesh ref={atomicBRef} rotation={[Math.PI / 4, -Math.PI / 4, 0]}>
          <torusGeometry args={[1.6, 0.016, 20, 144]} />
          <meshStandardMaterial color={palette.secondary} emissive={palette.secondary} emissiveIntensity={1.95} toneMapped={false} />
        </mesh>
        <mesh ref={atomicCRef} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[1.6, 0.013, 18, 144]} />
          <meshStandardMaterial color={palette.secondary} emissive={palette.secondary} emissiveIntensity={1.35} transparent opacity={0.74} toneMapped={false} />
        </mesh>

        {/* 6. Precision 72-Tick Degree-Graduated Molten-Amber Astrolabe Outer Ring */}
        <group ref={outerRingRef}>
          <AstrolabeGraduatedRing color={palette.primary} radius={1.92} />
        </group>

        {/* 7. Six Equidistant 3D Sentinel Orbs (4 Interactive Cardinal + 2 Polar for full 3D symmetry) */}
        {CARDINAL_SENTINELS.map((s, idx) => {
          const isHot = hovered === s.id;
          return (
            <group
              key={s.id}
              ref={(el) => {
                sentinelGroupRefs.current[idx] = el;
              }}
              position={[s.axis[0] * 1.92, s.axis[1] * 1.92, s.axis[2] * 1.92]}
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
                <sphereGeometry args={[0.095, 20, 20]} />
                <meshStandardMaterial
                  color={palette.ivory}
                  emissive={palette.primary}
                  emissiveIntensity={isHot ? 3.2 : 2.1}
                  toneMapped={false}
                />
              </mesh>
              <mesh rotation={[Math.PI / 3, idx % 2 === 0 ? 0.45 : -0.45, 0]}>
                <torusGeometry args={[0.165, 0.011, 10, 36]} />
                <meshStandardMaterial color={palette.secondary} emissive={palette.secondary} emissiveIntensity={1.45} toneMapped={false} />
              </mesh>
            </group>
          );
        })}

        {POLAR_SENTINELS.map((axis, idx) => (
          <group
            key={idx}
            ref={(el) => {
              polarGroupRefs.current[idx] = el;
            }}
            position={[axis[0] * 1.92, axis[1] * 1.92, axis[2] * 1.92]}
          >
            <mesh>
              <sphereGeometry args={[0.075, 16, 16]} />
              <meshStandardMaterial color={palette.core} emissive={palette.secondary} emissiveIntensity={1.8} toneMapped={false} />
            </mesh>
            <mesh rotation={[Math.PI / 2, 0, 0]}>
              <torusGeometry args={[0.14, 0.009, 10, 32]} />
              <meshStandardMaterial color={palette.primary} emissive={palette.primary} emissiveIntensity={1.3} toneMapped={false} />
            </mesh>
          </group>
        ))}
      </group>
    </group>
  );
}

/**
 * True Game-Engine 3D/4D Equidistant KEY Spirit Orb (Three.js + R3F + Drei + HDR Bloom).
 *
 * - Mathematically equidistant in all 3D dimensions: Dual Star Tetrahedron (Merkaba / 3D Meru),
 *   Volumetric 32-strut 4D Tesseract, 6-axis (±X/±Y/±Z) Fresnel Seed-of-Life spheres,
 *   3 symmetrical atomic orbitals, 72-tick graduated astrolabe ring & 6 equidistant sentinel orbs.
 * - Hovering in bounded golden-ratio Lissajous progression above its sacred projection plinth.
 * - Smooth 60fps Exploded View <-> Compact View + live voice/output reactivity + pinch-to-zoom.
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
      className={`relative shrink-0 select-none overflow-hidden rounded-3xl cursor-grab active:cursor-grabbing ${className}`}
    >
      <Canvas
        dpr={[1, 2]}
        camera={{ position: [0, 0.25, 6.05], fov: 44 }}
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
          maxDistance={7.6}
          rotateSpeed={0.85}
          zoomSpeed={0.75}
        />
        <EffectComposer>
          <Bloom
            mipmapBlur
            intensity={0.72}
            luminanceThreshold={0.95}
            luminanceSmoothing={0.22}
          />
        </EffectComposer>
      </Canvas>
    </div>
  );
}
