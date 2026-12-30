"use client";

import { useState } from "react";
import { AlertCircle, Check, Code2, Copy, Globe, Search, ShieldCheck } from "lucide-react";
import {
  generateCompleteBrandPacket,
  slugifyBusinessName,
  validatePixelIds,
  type BrandSetupDraft,
} from "@/lib/brand-setup/brand-setup-engine";
import { cn } from "@/lib/utils";

export function WebsiteSeoStep({
  draft,
  onChange,
}: {
  draft: BrandSetupDraft;
  onChange: (patch: Partial<BrandSetupDraft>) => void;
}) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const origin = typeof window !== "undefined" ? window.location.origin : "https://keyflowos.com";
  const packet = generateCompleteBrandPacket(draft, origin);
  const pixelValidation = validatePixelIds(draft.pixels);
  const effectiveSlug = slugifyBusinessName(draft.slug || draft.businessName || "my-business");

  const copyText = (key: string, text: string) => {
    void navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey((c) => (c === key ? null : c)), 1800);
  };

  return (
    <div className="space-y-5">
      {/* Website Strategy: Build vs Plug-In */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => onChange({ websiteStrategy: "build", storeEnabled: true })}
          className={cn(
            "rounded-2xl border p-4 text-left transition-all",
            draft.websiteStrategy === "build"
              ? "border-orange-400/60 bg-orange-500/12 text-white"
              : "border-white/[0.09] bg-[#080a10] text-neutral-300 hover:border-white/25",
          )}
        >
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Globe className="h-4 w-4 text-orange-400" />
            Build with KEYFLOWOS Storefront
          </div>
          <p className="text-xs text-neutral-400 mt-1">
            Instant hosted booking, catalog, checkout, lead forms &amp; SEO at /book/{effectiveSlug}.
          </p>
        </button>

        <button
          type="button"
          onClick={() => onChange({ websiteStrategy: "plugin" })}
          className={cn(
            "rounded-2xl border p-4 text-left transition-all",
            draft.websiteStrategy === "plugin"
              ? "border-teal-400/60 bg-teal-500/12 text-white"
              : "border-white/[0.09] bg-[#080a10] text-neutral-300 hover:border-white/25",
          )}
        >
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Code2 className="h-4 w-4 text-teal-400" />
            Plug Into Your Existing Website
          </div>
          <p className="text-xs text-neutral-400 mt-1">
            Keep WordPress, Shopify, Webflow, Wix or custom HTML and embed KEYFLOWOS checkout + CRM in 1 script tag.
          </p>
        </button>
      </div>

      {/* Storefront URL / Plug-in Snippet */}
      <div className="rounded-2xl border border-white/[0.09] bg-[#080a10] p-4 space-y-3.5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1">
            <label className="text-xs font-medium text-neutral-400">KEYFLOWOS Storefront Handle (Slug)</label>
            <div className="flex items-center rounded-xl border border-white/[0.12] bg-black/50 overflow-hidden">
              <span className="px-3 py-2 text-xs font-mono text-neutral-500 border-r border-white/[0.08]">/book/</span>
              <input
                type="text"
                value={draft.slug}
                onChange={(e) => onChange({ slug: slugifyBusinessName(e.target.value) })}
                placeholder={effectiveSlug}
                className="flex-1 bg-transparent px-3 py-2 text-sm font-mono text-white outline-none"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium text-neutral-400">Existing Website / Custom Domain URL</label>
            <input
              type="url"
              value={draft.existingWebsiteUrl}
              onChange={(e) => onChange({ existingWebsiteUrl: e.target.value })}
              placeholder="https://yourbusiness.com"
              className="w-full rounded-xl border border-white/[0.12] bg-black/50 px-3 py-2 text-sm text-white placeholder:text-neutral-500 focus:border-teal-400/60 outline-none"
            />
          </div>
        </div>

        <div className="rounded-xl border border-white/[0.08] bg-black/55 p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[10px] uppercase tracking-wider text-teal-300">
              1-Line Website Plug-In &amp; Pixel Embed Script
            </span>
            <button
              type="button"
              onClick={() => copyText("embed", packet.embedSnippet)}
              className="inline-flex items-center gap-1 rounded-lg border border-white/[0.12] bg-white/[0.04] px-2.5 py-1 text-[11px] text-white hover:border-teal-400/50"
            >
              {copiedKey === "embed" ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
              {copiedKey === "embed" ? "Copied" : "Copy Script"}
            </button>
          </div>
          <code className="block font-mono text-[11px] text-neutral-300 break-all">{packet.embedSnippet}</code>
        </div>
      </div>

      {/* SEO Engine + Live Google SERP Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 rounded-2xl border border-white/[0.09] bg-[#080a10] p-4 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Search className="h-4 w-4 text-teal-400" />
            Search Engine Optimization (SEO)
          </div>

          <div className="space-y-1">
            <div className="flex justify-between text-xs">
              <label className="text-neutral-400">SEO Page Title</label>
              <span className="font-mono text-[10px] text-neutral-500">{(draft.seoTitle || packet.seoTitle).length}/60</span>
            </div>
            <input
              type="text"
              value={draft.seoTitle}
              onChange={(e) => onChange({ seoTitle: e.target.value })}
              placeholder={packet.seoTitle}
              className="w-full rounded-xl border border-white/[0.12] bg-black/50 px-3 py-2 text-sm text-white outline-none focus:border-teal-400/60"
            />
          </div>

          <div className="space-y-1">
            <div className="flex justify-between text-xs">
              <label className="text-neutral-400">Meta Description</label>
              <span className="font-mono text-[10px] text-neutral-500">{(draft.seoDescription || packet.seoDescription).length}/160</span>
            </div>
            <textarea
              rows={2}
              value={draft.seoDescription}
              onChange={(e) => onChange({ seoDescription: e.target.value })}
              placeholder={packet.seoDescription}
              className="w-full rounded-xl border border-white/[0.12] bg-black/50 px-3 py-2 text-sm text-white outline-none focus:border-teal-400/60 resize-none"
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium text-neutral-400">Target SEO Keywords (comma-separated)</label>
            <input
              type="text"
              value={draft.seoKeywords.join(", ")}
              onChange={(e) =>
                onChange({
                  seoKeywords: e.target.value
                    .split(",")
                    .map((k) => k.trim())
                    .filter(Boolean),
                })
              }
              placeholder={packet.seoKeywords.join(", ")}
              className="w-full rounded-xl border border-white/[0.12] bg-black/50 px-3 py-2 text-sm text-white outline-none focus:border-teal-400/60"
            />
          </div>
        </div>

        {/* Live Google Search Preview + JSON-LD */}
        <div className="lg:col-span-5 rounded-2xl border border-white/[0.09] bg-[#080a10] p-4 space-y-3">
          <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-neutral-400">
            Live Google Search Result Preview
          </div>
          <div className="rounded-xl border border-white/[0.08] bg-black/60 p-3.5 space-y-1">
            <div className="text-[11px] text-emerald-400 truncate">
              {draft.websiteStrategy === "plugin" && draft.existingWebsiteUrl
                ? draft.existingWebsiteUrl
                : `${origin}/book/${effectiveSlug}`}
            </div>
            <div className="text-sm font-semibold text-sky-300 leading-snug">
              {draft.seoTitle || packet.seoTitle}
            </div>
            <p className="text-xs text-neutral-400 leading-relaxed line-clamp-3">
              {draft.seoDescription || packet.seoDescription}
            </p>
          </div>
          <div className="flex items-center justify-between pt-1">
            <span className="text-xs text-neutral-400">JSON-LD LocalBusiness Schema</span>
            <button
              type="button"
              onClick={() => copyText("schema", packet.jsonLdSchema)}
              className="inline-flex items-center gap-1 rounded-lg border border-white/[0.1] bg-white/[0.04] px-2.5 py-1 text-[11px] text-neutral-200 hover:border-teal-400/40"
            >
              {copiedKey === "schema" ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
              {copiedKey === "schema" ? "Copied" : "Copy Schema"}
            </button>
          </div>
        </div>
      </div>

      {/* Ad & Analytics Tracking Pixels */}
      <div className="rounded-2xl border border-white/[0.09] bg-[#080a10] p-4 space-y-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-white">
          <ShieldCheck className="h-4 w-4 text-orange-400" />
          Ads &amp; Analytics Tracking Pixels (Meta, Google GA4, Google Ads, TikTok)
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {(
            [
              { key: "metaPixelId", label: "Meta (FB/IG) Pixel ID", placeholder: "123456789012345" },
              { key: "ga4MeasurementId", label: "Google Analytics (GA4)", placeholder: "G-XXXXXXXXXX" },
              { key: "googleAdsId", label: "Google Ads Tag", placeholder: "AW-123456789" },
              { key: "tiktokPixelId", label: "TikTok Pixel ID", placeholder: "C123456789ABCDEF" },
            ] as const
          ).map((px) => {
            const check = pixelValidation[px.key];
            return (
              <div key={px.key} className="space-y-1">
                <label className="text-xs font-medium text-neutral-400">{px.label}</label>
                <input
                  type="text"
                  value={draft.pixels[px.key]}
                  onChange={(e) =>
                    onChange({ pixels: { ...draft.pixels, [px.key]: e.target.value.trim() } })
                  }
                  placeholder={px.placeholder}
                  className={cn(
                    "w-full rounded-xl border bg-black/50 px-3 py-2 text-xs font-mono text-white placeholder:text-neutral-600 outline-none",
                    check.valid ? "border-white/[0.12] focus:border-orange-400/60" : "border-rose-400/60",
                  )}
                />
                {!check.valid && check.hint && (
                  <p className="flex items-center gap-1 text-[10px] text-rose-300">
                    <AlertCircle className="h-3 w-3 shrink-0" />
                    {check.hint}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
