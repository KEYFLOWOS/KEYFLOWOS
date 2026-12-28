"use client";

import { useSyncExternalStore } from "react";
import {
  DEFAULT_KEY_WARDROBE,
  OBSIDIAN_VOID_KEYHOLE_WARDROBE,
  normalizeKeyAvatarWardrobe,
  type KeyAvatarWardrobeConfig,
} from "./key-avatar-wardrobe";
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

export interface KeyAvatarConstellationConfig {
  domainRadius: number;
  subBloomRadius: number;
  arcBowOut: number;
  arcPulseSpeed: number;
  wireframeOpacity: number;
}

export type KeyAvatarRenderStyle =
  | "obsidian-void-keyhole"
  | "custom-glb-hybrid"
  | "sentient-brain-key-lotus"
  | "celestial-5d-majesty"
  | "omniscient-eye-keyhole"
  | "crystal-geodesic-rift"
  | "sigil-diamond-seal"
  | "geodesic-rift"
  | "pure-wave-rift"
  | "singularity-door"
  | "electric-lotus"
  | "sri-meru-yantra"
  | "vector-equilibrium-64"
  | "metatron-platonic"
  | "biophysical-genome"
  | "celestial-astrolabe";

export type KeyForgeMaterialMode = "pbr" | "holo-rim" | "crystal";
export type KeyForgeAuraWrapper = "none" | "lotus" | "tesseract-dome" | "celestial-stars";

export interface KeyAvatarForgeConfig {
  assetId: string | null;
  materialMode: KeyForgeMaterialMode;
  auraWrapper: KeyForgeAuraWrapper;
  modelScale: number;
  autoSpinSpeed: number;
}

export interface KeyAvatarTasteConfig {
  /** Multiplier for negative space between moving wave lines (0.5..2.0, default 1.0). */
  negativeSpace: number;
  /** Multiplier for outer dome / aura transparency (0.15..1.6, default 1.0). */
  domeTransparency: number;
  /** Multiplier for keyhole black-hole contrast / rim sharpness (0.5..2.0, default 1.0). */
  keyholeDarkness: number;
}

export interface KeyAvatarSingularityConfig {
  meltAmount: number;
  coronaIntensity: number;
  lensingRadius: number;
  glassTintOpacity: number;
}

export interface KeyAvatarConfig {
  version: 1;
  presetId: string;
  renderStyle: KeyAvatarRenderStyle;
  useCustomPalette: boolean;
  palette: KeyAvatarPaletteConfig;
  singularity: KeyAvatarSingularityConfig;
  dome: KeyAvatarDomeConfig;
  penteract: KeyAvatarPenteractConfig;
  portal: KeyAvatarPortalConfig;
  orbitals: KeyAvatarOrbitalsConfig;
  stage: KeyAvatarStageConfig;
  constellation: KeyAvatarConstellationConfig;
  forge: KeyAvatarForgeConfig;
  taste: KeyAvatarTasteConfig;
  /** Composable 6-slot Modular Wardrobe (all components independently swappable & sculptable). */
  wardrobe?: KeyAvatarWardrobeConfig;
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
  presetId: "sentient-brain-key-lotus",
  renderStyle: "sentient-brain-key-lotus",
  useCustomPalette: true,
  palette: {
    primary: "#ff8c24",
    secondary: "#14e6cc",
    core: "#ffe694",
    ivory: "#fffbf0",
    dome: "#ffd899",
  },
  singularity: {
    meltAmount: 0.68,
    coronaIntensity: 1.55,
    lensingRadius: 1.22,
    glassTintOpacity: 0.52,
  },
  dome: {
    enabled: false,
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
    enabled: false,
    count: 3,
    radius: 1.62,
    tubeRadius: 0.0085,
    orbitSpeed: 0.85,
    sentinelRadius: 0.145,
    haloRadius: 0.195,
    showHalos: true,
  },
  stage: {
    pedestalEnabled: false,
    pedestalY: -2.18,
    hoverAmplitude: 0.09,
    bloomIntensity: 0.52,
    bloomThreshold: 1.04,
    cameraDistance: 5.4,
    fov: 44,
    explodeSpread: 1.0,
  },
  constellation: {
    domainRadius: 4.35,
    subBloomRadius: 1.48,
    arcBowOut: 0.85,
    arcPulseSpeed: 0.42,
    wireframeOpacity: 0.045,
  },
  forge: {
    assetId: null,
    materialMode: "pbr",
    auraWrapper: "lotus",
    modelScale: 1.0,
    autoSpinSpeed: 0.28,
  },
  taste: {
    negativeSpace: 0.72,
    domeTransparency: 0.78,
    keyholeDarkness: 0.9,
  },
  wardrobe: DEFAULT_KEY_WARDROBE,
};

/**
 * Signature Option A × Sovereign Aurora 3D KEY configuration:
 * Glowing golden-amber sacred keyhole silhouette suspended inside a dual-tone
 * Solar-Amber + Sovereign-Teal geodesic wireframe with twinkling star-vertex nodes.
 */
export const OBSIDIAN_VOID_KEYHOLE_CONFIG: KeyAvatarConfig = {
  ...DEFAULT_KEY_AVATAR_CONFIG,
  presetId: "obsidian-void-keyhole",
  renderStyle: "obsidian-void-keyhole",
  useCustomPalette: true,
  palette: {
    primary: "#ff8c24",
    secondary: "#2dd4bf",
    core: "#fbbf24",
    ivory: "#fff8eb",
    dome: "#ffd899",
  },
  stage: {
    ...DEFAULT_KEY_AVATAR_CONFIG.stage,
    pedestalEnabled: false,
    hoverAmplitude: 0.06,
    bloomIntensity: 0.72,
    bloomThreshold: 0.92,
    cameraDistance: 4.35,
    fov: 40,
  },
  wardrobe: OBSIDIAN_VOID_KEYHOLE_WARDROBE,
};

export interface KeyAvatarPreset {
  id: string;
  name: string;
  tagline: string;
  config: KeyAvatarConfig;
}

export const KEY_AVATAR_PRESETS: readonly KeyAvatarPreset[] = [
  {
    id: "obsidian-void-keyhole",
    name: "Option A · Obsidian Geodesic Keyhole",
    tagline: "Glowing golden-amber sacred keyhole silhouette suspended inside a dual-tone teal & amber geodesic constellation",
    config: OBSIDIAN_VOID_KEYHOLE_CONFIG,
  },
  {
    id: "sentient-brain-key-lotus",
    name: "Sacred Sentient Brain-Key (Lotus of Life)",
    tagline: "3D sculpted neural Brain-Key with Pineal Keyhole core, obsidian-gold sacred shaft & 3D holographic Lotus of Life",
    config: DEFAULT_KEY_AVATAR_CONFIG,
  },
  {
    id: "celestial-5d-majesty",
    name: "Celestial 5D Majesty (Ephemeral)",
    tagline: "Gossamer 5D Penteract hyper-folding in deep space · 3D revolved Keyhole · celestial halo rings · 160 twinkling star-motes",
    config: {
      ...DEFAULT_KEY_AVATAR_CONFIG,
      presetId: "celestial-5d-majesty",
      renderStyle: "celestial-5d-majesty",
    },
  },
  {
    id: "omniscient-eye-keyhole",
    name: "Omniscient Eye-Keyhole (Living Iris)",
    tagline: "Pitch-black 3D Keyhole Pupil · gaze tracking · natural Vesica-Piscis blink · brand radial iris · 4D Tesseract crystal dome",
    config: {
      ...DEFAULT_KEY_AVATAR_CONFIG,
      presetId: "omniscient-eye-keyhole",
      renderStyle: "omniscient-eye-keyhole",
    },
  },
  {
    id: "v1-pure-5d-rift",
    name: "V1 — Pure 5D Keyhole Rift (Brand)",
    tagline: "Pitch-black Keyhole Singularity with 7–8 concentric brand 5D harmonic standing waves — zero dome, zero orbitals",
    config: {
      ...DEFAULT_KEY_AVATAR_CONFIG,
      presetId: "v1-pure-5d-rift",
      renderStyle: "pure-wave-rift",
    },
  },
  {
    id: "crystal-geodesic-rift",
    name: "Crystal Geodesic 5D Rift (Brand)",
    tagline: "Deep black-hole 3D Keyhole + brand Solar-Amber & Electric-Teal 5D waves inside whisper-transparent 4D Tesseract crystal dome",
    config: {
      ...DEFAULT_KEY_AVATAR_CONFIG,
      presetId: "crystal-geodesic-rift",
      renderStyle: "crystal-geodesic-rift",
      useCustomPalette: true,
      palette: {
        primary: "#ff7a1a",
        secondary: "#14e6cc",
        core: "#ffe074",
        ivory: "#fff8eb",
        dome: "#ffb870",
      },
    },
  },
  {
    id: "sigil-diamond-seal",
    name: "KEYFLOWOS Diamond Sigil 3D",
    tagline: "3D Solar-Amber Keyhole + Diamond Octahedron + Seed of Life + Electric Teal ring + dashed orbital & 4 nodes",
    config: {
      ...DEFAULT_KEY_AVATAR_CONFIG,
      presetId: "sigil-diamond-seal",
      renderStyle: "sigil-diamond-seal",
      useCustomPalette: true,
      palette: {
        primary: "#ff7a1a",
        secondary: "#14e6cc",
        core: "#ffe074",
        ivory: "#fff8eb",
        dome: "#ffb870",
      },
    },
  },
  {
    id: "v9-biophysical-genome",
    name: "V9 — 3 Solid Interacting Components",
    tagline: "Revolved 3D Keyhole Void · 12 infalling toroidal magnetic streams · Glass-Aurora geometric field",
    config: {
      ...DEFAULT_KEY_AVATAR_CONFIG,
      presetId: "v9-biophysical-genome",
      renderStyle: "biophysical-genome",
      useCustomPalette: true,
      palette: {
        primary: "#ff7a1a",
        secondary: "#14e6cc",
        core: "#ffe074",
        ivory: "#fff8eb",
        dome: "#ffb870",
      },
    },
  },
  {
    id: "v2-lotus-spiral-sphere",
    name: "V2 — Volumetric 3D Lotus Spiral Sphere",
    tagline: "360° 3D hairline Lotus of Life + Spherical Seed of Life + Merkaba + luminous nodes + 3D Keyhole",
    config: {
      ...DEFAULT_KEY_AVATAR_CONFIG,
      presetId: "v2-lotus-spiral-sphere",
      renderStyle: "geodesic-rift",
      dome: { ...DEFAULT_KEY_AVATAR_CONFIG.dome, enabled: false },
      orbitals: { ...DEFAULT_KEY_AVATAR_CONFIG.orbitals, enabled: false },
    },
  },
  {
    id: "v3-sacred-rune-orbitals",
    name: "V3 — 3 Sacred-Geometry Rune Orbitals",
    tagline: "3 brand orbitals carrying 6 miniature 3D sacred-geometry rune medallions (Seed of Life, Merkaba, Sri Yantra)",
    config: {
      ...DEFAULT_KEY_AVATAR_CONFIG,
      presetId: "v3-sacred-rune-orbitals",
      renderStyle: "geodesic-rift",
      dome: { ...DEFAULT_KEY_AVATAR_CONFIG.dome, enabled: false },
      orbitals: { ...DEFAULT_KEY_AVATAR_CONFIG.orbitals, enabled: true },
    },
  },
  {
    id: "v4-gargantua-vault-door",
    name: "V4 — Gargantua 13-Sphere Vault Door",
    tagline: "Swirling Solar-Amber & Electric-Teal magnetic black-hole keyhole inside ray-traced 13-sphere crystal dome",
    config: {
      ...DEFAULT_KEY_AVATAR_CONFIG,
      presetId: "v4-gargantua-vault-door",
      renderStyle: "singularity-door",
      dome: { ...DEFAULT_KEY_AVATAR_CONFIG.dome, enabled: true },
      orbitals: { ...DEFAULT_KEY_AVATAR_CONFIG.orbitals, enabled: false },
      useCustomPalette: true,
      palette: {
        primary: "#ff7a1a",
        secondary: "#14e6cc",
        core: "#ffe074",
        ivory: "#fff8eb",
        dome: "#ffb870",
      },
      singularity: {
        meltAmount: 0.62,
        coronaIntensity: 1.72,
        lensingRadius: 1.22,
        glassTintOpacity: 0.44,
      },
    },
  },
  {
    id: "v5-sovereign-penteract",
    name: "V5 — Omniscient Sovereign Penteract",
    tagline: "5D Penteract (32v/80e) · 18-Meridian Electric Lotus · 3 Orbitals (pairs with 360° Star-Sphere)",
    config: {
      ...DEFAULT_KEY_AVATAR_CONFIG,
      presetId: "v5-sovereign-penteract",
      renderStyle: "electric-lotus",
      dome: { ...DEFAULT_KEY_AVATAR_CONFIG.dome, enabled: true },
      orbitals: { ...DEFAULT_KEY_AVATAR_CONFIG.orbitals, enabled: true },
      useCustomPalette: true,
      palette: { ...DEFAULT_KEY_AVATAR_CONFIG.palette },
    },
  },
  {
    id: "v6-sri-meru-yantra",
    name: "V6 — 3D Sri Meru Yantra Keyhole",
    tagline: "Hindu 3D sacred geometry · 9 interlocking Yantra tiers · 8/16-petal lotus rings · Bhupura gateway",
    config: {
      ...DEFAULT_KEY_AVATAR_CONFIG,
      presetId: "v6-sri-meru-yantra",
      renderStyle: "sri-meru-yantra",
      dome: { ...DEFAULT_KEY_AVATAR_CONFIG.dome, enabled: false },
      orbitals: { ...DEFAULT_KEY_AVATAR_CONFIG.orbitals, enabled: false },
    },
  },
  {
    id: "v7-vector-equilibrium-64",
    name: "V7 — 64-Tetrahedron Vector Equilibrium",
    tagline: "Buckminster Fuller Isotropic Vector Matrix · nested cuboctahedral struts & glowing nodal stars",
    config: {
      ...DEFAULT_KEY_AVATAR_CONFIG,
      presetId: "v7-vector-equilibrium-64",
      renderStyle: "vector-equilibrium-64",
      dome: { ...DEFAULT_KEY_AVATAR_CONFIG.dome, enabled: false },
      orbitals: { ...DEFAULT_KEY_AVATAR_CONFIG.orbitals, enabled: false },
    },
  },
  {
    id: "v8-metatron-platonic",
    name: "V8 — 3D Metatron's Cube & Platonic Solids",
    tagline: "13 Fruit-of-Life crystal spheres · hairline Metatron rays · nested 3D Platonic solid wireframes",
    config: {
      ...DEFAULT_KEY_AVATAR_CONFIG,
      presetId: "v8-metatron-platonic",
      renderStyle: "metatron-platonic",
      dome: { ...DEFAULT_KEY_AVATAR_CONFIG.dome, enabled: false },
      orbitals: { ...DEFAULT_KEY_AVATAR_CONFIG.orbitals, enabled: false },
    },
  },
  {
    id: "v10-celestial-astrolabe",
    name: "V10 — Sovereign Celestial Astrolabe",
    tagline: "Precision concentric 3D gimbal rings · degree ticks · Vesica Piscis arcs for Temporal Flow",
    config: {
      ...DEFAULT_KEY_AVATAR_CONFIG,
      presetId: "v10-celestial-astrolabe",
      renderStyle: "celestial-astrolabe",
      dome: { ...DEFAULT_KEY_AVATAR_CONFIG.dome, enabled: false },
      orbitals: { ...DEFAULT_KEY_AVATAR_CONFIG.orbitals, enabled: false },
    },
  },
];

const STORAGE_KEY = "kf.key-avatar-config.v7";
const CHANGE_EVENT = "kf:key-avatar-config";

let cachedRaw: string | null | undefined;
let cachedConfig: KeyAvatarConfig = DEFAULT_KEY_AVATAR_CONFIG;

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function clampFinite(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

function validHex(value: unknown, fallback: string): string {
  return typeof value === "string" && HEX_COLOR_RE.test(value) ? value : fallback;
}

function mergeConfig(partial: Partial<KeyAvatarConfig> | null | undefined): KeyAvatarConfig {
  if (!partial || typeof partial !== "object") return DEFAULT_KEY_AVATAR_CONFIG;
  const pal = (partial.palette ?? {}) as Partial<KeyAvatarPaletteConfig>;
  const sing = (partial.singularity ?? {}) as Partial<KeyAvatarSingularityConfig>;
  const dome = (partial.dome ?? {}) as Partial<KeyAvatarDomeConfig>;
  const pent = (partial.penteract ?? {}) as Partial<KeyAvatarPenteractConfig>;
  const port = (partial.portal ?? {}) as Partial<KeyAvatarPortalConfig>;
  const orb = (partial.orbitals ?? {}) as Partial<KeyAvatarOrbitalsConfig>;
  const stg = (partial.stage ?? {}) as Partial<KeyAvatarStageConfig>;
  const cst = (partial.constellation ?? {}) as Partial<KeyAvatarConstellationConfig>;
  const frg = (partial.forge ?? {}) as Partial<KeyAvatarForgeConfig>;
  const tst = (partial.taste ?? {}) as Partial<KeyAvatarTasteConfig>;
  const d = DEFAULT_KEY_AVATAR_CONFIG;

  return {
    version: 1,
    presetId:
      typeof partial.presetId === "string" && partial.presetId.trim().length > 0
        ? partial.presetId.slice(0, 64)
        : d.presetId,
    renderStyle:
      partial.renderStyle === "obsidian-void-keyhole" ||
      partial.renderStyle === "custom-glb-hybrid" ||
      partial.renderStyle === "sentient-brain-key-lotus" ||
      partial.renderStyle === "celestial-5d-majesty" ||
      partial.renderStyle === "omniscient-eye-keyhole" ||
      partial.renderStyle === "crystal-geodesic-rift" ||
      partial.renderStyle === "sigil-diamond-seal" ||
      partial.renderStyle === "geodesic-rift" ||
      partial.renderStyle === "pure-wave-rift" ||
      partial.renderStyle === "electric-lotus" ||
      partial.renderStyle === "singularity-door" ||
      partial.renderStyle === "sri-meru-yantra" ||
      partial.renderStyle === "vector-equilibrium-64" ||
      partial.renderStyle === "metatron-platonic" ||
      partial.renderStyle === "biophysical-genome" ||
      partial.renderStyle === "celestial-astrolabe"
        ? partial.renderStyle
        : d.renderStyle,
    useCustomPalette: Boolean(partial.useCustomPalette),
    palette: {
      primary: validHex(pal.primary, d.palette.primary),
      secondary: validHex(pal.secondary, d.palette.secondary),
      core: validHex(pal.core, d.palette.core),
      ivory: validHex(pal.ivory, d.palette.ivory),
      dome: validHex(pal.dome, d.palette.dome),
    },
    singularity: {
      meltAmount: clampFinite(sing.meltAmount, d.singularity.meltAmount, 0, 1.5),
      coronaIntensity: clampFinite(sing.coronaIntensity, d.singularity.coronaIntensity, 0.4, 3.2),
      lensingRadius: clampFinite(sing.lensingRadius, d.singularity.lensingRadius, 0.7, 2.0),
      glassTintOpacity: clampFinite(sing.glassTintOpacity, d.singularity.glassTintOpacity, 0.08, 0.9),
    },
    dome: {
      enabled: typeof dome.enabled === "boolean" ? dome.enabled : d.dome.enabled,
      radius: clampFinite(dome.radius, d.dome.radius, 1.2, 3.0),
      petalCount: Math.round(clampFinite(dome.petalCount, d.dome.petalCount, 0, 12)),
      petalRadius: clampFinite(dome.petalRadius, d.dome.petalRadius, 0.4, 1.6),
      petalOffset: clampFinite(dome.petalOffset, d.dome.petalOffset, 0.3, 1.8),
      domeOpacity: clampFinite(dome.domeOpacity, d.dome.domeOpacity, 0.02, 1.0),
      petalOpacity: clampFinite(dome.petalOpacity, d.dome.petalOpacity, 0.02, 1.0),
      meridianOpacity: clampFinite(dome.meridianOpacity, d.dome.meridianOpacity, 0, 1.0),
      rotationSpeed: clampFinite(dome.rotationSpeed, d.dome.rotationSpeed, -1.0, 1.0),
    },
    penteract: {
      enabled: typeof pent.enabled === "boolean" ? pent.enabled : d.penteract.enabled,
      scale: clampFinite(pent.scale, d.penteract.scale, 0.25, 1.5),
      strutRadius: clampFinite(pent.strutRadius, d.penteract.strutRadius, 0.003, 0.04),
      bridgeStrutRadius: clampFinite(pent.bridgeStrutRadius, d.penteract.bridgeStrutRadius, 0.002, 0.03),
      nodeRadius: clampFinite(pent.nodeRadius, d.penteract.nodeRadius, 0.006, 0.06),
      foldSpeed: clampFinite(pent.foldSpeed, d.penteract.foldSpeed, 0, 2.0),
      innerEmissive: clampFinite(pent.innerEmissive, d.penteract.innerEmissive, 0.2, 4.0),
      bridgeEmissive: clampFinite(pent.bridgeEmissive, d.penteract.bridgeEmissive, 0.2, 4.0),
      show5thDimBridges:
        typeof pent.show5thDimBridges === "boolean" ? pent.show5thDimBridges : d.penteract.show5thDimBridges,
    },
    portal: {
      enabled: typeof port.enabled === "boolean" ? port.enabled : d.portal.enabled,
      scale: clampFinite(port.scale, d.portal.scale, 0.4, 2.0),
      haloRadius: clampFinite(port.haloRadius, d.portal.haloRadius, 0.15, 0.8),
      haloIntensity: clampFinite(port.haloIntensity, d.portal.haloIntensity, 0.2, 4.0),
      rimIntensity: clampFinite(port.rimIntensity, d.portal.rimIntensity, 0.2, 4.0),
      voidColor: validHex(port.voidColor, d.portal.voidColor),
    },
    orbitals: {
      enabled: typeof orb.enabled === "boolean" ? orb.enabled : d.orbitals.enabled,
      count: Math.round(clampFinite(orb.count, d.orbitals.count, 1, 6)),
      radius: clampFinite(orb.radius, d.orbitals.radius, 0.8, 2.4),
      tubeRadius: clampFinite(orb.tubeRadius, d.orbitals.tubeRadius, 0.004, 0.05),
      orbitSpeed: clampFinite(orb.orbitSpeed, d.orbitals.orbitSpeed, 0, 4.0),
      sentinelRadius: clampFinite(orb.sentinelRadius, d.orbitals.sentinelRadius, 0.03, 0.22),
      haloRadius: clampFinite(orb.haloRadius, d.orbitals.haloRadius, 0.06, 0.35),
      showHalos: typeof orb.showHalos === "boolean" ? orb.showHalos : d.orbitals.showHalos,
    },
    stage: {
      pedestalEnabled: typeof stg.pedestalEnabled === "boolean" ? stg.pedestalEnabled : d.stage.pedestalEnabled,
      pedestalY: clampFinite(stg.pedestalY, d.stage.pedestalY, -3.5, -1.2),
      hoverAmplitude: clampFinite(stg.hoverAmplitude, d.stage.hoverAmplitude, 0, 0.35),
      bloomIntensity: clampFinite(stg.bloomIntensity, d.stage.bloomIntensity, 0, 1.8),
      bloomThreshold: clampFinite(stg.bloomThreshold, d.stage.bloomThreshold, 0.2, 2.2),
      cameraDistance: clampFinite(stg.cameraDistance, d.stage.cameraDistance, 3.2, 10.0),
      fov: clampFinite(stg.fov, d.stage.fov, 25, 70),
      explodeSpread: clampFinite(stg.explodeSpread, d.stage.explodeSpread, 0.2, 2.5),
    },
    constellation: {
      domainRadius: clampFinite(cst.domainRadius, d.constellation.domainRadius, 2.8, 6.5),
      subBloomRadius: clampFinite(cst.subBloomRadius, d.constellation.subBloomRadius, 0.9, 2.6),
      arcBowOut: clampFinite(cst.arcBowOut, d.constellation.arcBowOut, 0.1, 1.8),
      arcPulseSpeed: clampFinite(cst.arcPulseSpeed, d.constellation.arcPulseSpeed, 0.05, 1.5),
      wireframeOpacity: clampFinite(cst.wireframeOpacity, d.constellation.wireframeOpacity, 0, 0.25),
    },
    forge: {
      assetId:
        typeof frg.assetId === "string" && frg.assetId.trim().length > 0
          ? frg.assetId.slice(0, 64)
          : d.forge.assetId,
      materialMode:
        frg.materialMode === "pbr" || frg.materialMode === "holo-rim" || frg.materialMode === "crystal"
          ? frg.materialMode
          : d.forge.materialMode,
      auraWrapper:
        frg.auraWrapper === "none" ||
        frg.auraWrapper === "lotus" ||
        frg.auraWrapper === "tesseract-dome" ||
        frg.auraWrapper === "celestial-stars"
          ? frg.auraWrapper
          : d.forge.auraWrapper,
      modelScale: clampFinite(frg.modelScale, d.forge.modelScale, 0.4, 2.2),
      autoSpinSpeed: clampFinite(frg.autoSpinSpeed, d.forge.autoSpinSpeed, -1.5, 1.5),
    },
    taste: {
      negativeSpace: clampFinite(tst.negativeSpace, d.taste.negativeSpace, 0, 1),
      domeTransparency: clampFinite(tst.domeTransparency, d.taste.domeTransparency, 0, 1),
      keyholeDarkness: clampFinite(tst.keyholeDarkness, d.taste.keyholeDarkness, 0, 1),
    },
    wardrobe: normalizeKeyAvatarWardrobe(
      partial.wardrobe,
      typeof partial.renderStyle === "string" ? partial.renderStyle : d.renderStyle,
    ),
  };
}

export function mergeKeyAvatarConfig(partial: Partial<KeyAvatarConfig> | null | undefined): KeyAvatarConfig {
  return mergeConfig(partial);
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

export function saveKeyAvatarConfig(
  next: KeyAvatarConfig,
): { ok: true; config: KeyAvatarConfig } | { ok: false; config: KeyAvatarConfig; error: string } {
  const normalized = mergeConfig(next);
  if (typeof window === "undefined") {
    return { ok: false, config: normalized, error: "Storage unavailable on server." };
  }
  try {
    const serialized = JSON.stringify(normalized);
    window.localStorage.setItem(STORAGE_KEY, serialized);
    cachedRaw = serialized;
    cachedConfig = normalized;
    window.dispatchEvent(new CustomEvent(CHANGE_EVENT));
    return { ok: true, config: normalized };
  } catch (err) {
    cachedConfig = normalized;
    window.dispatchEvent(new CustomEvent(CHANGE_EVENT));
    return {
      ok: false,
      config: normalized,
      error: err instanceof Error ? err.message : "Failed to persist avatar configuration.",
    };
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
