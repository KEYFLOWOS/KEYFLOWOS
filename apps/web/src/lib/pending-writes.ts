/**
 * FU-PRODUCT-FORM-LEAVE-WHILE-SAVING (Option D, RND-PRODUCT-FORM-LEAVE-WHILE-SAVING §5.2 D).
 *
 * Records only explicitly registered member write operations as fixed operation labels plus
 * UUID resource identifiers (never raw paths, queries, request bodies or responses), scoped
 * to the signed-in member subject and business id in `localStorage`. On the next document
 * load, a short `BroadcastChannel` liveness ping distinguishes writes still running in
 * another live tab from writes cut off when a tab closed or reloaded.
 */

import { tokenSubject } from "./token-subject";

export const PENDING_WRITE_KEY_PREFIX = "kf_pending_write:";
export const PENDING_WRITE_TTL_MS = 10 * 60 * 1000;
export const PENDING_WRITE_LIVENESS_CHANNEL = "kf-pending-write-liveness";
export const PENDING_WRITE_LIVENESS_WAIT_MS = 500;

export type PendingWriteOp =
  | "product.create"
  | "product.update"
  | "product.archive"
  | "product.bulk";

export interface PendingWriteIds {
  businessId: string;
  productId?: string;
}

export interface PendingWriteRecord {
  op: PendingWriteOp;
  ids: PendingWriteIds;
  startedAt: number;
  tab: string;
}

export interface ReportedPendingWrite {
  storageKey: string;
  record: PendingWriteRecord;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SAFE_MEMBER_ID_RE = /^[A-Za-z0-9._-]{1,128}$/;

const PUBLIC_PATH_PREFIXES = ["/pay/", "/book/", "/store/", "/quote/", "/auth/", "/admin/"];

interface OperationMatcher {
  op: PendingWriteOp;
  method: string;
  pattern: RegExp;
}

const UUID_PART = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";

/**
 * Anchored full-path patterns for registered member writes. Captured ids are checked
 * against strict UUID_RE so token-shaped segments can never be stored.
 */
const RECORDED_WRITE_OPERATIONS: readonly OperationMatcher[] = [
  {
    op: "product.create",
    method: "POST",
    pattern: new RegExp(`^/commerce/businesses/(?<businessId>${UUID_PART})/products$`, "i"),
  },
  {
    op: "product.update",
    method: "PATCH",
    pattern: new RegExp(`^/commerce/businesses/(?<businessId>${UUID_PART})/products/(?<productId>${UUID_PART})$`, "i"),
  },
  {
    op: "product.archive",
    method: "DELETE",
    pattern: new RegExp(`^/commerce/businesses/(?<businessId>${UUID_PART})/products/(?<productId>${UUID_PART})$`, "i"),
  },
  {
    op: "product.bulk",
    method: "PATCH",
    pattern: new RegExp(`^/commerce/businesses/(?<businessId>${UUID_PART})/products/bulk$`, "i"),
  },
];

const KNOWN_OPS = new Set<string>(RECORDED_WRITE_OPERATIONS.map((m) => m.op));

let documentTabId: string | null = null;
let livenessChannel: BroadcastChannel | null = null;

function mintUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function getDocumentTabId(): string {
  if (!documentTabId) {
    documentTabId = mintUuid();
  }
  return documentTabId;
}

function isPlainLivenessMessage(
  data: unknown,
  expectedType: "ping" | "alive",
): data is { type: "ping" | "alive"; tab: string } {
  if (!data || typeof data !== "object" || Array.isArray(data)) return false;
  const keys = Object.keys(data);
  if (keys.length !== 2 || !keys.includes("type") || !keys.includes("tab")) return false;
  const rec = data as Record<string, unknown>;
  return rec.type === expectedType && typeof rec.tab === "string" && UUID_RE.test(rec.tab);
}

/**
 * Ensure this document is listening on the liveness channel so another tab pinging our
 * in-memory `documentTabId` receives `{ type: "alive", tab }`.
 */
export function ensurePendingWriteLivenessListener(): void {
  if (typeof window === "undefined" || typeof BroadcastChannel === "undefined") return;
  if (livenessChannel) return;
  const tabId = getDocumentTabId();
  try {
    const channel = new BroadcastChannel(PENDING_WRITE_LIVENESS_CHANNEL);
    channel.addEventListener("message", (event: MessageEvent) => {
      if (!isPlainLivenessMessage(event.data, "ping")) return;
      if (event.data.tab !== tabId) return;
      try {
        channel.postMessage({ type: "alive", tab: tabId });
      } catch {
        // Channel closed between receive and reply.
      }
    });
    livenessChannel = channel;
  } catch {
    // BroadcastChannel unavailable in this context.
  }
}

function currentMemberId(): string | null {
  if (typeof window === "undefined") return null;
  try {
    // Admin sessions use a separate credential and never record/read member pending writes.
    const adminToken = window.localStorage?.getItem("kf_admin_token");
    if (adminToken) return null;
    const token = window.localStorage?.getItem("kf_token");
    const sub = tokenSubject(token);
    if (!sub || !SAFE_MEMBER_ID_RE.test(sub)) return null;
    return sub;
  } catch {
    return null;
  }
}

function isPublicPage(): boolean {
  if (typeof window === "undefined") return false;
  const pathname = window.location?.pathname ?? "";
  return PUBLIC_PATH_PREFIXES.some((prefix) => pathname === prefix.slice(0, -1) || pathname.startsWith(prefix));
}

const HEX_CHARS = "0123456789abcdef";

/**
 * Validate a strict UUID and reconstruct its canonical lowercase form from parsed hex
 * nibbles so no raw characters from the request path can ever propagate into storage.
 */
function canonicalizeUuid(raw: string | undefined): string | null {
  if (!raw || !UUID_RE.test(raw)) return null;
  let out = "";
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (ch === "-") {
      out += "-";
      continue;
    }
    const nibble = Number.parseInt(ch, 16);
    if (!Number.isInteger(nibble) || nibble < 0 || nibble > 15) return null;
    out += HEX_CHARS[nibble];
  }
  return out;
}

function matchRegisteredOperation(method: string, path: string): { op: PendingWriteOp; ids: PendingWriteIds } | null {
  // Reject any path containing query or fragment — full path must match anchored pattern.
  if (!path || path.includes("?") || path.includes("#")) return null;
  const upperMethod = method.toUpperCase();
  for (const matcher of RECORDED_WRITE_OPERATIONS) {
    if (matcher.method !== upperMethod) continue;
    const match = matcher.pattern.exec(path);
    if (!match || !match.groups) continue;
    const businessId = canonicalizeUuid(match.groups.businessId);
    if (!businessId) return null;
    const rawProductId = match.groups.productId;
    if (rawProductId !== undefined) {
      const productId = canonicalizeUuid(rawProductId);
      if (!productId) return null;
      return {
        op: matcher.op,
        ids: { businessId, productId },
      };
    }
    return {
      op: matcher.op,
      ids: { businessId },
    };
  }
  return null;
}

/**
 * Record an allow-listed member write before sending. Returns an idempotent `clear()`
 * callback that deletes the entry when the write settles. For any non-matching route,
 * public page, missing member subject, or admin session, returns a no-op without touching
 * storage.
 */
export function recordPendingWrite(method: string, path: string): () => void {
  const noop = () => {};
  if (typeof window === "undefined") return noop;
  if (isPublicPage()) return noop;
  const memberId = currentMemberId();
  if (!memberId) return noop;
  const matched = matchRegisteredOperation(method, path);
  if (!matched) return noop;

  const tab = getDocumentTabId();
  ensurePendingWriteLivenessListener();

  const entryId = mintUuid();
  const storageKey = `${PENDING_WRITE_KEY_PREFIX}${memberId}:${matched.ids.businessId}:${entryId}`;
  const record: PendingWriteRecord = {
    op: matched.op,
    ids: matched.ids,
    startedAt: Date.now(),
    tab,
  };

  try {
    window.localStorage.setItem(storageKey, JSON.stringify(record));
  } catch {
    return noop;
  }

  let cleared = false;
  return () => {
    if (cleared) return;
    cleared = true;
    try {
      window.localStorage.removeItem(storageKey);
    } catch {
      // Storage unavailable.
    }
  };
}

function parseStorageKey(key: string): { memberId: string; businessId: string; entryId: string } | null {
  if (!key.startsWith(PENDING_WRITE_KEY_PREFIX)) return null;
  const rest = key.slice(PENDING_WRITE_KEY_PREFIX.length);
  const parts = rest.split(":");
  if (parts.length !== 3) return null;
  const [memberId, businessId, entryId] = parts;
  if (!SAFE_MEMBER_ID_RE.test(memberId) || !UUID_RE.test(businessId) || !UUID_RE.test(entryId)) {
    return null;
  }
  return { memberId, businessId, entryId };
}

function parsePendingWriteRecord(raw: string | null, expectedBusinessId: string): PendingWriteRecord | null {
  if (!raw) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
  const obj = parsed as Record<string, unknown>;
  if (typeof obj.op !== "string" || !KNOWN_OPS.has(obj.op)) return null;
  if (typeof obj.startedAt !== "number" || !Number.isFinite(obj.startedAt)) return null;
  if (typeof obj.tab !== "string" || !UUID_RE.test(obj.tab)) return null;
  if (!obj.ids || typeof obj.ids !== "object" || Array.isArray(obj.ids)) return null;
  const idsObj = obj.ids as Record<string, unknown>;
  if (typeof idsObj.businessId !== "string" || !UUID_RE.test(idsObj.businessId)) return null;
  if (idsObj.businessId.toLowerCase() !== expectedBusinessId.toLowerCase()) return null;
  if (idsObj.productId !== undefined && (typeof idsObj.productId !== "string" || !UUID_RE.test(idsObj.productId))) {
    return null;
  }
  const now = Date.now();
  if (now - obj.startedAt > PENDING_WRITE_TTL_MS || obj.startedAt > now + 60_000) {
    return null;
  }
  return {
    op: obj.op as PendingWriteOp,
    ids: idsObj.productId
      ? { businessId: idsObj.businessId, productId: idsObj.productId }
      : { businessId: idsObj.businessId },
    startedAt: obj.startedAt,
    tab: obj.tab,
  };
}

/**
 * Inspect `localStorage` for pending writes belonging to the current member and `businessId`
 * whose owning tab is no longer alive. Malformed, expired, or out-of-scope entries are
 * dropped unread and deleted. Live entries in other tabs are left untouched in storage.
 */
export async function checkPendingWrites(businessId: string): Promise<ReportedPendingWrite[]> {
  if (typeof window === "undefined") return [];
  const memberId = currentMemberId();
  if (!memberId || !UUID_RE.test(businessId)) {
    // Still drop any malformed/expired or foreign entries when no valid member scope exists?
    // When admin or unsigned-in, drop nothing for an unauthenticated reader unless scoped.
    return [];
  }

  const ownTab = getDocumentTabId();
  ensurePendingWriteLivenessListener();

  const keys: string[] = [];
  try {
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const k = window.localStorage.key(i);
      if (k?.startsWith(PENDING_WRITE_KEY_PREFIX)) keys.push(k);
    }
  } catch {
    return [];
  }

  const candidates: ReportedPendingWrite[] = [];
  for (const key of keys) {
    const parsedKey = parseStorageKey(key);
    if (
      !parsedKey ||
      parsedKey.memberId !== memberId ||
      parsedKey.businessId.toLowerCase() !== businessId.toLowerCase()
    ) {
      try {
        window.localStorage.removeItem(key);
      } catch {
        // ignore
      }
      continue;
    }

    let raw: string | null = null;
    try {
      raw = window.localStorage.getItem(key);
    } catch {
      continue;
    }

    const record = parsePendingWriteRecord(raw, businessId);
    if (!record) {
      try {
        window.localStorage.removeItem(key);
      } catch {
        // ignore
      }
      continue;
    }

    // Own tab's still-running write: leave alone.
    if (record.tab === ownTab) continue;

    candidates.push({ storageKey: key, record });
  }

  if (candidates.length === 0) return [];

  // If BroadcastChannel is absent, report all foreign-tab candidates immediately.
  if (typeof BroadcastChannel === "undefined") {
    return candidates;
  }

  const tabsToPing = new Set(candidates.map((c) => c.record.tab));
  const aliveTabs = new Set<string>();

  await new Promise<void>((resolve) => {
    let probe: BroadcastChannel | null = null;
    try {
      probe = new BroadcastChannel(PENDING_WRITE_LIVENESS_CHANNEL);
    } catch {
      resolve();
      return;
    }

    const onMessage = (event: MessageEvent) => {
      if (!isPlainLivenessMessage(event.data, "alive")) return;
      if (tabsToPing.has(event.data.tab)) {
        aliveTabs.add(event.data.tab);
      }
    };

    probe.addEventListener("message", onMessage);
    for (const tab of tabsToPing) {
      try {
        probe.postMessage({ type: "ping", tab });
      } catch {
        // ignore
      }
    }

    setTimeout(() => {
      try {
        probe?.removeEventListener("message", onMessage);
        probe?.close();
      } catch {
        // ignore
      }
      resolve();
    }, PENDING_WRITE_LIVENESS_WAIT_MS);
  });

  // Alive entries are neither reported nor removed from storage.
  return candidates.filter((c) => !aliveTabs.has(c.record.tab));
}

/** Delete reported pending-write keys after the member dismisses the notice. */
export function dismissPendingWrites(entries: readonly ReportedPendingWrite[]): void {
  if (typeof window === "undefined") return;
  for (const entry of entries) {
    try {
      window.localStorage.removeItem(entry.storageKey);
    } catch {
      // ignore
    }
  }
}

/**
 * Remove every pending-write key from both `localStorage` and `sessionStorage`.
 * Called on sign-out, admin clear, and business switch (SEC-PFL-2). Never throws.
 */
export function purgePendingWrites(): void {
  if (typeof window === "undefined") return;
  for (const store of [window.localStorage, window.sessionStorage]) {
    try {
      const keys: string[] = [];
      for (let i = 0; i < store.length; i += 1) {
        const key = store.key(i);
        if (key?.startsWith(PENDING_WRITE_KEY_PREFIX)) keys.push(key);
      }
      for (const key of keys) store.removeItem(key);
    } catch {
      // Storage unavailable (private mode, blocked).
    }
  }
}

/**
 * Format the plain-text notice for interrupted writes. A product name is included ONLY
 * when looked up from the current, scoped product list (never from stored data).
 */
export function formatPendingWriteNotice(
  entries: readonly ReportedPendingWrite[],
  productsById?: ReadonlyMap<string, string>,
): string {
  if (entries.length === 1) {
    const productId = entries[0].record.ids.productId;
    const productName = productId ? productsById?.get(productId) : undefined;
    if (productName) {
      return `A change you made to "${productName}" just before leaving may not have been saved. Check it before you continue.`;
    }
  }
  return "A change you made just before leaving may not have been saved. Check it before you continue.";
}
