/* UH-04 (Component C5) — Non-credential PWA Web Share Target (POST multipart/form-data) handler.
 *
 * Loaded by public/sw.js via importScripts('/sw-share-intake.js').
 * Persists ONLY user-shared text, URLs, and bounded file bytes into the dedicated
 * `kf-share-intake` IndexedDB store (`captures`). Never reads or stores request headers,
 * cookies, or Authorization credentials.
 */

const SHARE_INTAKE_DB = 'kf-share-intake';
const SHARE_INTAKE_STORE = 'captures';
const SHARE_MAX_FILES = 10;
const SHARE_MAX_FILE_BYTES = 15 * 1024 * 1024;
const SHARE_MAX_TOTAL_BYTES = 25 * 1024 * 1024;

function kfOpenShareIntakeDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(SHARE_INTAKE_DB, 1);
    req.onerror = () => reject(req.error);
    req.onsuccess = () => resolve(req.result);
    req.onupgradeneeded = (event) => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains(SHARE_INTAKE_STORE)) {
        const store = db.createObjectStore(SHARE_INTAKE_STORE, { keyPath: 'id' });
        store.createIndex('createdAt', 'createdAt', { unique: false });
        store.createIndex('status', 'status', { unique: false });
      }
    };
  });
}

async function kfPutShareCaptureRecord(shareCapture) {
  const db = await kfOpenShareIntakeDB();
  const tx = db.transaction(SHARE_INTAKE_STORE, 'readwrite');
  const shareStore = tx.objectStore(SHARE_INTAKE_STORE);
  shareStore.put(shareCapture);
  return new Promise((resolve, reject) => {
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
}

async function kfHandleShareTargetPost(request) {
  const captureId =
    self.crypto && typeof self.crypto.randomUUID === 'function'
      ? self.crypto.randomUUID()
      : `cap_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;

  try {
    const formData = await request.formData();
    const title = String(formData.get('title') || '').slice(0, 1000);
    const text = String(formData.get('text') || '').slice(0, 50000);
    const sharedUrl = String(formData.get('url') || '').slice(0, 4096);

    const rawEntries = [
      ...formData.getAll('files'),
      ...formData.getAll('media'),
      ...formData.getAll('file'),
    ];
    const files = [];
    let totalBytes = 0;

    for (const item of rawEntries) {
      if (files.length >= SHARE_MAX_FILES) break;
      if (!item || typeof item !== 'object' || typeof item.arrayBuffer !== 'function') continue;
      if (item.size <= 0 || item.size > SHARE_MAX_FILE_BYTES) continue;
      if (totalBytes + item.size > SHARE_MAX_TOTAL_BYTES) continue;
      const bytes = await item.arrayBuffer();
      totalBytes += bytes.byteLength;
      files.push({
        name: String(item.name || 'shared-file').slice(0, 128),
        type: String(item.type || 'application/octet-stream').slice(0, 128),
        size: bytes.byteLength,
        bytes,
      });
    }

    const shareCapture = {
      id: captureId,
      title,
      text,
      url: sharedUrl,
      sourceApp: 'pwa_share_target',
      files,
      createdAt: Date.now(),
      status: 'pending',
      lastError: null,
      retryCount: 0,
    };

    await kfPutShareCaptureRecord(shareCapture);
    return Response.redirect(`/app/share-intake?captureId=${encodeURIComponent(captureId)}`, 303);
  } catch (err) {
    console.error('[SW] share-target capture failed:', err);
    return Response.redirect('/app/share-intake?shareError=capture_failed', 303);
  }
}

self.kfHandleShareTargetPost = kfHandleShareTargetPost;
