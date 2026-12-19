/**
 * Loop 1 (In-Session Micro-Adaptation): Adaptive UI ranking for ModuleLauncherSheet
 * and quick-action lists using exponential recency decay (14-day half-life).
 */
import { flightRecorder } from "./flight-recorder";

const STORAGE_KEY = "kf_adaptive_module_usage_v1";
const HALF_LIFE_MS = 14 * 24 * 60 * 60 * 1000;

export interface UsageEntry {
  count: number;
  lastUsedMs: number;
}

export type UsageMap = Record<string, UsageEntry>;

export function readUsageMap(): UsageMap {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage?.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as UsageMap) : {};
  } catch (__nfErr) { console.warn(`[adaptive-ranking] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));
    return {};
  }
}

export function recordModuleLaunch(itemId: string, label?: string, nowMs = Date.now()): UsageMap {
  const map = readUsageMap();
  const prev = map[itemId];
  map[itemId] = {
    count: (prev?.count ?? 0) + 1,
    lastUsedMs: nowMs,
  };
  if (typeof window !== "undefined") {
    try {
      window.localStorage?.setItem(STORAGE_KEY, JSON.stringify(map));
    } catch (__nfErr) { console.warn(`[adaptive-ranking] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));
      // Storage quota / private mode: fail silently
    }
  }
  flightRecorder.enqueueEvent({
    eventName: "module.launched",
    module: itemId,
    properties: { itemId, label: label ?? itemId },
  });
  return map;
}

export function scoreUsageEntry(entry: UsageEntry | undefined, nowMs = Date.now()): number {
  if (!entry || entry.count <= 0) return 0;
  const ageMs = Math.max(0, nowMs - entry.lastUsedMs);
  const decay = Math.exp(-(Math.LN2 * ageMs) / HALF_LIFE_MS);
  return Math.log1p(entry.count) * decay;
}

export function rankByAdaptiveUsage<T extends { id: string }>(
  items: T[],
  usageMap: UsageMap,
  nowMs = Date.now(),
): T[] {
  return items
    .map((item, idx) => ({
      item,
      idx,
      score: scoreUsageEntry(usageMap[item.id], nowMs),
    }))
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.idx - b.idx;
    })
    .map((entry) => entry.item);
}
