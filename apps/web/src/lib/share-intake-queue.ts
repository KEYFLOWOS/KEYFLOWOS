import Dexie, { type Table } from "dexie";

/**
 * UH-04 (Component C5) — Non-credential local IndexedDB queue for PWA Web Share Target
 * and offline mobile captures (`kf-share-intake`).
 *
 * SECURITY INVARIANT:
 * This database stores ONLY user-shared text, links, and file bytes awaiting ingestion.
 * It NEVER stores Authorization headers, cookies, session tokens, or API secrets.
 */

export const SHARE_INTAKE_DB_NAME = "kf-share-intake";
export const SHARE_INTAKE_STORE_NAME = "captures";

export interface StoredShareFile {
  name: string;
  type: string;
  size: number;
  bytes: ArrayBuffer;
}

export interface QueuedShareCapture {
  id: string;
  title: string;
  text: string;
  url: string;
  sourceApp: string;
  files: StoredShareFile[];
  createdAt: number;
  status: "pending" | "syncing" | "failed";
  lastError?: string | null;
  retryCount: number;
}

class ShareIntakeDatabase extends Dexie {
  captures!: Table<QueuedShareCapture, string>;

  constructor() {
    super(SHARE_INTAKE_DB_NAME);
    this.version(1).stores({
      captures: "id, createdAt, status",
    });
  }
}

let dbInstance: ShareIntakeDatabase | null = null;
const memoryFallback = new Map<string, QueuedShareCapture>();

function hasIndexedDb(): boolean {
  return typeof globalThis !== "undefined" && typeof globalThis.indexedDB !== "undefined";
}

function getDb(): ShareIntakeDatabase | null {
  if (!hasIndexedDb()) return null;
  if (!dbInstance) {
    dbInstance = new ShareIntakeDatabase();
  }
  return dbInstance;
}

export function generateCaptureId(): string {
  if (typeof globalThis !== "undefined" && globalThis.crypto && typeof globalThis.crypto.randomUUID === "function") {
    return globalThis.crypto.randomUUID();
  }
  return `cap_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export async function putShareCapture(capture: QueuedShareCapture): Promise<void> {
  const db = getDb();
  if (!db) {
    memoryFallback.set(capture.id, capture);
    return;
  }
  await db.captures.put(capture);
}

export async function getShareCapture(id: string): Promise<QueuedShareCapture | undefined> {
  const db = getDb();
  if (!db) {
    return memoryFallback.get(id);
  }
  return db.captures.get(id);
}

export async function listShareCaptures(): Promise<QueuedShareCapture[]> {
  const db = getDb();
  if (!db) {
    return Array.from(memoryFallback.values()).sort((a, b) => a.createdAt - b.createdAt);
  }
  return db.captures.orderBy("createdAt").toArray();
}

export async function deleteShareCapture(id: string): Promise<void> {
  const db = getDb();
  if (!db) {
    memoryFallback.delete(id);
    return;
  }
  await db.captures.delete(id);
}

export async function clearShareCaptureMemoryForTests(): Promise<void> {
  memoryFallback.clear();
  const db = getDb();
  if (db) {
    await db.captures.clear();
  }
}

export async function readFileBytes(file: Blob): Promise<ArrayBuffer> {
  if (typeof file.arrayBuffer === "function") {
    return file.arrayBuffer();
  }
  return new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error ?? new Error("Failed to read file bytes"));
    reader.readAsArrayBuffer(file);
  });
}

export async function filesToStoredShareFiles(files: readonly File[]): Promise<StoredShareFile[]> {
  const result: StoredShareFile[] = [];
  for (const file of files) {
    const bytes = await readFileBytes(file);
    result.push({
      name: file.name,
      type: file.type || "application/octet-stream",
      size: file.size || bytes.byteLength,
      bytes,
    });
  }
  return result;
}

export function storedShareFilesToFiles(stored: readonly StoredShareFile[]): File[] {
  return stored.map((f) => new File([f.bytes], f.name, { type: f.type || "application/octet-stream" }));
}

export interface FlushCaptureResult {
  syncedIds: string[];
  failedIds: Array<{ id: string; error: string }>;
}

/**
 * Replays every queued offline share capture idempotently against the provided
 * upload callback (which carries `Idempotency-Key: capture.id`).
 * Completed captures are removed; transient failures stay queued with incremented retryCount.
 */
export async function flushPendingShareCaptures(
  uploader: (capture: QueuedShareCapture) => Promise<{ ok: boolean; error?: string | null; permanentFailure?: boolean }>,
): Promise<FlushCaptureResult> {
  const items = await listShareCaptures();
  const syncedIds: string[] = [];
  const failedIds: Array<{ id: string; error: string }> = [];

  for (const item of items) {
    try {
      await putShareCapture({ ...item, status: "syncing" });
      const res = await uploader(item);
      if (res.ok) {
        await deleteShareCapture(item.id);
        syncedIds.push(item.id);
      } else {
        const errMsg = res.error || "Upload failed";
        await putShareCapture({
          ...item,
          status: "failed",
          lastError: errMsg,
          retryCount: item.retryCount + 1,
        });
        failedIds.push({ id: item.id, error: errMsg });
      }
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : "Network error";
      await putShareCapture({
        ...item,
        status: "failed",
        lastError: errMsg,
        retryCount: item.retryCount + 1,
      });
      failedIds.push({ id: item.id, error: errMsg });
    }
  }

  return { syncedIds, failedIds };
}
