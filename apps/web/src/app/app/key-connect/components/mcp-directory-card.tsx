"use client";

import { useEffect, useMemo, useState } from "react";
import {
  MCP_CURATED_DIRECTORY,
  MCP_PROTOCOL_VERSION,
  validateMcpEndpointUrl,
  type CuratedMcpDirectoryEntry,
} from "@keyflow/shared";
import { ShieldCheck, Cpu, Lock, CheckCircle2, AlertTriangle, ChevronDown, ChevronUp } from "lucide-react";
import { apiGet } from "@/lib/api";

interface McpDirectoryApiResponse {
  protocolVersion: string;
  curatedCatalog: Array<CuratedMcpDirectoryEntry & { bound: boolean }>;
  boundServers: Array<{
    key: string;
    name: string;
    host: string;
    requireWriteApproval: boolean;
    pinnedToolCount: number;
    quarantinedToolCount: number;
  }>;
}

interface McpDirectoryCardProps {
  businessId: string | null;
}

export function McpDirectoryCard({ businessId }: McpDirectoryCardProps) {
  const [directory, setDirectory] = useState<McpDirectoryApiResponse | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [category, setCategory] = useState<string>("all");
  const [customUrl, setCustomUrl] = useState("");

  useEffect(() => {
    if (!businessId) return;
    let cancelled = false;
    (async () => {
      const res = await apiGet<McpDirectoryApiResponse>(
        `/mcp/businesses/${encodeURIComponent(businessId)}/directory`,
      );
      if (cancelled || !res.data) return;
      setDirectory(res.data);
    })();
    return () => {
      cancelled = true;
    };
  }, [businessId]);

  const catalog = useMemo(() => {
    const items =
      directory?.curatedCatalog ??
      MCP_CURATED_DIRECTORY.map((entry) => ({ ...entry, bound: false }));
    if (category === "all") return items;
    return items.filter((item) => item.category === category);
  }, [directory, category]);

  const customUrlCheck = useMemo(() => {
    if (!customUrl.trim()) return null;
    return validateMcpEndpointUrl(customUrl);
  }, [customUrl]);

  const boundServers = directory?.boundServers ?? [];

  return (
    <section
      id="mcp-directory"
      data-testid="mcp-directory-card"
      className="rounded-2xl border border-border/60 bg-card/80 p-4 space-y-3"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <Cpu className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold leading-tight flex flex-wrap items-center gap-1.5">
              Governed MCP Directory
              <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 text-primary px-2 py-0.5 text-[10px] font-semibold">
                <ShieldCheck className="w-3 h-3" />
                MCP {directory?.protocolVersion ?? MCP_PROTOCOL_VERSION} · OAuth 2.1 + SHA-256 Pinning
              </span>
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Connect external SaaS tools over governed Streamable HTTP with RFC 8707/9207/9728 OAuth 2.1, SHA-256 rug-pull protection, and write-approval guardrails.
            </p>
          </div>
        </div>

        <button
          type="button"
          data-testid="toggle-mcp-directory"
          onClick={() => setExpanded((prev) => !prev)}
          className="inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium hover:bg-muted/60 transition-colors"
        >
          {expanded ? "Hide Catalog" : `Browse ${MCP_CURATED_DIRECTORY.length} MCP Apps`}
          {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>
      </div>

      {boundServers.length > 0 && (
        <div data-testid="mcp-bound-servers" className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
          {boundServers.map((srv) => (
            <div
              key={srv.key}
              className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 px-3 py-2 flex items-center justify-between gap-2"
            >
              <div className="min-w-0">
                <div className="font-semibold flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  <span className="truncate">{srv.name}</span>
                </div>
                <div className="text-[11px] text-muted-foreground truncate">
                  {srv.host} · {srv.pinnedToolCount} pinned
                  {srv.quarantinedToolCount > 0 ? ` · ${srv.quarantinedToolCount} quarantined` : ""}
                </div>
              </div>
              {srv.requireWriteApproval && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 px-2 py-0.5 text-[10px] font-semibold shrink-0">
                  <Lock className="w-3 h-3" />
                  Write Gate
                </span>
              )}
            </div>
          ))}
        </div>
      )}

      {expanded && (
        <div data-testid="mcp-directory-catalog" className="space-y-3 pt-1">
          <div className="flex flex-wrap items-center gap-1.5">
            {["all", "finance", "crm", "commerce", "productivity", "communication", "engineering"].map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-medium capitalize transition-colors ${
                  category === cat
                    ? "bg-primary text-primary-foreground"
                    : "border border-border bg-background/60 text-muted-foreground hover:text-foreground"
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {catalog.map((app) => (
              <div
                key={app.key}
                data-testid={`mcp-catalog-item-${app.key}`}
                className="rounded-xl border border-border/60 bg-background/70 p-3 flex flex-col justify-between gap-2 text-xs"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-foreground">{app.name}</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                        app.bound
                          ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                          : "bg-muted text-muted-foreground"
                      }`}
                    >
                      {app.bound ? "Connected" : "OAuth 2.1 Ready"}
                    </span>
                  </div>
                  <p className="text-[11px] text-muted-foreground mt-1">{app.description}</p>
                </div>
                <div className="flex items-center justify-between gap-2 text-[10px] text-muted-foreground font-mono">
                  <span className="truncate">{app.endpointUrl}</span>
                  <span className="shrink-0 text-amber-600 dark:text-amber-400">Write-Gated</span>
                </div>
              </div>
            ))}
          </div>

          <div className="rounded-xl border border-border/60 bg-background/60 p-3 space-y-2 text-xs">
            <label htmlFor="mcp-custom-url-input" className="block font-semibold">
              Custom Enterprise MCP Endpoint Security Pre-Check (SSRF &amp; HTTPS)
            </label>
            <input
              id="mcp-custom-url-input"
              data-testid="mcp-custom-url-input"
              type="url"
              value={customUrl}
              onChange={(e) => setCustomUrl(e.target.value)}
              placeholder="https://mcp.your-vendor.com/mcp"
              className="kf-input w-full text-xs"
            />
            {customUrlCheck && (
              <div
                data-testid="mcp-custom-url-result"
                className={`rounded-lg px-2.5 py-1.5 text-[11px] flex items-center gap-1.5 ${
                  customUrlCheck.ok
                    ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                    : "bg-destructive/15 text-destructive"
                }`}
              >
                {customUrlCheck.ok ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>Verified HTTPS public endpoint: {customUrlCheck.canonicalUrl}</span>
                  </>
                ) : (
                  <>
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      Blocked ({customUrlCheck.reasonCode}): {customUrlCheck.message}
                    </span>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
