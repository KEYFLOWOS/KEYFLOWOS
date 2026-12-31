"use client";

import { useMemo, useState } from "react";
import {
  ArrowRight,
  Check,
  Code2,
  Copy,
  Globe,
  Megaphone,
  Palette,
  Rocket,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import {
  BRAND_PALETTE_PRESETS,
  BUSINESS_MODE_PROFILES,
  buildLaunchStudioBlueprint,
  generateBrandMonogramSvg,
  getBusinessModeProfile,
  type BrandPalettePreset,
  type BusinessModeId,
  type WebsiteStrategy,
} from "@/lib/key-void/launch-studio-engine";
import { updateBusiness } from "@/lib/client/quotes-identity-services";
import { buildWhatsAppLink, ownBusinessCountry } from "@/lib/whatsapp";

type StudioStep = 0 | 1 | 2 | 3 | 4;

const STEP_LABELS = ["Mode", "Brand", "Website", "SEO", "Launch"] as const;

export function KeyLaunchStudioCard({
  businessId,
  initialBusinessName,
  onClose,
  onOpenRoute,
  onSaved,
}: {
  businessId: string | null;
  initialBusinessName?: string;
  onClose: () => void;
  onOpenRoute: (href: string, label: string) => void;
  onSaved: (summary: string) => void;
}) {
  const [step, setStep] = useState<StudioStep>(0);
  const [mode, setMode] = useState<BusinessModeId>("services");
  const [businessName, setBusinessName] = useState(initialBusinessName || "");
  const [tagline, setTagline] = useState("");
  const [palette, setPalette] = useState<BrandPalettePreset>(BRAND_PALETTE_PRESETS[0]);
  const [websiteStrategy, setWebsiteStrategy] = useState<WebsiteStrategy>("build");
  const [existingWebsiteUrl, setExistingWebsiteUrl] = useState("");
  const [saving, setSaving] = useState(false);
  const [savedOk, setSavedOk] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const profile = useMemo(() => getBusinessModeProfile(mode), [mode]);
  const blueprint = useMemo(
    () =>
      buildLaunchStudioBlueprint({
        businessName,
        mode,
        tagline,
        palette,
        websiteStrategy,
        existingWebsiteUrl,
        businessId,
        origin: typeof window !== "undefined" ? window.location.origin : "https://keyflowos.com",
      }),
    [businessName, mode, tagline, palette, websiteStrategy, existingWebsiteUrl, businessId],
  );

  const logoDataUri = useMemo(() => {
    const svg = generateBrandMonogramSvg(
      blueprint.businessName,
      palette.primaryHex,
      palette.secondaryHex,
    );
    return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
  }, [blueprint.businessName, palette.primaryHex, palette.secondaryHex]);

  const copyText = (key: string, text: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(text).catch(() => {});
    }
    setCopiedField(key);
    window.setTimeout(() => setCopiedField((prev) => (prev === key ? null : prev)), 1800);
  };

  const handleSaveToBusiness = async () => {
    setErrorMsg(null);
    if (!businessId) {
      setSavedOk(true);
      onSaved(`Prepared ${blueprint.businessName} (${profile.label}) launch kit — sign in to save to Postgres.`);
      return;
    }
    setSaving(true);
    try {
      const res = await updateBusiness({
        businessId,
        name: blueprint.businessName,
        tagline: blueprint.tagline,
        primaryColor: palette.primaryHex,
        secondaryColor: palette.secondaryHex,
        archetype: profile.archetype,
        website: websiteStrategy === "plugin" && blueprint.existingWebsiteUrl ? blueprint.existingWebsiteUrl : undefined,
        slug: blueprint.slug,
      });
      if (res.error) {
        setErrorMsg(res.error);
      } else {
        setSavedOk(true);
        onSaved(
          `Saved ${blueprint.businessName} (${profile.label}, ${palette.name}, ${websiteStrategy === "build" ? "KEYFLOWOS Site" : "Plugged-In Website"}) directly to Postgres.`,
        );
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not save launch settings");
    } finally {
      setSaving(false);
    }
  };

  const waLaunchUrl = buildWhatsAppLink({
    text: blueprint.firstCampaign.whatsappMessage,
    country: ownBusinessCountry(),
  });

  return (
    <div
      role="region"
      aria-label="KEY Zero-to-Live Business Launch Studio"
      className="mt-2.5 rounded-2xl border border-orange-400/25 bg-[#07090f]/95 p-4 shadow-[0_24px_60px_-24px_rgba(0,0,0,0.95)]"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/[0.08]">
        <div className="flex items-center gap-2 min-w-0">
          <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-gradient-to-br from-orange-500/25 to-teal-500/25 border border-orange-400/30 text-orange-300 shrink-0">
            <Rocket className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <div className="text-xs font-semibold text-white truncate">Zero-to-Live Launch Studio</div>
            <div className="text-[10px] text-white/50 truncate">
              Brand · Logo · Site / Plug-In · SEO · Socials · First Campaign
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => onOpenRoute("/app/brand-setup", "Brand & Channels Studio")}
            className="inline-flex items-center gap-1 rounded-lg border border-teal-400/35 bg-teal-500/12 px-2.5 py-1 text-[11px] font-semibold text-teal-200 hover:bg-teal-500/20 transition-colors"
          >
            <span>Full Studio</span>
            <ArrowRight className="h-3 w-3" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Launch Studio"
            className="rounded-lg p-1 text-white/50 hover:bg-white/[0.06] hover:text-white transition-colors"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Stepper */}
      <div className="flex items-center gap-1 py-2.5 overflow-x-auto">
        {STEP_LABELS.map((label, idx) => {
          const active = step === idx;
          const done = step > idx;
          return (
            <button
              key={label}
              type="button"
              onClick={() => setStep(idx as StudioStep)}
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-semibold transition-all shrink-0 ${
                active
                  ? "bg-orange-500 text-[#14110f]"
                  : done
                    ? "border border-teal-400/30 bg-teal-500/12 text-teal-200"
                    : "border border-white/[0.08] bg-white/[0.03] text-white/55 hover:text-white/85"
              }`}
            >
              <span>{idx + 1}.</span>
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {/* Step 0: Business Mode */}
      {step === 0 && (
        <div className="space-y-3 pt-1">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div>
              <label className="block text-[10px] uppercase tracking-wider text-white/50 mb-1">
                Business Name
              </label>
              <input
                type="text"
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                placeholder="e.g. Nova Studio"
                className="w-full rounded-xl border border-white/[0.1] bg-black/50 px-3 py-2 text-xs text-white placeholder:text-white/35 focus:border-orange-400/50 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[10px] uppercase tracking-wider text-white/50 mb-1">
                Tagline (optional)
              </label>
              <input
                type="text"
                value={tagline}
                onChange={(e) => setTagline(e.target.value)}
                placeholder={profile.tagline}
                className="w-full rounded-xl border border-white/[0.1] bg-black/50 px-3 py-2 text-xs text-white placeholder:text-white/35 focus:border-orange-400/50 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <div className="text-[10px] uppercase tracking-wider text-white/50 mb-1.5">
              Adopt Business Mode
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
              {BUSINESS_MODE_PROFILES.map((m) => {
                const selected = mode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setMode(m.id)}
                    className={`rounded-xl border p-2 text-left transition-all ${
                      selected
                        ? "border-orange-400/60 bg-orange-500/14 text-white"
                        : "border-white/[0.08] bg-white/[0.02] text-white/70 hover:border-white/[0.18]"
                    }`}
                  >
                    <div className="text-[11px] font-semibold leading-tight">{m.label}</div>
                    <div className="mt-0.5 text-[10px] text-white/45 line-clamp-2">{m.tagline}</div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Step 1: Brand & Logo */}
      {step === 1 && (
        <div className="space-y-3 pt-1">
          <div className="flex items-center gap-3.5 rounded-xl border border-white/[0.08] bg-black/50 p-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={logoDataUri}
              alt={`${blueprint.businessName} brand monogram`}
              className="h-16 w-16 rounded-2xl shrink-0"
            />
            <div className="min-w-0 flex-1">
              <div className="text-sm font-bold text-white truncate">{blueprint.businessName}</div>
              <div className="text-[11px] text-white/55 line-clamp-2">{blueprint.tagline}</div>
              <div className="mt-1.5 flex items-center gap-1.5">
                <a
                  href={logoDataUri}
                  download={`${blueprint.slug}-logo.svg`}
                  className="inline-flex items-center gap-1 rounded-full border border-teal-400/35 bg-teal-500/12 px-2.5 py-0.5 text-[10px] font-medium text-teal-200 hover:bg-teal-500/20"
                >
                  <Palette className="h-3 w-3" aria-hidden="true" />
                  <span>Download SVG Mark</span>
                </a>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
            {BRAND_PALETTE_PRESETS.map((p) => {
              const selected = palette.id === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPalette(p)}
                  className={`rounded-xl border p-2 text-left transition-all ${
                    selected
                      ? "border-white/50 bg-white/[0.08]"
                      : "border-white/[0.08] bg-white/[0.02] hover:border-white/[0.2]"
                  }`}
                >
                  <div className="flex items-center gap-1 mb-1">
                    <span className="h-3 w-3 rounded-full" style={{ background: p.primaryHex }} />
                    <span className="h-3 w-3 rounded-full" style={{ background: p.secondaryHex }} />
                  </div>
                  <div className="text-[10px] font-medium text-white/85 truncate">{p.name}</div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Step 2: Website / Store OR Plug-In Existing Site */}
      {step === 2 && (
        <div className="space-y-3 pt-1">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setWebsiteStrategy("build")}
              className={`rounded-xl border p-3 text-left transition-all ${
                websiteStrategy === "build"
                  ? "border-orange-400/60 bg-orange-500/14"
                  : "border-white/[0.08] bg-white/[0.02]"
              }`}
            >
              <Globe className="h-4 w-4 text-orange-300 mb-1" aria-hidden="true" />
              <div className="text-xs font-semibold text-white">Build My Site & Store</div>
              <div className="text-[10px] text-white/50 mt-0.5">
                Instant KEYFLOWOS storefront at /book/{blueprint.slug}
              </div>
            </button>
            <button
              type="button"
              onClick={() => setWebsiteStrategy("plugin")}
              className={`rounded-xl border p-3 text-left transition-all ${
                websiteStrategy === "plugin"
                  ? "border-teal-400/60 bg-teal-500/14"
                  : "border-white/[0.08] bg-white/[0.02]"
              }`}
            >
              <Code2 className="h-4 w-4 text-teal-300 mb-1" aria-hidden="true" />
              <div className="text-xs font-semibold text-white">Plug In My Website</div>
              <div className="text-[10px] text-white/50 mt-0.5">
                Connect any existing domain with a 1-line embed script
              </div>
            </button>
          </div>

          {websiteStrategy === "plugin" ? (
            <div className="space-y-2">
              <input
                type="url"
                value={existingWebsiteUrl}
                onChange={(e) => setExistingWebsiteUrl(e.target.value)}
                placeholder="https://yourwebsite.com"
                className="w-full rounded-xl border border-white/[0.1] bg-black/50 px-3 py-2 text-xs text-white placeholder:text-white/35 focus:border-teal-400/50 focus:outline-none"
              />
              <div className="rounded-xl border border-white/[0.08] bg-black/70 p-2.5">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[10px] font-semibold text-teal-300">1-Line KEYFLOWOS Embed Snippet</span>
                  <button
                    type="button"
                    onClick={() => copyText("embed", blueprint.embedSnippet)}
                    className="inline-flex items-center gap-1 text-[10px] text-white/70 hover:text-white"
                  >
                    {copiedField === "embed" ? <Check className="h-3 w-3 text-teal-300" /> : <Copy className="h-3 w-3" />}
                    <span>{copiedField === "embed" ? "Copied" : "Copy"}</span>
                  </button>
                </div>
                <code className="block break-all font-mono text-[10px] text-white/75">{blueprint.embedSnippet}</code>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-white/[0.08] bg-black/55 p-3">
              <div className="text-[10px] uppercase tracking-wider text-orange-300 mb-1">
                Instant Live Storefront Preview
              </div>
              <div className="text-sm font-bold text-white">{blueprint.businessName}</div>
              <div className="text-[11px] text-white/60 mt-0.5">{blueprint.tagline}</div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {profile.defaultOfferings.map((item) => (
                  <span
                    key={item}
                    className="rounded-full border border-white/[0.1] bg-white/[0.04] px-2 py-0.5 text-[10px] text-white/75"
                  >
                    {item}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Step 3: SEO & Socials */}
      {step === 3 && (
        <div className="space-y-2.5 pt-1">
          <div className="rounded-xl border border-white/[0.08] bg-black/55 p-3">
            <div className="flex items-center gap-1.5 text-[10px] font-semibold text-teal-300 mb-1">
              <Search className="h-3 w-3" aria-hidden="true" />
              <span>Google Search Preview (Auto-SEO)</span>
            </div>
            <div className="text-xs font-semibold text-sky-300">{blueprint.seoTitle}</div>
            <div className="text-[11px] text-white/60 mt-0.5">{blueprint.seoDescription}</div>
            <div className="mt-2 flex flex-wrap gap-1">
              {blueprint.seoKeywords.slice(0, 6).map((kw) => (
                <span
                  key={kw}
                  className="rounded-md border border-white/[0.08] bg-white/[0.03] px-1.5 py-0.5 text-[10px] text-white/65"
                >
                  {kw}
                </span>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {profile.recommendedChannels.map((ch) => (
              <button
                key={ch}
                type="button"
                onClick={() => onOpenRoute("/app/settings/connections", "Connections")}
                className="inline-flex items-center gap-1 rounded-full border border-white/[0.1] bg-white/[0.04] px-2.5 py-1 text-[10px] font-medium text-white/80 hover:border-teal-400/40"
              >
                <span>Connect {ch}</span>
                <ArrowRight className="h-2.5 w-2.5" aria-hidden="true" />
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Step 4: Save & Launch First Campaign */}
      {step === 4 && (
        <div className="space-y-2.5 pt-1">
          <div className="rounded-xl border border-white/[0.08] bg-black/55 p-3">
            <div className="flex items-center justify-between gap-2 mb-1">
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-orange-300">
                <Megaphone className="h-3 w-3" aria-hidden="true" />
                <span>Ready-to-Post Launch Campaign</span>
              </span>
              <button
                type="button"
                onClick={() => copyText("caption", blueprint.firstCampaign.socialCaption)}
                className="inline-flex items-center gap-1 text-[10px] text-white/70 hover:text-white"
              >
                {copiedField === "caption" ? <Check className="h-3 w-3 text-teal-300" /> : <Copy className="h-3 w-3" />}
                <span>{copiedField === "caption" ? "Copied" : "Copy Caption"}</span>
              </button>
            </div>
            <p className="whitespace-pre-line text-[11px] text-white/75">{blueprint.firstCampaign.socialCaption}</p>
          </div>

          {errorMsg && <p className="text-[11px] text-rose-300">{errorMsg}</p>}
          {savedOk && (
            <p className="text-[11px] text-teal-300 flex items-center gap-1">
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Brand, mode & web presence saved!</span>
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSaveToBusiness()}
              className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-orange-500 to-teal-500 px-3.5 py-1.5 text-xs font-semibold text-[#14110f] hover:brightness-110 disabled:opacity-60"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{saving ? "Saving…" : savedOk ? "Update Brand" : "Save & Go Live"}</span>
            </button>
            <a
              href={waLaunchUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-full border border-teal-400/35 bg-teal-500/12 px-3 py-1.5 text-[11px] font-medium text-teal-200 hover:bg-teal-500/20"
            >
              <span>Share on WhatsApp</span>
              <ArrowRight className="h-3 w-3" aria-hidden="true" />
            </a>
            <button
              type="button"
              onClick={() => onOpenRoute("/app/presence", "Site & Store")}
              className="inline-flex items-center gap-1 rounded-full border border-white/[0.12] bg-white/[0.04] px-3 py-1.5 text-[11px] font-medium text-white/80 hover:bg-white/[0.09]"
            >
              <span>Customize Site</span>
            </button>
          </div>
        </div>
      )}

      {/* Footer Nav */}
      <div className="mt-3 pt-2.5 border-t border-white/[0.07] flex items-center justify-between">
        <button
          type="button"
          disabled={step === 0}
          onClick={() => setStep((s) => Math.max(0, s - 1) as StudioStep)}
          className="rounded-full border border-white/[0.1] px-3 py-1 text-[11px] font-medium text-white/70 hover:text-white disabled:opacity-35"
        >
          Back
        </button>
        {step < 4 ? (
          <button
            type="button"
            onClick={() => setStep((s) => Math.min(4, s + 1) as StudioStep)}
            className="inline-flex items-center gap-1 rounded-full bg-orange-500 px-3.5 py-1 text-[11px] font-semibold text-[#14110f] hover:brightness-110"
          >
            <span>Next: {STEP_LABELS[step + 1]}</span>
            <ArrowRight className="h-3 w-3" aria-hidden="true" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onOpenRoute("/app/marketing", "Marketing")}
            className="inline-flex items-center gap-1 rounded-full border border-orange-400/35 bg-orange-500/12 px-3 py-1 text-[11px] font-medium text-orange-200 hover:bg-orange-500/22"
          >
            <span>Open Marketing Studio</span>
            <ArrowRight className="h-3 w-3" aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
}
