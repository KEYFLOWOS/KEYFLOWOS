import { describe, expect, it } from "vitest";
import {
  SPRING_PRESETS,
  nearestDetent,
  normalizedPanFromClientX,
  projectVelocity,
  rubberBand,
  velocityGain,
} from "../fluid-physics";

describe("fluid-physics kernel", () => {
  it("applies asymptotic rubber-band resistance symmetrically across bounds", () => {
    const pos = rubberBand(100, 300);
    const neg = rubberBand(-100, 300);
    expect(pos).toBeGreaterThan(0);
    expect(pos).toBeLessThan(100);
    expect(neg).toBeCloseTo(-pos, 6);
    expect(rubberBand(0, 300)).toBe(0);
  });

  it("projects release velocity into forward momentum and snaps to nearest detent", () => {
    const projected = projectVelocity(600, 0.994);
    expect(projected).toBeGreaterThan(50);
    expect(nearestDetent(20 + projected, [0, 120, 260])).toBe(120);
    expect(nearestDetent(10, [0, 120, 260])).toBe(0);
  });

  it("maps clientX to bounded stereo pan [-0.65, +0.65] and velocity to bounded gain", () => {
    expect(normalizedPanFromClientX(0, 400)).toBe(-0.65);
    expect(normalizedPanFromClientX(200, 400)).toBe(0);
    expect(normalizedPanFromClientX(400, 400)).toBe(0.65);

    expect(velocityGain(0)).toBe(0.7);
    expect(velocityGain(2000)).toBe(1.35);
    expect(SPRING_PRESETS.shade.type).toBe("spring");
  });
});
