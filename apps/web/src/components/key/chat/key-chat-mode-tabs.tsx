"use client";

import { LayoutGrid, Dna, Shield, TrendingUp, Users, Settings, LifeBuoy, Megaphone, Wrench } from "lucide-react";
import { cn } from "@/lib/utils";
import type { KeyChatMode } from "./types";

const MODES: { id: KeyChatMode; label: string; icon: React.ElementType; tone: string }[] = [
  { id: "general", label: "General", icon: LayoutGrid, tone: "text-primary" },
  { id: "genome_onboarding", label: "Genome", icon: Dna, tone: "text-violet-500" },
  { id: "executive", label: "Executive", icon: Shield, tone: "text-amber-500" },
  { id: "finance", label: "Finance", icon: TrendingUp, tone: "text-emerald-500" },
  { id: "sales", label: "Sales", icon: Users, tone: "text-primary" },
  { id: "operations", label: "Operations", icon: Settings, tone: "text-sky-500" },
  { id: "support", label: "Support", icon: LifeBuoy, tone: "text-rose-500" },
  { id: "marketing", label: "Marketing", icon: Megaphone, tone: "text-secondary" },
  { id: "operator", label: "Operator", icon: Wrench, tone: "text-primary" },
];

interface KeyChatModeTabsProps {
  mode: KeyChatMode;
  onChange: (mode: KeyChatMode) => void;
  className?: string;
}

export function KeyChatModeTabs({ mode, onChange, className }: KeyChatModeTabsProps) {
  return (
    <div
      className={cn(
        "flex items-center gap-1 p-1 rounded-xl bg-muted/30 border border-border/30 overflow-x-auto scrollbar-hide",
        className,
      )}
      role="tablist"
      aria-label="KEY Chat mode"
    >
      {MODES.map((m) => {
        const Icon = m.icon;
        const isActive = mode === m.id;
        return (
          <button
            key={m.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            aria-label={m.label}
            title={m.label}
            onClick={() => onChange(m.id)}
            className={cn(
              "flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-3 sm:px-2.5 py-2 sm:py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring shrink-0",
              isActive
                ? "bg-card text-foreground shadow-sm border border-border/40"
                : "text-muted-foreground hover:text-foreground hover:bg-muted/50",
            )}
          >
            <Icon className={cn("w-3.5 h-3.5 shrink-0", isActive ? m.tone : "text-muted-foreground")} aria-hidden="true" />
            <span>{m.label}</span>
          </button>
        );
      })}
    </div>
  );
}
