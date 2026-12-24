"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Layers, Plug, RefreshCw, ShieldCheck } from "lucide-react";
import { API_BASE, getAuthHeaders } from "@/lib/api";
import { cn } from "@/lib/utils";
import { useKeyChat } from "./key-chat-store";
import type { ConvergenceEpochClientView, KeyHubToolOption } from "./types";

export const KEY_HUB_TOOL_OPTIONS: readonly KeyHubToolOption[] = [
  {
    id: "convergence",
    label: "Living Constitution & Epoch",
    category: "convergence",
    description: "Anchor turns to the 563-clause Living Constitution & live burn-down ledger",
  },
  {
    id: "google-drive",
    label: "Google Drive Mirror",
    category: "connector",
    description: "Read/sync KEYFLOWOS coordination docs & files",
  },
  {
    id: "whatsapp",
    label: "WhatsApp Business",
    category: "connector",
    description: "Inbound/outbound messages & coexistence echoes",
  },
  {
    id: "calendar",
    label: "Google / Outlook Calendar",
    category: "connector",
    description: "Schedule availability, bookings & events",
  },
  {
    id: "payments",
    label: "Stripe & WiPay",
    category: "connector",
    description: "Invoices, payment links & reconciliation",
  },
  {
    id: "mcp",
    label: "MCP Tool Servers",
    category: "mcp",
    description: "GitHub, Slack, Notion & custom OAuth 2.1 MCP servers",
  },
];

interface KeyConvergenceHubDrawerProps {
  compact?: boolean;
}

export function KeyConvergenceHubDrawer({ compact = false }: KeyConvergenceHubDrawerProps) {
  const { enabledTools, toggleTool, setInput } = useKeyChat();
  const [open, setOpen] = useState(false);
  const [epoch, setEpoch] = useState<ConvergenceEpochClientView | null>(null);
  const [loading, setLoading] = useState(false);
  const [availability, setAvailability] = useState<"idle" | "live" | "standby">("idle");
  const rootRef = useRef<HTMLDivElement>(null);

  const fetchEpoch = useCallback(async (signal?: AbortSignal, showSpinner = false) => {
    if (showSpinner) setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/system/convergence/epoch`, {
        method: "GET",
        headers: {
          ...getAuthHeaders(),
        },
        signal,
      });
      if (!res.ok) {
        if (!signal?.aborted) setAvailability("standby");
        return;
      }
      const data = (await res.json()) as ConvergenceEpochClientView;
      if (signal?.aborted) return;
      if (data && typeof data.epochSha256 === "string") {
        setEpoch(data);
        setAvailability("live");
      } else {
        setAvailability("standby");
      }
    } catch (err) {
      if ((err as { name?: string })?.name !== "AbortError" && !signal?.aborted) {
        setAvailability("standby");
      }
    } finally {
      if (showSpinner && !signal?.aborted) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void fetchEpoch(controller.signal, false);
    }, 0);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [fetchEpoch]);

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

  const handleInsertConvergeCommand = () => {
    setInput(
      "Converge my active streams against the Living Constitution: summarize open PRs, conflicts, pending owner ratifications, and top burn-down actions.",
    );
    setOpen(false);
  };

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-label="Open Convergence & Tools Hub"
        className={cn(
          "inline-flex items-center gap-1.5 rounded-full border border-border/60 bg-muted/60 px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:bg-muted",
          availability === "live" && "border-teal-500/40 bg-teal-500/10 text-teal-700 dark:text-teal-300",
        )}
      >
        <Layers className="h-3.5 w-3.5 shrink-0" />
        {!compact && (
          <span>
            {availability === "live" && epoch
              ? `Epoch ${epoch.epochSha256.slice(0, 7)} · CAS ${epoch.ratings.constitutionalAlignmentScorePct}%`
              : `Hub · ${enabledTools.length} tools`}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="KEY Convergence & Tools Hub"
          className="absolute right-0 top-full mt-2 w-80 rounded-xl border border-border/60 bg-card p-3 shadow-xl z-40 space-y-3"
        >
          {/* Live Constitutional Convergence Section */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                <ShieldCheck className="h-3.5 w-3.5 text-teal-500" />
                <span>Constitutional Convergence</span>
              </div>
              <button
                type="button"
                onClick={() => void fetchEpoch(undefined, true)}
                disabled={loading}
                aria-label="Refresh convergence epoch"
                className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50"
              >
                <RefreshCw className={cn("h-3 w-3", loading && "animate-spin")} />
              </button>
            </div>

            {availability === "live" && epoch ? (
              <div className="rounded-lg border border-border/50 bg-muted/30 p-2 text-[11px] space-y-1.5">
                <div className="flex items-center justify-between font-mono">
                  <span className="text-muted-foreground">Epoch SHA</span>
                  <span className="text-foreground">{epoch.epochSha256.slice(0, 12)}</span>
                </div>
                <div className="grid grid-cols-3 gap-1.5 pt-1 text-center">
                  <div className="rounded bg-background/80 px-1.5 py-1">
                    <div className="text-[10px] text-muted-foreground">EFI</div>
                    <div className="font-semibold">{epoch.ratings.epochFreshnessIndexPct}%</div>
                  </div>
                  <div className="rounded bg-background/80 px-1.5 py-1">
                    <div className="text-[10px] text-muted-foreground">CAS</div>
                    <div className="font-semibold">{epoch.ratings.constitutionalAlignmentScorePct}%</div>
                  </div>
                  <div className="rounded bg-background/80 px-1.5 py-1">
                    <div className="text-[10px] text-muted-foreground">SCI</div>
                    <div className="font-semibold">{epoch.ratings.seamContentionIndex}</div>
                  </div>
                </div>
                <div className="flex items-center justify-between text-[10px] text-muted-foreground pt-0.5">
                  <span>{epoch.constitution.totalClauses} clauses · 0 paper rules</span>
                  <span>
                    {epoch.streamFold.activeLeaseCount} leases · {epoch.pendingOwnerRatification.length} pending
                  </span>
                </div>
              </div>
            ) : (
              <div className="rounded-lg border border-border/50 bg-muted/30 p-2 text-[11px] text-muted-foreground">
                Tenant mode active — Super-Admin convergence telemetry unlocks live epoch metrics automatically when signed in as owner.
              </div>
            )}
          </div>

          {/* Connectors & MCP Tool Toggles */}
          <div className="space-y-1.5 border-t border-border/50 pt-2.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
              <Plug className="h-3.5 w-3.5 text-primary" />
              <span>Active Streams & Connectors ({enabledTools.length})</span>
            </div>
            <div className="max-h-48 overflow-y-auto space-y-1 pr-0.5">
              {KEY_HUB_TOOL_OPTIONS.map((tool) => {
                const enabled = enabledTools.includes(tool.id);
                return (
                  <button
                    key={tool.id}
                    type="button"
                    role="switch"
                    aria-checked={enabled}
                    onClick={() => toggleTool(tool.id)}
                    className={cn(
                      "flex w-full items-start justify-between gap-2 rounded-lg px-2 py-1.5 text-left transition-colors",
                      enabled ? "bg-primary/10 text-foreground" : "text-muted-foreground hover:bg-muted/60",
                    )}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-medium">{tool.label}</div>
                      <div className="text-[10px] opacity-75">{tool.description}</div>
                    </div>
                    <span
                      className={cn(
                        "mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border",
                        enabled
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-background",
                      )}
                    >
                      {enabled && <Check className="h-3 w-3" />}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 1-Click Stream Convergence Prompt */}
          <div className="border-t border-border/50 pt-2">
            <button
              type="button"
              onClick={handleInsertConvergeCommand}
              className="w-full rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90"
            >
              Converge Active Streams in Chat
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
