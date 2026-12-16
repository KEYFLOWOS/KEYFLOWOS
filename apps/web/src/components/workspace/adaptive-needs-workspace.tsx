"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Sparkles,
  ShieldCheck,
  ChevronRight,
  ChevronDown,
  Plus,
  Check,
  SlidersHorizontal,
  Layers,
  Activity,
  AlertTriangle,
  CalendarClock,
  ClipboardCheck,
  PackageCheck,
} from "lucide-react";
import {
  PACK_DEFAULT_NEEDS,
  listAvailableArchetypeSummaries,
  parseNeedsFromPlainEnglish,
  type OperationalNeedId,
} from "@keyflow/shared";
import { apiGet } from "@/lib/api";
import { getStoredBusinessId } from "@/lib/workspace";
import {
  useAdaptiveWorkspaceShell,
  type PersistedAdaptiveWorkspacePrefs,
} from "@/lib/adaptive-workspace-store";

interface LiveOperationalPulse {
  pendingApprovalsCount: number | null;
  overdueInvoicesCount: number | null;
  actionableBottlenecksCount: number | null;
  rebookingSuggestionsCount: number | null;
  inventoryAlertsCount: number | null;
}

const EMPTY_PULSE: LiveOperationalPulse = {
  pendingApprovalsCount: null,
  overdueInvoicesCount: null,
  actionableBottlenecksCount: null,
  rebookingSuggestionsCount: null,
  inventoryAlertsCount: null,
};

export function AdaptiveNeedsWorkspace() {
  const archetypes = useMemo(() => listAvailableArchetypeSummaries(), []);
  const { prefs, plan, shellFocusActive, setPrefs, setShellFocusEnabled } = useAdaptiveWorkspaceShell();
  const [draftInput, setDraftInput] = useState<string>(prefs.plainEnglishNeeds);
  const [showDormant, setShowDormant] = useState(false);
  const [pulse, setPulse] = useState<LiveOperationalPulse>(EMPTY_PULSE);

  const activeNeedIds = useMemo(
    () => new Set<OperationalNeedId>(plan.activeSteps.map((s) => s.id)),
    [plan.activeSteps],
  );

  // Hydrate initial workspace profile from live business archetype/industry when user has not customized yet.
  useEffect(() => {
    const businessId = getStoredBusinessId();
    if (!businessId || prefs.packId || prefs.selectedNeeds.length > 0) return;
    const controller = new AbortController();
    void apiGet<{ archetype?: string | null; industry?: string | null }>(
      `/identity/businesses/${encodeURIComponent(businessId)}`,
      { signal: controller.signal },
    )
      .then((res) => {
        const biz = res?.data;
        if (!biz || controller.signal.aborted) return;
        if (biz.archetype && PACK_DEFAULT_NEEDS[biz.archetype]) {
          const next: PersistedAdaptiveWorkspacePrefs = {
            packId: biz.archetype,
            selectedNeeds: [...PACK_DEFAULT_NEEDS[biz.archetype]],
            plainEnglishNeeds: "",
            shellFocusEnabled: true,
          };
          setPrefs(next);
        } else if (biz.industry) {
          const inferred = parseNeedsFromPlainEnglish(biz.industry);
          const next: PersistedAdaptiveWorkspacePrefs = {
            packId: inferred.recommendedPackId,
            selectedNeeds: [...inferred.inferredNeeds],
            plainEnglishNeeds: biz.industry,
            shellFocusEnabled: true,
          };
          setPrefs(next);
          setDraftInput(biz.industry);
        }
      })
      .catch(() => {
        // Fail gracefully into interactive local needs intake when offline or unauthenticated.
      });
    return () => controller.abort();
  }, [prefs.packId, prefs.selectedNeeds.length, setPrefs]);

  // D01: Hydrate live inline operational pulse cards ONLY for active operational needs (zero fabricated numbers).
  useEffect(() => {
    const businessId = getStoredBusinessId();
    if (!businessId) return;
    const controller = new AbortController();
    const bid = encodeURIComponent(businessId);
    const wantsSweep =
      activeNeedIds.has("daily_brief_sweep") ||
      activeNeedIds.has("quotes_invoices") ||
      activeNeedIds.has("client_inbox_outreach");
    const wantsApprovals =
      activeNeedIds.has("quotes_invoices") ||
      activeNeedIds.has("supplier_orders") ||
      activeNeedIds.has("daily_brief_sweep");
    const wantsRecalls = activeNeedIds.has("appointments_recalls");
    const wantsInventory = activeNeedIds.has("fefo_lot_inventory");

    const tasks: Array<Promise<void>> = [];

    if (wantsSweep) {
      tasks.push(
        apiGet<{
          summary?: {
            overdueInvoicesCount?: number;
            totalActionableBottlenecks?: number;
            pendingApprovalsCount?: number;
          };
        }>(`/ai/businesses/${bid}/ai/evening-sweep`, { signal: controller.signal })
          .then((res) => {
            if (controller.signal.aborted || !res?.data?.summary) return;
            const s = res.data.summary;
            setPulse((prev) => ({
              ...prev,
              overdueInvoicesCount: typeof s.overdueInvoicesCount === "number" ? s.overdueInvoicesCount : prev.overdueInvoicesCount,
              actionableBottlenecksCount:
                typeof s.totalActionableBottlenecks === "number"
                  ? s.totalActionableBottlenecks
                  : prev.actionableBottlenecksCount,
              pendingApprovalsCount:
                prev.pendingApprovalsCount ??
                (typeof s.pendingApprovalsCount === "number" ? s.pendingApprovalsCount : null),
            }));
          })
          .catch(() => {}),
      );
    }

    if (wantsApprovals) {
      tasks.push(
        apiGet<{ pending?: number }>(`/ai-approvals/businesses/${bid}/stats`, { signal: controller.signal })
          .then((res) => {
            if (controller.signal.aborted || typeof res?.data?.pending !== "number") return;
            const pending = res.data.pending;
            setPulse((prev) => ({ ...prev, pendingApprovalsCount: pending }));
          })
          .catch(() => {}),
      );
    }

    if (wantsRecalls) {
      tasks.push(
        apiGet<unknown[]>(`/bookings/businesses/${bid}/optimizer/rebooking-suggestions`, {
          signal: controller.signal,
        })
          .then((res) => {
            if (controller.signal.aborted || !Array.isArray(res?.data)) return;
            const count = res.data.length;
            setPulse((prev) => ({ ...prev, rebookingSuggestionsCount: count }));
          })
          .catch(() => {}),
      );
    }

    if (wantsInventory) {
      tasks.push(
        apiGet<unknown[]>(`/marketplace/businesses/${bid}/inventory/alerts`, {
          signal: controller.signal,
        })
          .then((res) => {
            if (controller.signal.aborted || !Array.isArray(res?.data)) return;
            const count = res.data.length;
            setPulse((prev) => ({ ...prev, inventoryAlertsCount: count }));
          })
          .catch(() => {}),
      );
    }

    void Promise.all(tasks);
    return () => controller.abort();
  }, [activeNeedIds]);

  const handleAnalyzeNeeds = () => {
    const parsed = parseNeedsFromPlainEnglish(draftInput);
    setPrefs({
      packId: parsed.recommendedPackId,
      selectedNeeds: [...parsed.inferredNeeds],
      plainEnglishNeeds: draftInput,
      shellFocusEnabled: true,
    });
  };

  const handleSelectArchetype = (packId: string) => {
    const defaults = PACK_DEFAULT_NEEDS[packId] ?? [];
    setPrefs({
      packId,
      selectedNeeds: [...defaults],
      plainEnglishNeeds: draftInput,
      shellFocusEnabled: true,
    });
  };

  const handleToggleNeed = (needId: OperationalNeedId) => {
    const current = new Set<OperationalNeedId>(plan.activeSteps.map((s) => s.id));
    if (current.has(needId)) {
      if (current.size <= 1) return; // Always keep at least one active step visible.
      current.delete(needId);
    } else {
      current.add(needId);
    }
    setPrefs({
      ...prefs,
      selectedNeeds: [...current],
      shellFocusEnabled: true,
    });
  };

  const livePulseCards = useMemo(() => {
    const cards: Array<{
      id: string;
      needId: OperationalNeedId;
      label: string;
      value: number;
      href: string;
      Icon: typeof Activity;
      tone: "alert" | "neutral";
    }> = [];

    if (
      (activeNeedIds.has("daily_brief_sweep") || activeNeedIds.has("quotes_invoices")) &&
      pulse.actionableBottlenecksCount !== null
    ) {
      cards.push({
        id: "evening-sweep-bottlenecks",
        needId: "daily_brief_sweep",
        label: "Evening Sweep Bottlenecks",
        value: pulse.actionableBottlenecksCount,
        href: "/app/briefing",
        Icon: AlertTriangle,
        tone: pulse.actionableBottlenecksCount > 0 ? "alert" : "neutral",
      });
    }

    if (
      (activeNeedIds.has("quotes_invoices") ||
        activeNeedIds.has("supplier_orders") ||
        activeNeedIds.has("daily_brief_sweep")) &&
      pulse.pendingApprovalsCount !== null
    ) {
      cards.push({
        id: "pending-approvals",
        needId: "quotes_invoices",
        label: "Pending Approvals",
        value: pulse.pendingApprovalsCount,
        href: "/app/approvals",
        Icon: ClipboardCheck,
        tone: pulse.pendingApprovalsCount > 0 ? "alert" : "neutral",
      });
    }

    if (activeNeedIds.has("appointments_recalls") && pulse.rebookingSuggestionsCount !== null) {
      cards.push({
        id: "due-recalls",
        needId: "appointments_recalls",
        label: "Due Recalls & Rebookings",
        value: pulse.rebookingSuggestionsCount,
        href: "/app/bookings",
        Icon: CalendarClock,
        tone: pulse.rebookingSuggestionsCount > 0 ? "alert" : "neutral",
      });
    }

    if (activeNeedIds.has("fefo_lot_inventory") && pulse.inventoryAlertsCount !== null) {
      cards.push({
        id: "fefo-inventory-alerts",
        needId: "fefo_lot_inventory",
        label: "Stock & FEFO Alerts",
        value: pulse.inventoryAlertsCount,
        href: "/app/inventory",
        Icon: PackageCheck,
        tone: pulse.inventoryAlertsCount > 0 ? "alert" : "neutral",
      });
    }

    return cards;
  }, [activeNeedIds, pulse]);

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4 md:p-6">
      {/* Header */}
      <header className="rounded-2xl border border-border/60 bg-card/80 p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary">
              <Sparkles className="h-3.5 w-3.5" />
              Self-Adapting Workspace
            </div>
            <h1 className="text-xl font-semibold tracking-tight md:text-2xl">
              Your End-to-End Business Flow
            </h1>
            <p className="text-sm text-muted-foreground">
              Tell KEYFLOWOS what you actually run. Only the workflows you need stay front-and-center;
              unused platform capacity stays dormant until you ask for it.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {plan.complianceMode === "NON_PHI_PRACTICE" && (
              <span
                data-testid="non-phi-badge"
                className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                Non-PHI Guard Active (Fail-Closed)
              </span>
            )}
            <span
              data-testid="capacity-counter"
              className="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted/60 px-3 py-1 text-xs font-medium text-muted-foreground"
            >
              <Layers className="h-3.5 w-3.5" />
              {plan.activeCount} active · {plan.dormantCount} dormant
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={shellFocusActive}
              data-testid="shell-focus-toggle"
              onClick={() => setShellFocusEnabled(!prefs.shellFocusEnabled)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition ${
                shellFocusActive
                  ? "border-primary/50 bg-primary/10 text-primary"
                  : "border-border bg-background text-muted-foreground hover:text-foreground"
              }`}
              title="Keep unused modules tucked into Dormant capacity across the global sidebar and mobile drawer"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              {shellFocusActive ? "Global Sidebar Adapted" : "Adapt Global Sidebar"}
            </button>
          </div>
        </div>
      </header>

      {/* Step 1: Field User Needs */}
      <section className="rounded-2xl border border-border/60 bg-card p-5 shadow-sm space-y-4">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <SlidersHorizontal className="h-4 w-4 text-primary" />
          1. Describe your daily needs (or choose an industry pack)
        </div>

        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            aria-label="Describe what your business runs daily"
            data-testid="needs-plain-input"
            type="text"
            value={draftInput}
            onChange={(e) => setDraftInput(e.target.value)}
            placeholder="e.g. We fit hearing aids, send quotes, order custom devices from suppliers, split bills with insurers, and remind clients every 6 months..."
            className="flex-1 rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm outline-none focus:border-primary"
          />
          <button
            type="button"
            data-testid="adapt-workspace-btn"
            onClick={handleAnalyzeNeeds}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground transition hover:opacity-90"
          >
            <Sparkles className="h-4 w-4" />
            Adapt My Workspace
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          {archetypes.map((arch) => {
            const selected = plan.pack?.packId === arch.packId;
            return (
              <button
                key={arch.packId}
                type="button"
                data-testid={`pack-chip-${arch.packId}`}
                onClick={() => handleSelectArchetype(arch.packId)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                  selected
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-background text-foreground hover:border-primary/50"
                }`}
              >
                {selected && <Check className="h-3 w-3" />}
                {arch.label}
              </button>
            );
          })}
        </div>
      </section>

      {/* D01: Live Inline Operational Pulse (filtered strictly to active needs) */}
      {livePulseCards.length > 0 && (
        <section
          aria-label="Live operational pulse"
          data-testid="workspace-live-pulse"
          className="space-y-3"
        >
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Activity className="h-4 w-4 text-primary" />
            Live Operational Pulse (Active Needs Only)
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {livePulseCards.map((card) => {
              const Icon = card.Icon;
              return (
                <Link
                  key={card.id}
                  href={card.href}
                  data-testid={`pulse-card-${card.id}`}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-border/60 bg-card p-4 shadow-sm transition hover:border-primary/50"
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="text-xs text-muted-foreground truncate">{card.label}</div>
                    <div
                      className={`text-xl font-bold tabular-nums ${
                        card.tone === "alert" ? "text-amber-600 dark:text-amber-400" : "text-foreground"
                      }`}
                    >
                      {card.value}
                    </div>
                  </div>
                  <Icon className="h-5 w-5 shrink-0 text-primary/80" />
                </Link>
              );
            })}
          </div>
        </section>
      )}

      {/* Step 2: Clean End-to-End Active Flow */}
      <section className="space-y-3" aria-label="Active end-to-end workflows">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold">
            2. Your Active End-to-End Flow ({plan.activeCount})
          </h2>
          <span className="text-xs text-muted-foreground">{plan.totalPlatformCapacityLabel}</span>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {plan.activeSteps.map((step) => (
            <div
              key={step.id}
              data-testid={`active-step-${step.id}`}
              className="flex flex-col justify-between rounded-2xl border border-border/60 bg-card p-4 shadow-sm transition hover:border-primary/40"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-primary">
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-primary/15 text-[11px]">
                      {step.stepNumber}
                    </span>
                    {step.stageLabel}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleToggleNeed(step.id)}
                    className="text-[11px] text-muted-foreground hover:text-foreground"
                    title="Move back to dormant capacity"
                  >
                    Hide
                  </button>
                </div>
                <h3 className="text-sm font-semibold text-foreground">{step.title}</h3>
                <p className="text-xs leading-relaxed text-muted-foreground">{step.description}</p>
              </div>

              <div className="mt-4 pt-3 border-t border-border/50">
                <Link
                  href={step.href}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                >
                  {step.actionLabel}
                  <ChevronRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Step 3: Dormant Capacity (Hidden Until Needed) */}
      <section className="rounded-2xl border border-dashed border-border bg-muted/20 p-4">
        <button
          type="button"
          data-testid="toggle-dormant-btn"
          onClick={() => setShowDormant((v) => !v)}
          className="flex w-full items-center justify-between text-left"
        >
          <div>
            <div className="text-sm font-semibold">
              Dormant Platform Capacity ({plan.dormantCount} capabilities hidden to keep your UI clean)
            </div>
            <p className="text-xs text-muted-foreground">
              Available whenever your business grows — turn any capability on in one tap without setup bloat.
            </p>
          </div>
          <ChevronDown
            className={`h-4 w-4 text-muted-foreground transition-transform ${showDormant ? "rotate-180" : ""}`}
          />
        </button>

        {showDormant && (
          <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3" data-testid="dormant-tray">
            {plan.dormantNeeds.map((need) => (
              <div
                key={need.id}
                data-testid={`dormant-need-${need.id}`}
                className="flex items-center justify-between gap-2 rounded-xl border border-border/60 bg-background p-3"
              >
                <div className="min-w-0">
                  <div className="truncate text-xs font-semibold">{need.title}</div>
                  <div className="truncate text-[11px] text-muted-foreground">{need.stageLabel}</div>
                </div>
                <button
                  type="button"
                  data-testid={`activate-need-${need.id}`}
                  onClick={() => handleToggleNeed(need.id)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-primary/40 bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary hover:bg-primary/20"
                >
                  <Plus className="h-3 w-3" />
                  Turn On
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
