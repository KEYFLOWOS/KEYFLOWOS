"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  Check,
  Copy,
  Crosshair,
  Eye,
  Layers,
  Loader2,
  Plus,
  RotateCcw,
  Send,
  Sparkles,
  X,
} from "lucide-react";
import {
  computeFlowProgress,
  resolveRouteSourceFile,
  type CoBuildObservation,
  type FlowRefinementPacket,
  type FlowStepStatus,
  type ObservedElementSnapshot,
  type RefinementBrain,
  type UserFlowDefinition,
  type UserFlowStep,
} from "@/lib/founder-cobuild/user-flow-registry";
import { KeyCoBuilderFlowsTab } from "@/components/founder-cobuild/key-cobuilder-flows-tab";
import { KeyCoBuilderDummiesTab } from "@/components/founder-cobuild/key-cobuilder-dummies-tab";

function getFounderAuthHeaders(): Record<string, string> {
  if (typeof window === "undefined") return {};
  try {
    const token =
      window.localStorage.getItem("kf_admin_token") || window.localStorage.getItem("kf_token");
    return token ? { Authorization: `Bearer ${token}` } : {};
  } catch {
    return {};
  }
}

function buildElementSelector(el: HTMLElement): string {
  if (el.id) return `#${el.id}`;
  const tag = el.tagName.toLowerCase();
  const aria = el.getAttribute("aria-label");
  if (aria) return `${tag}[aria-label="${aria.slice(0, 40)}"]`;
  const cls = typeof el.className === "string"
    ? el.className.split(/\s+/).filter((c) => c && !c.includes(":") && c.length < 28).slice(0, 2).join(".")
    : "";
  return cls ? `${tag}.${cls}` : tag;
}

const BRAINS: readonly { id: RefinementBrain; label: string }[] = [
  { id: "qwen-local", label: "Qwen ($0)" },
  { id: "llama-local", label: "Llama ($0)" },
  { id: "live-css", label: "Live CSS" },
  { id: "antigravity", label: "Antigravity" },
  { id: "claude-gpt", label: "Claude/GPT" },
];

/**
 * KEY Omnipresent Co-Builder & End-to-End Flow Tester.
 *
 * Mounted at root `<Providers>` so KEY is present across EVERY render for the
 * Founder (strictly gated via `/api/founder-chamber/unlock` -> renders `null`
 * for normal users, anonymous visitors, and unit/E2E tests).
 */
export function KeyOmnipresentCoBuilder() {
  const pathname = usePathname() || "/";
  const router = useRouter();
  const [unlocked, setUnlocked] = useState(false);
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<"observe" | "flows" | "users" | "queue">("observe");
  const [brain, setBrain] = useState<RefinementBrain>("qwen-local");
  const [picking, setPicking] = useState(false);
  const [selectedEl, setSelectedEl] = useState<ObservedElementSnapshot | null>(null);
  const [prompt, setPrompt] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [packets, setPackets] = useState<FlowRefinementPacket[]>([]);
  const [tasteRules, setTasteRules] = useState<string[]>([]);
  const [newTaste, setNewTaste] = useState("");
  const [flowStatuses, setFlowStatuses] = useState<Record<string, FlowStepStatus>>({});
  const [activeFlowCtx, setActiveFlowCtx] = useState<{ flow: UserFlowDefinition; step: UserFlowStep } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [appliedCssKeys, setAppliedCssKeys] = useState<string[]>([]);
  const [viewportInfo, setViewportInfo] = useState({ w: 0, h: 0, overflow: 0 });
  const consoleErrorsRef = useRef<string[]>([]);

  const sourceFile = useMemo(() => resolveRouteSourceFile(pathname), [pathname]);
  const progress = useMemo(() => computeFlowProgress(flowStatuses), [flowStatuses]);

  const loadState = useCallback(async () => {
    try {
      const res = await fetch("/api/founder-chamber/cobuild", {
        headers: getFounderAuthHeaders(),
        cache: "no-store",
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        ok?: boolean;
        tasteRules?: string[];
        flowStatuses?: Record<string, FlowStepStatus>;
        packets?: FlowRefinementPacket[];
      };
      if (data.ok) {
        if (Array.isArray(data.tasteRules)) setTasteRules(data.tasteRules);
        if (data.flowStatuses) setFlowStatuses(data.flowStatuses);
        if (Array.isArray(data.packets)) setPackets(data.packets);
      }
    } catch {
      // Non-fatal
    }
  }, []);

  // Strict fail-closed gate: only probe when an admin session exists or on a
  // /founder-* route, and run once (never per-navigation auth storms for tenants).
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (typeof navigator !== "undefined" && /jsdom/i.test(navigator.userAgent)) return;
    let cancelled = false;
    let hasAdminToken = false;
    try {
      hasAdminToken = Boolean(window.localStorage.getItem("kf_admin_token"));
    } catch {
      hasAdminToken = false;
    }
    const onFounderRoute = window.location.pathname.startsWith("/founder-");
    if (!hasAdminToken && !onFounderRoute) return;

    const headers = getFounderAuthHeaders();
    void fetch("/api/founder-chamber/unlock", { headers, cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { unlocked: false }))
      .then((d: { unlocked?: boolean }) => {
        if (!cancelled && d?.unlocked) {
          setUnlocked(true);
          void loadState();
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [loadState]);

  // Live viewport & overflow telemetry + runtime error observation
  useEffect(() => {
    if (!unlocked || typeof window === "undefined") return;
    const measure = () => {
      const overflow = Math.max(0, Math.round(document.documentElement.scrollWidth - window.innerWidth));
      setViewportInfo({ w: window.innerWidth, h: window.innerHeight, overflow });
    };
    measure();
    window.addEventListener("resize", measure);
    const onErr = (ev: ErrorEvent) => {
      if (ev.message) consoleErrorsRef.current = [ev.message, ...consoleErrorsRef.current].slice(0, 6);
    };
    window.addEventListener("error", onErr);
    return () => {
      window.removeEventListener("resize", measure);
      window.removeEventListener("error", onErr);
    };
  }, [unlocked, pathname]);

  // Tap-to-Inspect Element Picker
  useEffect(() => {
    if (!picking || typeof document === "undefined") return;
    let lastHighlighted: HTMLElement | null = null;
    const clearHighlight = () => {
      if (lastHighlighted) {
        lastHighlighted.style.outline = "";
        lastHighlighted = null;
      }
    };
    const onMove = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target || target.closest("[data-kf-cobuilder]")) return;
      clearHighlight();
      target.style.outline = "2px solid #14b8a6";
      lastHighlighted = target;
    };
    const onClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target || target.closest("[data-kf-cobuilder]")) return;
      e.preventDefault();
      e.stopPropagation();
      clearHighlight();
      const rect = target.getBoundingClientRect();
      const style = window.getComputedStyle(target);
      setSelectedEl({
        tag: target.tagName.toLowerCase(),
        text: (target.innerText || target.getAttribute("aria-label") || "").trim().slice(0, 120),
        selector: buildElementSelector(target),
        width: Math.round(rect.width),
        height: Math.round(rect.height),
        fontSize: style.fontSize,
        backgroundColor: style.backgroundColor,
        color: style.color,
      });
      setPicking(false);
      setOpen(true);
      setTab("observe");
    };
    document.addEventListener("mousemove", onMove, true);
    document.addEventListener("click", onClick, true);
    return () => {
      clearHighlight();
      document.removeEventListener("mousemove", onMove, true);
      document.removeEventListener("click", onClick, true);
    };
  }, [picking]);

  const applyLiveCssPatch = useCallback((vars: Record<string, string>, reset = false) => {
    if (typeof document === "undefined") return;
    const root = document.documentElement;
    if (reset) {
      for (const k of appliedCssKeys) root.style.removeProperty(k);
      setAppliedCssKeys([]);
      return;
    }
    const keys = Object.keys(vars);
    for (const [k, v] of Object.entries(vars)) {
      root.style.setProperty(k, v);
    }
    setAppliedCssKeys((prev) => Array.from(new Set([...prev, ...keys])));
  }, [appliedCssKeys]);

  const handleRefine = async (e?: FormEvent, overridePrompt?: string, overrideBrain?: RefinementBrain) => {
    e?.preventDefault();
    const clean = (overridePrompt ?? prompt).trim();
    if (!clean || submitting) return;
    setSubmitting(true);
    const observation: CoBuildObservation = {
      pathname,
      sourceFile,
      viewportWidth: viewportInfo.w || window.innerWidth,
      viewportHeight: viewportInfo.h || window.innerHeight,
      horizontalOverflowPx: viewportInfo.overflow,
      consoleErrors: consoleErrorsRef.current,
      selectedElement: selectedEl,
    };
    try {
      const res = await fetch("/api/founder-chamber/cobuild", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...getFounderAuthHeaders() },
        body: JSON.stringify({
          action: "observe_and_refine",
          prompt: clean,
          brain: overrideBrain ?? brain,
          observation,
          flowId: activeFlowCtx?.flow.id ?? null,
          stepId: activeFlowCtx?.step.id ?? null,
          flowLabel: activeFlowCtx ? `Flow ${activeFlowCtx.flow.number}: ${activeFlowCtx.flow.title}` : undefined,
          stepLabel: activeFlowCtx?.step.label,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { ok?: boolean; packet?: FlowRefinementPacket; resetCss?: boolean };
        if (data.resetCss) applyLiveCssPatch({}, true);
        if (data.packet?.cssPatch && Object.keys(data.packet.cssPatch).length > 0) {
          applyLiveCssPatch(data.packet.cssPatch, false);
        }
        if (data.packet) {
          setPackets((prev) => [data.packet!, ...prev].slice(0, 30));
          setPrompt("");
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSetFlowStatus = async (stepId: string, status: FlowStepStatus) => {
    setFlowStatuses((prev) => ({ ...prev, [stepId]: status }));
    await fetch("/api/founder-chamber/cobuild", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...getFounderAuthHeaders() },
      body: JSON.stringify({ action: "set_flow_status", stepId, status }),
    }).catch(() => {});
  };

  const handleAddTaste = async (e: FormEvent) => {
    e.preventDefault();
    const rule = newTaste.trim();
    if (!rule) return;
    setNewTaste("");
    const res = await fetch("/api/founder-chamber/cobuild", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...getFounderAuthHeaders() },
      body: JSON.stringify({ action: "add_taste", tasteRule: rule }),
    }).catch(() => null);
    if (res?.ok) {
      const d = (await res.json()) as { tasteRules?: string[] };
      if (Array.isArray(d.tasteRules)) setTasteRules(d.tasteRules);
    }
  };

  const copyPacket = (id: string, text: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(text).catch(() => {});
    }
    setCopiedId(id);
    window.setTimeout(() => setCopiedId((p) => (p === id ? null : p)), 1800);
  };

  if (!unlocked) return null;

  return (
    <div
      data-kf-cobuilder="true"
      className={
        open
          ? "fixed bottom-20 md:bottom-4 right-3 z-[var(--kf-z-popover)]"
          : pathname.startsWith("/app/key")
            ? "fixed top-[13px] left-[54px] md:top-auto md:left-auto md:bottom-4 md:right-4 z-[var(--kf-z-popover)]"
            : "fixed top-[13px] left-[138px] md:top-auto md:left-auto md:bottom-4 md:right-4 z-[var(--kf-z-popover)]"
      }
    >
      {!open ? (
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setOpen(true)}
            aria-label="Open KEY Omnipresent Co-Builder"
            className="inline-flex items-center gap-1 rounded-full border border-teal-400/40 bg-[#06080d]/92 px-2.5 py-1 md:px-3 md:py-1.5 text-[10px] md:text-[11px] font-semibold text-teal-200 shadow-[0_10px_28px_-8px_rgba(0,0,0,0.95)] hover:border-orange-400/55 hover:text-white transition-all"
          >
            <Eye className="h-3 w-3 md:h-3.5 md:w-3.5 text-orange-400" aria-hidden="true" />
            <span>Co-Build</span>
            <span className="rounded-full bg-white/[0.08] px-1.5 py-0.2 font-mono text-[9px] text-white/80 tabular-nums">
              {progress.passed}/{progress.total}
            </span>
          </button>
          {picking && (
            <span className="rounded-full border border-teal-400/60 bg-teal-500/20 px-2.5 py-1 text-[10px] font-semibold text-teal-100 animate-pulse">
              Tap any element…
            </span>
          )}
        </div>
      ) : (
        <aside
          role="complementary"
          aria-label="KEY Omnipresent Co-Builder"
          className="w-[min(92vw,390px)] max-h-[76dvh] flex flex-col rounded-3xl border border-white/[0.12] bg-[#06080e]/96 text-white shadow-[0_28px_72px_-16px_rgba(0,0,0,0.98)] overflow-hidden"
        >
          {/* Header */}
          <div className="shrink-0 flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-white/[0.08]">
            <div className="flex items-center gap-2 min-w-0">
              <Sparkles className="h-4 w-4 text-orange-400 shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <div className="text-xs font-bold tracking-wide text-white truncate">KEY Co-Builder</div>
                <div className="font-mono text-[9.5px] text-white/45 truncate">
                  {pathname} · {viewportInfo.w}×{viewportInfo.h} ·{" "}
                  <span className={viewportInfo.overflow > 0 ? "text-rose-300" : "text-teal-300"}>
                    +{viewportInfo.overflow}px
                  </span>
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => router.push("/founder-studio")}
              className="rounded-full border border-teal-400/35 bg-teal-500/12 px-2 py-0.5 text-[10px] font-semibold text-teal-200 hover:bg-teal-500/20 shrink-0"
              title="Open Founder-Only 6-Mode Sovereign Render Studio"
            >
              Studio
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Minimize KEY Co-Builder"
              className="rounded-lg p-1 text-white/55 hover:bg-white/[0.08] hover:text-white"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {/* Mode Tabs */}
          <div className="shrink-0 flex items-center gap-1 px-3 py-2 border-b border-white/[0.06] overflow-x-auto">
            {(
              [
                { id: "observe", label: "Observe" },
                { id: "flows", label: `Flows (${progress.passed}/${progress.total})` },
                { id: "users", label: "Test Users" },
                { id: "queue", label: `Queue (${packets.length})` },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`shrink-0 rounded-full px-2.5 py-1 text-[10.5px] font-semibold transition-colors ${
                  tab === t.id
                    ? "bg-orange-500 text-[#14110f]"
                    : "border border-white/[0.08] bg-white/[0.03] text-white/65 hover:text-white"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* Body */}
          <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-2.5">
            {tab === "observe" && (
              <>
                <div className="rounded-xl border border-white/[0.08] bg-black/50 p-2.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[9.5px] text-teal-300 truncate">{sourceFile}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setPicking(true);
                        setOpen(false);
                      }}
                      className="inline-flex items-center gap-1 rounded-full border border-teal-400/35 bg-teal-500/12 px-2 py-0.5 text-[10px] font-medium text-teal-200 hover:bg-teal-500/20 shrink-0"
                    >
                      <Crosshair className="h-3 w-3" aria-hidden="true" />
                      <span>Pick Element</span>
                    </button>
                  </div>
                  {selectedEl && (
                    <div className="flex items-center justify-between gap-2 rounded-lg bg-teal-500/10 border border-teal-400/25 px-2 py-1 text-[10px] text-teal-100">
                      <span className="truncate">
                        &lt;{selectedEl.tag}&gt; {selectedEl.selector} ({selectedEl.width}×{selectedEl.height})
                      </span>
                      <button type="button" onClick={() => setSelectedEl(null)} className="text-white/60 hover:text-white">
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  )}
                </div>

                {/* Multi-LLM Brain Picker */}
                <div className="flex flex-wrap gap-1">
                  {BRAINS.map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => setBrain(b.id)}
                      className={`rounded-full px-2 py-0.5 text-[10px] font-medium border transition-colors ${
                        brain === b.id
                          ? "border-orange-400/60 bg-orange-500/18 text-orange-200"
                          : "border-white/[0.08] bg-white/[0.03] text-white/60 hover:text-white"
                      }`}
                    >
                      {b.label}
                    </button>
                  ))}
                </div>

                {/* Instant <50ms Live CSS Visual Tweaks */}
                <div className="flex flex-wrap items-center gap-1">
                  <button
                    type="button"
                    onClick={() => void handleRefine(undefined, "Make cards darker void", "live-css")}
                    className="rounded-full border border-white/[0.09] bg-white/[0.03] px-2 py-0.5 text-[10px] text-white/75 hover:border-teal-400/40"
                  >
                    Darker Void
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleRefine(undefined, "More teal aurora glow", "live-css")}
                    className="rounded-full border border-white/[0.09] bg-white/[0.03] px-2 py-0.5 text-[10px] text-white/75 hover:border-teal-400/40"
                  >
                    +Teal Glow
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleRefine(undefined, "Higher contrast text", "live-css")}
                    className="rounded-full border border-white/[0.09] bg-white/[0.03] px-2 py-0.5 text-[10px] text-white/75 hover:border-teal-400/40"
                  >
                    +Contrast
                  </button>
                  {appliedCssKeys.length > 0 && (
                    <button
                      type="button"
                      onClick={() => applyLiveCssPatch({}, true)}
                      className="inline-flex items-center gap-0.5 rounded-full border border-rose-400/35 bg-rose-500/12 px-2 py-0.5 text-[10px] text-rose-200"
                    >
                      <RotateCcw className="h-2.5 w-2.5" />
                      <span>Reset</span>
                    </button>
                  )}
                </div>

                {/* Refinement Input */}
                <form onSubmit={(e) => void handleRefine(e)} className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={prompt}
                    onChange={(e) => setPrompt(e.target.value)}
                    placeholder="Tell KEY how to refine this screen…"
                    className="flex-1 min-w-0 rounded-xl border border-white/[0.12] bg-black/60 px-2.5 py-2 text-xs text-white placeholder:text-white/40 focus:border-orange-400/50 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={submitting || !prompt.trim()}
                    aria-label="Send refinement to KEY"
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-orange-500 text-[#14110f] hover:brightness-110 disabled:opacity-45"
                  >
                    {submitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                  </button>
                </form>

                {/* Latest AI Response */}
                {packets[0] && (
                  <div className="rounded-xl border border-teal-400/25 bg-black/60 p-2.5 space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-[9.5px] font-mono text-teal-300">
                      <span>{packets[0].modelUsed || packets[0].brain}</span>
                      {packets[0].handoffMarkdown && (
                        <button
                          type="button"
                          onClick={() => copyPacket(packets[0].id, packets[0].handoffMarkdown!)}
                          className="inline-flex items-center gap-1 text-white/75 hover:text-white"
                        >
                          {copiedId === packets[0].id ? <Check className="h-3 w-3 text-teal-300" /> : <Copy className="h-3 w-3" />}
                          <span>{copiedId === packets[0].id ? "Copied" : "Copy Packet"}</span>
                        </button>
                      )}
                    </div>
                    <p className="whitespace-pre-line text-[11px] leading-relaxed text-white/85">
                      {packets[0].aiResponse}
                    </p>
                  </div>
                )}
              </>
            )}

            {tab === "users" && (
              <KeyCoBuilderDummiesTab
                founderHeaders={getFounderAuthHeaders()}
                onEnteredAccount={(dest) => {
                  setOpen(false);
                  if (typeof window !== "undefined") {
                    window.location.assign(dest);
                  } else {
                    router.push(dest);
                  }
                }}
              />
            )}

            {tab === "flows" && (
              <KeyCoBuilderFlowsTab
                currentPathname={pathname}
                statuses={flowStatuses}
                onSetStatus={(id, st) => void handleSetFlowStatus(id, st)}
                onNavigate={(href) => router.push(href)}
                onRefineStep={(flow, step) => {
                  setActiveFlowCtx({ flow, step });
                  if (pathname !== step.href) router.push(step.href);
                  setTab("observe");
                }}
              />
            )}

            {tab === "queue" && (
              <div className="space-y-3">
                {/* Founder Taste Rules */}
                <div className="rounded-xl border border-white/[0.08] bg-black/50 p-2.5 space-y-2">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-orange-300">
                    <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Founder Taste Memory ({tasteRules.length})</span>
                  </div>
                  <form onSubmit={(e) => void handleAddTaste(e)} className="flex gap-1.5">
                    <input
                      type="text"
                      value={newTaste}
                      onChange={(e) => setNewTaste(e.target.value)}
                      placeholder="Add a permanent UI taste rule…"
                      className="flex-1 min-w-0 rounded-lg border border-white/[0.1] bg-black/60 px-2 py-1 text-[11px] text-white placeholder:text-white/40 focus:outline-none"
                    />
                    <button
                      type="submit"
                      aria-label="Add taste rule"
                      className="rounded-lg bg-teal-500/20 border border-teal-400/35 px-2 text-teal-200 hover:bg-teal-500/30"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </form>
                  <ul className="space-y-1">
                    {tasteRules.slice(0, 8).map((r) => (
                      <li key={r} className="text-[10.5px] text-white/75 flex items-start gap-1.5">
                        <span className="text-teal-400">•</span>
                        <span>{r}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Queued Refinements */}
                <div className="space-y-1.5">
                  <div className="text-[10.5px] font-semibold text-white/75">
                    Captured Refinements ({packets.length})
                  </div>
                  {packets.length === 0 ? (
                    <p className="text-[11px] text-white/45 py-3 text-center">
                      No refinements queued yet. Walk through Flows and tell KEY what to polish!
                    </p>
                  ) : (
                    packets.slice(0, 12).map((pkt) => (
                      <div
                        key={pkt.id}
                        className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-2 space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[9.5px] text-orange-300 truncate">
                            {pkt.observation.pathname} · {pkt.brain}
                          </span>
                          {pkt.handoffMarkdown && (
                            <button
                              type="button"
                              onClick={() => copyPacket(pkt.id, pkt.handoffMarkdown!)}
                              className="text-[10px] text-teal-300 hover:text-white shrink-0"
                            >
                              {copiedId === pkt.id ? "Copied" : "Copy"}
                            </button>
                          )}
                        </div>
                        <p className="text-[11px] text-white/90">{pkt.prompt}</p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        </aside>
      )}
    </div>
  );
}
