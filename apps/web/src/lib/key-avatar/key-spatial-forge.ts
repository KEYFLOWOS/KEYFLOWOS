"use client";

/**
 * KEY Spatial Forge — Client-Side GLB Security Validator & IndexedDB Asset Store (SPF-01).
 *
 * Enforces Constitutional security & mobile performance guardrails on every `.glb`
 * entering KEYFLOWOS (whether from local upload or AI Image-to-3D providers):
 *  - Binary magic-byte check: `0x46546C67` ("glTF"), version === 2
 *  - Strict zero-SSRF JSON chunk audit: rejects any external URI (`http:`, `https:`, `file:`, `//`)
 *  - Size guardrails: hard ceiling 10 MB, mobile-optimal warning threshold 2 MB
 *  - Persistent IndexedDB storage so binary `.glb` assets survive reloads without hitting localStorage limits
 */

export const GLB_MAGIC = 0x46546c67; // "glTF" little-endian
export const GLB_JSON_CHUNK_TYPE = 0x4e4f534a; // "JSON" little-endian
export const MAX_GLB_BYTES = 10 * 1024 * 1024; // 10 MB hard ceiling
export const MOBILE_OPTIMAL_GLB_BYTES = 2 * 1024 * 1024; // 2 MB mobile 60fps target

export interface GlbValidationSuccess {
  ok: true;
  byteLength: number;
  mobileOptimal: boolean;
  meshCount: number;
  materialCount: number;
  warning?: string;
}

export interface GlbValidationFailure {
  ok: false;
  error: string;
}

export type GlbValidationResult = GlbValidationSuccess | GlbValidationFailure;

const FORBIDDEN_URI_RE = /^(?:https?:|file:|ftp:|\/\/)/i;

function scanForForbiddenUris(node: unknown): string | null {
  if (!node || typeof node !== "object") return null;
  if (Array.isArray(node)) {
    for (const item of node) {
      const hit = scanForForbiddenUris(item);
      if (hit) return hit;
    }
    return null;
  }
  const rec = node as Record<string, unknown>;
  if (typeof rec.uri === "string" && FORBIDDEN_URI_RE.test(rec.uri.trim())) {
    return rec.uri.trim();
  }
  for (const val of Object.values(rec)) {
    const hit = scanForForbiddenUris(val);
    if (hit) return hit;
  }
  return null;
}

/**
 * Pure, deterministic GLB binary + JSON-chunk security validator.
 */
export function validateGlbBuffer(buffer: ArrayBuffer): GlbValidationResult {
  if (buffer.byteLength < 20) {
    return { ok: false, error: "File is too small to be a valid binary glTF (.glb) asset." };
  }
  if (buffer.byteLength > MAX_GLB_BYTES) {
    return {
      ok: false,
      error: `GLB exceeds the 10 MB safety ceiling (${(buffer.byteLength / (1024 * 1024)).toFixed(2)} MB). Optimize with gltf-transform + Meshopt first.`,
    };
  }

  const view = new DataView(buffer);
  const magic = view.getUint32(0, true);
  if (magic !== GLB_MAGIC) {
    return { ok: false, error: "Invalid file signature: missing glTF binary header (0x46546C67)." };
  }

  const version = view.getUint32(4, true);
  if (version !== 2) {
    return { ok: false, error: `Unsupported glTF version ${version}. Only glTF 2.0 (.glb) is permitted.` };
  }

  const declaredLength = view.getUint32(8, true);
  if (declaredLength > buffer.byteLength) {
    return { ok: false, error: "Corrupted or truncated GLB file (declared length exceeds actual bytes)." };
  }

  const chunk0Length = view.getUint32(12, true);
  const chunk0Type = view.getUint32(16, true);
  if (chunk0Type !== GLB_JSON_CHUNK_TYPE || 20 + chunk0Length > buffer.byteLength) {
    return { ok: false, error: "Invalid GLB structure: first chunk must be a well-formed JSON chunk." };
  }

  let jsonDoc: Record<string, unknown>;
  try {
    const jsonBytes = new Uint8Array(buffer, 20, chunk0Length);
    const jsonText = new TextDecoder("utf-8").decode(jsonBytes).replace(/\0+$/, "");
    jsonDoc = JSON.parse(jsonText) as Record<string, unknown>;
  } catch {
    return { ok: false, error: "Failed to parse embedded glTF JSON metadata chunk." };
  }

  const forbiddenUri = scanForForbiddenUris(jsonDoc);
  if (forbiddenUri) {
    return {
      ok: false,
      error: `Blocked external URI inside GLB ("${forbiddenUri.slice(0, 64)}"). Only self-contained binary GLB assets are allowed.`,
    };
  }

  const meshCount = Array.isArray(jsonDoc.meshes) ? jsonDoc.meshes.length : 0;
  const materialCount = Array.isArray(jsonDoc.materials) ? jsonDoc.materials.length : 0;
  const mobileOptimal = buffer.byteLength <= MOBILE_OPTIMAL_GLB_BYTES;

  return {
    ok: true,
    byteLength: buffer.byteLength,
    mobileOptimal,
    meshCount,
    materialCount,
    warning: mobileOptimal
      ? undefined
      : `Asset is ${(buffer.byteLength / (1024 * 1024)).toFixed(2)} MB (above the 2 MB mobile 60fps target). Consider Meshopt + WebP compression.`,
  };
}

export interface StoredSpatialMeshMeta {
  id: string;
  name: string;
  byteLength: number;
  meshCount: number;
  materialCount: number;
  mobileOptimal: boolean;
  createdAt: string;
}

const DB_NAME = "kf_spatial_forge_v1";
const STORE_NAME = "meshes";
const FORGE_EVENT = "kf:spatial-forge-assets";

function openForgeDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined" || !("indexedDB" in window)) {
      reject(new Error("IndexedDB unavailable."));
      return;
    }
    const req = window.indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("Failed to open Spatial Forge IndexedDB."));
  });
}

interface StoredSpatialMeshRecord extends StoredSpatialMeshMeta {
  buffer: ArrayBuffer;
}

export async function saveSpatialMeshGlb(
  name: string,
  buffer: ArrayBuffer,
): Promise<{ ok: true; meta: StoredSpatialMeshMeta; warning?: string } | { ok: false; error: string }> {
  const check = validateGlbBuffer(buffer);
  if (!check.ok) return check;

  const id = `mesh_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const record: StoredSpatialMeshRecord = {
    id,
    name: name.trim().slice(0, 64) || "Custom 3D Model.glb",
    byteLength: check.byteLength,
    meshCount: check.meshCount,
    materialCount: check.materialCount,
    mobileOptimal: check.mobileOptimal,
    createdAt: new Date().toISOString(),
    buffer,
  };

  try {
    const db = await openForgeDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Failed to store GLB in IndexedDB."));
    });
    db.close();
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent(FORGE_EVENT));
    }
    const { buffer: _omitted, ...meta } = record;
    void _omitted;
    return { ok: true, meta, warning: check.warning };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Failed to save GLB asset." };
  }
}

export async function listSpatialMeshes(): Promise<StoredSpatialMeshMeta[]> {
  try {
    const db = await openForgeDb();
    const rows = await new Promise<StoredSpatialMeshRecord[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as StoredSpatialMeshRecord[]) ?? []);
      req.onerror = () => reject(req.error ?? new Error("Failed to read Spatial Forge assets."));
    });
    db.close();
    return rows
      .map(({ buffer: _b, ...meta }) => {
        void _b;
        return meta;
      })
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  } catch {
    return [];
  }
}

export async function readSpatialMeshBuffer(id: string): Promise<ArrayBuffer | null> {
  try {
    const db = await openForgeDb();
    const row = await new Promise<StoredSpatialMeshRecord | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => resolve(req.result as StoredSpatialMeshRecord | undefined);
      req.onerror = () => reject(req.error ?? new Error("Failed to read GLB buffer."));
    });
    db.close();
    return row?.buffer ?? null;
  } catch {
    return null;
  }
}

export async function deleteSpatialMesh(id: string): Promise<void> {
  try {
    const db = await openForgeDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Failed to delete GLB asset."));
    });
    db.close();
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent(FORGE_EVENT));
    }
  } catch {
    // Ignore storage cleanup errors.
  }
}

export function subscribeSpatialForgeAssets(cb: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(FORGE_EVENT, cb);
  return () => window.removeEventListener(FORGE_EVENT, cb);
}
