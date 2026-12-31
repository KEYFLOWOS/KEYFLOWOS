"use client";

import { RotateCcw, Sparkles } from "lucide-react";
import {
  saveKeyAvatarConfig,
  type KeyAvatarConfig,
} from "@/lib/key-avatar/key-avatar-config";
import {
  WARDROBE_SLOT_ORDER,
  WARDROBE_SLOTS_REGISTRY,
  getWardrobeRecipeForRenderStyle,
  normalizeKeyAvatarWardrobe,
  type KeyAvatarWardrobeConfig,
  type WardrobeSlotConfig,
  type WardrobeSlotId,
} from "@/lib/key-avatar/key-avatar-wardrobe";
import { fireSensory } from "@/lib/sensory/sensory-engine";

function WardrobeSlider({
  label,
  value,
  min,
  max,
  step,
  suffix = "",
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  suffix?: string;
  onChange: (v: number) => void;
}) {
  return (
    <label className="block space-y-1">
      <div className="flex items-center justify-between text-xs">
        <span className="text-[hsl(30_14%_74%)]">{label}</span>
        <span className="font-mono text-[11px] text-[hsl(24_95%_66%)]">
          {Number(value.toFixed(2))}
          {suffix}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-[hsl(24_95%_55%)] cursor-pointer"
      />
    </label>
  );
}

/**
 * Unified 6-Slot Wardrobe Inspector — ZERO DEAD TOGGLES.
 * Every control maps 1:1 to a live 3D slot in `KeyWardrobeScene`.
 */
export function KeyWardrobePanel({
  config,
  selectedSlot,
  onSelectSlot,
}: {
  config: KeyAvatarConfig;
  selectedSlot: WardrobeSlotId;
  onSelectSlot: (slot: WardrobeSlotId) => void;
}) {
  const wardrobe: KeyAvatarWardrobeConfig = normalizeKeyAvatarWardrobe(
    config.wardrobe,
    config.renderStyle,
  );
  const slotMeta = WARDROBE_SLOTS_REGISTRY[selectedSlot];
  const slot: WardrobeSlotConfig = wardrobe[selectedSlot];

  const updateSlot = (updater: (prev: WardrobeSlotConfig) => WardrobeSlotConfig) => {
    const nextSlot = updater(slot);
    const nextWardrobe: KeyAvatarWardrobeConfig = {
      ...wardrobe,
      [selectedSlot]: nextSlot,
    };
    saveKeyAvatarConfig({
      ...config,
      presetId: "custom-wardrobe",
      wardrobe: nextWardrobe,
    });
  };

  const resetSlot = () => {
    const defaultRecipe = getWardrobeRecipeForRenderStyle(config.renderStyle);
    const nextWardrobe: KeyAvatarWardrobeConfig = {
      ...wardrobe,
      [selectedSlot]: defaultRecipe[selectedSlot],
    };
    saveKeyAvatarConfig({ ...config, wardrobe: nextWardrobe });
    fireSensory("detent");
  };

  return (
    <div className="space-y-3">
      {/* 6-Slot Switcher Pills with Live Active Indicator Dots */}
      <div className="rounded-2xl border border-[hsl(24_95%_55%/0.25)] bg-[hsl(24_95%_55%/0.05)] p-2.5 space-y-2">
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-[hsl(24_95%_68%)]">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Dress KEY · 6 Live Layers</span>
          </span>
          <span className="text-[10px] text-[hsl(30_12%_58%)]">Pinch canvas to resize</span>
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          {WARDROBE_SLOT_ORDER.map((id) => {
            const meta = WARDROBE_SLOTS_REGISTRY[id];
            const s = wardrobe[id];
            const isSelected = selectedSlot === id;
            const isActive = s.enabled && s.variant !== "none";
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  fireSensory("tick");
                  onSelectSlot(id);
                }}
                className={`flex items-center justify-between gap-1 rounded-xl px-2.5 py-2 text-[11px] font-medium transition-all ${
                  isSelected
                    ? "bg-[hsl(24_95%_53%)] text-white shadow-sm shadow-orange-500/25"
                    : "border border-white/[0.08] bg-white/[0.03] text-[hsl(30_14%_76%)] hover:border-white/[0.2]"
                }`}
              >
                <span className="truncate">{meta.shortLabel}</span>
                <span
                  className={`h-1.5 w-1.5 rounded-full shrink-0 ${
                    isActive
                      ? isSelected
                        ? "bg-white"
                        : "bg-emerald-400"
                      : "bg-white/20"
                  }`}
                />
              </button>
            );
          })}
        </div>
      </div>

      {/* Selected Slot Master Header + Live Enable Toggle */}
      <div className="rounded-2xl border border-white/[0.08] bg-white/[0.02] p-3 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="text-xs font-semibold text-white">{slotMeta.label}</div>
            <div className="text-[10px] text-[hsl(30_12%_58%)]">{slotMeta.description}</div>
          </div>
          <button
            type="button"
            onClick={() => {
              fireSensory("detent");
              updateSlot((prev) => ({
                ...prev,
                enabled: !prev.enabled,
                variant:
                  !prev.enabled && prev.variant === "none"
                    ? (slotMeta.variants.find((v) => v.id !== "none")?.id ?? prev.variant)
                    : prev.variant,
              }));
            }}
            className={`inline-flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors ${
              slot.enabled && slot.variant !== "none"
                ? "bg-[hsl(24_95%_53%)] justify-end"
                : "bg-white/15 justify-start"
            }`}
            aria-label={`Toggle ${slotMeta.label}`}
          >
            <span className="h-5 w-5 rounded-full bg-white shadow-sm" />
          </button>
        </div>

        {/* Swappable Component Variants */}
        <div className="space-y-1.5">
          <div className="text-[10px] font-mono uppercase tracking-wider text-[hsl(30_12%_56%)]">
            Swap Component Variant
          </div>
          <div className="grid grid-cols-1 gap-1.5 max-h-52 overflow-y-auto pr-0.5">
            {slotMeta.variants.map((opt) => {
              const active = slot.variant === opt.id && (opt.id === "none" || slot.enabled);
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    fireSensory("confirm");
                    updateSlot((prev) => ({
                      ...prev,
                      variant: opt.id,
                      enabled: opt.id !== "none",
                    }));
                  }}
                  className={`w-full rounded-xl border px-2.5 py-2 text-left transition-all ${
                    active
                      ? "border-[hsl(24_95%_55%/0.6)] bg-[hsl(24_95%_55%/0.12)]"
                      : "border-white/[0.08] bg-white/[0.02] hover:border-white/[0.2]"
                  }`}
                >
                  <div className="text-[11px] font-semibold text-white">{opt.label}</div>
                  <div className="text-[10px] text-[hsl(30_12%_58%)] mt-0.5">{opt.tagline}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Live Moulding Sliders (100% Connected to 3D Scene!) */}
        <div className="pt-2 border-t border-white/[0.08] space-y-2.5">
          <WardrobeSlider
            label="Size / Scale"
            value={slot.scale}
            min={0.2}
            max={2.5}
            step={0.05}
            suffix="×"
            onChange={(v) => updateSlot((prev) => ({ ...prev, scale: v }))}
          />
          <WardrobeSlider
            label="Opacity / Visibility"
            value={slot.opacity}
            min={0.05}
            max={1.0}
            step={0.05}
            onChange={(v) => updateSlot((prev) => ({ ...prev, opacity: v }))}
          />
          <WardrobeSlider
            label="Motion Speed"
            value={slot.speed}
            min={-2.5}
            max={2.5}
            step={0.1}
            suffix="×"
            onChange={(v) => updateSlot((prev) => ({ ...prev, speed: v }))}
          />
          <WardrobeSlider
            label="Vertical Position (Y)"
            value={slot.position[1]}
            min={-1.5}
            max={1.5}
            step={0.05}
            onChange={(v) =>
              updateSlot((prev) => ({ ...prev, position: [prev.position[0], v, prev.position[2]] }))
            }
          />
          <WardrobeSlider
            label="Tilt / Pitch (X)"
            value={slot.rotation[0]}
            min={-3.14}
            max={3.14}
            step={0.05}
            suffix=" rad"
            onChange={(v) =>
              updateSlot((prev) => ({ ...prev, rotation: [v, prev.rotation[1], prev.rotation[2]] }))
            }
          />

          {selectedSlot === "orbitals" && (
            <WardrobeSlider
              label="Orbital Ring Count"
              value={slot.count ?? 3}
              min={1}
              max={6}
              step={1}
              onChange={(v) => updateSlot((prev) => ({ ...prev, count: Math.round(v) }))}
            />
          )}

          {/* Per-Slot Color Override */}
          <div className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-white/[0.03] px-2.5 py-2">
            <span className="text-[11px] text-[hsl(30_14%_74%)]">Layer Color Override</span>
            <div className="flex items-center gap-2">
              {slot.colorOverride && (
                <button
                  type="button"
                  onClick={() => updateSlot((prev) => ({ ...prev, colorOverride: null }))}
                  className="text-[10px] font-mono text-[hsl(30_12%_62%)] hover:text-white"
                >
                  Brand
                </button>
              )}
              <input
                type="color"
                value={slot.colorOverride ?? config.palette.primary}
                onChange={(e) => updateSlot((prev) => ({ ...prev, colorOverride: e.target.value }))}
                className="h-6 w-8 rounded border border-white/15 bg-transparent cursor-pointer"
              />
            </div>
          </div>

          <button
            type="button"
            onClick={resetSlot}
            className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/[0.1] bg-white/[0.03] px-3 py-1.5 text-[11px] text-[hsl(30_14%_74%)] hover:text-white"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            <span>Reset {slotMeta.shortLabel} Transform</span>
          </button>
        </div>
      </div>
    </div>
  );
}
