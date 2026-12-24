import { describe, expect, it, vi } from "vitest";
import {
  PENTERACT_5D_BRIDGE_EDGES,
  PENTERACT_EDGES,
  PENTERACT_INTERNAL_4CUBE_EDGES,
  PENTERACT_VERTS,
  astrolabeDomainPositions,
  cuboctahedralSpherePositions,
  fibonacciSphereOffsets,
  octahedralDomainPositions,
  projectVec5To3D,
  rotateVec5,
} from "../key-geometry-math";
import {
  DEFAULT_KEY_AVATAR_CONFIG,
  parseKeyAvatarConfigJson,
  resetKeyAvatarConfig,
  saveKeyAvatarConfig,
} from "../key-avatar-config";

describe("KEY Avatar Mathematical & Config Invariants (AV-001..AV-010)", () => {
  it("AV-001: 5D Penteract has exact 32 vertices, 80 edges (64 internal 4-cube + 16 5D bridges), and uniform degree 5", () => {
    expect(PENTERACT_VERTS).toHaveLength(32);
    expect(PENTERACT_EDGES).toHaveLength(80);
    expect(PENTERACT_INTERNAL_4CUBE_EDGES).toHaveLength(64);
    expect(PENTERACT_5D_BRIDGE_EDGES).toHaveLength(16);

    const degree = new Array(32).fill(0);
    for (const [i, j] of PENTERACT_EDGES) {
      degree[i] += 1;
      degree[j] += 1;
    }
    expect(degree.every((d) => d === 5)).toBe(true);
  });

  it("AV-002: 5D orthogonal rotations preserve Euclidean norms and all edge lengths", () => {
    const angles = { xw: 0.73, yv: 1.19, zv: -0.41, wv: 0.58 };
    const rotated = PENTERACT_VERTS.map((v) => rotateVec5(v, angles));

    // Norm of every (±1,±1,±1,±1,±1) vertex is sqrt(5)
    for (const v of rotated) {
      const normSq = v.reduce((sum, c) => sum + c * c, 0);
      expect(normSq).toBeCloseTo(5, 8);
    }

    // Every edge connects vertices differing in 1 coord -> length 2
    for (const [i, j] of PENTERACT_EDGES) {
      const a = rotated[i];
      const b = rotated[j];
      const distSq = a.reduce((sum, c, idx) => sum + (c - b[idx]) ** 2, 0);
      expect(Math.sqrt(distSq)).toBeCloseTo(2, 8);
    }
  });

  it("AV-003: 5D -> 4D -> 3D perspective projection stays finite even at extreme coordinates", () => {
    const extreme: readonly [number, number, number, number, number] = [10, -10, 5, 100, 100];
    const [x, y, z, v] = projectVec5To3D(extreme, 0.72);
    expect(Number.isFinite(x)).toBe(true);
    expect(Number.isFinite(y)).toBe(true);
    expect(Number.isFinite(z)).toBe(true);
    expect(Number.isFinite(v)).toBe(true);
  });

  it("AV-004: 6 octahedral domains, astrolabe domains & Fibonacci blooms maintain exact radii", () => {
    const oct = octahedralDomainPositions(4.2);
    expect(oct).toHaveLength(6);
    for (const [x, y, z] of oct) {
      expect(Math.hypot(x, y, z)).toBeCloseTo(4.2, 6);
    }

    const ast = astrolabeDomainPositions(4.2);
    expect(ast).toHaveLength(6);
    for (const [x, y, z] of ast) {
      expect(Math.hypot(x, y, z)).toBeCloseTo(4.2, 6);
    }

    const bloom = fibonacciSphereOffsets(7, 1.35);
    expect(bloom).toHaveLength(7);
    for (const [x, y, z] of bloom) {
      expect(Math.hypot(x, y, z)).toBeCloseTo(1.35, 6);
    }

    const cubocta = cuboctahedralSpherePositions(1.0);
    expect(cubocta).toHaveLength(12);
    for (const [x, y, z] of cubocta) {
      expect(Math.hypot(x, y, z)).toBeCloseTo(1.0, 6);
    }
  });

  it("AV-005 & AV-006: KeyAvatarConfig strictly validates & clamps out-of-range numbers and bad hex colors", () => {
    const maliciousJson = JSON.stringify({
      presetId: "custom-test",
      useCustomPalette: true,
      palette: { primary: "javascript:alert(1)", secondary: "#14e6cc" },
      dome: { radius: 999, petalCount: -5, domeOpacity: Number.NaN },
      penteract: { scale: -10, foldSpeed: 50 },
      stage: { bloomIntensity: 99, cameraDistance: 0.01 },
    });

    const parsed = parseKeyAvatarConfigJson(maliciousJson);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.config.palette.primary).toBe(DEFAULT_KEY_AVATAR_CONFIG.palette.primary);
    expect(parsed.config.palette.secondary).toBe("#14e6cc");
    expect(parsed.config.dome.radius).toBe(3.0);
    expect(parsed.config.dome.petalCount).toBe(0);
    expect(parsed.config.dome.domeOpacity).toBe(DEFAULT_KEY_AVATAR_CONFIG.dome.domeOpacity);
    expect(parsed.config.penteract.scale).toBe(0.25);
    expect(parsed.config.penteract.foldSpeed).toBe(2.0);
    expect(parsed.config.stage.bloomIntensity).toBe(1.8);
    expect(parsed.config.stage.cameraDistance).toBe(3.2);
  });

  it("AV-007: saveKeyAvatarConfig reports explicit error when storage throws instead of failing silently", () => {
    const spy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("QuotaExceededError");
    });
    const res = saveKeyAvatarConfig(DEFAULT_KEY_AVATAR_CONFIG);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error).toContain("QuotaExceededError");
    }
    spy.mockRestore();
    resetKeyAvatarConfig();
  });
});
