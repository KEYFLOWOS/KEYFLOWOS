"use client";

import { useState, useCallback, useEffect } from "react";
import { Globe, CheckCircle2, Loader2, ExternalLink, RefreshCw, Trash2, Copy, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { apiGet, apiPost, apiDelete } from "@/lib/api";

interface CustomDomainStatus {
  domain: string;
  status: "pending" | "verified" | "error";
  txtRecordName: string;
  txtRecordValue: string;
  cnameName: string;
  cnameTarget: string;
  verifiedAt?: string | null;
  lastCheckedAt?: string | null;
  lastError?: string | null;
}

interface Props {
  businessId: string;
  domain?: string;
  onChange?: (domain: string) => void;
}

/** Matches valid apex and subdomain FQDNs (e.g. example.com, shop.example.com). */
const DOMAIN_FQDN_RE =
  /^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;

export function CustomDomainPanel({ businessId, domain: initialDomain = "", onChange }: Props) {
  const [domainInput, setDomainInput] = useState(initialDomain);
  const [record, setRecord] = useState<CustomDomainStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiGet<CustomDomainStatus | null>(`/site/businesses/${encodeURIComponent(businessId)}/domains`)
      .then(({ data }) => {
        if (!active) return;
        if (data?.domain) {
          setRecord(data);
          setDomainInput(data.domain);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [businessId]);

  const cleanedInput = domainInput.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  const isValid = !cleanedInput || DOMAIN_FQDN_RE.test(cleanedInput);

  const handleConnect = useCallback(async () => {
    if (!cleanedInput || !DOMAIN_FQDN_RE.test(cleanedInput)) return;
    setSaving(true);
    const { data, error } = await apiPost<CustomDomainStatus>({
      path: `/site/businesses/${encodeURIComponent(businessId)}/domains`,
      body: { domain: cleanedInput },
    });
    setSaving(false);
    if (error || !data) {
      toast.error(error || "Failed to connect custom domain");
      return;
    }
    setRecord(data);
    setDomainInput(data.domain);
    onChange?.(data.domain);
    toast.success("Custom domain saved — add the DNS records below, then click Verify DNS.");
  }, [businessId, cleanedInput, onChange]);

  const handleVerify = useCallback(async () => {
    setVerifying(true);
    const { data, error } = await apiPost<CustomDomainStatus>({
      path: `/site/businesses/${encodeURIComponent(businessId)}/domains/verify`,
      body: {},
    });
    setVerifying(false);
    if (error || !data) {
      toast.error(error || "DNS verification failed");
      return;
    }
    setRecord(data);
    if (data.status === "verified") {
      toast.success(`${data.domain} is verified! HTTPS certificate will provision automatically.`);
    } else {
      toast.warning(data.lastError || "DNS records not detected yet. Propagation can take a few minutes.");
    }
  }, [businessId]);

  const handleRemove = useCallback(async () => {
    setRemoving(true);
    const { error } = await apiDelete(`/site/businesses/${encodeURIComponent(businessId)}/domains`);
    setRemoving(false);
    if (error) {
      toast.error(error);
      return;
    }
    setRecord(null);
    setDomainInput("");
    onChange?.("");
    toast.success("Custom domain removed");
  }, [businessId, onChange]);

  const copyValue = (key: string, value: string) => {
    navigator.clipboard.writeText(value);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const hostLabel = record?.cnameName || "@";

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <div className="flex-1">
          <label className="text-xs text-muted-foreground mb-1 block">Custom Domain (Apex or Subdomain)</label>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={domainInput}
              onChange={(e) => {
                setDomainInput(e.target.value);
                onChange?.(e.target.value);
              }}
              placeholder="e.g. shop.yourdomain.com or yourdomain.com"
              className="flex-1 rounded-lg border border-border/40 bg-background px-3 py-2 text-sm"
            />
            <button
              onClick={handleConnect}
              disabled={saving || !cleanedInput || !isValid}
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary text-primary-foreground px-3 py-2 text-xs font-medium hover:bg-primary/90 transition-colors disabled:opacity-50 min-w-[88px] justify-center"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : "Connect"}
            </button>
          </div>
          {!isValid && cleanedInput && (
            <p className="text-[11px] text-rose-500 mt-1">Enter a valid domain like shop.example.com or example.com</p>
          )}
        </div>
      </div>

      {loading && (
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
          Loading custom domain status...
        </div>
      )}

      {!loading && record && (
        <div className="rounded-xl border border-border/40 bg-card/40 p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {record.status === "verified" ? (
                <ShieldCheck className="w-4 h-4 text-emerald-500" />
              ) : (
                <Globe className="w-4 h-4 text-amber-500" />
              )}
              <span className="text-xs font-semibold">{record.domain}</span>
              <span
                className={`text-[10px] font-medium px-2 py-0.5 rounded-full ${
                  record.status === "verified"
                    ? "bg-emerald-500/15 text-emerald-400"
                    : "bg-amber-500/15 text-amber-400"
                }`}
              >
                {record.status === "verified" ? "Verified · Auto-SSL Active" : "Pending DNS Verification"}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                onClick={handleVerify}
                disabled={verifying}
                className="inline-flex items-center gap-1 rounded-lg border border-border/50 bg-background/80 px-2.5 py-1 text-[11px] font-medium hover:bg-muted/40 transition-colors disabled:opacity-50"
              >
                {verifying ? <Loader2 className="w-3 h-3 animate-spin" /> : <RefreshCw className="w-3 h-3" />}
                Verify DNS
              </button>
              <button
                onClick={handleRemove}
                disabled={removing}
                className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 text-rose-400 px-2 py-1 text-[11px] hover:bg-rose-500/10 transition-colors disabled:opacity-50"
                title="Remove custom domain"
              >
                {removing ? <Loader2 className="w-3 h-3 animate-spin" /> : <Trash2 className="w-3 h-3" />}
              </button>
            </div>
          </div>

          {record.status === "verified" ? (
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Your website is live on your custom domain with automatic HTTPS.</span>
              <a
                href={`https://${record.domain}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-primary hover:underline font-medium"
              >
                Open site <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          ) : (
            <>
              <p className="text-xs text-muted-foreground">
                Add these two DNS records at your domain registrar (Cloudflare, Namecheap, GoDaddy, etc.), then click <strong>Verify DNS</strong>:
              </p>

              <div className="space-y-2 font-mono text-[11px]">
                <div className="rounded-lg bg-background/70 p-2.5 space-y-1 border border-border/30">
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">1. Ownership TXT Host</span>
                    <button
                      onClick={() => copyValue("txtRecordName", record.txtRecordName)}
                      className="inline-flex items-center gap-1 text-[10px] text-primary hover:underline"
                    >
                      {copiedKey === "txtRecordName" ? <CheckCircle2 className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      Copy
                    </button>
                  </div>
                  <div className="break-all text-foreground">{record.txtRecordName}</div>
                  <div className="flex items-center justify-between pt-1">
                    <span className="text-muted-foreground">TXT Value</span>
                    <button
                      onClick={() => copyValue("txtRecordValue", record.txtRecordValue)}
                      className="inline-flex items-center gap-1 text-[10px] text-primary hover:underline"
                    >
                      {copiedKey === "txtRecordValue" ? <CheckCircle2 className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      Copy
                    </button>
                  </div>
                  <div className="break-all text-foreground">{record.txtRecordValue}</div>
                </div>

                <div className="rounded-lg bg-background/70 p-2.5 space-y-1 border border-border/30">
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">2. Routing CNAME ({hostLabel})</span>
                    <button
                      onClick={() => copyValue("cname", record.cnameTarget)}
                      className="inline-flex items-center gap-1 text-[10px] text-primary hover:underline"
                    >
                      {copiedKey === "cname" ? <CheckCircle2 className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      Copy
                    </button>
                  </div>
                  <div className="break-all text-foreground">{record.cnameTarget}</div>
                </div>
              </div>

              {record.lastError && (
                <p className="text-[11px] text-amber-400">{record.lastError}</p>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
