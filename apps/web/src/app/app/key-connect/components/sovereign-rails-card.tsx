"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ShieldCheck,
  Globe,
  RefreshCw,
  ArrowLeftRight,
  Lock,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  SlidersHorizontal,
} from "lucide-react";
import { Button } from "@keyflow/ui";
import { apiGet, apiPost } from "@/lib/api";
import type {
  SovereignRailAdapterDescriptor,
  SovereignRailPort,
} from "@keyflow/shared";

interface SovereignRailPortInfo {
  readonly port: SovereignRailPort;
  readonly label: string;
  readonly description: string;
}

interface SovereignRailsPayload {
  readonly success?: boolean;
  readonly data?: {
    readonly businessId: string;
    readonly ports: readonly SovereignRailPortInfo[];
    readonly adapters: readonly SovereignRailAdapterDescriptor[];
  };
}

interface ValidationResponsePayload {
  readonly success?: boolean;
  readonly data?: {
    readonly adapterKey: string;
    readonly ok: boolean;
    readonly missingFields: readonly string[];
    readonly error?: string;
  };
}

interface SovereignRailsCardProps {
  businessId: string | null | undefined;
}

const AUTH_LABELS: Record<SovereignRailAdapterDescriptor["authType"], string> = {
  oauth2: "OAuth 2.1",
  app_password_basic: "App Password",
  api_key: "API Key",
  hmac_merchant_keys: "Merchant Keys",
};

export function SovereignRailsCard({ businessId }: SovereignRailsCardProps) {
  const [ports, setPorts] = useState<readonly SovereignRailPortInfo[]>([]);
  const [adapters, setAdapters] = useState<readonly SovereignRailAdapterDescriptor[]>([]);
  const [loadedBusinessId, setLoadedBusinessId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedPort, setSelectedPort] = useState<SovereignRailPort | "all">("all");
  const [activeAdapterKey, setActiveAdapterKey] = useState<string | null>(null);
  const [fieldValues, setFieldValues] = useState<Record<string, string>>({});
  const [validating, setValidating] = useState(false);
  const [validationResult, setValidationResult] = useState<{
    ok: boolean;
    missingFields: readonly string[];
    error?: string;
  } | null>(null);

  useEffect(() => {
    if (!businessId) return;
    let cancelled = false;
    (async () => {
      const res = await apiGet<SovereignRailsPayload>(
        `/key-connector/sovereign-rails?businessId=${encodeURIComponent(businessId)}`,
      );
      if (cancelled) return;
      if (res.error) {
        setError(res.error);
        setLoadedBusinessId(businessId);
        return;
      }
      const payload = res.data?.data;
      if (payload) {
        setPorts(payload.ports ?? []);
        setAdapters(payload.adapters ?? []);
        setError(null);
      } else {
        setError("Unable to load Sovereign Rail registry");
      }
      setLoadedBusinessId(businessId);
    })();
    return () => {
      cancelled = true;
    };
  }, [businessId]);

  const loading = Boolean(businessId) && loadedBusinessId !== businessId;

  const filteredAdapters = useMemo(
    () =>
      selectedPort === "all"
        ? adapters
        : adapters.filter((adapter) => adapter.port === selectedPort),
    [adapters, selectedPort],
  );

  const activeAdapter = useMemo(
    () => adapters.find((adapter) => adapter.key === activeAdapterKey) ?? null,
    [adapters, activeAdapterKey],
  );

  const handleOpenValidator = (adapter: SovereignRailAdapterDescriptor) => {
    if (activeAdapterKey === adapter.key) {
      setActiveAdapterKey(null);
      setValidationResult(null);
      return;
    }
    setActiveAdapterKey(adapter.key);
    setFieldValues({});
    setValidationResult(null);
  };

  const handleValidateConfig = async (adapter: SovereignRailAdapterDescriptor) => {
    if (!businessId) return;
    setValidating(true);
    setValidationResult(null);
    const res = await apiPost<ValidationResponsePayload>({
      path: `/key-connector/sovereign-rails/${encodeURIComponent(adapter.key)}/validate-config`,
      body: {
        businessId,
        authData: fieldValues,
      },
    });
    setValidating(false);
    if (res.error) {
      setValidationResult({
        ok: false,
        missingFields: [],
        error: res.error,
      });
      return;
    }
    const data = res.data?.data;
    setValidationResult({
      ok: Boolean(data?.ok),
      missingFields: data?.missingFields ?? [],
      error: data?.error,
    });
  };

  if (!businessId) {
    return null;
  }

  return (
    <section
      id="sovereign-rails"
      aria-label="Sovereign Rail Adapters"
      className="rounded-2xl border border-border/50 bg-card/60 p-4 space-y-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-[hsl(var(--kf-accent1))]" />
            <h3 className="text-sm font-semibold text-foreground">
              Sovereign Rail Canonical Ports
            </h3>
            <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-muted/60 text-muted-foreground">
              {ports.length} ports · {adapters.length} adapters
            </span>
          </div>
          <p className="text-xs text-muted-foreground">
            Permanent external rails (M365, iCloud, 2-way Google Sheets, POS, and Caribbean card acquiring) enforced with exact integer-cent math, delta tombstones, and SSRF fail-closed guards.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filter by canonical port">
          <button
            type="button"
            role="tab"
            aria-selected={selectedPort === "all"}
            onClick={() => setSelectedPort("all")}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors ${
              selectedPort === "all"
                ? "bg-[hsl(var(--kf-accent1))]/15 text-foreground border border-[hsl(var(--kf-accent1))]/40"
                : "bg-muted/30 text-muted-foreground hover:text-foreground border border-transparent"
            }`}
          >
            All ({adapters.length})
          </button>
          {ports.map((portInfo) => (
            <button
              key={portInfo.port}
              type="button"
              role="tab"
              aria-selected={selectedPort === portInfo.port}
              onClick={() => setSelectedPort(portInfo.port)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors ${
                selectedPort === portInfo.port
                  ? "bg-[hsl(var(--kf-accent1))]/15 text-foreground border border-[hsl(var(--kf-accent1))]/40"
                  : "bg-muted/30 text-muted-foreground hover:text-foreground border border-transparent"
              }`}
            >
              {portInfo.label}
            </button>
          ))}
        </div>
      </div>

      {loading && (
        <div className="flex items-center gap-2 text-xs text-muted-foreground py-4">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          Loading sovereign rail adapters…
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
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {filteredAdapters.map((adapter) => {
            const isSelected = activeAdapterKey === adapter.key;
            return (
              <div
                key={adapter.key}
                className="rounded-xl border border-border/40 bg-background/60 p-3 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-semibold text-foreground">
                        {adapter.name}
                      </span>
                      {adapter.caribbeanPriority && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-medium bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                          <Globe className="h-2.5 w-2.5" />
                          Caribbean Priority
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-muted-foreground leading-relaxed">
                      {adapter.description}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-muted/50 text-muted-foreground">
                    <Lock className="h-2.5 w-2.5" />
                    {AUTH_LABELS[adapter.authType]}
                  </span>
                  {adapter.supportsWrite ? (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-sky-500/10 text-sky-600 dark:text-sky-400">
                      <ArrowLeftRight className="h-2.5 w-2.5" />
                      2-Way Sync
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-600 dark:text-amber-400">
                      Read-Only Rail
                    </span>
                  )}
                  {adapter.supportsDeltaSync && (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-muted/50 text-muted-foreground">
                      <RefreshCw className="h-2.5 w-2.5" />
                      Delta Cursor
                    </span>
                  )}
                  {adapter.supportsSignedWebhooks && (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-violet-500/10 text-violet-600 dark:text-violet-400">
                      Signed Webhooks
                    </span>
                  )}
                </div>

                <div className="flex items-center justify-between pt-1 border-t border-border/30">
                  <span className="text-[10px] text-muted-foreground">
                    Requires: {adapter.requiredConfigFields.join(", ")}
                  </span>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 text-xs"
                    onClick={() => handleOpenValidator(adapter)}
                  >
                    <SlidersHorizontal className="h-3 w-3 mr-1" />
                    {isSelected ? "Close" : "Validate Config"}
                  </Button>
                </div>

                {isSelected && activeAdapter && (
                  <div className="rounded-lg border border-border/40 bg-muted/20 p-2.5 space-y-2">
                    {activeAdapter.requiredConfigFields.map((field) => {
                      const isSecret = /password|secret|token/i.test(field);
                      return (
                        <label key={field} className="block space-y-1">
                          <span className="text-[11px] font-medium text-muted-foreground">
                            {field}
                          </span>
                          <input
                            type={isSecret ? "password" : "text"}
                            aria-label={field}
                            value={fieldValues[field] ?? ""}
                            onChange={(e) =>
                              setFieldValues((prev) => ({
                                ...prev,
                                [field]: e.target.value,
                              }))
                            }
                            placeholder={`Enter ${field}`}
                            className="w-full rounded-md border border-border/50 bg-background px-2.5 py-1.5 text-xs text-foreground"
                          />
                        </label>
                      );
                    })}

                    <div className="flex items-center gap-2">
                      <Button
                        size="sm"
                        disabled={validating}
                        onClick={() => handleValidateConfig(activeAdapter)}
                        className="h-7 text-xs"
                      >
                        {validating ? (
                          <Loader2 className="h-3 w-3 animate-spin mr-1" />
                        ) : (
                          <CheckCircle2 className="h-3 w-3 mr-1" />
                        )}
                        Run Fail-Closed Check
                      </Button>
                    </div>

                    {validationResult && (
                      <div
                        role="status"
                        className={`rounded-md px-2.5 py-1.5 text-[11px] ${
                          validationResult.ok
                            ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30"
                            : "bg-destructive/10 text-destructive border border-destructive/30"
                        }`}
                      >
                        {validationResult.ok
                          ? "Configuration passed HTTPS, SSRF, and required-field verification."
                          : validationResult.error ?? "Configuration validation failed."}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
