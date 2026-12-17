"use client";

import { useCallback, useEffect, useState } from "react";
import { ShieldAlert, ShieldCheck, Layers, Check, Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { apiGet, apiPostSimple } from "@/lib/api";

interface ArchetypePackItem {
  packId: string;
  /** ATLAS-E6: sent back as expectedPackVersion so a pack changed since it was shown is refused (409). */
  packVersion: number;
  label: string;
  complianceMode: "STANDARD" | "NON_PHI_PRACTICE";
  enabledCapabilities: string[];
  terminology: {
    contactSingular: string;
    contactPlural: string;
    serviceUnit: string;
    resourceUnit: string;
  };
  defaultRequiredCredentials: string[];
}

interface ArchetypesResponse {
  businessId: string;
  activeArchetypePackId: string | null;
  activeComplianceMode: "STANDARD" | "NON_PHI_PRACTICE";
  packs: ArchetypePackItem[];
}

interface NonPhiCheckResult {
  allowed: boolean;
  mode: "STANDARD" | "NON_PHI_PRACTICE";
  code: "OK" | "NON_PHI_BOUNDARY_VIOLATION";
  violations: Array<{ kind: string; path: string; indicator: string; reason: string }>;
}

const CAPABILITY_LABELS: Record<string, string> = {
  "CAP-NON-PHI-GUARD": "Non-PHI Guard",
  "CAP-LOT-EXPIRY-UOM": "FEFO Lots & UOM",
  "CAP-SERIAL-WARRANTY-DISPATCH": "Serial & Warranty",
  "CAP-RECALL-AND-MAINTENANCE-CADENCE": "Recall / PM Cadence",
  "CAP-CREDENTIALS-RESOURCES-COMMISSIONS": "Credentials & Splits",
  "CAP-SPLIT-PAYER-AND-DUES": "Split-Payer & Dues",
};

export function IndustryCapabilitiesPanel({ businessId }: { businessId: string | null }) {
  const [data, setData] = useState<ArchetypesResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [activatingId, setActivatingId] = useState<string | null>(null);
  const [probeText, setProbeText] = useState("");
  const [probeResult, setProbeResult] = useState<NonPhiCheckResult | null>(null);
  const [probing, setProbing] = useState(false);

  const fetchArchetypes = useCallback(async () => {
    if (!businessId) return null;
    const res = await apiGet<ArchetypesResponse>(
      `/businesses/${businessId}/reusable-capabilities/archetypes`
    );
    if (res.error) throw new Error(res.error);
    return res.data ?? null;
  }, [businessId]);

  const load = useCallback(async () => {
    if (!businessId) return;
    setLoading(true);
    try {
      const next = await fetchArchetypes();
      if (next) setData(next);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load industry capabilities");
    } finally {
      setLoading(false);
    }
  }, [businessId, fetchArchetypes]);

  useEffect(() => {
    if (!businessId) return;
    let cancelled = false;
    fetchArchetypes()
      .then((next) => {
        if (!cancelled && next) setData(next);
      })
      .catch((err) => {
        if (!cancelled) {
          toast.error(err instanceof Error ? err.message : "Failed to load industry capabilities");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [businessId, fetchArchetypes]);

  const handleActivate = async (packId: string, packVersion: number) => {
    if (!businessId) return;
    setActivatingId(packId);
    try {
      const res = await apiPostSimple<{
        activated: boolean;
        pack: ArchetypePackItem;
        complianceMode: "STANDARD" | "NON_PHI_PRACTICE";
      }>(`/businesses/${businessId}/reusable-capabilities/archetypes/activate`, { packId, expectedPackVersion: packVersion });
      if (res.error) throw new Error(res.error);
      toast.success(`Activated "${res.data?.pack.label ?? packId}" (${res.data?.complianceMode})`);
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to activate capability pack");
    } finally {
      setActivatingId(null);
    }
  };

  const handleProbe = async () => {
    if (!businessId || !probeText.trim()) return;
    setProbing(true);
    try {
      const res = await apiPostSimple<NonPhiCheckResult>(
        `/businesses/${businessId}/reusable-capabilities/non-phi/check`,
        { payload: { note: probeText } }
      );
      if (res.error) throw new Error(res.error);
      setProbeResult(res.data ?? null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Non-PHI check failed");
    } finally {
      setProbing(false);
    }
  };

  if (!businessId) return null;

  const isNonPhi = data?.activeComplianceMode === "NON_PHI_PRACTICE";

  return (
    <section className="rounded-2xl border border-border/60 bg-card/50 p-5 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-sky-500 to-indigo-500 flex items-center justify-center text-white shadow">
            <Layers className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-base font-semibold tracking-tight">
              Industry Capability Packs &amp; Non-PHI Compliance Boundary
            </h3>
            <p className="text-xs text-muted-foreground">
              Activate declarative reusable capability packs (FEFO lots, recall/PM cadences, credential-gated dispatch,
              commission splits, split-payer billing, association dues &amp; strict Non-PHI enforcement).
            </p>
          </div>
        </div>

        <div
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${
            isNonPhi
              ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-400"
              : "border-border bg-muted/40 text-muted-foreground"
          }`}
        >
          {isNonPhi ? <ShieldCheck className="w-3.5 h-3.5" /> : <Sparkles className="w-3.5 h-3.5" />}
          <span>Mode: {data?.activeComplianceMode ?? "Loading..."}</span>
        </div>
      </div>

      {loading && !data ? (
        <div className="flex items-center gap-2 text-xs text-muted-foreground py-4">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Loading reusable capability packs...</span>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {(data?.packs ?? []).map((pack) => {
            const active = data?.activeArchetypePackId === pack.packId;
            return (
              <div
                key={pack.packId}
                className={`rounded-xl border p-3.5 flex flex-col justify-between gap-3 transition ${
                  active
                    ? "border-sky-500/60 bg-sky-500/5"
                    : "border-border/50 bg-background/40 hover:border-border"
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-sm font-medium leading-snug">{pack.label}</div>
                    {pack.complianceMode === "NON_PHI_PRACTICE" && (
                      <span className="shrink-0 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-medium text-emerald-400">
                        NON-PHI
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-muted-foreground">
                    {pack.terminology.contactPlural} · {pack.terminology.serviceUnit} · {pack.terminology.resourceUnit}
                  </div>
                  <div className="flex flex-wrap gap-1 pt-1">
                    {pack.enabledCapabilities.map((cap) => (
                      <span
                        key={cap}
                        className="rounded bg-muted/60 px-1.5 py-0.5 text-[10px] text-muted-foreground"
                      >
                        {CAPABILITY_LABELS[cap] ?? cap}
                      </span>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  disabled={active || activatingId === pack.packId}
                  onClick={() => void handleActivate(pack.packId, pack.packVersion)}
                  className={`w-full inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                    active
                      ? "bg-sky-500/15 text-sky-300 border border-sky-500/30 cursor-default"
                      : "bg-primary/90 text-primary-foreground hover:bg-primary disabled:opacity-50"
                  }`}
                >
                  {activatingId === pack.packId ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : active ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : null}
                  <span>{active ? "Active Pack" : "Activate Pack"}</span>
                </button>
              </div>
            );
          })}
        </div>
      )}

      <div className="rounded-xl border border-border/50 bg-background/40 p-3.5 space-y-2.5">
        <div className="flex items-center gap-2 text-xs font-medium">
          <ShieldAlert className="w-4 h-4 text-amber-400" />
          <span>Live Non-PHI Boundary Test</span>
        </div>
        <div className="flex flex-wrap gap-2">
          <input
            type="text"
            value={probeText}
            onChange={(e) => setProbeText(e.target.value)}
            placeholder="Paste sample intake/note text to test against active compliance mode..."
            className="flex-1 min-w-[240px] h-9 px-3 rounded-md border border-border/60 bg-background text-xs"
          />
          <button
            type="button"
            disabled={probing || !probeText.trim()}
            onClick={() => void handleProbe()}
            className="h-9 px-3.5 rounded-md border border-border bg-secondary text-xs font-medium hover:bg-secondary/80 disabled:opacity-50"
          >
            {probing ? "Checking..." : "Test Boundary"}
          </button>
        </div>
        {probeResult && (
          <div
            className={`rounded-lg border px-3 py-2 text-xs ${
              probeResult.allowed
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                : "border-rose-500/40 bg-rose-500/10 text-rose-300"
            }`}
          >
            {probeResult.allowed ? (
              <span>Allowed under {probeResult.mode} mode (0 PHI violations).</span>
            ) : (
              <span>
                Refused ({probeResult.code}):{" "}
                {probeResult.violations.map((v) => `${v.kind} (${v.indicator})`).join(", ")}
              </span>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
