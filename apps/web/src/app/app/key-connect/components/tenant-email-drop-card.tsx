"use client";

import { useEffect, useState } from "react";
import type { TenantEmailDropAddress } from "@keyflow/shared";
import { Mail, Copy, Check, ShieldCheck, ChevronDown, ChevronUp, AlertCircle } from "lucide-react";
import { apiGet } from "@/lib/api";

interface TenantEmailDropConfig {
  configured: boolean;
  domain: string;
  addresses: TenantEmailDropAddress[];
  forwardingGuide: string[];
}

interface TenantEmailDropCardProps {
  businessId: string | null;
}

export function TenantEmailDropCard({ businessId }: TenantEmailDropCardProps) {
  const [config, setConfig] = useState<TenantEmailDropConfig | null>(null);
  const [loadedBusinessId, setLoadedBusinessId] = useState<string | null>(null);
  const [showGuide, setShowGuide] = useState(false);
  const [copiedPurpose, setCopiedPurpose] = useState<string | null>(null);

  const loading = Boolean(businessId) && loadedBusinessId !== businessId;

  useEffect(() => {
    if (!businessId) return;
    let cancelled = false;
    (async () => {
      const res = await apiGet<TenantEmailDropConfig>(
        `/data-inbox/businesses/${encodeURIComponent(businessId)}/email-drop-addresses`,
      );
      if (cancelled) return;
      if (res.data) {
        setConfig(res.data);
      }
      setLoadedBusinessId(businessId);
    })();
    return () => {
      cancelled = true;
    };
  }, [businessId]);

  const copyAddress = async (address: string, purpose: string) => {
    if (typeof navigator === "undefined" || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(address);
      setCopiedPurpose(purpose);
      setTimeout(() => setCopiedPurpose(null), 1800);
    } catch {
      // Clipboard unavailable in restricted context
    }
  };

  return (
    <section
      id="email-drop"
      data-testid="tenant-email-drop-card"
      className="rounded-2xl border border-border/60 bg-card/80 p-4 space-y-3"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <Mail className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold leading-tight flex items-center gap-1.5">
              Signed Email Drop Addresses
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 px-2 py-0.5 text-[10px] font-semibold">
                <ShieldCheck className="w-3 h-3" />
                HMAC + DKIM/SPF
              </span>
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Forward bank alerts, OFX/CSV/MT940 statements, supplier bills, or receipts to your workspace&apos;s cryptographic drop addresses — zero inbox OAuth required.
            </p>
          </div>
        </div>

        <button
          type="button"
          data-testid="toggle-email-drop-guide"
          onClick={() => setShowGuide((prev) => !prev)}
          className="inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium hover:bg-muted/60 transition-colors"
        >
          Auto-Forward Guide
          {showGuide ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>
      </div>

      {loading && !config && (
        <div className="text-xs text-muted-foreground">Loading signed drop addresses...</div>
      )}

      {config && !config.configured && (
        <div
          data-testid="email-drop-unconfigured"
          className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2.5 text-xs text-amber-700 dark:text-amber-300 flex items-center gap-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>
            Inbound email drop signing is not yet enabled on this environment. Configure{" "}
            <code className="font-mono">EMAIL_DROP_HMAC_SECRET</code> on the server to mint tenant drop addresses.
          </span>
        </div>
      )}

      {config && config.configured && config.addresses.length > 0 && (
        <div data-testid="email-drop-address-list" className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
          {config.addresses.map((item) => (
            <div
              key={item.purpose}
              data-testid={`email-drop-row-${item.purpose}`}
              className="rounded-xl border border-border/60 bg-background/70 p-3 flex flex-col justify-between gap-2"
            >
              <div>
                <div className="text-xs font-semibold text-foreground">{item.label}</div>
                <p className="text-[11px] text-muted-foreground mt-0.5">{item.description}</p>
              </div>
              <div className="flex items-center justify-between gap-1.5 rounded-lg border border-border/50 bg-card px-2 py-1.5">
                <code
                  data-testid={`email-drop-address-${item.purpose}`}
                  className="text-[11px] font-mono text-foreground truncate"
                  title={item.address}
                >
                  {item.address}
                </code>
                <button
                  type="button"
                  data-testid={`copy-email-drop-${item.purpose}`}
                  onClick={() => void copyAddress(item.address, item.purpose)}
                  aria-label={`Copy ${item.label} address`}
                  className="p-1 rounded hover:bg-muted shrink-0"
                >
                  {copiedPurpose === item.purpose ? (
                    <Check className="w-3.5 h-3.5 text-emerald-500" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-muted-foreground" />
                  )}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {showGuide && config && (
        <ol
          data-testid="email-drop-guide-steps"
          className="list-decimal list-inside rounded-xl border border-border/50 bg-background/60 p-3 space-y-1 text-xs text-muted-foreground"
        >
          {config.forwardingGuide.map((step, idx) => (
            <li key={idx}>{step}</li>
          ))}
        </ol>
      )}
    </section>
  );
}
