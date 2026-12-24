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

interface TrailPoint {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
}

interface PulsePacket {
  fromIdx: number;
  toIdx: number;
  t: number;
  speed: number;
}

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5)); // ~137.507764 deg (Fibonacci phyllotaxis)

const MOOD_PALETTES: Record<
  LatticeMood,
  { primary: string; secondary: string; primaryVec: [number, number, number]; secondaryVec: [number, number, number] }
> = {
  amber: {
    primary: "249, 115, 22",
    secondary: "20, 184, 166",
    primaryVec: [0.976, 0.451, 0.086],
    secondaryVec: [0.078, 0.722, 0.651],
  },
  teal: {
    primary: "20, 184, 166",
    secondary: "56, 189, 248",
    primaryVec: [0.078, 0.722, 0.651],
    secondaryVec: [0.22, 0.741, 0.973],
  },
  violet: {
    primary: "167, 139, 250",
    secondary: "249, 115, 22",
    primaryVec: [0.655, 0.545, 0.98],
    secondaryVec: [0.976, 0.451, 0.086],
  },
  emerald: {
    primary: "52, 211, 153",
    secondary: "20, 184, 166",
    primaryVec: [0.204, 0.827, 0.6],
    secondaryVec: [0.078, 0.722, 0.651],
  },
  rose: {
    primary: "251, 113, 133",
    secondary: "249, 115, 22",
    primaryVec: [0.984, 0.443, 0.522],
    secondaryVec: [0.976, 0.451, 0.086],
  },
};

const VERT_SRC = `#version 300 es
precision highp float;
const vec2 POS[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
out vec2 vUv;
void main() {
  vec2 p = POS[gl_VertexID];
  vUv = p * 0.5 + 0.5;
  gl_Position = vec4(p, 0.0, 1.0);
}`;

const FRAG_SRC = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform vec2 uRes;
uniform float uTime;
uniform vec2 uPointer;
uniform float uPointerActive;
uniform vec3 uPrimary;
uniform vec3 uSecondary;

void main() {
  vec2 uv = (gl_FragCoord.xy - 0.5 * uRes) / max(1.0, min(uRes.x, uRes.y));
  float r = length(uv);
  float a = atan(uv.y, uv.x);

  // Subtle sacred interference harmonics
  float wave = sin(r * 16.0 - uTime * 1.15) * 0.5 + 0.5;
  float hex = cos(a * 6.0 + uTime * 0.25) * 0.5 + 0.5;
  float halo = exp(-r * 2.35) * (0.24 + 0.14 * wave * hex);

  vec2 ptr = (uPointer - 0.5) * vec2(uRes.x / max(1.0, min(uRes.x, uRes.y)), uRes.y / max(1.0, min(uRes.x, uRes.y)));
  float pDist = length(uv - ptr);
  float ptrGlow = uPointerActive * exp(-pDist * 3.8) * 0.22;

  vec3 col = mix(uSecondary, uPrimary, clamp(0.35 + 0.45 * hex + ptrGlow, 0.0, 1.0));
  float alpha = clamp(halo + ptrGlow, 0.0, 0.42);
  fragColor = vec4(col * alpha, alpha);
}`;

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

/** Draw one of the 6 KEY Sacred Rune glyphs (pure vector geometry, zero text). */
function drawSacredRune(ctx: CanvasRenderingContext2D, idx: number, x: number, y: number, r: number) {
  ctx.beginPath();
  switch (idx % 6) {
    case 0: // Key Diamond
      ctx.moveTo(x, y - r);
      ctx.lineTo(x + r * 0.72, y);
      ctx.lineTo(x, y + r);
      ctx.lineTo(x - r * 0.72, y);
      ctx.closePath();
      ctx.moveTo(x, y - r * 0.45);
      ctx.lineTo(x, y + r * 0.45);
      break;
    case 1: // Tri-node Axis
      ctx.moveTo(x, y - r);
      ctx.lineTo(x + r * 0.86, y + r * 0.55);
      ctx.lineTo(x - r * 0.86, y + r * 0.55);
      ctx.closePath();
      break;
    case 2: // Ledger Flow Bars
      ctx.moveTo(x - r * 0.7, y - r * 0.45);
      ctx.lineTo(x + r * 0.7, y - r * 0.45);
      ctx.moveTo(x - r * 0.45, y);
      ctx.lineTo(x + r * 0.7, y);
      ctx.moveTo(x - r * 0.7, y + r * 0.45);
      ctx.lineTo(x + r * 0.45, y + r * 0.45);
      break;
    case 3: // Temporal Vesica
      ctx.arc(x - r * 0.35, y, r * 0.55, 0, Math.PI * 2);
      ctx.moveTo(x + r * 0.9, y);
      ctx.arc(x + r * 0.35, y, r * 0.55, 0, Math.PI * 2);
      break;
    case 4: // Genome Helix Cross
      ctx.moveTo(x - r * 0.65, y - r * 0.75);
      ctx.lineTo(x + r * 0.65, y + r * 0.75);
      ctx.moveTo(x + r * 0.65, y - r * 0.75);
      ctx.lineTo(x - r * 0.65, y + r * 0.75);
      ctx.moveTo(x - r * 0.5, y);
      ctx.lineTo(x + r * 0.5, y);
      break;
    default: // Hexagonal Gate
      for (let k = 0; k < 6; k += 1) {
        const ang = (k * Math.PI) / 3;
        const px = x + Math.cos(ang) * r * 0.8;
        const py = y + Math.sin(ang) * r * 0.8;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      break;
  }
  ctx.stroke();
}

function initWebGL2(canvas: HTMLCanvasElement) {
  let gl: WebGL2RenderingContext | null = null;
  try {
    gl = canvas.getContext("webgl2", { alpha: true, antialias: false, depth: false, stencil: false });
  } catch {
    return null;
  }
  if (!gl) return null;

  const compile = (type: number, src: string) => {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, src);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      gl.deleteShader(shader);
      return null;
    }
    return shader;
  };

  const vs = compile(gl.VERTEX_SHADER, VERT_SRC);
  const fs = compile(gl.FRAGMENT_SHADER, FRAG_SRC);
  if (!vs || !fs) return null;

  const program = gl.createProgram();
  if (!program) return null;
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }

  return {
    gl,
    program,
    uRes: gl.getUniformLocation(program, "uRes"),
    uTime: gl.getUniformLocation(program, "uTime"),
    uPointer: gl.getUniformLocation(program, "uPointer"),
    uPointerActive: gl.getUniformLocation(program, "uPointerActive"),
    uPrimary: gl.getUniformLocation(program, "uPrimary"),
    uSecondary: gl.getUniformLocation(program, "uSecondary"),
  };
}

/**
 * Dual-Layer KEY Sacred OS Field:
 *   Layer 1: WebGL2 GLSL harmonic interference shader (graceful fallback if unavailable)
 *   Layer 2: 60fps 2D Canvas with Seed of Life, Metatron's Cube, Golden-Angle Fibonacci Lattice,
 *            6 KEY Sacred Rune glyphs, code-flow pulse packets, and physics-damped kinetic ribbon trail.
 * Purely decorative (`aria-hidden="true"`), GPU-friendly, and reduced-motion compliant.
 */
export function KeyLatticeField({
  mood = "amber",
  pulse = 0,
  className = "",
}: KeyLatticeFieldProps) {
  const glCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pointerRef = useRef<{ x: number; y: number; active: boolean }>({
    x: 0.5,
    y: 0.5,
    active: false,
  });
  const trailRef = useRef<TrailPoint[]>([]);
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
    const glCanvas = glCanvasRef.current;
    if (!canvas) return;
    if (typeof navigator !== "undefined" && /jsdom/i.test(navigator.userAgent)) return;

    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = canvas.getContext("2d");
    } catch {
      return;
    }
    if (!ctx) return;

    const glState = glCanvas ? initWebGL2(glCanvas) : null;

    const reducedMotion =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let rafId = 0;
    let width = 0;
    let height = 0;
    let phase = 0;

    // Seed deterministic code-flow pulse packets along Fibonacci F5/F8 edges
    const packets: PulsePacket[] = Array.from({ length: 10 }, (_, idx) => ({
      fromIdx: (idx * 7) % (NODES.length - 8),
      toIdx: ((idx * 7) % (NODES.length - 8)) + (idx % 2 === 0 ? 5 : 8),
      t: (idx * 0.13) % 1,
      speed: 0.008 + (idx % 3) * 0.004,
    }));

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = Math.max(1, rect.width);
      height = Math.max(1, rect.height);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      if (glCanvas && glState) {
        glCanvas.width = Math.round(width * Math.min(dpr, 1.5));
        glCanvas.height = Math.round(height * Math.min(dpr, 1.5));
        glState.gl.viewport(0, 0, glCanvas.width, glCanvas.height);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const nx = (e.clientX - rect.left) / rect.width;
      const ny = (e.clientY - rect.top) / rect.height;
      const inside = nx >= -0.1 && nx <= 1.1 && ny >= -0.1 && ny <= 1.1;
      pointerRef.current = {
        x: Math.max(0, Math.min(1, nx)),
        y: Math.max(0, Math.min(1, ny)),
        active: inside,
      };
      if (inside && !reducedMotion) {
        const tx = e.clientX - rect.left;
        const ty = e.clientY - rect.top;
        const prev = trailRef.current[trailRef.current.length - 1];
        trailRef.current.push({
          x: tx,
          y: ty,
          vx: prev ? (tx - prev.x) * 0.18 : 0,
          vy: prev ? (ty - prev.y) * 0.18 : 0,
          life: 1,
        });
        if (trailRef.current.length > 22) trailRef.current.shift();
      }
    };

    const onPointerLeave = () => {
      pointerRef.current.active = false;
    };

    const drawShader = (palette: (typeof MOOD_PALETTES)[LatticeMood]) => {
      if (!glState || !glCanvas) return;
      const { gl, program } = glState;
      gl.useProgram(program);
      gl.uniform2f(glState.uRes, glCanvas.width, glCanvas.height);
      gl.uniform1f(glState.uTime, phase * 1.8);
      gl.uniform2f(glState.uPointer, pointerRef.current.x, 1 - pointerRef.current.y);
      gl.uniform1f(glState.uPointerActive, pointerRef.current.active ? 1 : 0);
      gl.uniform3fv(glState.uPrimary, palette.primaryVec);
      gl.uniform3fv(glState.uSecondary, palette.secondaryVec);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };

    const drawFrame = () => {
      const palette = MOOD_PALETTES[moodRef.current] ?? MOOD_PALETTES.amber;
      drawShader(palette);

      ctx.clearRect(0, 0, width, height);
      const cx = width * 0.5;
      const cy = height * 0.48;
      const maxR = Math.min(width, height) * 0.46;
      const px = pointerRef.current.x * width;
      const py = pointerRef.current.y * height;

      // 1. Seed of Life (7 overlapping sacred circles at center)
      const seedR = maxR * 0.14;
      ctx.strokeStyle = `rgba(${palette.primary}, 0.09)`;
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      ctx.arc(cx, cy, seedR, 0, Math.PI * 2);
      ctx.stroke();
      for (let k = 0; k < 6; k += 1) {
        const a = (k * Math.PI) / 3 + phase * 0.12;
        ctx.beginPath();
        ctx.arc(cx + Math.cos(a) * seedR, cy + Math.sin(a) * seedR, seedR, 0, Math.PI * 2);
        ctx.stroke();
      }

      // 2. Metatron's Cube (inner + outer hexagonal vertices with sacred struts)
      const metaInner = maxR * 0.28;
      const metaOuter = maxR * 0.56;
      const metaPts: Array<{ x: number; y: number }> = [];
      for (let k = 0; k < 6; k += 1) {
        const a = (k * Math.PI) / 3 - phase * 0.06;
        metaPts.push({ x: cx + Math.cos(a) * metaInner, y: cy + Math.sin(a) * metaInner * 0.84 });
      }
      for (let k = 0; k < 6; k += 1) {
        const a = (k * Math.PI) / 3 - phase * 0.06;
        metaPts.push({ x: cx + Math.cos(a) * metaOuter, y: cy + Math.sin(a) * metaOuter * 0.84 });
      }
      ctx.strokeStyle = `rgba(${palette.secondary}, 0.065)`;
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      for (let k = 0; k < 6; k += 1) {
        const i1 = metaPts[k];
        const i2 = metaPts[(k + 1) % 6];
        const o1 = metaPts[6 + k];
        const o2 = metaPts[6 + ((k + 1) % 6)];
        const oOpp = metaPts[6 + ((k + 2) % 6)];
        ctx.moveTo(i1.x, i1.y);
        ctx.lineTo(i2.x, i2.y);
        ctx.moveTo(o1.x, o1.y);
        ctx.lineTo(o2.x, o2.y);
        ctx.moveTo(i1.x, i1.y);
        ctx.lineTo(o1.x, o1.y);
        ctx.moveTo(o1.x, o1.y);
        ctx.lineTo(oOpp.x, oOpp.y);
      }
      ctx.stroke();

      // 3. Concentric golden-ratio orbital rings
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

      // 4. 6 KEY Sacred Rune Glyphs orbiting the outer harmonic ring
      const runeOrbitR = maxR * 0.854;
      ctx.lineWidth = 1.1;
      for (let k = 0; k < 6; k += 1) {
        const a = (k * Math.PI) / 3 + phase * 0.08;
        const rx = cx + Math.cos(a) * runeOrbitR;
        const ry = cy + Math.sin(a) * runeOrbitR * 0.84;
        ctx.strokeStyle =
          k % 2 === 0 ? `rgba(${palette.primary}, 0.24)` : `rgba(${palette.secondary}, 0.22)`;
        drawSacredRune(ctx, k, rx, ry, 7.5);
      }

      // 5. Compute warped Fibonacci phyllotaxis node positions
      const coords: Array<{ x: number; y: number; boost: number; size: number }> = [];
      const activeWaves = shockwavesRef.current;

      for (let i = 0; i < NODES.length; i += 1) {
        const node = NODES[i];
        const angle = node.baseAngle + phase * (0.14 + (1 - node.radiusNorm) * 0.12);
        let r = node.radiusNorm * maxR;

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

      // 6. Connect Fibonacci spiral neighbors (F_5 = 5, F_8 = 8)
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

      // 7. Code-flow pulse packets gliding along Fibonacci strands
      if (!reducedMotion) {
        for (let pIdx = 0; pIdx < packets.length; pIdx += 1) {
          const pkt = packets[pIdx];
          const a = coords[pkt.fromIdx];
          const b = coords[pkt.toIdx];
          if (a && b) {
            const x = a.x + (b.x - a.x) * pkt.t;
            const y = a.y + (b.y - a.y) * pkt.t;
            ctx.beginPath();
            ctx.arc(x, y, 2.0, 0, Math.PI * 2);
            ctx.fillStyle =
              pIdx % 2 === 0
                ? `rgba(${palette.primary}, 0.72)`
                : `rgba(${palette.secondary}, 0.72)`;
            ctx.fill();
          }
          pkt.t += pkt.speed;
          if (pkt.t >= 1) {
            pkt.t = 0;
            pkt.fromIdx = (pkt.fromIdx + 5) % (NODES.length - 8);
            pkt.toIdx = pkt.fromIdx + (pIdx % 2 === 0 ? 5 : 8);
          }
        }
      }

      // 8. Luminous Fibonacci vertices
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

      // 9. Physics-damped finger/cursor kinetic ribbon trail
      const trail = trailRef.current;
      if (trail.length > 1) {
        for (let i = 1; i < trail.length; i += 1) {
          const prev = trail[i - 1];
          const curr = trail[i];
          curr.x += curr.vx * 0.25;
          curr.y += curr.vy * 0.25;
          curr.vx *= 0.88;
          curr.vy *= 0.88;
          curr.life -= 0.032;
          if (curr.life > 0) {
            ctx.beginPath();
            ctx.moveTo(prev.x, prev.y);
            ctx.lineTo(curr.x, curr.y);
            ctx.strokeStyle = `rgba(${palette.primary}, ${(curr.life * 0.36).toFixed(3)})`;
            ctx.lineWidth = Math.max(0.6, curr.life * 2.4);
            ctx.lineCap = "round";
            ctx.stroke();
          }
        }
        trail[0].life -= 0.032;
        while (trail.length > 0 && trail[0].life <= 0) trail.shift();
      }

      // 10. Expanding harmonic shockwave rings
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
      if (glState) {
        glState.gl.deleteProgram(glState.program);
      }
    };
  }, []);

  return (
    <div aria-hidden="true" className={`pointer-events-none relative select-none ${className}`}>
      <canvas
        ref={glCanvasRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full"
      />
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="pointer-events-none relative h-full w-full"
      />
    </div>
  );
}
