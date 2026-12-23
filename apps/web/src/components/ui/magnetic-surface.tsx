"use client";

import { useState, type CSSProperties, type PointerEvent, type ReactNode } from "react";

interface MagneticSurfaceProps {
  children: ReactNode;
  className?: string;
  /** Maximum 3D tilt angle in degrees (default 4deg). */
  maxTilt?: number;
  /** Accent HSL triplet for the specular pointer sheen, e.g. "24 95% 55%". */
  specularHsl?: string;
}

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * 3D Magnetic Specular Glass container.
 * Uses only `class` and `style` attributes so public auth & homepage copy ratchets stay clean.
 */
export function MagneticSurface({
  children,
  className = "",
  maxTilt = 4,
  specularHsl = "24 95% 55%",
}: MagneticSurfaceProps) {
  const [state, setState] = useState<{ rx: number; ry: number; sx: number; sy: number; active: boolean }>({
    rx: 0,
    ry: 0,
    sx: 50,
    sy: 25,
    active: false,
  });

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "touch") return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const nx = (e.clientX - rect.left) / rect.width;
    const ny = (e.clientY - rect.top) / rect.height;
    const reduced = prefersReducedMotion();
    setState({
      rx: reduced ? 0 : (0.5 - ny) * maxTilt * 2,
      ry: reduced ? 0 : (nx - 0.5) * maxTilt * 2,
      sx: nx * 100,
      sy: ny * 100,
      active: true,
    });
  };

  const handlePointerLeave = () => {
    setState((prev) => ({ ...prev, rx: 0, ry: 0, active: false }));
  };

  const containerStyle: CSSProperties = {
    transform: state.active
      ? `perspective(920px) rotateX(${state.rx.toFixed(2)}deg) rotateY(${state.ry.toFixed(2)}deg)`
      : "perspective(920px) rotateX(0deg) rotateY(0deg)",
    transition: state.active ? "transform 110ms ease-out" : "transform 320ms cubic-bezier(0.22, 1, 0.36, 1)",
    willChange: state.active ? "transform" : "auto",
  };

  const sheenStyle: CSSProperties = {
    opacity: state.active ? 1 : 0,
    background: `radial-gradient(380px circle at ${state.sx.toFixed(1)}% ${state.sy.toFixed(1)}%, hsl(${specularHsl} / 0.13), transparent 64%)`,
  };

  return (
    <div
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      style={containerStyle}
      className={`relative ${className}`}
    >
      <div
        aria-hidden="true"
        style={sheenStyle}
        className="pointer-events-none absolute inset-0 z-10 rounded-[inherit] transition-opacity duration-300"
      />
      {children}
    </div>
  );
}
