"use client";

import { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Film,
  MessageSquareText,
  Radar,
  ShieldCheck,
} from "lucide-react";
import { apiPost } from "@/lib/api";

type GrowthOpsSubtab = "gbp" | "video" | "research";
type ComplianceMode = "STANDARD" | "NON_PHI_PRACTICE";
type AspectRatio = "9:16" | "1:1" | "16:9";

interface GbpDraftResponse {
  status?: string;
  requiresHumanApproval?: boolean;
  draftReply?: string;
  blockedReason?: string;
  reasons?: string[];
  [key: string]: unknown;
}

interface ShortVideoPlanResponse {
  status?: string;
  jobId?: string;
  aspectRatio?: string;
  durationSec?: number;
  ffmpegArgs?: string[];
  blockedReason?: string;
  [key: string]: unknown;
}

interface ResearchSurveillanceResponse {
  status?: string;
  opportunities?: Array<{
    competitorName?: string;
    offeringName?: string;
    priceDeltaCents?: number;
    recommendedMove?: string;
    [key: string]: unknown;
  }>;
  summary?: Record<string, unknown>;
  [key: string]: unknown;
}

export function B08GrowthOpsPanel({ businessId }: { businessId: string | null }) {
  const [expanded, setExpanded] = useState(false);
  const [subtab, setSubtab] = useState<GrowthOpsSubtab>("gbp");
  const [complianceMode, setComplianceMode] = useState<ComplianceMode>("STANDARD");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // GBP Review Reply state
  const [businessName, setBusinessName] = useState("");
  const [contactHint, setContactHint] = useState("");
  const [reviewerName, setReviewerName] = useState("");
  const [starRating, setStarRating] = useState(5);
  const [reviewComment, setReviewComment] = useState("");
  const [gbpResult, setGbpResult] = useState<GbpDraftResponse | null>(null);

  // Short-Video Render Plan state
  const [assetId, setAssetId] = useState("clip-001");
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>("9:16");
  const [durationSec, setDurationSec] = useState(30);
  const [headlineOverlay, setHeadlineOverlay] = useState("");
  const [sourceMediaUrl, setSourceMediaUrl] = useState("");
  const [videoResult, setVideoResult] = useState<ShortVideoPlanResponse | null>(null);

  // Research Surveillance state
  const [competitorName, setCompetitorName] = useState("");
  const [offeringName, setOfferingName] = useState("");
  const [observedPrice, setObservedPrice] = useState("100");
  const [ourPrice, setOurPrice] = useState("95");
  const [gapTag, setGapTag] = useState("");
  const [researchResult, setResearchResult] = useState<ResearchSurveillanceResponse | null>(null);

  if (!businessId) return null;

  const handleDraftGbpReply = async () => {
    setBusy(true);
    setError(null);
    setGbpResult(null);
    try {
      const res = await apiPost<GbpDraftResponse>({
        path: `/marketing/businesses/${encodeURIComponent(businessId)}/gbp/reviews/draft-reply`,
        body: {
          businessName: businessName.trim(),
          contactChannelHint: contactHint.trim(),
          complianceMode,
          review: {
            reviewId: `rev_${Date.now()}`,
            reviewerName: reviewerName.trim() || "Customer",
            starRating,
            comment: reviewComment.trim(),
            createTime: new Date().toISOString(),
            hasReply: false,
          },
        },
      });
      if (res.data) setGbpResult(res.data);
      else setError(res.error || "Could not draft GBP review reply.");
    } finally {
      setBusy(false);
    }
  };

  const handlePlanShortVideo = async () => {
    setBusy(true);
    setError(null);
    setVideoResult(null);
    try {
      const res = await apiPost<ShortVideoPlanResponse>({
        path: `/marketing/businesses/${encodeURIComponent(businessId)}/media/short-video/plan`,
        body: {
          assetId: assetId.trim(),
          aspectRatio,
          durationSec,
          headlineOverlay: headlineOverlay.trim(),
          sourceMediaUrl: sourceMediaUrl.trim(),
          complianceMode,
        },
      });
      if (res.data) setVideoResult(res.data);
      else setError(res.error || "Could not plan short-video render job.");
    } finally {
      setBusy(false);
    }
  };

  const handleRunResearch = async () => {
    setBusy(true);
    setError(null);
    setResearchResult(null);
    try {
      const observedCents = Math.max(0, Math.round((Number(observedPrice) || 0) * 100));
      const ourCents = Math.max(0, Math.round((Number(ourPrice) || 0) * 100));
      const res = await apiPost<ResearchSurveillanceResponse>({
        path: `/marketing/businesses/${encodeURIComponent(businessId)}/research/surveillance/run`,
        body: {
          observations: [
            {
              observationId: `obs_${Date.now()}`,
              competitorName: competitorName.trim(),
              offeringName: offeringName.trim(),
              observedPriceCents: observedCents,
              ourPriceCents: ourCents,
              observedGapTag: gapTag.trim() || undefined,
            },
          ],
        },
      });
      if (res.data) setResearchResult(res.data);
      else setError(res.error || "Could not run market research surveillance.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      data-testid="b08-growth-ops-panel"
      className="rounded-2xl border border-border/60 bg-card/40 overflow-hidden"
    >
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        data-testid="b08-growth-ops-toggle"
        className="w-full flex items-center justify-between gap-3 p-4 min-h-[44px] text-left hover:bg-white/[0.02] transition-colors"
      >
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold">Growth Ops: GBP Reviews, Short-Video &amp; Market Research</h3>
            <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] text-emerald-300">
              Deterministic · Approval-Gated
            </span>
          </div>
          <p className="text-xs text-muted-foreground mt-0.5">
            Draft compliance-checked Google Business Profile replies, plan bounded short-video renders, and run competitor surveillance.
          </p>
        </div>
        {expanded ? (
          <ChevronDown className="w-4 h-4 text-muted-foreground shrink-0" />
        ) : (
          <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />
        )}
      </button>

      {expanded && (
        <div className="border-t border-border/40 p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Growth Ops tools">
              {([
                { id: "gbp" as const, label: "GBP Reviews", icon: MessageSquareText },
                { id: "video" as const, label: "Short-Video", icon: Film },
                { id: "research" as const, label: "Market Research", icon: Radar },
              ]).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={subtab === t.id}
                  onClick={() => {
                    setSubtab(t.id);
                    setError(null);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium border transition-colors ${
                    subtab === t.id
                      ? "border-primary/40 bg-primary/10 text-primary"
                      : "border-border/50 text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <t.icon className="w-3.5 h-3.5" />
                  {t.label}
                </button>
              ))}
            </div>

            {subtab !== "research" && (
              <label className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                <select
                  aria-label="Compliance mode"
                  value={complianceMode}
                  onChange={(e) => setComplianceMode(e.target.value as ComplianceMode)}
                  className="rounded-lg border border-border/60 bg-background px-2 py-1 text-xs"
                >
                  <option value="STANDARD">Standard</option>
                  <option value="NON_PHI_PRACTICE">Non-PHI Strict</option>
                </select>
              </label>
            )}
          </div>

          {error && (
            <div
              role="alert"
              data-testid="b08-growth-ops-error"
              className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200 flex items-center gap-2"
            >
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {subtab === "gbp" && (
            <div className="space-y-3" data-testid="b08-gbp-form">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input
                  type="text"
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                  placeholder="Business name"
                  aria-label="Business name"
                  className="rounded-lg border border-border/60 bg-background px-3 py-2 text-xs"
                />
                <input
                  type="text"
                  value={contactHint}
                  onChange={(e) => setContactHint(e.target.value)}
                  placeholder="Contact channel (e.g. front desk phone)"
                  aria-label="Contact channel hint"
                  className="rounded-lg border border-border/60 bg-background px-3 py-2 text-xs"
                />
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={reviewerName}
                    onChange={(e) => setReviewerName(e.target.value)}
                    placeholder="Reviewer name"
                    aria-label="Reviewer name"
                    className="flex-1 min-w-0 rounded-lg border border-border/60 bg-background px-3 py-2 text-xs"
                  />
                  <select
                    aria-label="Star rating"
                    value={starRating}
                    onChange={(e) => setStarRating(Number(e.target.value))}
                    className="rounded-lg border border-border/60 bg-background px-2 py-2 text-xs"
                  >
                    {[5, 4, 3, 2, 1].map((s) => (
                      <option key={s} value={s}>{s}★</option>
                    ))}
                  </select>
                </div>
              </div>
              <textarea
                rows={2}
                value={reviewComment}
                onChange={(e) => setReviewComment(e.target.value)}
                placeholder="Paste customer Google Business Profile review comment..."
                aria-label="Review comment"
                className="w-full rounded-lg border border-border/60 bg-background px-3 py-2 text-xs"
              />
              <button
                type="button"
                disabled={busy || !businessName.trim() || !contactHint.trim()}
                onClick={() => void handleDraftGbpReply()}
                className="rounded-lg bg-primary/15 border border-primary/40 px-3 py-2 text-xs font-medium text-primary hover:bg-primary/25 disabled:opacity-50"
              >
                {busy ? "Drafting…" : "Draft Approval-Gated Reply"}
              </button>
              {gbpResult && (
                <div
                  data-testid="b08-gbp-result"
                  className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3 text-xs space-y-1.5"
                >
                  <div className="flex items-center gap-1.5 font-semibold text-emerald-300">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>GBP Reply Draft ({gbpResult.status ?? "READY_FOR_APPROVAL"})</span>
                  </div>
                  {gbpResult.draftReply && <p className="text-foreground">{gbpResult.draftReply}</p>}
                  {!gbpResult.draftReply && (
                    <pre className="text-[11px] font-mono overflow-auto">{JSON.stringify(gbpResult, null, 2)}</pre>
                  )}
                </div>
              )}
            </div>
          )}

          {subtab === "video" && (
            <div className="space-y-3" data-testid="b08-video-form">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input
                  type="text"
                  value={assetId}
                  onChange={(e) => setAssetId(e.target.value)}
                  placeholder="Asset ID"
                  aria-label="Asset ID"
                  className="rounded-lg border border-border/60 bg-background px-3 py-2 text-xs font-mono"
                />
                <select
                  aria-label="Aspect ratio"
                  value={aspectRatio}
                  onChange={(e) => setAspectRatio(e.target.value as AspectRatio)}
                  className="rounded-lg border border-border/60 bg-background px-3 py-2 text-xs"
                >
                  <option value="9:16">9:16 (Reels / Shorts / TikTok)</option>
                  <option value="1:1">1:1 (Square Feed)</option>
                  <option value="16:9">16:9 (Landscape)</option>
                </select>
                <input
                  type="number"
                  min={1}
                  max={300}
                  value={durationSec}
                  onChange={(e) => setDurationSec(Number(e.target.value) || 30)}
                  aria-label="Duration seconds"
                  className="rounded-lg border border-border/60 bg-background px-3 py-2 text-xs"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  value={headlineOverlay}
                  onChange={(e) => setHeadlineOverlay(e.target.value)}
                  placeholder="Headline overlay text"
                  aria-label="Headline overlay"
                  className="rounded-lg border border-border/60 bg-background px-3 py-2 text-xs"
                />
                <input
                  type="url"
                  value={sourceMediaUrl}
                  onChange={(e) => setSourceMediaUrl(e.target.value)}
                  placeholder="https://... source media URL"
                  aria-label="Source media URL"
                  className="rounded-lg border border-border/60 bg-background px-3 py-2 text-xs font-mono"
                />
              </div>
              <button
                type="button"
                disabled={busy || !headlineOverlay.trim() || !sourceMediaUrl.trim()}
                onClick={() => void handlePlanShortVideo()}
                className="rounded-lg bg-primary/15 border border-primary/40 px-3 py-2 text-xs font-medium text-primary hover:bg-primary/25 disabled:opacity-50"
              >
                {busy ? "Planning…" : "Plan Bounded Short-Video Render"}
              </button>
              {videoResult && (
                <pre
                  data-testid="b08-video-result"
                  className="rounded-xl border border-emerald-500/30 bg-black/40 p-3 text-[11px] font-mono overflow-auto max-h-48"
                >
                  {JSON.stringify(videoResult, null, 2)}
                </pre>
              )}
            </div>
          )}

          {subtab === "research" && (
            <div className="space-y-3" data-testid="b08-research-form">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  value={competitorName}
                  onChange={(e) => setCompetitorName(e.target.value)}
                  placeholder="Competitor name"
                  aria-label="Competitor name"
                  className="rounded-lg border border-border/60 bg-background px-3 py-2 text-xs"
                />
                <input
                  type="text"
                  value={offeringName}
                  onChange={(e) => setOfferingName(e.target.value)}
                  placeholder="Service or product offering"
                  aria-label="Offering name"
                  className="rounded-lg border border-border/60 bg-background px-3 py-2 text-xs"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={observedPrice}
                  onChange={(e) => setObservedPrice(e.target.value)}
                  placeholder="Competitor price"
                  aria-label="Competitor price"
                  className="rounded-lg border border-border/60 bg-background px-3 py-2 text-xs"
                />
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={ourPrice}
                  onChange={(e) => setOurPrice(e.target.value)}
                  placeholder="Our price"
                  aria-label="Our price"
                  className="rounded-lg border border-border/60 bg-background px-3 py-2 text-xs"
                />
                <input
                  type="text"
                  value={gapTag}
                  onChange={(e) => setGapTag(e.target.value)}
                  placeholder="Observed gap tag (optional)"
                  aria-label="Observed gap tag"
                  className="rounded-lg border border-border/60 bg-background px-3 py-2 text-xs"
                />
              </div>
              <button
                type="button"
                disabled={busy || !competitorName.trim() || !offeringName.trim()}
                onClick={() => void handleRunResearch()}
                className="rounded-lg bg-primary/15 border border-primary/40 px-3 py-2 text-xs font-medium text-primary hover:bg-primary/25 disabled:opacity-50"
              >
                {busy ? "Analyzing…" : "Run Market Surveillance"}
              </button>
              {researchResult && (
                <pre
                  data-testid="b08-research-result"
                  className="rounded-xl border border-emerald-500/30 bg-black/40 p-3 text-[11px] font-mono overflow-auto max-h-48"
                >
                  {JSON.stringify(researchResult, null, 2)}
                </pre>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
