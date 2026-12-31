"use client";

import { useEffect } from "react";

export interface DisposableThreeResource {
  dispose(): void;
}

let cachedReducedMotion = false;
let initializedMediaQuery = false;
let activeMediaQuery: MediaQueryList | null = null;

function handleReducedMotionChange(event: MediaQueryListEvent): void {
  cachedReducedMotion = event.matches;
}

/**
 * Zero-allocation, event-driven reduced-motion check safe for 60Hz R3F `useFrame`
 * loops. Subscribes to `window.matchMedia("(prefers-reduced-motion: reduce)")`
 * once per browser session instead of querying the CSSOM on every animation frame.
 */
export function prefersReducedMotionCached(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  if (!initializedMediaQuery) {
    initializedMediaQuery = true;
    activeMediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    cachedReducedMotion = activeMediaQuery.matches;
    if (typeof activeMediaQuery.addEventListener === "function") {
      activeMediaQuery.addEventListener("change", handleReducedMotionChange);
    }
  }
  return cachedReducedMotion;
}

/** Reset cached listener state (unit tests only). */
export function __resetReducedMotionCacheForTests(): void {
  if (activeMediaQuery && typeof activeMediaQuery.removeEventListener === "function") {
    activeMediaQuery.removeEventListener("change", handleReducedMotionChange);
  }
  activeMediaQuery = null;
  initializedMediaQuery = false;
  cachedReducedMotion = false;
}

/**
 * Dispose one or more memoized Three.js GPU resources (BufferGeometry,
 * ShaderMaterial, Material, Texture) whenever they are replaced or the
 * component unmounts, preventing WebGL buffer/shader leaks across renders.
 */
export function useDisposeThree(
  resources: ReadonlyArray<DisposableThreeResource | ReadonlyArray<DisposableThreeResource> | null | undefined>,
): void {
  useEffect(() => {
    const flat: DisposableThreeResource[] = [];
    for (const item of resources) {
      if (!item) continue;
      if (Array.isArray(item)) {
        for (const sub of item) {
          if (sub && typeof sub.dispose === "function") flat.push(sub);
        }
      } else if (typeof (item as DisposableThreeResource).dispose === "function") {
        flat.push(item as DisposableThreeResource);
      }
    }
    return () => {
      for (const res of flat) {
        try {
          res.dispose();
        } catch {
          // Non-fatal: GPU context may already be lost during unmount
        }
      }
    };
    // Dispose whenever any passed resource reference identity changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...resources]);
}

/** Dispose a single material or material array safely before overwriting on a Mesh. */
export function disposeThreeMaterial(
  mat: DisposableThreeResource | ReadonlyArray<DisposableThreeResource> | null | undefined,
): void {
  if (!mat) return;
  if (Array.isArray(mat)) {
    for (const m of mat) m?.dispose?.();
  } else {
    (mat as DisposableThreeResource).dispose?.();
  }
}
