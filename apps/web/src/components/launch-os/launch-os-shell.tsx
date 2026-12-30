"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { CalendarCheck2, HeartHandshake, Rocket, Sparkles } from "lucide-react";
import { ensureWorkspace, getStoredBusinessId } from "@/lib/workspace";
import { BusinessReadinessPanel } from "@/components/launch-os/business-readiness-panel";
import { RetentionAutopilotPanel } from "@/components/launch-os/retention-autopilot-panel";
import { FieldOpsDepositPanel } from "@/components/launch-os/field-ops-deposit-panel";

type LaunchOsTab = "readiness" | "retention" | "field-ops";

const TABS: readonly { id: LaunchOsTab; label: string; shortLabel: string; icon: typeof Rocket }[] = [
  { id: "readiness", label: "0–100% Launch Scoreboard", shortLabel: "Readiness", icon: Rocket },
  { id: "retention", label: "RFM Retention & Win-Back", shortLabel: "Retention", icon: HeartHandshake },
  { id: "field-ops", label: "Bookings & Deposit Guard", shortLabel: "Field Ops", icon: CalendarCheck2 },
];

export function LaunchOsShell() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawTab = searchParams.get("tab");
  const urlTab: LaunchOsTab =
    rawTab === "retention" || rawTab === "field-ops" || rawTab === "readiness" ? rawTab : "readiness";

  const [overrideTab, setOverrideTab] = useState<{ base: LaunchOsTab; tab: LaunchOsTab } | null>(null);
  const activeTab: LaunchOsTab = overrideTab && overrideTab.base === urlTab ? overrideTab.tab : urlTab;
  const [businessId, setBusinessId] = useState<string | null>(() => getStoredBusinessId());

  useEffect(() => {
    if (businessId) return;
    void ensureWorkspace().then((id) => {
      if (id) setBusinessId(id);
    });
  }, [businessId]);

  const switchTab = (next: LaunchOsTab) => {
    setOverrideTab({ base: urlTab, tab: next });
    router.replace(`/app/launch-os?tab=${next}`, { scroll: false });
  };

  const openUnifiedKey = () => {
    if (typeof window === "undefined") return;
    const prompt =
      activeTab === "readiness"
        ? "What is my single next best step to finish setting up my business?"
        : activeTab === "retention"
          ? "Draft a warm WhatsApp win-back message for my past buyers"
          : "Check my upcoming bookings and protect them against no-shows";
    window.dispatchEvent(new CustomEvent("kf:open-key", { detail: { prompt } }));
  };

  return (
    <div className="min-h-[calc(100dvh-64px)] w-full max-w-6xl mx-auto px-3 sm:px-6 pt-4 sm:pt-6 pb-24 md:pb-8 space-y-5 overflow-x-hidden">
      <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="min-w-0">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-teal-400/30 bg-teal-500/10 px-2.5 py-0.5 text-[10.5px] font-mono uppercase tracking-wider text-teal-300">
            <span>Phone-First Business OS · Launch, Retain &amp; Protect</span>
          </div>
          <h1 className="mt-1.5 text-xl sm:text-2xl font-bold tracking-tight text-white">
            Business Launch Scoreboard, Retention &amp; Field Ops
          </h1>
          <p className="mt-0.5 text-xs sm:text-sm text-white/60">
            Real-time 0–100% business readiness, deterministic RFM win-back outreach, and exact-cent no-show deposit protection.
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

      <nav aria-label="Launch OS sections" className="flex flex-wrap gap-2">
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

      {activeTab === "readiness" && <BusinessReadinessPanel businessId={businessId} />}
      {activeTab === "retention" && <RetentionAutopilotPanel businessId={businessId} />}
      {activeTab === "field-ops" && <FieldOpsDepositPanel businessId={businessId} />}
    </div>
  );
}
