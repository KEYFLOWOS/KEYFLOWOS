"use client";

import { useCallback, useEffect, useState } from "react";
import { Wrench, Save, PackageCheck, Shield, Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { apiGet, apiPostSimple, apiPut } from "@/lib/api";

interface SiteAssetRecord {
  assetId: string;
  label: string;
  model?: string;
  serialNumber: string;
  siteLocation?: string;
  warrantyExpiresAt?: string | null;
  nextCalibrationAt?: string | null;
  nextPmAt?: string | null;
}

interface WorkspaceStateResponse {
  businessId: string;
  state: {
    siteAssets: SiteAssetRecord[];
    inventoryLots: Array<{
      lotId: string;
      sku: string;
      lotNumber: string;
      quantityAvailable: number;
      unit: string;
      expiresAt?: string | null;
    }>;
    updatedAt: string | null;
  };
  summary: {
    asOf: string;
    complianceMode: "STANDARD" | "NON_PHI_PRACTICE";
    expiryAlerts: Array<{ lotNumber: string; severity: string; daysUntilExpiry: number }>;
    cadenceActions: Array<{
      recordId: string;
      kind: string;
      subjectLabel: string;
      dueAt: string;
      urgency: "OVERDUE" | "DUE" | "UPCOMING";
    }>;
    expiringCredentialsCount: number;
    lapsedMembershipsCount: number;
    trackedAssetsCount: number;
    trackedLotsCount: number;
  };
}

interface IntakeFilterResponse {
  mode: "STANDARD" | "NON_PHI_PRACTICE";
  allowedFields: Array<{ key: string; label?: string }>;
  hiddenFields: Array<{ key: string; label?: string }>;
}

export function WorkspaceAssetsAndStatePanel({ businessId }: { businessId: string | null }) {
  const [data, setData] = useState<WorkspaceStateResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const [assetLabel, setAssetLabel] = useState("");
  const [assetSerial, setAssetSerial] = useState("");
  const [assetSite, setAssetSite] = useState("");
  const [assetWarranty, setAssetWarranty] = useState("");
  const [assetNextPm, setAssetNextPm] = useState("");
  const [intakePreview, setIntakePreview] = useState<IntakeFilterResponse | null>(null);

  const fetchState = useCallback(async () => {
    if (!businessId) return null;
    const res = await apiGet<WorkspaceStateResponse>(
      `/businesses/${businessId}/reusable-capabilities/state`
    );
    if (res.error) throw new Error(res.error);
    return res.data ?? null;
  }, [businessId]);

  const loadState = useCallback(async () => {
    if (!businessId) return;
    setLoading(true);
    try {
      const next = await fetchState();
      if (next) setData(next);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load persisted capability state");
    } finally {
      setLoading(false);
    }
  }, [businessId, fetchState]);

  useEffect(() => {
    if (!businessId) return;
    let cancelled = false;
    fetchState()
      .then((next) => {
        if (!cancelled && next) setData(next);
      })
      .catch((err) => {
        if (!cancelled) {
          toast.error(err instanceof Error ? err.message : "Failed to load persisted capability state");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [businessId, fetchState]);

  const handleAddAsset = async () => {
    if (!businessId || !assetLabel.trim() || !assetSerial.trim()) {
      toast.error("Asset label and serial number are required.");
      return;
    }
    setSaving(true);
    try {
      const existing = data?.state.siteAssets ?? [];
      const nextAsset: SiteAssetRecord = {
        assetId: `asset-${Date.now()}`,
        label: assetLabel.trim(),
        serialNumber: assetSerial.trim(),
        siteLocation: assetSite.trim() || undefined,
        warrantyExpiresAt: assetWarranty || null,
        nextPmAt: assetNextPm || null,
      };
      const res = await apiPut(`/businesses/${businessId}/reusable-capabilities/assets`, {
        siteAssets: [...existing, nextAsset],
      });
      if (res.error) throw new Error(res.error);
      toast.success(`Saved asset ${nextAsset.serialNumber} to workspace`);
      setAssetLabel("");
      setAssetSerial("");
      setAssetSite("");
      setAssetWarranty("");
      setAssetNextPm("");
      await loadState();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save site asset");
    } finally {
      setSaving(false);
    }
  };

  const handlePreviewNonPhiIntake = async () => {
    if (!businessId) return;
    setSaving(true);
    try {
      const res = await apiPostSimple<IntakeFilterResponse>(
        `/businesses/${businessId}/reusable-capabilities/intake/filter-fields`,
        {
          fields: [
            { key: "fullName", label: "Full Name" },
            { key: "phone", label: "WhatsApp / Phone" },
            { key: "preferredTime", label: "Preferred Appointment Time" },
            { key: "deviceSerial", label: "Equipment / Device Serial" },
            { key: "diagnosis", label: "Diagnosis" },
            { key: "audiogram", label: "Audiogram Results" },
            { key: "medications", label: "Current Medications" },
          ],
        }
      );
      if (res.error) throw new Error(res.error);
      setIntakePreview(res.data ?? null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to preview intake boundary");
    } finally {
      setSaving(false);
    }
  };

  if (!businessId) return null;

  const summary = data?.summary;

  return (
    <section className="rounded-2xl border border-border/60 bg-card/50 p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-emerald-500 to-cyan-500 flex items-center justify-center text-white">
            <Wrench className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-base font-semibold tracking-tight">
              Persisted Operations State, Multi-Site Assets &amp; Non-PHI Intake
            </h3>
            <p className="text-xs text-muted-foreground">
              Real workspace records persisted per tenant. Asset warranty, calibration, and PM dates automatically feed your prioritized Cadence Queue.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void loadState()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-md border border-border/60 bg-background text-xs hover:bg-accent disabled:opacity-50"
        >
          {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
          Refresh
        </button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
        <div className="rounded-xl border border-border/50 bg-background/50 p-3">
          <div className="text-xl font-semibold">{summary?.trackedAssetsCount ?? 0}</div>
          <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Tracked Assets</div>
        </div>
        <div className="rounded-xl border border-border/50 bg-background/50 p-3">
          <div className="text-xl font-semibold">{summary?.trackedLotsCount ?? 0}</div>
          <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Persisted Lots</div>
        </div>
        <div className="rounded-xl border border-border/50 bg-background/50 p-3">
          <div className="text-xl font-semibold text-amber-400">
            {summary?.cadenceActions.length ?? 0}
          </div>
          <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Cadence Alerts</div>
        </div>
        <div className="rounded-xl border border-border/50 bg-background/50 p-3">
          <div className="text-xl font-semibold text-rose-400">
            {summary?.expiryAlerts.length ?? 0}
          </div>
          <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Expiry Alerts</div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-xl border border-border/50 bg-background/50 p-4 space-y-3">
          <div className="flex items-center gap-1.5 text-xs font-semibold">
            <PackageCheck className="w-3.5 h-3.5 text-emerald-400" />
            Register Equipment / Device Serial Asset
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              placeholder="Asset label (e.g. RTU Chiller 5-Ton)"
              value={assetLabel}
              onChange={(e) => setAssetLabel(e.target.value)}
              className="h-8 px-2.5 rounded-md border border-border bg-background text-xs"
            />
            <input
              placeholder="Serial number (e.g. SN-2026-001)"
              value={assetSerial}
              onChange={(e) => setAssetSerial(e.target.value)}
              className="h-8 px-2.5 rounded-md border border-border bg-background text-xs"
            />
            <input
              placeholder="Site / location (optional)"
              value={assetSite}
              onChange={(e) => setAssetSite(e.target.value)}
              className="h-8 px-2.5 rounded-md border border-border bg-background text-xs"
            />
            <input
              type="date"
              aria-label="Warranty expiry date"
              value={assetWarranty}
              onChange={(e) => setAssetWarranty(e.target.value)}
              className="h-8 px-2.5 rounded-md border border-border bg-background text-xs"
            />
            <input
              type="date"
              aria-label="Next PM or calibration date"
              value={assetNextPm}
              onChange={(e) => setAssetNextPm(e.target.value)}
              className="h-8 px-2.5 rounded-md border border-border bg-background text-xs sm:col-span-2"
            />
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleAddAsset()}
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md bg-primary text-primary-foreground text-xs font-medium disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            Save Asset to Workspace
          </button>

          {(data?.state.siteAssets.length ?? 0) > 0 && (
            <div className="pt-2 border-t border-border/40 space-y-1">
              {data!.state.siteAssets.slice(-4).map((a) => (
                <div key={a.assetId} className="flex justify-between text-[11px]">
                  <span className="font-medium">{a.label}</span>
                  <span className="font-mono text-muted-foreground">{a.serialNumber}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-border/50 bg-background/50 p-4 space-y-3">
          <div className="flex items-center gap-1.5 text-xs font-semibold">
            <Shield className="w-3.5 h-3.5 text-sky-400" />
            Public Booking / Intake Non-PHI Field Filter
          </div>
          <p className="text-[11px] text-muted-foreground">
            Verify which intake form fields remain visible vs. auto-hidden under your workspace&apos;s active compliance mode ({summary?.complianceMode ?? "STANDARD"}).
          </p>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handlePreviewNonPhiIntake()}
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md border border-border bg-background text-xs font-medium hover:bg-accent disabled:opacity-50"
          >
            Preview Intake Field Boundary
          </button>
          {intakePreview && (
            <div className="grid grid-cols-2 gap-2 text-[11px]">
              <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-2.5">
                <div className="font-semibold text-emerald-400 mb-1">
                  Allowed ({intakePreview.allowedFields.length})
                </div>
                {intakePreview.allowedFields.map((f) => (
                  <div key={f.key}>{f.label ?? f.key}</div>
                ))}
              </div>
              <div className="rounded-lg border border-rose-500/30 bg-rose-500/5 p-2.5">
                <div className="font-semibold text-rose-400 mb-1">
                  Auto-Hidden ({intakePreview.hiddenFields.length})
                </div>
                {intakePreview.hiddenFields.length === 0 ? (
                  <div className="text-muted-foreground">None (STANDARD mode)</div>
                ) : (
                  intakePreview.hiddenFields.map((f) => (
                    <div key={f.key}>{f.label ?? f.key}</div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
