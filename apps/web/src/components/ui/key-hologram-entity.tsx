"use client";

import { useEffect, useRef, type PointerEvent } from "react";
import type { LatticeMood } from "@/components/ui/key-lattice-field";
import { normalizedPanFromClientX } from "@/lib/motion/fluid-physics";
import { armSensoryOnFirstGesture, fireSensory } from "@/lib/sensory/sensory-engine";

export type KeyNpcState = "idle" | "listening" | "thinking" | "speaking" | "confirmed";

export interface KeyHologramEntityProps {
  /** Pixel size of the square 4D holographic canvas. */
  size?: number;
  /** Living AI-NPC behavioral state (modulates 4D fold velocity, orbitals, and nucleus aura). */
  state?: KeyNpcState;
  /** Harmonic palette mood. */
  mood?: LatticeMood;
  /** Allow finger/mouse drag to orbit the 4D entity and tap to pulse energy. */
  interactive?: boolean;
  /** Optional pulse callback when tapped. */
  onPulse?: () => void;
  /** Additional layout classes. */
  className?: string;
}

type Vec4 = [number, number, number, number];
type Vec3 = [number, number, number];

interface ProjectedPt {
  x: number;
  y: number;
  z: number;
  scale: number;
}

interface EnergySpark {
  angle: number;
  orbitIdx: number;
  speed: number;
  size: number;
}

const MOOD_RGB: Record<LatticeMood, { primary: string; secondary: string; core: string }> = {
  amber: { primary: "249, 115, 22", secondary: "20, 184, 166", core: "253, 224, 71" },
  teal: { primary: "20, 184, 166", secondary: "56, 189, 248", core: "153, 246, 228" },
  violet: { primary: "167, 139, 250", secondary: "249, 115, 22", core: "233, 213, 255" },
  emerald: { primary: "52, 211, 153", secondary: "20, 184, 166", core: "167, 243, 208" },
  rose: { primary: "251, 113, 133", secondary: "249, 115, 22", core: "254, 205, 211" },
};

// 1. True 4D Tesseract (8-cell): 16 vertices (±1, ±1, ±1, ±1), 32 edges
const TESSERACT_VERTS: readonly Vec4[] = (() => {
  const verts: Vec4[] = [];
  for (let i = 0; i < 16; i += 1) {
    verts.push([
      i & 1 ? 1 : -1,
      i & 2 ? 1 : -1,
      i & 4 ? 1 : -1,
      i & 8 ? 1 : -1,
    ]);
  }
  return verts;
})();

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

// 2. Inner 4D Hyper-Octahedron (16-cell): 8 axial vertices, 24 edges
const HYPER_OCT_VERTS: readonly Vec4[] = [
  [1, 0, 0, 0],
  [-1, 0, 0, 0],
  [0, 1, 0, 0],
  [0, -1, 0, 0],
  [0, 0, 1, 0],
  [0, 0, -1, 0],
  [0, 0, 0, 1],
  [0, 0, 0, -1],
];

const HYPER_OCT_EDGES: readonly [number, number][] = (() => {
  const edges: [number, number][] = [];
  for (let i = 0; i < 8; i += 1) {
    for (let j = i + 1; j < 8; j += 1) {
      // Connect every vertex except its antipode (pairs 0-1, 2-3, 4-5, 6-7)
      if ((i ^ 1) !== j) edges.push([i, j]);
    }
  }
  return edges;
})();

// 3. Volumetric 3D Seed-of-Life sphere centers (6 equatorial + 2 polar around nucleus)
const SEED_SPHERE_CENTERS: readonly Vec3[] = [
  [0, 0, 0],
  ...Array.from({ length: 6 }, (_, k): Vec3 => {
    const a = (k * Math.PI) / 3;
    return [Math.cos(a) * 0.42, Math.sin(a) * 0.42, (k % 2 === 0 ? 1 : -1) * 0.14];
  }),
];

/** Rotate a 4D point through XW, YW, ZW, XY, XZ hyperplanes and project 4D -> 3D -> 2D. */
function project4D(
  v: Vec4,
  aXW: number,
  aYW: number,
  aXY: number,
  aXZ: number,
  aYZ: number,
  scalePx: number,
  cx: number,
  cy: number,
): ProjectedPt {
  const z = v[2];
  let x = v[0];
  let y = v[1];
  let w = v[3];

  // XW 4D hyperplane fold
  const cXW = Math.cos(aXW);
  const sXW = Math.sin(aXW);
  [x, w] = [x * cXW - w * sXW, x * sXW + w * cXW];

  // YW 4D hyperplane fold
  const cYW = Math.cos(aYW);
  const sYW = Math.sin(aYW);
  [y, w] = [y * cYW - w * sYW, y * sYW + w * cYW];

  // 4D -> 3D stereographic projection
  const wDist = 2.75;
  const wFactor = 1 / (wDist - w * 0.62);
  let x3 = x * wFactor;
  let y3 = y * wFactor;
  let z3 = z * wFactor;

  // 3D rotation (XY, XZ, YZ)
  const cXY = Math.cos(aXY);
  const sXY = Math.sin(aXY);
  [x3, y3] = [x3 * cXY - y3 * sXY, x3 * sXY + y3 * cXY];

  const cXZ = Math.cos(aXZ);
  const sXZ = Math.sin(aXZ);
  [x3, z3] = [x3 * cXZ - z3 * sXZ, x3 * sXZ + z3 * cXZ];

  const cYZ = Math.cos(aYZ);
  const sYZ = Math.sin(aYZ);
  [y3, z3] = [y3 * cYZ - z3 * sYZ, y3 * sYZ + z3 * cYZ];

  // 3D -> 2D perspective projection
  const zDist = 2.6;
  const pScale = zDist / (zDist - z3 * 0.72);
  return {
    x: cx + x3 * scalePx * pScale,
    y: cy + y3 * scalePx * pScale,
    z: z3,
    scale: pScale,
  };
}

/** Rotate a 3D point and project to 2D. */
function project3D(
  v: Vec3,
  rx: number,
  ry: number,
  rz: number,
  scalePx: number,
  cx: number,
  cy: number,
): ProjectedPt {
  let [x, y, z] = v;
  const crz = Math.cos(rz);
  const srz = Math.sin(rz);
  [x, y] = [x * crz - y * srz, x * srz + y * crz];

  const cry = Math.cos(ry);
  const sry = Math.sin(ry);
  [x, z] = [x * cry - z * sry, x * sry + z * cry];

  const crx = Math.cos(rx);
  const srx = Math.sin(rx);
  [y, z] = [y * crx - z * srx, y * srx + z * crx];

  const zDist = 2.8;
  const pScale = zDist / (zDist - z * 0.68);
  return {
    x: cx + x * scalePx * pScale,
    y: cy + y * scalePx * pScale,
    z,
    scale: pScale,
  };
}

/** Draw one of the 6 sacred KEY runes in pure vector strokes. */
function drawMiniRune(ctx: CanvasRenderingContext2D, idx: number, x: number, y: number, r: number) {
  ctx.beginPath();
  switch (idx % 6) {
    case 0:
      ctx.moveTo(x, y - r);
      ctx.lineTo(x + r * 0.65, y);
      ctx.lineTo(x, y + r);
      ctx.lineTo(x - r * 0.65, y);
      ctx.closePath();
      break;
    case 1:
      ctx.moveTo(x, y - r);
      ctx.lineTo(x + r * 0.8, y + r * 0.55);
      ctx.lineTo(x - r * 0.8, y + r * 0.55);
      ctx.closePath();
      break;
    case 2:
      ctx.moveTo(x - r * 0.65, y - r * 0.45);
      ctx.lineTo(x + r * 0.65, y - r * 0.45);
      ctx.moveTo(x - r * 0.4, y);
      ctx.lineTo(x + r * 0.65, y);
      ctx.moveTo(x - r * 0.65, y + r * 0.45);
      ctx.lineTo(x + r * 0.4, y + r * 0.45);
      break;
    case 3:
      ctx.arc(x - r * 0.3, y, r * 0.48, 0, Math.PI * 2);
      ctx.moveTo(x + r * 0.78, y);
      ctx.arc(x + r * 0.3, y, r * 0.48, 0, Math.PI * 2);
      break;
    case 4:
      ctx.moveTo(x - r * 0.55, y - r * 0.65);
      ctx.lineTo(x + r * 0.55, y + r * 0.65);
      ctx.moveTo(x + r * 0.55, y - r * 0.65);
      ctx.lineTo(x - r * 0.55, y + r * 0.65);
      break;
    default:
      for (let k = 0; k < 6; k += 1) {
        const a = (k * Math.PI) / 3;
        const px = x + Math.cos(a) * r * 0.72;
        const py = y + Math.sin(a) * r * 0.72;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      break;
  }
  ctx.stroke();
}

/**
 * Game-Engine-Grade 4D Holographic KEY Entity (Icon / Widget / Living AI-NPC).
 *
 * Renders at 60fps with additive plasma lighting:
 * - Volumetric 3D Seed-of-Life Fresnel spheres
 * - True 4D Tesseract (8-cell) + inner Hyper-Octahedron (16-cell) folding through XW/YW planes
 * - Multi-axis tilted Atomic & Ophanim Sentinel orbitals + 4 gimbaled cardinal orbs with energy tethers
 * - 6 orbiting 3D sacred runes + flowing energy sparks
 * - Luminous Keyhole Nucleus reactive to AI-NPC state (idle/listening/thinking/speaking/confirmed)
 * - Direct touch/mouse drag-to-orbit with momentum + tap shockwave pulse
 * - Strictly MARKUP_ATTRIBUTES-safe, zero external dependencies, reduced-motion compliant.
 */
export function KeyHologramEntity({
  size = 112,
  state = "idle",
  mood = "amber",
  interactive = true,
  onPulse,
  className = "",
}: KeyHologramEntityProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef<KeyNpcState>(state);
  const moodRef = useRef<LatticeMood>(mood);
  const orbitRef = useRef({ rx: 0.32, ry: 0.45, vx: 0, vy: 0, dragging: false, lastX: 0, lastY: 0, moved: 0 });
  const pulseWavesRef = useRef<number[]>([]);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    moodRef.current = mood;
  }, [mood]);

  const handlePointerDown = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!interactive) return;
    armSensoryOnFirstGesture();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events.
    }
    orbitRef.current.dragging = true;
    orbitRef.current.lastX = e.clientX;
    orbitRef.current.lastY = e.clientY;
    orbitRef.current.moved = 0;
  };

  const handlePointerMove = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!interactive || !orbitRef.current.dragging) return;
    const dx = e.clientX - orbitRef.current.lastX;
    const dy = e.clientY - orbitRef.current.lastY;
    orbitRef.current.lastX = e.clientX;
    orbitRef.current.lastY = e.clientY;
    orbitRef.current.moved += Math.hypot(dx, dy);
    orbitRef.current.ry += dx * 0.014;
    orbitRef.current.rx += dy * 0.014;
    orbitRef.current.vy = dx * 0.004;
    orbitRef.current.vx = dy * 0.004;
  };

  const handlePointerEnd = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!interactive || !orbitRef.current.dragging) return;
    orbitRef.current.dragging = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events.
    }
    if (orbitRef.current.moved < 8) {
      pulseWavesRef.current.push(0);
      if (pulseWavesRef.current.length > 3) pulseWavesRef.current.shift();
      const pan = normalizedPanFromClientX(e.clientX, window.innerWidth || 1000);
      fireSensory("rune", { pan });
      onPulse?.();
    }
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (typeof navigator !== "undefined" && /jsdom/i.test(navigator.userAgent)) return;

    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = canvas.getContext("2d");
    } catch {
      return;
    }
    if (!ctx) return;

    const reducedMotion =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(size * dpr);
    canvas.height = Math.round(size * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const sparks: EnergySpark[] = Array.from({ length: 14 }, (_, idx) => ({
      angle: (idx * Math.PI * 2) / 14,
      orbitIdx: idx % 3,
      speed: 0.018 + (idx % 4) * 0.009,
      size: 1.1 + (idx % 3) * 0.45,
    }));

    let t = 0;
    let rafId = 0;

    const drawFrame = () => {
      const palette = MOOD_RGB[moodRef.current] ?? MOOD_RGB.amber;
      const npcState = stateRef.current;
      const speedMult =
        npcState === "thinking"
          ? 2.2
          : npcState === "speaking"
            ? 1.65
            : npcState === "listening"
              ? 1.35
              : 1.0;

      const cx = size * 0.5;
      const cy = size * 0.5;
      const baseR = size * 0.42;
      const compact = size < 56;

      ctx.clearRect(0, 0, size, size);

      // Apply user drag inertia
      const orb = orbitRef.current;
      if (!orb.dragging) {
        orb.rx += orb.vx;
        orb.ry += orb.vy;
        orb.vx *= 0.92;
        orb.vy *= 0.92;
      }

      // 1. Deep volumetric halo behind entity
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const breathe = 1 + Math.sin(t * 2.1) * (npcState === "speaking" ? 0.12 : 0.05);
      const aura = ctx.createRadialGradient(cx, cy, baseR * 0.04, cx, cy, baseR * 1.12 * breathe);
      aura.addColorStop(0, `rgba(${palette.core}, 0.34)`);
      aura.addColorStop(0.35, `rgba(${palette.primary}, 0.16)`);
      aura.addColorStop(0.7, `rgba(${palette.secondary}, 0.07)`);
      aura.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(cx, cy, baseR * 1.12 * breathe, 0, Math.PI * 2);
      ctx.fill();

      // 2. Volumetric 3D Seed-of-Life translucent Fresnel glass spheres
      if (!compact) {
        const sphereR = baseR * 0.34;
        for (let i = 0; i < SEED_SPHERE_CENTERS.length; i += 1) {
          const p = project3D(
            SEED_SPHERE_CENTERS[i],
            orb.rx + t * 0.18,
            orb.ry + t * 0.24,
            t * 0.09,
            baseR * 0.92,
            cx,
            cy,
          );
          const r = sphereR * p.scale;
          const grad = ctx.createRadialGradient(p.x - r * 0.28, p.y - r * 0.28, r * 0.1, p.x, p.y, r);
          grad.addColorStop(0, `rgba(${palette.core}, 0.01)`);
          grad.addColorStop(0.74, `rgba(${palette.primary}, 0.025)`);
          grad.addColorStop(0.94, `rgba(${palette.secondary}, 0.11)`);
          grad.addColorStop(1, `rgba(${palette.primary}, 0.22)`);
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // 3. Multi-axis Atomic & Ophanim Sentinel Orbitals
      const ringSpecs = [
        { rx: 1.05 + orb.rx * 0.6, ry: 0.42 + orb.ry * 0.6, rz: t * 0.45, rad: baseR * 0.96, color: palette.primary, dashed: true, lw: compact ? 1.1 : 1.5 },
        { rx: 0.68 + orb.rx * 0.5, ry: -0.78 + orb.ry * 0.5, rz: -t * 0.52, rad: baseR * 0.84, color: palette.secondary, dashed: false, lw: compact ? 1.0 : 1.35 },
        { rx: -0.76 + orb.rx * 0.5, ry: 0.72 + orb.ry * 0.5, rz: t * 0.38, rad: baseR * 0.8, color: palette.secondary, dashed: false, lw: compact ? 0.9 : 1.2 },
      ];

      const segments = compact ? 28 : 48;
      for (let rIdx = 0; rIdx < ringSpecs.length; rIdx += 1) {
        const rs = ringSpecs[rIdx];
        ctx.strokeStyle = `rgba(${rs.color}, ${rIdx === 0 ? 0.55 : 0.45})`;
        ctx.lineWidth = rs.lw;
        if (rs.dashed) ctx.setLineDash([compact ? 4 : 7, compact ? 3 : 5]);
        else ctx.setLineDash([]);
        ctx.beginPath();
        for (let s = 0; s <= segments; s += 1) {
          const ang = (s / segments) * Math.PI * 2;
          const pt = project3D([Math.cos(ang), Math.sin(ang), 0], rs.rx, rs.ry, rs.rz, rs.rad, cx, cy);
          if (s === 0) ctx.moveTo(pt.x, pt.y);
          else ctx.lineTo(pt.x, pt.y);
        }
        ctx.stroke();
      }
      ctx.setLineDash([]);

      // 4. Four Cardinal Sentinel Orbs with golden energy tethers through the nucleus
      const cardinalR = baseR * 0.96;
      const cardinalOrbs: ProjectedPt[] = [];
      for (let k = 0; k < 4; k += 1) {
        const ang = (k * Math.PI) / 2 + t * 0.32;
        const pt = project3D(
          [Math.cos(ang), Math.sin(ang), Math.sin(ang * 2) * 0.14],
          1.05 + orb.rx * 0.6,
          0.42 + orb.ry * 0.6,
          t * 0.12,
          cardinalR,
          cx,
          cy,
        );
        cardinalOrbs.push(pt);
      }

      // Golden energy tethers connecting opposite cardinal sentinels through the nucleus
      if (!compact) {
        ctx.strokeStyle = `rgba(${palette.primary}, 0.28)`;
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.moveTo(cardinalOrbs[0].x, cardinalOrbs[0].y);
        ctx.lineTo(cardinalOrbs[2].x, cardinalOrbs[2].y);
        ctx.moveTo(cardinalOrbs[1].x, cardinalOrbs[1].y);
        ctx.lineTo(cardinalOrbs[3].x, cardinalOrbs[3].y);
        ctx.stroke();
      }

      for (let k = 0; k < cardinalOrbs.length; k += 1) {
        const pt = cardinalOrbs[k];
        const orbRad = Math.max(1.8, (compact ? 2.1 : 3.6) * pt.scale);
        const og = ctx.createRadialGradient(pt.x, pt.y, 0.5, pt.x, pt.y, orbRad * 2.6);
        og.addColorStop(0, `rgba(${palette.core}, 0.95)`);
        og.addColorStop(0.45, `rgba(${palette.primary}, 0.55)`);
        og.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = og;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, orbRad * 2.6, 0, Math.PI * 2);
        ctx.fill();

        // Miniature sentinel gimbal ring around each cardinal orb
        if (!compact) {
          ctx.strokeStyle = `rgba(${palette.primary}, 0.42)`;
          ctx.lineWidth = 0.7;
          ctx.beginPath();
          ctx.ellipse(pt.x, pt.y, orbRad * 1.9, orbRad * 0.85, t + k, 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      // 5. True 4D Tesseract (8-cell) + Inner 4D Hyper-Octahedron (16-cell)
      const aXW = t * 0.58;
      const aYW = t * 0.41;
      const aXY = 0.785 + orb.ry * 0.4; // 45deg diamond orientation
      const aXZ = orb.ry + t * 0.34;
      const aYZ = orb.rx + t * 0.22;

      const tessPts = TESSERACT_VERTS.map((v) =>
        project4D(v, aXW, aYW, aXY, aXZ, aYZ, baseR * 0.48, cx, cy),
      );
      ctx.lineWidth = compact ? 0.85 : 1.25;
      for (let e = 0; e < TESSERACT_EDGES.length; e += 1) {
        const [i, j] = TESSERACT_EDGES[e];
        const a = tessPts[i];
        const b = tessPts[j];
        const depthAlpha = Math.max(0.16, Math.min(0.75, 0.34 + (a.z + b.z) * 0.22));
        ctx.strokeStyle =
          e % 3 === 0
            ? `rgba(${palette.secondary}, ${(depthAlpha * 0.85).toFixed(3)})`
            : `rgba(${palette.primary}, ${depthAlpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }

      // Inner 4D Hyper-Octahedron (crystal diamond lattice)
      const octPts = HYPER_OCT_VERTS.map((v) =>
        project4D(v, -aXW * 1.15, aYW * 0.9, 0, aXZ * 0.8, aYZ * 0.8, baseR * 0.74, cx, cy),
      );
      ctx.lineWidth = compact ? 1.0 : 1.5;
      for (let e = 0; e < HYPER_OCT_EDGES.length; e += 1) {
        const [i, j] = HYPER_OCT_EDGES[e];
        const a = octPts[i];
        const b = octPts[j];
        const depthAlpha = Math.max(0.22, Math.min(0.92, 0.48 + (a.z + b.z) * 0.24));
        ctx.strokeStyle = `rgba(${palette.core}, ${(depthAlpha * 0.78).toFixed(3)})`;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }

      // 6. Orbiting 3D Sacred Runes + Energy Sparks
      if (!compact) {
        ctx.lineWidth = 0.95;
        for (let r = 0; r < 6; r += 1) {
          const ang = (r * Math.PI) / 3 - t * 0.26;
          const pt = project3D([Math.cos(ang), Math.sin(ang), Math.cos(ang * 2) * 0.25], orb.rx + 0.55, orb.ry + 0.35, 0, baseR * 0.88, cx, cy);
          const alpha = Math.max(0.18, Math.min(0.68, 0.42 + pt.z * 0.28));
          ctx.strokeStyle =
            r % 2 === 0
              ? `rgba(${palette.core}, ${alpha.toFixed(3)})`
              : `rgba(${palette.secondary}, ${alpha.toFixed(3)})`;
          drawMiniRune(ctx, r, pt.x, pt.y, Math.max(3.2, size * 0.036 * pt.scale));
        }

        for (let s = 0; s < sparks.length; s += 1) {
          const sp = sparks[s];
          const rs = ringSpecs[sp.orbitIdx];
          const pt = project3D([Math.cos(sp.angle), Math.sin(sp.angle), 0], rs.rx, rs.ry, rs.rz, rs.rad, cx, cy);
          ctx.fillStyle =
            s % 2 === 0 ? `rgba(${palette.core}, 0.88)` : `rgba(${palette.secondary}, 0.82)`;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, sp.size * pt.scale, 0, Math.PI * 2);
          ctx.fill();
          if (!reducedMotion) sp.angle += sp.speed * speedMult;
        }
      }

      // 7. Keyhole Nucleus (Radiant living core)
      const nucScale = (baseR * 0.34) * breathe;
      const coreGlow = ctx.createRadialGradient(cx, cy - nucScale * 0.1, 0, cx, cy, nucScale * 1.9);
      coreGlow.addColorStop(0, `rgba(${palette.core}, 0.96)`);
      coreGlow.addColorStop(0.42, `rgba(${palette.primary}, 0.52)`);
      coreGlow.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = coreGlow;
      ctx.beginPath();
      ctx.arc(cx, cy, nucScale * 1.9, 0, Math.PI * 2);
      ctx.fill();

      // Crisp keyhole silhouette glowing at center
      const headR = nucScale * 0.42;
      const headY = cy - nucScale * 0.18;
      const stemTop = headY + headR * 0.72;
      const stemBot = cy + nucScale * 0.76;
      const stemWTop = headR * 0.44;
      const stemWBot = headR * 0.68;

      ctx.fillStyle = `rgba(${palette.core}, 0.96)`;
      ctx.strokeStyle = `rgba(${palette.primary}, 0.95)`;
      ctx.lineWidth = compact ? 1.1 : 1.5;
      ctx.beginPath();
      ctx.arc(cx, headY, headR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(cx - stemWTop, stemTop);
      ctx.lineTo(cx + stemWTop, stemTop);
      ctx.lineTo(cx + stemWBot, stemBot);
      ctx.lineTo(cx - stemWBot, stemBot);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // 8. Expanding harmonic pulse waves on tap
      const waves = pulseWavesRef.current;
      for (let w = waves.length - 1; w >= 0; w -= 1) {
        const p = waves[w];
        ctx.strokeStyle = `rgba(${palette.core}, ${Math.max(0, (1 - p) * 0.72).toFixed(3)})`;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(cx, cy, Math.max(4, p * baseR * 1.15), 0, Math.PI * 2);
        ctx.stroke();
        waves[w] = p + 0.032;
        if (waves[w] >= 1) waves.splice(w, 1);
      }

      ctx.restore();
    };

    drawFrame();

    if (!reducedMotion) {
      const tick = () => {
        if (!document.hidden) {
          const mult =
            stateRef.current === "thinking"
              ? 2.2
              : stateRef.current === "speaking"
                ? 1.65
                : stateRef.current === "listening"
                  ? 1.35
                  : 1.0;
          t += 0.012 * mult;
          drawFrame();
        }
        rafId = window.requestAnimationFrame(tick);
      };
      rafId = window.requestAnimationFrame(tick);
    }

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [size]);

  return (
    <canvas
      ref={canvasRef}
      width={size}
      height={size}
      aria-hidden="true"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      style={{
        width: `${size}px`,
        height: `${size}px`,
        touchAction: interactive ? "none" : "auto",
      }}
      className={`block shrink-0 select-none ${interactive ? "cursor-grab active:cursor-grabbing" : "pointer-events-none"} ${className}`}
    />
  );
}
