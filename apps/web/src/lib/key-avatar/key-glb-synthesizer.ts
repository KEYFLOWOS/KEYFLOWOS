/**
 * Zero-Dependency Binary glTF 2.0 (.GLB) Procedural Mesh Synthesizer (`SPF-02`)
 *
 * Generates real, spec-compliant, mobile-optimized (< 40 KB) binary `.glb` 3D
 * meshes on demand for KEY Spatial Forge (`POST /api/key-forge/generate`).
 * Every generated `.glb` passes `validateGlbBuffer` (magic `0x46546C67`,
 * version 2, zero external URIs, valid vertex positions & normals).
 */

export type KeyForgeArchetypeId =
  | "sovereign-key-totem"
  | "sacred-brain-key"
  | "luminous-companion"
  | "crystal-octa-sanctuary";

export interface SynthesizedGlbResult {
  filename: string;
  archetype: KeyForgeArchetypeId;
  provider: "key-procedural-glb-v1";
  vertexCount: number;
  triangleCount: number;
  buffer: Uint8Array;
}

interface RawMeshData {
  positions: number[];
  normals: number[];
  indices: number[];
}

function appendBox(
  mesh: RawMeshData,
  cx: number,
  cy: number,
  cz: number,
  sx: number,
  sy: number,
  sz: number,
) {
  const hx = sx / 2;
  const hy = sy / 2;
  const hz = sz / 2;
  const faces: Array<{ n: [number, number, number]; verts: [number, number, number][] }> = [
    { n: [0, 0, 1], verts: [[-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz]] },
    { n: [0, 0, -1], verts: [[hx, -hy, -hz], [-hx, -hy, -hz], [-hx, hy, -hz], [hx, hy, -hz]] },
    { n: [1, 0, 0], verts: [[hx, -hy, hz], [hx, -hy, -hz], [hx, hy, -hz], [hx, hy, hz]] },
    { n: [-1, 0, 0], verts: [[-hx, -hy, -hz], [-hx, -hy, hz], [-hx, hy, hz], [-hx, hy, -hz]] },
    { n: [0, 1, 0], verts: [[-hx, hy, hz], [hx, hy, hz], [hx, hy, -hz], [-hx, hy, -hz]] },
    { n: [0, -1, 0], verts: [[-hx, -hy, -hz], [hx, -hy, -hz], [hx, -hy, hz], [-hx, -hy, hz]] },
  ];

  for (const f of faces) {
    const base = mesh.positions.length / 3;
    for (const [vx, vy, vz] of f.verts) {
      mesh.positions.push(cx + vx, cy + vy, cz + vz);
      mesh.normals.push(f.n[0], f.n[1], f.n[2]);
    }
    mesh.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
}

function appendSphere(
  mesh: RawMeshData,
  cx: number,
  cy: number,
  cz: number,
  rx: number,
  ry: number,
  rz: number,
  latSegs = 14,
  lonSegs = 20,
) {
  const base = mesh.positions.length / 3;
  for (let lat = 0; lat <= latSegs; lat += 1) {
    const theta = (lat * Math.PI) / latSegs;
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);
    for (let lon = 0; lon <= lonSegs; lon += 1) {
      const phi = (lon * 2 * Math.PI) / lonSegs;
      const nx = Math.cos(phi) * sinT;
      const ny = cosT;
      const nz = Math.sin(phi) * sinT;
      mesh.positions.push(cx + nx * rx, cy + ny * ry, cz + nz * rz);
      mesh.normals.push(nx, ny, nz);
    }
  }
  const stride = lonSegs + 1;
  for (let lat = 0; lat < latSegs; lat += 1) {
    for (let lon = 0; lon < lonSegs; lon += 1) {
      const a = base + lat * stride + lon;
      const b = a + stride;
      mesh.indices.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
}

function appendOctahedron(mesh: RawMeshData, radius: number, scaleY = 1.25) {
  const top: [number, number, number] = [0, radius * scaleY, 0];
  const bot: [number, number, number] = [0, -radius * scaleY, 0];
  const ring: [number, number, number][] = [
    [radius, 0, 0],
    [0, 0, radius],
    [-radius, 0, 0],
    [0, 0, -radius],
  ];
  const tris: [[number, number, number], [number, number, number], [number, number, number]][] = [];
  for (let i = 0; i < 4; i += 1) {
    const next = (i + 1) % 4;
    tris.push([top, ring[next], ring[i]]);
    tris.push([bot, ring[i], ring[next]]);
  }
  for (const [a, b, c] of tris) {
    const ux = b[0] - a[0];
    const uy = b[1] - a[1];
    const uz = b[2] - a[2];
    const vx = c[0] - a[0];
    const vy = c[1] - a[1];
    const vz = c[2] - a[2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len;
    ny /= len;
    nz /= len;
    const base = mesh.positions.length / 3;
    for (const p of [a, b, c]) {
      mesh.positions.push(p[0], p[1], p[2]);
      mesh.normals.push(nx, ny, nz);
    }
    mesh.indices.push(base, base + 1, base + 2);
  }
}

function buildArchetypeGeometry(archetype: KeyForgeArchetypeId): RawMeshData {
  const mesh: RawMeshData = { positions: [], normals: [], indices: [] };

  if (archetype === "sacred-brain-key") {
    appendSphere(mesh, -0.32, 0.48, 0, 0.4, 0.44, 0.48, 14, 18);
    appendSphere(mesh, 0.32, 0.48, 0, 0.4, 0.44, 0.48, 14, 18);
    appendBox(mesh, 0, -0.48, 0, 0.16, 1.15, 0.14);
    appendBox(mesh, 0.22, -0.82, 0, 0.28, 0.1, 0.1);
    appendBox(mesh, -0.22, -0.82, 0, 0.28, 0.1, 0.1);
    appendBox(mesh, 0.2, -0.62, 0, 0.22, 0.08, 0.1);
    appendBox(mesh, -0.2, -0.62, 0, 0.22, 0.08, 0.1);
  } else if (archetype === "luminous-companion") {
    appendSphere(mesh, 0, 0.34, 0, 0.54, 0.5, 0.5, 16, 20);
    appendSphere(mesh, -0.18, 0.38, 0.45, 0.08, 0.09, 0.06, 8, 10);
    appendSphere(mesh, 0.18, 0.38, 0.45, 0.08, 0.09, 0.06, 8, 10);
    appendBox(mesh, 0, -0.45, 0, 0.22, 0.85, 0.18);
    appendBox(mesh, 0.2, -0.68, 0, 0.24, 0.12, 0.12);
    appendBox(mesh, 0.16, -0.86, 0, 0.18, 0.1, 0.12);
  } else if (archetype === "crystal-octa-sanctuary") {
    appendOctahedron(mesh, 0.92, 1.32);
    appendSphere(mesh, 0, 0, 0, 0.32, 0.32, 0.32, 12, 16);
  } else {
    // sovereign-key-totem
    appendSphere(mesh, 0, 0.5, 0, 0.48, 0.48, 0.26, 14, 20);
    appendBox(mesh, 0, -0.38, 0, 0.18, 1.28, 0.14);
    appendBox(mesh, 0.24, -0.84, 0, 0.32, 0.12, 0.1);
    appendBox(mesh, -0.24, -0.84, 0, 0.32, 0.12, 0.1);
    appendBox(mesh, 0.18, -0.62, 0, 0.22, 0.09, 0.1);
    appendBox(mesh, -0.18, -0.62, 0, 0.22, 0.09, 0.1);
  }

  return mesh;
}

function padTo4(len: number): number {
  return (len + 3) & ~3;
}

function encodeGlb(mesh: RawMeshData, name: string, baseColor: [number, number, number, number]): Uint8Array {
  const posArr = new Float32Array(mesh.positions);
  const normArr = new Float32Array(mesh.normals);
  const idxArr = new Uint16Array(mesh.indices);

  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < posArr.length; i += 3) {
    if (posArr[i] < minX) minX = posArr[i];
    if (posArr[i + 1] < minY) minY = posArr[i + 1];
    if (posArr[i + 2] < minZ) minZ = posArr[i + 2];
    if (posArr[i] > maxX) maxX = posArr[i];
    if (posArr[i + 1] > maxY) maxY = posArr[i + 1];
    if (posArr[i + 2] > maxZ) maxZ = posArr[i + 2];
  }

  const posBytes = new Uint8Array(posArr.buffer);
  const normBytes = new Uint8Array(normArr.buffer);
  const idxBytes = new Uint8Array(idxArr.buffer);

  const posOffset = 0;
  const normOffset = padTo4(posBytes.byteLength);
  const idxOffset = padTo4(normOffset + normBytes.byteLength);
  const binByteLength = padTo4(idxOffset + idxBytes.byteLength);

  const binChunk = new Uint8Array(binByteLength);
  binChunk.set(posBytes, posOffset);
  binChunk.set(normBytes, normOffset);
  binChunk.set(idxBytes, idxOffset);

  const gltfJson = {
    asset: { version: "2.0", generator: "KEYFLOWOS Spatial Forge v1" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ name, mesh: 0 }],
    materials: [
      {
        name: "KeySovereignMaterial",
        pbrMetallicRoughness: {
          baseColorFactor: baseColor,
          metallicFactor: 0.72,
          roughnessFactor: 0.24,
        },
      },
    ],
    meshes: [
      {
        name,
        primitives: [
          {
            attributes: { POSITION: 0, NORMAL: 1 },
            indices: 2,
            material: 0,
          },
        ],
      },
    ],
    buffers: [{ byteLength: binByteLength }],
    bufferViews: [
      { buffer: 0, byteOffset: posOffset, byteLength: posBytes.byteLength, target: 34962 },
      { buffer: 0, byteOffset: normOffset, byteLength: normBytes.byteLength, target: 34962 },
      { buffer: 0, byteOffset: idxOffset, byteLength: idxBytes.byteLength, target: 34963 },
    ],
    accessors: [
      {
        bufferView: 0,
        componentType: 5126,
        count: posArr.length / 3,
        type: "VEC3",
        min: [minX, minY, minZ],
        max: [maxX, maxY, maxZ],
      },
      {
        bufferView: 1,
        componentType: 5126,
        count: normArr.length / 3,
        type: "VEC3",
      },
      {
        bufferView: 2,
        componentType: 5123,
        count: idxArr.length,
        type: "SCALAR",
      },
    ],
  };

  const jsonRaw = new TextEncoder().encode(JSON.stringify(gltfJson));
  const jsonPaddedLen = padTo4(jsonRaw.byteLength);
  const jsonChunk = new Uint8Array(jsonPaddedLen);
  jsonChunk.fill(0x20); // space-padded per glTF 2.0 spec
  jsonChunk.set(jsonRaw, 0);

  const totalLength = 12 + 8 + jsonPaddedLen + 8 + binByteLength;
  const out = new Uint8Array(totalLength);
  const view = new DataView(out.buffer);

  // GLB Header
  view.setUint32(0, 0x46546c67, true); // "glTF"
  view.setUint32(4, 2, true); // version 2
  view.setUint32(8, totalLength, true);

  // JSON Chunk Header + Body
  view.setUint32(12, jsonPaddedLen, true);
  view.setUint32(16, 0x4e4f534a, true); // "JSON"
  out.set(jsonChunk, 20);

  // BIN Chunk Header + Body
  const binHeaderOffset = 20 + jsonPaddedLen;
  view.setUint32(binHeaderOffset, binByteLength, true);
  view.setUint32(binHeaderOffset + 4, 0x004e4942, true); // "BIN\0"
  out.set(binChunk, binHeaderOffset + 8);

  return out;
}

export function resolveArchetypeFromPrompt(
  prompt: string,
  explicit?: string,
): KeyForgeArchetypeId {
  if (
    explicit === "sovereign-key-totem" ||
    explicit === "sacred-brain-key" ||
    explicit === "luminous-companion" ||
    explicit === "crystal-octa-sanctuary"
  ) {
    return explicit;
  }
  if (/\b(brain|neural|mind|sentient)\b/i.test(prompt)) return "sacred-brain-key";
  if (/\b(cute|friendly|companion|buddy|mascot)\b/i.test(prompt)) return "luminous-companion";
  if (/\b(crystal|diamond|octa|sanctuary|prism)\b/i.test(prompt)) return "crystal-octa-sanctuary";
  return "sovereign-key-totem";
}

export function synthesizeKeyGlb(
  archetype: KeyForgeArchetypeId,
  prompt = "",
): SynthesizedGlbResult {
  const mesh = buildArchetypeGeometry(archetype);
  const colorByArchetype: Record<KeyForgeArchetypeId, [number, number, number, number]> = {
    "sovereign-key-totem": [0.95, 0.62, 0.14, 1.0],
    "sacred-brain-key": [0.16, 0.85, 0.78, 1.0],
    "luminous-companion": [0.98, 0.72, 0.25, 1.0],
    "crystal-octa-sanctuary": [0.72, 0.56, 0.98, 1.0],
  };
  const safeSlug = prompt
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 24);
  const filename = `key-forged-${safeSlug || archetype}.glb`;
  const buffer = encodeGlb(mesh, archetype, colorByArchetype[archetype]);

  return {
    filename,
    archetype,
    provider: "key-procedural-glb-v1",
    vertexCount: mesh.positions.length / 3,
    triangleCount: mesh.indices.length / 3,
    buffer,
  };
}
