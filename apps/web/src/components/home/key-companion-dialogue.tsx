"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import { ArrowRight, ChevronDown, Maximize2, Minimize2, Volume2, VolumeX, X } from "lucide-react";
import { KeyHologramEntity } from "@/components/ui/key-hologram-entity";
import { KeyHologram3DLazy } from "@/components/ui/key-hologram-3d-lazy";
import type { KeyOrganId } from "@/components/ui/key-hologram-3d";
import {
  SPRING_PRESETS,
  normalizedPanFromClientX,
  projectVelocity,
  rubberBand,
  velocityGain,
} from "@/lib/motion/fluid-physics";
import {
  armSensoryOnFirstGesture,
  fireSensory,
  playSensoryTone,
  setSensorySoundEnabled,
  setSensoryVolume,
  triggerSensoryHaptic,
  useSensorySoundEnabled,
  useSensoryVolume,
} from "@/lib/sensory/sensory-engine";

interface KeyCompanionDialogueProps {
  /** Triggered after the keyhole opens so KEY smoothly approaches the user. */
  approached: boolean;
}

const SHADE_THRESHOLD = 42;

/**
 * Animated KEY Companion + Dialogue Box (replaces static top pill).
 *
 * After the keyhole opens, KEY smoothly approaches from the top-center with an
 * interactive dialogue box presenting Sound/Volume + quick workspace options
 * (Start Free, Log in, Pricing, Directory). Collapses cleanly into the floating
 * KEY Control pill and can be pulled down 1:1, tapped, or summoned with Shift+K.
 */
export function KeyCompanionDialogue({ approached }: KeyCompanionDialogueProps) {
  const [open, setOpen] = useState(false);
  const [exploded, setExploded] = useState(false);
  const [dragY, setDragY] = useState(0);
  const soundEnabled = useSensorySoundEnabled();
  const volume = useSensoryVolume();

  const autoOpenedRef = useRef(false);
  const lastVolBucketRef = useRef(Math.round(volume * 10));
  const dragRef = useRef<{
    active: boolean;
    pointerId: number;
    startY: number;
    lastY: number;
    lastTime: number;
    velocityY: number;
    crossed: boolean;
  } | null>(null);

  // When the keyhole finishes opening, KEY approaches and presents the dialogue box once.
  useEffect(() => {
    if (!approached || autoOpenedRef.current) return;
    autoOpenedRef.current = true;
    const id = window.setTimeout(() => {
      setOpen(true);
    }, 140);
    return () => window.clearTimeout(id);
  }, [approached]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.shiftKey && (e.key === "K" || e.key === "k")) {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
        e.preventDefault();
        armSensoryOnFirstGesture();
        setOpen((prev) => {
          fireSensory(prev ? "detent" : "tick");
          return !prev;
        });
      } else if (e.key === "Escape") {
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    armSensoryOnFirstGesture();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic event errors.
    }
    dragRef.current = {
      active: true,
      pointerId: e.pointerId,
      startY: e.clientY,
      lastY: e.clientY,
      lastTime: performance.now(),
      velocityY: 0,
      crossed: false,
    };
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const st = dragRef.current;
    if (!st || !st.active || st.pointerId !== e.pointerId) return;
    const now = performance.now();
    const dt = Math.max(1, now - st.lastTime);
    st.velocityY = ((e.clientY - st.lastY) / dt) * 1000;
    st.lastY = e.clientY;
    st.lastTime = now;

    const rawDelta = e.clientY - st.startY;
    const damped = rawDelta >= 0 ? rubberBand(rawDelta, 120, 0.5) : rubberBand(rawDelta, 90, 0.4);
    setDragY(damped);

    const crossed = open ? rawDelta < -SHADE_THRESHOLD : rawDelta > SHADE_THRESHOLD;
    if (crossed !== st.crossed) {
      st.crossed = crossed;
      const pan = normalizedPanFromClientX(e.clientX, window.innerWidth || 1000);
      fireSensory("detent", { pan, gainScale: velocityGain(st.velocityY) });
    }
  };

  const handlePointerEnd = (e: PointerEvent<HTMLDivElement>) => {
    const st = dragRef.current;
    if (!st || !st.active || st.pointerId !== e.pointerId) return;
    dragRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore release errors.
    }

    const rawDelta = e.clientY - st.startY;
    const projected = rawDelta + projectVelocity(st.velocityY, 0.99);
    const pan = normalizedPanFromClientX(e.clientX, window.innerWidth || 1000);
    setDragY(0);

    if (Math.abs(rawDelta) < 8) {
      setOpen((prev) => {
        const next = !prev;
        fireSensory(next ? "tick" : "detent", { pan });
        return next;
      });
      return;
    }

    if (!open && projected > SHADE_THRESHOLD) {
      setOpen(true);
      fireSensory("tick", { pan, gainScale: velocityGain(st.velocityY) });
    } else if (open && projected < -SHADE_THRESHOLD) {
      setOpen(false);
      fireSensory("detent", { pan, gainScale: velocityGain(st.velocityY) });
    }
  };

  const handleToggleSound = () => {
    const next = !soundEnabled;
    setSensorySoundEnabled(next);
    triggerSensoryHaptic("detent");
    if (next) playSensoryTone("confirm", { force: true });
  };

  const handleVolumeChange = (nextVol: number) => {
    if (!soundEnabled && nextVol > 0) setSensorySoundEnabled(true);
    setSensoryVolume(nextVol);
    const bucket = Math.round(nextVol * 10);
    if (bucket !== lastVolBucketRef.current) {
      lastVolBucketRef.current = bucket;
      fireSensory("detent", { pan: (nextVol * 2 - 1) * 0.55 });
    }
  };

  return (
    <div className="fixed top-3 left-1/2 z-50 -translate-x-1/2 flex flex-col items-center w-[min(92vw,390px)] pointer-events-none">
      {/* Floating KEY Pill grabber */}
      <motion.div
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        animate={{ y: Math.max(-14, Math.min(24, dragY * 0.25)) }}
        transition={SPRING_PRESETS.snappy}
        style={{ touchAction: "none" }}
        className="pointer-events-auto cursor-grab active:cursor-grabbing select-none inline-flex items-center gap-2.5 rounded-full border border-white/[0.14] bg-[hsl(20_14%_7%/0.92)] px-3.5 py-1.5 shadow-[0_12px_36px_-10px_rgba(0,0,0,0.85)] backdrop-blur-2xl hover:border-[hsl(24_95%_55%/0.42)] transition-colors"
      >
        <KeyHologramEntity size={24} state="idle" mood={soundEnabled ? "amber" : "teal"} interactive={false} />
        <span className="font-mono text-[11px] font-medium tracking-wide text-[hsl(30_20%_94%)]">
          KEY Control
        </span>
        <span
          aria-hidden="true"
          className={`h-1.5 w-1.5 rounded-full ${
            soundEnabled
              ? "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.85)]"
              : "bg-white/25"
          }`}
        />
        <ChevronDown
          aria-hidden="true"
          className={`h-3.5 w-3.5 text-[hsl(30_12%_62%)] transition-transform duration-200 ${
            open ? "rotate-180" : ""
          }`}
        />
      </motion.div>

      {/* Approaching Animated KEY Companion + Dialogue Box */}
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -28, scale: 0.72 }}
            animate={{ opacity: 1, y: 10 + Math.min(18, Math.max(-12, dragY * 0.2)), scale: 1 }}
            exit={{ opacity: 0, y: -20, scale: 0.84 }}
            transition={SPRING_PRESETS.shade}
            className="pointer-events-auto relative w-full overflow-hidden rounded-3xl border border-[hsl(24_95%_55%/0.28)] bg-[hsl(20_14%_6%/0.95)] p-4 shadow-[0_32px_90px_-14px_rgba(0,0,0,0.95)] backdrop-blur-2xl"
          >
            {/* Subtle top obsidian glow */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-16 left-1/2 -translate-x-1/2 h-32 w-64 rounded-full bg-[radial-gradient(circle,hsl(24_95%_55%/0.26),transparent_70%)] blur-2xl"
            />

            {/* Centered High-Definition 4D Holographic KEY AI-NPC + Explode/Retain + Dismiss */}
            <div className="relative flex flex-col items-center text-center mb-3.5">
              <button
                type="button"
                onClick={() => {
                  fireSensory("rune");
                  setExploded((prev) => !prev);
                }}
                className="absolute top-0 left-0 flex h-8 w-8 items-center justify-center rounded-xl border border-white/[0.08] bg-white/[0.03] text-[hsl(24_95%_62%)] hover:text-white active:scale-95 transition-all"
              >
                {exploded
                  ? <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
                  : <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />}
              </button>

              <button
                type="button"
                onClick={() => {
                  fireSensory("detent");
                  setOpen(false);
                }}
                className="absolute top-0 right-0 flex h-8 w-8 items-center justify-center rounded-xl border border-white/[0.08] bg-white/[0.03] text-[hsl(30_12%_62%)] hover:text-white active:scale-95 transition-all"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>

              <motion.div
                animate={{ y: [0, -4, 0] }}
                transition={{ duration: 3.6, repeat: Infinity, ease: "easeInOut" }}
                className="mb-2 flex h-48 w-48 items-center justify-center rounded-full border border-[hsl(24_95%_55%/0.25)] bg-[radial-gradient(circle,hsl(20_14%_6%/0.96),hsl(20_14%_3%/0.99))] shadow-[0_0_48px_-8px_rgba(249,115,22,0.5)]"
              >
                <KeyHologram3DLazy
                  size={188}
                  state={exploded ? "thinking" : "listening"}
                  mood="amber"
                  enableZoom
                  exploded={exploded}
                  onSelectOrgan={(organ: KeyOrganId) => {
                    if (organ === "nucleus") {
                      setExploded((prev) => !prev);
                    }
                  }}
                />
              </motion.div>

              <p className="text-xs font-mono uppercase tracking-[0.22em] text-[hsl(24_95%_62%)]">
                KEY
              </p>
              <p className="text-sm font-semibold text-[hsl(30_20%_96%)] mt-0.5">
                Your business, in one place.
              </p>
            </div>

            {/* Sensory Acoustic & Volume Bar */}
            <div className="relative rounded-2xl border border-white/[0.08] bg-white/[0.03] p-3 mb-3">
              <div className="flex items-center justify-between gap-2 mb-2">
                <button
                  type="button"
                  onClick={handleToggleSound}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.09] bg-white/[0.04] px-2.5 py-1.5 font-mono text-[11px] font-medium text-[hsl(30_20%_95%)] hover:border-white/[0.2] active:scale-95 transition-all"
                >
                  {soundEnabled
                    ? <Volume2 className="h-3.5 w-3.5 text-[hsl(24_95%_58%)]" aria-hidden="true" />
                    : <VolumeX className="h-3.5 w-3.5 text-[hsl(30_10%_48%)]" aria-hidden="true" />}
                  <span>{soundEnabled ? "Sound on" : "Sound off"}</span>
                </button>
                <span className="font-mono text-[11px] text-[hsl(30_12%_62%)]">
                  {`${Math.round(volume * 100)}%`}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={Math.round(volume * 100)}
                onChange={(e) => handleVolumeChange(Number(e.target.value) / 100)}
                className="w-full accent-[hsl(24_95%_55%)] cursor-pointer"
              />
            </div>

            {/* Dialogue Action Options (same options as the KEY Pill) */}
            <div className="relative grid grid-cols-2 gap-2">
              <Link
                href="/auth/signup"
                onClick={() => {
                  fireSensory("tap");
                  setOpen(false);
                }}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[hsl(24_95%_53%)] to-[hsl(24_95%_45%)] px-3 py-2.5 text-xs font-semibold text-white hover:brightness-110 active:scale-[0.97] transition-all shadow-md shadow-orange-500/20"
              >
                <span>Start Free</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
              <Link
                href="/auth/login"
                onClick={() => {
                  fireSensory("tap");
                  setOpen(false);
                }}
                className="inline-flex items-center justify-center rounded-xl border border-white/[0.1] bg-white/[0.04] px-3 py-2.5 text-xs font-semibold text-[hsl(30_20%_95%)] hover:bg-white/[0.08] active:scale-[0.97] transition-all"
              >
                Log in
              </Link>
              <Link
                href="/pricing"
                onClick={() => {
                  fireSensory("tick");
                  setOpen(false);
                }}
                className="inline-flex items-center justify-center rounded-xl border border-white/[0.07] bg-white/[0.02] px-3 py-2 text-xs text-[hsl(30_12%_72%)] hover:text-white transition-colors"
              >
                Pricing
              </Link>
              <Link
                href="/directory"
                onClick={() => {
                  fireSensory("tick");
                  setOpen(false);
                }}
                className="inline-flex items-center justify-center rounded-xl border border-white/[0.07] bg-white/[0.02] px-3 py-2 text-xs text-[hsl(24_95%_62%)] hover:text-[hsl(24_95%_72%)] transition-colors"
              >
                Directory
              </Link>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
