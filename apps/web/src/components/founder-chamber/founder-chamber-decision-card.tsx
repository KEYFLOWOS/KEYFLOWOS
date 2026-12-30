"use client";

import { CheckCircle2, Loader2 } from "lucide-react";
import type { FounderDecisionItem } from "./founder-chamber-agent-room-types";

interface FounderDecisionCardProps {
  decision: FounderDecisionItem;
  selectedChoiceId: string;
  note: string;
  submitting: boolean;
  onSelectChoice: (choiceId: string) => void;
  onNoteChange: (note: string) => void;
  onSubmit: () => void;
}

export function FounderDecisionCard({
  decision,
  selectedChoiceId,
  note,
  submitting,
  onSelectChoice,
  onNoteChange,
  onSubmit,
}: FounderDecisionCardProps) {
  return (
    <div className="rounded-2xl border border-amber-400/25 bg-[#120e0b] p-3.5 space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <span className="text-[10px] font-mono text-amber-300/80">{decision.id}</span>
          <h4 className="text-sm font-semibold text-white">{decision.title}</h4>
        </div>
        <span className="shrink-0 rounded-full border border-white/[0.12] bg-white/[0.05] px-2 py-0.5 text-[10px] text-white/70">
          from {decision.from}
        </span>
      </div>

      <p className="text-xs text-white/80 leading-relaxed">{decision.question}</p>
      {decision.blastRadius && (
        <p className="text-[11px] text-teal-200/80 bg-teal-500/[0.08] border border-teal-400/20 rounded-xl px-2.5 py-1.5">
          <strong className="text-teal-300">Unblocks:</strong> {decision.blastRadius}
        </p>
      )}

      <div className="space-y-1.5">
        {decision.options.map((opt) => {
          const isSelected = selectedChoiceId === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => onSelectChoice(opt.id)}
              className={`w-full text-left rounded-xl border px-3 py-2 transition-colors ${
                isSelected
                  ? "border-[hsl(24_95%_55%/0.75)] bg-[hsl(24_95%_53%/0.16)] text-white"
                  : "border-white/[0.08] bg-white/[0.02] text-white/75 hover:bg-white/[0.05]"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium">{opt.label}</span>
                {opt.id === decision.recommendedOptionId && (
                  <span className="text-[10px] font-semibold text-amber-300">Recommended</span>
                )}
              </div>
              {opt.detail && <p className="mt-0.5 text-[11px] text-white/55">{opt.detail}</p>}
            </button>
          );
        })}
      </div>

      <div className="flex flex-col sm:flex-row gap-2">
        <input
          type="text"
          value={note}
          onChange={(e) => onNoteChange(e.target.value)}
          placeholder="Optional note for agents…"
          className="flex-1 min-h-[38px] rounded-xl border border-white/[0.1] bg-black/50 px-3 text-xs text-white placeholder:text-white/35 focus:outline-none focus:border-amber-400/60"
        />
        <button
          type="button"
          disabled={submitting}
          onClick={onSubmit}
          className="min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[hsl(24_95%_53%)] px-3.5 text-xs font-semibold text-white hover:bg-[hsl(24_95%_48%)] disabled:opacity-50 transition-colors"
        >
          {submitting ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <CheckCircle2 className="h-3.5 w-3.5" />
          )}
          <span>Sign & Unblock</span>
        </button>
      </div>
    </div>
  );
}
