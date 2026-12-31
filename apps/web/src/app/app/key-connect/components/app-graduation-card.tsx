"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Award,
  CheckCircle2,
  XCircle,
  Loader2,
  AlertTriangle,
  Archive,
  DollarSign,
} from "lucide-react";
import { Button } from "@keyflow/ui";
import { apiGet, apiPost } from "@/lib/api";
import type {
  AppGraduationAssessment,
  ReplaceableAppCategory,
  ReplaceableAppCategoryId,
} from "@keyflow/shared";

interface CatalogResponsePayload {
  readonly success?: boolean;
  readonly data?: {
    readonly businessId: string;
    readonly categories: readonly ReplaceableAppCategory[];
    readonly totalMonthlyLowCents: number;
    readonly totalMonthlyHighCents: number;
    readonly totalAnnualLowCents: number;
    readonly totalAnnualHighCents: number;
  };
}

interface DecommissionResponsePayload {
  readonly success?: boolean;
  readonly data?: {
    readonly approved: boolean;
    readonly decommissionId: string;
    readonly assessment: AppGraduationAssessment;
  };
}

interface AppGraduationCardProps {
  businessId: string | null | undefined;
}

function formatCentsToWholeUsd(cents: number): string {
  return `$${Math.round(cents / 100).toLocaleString("en-US")}`;
}

export function AppGraduationCard({ businessId }: AppGraduationCardProps) {
  const [categories, setCategories] = useState<readonly ReplaceableAppCategory[]>([]);
  const [totalMonthlyLowCents, setTotalMonthlyLowCents] = useState(0);
  const [totalMonthlyHighCents, setTotalMonthlyHighCents] = useState(0);
  const [loadedBusinessId, setLoadedBusinessId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<readonly ReplaceableAppCategoryId[]>([
    "scheduling",
    "crm",
    "invoicing",
    "workflow_glue",
  ]);
  const [activeCategoryId, setActiveCategoryId] = useState<ReplaceableAppCategoryId | null>(null);
  const [ingestedCount, setIngestedCount] = useState("100");
  const [matchedCount, setMatchedCount] = useState("100");
  const [openConflicts, setOpenConflicts] = useState("0");
  const [daysShadowing, setDaysShadowing] = useState("14");
  const [archiveSha256, setArchiveSha256] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [decommissionStatus, setDecommissionStatus] = useState<{
    approved: boolean;
    message: string;
    decommissionId?: string;
  } | null>(null);

  useEffect(() => {
    if (!businessId) return;
    let cancelled = false;
    (async () => {
      const res = await apiGet<CatalogResponsePayload>(
        `/key-connector/graduation/catalog?businessId=${encodeURIComponent(businessId)}`,
      );
      if (cancelled) return;
      if (res.error) {
        setError(res.error);
        setLoadedBusinessId(businessId);
        return;
      }
      const payload = res.data?.data;
      if (payload) {
        setCategories(payload.categories ?? []);
        setTotalMonthlyLowCents(payload.totalMonthlyLowCents ?? 0);
        setTotalMonthlyHighCents(payload.totalMonthlyHighCents ?? 0);
        setError(null);
      } else {
        setError("Unable to load App Graduation catalog");
      }
      setLoadedBusinessId(businessId);
    })();
    return () => {
      cancelled = true;
    };
  }, [businessId]);

  const loading = Boolean(businessId) && loadedBusinessId !== businessId;

  const selectedSavings = useMemo(() => {
    const picked = categories.filter((c) => selectedIds.includes(c.id));
    const low = picked.reduce((sum, c) => sum + c.monthlyLowCents, 0);
    const high = picked.reduce((sum, c) => sum + c.monthlyHighCents, 0);
    return {
      count: picked.length,
      monthlyLowCents: low,
      monthlyHighCents: high,
      annualLowCents: low * 12,
      annualHighCents: high * 12,
    };
  }, [categories, selectedIds]);

  const activeCategory = useMemo(
    () => categories.find((c) => c.id === activeCategoryId) ?? null,
    [categories, activeCategoryId],
  );

  const toggleCategory = (id: ReplaceableAppCategoryId) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const handleRequestDecommission = async (category: ReplaceableAppCategory) => {
    if (!businessId) return;
    setSubmitting(true);
    setDecommissionStatus(null);
    const trimmedSha = archiveSha256.trim();
    const res = await apiPost<DecommissionResponsePayload>({
      path: "/key-connector/graduation/decommission",
      body: {
        businessId,
        categoryId: category.id,
        legacyAppName: category.legacyExamples[0] ?? category.label,
        ingestedRecordCount: Math.max(0, Number.parseInt(ingestedCount, 10) || 0),
        matchedRecordCount: Math.max(0, Number.parseInt(matchedCount, 10) || 0),
        openConflictCount: Math.max(0, Number.parseInt(openConflicts, 10) || 0),
        daysShadowing: Math.max(0, Number.parseInt(daysShadowing, 10) || 0),
        archiveSnapshotVerified: trimmedSha.length === 64,
        archiveChecksumSha256: trimmedSha || null,
      },
    });
    setSubmitting(false);

    if (res.error) {
      setDecommissionStatus({ approved: false, message: res.error });
      return;
    }
    const data = res.data?.data;
    if (data?.approved) {
      setDecommissionStatus({
        approved: true,
        decommissionId: data.decommissionId,
        message: `Decommission plan approved (${data.decommissionId}) — 100% parity & SHA-256 archive verified.`,
      });
    } else {
      setDecommissionStatus({
        approved: false,
        message: "Graduation readiness gates not yet satisfied.",
      });
    }
  };

  if (!businessId) return null;

  return (
    <section
      id="app-graduation"
      aria-label="App Graduation Readiness & SaaS Savings"
      className="rounded-2xl border border-border/50 bg-card/60 p-4 space-y-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Award className="h-4 w-4 text-[hsl(var(--kf-accent1))]" />
            <h3 className="text-sm font-semibold text-foreground">
              App Graduation Readiness &amp; SaaS Extinction Meter
            </h3>
            <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-muted/60 text-muted-foreground">
              {categories.length} replaceable categories
            </span>
          </div>
          <p className="text-xs text-muted-foreground">
            Ingest → Coexist → Graduate → Replace. Decommissioning stays fail-closed until 100% parity, zero conflicts, shadow soak days, and a SHA-256 archive checksum are verified.
          </p>
        </div>

        {!loading && !error && (
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-right">
            <div className="inline-flex items-center gap-1 text-[10px] font-medium text-emerald-700 dark:text-emerald-300">
              <DollarSign className="h-3 w-3" />
              Selected Savings ({selectedSavings.count} apps)
            </div>
            <div className="text-sm font-bold text-foreground">
              {formatCentsToWholeUsd(selectedSavings.monthlyLowCents)}–
              {formatCentsToWholeUsd(selectedSavings.monthlyHighCents)}/mo
            </div>
            <div className="text-[10px] text-muted-foreground">
              Full stack potential: {formatCentsToWholeUsd(totalMonthlyLowCents)}–
              {formatCentsToWholeUsd(totalMonthlyHighCents)}/mo
            </div>
          </div>
        )}
      </div>

      {loading && (
        <div className="flex items-center gap-2 text-xs text-muted-foreground py-4">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          Loading graduation readiness catalog…
        </div>
      )}

      {!loading && error && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-xl border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
        >
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {!loading && !error && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {categories.map((cat) => {
            const isPicked = selectedIds.includes(cat.id);
            const isInspecting = activeCategoryId === cat.id;
            return (
              <div
                key={cat.id}
                className={`rounded-xl border p-3 space-y-2 transition-colors ${
                  isPicked
                    ? "border-[hsl(var(--kf-accent1))]/40 bg-background/80"
                    : "border-border/40 bg-background/40"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <label className="flex items-start gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isPicked}
                      onChange={() => toggleCategory(cat.id)}
                      className="mt-0.5"
                      aria-label={`Include ${cat.label}`}
                    />
                    <div>
                      <div className="text-xs font-semibold text-foreground">{cat.label}</div>
                      <div className="text-[10px] text-muted-foreground">
                        Replaces: {cat.legacyExamples.join(", ")}
                      </div>
                    </div>
                  </label>
                  <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                    {formatCentsToWholeUsd(cat.monthlyLowCents)}–
                    {formatCentsToWholeUsd(cat.monthlyHighCents)}/mo
                  </span>
                </div>

                <div className="flex items-center justify-between text-[10px] text-muted-foreground pt-1 border-t border-border/30">
                  <span>Native: {cat.nativeKeyflowModule}</span>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-6 px-2 text-[10px]"
                    onClick={() => {
                      setActiveCategoryId(isInspecting ? null : cat.id);
                      setDaysShadowing(String(cat.minShadowDays));
                      setDecommissionStatus(null);
                    }}
                  >
                    <Archive className="h-3 w-3 mr-1" />
                    {isInspecting ? "Close" : "Decommission"}
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {activeCategory && (
        <div className="rounded-xl border border-border/50 bg-muted/20 p-3 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h4 className="text-xs font-semibold text-foreground">
                1-Click Decommission Gate Check — {activeCategory.label}
              </h4>
              <p className="text-[11px] text-muted-foreground">
                Requires 100% parity, 0 conflicts, ≥ {activeCategory.minShadowDays} shadow days, and a 64-character SHA-256 export archive checksum.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
            <label className="space-y-1">
              <span className="text-[10px] text-muted-foreground">Ingested Records</span>
              <input
                type="number"
                aria-label="Ingested Records"
                value={ingestedCount}
                onChange={(e) => setIngestedCount(e.target.value)}
                className="w-full rounded-md border border-border/50 bg-background px-2 py-1 text-xs"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[10px] text-muted-foreground">Matched Records</span>
              <input
                type="number"
                aria-label="Matched Records"
                value={matchedCount}
                onChange={(e) => setMatchedCount(e.target.value)}
                className="w-full rounded-md border border-border/50 bg-background px-2 py-1 text-xs"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[10px] text-muted-foreground">Open Conflicts</span>
              <input
                type="number"
                aria-label="Open Conflicts"
                value={openConflicts}
                onChange={(e) => setOpenConflicts(e.target.value)}
                className="w-full rounded-md border border-border/50 bg-background px-2 py-1 text-xs"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[10px] text-muted-foreground">Shadow Days</span>
              <input
                type="number"
                aria-label="Shadow Days"
                value={daysShadowing}
                onChange={(e) => setDaysShadowing(e.target.value)}
                className="w-full rounded-md border border-border/50 bg-background px-2 py-1 text-xs"
              />
            </label>
          </div>

          <label className="block space-y-1">
            <span className="text-[10px] text-muted-foreground">
              Export Archive SHA-256 Checksum (64 hex chars)
            </span>
            <input
              type="text"
              aria-label="Archive SHA-256"
              value={archiveSha256}
              onChange={(e) => setArchiveSha256(e.target.value)}
              placeholder="e.g. a3f9... (64 lowercase hex characters)"
              className="w-full rounded-md border border-border/50 bg-background px-2.5 py-1.5 text-xs font-mono"
            />
          </label>

          <div className="flex items-center gap-2">
            <Button
              size="sm"
              disabled={submitting}
              onClick={() => handleRequestDecommission(activeCategory)}
              className="h-7 text-xs"
            >
              {submitting ? (
                <Loader2 className="h-3 w-3 animate-spin mr-1" />
              ) : (
                <Archive className="h-3 w-3 mr-1" />
              )}
              Verify Gates &amp; Generate Decommission Plan
            </Button>
          </div>

          {decommissionStatus && (
            <div
              role="status"
              className={`flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs ${
                decommissionStatus.approved
                  ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30"
                  : "bg-destructive/10 text-destructive border border-destructive/30"
              }`}
            >
              {decommissionStatus.approved ? (
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
              ) : (
                <XCircle className="h-3.5 w-3.5 shrink-0" />
              )}
              <span>{decommissionStatus.message}</span>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
