"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { buildIosShortcutRecipe } from "@keyflow/shared";
import { Smartphone, Share2, Copy, Check, ChevronDown, ChevronUp, ExternalLink } from "lucide-react";
import { API_BASE } from "@/lib/api";

interface MobileShareCardProps {
  businessId: string | null;
}

export function MobileShareCard({ businessId }: MobileShareCardProps) {
  const [expanded, setExpanded] = useState(false);
  const [copiedKey, setCopiedKey] = useState<"url" | "recipe" | null>(null);

  const recipe = useMemo(() => {
    if (!businessId) return null;
    const base =
      API_BASE.startsWith("http")
        ? API_BASE
        : typeof window !== "undefined"
          ? `${window.location.origin}${API_BASE.startsWith("/") ? "" : "/"}${API_BASE}`
          : API_BASE;
    return buildIosShortcutRecipe({ apiBaseUrl: base, businessId });
  }, [businessId]);

  const copyText = async (value: string, key: "url" | "recipe") => {
    if (typeof navigator === "undefined" || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Clipboard unavailable in restricted context
    }
  };

  return (
    <section
      id="mobile-share"
      data-testid="mobile-share-card"
      className="rounded-2xl border border-border/60 bg-card/80 p-4 space-y-3"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <Smartphone className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold leading-tight">
              Phone Share Sheet &amp; iOS Shortcut
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Share receipts, bank-transfer screenshots, PDFs, CSV/OFX statements, vCards, or voice notes from any app into KEY Data Inbox — even offline.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/app/share-intake"
            data-testid="open-share-intake-link"
            className="inline-flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium hover:bg-muted/60 transition-colors"
          >
            <Share2 className="w-3.5 h-3.5 text-primary" />
            Open Share Intake
            <ExternalLink className="w-3 h-3 text-muted-foreground" />
          </Link>
          <button
            type="button"
            data-testid="toggle-ios-shortcut-recipe"
            onClick={() => setExpanded((prev) => !prev)}
            className="inline-flex items-center gap-1 rounded-lg bg-primary/10 text-primary px-2.5 py-1.5 text-xs font-semibold hover:bg-primary/15 transition-colors"
          >
            iOS Shortcut Setup
            {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
        <div className="rounded-xl border border-border/50 bg-background/60 p-2.5">
          <div className="font-semibold text-foreground">Android / Chrome / Edge PWA</div>
          <p className="text-muted-foreground mt-0.5">
            Install KEYFLOWOS to your home screen. Tap Share in WhatsApp, Photos, Gmail, or Files and pick KEYFLOWOS.
          </p>
        </div>
        <div className="rounded-xl border border-border/50 bg-background/60 p-2.5">
          <div className="font-semibold text-foreground">iPhone / iPad (iOS Share Sheet)</div>
          <p className="text-muted-foreground mt-0.5">
            iOS Safari blocks PWA share targets; use the 1-minute Apple Shortcut below to send any file or slip straight to your inbox.
          </p>
        </div>
      </div>

      {expanded && recipe && (
        <div
          data-testid="ios-shortcut-recipe-panel"
          className="rounded-xl border border-border/60 bg-background/80 p-3.5 space-y-3 text-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="font-semibold">Authenticated Mobile Share Endpoint</div>
              <code
                data-testid="ios-shortcut-endpoint"
                className="text-[11px] text-muted-foreground break-all font-mono"
              >
                {recipe.endpointUrl}
              </code>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                data-testid="copy-ios-endpoint"
                onClick={() => void copyText(recipe.endpointUrl, "url")}
                className="inline-flex items-center gap-1 rounded-lg border border-border px-2 py-1 text-[11px] font-medium hover:bg-muted/60"
              >
                {copiedKey === "url" ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                Copy URL
              </button>
              <button
                type="button"
                data-testid="copy-ios-recipe-json"
                onClick={() => void copyText(JSON.stringify(recipe, null, 2), "recipe")}
                className="inline-flex items-center gap-1 rounded-lg border border-border px-2 py-1 text-[11px] font-medium hover:bg-muted/60"
              >
                {copiedKey === "recipe" ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                Copy Recipe JSON
              </button>
            </div>
          </div>

          <ol className="list-decimal list-inside space-y-1 text-muted-foreground">
            {recipe.steps.map((step, index) => (
              <li key={index}>{step}</li>
            ))}
          </ol>
        </div>
      )}
    </section>
  );
}
