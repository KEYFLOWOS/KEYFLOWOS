"use client";

import { useSyncExternalStore } from "react";
import {
  DEFAULT_KEY_AVATAR_CONFIG,
  parseKeyAvatarConfigJson,
  saveKeyAvatarConfig,
  type KeyAvatarConfig,
} from "@/lib/key-avatar/key-avatar-config";

/**
 * Multi-Slot Unlimited-Iteration Snapshot Library for `/key-studio`.
 *
 * Lets the user save, name, compare, switch, and roll back unlimited 3D/5D KEY &
 * 360° Constellation design iterations locally with zero redeploys, and export any
 * iteration as a versioned JSON snapshot.
 */
export interface KeySpatialIterationSlot {
  schemaVersion: 1;
  id: string;
  name: string;
  createdAt: string;
  config: KeyAvatarConfig;
}

const SLOTS_STORAGE_KEY = "kf.key-spatial-iterations.v1";
const SLOTS_EVENT = "kf:key-spatial-iterations";
const MAX_SLOTS = 40;

let cachedRaw: string | null | undefined;
let cachedSlots: readonly KeySpatialIterationSlot[] = [];

function normalizeSlots(raw: unknown): readonly KeySpatialIterationSlot[] {
  if (!Array.isArray(raw)) return [];
  const out: KeySpatialIterationSlot[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Partial<KeySpatialIterationSlot>;
    if (typeof rec.id !== "string" || typeof rec.name !== "string") continue;
    const parsedCfg = parseKeyAvatarConfigJson(JSON.stringify(rec.config ?? DEFAULT_KEY_AVATAR_CONFIG));
    if (!parsedCfg.ok) continue;
    out.push({
      schemaVersion: 1,
      id: rec.id.slice(0, 64),
      name: rec.name.trim().slice(0, 60) || "Untitled Iteration",
      createdAt: typeof rec.createdAt === "string" ? rec.createdAt : new Date().toISOString(),
      config: parsedCfg.config,
    });
    if (out.length >= MAX_SLOTS) break;
  }
  return out;
}

export function listSpatialIterations(): readonly KeySpatialIterationSlot[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(SLOTS_STORAGE_KEY);
    if (raw === cachedRaw) return cachedSlots;
    cachedRaw = raw;
    if (!raw) {
      cachedSlots = [];
      return cachedSlots;
    }
    cachedSlots = normalizeSlots(JSON.parse(raw));
    return cachedSlots;
  } catch {
    cachedSlots = [];
    return cachedSlots;
  }
}

function persistSlots(
  next: readonly KeySpatialIterationSlot[],
): { ok: true; slots: readonly KeySpatialIterationSlot[] } | { ok: false; error: string } {
  if (typeof window === "undefined") {
    return { ok: false, error: "Storage unavailable on server." };
  }
  try {
    const serialized = JSON.stringify(next);
    window.localStorage.setItem(SLOTS_STORAGE_KEY, serialized);
    cachedRaw = serialized;
    cachedSlots = next;
    window.dispatchEvent(new CustomEvent(SLOTS_EVENT));
    return { ok: true, slots: next };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to save iteration snapshot.",
    };
  }
}

export function saveSpatialIteration(
  name: string,
  config: KeyAvatarConfig,
): { ok: true; slot: KeySpatialIterationSlot } | { ok: false; error: string } {
  const existing = listSpatialIterations();
  const cleanName = name.trim().slice(0, 60) || `Iteration v${existing.length + 1}`;
  const slot: KeySpatialIterationSlot = {
    schemaVersion: 1,
    id: `iter-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: cleanName,
    createdAt: new Date().toISOString(),
    config,
  };
  const next = [slot, ...existing].slice(0, MAX_SLOTS);
  const res = persistSlots(next);
  if (!res.ok) return res;
  return { ok: true, slot };
}

export function deleteSpatialIteration(id: string): { ok: true } | { ok: false; error: string } {
  const next = listSpatialIterations().filter((s) => s.id !== id);
  const res = persistSlots(next);
  return res.ok ? { ok: true } : res;
}

export function applySpatialIteration(
  id: string,
): { ok: true; slot: KeySpatialIterationSlot } | { ok: false; error: string } {
  const found = listSpatialIterations().find((s) => s.id === id);
  if (!found) return { ok: false, error: "Iteration slot not found." };
  const saved = saveKeyAvatarConfig(found.config);
  if (!saved.ok) return { ok: false, error: saved.error };
  return { ok: true, slot: found };
}

function subscribeSlots(cb: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const onStorage = (e: StorageEvent) => {
    if (e.key === SLOTS_STORAGE_KEY || e.key === null) cb();
  };
  window.addEventListener(SLOTS_EVENT, cb);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(SLOTS_EVENT, cb);
    window.removeEventListener("storage", onStorage);
  };
}

const EMPTY_SLOTS: readonly KeySpatialIterationSlot[] = [];

export function useSpatialIterations(): readonly KeySpatialIterationSlot[] {
  return useSyncExternalStore(
    subscribeSlots,
    listSpatialIterations,
    () => EMPTY_SLOTS,
  );
}
