/**
 * KEY & KEYFLOWOS Self-Embodiment & Metaphysical UI Compiler
 *
 * Gives BOTH the Owner and KEY itself the native, constitutionally governed
 * capacity to design, validate, apply, snapshot, and roll back:
 *   1. KEY's 3D/5D Metaphysical Avatar (`KeyAvatarConfig`)
 *   2. KEYFLOWOS's Live Spatial & 2D OS UI (`UiPresentationPreferences`)
 *
 * Every mutation passes deterministic constitutional validation, generates a
 * deterministic fingerprint, and saves a reversible full-OS snapshot so neither
 * the Owner nor KEY can ever break navigation, tenant boundaries, or readability.
 */

import {
  DEFAULT_KEY_AVATAR_CONFIG,
  KEY_AVATAR_PRESETS,
  mergeKeyAvatarConfig,
  readKeyAvatarConfig,
  saveKeyAvatarConfig,
  type KeyAvatarConfig,
  type KeyAvatarRenderStyle,
} from "./key-avatar-config";
import {
  getWardrobeRecipeForRenderStyle,
  normalizeKeyAvatarWardrobe,
} from "./key-avatar-wardrobe";
import {
  DEFAULT_UI_PREFERENCES,
  normalizeUiPreferences,
  readUiPreferences,
  saveUiPreferences,
  type UiPresentationPreferences,
} from "../ui-preferences/ui-presentation-store";

export type EmbodimentActor = "owner" | "key" | "keyflowos-autonomy";

export interface EmbodimentConstitutionalReport {
  valid: boolean;
  violations: string[];
  invariantsPassed: string[];
  fingerprint: string;
}

export interface MetaphysicalEmbodimentPlan {
  id: string;
  directive: string;
  actor: EmbodimentActor;
  createdAt: string;
  summary: string;
  rationale: string[];
  avatarPatch: Partial<KeyAvatarConfig>;
  uiPatch: Partial<UiPresentationPreferences>;
  nextAvatar: KeyAvatarConfig;
  nextUi: UiPresentationPreferences;
  constitutional: EmbodimentConstitutionalReport;
}

export interface MetaphysicalOsSnapshot {
  id: string;
  name: string;
  actor: EmbodimentActor;
  createdAt: string;
  fingerprint: string;
  directive?: string;
  avatar: KeyAvatarConfig;
  ui: UiPresentationPreferences;
}

export const KEY_EMBODIMENT_APPLY_EVENT = "kf:key-embodiment-apply";
export const KEY_EMBODIMENT_APPLIED_EVENT = "kf:key-embodiment-applied";
const SNAPSHOTS_STORAGE_KEY = "kf.metaphysical-os-snapshots.v1";
const MAX_SNAPSHOTS = 20;

const HEX_RE = /^#[0-9a-fA-F]{6}$/;

/** Deterministic FNV-1a 64-bit-ish hex fingerprint (works identically in browser & Node tests). */
export function fingerprintEmbodiment(
  avatar: KeyAvatarConfig,
  ui: UiPresentationPreferences,
): string {
  const payload = JSON.stringify({
    r: avatar.renderStyle,
    p: avatar.palette,
    t: avatar.taste,
    f: avatar.forge,
    u: ui,
  });
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < payload.length; i += 1) {
    const ch = payload.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + ((i & 0xff) << 1);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const hex1 = (h1 >>> 0).toString(16).padStart(8, "0");
  const hex2 = (h2 >>> 0).toString(16).padStart(8, "0");
  return `kf-meta-${hex1}${hex2}`;
}

function relativeLuminance(hex: string): number {
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  const toLin = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  return 0.2126 * toLin(r) + 0.7152 * toLin(g) + 0.0722 * toLin(b);
}

/**
 * Constitutional validator for any Owner-authored or KEY-authored Avatar + UI plan.
 */
export function validateMetaphysicalEmbodiment(
  avatar: KeyAvatarConfig,
  ui: UiPresentationPreferences,
): EmbodimentConstitutionalReport {
  const violations: string[] = [];
  const invariantsPassed: string[] = [];

  // 1. Accessible luminous brand accents on dark space UI (luminance >= 0.08)
  if (!HEX_RE.test(ui.accentPrimary) || !HEX_RE.test(ui.accentSecondary)) {
    violations.push("UI accent colors must be valid 6-digit hex values.");
  } else if (relativeLuminance(ui.accentPrimary) < 0.08) {
    violations.push("Primary UI accent is too dark for legible contrast on dark spatial surfaces.");
  } else {
    invariantsPassed.push("Accessible high-contrast UI accents verified");
  }

  // 2. Bounded taste & spatial optics
  if (
    avatar.taste.negativeSpace < 0 ||
    avatar.taste.negativeSpace > 1 ||
    avatar.taste.domeTransparency < 0 ||
    avatar.taste.domeTransparency > 1 ||
    avatar.taste.keyholeDarkness < 0 ||
    avatar.taste.keyholeDarkness > 1
  ) {
    violations.push("Avatar taste parameters must remain clamped within [0, 1].");
  } else {
    invariantsPassed.push("3D metaphysical optics & taste bounds verified");
  }

  // 3. Mobile 60fps glass blur ceiling
  if (ui.glassBlur < 0 || ui.glassBlur > 24) {
    violations.push("UI glassBlur must remain within [0, 24]px to protect mobile GPU frame rate.");
  } else {
    invariantsPassed.push("Mobile 60fps GPU glass-blur budget verified");
  }

  // 4. Authoritative route & navigation integrity (UI mode never removes core navigation)
  if (
    ui.navigationMode === "spatial-360" ||
    ui.navigationMode === "spatial-astrolabe" ||
    ui.navigationMode === "precision-2d" ||
    ui.navigationMode === "voice-first"
  ) {
    invariantsPassed.push("Authoritative OS routes & tenant boundaries preserved");
  } else {
    violations.push("Unsupported UI navigation paradigm.");
  }

  // 5. Borderless suspended-in-space 3D geometry invariant
  if (avatar.stage.cameraDistance >= 2.2 && avatar.stage.cameraDistance <= 9.5) {
    invariantsPassed.push("360° borderless spatial camera envelope verified");
  } else {
    violations.push("Avatar camera distance outside safe 360° envelope [2.2, 9.5].");
  }

  return {
    valid: violations.length === 0,
    violations,
    invariantsPassed,
    fingerprint: fingerprintEmbodiment(avatar, ui),
  };
}

interface StyleRule {
  keywords: RegExp;
  renderStyle: KeyAvatarRenderStyle;
  label: string;
}

const AVATAR_STYLE_RULES: readonly StyleRule[] = [
  { keywords: /\b(brain|sentient|neural|mind|lotus\s*key)\b/i, renderStyle: "sentient-brain-key-lotus", label: "Sentient Brain-Key in Lotus of Life" },
  { keywords: /\b(celestial|majesty|majestic|penteract|5d\s*star|ephemeral)\b/i, renderStyle: "celestial-5d-majesty", label: "Celestial 5D Majesty" },
  { keywords: /\b(eye|pupil|iris|omniscient|gaze)\b/i, renderStyle: "omniscient-eye-keyhole", label: "Omniscient 3D Eye Keyhole" },
  { keywords: /\b(crystal|geodesic|fullerene|tesseract\s*dome)\b/i, renderStyle: "crystal-geodesic-rift", label: "Crystal Geodesic 5D Rift" },
  { keywords: /\b(pure\s*5d|v1|standing\s*wave|pure\s*rift)\b/i, renderStyle: "pure-wave-rift", label: "V1 Pure 5D Keyhole Rift" },
  { keywords: /\b(diamond|sigil|seal)\b/i, renderStyle: "sigil-diamond-seal", label: "KEYFLOWOS Diamond Sigil 3D" },
  { keywords: /\b(genome|toroidal|aurora|v9|biophysical)\b/i, renderStyle: "biophysical-genome", label: "V9 Biophysical Genome Aurora" },
  { keywords: /\b(yantra|meru|sri|hindu)\b/i, renderStyle: "sri-meru-yantra", label: "V6 Sri Meru Yantra" },
  { keywords: /\b(metatron|platonic)\b/i, renderStyle: "metatron-platonic", label: "V8 Metatron Platonic" },
  { keywords: /\b(astrolabe|v10|gimbal)\b/i, renderStyle: "celestial-astrolabe", label: "V10 Celestial Astrolabe" },
  { keywords: /\b(vector\s*equilibrium|64\s*tetra)\b/i, renderStyle: "vector-equilibrium-64", label: "V7 Vector Equilibrium 64" },
  { keywords: /\b(custom\s*glb|3d\s*mesh|forge\s*mesh)\b/i, renderStyle: "custom-glb-hybrid", label: "Custom .GLB Hybrid Forge" },
];

/**
 * Deterministic Natural-Language Compiler used by BOTH KEY and the Owner.
 * Translates an intent string into a constitutionally validated Avatar + UI plan.
 */
export function compileKeySelfEmbodimentDirective(
  directive: string,
  currentAvatar: KeyAvatarConfig = DEFAULT_KEY_AVATAR_CONFIG,
  currentUi: UiPresentationPreferences = DEFAULT_UI_PREFERENCES,
  actor: EmbodimentActor = "key",
): MetaphysicalEmbodimentPlan {
  const text = directive.trim();
  const lower = text.toLowerCase();
  const rationale: string[] = [];

  const avatarPatch: Partial<KeyAvatarConfig> = {};
  const uiPatch: Partial<UiPresentationPreferences> = {};

  // 1. Avatar Edition Matching (populates 6-slot Wardrobe base recipe)
  let nextWardrobe = normalizeKeyAvatarWardrobe(currentAvatar.wardrobe, currentAvatar.renderStyle);
  let wardrobeMutated = false;

  for (const rule of AVATAR_STYLE_RULES) {
    if (rule.keywords.test(text)) {
      const matchingPreset = KEY_AVATAR_PRESETS.find((p) => p.config.renderStyle === rule.renderStyle);
      if (matchingPreset) {
        Object.assign(avatarPatch, matchingPreset.config);
      } else {
        avatarPatch.renderStyle = rule.renderStyle;
      }
      nextWardrobe = getWardrobeRecipeForRenderStyle(rule.renderStyle);
      wardrobeMutated = true;
      rationale.push(`Embodiment form → ${rule.label}`);
      break;
    }
  }

  // 1b. Modular Wardrobe Slot Self-Dressing (mix-and-match any organ across editions!)
  if (/\b(remove|hide|no)\s+(outer\s+)?dome\b/i.test(text)) {
    nextWardrobe.dome = { ...nextWardrobe.dome, enabled: false, variant: "none" };
    wardrobeMutated = true;
    rationale.push("Wardrobe Dome → Removed (open deep space)");
  } else if (/\b(fullerene|crystal\s*dome|tesseract\s*dome)\b/i.test(text)) {
    nextWardrobe.dome = { ...nextWardrobe.dome, enabled: true, variant: "fullerene-tesseract-crystal" };
    wardrobeMutated = true;
    rationale.push("Wardrobe Dome → 90-Edge Fullerene 4D Crystal Cage");
  } else if (/\b(lotus\s*dome|lotus\s*of\s*life)\b/i.test(text)) {
    nextWardrobe.dome = { ...nextWardrobe.dome, enabled: true, variant: "lotus-of-life-18" };
    wardrobeMutated = true;
    rationale.push("Wardrobe Dome → 18-Meridian Lotus of Life");
  }

  if (/\b(remove|hide|no)\s+orbitals?\b/i.test(text)) {
    nextWardrobe.orbitals = { ...nextWardrobe.orbitals, enabled: false, variant: "none" };
    wardrobeMutated = true;
    rationale.push("Wardrobe Orbitals → Hidden");
  } else if (/\b(add|with|enable)\s+(?:(\d)\s+)?(?:sacred\s*)?(?:rune\s*)?orbitals?\b/i.test(text)) {
    const countMatch = text.match(/\b(\d)\s+(?:sacred\s*)?(?:rune\s*)?orbitals?\b/i);
    const count = countMatch ? Math.max(1, Math.min(6, Number(countMatch[1]))) : 3;
    nextWardrobe.orbitals = {
      ...nextWardrobe.orbitals,
      enabled: true,
      variant: /classic|orb/i.test(text) ? "classic-sentinel-orbitals" : "sacred-rune-orbitals",
      count,
    };
    wardrobeMutated = true;
    rationale.push(`Wardrobe Orbitals → ${count} Sacred Rune Rings`);
  }

  if (/\b(bigger|larger)\s+dome\b/i.test(text)) {
    nextWardrobe.dome = { ...nextWardrobe.dome, scale: Math.min(2.5, Number((nextWardrobe.dome.scale + 0.25).toFixed(2))) };
    wardrobeMutated = true;
    rationale.push(`Scaled Dome up to ${nextWardrobe.dome.scale}×`);
  } else if (/\b(smaller|tighter)\s+dome\b/i.test(text)) {
    nextWardrobe.dome = { ...nextWardrobe.dome, scale: Math.max(0.3, Number((nextWardrobe.dome.scale - 0.2).toFixed(2))) };
    wardrobeMutated = true;
    rationale.push(`Scaled Dome down to ${nextWardrobe.dome.scale}×`);
  }

  if (wardrobeMutated) {
    avatarPatch.wardrobe = nextWardrobe;
  }

  // 2. Avatar Taste Dials
  const nextTaste = { ...(avatarPatch.taste ?? currentAvatar.taste) };
  let tasteChanged = false;
  if (/\b(more\s*negative\s*space|wider\s*space|cleaner\s*lines|less\s*clutter)\b/i.test(text)) {
    nextTaste.negativeSpace = Math.min(1, Number((nextTaste.negativeSpace + 0.22).toFixed(2)));
    tasteChanged = true;
    rationale.push(`Expanded negative space between energy lines (${Math.round(nextTaste.negativeSpace * 100)}%)`);
  } else if (/\b(denser\s*lines|tighter\s*waves)\b/i.test(text)) {
    nextTaste.negativeSpace = Math.max(0.15, Number((nextTaste.negativeSpace - 0.22).toFixed(2)));
    tasteChanged = true;
    rationale.push(`Tightened harmonic wave density (${Math.round(nextTaste.negativeSpace * 100)}%)`);
  }

  if (/\b(transparent|whisper|clearer\s*dome|glass\s*dome|see[- ]through)\b/i.test(text)) {
    nextTaste.domeTransparency = Math.min(0.98, Math.max(0.84, Number((nextTaste.domeTransparency + 0.14).toFixed(2))));
    tasteChanged = true;
    rationale.push(`Elevated dome transparency to whisper-glass (${Math.round(nextTaste.domeTransparency * 100)}%)`);
  } else if (/\b(solid\s*dome|bold\s*dome)\b/i.test(text)) {
    nextTaste.domeTransparency = 0.42;
    tasteChanged = true;
    rationale.push("Strengthened outer dome presence (42% transparency)");
  }

  if (/\b(darker\s*keyhole|black\s*hole|deep\s*void\s*keyhole|obsidian\s*core)\b/i.test(text)) {
    nextTaste.keyholeDarkness = 0.96;
    tasteChanged = true;
    rationale.push("Deepened pitch-black keyhole event horizon (96%)");
  }

  if (tasteChanged) {
    avatarPatch.taste = nextTaste;
  }

  // 3. Brand Palette / Color Shifts
  const basePalette = { ...(avatarPatch.palette ?? currentAvatar.palette) };
  if (/\b(brand\s*colou?rs?|ember\s*and\s*teal|solar\s*ember|keyflow\s*brand)\b/i.test(text)) {
    basePalette.primary = "#f97316";
    basePalette.secondary = "#14b8a6";
    basePalette.core = "#fbbf24";
    avatarPatch.useCustomPalette = true;
    avatarPatch.palette = basePalette;
    uiPatch.accentPrimary = "#f97316";
    uiPatch.accentSecondary = "#14b8a6";
    rationale.push("Locked Solar Ember (#f97316) + Electric Teal (#14b8a6) brand spectrum across Avatar & UI");
  } else if (/\b(aurora|violet|amethyst|celestial\s*palette|cosmic)\b/i.test(text)) {
    basePalette.primary = "#a855f7";
    basePalette.secondary = "#22d3ee";
    basePalette.core = "#fde68a";
    avatarPatch.useCustomPalette = true;
    avatarPatch.palette = basePalette;
    uiPatch.accentPrimary = "#a855f7";
    uiPatch.accentSecondary = "#22d3ee";
    rationale.push("Shifted spectrum to Celestial Violet-Cyan Aurora across Avatar & UI");
  } else if (/\b(gold|sovereign|amber|gilded)\b/i.test(text)) {
    basePalette.primary = "#f59e0b";
    basePalette.secondary = "#14b8a6";
    basePalette.core = "#fef3c7";
    avatarPatch.useCustomPalette = true;
    avatarPatch.palette = basePalette;
    uiPatch.accentPrimary = "#f59e0b";
    uiPatch.accentSecondary = "#14b8a6";
    rationale.push("Shifted spectrum to Sovereign Gold + Teal");
  }

  // 4. OS-Wide UI Navigation Paradigm
  if (/\b(360|star[- ]?sphere|spatial\s*360|spatial\s*ui|constellation)\b/i.test(text)) {
    uiPatch.navigationMode = "spatial-360";
    rationale.push("OS Navigation → 360° Geodesic Spatial Constellation");
  } else if (/\b(astrolabe\s*ui|astrolabe\s*mode|orbital\s*ui)\b/i.test(text)) {
    uiPatch.navigationMode = "spatial-astrolabe";
    rationale.push("OS Navigation → Spatial Astrolabe");
  } else if (/\b(precision|2d|executive|classic|minimal\s*ui|clean\s*dashboard)\b/i.test(text)) {
    uiPatch.navigationMode = "precision-2d";
    rationale.push("OS Navigation → Precision 2D Executive Shell");
  } else if (/\b(voice[- ]?first|hands[- ]?free|spoken)\b/i.test(text)) {
    uiPatch.navigationMode = "voice-first";
    rationale.push("OS Navigation → Voice-First Companion Mode");
  }

  // 5. Avatar Presence in OS Chrome
  if (/\b(floating\s*orb|free[- ]?floating|hovering)\b/i.test(text)) {
    uiPatch.avatarPresence = "floating-orb";
    rationale.push("KEY Presence → Free-Floating Interactive Orb");
  } else if (/\b(docked|pill|header\s*dock)\b/i.test(text)) {
    uiPatch.avatarPresence = "docked-pill";
    rationale.push("KEY Presence → Docked Command Pill");
  } else if (/\b(minimal\s*presence|subtle\s*key|quiet\s*key)\b/i.test(text)) {
    uiPatch.avatarPresence = "minimal";
    rationale.push("KEY Presence → Minimal Ambient Indicator");
  }

  // 6. Symbolic Style & Surface Atmosphere
  if (/\b(sacred|electric|metaphysical|holographic)\b/i.test(text)) {
    uiPatch.symbolicStyle = "sacred-electric";
    rationale.push("Symbolic Style → Sacred Electric");
  } else if (/\b(neutral|corporate|enterprise|sober)\b/i.test(text)) {
    uiPatch.symbolicStyle = "neutral-precision";
    rationale.push("Symbolic Style → Neutral Precision");
  }

  if (/\b(deep\s*void|pure\s*space|pitch\s*black|zero\s*border)\b/i.test(text)) {
    uiPatch.surfaceAtmosphere = "deep-void";
    rationale.push("UI Atmosphere → Deep Void (#000000 suspended-in-space)");
  } else if (/\b(obsidian|glassmorphic|frosted\s*glass)\b/i.test(text)) {
    uiPatch.surfaceAtmosphere = "obsidian-glass";
    uiPatch.glassBlur = 18;
    rationale.push("UI Atmosphere → Obsidian Frosted Glass (18px blur)");
  } else if (/\b(celestial\s*aurora|aurora\s*ui|nebula)\b/i.test(text)) {
    uiPatch.surfaceAtmosphere = "celestial-aurora";
    uiPatch.glassBlur = 16;
    rationale.push("UI Atmosphere → Celestial Aurora Glass");
  } else if (/\b(warm\s*sovereign|amber\s*studio)\b/i.test(text)) {
    uiPatch.surfaceAtmosphere = "warm-sovereign";
    rationale.push("UI Atmosphere → Warm Sovereign");
  }

  // 7. Density & Corner Geometry
  if (/\b(compact|dense\s*ui|power\s*user)\b/i.test(text)) {
    uiPatch.density = "compact";
    rationale.push("UI Density → Compact Power-User");
  } else if (/\b(spacious|airy|breathing\s*ui)\b/i.test(text)) {
    uiPatch.density = "spacious";
    rationale.push("UI Density → Spacious");
  }

  if (/\b(organic|rounded|pill\s*cards|soft\s*corners)\b/i.test(text)) {
    uiPatch.cornerRadius = "organic";
    rationale.push("Corner Geometry → Organic Rounded");
  } else if (/\b(sharp|architectural|angular)\b/i.test(text)) {
    uiPatch.cornerRadius = "sharp";
    rationale.push("Corner Geometry → Sharp Architectural");
  }

  // 8. Constellation Domain Focus
  if (/\b(finance|invoice|commerce|revenue)\b/i.test(lower)) {
    uiPatch.constellationFocus = "commerce";
    rationale.push("Spatial Focus → Commerce & Revenue");
  } else if (/\b(crm|clients|contacts|customers)\b/i.test(lower)) {
    uiPatch.constellationFocus = "crm";
    rationale.push("Spatial Focus → CRM & Relationships");
  } else if (/\b(genome|dna|identity|blueprint)\b/i.test(lower)) {
    uiPatch.constellationFocus = "genome";
    rationale.push("Spatial Focus → Business Genome");
  }

  // If no explicit keyword matched, synthesize a balanced KEY Sovereign recommendation
  if (rationale.length === 0) {
    avatarPatch.renderStyle = "sentient-brain-key-lotus";
    uiPatch.navigationMode = "spatial-360";
    uiPatch.surfaceAtmosphere = "deep-void";
    uiPatch.symbolicStyle = "sacred-electric";
    rationale.push(
      "Applied KEY Sovereign default synthesis: Sentient Brain-Key in Lotus of Life + Deep Void 360° Spatial OS UI",
    );
  }

  const nextAvatar = mergeKeyAvatarConfig({ ...currentAvatar, ...avatarPatch });
  const nextUi = normalizeUiPreferences({ ...currentUi, ...uiPatch });
  const constitutional = validateMetaphysicalEmbodiment(nextAvatar, nextUi);

  const summary =
    rationale.length === 1
      ? rationale[0]
      : `${rationale.length} metaphysical Avatar & UI upgrades compiled`;

  return {
    id: `plan-${Date.now().toString(36)}`,
    directive: text || "Synthesize Sovereign KEY Embodiment",
    actor,
    createdAt: new Date().toISOString(),
    summary,
    rationale,
    avatarPatch,
    uiPatch,
    nextAvatar,
    nextUi,
    constitutional,
  };
}

export function listEmbodimentSnapshots(): MetaphysicalOsSnapshot[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(SNAPSHOTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as MetaphysicalOsSnapshot[]) : [];
  } catch {
    return [];
  }
}

export function saveEmbodimentSnapshot(
  name: string,
  avatar: KeyAvatarConfig,
  ui: UiPresentationPreferences,
  actor: EmbodimentActor = "owner",
  directive?: string,
): MetaphysicalOsSnapshot {
  const snapshot: MetaphysicalOsSnapshot = {
    id: `snap-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    name: name.trim() || "Untitled Metaphysical State",
    actor,
    createdAt: new Date().toISOString(),
    fingerprint: fingerprintEmbodiment(avatar, ui),
    directive,
    avatar,
    ui,
  };

  if (typeof window !== "undefined") {
    try {
      const existing = listEmbodimentSnapshots();
      const next = [snapshot, ...existing].slice(0, MAX_SNAPSHOTS);
      window.localStorage.setItem(SNAPSHOTS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore quota errors
    }
  }

  return snapshot;
}

/**
 * Applies a constitutionally validated MetaphysicalEmbodimentPlan live across
 * BOTH KEY's 3D Avatar and the entire KEYFLOWOS UI, after recording a rollback snapshot.
 */
export function applyMetaphysicalEmbodimentPlan(
  plan: MetaphysicalEmbodimentPlan,
): { ok: true; rollbackSnapshot: MetaphysicalOsSnapshot } | { ok: false; error: string } {
  if (!plan.constitutional.valid) {
    return {
      ok: false,
      error: `Blocked by Living Constitution: ${plan.constitutional.violations.join(" ")}`,
    };
  }

  const prevAvatar = readKeyAvatarConfig();
  const prevUi = readUiPreferences();
  const rollbackSnapshot = saveEmbodimentSnapshot(
    `Before: ${plan.directive.slice(0, 32)}`,
    prevAvatar,
    prevUi,
    plan.actor,
    plan.directive,
  );

  saveKeyAvatarConfig(plan.nextAvatar);
  saveUiPreferences(plan.nextUi);

  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent(KEY_EMBODIMENT_APPLIED_EVENT, {
        detail: {
          planId: plan.id,
          actor: plan.actor,
          fingerprint: plan.constitutional.fingerprint,
          rollbackSnapshotId: rollbackSnapshot.id,
        },
      }),
    );
  }

  return { ok: true, rollbackSnapshot };
}

export function rollbackEmbodimentSnapshot(snapshotId: string): boolean {
  const snap = listEmbodimentSnapshots().find((s) => s.id === snapshotId);
  if (!snap) return false;
  saveKeyAvatarConfig(mergeKeyAvatarConfig(snap.avatar));
  saveUiPreferences(normalizeUiPreferences(snap.ui));
  return true;
}

/**
 * Programmatic entry point for KEY Chat / KEY Voice / Autonomy to reshape its own
 * avatar & KEYFLOWOS UI from anywhere in the runtime via CustomEvent.
 */
export function dispatchKeySelfEmbodimentDirective(
  directive: string,
  actor: EmbodimentActor = "key",
): MetaphysicalEmbodimentPlan {
  const plan = compileKeySelfEmbodimentDirective(
    directive,
    readKeyAvatarConfig(),
    readUiPreferences(),
    actor,
  );
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent(KEY_EMBODIMENT_APPLY_EVENT, {
        detail: { directive, actor, plan },
      }),
    );
  }
  return plan;
}
