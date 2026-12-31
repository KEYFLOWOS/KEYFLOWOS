"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  BookmarkPlus,
  Box,
  Check,
  Copy,
  Download,
  Maximize2,
  Minimize2,
  RotateCcw,
  ShieldCheck,
  Sliders,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import { KeyHologram3DLazy } from "@/components/ui/key-hologram-3d-lazy";
import type { KeyNpcState } from "@/components/ui/key-hologram-entity";
import {
  KEY_AVATAR_PRESETS,
  parseKeyAvatarConfigJson,
  resetKeyAvatarConfig,
  saveKeyAvatarConfig,
  useKeyAvatarConfig,
  type KeyAvatarConfig,
  type KeyForgeAuraWrapper,
  type KeyForgeMaterialMode,
} from "@/lib/key-avatar/key-avatar-config";
import {
  deleteSpatialMesh,
  listSpatialMeshes,
  saveSpatialMeshGlb,
  subscribeSpatialForgeAssets,
  type StoredSpatialMeshMeta,
} from "@/lib/key-avatar/key-spatial-forge";
import {
  applySpatialIteration,
  deleteSpatialIteration,
  saveSpatialIteration,
  useSpatialIterations,
} from "@/lib/key-avatar/key-spatial-snapshots";
import { fireSensory } from "@/lib/sensory/sensory-engine";
import {
  WARDROBE_SLOT_ORDER,
  WARDROBE_SLOTS_REGISTRY,
  getWardrobeRecipeForRenderStyle,
  normalizeKeyAvatarWardrobe,
  type WardrobeSlotId,
} from "@/lib/key-avatar/key-avatar-wardrobe";
import { AskKeyEmbodimentPanel, OsUiBuilderPanel } from "./key-self-embodiment-panel";
import { KeyWardrobePanel } from "./key-wardrobe-panel";

type SculptMode = "orbit" | "size" | "rotate" | "move";

type StudioTab =
  | "wardrobe"
  | "ask-key"
  | "ui-builder"
  | "presets"
  | "forge"
  | "iterations"
  | "dome"
  | "penteract"
  | "portal"
  | "orbitals"
  | "constellation"
  | "stage"
  | "json";

const NPC_STATES: readonly KeyNpcState[] = ["idle", "listening", "thinking", "speaking", "confirmed"];

function SliderRow({
  label,
  value,
  min,
  max,
  step,
  onChange,
  suffix = "",
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (next: number) => void;
  suffix?: string;
}) {
  return (
    <label className="block space-y-1.5">
      <div className="flex items-center justify-between text-xs">
        <span className="text-[hsl(30_14%_74%)]">{label}</span>
        <span className="font-mono text-[11px] text-[hsl(24_95%_66%)]">
          {Number(value.toFixed(3))}
          {suffix}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-[hsl(24_95%_55%)] cursor-pointer"
      />
    </label>
  );
}

function ToggleRow({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => {
        fireSensory("detent");
        onChange(!checked);
      }}
      className="flex w-full items-center justify-between rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-xs text-[hsl(30_20%_92%)] hover:border-white/[0.18] transition-colors"
    >
      <span>{label}</span>
      <span
        className={`inline-flex h-5 w-9 items-center rounded-full p-0.5 transition-colors ${
          checked ? "bg-[hsl(24_95%_53%)] justify-end" : "bg-white/15 justify-start"
        }`}
      >
        <span className="h-4 w-4 rounded-full bg-white shadow-sm" />
      </span>
    </button>
  );
}

function ColorRow({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (hex: string) => void;
}) {
  return (
    <label className="flex items-center justify-between rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-xs text-[hsl(30_18%_88%)]">
      <span>{label}</span>
      <div className="flex items-center gap-2">
        <span className="font-mono text-[11px] text-[hsl(30_12%_62%)]">{value}</span>
        <input
          type="color"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="h-6 w-8 cursor-pointer rounded border-0 bg-transparent"
        />
      </div>
    </label>
  );
}

/**
 * Standalone Interactive 3D KEY Avatar Customizer (`/key-studio`).
 *
 * Every slider/toggle updates the shared `KeyAvatarConfig` layer live in localStorage
 * and broadcasts `kf:key-avatar-config`, so all KEY orbs across KEYFLOWOS reflect
 * your edits immediately with zero rebuilds or redeploys.
 */
export function KeyAvatarStudio() {
  const config = useKeyAvatarConfig();
  const iterations = useSpatialIterations();
  const [tab, setTab] = useState<StudioTab>("wardrobe");
  const [selectedSlot, setSelectedSlot] = useState<WardrobeSlotId>("core");
  const [sculptTarget, setSculptTarget] = useState<WardrobeSlotId | null>(null);
  const [sculptMode, setSculptMode] = useState<SculptMode>("orbit");
  const [drawerOpen, setDrawerOpen] = useState(true);
  const [exploded, setExploded] = useState(false);
  const [npcState, setNpcState] = useState<KeyNpcState>("idle");
  const [voiceSim, setVoiceSim] = useState(0);
  const [copied, setCopied] = useState(false);
  const [iterName, setIterName] = useState("");
  const [iterStatus, setIterStatus] = useState<string | null>(null);
  const [importText, setImportText] = useState("");
  const [importMsg, setImportMsg] = useState<string | null>(null);

  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStartDistRef = useRef<number | null>(null);
  const pinchStartScaleRef = useRef<number>(1.0);
  const dragPrevRef = useRef<{ x: number; y: number } | null>(null);
  const sculptDraftRef = useRef<KeyAvatarConfig | null>(null);
  const [liveConfig, setLiveConfig] = useState<KeyAvatarConfig | null>(null);

  const displayConfig = liveConfig ?? config;
  const wardrobe = normalizeKeyAvatarWardrobe(displayConfig.wardrobe, displayConfig.renderStyle);
  const isSculpting = sculptTarget !== null && sculptMode !== "orbit";

  // 60fps zero-thrash sculpting: update lightweight local preview state during drag/pinch
  // and flush to localStorage + OS-wide event bus ONCE on pointerUp (eliminates main-thread lag!).
  const updateSculptSlotLive = (
    slotId: WardrobeSlotId,
    updater: (prev: (typeof wardrobe)[WardrobeSlotId]) => (typeof wardrobe)[WardrobeSlotId],
    commitNow = false,
  ) => {
    const baseCfg = sculptDraftRef.current ?? config;
    const curWardrobe = normalizeKeyAvatarWardrobe(baseCfg.wardrobe, baseCfg.renderStyle);
    const nextSlot = updater(curWardrobe[slotId]);
    const nextCfg: KeyAvatarConfig = {
      ...baseCfg,
      presetId: "custom-wardrobe",
      wardrobe: { ...curWardrobe, [slotId]: nextSlot },
    };
    sculptDraftRef.current = nextCfg;
    setLiveConfig(nextCfg);
    if (commitNow) {
      saveKeyAvatarConfig(nextCfg);
      sculptDraftRef.current = null;
      setLiveConfig(null);
    }
  };

  const commitSculptDraft = () => {
    if (sculptDraftRef.current) {
      saveKeyAvatarConfig(sculptDraftRef.current);
      sculptDraftRef.current = null;
      setLiveConfig(null);
    }
  };

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isSculpting || !sculptTarget) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointersRef.current.size === 1) {
      dragPrevRef.current = { x: e.clientX, y: e.clientY };
    } else if (pointersRef.current.size === 2) {
      const pts = Array.from(pointersRef.current.values());
      pinchStartDistRef.current = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      pinchStartScaleRef.current = wardrobe[sculptTarget].scale;
      dragPrevRef.current = null;
    }
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isSculpting || !sculptTarget || !pointersRef.current.has(e.pointerId)) return;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    // Two-finger pinch ALWAYS scales the selected component directly!
    if (pointersRef.current.size === 2 && pinchStartDistRef.current && pinchStartDistRef.current > 8) {
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      const ratio = dist / pinchStartDistRef.current;
      const nextScale = Math.max(0.2, Math.min(2.5, Number((pinchStartScaleRef.current * ratio).toFixed(2))));
      updateSculptSlotLive(sculptTarget, (prev) => ({ ...prev, scale: nextScale }), false);
      return;
    }

    // One-finger drag in Size / Rotate / Move mode
    if (pointersRef.current.size === 1 && dragPrevRef.current) {
      const dx = e.clientX - dragPrevRef.current.x;
      const dy = e.clientY - dragPrevRef.current.y;
      dragPrevRef.current = { x: e.clientX, y: e.clientY };

      if (sculptMode === "size") {
        const delta = -dy * 0.008 + dx * 0.004;
        updateSculptSlotLive(
          sculptTarget,
          (prev) => ({
            ...prev,
            scale: Math.max(0.2, Math.min(2.5, Number((prev.scale + delta).toFixed(2)))),
          }),
          false,
        );
      } else if (sculptMode === "rotate") {
        updateSculptSlotLive(
          sculptTarget,
          (prev) => ({
            ...prev,
            rotation: [
              Math.max(-Math.PI, Math.min(Math.PI, Number((prev.rotation[0] + dy * 0.012).toFixed(3)))),
              Math.max(-Math.PI, Math.min(Math.PI, Number((prev.rotation[1] + dx * 0.012).toFixed(3)))),
              prev.rotation[2],
            ],
          }),
          false,
        );
      } else if (sculptMode === "move") {
        updateSculptSlotLive(
          sculptTarget,
          (prev) => ({
            ...prev,
            position: [
              Math.max(-1.5, Math.min(1.5, Number((prev.position[0] + dx * 0.006).toFixed(3)))),
              Math.max(-1.5, Math.min(1.5, Number((prev.position[1] - dy * 0.006).toFixed(3)))),
              prev.position[2],
            ],
          }),
          false,
        );
      }
    }
  };

  const handleStagePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size < 2) {
      pinchStartDistRef.current = null;
    }
    if (pointersRef.current.size === 1) {
      const remaining = Array.from(pointersRef.current.values())[0];
      dragPrevRef.current = { x: remaining.x, y: remaining.y };
    } else {
      dragPrevRef.current = null;
      commitSculptDraft();
    }
  };

  const handleStageWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (!isSculpting || !sculptTarget) return;
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.06 : -0.06;
    updateSculptSlotLive(
      sculptTarget,
      (prev) => ({
        ...prev,
        scale: Math.max(0.2, Math.min(2.5, Number((prev.scale + delta).toFixed(2)))),
      }),
      true,
    );
  };

  const patch = (updater: (prev: KeyAvatarConfig) => KeyAvatarConfig) => {
    saveKeyAvatarConfig(updater(config));
  };

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(config, null, 2));
      fireSensory("confirm");
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setImportText(JSON.stringify(config, null, 2));
    }
  };

  const handleDownloadJson = () => {
    const blob = new Blob([JSON.stringify(config, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `key-avatar-${config.presetId || "custom"}.json`;
    a.click();
    URL.revokeObjectURL(url);
    fireSensory("confirm");
  };

  const handleImportJson = () => {
    const res = parseKeyAvatarConfigJson(importText);
    if (!res.ok) {
      setImportMsg(`Invalid JSON: ${res.error}`);
      return;
    }
    saveKeyAvatarConfig(res.config);
    fireSensory("confirm");
    setImportMsg("Applied custom 3D layer live across KEYFLOWOS!");
    window.setTimeout(() => setImportMsg(null), 2600);
  };

  const [forgeAssets, setForgeAssets] = useState<StoredSpatialMeshMeta[]>([]);
  const [forgeStatus, setForgeStatus] = useState<{ kind: "ok" | "warn" | "err"; text: string } | null>(null);
  const [forgePrompt, setForgePrompt] = useState("");
  const [forging, setForging] = useState(false);

  const handleForgeGenerateGlb = async (archetype?: string) => {
    setForging(true);
    setForgeStatus(null);
    try {
      const res = await fetch("/api/key-forge/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: forgePrompt, archetype }),
      });
      if (!res.ok) {
        setForgeStatus({ kind: "err", text: `Forge generator returned ${res.status}.` });
        return;
      }
      const filename = res.headers.get("X-Key-Forge-Filename") || "key-forged.glb";
      const tris = res.headers.get("X-Key-Forge-Triangles") || "?";
      const buffer = await res.arrayBuffer();
      const saved = await saveSpatialMeshGlb(filename, buffer);
      if (!saved.ok) {
        setForgeStatus({ kind: "err", text: saved.error });
        return;
      }
      const curW = normalizeKeyAvatarWardrobe(config.wardrobe, config.renderStyle);
      patch((c) => ({
        ...c,
        presetId: "custom-glb-hybrid",
        renderStyle: "custom-glb-hybrid",
        forge: { ...c.forge, assetId: saved.meta.id },
        wardrobe: {
          ...curW,
          core: { ...curW.core, enabled: true, variant: "custom-glb-mesh" },
        },
      }));
      fireSensory("confirm");
      setForgeStatus({
        kind: "ok",
        text: `Forged ${filename} (${(saved.meta.byteLength / 1024).toFixed(1)} KB · ${tris} tris) — mounted live in Core Slot!`,
      });
    } catch {
      setForgeStatus({ kind: "err", text: "Failed to forge .glb mesh." });
    } finally {
      setForging(false);
    }
  };

  useEffect(() => {
    let active = true;
    const refresh = () => {
      void listSpatialMeshes().then((rows) => {
        if (active) setForgeAssets(rows);
      });
    };
    refresh();
    const unsub = subscribeSpatialForgeAssets(refresh);
    return () => {
      active = false;
      unsub();
    };
  }, []);

  const handleUploadGlb = async (file: File | null | undefined) => {
    if (!file) return;
    setForgeStatus(null);
    const buffer = await file.arrayBuffer();
    const res = await saveSpatialMeshGlb(file.name, buffer);
    if (!res.ok) {
      setForgeStatus({ kind: "err", text: res.error });
      return;
    }
    patch((c) => ({
      ...c,
      presetId: "custom-glb-hybrid",
      renderStyle: "custom-glb-hybrid",
      forge: { ...c.forge, assetId: res.meta.id },
    }));
    fireSensory("confirm");
    setForgeStatus({
      kind: res.warning ? "warn" : "ok",
      text:
        res.warning ??
        `Verified glTF 2.0 (${(res.meta.byteLength / 1024).toFixed(0)} KB · ${res.meta.meshCount} meshes) — live in 3D!`,
    });
  };

  const TABS: { id: StudioTab; label: string }[] = [
    { id: "wardrobe", label: "Wardrobe" },
    { id: "ask-key", label: "Ask KEY" },
    { id: "ui-builder", label: "UI Builder" },
    { id: "presets", label: "Presets" },
    { id: "forge", label: `3D Forge (${forgeAssets.length})` },
    { id: "iterations", label: `Versions (${iterations.length})` },
    { id: "constellation", label: "360° Sphere" },
    { id: "stage", label: "Bloom" },
    { id: "json", label: "JSON" },
  ];

  return (
    <div className="relative min-h-dvh w-full overflow-hidden bg-[#000000] text-[hsl(30_20%_96%)] flex flex-col lg:flex-row">
      {/* Top Floating Bar */}
      <div className="fixed top-3 left-3 right-3 z-[var(--kf-z-drawer)] flex items-center justify-between gap-2 pointer-events-none">
        <Link
          href="/"
          className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full border border-white/[0.12] bg-[hsl(20_14%_7%/0.88)] px-3 py-1.5 text-xs font-medium text-[hsl(30_20%_94%)] backdrop-blur-xl hover:border-[hsl(24_95%_55%/0.45)] transition-colors"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Home</span>
        </Link>

        <div className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full border border-[hsl(24_95%_55%/0.3)] bg-[hsl(20_14%_7%/0.88)] px-3 py-1.5 text-[11px] font-mono text-[hsl(24_95%_66%)] backdrop-blur-xl">
          <Sparkles className="h-3 w-3" aria-hidden="true" />
          <span>KEY 3D Layer Studio · Live Sync</span>
        </div>

        <button
          type="button"
          onClick={() => {
            fireSensory("detent");
            setDrawerOpen((prev) => !prev);
          }}
          className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full border border-white/[0.12] bg-[hsl(20_14%_7%/0.88)] px-3 py-1.5 text-xs font-medium text-[hsl(30_20%_94%)] backdrop-blur-xl hover:border-[hsl(24_95%_55%/0.45)] lg:hidden"
        >
          <Sliders className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{drawerOpen ? "Hide" : "Tune"}</span>
        </button>
      </div>

      {/* Live 3D Stage — pure infinite deep space (#000000), zero muddy backdrop spotlight */}
      <div className="relative flex-1 min-h-[54dvh] lg:min-h-dvh flex items-center justify-center bg-[#000000]">
        {/* Floating Layer Selection & Touch-Sculpt Bar */}
        <div className="absolute top-14 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-1.5 max-w-[96vw]">
          <div className="flex flex-wrap items-center justify-center gap-1 rounded-2xl border border-white/[0.1] bg-[hsl(20_14%_6%/0.86)] px-2 py-1.5 backdrop-blur-xl">
            <button
              type="button"
              onClick={() => {
                fireSensory("tick");
                setSculptTarget(null);
                setSculptMode("orbit");
              }}
              className={`rounded-xl px-2 py-1 text-[10px] font-mono transition-colors ${
                !isSculpting
                  ? "bg-white/15 text-white"
                  : "text-[hsl(30_12%_62%)] hover:text-white"
              }`}
            >
              Orbit 360°
            </button>
            {WARDROBE_SLOT_ORDER.map((slotId) => {
              const meta = WARDROBE_SLOTS_REGISTRY[slotId];
              const s = wardrobe[slotId];
              const active = sculptTarget === slotId && isSculpting;
              const enabled = s.enabled && s.variant !== "none";
              return (
                <button
                  key={slotId}
                  type="button"
                  onClick={() => {
                    fireSensory("detent");
                    setSelectedSlot(slotId);
                    setSculptTarget(slotId);
                    if (sculptMode === "orbit") setSculptMode("size");
                  }}
                  className={`inline-flex items-center gap-1 rounded-xl px-2 py-1 text-[10px] font-medium transition-colors ${
                    active
                      ? "bg-[hsl(24_95%_53%)] text-white"
                      : "text-[hsl(30_14%_72%)] hover:text-white"
                  }`}
                >
                  <span>{meta.shortLabel}</span>
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      enabled ? (active ? "bg-white" : "bg-emerald-400") : "bg-white/20"
                    }`}
                  />
                </button>
              );
            })}
          </div>

          {isSculpting && sculptTarget && (
            <div className="flex items-center gap-1.5 rounded-full border border-[hsl(24_95%_55%/0.45)] bg-[hsl(20_14%_6%/0.92)] px-2.5 py-1 text-[10px] backdrop-blur-xl">
              <span className="font-mono text-[hsl(24_95%_68%)]">
                {WARDROBE_SLOTS_REGISTRY[sculptTarget].shortLabel}: {wardrobe[sculptTarget].scale.toFixed(2)}×
              </span>
              {(["size", "rotate", "move"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    fireSensory("tick");
                    setSculptMode(m);
                  }}
                  className={`rounded-full px-2 py-0.5 capitalize font-medium ${
                    sculptMode === m
                      ? "bg-[hsl(24_95%_53%)] text-white"
                      : "text-[hsl(30_14%_72%)] hover:text-white"
                  }`}
                >
                  {m}
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  const def = getWardrobeRecipeForRenderStyle(config.renderStyle)[sculptTarget];
                  updateSculptSlotLive(sculptTarget, () => def, true);
                  fireSensory("detent");
                }}
                className="rounded-full border border-white/15 px-2 py-0.5 text-[hsl(30_14%_78%)] hover:text-white"
              >
                Reset
              </button>
            </div>
          )}
        </div>

        <div className="relative h-[54dvh] w-full lg:h-dvh">
          <KeyHologram3DLazy
            fullBleed
            state={npcState}
            mood="amber"
            enableZoom
            voiceLevel={voiceSim}
            outputLevel={voiceSim * 0.7}
            exploded={exploded}
            config={displayConfig}
            selectedSlot={isSculpting ? sculptTarget : null}
            disableOrbitControls={isSculpting}
            onSelectSlot={(slotId) => {
              setSelectedSlot(slotId);
              setSculptTarget(slotId);
              setSculptMode("size");
              fireSensory("detent");
            }}
            onSelectOrgan={(organ) => {
              if (organ === "nucleus") setExploded((prev) => !prev);
            }}
          />

          {/* Multi-Touch Finger Sculpting Gesture Overlay (active only when a layer is selected) */}
          {isSculpting && (
            <div
              onPointerDown={handleStagePointerDown}
              onPointerMove={handleStagePointerMove}
              onPointerUp={handleStagePointerUp}
              onPointerCancel={handleStagePointerUp}
              onWheel={handleStageWheel}
              style={{ touchAction: "none" }}
              className="absolute inset-0 z-10 cursor-ns-resize"
              aria-label="Touch sculpt selected 3D component"
            />
          )}
        </div>

        {/* Bottom Stage Quick Bar (Explode + State + Voice Simulator) */}
        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20 flex flex-wrap items-center justify-center gap-2 rounded-2xl border border-white/[0.1] bg-[hsl(20_14%_6%/0.88)] px-3 py-2 backdrop-blur-xl max-w-[94vw]">
          <button
            type="button"
            onClick={() => {
              fireSensory("rune");
              setExploded((prev) => !prev);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[hsl(24_95%_55%/0.35)] bg-[hsl(24_95%_55%/0.14)] px-2.5 py-1.5 text-[11px] font-medium text-[hsl(24_95%_70%)] hover:bg-[hsl(24_95%_55%/0.22)] transition-colors"
          >
            {exploded ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
            <span>{exploded ? "Compact" : "Explode"}</span>
          </button>

          <div className="flex items-center gap-1">
            {NPC_STATES.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => {
                  fireSensory("tick");
                  setNpcState(s);
                }}
                className={`rounded-lg px-2 py-1 text-[10px] font-mono capitalize transition-colors ${
                  npcState === s
                    ? "bg-white/15 text-white"
                    : "text-[hsl(30_12%_58%)] hover:text-white"
                }`}
              >
                {s}
              </button>
            ))}
          </div>

          <label className="flex items-center gap-2 pl-1 text-[10px] font-mono text-[hsl(30_12%_62%)]">
            <span>Voice</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={voiceSim}
              onChange={(e) => setVoiceSim(Number(e.target.value))}
              className="w-16 accent-[hsl(173_60%_50%)] cursor-pointer"
            />
          </label>
        </div>
      </div>

      {/* Live Parameter Control Panel */}
      {drawerOpen && (
        <aside className="relative z-20 w-full lg:w-[380px] lg:h-dvh lg:overflow-y-auto border-t lg:border-t-0 lg:border-l border-white/[0.08] bg-[hsl(20_14%_5%/0.96)] backdrop-blur-2xl p-4 pt-4 lg:pt-16 flex flex-col gap-4">
          {/* Layer Tabs */}
          <div className="flex flex-wrap gap-1.5">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  fireSensory("tick");
                  setTab(t.id);
                }}
                className={`rounded-xl px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                  tab === t.id
                    ? "bg-[hsl(24_95%_53%)] text-white shadow-sm shadow-orange-500/25"
                    : "border border-white/[0.08] bg-white/[0.03] text-[hsl(30_14%_72%)] hover:text-white"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* Tab Contents */}
          <div className="space-y-3 flex-1">
            {tab === "wardrobe" && (
              <KeyWardrobePanel
                config={displayConfig}
                selectedSlot={selectedSlot}
                onSelectSlot={(slotId) => {
                  // Keep 360° Orbit free when browsing slots in the drawer!
                  setSelectedSlot(slotId);
                }}
              />
            )}
            {tab === "ask-key" && <AskKeyEmbodimentPanel />}
            {tab === "ui-builder" && <OsUiBuilderPanel />}
            {tab === "presets" && (
              <>
                {/* 3 Live Taste Dials — instant thumb tuning without code edits */}
                <div className="rounded-2xl border border-[hsl(24_95%_55%/0.22)] bg-[hsl(24_95%_55%/0.05)] p-3 space-y-2.5">
                  <div className="text-[11px] font-mono uppercase tracking-wider text-[hsl(24_95%_66%)]">
                    Live Taste Dials
                  </div>
                  <SliderRow
                    label="Negative Space / Line Spacing"
                    value={config.taste.negativeSpace}
                    min={0.1}
                    max={1.0}
                    step={0.05}
                    onChange={(v) => patch((c) => ({ ...c, taste: { ...c.taste, negativeSpace: v } }))}
                  />
                  <SliderRow
                    label="Dome / Aura Transparency"
                    value={config.taste.domeTransparency}
                    min={0.1}
                    max={1.0}
                    step={0.05}
                    onChange={(v) => patch((c) => ({ ...c, taste: { ...c.taste, domeTransparency: v } }))}
                  />
                  <SliderRow
                    label="Keyhole Black-Hole Contrast"
                    value={config.taste.keyholeDarkness}
                    min={0.1}
                    max={1.0}
                    step={0.05}
                    onChange={(v) => patch((c) => ({ ...c, taste: { ...c.taste, keyholeDarkness: v } }))}
                  />
                </div>

                <div className="space-y-2">
                  {KEY_AVATAR_PRESETS.map((preset) => {
                    const active = config.presetId === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          fireSensory("confirm");
                          saveKeyAvatarConfig({
                            ...preset.config,
                            wardrobe: getWardrobeRecipeForRenderStyle(preset.config.renderStyle),
                          });
                        }}
                        className={`w-full rounded-2xl border p-3 text-left transition-all ${
                          active
                            ? "border-[hsl(24_95%_55%/0.55)] bg-[hsl(24_95%_55%/0.1)]"
                            : "border-white/[0.08] bg-white/[0.02] hover:border-white/[0.18]"
                        }`}
                      >
                        <div className="text-xs font-semibold text-white">{preset.name}</div>
                        <div className="text-[11px] text-[hsl(30_12%_60%)] mt-0.5">{preset.tagline}</div>
                      </button>
                    );
                  })}
                </div>

                <div className="pt-2 border-t border-white/[0.08] space-y-2">
                  <ToggleRow
                    label="Use Custom Palette Across App"
                    checked={config.useCustomPalette}
                    onChange={(v) => patch((c) => ({ ...c, useCustomPalette: v }))}
                  />
                  {config.useCustomPalette && (
                    <div className="space-y-2">
                      <ColorRow
                        label="Primary (Gold / Keyhole)"
                        value={config.palette.primary}
                        onChange={(hex) => patch((c) => ({ ...c, palette: { ...c.palette, primary: hex } }))}
                      />
                      <ColorRow
                        label="Secondary (Orbitals / 5D)"
                        value={config.palette.secondary}
                        onChange={(hex) => patch((c) => ({ ...c, palette: { ...c.palette, secondary: hex } }))}
                      />
                      <ColorRow
                        label="Core Glow"
                        value={config.palette.core}
                        onChange={(hex) => patch((c) => ({ ...c, palette: { ...c.palette, core: hex } }))}
                      />
                      <ColorRow
                        label="Outer Dome Tint"
                        value={config.palette.dome}
                        onChange={(hex) => patch((c) => ({ ...c, palette: { ...c.palette, dome: hex } }))}
                      />
                    </div>
                  )}
                </div>
              </>
            )}

            {tab === "forge" && (
              <div className="space-y-3">
                <div className="rounded-2xl border border-[hsl(174_78%_52%/0.25)] bg-[hsl(174_78%_52%/0.06)] p-3 space-y-1.5">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                    <Box className="h-3.5 w-3.5 text-[hsl(174_78%_60%)]" aria-hidden="true" />
                    <span>KEY Spatial Forge (Hybrid .GLB Runtime)</span>
                  </div>
                  <p className="text-[11px] text-[hsl(30_12%_68%)] leading-relaxed">
                    Generate a real binary <code className="text-white">.glb</code> mesh on-demand via SPF-02, or import any sculpted <code className="text-white">.glb</code> from Tripo3D, Rodin, Meshy, or Blender.
                  </p>
                </div>

                {/* SPF-02 1-Tap On-Demand Binary .GLB Generator */}
                <div className="rounded-2xl border border-[hsl(24_95%_55%/0.28)] bg-[hsl(24_95%_55%/0.05)] p-3 space-y-2">
                  <div className="text-[11px] font-mono uppercase tracking-wider text-[hsl(24_95%_68%)]">
                    SPF-02 · Forge New 3D .GLB Mesh
                  </div>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={forgePrompt}
                      onChange={(e) => setForgePrompt(e.target.value)}
                      placeholder="e.g. sentient brain key or crystal sanctuary..."
                      className="flex-1 rounded-xl border border-white/[0.12] bg-black/45 px-2.5 py-1.5 text-xs text-white placeholder:text-[hsl(30_10%_48%)]"
                    />
                    <button
                      type="button"
                      disabled={forging}
                      onClick={() => void handleForgeGenerateGlb()}
                      className="rounded-xl bg-[hsl(24_95%_53%)] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[hsl(24_95%_48%)] disabled:opacity-50"
                    >
                      {forging ? "Forging…" : "Forge"}
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(
                      [
                        { id: "sovereign-key-totem", label: "Sovereign Key" },
                        { id: "sacred-brain-key", label: "Brain-Key .GLB" },
                        { id: "luminous-companion", label: "Companion .GLB" },
                        { id: "crystal-octa-sanctuary", label: "Crystal Octa" },
                      ] as const
                    ).map((a) => (
                      <button
                        key={a.id}
                        type="button"
                        disabled={forging}
                        onClick={() => void handleForgeGenerateGlb(a.id)}
                        className="rounded-xl border border-white/[0.08] bg-white/[0.03] px-2 py-1.5 text-[10px] font-medium text-[hsl(30_14%_78%)] hover:border-[hsl(24_95%_55%/0.5)] hover:text-white disabled:opacity-50"
                      >
                        {a.label}
                      </button>
                    ))}
                  </div>
                </div>

                <label className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-white/[0.18] bg-white/[0.02] px-4 py-5 text-center cursor-pointer hover:border-[hsl(24_95%_55%/0.55)] hover:bg-white/[0.04] transition-colors">
                  <Upload className="h-5 w-5 text-[hsl(24_95%_66%)]" aria-hidden="true" />
                  <span className="text-xs font-medium text-white">Tap to Import .GLB 3D Mesh</span>
                  <span className="text-[10px] text-[hsl(30_12%_58%)]">
                    glTF 2.0 Binary · Max 10 MB (Mobile 60fps target &le; 2 MB)
                  </span>
                  <input
                    type="file"
                    accept=".glb,model/gltf-binary"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      void handleUploadGlb(f);
                      e.target.value = "";
                    }}
                  />
                </label>

                {forgeStatus && (
                  <div
                    className={`rounded-xl border px-3 py-2 text-[11px] flex items-start gap-2 ${
                      forgeStatus.kind === "err"
                        ? "border-rose-500/40 bg-rose-500/10 text-rose-200"
                        : forgeStatus.kind === "warn"
                          ? "border-amber-500/40 bg-amber-500/10 text-amber-200"
                          : "border-emerald-500/40 bg-emerald-500/10 text-emerald-200"
                    }`}
                  >
                    <ShieldCheck className="h-3.5 w-3.5 mt-0.5 shrink-0" aria-hidden="true" />
                    <span>{forgeStatus.text}</span>
                  </div>
                )}

                <div className="space-y-1.5">
                  <div className="text-[11px] font-medium text-[hsl(30_14%_74%)]">Material Mode</div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: "pbr", label: "Original PBR" },
                        { id: "holo-rim", label: "Holo Rim" },
                        { id: "crystal", label: "Crystal" },
                      ] as { id: KeyForgeMaterialMode; label: string }[]
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          fireSensory("detent");
                          patch((c) => ({
                            ...c,
                            presetId: "custom-glb-hybrid",
                            renderStyle: "custom-glb-hybrid",
                            forge: { ...c.forge, materialMode: m.id },
                          }));
                        }}
                        className={`rounded-xl border px-2 py-1.5 text-[11px] font-medium transition-colors ${
                          config.forge.materialMode === m.id
                            ? "border-[hsl(24_95%_55%/0.6)] bg-[hsl(24_95%_55%/0.16)] text-white"
                            : "border-white/[0.08] bg-white/[0.02] text-[hsl(30_12%_65%)] hover:text-white"
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="text-[11px] font-medium text-[hsl(30_14%_74%)]">Live Sacred Aura Wrapper</div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(
                      [
                        { id: "lotus", label: "Lotus of Life" },
                        { id: "tesseract-dome", label: "Geodesic Dome" },
                        { id: "celestial-stars", label: "Celestial Stars" },
                        { id: "none", label: "Pure Mesh Only" },
                      ] as { id: KeyForgeAuraWrapper; label: string }[]
                    ).map((a) => (
                      <button
                        key={a.id}
                        type="button"
                        onClick={() => {
                          fireSensory("detent");
                          patch((c) => ({
                            ...c,
                            presetId: "custom-glb-hybrid",
                            renderStyle: "custom-glb-hybrid",
                            forge: { ...c.forge, auraWrapper: a.id },
                          }));
                        }}
                        className={`rounded-xl border px-2 py-1.5 text-[11px] font-medium transition-colors ${
                          config.forge.auraWrapper === a.id
                            ? "border-[hsl(174_78%_52%/0.6)] bg-[hsl(174_78%_52%/0.15)] text-white"
                            : "border-white/[0.08] bg-white/[0.02] text-[hsl(30_12%_65%)] hover:text-white"
                        }`}
                      >
                        {a.label}
                      </button>
                    ))}
                  </div>
                </div>

                <SliderRow
                  label="Model Scale"
                  value={config.forge.modelScale}
                  min={0.4}
                  max={2.0}
                  step={0.05}
                  suffix="×"
                  onChange={(v) => patch((c) => ({ ...c, forge: { ...c.forge, modelScale: v } }))}
                />
                <SliderRow
                  label="Auto-Spin Velocity"
                  value={config.forge.autoSpinSpeed}
                  min={-1.2}
                  max={1.2}
                  step={0.04}
                  onChange={(v) => patch((c) => ({ ...c, forge: { ...c.forge, autoSpinSpeed: v } }))}
                />

                {forgeAssets.length > 0 && (
                  <div className="pt-2 border-t border-white/[0.08] space-y-2">
                    <div className="text-[11px] font-medium text-[hsl(30_14%_74%)]">Stored .GLB Library</div>
                    {forgeAssets.map((asset) => {
                      const active =
                        config.renderStyle === "custom-glb-hybrid" && config.forge.assetId === asset.id;
                      return (
                        <div
                          key={asset.id}
                          className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 ${
                            active
                              ? "border-[hsl(24_95%_55%/0.55)] bg-[hsl(24_95%_55%/0.1)]"
                              : "border-white/[0.08] bg-white/[0.02]"
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              fireSensory("confirm");
                              patch((c) => ({
                                ...c,
                                presetId: "custom-glb-hybrid",
                                renderStyle: "custom-glb-hybrid",
                                forge: { ...c.forge, assetId: asset.id },
                              }));
                            }}
                            className="flex-1 text-left min-w-0"
                          >
                            <div className="text-xs font-medium text-white truncate">{asset.name}</div>
                            <div className="text-[10px] text-[hsl(30_12%_58%)]">
                              {(asset.byteLength / 1024).toFixed(0)} KB · {asset.meshCount} meshes ·{" "}
                              {asset.mobileOptimal ? "Mobile 60fps" : "Heavy"}
                            </div>
                          </button>
                          <button
                            type="button"
                            aria-label={`Delete ${asset.name}`}
                            onClick={() => {
                              void deleteSpatialMesh(asset.id);
                              if (config.forge.assetId === asset.id) {
                                patch((c) => ({ ...c, forge: { ...c.forge, assetId: null } }));
                              }
                            }}
                            className="rounded-lg p-1.5 text-white/40 hover:text-rose-400 hover:bg-rose-500/10"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {tab === "iterations" && (
              <div className="space-y-3">
                <p className="text-[11px] text-[hsl(30_12%_62%)] leading-relaxed">
                  Save unlimited named snapshots of KEY &amp; the 360° Constellation. Switch between versions in 1 tap with zero redeploys.
                </p>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={iterName}
                    onChange={(e) => setIterName(e.target.value)}
                    placeholder={`Iteration v${iterations.length + 1}`}
                    className="flex-1 rounded-xl border border-white/[0.1] bg-black/40 px-3 py-2 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-[hsl(24_95%_55%/0.5)]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const res = saveSpatialIteration(iterName, config);
                      if (res.ok) {
                        fireSensory("confirm");
                        setIterName("");
                        setIterStatus(`Saved "${res.slot.name}"`);
                      } else {
                        setIterStatus(`Error: ${res.error}`);
                      }
                      window.setTimeout(() => setIterStatus(null), 2200);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[hsl(24_95%_53%)] px-3 py-2 text-xs font-semibold text-white hover:brightness-110"
                  >
                    <BookmarkPlus className="h-3.5 w-3.5" />
                    <span>Save</span>
                  </button>
                </div>
                {iterStatus && (
                  <p className="font-mono text-[11px] text-emerald-400">{iterStatus}</p>
                )}
                <div className="space-y-2">
                  {iterations.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-white/[0.1] p-4 text-center text-xs text-[hsl(30_12%_54%)]">
                      No saved iterations yet. Tune any tab and tap Save to snapshot your first version.
                    </div>
                  ) : (
                    iterations.map((slot) => (
                      <div
                        key={slot.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 py-2.5"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            const res = applySpatialIteration(slot.id);
                            if (res.ok) {
                              fireSensory("rune");
                              setIterStatus(`Loaded "${slot.name}" live`);
                              window.setTimeout(() => setIterStatus(null), 2000);
                            }
                          }}
                          className="flex-1 text-left min-w-0"
                        >
                          <div className="truncate text-xs font-semibold text-white">
                            {slot.name}
                          </div>
                          <div className="font-mono text-[10px] text-[hsl(30_12%_56%)]">
                            {new Date(slot.createdAt).toLocaleTimeString()} · Tap to apply live
                          </div>
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete ${slot.name}`}
                          onClick={() => {
                            fireSensory("detent");
                            deleteSpatialIteration(slot.id);
                          }}
                          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-white/[0.08] text-white/50 hover:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {tab === "constellation" && (
              <div className="space-y-3">
                <p className="text-[11px] text-[hsl(30_12%_62%)] leading-relaxed">
                  Tunes the live 360° Multidirectional Star-Sphere (/key-constellation &amp; in-app 360° Sphere) in real time.
                </p>
                <SliderRow
                  label="Domain Sphere Radius"
                  value={config.constellation.domainRadius}
                  min={2.8}
                  max={6.5}
                  step={0.1}
                  onChange={(v) => patch((c) => ({ ...c, constellation: { ...c.constellation, domainRadius: v } }))}
                />
                <SliderRow
                  label="Sub-Capacity Bloom Radius"
                  value={config.constellation.subBloomRadius}
                  min={0.9}
                  max={2.6}
                  step={0.05}
                  onChange={(v) => patch((c) => ({ ...c, constellation: { ...c.constellation, subBloomRadius: v } }))}
                />
                <SliderRow
                  label="Cross-Domain Arc Curvature"
                  value={config.constellation.arcBowOut}
                  min={0.1}
                  max={1.8}
                  step={0.05}
                  onChange={(v) => patch((c) => ({ ...c, constellation: { ...c.constellation, arcBowOut: v } }))}
                />
                <SliderRow
                  label="Bidirectional Pulse Speed"
                  value={config.constellation.arcPulseSpeed}
                  min={0.05}
                  max={1.5}
                  step={0.05}
                  onChange={(v) => patch((c) => ({ ...c, constellation: { ...c.constellation, arcPulseSpeed: v } }))}
                />
                <SliderRow
                  label="Geodesic Shell Wireframe"
                  value={config.constellation.wireframeOpacity}
                  min={0}
                  max={0.25}
                  step={0.005}
                  onChange={(v) => patch((c) => ({ ...c, constellation: { ...c.constellation, wireframeOpacity: v } }))}
                />
              </div>
            )}

            {tab === "dome" && (
              <div className="space-y-3">
                <ToggleRow
                  label="Volumetric Seed of Life Outer Dome"
                  checked={config.dome.enabled}
                  onChange={(v) => patch((c) => ({ ...c, dome: { ...c.dome, enabled: v } }))}
                />
                <SliderRow
                  label="Dome Radius"
                  value={config.dome.radius}
                  min={1.4}
                  max={2.6}
                  step={0.04}
                  onChange={(v) => patch((c) => ({ ...c, dome: { ...c.dome, radius: v } }))}
                />
                <SliderRow
                  label="Seed Petal Count"
                  value={config.dome.petalCount}
                  min={0}
                  max={12}
                  step={1}
                  onChange={(v) => patch((c) => ({ ...c, dome: { ...c.dome, petalCount: v } }))}
                />
                <SliderRow
                  label="Petal Sphere Radius"
                  value={config.dome.petalRadius}
                  min={0.5}
                  max={1.4}
                  step={0.04}
                  onChange={(v) => patch((c) => ({ ...c, dome: { ...c.dome, petalRadius: v } }))}
                />
                <SliderRow
                  label="Petal Radial Offset"
                  value={config.dome.petalOffset}
                  min={0.4}
                  max={1.5}
                  step={0.04}
                  onChange={(v) => patch((c) => ({ ...c, dome: { ...c.dome, petalOffset: v } }))}
                />
                <SliderRow
                  label="Outer Dome Fresnel Opacity"
                  value={config.dome.domeOpacity}
                  min={0.05}
                  max={0.95}
                  step={0.02}
                  onChange={(v) => patch((c) => ({ ...c, dome: { ...c.dome, domeOpacity: v } }))}
                />
                <SliderRow
                  label="Petal Glass Opacity"
                  value={config.dome.petalOpacity}
                  min={0.05}
                  max={0.85}
                  step={0.02}
                  onChange={(v) => patch((c) => ({ ...c, dome: { ...c.dome, petalOpacity: v } }))}
                />
                <SliderRow
                  label="Meridian Ring Opacity"
                  value={config.dome.meridianOpacity}
                  min={0}
                  max={0.85}
                  step={0.02}
                  onChange={(v) => patch((c) => ({ ...c, dome: { ...c.dome, meridianOpacity: v } }))}
                />
                <SliderRow
                  label="Dome Rotation Speed"
                  value={config.dome.rotationSpeed}
                  min={-0.5}
                  max={0.5}
                  step={0.02}
                  onChange={(v) => patch((c) => ({ ...c, dome: { ...c.dome, rotationSpeed: v } }))}
                />
              </div>
            )}

            {tab === "penteract" && (
              <div className="space-y-3">
                <ToggleRow
                  label="5D Tesseract (Penteract) Nucleus"
                  checked={config.penteract.enabled}
                  onChange={(v) => patch((c) => ({ ...c, penteract: { ...c.penteract, enabled: v } }))}
                />
                <ToggleRow
                  label="Show 5th-Dimension Bridges"
                  checked={config.penteract.show5thDimBridges}
                  onChange={(v) => patch((c) => ({ ...c, penteract: { ...c.penteract, show5thDimBridges: v } }))}
                />
                <SliderRow
                  label="Penteract Scale"
                  value={config.penteract.scale}
                  min={0.35}
                  max={1.25}
                  step={0.02}
                  onChange={(v) => patch((c) => ({ ...c, penteract: { ...c.penteract, scale: v } }))}
                />
                <SliderRow
                  label="4D Strut Thickness"
                  value={config.penteract.strutRadius}
                  min={0.004}
                  max={0.028}
                  step={0.001}
                  onChange={(v) => patch((c) => ({ ...c, penteract: { ...c.penteract, strutRadius: v } }))}
                />
                <SliderRow
                  label="5D Bridge Thickness"
                  value={config.penteract.bridgeStrutRadius}
                  min={0.003}
                  max={0.022}
                  step={0.001}
                  onChange={(v) => patch((c) => ({ ...c, penteract: { ...c.penteract, bridgeStrutRadius: v } }))}
                />
                <SliderRow
                  label="Vertex Star Radius"
                  value={config.penteract.nodeRadius}
                  min={0.008}
                  max={0.05}
                  step={0.002}
                  onChange={(v) => patch((c) => ({ ...c, penteract: { ...c.penteract, nodeRadius: v } }))}
                />
                <SliderRow
                  label="5D Hyper-Fold Speed"
                  value={config.penteract.foldSpeed}
                  min={0}
                  max={1.2}
                  step={0.02}
                  onChange={(v) => patch((c) => ({ ...c, penteract: { ...c.penteract, foldSpeed: v } }))}
                />
                <SliderRow
                  label="Gold Strut Emissive"
                  value={config.penteract.innerEmissive}
                  min={0.4}
                  max={3.0}
                  step={0.05}
                  onChange={(v) => patch((c) => ({ ...c, penteract: { ...c.penteract, innerEmissive: v } }))}
                />
              </div>
            )}

            {tab === "portal" && (
              <div className="space-y-3">
                <div className="grid grid-cols-3 gap-1.5 pb-1">
                  <button
                    type="button"
                    onClick={() => {
                      fireSensory("rune");
                      patch((c) => ({ ...c, renderStyle: "geodesic-rift" }));
                    }}
                    className={`rounded-xl px-2 py-2 text-[10px] font-semibold transition-all ${
                      config.renderStyle === "geodesic-rift"
                        ? "bg-violet-500 text-white shadow-sm"
                        : "border border-white/[0.08] bg-white/[0.03] text-white/70 hover:text-white"
                    }`}
                  >
                    5D Rift Dome
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      fireSensory("rune");
                      patch((c) => ({ ...c, renderStyle: "singularity-door" }));
                    }}
                    className={`rounded-xl px-2 py-2 text-[10px] font-semibold transition-all ${
                      config.renderStyle === "singularity-door"
                        ? "bg-[hsl(24_95%_53%)] text-white shadow-sm"
                        : "border border-white/[0.08] bg-white/[0.03] text-white/70 hover:text-white"
                    }`}
                  >
                    13-Sphere
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      fireSensory("rune");
                      patch((c) => ({ ...c, renderStyle: "electric-lotus" }));
                    }}
                    className={`rounded-xl px-2 py-2 text-[10px] font-semibold transition-all ${
                      config.renderStyle === "electric-lotus"
                        ? "bg-[hsl(173_60%_42%)] text-white shadow-sm"
                        : "border border-white/[0.08] bg-white/[0.03] text-white/70 hover:text-white"
                    }`}
                  >
                    Lotus 5D
                  </button>
                </div>

                {config.renderStyle === "geodesic-rift" || config.renderStyle === "singularity-door" ? (
                  <>
                    <SliderRow
                      label="Keyhole Molten Warp"
                      value={config.singularity.meltAmount}
                      min={0}
                      max={1.4}
                      step={0.04}
                      onChange={(v) => patch((c) => ({ ...c, singularity: { ...c.singularity, meltAmount: v } }))}
                    />
                    <SliderRow
                      label="Supernova Corona Rim"
                      value={config.singularity.coronaIntensity}
                      min={0.5}
                      max={3.0}
                      step={0.05}
                      onChange={(v) => patch((c) => ({ ...c, singularity: { ...c.singularity, coronaIntensity: v } }))}
                    />
                    <SliderRow
                      label="Event Horizon Scale"
                      value={config.singularity.lensingRadius}
                      min={0.75}
                      max={1.85}
                      step={0.04}
                      onChange={(v) => patch((c) => ({ ...c, singularity: { ...c.singularity, lensingRadius: v } }))}
                    />
                    <SliderRow
                      label="Smoked Obsidian Spheres"
                      value={config.singularity.glassTintOpacity}
                      min={0.1}
                      max={0.85}
                      step={0.03}
                      onChange={(v) => patch((c) => ({ ...c, singularity: { ...c.singularity, glassTintOpacity: v } }))}
                    />
                  </>
                ) : (
                  <>
                    <ToggleRow
                      label="Keyhole Portal Epicenter"
                      checked={config.portal.enabled}
                      onChange={(v) => patch((c) => ({ ...c, portal: { ...c.portal, enabled: v } }))}
                    />
                    <SliderRow
                      label="Portal Scale"
                      value={config.portal.scale}
                      min={0.5}
                      max={1.8}
                      step={0.05}
                      onChange={(v) => patch((c) => ({ ...c, portal: { ...c.portal, scale: v } }))}
                    />
                    <SliderRow
                      label="Portal Halo Radius"
                      value={config.portal.haloRadius}
                      min={0.2}
                      max={0.65}
                      step={0.02}
                      onChange={(v) => patch((c) => ({ ...c, portal: { ...c.portal, haloRadius: v } }))}
                    />
                    <SliderRow
                      label="Halo Glow Intensity"
                      value={config.portal.haloIntensity}
                      min={0.4}
                      max={3.2}
                      step={0.05}
                      onChange={(v) => patch((c) => ({ ...c, portal: { ...c.portal, haloIntensity: v } }))}
                    />
                    <SliderRow
                      label="Keyhole Rim Intensity"
                      value={config.portal.rimIntensity}
                      min={0.4}
                      max={3.2}
                      step={0.05}
                      onChange={(v) => patch((c) => ({ ...c, portal: { ...c.portal, rimIntensity: v } }))}
                    />
                    <ColorRow
                      label="Portal Void Color"
                      value={config.portal.voidColor}
                      onChange={(hex) => patch((c) => ({ ...c, portal: { ...c.portal, voidColor: hex } }))}
                    />
                  </>
                )}
              </div>
            )}

            {tab === "orbitals" && (
              <div className="space-y-3">
                <ToggleRow
                  label="Orbitals & Sentinel Nodes"
                  checked={config.orbitals.enabled}
                  onChange={(v) => patch((c) => ({ ...c, orbitals: { ...c.orbitals, enabled: v } }))}
                />
                <ToggleRow
                  label="Sentinel Gyroscopic Halos"
                  checked={config.orbitals.showHalos}
                  onChange={(v) => patch((c) => ({ ...c, orbitals: { ...c.orbitals, showHalos: v } }))}
                />
                <SliderRow
                  label="Orbital Count"
                  value={config.orbitals.count}
                  min={1}
                  max={6}
                  step={1}
                  onChange={(v) => patch((c) => ({ ...c, orbitals: { ...c.orbitals, count: v } }))}
                />
                <SliderRow
                  label="Orbital Radius"
                  value={config.orbitals.radius}
                  min={0.95}
                  max={2.1}
                  step={0.04}
                  onChange={(v) => patch((c) => ({ ...c, orbitals: { ...c.orbitals, radius: v } }))}
                />
                <SliderRow
                  label="Ring Tube Thickness"
                  value={config.orbitals.tubeRadius}
                  min={0.006}
                  max={0.036}
                  step={0.002}
                  onChange={(v) => patch((c) => ({ ...c, orbitals: { ...c.orbitals, tubeRadius: v } }))}
                />
                <SliderRow
                  label="Orbital Speed"
                  value={config.orbitals.orbitSpeed}
                  min={0}
                  max={3.0}
                  step={0.1}
                  onChange={(v) => patch((c) => ({ ...c, orbitals: { ...c.orbitals, orbitSpeed: v } }))}
                />
                <SliderRow
                  label="Sentinel Orb Size"
                  value={config.orbitals.sentinelRadius}
                  min={0.04}
                  max={0.18}
                  step={0.005}
                  onChange={(v) => patch((c) => ({ ...c, orbitals: { ...c.orbitals, sentinelRadius: v } }))}
                />
              </div>
            )}

            {tab === "stage" && (
              <div className="space-y-3">
                <ToggleRow
                  label="Sacred Projection Pedestal"
                  checked={config.stage.pedestalEnabled}
                  onChange={(v) => patch((c) => ({ ...c, stage: { ...c.stage, pedestalEnabled: v } }))}
                />
                <SliderRow
                  label="Bloom Intensity"
                  value={config.stage.bloomIntensity}
                  min={0}
                  max={1.4}
                  step={0.04}
                  onChange={(v) => patch((c) => ({ ...c, stage: { ...c.stage, bloomIntensity: v } }))}
                />
                <SliderRow
                  label="Bloom Threshold"
                  value={config.stage.bloomThreshold}
                  min={0.4}
                  max={1.8}
                  step={0.04}
                  onChange={(v) => patch((c) => ({ ...c, stage: { ...c.stage, bloomThreshold: v } }))}
                />
                <SliderRow
                  label="Camera Distance"
                  value={config.stage.cameraDistance}
                  min={3.8}
                  max={8.5}
                  step={0.1}
                  onChange={(v) => patch((c) => ({ ...c, stage: { ...c.stage, cameraDistance: v } }))}
                />
                <SliderRow
                  label="Hover Amplitude"
                  value={config.stage.hoverAmplitude}
                  min={0}
                  max={0.25}
                  step={0.01}
                  onChange={(v) => patch((c) => ({ ...c, stage: { ...c.stage, hoverAmplitude: v } }))}
                />
                <SliderRow
                  label="Exploded View Spread"
                  value={config.stage.explodeSpread}
                  min={0.4}
                  max={2.0}
                  step={0.1}
                  onChange={(v) => patch((c) => ({ ...c, stage: { ...c.stage, explodeSpread: v } }))}
                />
              </div>
            )}

            {tab === "json" && (
              <div className="space-y-2.5">
                <p className="text-[11px] text-[hsl(30_12%_62%)] leading-relaxed">
                  Every change is already synced live to your browser across KEYFLOWOS. Export this JSON to save a versioned preset or share it back so it becomes the permanent OS default.
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={handleCopyJson}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[hsl(24_95%_53%)] px-3 py-2 text-xs font-semibold text-white hover:brightness-110 transition-all"
                  >
                    {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    <span>{copied ? "Copied!" : "Copy JSON"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadJson}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/[0.12] bg-white/[0.04] px-3 py-2 text-xs font-medium text-white hover:bg-white/[0.08]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Save</span>
                  </button>
                </div>

                <textarea
                  value={importText}
                  onChange={(e) => setImportText(e.target.value)}
                  placeholder="Paste a KeyAvatarConfig JSON here to load it..."
                  rows={5}
                  className="w-full rounded-xl border border-white/[0.1] bg-black/40 p-2.5 font-mono text-[11px] text-[hsl(30_20%_92%)] placeholder:text-white/30 focus:outline-none focus:border-[hsl(24_95%_55%/0.5)]"
                />
                <button
                  type="button"
                  onClick={handleImportJson}
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/[0.12] bg-white/[0.05] px-3 py-2 text-xs font-medium text-white hover:bg-white/[0.1]"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>Import & Apply Live</span>
                </button>
                {importMsg && (
                  <p className="text-[11px] font-mono text-emerald-400">{importMsg}</p>
                )}
              </div>
            )}
          </div>

          {/* Footer Reset */}
          <div className="pt-3 border-t border-white/[0.08] flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                fireSensory("detent");
                resetKeyAvatarConfig();
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.1] bg-white/[0.03] px-3 py-1.5 text-[11px] text-[hsl(30_14%_72%)] hover:text-white"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset Default</span>
            </button>
            <Link
              href="/key-constellation"
              className="text-[11px] font-mono text-[hsl(24_95%_66%)] hover:underline"
            >
              Open 360° Star-Sphere →
            </Link>
          </div>
        </aside>
      )}
    </div>
  );
}
