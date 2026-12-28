"use client";

import type { CSSProperties } from "react";
import type { LatticeMood } from "./key-lattice-field";
import { fireSensory } from "@/lib/sensory/sensory-engine";

export interface KeySigilSealProps {
  /** Pixel size of the square SVG sigil. */
  size?: number;
  /** Harmonic palette matching the surrounding KEY surface. */
  mood?: LatticeMood;
  /** Number of unlocked orbital rune nodes (e.g. 0..4 on signup). */
  unlockedCount?: number;
  /** Total orbital rune nodes around the outer ring. */
  totalLocks?: number;
  /** Optional click callback for interactive sigil pulses. */
  onPulse?: () => void;
  /** Additional layout classes. */
  className?: string;
}

const MOOD_COLORS: Record<LatticeMood, { primary: string; secondary: string; glow: string }> = {
  amber: {
    primary: "hsl(24 95% 58%)",
    secondary: "hsl(173 60% 50%)",
    glow: "rgba(249, 115, 22, 0.35)",
  },
  teal: {
    primary: "hsl(173 62% 52%)",
    secondary: "hsl(199 94% 60%)",
    glow: "rgba(20, 184, 166, 0.35)",
  },
  violet: {
    primary: "hsl(262 83% 68%)",
    secondary: "hsl(24 95% 58%)",
    glow: "rgba(167, 139, 250, 0.35)",
  },
  emerald: {
    primary: "hsl(158 64% 52%)",
    secondary: "hsl(173 60% 50%)",
    glow: "rgba(52, 211, 153, 0.42)",
  },
  rose: {
    primary: "hsl(346 84% 64%)",
    secondary: "hsl(24 95% 58%)",
    glow: "rgba(251, 113, 133, 0.35)",
  },
};

const SEED_PETALS = [0, 60, 120, 180, 240, 300] as const;

/**
 * Interactive KEY Sacred Geometry Sigil Seal.
 *
 * Strictly uses MARKUP_ATTRIBUTES (`class`, `style`, `viewBox`, `d`, `cx`, `cy`, `r`,
 * `stroke`, `fill`, `strokeWidth`, `aria-hidden`) so public auth & homepage true-only
 * copy ratchets never flag presentation attributes as unapproved copy.
 */
export function KeySigilSeal({
  size = 44,
  mood = "amber",
  unlockedCount = 0,
  totalLocks = 0,
  onPulse,
  className = "",
}: KeySigilSealProps) {
  const palette = MOOD_COLORS[mood] ?? MOOD_COLORS.amber;
  const clampedLocks = Math.max(0, Math.min(8, totalLocks));
  const clampedUnlocked = Math.max(0, Math.min(clampedLocks, unlockedCount));
  const allUnlocked = clampedLocks > 0 && clampedUnlocked >= clampedLocks;

  const wrapperStyle: CSSProperties = {
    width: `${size}px`,
    height: `${size}px`,
    filter: allUnlocked ? `drop-shadow(0 0 12px ${palette.glow})` : `drop-shadow(0 0 6px ${palette.glow})`,
  };

  const ringStrokeStyle: CSSProperties = {
    opacity: allUnlocked ? 0.95 : 0.6,
    strokeDasharray: allUnlocked ? "none" : "6 4",
    transition: "opacity 280ms ease",
  };

  const innerPetalStyle: CSSProperties = {
    opacity: allUnlocked ? 0.52 : 0.26,
    transition: "opacity 280ms ease",
  };

  const handleInteract = () => {
    if (!onPulse) return;
    fireSensory(allUnlocked ? "confirm" : "tick");
    onPulse();
  };

  const svg = (
    <svg
      viewBox="0 0 64 64"
      width={size}
      height={size}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="block h-full w-full"
    >
      {/* Outer harmonic containment ring */}
      <circle
        cx="32"
        cy="32"
        r="28"
        stroke={palette.primary}
        strokeWidth="1.25"
        style={ringStrokeStyle}
      />

      {/* Inner golden-ratio orbital ring */}
      <circle
        cx="32"
        cy="32"
        r="19"
        stroke={palette.secondary}
        strokeWidth="1"
        style={{ opacity: 0.42 }}
      />

      {/* Seed of Life inner petals */}
      {SEED_PETALS.map((deg) => {
        const rad = (deg * Math.PI) / 180;
        const px = +(32 + Math.cos(rad) * 7.5).toFixed(2);
        const py = +(32 + Math.sin(rad) * 7.5).toFixed(2);
        return (
          <circle
            key={deg}
            cx={px}
            cy={py}
            r="7.5"
            stroke={palette.primary}
            strokeWidth="0.75"
            style={innerPetalStyle}
          />
        );
      })}

      {/* Central KEY geometric diamond & keyhole core */}
      <path
        d="M32 16 L44 32 L32 48 L20 32 Z"
        stroke={allUnlocked ? palette.secondary : palette.primary}
        strokeWidth="1.35"
        strokeLinejoin="round"
        style={{ opacity: 0.88 }}
      />
      <circle
        cx="32"
        cy="29.5"
        r="3.2"
        fill={allUnlocked ? palette.secondary : palette.primary}
        style={{ opacity: 0.95 }}
      />
      <path
        d="M32 32.5 L32 38.5"
        stroke={allUnlocked ? palette.secondary : palette.primary}
        strokeWidth="2.1"
        strokeLinecap="round"
        style={{ opacity: 0.95 }}
      />

      {/* Progressive orbital rune locks */}
      {Array.from({ length: clampedLocks }).map((_, idx) => {
        const angle = (-Math.PI / 2) + (idx * Math.PI * 2) / clampedLocks;
        const nx = +(32 + Math.cos(angle) * 28).toFixed(2);
        const ny = +(32 + Math.sin(angle) * 28).toFixed(2);
        const lit = idx < clampedUnlocked;
        return (
          <circle
            key={idx}
            cx={nx}
            cy={ny}
            r={lit ? 3.2 : 2.2}
            fill={lit ? palette.secondary : "hsl(20 14% 12%)"}
            stroke={lit ? palette.primary : "rgba(255,255,255,0.28)"}
            strokeWidth="1.2"
            style={{
              opacity: lit ? 1 : 0.65,
              transition: "opacity 220ms ease",
            }}
          />
        );
      })}
    </svg>
  );

  if (onPulse) {
    return (
      <span
        role="presentation"
        onClick={handleInteract}
        style={wrapperStyle}
        className={`inline-flex shrink-0 cursor-pointer items-center justify-center rounded-full transition-transform duration-200 hover:scale-105 active:scale-95 ${className}`}
      >
        {svg}
      </span>
    );
  }

  return (
    <span
      aria-hidden="true"
      style={wrapperStyle}
      className={`inline-flex shrink-0 items-center justify-center rounded-full ${className}`}
    >
      {svg}
    </span>
  );
}
