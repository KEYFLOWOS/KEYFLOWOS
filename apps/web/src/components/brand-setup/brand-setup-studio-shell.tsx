"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Globe,
  Loader2,
  Megaphone,
  Palette,
  Plug,
  Save,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import { apiGet } from "@/lib/api";
import { getStoredBusinessId } from "@/lib/workspace";
import { updateBusiness } from "@/lib/client/quotes-identity-services";
import type { DashboardEntry } from "@/app/app/key-connect/key-connect-catalog";
import {
  computeSetupReadiness,
  createDefaultBrandSetupDraft,
  generateCompleteBrandPacket,
  normalizeSocialUrl,
  slugifyBusinessName,
  synthesizeStudioLogoSvg,
  validatePixelIds,
  type BrandSetupDraft,
} from "@/lib/brand-setup/brand-setup-engine";
import { normalizeWebsiteUrl } from "@/lib/key-void/launch-studio-engine";
import { LogoStudioStep } from "./logo-studio-step";
import { BrandIdentityStep } from "./brand-identity-step";
import { ChannelsWorkspaceStep } from "./channels-workspace-step";
import { WebsiteSeoStep } from "./website-seo-step";
import { CampaignsAdsStep } from "./campaigns-ads-step";
import { cn } from "@/lib/utils";

const STEPS = [
  { id: 0, label: "Logo Studio", short: "Logo", icon: Sparkles },
  { id: 1, label: "Brand Identity", short: "Brand", icon: Palette },
  { id: 2, label: "Google & Socials", short: "Channels", icon: Plug },
  { id: 3, label: "Website, SEO & Pixels", short: "Site & SEO", icon: Globe },
  { id: 4, label: "Campaigns & Ads", short: "Ads & Growth", icon: Megaphone },
] as const;

type BusinessApiRow = {
  id?: string;
  name?: string;
  slug?: string | null;
  logoUrl?: string | null;
  tagline?: string | null;
  headline?: string | null;
  description?: string | null;
  industry?: string | null;
  primaryColor?: string | null;
  secondaryColor?: string | null;
  email?: string | null;
  phone?: string | null;
  city?: string | null;
  country?: string | null;
  website?: string | null;
  storeEnabled?: boolean;
  instagram?: string | null;
  facebook?: string | null;
  tiktok?: string | null;
  whatsapp?: string | null;
  linkedin?: string | null;
  twitter?: string | null;
  youtube?: string | null;
  metaData?: Record<string, unknown> | null;
};

const STEP_QUERY_MAP: Record<string, number> = {
  logo: 0,
  brand: 1,
  channels: 2,
  seo: 3,
  campaigns: 4,
  ads: 4,
};

export function BrandSetupStudioShell() {
  const searchParams = useSearchParams();
  const [businessId] = useState<string | null>(() => getStoredBusinessId());
  const [step, setStep] = useState<number>(() => {
    const raw = searchParams?.get("step")?.toLowerCase() ?? "";
    return STEP_QUERY_MAP[raw] ?? 0;
  });
  const [draft, setDraft] = useState<BrandSetupDraft>(() => createDefaultBrandSetupDraft());
  const [entries, setEntries] = useState<DashboardEntry[]>([]);
  const [loading, setLoading] = useState<boolean>(() => Boolean(getStoredBusinessId()));
  const [saving, setSaving] = useState(false);
  const [savedOnce, setSavedOnce] = useState(false);

  const patchDraft = useCallback((patch: Partial<BrandSetupDraft>) => {
    setDraft((prev) => ({ ...prev, ...patch }));
  }, []);

  const fetchConnectors = useCallback(async () => {
    if (!businessId) return;
    const res = await apiGet<DashboardEntry[]>(
      `/connectors/businesses/${encodeURIComponent(businessId)}/dashboard`,
    );
    if (res.data && Array.isArray(res.data)) {
      setEntries(res.data);
    }
  }, [businessId]);

  useEffect(() => {
    if (!businessId) return;
    let cancelled = false;
    (async () => {
      try {
        const [bizRes, connRes] = await Promise.all([
          apiGet<BusinessApiRow>(`/identity/businesses/${encodeURIComponent(businessId)}`),
          apiGet<DashboardEntry[]>(`/connectors/businesses/${encodeURIComponent(businessId)}/dashboard`),
        ]);
        if (cancelled) return;
        if (connRes.data && Array.isArray(connRes.data)) {
          setEntries(connRes.data);
        }
        const b = bizRes.data;
        if (b) {
          const savedPacket =
            b.metaData && typeof b.metaData === "object"
              ? (b.metaData.brandPresencePacket as Partial<BrandSetupDraft> | undefined)
              : undefined;
          setDraft((prev) =>
            createDefaultBrandSetupDraft({
              ...prev,
              ...savedPacket,
              businessName: b.name || savedPacket?.businessName || prev.businessName,
              slug: b.slug || savedPacket?.slug || prev.slug,
              tagline: b.tagline || savedPacket?.tagline || prev.tagline,
              headline: b.headline || savedPacket?.headline || prev.headline,
              description: b.description || savedPacket?.description || prev.description,
              industry: b.industry || savedPacket?.industry || prev.industry,
              primaryColor: b.primaryColor || savedPacket?.primaryColor || prev.primaryColor,
              secondaryColor: b.secondaryColor || savedPacket?.secondaryColor || prev.secondaryColor,
              email: b.email || savedPacket?.email || prev.email,
              phone: b.phone || savedPacket?.phone || prev.phone,
              city: b.city || savedPacket?.city || prev.city,
              country: b.country || savedPacket?.country || prev.country,
              existingWebsiteUrl: b.website || savedPacket?.existingWebsiteUrl || prev.existingWebsiteUrl,
              storeEnabled: typeof b.storeEnabled === "boolean" ? b.storeEnabled : prev.storeEnabled,
              logo: {
                ...prev.logo,
                ...(savedPacket?.logo ?? {}),
                mode: b.logoUrl ? "upload" : savedPacket?.logo?.mode ?? "create",
                uploadedUrl: b.logoUrl || savedPacket?.logo?.uploadedUrl || "",
              },
              socials: {
                instagram: b.instagram || savedPacket?.socials?.instagram || "",
                facebook: b.facebook || savedPacket?.socials?.facebook || "",
                tiktok: b.tiktok || savedPacket?.socials?.tiktok || "",
                whatsapp: b.whatsapp || savedPacket?.socials?.whatsapp || "",
                linkedin: b.linkedin || savedPacket?.socials?.linkedin || "",
                twitter: b.twitter || savedPacket?.socials?.twitter || "",
                youtube: b.youtube || savedPacket?.socials?.youtube || "",
              },
            }),
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [businessId]);

  const connectedTypes = useMemo(
    () => new Set(entries.filter((e) => e.health.status === "connected").map((e) => e.meta.type)),
    [entries],
  );
  const readiness = useMemo(
    () => computeSetupReadiness(draft, connectedTypes),
    [draft, connectedTypes],
  );

  const handleSaveAll = async () => {
    const pixelCheck = validatePixelIds(draft.pixels);
    const invalidPixel = Object.entries(pixelCheck).find(([, v]) => !v.valid);
    if (invalidPixel) {
      toast.error(`Invalid pixel format: ${invalidPixel[1].hint}`);
      setStep(3);
      return;
    }

    if (!businessId) {
      toast.info("Sign in to save your Brand & Presence Setup to Postgres.");
      return;
    }

    setSaving(true);
    try {
      const origin = typeof window !== "undefined" ? window.location.origin : "https://keyflowos.com";
      const packet = generateCompleteBrandPacket(draft, origin);
      const synthesizedSvg = synthesizeStudioLogoSvg({
        businessName: draft.businessName || "Your Brand",
        primaryColor: draft.primaryColor,
        secondaryColor: draft.secondaryColor,
        style: draft.logo.style,
        shape: draft.logo.shape,
        font: draft.logo.font,
        monogramOverride: draft.logo.monogramOverride,
      });

      const payload: { businessId: string; metaData?: Record<string, unknown>; [key: string]: unknown } = {
        businessId,
        name: draft.businessName.trim() || undefined,
        slug: slugifyBusinessName(draft.slug || draft.businessName || "my-business"),
        tagline: (draft.tagline.trim() || packet.tagline).slice(0, 200),
        headline: (draft.headline.trim() || packet.headline).slice(0, 300),
        description: (draft.description.trim() || packet.description).slice(0, 2000),
        industry: draft.industry.trim() || undefined,
        primaryColor: draft.primaryColor,
        secondaryColor: draft.secondaryColor,
        storeEnabled: draft.storeEnabled,
        email: draft.email.trim() || undefined,
        phone: draft.phone.trim() || undefined,
        city: draft.city.trim() || undefined,
        country: draft.country.trim() || undefined,
        website: draft.existingWebsiteUrl.trim() ? normalizeWebsiteUrl(draft.existingWebsiteUrl) : undefined,
        logoUrl:
          draft.logo.mode === "upload" && /^https?:\/\//i.test(draft.logo.uploadedUrl.trim())
            ? draft.logo.uploadedUrl.trim()
            : undefined,
        instagram: normalizeSocialUrl("instagram", draft.socials.instagram),
        facebook: normalizeSocialUrl("facebook", draft.socials.facebook),
        tiktok: normalizeSocialUrl("tiktok", draft.socials.tiktok),
        linkedin: normalizeSocialUrl("linkedin", draft.socials.linkedin),
        twitter: normalizeSocialUrl("twitter", draft.socials.twitter),
        youtube: normalizeSocialUrl("youtube", draft.socials.youtube),
        whatsapp: draft.socials.whatsapp.trim() || undefined,
        metaData: {
          brandPresencePacket: {
            ...draft,
            generatedLogoSvg: synthesizedSvg,
            seoTitle: draft.seoTitle || packet.seoTitle,
            seoDescription: draft.seoDescription || packet.seoDescription,
            seoKeywords: draft.seoKeywords.length ? draft.seoKeywords : packet.seoKeywords,
            updatedAt: new Date().toISOString(),
          },
        },
      };

      const res = await updateBusiness(payload);
      if (res.error) {
        toast.error(res.error);
      } else {
        setSavedOnce(true);
        toast.success("Brand, Logo, Channels, SEO & Growth Packet saved to your workspace!");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save brand setup");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-full w-full max-w-6xl mx-auto px-3 sm:px-6 py-4 sm:py-6 pb-24 space-y-5">
      {/* Top Hero Card */}
      <div className="relative overflow-hidden rounded-3xl border border-white/[0.09] bg-[#06080e] p-4 sm:p-6">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 right-[-10%] h-64 w-80 rounded-full bg-[radial-gradient(circle,rgba(249,115,22,0.22),transparent_70%)] blur-2xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 left-[-8%] h-64 w-80 rounded-full bg-[radial-gradient(circle,rgba(20,184,166,0.18),transparent_70%)] blur-2xl"
        />

        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-orange-400/35 bg-orange-500/12 px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.16em] text-orange-300">
              <span className="h-1.5 w-1.5 rounded-full bg-orange-400" />
              Brand &amp; Presence Setup Packet
            </div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
              Logo, Branding, Google Workspace, Socials, SEO &amp; Ads
            </h1>
            <p className="text-xs sm:text-sm text-neutral-400 max-w-2xl">
              Create or upload your logo, generate your full brand kit, connect Google Workspace &amp; Meta/TikTok/WhatsApp, configure SEO + pixels, and launch ongoing campaigns in one flow.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() =>
                window.dispatchEvent(
                  new CustomEvent("kf:open-key", {
                    detail: {
                      mode: "chat",
                      prompt: `Help me optimize my brand identity, logo, Google Workspace, social channels, SEO, and ads for ${draft.businessName || "my business"}.`,
                    },
                  }),
                )
              }
              className="inline-flex items-center gap-1.5 rounded-xl border border-teal-400/35 bg-teal-500/12 px-3.5 py-2.5 text-xs font-semibold text-teal-200 hover:bg-teal-500/20 transition-colors"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Ask KEY
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSaveAll()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#f97316] to-[#ea580c] px-4 py-2.5 text-xs font-semibold text-white shadow-[0_0_24px_-6px_rgba(249,115,22,0.55)] hover:brightness-110 disabled:opacity-60 transition-all"
            >
              {saving ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : savedOnce ? (
                <CheckCircle2 className="h-3.5 w-3.5" />
              ) : (
                <Save className="h-3.5 w-3.5" />
              )}
              {saving ? "Saving…" : savedOnce ? "Saved to Workspace" : "Save All"}
            </button>
          </div>
        </div>

        {/* Live 6-Pillar Readiness Bar */}
        <div className="relative z-10 mt-5 pt-4 border-t border-white/[0.08] space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-neutral-300">Launch Readiness</span>
            <span className="font-mono font-semibold text-teal-300">{readiness.score}% Complete</span>
          </div>
          <div className="h-2 w-full rounded-full bg-white/[0.07] overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-orange-500 via-amber-400 to-teal-400 transition-all duration-500"
              style={{ width: `${readiness.score}%` }}
            />
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 pt-1">
            {readiness.pillars.map((p) => (
              <div
                key={p.id}
                className={cn(
                  "rounded-xl border px-2.5 py-1.5 text-[11px]",
                  p.done
                    ? "border-emerald-400/30 bg-emerald-500/[0.08] text-emerald-200"
                    : "border-white/[0.07] bg-white/[0.02] text-neutral-400",
                )}
              >
                <div className="font-semibold truncate">{p.label}</div>
                <div className="text-[10px] opacity-80 truncate">{p.detail}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Horizontal Scrollable Stepper */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
        {STEPS.map((s) => {
          const Icon = s.icon;
          const active = step === s.id;
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => setStep(s.id)}
              className={cn(
                "inline-flex items-center gap-2 rounded-2xl border px-3.5 py-2.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-all",
                active
                  ? "border-orange-400/60 bg-orange-500/15 text-white shadow-[0_0_20px_-8px_rgba(249,115,22,0.55)]"
                  : "border-white/[0.09] bg-[#080a10] text-neutral-300 hover:border-white/25",
              )}
            >
              <span
                className={cn(
                  "flex h-5 w-5 items-center justify-center rounded-full font-mono text-[10px]",
                  active ? "bg-orange-500 text-white" : "bg-white/[0.08] text-neutral-400",
                )}
              >
                {s.id + 1}
              </span>
              <Icon className={cn("h-3.5 w-3.5", active ? "text-orange-300" : "text-neutral-400")} />
              <span className="sm:hidden">{s.short}</span>
              <span className="hidden sm:inline">{s.label}</span>
            </button>
          );
        })}
      </div>

      {/* Active Step Surface */}
      <div className="rounded-3xl border border-white/[0.09] bg-[#05070c]/95 p-4 sm:p-6">
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-16 text-sm text-neutral-400">
            <Loader2 className="h-4 w-4 animate-spin text-orange-400" />
            Loading your workspace brand &amp; channels…
          </div>
        ) : (
          <>
            {step === 0 && <LogoStudioStep draft={draft} onChange={patchDraft} />}
            {step === 1 && <BrandIdentityStep draft={draft} onChange={patchDraft} />}
            {step === 2 && (
              <ChannelsWorkspaceStep
                businessId={businessId}
                draft={draft}
                entries={entries}
                onChange={patchDraft}
                onRefreshConnectors={fetchConnectors}
              />
            )}
            {step === 3 && <WebsiteSeoStep draft={draft} onChange={patchDraft} />}
            {step === 4 && (
              <CampaignsAdsStep
                businessId={businessId}
                draft={draft}
                onChange={patchDraft}
              />
            )}
          </>
        )}

        {/* Step Navigation Footer */}
        <div className="mt-6 pt-4 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            disabled={step === 0}
            onClick={() => setStep((s) => Math.max(0, s - 1))}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.12] bg-white/[0.03] px-4 py-2.5 text-xs font-semibold text-neutral-200 hover:border-white/25 disabled:opacity-40"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back
          </button>

          <div className="flex items-center gap-2">
            <Link
              href="/app/store"
              className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border border-white/[0.1] bg-white/[0.03] px-3.5 py-2.5 text-xs font-medium text-neutral-300 hover:text-white"
            >
              Open Storefront
            </Link>
            {step < STEPS.length - 1 ? (
              <button
                type="button"
                onClick={() => setStep((s) => Math.min(STEPS.length - 1, s + 1))}
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#f97316] to-teal-500 px-4 py-2.5 text-xs font-semibold text-white hover:brightness-110 transition-all"
              >
                Next: {STEPS[step + 1].short}
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            ) : (
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSaveAll()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 px-5 py-2.5 text-xs font-semibold text-white hover:brightness-110 disabled:opacity-60 transition-all"
              >
                {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                Save &amp; Go Live
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
