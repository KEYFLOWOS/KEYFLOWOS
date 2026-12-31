"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { ArrowRight, Check, Copy, Loader2, MessageCircle, RotateCcw } from "lucide-react";
import { cn } from "@/lib/utils";
import type { VoidDraftCard } from "@/lib/key-void/void-command-engine";

export function KeyVoidDraftCard({
  draft,
  savingDraft,
  canUndo,
  copiedEmbed,
  onCopyEmbed,
  onApprove,
  onUndo,
  onDiscard,
  onOpenPortal,
}: {
  draft: VoidDraftCard | null;
  savingDraft: boolean;
  canUndo: boolean;
  copiedEmbed: boolean;
  onCopyEmbed: (snippet: string) => void;
  onApprove: (draft: VoidDraftCard) => void;
  onUndo: () => void;
  onDiscard: () => void;
  onOpenPortal: (href: string) => void;
}) {
  const [copiedShare, setCopiedShare] = useState(false);

  const handleCopyShare = (text: string) => {
    void navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedShare(true);
    window.setTimeout(() => setCopiedShare(false), 1800);
  };

  return (
    <AnimatePresence>
      {draft && draft.status !== "cancelled" && (
        <motion.div
          key={draft.id}
          initial={{ opacity: 0, y: 20, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 12, scale: 0.97 }}
          className="relative overflow-hidden rounded-2xl border border-white/[0.11] bg-[#08090d]/92 p-4 sm:p-5 backdrop-blur-2xl shadow-[0_24px_64px_-20px_rgba(0,0,0,0.95)]"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-orange-400/60 to-teal-400/55"
          />

          <div className="flex items-start justify-between gap-3 mb-3">
            <div>
              <h3 className="text-sm sm:text-base font-semibold text-[#faf8f5]">{draft.title}</h3>
              <p className="text-xs text-neutral-400 mt-0.5">{draft.subtitle}</p>
            </div>
            <span
              className={cn(
                "shrink-0 rounded-full border px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-wider",
                draft.status === "approved"
                  ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-300"
                  : "border-orange-400/35 bg-orange-500/12 text-orange-300",
              )}
            >
              {draft.status === "approved" ? "Confirmed" : "Live Draft"}
            </span>
          </div>

          <dl className="grid grid-cols-2 gap-2 mb-3.5">
            {draft.fields.map((f) => (
              <div
                key={f.key}
                className={cn(
                  "rounded-xl border px-2.5 py-2 transition-all duration-300",
                  f.justUpdated
                    ? "border-orange-400/55 bg-orange-500/10 shadow-[0_0_20px_-8px_rgba(249,115,22,0.5)]"
                    : "border-white/[0.08] bg-white/[0.025]",
                )}
              >
                <dt className="flex items-center justify-between gap-1 text-[9px] sm:text-[10px] font-mono uppercase tracking-wider text-neutral-400">
                  <span className="truncate">{f.label}</span>
                  {f.justUpdated && <span className="text-orange-300 shrink-0">Updated</span>}
                </dt>
                <dd className="mt-0.5 text-xs sm:text-sm font-semibold text-[#faf8f5] tabular-nums truncate">
                  {f.value}
                </dd>
              </div>
            ))}
          </dl>

          {draft.embedSnippet && (
            <div className="mb-4 rounded-xl border border-teal-400/25 bg-black/70 p-3">
              <div className="flex items-center justify-between mb-1.5">
                <span className="font-mono text-[10px] uppercase tracking-wider text-teal-300">
                  1-Line Universal Website Plug-In
                </span>
                <button
                  type="button"
                  onClick={() => onCopyEmbed(draft.embedSnippet ?? "")}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-teal-300 hover:text-white"
                >
                  {copiedEmbed ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                  <span>{copiedEmbed ? "Copied" : "Copy"}</span>
                </button>
              </div>
              <code className="block font-mono text-[11px] text-neutral-200 break-all">{draft.embedSnippet}</code>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            {draft.status !== "approved" ? (
              <>
                <button
                  type="button"
                  disabled={savingDraft}
                  onClick={() => onApprove(draft)}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#f97316] to-[#ea580c] px-4 py-2 text-xs font-semibold text-white hover:brightness-110 shadow-[0_0_24px_-6px_rgba(249,115,22,0.6)] active:scale-95 disabled:opacity-60 transition-all"
                >
                  {savingDraft ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                  <span>{savingDraft ? "Saving to Postgres…" : draft.primaryActionLabel}</span>
                </button>
                {canUndo && (
                  <button
                    type="button"
                    onClick={onUndo}
                    className="inline-flex items-center gap-1 rounded-xl border border-white/[0.1] bg-white/[0.03] px-3 py-2 text-xs font-medium text-neutral-300 hover:text-white transition-colors"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Undo</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onDiscard}
                  className="inline-flex items-center gap-1 rounded-xl border border-white/[0.08] px-3 py-2 text-xs text-neutral-400 hover:text-white transition-colors"
                >
                  Discard
                </button>
              </>
            ) : (
              <div className="flex flex-wrap items-center gap-2 w-full">
                {draft.shareAction && (
                  <>
                    <a
                      href={draft.shareAction.whatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 px-4 py-2 text-xs font-semibold text-white shadow-[0_0_24px_-6px_rgba(16,185,129,0.55)] hover:brightness-110 active:scale-95 transition-all"
                    >
                      <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{draft.shareAction.label}</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => handleCopyShare(draft.shareAction!.copyText)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-teal-400/35 bg-teal-500/12 px-3 py-2 text-xs font-medium text-teal-200 hover:bg-teal-500/20 transition-colors"
                    >
                      {copiedShare ? <Check className="h-3.5 w-3.5 text-emerald-300" /> : <Copy className="h-3.5 w-3.5" />}
                      <span>{copiedShare ? "Copied!" : "Copy Link & Msg"}</span>
                    </button>
                  </>
                )}
                {draft.portalLink && (
                  <button
                    type="button"
                    onClick={() => onOpenPortal(draft.portalLink!.href)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-4 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25 transition-colors"
                  >
                    <span>{draft.portalLink.label}</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
