"use client";

import { motion } from "framer-motion";
import { ArrowRight, Check, Loader2, Sparkles, Zap } from "lucide-react";
import {
  InlineCashflowPulseCard,
  InlineContactDeckCard,
} from "@/components/key/void/key-void-micro-apps";
import { cn } from "@/lib/utils";
import type { LyricTurn } from "./void-speech.helpers";

export interface VoidLyricsTurnItemProps {
  turn: LyricTurn;
  distFromEnd: number;
  isCompactHeight: boolean;
  navigatingHref: string | null;
  onRunPrompt: (prompt: string) => void;
  onNavigate: (href: string) => void;
}

/**
 * Presentational lyric turn renderer extracted from `KeyVoidLyricsOS` (Wave 14).
 */
export function VoidLyricsTurnItem({
  turn,
  distFromEnd,
  isCompactHeight,
  navigatingHref,
  onRunPrompt,
  onNavigate,
}: VoidLyricsTurnItemProps) {
  const isRecent = distFromEnd <= 1;
  const isMid = distFromEnd === 2 || distFromEnd === 3;

  return (
    <motion.div
      initial={{ opacity: 0, y: 18 }}
      animate={{
        opacity: isRecent ? 1 : isMid ? 0.56 : 0.3,
        y: 0,
      }}
      transition={{ duration: 0.35, ease: "easeOut" }}
      className={cn(
        "flex flex-col gap-1.5 transition-opacity",
        turn.role === "user" ? "items-end text-right" : "items-start text-left",
      )}
    >
      <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.16em] text-neutral-500">
        <span className={turn.role === "user" ? "text-teal-300/90" : "text-orange-400/90"}>
          {turn.role === "user" ? "You" : "KEY"}
        </span>
        {turn.tier === "code" && typeof turn.latencyMs === "number" && (
          <span className="inline-flex items-center gap-1 rounded-full border border-white/[0.08] bg-white/[0.03] px-1.5 py-0.5 text-[9px] text-neutral-400">
            <Zap className="h-2.5 w-2.5 text-teal-400" />
            {turn.latencyMs}ms · $0
          </span>
        )}
        {turn.tier === "ollama" && (
          <span className="inline-flex items-center gap-1 rounded-full border border-teal-400/25 bg-teal-500/10 px-1.5 py-0.5 text-[9px] text-teal-300">
            <Sparkles className="h-2.5 w-2.5 text-teal-300" />
            {turn.engineLabel ?? "ollama · $0"}
            {typeof turn.latencyMs === "number" ? ` · ${(turn.latencyMs / 1000).toFixed(1)}s` : ""}
          </span>
        )}
        {turn.tier === "postgres" && (
          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-1.5 py-0.5 text-[9px] text-emerald-300">
            <Check className="h-2.5 w-2.5 text-emerald-300" />
            {turn.engineLabel ?? "Postgres · saved · $0"}
          </span>
        )}
      </div>

      <p
        className={cn(
          "max-w-full sm:max-w-[92%] break-words leading-snug tracking-[-0.015em]",
          isRecent
            ? turn.role === "key"
              ? isCompactHeight
                ? "text-sm sm:text-lg font-semibold text-[#faf8f5]"
                : "text-base sm:text-2xl font-semibold text-[#faf8f5]"
              : isCompactHeight
                ? "text-sm sm:text-base font-medium text-teal-200"
                : "text-base sm:text-xl font-medium text-teal-200"
            : "text-xs sm:text-base font-normal text-neutral-300",
        )}
      >
        {turn.text}
      </p>

      {turn.liveCard && (
        <div className="w-full mt-1.5 relative overflow-hidden rounded-2xl border border-white/[0.11] bg-[#08090d]/92 p-3.5 backdrop-blur-2xl text-left">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-teal-400/55 to-orange-400/55"
          />
          <div className="flex items-center justify-between gap-2 mb-2.5">
            <span className="text-xs font-semibold text-[#faf8f5]">{turn.liveCard.title}</span>
            {turn.liveCard.badge && (
              <span className="rounded-full border border-teal-400/30 bg-teal-500/10 px-2 py-0.5 font-mono text-[10px] text-teal-300">
                {turn.liveCard.badge}
              </span>
            )}
          </div>
          {turn.liveCard.stats && turn.liveCard.stats.length > 0 && (
            <div
              className={cn(
                "grid gap-2 mb-2.5",
                turn.liveCard.stats.length === 3 ? "grid-cols-3" : "grid-cols-2",
              )}
            >
              {turn.liveCard.stats.map((st) => (
                <div key={st.label} className="rounded-xl border border-white/[0.08] bg-white/[0.025] px-2.5 py-2">
                  <p className="font-mono text-[9px] uppercase tracking-wider text-neutral-400">{st.label}</p>
                  <p
                    className={cn(
                      "mt-0.5 text-sm sm:text-base font-bold tabular-nums",
                      st.tone === "teal" ? "text-teal-300" : "text-orange-300",
                    )}
                  >
                    {st.value}
                  </p>
                </div>
              ))}
            </div>
          )}
          {turn.liveCard.rows && turn.liveCard.rows.length > 0 && (
            <div className="space-y-1.5">
              {turn.liveCard.rows.map((row, rIdx) => (
                <div
                  key={`${row.title}-${rIdx}`}
                  className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.07] bg-white/[0.02] px-2.5 py-2"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#faf8f5] truncate">{row.title}</p>
                    {row.subtitle && <p className="text-[11px] text-neutral-400 truncate">{row.subtitle}</p>}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {row.value && <span className="text-xs font-semibold text-orange-300 tabular-nums">{row.value}</span>}
                    {row.runPrompt && (
                      <button
                        type="button"
                        onClick={() => onRunPrompt(row.runPrompt!)}
                        className="rounded-lg border border-orange-400/35 bg-orange-500/12 px-2 py-1 text-[11px] font-medium text-orange-200 hover:bg-orange-500/20"
                      >
                        {row.runLabel ?? "Run"}
                      </button>
                    )}
                    {row.secondaryPrompt && (
                      <button
                        type="button"
                        onClick={() => onRunPrompt(row.secondaryPrompt!)}
                        className="rounded-lg border border-teal-400/35 bg-teal-500/12 px-2 py-1 text-[11px] font-medium text-teal-200 hover:bg-teal-500/20"
                      >
                        {row.secondaryLabel ?? "Action"}
                      </button>
                    )}
                    {row.href && (
                      <button
                        type="button"
                        disabled={navigatingHref !== null}
                        onClick={() => onNavigate(row.href!)}
                        className="inline-flex items-center gap-1 rounded-lg border border-white/[0.1] bg-white/[0.04] px-2 py-1 text-[11px] font-medium text-neutral-200 hover:text-white disabled:opacity-60"
                      >
                        {navigatingHref === row.href && <Loader2 className="h-3 w-3 animate-spin" />}
                        <span>{navigatingHref === row.href ? "Opening…" : "Open"}</span>
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {turn.cashflowMicroApp && (
        <InlineCashflowPulseCard
          data={turn.cashflowMicroApp}
          onRunPrompt={onRunPrompt}
          onOpenRoute={onNavigate}
        />
      )}
      {turn.contactDeckMicroApp && (
        <InlineContactDeckCard
          totalCount={turn.contactDeckMicroApp.totalCount}
          contacts={turn.contactDeckMicroApp.contacts}
          onRunPrompt={onRunPrompt}
          onOpenRoute={onNavigate}
        />
      )}

      {turn.portalLinks && turn.portalLinks.length > 0 && (
        <div className="flex flex-wrap gap-2 pt-1">
          {turn.portalLinks.map((link) => {
            const isOpening = navigatingHref === link.href;
            return (
              <button
                key={`${turn.id}-${link.href}-${link.label}`}
                type="button"
                disabled={navigatingHref !== null}
                onClick={() => onNavigate(link.href)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-all active:scale-95 cursor-pointer disabled:opacity-65",
                  link.tone === "teal"
                    ? "border-teal-400/35 bg-teal-500/12 text-teal-200 hover:bg-teal-500/20"
                    : "border-orange-400/35 bg-orange-500/12 text-orange-200 hover:bg-orange-500/20",
                )}
              >
                <span>{isOpening ? "Opening…" : link.label}</span>
                {isOpening ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <ArrowRight className="h-3 w-3" />
                )}
              </button>
            );
          })}
        </div>
      )}
    </motion.div>
  );
}
