"use client";

import { useEffect, useMemo, useState } from "react";
import { Check, Copy, Radio, TrendingUp } from "lucide-react";
import { fetchContacts, fetchInvoices } from "@/lib/client/crm-contacts";
import {
  buildServerConversionEnvelope,
  computeAdRoiFunnel,
  formatCentsUsd,
} from "@/lib/growth-autopilot/content-and-roi-engine";
import type { BrandSetupDraft } from "@/lib/brand-setup/brand-setup-engine";
import { cn } from "@/lib/utils";

export function AdRoiFunnelPanel({
  businessId,
  draft,
}: {
  businessId: string | null;
  draft: BrandSetupDraft;
}) {
  const defaultMeta = Math.round(draft.monthlyAdBudget * 0.45);
  const defaultGoogle = Math.round(draft.monthlyAdBudget * 0.35);
  const defaultTikTok = Math.max(0, draft.monthlyAdBudget - defaultMeta - defaultGoogle);

  const [metaUsd, setMetaUsd] = useState<number>(defaultMeta);
  const [googleUsd, setGoogleUsd] = useState<number>(defaultGoogle);
  const [tiktokUsd, setTiktokUsd] = useState<number>(defaultTikTok);
  const [impressions, setImpressions] = useState<number>(18000);
  const [clicks, setClicks] = useState<number>(540);
  const [liveLeads, setLiveLeads] = useState<number>(0);
  const [livePaidOrders, setLivePaidOrders] = useState<number>(0);
  const [livePaidRevenue, setLivePaidRevenue] = useState<number>(0);
  const [copiedPayload, setCopiedPayload] = useState(false);

  useEffect(() => {
    if (!businessId) return;
    let cancelled = false;
    (async () => {
      try {
        const [ctRes, invRes] = await Promise.all([
          fetchContacts(businessId).catch(() => ({ data: null })),
          fetchInvoices(businessId).catch(() => ({ data: null })),
        ]);
        if (cancelled) return;
        const contacts = ctRes.data?.contacts ?? [];
        const totalContacts =
          ctRes.data && "total" in ctRes.data && typeof (ctRes.data as { total?: unknown }).total === "number"
            ? (ctRes.data as { total: number }).total
            : contacts.length;
        const invoices = invRes.data ?? [];
        const paid = invoices.filter((i) => (i.status ?? "").toUpperCase() === "PAID");
        const paidRev = paid.reduce((sum, i) => sum + Number(i.total ?? 0), 0);
        setLiveLeads(totalContacts);
        setLivePaidOrders(paid.length);
        setLivePaidRevenue(paidRev);
      } catch {
        // Non-fatal: keep zero baseline
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [businessId]);

  const roi = useMemo(
    () =>
      computeAdRoiFunnel({
        spend: { metaUsd, googleUsd, tiktokUsd },
        impressions,
        clicks,
        leads: liveLeads,
        paidOrders: livePaidOrders,
        paidRevenueUsd: livePaidRevenue,
      }),
    [clicks, googleUsd, impressions, liveLeads, livePaidOrders, livePaidRevenue, metaUsd, tiktokUsd],
  );

  const origin = typeof window !== "undefined" ? window.location.origin : "https://keyflowos.com";
  const sampleEvent = useMemo(
    () =>
      buildServerConversionEnvelope({
        eventName: "Purchase",
        recordId: businessId ?? "preview_order",
        valueUsd: livePaidRevenue > 0 ? livePaidRevenue : 150,
        sourceUrl: `${origin}/book/${draft.slug || "my-business"}`,
        pixels: draft.pixels,
        nowUnix: 1798488000,
      }),
    [businessId, draft.pixels, draft.slug, livePaidRevenue, origin],
  );

  const copyEnvelope = () => {
    void navigator.clipboard?.writeText(JSON.stringify(sampleEvent, null, 2)).catch(() => {});
    setCopiedPayload(true);
    window.setTimeout(() => setCopiedPayload(false), 1800);
  };

  return (
    <section className="rounded-2xl border border-teal-400/25 bg-[#070910] p-4 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <TrendingUp className="h-4 w-4 text-teal-400" />
            Live Paid Ads &amp; Pixel Conversion ROI Loop (Postgres Exact-Cent)
          </div>
          <p className="text-xs text-neutral-400 mt-0.5">
            Combines your live Postgres CRM leads ({liveLeads}) and paid invoices ({livePaidOrders}) with channel ad spend for real ROAS &amp; Shapley attribution.
          </p>
        </div>
        <span
          className={cn(
            "self-start sm:self-auto rounded-full border px-3 py-1 font-mono text-xs font-semibold",
            roi.roas >= 2
              ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-300"
              : "border-orange-400/35 bg-orange-500/12 text-orange-200",
          )}
        >
          ROAS {roi.roas.toFixed(2)}×
        </span>
      </div>

      {/* Ad Spend & Traffic Inputs */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
        {[
          { label: "Meta Spend ($)", val: metaUsd, set: setMetaUsd },
          { label: "Google Spend ($)", val: googleUsd, set: setGoogleUsd },
          { label: "TikTok Spend ($)", val: tiktokUsd, set: setTiktokUsd },
          { label: "Impressions", val: impressions, set: setImpressions },
          { label: "Link Clicks", val: clicks, set: setClicks },
        ].map((f) => (
          <div key={f.label} className="space-y-1">
            <label className="text-[11px] font-medium text-neutral-400">{f.label}</label>
            <input
              type="number"
              min={0}
              value={f.val}
              onChange={(e) => f.set(Math.max(0, Number(e.target.value) || 0))}
              className="w-full rounded-xl border border-white/[0.12] bg-black/50 px-2.5 py-2 text-xs font-mono text-white outline-none focus:border-teal-400/60"
            />
          </div>
        ))}
      </div>

      {/* Live Exact-Cent KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="rounded-xl border border-white/[0.08] bg-black/45 p-3">
          <div className="text-[10px] font-mono uppercase tracking-wider text-neutral-400">Total Ad Spend</div>
          <div className="text-base font-bold text-white mt-0.5 tabular-nums">{formatCentsUsd(roi.totalSpendCents)}</div>
          <div className="text-[10px] text-neutral-500">CTR {roi.ctrPercent}% · CPC {formatCentsUsd(roi.cpcCents)}</div>
        </div>
        <div className="rounded-xl border border-white/[0.08] bg-black/45 p-3">
          <div className="text-[10px] font-mono uppercase tracking-wider text-neutral-400">Postgres Cash In</div>
          <div className="text-base font-bold text-emerald-300 mt-0.5 tabular-nums">{formatCentsUsd(roi.paidRevenueCents)}</div>
          <div className="text-[10px] text-neutral-500">{livePaidOrders} paid · {liveLeads} leads</div>
        </div>
        <div className="rounded-xl border border-white/[0.08] bg-black/45 p-3">
          <div className="text-[10px] font-mono uppercase tracking-wider text-neutral-400">Cost / Lead (CPL)</div>
          <div className="text-base font-bold text-teal-300 mt-0.5 tabular-nums">{formatCentsUsd(roi.cplCents)}</div>
          <div className="text-[10px] text-neutral-500">CAC {formatCentsUsd(roi.cacCents)} · {roi.leadToSalePercent}% close</div>
        </div>
        <div className="rounded-xl border border-white/[0.08] bg-black/45 p-3">
          <div className="text-[10px] font-mono uppercase tracking-wider text-neutral-400">Net After Ads</div>
          <div
            className={cn(
              "text-base font-bold mt-0.5 tabular-nums",
              roi.netProfitCents >= 0 ? "text-emerald-300" : "text-rose-300",
            )}
          >
            {formatCentsUsd(roi.netProfitCents)}
          </div>
          <div className="text-[10px] text-neutral-500">Exact integer cents</div>
        </div>
      </div>

      {/* Shapley Multi-Channel Attribution Split */}
      <div className="space-y-2">
        <div className="font-mono text-[10px] uppercase tracking-wider text-neutral-400">
          Shapley Multi-Channel Revenue Credit
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
          {roi.channelAttribution.map((ch) => (
            <div key={ch.channel} className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-2.5 space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-white truncate">{ch.channel}</span>
                <span className="font-mono text-[10px] text-teal-300">{ch.attributionSharePct}%</span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-white/[0.08] overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-orange-500 to-teal-400"
                  style={{ width: `${Math.min(100, ch.attributionSharePct)}%` }}
                />
              </div>
              <div className="flex justify-between font-mono text-[10px] text-neutral-400">
                <span>Rev {formatCentsUsd(ch.attributedRevenueCents)}</span>
                {ch.spendCents > 0 && <span>ROAS {ch.roas.toFixed(2)}×</span>}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Server-Side CAPI / GA4 / TikTok Deduplicated Conversion Readiness */}
      <div className="rounded-xl border border-white/[0.08] bg-black/50 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
            <Radio className="h-3.5 w-3.5 text-orange-400" />
            Server-Side Conversion Loop (`event_id` Deduplicated)
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { name: "Meta CAPI", ok: sampleEvent.destinations.metaCapi.configured },
                { name: "GA4 MP", ok: sampleEvent.destinations.ga4Mp.configured },
                { name: "TikTok Events", ok: sampleEvent.destinations.tiktokEvents.configured },
              ] as const
            ).map((d) => (
              <span
                key={d.name}
                className={cn(
                  "rounded-full border px-2 py-0.5 font-mono text-[10px]",
                  d.ok
                    ? "border-emerald-400/35 bg-emerald-500/15 text-emerald-300"
                    : "border-white/[0.1] bg-white/[0.03] text-neutral-400",
                )}
              >
                {d.name}: {d.ok ? "Armed" : "Add Pixel in Step 4"}
              </span>
            ))}
          </div>
        </div>
        <button
          type="button"
          onClick={copyEnvelope}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/[0.12] bg-white/[0.04] px-3 py-2 text-xs font-medium text-neutral-200 hover:border-teal-400/40 shrink-0"
        >
          {copiedPayload ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
          {copiedPayload ? "Copied Event JSON" : "Copy CAPI/GA4 Payload"}
        </button>
      </div>
    </section>
  );
}
