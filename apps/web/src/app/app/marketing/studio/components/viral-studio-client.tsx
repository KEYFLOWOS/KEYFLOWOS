"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowLeft,
  Camera,
  CheckCircle2,
  Flame,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Upload,
  Wand2,
  CalendarClock,
  Lock,
} from "lucide-react";
import { toast } from "sonner";
import { apiGet, apiPostSimple } from "@/lib/api";
import { formatCurrencyShort } from "@/lib/currency";
import { getStoredBusinessId } from "@/lib/workspace";

interface DailyPromptCard {
  rank: 1 | 2 | 3;
  promptId: string;
  topicLabel: string;
  source: "WHATSAPP_FAQ" | "SEO_GSC" | "SOCIAL_VELOCITY" | "LOCAL_CALENDAR";
  zScore: number;
  genomeSimilarity: number;
  priorityScore: number;
  recommendedArm: {
    armKey: string;
    hookArchetype: string;
    format: string;
    ctaMechanism: string;
    mode: "EXPLOIT" | "EXPLORE";
  };
  pillar: "EDUCATIONAL_PROOF" | "RELATABLE_TREND" | "DIRECT_PROMO";
  spokenHook3Sec: string;
  phoneShotDirection: string;
  triggerKeyword: string;
  durationTargetSec: number;
  verifiedOfferNote: string | null;
}

interface BanditArmView {
  armKey: string;
  hookArchetype: string;
  format: string;
  ctaMechanism: string;
  trials: number;
  posteriorMean: number;
  cumulativeRevenueTtd: number;
}

interface RemixProposalView {
  postId: string;
  classification: "TOP_15_WINNER_REMIX" | "BOTTOM_25_HOOK_RECUT" | "HOLD_STANDARD";
  percentile: number;
  recommendedFormats: string[];
  recommendPaidBoost: boolean;
  reason: string;
}

interface SafetyVerdictView {
  allowedToAutoPublish: boolean;
  controlOutcome: string;
  settingsHash: string;
  reasons: string[];
  blockedCodes: string[];
}

interface WeeklyCadenceView {
  slots: Array<{
    slotId: string;
    platform: string;
    pillar: string;
    scheduledAtIso: string;
    localHour: number;
    dayOfMonth: number;
    topicCluster: string;
  }>;
  validation: {
    valid: boolean;
    ratios: { educationalProof: number; relatableTrend: number; directPromo: number };
    paydayAlignedPromoCount: number;
  };
}

const TARGET_PLATFORMS = [
  { id: "INSTAGRAM", label: "IG Reels (9:16)" },
  { id: "TIKTOK", label: "TikTok (9:16)" },
  { id: "WHATSAPP_STATUS", label: "WA Status (9:16)" },
  { id: "FACEBOOK", label: "FB Feed (4:5)" },
  { id: "LINKEDIN", label: "LinkedIn (1:1)" },
] as const;

export function ViralStudioClient() {
  const [businessId, setBusinessId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [prompts, setPrompts] = useState<DailyPromptCard[]>([]);
  const [arms, setArms] = useState<BanditArmView[]>([]);
  const [remixQueue, setRemixQueue] = useState<RemixProposalView[]>([]);
  const [cadence, setCadence] = useState<WeeklyCadenceView | null>(null);

  const [selectedPrompt, setSelectedPrompt] = useState<DailyPromptCard | null>(null);
  const [captionText, setCaptionText] = useState("");
  const [selectedPlatforms, setSelectedPlatforms] = useState<string[]>([
    "INSTAGRAM",
    "TIKTOK",
    "WHATSAPP_STATUS",
  ]);
  const [previewPlatform, setPreviewPlatform] = useState<"TIKTOK" | "INSTAGRAM" | "WHATSAPP_STATUS">("TIKTOK");
  const [capturedFileName, setCapturedFileName] = useState<string | null>(null);
  const [capturedPreviewUrl, setCapturedPreviewUrl] = useState<string | null>(null);
  const [trimSilence, setTrimSilence] = useState(true);
  const [kineticCaptions, setKineticCaptions] = useState(true);
  const [autonomyMode, setAutonomyMode] = useState<"DRAFT_ONLY" | "BOUNDED_AUTOPILOT">("DRAFT_ONLY");
  const [safetyVerdict, setSafetyVerdict] = useState<SafetyVerdictView | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadStudioData = useCallback(async (bizId: string) => {
    setLoading(true);
    try {
      const [promptsRes, armsRes, remixRes, cadenceRes, envRes] = await Promise.all([
        apiGet<{ prompts: DailyPromptCard[] }>(`/marketing/businesses/${bizId}/viral/prompts/daily`),
        apiGet<BanditArmView[]>(`/marketing/businesses/${bizId}/viral/bandit/arms`),
        apiGet<RemixProposalView[]>(`/marketing/businesses/${bizId}/viral/remix-queue`),
        apiGet<WeeklyCadenceView>(`/marketing/businesses/${bizId}/viral/cadence/plan`),
        apiGet<{ settings?: { mode?: "DRAFT_ONLY" | "BOUNDED_AUTOPILOT" } }>(
          `/marketing/businesses/${bizId}/viral/envelope`,
        ),
      ]);

      const fetchedPrompts = promptsRes.data?.prompts ?? [];
      setPrompts(fetchedPrompts);
      if (fetchedPrompts.length > 0) {
        setSelectedPrompt((prev) => prev ?? fetchedPrompts[0]);
        setCaptionText((prev) =>
          prev ||
          `${fetchedPrompts[0].spokenHook3Sec}\n\nComment "${fetchedPrompts[0].triggerKeyword}" and we'll send our instant WhatsApp booking link!`,
        );
      }
      setArms(armsRes.data ?? []);
      setRemixQueue(remixRes.data ?? []);
      setCadence(cadenceRes.data ?? null);
      if (envRes.data?.settings?.mode) {
        setAutonomyMode(envRes.data.settings.mode);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(async () => {
      if (cancelled) return;
      const id = getStoredBusinessId();
      setBusinessId(id);
      if (id) {
        await loadStudioData(id);
      } else {
        setLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [loadStudioData]);

  const handleSelectPrompt = (prompt: DailyPromptCard) => {
    setSelectedPrompt(prompt);
    setCaptionText(
      `${prompt.spokenHook3Sec}\n\n${prompt.verifiedOfferNote ? `${prompt.verifiedOfferNote}. ` : ""}Comment "${prompt.triggerKeyword}" for instant WhatsApp details!`,
    );
    setSafetyVerdict(null);
  };

  const handleCaptureChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCapturedFileName(file.name);
    const url = URL.createObjectURL(file);
    setCapturedPreviewUrl(url);
    toast.success(`Captured "${file.name}" — Safe-Zone & -14 LUFS audio assembly ready`);
  };

  const togglePlatform = (platformId: string) => {
    setSelectedPlatforms((prev) =>
      prev.includes(platformId)
        ? prev.length > 1
          ? prev.filter((p) => p !== platformId)
          : prev
        : [...prev, platformId],
    );
  };

  const handleVerifySafety = async () => {
    if (!businessId || !captionText.trim()) return;
    const res = await apiPostSimple<SafetyVerdictView>(
      `/marketing/businesses/${businessId}/viral/envelope/verify`,
      { content: captionText },
    );
    if (res.data) {
      setSafetyVerdict(res.data);
      if (res.data.controlOutcome === "BLOCK") {
        toast.error(`Blocked by Constitutional Gate: ${res.data.blockedCodes.join(", ")}`);
      } else {
        toast.success(`Safety Gate: ${res.data.controlOutcome}`);
      }
    }
  };

  const handleApproveAndSchedule = async (humanConfirmed: boolean) => {
    if (!businessId || !selectedPrompt || !captionText.trim()) return;
    setSubmitting(true);
    try {
      const nextSlotIso =
        cadence?.slots?.[0]?.scheduledAtIso ??
        new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();

      const res = await apiPostSimple<{
        post: { id: string; status: string };
        safetyVerdict: SafetyVerdictView;
        requiresHumanQuickConfirm: boolean;
      }>(`/marketing/businesses/${businessId}/viral/studio/submit`, {
        content: captionText,
        mediaUrls: [capturedFileName ? `/uploads/${capturedFileName}` : "/uploads/phone_capture.mp4"],
        platforms: selectedPlatforms,
        scheduledAt: nextSlotIso,
        humanConfirmed,
        dna: {
          hookArchetype: selectedPrompt.recommendedArm.hookArchetype,
          format: selectedPrompt.recommendedArm.format,
          durationBucket: selectedPrompt.durationTargetSec <= 12 ? "<12s" : "12-25s",
          ctaMechanism: selectedPrompt.recommendedArm.ctaMechanism,
          pillar: selectedPrompt.pillar,
          topicCluster: selectedPrompt.topicLabel.slice(0, 80),
          triggerKeyword: selectedPrompt.triggerKeyword,
        },
      });

      if (res.error) {
        toast.error(res.error);
        return;
      }
      if (res.data) {
        setSafetyVerdict(res.data.safetyVerdict);
        toast.success(
          res.data.post.status === "SCHEDULED"
            ? `Scheduled with Creative DNA (${selectedPrompt.recommendedArm.hookArchetype})`
            : "Saved safely as DRAFT — Quick Confirm required before publishing",
        );
        void loadStudioData(businessId);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleAutonomyMode = async (mode: "DRAFT_ONLY" | "BOUNDED_AUTOPILOT") => {
    if (!businessId) return;
    const res = await apiPostSimple(`/marketing/businesses/${businessId}/viral/envelope/approve`, {
      mode,
      maxPostsPerWeek: 5,
      approvedTopics: prompts.map((p) => p.topicLabel),
      maxAdSpendTtdPerWeek: 0,
      prohibitedTerms: [],
    });
    if (!res.error) {
      setAutonomyMode(mode);
      toast.success(
        mode === "BOUNDED_AUTOPILOT"
          ? "Signed D-380 Bounded AI Assistant Envelope ($0 ad spend cap)"
          : "Switched to Draft-Only Phone Quick Confirm",
      );
    }
  };

  const captionPreviewChunks = useMemo(() => {
    const words = captionText.split(/\s+/).filter(Boolean).slice(0, 9);
    return words.length > 0 ? words.slice(0, 3).join(" ") : "Tap a prompt to preview safe-zone captions";
  }, [captionText]);

  return (
    <div className="min-h-screen bg-background text-foreground pb-28">
      {/* Top Compact Mobile Header */}
      <header className="sticky top-0 z-20 border-b border-border/40 bg-background/90 backdrop-blur px-4 py-3">
        <div className="mx-auto max-w-5xl flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Link
              href="/app/marketing"
              className="inline-flex items-center justify-center rounded-lg border border-border/50 p-2 hover:bg-muted/50"
              aria-label="Back to Marketing"
            >
              <ArrowLeft className="w-4 h-4" />
            </Link>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-semibold flex items-center gap-1.5 truncate">
                <Flame className="w-4 h-4 text-orange-500 shrink-0" />
                15-Second Viral Studio
              </h1>
              <p className="text-[11px] text-muted-foreground truncate">
                Trend Radar · Thompson Bandit · Safe-Zone FFmpeg · D-360/D-380 Guarded
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => businessId && void loadStudioData(businessId)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border/50 px-2.5 py-1.5 text-xs hover:bg-muted/50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span className="hidden sm:inline">Refresh Radar</span>
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-4 space-y-5">
        {/* Step 1: Daily Top-3 Breakout Trend Prompts */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
              <TrendingUp className="w-3.5 h-3.5 text-emerald-500" />
              Step 1 · Today&apos;s Top 3 Breakout Phone Prompts
            </h2>
            <span className="text-[11px] text-muted-foreground">
              Gate: z &ge; 2.5&sigma; &amp; Genome &ge; 72%
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {prompts.map((p) => {
              const active = selectedPrompt?.promptId === p.promptId;
              return (
                <button
                  key={p.promptId}
                  type="button"
                  onClick={() => handleSelectPrompt(p)}
                  className={`text-left rounded-xl border p-3.5 transition ${
                    active
                      ? "border-primary bg-primary/5 ring-1 ring-primary/40"
                      : "border-border/40 bg-card hover:border-border"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 text-emerald-400 px-2 py-0.5 text-[10px] font-medium">
                      #{p.rank} · {p.zScore.toFixed(1)}&sigma; · {Math.round(p.genomeSimilarity * 100)}% match
                    </span>
                    <span className="text-[10px] text-muted-foreground font-mono">
                      {p.recommendedArm.mode}
                    </span>
                  </div>
                  <div className="text-sm font-semibold line-clamp-2 mb-1">{p.topicLabel}</div>
                  <p className="text-xs text-muted-foreground line-clamp-2 mb-2">
                    &ldquo;{p.spokenHook3Sec}&rdquo;
                  </p>
                  <div className="flex flex-wrap gap-1.5 text-[10px]">
                    <span className="rounded bg-muted px-1.5 py-0.5">{p.recommendedArm.hookArchetype}</span>
                    <span className="rounded bg-muted px-1.5 py-0.5">Keyword: {p.triggerKeyword}</span>
                    <span className="rounded bg-muted px-1.5 py-0.5">{p.durationTargetSec}s</span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Step 2: 1-Tap Phone Capture + Safe-Zone Overlay Preview */}
        <section className="grid grid-cols-1 lg:grid-cols-5 gap-4">
          <div className="lg:col-span-3 rounded-xl border border-border/40 bg-card p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                <Camera className="w-3.5 h-3.5 text-sky-400" />
                Step 2 · 15-Second Raw Capture &amp; Hook Caption
              </h2>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-primary text-primary-foreground px-3 py-1.5 text-xs font-medium"
              >
                <Upload className="w-3.5 h-3.5" />
                {capturedFileName ? "Retake / Replace" : "Film or Pick Clip"}
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="video/*,image/*"
                capture="user"
                className="hidden"
                onChange={handleCaptureChange}
              />
            </div>

            {selectedPrompt && (
              <div className="rounded-lg bg-muted/40 border border-border/30 p-3 text-xs space-y-1">
                <div className="font-medium text-foreground">Teleprompter Direction:</div>
                <div className="text-muted-foreground">{selectedPrompt.phoneShotDirection}</div>
                {selectedPrompt.verifiedOfferNote && (
                  <div className="text-emerald-400 font-medium">{selectedPrompt.verifiedOfferNote}</div>
                )}
              </div>
            )}

            <textarea
              value={captionText}
              onChange={(e) => setCaptionText(e.target.value)}
              rows={4}
              placeholder="Spoken 3-second hook + Comment trigger CTA..."
              className="w-full rounded-lg border border-border/50 bg-background px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-primary"
            />

            {/* Target Platforms & Deterministic Media Pipeline Toggles */}
            <div className="flex flex-wrap gap-1.5">
              {TARGET_PLATFORMS.map((plat) => {
                const active = selectedPlatforms.includes(plat.id);
                return (
                  <button
                    key={plat.id}
                    type="button"
                    onClick={() => togglePlatform(plat.id)}
                    className={`rounded-full px-2.5 py-1 text-[11px] border transition ${
                      active
                        ? "border-primary bg-primary/15 text-primary font-medium"
                        : "border-border/40 text-muted-foreground"
                    }`}
                  >
                    {plat.label}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground pt-1">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={trimSilence}
                  onChange={(e) => setTrimSilence(e.target.checked)}
                />
                0.0s Auto Silence-Trim + -14 LUFS
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={kineticCaptions}
                  onChange={(e) => setKineticCaptions(e.target.checked)}
                />
                Safe-Zone Kinetic Captions
              </label>
            </div>
          </div>

          {/* 9:16 Platform Safe-Zone Live Preview */}
          <div className="lg:col-span-2 rounded-xl border border-border/40 bg-card p-4 flex flex-col items-center gap-3">
            <div className="w-full flex items-center justify-between text-xs">
              <span className="font-semibold text-muted-foreground">Safe-Zone Preview</span>
              <div className="flex gap-1">
                {(["TIKTOK", "INSTAGRAM", "WHATSAPP_STATUS"] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPreviewPlatform(p)}
                    className={`px-2 py-0.5 rounded text-[10px] ${
                      previewPlatform === p
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted text-muted-foreground"
                    }`}
                  >
                    {p === "WHATSAPP_STATUS" ? "WA" : p === "INSTAGRAM" ? "IG" : "TT"}
                  </button>
                ))}
              </div>
            </div>

            <div className="relative w-44 aspect-[9/16] rounded-2xl border-2 border-border bg-gradient-to-b from-slate-900 to-slate-950 overflow-hidden shadow-inner">
              {capturedPreviewUrl && (
                <Image
                  src={capturedPreviewUrl}
                  alt="Captured frame preview"
                  fill
                  unoptimized
                  className="object-cover opacity-70"
                />
              )}
              {/* Top danger zone */}
              <div className="absolute inset-x-0 top-0 h-[14%] bg-rose-500/15 border-b border-dashed border-rose-400/50 flex items-center justify-center text-[9px] text-rose-300">
                UI Header Zone
              </div>
              {/* Right action-icon danger zone */}
              {previewPlatform !== "WHATSAPP_STATUS" && (
                <div className="absolute right-0 top-[14%] bottom-[26%] w-[18%] bg-amber-500/15 border-l border-dashed border-amber-400/50" />
              )}
              {/* Bottom caption overlap danger zone */}
              <div className="absolute inset-x-0 bottom-0 h-[26%] bg-rose-500/15 border-t border-dashed border-rose-400/50 flex items-center justify-center text-[9px] text-rose-300">
                Platform Caption Bar
              </div>
              {/* Safe kinetic caption box */}
              {kineticCaptions && (
                <div className="absolute left-[6%] right-[20%] bottom-[32%] rounded bg-black/75 px-2 py-1 text-center text-[11px] font-bold text-amber-300 leading-tight">
                  {captionPreviewChunks}
                </div>
              )}
            </div>
            <div className="text-[11px] text-muted-foreground text-center">
              {capturedFileName ? `Media: ${capturedFileName}` : "Zero dead silence · Captions locked inside safe box"}
            </div>
          </div>
        </section>

        {/* Step 3: Constitutional Brand, PHI (D-360) & Envelope (D-380) Governance Strip */}
        <section className="rounded-xl border border-border/40 bg-card p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Step 3 · Constitutional Governance (D-360 PHI · D-380 Envelope · Zero Fake Growth)
              </h2>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => void handleToggleAutonomyMode("DRAFT_ONLY")}
                className={`rounded-lg px-2.5 py-1 text-xs border ${
                  autonomyMode === "DRAFT_ONLY"
                    ? "border-primary bg-primary/15 text-primary font-medium"
                    : "border-border/40 text-muted-foreground"
                }`}
              >
                Draft + Quick Confirm
              </button>
              <button
                type="button"
                onClick={() => void handleToggleAutonomyMode("BOUNDED_AUTOPILOT")}
                className={`rounded-lg px-2.5 py-1 text-xs border inline-flex items-center gap-1 ${
                  autonomyMode === "BOUNDED_AUTOPILOT"
                    ? "border-emerald-500 bg-emerald-500/15 text-emerald-400 font-medium"
                    : "border-border/40 text-muted-foreground"
                }`}
              >
                <Lock className="w-3 h-3" />
                Bounded AI Assistant ($0 Cap)
              </button>
              <button
                type="button"
                onClick={() => void handleVerifySafety()}
                className="rounded-lg border border-border/50 px-2.5 py-1 text-xs hover:bg-muted/50"
              >
                Run Safety Check
              </button>
            </div>
          </div>

          {safetyVerdict && (
            <div
              className={`rounded-lg border p-3 text-xs flex items-start gap-2 ${
                safetyVerdict.controlOutcome === "BLOCK"
                  ? "border-rose-500/40 bg-rose-500/10 text-rose-300"
                  : safetyVerdict.controlOutcome === "AUTO"
                    ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                    : "border-amber-500/40 bg-amber-500/10 text-amber-300"
              }`}
            >
              {safetyVerdict.controlOutcome === "BLOCK" ? (
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <div className="space-y-1">
                <div className="font-semibold">
                  Control Outcome: {safetyVerdict.controlOutcome} · Envelope Hash:{" "}
                  <span className="font-mono">{safetyVerdict.settingsHash.slice(0, 12)}</span>
                </div>
                {safetyVerdict.reasons.map((r, idx) => (
                  <div key={idx}>{r}</div>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Bandit Leaderboard, Remix Queue & Weekly Pillar Balance */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-xl border border-border/40 bg-card p-4 space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-violet-400" />
              Thompson Bandit Hook Leaderboard (Revenue Weighted)
            </h3>
            <div className="space-y-2">
              {arms.slice(0, 5).map((arm) => (
                <div
                  key={arm.armKey}
                  className="flex items-center justify-between text-xs border-b border-border/20 pb-1.5"
                >
                  <div>
                    <div className="font-medium">{arm.hookArchetype}</div>
                    <div className="text-[10px] text-muted-foreground">
                      {arm.format} · {arm.ctaMechanism} ({arm.trials} trials)
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-semibold text-emerald-400">
                      {Math.round(arm.posteriorMean * 100)}% score
                    </div>
                    <div className="text-[10px] text-muted-foreground">
                      {formatCurrencyShort(arm.cumulativeRevenueTtd, "USD")}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-border/40 bg-card p-4 space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
              <CalendarClock className="w-3.5 h-3.5 text-amber-400" />
              Weekly Pillar Balance &amp; Remix Queue
            </h3>
            {cadence && (
              <div className="grid grid-cols-3 gap-2 text-center text-xs">
                <div className="rounded-lg bg-muted/40 p-2">
                  <div className="font-semibold text-emerald-400">
                    {Math.round(cadence.validation.ratios.educationalProof * 100)}%
                  </div>
                  <div className="text-[10px] text-muted-foreground">Edu/Proof (&ge;50%)</div>
                </div>
                <div className="rounded-lg bg-muted/40 p-2">
                  <div className="font-semibold text-sky-400">
                    {Math.round(cadence.validation.ratios.relatableTrend * 100)}%
                  </div>
                  <div className="text-[10px] text-muted-foreground">Trend (&ge;25%)</div>
                </div>
                <div className="rounded-lg bg-muted/40 p-2">
                  <div className="font-semibold text-amber-400">
                    {Math.round(cadence.validation.ratios.directPromo * 100)}%
                  </div>
                  <div className="text-[10px] text-muted-foreground">Promo (&le;25%)</div>
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              {remixQueue.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  Top 15% viral winners will queue here automatically for Carousel &amp; WA Status remixing.
                </p>
              ) : (
                remixQueue.slice(0, 3).map((item) => (
                  <div
                    key={item.postId}
                    className="rounded-lg border border-border/30 bg-muted/30 px-2.5 py-2 text-xs flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="font-medium truncate">{item.classification}</div>
                      <div className="text-[10px] text-muted-foreground truncate">{item.reason}</div>
                    </div>
                    <Wand2 className="w-3.5 h-3.5 text-primary shrink-0" />
                  </div>
                ))
              )}
            </div>
          </div>
        </section>
      </main>

      {/* Thumb-Reach Sticky Mobile Approval Bar */}
      <footer className="fixed inset-x-0 bottom-0 z-20 border-t border-border/40 bg-background/95 backdrop-blur px-4 py-3">
        <div className="mx-auto max-w-5xl flex items-center justify-between gap-2">
          <button
            type="button"
            disabled={submitting || !captionText.trim()}
            onClick={() => void handleApproveAndSchedule(false)}
            className="flex-1 sm:flex-none rounded-xl border border-border px-4 py-2.5 text-xs font-semibold hover:bg-muted/60 disabled:opacity-50"
          >
            Save Governed Draft
          </button>
          <button
            type="button"
            disabled={submitting || !captionText.trim()}
            onClick={() => void handleApproveAndSchedule(true)}
            className="flex-1 sm:flex-none rounded-xl bg-primary text-primary-foreground px-5 py-2.5 text-xs font-semibold hover:opacity-90 disabled:opacity-50 inline-flex items-center justify-center gap-1.5"
          >
            <CheckCircle2 className="w-4 h-4" />
            {submitting ? "Submitting..." : "Quick Confirm & Schedule"}
          </button>
        </div>
      </footer>
    </div>
  );
}
