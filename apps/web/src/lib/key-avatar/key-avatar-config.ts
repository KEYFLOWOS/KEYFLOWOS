"use client";

import { useSyncExternalStore } from "react";
import type { LatticeMood } from "@/components/ui/key-lattice-field";

/**
 * Portable, JSON-serializable configuration layer for the 3D/5D KEY Spirit Orb.
 *
 * Designed as a decoupled customization layer so every geometric shell, material,
 * bloom curve, orbital, and animation parameter can be tuned live at runtime
 * (via `/key-studio` or future Workspace Settings) with zero rebuilds or redeploys.
 */
export interface KeyAvatarPaletteConfig {
  primary: string;
  secondary: string;
  core: string;
  ivory: string;
  dome: string;
}

export interface KeyAvatarDomeConfig {
  enabled: boolean;
  radius: number;
  petalCount: number;
  petalRadius: number;
  petalOffset: number;
  domeOpacity: number;
  petalOpacity: number;
  meridianOpacity: number;
  rotationSpeed: number;
}

export interface KeyAvatarPenteractConfig {
  enabled: boolean;
  scale: number;
  strutRadius: number;
  bridgeStrutRadius: number;
  nodeRadius: number;
  foldSpeed: number;
  innerEmissive: number;
  bridgeEmissive: number;
  show5thDimBridges: boolean;
}

export interface KeyAvatarPortalConfig {
  enabled: boolean;
  scale: number;
  haloRadius: number;
  haloIntensity: number;
  rimIntensity: number;
  voidColor: string;
}

export interface KeyAvatarOrbitalsConfig {
  enabled: boolean;
  count: number;
  radius: number;
  tubeRadius: number;
  orbitSpeed: number;
  sentinelRadius: number;
  haloRadius: number;
  showHalos: boolean;
}

export interface KeyAvatarStageConfig {
  pedestalEnabled: boolean;
  pedestalY: number;
  hoverAmplitude: number;
  bloomIntensity: number;
  bloomThreshold: number;
  cameraDistance: number;
  fov: number;
  explodeSpread: number;
}

export interface KeyAvatarConfig {
  version: 1;
  presetId: string;
  useCustomPalette: boolean;
  palette: KeyAvatarPaletteConfig;
  dome: KeyAvatarDomeConfig;
  penteract: KeyAvatarPenteractConfig;
  portal: KeyAvatarPortalConfig;
  orbitals: KeyAvatarOrbitalsConfig;
  stage: KeyAvatarStageConfig;
}

export const MOOD_PALETTES: Record<LatticeMood, KeyAvatarPaletteConfig> = {
  amber: {
    primary: "#ff8c24",
    secondary: "#14e6cc",
    core: "#ffe27a",
    ivory: "#fff9e6",
    dome: "#ffd899",
  },
  teal: {
    primary: "#14e6cc",
    secondary: "#38bdf8",
    core: "#a5f3fc",
    ivory: "#ecfeff",
    dome: "#99f6e4",
  },
  violet: {
    primary: "#a78bfa",
    secondary: "#ff8c24",
    core: "#e9d5ff",
    ivory: "#faf5ff",
    dome: "#ddd6fe",
  },
  emerald: {
    primary: "#34d399",
    secondary: "#14e6cc",
    core: "#a7f3d0",
    ivory: "#ecfdf5",
    dome: "#bbf7d0",
  },
  rose: {
    primary: "#fb7185",
    secondary: "#ff8c24",
    core: "#fecdd3",
    ivory: "#fff1f2",
    dome: "#ffe4e6",
  },
};

export const DEFAULT_KEY_AVATAR_CONFIG: KeyAvatarConfig = {
  version: 1,
  presetId: "meru-canonical",
  useCustomPalette: false,
  palette: { ...MOOD_PALETTES.amber },
  dome: {
    enabled: true,
    radius: 1.96,
    petalCount: 6,
    petalRadius: 1.0,
    petalOffset: 0.96,
    domeOpacity: 0.56,
    petalOpacity: 0.34,
    meridianOpacity: 0.34,
    rotationSpeed: 0.08,
  },
  penteract: {
    enabled: true,
    scale: 0.72,
    strutRadius: 0.01,
    bridgeStrutRadius: 0.0075,
    nodeRadius: 0.022,
    foldSpeed: 0.34,
    innerEmissive: 1.35,
    bridgeEmissive: 1.15,
    show5thDimBridges: true,
  },
  portal: {
    enabled: true,
    scale: 1.0,
    haloRadius: 0.36,
    haloIntensity: 1.45,
    rimIntensity: 1.5,
    voidColor: "#050302",
  },
  orbitals: {
    enabled: true,
    count: 3,
    radius: 1.46,
    tubeRadius: 0.016,
    orbitSpeed: 1.0,
    sentinelRadius: 0.095,
    haloRadius: 0.165,
    showHalos: true,
  },
  stage: {
    pedestalEnabled: true,
    pedestalY: -2.18,
    hoverAmplitude: 0.09,
    bloomIntensity: 0.46,
    bloomThreshold: 1.12,
    cameraDistance: 6.2,
    fov: 44,
    explodeSpread: 1.0,
  },
};

export interface KeyAvatarPreset {
  id: string;
  name: string;
  tagline: string;
  config: KeyAvatarConfig;
}

export const KEY_AVATAR_PRESETS: readonly KeyAvatarPreset[] = [
  {
    id: "meru-canonical",
    name: "Meru Canonical",
    tagline: "Seed of Life Dome · 5D Penteract · Keyhole Portal · 3 Orbitals",
    config: DEFAULT_KEY_AVATAR_CONFIG,
  },
  {
    id: "crystal-cathedral",
    name: "Crystal Cathedral",
    tagline: "Crisp ultra-clear dome with magnified 5D Penteract & vivid keyhole",
    config: {
      ...DEFAULT_KEY_AVATAR_CONFIG,
      presetId: "crystal-cathedral",
      dome: {
        ...DEFAULT_KEY_AVATAR_CONFIG.dome,
        domeOpacity: 0.42,
        petalOpacity: 0.24,
        meridianOpacity: 0.46,
      },
      penteract: {
        ...DEFAULT_KEY_AVATAR_CONFIG.penteract,
        scale: 0.84,
        strutRadius: 0.012,
        innerEmissive: 1.55,
      },
      portal: {
        ...DEFAULT_KEY_AVATAR_CONFIG.portal,
        scale: 1.15,
        rimIntensity: 1.8,
      },
      stage: {
        ...DEFAULT_KEY_AVATAR_CONFIG.stage,
        bloomIntensity: 0.38,
        bloomThreshold: 1.2,
      },
    },
  },
  {
    id: "astral-teal",
    name: "Astral Teal",
    tagline: "Bioluminescent cyan/gold quantum lattice with 4 orbitals",
    config: {
      ...DEFAULT_KEY_AVATAR_CONFIG,
      presetId: "astral-teal",
      useCustomPalette: true,
      palette: {
        primary: "#14e6cc",
        secondary: "#38bdf8",
        core: "#fde047",
        ivory: "#f0fdfa",
        dome: "#5eead4",
      },
      orbitals: {
        ...DEFAULT_KEY_AVATAR_CONFIG.orbitals,
        count: 4,
        orbitSpeed: 1.25,
      },
    },
  },
  {
    id: "sovereign-violet",
    name: "Sovereign Violet",
    tagline: "Royal ultraviolet & molten gold dome with slower hypnotic 5D fold",
    config: {
      ...DEFAULT_KEY_AVATAR_CONFIG,
      presetId: "sovereign-violet",
      useCustomPalette: true,
      palette: {
        primary: "#c084fc",
        secondary: "#f97316",
        core: "#fef08a",
        ivory: "#faf5ff",
        dome: "#d8b4fe",
      },
      penteract: {
        ...DEFAULT_KEY_AVATAR_CONFIG.penteract,
        foldSpeed: 0.22,
      },
      stage: {
        ...DEFAULT_KEY_AVATAR_CONFIG.stage,
        bloomIntensity: 0.58,
      },
    },
  },
];

const STORAGE_KEY = "kf.key-avatar-config.v1";
const CHANGE_EVENT = "kf:key-avatar-config";

let cachedRaw: string | null | undefined;
let cachedConfig: KeyAvatarConfig = DEFAULT_KEY_AVATAR_CONFIG;

function mergeConfig(partial: Partial<KeyAvatarConfig> | null | undefined): KeyAvatarConfig {
  if (!partial || typeof partial !== "object") return DEFAULT_KEY_AVATAR_CONFIG;
  return {
    version: 1,
    presetId: typeof partial.presetId === "string" ? partial.presetId : DEFAULT_KEY_AVATAR_CONFIG.presetId,
    useCustomPalette: Boolean(partial.useCustomPalette),
    palette: { ...DEFAULT_KEY_AVATAR_CONFIG.palette, ...(partial.palette ?? {}) },
    dome: { ...DEFAULT_KEY_AVATAR_CONFIG.dome, ...(partial.dome ?? {}) },
    penteract: { ...DEFAULT_KEY_AVATAR_CONFIG.penteract, ...(partial.penteract ?? {}) },
    portal: { ...DEFAULT_KEY_AVATAR_CONFIG.portal, ...(partial.portal ?? {}) },
    orbitals: { ...DEFAULT_KEY_AVATAR_CONFIG.orbitals, ...(partial.orbitals ?? {}) },
    stage: { ...DEFAULT_KEY_AVATAR_CONFIG.stage, ...(partial.stage ?? {}) },
  };
}

export function readKeyAvatarConfig(): KeyAvatarConfig {
  if (typeof window === "undefined") return DEFAULT_KEY_AVATAR_CONFIG;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === cachedRaw) return cachedConfig;
    cachedRaw = raw;
    if (!raw) {
      cachedConfig = DEFAULT_KEY_AVATAR_CONFIG;
      return cachedConfig;
    }
    const parsed = JSON.parse(raw) as Partial<KeyAvatarConfig>;
    cachedConfig = mergeConfig(parsed);
    return cachedConfig;
  } catch {
    cachedConfig = DEFAULT_KEY_AVATAR_CONFIG;
    return cachedConfig;
  }
}

export function saveKeyAvatarConfig(next: KeyAvatarConfig): void {
  if (typeof window === "undefined") return;
  try {
    const normalized = mergeConfig(next);
    const serialized = JSON.stringify(normalized);
    window.localStorage.setItem(STORAGE_KEY, serialized);
    cachedRaw = serialized;
    cachedConfig = normalized;
    window.dispatchEvent(new CustomEvent(CHANGE_EVENT));
  } catch {
    // Ignore quota or storage restriction errors.
  }
}

export function resetKeyAvatarConfig(): KeyAvatarConfig {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage errors.
    }
    cachedRaw = null;
    cachedConfig = DEFAULT_KEY_AVATAR_CONFIG;
    window.dispatchEvent(new CustomEvent(CHANGE_EVENT));
  }
  return DEFAULT_KEY_AVATAR_CONFIG;
}

export function parseKeyAvatarConfigJson(jsonText: string): { ok: true; config: KeyAvatarConfig } | { ok: false; error: string } {
  try {
    const parsed = JSON.parse(jsonText) as Partial<KeyAvatarConfig>;
    if (!parsed || typeof parsed !== "object") {
      return { ok: false, error: "JSON must be an object." };
    }
    return { ok: true, config: mergeConfig(parsed) };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Invalid JSON" };
  }
}

function subscribeConfig(cb: () => void): () => void {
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

/**
 * Live-reactive hook reading the active KeyAvatarConfig layer.
 * Any edit in `/key-studio` updates every live KEY orb across the app immediately.
 */
export function useKeyAvatarConfig(override?: KeyAvatarConfig): KeyAvatarConfig {
  const stored = useSyncExternalStore(
    subscribeConfig,
    readKeyAvatarConfig,
    () => DEFAULT_KEY_AVATAR_CONFIG,
  );
  return override ?? stored;
}
