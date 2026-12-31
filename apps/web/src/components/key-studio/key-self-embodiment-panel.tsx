"use client";

import { useEffect, useState } from "react";
import { Check, Cpu, Download, Layers, RefreshCw, RotateCcw, ShieldCheck, Smartphone, Sparkles, Undo2, Upload, Wand2 } from "lucide-react";
import { mergeKeyAvatarConfig, useKeyAvatarConfig, type KeyAvatarConfig } from "@/lib/key-avatar/key-avatar-config";
import type { KeyAvatarWardrobeConfig } from "@/lib/key-avatar/key-avatar-wardrobe";
import type {
  KeyMeshStatus,
  MeshRoutingDecision,
  MeshRoutingMode,
} from "@/lib/key-mesh/key-mesh-orchestrator";
import type { MeshConnectedDevice } from "@/lib/key-mesh/server-mesh-bus";
import {
  applyMetaphysicalEmbodimentPlan,
  compileKeySelfEmbodimentDirective,
  listEmbodimentSnapshots,
  rollbackEmbodimentSnapshot,
  saveEmbodimentSnapshot,
  validateMetaphysicalEmbodiment,
  type MetaphysicalEmbodimentPlan,
  type MetaphysicalOsSnapshot,
} from "@/lib/key-avatar/key-self-embodiment";
import {
  normalizeUiPreferences,
  resetUiPreferences,
  saveUiPreferences,
  useUiPreferences,
  type UiAvatarPresence,
  type UiConstellationFocus,
  type UiCornerGeometry,
  type UiLayoutDensity,
  type UiNavigationMode,
  type UiPresentationPreferences,
  type UiSurfaceAtmosphere,
  type UiSymbolicStyle,
} from "@/lib/ui-preferences/ui-presentation-store";
import { fireSensory } from "@/lib/sensory/sensory-engine";

const QUICK_DIRECTIVES: readonly { label: string; prompt: string }[] = [
  {
    label: "Brain-Key + 360° Deep Void",
    prompt:
      "Design KEY as a sentient brain-key inside a lotus with a whisper-transparent dome and darker keyhole, and build a deep void 360 spatial UI with brand colours",
  },
  {
    label: "Crystal Geodesic + Astrolabe",
    prompt:
      "Switch KEY to crystal geodesic rift with transparent dome and more negative space, and switch KEYFLOWOS to astrolabe UI with obsidian frosted glass",
  },
  {
    label: "Omniscient Eye + Precision 2D",
    prompt:
      "Design KEY as the omniscient eye keyhole and build a precision 2d executive UI with docked pill presence and compact density",
  },
  {
    label: "Aurora Genome + Organic Glass",
    prompt:
      "Evolve KEY into biophysical genome aurora with celestial violet palette, and build a celestial aurora UI with organic rounded cards",
  },
];

function PillGroup<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly { id: T; label: string }[];
  onChange: (next: T) => void;
}) {
  return (
    <div className="space-y-1.5">
      <div className="text-[11px] text-[hsl(30_14%_74%)]">{label}</div>
      <div className="flex flex-wrap gap-1.5">
        {options.map((opt) => (
          <button
            key={opt.id}
            type="button"
            onClick={() => {
              fireSensory("detent");
              onChange(opt.id);
            }}
            className={`rounded-xl px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
              value === opt.id
                ? "bg-[hsl(24_95%_53%)] text-white shadow-sm shadow-orange-500/20"
                : "border border-white/[0.08] bg-white/[0.03] text-[hsl(30_14%_72%)] hover:text-white"
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * Live "Ask KEY to Build Avatar & UI" panel — gives KEY itself native capacity
 * to compile, constitutionally validate, apply, and roll back its own 3D body & OS UI.
 */
export function AskKeyEmbodimentPanel() {
  const avatar = useKeyAvatarConfig();
  const ui = useUiPreferences();
  const [directive, setDirective] = useState("");
  const [plan, setPlan] = useState<MetaphysicalEmbodimentPlan | null>(null);
  const [lastRollbackId, setLastRollbackId] = useState<string | null>(null);
  const [status, setStatus] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [meshStatus, setMeshStatus] = useState<KeyMeshStatus | null>(null);
  const [connectedDevices, setConnectedDevices] = useState<MeshConnectedDevice[]>([]);
  const [routingMode, setRoutingMode] = useState<MeshRoutingMode>("auto");
  const [selectedModel, setSelectedModel] = useState<string>("");
  const [lastRouting, setLastRouting] = useState<(MeshRoutingDecision & { latencyMs?: number; fallbackUsed?: boolean }) | null>(null);
  const [busy, setBusy] = useState(false);

  const refreshMesh = async () => {
    try {
      const [statusRes, devRes] = await Promise.all([
        fetch("/api/key-mesh/status", { cache: "no-store" }),
        fetch("/api/key-mesh/devices", { cache: "no-store" }),
      ]);
      if (statusRes.ok) {
        const data = (await statusRes.json()) as KeyMeshStatus;
        setMeshStatus(data);
        const firstModel = data.localRuntimes.find((r) => r.online && r.models.length > 0)?.models[0];
        if (firstModel && !selectedModel) setSelectedModel(firstModel);
      }
      if (devRes.ok) {
        const devData = (await devRes.json()) as { devices?: MeshConnectedDevice[] };
        if (Array.isArray(devData.devices)) setConnectedDevices(devData.devices);
      }
    } catch {
      // Offline / dev fallback
    }
  };

  useEffect(() => {
    let active = true;
    Promise.all([
      fetch("/api/key-mesh/status", { cache: "no-store" }).then((r) => (r.ok ? (r.json() as Promise<KeyMeshStatus>) : null)),
      fetch("/api/key-mesh/devices", { cache: "no-store" }).then((r) => (r.ok ? (r.json() as Promise<{ devices?: MeshConnectedDevice[] }>) : null)),
    ])
      .then(([data, devData]) => {
        if (!active) return;
        if (data) {
          setMeshStatus(data);
          const firstModel = data.localRuntimes.find((r) => r.online && r.models.length > 0)?.models[0];
          if (firstModel) setSelectedModel((prev) => prev || firstModel);
        }
        if (devData?.devices) setConnectedDevices(devData.devices);
      })
      .catch(() => {
        // Offline fallback
      });
    return () => {
      active = false;
    };
  }, []);

  const handleImportBundle = async (file: File | null | undefined) => {
    if (!file) return;
    try {
      const text = await file.text();
      const res = await fetch("/api/key-mesh/bundle", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: text,
      });
      if (res.ok) {
        setStatus({ kind: "ok", text: "Imported KEY-MESH bundle live across all connected devices!" });
        fireSensory("confirm");
      } else {
        setStatus({ kind: "err", text: "Invalid KEY-MESH bundle file." });
      }
    } catch {
      setStatus({ kind: "err", text: "Could not read bundle file." });
    }
  };

  const runCompile = async (text: string, autoApply = false) => {
    setBusy(true);
    setStatus(null);
    fireSensory("detent");

    let compiled: MetaphysicalEmbodimentPlan;
    try {
      const res = await fetch("/api/key-mesh/orchestrate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          directive: text,
          routingMode,
          preferredLocalModel: selectedModel || null,
          currentRenderStyle: avatar.renderStyle,
          currentWardrobe: avatar.wardrobe,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          aiPatch: {
            rationale: string[];
            wardrobe: KeyAvatarWardrobeConfig;
            palette?: Partial<KeyAvatarConfig["palette"]>;
            ui?: Partial<UiPresentationPreferences>;
          } | null;
          routing: MeshRoutingDecision & { latencyMs?: number; fallbackUsed?: boolean };
          hostStatus: KeyMeshStatus;
        };
        setLastRouting(data.routing);
        setMeshStatus(data.hostStatus);

        if (data.aiPatch) {
          const nextAvatar = mergeKeyAvatarConfig({
            ...avatar,
            presetId: "key-local-ai-design",
            palette: { ...avatar.palette, ...(data.aiPatch.palette ?? {}) },
            wardrobe: data.aiPatch.wardrobe,
          });
          const nextUi = normalizeUiPreferences({ ...ui, ...(data.aiPatch.ui ?? {}) });
          const constitutional = validateMetaphysicalEmbodiment(nextAvatar, nextUi);
          compiled = constitutional.valid
            ? {
                id: `mesh-plan-${Date.now().toString(36)}`,
                directive: text,
                actor: "key",
                createdAt: new Date().toISOString(),
                summary: data.aiPatch.rationale[0] ?? "Local AI compiled design",
                rationale: data.aiPatch.rationale,
                avatarPatch: { wardrobe: data.aiPatch.wardrobe, palette: nextAvatar.palette },
                uiPatch: data.aiPatch.ui ?? {},
                nextAvatar,
                nextUi,
                constitutional,
              }
            : compileKeySelfEmbodimentDirective(text, avatar, ui, "key");
        } else {
          compiled = compileKeySelfEmbodimentDirective(text, avatar, ui, "key");
        }
      } else {
        compiled = compileKeySelfEmbodimentDirective(text, avatar, ui, "key");
      }
    } catch {
      compiled = compileKeySelfEmbodimentDirective(text, avatar, ui, "key");
    } finally {
      setBusy(false);
    }

    setPlan(compiled);

    if (autoApply) {
      const res = applyMetaphysicalEmbodimentPlan(compiled);
      if (res.ok) {
        setLastRollbackId(res.rollbackSnapshot.id);
        setStatus({
          kind: "ok",
          text: `KEY applied live (${compiled.constitutional.fingerprint}). Rollback snapshot saved.`,
        });
        fireSensory("confirm");
      } else {
        setStatus({ kind: "err", text: res.error });
      }
    }
  };

  const handleApplyPlan = () => {
    if (!plan) return;
    const res = applyMetaphysicalEmbodimentPlan(plan);
    if (res.ok) {
      setLastRollbackId(res.rollbackSnapshot.id);
      setStatus({
        kind: "ok",
        text: `KEY embodied live across Avatar & OS UI (${plan.constitutional.fingerprint}).`,
      });
      fireSensory("confirm");
    } else {
      setStatus({ kind: "err", text: res.error });
    }
  };

  const handleRollback = () => {
    if (!lastRollbackId) return;
    if (rollbackEmbodimentSnapshot(lastRollbackId)) {
      setStatus({ kind: "ok", text: "Reverted Avatar & OS UI to previous snapshot." });
      setLastRollbackId(null);
      fireSensory("detent");
    }
  };

  const activeLocalRuntime = meshStatus?.localRuntimes.find((r) => r.online && r.models.length > 0);
  const localModels = meshStatus?.localRuntimes.flatMap((r) => r.models) ?? [];

  return (
    <div className="space-y-3">
      {/* Live KEY-MESH Hardware & 4-Tier Model Switcher HUD */}
      <div className="rounded-2xl border border-[hsl(173_60%_45%/0.28)] bg-[hsl(173_60%_45%/0.05)] p-3 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-[hsl(173_65%_62%)]">
            <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
            <span>KEY-MESH Orchestrator</span>
          </div>
          <button
            type="button"
            onClick={() => void refreshMesh()}
            className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10px] text-[hsl(30_14%_74%)] hover:text-white"
          >
            <RefreshCw className="h-2.5 w-2.5" aria-hidden="true" />
            <span>Probe</span>
          </button>
        </div>

        {meshStatus ? (
          <div className="text-[10px] font-mono text-[hsl(30_14%_74%)] space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-1">
              <span>
                {meshStatus.host.hostname} · {meshStatus.host.cpuCores}c · {meshStatus.host.freeRamGB}/
                {meshStatus.host.totalRamGB}GB free
              </span>
              <span
                className={
                  activeLocalRuntime
                    ? "text-emerald-300"
                    : "text-amber-300"
                }
              >
                {activeLocalRuntime
                  ? `${activeLocalRuntime.label} Online (${activeLocalRuntime.models.length} model${activeLocalRuntime.models.length === 1 ? "" : "s"})`
                  : "Local AI Offline · Tier 0 Ready"}
              </span>
            </div>
            <div className="text-[hsl(30_12%_56%)]">
              Self-Capacity: {meshStatus.selfCapacity.wardrobeSlots} slots ·{" "}
              {meshStatus.selfCapacity.wardrobeVariants} 3D parts ·{" "}
              {meshStatus.selfCapacity.constellationRoutes} OS routes
            </div>
          </div>
        ) : (
          <div className="text-[10px] font-mono text-[hsl(30_12%_58%)]">
            Reading host capacity & local AI runtimes…
          </div>
        )}

        {/* 4-Tier Routing Mode Switcher */}
        <div className="flex flex-wrap gap-1 pt-0.5">
          {(
            [
              { id: "auto", label: "Auto (Smart)" },
              { id: "tier-0-deterministic", label: "Tier 0 · 0ms" },
              { id: "tier-1-local-ai", label: "Local AI · $0" },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => {
                fireSensory("tick");
                setRoutingMode(opt.id);
              }}
              className={`rounded-lg px-2 py-1 text-[10px] font-medium transition-colors ${
                routingMode === opt.id
                  ? "bg-[hsl(173_60%_38%)] text-white"
                  : "border border-white/[0.08] bg-white/[0.03] text-[hsl(30_14%_72%)] hover:text-white"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {localModels.length > 0 && (
          <select
            value={selectedModel || localModels[0]}
            onChange={(e) => setSelectedModel(e.target.value)}
            className="w-full rounded-xl border border-white/[0.12] bg-black/50 px-2.5 py-1.5 text-[11px] font-mono text-white"
            aria-label="Select local AI model"
          >
            {localModels.map((m) => (
              <option key={m} value={m}>
                Local Model: {m}
              </option>
            ))}
          </select>
        )}

        {lastRouting && (
          <div className="rounded-lg border border-white/[0.08] bg-black/35 px-2 py-1 text-[10px] font-mono text-[hsl(30_14%_76%)]">
            Routed → <span className="text-[hsl(24_95%_68%)]">{lastRouting.engine}</span> ({lastRouting.model}) ·{" "}
            {lastRouting.latencyMs ?? 0}ms · ${lastRouting.estimatedCostUsd}
          </div>
        )}

        {/* Connected Devices + Bidirectional Export/Import Bundle */}
        <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1 border-t border-white/[0.08]">
          <div className="inline-flex items-center gap-1 text-[10px] font-mono text-[hsl(30_14%_72%)]">
            <Smartphone className="h-3 w-3 text-emerald-400" aria-hidden="true" />
            <span>{Math.max(1, connectedDevices.length)} device{connectedDevices.length === 1 ? "" : "s"} live-synced</span>
          </div>
          <div className="flex items-center gap-1">
            <a
              href="/api/key-mesh/bundle"
              download="keyflowos-mesh-bundle.json"
              className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10px] text-[hsl(30_14%_76%)] hover:text-white"
            >
              <Download className="h-2.5 w-2.5" aria-hidden="true" />
              <span>Export</span>
            </a>
            <label className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10px] text-[hsl(30_14%_76%)] hover:text-white cursor-pointer">
              <Upload className="h-2.5 w-2.5" aria-hidden="true" />
              <span>Import</span>
              <input
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={(e) => void handleImportBundle(e.target.files?.[0])}
              />
            </label>
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-[hsl(24_95%_55%/0.28)] bg-[hsl(24_95%_55%/0.06)] p-3 space-y-2">
        <div className="flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-[hsl(24_95%_68%)]">
          <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
          <span>KEY Self-Embodiment & UI Engine</span>
        </div>
        <p className="text-[11px] leading-relaxed text-[hsl(30_14%_76%)]">
          Tell KEY how to design its own 3D metaphysical body and reshape the entire KEYFLOWOS UI.
          Every plan is constitutionally validated before applying, with instant rollback.
        </p>

        <textarea
          rows={3}
          value={directive}
          onChange={(e) => setDirective(e.target.value)}
          placeholder="e.g. Make yourself a sentient brain-key with a whisper-transparent dome, and build a deep void 360 spatial UI with electric teal accents..."
          className="w-full rounded-xl border border-white/[0.12] bg-black/50 px-3 py-2 text-xs text-white placeholder:text-[hsl(30_10%_48%)] focus:border-[hsl(24_95%_55%)] focus:outline-none resize-none"
        />

        <div className="flex gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => void runCompile(directive, false)}
            className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/[0.14] bg-white/[0.06] px-3 py-2 text-xs font-medium text-white hover:bg-white/[0.12] disabled:opacity-50 transition-colors"
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{busy ? "Thinking…" : "Preview Plan"}</span>
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void runCompile(directive, true)}
            className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[hsl(24_95%_53%)] px-3 py-2 text-xs font-semibold text-white hover:bg-[hsl(24_95%_48%)] disabled:opacity-50 transition-colors"
          >
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{busy ? "Orchestrating…" : "KEY Build Live"}</span>
          </button>
        </div>
      </div>

      {/* One-Tap Sovereign Directives */}
      <div className="space-y-1.5">
        <div className="text-[10px] font-mono uppercase tracking-wider text-[hsl(30_12%_58%)]">
          1-Tap KEY Self-Design Directives
        </div>
        <div className="grid grid-cols-1 gap-1.5">
          {QUICK_DIRECTIVES.map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={() => {
                setDirective(item.prompt);
                runCompile(item.prompt, true);
              }}
              className="rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-left hover:border-[hsl(24_95%_55%/0.45)] hover:bg-white/[0.06] transition-colors"
            >
              <div className="text-xs font-medium text-white">{item.label}</div>
              <div className="text-[10px] text-[hsl(30_12%_58%)] line-clamp-1 mt-0.5">
                {item.prompt}
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Live Status + Instant Undo */}
      {status && (
        <div
          className={`rounded-xl border px-3 py-2 text-[11px] flex items-center justify-between gap-2 ${
            status.kind === "ok"
              ? "border-emerald-400/30 bg-emerald-500/10 text-emerald-200"
              : "border-rose-400/35 bg-rose-500/10 text-rose-200"
          }`}
        >
          <span>{status.text}</span>
          {lastRollbackId && (
            <button
              type="button"
              onClick={handleRollback}
              className="shrink-0 inline-flex items-center gap-1 rounded-lg border border-white/20 bg-white/10 px-2 py-1 text-[10px] font-semibold text-white hover:bg-white/20"
            >
              <Undo2 className="h-3 w-3" aria-hidden="true" />
              <span>Undo</span>
            </button>
          )}
        </div>
      )}

      {/* Compiled Plan Inspection + Constitutional Receipt */}
      {plan && (
        <div className="rounded-2xl border border-white/[0.1] bg-white/[0.03] p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-white">Compiled Embodiment Plan</span>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-mono ${
                plan.constitutional.valid
                  ? "bg-emerald-500/15 text-emerald-300 border border-emerald-400/30"
                  : "bg-rose-500/15 text-rose-300 border border-rose-400/30"
              }`}
            >
              <ShieldCheck className="h-3 w-3" aria-hidden="true" />
              <span>{plan.constitutional.valid ? "Constitutional Pass" : "Blocked"}</span>
            </span>
          </div>

          <ul className="space-y-1 text-[11px] text-[hsl(30_14%_78%)] list-disc pl-4">
            {plan.rationale.map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ul>

          <div className="flex items-center justify-between pt-1 border-t border-white/[0.08]">
            <span className="font-mono text-[10px] text-[hsl(30_12%_55%)]">
              {plan.constitutional.fingerprint}
            </span>
            <button
              type="button"
              disabled={!plan.constitutional.valid}
              onClick={handleApplyPlan}
              className="rounded-xl bg-[hsl(24_95%_53%)] px-3 py-1.5 text-[11px] font-semibold text-white disabled:opacity-40 hover:bg-[hsl(24_95%_48%)]"
            >
              Apply Plan Live
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Full Owner OS UI Builder panel — live declarative control over KEYFLOWOS's
 * spatial & 2D presentation, atmosphere, density, accents, and full-OS snapshots.
 */
export function OsUiBuilderPanel() {
  const avatar = useKeyAvatarConfig();
  const ui = useUiPreferences();
  const [snapName, setSnapName] = useState("");
  const [snapshots, setSnapshots] = useState<MetaphysicalOsSnapshot[]>(() =>
    listEmbodimentSnapshots(),
  );

  const handleSaveFullSnapshot = () => {
    saveEmbodimentSnapshot(
      snapName.trim() || `${ui.navigationMode} · ${avatar.renderStyle}`,
      avatar,
      ui,
      "owner",
    );
    setSnapName("");
    setSnapshots(listEmbodimentSnapshots());
    fireSensory("confirm");
  };

  return (
    <div className="space-y-3.5">
      <div className="rounded-2xl border border-[hsl(173_60%_45%/0.25)] bg-[hsl(173_60%_45%/0.05)] p-3 space-y-1">
        <div className="flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-[hsl(173_65%_62%)]">
          <Layers className="h-3.5 w-3.5" aria-hidden="true" />
          <span>KEYFLOWOS Live UI Builder</span>
        </div>
        <p className="text-[11px] text-[hsl(30_14%_74%)]">
          Changes sync instantaneously across the entire OS without altering routes, data, or permissions.
        </p>
      </div>

      <PillGroup<UiNavigationMode>
        label="OS Navigation Paradigm"
        value={ui.navigationMode}
        options={[
          { id: "spatial-360", label: "360° Spatial" },
          { id: "spatial-astrolabe", label: "Astrolabe" },
          { id: "precision-2d", label: "Precision 2D" },
          { id: "voice-first", label: "Voice-First" },
        ]}
        onChange={(navigationMode) => saveUiPreferences({ navigationMode })}
      />

      <PillGroup<UiAvatarPresence>
        label="KEY Avatar Presence"
        value={ui.avatarPresence}
        options={[
          { id: "floating-orb", label: "Floating Orb" },
          { id: "docked-pill", label: "Docked Pill" },
          { id: "minimal", label: "Minimal" },
        ]}
        onChange={(avatarPresence) => saveUiPreferences({ avatarPresence })}
      />

      <PillGroup<UiSymbolicStyle>
        label="Symbolic Visual Language"
        value={ui.symbolicStyle}
        options={[
          { id: "sacred-electric", label: "Sacred Electric" },
          { id: "neutral-precision", label: "Neutral Precision" },
        ]}
        onChange={(symbolicStyle) => saveUiPreferences({ symbolicStyle })}
      />

      <PillGroup<UiSurfaceAtmosphere>
        label="Surface Atmosphere"
        value={ui.surfaceAtmosphere}
        options={[
          { id: "deep-void", label: "Deep Void" },
          { id: "obsidian-glass", label: "Obsidian Glass" },
          { id: "celestial-aurora", label: "Celestial Aurora" },
          { id: "warm-sovereign", label: "Warm Sovereign" },
        ]}
        onChange={(surfaceAtmosphere) => saveUiPreferences({ surfaceAtmosphere })}
      />

      <PillGroup<UiLayoutDensity>
        label="Layout Density"
        value={ui.density}
        options={[
          { id: "spacious", label: "Spacious" },
          { id: "balanced", label: "Balanced" },
          { id: "compact", label: "Compact" },
        ]}
        onChange={(density) => saveUiPreferences({ density })}
      />

      <PillGroup<UiCornerGeometry>
        label="Corner Geometry"
        value={ui.cornerRadius}
        options={[
          { id: "sharp", label: "Sharp" },
          { id: "sculpted", label: "Sculpted" },
          { id: "organic", label: "Organic" },
        ]}
        onChange={(cornerRadius) => saveUiPreferences({ cornerRadius })}
      />

      <PillGroup<UiConstellationFocus>
        label="Spatial Constellation Focus"
        value={ui.constellationFocus}
        options={[
          { id: "all", label: "All Domains" },
          { id: "commerce", label: "Commerce" },
          { id: "crm", label: "CRM" },
          { id: "operations", label: "Ops" },
          { id: "intelligence", label: "Intel" },
          { id: "genome", label: "Genome" },
        ]}
        onChange={(constellationFocus) => saveUiPreferences({ constellationFocus })}
      />

      {/* Glass Blur Slider */}
      <label className="block space-y-1.5">
        <div className="flex items-center justify-between text-xs">
          <span className="text-[hsl(30_14%_74%)]">Glass Blur</span>
          <span className="font-mono text-[11px] text-[hsl(24_95%_66%)]">{ui.glassBlur}px</span>
        </div>
        <input
          type="range"
          min={0}
          max={24}
          step={1}
          value={ui.glassBlur}
          onChange={(e) => saveUiPreferences({ glassBlur: Number(e.target.value) })}
          className="w-full accent-[hsl(24_95%_55%)] cursor-pointer"
        />
      </label>

      {/* OS Accent Pickers */}
      <div className="grid grid-cols-2 gap-2">
        <label className="flex items-center justify-between rounded-xl border border-white/[0.08] bg-white/[0.03] px-2.5 py-2 text-[11px]">
          <span className="text-[hsl(30_14%_74%)]">Primary</span>
          <input
            type="color"
            value={ui.accentPrimary}
            onChange={(e) => saveUiPreferences({ accentPrimary: e.target.value })}
            className="h-6 w-8 rounded border border-white/15 bg-transparent cursor-pointer"
          />
        </label>
        <label className="flex items-center justify-between rounded-xl border border-white/[0.08] bg-white/[0.03] px-2.5 py-2 text-[11px]">
          <span className="text-[hsl(30_14%_74%)]">Secondary</span>
          <input
            type="color"
            value={ui.accentSecondary}
            onChange={(e) => saveUiPreferences({ accentSecondary: e.target.value })}
            className="h-6 w-8 rounded border border-white/15 bg-transparent cursor-pointer"
          />
        </label>
      </div>

      {/* Save Full-OS (Avatar + UI) Snapshot */}
      <div className="pt-2 border-t border-white/[0.08] space-y-2">
        <div className="text-[11px] font-mono uppercase tracking-wider text-[hsl(30_12%_58%)]">
          Full-OS Metaphysical Snapshots ({snapshots.length})
        </div>
        <div className="flex gap-1.5">
          <input
            type="text"
            value={snapName}
            onChange={(e) => setSnapName(e.target.value)}
            placeholder="Snapshot name (Avatar + UI)"
            className="flex-1 rounded-xl border border-white/[0.1] bg-black/40 px-2.5 py-1.5 text-xs text-white placeholder:text-[hsl(30_10%_48%)]"
          />
          <button
            type="button"
            onClick={handleSaveFullSnapshot}
            className="rounded-xl bg-[hsl(24_95%_53%)] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[hsl(24_95%_48%)]"
          >
            Save
          </button>
        </div>

        {snapshots.length > 0 && (
          <div className="space-y-1.5 max-h-40 overflow-y-auto">
            {snapshots.slice(0, 6).map((snap) => (
              <div
                key={snap.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-white/[0.02] px-2.5 py-1.5"
              >
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-white truncate">{snap.name}</div>
                  <div className="text-[10px] font-mono text-[hsl(30_12%_54%)]">
                    {snap.actor} · {snap.fingerprint}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    rollbackEmbodimentSnapshot(snap.id);
                    fireSensory("confirm");
                  }}
                  className="shrink-0 rounded-lg border border-white/[0.12] bg-white/[0.06] px-2 py-1 text-[10px] font-medium text-white hover:bg-white/[0.14]"
                >
                  Restore
                </button>
              </div>
            ))}
          </div>
        )}

        <button
          type="button"
          onClick={() => {
            resetUiPreferences();
            fireSensory("detent");
          }}
          className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/[0.1] bg-white/[0.03] px-3 py-1.5 text-[11px] text-[hsl(30_14%_74%)] hover:text-white"
        >
          <RotateCcw className="h-3 w-3" aria-hidden="true" />
          <span>Reset OS UI to Sovereign Defaults</span>
        </button>
      </div>
    </div>
  );
}
