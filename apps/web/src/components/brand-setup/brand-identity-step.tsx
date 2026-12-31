"use client";

import { Palette, Sparkles, Wand2 } from "lucide-react";
import {
  BRAND_PALETTE_PRESETS,
  BRAND_VOICE_OPTIONS,
  BUSINESS_MODE_PROFILES,
  computeContrastRatio,
  FONT_PAIRING_PRESETS,
  generateCompleteBrandPacket,
  slugifyBusinessName,
  svgToDataUri,
  synthesizeStudioLogoSvg,
  type BrandSetupDraft,
} from "@/lib/brand-setup/brand-setup-engine";
import { cn } from "@/lib/utils";

export function BrandIdentityStep({
  draft,
  onChange,
}: {
  draft: BrandSetupDraft;
  onChange: (patch: Partial<BrandSetupDraft>) => void;
}) {
  const contrast = computeContrastRatio(draft.primaryColor, "#070A12");
  const logoSrc =
    draft.logo.mode === "upload" && draft.logo.uploadedUrl
      ? draft.logo.uploadedUrl
      : svgToDataUri(
          synthesizeStudioLogoSvg({
            businessName: draft.businessName || "Your Brand",
            primaryColor: draft.primaryColor,
            secondaryColor: draft.secondaryColor,
            style: draft.logo.style,
            shape: draft.logo.shape,
            font: draft.logo.font,
            monogramOverride: draft.logo.monogramOverride,
          }),
        );

  const handleAutoGenerate = () => {
    const generated = generateCompleteBrandPacket({
      ...draft,
      tagline: "",
      headline: "",
      description: "",
      seoTitle: "",
      seoDescription: "",
      seoKeywords: [],
    });
    onChange({
      tagline: generated.tagline,
      headline: generated.headline,
      description: generated.description,
      slug: draft.slug || slugifyBusinessName(draft.businessName || "my-business"),
      seoTitle: generated.seoTitle,
      seoDescription: generated.seoDescription,
      seoKeywords: generated.seoKeywords,
    });
  };

  return (
    <div className="space-y-5">
      {/* 1-Click Brand Generator Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-orange-400/30 bg-gradient-to-r from-orange-500/12 via-[#090c14] to-teal-500/10 p-4">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Wand2 className="h-4 w-4 text-orange-400" />
            Fill Out Manually or Auto-Generate Complete Branding
          </div>
          <p className="text-xs text-neutral-300">
            Generates your tagline, headline, brand story, SEO copy, social bios, and launch offers instantly ($0).
          </p>
        </div>
        <button
          type="button"
          onClick={handleAutoGenerate}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#f97316] to-[#ea580c] px-4 py-2.5 text-xs font-semibold text-white shadow-[0_0_24px_-6px_rgba(249,115,22,0.6)] hover:brightness-110 transition-all shrink-0"
        >
          <Sparkles className="h-3.5 w-3.5" />
          Generate Brand Kit
        </button>
      </div>

      {/* Business Mode Selector */}
      <div className="space-y-2">
        <label className="text-xs font-medium text-neutral-400">Business Model / Mode</label>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {BUSINESS_MODE_PROFILES.map((profile) => {
            const active = draft.mode === profile.id;
            return (
              <button
                key={profile.id}
                type="button"
                onClick={() => onChange({ mode: profile.id, industry: draft.industry || profile.label })}
                className={cn(
                  "rounded-xl border p-3 text-left transition-all",
                  active
                    ? "border-orange-400/60 bg-orange-500/12 text-white"
                    : "border-white/[0.08] bg-white/[0.02] text-neutral-300 hover:border-white/20",
                )}
              >
                <div className="text-xs font-semibold">{profile.label}</div>
                <div className="text-[10px] text-neutral-400 mt-0.5 line-clamp-2">{profile.tagline}</div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Identity Fields + Live Brand Card */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 rounded-2xl border border-white/[0.09] bg-[#080a10] p-4 space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium text-neutral-400">Brand Name</label>
              <input
                type="text"
                value={draft.businessName}
                onChange={(e) =>
                  onChange({
                    businessName: e.target.value,
                    slug: draft.slug || slugifyBusinessName(e.target.value),
                  })
                }
                placeholder="Your Business Name"
                className="w-full rounded-xl border border-white/[0.12] bg-black/50 px-3 py-2 text-sm text-white outline-none focus:border-orange-400/60"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-neutral-400">Industry / Category</label>
              <input
                type="text"
                value={draft.industry}
                onChange={(e) => onChange({ industry: e.target.value })}
                placeholder="e.g. Wellness Studio, E-Commerce, Agency"
                className="w-full rounded-xl border border-white/[0.12] bg-black/50 px-3 py-2 text-sm text-white outline-none focus:border-orange-400/60"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium text-neutral-400">Tagline</label>
            <input
              type="text"
              value={draft.tagline}
              onChange={(e) => onChange({ tagline: e.target.value })}
              placeholder="Short memorable promise shown on your site & invoices"
              className="w-full rounded-xl border border-white/[0.12] bg-black/50 px-3 py-2 text-sm text-white outline-none focus:border-orange-400/60"
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium text-neutral-400">Brand Story / Description</label>
            <textarea
              rows={3}
              value={draft.description}
              onChange={(e) => onChange({ description: e.target.value })}
              placeholder="What you offer, who you serve, and why clients choose you..."
              className="w-full rounded-xl border border-white/[0.12] bg-black/50 px-3 py-2 text-sm text-white outline-none focus:border-orange-400/60 resize-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium text-neutral-400">City</label>
              <input
                type="text"
                value={draft.city}
                onChange={(e) => onChange({ city: e.target.value })}
                placeholder="City"
                className="w-full rounded-xl border border-white/[0.12] bg-black/50 px-3 py-2 text-sm text-white outline-none focus:border-teal-400/60"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-neutral-400">Country</label>
              <input
                type="text"
                value={draft.country}
                onChange={(e) => onChange({ country: e.target.value })}
                placeholder="Country"
                className="w-full rounded-xl border border-white/[0.12] bg-black/50 px-3 py-2 text-sm text-white outline-none focus:border-teal-400/60"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-neutral-400">Public Business Email</label>
              <input
                type="email"
                value={draft.email}
                onChange={(e) => onChange({ email: e.target.value })}
                placeholder="hello@yourbrand.com"
                className="w-full rounded-xl border border-white/[0.12] bg-black/50 px-3 py-2 text-sm text-white outline-none focus:border-teal-400/60"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-neutral-400">Public Phone</label>
              <input
                type="tel"
                value={draft.phone}
                onChange={(e) => onChange({ phone: e.target.value })}
                placeholder="+1 (555) 010-2030"
                className="w-full rounded-xl border border-white/[0.12] bg-black/50 px-3 py-2 text-sm text-white outline-none focus:border-teal-400/60"
              />
            </div>
          </div>
        </div>

        {/* Palette, Voice, Typography & Live Preview */}
        <div className="lg:col-span-5 space-y-4">
          <div className="rounded-2xl border border-white/[0.09] bg-[#080a10] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-white">
                <Palette className="h-3.5 w-3.5 text-orange-400" />
                Brand Colors
              </span>
              <span
                className={cn(
                  "rounded-full px-2 py-0.5 font-mono text-[10px]",
                  contrast >= 4.5
                    ? "bg-emerald-500/15 text-emerald-300 border border-emerald-400/30"
                    : "bg-amber-500/15 text-amber-300 border border-amber-400/30",
                )}
              >
                Contrast {contrast}:1 {contrast >= 4.5 ? "AA ✓" : ""}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <label className="flex items-center gap-2 rounded-xl border border-white/[0.1] bg-black/40 p-2 cursor-pointer">
                <input
                  type="color"
                  value={draft.primaryColor}
                  onChange={(e) => onChange({ primaryColor: e.target.value.toUpperCase() })}
                  className="h-7 w-7 rounded-lg bg-transparent cursor-pointer"
                />
                <div className="min-w-0">
                  <div className="text-[10px] text-neutral-400">Primary</div>
                  <div className="font-mono text-xs text-white">{draft.primaryColor}</div>
                </div>
              </label>
              <label className="flex items-center gap-2 rounded-xl border border-white/[0.1] bg-black/40 p-2 cursor-pointer">
                <input
                  type="color"
                  value={draft.secondaryColor}
                  onChange={(e) => onChange({ secondaryColor: e.target.value.toUpperCase() })}
                  className="h-7 w-7 rounded-lg bg-transparent cursor-pointer"
                />
                <div className="min-w-0">
                  <div className="text-[10px] text-neutral-400">Accent</div>
                  <div className="font-mono text-xs text-white">{draft.secondaryColor}</div>
                </div>
              </label>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {BRAND_PALETTE_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onChange({ primaryColor: p.primaryHex, secondaryColor: p.secondaryHex })}
                  className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.025] px-2.5 py-1 text-[10px] text-neutral-300 hover:border-white/25"
                >
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ background: `linear-gradient(135deg, ${p.primaryHex}, ${p.secondaryHex})` }}
                  />
                  {p.name}
                </button>
              ))}
            </div>

            <div className="space-y-1.5 pt-1">
              <label className="text-[11px] font-medium text-neutral-400">Voice &amp; Tone</label>
              <div className="grid grid-cols-2 gap-1.5">
                {BRAND_VOICE_OPTIONS.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => onChange({ voice: v.id })}
                    className={cn(
                      "rounded-xl border px-2.5 py-1.5 text-left text-[11px] font-medium transition-colors",
                      draft.voice === v.id
                        ? "border-teal-400/55 bg-teal-500/15 text-teal-200"
                        : "border-white/[0.08] bg-white/[0.02] text-neutral-300",
                    )}
                  >
                    {v.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-medium text-neutral-400">Font Pairing</label>
              <div className="grid grid-cols-2 gap-1.5">
                {FONT_PAIRING_PRESETS.map((fp) => (
                  <button
                    key={fp.id}
                    type="button"
                    onClick={() => onChange({ fontPairingId: fp.id })}
                    className={cn(
                      "rounded-xl border px-2.5 py-1.5 text-left transition-colors",
                      draft.fontPairingId === fp.id
                        ? "border-orange-400/55 bg-orange-500/12 text-white"
                        : "border-white/[0.08] bg-white/[0.02] text-neutral-300",
                    )}
                  >
                    <div className="text-[11px] font-semibold">{fp.label}</div>
                    <div className="text-[9px] text-neutral-400 truncate">{fp.headingFont}</div>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Live Multi-Surface Brand Card */}
          <div
            className="rounded-2xl border p-4 space-y-2.5"
            style={{
              borderColor: `${draft.primaryColor}44`,
              background: `linear-gradient(135deg, ${draft.primaryColor}14, #070910 55%, ${draft.secondaryColor}12)`,
            }}
          >
            <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-neutral-400">
              Live Storefront &amp; Invoice Header Preview
            </div>
            <div className="flex items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element -- live SVG/uploaded logo preview */}
              <img src={logoSrc} alt="" className="h-11 w-11 rounded-xl object-contain bg-black/50 p-1" />
              <div className="min-w-0">
                <div className="text-sm font-bold text-white truncate">
                  {draft.businessName || "Your Brand Name"}
                </div>
                <div className="text-xs text-neutral-300 truncate">
                  {draft.tagline || "Your signature brand promise"}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
