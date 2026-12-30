"use client";

import { useMemo, useRef, useState } from "react";
import {
  CalendarPlus,
  Check,
  CheckCheck,
  Copy,
  ImagePlus,
  Loader2,
  MessageCircle,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import { useUpload } from "@/hooks/use-upload";
import { createPost } from "@/lib/client/social-playbooks-schedule";
import { buildWhatsAppLink, ownBusinessCountry } from "@/lib/whatsapp";
import {
  generate30DayContentSchedule,
  selectApprovedPostsForQueue,
  type AutopilotScheduledPost,
} from "@/lib/growth-autopilot/content-and-roi-engine";
import type { BrandSetupDraft } from "@/lib/brand-setup/brand-setup-engine";
import { cn } from "@/lib/utils";

export function ContentAutopilotPanel({
  businessId,
  draft,
}: {
  businessId: string | null;
  draft: BrandSetupDraft;
}) {
  const origin = typeof window !== "undefined" ? window.location.origin : "https://keyflowos.com";

  // Rebuild base schedule key whenever core brand inputs or cadence change
  const scheduleKey = `${draft.businessName}|${draft.mode}|${draft.tagline}|${draft.campaignCadence}|${draft.slug}|${draft.targetAudience}`;
  const basePosts = useMemo(
    () =>
      generate30DayContentSchedule({
        businessName: draft.businessName,
        mode: draft.mode,
        tagline: draft.tagline,
        slug: draft.slug,
        websiteStrategy: draft.websiteStrategy,
        existingWebsiteUrl: draft.existingWebsiteUrl,
        targetAudience: draft.targetAudience,
        cadence: draft.campaignCadence,
        origin,
      }),
    [
      draft.businessName,
      draft.campaignCadence,
      draft.existingWebsiteUrl,
      draft.mode,
      draft.slug,
      draft.tagline,
      draft.targetAudience,
      draft.websiteStrategy,
      origin,
    ],
  );

  const [overrides, setOverrides] = useState<{
    key: string;
    byId: Record<string, Partial<AutopilotScheduledPost>>;
  }>({ key: scheduleKey, byId: {} });

  const posts = useMemo(() => {
    const activeOverrides = overrides.key === scheduleKey ? overrides.byId : {};
    return basePosts.map((p) => {
      const patch = activeOverrides[p.id];
      if (!patch) return p;
      const next = { ...p, ...patch };
      next.withinLimit = `${next.hook}\n\n${next.caption}`.length <= next.charLimit;
      return next;
    });
  }, [basePosts, overrides, scheduleKey]);

  const [weekFilter, setWeekFilter] = useState<1 | 2 | 3 | 4>(1);
  const [batchQueueing, setBatchQueueing] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [uploadingPostId, setUploadingPostId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const { uploadFile } = useUpload();

  const updatePost = (id: string, patch: Partial<AutopilotScheduledPost>) => {
    setOverrides((prev) => {
      const baseMap = prev.key === scheduleKey ? prev.byId : {};
      return {
        key: scheduleKey,
        byId: {
          ...baseMap,
          [id]: { ...(baseMap[id] ?? {}), ...patch },
        },
      };
    });
  };

  const visiblePosts = posts.filter((p) => p.week === weekFilter);
  const approvedPosts = selectApprovedPostsForQueue(posts);
  const queuedCount = posts.filter((p) => p.status === "queued").length;

  const approveVisibleWeek = () => {
    setOverrides((prev) => {
      const baseMap = prev.key === scheduleKey ? prev.byId : {};
      const nextMap = { ...baseMap };
      for (const p of visiblePosts) {
        if (p.status === "draft") {
          nextMap[p.id] = { ...(nextMap[p.id] ?? {}), status: "approved" };
        }
      }
      return { key: scheduleKey, byId: nextMap };
    });
    toast.success(`Approved Week ${weekFilter} posts (D-384 owner sign-off recorded).`);
  };

  const handleBatchQueue = async () => {
    const ready = selectApprovedPostsForQueue(posts);
    if (ready.length === 0) {
      toast.info("Approve at least 1 post first before queueing (D-384 safety lock).");
      return;
    }
    if (!businessId) {
      toast.info("Sign in to queue approved posts into your live Social Calendar.");
      return;
    }
    setBatchQueueing(true);
    let okCount = 0;
    try {
      for (const post of ready) {
        const res = await createPost({
          businessId,
          content: `${post.hook}\n\n${post.caption}`,
          scheduledFor: post.scheduledForIso,
          mediaUrls: post.mediaUrl ? [post.mediaUrl] : undefined,
        });
        if (!res.error) {
          okCount += 1;
          updatePost(post.id, { status: "queued" });
        }
      }
      if (okCount > 0) {
        toast.success(`Queued ${okCount} approved post${okCount === 1 ? "" : "s"} to your live Social Calendar!`);
      } else {
        toast.error("Could not queue posts — check connection and try again.");
      }
    } finally {
      setBatchQueueing(false);
    }
  };

  const handleMediaFile = async (file: File | null) => {
    const targetId = uploadingPostId;
    if (!file || !targetId) return;
    if (file.size > 15 * 1024 * 1024) {
      toast.error("Media file must be under 15 MB.");
      setUploadingPostId(null);
      return;
    }
    try {
      const res = await uploadFile(file);
      if (res?.objectPath) {
        const resolved = /^https?:\/\//i.test(res.objectPath)
          ? res.objectPath
          : `${origin}${res.objectPath.startsWith("/") ? "" : "/"}${res.objectPath}`;
        updatePost(targetId, { mediaUrl: resolved });
        toast.success("Phone photo/video attached to post!");
      } else {
        toast.info("Upload storage not configured locally — post caption still ready to queue.");
      }
    } finally {
      setUploadingPostId(null);
    }
  };

  const copyCaption = (post: AutopilotScheduledPost) => {
    void navigator.clipboard?.writeText(`${post.hook}\n\n${post.caption}`).catch(() => {});
    setCopiedId(post.id);
    window.setTimeout(() => setCopiedId((c) => (c === post.id ? null : c)), 1800);
  };

  return (
    <section className="rounded-2xl border border-orange-400/25 bg-[#070910] p-4 space-y-4">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,video/*"
        className="hidden"
        onChange={(e) => void handleMediaFile(e.target.files?.[0] ?? null)}
      />

      {/* Autopilot Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Sparkles className="h-4 w-4 text-orange-400" />
            30-Day Phone Content Autopilot ({posts.length} Posts)
          </div>
          <p className="text-xs text-neutral-400 mt-0.5">
            Attach phone photos/videos, edit captions, approve under D-384 safety lock, and batch-queue into your live calendar.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={approveVisibleWeek}
            className="inline-flex items-center gap-1.5 rounded-xl border border-teal-400/35 bg-teal-500/12 px-3 py-2 text-xs font-semibold text-teal-200 hover:bg-teal-500/20"
          >
            <CheckCheck className="h-3.5 w-3.5" />
            Approve Week {weekFilter}
          </button>
          <button
            type="button"
            disabled={batchQueueing || approvedPosts.length === 0}
            onClick={() => void handleBatchQueue()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#f97316] to-[#ea580c] px-3.5 py-2 text-xs font-semibold text-white hover:brightness-110 disabled:opacity-50 transition-all"
          >
            {batchQueueing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CalendarPlus className="h-3.5 w-3.5" />}
            Queue Approved ({approvedPosts.length})
          </button>
        </div>
      </div>

      {/* Week Tabs + Live Status Counters */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-y border-white/[0.07] py-2.5">
        <div className="flex items-center gap-1.5 overflow-x-auto">
          {([1, 2, 3, 4] as const).map((wk) => (
            <button
              key={wk}
              type="button"
              onClick={() => setWeekFilter(wk)}
              className={cn(
                "rounded-full border px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap",
                weekFilter === wk
                  ? "border-orange-400/60 bg-orange-500/15 text-orange-200"
                  : "border-white/[0.08] bg-white/[0.02] text-neutral-400 hover:text-white",
              )}
            >
              Week {wk}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-3 font-mono text-[10px] text-neutral-400">
          <span className="text-teal-300">Approved: {approvedPosts.length}</span>
          <span className="text-emerald-300">Queued: {queuedCount}</span>
        </div>
      </div>

      {/* Week Post Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {visiblePosts.map((post) => {
          const waHref = buildWhatsAppLink({
            text: `${post.hook}\n\n${post.caption}`,
            country: ownBusinessCountry(),
          });
          return (
            <div
              key={post.id}
              className={cn(
                "rounded-2xl border p-3.5 flex flex-col justify-between gap-3 transition-colors",
                post.status === "queued"
                  ? "border-emerald-400/35 bg-emerald-500/[0.05]"
                  : post.status === "approved"
                    ? "border-teal-400/35 bg-teal-500/[0.05]"
                    : "border-white/[0.09] bg-black/50",
              )}
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded-full border border-white/[0.1] bg-white/[0.04] px-2.5 py-0.5 font-mono text-[10px] text-teal-200 truncate">
                    Day {post.dayIndex} · {post.dayLabel} · {post.channel}
                  </span>
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 font-mono text-[9px] uppercase tracking-wider shrink-0",
                      post.status === "queued"
                        ? "bg-emerald-500/20 text-emerald-300"
                        : post.status === "approved"
                          ? "bg-teal-500/20 text-teal-300"
                          : "bg-white/[0.06] text-neutral-400",
                    )}
                  >
                    {post.status}
                  </span>
                </div>

                <div className="text-xs font-semibold text-white leading-snug">{post.hook}</div>
                <textarea
                  rows={3}
                  value={post.caption}
                  onChange={(e) => updatePost(post.id, { caption: e.target.value })}
                  aria-label={`Caption for Day ${post.dayIndex}`}
                  className="w-full rounded-xl border border-white/[0.08] bg-black/40 px-2.5 py-2 text-xs text-neutral-200 leading-relaxed outline-none focus:border-orange-400/50 resize-none"
                />

                {post.mediaUrl && (
                  <div className="text-[10px] font-mono text-emerald-300 truncate">
                    Attached media: {post.mediaUrl}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {post.status !== "queued" && (
                  <button
                    type="button"
                    onClick={() =>
                      updatePost(post.id, {
                        status: post.status === "approved" ? "draft" : "approved",
                      })
                    }
                    className={cn(
                      "flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-all",
                      post.status === "approved"
                        ? "border-teal-400/45 bg-teal-500/15 text-teal-200"
                        : "border-orange-400/40 bg-orange-500/12 text-orange-200 hover:bg-orange-500/20",
                    )}
                  >
                    <Check className="h-3.5 w-3.5" />
                    {post.status === "approved" ? "Approved ✓" : "Approve"}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setUploadingPostId(post.id);
                    fileInputRef.current?.click();
                  }}
                  title="Attach phone photo or video"
                  className="inline-flex items-center justify-center gap-1 rounded-xl border border-white/[0.1] bg-white/[0.04] px-2.5 py-2 text-xs text-neutral-200 hover:border-teal-400/40"
                >
                  <ImagePlus className="h-3.5 w-3.5 text-teal-300" />
                  <span className="hidden sm:inline">Media</span>
                </button>

                <a
                  href={waHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="Share directly on WhatsApp"
                  className="inline-flex items-center justify-center rounded-xl border border-emerald-400/30 bg-emerald-500/10 p-2 text-emerald-300 hover:bg-emerald-500/20"
                >
                  <MessageCircle className="h-3.5 w-3.5" />
                </a>

                <button
                  type="button"
                  onClick={() => copyCaption(post)}
                  title="Copy caption"
                  className="inline-flex items-center justify-center rounded-xl border border-white/[0.1] bg-white/[0.04] p-2 text-neutral-200 hover:border-white/25"
                >
                  {copiedId === post.id ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
