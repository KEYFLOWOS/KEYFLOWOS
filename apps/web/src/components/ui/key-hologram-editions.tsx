"use client";

import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { fireSensory } from "@/lib/sensory/sensory-engine";
import type {
  KeyAvatarPaletteConfig,
  KeyAvatarRenderStyle,
  KeyAvatarSingularityConfig,
} from "@/lib/key-avatar/key-avatar-config";
import {
  PHI,
  cuboctahedralSpherePositions,
  fibonacciSphereOffsets,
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
    | "sri-meru-yantra"
    | "vector-equilibrium-64"
    | "metatron-platonic"
    | "biophysical-genome"
    | "celestial-astrolabe";
  palette: KeyAvatarPaletteConfig;
  sing: KeyAvatarSingularityConfig;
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
function RevolvedKeyholeCore({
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
  const geom = useMemo(() => buildRevolvedKeyholeGeometry(), []);
  const rimMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: {
          uIvory: { value: new THREE.Color(palette.ivory) },
          uPrimary: { value: new THREE.Color(palette.primary) },
          uSecondary: { value: new THREE.Color(palette.secondary) },
          uBoost: { value: hot ? 1.35 : 1.0 },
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
          varying vec3 vNormal;
          varying vec3 vViewDir;
          void main() {
            float ndv = clamp(abs(dot(normalize(vNormal), normalize(vViewDir))), 0.0, 1.0);
            // Pitch-black #000000 interior + razor-sharp sunlit-ivory/aurora event-horizon rim
            float sharpRim = pow(1.0 - ndv, 3.2);
            float outerRim = pow(1.0 - ndv, 6.0);
            vec3 rimCol = mix(uPrimary, uIvory, clamp(sharpRim * 1.2, 0.0, 1.0)) * sharpRim * 1.65
              + mix(uSecondary, uIvory, 0.55) * outerRim * 1.35;
            gl_FragColor = vec4(rimCol * uBoost, 1.0);
          }
        `,
      }),
    [palette.ivory, palette.primary, palette.secondary, hot],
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
 * Ethereal Aurora Borealis Magnetic Field Curtain Shader:
 * Wraps the DNA + Seed-of-Life avatar in silky, shimmering, vertically undulating
 * aurora borealis ribbons in Electric Teal, Solar Amber, Unlock Gold & Sunlit Ivory —
 * zero hard glass-globe silhouette, pure floating ethereal luminescence.
 */
function createAuroraMagneticFieldMaterial(
  primaryColor: string,
  secondaryColor: string,
  coreColor: string,
  ivoryColor: string,
  coronaIntensity: number,
  opacityScale = 1.0,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uAudio: { value: 0 },
      uPrimary: { value: new THREE.Color(primaryColor) },
      uSecondary: { value: new THREE.Color(secondaryColor) },
      uCore: { value: new THREE.Color(coreColor) },
      uIvory: { value: new THREE.Color(ivoryColor) },
      uCorona: { value: coronaIntensity },
      uOpacity: { value: opacityScale },
    },
    vertexShader: `
      uniform float uTime;
      uniform float uAudio;
      varying vec3 vLocalPos;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        float t = uTime * (0.75 + uAudio * 0.6);
        vec3 nPos = normalize(position + vec3(0.0001));
        // Gentle magnetic-curtain undulation
        float sway = sin(atan(nPos.z, nPos.x) * 4.0 + t * 1.3 + nPos.y * 3.5) * 0.045
          + cos(atan(nPos.z, nPos.x) * 6.0 - t * 1.1 - nPos.y * 4.2) * 0.025;
        vec3 displaced = position + nPos * sway;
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
      uniform float uOpacity;
      varying vec3 vLocalPos;
      varying vec3 vNormal;
      varying vec3 vViewDir;

      void main() {
        vec3 d = normalize(vLocalPos + vec3(0.0001));
        float az = atan(d.z, d.x);
        float el = asin(clamp(d.y, -1.0, 1.0));
        float t = uTime * (0.85 + uAudio * 0.9);

        // Silky vertical aurora borealis magnetic curtains drifting & rippling pole-to-pole
        float fold1 = sin(az * 5.0 + sin(el * 3.0 + t * 0.9) * 1.6 + t * 1.2);
        float fold2 = cos(az * 8.0 - sin(el * 4.0 - t * 1.1) * 1.3 - t * 0.85);
        float curtainA = pow(max(0.0, 0.5 + 0.5 * sin(az * 6.0 + fold1 * 1.45 - t * 1.35)), 3.2);
        float curtainB = pow(max(0.0, 0.5 + 0.5 * cos(az * 9.0 + fold2 * 1.2 + el * 2.5 + t * 1.05)), 4.0);

        // Soft polar magnetic-field arch envelope (strongest in silky mid-bands, soft fade at poles & silhouette)
        float bandEnv = cos(el * 1.15);
        bandEnv = smoothstep(0.0, 0.85, max(0.0, bandEnv));

        // Soft volumetric edge falloff so there is NEVER a hard glass-globe rim
        float ndv = abs(dot(normalize(vNormal), normalize(vViewDir)));
        float softVol = smoothstep(0.04, 0.42, ndv) * (1.0 - smoothstep(0.55, 0.98, ndv) * 0.65);

        // Ethereal Aurora Borealis brand spectrum: Electric Teal curtains + Solar Amber/Gold shimmer + Ivory crests
        float colorPhase = clamp(0.5 + 0.5 * sin(az * 2.0 + el * 2.4 + t * 0.55 + fold1 * 0.6), 0.0, 1.0);
        vec3 auroraCol = mix(uSecondary, uPrimary, colorPhase);
        auroraCol = mix(auroraCol, uCore, clamp(curtainB * 0.55, 0.0, 0.7));
        auroraCol = mix(auroraCol, uIvory, clamp(curtainA * curtainB * 0.5, 0.0, 0.55));

        float intensity = (curtainA * 0.62 + curtainB * 0.48 + 0.08) * bandEnv * softVol;
        vec3 finalCol = auroraCol * intensity * (0.72 + uCorona * 0.28) * (1.0 + uAudio * 0.45);
        float alpha = clamp(intensity * 0.52 * uOpacity, 0.0, 0.56);

        if (alpha < 0.003) discard;
        gl_FragColor = vec4(finalCol, alpha);
      }
    `,
  });
}

/**
 * Bioluminescent Synaptic-Pulse Filament Shader for V9 DNA strands & neural arcs.
 * Sends crisp travelling synaptic light bursts racing along each 3D curve,
 * modulated live by voice/TTS amplitude and Business Genome integrity.
 */
function createBioluminescentPulseMaterial(
  colorA: string,
  colorB: string,
  ivoryColor: string,
  coronaIntensity: number,
  baseOpacity = 0.88,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uAudio: { value: 0 },
      uIntegrity: { value: 0.85 },
      uColorA: { value: new THREE.Color(colorA) },
      uColorB: { value: new THREE.Color(colorB) },
      uIvory: { value: new THREE.Color(ivoryColor) },
      uCorona: { value: coronaIntensity },
      uBaseOpacity: { value: baseOpacity },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vPos;
      void main() {
        vUv = uv;
        vPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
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
      uniform float uBaseOpacity;
      varying vec2 vUv;
      varying vec3 vPos;

      void main() {
        float speed = 1.0 + uAudio * 1.4 + uIntegrity * 0.35;
        float t = uTime * speed;
        // Travelling synaptic action-potential spikes along the DNA / neural strand
        float spikeA = pow(max(0.0, 0.5 + 0.5 * sin(vUv.x * 25.1327 - t * 3.6 + vPos.y * 2.4)), 9.0);
        float spikeB = pow(max(0.0, 0.5 + 0.5 * cos(vUv.x * 12.5663 + t * 2.2 - vPos.x * 2.4)), 6.0);
        float grad = clamp(0.5 + 0.5 * sin(vUv.x * 6.28318 + t * 0.7), 0.0, 1.0);
        vec3 base = mix(uColorA, uColorB, grad);
        vec3 col = mix(base, uIvory, clamp(spikeA * (0.75 + uAudio * 0.25), 0.0, 0.92))
          * (0.62 + spikeA * (1.25 + uAudio * 0.8) + spikeB * 0.42)
          * (0.65 + uCorona * 0.3);
        float alpha = clamp((uBaseOpacity * 0.58) + spikeA * 0.45 + spikeB * 0.18, 0.0, 0.98);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

/**
 * V9 — Canonical Biophysical Living Genome & Neural-Endocrine Spirit Orb:
 *  - Omnidirectional dual-axis 3D pitch-black Keyhole Singularity with sunlit-ivory rim
 *  - 3 interlocking toroidal double-helix DNA rings (braided Solar Amber & Electric Teal + Unlock Gold rungs)
 *  - Fine bioluminescent spherical neural-synapse web with travelling synaptic bursts & 48 star-point nodes
 *  - Full living physiology: PHI idle breathing, voice/TTS firing spikes, & live kf:genome-integrity coupling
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
  const dnaRing0Ref = useRef<THREE.Group | null>(null);
  const dnaRing1Ref = useRef<THREE.Group | null>(null);
  const dnaRing2Ref = useRef<THREE.Group | null>(null);
  const seedFieldRef = useRef<THREE.Group | null>(null);
  const auroraGroupRef = useRef<THREE.Group | null>(null);
  const neuralWebRef = useRef<THREE.Group | null>(null);
  const synapseInstRef = useRef<THREE.InstancedMesh | null>(null);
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

  const { strandA, strandB, rungs, neuralArcs, synapsePositions, seedRings } = useMemo(() => {
    const R = 1.24;
    const r = 0.21;
    const twists = 10;
    const segs = 180;
    const ptsA: THREE.Vector3[] = [];
    const ptsB: THREE.Vector3[] = [];
    const rungEdges: [THREE.Vector3, THREE.Vector3][] = [];

    for (let i = 0; i < segs; i += 1) {
      const u = (i / segs) * Math.PI * 2;
      const vA = u * twists;
      const vB = vA + Math.PI;
      const pA = new THREE.Vector3(
        (R + r * Math.cos(vA)) * Math.cos(u),
        (R + r * Math.cos(vA)) * Math.sin(u),
        r * Math.sin(vA),
      );
      const pB = new THREE.Vector3(
        (R + r * Math.cos(vB)) * Math.cos(u),
        (R + r * Math.cos(vB)) * Math.sin(u),
        r * Math.sin(vB),
      );
      ptsA.push(pA);
      ptsB.push(pB);
      if (i % 5 === 0) {
        rungEdges.push([pA, pB]);
      }
    }

    const curveA = new THREE.CatmullRomCurve3(ptsA, true, "centripetal");
    const curveB = new THREE.CatmullRomCurve3(ptsB, true, "centripetal");

    // 10 delicate hairline spherical neural-synapse arcs weaving around the DNA sphere
    const arcs: THREE.TubeGeometry[] = [];
    for (let k = 0; k < 10; k += 1) {
      const tilt = (k / 10) * Math.PI;
      const az = k * PHI * Math.PI;
      const arcPts: THREE.Vector3[] = [];
      for (let s = 0; s < 48; s += 1) {
        const a = (s / 48) * Math.PI * 2;
        const rad = 1.44 + Math.sin(a * 3 + k) * 0.08;
        const v = new THREE.Vector3(Math.cos(a) * rad, Math.sin(a) * rad, 0);
        v.applyEuler(new THREE.Euler(tilt, az, k * 0.4));
        arcPts.push(v);
      }
      arcs.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(arcPts, true), 64, 0.0032, 5, true));
    }

    // 12 equidistant 3D Spherical Seed-of-Life magnetic-field rings
    const zAxis = new THREE.Vector3(0, 0, 1);
    const seedList = cuboctahedralSpherePositions(0.74).map(([x, y, z]) => {
      const pos = new THREE.Vector3(x, y, z);
      const dir = pos.clone().normalize();
      const q = new THREE.Quaternion().setFromUnitVectors(zAxis, dir);
      return { pos, q };
    });

    // 48 sparkling Fibonacci-sphere synaptic star-nodes
    const synPts = fibonacciSphereOffsets(48, 1.46).map(([x, y, z]) => new THREE.Vector3(x, y, z));

    return {
      strandA: new THREE.TubeGeometry(curveA, 180, 0.0082, 7, true),
      strandB: new THREE.TubeGeometry(curveB, 180, 0.0082, 7, true),
      rungs: rungEdges,
      neuralArcs: arcs,
      synapsePositions: synPts,
      seedRings: seedList,
    };
  }, []);

  const amberStrandMat = useMemo(
    () => createBioluminescentPulseMaterial(palette.primary, palette.core, palette.ivory, sing.coronaIntensity, 0.94),
    [palette.primary, palette.core, palette.ivory, sing.coronaIntensity],
  );
  const tealStrandMat = useMemo(
    () => createBioluminescentPulseMaterial(palette.secondary, palette.ivory, palette.ivory, sing.coronaIntensity, 0.94),
    [palette.secondary, palette.ivory, sing.coronaIntensity],
  );
  const neuralArcMat = useMemo(
    () =>
      createBioluminescentPulseMaterial(
        palette.secondary,
        palette.primary,
        palette.ivory,
        sing.coronaIntensity * 0.85,
        0.58,
      ),
    [palette.secondary, palette.primary, palette.ivory, sing.coronaIntensity],
  );
  const seedRingMat = useMemo(
    () =>
      createBioluminescentPulseMaterial(
        palette.secondary,
        palette.core,
        palette.ivory,
        sing.coronaIntensity * 0.9,
        0.64,
      ),
    [palette.secondary, palette.core, palette.ivory, sing.coronaIntensity],
  );
  const auroraOuterMat = useMemo(
    () =>
      createAuroraMagneticFieldMaterial(
        palette.primary,
        palette.secondary,
        palette.core,
        palette.ivory,
        sing.coronaIntensity,
        1.0,
      ),
    [palette.primary, palette.secondary, palette.core, palette.ivory, sing.coronaIntensity],
  );
  const auroraInnerMat = useMemo(
    () =>
      createAuroraMagneticFieldMaterial(
        palette.secondary,
        palette.core,
        palette.primary,
        palette.ivory,
        sing.coronaIntensity,
        0.82,
      ),
    [palette.secondary, palette.core, palette.primary, palette.ivory, sing.coronaIntensity],
  );

  const dummy = useMemo(() => new THREE.Object3D(), []);

  useFrame((clockState) => {
    const reduced = prefersReducedMotion();
    const t = reduced ? 0.5 : clockState.clock.getElapsedTime();
    const ex = explodeRef.current * explodeSpread;
    const audio = audioEnergyRef.current;
    const integrity = genomeIntegrityRef.current;
    const breath = 1 + Math.sin(t * PHI * 0.9) * 0.022 + audio * 0.085;

    const updateGroupShaders = (grp: THREE.Group | null) => {
      if (!grp) return;
      grp.traverse((obj) => {
        if (obj instanceof THREE.Mesh && obj.material instanceof THREE.ShaderMaterial) {
          if (obj.material.uniforms.uTime) obj.material.uniforms.uTime.value = t;
          if (obj.material.uniforms.uAudio) obj.material.uniforms.uAudio.value = audio;
          if (obj.material.uniforms.uIntegrity) obj.material.uniforms.uIntegrity.value = integrity;
        }
      });
    };
    updateGroupShaders(dnaRing0Ref.current);
    updateGroupShaders(seedFieldRef.current);
    updateGroupShaders(neuralWebRef.current);
    updateGroupShaders(auroraGroupRef.current);

    // 3 interlocking spherical DNA helices — unfurl into concentric inspection layers on Exploded View!
    if (dnaRing0Ref.current) {
      dnaRing0Ref.current.rotation.z = t * 0.14;
      dnaRing0Ref.current.rotation.y = Math.sin(t * 0.2) * 0.18;
      dnaRing0Ref.current.scale.setScalar(sing.lensingRadius * breath * (1 + ex * 0.22));
    }
    if (dnaRing1Ref.current) {
      dnaRing1Ref.current.rotation.x = Math.PI / 3 + t * 0.11;
      dnaRing1Ref.current.rotation.y = Math.PI / 3 - t * 0.09;
      dnaRing1Ref.current.scale.setScalar(sing.lensingRadius * breath * (0.94 + ex * 0.42));
    }
    if (dnaRing2Ref.current) {
      dnaRing2Ref.current.rotation.x = -Math.PI / 3 - t * 0.1;
      dnaRing2Ref.current.rotation.y = -Math.PI / 3 + t * 0.12;
      dnaRing2Ref.current.scale.setScalar(sing.lensingRadius * breath * (0.94 + ex * 0.6));
    }

    // 3D Spherical Seed-of-Life magnetic lattice gently counter-rotating
    if (seedFieldRef.current) {
      seedFieldRef.current.rotation.y = -t * 0.1;
      seedFieldRef.current.rotation.x = Math.sin(t * 0.16) * 0.14;
      seedFieldRef.current.scale.setScalar(sing.lensingRadius * breath * (1 + ex * 0.36));
    }

    // Ethereal Aurora Borealis magnetic curtains drifting around the entire avatar
    if (auroraGroupRef.current) {
      auroraGroupRef.current.rotation.y = t * 0.065;
      auroraGroupRef.current.scale.setScalar(sing.lensingRadius * breath * (1 + ex * 0.48));
    }

    if (neuralWebRef.current) {
      neuralWebRef.current.rotation.y = -t * 0.08;
      neuralWebRef.current.rotation.z = t * 0.05;
      neuralWebRef.current.scale.setScalar(sing.lensingRadius * breath * (1 + ex * 0.52));
    }

    // Rhythmic golden-ratio firing of all 48 synaptic star-point nodes
    if (synapseInstRef.current) {
      for (let i = 0; i < synapsePositions.length; i += 1) {
        const p = synapsePositions[i];
        const fire = 0.65 + 0.55 * Math.pow(0.5 + 0.5 * Math.sin(t * (2.2 + audio * 3.0) + i * PHI), 4);
        const s = (0.015 + audio * 0.014) * fire;
        dummy.position.copy(p);
        dummy.scale.setScalar(s);
        dummy.updateMatrix();
        synapseInstRef.current.setMatrixAt(i, dummy.matrix);
      }
      synapseInstRef.current.instanceMatrix.needsUpdate = true;
    }
  });

  const renderHelixPair = (opacityScale = 1) => (
    <>
      <mesh geometry={strandA} material={amberStrandMat} />
      <mesh geometry={strandB} material={tealStrandMat} />
      <LatticeStruts
        edges={rungs}
        radius={0.0038}
        color={palette.core}
        emissiveIntensity={1.55 * opacityScale}
        opacity={0.78 * opacityScale}
      />
    </>
  );

  return (
    <group>
      {/* 1. VERTICALLY-REVOLVED 3D ROUNDED KEYHOLE SINGULARITY (Smooth 360° around Y-axis!) */}
      <RevolvedKeyholeCore
        palette={palette}
        scale={sing.lensingRadius}
        hot={hot}
        onClickPortal={onClickPortal}
        onHoverPortal={onHoverPortal}
      />

      {/* 2. THREE INTERLOCKING SPHERICAL DOUBLE-HELIX DNA RINGS */}
      <group ref={dnaRing0Ref}>{renderHelixPair(1)}</group>
      <group ref={dnaRing1Ref} rotation={[Math.PI / 3, Math.PI / 3, 0]}>
        {renderHelixPair(0.85)}
      </group>
      <group ref={dnaRing2Ref} rotation={[-Math.PI / 3, -Math.PI / 3, 0]}>
        {renderHelixPair(0.85)}
      </group>

      {/* 3. 3D SPHERICAL SEED OF LIFE MAGNETIC LATTICE */}
      <group ref={seedFieldRef}>
        {seedRings.map(({ pos, q }, idx) => (
          <mesh key={idx} position={[pos.x, pos.y, pos.z]} quaternion={q} material={seedRingMat}>
            <torusGeometry args={[0.7, 0.0036, 8, 64]} />
          </mesh>
        ))}
      </group>

      {/* 4. FINE BIOLUMINESCENT NEURAL-SYNAPSE SPHERICAL WEB + 48 PULSING SYNAPSE STARS */}
      <group ref={neuralWebRef}>
        {neuralArcs.map((geom, idx) => (
          <mesh key={idx} geometry={geom} material={neuralArcMat} />
        ))}
        <instancedMesh ref={synapseInstRef} args={[undefined, undefined, synapsePositions.length]}>
          <sphereGeometry args={[1, 8, 8]} />
          <meshStandardMaterial
            color={palette.ivory}
            emissive={palette.ivory}
            emissiveIntensity={2.6}
            toneMapped={false}
          />
        </instancedMesh>
      </group>

      {/* 5. ETHEREAL AURORA BOREALIS MAGNETIC FIELD CURTAINS (Silky shimmering glow, zero hard globe!) */}
      <group ref={auroraGroupRef}>
        <mesh material={auroraOuterMat}>
          <sphereGeometry args={[1.56, 64, 64]} />
        </mesh>
        <mesh rotation={[0.35, 1.1, -0.25]} material={auroraInnerMat}>
          <sphereGeometry args={[1.34, 48, 48]} />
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

export function isExtendedEditionStyle(
  style: KeyAvatarRenderStyle,
): style is ExtendedEditionProps["style"] {
  return (
    style === "sri-meru-yantra" ||
    style === "vector-equilibrium-64" ||
    style === "metatron-platonic" ||
    style === "biophysical-genome" ||
    style === "celestial-astrolabe"
  );
}

export function KeyExtendedEditionAssembly(props: ExtendedEditionProps) {
  switch (props.style) {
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
