"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, Cpu } from "lucide-react";
import { cn } from "@/lib/utils";
import { useKeyChat } from "./key-chat-store";
import type { KeyModelPreference } from "./types";

export const KEY_HUB_MODEL_OPTIONS: readonly KeyModelPreference[] = [
  { provider: "auto", label: "Auto (KEY Router)" },
  { provider: "openai", modelId: "gpt-4o", label: "OpenAI GPT" },
  { provider: "anthropic", modelId: "claude-3-5-sonnet-20241022", label: "Anthropic Claude" },
  { provider: "google", modelId: "gemini-2.0-flash", label: "Google Gemini" },
  { provider: "xai", modelId: "grok-2", label: "xAI Grok" },
  { provider: "kimi", modelId: "moonshot-v1-8k", label: "Kimi (Moonshot)" },
  { provider: "openrouter", modelId: "openrouter/auto", label: "OpenRouter (All LLMs)" },
  { provider: "ollama", modelId: "llama-3.1-70b", label: "Local Ollama" },
];

export function KeyModelSwitcher({ disabled }: { disabled?: boolean }) {
  const { selectedModel, setSelectedModel } = useKeyChat();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onMouseDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onMouseDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Select AI model provider"
        className={cn(
          "inline-flex items-center gap-1.5 rounded-lg border border-border/60 bg-surface-muted/80 px-2 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-muted disabled:opacity-50",
          selectedModel.provider !== "auto" && "border-primary/40 bg-primary/10 text-primary",
        )}
      >
        <Cpu className="h-3.5 w-3.5 shrink-0" />
        <span className="max-w-[130px] truncate">{selectedModel.label}</span>
        <ChevronDown className="h-3 w-3 shrink-0 opacity-70" />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label="AI model providers"
          className="absolute bottom-full left-0 mb-2 w-60 rounded-xl border border-border/60 bg-card p-1 shadow-lg z-30"
        >
          <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            LLM Backend (Governed by KEY)
          </div>
          {KEY_HUB_MODEL_OPTIONS.map((opt) => {
            const isActive = selectedModel.provider === opt.provider;
            return (
              <button
                key={opt.provider}
                type="button"
                role="option"
                aria-selected={isActive}
                onClick={() => {
                  setSelectedModel(opt);
                  setOpen(false);
                }}
                className={cn(
                  "flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition-colors",
                  isActive
                    ? "bg-primary/10 font-medium text-primary"
                    : "text-foreground hover:bg-muted/70",
                )}
              >
                <div className="min-w-0">
                  <div className="truncate">{opt.label}</div>
                  {opt.modelId && (
                    <div className="truncate text-[10px] font-mono text-muted-foreground">
                      {opt.modelId}
                    </div>
                  )}
                </div>
                {isActive && <Check className="h-3.5 w-3.5 shrink-0 text-primary" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
