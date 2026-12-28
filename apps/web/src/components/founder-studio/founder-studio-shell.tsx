"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Box,
  Cpu,
  FileText,
  Globe,
  Image as ImageIcon,
  Layout,
  Loader2,
  Lock,
  Send,
  Shield,
  Sparkles,
} from "lucide-react";
import { FounderChamberLockGate } from "@/components/founder-chamber/founder-chamber-lock-gate";
import { FounderStudioViewport } from "@/components/founder-studio/founder-studio-viewport";
import {
  RENDER_MODES,
  synthesizeRenderArtifact,
  type RenderAspect,
  type RenderModeId,
  type SovereignRenderArtifact,
  type ThreeDRenderState,
} from "@/lib/founder-studio/render-studio-engine";

const MODE_ICONS: Record<RenderModeId, typeof Box> = {
  "3d": Box,
  image: ImageIcon,
  content: FileText,
  ui: Layout,
  website: Globe,
  software: Cpu,
};

function getAuthHeaders(sessionToken: string | null): Record<string, string> {
  const headers: Record<string, string> = {};
  if (sessionToken) headers["x-founder-session"] = sessionToken;
  if (typeof window !== "undefined") {
    try {
      const jwt = window.localStorage.getItem("kf_admin_token") || window.localStorage.getItem("kf_token");
      if (jwt) headers.Authorization = `Bearer ${jwt}`;
    } catch {
      // Ignore storage access errors
    }
  }
  return headers;
}

export function FounderStudioShell() {
  const [unlocked, setUnlocked] = useState(false);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [passkey, setPasskey] = useState("");
  const [authErr, setAuthErr] = useState<string | null>(null);
  const [unlocking, setUnlocking] = useState(false);

  const [mode, setMode] = useState<RenderModeId>("website");
  const [aspect, setAspect] = useState<RenderAspect>("16:9");
  const [useLocalAi, setUseLocalAi] = useState(true);
  const [prompt, setPrompt] = useState("");
  const [rendering, setRendering] = useState(false);
  const [ollamaOnline, setOllamaOnline] = useState(false);
  const [history, setHistory] = useState<SovereignRenderArtifact[]>([]);
  const [activeArtifact, setActiveArtifact] = useState<SovereignRenderArtifact>(() =>
    synthesizeRenderArtifact({
      mode: "website",
      prompt: "KEYFLOWOS Sovereign Studio — Dark Obsidian Flagship Canvas",
    }),
  );

  const hydrateStudio = useCallback(async (tok: string | null) => {
    try {
      const res = await fetch("/api/founder-chamber/render", {
        headers: getAuthHeaders(tok),
        cache: "no-store",
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        ok?: boolean;
        ollamaOnline?: boolean;
        renders?: SovereignRenderArtifact[];
      };
      if (data.ok) {
        setOllamaOnline(Boolean(data.ollamaOnline));
        if (Array.isArray(data.renders) && data.renders.length > 0) {
          setHistory(data.renders);
        }
      }
    } catch {
      // Non-fatal
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/founder-chamber/unlock", {
      headers: getAuthHeaders(null),
      cache: "no-store",
    })
      .then((r) => (r.ok ? r.json() : { unlocked: false }))
      .then((d: { unlocked?: boolean }) => {
        if (!cancelled) {
          setUnlocked(Boolean(d?.unlocked));
          setCheckingAuth(false);
          if (d?.unlocked) void hydrateStudio(null);
        }
      })
      .catch(() => {
        if (!cancelled) setCheckingAuth(false);
      });
    return () => {
      cancelled = true;
    };
  }, [hydrateStudio]);

  const handleUnlock = async (withPasskey: boolean) => {
    setAuthErr(null);
    setUnlocking(true);
    try {
      const res = await fetch("/api/founder-chamber/unlock", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...getAuthHeaders(null) },
        body: JSON.stringify(withPasskey ? { passkey } : {}),
      });
      const data = (await res.json()) as { ok?: boolean; sessionToken?: string; error?: string };
      if (!res.ok || !data.ok) {
        setAuthErr(data.error || "Founder access denied.");
      } else {
        const tok = data.sessionToken ?? null;
        setSessionToken(tok);
        setUnlocked(true);
        void hydrateStudio(tok);
      }
    } catch {
      setAuthErr("Unable to verify Founder credentials.");
    } finally {
      setUnlocking(false);
    }
  };

  const handleSelectMode = (nextMode: RenderModeId) => {
    setMode(nextMode);
    const instant = synthesizeRenderArtifact({
      mode: nextMode,
      prompt: prompt.trim() || `Sovereign ${nextMode.toUpperCase()} Concept`,
      aspect,
      prevThreeD: activeArtifact.threeD,
    });
    setActiveArtifact(instant);
  };

  const handleRender = async (e: FormEvent) => {
    e.preventDefault();
    const clean = prompt.trim();
    if (!clean || rendering) return;

    // Optimistic <5ms instant preview first so rendering feels zero-latency
    const instant = synthesizeRenderArtifact({
      mode,
      prompt: clean,
      aspect,
      prevThreeD: activeArtifact.threeD,
    });
    setActiveArtifact(instant);
    setRendering(true);
    try {
      const res = await fetch("/api/founder-chamber/render", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...getAuthHeaders(sessionToken) },
        body: JSON.stringify({
          mode,
          prompt: clean,
          aspect,
          useLocalAi,
          prevThreeD: activeArtifact.threeD,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { ok?: boolean; artifact?: SovereignRenderArtifact };
        if (data.artifact) {
          setActiveArtifact(data.artifact);
          setHistory((prev) => [data.artifact!, ...prev].slice(0, 20));
        }
      }
    } finally {
      setRendering(false);
    }
  };

  const handleThreeDChange = (nextThreeD: ThreeDRenderState) => {
    setActiveArtifact((prev) => ({ ...prev, threeD: nextThreeD }));
  };

  if (checkingAuth) {
    return (
      <div className="min-h-dvh bg-black text-white flex items-center justify-center gap-2 text-xs font-mono">
        <Loader2 className="h-4 w-4 animate-spin text-orange-400" />
        <span>Verifying Founder Sovereign Studio…</span>
      </div>
    );
  }

  if (!unlocked) {
    return (
      <FounderChamberLockGate
        passkey={passkey}
        onPasskeyChange={setPasskey}
        authErr={authErr}
        unlocking={unlocking}
        onUnlockWithPasskey={() => void handleUnlock(true)}
        onUnlockWithAdmin={() => void handleUnlock(false)}
      />
    );
  }

  const currentSpec = RENDER_MODES.find((m) => m.id === mode) ?? RENDER_MODES[0];

  return (
    <div className="min-h-dvh lg:h-dvh w-full bg-black text-white flex flex-col lg:overflow-hidden">
      {/* Header */}
      <header className="shrink-0 flex items-center justify-between gap-2 px-4 py-2.5 border-b border-white/[0.08] bg-[#040509]">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            href="/app/key/void"
            className="inline-flex items-center gap-1 rounded-full border border-white/[0.1] bg-white/[0.04] px-2.5 py-1 text-xs text-white/80 hover:text-white shrink-0"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>KEY</span>
          </Link>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="text-xs sm:text-sm font-bold tracking-[0.12em] uppercase truncate">
                KEYFLOWOS · Sovereign Render Studio
              </h1>
              <span className="hidden sm:inline-flex items-center gap-1 rounded-full border border-orange-400/40 bg-orange-500/15 px-2 py-0.5 font-mono text-[9.5px] font-semibold text-orange-200">
                <Lock className="h-2.5 w-2.5" />
                FOUNDER ONLY
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Link
            href="/founder-users"
            className="hidden sm:inline-flex items-center gap-1 rounded-full border border-orange-400/35 bg-orange-500/12 px-3 py-1 text-xs font-medium text-orange-200 hover:bg-orange-500/20"
          >
            <span>Test Users</span>
          </Link>
          <Link
            href="/founder-chamber"
            className="hidden md:inline-flex items-center gap-1 rounded-full border border-teal-400/30 bg-teal-500/10 px-3 py-1 text-xs text-teal-200 hover:bg-teal-500/20"
          >
            <Shield className="h-3.5 w-3.5" />
            <span>Code Chamber</span>
          </Link>
          <button
            type="button"
            onClick={() => setUseLocalAi((v) => !v)}
            className={`rounded-full border px-2.5 py-1 font-mono text-[10px] font-semibold ${
              useLocalAi && ollamaOnline
                ? "border-teal-400/45 bg-teal-500/15 text-teal-200"
                : "border-white/[0.1] bg-white/[0.04] text-white/65"
            }`}
          >
            {useLocalAi ? (ollamaOnline ? "Qwen Local · $0" : "Instant · $0") : "Instant · $0"}
          </button>
        </div>
      </header>

      {/* Main Split Stage */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row lg:overflow-hidden">
        {/* Left Control Rail */}
        <aside className="w-full lg:w-[340px] shrink-0 border-b lg:border-b-0 lg:border-r border-white/[0.08] bg-[#06080e] flex flex-col lg:overflow-hidden">
          {/* 6-Mode Switcher */}
          <div className="p-3 border-b border-white/[0.07]">
            <div className="grid grid-cols-3 gap-1.5">
              {RENDER_MODES.map((m) => {
                const Icon = MODE_ICONS[m.id];
                const active = m.id === mode;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => handleSelectMode(m.id)}
                    className={`flex flex-col items-center gap-1 rounded-xl border py-2 px-1.5 text-[10.5px] font-semibold transition-all ${
                      active
                        ? "border-orange-400/60 bg-orange-500/16 text-orange-200"
                        : "border-white/[0.08] bg-white/[0.02] text-white/65 hover:text-white"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{m.shortLabel}</span>
                  </button>
                );
              })}
            </div>
            <p className="mt-2 text-[11px] text-white/55">{currentSpec.description}</p>
          </div>

          {/* Prompt Bar */}
          <form onSubmit={(e) => void handleRender(e)} className="p-3 border-b border-white/[0.07] space-y-2">
            {mode === "image" && (
              <div className="flex items-center gap-1">
                {(["16:9", "1:1", "9:16"] as const).map((a) => (
                  <button
                    key={a}
                    type="button"
                    onClick={() => setAspect(a)}
                    className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] border ${
                      aspect === a
                        ? "border-teal-400/50 bg-teal-500/15 text-teal-200"
                        : "border-white/[0.1] bg-white/[0.03] text-white/60"
                    }`}
                  >
                    {a}
                  </button>
                ))}
              </div>
            )}
            <textarea
              rows={3}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder={currentSpec.placeholder}
              className="w-full resize-none rounded-xl border border-white/[0.12] bg-black/60 p-2.5 text-xs text-white placeholder:text-white/35 focus:border-orange-400/50 focus:outline-none"
            />
            <button
              type="submit"
              disabled={rendering || !prompt.trim()}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-full bg-gradient-to-r from-orange-500 to-teal-500 px-4 py-2 text-xs font-bold text-[#14110f] hover:brightness-110 disabled:opacity-50"
            >
              {rendering ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
              <span>{rendering ? "Iterating Render…" : `Render ${currentSpec.shortLabel}`}</span>
              {!rendering && <Send className="h-3 w-3" />}
            </button>
          </form>

          {/* Regulated Capability & Revision History */}
          <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-3">
            <div className="rounded-xl border border-white/[0.08] bg-black/50 p-2.5">
              <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-orange-300 mb-1">
                <span>Access Regulation</span>
                <span>0 Tenant Leaks</span>
              </div>
              <p className="text-[10.5px] text-white/55">
                All 6 render engines default to <strong className="text-white">FOUNDER_ONLY</strong>. Nothing here is exposed to regular users unless explicitly regulated by feature flag.
              </p>
            </div>

            {history.length > 0 && (
              <div className="space-y-1.5">
                <div className="font-mono text-[10px] uppercase tracking-wider text-white/45">
                  Recent Iterations ({history.length})
                </div>
                {history.slice(0, 8).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setMode(item.mode);
                      setActiveArtifact(item);
                    }}
                    className="w-full text-left rounded-xl border border-white/[0.08] bg-white/[0.02] px-2.5 py-2 hover:border-teal-400/40"
                  >
                    <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-teal-300">
                      <span className="uppercase">{item.mode}</span>
                      <span className="text-white/40 truncate">{item.engineLabel}</span>
                    </div>
                    <div className="text-[11px] font-medium text-white truncate mt-0.5">{item.title}</div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </aside>

        {/* Right Seamless Omnimodal Render Canvas */}
        <FounderStudioViewport artifact={activeArtifact} onThreeDChange={handleThreeDChange} />
      </div>
    </div>
  );
}
