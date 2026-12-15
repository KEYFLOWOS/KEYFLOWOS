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
} from "lucide-react";
import {
  PACK_DEFAULT_NEEDS,
  listAvailableArchetypeSummaries,
  parseNeedsFromPlainEnglish,
  resolveAdaptiveWorkspace,
  type OperationalNeedId,
} from "@keyflow/shared";
import { apiGet } from "@/lib/api";
import { getStoredBusinessId } from "@/lib/workspace";

const STORAGE_KEY = "keyflow.adaptiveWorkspace.v1";

interface PersistedWorkspacePrefs {
  packId: string | null;
  selectedNeeds: OperationalNeedId[];
  plainEnglishNeeds: string;
}

function loadInitialPrefs(): PersistedWorkspacePrefs {
  if (typeof window === "undefined") {
    return { packId: null, selectedNeeds: [], plainEnglishNeeds: "" };
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { packId: null, selectedNeeds: [], plainEnglishNeeds: "" };
    const parsed = JSON.parse(raw) as Partial<PersistedWorkspacePrefs>;
    return {
      packId: typeof parsed.packId === "string" ? parsed.packId : null,
      selectedNeeds: Array.isArray(parsed.selectedNeeds) ? parsed.selectedNeeds : [],
      plainEnglishNeeds: typeof parsed.plainEnglishNeeds === "string" ? parsed.plainEnglishNeeds : "",
    };
  } catch {
    return { packId: null, selectedNeeds: [], plainEnglishNeeds: "" };
  }
}

function persistPrefs(prefs: PersistedWorkspacePrefs) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors in restricted browsers.
  }
}

export function AdaptiveNeedsWorkspace() {
  const archetypes = useMemo(() => listAvailableArchetypeSummaries(), []);
  const [prefs, setPrefs] = useState<PersistedWorkspacePrefs>(() => loadInitialPrefs());
  const [draftInput, setDraftInput] = useState<string>(prefs.plainEnglishNeeds);
  const [showDormant, setShowDormant] = useState(false);

  useEffect(() => {
    const businessId = getStoredBusinessId();
    if (!businessId || prefs.packId || prefs.selectedNeeds.length > 0) return;
    const controller = new AbortController();
    void apiGet<{ archetype?: string | null; industry?: string | null }>(
      `/identity/businesses/${encodeURIComponent(businessId)}`,
      { signal: controller.signal },
    ).then((res) => {
      const biz = res?.data;
      if (!biz || controller.signal.aborted) return;
      if (biz.archetype && PACK_DEFAULT_NEEDS[biz.archetype]) {
        const next: PersistedWorkspacePrefs = {
          packId: biz.archetype,
          selectedNeeds: [...PACK_DEFAULT_NEEDS[biz.archetype]],
          plainEnglishNeeds: "",
        };
        setPrefs(next);
        persistPrefs(next);
      } else if (biz.industry) {
        const inferred = parseNeedsFromPlainEnglish(biz.industry);
        const next: PersistedWorkspacePrefs = {
          packId: inferred.recommendedPackId,
          selectedNeeds: [...inferred.inferredNeeds],
          plainEnglishNeeds: biz.industry,
        };
        setPrefs(next);
        setDraftInput(biz.industry);
        persistPrefs(next);
      }
    }).catch(() => {
      // Fail gracefully into interactive local needs intake when offline or unauthenticated.
    });
    return () => controller.abort();
  }, [prefs.packId, prefs.selectedNeeds.length]);

  const plan = useMemo(
    () =>
      resolveAdaptiveWorkspace({
        packId: prefs.packId,
        selectedNeeds: prefs.selectedNeeds.length > 0 ? prefs.selectedNeeds : undefined,
        plainEnglishNeeds: prefs.plainEnglishNeeds || undefined,
      }),
    [prefs],
  );

  const applyPrefs = (next: PersistedWorkspacePrefs) => {
    setPrefs(next);
    persistPrefs(next);
  };

  const handleAnalyzeNeeds = () => {
    const parsed = parseNeedsFromPlainEnglish(draftInput);
    applyPrefs({
      packId: parsed.recommendedPackId,
      selectedNeeds: [...parsed.inferredNeeds],
      plainEnglishNeeds: draftInput,
    });
  };

  const handleSelectArchetype = (packId: string) => {
    const defaults = PACK_DEFAULT_NEEDS[packId] ?? [];
    applyPrefs({
      packId,
      selectedNeeds: [...defaults],
      plainEnglishNeeds: draftInput,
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
    applyPrefs({
      ...prefs,
      selectedNeeds: [...current],
    });
  };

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
            placeholder="e.g. We fit hearing aids, send quotes, order ITE devices from suppliers, split bills with insurers, and remind clients every 6 months..."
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
