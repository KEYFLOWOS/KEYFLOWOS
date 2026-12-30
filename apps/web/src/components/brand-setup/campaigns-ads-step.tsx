"use client";

import { useState } from "react";
import { Check, Copy, Sparkles, Target } from "lucide-react";
import {
  generateCompleteBrandPacket,
  type BrandSetupDraft,
  type CampaignCadenceId,
} from "@/lib/brand-setup/brand-setup-engine";
import { ContentAutopilotPanel } from "./content-autopilot-panel";
import { AdRoiFunnelPanel } from "./ad-roi-funnel-panel";
import { cn } from "@/lib/utils";

const CADENCE_OPTIONS: ReadonlyArray<{ id: CampaignCadenceId; label: string; desc: string }> = [
  { id: "3x_week", label: "3× / week", desc: "12 posts / month" },
  { id: "5x_week", label: "5× / week", desc: "20 posts / month (Recommended)" },
  { id: "daily", label: "Daily", desc: "30 posts / month — max reach" },
];

export function CampaignsAdsStep({
  businessId,
  draft,
  onChange,
}: {
  businessId: string | null;
  draft: BrandSetupDraft;
  onChange: (patch: Partial<BrandSetupDraft>) => void;
}) {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const origin = typeof window !== "undefined" ? window.location.origin : "https://keyflowos.com";
  const packet = generateCompleteBrandPacket(draft, origin);

  const copyText = (id: string, text: string) => {
    void navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedId(id);
    window.setTimeout(() => setCopiedId((c) => (c === id ? null : c)), 1800);
  };

  return (
    <div className="space-y-6">
      {/* Always-On Content Engine Controls */}
      <div className="rounded-2xl border border-white/[0.09] bg-[#080a10] p-4 space-y-4">
        <div className="flex items-center gap-2 text-sm font-semibold text-white">
          <Sparkles className="h-4 w-4 text-orange-400" />
          Ongoing Content Engine &amp; Posting Cadence
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {CADENCE_OPTIONS.map((cad) => (
            <button
              key={cad.id}
              type="button"
              onClick={() => onChange({ campaignCadence: cad.id })}
              className={cn(
                "rounded-xl border p-3 text-left transition-all",
                draft.campaignCadence === cad.id
                  ? "border-orange-400/60 bg-orange-500/12 text-white"
                  : "border-white/[0.08] bg-white/[0.02] text-neutral-300 hover:border-white/20",
              )}
            >
              <div className="text-xs font-semibold">{cad.label}</div>
              <div className="text-[11px] text-neutral-400 mt-0.5">{cad.desc}</div>
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1">
            <label className="text-xs font-medium text-neutral-400">Ideal Customer / Target Audience</label>
            <input
              type="text"
              value={draft.targetAudience}
              onChange={(e) => onChange({ targetAudience: e.target.value })}
              placeholder="e.g. Busy professionals & local business owners aged 25-50"
              className="w-full rounded-xl border border-white/[0.12] bg-black/50 px-3 py-2 text-sm text-white placeholder:text-neutral-500 focus:border-orange-400/60 outline-none"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-neutral-400">Monthly Paid Ads Budget (USD)</label>
            <input
              type="number"
              min={50}
              step={50}
              value={draft.monthlyAdBudget}
              onChange={(e) => onChange({ monthlyAdBudget: Math.max(0, Number(e.target.value) || 0) })}
              className="w-full rounded-xl border border-white/[0.12] bg-black/50 px-3 py-2 text-sm font-mono text-white focus:border-teal-400/60 outline-none"
            />
          </div>
        </div>
      </div>

      {/* PKT-02: 30-Day Phone Content Autopilot (Media Upload + D-384 Approve + Batch Queue) */}
      <ContentAutopilotPanel businessId={businessId} draft={draft} />

      {/* PKT-03: Live Paid Ads & Pixel Conversion ROI Loop (Postgres Exact-Cent + Shapley) */}
      <AdRoiFunnelPanel businessId={businessId} draft={draft} />

      {/* Multi-Platform Paid Ads Blueprints */}
      <section className="space-y-3">
        <div>
          <h3 className="text-sm font-semibold text-white flex items-center gap-2">
            <Target className="h-4 w-4 text-orange-400" />
            Paid Ads Marketing Blueprints (Meta, Google Search &amp; TikTok)
          </h3>
          <p className="text-xs text-neutral-400">
            Copy-ready ad headlines, primary copy, targeting audiences, and daily budget split from your ${draft.monthlyAdBudget}/mo budget.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
          {packet.adBlueprints.map((ad, idx) => {
            const adKey = `ad-${idx}`;
            const fullCopy = `${ad.platform} (${ad.objective})\nHeadline: ${ad.headline}\nBody: ${ad.primaryText}\nCTA: ${ad.cta}\nTargeting: ${ad.targeting}\nDaily Budget: $${ad.suggestedDailyBudget}/day`;
            return (
              <div
                key={ad.platform}
                className="rounded-2xl border border-white/[0.09] bg-[#080a10] p-4 flex flex-col justify-between gap-3"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-white">{ad.platform}</span>
                    <span className="rounded-full bg-orange-500/15 border border-orange-400/30 px-2 py-0.5 font-mono text-[10px] text-orange-200">
                      ${ad.suggestedDailyBudget}/day
                    </span>
                  </div>
                  <div className="text-[11px] font-medium text-teal-300">{ad.objective}</div>
                  <div className="rounded-xl border border-white/[0.07] bg-black/50 p-2.5 space-y-1">
                    <div className="text-xs font-semibold text-white">{ad.headline}</div>
                    <p className="text-[11px] text-neutral-300 leading-relaxed">{ad.primaryText}</p>
                    <div className="inline-block mt-1 rounded-md bg-white/[0.08] px-2 py-0.5 text-[10px] font-semibold text-orange-200">
                      CTA: {ad.cta}
                    </div>
                  </div>
                  <div className="text-[10px] text-neutral-400">
                    <span className="text-neutral-300 font-medium">Audience:</span> {ad.targeting}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => copyText(adKey, fullCopy)}
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/[0.12] bg-white/[0.04] px-3 py-2 text-xs font-medium text-neutral-200 hover:border-orange-400/40"
                >
                  {copiedId === adKey ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedId === adKey ? "Copied Ad Brief" : "Copy Ad Brief"}
                </button>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
