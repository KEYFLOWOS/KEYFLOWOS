"use client";

import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { fireSensory } from "@/lib/sensory/sensory-engine";
import type {
  KeyAvatarPaletteConfig,
  KeyAvatarRenderStyle,
  KeyAvatarSingularityConfig,
  KeyAvatarTasteConfig,
} from "@/lib/key-avatar/key-avatar-config";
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

const UP_AXIS = new THREE.Vector3(0, 1, 0);

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function buildSculptedKeyholeGeometry(): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  const headR = 0.24;
  const headY = 0.21;
  const neckHalfW = 0.095;
  const baseHalfW = 0.185;
  const baseY = -0.44;
  const joinAngle = Math.asin(neckHalfW / headR);
  const startAngle = -Math.PI / 2 + joinAngle;
  const endAngle = (3 * Math.PI) / 2 - joinAngle;

  shape.absarc(0, headY, headR, startAngle, endAngle, false);
  shape.lineTo(-baseHalfW, baseY);
  shape.lineTo(baseHalfW, baseY);
  shape.closePath();

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: 0.22,
    bevelEnabled: true,
    bevelThickness: 0.045,
    bevelSize: 0.032,
    bevelSegments: 5,
    curveSegments: 36,
  });
  geom.translate(0, 0, -0.11);
  return geom;
}

function SculptedKeyholeCore({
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
function LatticeStruts({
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
 * V6 — 3D Sri Meru Yantra Keyhole:
 * 9 interlocking 3D triangular Yantra tiers rising symmetrically in Z depth,
 * framed by 8-petal & 16-petal holographic lotus rings and stepped Bhupura gateway.
 */
function SriMeruYantraAssembly({
  palette,
  sing,
  explodeSpread,
  explodeRef,
  audioEnergyRef,
  hot,
  onClickPortal,
  onHoverPortal,
}: Omit<ExtendedEditionProps, "style">) {
  const yantraRef = useRef<THREE.Group | null>(null);
  const lotusRef = useRef<THREE.Group | null>(null);
  const bhupuraRef = useRef<THREE.Group | null>(null);

  const tiers = useMemo(
    () => [
      { r: 0.62, z: 0.22, rot: Math.PI / 2, primary: true },
      { r: 0.72, z: -0.22, rot: -Math.PI / 2, primary: false },
      { r: 0.84, z: 0.16, rot: Math.PI / 2, primary: true },
      { r: 0.94, z: -0.16, rot: -Math.PI / 2, primary: false },
      { r: 1.05, z: 0.1, rot: Math.PI / 2, primary: true },
      { r: 1.14, z: -0.1, rot: -Math.PI / 2, primary: false },
      { r: 1.24, z: 0.05, rot: Math.PI / 2, primary: true },
      { r: 1.32, z: -0.05, rot: -Math.PI / 2, primary: false },
      { r: 1.4, z: 0, rot: Math.PI / 2, primary: true },
    ],
    [],
  );

  const petals8 = useMemo(
    () => Array.from({ length: 8 }, (_, i) => (i * Math.PI * 2) / 8),
    [],
  );
  const petals16 = useMemo(
    () => Array.from({ length: 16 }, (_, i) => (i * Math.PI * 2) / 16),
    [],
  );

  useFrame((clockState) => {
    const t = prefersReducedMotion() ? 0 : clockState.clock.getElapsedTime();
    const ex = explodeRef.current * explodeSpread;
    const audio = audioEnergyRef.current;

    if (yantraRef.current) {
      yantraRef.current.rotation.z = Math.sin(t * 0.22) * 0.12;
      yantraRef.current.scale.setScalar(sing.lensingRadius * (1 + ex * 0.25 + audio * 0.06));
    }
    if (lotusRef.current) {
      lotusRef.current.rotation.z = t * 0.12;
      lotusRef.current.scale.setScalar(sing.lensingRadius * (1 + ex * 0.35));
    }
    if (bhupuraRef.current) {
      bhupuraRef.current.rotation.z = -t * 0.05;
      bhupuraRef.current.scale.setScalar(sing.lensingRadius * (1 + ex * 0.42));
    }
  });

  return (
    <group>
      <SculptedKeyholeCore
        palette={palette}
        scale={sing.lensingRadius * 0.85}
        hot={hot}
        onClickPortal={onClickPortal}
        onHoverPortal={onHoverPortal}
      />

      {/* 9 Interlocking 3D Sri Meru Triangular Energy Tiers */}
      <group ref={yantraRef}>
        {tiers.map((tier, idx) => (
          <mesh key={idx} position={[0, 0, tier.z]} rotation={[0, 0, tier.rot]}>
            <torusGeometry args={[tier.r, 0.0065, 6, 3]} />
            <meshStandardMaterial
              color={tier.primary ? palette.core : palette.secondary}
              emissive={tier.primary ? palette.primary : palette.secondary}
              emissiveIntensity={1.85}
              toneMapped={false}
            />
          </mesh>
        ))}
      </group>

      {/* 8-Petal & 16-Petal Holographic Lotus Rings */}
      <group ref={lotusRef}>
        <mesh>
          <torusGeometry args={[1.48, 0.006, 8, 96]} />
          <meshStandardMaterial
            color={palette.secondary}
            emissive={palette.secondary}
            emissiveIntensity={1.65}
            toneMapped={false}
          />
        </mesh>
        <mesh>
          <torusGeometry args={[1.68, 0.0065, 8, 96]} />
          <meshStandardMaterial
            color={palette.primary}
            emissive={palette.primary}
            emissiveIntensity={1.75}
            toneMapped={false}
          />
        </mesh>
        {petals8.map((a, i) => (
          <mesh key={`p8-${i}`} position={[Math.cos(a) * 1.48, Math.sin(a) * 1.48, 0]} rotation={[0, 0, a]}>
            <torusGeometry args={[0.16, 0.0045, 6, 20]} />
            <meshStandardMaterial
              color={palette.core}
              emissive={palette.primary}
              emissiveIntensity={1.6}
              toneMapped={false}
            />
          </mesh>
        ))}
        {petals16.map((a, i) => (
          <mesh key={`p16-${i}`} position={[Math.cos(a) * 1.68, Math.sin(a) * 1.68, 0]}>
            <sphereGeometry args={[0.02, 8, 8]} />
            <meshStandardMaterial
              color={palette.ivory}
              emissive={i % 2 === 0 ? palette.primary : palette.secondary}
              emissiveIntensity={2.3}
              toneMapped={false}
            />
          </mesh>
        ))}
      </group>

      {/* Outer Sacred Bhupura Square Enclosure (3D paired frame) */}
      <group ref={bhupuraRef}>
        <mesh rotation={[0, 0, Math.PI / 4]}>
          <torusGeometry args={[2.12, 0.009, 6, 4]} />
          <meshStandardMaterial
            color={palette.core}
            emissive={palette.primary}
            emissiveIntensity={1.55}
            toneMapped={false}
          />
        </mesh>
        <mesh position={[0, 0, -0.06]} rotation={[0, 0, Math.PI / 4]}>
          <torusGeometry args={[2.22, 0.006, 6, 4]} />
          <meshStandardMaterial
            color={palette.secondary}
            emissive={palette.secondary}
            emissiveIntensity={1.45}
            toneMapped={false}
          />
        </mesh>
      </group>
    </group>
  );
}

/**
 * V7 — 64-Tetrahedron Vector Equilibrium Matrix:
 * Nested cuboctahedral Isotropic Vector Matrix struts + glowing star-point vertices.
 */
function VectorEquilibrium64Assembly({
  palette,
  sing,
  explodeSpread,
  explodeRef,
  audioEnergyRef,
  hot,
  onClickPortal,
  onHoverPortal,
}: Omit<ExtendedEditionProps, "style">) {
  const outerRef = useRef<THREE.Group | null>(null);
  const innerRef = useRef<THREE.Group | null>(null);

  const { outerEdges, innerEdges, radialEdges, allNodes } = useMemo(() => {
    const outerVerts = cuboctahedralSpherePositions(1.48)
      .slice(1)
      .map(([x, y, z]) => new THREE.Vector3(x, y, z));
    const innerVerts = cuboctahedralSpherePositions(0.84)
      .slice(1)
      .map(([x, y, z]) => new THREE.Vector3(x, y, z));

    const oEdges: [THREE.Vector3, THREE.Vector3][] = [];
    const iEdges: [THREE.Vector3, THREE.Vector3][] = [];
    const rEdges: [THREE.Vector3, THREE.Vector3][] = [];

    for (let i = 0; i < outerVerts.length; i += 1) {
      rEdges.push([innerVerts[i], outerVerts[i]]);
      for (let j = i + 1; j < outerVerts.length; j += 1) {
        if (outerVerts[i].distanceTo(outerVerts[j]) < 1.56) {
          oEdges.push([outerVerts[i], outerVerts[j]]);
        }
        if (innerVerts[i].distanceTo(innerVerts[j]) < 0.9) {
          iEdges.push([innerVerts[i], innerVerts[j]]);
        }
      }
    }
    return {
      outerEdges: oEdges,
      innerEdges: iEdges,
      radialEdges: rEdges,
      allNodes: [...outerVerts, ...innerVerts],
    };
  }, []);

  useFrame((clockState) => {
    const t = prefersReducedMotion() ? 0 : clockState.clock.getElapsedTime();
    const ex = explodeRef.current * explodeSpread;
    const audio = audioEnergyRef.current;

    if (outerRef.current) {
      outerRef.current.rotation.y = t * 0.18;
      outerRef.current.rotation.x = t * 0.09;
      outerRef.current.scale.setScalar(sing.lensingRadius * (1 + ex * 0.32 + audio * 0.07));
    }
    if (innerRef.current) {
      innerRef.current.rotation.y = -t * 0.24;
      innerRef.current.rotation.z = t * 0.14;
      innerRef.current.scale.setScalar(sing.lensingRadius * (1 + ex * 0.18 + audio * 0.09));
    }
  });

  return (
    <group>
      <SculptedKeyholeCore
        palette={palette}
        scale={sing.lensingRadius}
        hot={hot}
        onClickPortal={onClickPortal}
        onHoverPortal={onHoverPortal}
      />

      <group ref={outerRef}>
        <LatticeStruts edges={outerEdges} radius={0.006} color={palette.primary} emissiveIntensity={1.75} />
        <LatticeStruts edges={radialEdges} radius={0.0045} color={palette.core} emissiveIntensity={1.5} opacity={0.72} />
        {allNodes.map((v, idx) => (
          <mesh key={idx} position={[v.x, v.y, v.z]}>
            <sphereGeometry args={[idx < 12 ? 0.03 : 0.022, 10, 10]} />
            <meshStandardMaterial
              color={palette.ivory}
              emissive={idx % 2 === 0 ? palette.primary : palette.secondary}
              emissiveIntensity={2.35}
              toneMapped={false}
            />
          </mesh>
        ))}
      </group>

      <group ref={innerRef}>
        <LatticeStruts edges={innerEdges} radius={0.0055} color={palette.secondary} emissiveIntensity={1.9} />
        <mesh>
          <octahedronGeometry args={[1.05, 0]} />
          <meshStandardMaterial
            color={palette.secondary}
            emissive={palette.secondary}
            emissiveIntensity={1.65}
            wireframe
            transparent
            opacity={0.68}
            toneMapped={false}
          />
        </mesh>
      </group>
    </group>
  );
}

/**
 * V8 — 3D Volumetric Metatron's Cube & Nested Platonic Solids:
 * 13 Fruit-of-Life luminous crystal nodes + complete Metatron ray-web + nested Platonic solids.
 */
function MetatronPlatonicAssembly({
  palette,
  sing,
  explodeSpread,
  explodeRef,
  audioEnergyRef,
  hot,
  onClickPortal,
  onHoverPortal,
}: Omit<ExtendedEditionProps, "style">) {
  const cubeRef = useRef<THREE.Group | null>(null);
  const platonicRef = useRef<THREE.Group | null>(null);

  const { spheres, rayEdges } = useMemo(() => {
    const pts = cuboctahedralSpherePositions(1.42).map(([x, y, z]) => new THREE.Vector3(x, y, z));
    const edges: [THREE.Vector3, THREE.Vector3][] = [];
    for (let i = 1; i < pts.length; i += 1) {
      edges.push([pts[0], pts[i]]);
      for (let j = i + 1; j < pts.length; j += 1) {
        if (pts[i].distanceTo(pts[j]) < 2.08) {
          edges.push([pts[i], pts[j]]);
        }
      }
    }
    return { spheres: pts.slice(1), rayEdges: edges };
  }, []);

  useFrame((clockState) => {
    const t = prefersReducedMotion() ? 0 : clockState.clock.getElapsedTime();
    const ex = explodeRef.current * explodeSpread;
    const audio = audioEnergyRef.current;

    if (cubeRef.current) {
      cubeRef.current.rotation.y = t * 0.16;
      cubeRef.current.rotation.x = Math.sin(t * 0.2) * 0.22;
      cubeRef.current.scale.setScalar(sing.lensingRadius * (1 + ex * 0.3 + audio * 0.06));
    }
    if (platonicRef.current) {
      platonicRef.current.rotation.y = -t * 0.24;
      platonicRef.current.rotation.z = t * 0.14;
      platonicRef.current.scale.setScalar(sing.lensingRadius * (1 + ex * 0.18 + audio * 0.08));
    }
  });

  return (
    <group>
      <SculptedKeyholeCore
        palette={palette}
        scale={sing.lensingRadius * 0.92}
        hot={hot}
        onClickPortal={onClickPortal}
        onHoverPortal={onHoverPortal}
      />

      <group ref={cubeRef}>
        <LatticeStruts edges={rayEdges} radius={0.0042} color={palette.core} emissiveIntensity={1.65} opacity={0.78} />
        {spheres.map((v, idx) => (
          <group key={idx} position={[v.x, v.y, v.z]}>
            {/* Translucent Fruit-of-Life crystal orb */}
            <mesh>
              <sphereGeometry args={[0.24, 18, 18]} />
              <meshStandardMaterial
                color={idx % 2 === 0 ? palette.primary : palette.secondary}
                emissive={idx % 2 === 0 ? palette.primary : palette.secondary}
                emissiveIntensity={0.65}
                transparent
                opacity={0.22}
                roughness={0.12}
                metalness={0.2}
                toneMapped={false}
              />
            </mesh>
            {/* Bright central star vertex */}
            <mesh>
              <sphereGeometry args={[0.042, 10, 10]} />
              <meshStandardMaterial
                color={palette.ivory}
                emissive={palette.ivory}
                emissiveIntensity={2.5}
                toneMapped={false}
              />
            </mesh>
          </group>
        ))}
      </group>

      {/* Nested Translucent Platonic Solid Wireframes */}
      <group ref={platonicRef}>
        <mesh>
          <icosahedronGeometry args={[1.08, 0]} />
          <meshStandardMaterial
            color={palette.secondary}
            emissive={palette.secondary}
            emissiveIntensity={1.75}
            wireframe
            transparent
            opacity={0.72}
            toneMapped={false}
          />
        </mesh>
        <mesh>
          <tetrahedronGeometry args={[0.92, 0]} />
          <meshStandardMaterial
            color={palette.primary}
            emissive={palette.primary}
            emissiveIntensity={1.85}
            wireframe
            toneMapped={false}
          />
        </mesh>
        <mesh rotation={[Math.PI, Math.PI / 3, 0]}>
          <tetrahedronGeometry args={[0.92, 0]} />
          <meshStandardMaterial
            color={palette.core}
            emissive={palette.primary}
            emissiveIntensity={1.85}
            wireframe
            toneMapped={false}
          />
        </mesh>
      </group>
    </group>
  );
}

/**
 * Builds a perfectly smooth 3D Keyhole Singularity revolved 360° around the vertical Y-axis
 * (`THREE.LatheGeometry`). Every horizontal viewing angle (0°..360°) displays the exact same
 * smooth, sculptural, rounded keyhole silhouette with zero flat seams or boxy intersections.
 */
function buildRevolvedKeyholeGeometry(): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [];
  const headY = 0.21;
  const headR = 0.235;
  const neckR = 0.086;
  const baseR = 0.19;
  const baseY = -0.44;

  // 1. Bottom center -> smoothly rounded base bevel
  pts.push(new THREE.Vector2(0.0, baseY));
  pts.push(new THREE.Vector2(baseR * 0.78, baseY));
  pts.push(new THREE.Vector2(baseR * 0.94, baseY + 0.012));
  pts.push(new THREE.Vector2(baseR, baseY + 0.036));
  pts.push(new THREE.Vector2(baseR * 0.985, baseY + 0.07));

  // 2. Smoothly tapered conical stem up toward the spherical head
  const neckY = headY - Math.sqrt(headR * headR - neckR * neckR);
  const stemSteps = 10;
  for (let i = 1; i <= stemSteps; i += 1) {
    const f = i / stemSteps;
    const y = baseY + 0.07 + (neckY - 0.035 - (baseY + 0.07)) * f;
    const r = baseR * 0.985 + (neckR * 1.06 - baseR * 0.985) * f;
    pts.push(new THREE.Vector2(r, y));
  }

  // 3. Smooth organic neck fillet into the upper sphere
  pts.push(new THREE.Vector2(neckR, neckY - 0.01));
  pts.push(new THREE.Vector2(neckR * 1.03, neckY + 0.012));

  // 4. Spherical upper keyhole head sweeping smoothly over the north pole
  const startTheta = Math.asin(Math.max(-1, Math.min(1, (neckY + 0.018 - headY) / headR)));
  const headSteps = 28;
  for (let i = 0; i <= headSteps; i += 1) {
    const theta = startTheta + (Math.PI / 2 - startTheta) * (i / headSteps);
    const r = Math.max(0, Math.cos(theta) * headR);
    const y = headY + Math.sin(theta) * headR;
    pts.push(new THREE.Vector2(r, y));
  }

  const geom = new THREE.LatheGeometry(pts, 64);
  geom.computeVertexNormals();
  return geom;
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

/**
 * Component 2 Geometry — Sculptural Tapered 3D Toroidal Magnetic Stream:
 * Arches cleanly out of the keyhole's south/north vortex, sweeps wide around the 3D sphere
 * in a true golden-spiral dipole torus, and tapers smoothly directly INTO the dark nothingness
 * of the Keyhole Singularity at (0,0,0). Thick sculptural body at the outer arch, tapering
 * into the portal core so it reads as a solid interacting magnetic stream (not a thin wire).
 */
function buildInfallingToroidalStreamGeometry(
  streamIndex: number,
  totalStreams: number,
  archRadius: number,
  twistRad: number,
): THREE.BufferGeometry {
  const basePhi = (streamIndex / totalStreams) * Math.PI * 2;
  const tubularSegs = 84;
  const radialSegs = 10;

  // Parametric toroidal dipole path: u in [0, 1] starts deep inside bottom of keyhole,
  // erupts upward & outward into a wide 3D spiral magnetic arch, and plunges directly back
  // into the top/center void of the keyhole!
  const spine: THREE.Vector3[] = [];
  for (let i = 0; i <= tubularSegs; i += 1) {
    const u = i / tubularSegs;
    // Polar angle theta from -PI/2 (south sink inside keyhole) to +PI/2 (north sink inside keyhole)
    const theta = (u - 0.5) * Math.PI;
    const cosT = Math.cos(theta);
    // True magnetic dipole equation r = R * cos^2(theta) -> guarantees smooth convergence into (0,0,0)!
    const rRadial = archRadius * cosT * cosT;
    const y = archRadius * 0.92 * Math.sin(theta) * (0.42 + 0.58 * cosT);
    const phi = basePhi + (u - 0.5) * twistRad;
    spine.push(new THREE.Vector3(rRadial * Math.cos(phi), y, rRadial * Math.sin(phi)));
  }

  const curve = new THREE.CatmullRomCurve3(spine, false, "centripetal");
  const frames = curve.computeFrenetFrames(tubularSegs, false);

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const P = new THREE.Vector3();
  const N = new THREE.Vector3();
  const B = new THREE.Vector3();
  const vPos = new THREE.Vector3();
  const vNorm = new THREE.Vector3();

  for (let i = 0; i <= tubularSegs; i += 1) {
    const u = i / tubularSegs;
    curve.getPointAt(u, P);
    N.copy(frames.normals[i]);
    B.copy(frames.binormals[i]);

    // Sculptural taper: thick solid ribbon (0.036) along the outer magnetic arch,
    // tapering smoothly down to 0.005 as it plunges into the keyhole's nothingness!
    const archFactor = Math.sin(u * Math.PI);
    const radius = 0.005 + 0.033 * Math.pow(archFactor, 0.85);

    for (let j = 0; j <= radialSegs; j += 1) {
      const v = j / radialSegs;
      const angle = v * Math.PI * 2;
      const sinA = Math.sin(angle);
      const cosA = -Math.cos(angle);

      vNorm.set(
        cosA * N.x + sinA * B.x,
        cosA * N.y + sinA * B.y,
        cosA * N.z + sinA * B.z,
      ).normalize();

      vPos.copy(P).addScaledVector(vNorm, radius);
      positions.push(vPos.x, vPos.y, vPos.z);
      normals.push(vNorm.x, vNorm.y, vNorm.z);
      uvs.push(u, v);
    }
  }

  const stride = radialSegs + 1;
  for (let i = 0; i < tubularSegs; i += 1) {
    for (let j = 0; j < radialSegs; j += 1) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const c = (i + 1) * stride + (j + 1);
      const d = i * stride + (j + 1);
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geom.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  return geom;
}

/**
 * Solid Sculptural Toroidal Magnetic Stream Shader:
 * Renders solid 3D shaded magnetic streams with flowing energy currents that accelerate
 * toward the keyhole event horizon and dissolve smoothly INTO the dark nothingness (#000000).
 */
function createInfallingMagneticStreamMaterial(
  colorA: string,
  colorB: string,
  ivoryColor: string,
  coronaIntensity: number,
  phaseOffset: number,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: true,
    uniforms: {
      uTime: { value: 0 },
      uAudio: { value: 0 },
      uIntegrity: { value: 0.85 },
      uColorA: { value: new THREE.Color(colorA) },
      uColorB: { value: new THREE.Color(colorB) },
      uIvory: { value: new THREE.Color(ivoryColor) },
      uCorona: { value: coronaIntensity },
      uPhase: { value: phaseOffset },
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
      uniform float uAudio;
      uniform float uIntegrity;
      uniform vec3 uColorA;
      uniform vec3 uColorB;
      uniform vec3 uIvory;
      uniform float uCorona;
      uniform float uPhase;
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewDir;

      void main() {
        float t = uTime * (1.0 + uAudio * 1.15 + uIntegrity * 0.25);
        float ndv = clamp(abs(dot(normalize(vNormal), normalize(vViewDir))), 0.0, 1.0);

        // 3D solid-tube shading: rich glowing core + bright Fresnel glassy edge
        float fresnel = pow(1.0 - ndv, 2.2);
        float coreShade = 0.45 + 0.55 * ndv;

        // Distance from the keyhole sink at both ends (u=0 and u=1 plunge into dark nothingness!)
        float distFromSink = sin(vUv.x * 3.14159265);
        // Bright event-horizon flare right before merging into pure black nothingness
        float horizonFlare = exp(-pow((distFromSink - 0.22) * 7.0, 2.0)) * 1.15;
        // Smooth absorption into pure #000000 nothingness inside the keyhole core
        float absorbMask = smoothstep(0.03, 0.20, distFromSink);

        // Directional energy waves flowing continuously INTO the keyhole portal
        float flowA = pow(max(0.0, 0.5 + 0.5 * sin(vUv.x * 18.8495 - t * 3.4 + uPhase)), 5.0);
        float flowB = pow(max(0.0, 0.5 + 0.5 * sin(vUv.x * 12.5663 - t * 2.2 - uPhase)), 3.0);

        vec3 baseCol = mix(uColorA, uColorB, clamp(0.5 + 0.5 * sin(vUv.x * 6.28318 + t * 0.65 + uPhase), 0.0, 1.0));
        vec3 lit = baseCol * (coreShade * 0.72 + fresnel * 1.15 + flowB * 0.45)
          + mix(baseCol, uIvory, 0.75) * (flowA * 1.15 + horizonFlare * 0.95);

        // Multiply by absorbMask so the stream physically merges into the pitch-black void!
        vec3 finalCol = lit * absorbMask * (0.68 + uCorona * 0.24);
        float alpha = clamp(absorbMask * (0.86 + fresnel * 0.14), 0.0, 0.98);
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(finalCol, alpha);
      }
    `,
  });
}

/**
 * Component 3 — Solid Glass-Like / Aurora Borealis Holo-Glow Field Shader:
 * A tactile, translucent refractive-glass shell closely encasing the Keyhole Portal,
 * rippling with rhythmic geometric-progression (6-fold Seed-of-Life & PHI harmonic)
 * Aurora Borealis holo-glow waves in Electric Teal, Solar Amber, Unlock Gold & Sunlit Ivory.
 */
function createGlassAuroraFieldMaterial(
  primaryColor: string,
  secondaryColor: string,
  coreColor: string,
  ivoryColor: string,
  coronaIntensity: number,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
    uniforms: {
      uTime: { value: 0 },
      uAudio: { value: 0 },
      uIntegrity: { value: 0.85 },
      uPrimary: { value: new THREE.Color(primaryColor) },
      uSecondary: { value: new THREE.Color(secondaryColor) },
      uCore: { value: new THREE.Color(coreColor) },
      uIvory: { value: new THREE.Color(ivoryColor) },
      uCorona: { value: coronaIntensity },
    },
    vertexShader: `
      uniform float uTime;
      uniform float uAudio;
      varying vec3 vLocalPos;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        float t = uTime * (0.9 + uAudio * 0.8);
        vec3 d = normalize(position + vec3(0.0001));
        float az = atan(d.z, d.x);
        float el = asin(clamp(d.y, -1.0, 1.0));
        // Subtle rhythmic geometric-progression breathing of the glass-aurora field
        float geoBreath = sin(az * 6.0 - t * 1.618) * cos(el * 6.0 + t * 1.0) * 0.022 * (1.0 + uAudio * 0.8);
        vec3 displaced = position + d * geoBreath;
        vLocalPos = displaced;
        vec4 mv = modelViewMatrix * vec4(displaced, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uAudio;
      uniform float uIntegrity;
      uniform vec3 uPrimary;
      uniform vec3 uSecondary;
      uniform vec3 uCore;
      uniform vec3 uIvory;
      uniform float uCorona;
      varying vec3 vLocalPos;
      varying vec3 vNormal;
      varying vec3 vViewDir;

      void main() {
        vec3 n = normalize(vNormal);
        vec3 v = normalize(vViewDir);
        vec3 d = normalize(vLocalPos + vec3(0.0001));
        float az = atan(d.z, d.x);
        float el = asin(clamp(d.y, -1.0, 1.0));
        float t = uTime * (0.85 + uAudio * 0.95 + uIntegrity * 0.2);

        // 1. Tactile Glass-Like Optical Fresnel Rim & Specular Highlight
        float ndv = clamp(abs(dot(n, v)), 0.0, 1.0);
        float glassFresnel = pow(1.0 - ndv, 2.8);
        vec3 lightDir = normalize(vec3(0.45, 0.78, 0.55));
        float spec = pow(max(0.0, dot(n, normalize(lightDir + v))), 42.0);

        // 2. Rhythmic Geometric-Progression Sacred Standing Waves (6-fold Seed-of-Life + PHI cascade)
        float prog1 = pow(max(0.0, 0.5 + 0.5 * cos(az * 6.0 - t * 1.61803 + el * 3.0)), 4.0);
        float prog2 = pow(max(0.0, 0.5 + 0.5 * cos(el * 12.0 - t * 2.61803 + sin(az * 3.0) * 1.4)), 5.0);
        float seedLattice = pow(
          max(0.0, 0.5 + 0.5 * cos(az * 6.0 + sin(el * 4.0 + t * 0.8)) * cos(el * 6.0 - t * 1.0)),
          3.5
        );

        // 3. Silky Aurora Borealis Holo-Glow Curtains
        float curtain = pow(max(0.0, 0.5 + 0.5 * sin(az * 4.0 + sin(el * 3.0 - t * 0.95) * 1.7 + t * 1.1)), 2.4);
        float colorShift = clamp(0.5 + 0.5 * sin(az * 2.0 + el * 2.5 + t * 0.6), 0.0, 1.0);
        vec3 auroraCol = mix(uSecondary, uPrimary, colorShift);
        auroraCol = mix(auroraCol, uCore, clamp(prog2 * 0.65, 0.0, 0.7));

        vec3 glassBody = auroraCol * (curtain * 0.42 + prog1 * 0.36 + seedLattice * 0.34)
          + mix(auroraCol, uIvory, 0.72) * (glassFresnel * 1.25 + prog2 * 0.45)
          + uIvory * spec * 1.35;

        // Keep center crystal-clear over the pitch-black keyhole while rim & aurora glow richly
        float centerWindow = 0.28 + 0.72 * pow(1.0 - ndv, 1.15);
        vec3 finalCol = glassBody * centerWindow * (0.72 + uCorona * 0.25) * (1.0 + uAudio * 0.35);
        float alpha = clamp(
          (glassFresnel * 0.62 + spec * 0.48 + (curtain * 0.22 + seedLattice * 0.18 + prog2 * 0.16) * centerWindow),
          0.0,
          0.78
        );

        if (alpha < 0.004) discard;
        gl_FragColor = vec4(finalCol, alpha);
      }
    `,
  });
}

/**
 * V9 — Three Solid Interacting Components (Canonical KEY):
 *  1. SOLID DARK KEYHOLE SINGULARITY: Vertically-revolved 3D rounded pitch-black void core
 *  2. SOLID TOROIDAL MAGNETIC SPIRAL STREAMS: 12 sculptural tapered 3D magnetic streams
 *     arching around the sphere and plunging/dissolving directly INTO the keyhole's nothingness
 *  3. SOLID GLASS-LIKE AURORA BOREALIS HOLO-GLOW FIELD: Tactile refractive-glass aurora
 *     field closely encasing the keyhole portal, pulsing in rhythmic geometric progression
 */
function BiophysicalGenomeAssembly({
  palette,
  sing,
  explodeSpread,
  explodeRef,
  audioEnergyRef,
  hot,
  onClickPortal,
  onHoverPortal,
}: Omit<ExtendedEditionProps, "style">) {
  const streamsGroupRef = useRef<THREE.Group | null>(null);
  const glassFieldRef = useRef<THREE.Group | null>(null);
  const innerAuroraRef = useRef<THREE.Mesh | null>(null);
  const genomeIntegrityRef = useRef(0.85);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const onIntegrity = (e: Event) => {
      const detail = (e as CustomEvent<{ score?: number }>).detail;
      if (detail && typeof detail.score === "number" && Number.isFinite(detail.score)) {
        genomeIntegrityRef.current = Math.max(0.15, Math.min(1.0, detail.score > 1 ? detail.score / 100 : detail.score));
      }
    };
    window.addEventListener("kf:genome-integrity", onIntegrity);
    return () => window.removeEventListener("kf:genome-integrity", onIntegrity);
  }, []);

  // Component 2: 12 sculptural tapered 3D toroidal magnetic streams merging INTO the dark keyhole
  const streamGeoms = useMemo(() => {
    const count = 12;
    return Array.from({ length: count }, (_, idx) =>
      buildInfallingToroidalStreamGeometry(idx, count, 1.48, Math.PI * 1.15),
    );
  }, []);

  const primaryStreamMat = useMemo(
    () =>
      createInfallingMagneticStreamMaterial(
        palette.primary,
        palette.core,
        palette.ivory,
        sing.coronaIntensity,
        0,
      ),
    [palette.primary, palette.core, palette.ivory, sing.coronaIntensity],
  );

  const secondaryStreamMat = useMemo(
    () =>
      createInfallingMagneticStreamMaterial(
        palette.secondary,
        palette.primary,
        palette.ivory,
        sing.coronaIntensity,
        Math.PI * 0.65,
      ),
    [palette.secondary, palette.primary, palette.ivory, sing.coronaIntensity],
  );

  // Component 3: Solid glass-like Aurora Borealis holo-glow field around the keyhole portal
  const glassAuroraMat = useMemo(
    () =>
      createGlassAuroraFieldMaterial(
        palette.primary,
        palette.secondary,
        palette.core,
        palette.ivory,
        sing.coronaIntensity,
      ),
    [palette.primary, palette.secondary, palette.core, palette.ivory, sing.coronaIntensity],
  );

  const innerHaloMat = useMemo(
    () =>
      createGlassAuroraFieldMaterial(
        palette.secondary,
        palette.core,
        palette.primary,
        palette.ivory,
        sing.coronaIntensity * 1.1,
      ),
    [palette.secondary, palette.core, palette.primary, palette.ivory, sing.coronaIntensity],
  );

  useFrame((clockState) => {
    const reduced = prefersReducedMotion();
    const t = reduced ? 0.5 : clockState.clock.getElapsedTime();
    const ex = explodeRef.current * explodeSpread;
    const audio = audioEnergyRef.current;
    const integrity = genomeIntegrityRef.current;
    const breath = 1 + Math.sin(t * PHI * 0.85) * 0.02 + audio * 0.075;

    const updateGroupShaders = (grp: THREE.Object3D | null) => {
      if (!grp) return;
      grp.traverse((obj) => {
        if (obj instanceof THREE.Mesh && obj.material instanceof THREE.ShaderMaterial) {
          if (obj.material.uniforms.uTime) obj.material.uniforms.uTime.value = t;
          if (obj.material.uniforms.uAudio) obj.material.uniforms.uAudio.value = audio;
          if (obj.material.uniforms.uIntegrity) obj.material.uniforms.uIntegrity.value = integrity;
        }
      });
    };

    // Component 2: Toroidal magnetic streams smoothly orbiting & flowing into the dark keyhole
    if (streamsGroupRef.current) {
      streamsGroupRef.current.rotation.y = t * 0.22;
      streamsGroupRef.current.rotation.z = Math.sin(t * 0.26) * 0.08;
      streamsGroupRef.current.scale.setScalar(sing.lensingRadius * breath * (1 + ex * 0.36));
      updateGroupShaders(streamsGroupRef.current);
    }

    // Component 3: Glass-Aurora holo-glow field pulsing in rhythmic geometric progression around the keyhole
    if (glassFieldRef.current) {
      glassFieldRef.current.rotation.y = -t * 0.12;
      glassFieldRef.current.rotation.x = Math.sin(t * 0.18) * 0.1;
      glassFieldRef.current.scale.setScalar(sing.lensingRadius * breath * (1 + ex * 0.22));
      updateGroupShaders(glassFieldRef.current);
    }

    if (innerAuroraRef.current) {
      innerAuroraRef.current.rotation.y = t * 0.19;
      innerAuroraRef.current.rotation.z = -t * 0.11;
    }
  });

  return (
    <group>
      {/* COMPONENT 1: SOLID VERTICALLY-REVOLVED 3D DARK KEYHOLE PORTAL SINGULARITY */}
      <RevolvedKeyholeCore
        palette={palette}
        scale={sing.lensingRadius}
        hot={hot}
        onClickPortal={onClickPortal}
        onHoverPortal={onHoverPortal}
      />

      {/* COMPONENT 2: 12 SOLID SCULPTURAL TOROIDAL MAGNETIC STREAMS MERGING INTO THE DARK KEYHOLE */}
      <group ref={streamsGroupRef}>
        {streamGeoms.map((geom, idx) => (
          <mesh
            key={idx}
            geometry={geom}
            material={idx % 2 === 0 ? primaryStreamMat : secondaryStreamMat}
          />
        ))}
      </group>

      {/* COMPONENT 3: SOLID GLASS-LIKE / AURORA BOREALIS HOLO-GLOW FIELD IN RHYTHMIC GEOMETRIC PROGRESSION */}
      <group ref={glassFieldRef}>
        {/* Primary optical-glass aurora containment field closely encasing the keyhole */}
        <mesh material={glassAuroraMat}>
          <sphereGeometry args={[1.08, 64, 64]} />
        </mesh>
        {/* Inner harmonic counter-rotating aurora veil right around the event horizon */}
        <mesh ref={innerAuroraRef} material={innerHaloMat}>
          <sphereGeometry args={[0.84, 48, 48]} />
        </mesh>
      </group>
    </group>
  );
}

/**
 * V10 — Sovereign Celestial Astrolabe & Sacred Runic Instrument:
 * Precision concentric 3D gimbal rings + degree ticks + Vesica Piscis arcs.
 */
function CelestialAstrolabeAssembly({
  palette,
  sing,
  explodeSpread,
  explodeRef,
  audioEnergyRef,
  hot,
  onClickPortal,
  onHoverPortal,
}: Omit<ExtendedEditionProps, "style">) {
  const outerRingRef = useRef<THREE.Group | null>(null);
  const gimbalARef = useRef<THREE.Group | null>(null);
  const gimbalBRef = useRef<THREE.Group | null>(null);
  const vesicaRef = useRef<THREE.Group | null>(null);

  const tickEdges = useMemo(() => {
    const edges: [THREE.Vector3, THREE.Vector3][] = [];
    const count = 48;
    for (let i = 0; i < count; i += 1) {
      const a = (i / count) * Math.PI * 2;
      const major = i % 4 === 0;
      const rIn = major ? 1.46 : 1.52;
      const rOut = 1.62;
      edges.push([
        new THREE.Vector3(Math.cos(a) * rIn, Math.sin(a) * rIn, 0),
        new THREE.Vector3(Math.cos(a) * rOut, Math.sin(a) * rOut, 0),
      ]);
    }
    return edges;
  }, []);

  useFrame((clockState) => {
    const t = prefersReducedMotion() ? 0 : clockState.clock.getElapsedTime();
    const ex = explodeRef.current * explodeSpread;
    const audio = audioEnergyRef.current;

    if (outerRingRef.current) {
      outerRingRef.current.rotation.z = t * 0.08;
      outerRingRef.current.scale.setScalar(sing.lensingRadius * (1 + ex * 0.34 + audio * 0.05));
    }
    if (gimbalARef.current) {
      gimbalARef.current.rotation.y = t * 0.24;
      gimbalARef.current.rotation.x = 0.42 + Math.sin(t * 0.2) * 0.12;
      gimbalARef.current.scale.setScalar(sing.lensingRadius * (1 + ex * 0.26));
    }
    if (gimbalBRef.current) {
      gimbalBRef.current.rotation.x = -t * 0.21;
      gimbalBRef.current.rotation.z = 0.55;
      gimbalBRef.current.scale.setScalar(sing.lensingRadius * (1 + ex * 0.2));
    }
    if (vesicaRef.current) {
      vesicaRef.current.rotation.z = -t * 0.12;
      vesicaRef.current.scale.setScalar(sing.lensingRadius * (1 + ex * 0.14));
    }
  });

  return (
    <group>
      <SculptedKeyholeCore
        palette={palette}
        scale={sing.lensingRadius}
        hot={hot}
        onClickPortal={onClickPortal}
        onHoverPortal={onHoverPortal}
      />

      {/* Outer Graduated Astrolabe Ring with 48 Precision Degree Ticks */}
      <group ref={outerRingRef}>
        <mesh>
          <torusGeometry args={[1.64, 0.012, 12, 128]} />
          <meshStandardMaterial
            color={palette.core}
            emissive={palette.primary}
            emissiveIntensity={1.65}
            metalness={0.6}
            roughness={0.2}
            toneMapped={false}
          />
        </mesh>
        <mesh>
          <torusGeometry args={[1.44, 0.006, 10, 128]} />
          <meshStandardMaterial
            color={palette.secondary}
            emissive={palette.secondary}
            emissiveIntensity={1.55}
            toneMapped={false}
          />
        </mesh>
        <LatticeStruts edges={tickEdges} radius={0.0045} color={palette.ivory} emissiveIntensity={1.7} />
      </group>

      {/* Tilted 3D Gimbal Ring A */}
      <group ref={gimbalARef}>
        <mesh>
          <torusGeometry args={[1.34, 0.01, 12, 128]} />
          <meshStandardMaterial
            color={palette.secondary}
            emissive={palette.secondary}
            emissiveIntensity={1.75}
            toneMapped={false}
          />
        </mesh>
        {[0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2].map((a, i) => (
          <mesh key={i} position={[Math.cos(a) * 1.34, Math.sin(a) * 1.34, 0]}>
            <sphereGeometry args={[0.028, 10, 10]} />
            <meshStandardMaterial
              color={palette.ivory}
              emissive={palette.primary}
              emissiveIntensity={2.5}
              toneMapped={false}
            />
          </mesh>
        ))}
      </group>

      {/* Tilted 3D Gimbal Ring B */}
      <group ref={gimbalBRef}>
        <mesh>
          <torusGeometry args={[1.18, 0.0085, 12, 128]} />
          <meshStandardMaterial
            color={palette.primary}
            emissive={palette.primary}
            emissiveIntensity={1.75}
            toneMapped={false}
          />
        </mesh>
      </group>

      {/* Inner Vesica Piscis Sacred Arcs */}
      <group ref={vesicaRef}>
        <mesh position={[-0.44, 0, 0]}>
          <torusGeometry args={[0.88, 0.0055, 8, 96]} />
          <meshStandardMaterial
            color={palette.core}
            emissive={palette.core}
            emissiveIntensity={1.45}
            transparent
            opacity={0.78}
            toneMapped={false}
          />
        </mesh>
        <mesh position={[0.44, 0, 0]}>
          <torusGeometry args={[0.88, 0.0055, 8, 96]} />
          <meshStandardMaterial
            color={palette.secondary}
            emissive={palette.secondary}
            emissiveIntensity={1.45}
            transparent
            opacity={0.78}
            toneMapped={false}
          />
        </mesh>
      </group>
    </group>
  );
}

/**
 * Builds a single merged BufferGeometry for a true 3D Buckminsterfullerene (Truncated Icosahedron:
 * 12 pentagons + 20 hexagons, 60 vertices, 90 great-circle curved struts) with flared liquid-glass
 * Y-junctions at every vertex. Renders in 1 draw call with zero triangular wireframe sticks!
 */
function buildFullereneLiquidGlassDomeGeometry(radius: number): THREE.BufferGeometry {
  // 1. Exact 12 unit icosahedron vertices
  const icoVerts: THREE.Vector3[] = [];
  const raw: [number, number, number][] = [
    [0, 1, PHI], [0, -1, PHI], [0, 1, -PHI], [0, -1, -PHI],
    [1, PHI, 0], [-1, PHI, 0], [1, -PHI, 0], [-1, -PHI, 0],
    [PHI, 0, 1], [-PHI, 0, 1], [PHI, 0, -1], [-PHI, 0, -1],
  ];
  for (const [x, y, z] of raw) {
    icoVerts.push(new THREE.Vector3(x, y, z).normalize());
  }

  // 2. Exact 60 truncated-icosahedron vertices (trisecting all 30 directed icosahedron edges)
  const c60Verts: THREE.Vector3[] = [];
  for (let i = 0; i < icoVerts.length; i += 1) {
    for (let j = 0; j < icoVerts.length; j += 1) {
      if (i === j) continue;
      if (icoVerts[i].distanceTo(icoVerts[j]) < 1.15) {
        const p = icoVerts[i]
          .clone()
          .multiplyScalar(2 / 3)
          .addScaledVector(icoVerts[j], 1 / 3)
          .normalize()
          .multiplyScalar(radius);
        c60Verts.push(p);
      }
    }
  }

  // 3. Exact 90 equal-length edges of the truncated icosahedron (12 pentagons + 20 hexagons)
  const edges: [THREE.Vector3, THREE.Vector3][] = [];
  const maxEdgeLen = radius * 0.44;
  for (let i = 0; i < c60Verts.length; i += 1) {
    for (let j = i + 1; j < c60Verts.length; j += 1) {
      if (c60Verts[i].distanceTo(c60Verts[j]) < maxEdgeLen) {
        edges.push([c60Verts[i], c60Verts[j]]);
      }
    }
  }

  // 4. Sweep curved great-circle liquid-glass tubes with flared Y-junction ends into 1 merged geometry
  const tubularSegs = 8;
  const radialSegs = 8;
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];

  const P = new THREE.Vector3();
  const T = new THREE.Vector3();
  const N = new THREE.Vector3();
  const B = new THREE.Vector3();
  const nextP = new THREE.Vector3();
  const vNorm = new THREE.Vector3();
  const vPos = new THREE.Vector3();

  let vertexOffset = 0;
  const stride = radialSegs + 1;

  for (const [a, b] of edges) {
    for (let i = 0; i <= tubularSegs; i += 1) {
      const u = i / tubularSegs;
      P.lerpVectors(a, b, u).normalize().multiplyScalar(radius);
      const uNext = Math.min(1, u + 0.02);
      const uPrev = Math.max(0, u - 0.02);
      nextP.lerpVectors(a, b, uNext).normalize().multiplyScalar(radius);
      T.lerpVectors(a, b, uPrev).normalize().multiplyScalar(radius);
      T.subVectors(nextP, T).normalize();

      // Outward spherical normal as frame normal => zero Frenet twist along the dome!
      N.copy(P).normalize();
      B.crossVectors(T, N).normalize();
      N.crossVectors(B, T).normalize();

      // Organic liquid-glass flare at the 3-way hexagonal/pentagonal vertex junctions
      const endFlare = Math.pow(Math.abs(u * 2 - 1), 2.4);
      const rTube = 0.023 + 0.024 * endFlare;

      for (let j = 0; j <= radialSegs; j += 1) {
        const angle = (j / radialSegs) * Math.PI * 2;
        const cosA = Math.cos(angle);
        const sinA = Math.sin(angle);
        vNorm.set(
          cosA * N.x + sinA * B.x,
          cosA * N.y + sinA * B.y,
          cosA * N.z + sinA * B.z,
        ).normalize();
        vPos.copy(P).addScaledVector(vNorm, rTube);
        positions.push(vPos.x, vPos.y, vPos.z);
        normals.push(vNorm.x, vNorm.y, vNorm.z);
      }
    }

    for (let i = 0; i < tubularSegs; i += 1) {
      for (let j = 0; j < radialSegs; j += 1) {
        const i0 = vertexOffset + i * stride + j;
        const i1 = vertexOffset + (i + 1) * stride + j;
        const i2 = vertexOffset + (i + 1) * stride + (j + 1);
        const i3 = vertexOffset + i * stride + (j + 1);
        indices.push(i0, i1, i3);
        indices.push(i1, i2, i3);
      }
    }

    vertexOffset += (tubularSegs + 1) * stride;
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geom.setIndex(indices);
  return geom;
}

/**
 * 3D Volumetric Undulating 5D Dimensional-Wave Shell Shader (NO 2D billboarding!):
 * Concentric flickering 5D standing-wave ribbons hugging the 3D revolved Keyhole Singularity
 * in ultraviolet-gold, sunlit ivory & electric teal, rotatable 360° on all axes.
 */
function create3DDimensionalWaveShellMaterial(
  palette: KeyAvatarPaletteConfig,
  sing: KeyAvatarSingularityConfig,
  layerPhase: number,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uAudio: { value: 0 },
      uPrimary: { value: new THREE.Color(palette.primary) },
      uSecondary: { value: new THREE.Color(palette.secondary) },
      uCore: { value: new THREE.Color(palette.core) },
      uIvory: { value: new THREE.Color(palette.ivory) },
      uMelt: { value: sing.meltAmount },
      uCorona: { value: sing.coronaIntensity },
      uPhase: { value: layerPhase },
    },
    vertexShader: `
      uniform float uTime;
      uniform float uAudio;
      uniform float uMelt;
      uniform float uPhase;
      varying vec3 vLocalPos;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        float t = uTime * (1.0 + uAudio * 1.1);
        vec3 d = normalize(position + vec3(0.0001));
        float az = atan(d.z, d.x);
        float el = asin(clamp(d.y, -1.0, 1.0));
        // True 3D harmonic wave displacement rippling around the 3D keyhole
        float w1 = sin(az * 6.0 + el * 4.0 + t * 2.1 + uPhase) * 0.042 * (0.55 + uMelt);
        float w2 = cos(az * 10.0 - el * 6.0 - t * 2.8 - uPhase) * 0.024 * (0.55 + uMelt);
        vec3 displaced = position + d * (w1 + w2);
        vLocalPos = displaced;
        vec4 mv = modelViewMatrix * vec4(displaced, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uAudio;
      uniform vec3 uPrimary;
      uniform vec3 uSecondary;
      uniform vec3 uCore;
      uniform vec3 uIvory;
      uniform float uCorona;
      uniform float uPhase;
      varying vec3 vLocalPos;
      varying vec3 vNormal;
      varying vec3 vViewDir;

      void main() {
        vec3 d = normalize(vLocalPos + vec3(0.0001));
        float az = atan(d.z, d.x);
        float el = asin(clamp(d.y, -1.0, 1.0));
        float t = uTime * (1.0 + uAudio * 1.2);

        float ndv = clamp(abs(dot(normalize(vNormal), normalize(vViewDir))), 0.0, 1.0);
        // Crystal-clear front sightline over the pitch-black 3D Keyhole Singularity:
        // Waves radiate brightly around the keyhole's silhouette from EVERY 360° angle without covering it!
        float frontClear = smoothstep(0.24, 0.62, 1.0 - ndv);
        float limb = pow(1.0 - ndv, 1.8) * frontClear;
        if (limb < 0.004) discard;

        float rippleA = pow(max(0.0, 0.5 + 0.5 * cos(el * 9.0 + sin(az * 6.0 + t * 2.0 + uPhase) * 1.9 - t * 3.0)), 12.0);
        float rippleB = pow(max(0.0, 0.5 + 0.5 * cos(az * 8.0 - cos(el * 6.0 - t * 1.7) * 1.7 + t * 2.4 + uPhase)), 11.0);
        float flicker = 0.9 + 0.1 * sin(t * 6.0 + az * 3.0 + uPhase);

        vec3 colA = mix(uIvory, uCore, clamp(0.45 + 0.45 * sin(el * 3.0 + t), 0.0, 1.0));
        vec3 colB = mix(uPrimary, uSecondary, clamp(0.5 + 0.5 * sin(az * 2.0 + el * 2.0 + t * 0.9 + uPhase), 0.0, 1.0));
        vec3 col = (colA * rippleA * 1.95 + colB * rippleB * 1.75) * limb * 1.65 * flicker * uCorona;
        float alpha = clamp((rippleA * 0.72 + rippleB * 0.62) * limb * 1.25, 0.0, 0.92);
        if (alpha < 0.004) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

function createTesseractCrystalCageMaterial(
  palette: KeyAvatarPaletteConfig,
  phaseOffset: number,
  opacityMult: number,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uAudio: { value: 0 },
      uPhase: { value: phaseOffset },
      uOpacity: { value: opacityMult },
      uIvory: { value: new THREE.Color(palette.ivory) },
      uDome: { value: new THREE.Color(palette.dome) },
      uPrimary: { value: new THREE.Color(palette.primary) },
      uSecondary: { value: new THREE.Color(palette.secondary) },
    },
    vertexShader: `
      uniform float uTime;
      uniform float uAudio;
      uniform float uPhase;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      varying float vWDepth;

      void main() {
        float t = uTime * (0.52 + uAudio * 0.45);
        // Lift 3D fullerene vertex into 4D (x, y, z, w) and apply true 4D Tesseract XW + YW rotations!
        vec3 p = position;
        float w = sin(length(p.xy) * 1.4 - t * 0.9 + uPhase) * 0.45;

        float axw = sin(t * 0.72 + uPhase) * 0.52;
        float cx = cos(axw), sx = sin(axw);
        float x1 = p.x * cx - w * sx;
        float w1 = p.x * sx + w * cx;

        float ayw = cos(t * 0.56 - uPhase) * 0.46;
        float cy = cos(ayw), sy = sin(ayw);
        float y2 = p.y * cy - w1 * sy;
        float w2 = p.y * sy + w1 * cy;

        // Stereographic 4D -> 3D perspective projection (smooth Tesseract hyper-folding!)
        float proj = 3.6 / (3.6 - clamp(w2, -1.2, 1.2));
        vec3 folded = vec3(x1, y2, p.z) * proj;
        vWDepth = clamp(0.5 + w2 * 0.45, 0.0, 1.0);

        vec4 mv = modelViewMatrix * vec4(folded, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform vec3 uIvory;
      uniform vec3 uDome;
      uniform vec3 uPrimary;
      uniform vec3 uSecondary;
      uniform float uOpacity;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      varying float vWDepth;

      void main() {
        vec3 n = normalize(vNormal);
        vec3 v = normalize(vViewDir);
        float ndv = clamp(abs(dot(n, v)), 0.0, 1.0);

        // Ultra-transparent, whisper-thin diamond-polished crystal glass with brand prismatic edge dispersion
        float fresnel = pow(1.0 - ndv, 4.4);
        float razorPolish = pow(1.0 - ndv, 12.0);
        vec3 prism = mix(uSecondary, uPrimary, vWDepth);
        vec3 col = mix(uDome, uIvory, clamp(fresnel * 0.65 + razorPolish, 0.0, 1.0)) * (fresnel * 0.58 + razorPolish * 1.15)
          + prism * fresnel * 0.42;

        // Whisper-transparent crystal body (0.012) so the deep black-hole keyhole & brand 5D rift stay crystal clear
        float alpha = clamp((0.012 + fresnel * 0.24 + razorPolish * 0.34) * uOpacity, 0.0, 0.44);
        if (alpha < 0.003) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

/**
 * P1 — Crystal Geodesic 5D Rift (True 360° 3D Edition):
 *  - Center: Vertically-revolved 3D rounded pitch-black Keyhole Singularity (zero billboarding!)
 *  - Inner 5D Field: 3 nested 3D undulating ultraviolet-gold, ivory & electric-teal wave shells
 *  - Central Spheroid: Pristine refractive optical-glass crystal sphere
 *  - Outer Dome: True 90-edge Hexagonal/Pentagonal Buckminsterfullerene curved liquid-glass cage
 *  - Outer Motes: 6 symmetrical floating starlight points
 */
function CrystalGeodesicRiftAssembly({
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
function SigilDiamondSealAssembly({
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
function createOmniscientEyeIrisMaterial(
  palette: KeyAvatarPaletteConfig,
  sing: KeyAvatarSingularityConfig,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: true,
    side: THREE.FrontSide,
    uniforms: {
      uTime: { value: 0 },
      uAudio: { value: 0 },
      uBlink: { value: 0 },
      uDilation: { value: 1.0 },
      uGaze: { value: new THREE.Vector2(0, 0) },
      uPrimary: { value: new THREE.Color(palette.primary) },
      uSecondary: { value: new THREE.Color(palette.secondary) },
      uCore: { value: new THREE.Color(palette.core) },
      uIvory: { value: new THREE.Color(palette.ivory) },
      uCorona: { value: sing.coronaIntensity },
    },
    vertexShader: `
      varying vec3 vViewNormal;
      varying vec3 vViewDir;
      varying vec3 vWorldPos;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vViewNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mv.xyz);
        vWorldPos = (modelMatrix * vec4(position, 1.0)).xyz;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uAudio;
      uniform float uBlink;
      uniform float uDilation;
      uniform vec2 uGaze;
      uniform vec3 uPrimary;
      uniform vec3 uSecondary;
      uniform vec3 uCore;
      uniform vec3 uIvory;
      uniform float uCorona;
      varying vec3 vViewNormal;
      varying vec3 vViewDir;
      varying vec3 vWorldPos;

      float smin(float a, float b, float k) {
        float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
        return mix(b, a, h) - k * h * (1.0 - h);
      }

      float sdTrapezoid(vec2 p, float r1, float r2, float he) {
        vec2 k1 = vec2(r2, he);
        vec2 k2 = vec2(r2 - r1, 2.0 * he);
        p.x = abs(p.x);
        vec2 ca = vec2(p.x - min(p.x, (p.y < 0.0) ? r1 : r2), abs(p.y) - he);
        vec2 cb = p - k1 + k2 * clamp(dot(k1 - p, k2) / dot(k2, k2), 0.0, 1.0);
        float s = (cb.x < 0.0 && ca.y < 0.0) ? -1.0 : 1.0;
        return s * sqrt(min(dot(ca, ca), dot(cb, cb)));
      }

      float sdKeyhole(vec2 p) {
        vec2 q = p / uDilation;
        float head = length(q - vec2(0.0, 0.13)) - 0.165;
        float stem = sdTrapezoid(q - vec2(0.0, -0.145), 0.12, 0.065, 0.21);
        return smin(head, stem, 0.032) * uDilation;
      }

      void main() {
        vec3 n = normalize(vViewNormal);
        vec3 v = normalize(vViewDir);
        float ndv = clamp(dot(n, v), 0.0, 1.0);
        float t = uTime * (1.0 + uAudio * 1.15);

        // True 3D corneal refraction vector (creates real 3D recessed depth inside the curved eyeball!)
        vec3 refr = refract(-v, n, 0.74);

        // Apply smooth 3D gaze shift across the curved eyeball surface
        vec2 irisUv = (n.xy - uGaze * 0.42) * 1.08 + refr.xy * 0.14;
        // Keyhole pupil sits deeper inside the eye than the iris for unmistakable 3D parallax!
        vec2 pupilUv = (n.xy - uGaze * 0.48) * 1.08 + refr.xy * 0.28;

        float rIris = length(irisUv);
        float angle = atan(irisUv.y, irisUv.x);

        // 1. Curved 3D Vesica-Piscis Eyelids wrapping smoothly over the 3D sphere
        float openHeight = mix(0.76, 0.012, clamp(uBlink, 0.0, 1.0));
        float arch = max(0.0, openHeight * (1.0 - clamp(n.x * n.x * 1.08, 0.0, 1.0)));
        float lidDist = abs(n.y) - arch;
        float insideEye = 1.0 - smoothstep(-0.018, 0.018, lidDist);
        float lidRim = exp(-abs(lidDist) * 46.0) * smoothstep(0.99, 0.65, abs(n.x));

        // 2. Deep Recessed Pitch-Black Keyhole Pupil (#000000 void)
        float dKey = sdKeyhole(pupilUv);
        float inPupil = 1.0 - smoothstep(-0.008, 0.008, dKey);
        float pupilRim = exp(-abs(dKey) * 82.0) * 1.35;

        // 3. Radially Striated Living 3D Brand Iris (Solar Amber collarette -> Gold -> Electric Teal)
        float irisMask = smoothstep(0.0, 0.032, dKey) * (1.0 - smoothstep(0.68, 0.84, rIris));
        float f1 = pow(max(0.0, 0.5 + 0.5 * sin(angle * 36.0 + sin(rIris * 16.0 - t * 2.2) * 1.5)), 2.2);
        float f2 = pow(max(0.0, 0.5 + 0.5 * cos(angle * 60.0 - rIris * 22.0 + t * 1.6)), 3.0);
        float collarette = exp(-pow((rIris - 0.36) * 11.0, 2.0));
        float limbalRing = exp(-pow((rIris - 0.74) * 15.0, 2.0));

        // 3D spherical depth shading on the curved iris (brightest in front, curving smoothly into shadow at limbs)
        float sphereShade = 0.42 + 0.58 * pow(ndv, 0.65);

        vec3 irisCol = mix(uPrimary, uCore, clamp(collarette * 0.8 + f1 * 0.35, 0.0, 1.0));
        irisCol = mix(irisCol, uSecondary, smoothstep(0.32, 0.7, rIris));
        irisCol *= (0.42 + f1 * 0.88 + f2 * 0.55 + collarette * 0.68) * sphereShade;
        irisCol += uIvory * pupilRim * 1.2 + uSecondary * limbalRing * 0.8;

        // 4. Curved 3D Optical Cornea Fresnel Rim (crystal-clear curved sphere in deep space!)
        float corneaFresnel = pow(1.0 - ndv, 4.4);
        vec3 corneaRim = mix(uSecondary, uIvory, 0.65) * corneaFresnel * 0.75;

        // 5. Dark obsidian eyelid surface when closed + glowing Vesica-Piscis lash-rim
        vec3 eyeInterior = mix(irisCol * irisMask, vec3(0.0), inPupil);
        vec3 lidGlow = mix(uPrimary, uIvory, 0.62) * lidRim * (0.95 + uBlink * 0.85);
        vec3 closedLid = vec3(0.008, 0.008, 0.012) + corneaRim * 0.45;

        vec3 finalCol = mix(closedLid, eyeInterior, insideEye) + lidGlow + corneaRim;
        finalCol *= (0.8 + uCorona * 0.2);

        // Smooth silhouette edge on the 3D eyeball
        float edgeAlpha = smoothstep(0.0, 0.12, ndv);
        gl_FragColor = vec4(finalCol, clamp(edgeAlpha, 0.0, 1.0));
      }
    `,
  });
}

/**
 * Omniscient 3D Eye-Keyhole Assembly (100% True 3D Omnidirectional — ZERO 2D planes!):
 *  - Center: True 3D curved spherical Eye with recessed 3D optical-parallax Keyhole Pupil,
 *    living radial brand Iris, curved 3D Vesica-Piscis blink, and smooth omnidirectional gaze tracking
 *  - Middle: 3D crisp breathing brand 5D standing-wave shells
 *  - Outer: Whisper-transparent, diamond-polished 4D Tesseract-folding Buckminsterfullerene crystal dome
 */
function OmniscientEyeKeyholeAssembly({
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
 * Ephemeral Celestial Halo Filament Shader:
 * Gossamer-thin shimmering starlight bands travelling along wide, serene celestial
 * rings with pure deep-space negative space and subtle golden-teal aurora dispersion.
 */
function createCelestialHaloMaterial(
  colorA: string,
  colorB: string,
  ivoryColor: string,
  coronaIntensity: number,
  phaseOffset: number,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uAudio: { value: 0 },
      uColorA: { value: new THREE.Color(colorA) },
      uColorB: { value: new THREE.Color(colorB) },
      uIvory: { value: new THREE.Color(ivoryColor) },
      uCorona: { value: coronaIntensity },
      uPhase: { value: phaseOffset },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uAudio;
      uniform vec3 uColorA;
      uniform vec3 uColorB;
      uniform vec3 uIvory;
      uniform float uCorona;
      uniform float uPhase;
      varying vec2 vUv;

      void main() {
        float t = uTime * (0.7 + uAudio * 0.9);
        // Travelling starlight crests gliding majestically around the halo
        float crest1 = pow(max(0.0, 0.5 + 0.5 * sin(vUv.x * 12.5663 - t * 1.8 + uPhase)), 7.0);
        float crest2 = pow(max(0.0, 0.5 + 0.5 * cos(vUv.x * 6.28318 + t * 1.1 - uPhase)), 4.0);
        float hue = clamp(0.5 + 0.5 * sin(vUv.x * 6.28318 + t * 0.45 + uPhase), 0.0, 1.0);
        vec3 base = mix(uColorA, uColorB, hue);
        vec3 col = mix(base, uIvory, clamp(crest1 * 0.82, 0.0, 0.92))
          * (0.45 + crest1 * 1.45 + crest2 * 0.45)
          * (0.68 + uCorona * 0.28);
        float alpha = clamp(0.28 + crest1 * 0.65 + crest2 * 0.22, 0.0, 0.95);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

/**
 * Celestial 5D Majesty (Ephemeral Edition):
 *  - Center: Vertically-revolved 3D pitch-black Keyhole Singularity with hairline starlight corona
 *  - 5D Core: Real 32-vertex, 80-edge gossamer 5D Penteract hyper-folding through XW/YV/ZV/WV planes
 *  - Majesty: 3 wide, serene golden-ratio celestial halo rings gliding with starlight crests
 *  - Celestial Field: 160 twinkling stardust motes orbiting in Fibonacci harmonic shells + whisper-soft mist
 */
function Celestial5DMajestyAssembly({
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
 * Sentient 3D Cortical Brain Hemisphere Shader:
 * Displaces a high-res sphere into authentic organic gyri/sulci brain folds while
 * firing cascading Solar-Amber, Unlock-Gold & Electric-Teal neural action potentials
 * across the translucent cosmic cortex.
 */
function createSentientBrainMaterial(
  palette: KeyAvatarPaletteConfig,
  coronaIntensity: number,
  hemiSign: number,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: true,
    uniforms: {
      uTime: { value: 0 },
      uAudio: { value: 0 },
      uHemi: { value: hemiSign },
      uPrimary: { value: new THREE.Color(palette.primary) },
      uSecondary: { value: new THREE.Color(palette.secondary) },
      uCore: { value: new THREE.Color(palette.core) },
      uIvory: { value: new THREE.Color(palette.ivory) },
      uCorona: { value: coronaIntensity },
    },
    vertexShader: `
      uniform float uTime;
      uniform float uAudio;
      uniform float uHemi;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      varying vec3 vLocalPos;
      varying float vFold;

      float gyriPattern(vec3 p) {
        float g1 = sin(p.x * 11.5 + sin(p.y * 8.0 + p.z * 7.0) * 1.4);
        float g2 = cos(p.y * 13.0 + cos(p.z * 9.5 - p.x * 6.5) * 1.3);
        float g3 = sin(p.z * 12.0 - sin(p.x * 9.0 + p.y * 7.5) * 1.2);
        return (g1 + g2 + g3) / 3.0;
      }

      void main() {
        vec3 p = position;
        // Organic cerebral hemisphere shaping: cohesive symmetrical brain tightly hugging the Pineal Keyhole
        p.x *= 0.96;
        p.y *= 1.04;
        p.z *= 1.12;
        if (p.x * uHemi < 0.0) {
          p.x *= 0.42;
        }
        float fold = gyriPattern(p * 1.55);
        vFold = fold;
        float breath = 1.0 + sin(uTime * 1.4 + uHemi) * 0.015 + uAudio * 0.05;
        vec3 displaced = (p + normalize(position + vec3(0.0001)) * fold * 0.048) * breath;
        vLocalPos = displaced;

        vec4 mv = modelViewMatrix * vec4(displaced, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uAudio;
      uniform vec3 uPrimary;
      uniform vec3 uSecondary;
      uniform vec3 uCore;
      uniform vec3 uIvory;
      uniform float uCorona;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      varying vec3 vLocalPos;
      varying float vFold;

      void main() {
        vec3 n = normalize(vNormal);
        vec3 v = normalize(vViewDir);
        float ndv = clamp(abs(dot(n, v)), 0.0, 1.0);
        float t = uTime * (1.2 + uAudio * 1.5);

        // Translucent cosmic-crystal cortex shading with crisp gyri crests & deep sulci valleys
        float fresnel = pow(1.0 - ndv, 2.6);
        float crest = smoothstep(-0.35, 0.55, vFold);
        float sulcus = 1.0 - smoothstep(-0.55, -0.05, vFold);

        // Cascading sentient neural action-potentials racing along the sulci & gyri!
        float waveA = pow(max(0.0, 0.5 + 0.5 * sin(vLocalPos.y * 14.0 - t * 3.2 + vLocalPos.z * 9.0)), 8.0);
        float waveB = pow(max(0.0, 0.5 + 0.5 * cos(vLocalPos.x * 16.0 + t * 2.4 - vLocalPos.y * 10.0)), 7.0);
        float spark = (waveA * 1.3 + waveB * 0.9) * (0.45 + sulcus * 1.25);

        vec3 baseCortex = mix(vec3(0.03, 0.07, 0.11), uSecondary * 0.55, crest * 0.72 + fresnel * 0.5);
        vec3 neuralFire = mix(uPrimary, uCore, clamp(waveA, 0.0, 1.0)) * spark * 1.65
          + uIvory * pow(spark, 2.2) * 0.85;
        vec3 rimGlow = mix(uSecondary, uIvory, 0.65) * fresnel * 0.95;

        vec3 col = (baseCortex + neuralFire + rimGlow) * (0.76 + uCorona * 0.24);
        float alpha = clamp(0.72 + fresnel * 0.24 + spark * 0.18, 0.0, 0.96);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

/**
 * Sacred Sentient Brain-Key Encapsulated by a 3D Lotus of Life:
 *  - Bow: Two 3D sculpted sentient neural Brain hemispheres firing cascading brand synapses,
 *    cradling a dark 3D Pineal Keyhole Singularity right at the corpus-callosum center
 *  - Shaft & Wards: Precision dark-obsidian & brushed liquid-gold sacred key shaft with
 *    symmetrical stepped geometric key-teeth and glowing Electric-Teal circuit inlays
 *  - Encapsulation: 18 gossamer 3D Horn-Torus / Lotus-of-Life petal arcs + 12 star-nodes
 */
function SentientBrainKeyLotusAssembly({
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

export function isExtendedEditionStyle(
  style: KeyAvatarRenderStyle,
): style is ExtendedEditionProps["style"] {
  return (
    style === "sentient-brain-key-lotus" ||
    style === "celestial-5d-majesty" ||
    style === "omniscient-eye-keyhole" ||
    style === "crystal-geodesic-rift" ||
    style === "sigil-diamond-seal" ||
    style === "sri-meru-yantra" ||
    style === "vector-equilibrium-64" ||
    style === "metatron-platonic" ||
    style === "biophysical-genome" ||
    style === "celestial-astrolabe"
  );
}

export function KeyExtendedEditionAssembly(props: ExtendedEditionProps) {
  switch (props.style) {
    case "sentient-brain-key-lotus":
      return <SentientBrainKeyLotusAssembly {...props} />;
    case "celestial-5d-majesty":
      return <Celestial5DMajestyAssembly {...props} />;
    case "omniscient-eye-keyhole":
      return <OmniscientEyeKeyholeAssembly {...props} />;
    case "crystal-geodesic-rift":
      return <CrystalGeodesicRiftAssembly {...props} />;
    case "sigil-diamond-seal":
      return <SigilDiamondSealAssembly {...props} />;
    case "sri-meru-yantra":
      return <SriMeruYantraAssembly {...props} />;
    case "vector-equilibrium-64":
      return <VectorEquilibrium64Assembly {...props} />;
    case "metatron-platonic":
      return <MetatronPlatonicAssembly {...props} />;
    case "biophysical-genome":
      return <BiophysicalGenomeAssembly {...props} />;
    case "celestial-astrolabe":
      return <CelestialAstrolabeAssembly {...props} />;
  }
}

export {
  SculptedKeyholeCore,
  LatticeStruts,
  buildRevolvedKeyholeGeometry,
  buildInfallingToroidalStreamGeometry,
  createInfallingMagneticStreamMaterial,
  createGlassAuroraFieldMaterial,
  buildFullereneLiquidGlassDomeGeometry,
  create3DDimensionalWaveShellMaterial,
  createTesseractCrystalCageMaterial,
  createOmniscientEyeIrisMaterial,
  createCelestialHaloMaterial,
  createSentientBrainMaterial,
};
