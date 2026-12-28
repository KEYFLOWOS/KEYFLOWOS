/**
 * Zero-dependency async IndexedDB key-value store with automatic in-memory
 * fallback (for SSR and Safari/mobile Private/Incognito mode).
 *
 * Use this instead of synchronous `localStorage` for any cached lists, drafts,
 * offline queues, or payloads > 5 KB so the mobile UI thread stays unblocked.
 */

const DB_NAME = "keyflowos-client-cache";
const STORE_NAME = "kv";
const DB_VERSION = 1;

const memoryFallback = new Map<string, unknown>();
let dbPromise: Promise<IDBDatabase | null> | null = null;

function logFallback(op: string, err: unknown): void {
  if (typeof console !== "undefined" && typeof console.debug === "function") {
    console.debug(`[indexed-store] ${op} fell back to memory:`, err);
  }
}

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") {
    return Promise.resolve(null);
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch (err) {
      logFallback("openDb", err);
      resolve(null);
    }
  });
  return dbPromise;
}

export async function idbGet<T = unknown>(key: string): Promise<T | undefined> {
  const db = await openDb();
  if (!db) {
    return memoryFallback.get(key) as T | undefined;
  }
  return new Promise<T | undefined>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => resolve(req.result as T | undefined);
      req.onerror = () => resolve(memoryFallback.get(key) as T | undefined);
    } catch (err) {
      logFallback("idbGet", err);
      resolve(memoryFallback.get(key) as T | undefined);
    }
  });
}

export async function idbSet<T = unknown>(key: string, value: T): Promise<void> {
  memoryFallback.set(key, value);
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch (err) {
      logFallback("idbSet", err);
      resolve();
    }
  });
}

export async function idbDelete(key: string): Promise<void> {
  memoryFallback.delete(key);
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch (err) {
      logFallback("idbDelete", err);
      resolve();
    }
  });
}

export async function idbClear(): Promise<void> {
  memoryFallback.clear();
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch (err) {
      logFallback("idbClear", err);
      resolve();
    }
  });
}

/**
 * Requests persistent browser storage so mobile OS storage pressure does not
 * silently evict offline drafts or sync queues.
 */
export async function requestPersistentStorage(): Promise<boolean> {
  if (
    typeof navigator === "undefined" ||
    !navigator.storage ||
    typeof navigator.storage.persist !== "function"
  ) {
    return false;
  }
  try {
    return await navigator.storage.persist();
  } catch (err) {
    logFallback("requestPersistentStorage", err);
    return false;
  }
}
