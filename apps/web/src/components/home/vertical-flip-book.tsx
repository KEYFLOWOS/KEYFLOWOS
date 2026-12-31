"use client";

import { useCallback, useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import {
  normalizedPanFromClientX,
  projectVelocity,
  rubberBand,
  velocityGain,
} from "@/lib/motion/fluid-physics";
import { armSensoryOnFirstGesture, fireSensory } from "@/lib/sensory/sensory-engine";

export interface FlipBookPage {
  readonly id: string;
  readonly content: ReactNode;
}

interface VerticalFlipBookProps {
  pages: readonly FlipBookPage[];
}

const FLIP_THRESHOLD_PX = 56;
const BINDING_RINGS = [0, 1, 2, 3, 4, 5, 6] as const;

/**
 * Tactile Vertical Flip-Book / Obsidian Notepad Interface.
 *
 * - All sheets remain mounted in DOM order (preserving SSR, SEO, screen readers,
 *   and D-303 homepage copy ratchets) while visually stacked like physical
 *   top-bound notepad pages that flip upward over the binding spine (`rotateX`).
 * - Supports 1:1 vertical swipe/drag on touch & pointer, keyboard Up/Down arrows,
 *   and crisp Next/Previous sheet controls with stereo-panned flip detents.
 */
export function VerticalFlipBook({ pages }: VerticalFlipBookProps) {
  const [pageIdx, setPageIdx] = useState(0);
  const [dragY, setDragY] = useState(0);
  const dragRef = useRef<{
    active: boolean;
    pointerId: number;
    startX: number;
    startY: number;
    lastY: number;
    lastTime: number;
    velocityY: number;
    lockedAxis: "x" | "y" | null;
  } | null>(null);

  const total = pages.length;

  const flipTo = useCallback(
    (next: number, clientX?: number, velocity = 0) => {
      const clamped = Math.max(0, Math.min(total - 1, next));
      if (clamped === pageIdx) return;
      armSensoryOnFirstGesture();
      setPageIdx(clamped);
      const pan =
        typeof clientX === "number" && typeof window !== "undefined"
          ? normalizedPanFromClientX(clientX, window.innerWidth || 1000)
          : clamped > pageIdx
            ? 0.28
            : -0.28;
      fireSensory("detent", { pan, gainScale: velocityGain(velocity) });
    },
    [pageIdx, total],
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "PageDown" || (e.key === "ArrowDown" && e.altKey)) {
        e.preventDefault();
        flipTo(pageIdx + 1);
      } else if (e.key === "PageUp" || (e.key === "ArrowUp" && e.altKey)) {
        e.preventDefault();
        flipTo(pageIdx - 1);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [flipTo, pageIdx]);

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    if (target?.closest("button, a, input, [role='tab']")) return;
    dragRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      lastY: e.clientY,
      lastTime: performance.now(),
      velocityY: 0,
      lockedAxis: null,
    };
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const st = dragRef.current;
    if (!st || !st.active || st.pointerId !== e.pointerId) return;
    const dx = e.clientX - st.startX;
    const dy = e.clientY - st.startY;
    if (!st.lockedAxis && (Math.abs(dx) > 10 || Math.abs(dy) > 10)) {
      st.lockedAxis = Math.abs(dy) >= Math.abs(dx) ? "y" : "x";
    }
    if (st.lockedAxis !== "y") return;

    const now = performance.now();
    const dt = Math.max(1, now - st.lastTime);
    st.velocityY = ((e.clientY - st.lastY) / dt) * 1000;
    st.lastY = e.clientY;
    st.lastTime = now;

    const atTop = pageIdx === 0 && dy > 0;
    const atBottom = pageIdx === total - 1 && dy < 0;
    setDragY(atTop || atBottom ? rubberBand(dy, 120, 0.35) : dy * 0.55);
  };

  const handlePointerEnd = (e: PointerEvent<HTMLDivElement>) => {
    const st = dragRef.current;
    if (!st || !st.active || st.pointerId !== e.pointerId) return;
    dragRef.current = null;
    const dy = e.clientY - st.startY;
    const projected = dy + projectVelocity(st.velocityY, 0.99);
    setDragY(0);

    if (st.lockedAxis === "y") {
      if (projected < -FLIP_THRESHOLD_PX && pageIdx < total - 1) {
        flipTo(pageIdx + 1, e.clientX, st.velocityY);
      } else if (projected > FLIP_THRESHOLD_PX && pageIdx > 0) {
        flipTo(pageIdx - 1, e.clientX, st.velocityY);
      }
    }
  };

  return (
    <div
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      className="relative mx-auto max-w-6xl px-4 sm:px-8 pt-6 pb-16"
    >
      {/* Top Spiral / Obsidian Notepad Binding Bar */}
      <div className="relative z-20 mx-auto max-w-5xl rounded-t-3xl border border-b-0 border-white/[0.11] bg-[hsl(20_13%_8%/0.94)] px-5 py-3 backdrop-blur-2xl flex items-center justify-between gap-3">
        {/* Spiral binding rings */}
        <div aria-hidden="true" className="flex items-center gap-2.5">
          {BINDING_RINGS.map((ring) => (
            <span
              key={ring}
              className="h-3.5 w-3.5 rounded-full border border-white/[0.18] bg-[hsl(20_14%_4%)] shadow-inner"
            />
          ))}
        </div>

        {/* Page sheet dots + Up/Down Flip Controls */}
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 mr-1">
            {pages.map((p, i) => (
              <button
                key={p.id}
                type="button"
                onClick={(e) => flipTo(i, e.clientX)}
                className={`h-2 rounded-full transition-all duration-200 ${
                  i === pageIdx
                    ? "w-6 bg-gradient-to-r from-[hsl(24_95%_55%)] to-[hsl(173_60%_52%)]"
                    : "w-2 bg-white/20 hover:bg-white/40"
                }`}
              />
            ))}
          </div>

          <button
            type="button"
            disabled={pageIdx === 0}
            onClick={(e) => flipTo(pageIdx - 1, e.clientX)}
            className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/[0.1] bg-white/[0.04] text-[hsl(30_20%_94%)] hover:bg-white/[0.1] disabled:opacity-30 active:scale-95 transition-all"
          >
            <ChevronUp className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            disabled={pageIdx === total - 1}
            onClick={(e) => flipTo(pageIdx + 1, e.clientX)}
            className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/[0.1] bg-white/[0.04] text-[hsl(30_20%_94%)] hover:bg-white/[0.1] disabled:opacity-30 active:scale-95 transition-all"
          >
            <ChevronDown className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* 3D Vertical Flip-Book Sheet Stack */}
      <div
        style={{ perspective: "1500px" }}
        className="relative mx-auto max-w-5xl"
      >
        <div className="relative overflow-hidden rounded-b-3xl border border-white/[0.11] bg-[hsl(20_12%_6%/0.9)] shadow-[0_32px_90px_-24px_rgba(0,0,0,0.92)] backdrop-blur-2xl">
          {/* Subtle notepad ruled-paper edge shadow under the binding */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-0 left-0 right-0 z-10 h-6 bg-gradient-to-b from-black/55 to-transparent"
          />

          <div className="relative min-h-[68dvh]">
            {pages.map((page, i) => {
              const isCurrent = i === pageIdx;
              const isFlipped = i < pageIdx;
              const liveTilt = isCurrent ? Math.max(-22, Math.min(22, dragY * 0.14)) : 0;

              return (
                <div
                  key={page.id}
                  style={{
                    transformOrigin: "top center",
                    transform: isFlipped
                      ? "rotateX(96deg) translateY(-16px) scale(0.96)"
                      : isCurrent
                        ? `rotateX(${liveTilt.toFixed(1)}deg)`
                        : "translateY(14px) scale(0.985)",
                    opacity: isCurrent ? 1 : 0,
                    pointerEvents: isCurrent ? "auto" : "none",
                    position: isCurrent ? "relative" : "absolute",
                    inset: isCurrent ? undefined : 0,
                    zIndex: isCurrent ? 2 : isFlipped ? 3 : 1,
                    transition:
                      dragY === 0
                        ? "transform 520ms cubic-bezier(0.22, 1, 0.36, 1), opacity 320ms ease"
                        : "none",
                  }}
                  className="w-full p-5 sm:p-8 lg:p-10"
                >
                  {page.content}
                </div>
              );
            })}
          </div>

          {/* Physical stacked-sheet bottom edge */}
          <div
            aria-hidden="true"
            className="h-2 w-full border-t border-white/[0.06] bg-gradient-to-r from-white/[0.02] via-white/[0.05] to-white/[0.02]"
          />
        </div>
      </div>
    </div>
  );
}
