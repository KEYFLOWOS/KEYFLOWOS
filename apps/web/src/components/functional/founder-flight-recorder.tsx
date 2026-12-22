"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { Bug, Sparkles, Gauge, MousePointerClick, Workflow, X, Send, Check } from "lucide-react";
import { useOverlayLayer } from "@/components/ui/overlay-stack";
import { flightRecorder } from "@/lib/telemetry/flight-recorder";
import {
  captureFrictionPacket,
  ingestProductEventsBatch,
  type FrictionCategory,
  type FrictionSeverity,
} from "@/lib/api/product-analytics";
import { getStoredBusinessId } from "@/lib/workspace";
import { cn } from "@/lib/utils";

const CATEGORIES: Array<{
  id: FrictionCategory;
  label: string;
  icon: React.ElementType;
  defaultSeverity: FrictionSeverity;
}> = [
  { id: "bug", label: "Bug", icon: Bug, defaultSeverity: "high" },
  { id: "ux_friction", label: "UX Friction", icon: MousePointerClick, defaultSeverity: "medium" },
  { id: "ai_wrong", label: "AI Wrong", icon: Sparkles, defaultSeverity: "high" },
  { id: "perf", label: "Slow", icon: Gauge, defaultSeverity: "medium" },
  { id: "missing_workflow", label: "Missing Flow", icon: Workflow, defaultSeverity: "low" },
];

const FLUSH_INTERVAL_MS = 15_000;
const DEAD_CLICK_CHECK_MS = 500;

function describeClickTarget(target: EventTarget | null): string | null {
  if (!(target instanceof Element)) return null;
  const interactive = target.closest(
    'button, a, [role="button"], [role="tab"], [role="menuitem"], [data-testid]',
  );
  if (!interactive) return null;
  const testId = interactive.getAttribute("data-testid");
  if (testId) return `[data-testid=${testId}]`;
  const aria = interactive.getAttribute("aria-label");
  if (aria) return `${interactive.tagName.toLowerCase()}[${aria.slice(0, 48)}]`;
  const text = (interactive.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 40);
  return `${interactive.tagName.toLowerCase()}${text ? `:${text}` : ""}`;
}

/**
 * Always-on zero-bubble Flight Recorder & 1-keystroke Founder Capture HUD.
 *
 * - Trigger: `Shift + Alt + .` (or `kf:open-friction-capture` CustomEvent).
 * - Zero persistent floating bubble on screen (obeys BUG-004 layer rules).
 * - Registers open modal with `useOverlayLayer` so Escape belongs to topmost layer.
 * - Auto-captures route thrash, rage clicks, dead clicks, runtime errors, and
 *   flushes semantic + friction events in async batches every 15s.
 */
export function FounderFlightRecorder() {
  const pathname = usePathname() ?? "/";
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<FrictionCategory>("ux_friction");
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submittedFingerprint, setSubmittedFingerprint] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const dialogRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const domMutationCounterRef = useRef(0);

  const handleClose = useCallback(() => {
    setOpen(false);
    setError(null);
    setSubmittedFingerprint(null);
  }, []);

  useOverlayLayer(open, dialogRef, handleClose);

  // Track route changes + detect route thrash
  useEffect(() => {
    flightRecorder.recordRouteChange(pathname);
  }, [pathname]);

  // Flush queued semantic & auto-detected friction events in batches
  const flushEvents = useCallback(async () => {
    const businessId = getStoredBusinessId();
    if (!businessId) return;
    const batch = flightRecorder.drainEventQueue();
    if (batch.length === 0) return;
    try {
      await ingestProductEventsBatch(businessId, batch);
    } catch (__nfErr) { console.warn(`[founder-flight-recorder] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));
      // Never cascade telemetry errors into user-facing crashes
    }
  }, []);

  // Install global passive listeners (errors, clicks, mutations, hotkey, periodic flush)
  useEffect(() => {
    if (typeof window === "undefined") return;

    const mutationObserver =
      typeof MutationObserver !== "undefined"
        ? new MutationObserver(() => {
            domMutationCounterRef.current += 1;
          })
        : null;
    if (mutationObserver && document.body) {
      mutationObserver.observe(document.body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ["aria-expanded", "aria-selected", "data-state", "class", "open"],
      });
    }

    const onError = (event: ErrorEvent) => {
      flightRecorder.recordRuntimeError(event.message || "Unhandled window error", event.filename);
    };

    const onRejection = (event: PromiseRejectionEvent) => {
      const reason =
        event.reason instanceof Error
          ? event.reason.message
          : typeof event.reason === "string"
            ? event.reason
            : "Unhandled promise rejection";
      flightRecorder.recordRuntimeError(reason, "unhandledrejection");
    };

    const deadClickTimers = new Set<number>();

    const onClick = (event: MouseEvent) => {
      const sig = describeClickTarget(event.target);
      if (!sig) return;
      const beforeMutations = domMutationCounterRef.current;
      const { clickTsMs } = flightRecorder.recordClick(sig);

      const timer = window.setTimeout(() => {
        deadClickTimers.delete(timer);
        const mutated = domMutationCounterRef.current !== beforeMutations;
        flightRecorder.recordDeadClickIfInactive(sig, clickTsMs, mutated);
      }, DEAD_CLICK_CHECK_MS);
      deadClickTimers.add(timer);
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.shiftKey && event.altKey && (event.key === "." || event.code === "Period")) {
        event.preventDefault();
        setOpen(true);
      }
    };

    const onCustomOpen = (event: Event) => {
      const detail = (event as CustomEvent<{ category?: FrictionCategory; note?: string }>).detail;
      if (detail?.category) setCategory(detail.category);
      if (detail?.note) setNote(detail.note);
      setOpen(true);
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        void flushEvents();
      }
    };

    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    document.addEventListener("click", onClick, true);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("kf:open-friction-capture", onCustomOpen);
    document.addEventListener("visibilitychange", onVisibilityChange);
    const interval = window.setInterval(() => void flushEvents(), FLUSH_INTERVAL_MS);

    return () => {
      mutationObserver?.disconnect();
      deadClickTimers.forEach((t) => window.clearTimeout(t));
      deadClickTimers.clear();
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("kf:open-friction-capture", onCustomOpen);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.clearInterval(interval);
    };
  }, [flushEvents]);

  useEffect(() => {
    if (open) {
      const t = window.setTimeout(() => inputRef.current?.focus(), 20);
      return () => window.clearTimeout(t);
    }
  }, [open]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = note.trim();
    if (!trimmed || submitting) return;
    const businessId = getStoredBusinessId();
    if (!businessId) {
      setError("No active business selected");
      return;
    }

    setSubmitting(true);
    setError(null);
    const snapshot = flightRecorder.getSnapshot();
    const catMeta = CATEGORIES.find((c) => c.id === category);

    const res = await captureFrictionPacket(businessId, {
      category,
      severity: catMeta?.defaultSeverity ?? "medium",
      note: trimmed,
      route: snapshot.route,
      module: snapshot.module,
      gitSha: process.env.NEXT_PUBLIC_GIT_SHA ?? undefined,
      correlationId: snapshot.latestCorrelationId,
      breadcrumbs: snapshot.breadcrumbs,
      aiContext:
        category === "ai_wrong" && snapshot.latestAiTurn
          ? {
              sessionId: snapshot.latestAiTurn.sessionId,
              messageId: snapshot.latestAiTurn.messageId,
              query: snapshot.latestAiTurn.query,
              actualResponse: snapshot.latestAiTurn.actualResponse,
              variantKey: snapshot.latestAiTurn.variantKey,
            }
          : undefined,
      viewport: snapshot.viewport,
      source: "founder_hud",
    });

    setSubmitting(false);
    if (res.error || !res.data) {
      setError(res.error ?? "Failed to capture friction packet");
      return;
    }

    setSubmittedFingerprint(res.data.fingerprint);
    setNote("");
    window.setTimeout(() => {
      handleClose();
    }, 1100);
  };

  if (!open) return null;

  const snapshot = flightRecorder.getSnapshot();

  return (
    <div
      className="fixed inset-0 z-[var(--kf-z-key-panel)] flex items-start justify-center bg-black/50 backdrop-blur-xs pt-16 px-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Capture Friction Packet"
        className="w-full max-w-lg rounded-2xl border border-border bg-card shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-border/70">
          <div>
            <div className="text-xs font-semibold tracking-wide text-foreground">
              Flight Recorder · Quick Friction Capture
            </div>
            <div className="text-[11px] text-muted-foreground">
              Freezes last 60s ({snapshot.breadcrumbs.length} breadcrumbs) · {snapshot.route}
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close friction capture"
            className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted/60"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {CATEGORIES.map((c) => {
              const Icon = c.icon;
              const active = category === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setCategory(c.id)}
                  className={cn(
                    "inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors",
                    active
                      ? "bg-primary/15 border-primary/50 text-primary"
                      : "bg-muted/40 border-border text-muted-foreground hover:text-foreground",
                  )}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {c.label}
                </button>
              );
            })}
          </div>

          <input
            ref={inputRef}
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="One sentence: what broke, felt slow, or did KEY get wrong?"
            className="w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
          />

          {error && <p className="text-xs text-destructive">{error}</p>}
          {submittedFingerprint && (
            <p className="inline-flex items-center gap-1.5 text-xs text-emerald-500">
              <Check className="w-3.5 h-3.5" />
              Captured packet {submittedFingerprint}
            </p>
          )}

          <div className="flex items-center justify-between pt-1">
            <span className="text-[11px] text-muted-foreground">
              Shortcut: <kbd className="px-1.5 py-0.5 rounded bg-muted text-[10px]">Shift+Alt+.</kbd>
              {snapshot.latestCorrelationId ? ` · req ${snapshot.latestCorrelationId.slice(0, 8)}` : ""}
            </span>
            <button
              type="submit"
              disabled={!note.trim() || submitting}
              className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              {submitting ? "Capturing..." : "Log Packet"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
