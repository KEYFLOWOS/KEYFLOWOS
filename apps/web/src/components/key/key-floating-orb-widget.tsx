"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { usePathname, useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import {
  Maximize2,
  MessageSquare,
  Minimize2,
  Orbit,
  Pin,
  PinOff,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { KeyHologramEntity, type KeyNpcState } from "@/components/ui/key-hologram-entity";
import { KeyHologram3DLazy } from "@/components/ui/key-hologram-3d-lazy";
import { KeyCapacityConstellationLazy } from "@/components/key/key-capacity-constellation-lazy";
import { useOverlayLayer } from "@/components/ui/overlay-stack";
import { canOpenOwnerConsole } from "@/lib/workspace";
import type { KeyOrganId } from "@/components/ui/key-hologram-3d";
import {
  SPRING_PRESETS,
  normalizedPanFromClientX,
  projectVelocity,
} from "@/lib/motion/fluid-physics";
import {
  armSensoryOnFirstGesture,
  fireSensory,
  playSensoryTone,
  setSensorySoundEnabled,
  triggerSensoryHaptic,
  useSensorySoundEnabled,
} from "@/lib/sensory/sensory-engine";
import {
  saveUiPreferences,
  useUiPreferences,
  type UiNavigationMode,
} from "@/lib/ui-preferences/ui-presentation-store";

interface SavedOrbPos {
  x: number;
  y: number;
  pinned: boolean;
}

const POS_STORAGE_KEY = "kf_key_orb_pos_v1";
const ORB_SIZE = 56;
const MARGIN = 14;

const ORGAN_ROUTES: Record<Exclude<KeyOrganId, "nucleus">, { label: string; href: string }> = {
  finance: { label: "Money", href: "/app/money" },
  people: { label: "Customers", href: "/app/crm/contacts" },
  temporal: { label: "Bookings", href: "/app/bookings" },
  marketing: { label: "Marketing", href: "/app/communicate/campaigns" },
  operations: { label: "Store & Site", href: "/app/store" },
  governance: { label: "Genome", href: "/app/genome" },
};

function clampToViewport(x: number, y: number): { x: number; y: number } {
  if (typeof window === "undefined") return { x: 24, y: 120 };
  const maxX = Math.max(MARGIN, window.innerWidth - ORB_SIZE - MARGIN);
  // Keep clear of mobile bottom nav (~96px on narrow screens)
  const bottomSafe = window.innerWidth < 768 ? 104 : 20;
  const maxY = Math.max(MARGIN + 56, window.innerHeight - ORB_SIZE - bottomSafe);
  return {
    x: Math.max(MARGIN, Math.min(maxX, x)),
    y: Math.max(MARGIN + 56, Math.min(maxY, y)),
  };
}

function loadSavedPos(): SavedOrbPos | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(POS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedOrbPos>;
    if (typeof parsed.x === "number" && typeof parsed.y === "number") {
      const clamped = clampToViewport(parsed.x, parsed.y);
      return { x: clamped.x, y: clamped.y, pinned: Boolean(parsed.pinned) };
    }
  } catch {
    // Ignore malformed storage.
  }
  return null;
}

function savePos(pos: SavedOrbPos): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(POS_STORAGE_KEY, JSON.stringify(pos));
  } catch {
    // Ignore storage quota errors.
  }
}

/**
 * Free-floating, draggable, edge-pinnable in-app KEY Spirit Widget (`/app/*`).
 *
 * - Moves freely anywhere on screen with 1:1 pointer/touch tracking & velocity projection.
 * - Pin/unpin locks KEY at any user-chosen location (persisted in localStorage).
 * - 1-tap expands the live 3D/4D Concept 1 Meru Tesseract Spirit Orb with Exploded View,
 *   LiveKit voice/output reactivity (`kf:key-voice-state`), and functional sentinel navigation.
 */
export function KeyFloatingOrbWidget() {
  const router = useRouter();
  const pathname = usePathname();
  const soundEnabled = useSensorySoundEnabled();
  const uiPrefs = useUiPreferences();

  const [pos, setPos] = useState<SavedOrbPos>(() => {
    const saved = loadSavedPos();
    if (saved) return saved;
    if (typeof window !== "undefined") {
      // Dock bottom-right by default so it NEVER covers top-right primary page CTAs (Refresh, + New Invoice, + New Booking, Share)
      const defaultY = Math.max(92, window.innerHeight - ORB_SIZE - 24);
      const init = clampToViewport(window.innerWidth - ORB_SIZE - 18, defaultY);
      return { x: init.x, y: init.y, pinned: false };
    }
    return { x: 24, y: 640, pinned: false };
  });

  const [open, setOpen] = useState(false);
  const [constellationOpen, setConstellationOpen] = useState(false);
  const [exploded, setExploded] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [npcState, setNpcState] = useState<KeyNpcState>("idle");
  const [voiceLevel, setVoiceLevel] = useState(0);
  const [outputLevel, setOutputLevel] = useState(0);
  const panelRef = useRef<HTMLDivElement | null>(null);
  useOverlayLayer(open, panelRef, () => setOpen(false));

  // Global OS launcher & Shift+K shortcut conform to user's preferred UI navigationMode
  useEffect(() => {
    const launchPreferred = () => {
      if (uiPrefs.navigationMode === "voice-first") {
        router.push("/app/key/void");
      } else {
        setOpen(false);
        setConstellationOpen(true);
      }
    };
    const onLauncherEvent = () => launchPreferred();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.shiftKey && (e.key === "K" || e.key === "k")) {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
        e.preventDefault();
        fireSensory("rune");
        launchPreferred();
      }
    };
    window.addEventListener("kf:open-module-launcher", onLauncherEvent);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("kf:open-module-launcher", onLauncherEvent);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [router, uiPrefs.navigationMode]);

  const dragRef = useRef<{
    active: boolean;
    pointerId: number;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    lastX: number;
    lastY: number;
    lastTime: number;
    vx: number;
    vy: number;
    moved: number;
  } | null>(null);

  // Keep orb within bounds on viewport resize
  useEffect(() => {
    const onResize = () => {
      setPos((prev) => {
        const clamped = clampToViewport(prev.x, prev.y);
        return { ...prev, x: clamped.x, y: clamped.y };
      });
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // Listen to live KEY voice / output telemetry dispatched by KeyLiveVoice
  useEffect(() => {
    const onVoice = (e: Event) => {
      const detail = (e as CustomEvent<{ state?: KeyNpcState; voiceLevel?: number; outputLevel?: number }>).detail;
      if (!detail) return;
      if (detail.state) setNpcState(detail.state);
      if (typeof detail.voiceLevel === "number") setVoiceLevel(detail.voiceLevel);
      if (typeof detail.outputLevel === "number") setOutputLevel(detail.outputLevel);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && (e.key === "k" || e.key === "K")) {
        e.preventDefault();
        armSensoryOnFirstGesture();
        setOpen((prev) => {
          fireSensory(prev ? "detent" : "rune");
          return !prev;
        });
      }
    };
    window.addEventListener("kf:key-voice-state", onVoice);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("kf:key-voice-state", onVoice);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  const handlePointerDown = (e: PointerEvent<HTMLButtonElement>) => {
    armSensoryOnFirstGesture();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events.
    }
    dragRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      origX: pos.x,
      origY: pos.y,
      lastX: e.clientX,
      lastY: e.clientY,
      lastTime: performance.now(),
      vx: 0,
      vy: 0,
      moved: 0,
    };
  };

  const handlePointerMove = (e: PointerEvent<HTMLButtonElement>) => {
    const st = dragRef.current;
    if (!st || !st.active || st.pointerId !== e.pointerId) return;
    const now = performance.now();
    const dt = Math.max(1, now - st.lastTime);
    st.vx = ((e.clientX - st.lastX) / dt) * 1000;
    st.vy = ((e.clientY - st.lastY) / dt) * 1000;
    st.lastX = e.clientX;
    st.lastY = e.clientY;
    st.lastTime = now;

    const dx = e.clientX - st.startX;
    const dy = e.clientY - st.startY;
    st.moved = Math.hypot(dx, dy);

    if (pos.pinned && st.moved > 6) return; // Pinned stays anchored until unpinned
    if (st.moved > 4) {
      if (!dragging) setDragging(true);
      const next = clampToViewport(st.origX + dx, st.origY + dy);
      setPos((prev) => ({ ...prev, x: next.x, y: next.y }));
    }
  };

  const handlePointerEnd = (e: PointerEvent<HTMLButtonElement>) => {
    const st = dragRef.current;
    if (!st || !st.active || st.pointerId !== e.pointerId) return;
    dragRef.current = null;
    setDragging(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore release errors.
    }

    const pan = normalizedPanFromClientX(e.clientX, window.innerWidth || 1000);

    if (st.moved < 8) {
      setOpen((prev) => {
        const next = !prev;
        fireSensory(next ? "rune" : "detent", { pan });
        return next;
      });
      return;
    }

    if (pos.pinned) return;

    // Project momentum smoothly and clamp inside safe viewport
    const projectedX = st.origX + (e.clientX - st.startX) + projectVelocity(st.vx, 0.985) * 0.4;
    const projectedY = st.origY + (e.clientY - st.startY) + projectVelocity(st.vy, 0.985) * 0.4;
    const finalClamped = clampToViewport(projectedX, projectedY);
    const updated: SavedOrbPos = { x: finalClamped.x, y: finalClamped.y, pinned: pos.pinned };
    setPos(updated);
    savePos(updated);
    fireSensory("detent", { pan });
  };

  const handleTogglePin = () => {
    setPos((prev) => {
      const next = { ...prev, pinned: !prev.pinned };
      savePos(next);
      fireSensory(next.pinned ? "confirm" : "detent");
      return next;
    });
  };

  const handleToggleSound = () => {
    const next = !soundEnabled;
    setSensorySoundEnabled(next);
    triggerSensoryHaptic("detent");
    if (next) playSensoryTone("confirm", { force: true });
  };

  const handleOrganSelect = (organ: KeyOrganId) => {
    if (organ === "nucleus") {
      setExploded((prev) => !prev);
      return;
    }
    const target = ORGAN_ROUTES[organ];
    if (target) {
      setOpen(false);
      router.push(target.href);
    }
  };

  if (pathname?.startsWith("/app/key/void")) {
    return null;
  }

  return (
    <>
      {/* Free-Floating, Draggable, Pinnable KEY Spirit Orb Trigger */}
      <motion.button
        type="button"
        aria-label="KEY Spirit Orb"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        animate={{ x: pos.x, y: pos.y }}
        transition={dragging ? { duration: 0 } : SPRING_PRESETS.tactile}
        style={{
          position: "fixed",
          top: 0,
          left: 0,
          width: `${ORB_SIZE}px`,
          height: `${ORB_SIZE}px`,
          touchAction: "none",
        }}
        className={`hidden md:flex z-[var(--kf-z-fab)] items-center justify-center rounded-full border bg-black/90 shadow-[0_14px_40px_-8px_rgba(249,115,22,0.45)] backdrop-blur-xl transition-colors ${
          pos.pinned
            ? "border-teal-400/55 cursor-pointer"
            : "border-orange-500/40 cursor-grab active:cursor-grabbing"
        }`}
      >
        <KeyHologramEntity
          size={48}
          state={open ? "thinking" : npcState}
          mood={npcState === "speaking" ? "teal" : "amber"}
          interactive={false}
        />
      </motion.button>

      {/* Expandable 3D/4D KEY Spirit Orb Control Panel */}
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, scale: 0.88, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.9, y: 12 }}
            transition={SPRING_PRESETS.shade}
            ref={panelRef}
            className="fixed bottom-24 right-4 sm:bottom-6 sm:right-6 z-[var(--kf-z-fab)] w-[min(92vw,340px)] overflow-hidden rounded-3xl border border-[hsl(24_95%_55%/0.3)] bg-[hsl(20_14%_5%/0.96)] p-4 text-[hsl(30_20%_96%)] shadow-[0_32px_90px_-14px_rgba(0,0,0,0.95)] backdrop-blur-2xl"
          >
            {/* Top utility bar: Explode, Pin, Sound, Close */}
            <div className="flex items-center justify-between gap-2 mb-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  aria-label={exploded ? "Compact KEY view" : "Explode KEY view"}
                  onClick={() => {
                    fireSensory("rune");
                    setExploded((prev) => !prev);
                  }}
                  className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/[0.09] bg-white/[0.04] text-[hsl(24_95%_62%)] hover:text-white active:scale-95 transition-all"
                >
                  {exploded
                    ? <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
                    : <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />}
                </button>
                <button
                  type="button"
                  aria-label={pos.pinned ? "Unpin KEY orb" : "Pin KEY orb"}
                  onClick={handleTogglePin}
                  className={`flex h-8 w-8 items-center justify-center rounded-xl border active:scale-95 transition-all ${
                    pos.pinned
                      ? "border-[hsl(173_60%_52%/0.45)] bg-[hsl(173_60%_52%/0.16)] text-[hsl(173_60%_58%)]"
                      : "border-white/[0.09] bg-white/[0.04] text-[hsl(30_12%_66%)] hover:text-white"
                  }`}
                >
                  {pos.pinned
                    ? <Pin className="h-3.5 w-3.5" aria-hidden="true" />
                    : <PinOff className="h-3.5 w-3.5" aria-hidden="true" />}
                </button>
                <button
                  type="button"
                  aria-label={soundEnabled ? "Mute KEY sound" : "Enable KEY sound"}
                  onClick={handleToggleSound}
                  className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/[0.09] bg-white/[0.04] text-[hsl(30_12%_66%)] hover:text-white active:scale-95 transition-all"
                >
                  {soundEnabled
                    ? <Volume2 className="h-3.5 w-3.5 text-[hsl(24_95%_58%)]" aria-hidden="true" />
                    : <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />}
                </button>
              </div>

              <span className="font-mono text-[11px] uppercase tracking-[0.2em] text-[hsl(24_95%_62%)]">
                KEY · {exploded ? "Exploded" : pos.pinned ? "Pinned" : "Free"}
              </span>

              <button
                type="button"
                aria-label="Close KEY panel"
                onClick={() => {
                  fireSensory("detent");
                  setOpen(false);
                }}
                className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/[0.09] bg-white/[0.04] text-[hsl(30_12%_66%)] hover:text-white active:scale-95 transition-all"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {/* Live 3D/4D Concept 1 Meru Tesseract Spirit Orb */}
            <div className="flex flex-col items-center my-2">
              <div className="flex h-52 w-52 items-center justify-center rounded-full border border-[hsl(24_95%_55%/0.22)] bg-[radial-gradient(circle,hsl(20_14%_6%/0.96),hsl(20_14%_3%/0.99))] shadow-[0_0_48px_-8px_rgba(249,115,22,0.45)]">
                <KeyHologram3DLazy
                  size={200}
                  state={exploded ? "thinking" : npcState}
                  mood={npcState === "speaking" ? "teal" : "amber"}
                  preset="obsidian-void-keyhole"
                  enableZoom
                  voiceLevel={voiceLevel}
                  outputLevel={outputLevel}
                  exploded={exploded}
                  onSelectOrgan={handleOrganSelect}
                />
              </div>
              <p className="mt-2 font-mono text-[10px] text-[hsl(30_12%_56%)]">
                Drag to rotate · Pinch to zoom · Tap core to {exploded ? "retain" : "explode"}
              </p>
            </div>

            {/* 1-Tap Return to KEY Center */}
            <button
              type="button"
              onClick={() => {
                fireSensory("rune");
                setOpen(false);
                router.push("/app/key/void");
              }}
              className="w-full mb-2.5 flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#f97316] via-[#ea580c] to-teal-500 px-3 py-2 text-xs font-semibold text-white shadow-[0_0_24px_-6px_rgba(249,115,22,0.55)] hover:brightness-110 active:scale-[0.98] transition-all"
            >
              <span>Talk to KEY</span>
              <span className="font-mono text-[10px] opacity-80">Alt+V</span>
            </button>

            {/* Functional Organ Quick-Jump Grid (coupled to the 4 Cardinal Sentinels) */}
            <div className="grid grid-cols-2 gap-2 mt-2">
              {(Object.entries(ORGAN_ROUTES) as Array<[Exclude<KeyOrganId, "nucleus">, { label: string; href: string }]>).map(
                ([key, item]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      fireSensory("tap");
                      setOpen(false);
                      router.push(item.href);
                    }}
                    className="rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-xs font-medium text-[hsl(30_20%_94%)] hover:border-[hsl(24_95%_55%/0.35)] hover:bg-white/[0.07] active:scale-[0.97] transition-all"
                  >
                    {item.label}
                  </button>
                ),
              )}
            </div>

            {/* Instant 1-Tap UI Presentation Mode Switcher (conforms OS to user preference) */}
            <div className="mt-2.5 rounded-xl border border-white/[0.08] bg-white/[0.02] p-2">
              <div className="flex items-center justify-between mb-1.5 px-0.5">
                <span className="font-mono text-[9px] uppercase tracking-[0.18em] text-[hsl(30_12%_54%)]">
                  UI Mode Preference
                </span>
                {canOpenOwnerConsole() && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        fireSensory("tick");
                        setOpen(false);
                        router.push("/admin");
                      }}
                      className="font-mono text-[9px] text-emerald-300 hover:underline"
                    >
                      Admin Mode
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        fireSensory("tick");
                        setOpen(false);
                        router.push("/key-studio");
                      }}
                      className="font-mono text-[9px] text-[hsl(24_95%_66%)] hover:underline"
                    >
                      3D Studio →
                    </button>
                  </div>
                )}
              </div>
              <div className="grid grid-cols-4 gap-1">
                {(
                  [
                    { id: "spatial-360", label: "360°" },
                    { id: "spatial-astrolabe", label: "Astrolabe" },
                    { id: "precision-2d", label: "2D Grid" },
                    { id: "voice-first", label: "Voice" },
                  ] as const satisfies readonly { id: UiNavigationMode; label: string }[]
                ).map((mode) => {
                  const active = uiPrefs.navigationMode === mode.id;
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => {
                        fireSensory("detent");
                        saveUiPreferences({ navigationMode: mode.id });
                      }}
                      className={`rounded-lg py-1 text-[10px] font-medium transition-all ${
                        active
                          ? "bg-[hsl(24_95%_53%)] text-white shadow-sm"
                          : "bg-white/[0.04] text-[hsl(30_12%_68%)] hover:text-white"
                      }`}
                    >
                      {mode.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mt-2.5 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  fireSensory("rune");
                  setOpen(false);
                  if (uiPrefs.navigationMode === "voice-first") {
                    router.push("/app/key/chat");
                  } else {
                    setConstellationOpen(true);
                  }
                }}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[hsl(173_60%_50%/0.4)] bg-[hsl(173_60%_50%/0.12)] px-3 py-2.5 text-xs font-semibold text-[hsl(173_60%_74%)] hover:bg-[hsl(173_60%_50%/0.2)] active:scale-[0.98] transition-all"
              >
                <Orbit className="h-3.5 w-3.5" aria-hidden="true" />
                <span>360° Sphere</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  fireSensory("confirm");
                  setOpen(false);
                  router.push("/app/key/chat");
                }}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[hsl(24_95%_53%)] to-[hsl(24_95%_45%)] px-3 py-2.5 text-xs font-semibold text-white hover:brightness-110 active:scale-[0.98] transition-all shadow-md shadow-orange-500/25"
              >
                <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Chat &amp; Voice</span>
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {constellationOpen && (
        <KeyCapacityConstellationLazy
          onClose={() => setConstellationOpen(false)}
        />
      )}
    </>
  );
}
