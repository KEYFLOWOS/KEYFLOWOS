"use client";

import { useId } from "react";

export interface KeyBrandMarkProps {
  /** Square pixel size (ideal for 16px–96px Tier-1 compact surfaces). */
  size?: number;
  /** "brand" uses KEYFLOWOS Solar Amber -> Unlock Gold -> Electric Teal; "mono" uses currentColor. */
  variant?: "brand" | "mono";
  className?: string;
}

/**
 * Tier-1 Canonical KEYFLOWOS Vector Mark (Logo B — 6-Fold Seed-of-Life Keyhole).
 * Scale-invariant from 16px favicon to 96px emblem; pairs directly with the
 * Tier-2 live 3D V9 Revolved Keyhole + Aurora Borealis DNA Spirit.
 */
export function KeyBrandMark({
  size = 32,
  variant = "brand",
  className = "",
}: KeyBrandMarkProps) {
  const gradId = useId();
  const isMono = variant === "mono";

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 128 128"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      {!isMono && (
        <defs>
          <linearGradient id={gradId} x1="16" y1="16" x2="112" y2="112" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FF7A1A" />
            <stop offset="50%" stopColor="#FFE074" />
            <stop offset="100%" stopColor="#14E6CC" />
          </linearGradient>
        </defs>
      )}

      {/* 6-Fold Interlocking Seed of Life */}
      <g
        stroke={isMono ? "currentColor" : `url(#${gradId})`}
        strokeWidth="6.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <circle cx="64" cy="40" r="24" />
        <circle cx="84.78" cy="52" r="24" />
        <circle cx="84.78" cy="76" r="24" />
        <circle cx="64" cy="88" r="24" />
        <circle cx="43.22" cy="76" r="24" />
        <circle cx="43.22" cy="52" r="24" />
      </g>

      {/* Central Keyhole Singularity */}
      <path
        d="M64 46C57.37 46 52 51.37 52 58C52 62.18 54.14 65.86 57.38 68.01L53.6 85H74.4L70.62 68.01C73.86 65.86 76 62.18 76 58C76 51.37 70.63 46 64 46Z"
        fill={isMono ? "currentColor" : "#000000"}
        stroke={isMono ? "none" : "#FFF8EB"}
        strokeWidth={isMono ? 0 : 3.6}
        strokeLinejoin="round"
      />
    </svg>
  );
}
