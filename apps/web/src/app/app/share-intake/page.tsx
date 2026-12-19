"use client";

import { Suspense, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { parseBankTransferSlip } from "@keyflow/shared";
import { Landmark, Receipt, UserPlus, Copy, Check, Share2, ArrowRight } from "lucide-react";

/**
 * PWA Web Share Target (/app/share-intake).
 *
 * Receives text/links shared from WhatsApp, banking apps, or browser via Android Share Sheet
 * (or pasted manually on iOS Safari), runs the deterministic Caribbean bank-transfer slip parser,
 * and routes the owner in 1 tap into Invoices, Expenses, or Quick Contact.
 */
function ShareIntakeContent() {
  const router = useRouter();
  const params = useSearchParams();

  const initialSharedText = useMemo(() => {
    const parts = [params.get("title"), params.get("text"), params.get("url")]
      .map((s) => s?.trim() ?? "")
      .filter(Boolean);
    return parts.join("\n");
  }, [params]);

  const [rawText, setRawText] = useState(initialSharedText);
  const [copiedRef, setCopiedRef] = useState(false);

  const parsed = useMemo(() => parseBankTransferSlip(rawText), [rawText]);

  const copyReference = async () => {
    if (!parsed.reference || typeof navigator === "undefined" || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(parsed.reference);
      setCopiedRef(true);
      setTimeout(() => setCopiedRef(false), 1800);
    } catch (__nfErr) { console.warn(`[page] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));
      // Clipboard unavailable in restricted context
    }
  };

  return (
    <div className="mx-auto w-full max-w-xl px-4 pb-28 pt-4 sm:pt-6 space-y-4">
      <div className="flex items-center gap-2.5">
        <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
          <Share2 className="w-4 h-4" />
        </div>
        <div>
          <h1 className="text-lg font-semibold leading-tight">Quick Share &amp; Slip Intake</h1>
          <p className="text-xs text-muted-foreground">
            Paste or share a bank transfer confirmation, receipt text, or WhatsApp message.
          </p>
        </div>
      </div>

      <div className="rounded-2xl border border-border bg-card p-4 space-y-2.5">
        <label htmlFor="share-intake-input" className="block text-xs font-medium text-muted-foreground">
          Shared text or bank-transfer slip details
        </label>
        <textarea
          id="share-intake-input"
          data-testid="share-intake-textarea"
          rows={5}
          value={rawText}
          onChange={(e) => setRawText(e.target.value)}
          placeholder="Example: Republic Bank Online Transfer Confirmed — Amount: TTD 650.00, Reference: RBL-884129, Date: 2026-12-13"
          className="kf-input w-full resize-y text-sm"
        />
      </div>

      {rawText.trim().length > 0 && (
        <div
          data-testid="share-intake-parsed"
          className="rounded-2xl border border-border bg-card p-4 space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold flex items-center gap-1.5">
              <Landmark className="w-3.5 h-3.5 text-primary" />
              Detected Payment Details
            </span>
            <span
              data-testid="share-intake-confidence"
              className={`px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase ${
                parsed.confidence === "high"
                  ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                  : parsed.confidence === "medium"
                    ? "bg-amber-500/15 text-amber-600 dark:text-amber-400"
                    : "bg-muted text-muted-foreground"
              }`}
            >
              {parsed.confidence} match
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <div className="rounded-xl border border-border/60 bg-background/70 p-2.5">
              <div className="text-[10px] text-muted-foreground">Bank / Rail</div>
              <div data-testid="parsed-bank" className="font-semibold mt-0.5">
                {parsed.bank ?? "Not detected"}
              </div>
            </div>
            <div className="rounded-xl border border-border/60 bg-background/70 p-2.5">
              <div className="text-[10px] text-muted-foreground">Amount</div>
              <div data-testid="parsed-amount" className="font-semibold mt-0.5">
                {parsed.amount !== null ? `${parsed.currency} ${parsed.amount.toFixed(2)}` : "Not detected"}
              </div>
            </div>
            <div className="rounded-xl border border-border/60 bg-background/70 p-2.5 flex items-center justify-between gap-1">
              <div className="min-w-0">
                <div className="text-[10px] text-muted-foreground">Reference #</div>
                <div data-testid="parsed-ref" className="font-mono font-semibold mt-0.5 truncate">
                  {parsed.reference ?? "Not detected"}
                </div>
              </div>
              {parsed.reference && (
                <button
                  type="button"
                  onClick={() => void copyReference()}
                  aria-label="Copy reference"
                  className="min-w-[32px] min-h-[32px] inline-flex items-center justify-center rounded-lg hover:bg-muted"
                >
                  {copiedRef ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5 text-muted-foreground" />}
                </button>
              )}
            </div>
            <div className="rounded-xl border border-border/60 bg-background/70 p-2.5">
              <div className="text-[10px] text-muted-foreground">Date</div>
              <div data-testid="parsed-date" className="font-semibold mt-0.5">
                {parsed.dateText ?? "Not detected"}
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <button
          type="button"
          data-testid="intake-route-invoices"
          onClick={() => router.push("/app/commerce/invoices")}
          className="min-h-[48px] flex items-center justify-between gap-2 rounded-xl border border-border bg-card hover:bg-muted/60 px-3.5 py-2.5 text-xs font-semibold transition-colors"
        >
          <span className="inline-flex items-center gap-2">
            <Landmark className="w-4 h-4 text-primary" />
            Match Invoice
          </span>
          <ArrowRight className="w-3.5 h-3.5 text-muted-foreground" />
        </button>

        <button
          type="button"
          data-testid="intake-route-expenses"
          onClick={() => router.push("/app/expenses")}
          className="min-h-[48px] flex items-center justify-between gap-2 rounded-xl border border-border bg-card hover:bg-muted/60 px-3.5 py-2.5 text-xs font-semibold transition-colors"
        >
          <span className="inline-flex items-center gap-2">
            <Receipt className="w-4 h-4 text-primary" />
            Log Expense
          </span>
          <ArrowRight className="w-3.5 h-3.5 text-muted-foreground" />
        </button>

        <button
          type="button"
          data-testid="intake-route-contact"
          onClick={() => router.push("/app/crm/contacts?action=new")}
          className="min-h-[48px] flex items-center justify-between gap-2 rounded-xl border border-border bg-card hover:bg-muted/60 px-3.5 py-2.5 text-xs font-semibold transition-colors"
        >
          <span className="inline-flex items-center gap-2">
            <UserPlus className="w-4 h-4 text-primary" />
            Save Contact
          </span>
          <ArrowRight className="w-3.5 h-3.5 text-muted-foreground" />
        </button>
      </div>
    </div>
  );
}

export default function ShareIntakePage() {
  return (
    <Suspense fallback={<div className="mx-auto max-w-xl px-4 py-8 text-xs text-muted-foreground">Loading share intake...</div>}>
      <ShareIntakeContent />
    </Suspense>
  );
}
