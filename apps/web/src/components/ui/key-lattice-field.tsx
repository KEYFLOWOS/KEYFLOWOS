"use client";

import { useEffect, useRef } from "react";

export type LatticeMood = "amber" | "teal" | "violet" | "emerald" | "rose";

interface KeyLatticeFieldProps {
  /** Accent palette harmonizing with the active KEY workflow or surface. */
  mood?: LatticeMood;
  /** Incrementing this counter triggers a radial harmonic shockwave across the lattice. */
  pulse?: number;
  /** Optional className for layout positioning. */
  className?: string;
}

interface LatticeNode {
  baseAngle: number;
  radiusNorm: number;
  size: number;
  ring: number;
}

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5)); // ~137.507764 deg (Fibonacci phyllotaxis)

const MOOD_PALETTES: Record<LatticeMood, { primary: string; secondary: string }> = {
  amber: { primary: "249, 115, 22", secondary: "20, 184, 166" },
  teal: { primary: "20, 184, 166", secondary: "56, 189, 248" },
  violet: { primary: "167, 139, 250", secondary: "249, 115, 22" },
  emerald: { primary: "52, 211, 153", secondary: "20, 184, 166" },
  rose: { primary: "251, 113, 133", secondary: "249, 115, 22" },
};

function buildFibonacciNodes(count: number): LatticeNode[] {
  const nodes: LatticeNode[] = [];
  for (let i = 1; i <= count; i += 1) {
    const t = i / count;
    nodes.push({
      baseAngle: i * GOLDEN_ANGLE,
      radiusNorm: Math.sqrt(t),
      size: 1.1 + (1 - t) * 1.4,
      ring: Math.floor(Math.sqrt(t) * 5),
    });
  }
  return nodes;
}

const NODES = buildFibonacciNodes(72);

/**
 * Interactive mathematical geometric progression canvas (golden-angle Fibonacci lattice
 * with concentric harmonic rings, magnetic pointer/touch refraction, and state shockwaves).
 * Purely decorative (`aria-hidden="true"`), GPU-friendly, and reduced-motion compliant.
 */
export function KeyLatticeField({
  mood = "amber",
  pulse = 0,
  className = "",
}: KeyLatticeFieldProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pointerRef = useRef<{ x: number; y: number; active: boolean }>({
    x: 0.5,
    y: 0.5,
    active: false,
  });
  const shockwavesRef = useRef<number[]>([]);
  const moodRef = useRef<LatticeMood>(mood);

  useEffect(() => {
    moodRef.current = mood;
  }, [mood]);

  useEffect(() => {
    if (pulse > 0) {
      shockwavesRef.current.push(0);
      if (shockwavesRef.current.length > 4) shockwavesRef.current.shift();
    }
  }, [pulse]);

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

    let rafId = 0;
    let width = 0;
    let height = 0;
    let phase = 0;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = Math.max(1, rect.width);
      height = Math.max(1, rect.height);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const onPointerMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const nx = (e.clientX - rect.left) / rect.width;
      const ny = (e.clientY - rect.top) / rect.height;
      pointerRef.current = {
        x: Math.max(0, Math.min(1, nx)),
        y: Math.max(0, Math.min(1, ny)),
        active: nx >= -0.1 && nx <= 1.1 && ny >= -0.1 && ny <= 1.1,
      };
    };

    const onPointerLeave = () => {
      pointerRef.current.active = false;
    };

    const drawFrame = () => {
      ctx.clearRect(0, 0, width, height);
      const cx = width * 0.5;
      const cy = height * 0.48;
      const maxR = Math.min(width, height) * 0.46;
      const palette = MOOD_PALETTES[moodRef.current] ?? MOOD_PALETTES.amber;
      const px = pointerRef.current.x * width;
      const py = pointerRef.current.y * height;

      // Concentric sacred-geometry orbital rings (golden-ratio step radii)
      const ringRatios = [0.236, 0.382, 0.618, 0.854, 1.0];
      for (let rIdx = 0; rIdx < ringRatios.length; rIdx += 1) {
        const radius = maxR * ringRatios[rIdx];
        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0, Math.PI * 2);
        ctx.strokeStyle =
          rIdx % 2 === 0
            ? `rgba(${palette.primary}, 0.08)`
            : `rgba(${palette.secondary}, 0.06)`;
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      // Compute warped Fibonacci node positions
      const coords: Array<{ x: number; y: number; boost: number; size: number }> = [];
      const activeWaves = shockwavesRef.current;

      for (let i = 0; i < NODES.length; i += 1) {
        const node = NODES[i];
        const angle = node.baseAngle + phase * (0.14 + (1 - node.radiusNorm) * 0.12);
        let r = node.radiusNorm * maxR;

        // Apply expanding harmonic shockwave displacement
        let waveBoost = 0;
        for (let w = 0; w < activeWaves.length; w += 1) {
          const distToWave = Math.abs(node.radiusNorm - activeWaves[w]);
          if (distToWave < 0.14) {
            const crest = 1 - distToWave / 0.14;
            r += crest * 12;
            waveBoost = Math.max(waveBoost, crest);
          }
        }

        let x = cx + Math.cos(angle) * r;
        let y = cy + Math.sin(angle) * r * 0.84;

        // Magnetic pointer/touch gravity field
        let pointerBoost = 0;
        if (pointerRef.current.active) {
          const dx = px - x;
          const dy = py - y;
          const dist = Math.hypot(dx, dy);
          const influenceRadius = Math.max(140, maxR * 0.42);
          if (dist < influenceRadius && dist > 1) {
            const pull = (1 - dist / influenceRadius) ** 2;
            x += dx * pull * 0.18;
            y += dy * pull * 0.18;
            pointerBoost = pull;
          }
        }

        coords.push({
          x,
          y,
          boost: Math.min(1, waveBoost * 0.9 + pointerBoost),
          size: node.size + waveBoost * 1.4 + pointerBoost * 1.2,
        });
      }

      // Connect Fibonacci spiral neighbors (F_5 = 5, F_8 = 8) for crisp geometric lattice
      const strides = [5, 8];
      for (const stride of strides) {
        for (let i = 0; i + stride < coords.length; i += 1) {
          const a = coords[i];
          const b = coords[i + stride];
          const energy = Math.max(a.boost, b.boost);
          const alpha = 0.045 + energy * 0.24;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.strokeStyle =
            stride === 5
              ? `rgba(${palette.primary}, ${alpha.toFixed(3)})`
              : `rgba(${palette.secondary}, ${(alpha * 0.85).toFixed(3)})`;
          ctx.lineWidth = energy > 0.25 ? 1.15 : 0.75;
          ctx.stroke();
        }
      }

      // Draw luminous vertices
      for (let i = 0; i < coords.length; i += 1) {
        const pt = coords[i];
        const alpha = 0.22 + pt.boost * 0.68;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
        ctx.fillStyle =
          i % 3 === 0
            ? `rgba(${palette.secondary}, ${alpha.toFixed(3)})`
            : `rgba(${palette.primary}, ${alpha.toFixed(3)})`;
        ctx.fill();
      }

      // Render active expanding shockwave rings
      for (let w = activeWaves.length - 1; w >= 0; w -= 1) {
        const progress = activeWaves[w];
        const alpha = Math.max(0, (1 - progress) * 0.38);
        ctx.beginPath();
        ctx.ellipse(
          cx,
          cy,
          Math.max(4, progress * maxR * 1.12),
          Math.max(4, progress * maxR * 1.12 * 0.84),
          0,
          0,
          Math.PI * 2,
        );
        ctx.strokeStyle = `rgba(${palette.primary}, ${alpha.toFixed(3)})`;
        ctx.lineWidth = 1.6;
        ctx.stroke();
        activeWaves[w] = progress + 0.022;
        if (activeWaves[w] >= 1.15) activeWaves.splice(w, 1);
      }
    };

    resize();
    drawFrame();

    window.addEventListener("resize", resize);
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("pointerleave", onPointerLeave);

    if (!reducedMotion) {
      const tick = () => {
        if (!document.hidden) {
          phase += 0.008;
          drawFrame();
        }
        rafId = window.requestAnimationFrame(tick);
      };
      rafId = window.requestAnimationFrame(tick);
    }

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerleave", onPointerLeave);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`pointer-events-none select-none ${className}`}
    />
  );
}
