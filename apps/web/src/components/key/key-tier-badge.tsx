"use client";

import React from "react";
import { Cpu, Smartphone, Cloud } from "lucide-react";

export interface KeyTierBadgeProps {
  tier: "local-phone" | "local-gpu" | "cloud";
  model?: string;
  complexityScore?: number;
  className?: string;
}

const TIER_STYLES: Record<
  KeyTierBadgeProps["tier"],
  { label: string; tone: string; Icon: typeof Cpu }
> = {
  "local-phone": {
    label: "Phone Edge · $0",
    tone: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20",
    Icon: Smartphone,
  },
  "local-gpu": {
    label: "Local GPU · $0",
    tone: "bg-sky-500/10 text-sky-600 dark:text-sky-400 border-sky-500/20",
    Icon: Cpu,
  },
  cloud: {
    label: "Cloud Frontier",
    tone: "bg-violet-500/10 text-violet-600 dark:text-violet-400 border-violet-500/20",
    Icon: Cloud,
  },
};

export function KeyTierBadge({
  tier,
  model,
  complexityScore,
  className = "",
}: KeyTierBadgeProps) {
  const cfg = TIER_STYLES[tier] ?? TIER_STYLES.cloud;
  const Icon = cfg.Icon;
  const detail = [
    model ? model : null,
    typeof complexityScore === "number" ? `C=${complexityScore.toFixed(2)}` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <span
      data-testid="key-tier-badge"
      data-tier={tier}
      title={detail || cfg.label}
      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium ${cfg.tone} ${className}`}
    >
      <Icon className="h-3 w-3 shrink-0" />
      <span>{cfg.label}</span>
      {detail ? <span className="opacity-70 hidden sm:inline">· {detail}</span> : null}
    </span>
  );
}
