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

export type UiSurfaceAtmosphere =
  | "deep-void"
  | "obsidian-glass"
  | "celestial-aurora"
  | "warm-sovereign";

export type UiLayoutDensity = "spacious" | "balanced" | "compact";

export type UiCornerGeometry = "sharp" | "sculpted" | "organic";

export type UiConstellationFocus =
  | "all"
  | "commerce"
  | "crm"
  | "operations"
  | "intelligence"
  | "genome";

export interface UiPresentationPreferences {
  version: 1;
  navigationMode: UiNavigationMode;
  avatarPresence: UiAvatarPresence;
  symbolicStyle: UiSymbolicStyle;
  surfaceAtmosphere: UiSurfaceAtmosphere;
  density: UiLayoutDensity;
  cornerRadius: UiCornerGeometry;
  glassBlur: number;
  accentPrimary: string;
  accentSecondary: string;
  constellationFocus: UiConstellationFocus;
}

export const DEFAULT_UI_PREFERENCES: UiPresentationPreferences = {
  version: 1,
  navigationMode: "spatial-360",
  avatarPresence: "floating-orb",
  symbolicStyle: "sacred-electric",
  surfaceAtmosphere: "deep-void",
  density: "balanced",
  cornerRadius: "sculpted",
  glassBlur: 14,
  accentPrimary: "#f97316",
  accentSecondary: "#14b8a6",
  constellationFocus: "all",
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

const VALID_ATMOSPHERE = new Set<UiSurfaceAtmosphere>([
  "deep-void",
  "obsidian-glass",
  "celestial-aurora",
  "warm-sovereign",
]);

const VALID_DENSITY = new Set<UiLayoutDensity>([
  "spacious",
  "balanced",
  "compact",
]);

const VALID_CORNER = new Set<UiCornerGeometry>([
  "sharp",
  "sculpted",
  "organic",
]);

const VALID_FOCUS = new Set<UiConstellationFocus>([
  "all",
  "commerce",
  "crm",
  "operations",
  "intelligence",
  "genome",
]);

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function clampBlur(v: unknown, fallback: number): number {
  if (typeof v !== "number" || !Number.isFinite(v)) return fallback;
  return Math.max(0, Math.min(24, Math.round(v)));
}

function safeHex(v: unknown, fallback: string): string {
  return typeof v === "string" && HEX_COLOR_RE.test(v.trim()) ? v.trim().toLowerCase() : fallback;
}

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
    surfaceAtmosphere:
      typeof partial.surfaceAtmosphere === "string" &&
      VALID_ATMOSPHERE.has(partial.surfaceAtmosphere as UiSurfaceAtmosphere)
        ? (partial.surfaceAtmosphere as UiSurfaceAtmosphere)
        : DEFAULT_UI_PREFERENCES.surfaceAtmosphere,
    density:
      typeof partial.density === "string" &&
      VALID_DENSITY.has(partial.density as UiLayoutDensity)
        ? (partial.density as UiLayoutDensity)
        : DEFAULT_UI_PREFERENCES.density,
    cornerRadius:
      typeof partial.cornerRadius === "string" &&
      VALID_CORNER.has(partial.cornerRadius as UiCornerGeometry)
        ? (partial.cornerRadius as UiCornerGeometry)
        : DEFAULT_UI_PREFERENCES.cornerRadius,
    glassBlur: clampBlur(partial.glassBlur, DEFAULT_UI_PREFERENCES.glassBlur),
    accentPrimary: safeHex(partial.accentPrimary, DEFAULT_UI_PREFERENCES.accentPrimary),
    accentSecondary: safeHex(partial.accentSecondary, DEFAULT_UI_PREFERENCES.accentSecondary),
    constellationFocus:
      typeof partial.constellationFocus === "string" &&
      VALID_FOCUS.has(partial.constellationFocus as UiConstellationFocus)
        ? (partial.constellationFocus as UiConstellationFocus)
        : DEFAULT_UI_PREFERENCES.constellationFocus,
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
