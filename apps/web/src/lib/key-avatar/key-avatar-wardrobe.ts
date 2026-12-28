/**
 * KEY Modular 6-Slot Wardrobe Architecture (`KEY-WARDROBE v2`)
 *
 * Single Source of Truth for ALL composable 3D KEY avatar components.
 * Every edition we ever built is decomposed into 6 independent, mix-and-match,
 * toggleable, finger-sculptable slots:
 *   1. core        — Epicenter / Nucleus at (0, 0, 0)
 *   2. lattice     — Dimensional / Sacred Inner Geometry
 *   3. field       — Dynamic Energy, Waves & Toroidal Streams
 *   4. dome        — Outer Protective Shell / Enclosure
 *   5. orbitals    — Orbiting Rings & Interactive Sentinel Runes
 *   6. atmosphere  — Deep-Space Starlight & Cortical Sparks
 *
 * ZERO DEAD TOGGLES: Both the 3D renderer (`KeyWardrobeScene`) and the Studio
 * UI (`KeyWardrobePanel`) read directly from this registry.
 */

export type WardrobeSlotId =
  | "core"
  | "lattice"
  | "field"
  | "dome"
  | "orbitals"
  | "atmosphere";

export type CoreVariantId =
  | "none"
  | "obsidian-keyhole-halo"
  | "revolved-keyhole-void"
  | "dual-horizon-keyhole"
  | "sentient-brain-key"
  | "omniscient-eye"
  | "luminous-companion"
  | "sculpted-keyhole"
  | "diamond-sigil-core"
  | "custom-glb-mesh";

export type LatticeVariantId =
  | "none"
  | "obsidian-geodesic-web"
  | "penteract-5d"
  | "flower-of-life-19"
  | "dna-double-helix"
  | "sri-meru-yantra"
  | "vector-equilibrium-64"
  | "metatron-platonic"
  | "seed-of-life-12";

export type FieldVariantId =
  | "none"
  | "v1-standing-waves"
  | "v9-infalling-torus"
  | "v9-glass-aurora"
  | "crystal-3d-wave-shells"
  | "horn-torus-spirals";

export type DomeVariantId =
  | "none"
  | "lotus-of-life-18"
  | "fullerene-tesseract-crystal"
  | "diamond-crystal-sanctuary"
  | "runic-halo-crown"
  | "seed-of-life-dome"
  | "celestial-halos"
  | "astrolabe-gimbals"
  | "diamond-seal-rings";

export type OrbitalsVariantId =
  | "none"
  | "sacred-rune-orbitals"
  | "classic-sentinel-orbitals";

export type AtmosphereVariantId =
  | "none"
  | "celestial-star-motes"
  | "symmetric-6-motes"
  | "neural-synapses";

export type AnyWardrobeVariantId =
  | CoreVariantId
  | LatticeVariantId
  | FieldVariantId
  | DomeVariantId
  | OrbitalsVariantId
  | AtmosphereVariantId;

export interface WardrobeSlotConfig<V extends string = string> {
  enabled: boolean;
  variant: V;
  scale: number;
  opacity: number;
  speed: number;
  position: [number, number, number];
  rotation: [number, number, number];
  colorOverride: string | null;
  /** Optional count for orbitals (1..6) or density multiplier. */
  count?: number;
}

export interface KeyAvatarWardrobeConfig {
  core: WardrobeSlotConfig<CoreVariantId>;
  lattice: WardrobeSlotConfig<LatticeVariantId>;
  field: WardrobeSlotConfig<FieldVariantId>;
  dome: WardrobeSlotConfig<DomeVariantId>;
  orbitals: WardrobeSlotConfig<OrbitalsVariantId>;
  atmosphere: WardrobeSlotConfig<AtmosphereVariantId>;
}

export interface WardrobeVariantOption<V extends string = string> {
  id: V;
  label: string;
  tagline: string;
}

export interface WardrobeSlotMeta<V extends string = string> {
  id: WardrobeSlotId;
  label: string;
  shortLabel: string;
  description: string;
  variants: readonly WardrobeVariantOption<V>[];
}

export const WARDROBE_SLOTS_REGISTRY: {
  core: WardrobeSlotMeta<CoreVariantId>;
  lattice: WardrobeSlotMeta<LatticeVariantId>;
  field: WardrobeSlotMeta<FieldVariantId>;
  dome: WardrobeSlotMeta<DomeVariantId>;
  orbitals: WardrobeSlotMeta<OrbitalsVariantId>;
  atmosphere: WardrobeSlotMeta<AtmosphereVariantId>;
} = {
  core: {
    id: "core",
    label: "1. Core / Epicenter",
    shortLabel: "Core",
    description: "The central soul & focal identity at (0, 0, 0).",
    variants: [
      { id: "obsidian-keyhole-halo", label: "Obsidian Keyhole Halo (Option A)", tagline: "Pitch-black 3D keyhole silhouette framed in double-luminous golden-amber neon rim" },
      { id: "sentient-brain-key", label: "Sentient Brain-Key", tagline: "3D neural hemispheres + Pineal Keyhole + obsidian-gold shaft" },
      { id: "revolved-keyhole-void", label: "3D Revolved Keyhole Void", tagline: "360° pitch-black event-horizon keyhole with razor Fresnel rim" },
      { id: "dual-horizon-keyhole", label: "Dual-Horizon Singularity", tagline: "3D pitch-black keyhole + tilted gravitational lensing accretion ring" },
      { id: "omniscient-eye", label: "Omniscient 3D Eye", tagline: "Refractive spherical cornea, brand iris & recessed keyhole pupil" },
      { id: "luminous-companion", label: "Luminous Companion Key", tagline: "Friendly sculpted key-head buddy with expressive glowing eyes & warm halo" },
      { id: "diamond-sigil-core", label: "Diamond Sigil Keyhole", tagline: "Glowing Solar-Amber keyhole framed in a 3D octahedron diamond" },
      { id: "sculpted-keyhole", label: "Sculpted Bevel Keyhole", tagline: "Crisp extruded obsidian keyhole with luminous ivory rim" },
      { id: "custom-glb-mesh", label: "Custom 3D Forge (.GLB)", tagline: "Your uploaded or KEY-forged .glb mesh wrapped in live shaders" },
      { id: "none", label: "None (Empty Core)", tagline: "Hide the central core" },
    ],
  },
  lattice: {
    id: "lattice",
    label: "2. Dimensional Lattice",
    shortLabel: "Lattice",
    description: "Sacred & higher-dimensional mathematical geometry framing the core.",
    variants: [
      { id: "none", label: "None", tagline: "No inner lattice" },
      { id: "obsidian-geodesic-web", label: "Obsidian Geodesic Web (Option A)", tagline: "Dual-tone Solar-Amber & Sovereign-Teal icosahedral wireframe with twinkling star-nodes" },
      { id: "penteract-5d", label: "5D Hyper-Folding Penteract", tagline: "32-vertex, 80-edge 5D tesseract rotating across 4D/5D planes" },
      { id: "flower-of-life-19", label: "19-Ring Flower of Life", tagline: "Sacred 19-circle interlocking hexagonal Flower of Life lattice" },
      { id: "dna-double-helix", label: "Genome DNA Double Helix", tagline: "Counter-twisting brand helix strands with 16 instanced base-pair rungs" },
      { id: "sri-meru-yantra", label: "3D Sri Meru Yantra", tagline: "9 interlocking sacred triangular tiers + 8/16-petal lotus rings" },
      { id: "vector-equilibrium-64", label: "64-Tetrahedron Matrix", tagline: "Buckminster Fuller isotropic vector equilibrium cuboctahedron" },
      { id: "metatron-platonic", label: "Metatron's Cube & Platonics", tagline: "13-sphere Fruit of Life + nested Platonic wireframe solids" },
      { id: "seed-of-life-12", label: "12-Axis Spherical Seed", tagline: "12 equidistant interlocking 3D Seed-of-Life energy rings" },
    ],
  },
  field: {
    id: "field",
    label: "3. Energy / Wave Field",
    shortLabel: "Field",
    description: "Dynamic 5D standing waves, magnetic torus streams & aurora curtains.",
    variants: [
      { id: "none", label: "None", tagline: "No dynamic energy field" },
      { id: "v1-standing-waves", label: "V1 Crisp 5D Standing Waves", tagline: "6 angle-faded meridians + polar plane with breathing negative space" },
      { id: "v9-infalling-torus", label: "V9 Infalling Toroidal Streams", tagline: "12 sculptural tapered magnetic streams plunging into the void" },
      { id: "v9-glass-aurora", label: "V9 Glass Aurora Borealis", tagline: "Refractive holo-glow aurora curtains pulsing in golden progression" },
      { id: "crystal-3d-wave-shells", label: "Crystal 3D Wave Shells", tagline: "3 nested undulating ultraviolet-gold & teal harmonic shells" },
      { id: "horn-torus-spirals", label: "18 Horn-Torus Spirals", tagline: "Closed mathematical Lotus-of-Life electromagnetic spiral tubes" },
    ],
  },
  dome: {
    id: "dome",
    label: "4. Outer Dome / Shell",
    shortLabel: "Dome",
    description: "Protective outer sacred geometry dome, crystal cage or halos.",
    variants: [
      { id: "lotus-of-life-18", label: "18-Meridian Lotus of Life", tagline: "Volumetric holographic 3D Lotus petals with golden shimmer" },
      { id: "fullerene-tesseract-crystal", label: "Fullerene 4D Crystal Cage", tagline: "90-edge C60 hexagonal/pentagonal counter-folding liquid-glass dome" },
      { id: "diamond-crystal-sanctuary", label: "Diamond Crystal Sanctuary", tagline: "Faceted 3D octahedral liquid-glass & luminous-edge sanctuary" },
      { id: "runic-halo-crown", label: "Sovereign Runic Halo Crown", tagline: "Floating dual golden-teal crown rings + 8 cardinal diamond glyphs" },
      { id: "celestial-halos", label: "3 Celestial Golden Halos", tagline: "Gossamer golden-ratio tilted halo rings in deep space" },
      { id: "astrolabe-gimbals", label: "Celestial Astrolabe Gimbals", tagline: "Graduated 48-tick astrolabe ring + counter-rotating 3D gimbals" },
      { id: "diamond-seal-rings", label: "KEYFLOWOS Seal Rings", tagline: "Teal orbital ring + 16 Solar-Amber dashes + 4 cardinal nodes" },
      { id: "seed-of-life-dome", label: "Volumetric Seed Dome", tagline: "6-petal spherical Seed-of-Life glass-and-filament dome" },
      { id: "none", label: "None (Open Space)", tagline: "No outer dome — suspended directly in pure deep space" },
    ],
  },
  orbitals: {
    id: "orbitals",
    label: "5. Orbitals & Sentinels",
    shortLabel: "Orbitals",
    description: "Interactive orbiting rings carrying sacred geometry sentinel nodes.",
    variants: [
      { id: "none", label: "None", tagline: "No orbital rings" },
      { id: "sacred-rune-orbitals", label: "Sacred Rune Orbitals", tagline: "1–6 tilted rings carrying 3D Seed, Merkaba, Metatron & Sri Yantra runes" },
      { id: "classic-sentinel-orbitals", label: "Classic Sentinel Orbs", tagline: "1–6 luminous rings carrying glowing orb sentinels with halos" },
    ],
  },
  atmosphere: {
    id: "atmosphere",
    label: "6. Atmosphere & Stars",
    shortLabel: "Stars",
    description: "Crisp deep-space diamond starlight & cortical synapse sparks.",
    variants: [
      { id: "neural-synapses", label: "32 Cortical Synapses", tagline: "Firing golden-teal octahedron synapse sparks around the core" },
      { id: "celestial-star-motes", label: "160 Celestial Star-Motes", tagline: "Twinkling diamond starlight field in pure #000000 space" },
      { id: "symmetric-6-motes", label: "6 Cardinal Starlight Motes", tagline: "6 symmetrical geometric starlight anchor points" },
      { id: "none", label: "None (Pure Void)", tagline: "Zero floating particles" },
    ],
  },
};

export const WARDROBE_SLOT_ORDER: readonly WardrobeSlotId[] = [
  "core",
  "lattice",
  "field",
  "dome",
  "orbitals",
  "atmosphere",
] as const;

export function makeSlot<V extends string>(
  variant: V,
  enabled = variant !== "none",
  overrides: Partial<WardrobeSlotConfig<V>> = {},
): WardrobeSlotConfig<V> {
  return {
    enabled,
    variant,
    scale: 1.0,
    opacity: 1.0,
    speed: 1.0,
    position: [0, 0, 0],
    rotation: [0, 0, 0],
    colorOverride: null,
    ...overrides,
  };
}

/**
 * Default Canonical KEY Wardrobe: Sacred Sentient Brain-Key inside 18-Meridian Lotus of Life.
 */
export const DEFAULT_KEY_WARDROBE: KeyAvatarWardrobeConfig = {
  core: makeSlot<CoreVariantId>("sentient-brain-key", true),
  lattice: makeSlot<LatticeVariantId>("none", false),
  field: makeSlot<FieldVariantId>("none", false),
  dome: makeSlot<DomeVariantId>("lotus-of-life-18", true),
  orbitals: makeSlot<OrbitalsVariantId>("none", false, { count: 3 }),
  atmosphere: makeSlot<AtmosphereVariantId>("neural-synapses", true),
};

export const OBSIDIAN_VOID_KEYHOLE_WARDROBE: KeyAvatarWardrobeConfig = {
  core: makeSlot<CoreVariantId>("obsidian-keyhole-halo", true, { scale: 1.04 }),
  lattice: makeSlot<LatticeVariantId>("obsidian-geodesic-web", true, { scale: 1.04, speed: 0.72 }),
  field: makeSlot<FieldVariantId>("none", false),
  dome: makeSlot<DomeVariantId>("none", false),
  orbitals: makeSlot<OrbitalsVariantId>("none", false, { count: 3 }),
  atmosphere: makeSlot<AtmosphereVariantId>("celestial-star-motes", true, { opacity: 0.48, speed: 0.5 }),
};

/**
 * Complete 1-to-1 Wardrobe Recipes for ALL 16 KEY Editions!
 * Selecting any preset populates these 6 slots so EVERY toggle & finger gesture works immediately.
 */
export const WARDROBE_PRESET_RECIPES: Record<string, KeyAvatarWardrobeConfig> = {
  "obsidian-void-keyhole": OBSIDIAN_VOID_KEYHOLE_WARDROBE,
  "sentient-brain-key-lotus": DEFAULT_KEY_WARDROBE,
  "celestial-5d-majesty": {
    core: makeSlot<CoreVariantId>("revolved-keyhole-void", true, { scale: 0.92 }),
    lattice: makeSlot<LatticeVariantId>("penteract-5d", true, { scale: 1.05 }),
    field: makeSlot<FieldVariantId>("none", false),
    dome: makeSlot<DomeVariantId>("celestial-halos", true),
    orbitals: makeSlot<OrbitalsVariantId>("none", false, { count: 3 }),
    atmosphere: makeSlot<AtmosphereVariantId>("celestial-star-motes", true),
  },
  "omniscient-eye-keyhole": {
    core: makeSlot<CoreVariantId>("omniscient-eye", true, { scale: 1.08 }),
    lattice: makeSlot<LatticeVariantId>("none", false),
    field: makeSlot<FieldVariantId>("none", false),
    dome: makeSlot<DomeVariantId>("none", false),
    orbitals: makeSlot<OrbitalsVariantId>("none", false, { count: 3 }),
    atmosphere: makeSlot<AtmosphereVariantId>("symmetric-6-motes", true),
  },
  "pure-wave-rift": {
    core: makeSlot<CoreVariantId>("revolved-keyhole-void", true, { scale: 1.05 }),
    lattice: makeSlot<LatticeVariantId>("none", false),
    field: makeSlot<FieldVariantId>("v1-standing-waves", true),
    dome: makeSlot<DomeVariantId>("none", false),
    orbitals: makeSlot<OrbitalsVariantId>("none", false, { count: 3 }),
    atmosphere: makeSlot<AtmosphereVariantId>("none", false),
  },
  "crystal-geodesic-rift": {
    core: makeSlot<CoreVariantId>("revolved-keyhole-void", true, { scale: 1.1 }),
    lattice: makeSlot<LatticeVariantId>("none", false),
    field: makeSlot<FieldVariantId>("crystal-3d-wave-shells", true),
    dome: makeSlot<DomeVariantId>("fullerene-tesseract-crystal", true),
    orbitals: makeSlot<OrbitalsVariantId>("none", false, { count: 3 }),
    atmosphere: makeSlot<AtmosphereVariantId>("symmetric-6-motes", true),
  },
  "sigil-diamond-seal": {
    core: makeSlot<CoreVariantId>("diamond-sigil-core", true),
    lattice: makeSlot<LatticeVariantId>("seed-of-life-12", true, { scale: 0.85, opacity: 0.55 }),
    field: makeSlot<FieldVariantId>("none", false),
    dome: makeSlot<DomeVariantId>("diamond-seal-rings", true),
    orbitals: makeSlot<OrbitalsVariantId>("none", false, { count: 3 }),
    atmosphere: makeSlot<AtmosphereVariantId>("none", false),
  },
  "biophysical-genome": {
    core: makeSlot<CoreVariantId>("revolved-keyhole-void", true),
    lattice: makeSlot<LatticeVariantId>("none", false),
    field: makeSlot<FieldVariantId>("v9-infalling-torus", true),
    dome: makeSlot<DomeVariantId>("lotus-of-life-18", false),
    orbitals: makeSlot<OrbitalsVariantId>("none", false, { count: 3 }),
    atmosphere: makeSlot<AtmosphereVariantId>("celestial-star-motes", true, { opacity: 0.65 }),
  },
  "sri-meru-yantra": {
    core: makeSlot<CoreVariantId>("sculpted-keyhole", true, { scale: 0.85 }),
    lattice: makeSlot<LatticeVariantId>("sri-meru-yantra", true),
    field: makeSlot<FieldVariantId>("none", false),
    dome: makeSlot<DomeVariantId>("none", false),
    orbitals: makeSlot<OrbitalsVariantId>("none", false, { count: 3 }),
    atmosphere: makeSlot<AtmosphereVariantId>("symmetric-6-motes", true),
  },
  "vector-equilibrium-64": {
    core: makeSlot<CoreVariantId>("revolved-keyhole-void", true, { scale: 0.9 }),
    lattice: makeSlot<LatticeVariantId>("vector-equilibrium-64", true),
    field: makeSlot<FieldVariantId>("none", false),
    dome: makeSlot<DomeVariantId>("none", false),
    orbitals: makeSlot<OrbitalsVariantId>("none", false, { count: 3 }),
    atmosphere: makeSlot<AtmosphereVariantId>("symmetric-6-motes", true),
  },
  "metatron-platonic": {
    core: makeSlot<CoreVariantId>("revolved-keyhole-void", true, { scale: 0.88 }),
    lattice: makeSlot<LatticeVariantId>("metatron-platonic", true),
    field: makeSlot<FieldVariantId>("none", false),
    dome: makeSlot<DomeVariantId>("none", false),
    orbitals: makeSlot<OrbitalsVariantId>("none", false, { count: 3 }),
    atmosphere: makeSlot<AtmosphereVariantId>("celestial-star-motes", true, { opacity: 0.5 }),
  },
  "celestial-astrolabe": {
    core: makeSlot<CoreVariantId>("sculpted-keyhole", true),
    lattice: makeSlot<LatticeVariantId>("none", false),
    field: makeSlot<FieldVariantId>("none", false),
    dome: makeSlot<DomeVariantId>("astrolabe-gimbals", true),
    orbitals: makeSlot<OrbitalsVariantId>("none", false, { count: 3 }),
    atmosphere: makeSlot<AtmosphereVariantId>("celestial-star-motes", true, { opacity: 0.7 }),
  },
  "geodesic-rift": {
    core: makeSlot<CoreVariantId>("revolved-keyhole-void", true),
    lattice: makeSlot<LatticeVariantId>("seed-of-life-12", true),
    field: makeSlot<FieldVariantId>("horn-torus-spirals", true),
    dome: makeSlot<DomeVariantId>("none", false),
    orbitals: makeSlot<OrbitalsVariantId>("sacred-rune-orbitals", true, { count: 3 }),
    atmosphere: makeSlot<AtmosphereVariantId>("none", false),
  },
  "singularity-door": {
    core: makeSlot<CoreVariantId>("revolved-keyhole-void", true, { scale: 1.08 }),
    lattice: makeSlot<LatticeVariantId>("none", false),
    field: makeSlot<FieldVariantId>("v9-glass-aurora", true),
    dome: makeSlot<DomeVariantId>("fullerene-tesseract-crystal", true),
    orbitals: makeSlot<OrbitalsVariantId>("none", false, { count: 3 }),
    atmosphere: makeSlot<AtmosphereVariantId>("symmetric-6-motes", true),
  },
  "electric-lotus": {
    core: makeSlot<CoreVariantId>("revolved-keyhole-void", true),
    lattice: makeSlot<LatticeVariantId>("penteract-5d", true),
    field: makeSlot<FieldVariantId>("none", false),
    dome: makeSlot<DomeVariantId>("seed-of-life-dome", true),
    orbitals: makeSlot<OrbitalsVariantId>("classic-sentinel-orbitals", true, { count: 3 }),
    atmosphere: makeSlot<AtmosphereVariantId>("none", false),
  },
  "custom-glb-hybrid": {
    core: makeSlot<CoreVariantId>("custom-glb-mesh", true),
    lattice: makeSlot<LatticeVariantId>("none", false),
    field: makeSlot<FieldVariantId>("none", false),
    dome: makeSlot<DomeVariantId>("lotus-of-life-18", true),
    orbitals: makeSlot<OrbitalsVariantId>("none", false, { count: 3 }),
    atmosphere: makeSlot<AtmosphereVariantId>("celestial-star-motes", true, { opacity: 0.75 }),
  },
};

export function getWardrobeRecipeForRenderStyle(renderStyle: string): KeyAvatarWardrobeConfig {
  const recipe = WARDROBE_PRESET_RECIPES[renderStyle] ?? DEFAULT_KEY_WARDROBE;
  return {
    core: { ...recipe.core, position: [...recipe.core.position], rotation: [...recipe.core.rotation] },
    lattice: { ...recipe.lattice, position: [...recipe.lattice.position], rotation: [...recipe.lattice.rotation] },
    field: { ...recipe.field, position: [...recipe.field.position], rotation: [...recipe.field.rotation] },
    dome: { ...recipe.dome, position: [...recipe.dome.position], rotation: [...recipe.dome.rotation] },
    orbitals: { ...recipe.orbitals, position: [...recipe.orbitals.position], rotation: [...recipe.orbitals.rotation] },
    atmosphere: { ...recipe.atmosphere, position: [...recipe.atmosphere.position], rotation: [...recipe.atmosphere.rotation] },
  };
}

function clamp(v: unknown, fallback: number, min: number, max: number): number {
  if (typeof v !== "number" || !Number.isFinite(v)) return fallback;
  return Math.max(min, Math.min(max, v));
}

function normalizeVec3(
  v: unknown,
  fallback: [number, number, number],
  min: number,
  max: number,
): [number, number, number] {
  if (!Array.isArray(v) || v.length !== 3) return [...fallback];
  return [
    clamp(v[0], fallback[0], min, max),
    clamp(v[1], fallback[1], min, max),
    clamp(v[2], fallback[2], min, max),
  ];
}

const HEX_RE = /^#[0-9a-fA-F]{6}$/;

function normalizeSlot<V extends string>(
  raw: Partial<WardrobeSlotConfig<V>> | null | undefined,
  fallback: WardrobeSlotConfig<V>,
  validVariants: readonly WardrobeVariantOption<V>[],
): WardrobeSlotConfig<V> {
  if (!raw || typeof raw !== "object") {
    return { ...fallback, position: [...fallback.position], rotation: [...fallback.rotation] };
  }
  const variantOk =
    typeof raw.variant === "string" && validVariants.some((opt) => opt.id === raw.variant);
  const colorOverride =
    typeof raw.colorOverride === "string" && HEX_RE.test(raw.colorOverride.trim())
      ? raw.colorOverride.trim().toLowerCase()
      : null;

  return {
    enabled: typeof raw.enabled === "boolean" ? raw.enabled : fallback.enabled,
    variant: variantOk ? (raw.variant as V) : fallback.variant,
    scale: clamp(raw.scale, fallback.scale, 0.2, 2.5),
    opacity: clamp(raw.opacity, fallback.opacity, 0, 1),
    speed: clamp(raw.speed, fallback.speed, -2.5, 2.5),
    position: normalizeVec3(raw.position, fallback.position, -1.5, 1.5),
    rotation: normalizeVec3(raw.rotation, fallback.rotation, -Math.PI, Math.PI),
    colorOverride,
    count:
      raw.count !== undefined || fallback.count !== undefined
        ? Math.round(clamp(raw.count, fallback.count ?? 3, 1, 6))
        : undefined,
  };
}

export function normalizeKeyAvatarWardrobe(
  raw: Partial<KeyAvatarWardrobeConfig> | null | undefined,
  fallbackRenderStyle = "sentient-brain-key-lotus",
): KeyAvatarWardrobeConfig {
  const base = getWardrobeRecipeForRenderStyle(fallbackRenderStyle);
  if (!raw || typeof raw !== "object") return base;
  return {
    core: normalizeSlot(raw.core, base.core, WARDROBE_SLOTS_REGISTRY.core.variants),
    lattice: normalizeSlot(raw.lattice, base.lattice, WARDROBE_SLOTS_REGISTRY.lattice.variants),
    field: normalizeSlot(raw.field, base.field, WARDROBE_SLOTS_REGISTRY.field.variants),
    dome: normalizeSlot(raw.dome, base.dome, WARDROBE_SLOTS_REGISTRY.dome.variants),
    orbitals: normalizeSlot(raw.orbitals, base.orbitals, WARDROBE_SLOTS_REGISTRY.orbitals.variants),
    atmosphere: normalizeSlot(raw.atmosphere, base.atmosphere, WARDROBE_SLOTS_REGISTRY.atmosphere.variants),
  };
}
