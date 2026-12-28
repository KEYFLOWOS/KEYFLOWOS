"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

interface ObsidianGlassCardProps {
  children: ReactNode;
  className?: string;
  /** Render the signature Solar-Amber to Sovereign-Teal 1px top hairline. */
  auroraHairline?: boolean;
}

/**
 * Canonical Obsidian Void × Sovereign Aurora glass surface primitive.
 * Automatically adapts between calibrated light mode and pure obsidian dark mode.
 */
export function ObsidianGlassCard({
  children,
  className,
  auroraHairline = false,
}: ObsidianGlassCardProps) {
  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-2xl border border-border/70 dark:border-white/[0.08] bg-card/80 dark:bg-[#08090c]/90 backdrop-blur-xl shadow-sm dark:shadow-[0_20px_50px_-24px_rgba(0,0,0,0.9)]",
        className,
      )}
    >
      {auroraHairline && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-orange-400/55 to-teal-400/45"
        />
      )}
      {children}
    </div>
  );
}

interface KpiMetricTileProps {
  label: string;
  value: string;
  sub?: string;
  tone?: "default" | "amber" | "teal";
  className?: string;
}

/**
 * Stripe / Mercury-grade tabular-nums KPI metric tile for financial and operational clarity.
 */
export function KpiMetricTile({
  label,
  value,
  sub,
  tone = "default",
  className,
}: KpiMetricTileProps) {
  return (
    <div
      className={cn(
        "rounded-xl border border-border/60 dark:border-white/[0.08] bg-background/70 dark:bg-white/[0.025] px-3.5 py-3 transition-colors hover:border-border dark:hover:border-white/[0.14]",
        className,
      )}
    >
      <dt className="text-[11px] font-medium text-muted-foreground">{label}</dt>
      <dd
        className={cn(
          "mt-1 font-mono text-base sm:text-lg font-bold tracking-tight tabular-nums",
          tone === "amber"
            ? "text-orange-500 dark:text-orange-400"
            : tone === "teal"
              ? "text-teal-600 dark:text-teal-300"
              : "text-foreground",
        )}
      >
        {value}
      </dd>
      {sub && <dd className="mt-0.5 text-[11px] text-muted-foreground">{sub}</dd>}
    </div>
  );
}

export type StatusPillTone = "amber" | "teal" | "emerald" | "rose" | "neutral";

const TONE_STYLES: Record<StatusPillTone, { wrap: string; dot: string }> = {
  amber: {
    wrap: "border-orange-500/30 bg-orange-500/10 text-orange-700 dark:text-orange-300",
    dot: "bg-orange-400",
  },
  teal: {
    wrap: "border-teal-500/30 bg-teal-500/10 text-teal-700 dark:text-teal-300",
    dot: "bg-teal-400",
  },
  emerald: {
    wrap: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
    dot: "bg-emerald-400",
  },
  rose: {
    wrap: "border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300",
    dot: "bg-red-400",
  },
  neutral: {
    wrap: "border-border/70 dark:border-white/[0.1] bg-muted/60 dark:bg-white/[0.05] text-muted-foreground",
    dot: "bg-neutral-400",
  },
};

interface StatusPillProps {
  label: string;
  tone?: StatusPillTone;
  className?: string;
}

/**
 * Semantic status pill with dot + text label (never relies on color alone).
 */
export function StatusPill({ label, tone = "neutral", className }: StatusPillProps) {
  const style = TONE_STYLES[tone];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-medium leading-tight",
        style.wrap,
        className,
      )}
    >
      <span aria-hidden="true" className={cn("h-1.5 w-1.5 rounded-full shrink-0", style.dot)} />
      <span>{label}</span>
    </span>
  );
}
