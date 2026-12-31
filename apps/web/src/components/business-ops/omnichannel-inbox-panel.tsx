"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Clock, Inbox, Loader2, MessageCircle, ShieldCheck } from "lucide-react";
import { fetchThreads, replyToThread, type KeyInboxThread } from "@/lib/api/key-inbox";
import { getBusinessById } from "@/lib/client/quotes-identity-services";
import {
  triageOmnichannelMessages,
  type InboxChannel,
  type RawInboxThread,
} from "@/lib/business-ops/legal-inventory-inbox-engine";

interface OmnichannelInboxPanelProps {
  businessId: string | null;
}

function normalizeChannel(raw: string | undefined | null): InboxChannel {
  const lower = (raw ?? "").trim().toLowerCase();
  if (lower === "whatsapp" || lower === "instagram" || lower === "email" || lower === "facebook" || lower === "sms") {
    return lower;
  }
  return "email";
}

function mapLiveInboxThread(t: KeyInboxThread, nowMs: number): RawInboxThread {
  const latestMsg = t.messages && t.messages.length > 0 ? t.messages[t.messages.length - 1] : null;
  const refIso = t.lastInboundAt ?? t.lastMessageAt ?? t.updatedAt ?? t.createdAt;
  const parsedMs = refIso ? Date.parse(refIso) : Number.NaN;
  const minutesWaiting = Number.isFinite(parsedMs)
    ? Math.max(0, Math.floor((nowMs - parsedMs) / 60_000))
    : 0;
  const senderName =
    latestMsg?.senderName ||
    latestMsg?.senderEmail ||
    latestMsg?.senderHandle ||
    t.subject ||
    "Customer Thread";
  const message =
    latestMsg?.contentText?.trim() ||
    t.aiSummary?.trim() ||
    t.subject?.trim() ||
    "(No message preview available)";
  return {
    id: t.id,
    contactId: t.contactId ?? undefined,
    senderName,
    senderPhone: latestMsg?.senderPhone ?? undefined,
    channel: normalizeChannel(t.channel),
    message,
    minutesWaiting,
  };
}

export function OmnichannelInboxPanel({ businessId }: OmnichannelInboxPanelProps) {
  const [rawThreads, setRawThreads] = useState<RawInboxThread[]>([]);
  const [loadedBusinessId, setLoadedBusinessId] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [businessName, setBusinessName] = useState("our team");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [replyOverrides, setReplyOverrides] = useState<Record<string, string>>({});
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [sentNotice, setSentNotice] = useState<string | null>(null);
  const loading = Boolean(businessId && loadedBusinessId !== businessId);

  useEffect(() => {
    if (!businessId) return;
    let cancelled = false;
    void Promise.all([
      getBusinessById(businessId).catch(() => ({ data: null })),
      fetchThreads(businessId, { status: "OPEN", limit: 25 }).catch(() => ({
        data: null,
        error: "Unable to load inbox threads.",
      })),
    ]).then(([bizRes, threadsRes]) => {
      if (cancelled) return;
      const biz = bizRes.data as { name?: string } | null;
      if (biz?.name) setBusinessName(biz.name);
      if (threadsRes.error && !threadsRes.data) {
        setLoadError(threadsRes.error);
        setRawThreads([]);
      } else {
        setLoadError(null);
        const nowMs = Date.now();
        const live = Array.isArray(threadsRes.data) ? threadsRes.data : [];
        setRawThreads(live.map((t) => mapLiveInboxThread(t, nowMs)));
      }
      setLoadedBusinessId(businessId);
    });
    return () => {
      cancelled = true;
    };
  }, [businessId]);

  const effectiveThreads = useMemo(() => (businessId ? rawThreads : []), [businessId, rawThreads]);
  const triage = useMemo(
    () => triageOmnichannelMessages(effectiveThreads, businessName),
    [effectiveThreads, businessName],
  );

  const activeThread = useMemo(
    () => triage.threads.find((t) => t.id === selectedId) ?? triage.threads[0] ?? null,
    [triage.threads, selectedId],
  );

  const activeReply = activeThread ? (replyOverrides[activeThread.id] ?? activeThread.suggestedReply) : "";

  const handleApproveReply = async () => {
    if (!activeThread || !businessId) return;
    setSendingId(activeThread.id);
    setSentNotice(null);
    try {
      const res = await replyToThread(businessId, activeThread.id, activeReply, "send");
      if (res.error) {
        setSentNotice(`Reply could not be dispatched: ${res.error}`);
      } else {
        const status = res.data?.sendResult?.status ?? res.data?.message?.sendStatus ?? "QUEUED";
        setSentNotice(`Approved reply saved to KEY Inbox (status: ${status}) for ${activeThread.senderName}.`);
      }
    } finally {
      setSendingId(null);
    }
  };

  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-teal-400/25 bg-[#090d16]/90 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-teal-300">
            <Inbox className="h-3.5 w-3.5" aria-hidden="true" />
            Unified Omnichannel Inbox Triage · Live KEY Inbox
          </span>
          <h2 className="mt-1 text-base sm:text-lg font-bold text-white">
            Answer Hot Leads &amp; Payments First Across Every Channel
          </h2>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <div className="rounded-xl border border-rose-400/35 bg-black/45 px-3 py-2 text-right">
            <div className="text-[10px] text-white/50 uppercase">SLA Urgent</div>
            <div className="text-lg font-bold text-rose-300 tabular-nums">{triage.slaBreachedCount}</div>
          </div>
          <div className="rounded-xl border border-orange-400/35 bg-black/45 px-3 py-2 text-right">
            <div className="text-[10px] text-white/50 uppercase">Hot Leads</div>
            <div className="text-lg font-bold text-orange-300 tabular-nums">{triage.hotLeadsCount}</div>
          </div>
        </div>
      </section>

      {loading ? (
        <div className="rounded-2xl border border-white/[0.08] bg-[#090d16]/85 p-6 flex items-center gap-2 text-xs text-white/65">
          <Loader2 className="h-4 w-4 animate-spin text-teal-300" />
          <span>Loading live inbox threads…</span>
        </div>
      ) : loadError ? (
        <div className="rounded-2xl border border-rose-400/35 bg-rose-500/10 p-4 text-xs text-rose-200">
          {loadError}
        </div>
      ) : triage.threads.length === 0 ? (
        <div className="rounded-2xl border border-white/[0.08] bg-[#090d16]/85 p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="space-y-1">
            <p className="text-sm font-semibold text-white">No open inbox threads yet</p>
            <p className="text-xs text-white/60">
              Real customer messages from connected WhatsApp, Email, and messaging channels will appear here sorted by SLA urgency.
            </p>
          </div>
          <Link
            href="/app/key-inbox"
            className="inline-flex items-center justify-center rounded-xl border border-teal-400/35 bg-teal-500/12 px-3.5 py-2 text-xs font-semibold text-teal-200 hover:bg-teal-500/20 shrink-0"
          >
            Open Full KEY Inbox
          </Link>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-12">
          <div className="lg:col-span-6 space-y-2 max-h-[420px] overflow-y-auto pr-1">
            {triage.threads.map((t) => {
              const selected = activeThread?.id === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSelectedId(t.id)}
                  className={`w-full text-left rounded-2xl border p-3.5 transition-all space-y-1.5 ${
                    selected
                      ? "border-orange-400/55 bg-[#121622]"
                      : "border-white/[0.08] bg-[#090d16]/85 hover:border-white/[0.18]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-sm font-semibold text-white truncate">{t.senderName}</span>
                      <span className="rounded-full bg-white/[0.07] px-2 py-0.5 text-[10px] font-mono uppercase text-white/65">
                        {t.channel}
                      </span>
                    </div>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold shrink-0 ${
                        t.slaBreached
                          ? "border border-rose-400/40 bg-rose-500/15 text-rose-200"
                          : "border border-teal-400/35 bg-teal-500/15 text-teal-200"
                      }`}
                    >
                      {t.intentLabel}
                    </span>
                  </div>
                  <p className="text-xs text-white/65 line-clamp-2">{t.message}</p>
                  <div className="flex items-center justify-between text-[10.5px] font-mono text-white/45">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3 w-3" aria-hidden="true" />
                      Waiting {t.minutesWaiting}m (SLA {t.slaTargetMinutes}m)
                    </span>
                    <span className="text-orange-300">Priority {t.priorityScore}</span>
                  </div>
                </button>
              );
            })}
          </div>

          <section className="lg:col-span-6 rounded-2xl border border-white/[0.09] bg-[#090d16]/90 p-4 sm:p-5 space-y-3">
            {activeThread ? (
              <>
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[10.5px] font-mono uppercase tracking-wider text-orange-300">
                      D-384 Approval-Gated Reply · {activeThread.channel.toUpperCase()}
                    </div>
                    <h3 className="text-sm font-semibold text-white truncate">{activeThread.senderName}</h3>
                  </div>
                  <ShieldCheck className="h-4 w-4 text-teal-300 shrink-0" aria-hidden="true" />
                </div>

                <div className="rounded-xl border border-white/[0.06] bg-black/40 p-2.5 text-xs text-white/70">
                  &ldquo;{activeThread.message}&rdquo;
                </div>

                <textarea
                  rows={4}
                  aria-label="Editable inbox reply"
                  value={activeReply}
                  onChange={(e) =>
                    setReplyOverrides((prev) => ({ ...prev, [activeThread.id]: e.target.value }))
                  }
                  className="w-full rounded-xl border border-white/[0.12] bg-black/55 px-3 py-2.5 text-xs sm:text-sm text-white focus:border-teal-400/55 focus:outline-none"
                />

                <button
                  type="button"
                  disabled={sendingId === activeThread.id || !activeReply.trim() || !businessId}
                  onClick={() => void handleApproveReply()}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-teal-400 to-emerald-400 px-4 py-2.5 text-xs font-bold text-[#061311] hover:brightness-110 disabled:opacity-50"
                >
                  {sendingId === activeThread.id ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <MessageCircle className="h-4 w-4" />
                  )}
                  <span>Approve &amp; Send via KEY Inbox</span>
                </button>

                {sentNotice && (
                  <p className="flex items-center gap-1.5 rounded-xl border border-teal-400/35 bg-teal-500/12 px-3 py-2 text-xs text-teal-100">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>{sentNotice}</span>
                  </p>
                )}
              </>
            ) : (
              <p className="text-xs text-white/55">Select any incoming thread to draft an approval-gated reply.</p>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
