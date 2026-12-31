"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Boxes, Inbox, Scale, Sparkles } from "lucide-react";
import { ensureWorkspace, getStoredBusinessId } from "@/lib/workspace";
import { LegalCompliancePanel } from "@/components/business-ops/legal-compliance-panel";
import { InventoryMarginPanel } from "@/components/business-ops/inventory-margin-panel";
import { OmnichannelInboxPanel } from "@/components/business-ops/omnichannel-inbox-panel";

type BusinessOpsTab = "legal" | "inventory" | "inbox";

const TABS: readonly { id: BusinessOpsTab; label: string; shortLabel: string; icon: typeof Scale }[] = [
  { id: "legal", label: "Legal, Tax & Registration", shortLabel: "Legal & Tax", icon: Scale },
  { id: "inventory", label: "Inventory EOQ & Margins", shortLabel: "Inventory", icon: Boxes },
  { id: "inbox", label: "Omnichannel Inbox Triage", shortLabel: "Inbox SLA", icon: Inbox },
];

export function BusinessOpsShell() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawTab = searchParams.get("tab");
  const urlTab: BusinessOpsTab =
    rawTab === "inventory" || rawTab === "inbox" || rawTab === "legal" ? rawTab : "legal";

  const [overrideTab, setOverrideTab] = useState<{ base: BusinessOpsTab; tab: BusinessOpsTab } | null>(null);
  const activeTab: BusinessOpsTab = overrideTab && overrideTab.base === urlTab ? overrideTab.tab : urlTab;
  const [businessId, setBusinessId] = useState<string | null>(() => getStoredBusinessId());

  useEffect(() => {
    if (businessId) return;
    void ensureWorkspace().then((id) => {
      if (id) setBusinessId(id);
    });
  }, [businessId]);

  const switchTab = (next: BusinessOpsTab) => {
    setOverrideTab({ base: urlTab, tab: next });
    router.replace(`/app/business-ops?tab=${next}`, { scroll: false });
  };

  const openUnifiedKey = () => {
    if (typeof window === "undefined") return;
    const prompt =
      activeTab === "legal"
        ? "Help me check my business registration checklist and monthly tax reserve"
        : activeTab === "inventory"
          ? "Check which products are close to stockout and calculate optimal reorder quantity"
          : "Triage my hottest leads and payment messages across WhatsApp and Instagram";
    window.dispatchEvent(new CustomEvent("kf:open-key", { detail: { prompt } }));
  };

  return (
    <div className="min-h-[calc(100dvh-64px)] w-full max-w-6xl mx-auto px-3 sm:px-6 pt-4 sm:pt-6 pb-24 md:pb-8 space-y-5 overflow-x-hidden">
      <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="min-w-0">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-orange-400/30 bg-orange-500/10 px-2.5 py-0.5 text-[10.5px] font-mono uppercase tracking-wider text-orange-300">
            <span>Full Business OS · 12/12 Organs Active</span>
          </div>
          <h1 className="mt-1.5 text-xl sm:text-2xl font-bold tracking-tight text-white">
            Legal &amp; Tax Compliance, Inventory EOQ &amp; Inbox Triage
          </h1>
          <p className="mt-0.5 text-xs sm:text-sm text-white/60">
            Jurisdiction tax reserves, Wilson EOQ reorder optimization, and SLA-sorted omnichannel lead triage — all $0 deterministic.
          </p>
        </div>

        <button
          type="button"
          onClick={openUnifiedKey}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-teal-400/40 bg-teal-500/15 px-3.5 py-2 text-xs font-semibold text-teal-200 hover:bg-teal-500/25 transition-colors shrink-0"
        >
          <Sparkles className="h-3.5 w-3.5 text-orange-400" aria-hidden="true" />
          <span>Ask KEY</span>
        </button>
      </header>

      <nav aria-label="Business Ops sections" className="flex flex-wrap gap-2">
        {TABS.map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => switchTab(t.id)}
              aria-current={active ? "page" : undefined}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold transition-all ${
                active
                  ? "bg-gradient-to-r from-orange-500 to-amber-500 text-[#14110f] shadow-[0_8px_24px_-10px_rgba(249,115,22,0.8)]"
                  : "border border-white/[0.1] bg-white/[0.03] text-white/70 hover:text-white hover:border-white/[0.2]"
              }`}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">{t.label}</span>
              <span className="sm:hidden">{t.shortLabel}</span>
            </button>
          );
        })}
      </nav>

      {activeTab === "legal" && <LegalCompliancePanel businessId={businessId} />}
      {activeTab === "inventory" && <InventoryMarginPanel businessId={businessId} />}
      {activeTab === "inbox" && <OmnichannelInboxPanel businessId={businessId} />}
    </div>
  );
}
