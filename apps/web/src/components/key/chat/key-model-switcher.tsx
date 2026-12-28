"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Cpu } from "lucide-react";
import { cn } from "@/lib/utils";
import { useTopmostEscape } from "@/components/ui/overlay-stack";
import { fetchAiFabricStatus, type AiFabricStatusResponse } from "@/lib/api/ai-fabric";
import { getStoredBusinessId } from "@/lib/workspace";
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
  { provider: "ollama", modelId: "qwen2.5-coder:7b", label: "Local Ollama ($0)" },
];

export function KeyModelSwitcher({ disabled }: { disabled?: boolean }) {
  const { selectedModel, setSelectedModel } = useKeyChat();
  const [open, setOpen] = useState(false);
  const [fabricStatus, setFabricStatus] = useState<AiFabricStatusResponse | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  const closeMenu = useCallback(() => setOpen(false), []);
  useTopmostEscape(open, rootRef, closeMenu);

  useEffect(() => {
    const businessId = getStoredBusinessId();
    if (!businessId) return;
    let cancelled = false;
    fetchAiFabricStatus(businessId)
      .then(({ data }) => {
        if (!cancelled && data) setFabricStatus(data);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          console.warn(
            "[KeyModelSwitcher] non-fatal fabric status fetch error:",
            err instanceof Error ? err.message : String(err),
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const installed = fabricStatus?.installedModels ?? [];
    if (selectedModel.provider !== "ollama" || installed.length === 0) return;
    if (selectedModel.modelId && installed.includes(selectedModel.modelId)) return;
    const nextModel = fabricStatus?.defaultOllamaModel ?? installed[0];
    if (nextModel) {
      setSelectedModel({
        provider: "ollama",
        modelId: nextModel,
        label: `Local Ollama (${nextModel})`,
      });
    }
  }, [fabricStatus, selectedModel.provider, selectedModel.modelId, setSelectedModel]);

  const modelOptions = useMemo<KeyModelPreference[]>(() => {
    const installed = fabricStatus?.installedModels ?? [];
    const baseWithoutOllama = KEY_HUB_MODEL_OPTIONS.filter((opt) => opt.provider !== "ollama");
    if (installed.length > 0) {
      const ollamaEntries: KeyModelPreference[] = installed.map((modelId) => ({
        provider: "ollama",
        modelId,
        label: installed.length === 1 ? "Local Ollama ($0)" : `Ollama · ${modelId}`,
      }));
      return [...baseWithoutOllama, ...ollamaEntries];
    }
    const fallbackModel = fabricStatus?.defaultOllamaModel || "qwen2.5-coder:7b";
    return [
      ...baseWithoutOllama,
      { provider: "ollama", modelId: fallbackModel, label: "Local Ollama ($0)" },
    ];
  }, [fabricStatus]);

  useEffect(() => {
    if (!open) return;
    const onMouseDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onMouseDown);
    return () => {
      document.removeEventListener("mousedown", onMouseDown);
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
        <span className="max-w-[150px] truncate">{selectedModel.label}</span>
        <ChevronDown className="h-3 w-3 shrink-0 opacity-70" />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label="AI model providers"
          className="absolute bottom-full left-0 mb-2 w-64 rounded-xl border border-border/60 bg-card p-1 shadow-lg z-30"
        >
          <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            LLM Backend (Governed by KEY)
          </div>
          {modelOptions.map((opt) => {
            const isActive =
              selectedModel.provider === opt.provider &&
              (opt.provider !== "ollama" || selectedModel.modelId === opt.modelId);
            return (
              <button
                key={`${opt.provider}:${opt.modelId ?? "auto"}`}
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
