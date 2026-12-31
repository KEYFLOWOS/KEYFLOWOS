"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import { ArrowRight, ChevronDown, Volume2, VolumeX } from "lucide-react";
import { KeySigilSeal } from "@/components/ui/key-sigil-seal";
import { useOverlayLayer } from "@/components/ui/overlay-stack";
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

const SHADE_OPEN_THRESHOLD = 46;

/**
 * Floating Dynamic KEY Pill + 1:1 Pull-Down Control Shade.
 *
 * Ergonomics (Hoober / WWDC 803):
 * - Anchored top-center with `touch-action: none` ONLY on the pill/grabber so
 *   pulling down never collides with mobile browser pull-to-refresh.
 * - Supports 1:1 finger drag with rubber-band resistance + velocity projection,
 *   plus 1-tap toggle and `Shift+K` keyboard toggle on desktop.
 * - Strictly uses MARKUP_ATTRIBUTES-safe DOM attributes.
 */
export function KeyPillShade() {
  const [open, setOpen] = useState(false);
  const [dragY, setDragY] = useState(0);
  const soundEnabled = useSensorySoundEnabled();
  const volume = useSensoryVolume();

  const overlayRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<{
    active: boolean;
    pointerId: number;
    startY: number;
    lastY: number;
    lastTime: number;
    velocityY: number;
    crossedDetent: boolean;
  } | null>(null);
  const lastVolBucketRef = useRef<number>(Math.round(volume * 10));

  useOverlayLayer(open, overlayRef, () => setOpen(false));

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
      // Ignore capture errors in synthetic test events.
    }
    dragStateRef.current = {
      active: true,
      pointerId: e.pointerId,
      startY: e.clientY,
      lastY: e.clientY,
      lastTime: performance.now(),
      velocityY: 0,
      crossedDetent: false,
    };
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const st = dragStateRef.current;
    if (!st || !st.active || st.pointerId !== e.pointerId) return;
    const now = performance.now();
    const dt = Math.max(1, now - st.lastTime);
    st.velocityY = ((e.clientY - st.lastY) / dt) * 1000;
    st.lastY = e.clientY;
    st.lastTime = now;

    const rawDelta = e.clientY - st.startY;
    const damped =
      rawDelta >= 0
        ? open
          ? rubberBand(rawDelta, 120, 0.4)
          : rawDelta <= 120
            ? rawDelta
            : 120 + rubberBand(rawDelta - 120, 120, 0.45)
        : open
          ? rawDelta
          : rubberBand(rawDelta, 80, 0.35);

    setDragY(damped);

    const crossed = open ? rawDelta < -SHADE_OPEN_THRESHOLD : rawDelta > SHADE_OPEN_THRESHOLD;
    if (crossed !== st.crossedDetent) {
      st.crossedDetent = crossed;
      const pan = normalizedPanFromClientX(e.clientX, window.innerWidth || 1000);
      fireSensory("detent", { pan, gainScale: velocityGain(st.velocityY) });
    }
  };

  const finishDrag = (e: PointerEvent<HTMLDivElement>) => {
    const st = dragStateRef.current;
    if (!st || !st.active || st.pointerId !== e.pointerId) return;
    dragStateRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore release errors.
    }

    const rawDelta = e.clientY - st.startY;
    const projected = rawDelta + projectVelocity(st.velocityY, 0.99);
    const pan = normalizedPanFromClientX(e.clientX, window.innerWidth || 1000);

    if (Math.abs(rawDelta) < 8) {
      // Crisp tap toggles the shade
      setDragY(0);
      setOpen((prev) => {
        const next = !prev;
        fireSensory(next ? "tick" : "detent", { pan });
        return next;
      });
      return;
    }

    setDragY(0);
    if (!open && projected > SHADE_OPEN_THRESHOLD) {
      setOpen(true);
      fireSensory("tick", { pan, gainScale: velocityGain(st.velocityY) });
    } else if (open && projected < -SHADE_OPEN_THRESHOLD) {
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

  const handleVolumeChange = (nextVol: number, clientX?: number) => {
    if (!soundEnabled && nextVol > 0) setSensorySoundEnabled(true);
    setSensoryVolume(nextVol);
    const bucket = Math.round(nextVol * 10);
    if (bucket !== lastVolBucketRef.current) {
      lastVolBucketRef.current = bucket;
      const pan =
        typeof clientX === "number" && typeof window !== "undefined"
          ? normalizedPanFromClientX(clientX, window.innerWidth || 1000)
          : (nextVol * 2 - 1) * 0.55;
      fireSensory("detent", { pan });
    }
  };

  return (
    <div
      ref={overlayRef}
      className="fixed top-[72px] md:top-3 left-1/2 z-[var(--kf-z-popover)] -translate-x-1/2 flex flex-col items-center w-[min(92vw,390px)] pointer-events-none"
    >
      {/* Tactile Dynamic KEY Pill grabber (touch-action: none isolated to this handle) */}
      <motion.div
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
        animate={{ y: Math.max(-14, Math.min(24, dragY * 0.25)) }}
        transition={SPRING_PRESETS.snappy}
        style={{ touchAction: "none" }}
        className="pointer-events-auto cursor-grab active:cursor-grabbing select-none inline-flex items-center gap-2.5 rounded-full border border-white/[0.12] bg-[hsl(20_14%_7%/0.9)] px-3.5 py-1.5 shadow-[0_12px_36px_-10px_rgba(0,0,0,0.85)] backdrop-blur-2xl hover:border-[hsl(24_95%_55%/0.38)] transition-colors"
      >
        <KeySigilSeal size={20} mood={soundEnabled ? "amber" : "teal"} />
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

      {/* Expandable Spring-Loaded Control Shade */}
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -12, scale: 0.96 }}
            animate={{ opacity: 1, y: 8 + Math.min(20, Math.max(-12, dragY * 0.2)), scale: 1 }}
            exit={{ opacity: 0, y: -12, scale: 0.96 }}
            transition={SPRING_PRESETS.shade}
            className="pointer-events-auto w-full overflow-hidden rounded-3xl border border-white/[0.12] bg-[hsl(20_14%_6%/0.94)] p-4 shadow-[0_28px_80px_-16px_rgba(0,0,0,0.92)] backdrop-blur-2xl"
          >
            <div
              aria-hidden="true"
              className="mx-auto mb-3.5 h-1 w-10 rounded-full bg-white/15"
            />

            {/* Sensory Acoustic & Volume Bar */}
            <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-3 mb-3">
              <div className="flex items-center justify-between gap-2 mb-2.5">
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

            {/* Quick Thumb-Zone Navigation */}
            <div className="grid grid-cols-2 gap-2">
              <Link
                href="/auth/signup"
                onClick={() => {
                  fireSensory("tap");
                  setOpen(false);
                }}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[hsl(24_95%_53%)] to-[hsl(24_95%_45%)] px-3 py-2.5 text-xs font-semibold text-white hover:brightness-110 active:scale-[0.97] transition-all"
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
