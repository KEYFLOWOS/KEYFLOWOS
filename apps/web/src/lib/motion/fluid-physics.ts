/**
 * KEYFLOWOS Fluid Physics Kernel
 *
 * Deterministic computational translation of Apple WWDC 2018 Session 803
 * ("Designing Fluid Interfaces") and Fitts/Hoober tactile ergonomics.
 * Zero external dependencies — pure math shared by Framer Motion springs,
 * pull-down shades, swipe decks, and spatial audio panning.
 */

export interface SpringSpec {
  readonly type: "spring";
  readonly stiffness: number;
  readonly damping: number;
  readonly mass: number;
}

/**
 * Standardized damped harmonic oscillator presets (F = -k(x - x_target) - c*v).
 * Interruptible by design: mid-gesture reversals inherit live velocity.
 */
export const SPRING_PRESETS = {
  /** Crisp micro-detents, pills, and toggles (<140ms settle). */
  snappy: { type: "spring", stiffness: 520, damping: 36, mass: 0.8 },
  /** Standard interactive cards, swipe snaps, and buttons. */
  tactile: { type: "spring", stiffness: 380, damping: 32, mass: 1.0 },
  /** Pull-down KEY Pill Control Shade and bottom sheets. */
  shade: { type: "spring", stiffness: 320, damping: 30, mass: 1.05 },
  /** High-stakes press-and-hold approval commit with subtle physical weight. */
  lockIn: { type: "spring", stiffness: 460, damping: 28, mass: 0.9 },
} as const satisfies Record<string, SpringSpec>;

/**
 * Asymptotic rubber-band boundary resistance (WWDC 803).
 * Beyond a drag boundary, displacement compresses smoothly instead of slamming
 * into a hard stop: f(x, d, c) = (x * d * c) / (d + c * |x|).
 */
export function rubberBand(offset: number, dimension: number, constant = 0.55): number {
  if (offset === 0 || dimension <= 0) return 0;
  const sign = offset < 0 ? -1 : 1;
  const absOffset = Math.abs(offset);
  const damped = (absOffset * dimension * constant) / (dimension + constant * absOffset);
  return sign * damped;
}

/**
 * Predict resting offset from release velocity (px/sec) using exponential
 * deceleration (WWDC 803: d = 0.994 crisp UI, 0.998 scroll-like momentum).
 */
export function projectVelocity(velocityPxPerSec: number, decelerationRate = 0.994): number {
  if (!Number.isFinite(velocityPxPerSec) || velocityPxPerSec === 0) return 0;
  const clampedRate = Math.max(0.85, Math.min(0.999, decelerationRate));
  return ((velocityPxPerSec / 1000) * clampedRate) / (1 - clampedRate);
}

/**
 * Snap a projected position to the closest allowed detent value.
 */
export function nearestDetent(projectedValue: number, detents: readonly number[]): number {
  if (detents.length === 0) return projectedValue;
  let best = detents[0];
  let bestDist = Math.abs(projectedValue - best);
  for (let i = 1; i < detents.length; i += 1) {
    const dist = Math.abs(projectedValue - detents[i]);
    if (dist < bestDist) {
      best = detents[i];
      bestDist = dist;
    }
  }
  return best;
}

/**
 * Map a pointer/touch clientX coordinate to a comfortable stereo pan field
 * [-0.65 (left), +0.65 (right)] for cross-modal spatial congruence.
 */
export function normalizedPanFromClientX(clientX: number, viewportWidth: number): number {
  if (!Number.isFinite(clientX) || !Number.isFinite(viewportWidth) || viewportWidth <= 0) return 0;
  const norm = Math.max(0, Math.min(1, clientX / viewportWidth));
  return +((norm * 2 - 1) * 0.65).toFixed(3);
}

/**
 * Map gesture velocity (px/sec) to a subtle acoustic gain multiplier [0.7, 1.35]
 * so brisk flicks sound crisper than gentle nudges without ever clipping.
 */
export function velocityGain(velocityPxPerSec: number): number {
  if (!Number.isFinite(velocityPxPerSec)) return 1;
  const speed = Math.abs(velocityPxPerSec);
  const normalized = Math.min(1, speed / 1400);
  return +(0.7 + normalized * 0.65).toFixed(3);
}
