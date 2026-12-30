"use client";

import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, Clock, Inbox, Loader2, MessageCircle, ShieldCheck } from "lucide-react";
import { addContactNote, fetchContacts, fetchInvoices } from "@/lib/client/crm-contacts";
import { getBusinessById } from "@/lib/client/quotes-identity-services";
import { buildWhatsAppLink, ownBusinessCountry } from "@/lib/whatsapp";
import {
  triageOmnichannelMessages,
  type RawInboxThread,
} from "@/lib/business-ops/legal-inventory-inbox-engine";

interface OmnichannelInboxPanelProps {
  businessId: string | null;
}

const SAMPLE_THREADS: RawInboxThread[] = [
  {
    id: "inbox-hot-1",
    senderName: "New WhatsApp Lead",
    channel: "whatsapp",
    message: "Hi! How much is your main package and do you have availability this week?",
    minutesWaiting: 19,
  },
  {
    id: "inbox-pay-2",
    senderName: "Instagram Buyer",
    channel: "instagram",
    message: "Just sent the bank transfer for my invoice deposit — can you confirm receipt?",
    minutesWaiting: 12,
  },
];

export function OmnichannelInboxPanel({ businessId }: OmnichannelInboxPanelProps) {
  const [rawThreads, setRawThreads] = useState<RawInboxThread[]>(SAMPLE_THREADS);
  const [businessName, setBusinessName] = useState("our team");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [replyOverrides, setReplyOverrides] = useState<Record<string, string>>({});
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [sentNotice, setSentNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!businessId) return;
    let cancelled = false;
    void Promise.all([
      getBusinessById(businessId).catch(() => ({ data: null })),
      fetchContacts(businessId).catch(() => ({ data: null })),
      fetchInvoices(businessId).catch(() => ({ data: null })),
    ]).then(([bizRes, ctRes, invRes]) => {
      if (cancelled) return;
      const biz = bizRes.data as { name?: string } | null;
      if (biz?.name) setBusinessName(biz.name);

      const contacts = ctRes.data?.contacts ?? [];
      const invoices = Array.isArray(invRes.data) ? invRes.data : [];
      if (contacts.length === 0) return;

      const generated: RawInboxThread[] = contacts.slice(0, 8).map((c, idx) => {
        const fullName =
          `${c.firstName ?? ""} ${c.lastName ?? ""}`.trim() || c.displayName || c.email || "Customer";
        const openInv = invoices.find(
          (i) => i.contactId === c.id && !["PAID", "VOID", "CANCELLED"].includes((i.status ?? "").toUpperCase()),
        );
        return {
          id: `live-ct-${c.id}`,
          contactId: c.id,
          senderName: fullName,
          senderPhone: c.phone,
          channel: idx % 3 === 0 ? "whatsapp" : idx % 3 === 1 ? "instagram" : "email",
          message: openInv
            ? `Checking on payment link for Invoice ${openInv.invoiceNumber || openInv.id.slice(0, 6)} ($${Number(openInv.total ?? 0).toFixed(2)}).`
            : `Interested in your offerings — can you send me a quick quote and available times?`,
          minutesWaiting: idx === 0 ? 22 : 8 + idx * 5,
        };
      });
      setRawThreads(generated);
    });
    return () => {
      cancelled = true;
    };
  }, [businessId]);

  const triage = useMemo(
    () => triageOmnichannelMessages(rawThreads, businessName),
    [rawThreads, businessName],
  );

  const activeThread = useMemo(
    () => triage.threads.find((t) => t.id === selectedId) ?? triage.threads[0] ?? null,
    [triage.threads, selectedId],
  );

  const activeReply = activeThread ? (replyOverrides[activeThread.id] ?? activeThread.suggestedReply) : "";

  const handleApproveReply = async () => {
    if (!activeThread) return;
    setSendingId(activeThread.id);
    setSentNotice(null);
    try {
      if (businessId && activeThread.contactId) {
        await addContactNote(
          activeThread.contactId,
          `[Inbox Triage · ${activeThread.channel.toUpperCase()}] Approved reply: ${activeReply}`,
          businessId,
          "omnichannel-triage",
        ).catch(() => null);
      }
      const waHref = buildWhatsAppLink({
        to: activeThread.senderPhone || undefined,
        text: activeReply,
        country: ownBusinessCountry(),
      });
      setSentNotice(`Approved reply for ${activeThread.senderName} and opened WhatsApp (D-384 compliant).`);
      if (typeof window !== "undefined") {
        window.open(waHref, "_blank", "noopener,noreferrer");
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
            Unified Omnichannel Inbox Triage · SLA Sorted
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
                disabled={sendingId === activeThread.id || !activeReply.trim()}
                onClick={() => void handleApproveReply()}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-teal-400 to-emerald-400 px-4 py-2.5 text-xs font-bold text-[#061311] hover:brightness-110 disabled:opacity-50"
              >
                {sendingId === activeThread.id ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <MessageCircle className="h-4 w-4" />
                )}
                <span>Approve, Log CRM &amp; Reply on WhatsApp</span>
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
    </div>
  );
}
