/**
 * Pure, zero-DOM mathematical geometry kernel for KEY's 5D Penteract,
 * 360° Octahedral Geodesic Star-Sphere, and Fibonacci Sub-Capacity Blooms.
 *
 * Kept strictly separated from Three.js / DOM rendering so every invariant
 * (AV-001..AV-004, KMGE-001, KMGE-005) is deterministically unit-tested.
 */

export type Vec3 = readonly [number, number, number];
export type Vec5 = readonly [number, number, number, number, number];

export const PHI = (1 + Math.sqrt(5)) / 2;

/**
 * Exact 5D Hypercube (Penteract / 5-cube):
 *  - 2^5 = 32 vertices at (±1, ±1, ±1, ±1, ±1)
 *  - 5 * 2^4 = 80 edges connecting vertices differing in exactly 1 coordinate
 *  - Decomposed accurately into 64 internal 4-cube edges (bits 0..3)
 *    and 16 5th-dimension bridge edges (bit 4: (i ^ j) === 16).
 */
export const PENTERACT_VERTS: readonly Vec5[] = Array.from({ length: 32 }, (_, i): Vec5 => [
  i & 1 ? 1 : -1,
  i & 2 ? 1 : -1,
  i & 4 ? 1 : -1,
  i & 8 ? 1 : -1,
  i & 16 ? 1 : -1,
]);

export const PENTERACT_EDGES: readonly (readonly [number, number])[] = (() => {
  const edges: [number, number][] = [];
  for (let i = 0; i < 32; i += 1) {
    for (let bit = 0; bit < 5; bit += 1) {
      const j = i ^ (1 << bit);
      if (j > i) edges.push([i, j]);
    }
  }
  return edges;
})();

export const PENTERACT_INTERNAL_4CUBE_EDGES: readonly (readonly [number, number])[] =
  PENTERACT_EDGES.filter(([i, j]) => (i ^ j) !== 16);

export const PENTERACT_5D_BRIDGE_EDGES: readonly (readonly [number, number])[] =
  PENTERACT_EDGES.filter(([i, j]) => (i ^ j) === 16);

export interface PenteractAngles {
  xw: number;
  yv: number;
  zv: number;
  wv: number;
}

/**
 * Applies orthogonal 5D plane rotations across XW, YV, ZV, and WV.
 * Strictly preserves 5D Euclidean norm and all pairwise edge lengths.
 */
export function rotateVec5(vert: Vec5, angles: PenteractAngles): Vec5 {
  let [x, y, z, w, v] = vert;
  const cXW = Math.cos(angles.xw);
  const sXW = Math.sin(angles.xw);
  const cYV = Math.cos(angles.yv);
  const sYV = Math.sin(angles.yv);
  const cZV = Math.cos(angles.zv);
  const sZV = Math.sin(angles.zv);
  const cWV = Math.cos(angles.wv);
  const sWV = Math.sin(angles.wv);

  [x, w] = [x * cXW - w * sXW, x * sXW + w * cXW];
  [y, v] = [y * cYV - v * sYV, y * sYV + v * cYV];
  [z, v] = [z * cZV - v * sZV, z * sZV + v * cZV];
  [w, v] = [w * cWV - v * sWV, w * sWV + v * cWV];

  return [x, y, z, w, v];
}

/**
 * Double perspective projection 5D -> 4D -> 3D with safe denominator clamping
 * so projected coordinates are always finite even under extreme inputs.
 */
export function projectVec5To3D(
  vert: Vec5,
  scale = 0.72,
  d5 = 3.85,
  d4 = 3.15,
): readonly [number, number, number, number] {
  const [x, y, z, w, v] = vert;
  const denom5 = Math.max(0.35, d5 - v * 0.62);
  const denom4 = Math.max(0.35, d4 - w * 0.56);
  const p5 = 2.65 / denom5;
  const p4 = (1.58 * scale) / denom4;
  const factor = p5 * p4;
  return [x * factor, y * factor, z * factor, v];
}

/**
 * Exact 32 canonical C60 Fullerene (Truncated Icosahedron) dual face centers on the unit sphere:
 *  - 12 icosahedral pentagon centers: cyclic permutations of (0, ±1, ±φ)
 *  - 20 dodecahedral hexagon centers: (±1, ±1, ±1) + cyclic permutations of (0, ±1/φ, ±φ)
 * Used by the Geodesic Rift Dome GLSL shader to sculpt mathematically exact hexagonal &
 * pentagonal liquid-glass Fullerene ribs in 360° 3D space.
 */
export function fullerene32FaceCenters(): readonly Vec3[] {
  const norm = (x: number, y: number, z: number): Vec3 => {
    const l = Math.hypot(x, y, z) || 1;
    return [x / l, y / l, z / l];
  };
  const pts: Vec3[] = [];
  const invPhi = 1 / PHI;

  // 12 icosahedron vertices (pentagon centers)
  for (const s1 of [-1, 1]) {
    for (const s2 of [-1, 1]) {
      pts.push(norm(0, s1, s2 * PHI));
      pts.push(norm(s1, s2 * PHI, 0));
      pts.push(norm(s2 * PHI, 0, s1));
    }
  }
  // 8 cube vertices (part of 20 dodecahedron hexagon centers)
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      for (const sz of [-1, 1]) {
        pts.push(norm(sx, sy, sz));
      }
    }
  }
  // 12 golden rectangle vertices (remaining 12 dodecahedron hexagon centers)
  for (const s1 of [-1, 1]) {
    for (const s2 of [-1, 1]) {
      pts.push(norm(0, s1 * invPhi, s2 * PHI));
      pts.push(norm(s1 * invPhi, s2 * PHI, 0));
      pts.push(norm(s2 * PHI, 0, s1 * invPhi));
    }
  }
  return pts;
}

/**
 * Exact 12 equidistant 3D Cuboctahedron (Vector Equilibrium / D3 root lattice) vertices:
 * all permutations of (0, ±1, ±1) normalized to exact radius R.
 * This is the true 3D generalization of the 2D Seed of Life — 12 spheres kissing/intersecting
 * symmetrically around 1 central sphere in all 3 dimensions (zero flat horizontal row).
 */
export function cuboctahedralSpherePositions(radius: number): readonly Vec3[] {
  const s = radius / Math.SQRT2;
  return [
    // XY plane (4 diagonal spheres)
    [s, s, 0],
    [-s, s, 0],
    [s, -s, 0],
    [-s, -s, 0],
    // YZ plane (4 top/bottom front/back spheres)
    [0, s, s],
    [0, -s, s],
    [0, s, -s],
    [0, -s, -s],
    // XZ plane (4 left/right front/back spheres)
    [s, 0, s],
    [-s, 0, s],
    [s, 0, -s],
    [-s, 0, -s],
  ];
}

/**
 * Six mathematically equidistant 3D Octahedral vertices rotated by a clean isometric
 * basis so all 6 domains sit at equal radius R from (0,0,0) in 360° space with
 * zero vertical stacking occlusion from the default camera.
 */
export function octahedralDomainPositions(radius: number): readonly Vec3[] {
  const raw: readonly Vec3[] = [
    [1, 0, 0],
    [-1, 0, 0],
    [0, 1, 0],
    [0, -1, 0],
    [0, 0, 1],
    [0, 0, -1],
  ];
  // Rotate gently around Y (28°) and X (22°) — orthogonal rotation preserves exact radius R
  const ay = (28 * Math.PI) / 180;
  const ax = (22 * Math.PI) / 180;
  const cy = Math.cos(ay);
  const sy = Math.sin(ay);
  const cx = Math.cos(ax);
  const sx = Math.sin(ax);

  return raw.map(([rx, ry, rz]): Vec3 => {
    const x1 = rx * cy + rz * sy;
    const z1 = -rx * sy + rz * cy;
    const y2 = ry * cx - z1 * sx;
    const z2 = ry * sx + z1 * cx;
    return [x1 * radius, y2 * radius, z2 * radius];
  });
}

/**
 * Tilted 3D Astrolabe Ring positions (Mode A) — 6 equidistant points around an
 * inclined hexagonal plane at radius R from (0,0,0).
 */
export function astrolabeDomainPositions(radius: number, tiltRad = 0.32): readonly Vec3[] {
  const ct = Math.cos(tiltRad);
  const st = Math.sin(tiltRad);
  return Array.from({ length: 6 }, (_, i): Vec3 => {
    const a = (i * Math.PI) / 3 - Math.PI / 6;
    const x = Math.cos(a) * radius;
    const z0 = Math.sin(a) * radius;
    return [x, -z0 * st, z0 * ct];
  });
}

/**
 * Equidistant 3D Fibonacci Sphere distribution for sub-capacity nodes blooming
 * around a focused domain cluster (radius R around center).
 */
export function fibonacciSphereOffsets(count: number, radius: number): readonly Vec3[] {
  if (count <= 0) return [];
  if (count === 1) return [[radius, 0, 0]];
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  return Array.from({ length: count }, (_, i): Vec3 => {
    const y = 1 - (i / (count - 1)) * 2;
    const ringR = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = goldenAngle * i;
    return [Math.cos(theta) * ringR * radius, y * radius, Math.sin(theta) * ringR * radius];
  });
}
