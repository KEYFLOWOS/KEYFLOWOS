"use client";

import { useEffect, useRef, type PointerEvent } from "react";
import type { LatticeMood } from "@/components/ui/key-lattice-field";
import { normalizedPanFromClientX } from "@/lib/motion/fluid-physics";
import { armSensoryOnFirstGesture, fireSensory } from "@/lib/sensory/sensory-engine";

export type KeyNpcState = "idle" | "listening" | "thinking" | "speaking" | "confirmed";

export interface KeyHologramEntityProps {
  /** Pixel size of the square 4D holographic canvas. */
  size?: number;
  /** Living AI-NPC behavioral state (modulates biophysical heartbeat & 4D fold harmonics). */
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

const PHI = 1.61803398875; // Golden ratio for incommensurate biophysical harmonics

const MOOD_RGB: Record<LatticeMood, { primary: string; secondary: string; core: string; highlight: string }> = {
  amber: { primary: "249, 115, 22", secondary: "20, 184, 166", core: "253, 224, 71", highlight: "255, 247, 220" },
  teal: { primary: "20, 184, 166", secondary: "56, 189, 248", core: "153, 246, 228", highlight: "236, 254, 255" },
  violet: { primary: "167, 139, 250", secondary: "249, 115, 22", core: "233, 213, 255", highlight: "250, 245, 255" },
  emerald: { primary: "52, 211, 153", secondary: "20, 184, 166", core: "167, 243, 208", highlight: "236, 253, 245" },
  rose: { primary: "251, 113, 133", secondary: "249, 115, 22", core: "254, 205, 211", highlight: "255, 241, 242" },
};

// Symmetrical 4D Tesseract (8-cell): 16 vertices, 32 edges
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

// Symmetrical 4D Hyper-Octahedron (16-cell): 8 axial vertices, 24 edges
const HYPER_OCT_VERTS: readonly Vec4[] = [
  [1, 0, 0, 0], [-1, 0, 0, 0],
  [0, 1, 0, 0], [0, -1, 0, 0],
  [0, 0, 1, 0], [0, 0, -1, 0],
  [0, 0, 0, 1], [0, 0, 0, -1],
];

const HYPER_OCT_EDGES: readonly [number, number][] = (() => {
  const edges: [number, number][] = [];
  for (let i = 0; i < 8; i += 1) {
    for (let j = i + 1; j < 8; j += 1) {
      if ((i ^ 1) !== j) edges.push([i, j]);
    }
  }
  return edges;
})();

/** Symmetrical 4D -> 3D -> 2D projection preserving crisp crystal diamond orientation. */
function project4D(
  v: Vec4,
  aXW: number,
  aYW: number,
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

  // Coupled XW & YW 4D hyperplane fold (symmetrical breathing through 4th dimension)
  const cXW = Math.cos(aXW);
  const sXW = Math.sin(aXW);
  [x, w] = [x * cXW - w * sXW, x * sXW + w * cXW];

  const cYW = Math.cos(aYW);
  const sYW = Math.sin(aYW);
  [y, w] = [y * cYW - w * sYW, y * sYW + w * cYW];

  // 4D -> 3D stereographic projection
  const wFactor = 1 / (2.85 - w * 0.58);
  let x3 = x * wFactor;
  let y3 = y * wFactor;
  let z3 = z * wFactor;

  // 3D symmetrical orbit
  const cXZ = Math.cos(aXZ);
  const sXZ = Math.sin(aXZ);
  [x3, z3] = [x3 * cXZ - z3 * sXZ, x3 * sXZ + z3 * cXZ];

  const cYZ = Math.cos(aYZ);
  const sYZ = Math.sin(aYZ);
  [y3, z3] = [y3 * cYZ - z3 * sYZ, y3 * sYZ + z3 * cYZ];

  const pScale = 2.9 / (2.9 - z3 * 0.65);
  return {
    x: cx + x3 * scalePx * pScale,
    y: cy + y3 * scalePx * pScale,
    z: z3,
    scale: pScale,
  };
}

/** 3D rotation & perspective projection with clean depth cues. */
function project3D(
  v: Vec3,
  rx: number,
  ry: number,
  rz: number,
  scalePx: number,
  cx: number,
  cy: number,
): ProjectedPt {
  let x = v[0];
  let y = v[1];
  let z = v[2];

  const crz = Math.cos(rz);
  const srz = Math.sin(rz);
  [x, y] = [x * crz - y * srz, x * srz + y * crz];

  const cry = Math.cos(ry);
  const sry = Math.sin(ry);
  [x, z] = [x * cry - z * sry, x * sry + z * cry];

  const crx = Math.cos(rx);
  const srx = Math.sin(rx);
  [y, z] = [y * crx - z * srx, y * srx + z * crx];

  const pScale = 3.1 / (3.1 - z * 0.62);
  return {
    x: cx + x * scalePx * pScale,
    y: cy + y * scalePx * pScale,
    z,
    scale: pScale,
  };
}

/** Crisp symmetrical sacred KEY rune glyphs (pure vector strokes). */
function drawSacredRune(ctx: CanvasRenderingContext2D, idx: number, x: number, y: number, r: number) {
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
      ctx.lineTo(x + r * 0.78, y + r * 0.55);
      ctx.lineTo(x - r * 0.78, y + r * 0.55);
      ctx.closePath();
      break;
    case 2:
      ctx.moveTo(x - r * 0.65, y - r * 0.45);
      ctx.lineTo(x + r * 0.65, y - r * 0.45);
      ctx.moveTo(x - r * 0.45, y);
      ctx.lineTo(x + r * 0.45, y);
      ctx.moveTo(x - r * 0.65, y + r * 0.45);
      ctx.lineTo(x + r * 0.65, y + r * 0.45);
      break;
    case 3:
      ctx.arc(x - r * 0.28, y, r * 0.48, 0, Math.PI * 2);
      ctx.moveTo(x + r * 0.76, y);
      ctx.arc(x + r * 0.28, y, r * 0.48, 0, Math.PI * 2);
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
 * High-Definition Symmetrical Biophysical 4D Holographic KEY Entity.
 *
 * Designed for razor-sharp visual clarity (up to 3x Retina DPR, zero muddy washout):
 * 1. Perfectly symmetrical Volumetric Seed of Life (6 exact 60deg Fresnel glass spheres)
 * 2. Mirrored counter-rotating Atomic / Ophanim Teal Orbitals with depth-cued front/back fading
 * 3. Symmetrical segmented molten-amber outer ring + 4 exact cardinal Sentinel Orbs (0/90/180/270deg)
 * 4. Center 4D Tesseract (8-cell) + Crystal Hyper-Octahedron (16-cell) with depth-sorted crisp facets
 * 5. Sculpted golden-amber Keyhole Nucleus breathing with golden-ratio biophysical heartbeat
 * 6. 6 symmetrical orbiting Sacred Runes + phase-locked energy pulses
 */
export function KeyHologramEntity({
  size = 140,
  state = "idle",
  mood = "amber",
  interactive = true,
  onPulse,
  className = "",
}: KeyHologramEntityProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef<KeyNpcState>(state);
  const moodRef = useRef<LatticeMood>(mood);
  const orbitRef = useRef({ rx: 0, ry: 0, vx: 0, vy: 0, dragging: false, lastX: 0, lastY: 0, moved: 0 });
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
    orbitRef.current.ry += dx * 0.012;
    orbitRef.current.rx += dy * 0.012;
    orbitRef.current.vy = dx * 0.003;
    orbitRef.current.vx = dy * 0.003;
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

    // High-definition supersampling up to 3x Retina DPR
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    canvas.width = Math.round(size * dpr);
    canvas.height = Math.round(size * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    let t = 0;
    let rafId = 0;

    const drawAtomicRing = (
      tiltX: number,
      tiltY: number,
      spinZ: number,
      radius: number,
      rgb: string,
      lw: number,
      cx: number,
      cy: number,
      segs: number,
      dashed: boolean,
    ) => {
      const pts: ProjectedPt[] = [];
      for (let s = 0; s <= segs; s += 1) {
        const ang = (s / segs) * Math.PI * 2;
        pts.push(project3D([Math.cos(ang), Math.sin(ang), 0], tiltX, tiltY, spinZ, radius, cx, cy));
      }
      // Draw segment-by-segment with crisp front/back depth cueing
      for (let s = 0; s < segs; s += 1) {
        if (dashed && s % 3 === 2) continue;
        const a = pts[s];
        const b = pts[s + 1];
        const zAvg = (a.z + b.z) * 0.5;
        const alpha = Math.max(0.18, Math.min(0.92, 0.52 + zAvg * 0.42));
        ctx.strokeStyle = `rgba(${rgb}, ${alpha.toFixed(3)})`;
        ctx.lineWidth = lw * (0.78 + Math.max(0, zAvg) * 0.38);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
    };

    const drawFrame = () => {
      const palette = MOOD_RGB[moodRef.current] ?? MOOD_RGB.amber;
      const npcState = stateRef.current;
      const cx = size * 0.5;
      const cy = size * 0.5;
      const baseR = size * 0.43;
      const compact = size < 56;

      ctx.clearRect(0, 0, size, size);

      // Smooth spring return to perfect bilateral symmetry after user drag
      const orb = orbitRef.current;
      if (!orb.dragging) {
        orb.rx = (orb.rx + orb.vx) * 0.96;
        orb.ry = (orb.ry + orb.vy) * 0.96;
        orb.vx *= 0.9;
        orb.vy *= 0.9;
      }

      // Biophysical double-beat cardiac + golden-ratio respiration envelope
      const cycle = (t * 0.38) % 1;
      const systole = Math.exp(-Math.pow((cycle - 0.18) / 0.075, 2));
      const diastole = 0.55 * Math.exp(-Math.pow((cycle - 0.34) / 0.09, 2));
      const heartbeat = (systole + diastole) * (npcState === "speaking" ? 1.5 : 1.0);
      const bioBreath = 1 + Math.sin(t / PHI) * 0.032 + heartbeat * 0.045;

      // 1. Subtle deep obsidian atmospheric containment glow (no washout)
      const bgGlow = ctx.createRadialGradient(cx, cy, baseR * 0.06, cx, cy, baseR * 1.12);
      bgGlow.addColorStop(0, `rgba(${palette.primary}, ${(0.18 + heartbeat * 0.1).toFixed(3)})`);
      bgGlow.addColorStop(0.55, `rgba(${palette.secondary}, 0.05)`);
      bgGlow.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = bgGlow;
      ctx.beginPath();
      ctx.arc(cx, cy, baseR * 1.12, 0, Math.PI * 2);
      ctx.fill();

      // 2. Perfectly Symmetrical Volumetric Seed of Life (6 exact 60deg Fresnel glass spheres)
      if (!compact) {
        const seedOrbitR = baseR * 0.31 * bioBreath;
        const sphereR = baseR * 0.31 * bioBreath;
        const seedSpin = Math.sin(t / (PHI * 2)) * 0.16 + orb.ry * 0.25;

        // Center sphere
        const drawGlassSphere = (sx: number, sy: number, r: number, alphaMult: number) => {
          const g = ctx.createRadialGradient(sx - r * 0.3, sy - r * 0.3, r * 0.08, sx, sy, r);
          g.addColorStop(0, `rgba(${palette.highlight}, ${(0.015 * alphaMult).toFixed(3)})`);
          g.addColorStop(0.72, `rgba(${palette.primary}, ${(0.03 * alphaMult).toFixed(3)})`);
          g.addColorStop(0.92, `rgba(${palette.secondary}, ${(0.14 * alphaMult).toFixed(3)})`);
          g.addColorStop(1, `rgba(${palette.primary}, ${(0.28 * alphaMult).toFixed(3)})`);
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(sx, sy, r, 0, Math.PI * 2);
          ctx.fill();

          // Razor-sharp Fresnel glass rim
          ctx.strokeStyle = `rgba(${palette.primary}, ${(0.34 * alphaMult).toFixed(3)})`;
          ctx.lineWidth = 0.85;
          ctx.stroke();
        };

        drawGlassSphere(cx, cy, sphereR, 0.85);
        for (let k = 0; k < 6; k += 1) {
          const ang = (k * Math.PI) / 3 + seedSpin;
          drawGlassSphere(cx + Math.cos(ang) * seedOrbitR, cy + Math.sin(ang) * seedOrbitR, sphereR, 1);
        }
      }

      // 3. Mirrored Symmetrical Atomic / Ophanim Teal Orbitals (+36deg & -36deg exact bilateral mirror)
      const atomicTilt = 0.64 + Math.sin(t / PHI) * 0.08;
      const segs = compact ? 30 : 54;
      drawAtomicRing(atomicTilt + orb.rx, 0.58 + orb.ry, t * 0.45, baseR * 0.84, palette.secondary, compact ? 1.0 : 1.5, cx, cy, segs, false);
      drawAtomicRing(atomicTilt + orb.rx, -0.58 + orb.ry, -t * 0.45, baseR * 0.84, palette.secondary, compact ? 1.0 : 1.5, cx, cy, segs, false);

      // Symmetrical Outer Segmented Molten-Amber Containment Ring
      drawAtomicRing(0.18 + orb.rx * 0.4, orb.ry * 0.4, t * 0.14, baseR * 0.97, palette.primary, compact ? 1.2 : 1.8, cx, cy, segs, true);

      // 4. Four Exact Cardinal Sentinel Orbs (0, 90, 180, 270 deg) + Symmetrical Golden Tethers
      const sentinelR = baseR * 0.97;
      const sentinelPts: ProjectedPt[] = [];
      for (let k = 0; k < 4; k += 1) {
        const ang = (k * Math.PI) / 2 - Math.PI / 2; // Exact N, E, S, W symmetry
        sentinelPts.push(
          project3D([Math.cos(ang), Math.sin(ang), 0], 0.18 + orb.rx * 0.4, orb.ry * 0.4, 0, sentinelR, cx, cy),
        );
      }

      // Crisp symmetrical energy axes linking N-S and E-W sentinels through the keyhole nucleus
      if (!compact) {
        ctx.strokeStyle = `rgba(${palette.primary}, ${(0.24 + heartbeat * 0.16).toFixed(3)})`;
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.moveTo(sentinelPts[0].x, sentinelPts[0].y);
        ctx.lineTo(sentinelPts[2].x, sentinelPts[2].y);
        ctx.moveTo(sentinelPts[1].x, sentinelPts[1].y);
        ctx.lineTo(sentinelPts[3].x, sentinelPts[3].y);
        ctx.stroke();

        // Symmetrical twin energy pulses travelling inward along cardinal axes
        const pulsePos = 1 - ((t * 0.55) % 1);
        for (let k = 0; k < 4; k += 1) {
          const sp = sentinelPts[k];
          const px = cx + (sp.x - cx) * pulsePos;
          const py = cy + (sp.y - cy) * pulsePos;
          ctx.fillStyle = `rgba(${palette.highlight}, 0.85)`;
          ctx.beginPath();
          ctx.arc(px, py, 1.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      for (let k = 0; k < 4; k += 1) {
        const pt = sentinelPts[k];
        const r = Math.max(2.2, (compact ? 2.4 : 4.2) * pt.scale);

        // Obsidian metallic sentinel bezel
        ctx.fillStyle = "rgba(14, 11, 9, 0.92)";
        ctx.strokeStyle = `rgba(${palette.primary}, 0.85)`;
        ctx.lineWidth = compact ? 1.0 : 1.3;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, r * 1.45, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Luminous sentinel core
        const sg = ctx.createRadialGradient(pt.x, pt.y, 0.4, pt.x, pt.y, r * 1.35);
        sg.addColorStop(0, `rgba(${palette.highlight}, 1)`);
        sg.addColorStop(0.5, `rgba(${palette.primary}, 0.85)`);
        sg.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = sg;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, r * 1.35, 0, Math.PI * 2);
        ctx.fill();

        // Counter-rotating miniature gimbal ring
        if (!compact) {
          const dir = k % 2 === 0 ? 1 : -1;
          ctx.strokeStyle = `rgba(${palette.secondary}, 0.55)`;
          ctx.lineWidth = 0.8;
          ctx.beginPath();
          ctx.ellipse(pt.x, pt.y, r * 2.15, r * 0.9, dir * t * 0.8, 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      // 5. Center 4D Polyhedrons: Inner 4D Tesseract (8-cell) + Outer Crystal Hyper-Octahedron (16-cell)
      // Smooth biophysical harmonic 4D fold (coupled golden-ratio oscillation)
      const foldXW = Math.sin(t * 0.65) * 0.85 + t * 0.28;
      const foldYW = Math.cos(t * 0.65 / PHI) * 0.62;
      const rotXZ = orb.ry + Math.sin(t * 0.35) * 0.26;
      const rotYZ = orb.rx + Math.cos(t * 0.35 / PHI) * 0.16;

      // Depth-sorted 4D Tesseract edges
      const tessPts = TESSERACT_VERTS.map((v) =>
        project4D(v, foldXW, foldYW, rotXZ, rotYZ, baseR * 0.44 * bioBreath, cx, cy),
      );
      const tessSorted = TESSERACT_EDGES.map(([i, j]) => ({
        a: tessPts[i],
        b: tessPts[j],
        z: (tessPts[i].z + tessPts[j].z) * 0.5,
      })).sort((u, v) => u.z - v.z);

      for (let e = 0; e < tessSorted.length; e += 1) {
        const edge = tessSorted[e];
        const alpha = Math.max(0.2, Math.min(0.92, 0.5 + edge.z * 0.4));
        ctx.strokeStyle =
          edge.z > 0.08
            ? `rgba(${palette.core}, ${alpha.toFixed(3)})`
            : `rgba(${palette.secondary}, ${(alpha * 0.8).toFixed(3)})`;
        ctx.lineWidth = (compact ? 0.85 : 1.35) * (0.75 + Math.max(0, edge.z) * 0.45);
        ctx.beginPath();
        ctx.moveTo(edge.a.x, edge.a.y);
        ctx.lineTo(edge.b.x, edge.b.y);
        ctx.stroke();
      }

      // Outer Symmetrical Crystal Hyper-Octahedron (crisp faceted diamond shell)
      const octPts = HYPER_OCT_VERTS.map((v) =>
        project4D(v, -foldXW * 0.7, -foldYW * 0.7, rotXZ * 0.6, rotYZ * 0.6, baseR * 0.76 * bioBreath, cx, cy),
      );
      const octSorted = HYPER_OCT_EDGES.map(([i, j]) => ({
        a: octPts[i],
        b: octPts[j],
        z: (octPts[i].z + octPts[j].z) * 0.5,
      })).sort((u, v) => u.z - v.z);

      for (let e = 0; e < octSorted.length; e += 1) {
        const edge = octSorted[e];
        const alpha = Math.max(0.22, Math.min(0.96, 0.56 + edge.z * 0.4));
        ctx.strokeStyle =
          edge.z > 0
            ? `rgba(${palette.highlight}, ${(alpha * 0.92).toFixed(3)})`
            : `rgba(${palette.primary}, ${(alpha * 0.7).toFixed(3)})`;
        ctx.lineWidth = (compact ? 1.0 : 1.65) * (0.8 + Math.max(0, edge.z) * 0.35);
        ctx.beginPath();
        ctx.moveTo(edge.a.x, edge.a.y);
        ctx.lineTo(edge.b.x, edge.b.y);
        ctx.stroke();
      }

      // 6. Six Symmetrical Sacred Runes around the harmonic perimeter (exact 60deg spacing)
      if (!compact) {
        const runeOrbitR = baseR * 0.66;
        const runeSpin = -t * 0.14;
        ctx.lineWidth = 1.05;
        for (let r = 0; r < 6; r += 1) {
          const ang = (r * Math.PI) / 3 + runeSpin;
          const rx = cx + Math.cos(ang) * runeOrbitR;
          const ry = cy + Math.sin(ang) * runeOrbitR;
          ctx.strokeStyle =
            r % 2 === 0
              ? `rgba(${palette.highlight}, 0.72)`
              : `rgba(${palette.secondary}, 0.72)`;
          drawSacredRune(ctx, r, rx, ry, Math.max(3.6, size * 0.032));
        }
      }

      // 7. High-Definition Sculpted Keyhole Nucleus (perfectly centered, crisp obsidian bevel + golden core)
      const nucScale = baseR * 0.34 * bioBreath;

      // Focused golden volumetric rays behind keyhole
      const coreGlow = ctx.createRadialGradient(cx, cy - nucScale * 0.08, 0, cx, cy, nucScale * 1.7);
      coreGlow.addColorStop(0, `rgba(${palette.highlight}, ${(0.78 + heartbeat * 0.2).toFixed(3)})`);
      coreGlow.addColorStop(0.38, `rgba(${palette.primary}, 0.42)`);
      coreGlow.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = coreGlow;
      ctx.beginPath();
      ctx.arc(cx, cy, nucScale * 1.7, 0, Math.PI * 2);
      ctx.fill();

      // Exact symmetrical keyhole geometry path
      const headR = nucScale * 0.4;
      const headY = cy - nucScale * 0.18;
      const stemTop = headY + headR * 0.7;
      const stemBot = cy + nucScale * 0.74;
      const wTop = headR * 0.42;
      const wBot = headR * 0.68;

      const traceKeyhole = (expand: number) => {
        ctx.beginPath();
        ctx.arc(cx, headY, headR + expand, Math.PI * 0.72, Math.PI * 0.28, false);
        ctx.lineTo(cx + wTop + expand * 0.6, stemTop);
        ctx.lineTo(cx + wBot + expand * 0.7, stemBot + expand);
        ctx.lineTo(cx - wBot - expand * 0.7, stemBot + expand);
        ctx.lineTo(cx - wTop - expand * 0.6, stemTop);
        ctx.closePath();
      };

      // Dark obsidian outer housing bevel so the keyhole pops with razor contrast
      traceKeyhole(compact ? 1.4 : 2.2);
      ctx.fillStyle = "rgba(12, 10, 9, 0.94)";
      ctx.fill();

      // Radiant golden-amber keyhole nucleus fill + bright highlight rim
      traceKeyhole(0);
      const khGrad = ctx.createLinearGradient(cx, headY - headR, cx, stemBot);
      khGrad.addColorStop(0, `rgba(${palette.highlight}, 1)`);
      khGrad.addColorStop(0.45, `rgba(${palette.core}, 0.98)`);
      khGrad.addColorStop(1, `rgba(${palette.primary}, 0.96)`);
      ctx.fillStyle = khGrad;
      ctx.fill();
      ctx.strokeStyle = `rgba(${palette.highlight}, 0.95)`;
      ctx.lineWidth = compact ? 1.0 : 1.4;
      ctx.stroke();

      // 8. Expanding harmonic pulse wave on tap
      const waves = pulseWavesRef.current;
      for (let w = waves.length - 1; w >= 0; w -= 1) {
        const p = waves[w];
        ctx.strokeStyle = `rgba(${palette.highlight}, ${Math.max(0, (1 - p) * 0.78).toFixed(3)})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(cx, cy, Math.max(4, p * baseR * 1.08), 0, Math.PI * 2);
        ctx.stroke();
        waves[w] = p + 0.028;
        if (waves[w] >= 1) waves.splice(w, 1);
      }
    };

    drawFrame();

    if (!reducedMotion) {
      const tick = () => {
        if (!document.hidden) {
          const mult =
            stateRef.current === "thinking"
              ? 1.9
              : stateRef.current === "speaking"
                ? 1.45
                : stateRef.current === "listening"
                  ? 1.2
                  : 1.0;
          t += 0.011 * mult;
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
