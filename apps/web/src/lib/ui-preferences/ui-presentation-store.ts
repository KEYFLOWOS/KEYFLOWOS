"use client";

import { useSyncExternalStore } from "react";

/**
 * First-class user-preference store for instant OS-wide UI mode switching.
 *
 * Conforms KEYFLOWOS presentation to how each user prefers to navigate and sense
 * the operating system — without changing underlying entity IDs, routes, tenant
 * permissions, or authoritative state (KMGE-009 / UX-009-03).
 */
export type UiNavigationMode =
  | "spatial-360"
  | "spatial-astrolabe"
  | "precision-2d"
  | "voice-first";

export type UiAvatarPresence = "floating-orb" | "docked-pill" | "minimal";

export type UiSymbolicStyle = "sacred-electric" | "neutral-precision";

export interface UiPresentationPreferences {
  version: 1;
  navigationMode: UiNavigationMode;
  avatarPresence: UiAvatarPresence;
  symbolicStyle: UiSymbolicStyle;
}

export const DEFAULT_UI_PREFERENCES: UiPresentationPreferences = {
  version: 1,
  navigationMode: "spatial-360",
  avatarPresence: "floating-orb",
  symbolicStyle: "sacred-electric",
};

const VALID_NAV_MODES = new Set<UiNavigationMode>([
  "spatial-360",
  "spatial-astrolabe",
  "precision-2d",
  "voice-first",
]);

const VALID_PRESENCE = new Set<UiAvatarPresence>([
  "floating-orb",
  "docked-pill",
  "minimal",
]);

const VALID_SYMBOLIC = new Set<UiSymbolicStyle>([
  "sacred-electric",
  "neutral-precision",
]);

const STORAGE_KEY = "kf.ui-presentation.v1";
const CHANGE_EVENT = "kf:ui-presentation-change";

let cachedRaw: string | null | undefined;
let cachedPrefs: UiPresentationPreferences = DEFAULT_UI_PREFERENCES;

export function normalizeUiPreferences(
  partial: Partial<UiPresentationPreferences> | null | undefined,
): UiPresentationPreferences {
  if (!partial || typeof partial !== "object") return DEFAULT_UI_PREFERENCES;
  return {
    version: 1,
    navigationMode:
      typeof partial.navigationMode === "string" &&
      VALID_NAV_MODES.has(partial.navigationMode as UiNavigationMode)
        ? (partial.navigationMode as UiNavigationMode)
        : DEFAULT_UI_PREFERENCES.navigationMode,
    avatarPresence:
      typeof partial.avatarPresence === "string" &&
      VALID_PRESENCE.has(partial.avatarPresence as UiAvatarPresence)
        ? (partial.avatarPresence as UiAvatarPresence)
        : DEFAULT_UI_PREFERENCES.avatarPresence,
    symbolicStyle:
      typeof partial.symbolicStyle === "string" &&
      VALID_SYMBOLIC.has(partial.symbolicStyle as UiSymbolicStyle)
        ? (partial.symbolicStyle as UiSymbolicStyle)
        : DEFAULT_UI_PREFERENCES.symbolicStyle,
  };
}

export function readUiPreferences(): UiPresentationPreferences {
  if (typeof window === "undefined") return DEFAULT_UI_PREFERENCES;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === cachedRaw) return cachedPrefs;
    cachedRaw = raw;
    if (!raw) {
      cachedPrefs = DEFAULT_UI_PREFERENCES;
      return cachedPrefs;
    }
    cachedPrefs = normalizeUiPreferences(JSON.parse(raw) as Partial<UiPresentationPreferences>);
    return cachedPrefs;
  } catch {
    cachedPrefs = DEFAULT_UI_PREFERENCES;
    return cachedPrefs;
  }
}

export function saveUiPreferences(
  patch: Partial<UiPresentationPreferences>,
): { ok: true; prefs: UiPresentationPreferences } | { ok: false; prefs: UiPresentationPreferences; error: string } {
  const next = normalizeUiPreferences({ ...readUiPreferences(), ...patch });
  if (typeof window === "undefined") {
    return { ok: false, prefs: next, error: "Storage unavailable on server." };
  }
  try {
    const serialized = JSON.stringify(next);
    window.localStorage.setItem(STORAGE_KEY, serialized);
    cachedRaw = serialized;
    cachedPrefs = next;
    window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: next }));
    return { ok: true, prefs: next };
  } catch (err) {
    cachedPrefs = next;
    window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: next }));
    return {
      ok: false,
      prefs: next,
      error: err instanceof Error ? err.message : "Failed to persist UI preferences.",
    };
  }
}

export function resetUiPreferences(): UiPresentationPreferences {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage errors.
    }
    cachedRaw = null;
    cachedPrefs = DEFAULT_UI_PREFERENCES;
    window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: DEFAULT_UI_PREFERENCES }));
  }
  return DEFAULT_UI_PREFERENCES;
}

function subscribePrefs(cb: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const onStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY || e.key === null) cb();
  };
  window.addEventListener(CHANGE_EVENT, cb);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(CHANGE_EVENT, cb);
    window.removeEventListener("storage", onStorage);
  };
}

/** Reactive hook for instant OS-wide UI mode switching. */
export function useUiPreferences(): UiPresentationPreferences {
  return useSyncExternalStore(
    subscribePrefs,
    readUiPreferences,
    () => DEFAULT_UI_PREFERENCES,
  );
}
