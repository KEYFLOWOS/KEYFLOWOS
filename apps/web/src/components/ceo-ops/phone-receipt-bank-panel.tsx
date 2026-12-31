"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Loader2,
  Receipt,
  Sparkles,
  Upload,
} from "lucide-react";
import { useUpload } from "@/hooks/use-upload";
import { createExpense, fetchExpenses, type Expense } from "@/lib/client/expenses-ai-chat";
import { fetchInvoices } from "@/lib/client/crm-contacts";
import { formatCurrencyShort } from "@/lib/currency";
import {
  matchDepositToUnpaidInvoices,
  parseReceiptOrBankAlertText,
  sanitizeCsvCell,
  type UnpaidInvoiceCandidate,
} from "@/lib/ceo-ops/phone-books-and-savings-engine";

interface PhoneReceiptBankPanelProps {
  businessId: string | null;
}

const EXAMPLE_RECEIPT_TEMPLATE = [
  "Office Supplies Vendor",
  "Date: 2026-12-28",
  "Subtotal: $160.00",
  "VAT: $20.00",
  "Total: USD 180.00",
].join("\n");

const EXAMPLE_BANK_ALERT_TEMPLATE =
  "Bank Alert: Incoming transfer credited USD 420.00 from Client Studio on 2026-12-28.";

function formatCents(cents: number, currency = "USD"): string {
  return formatCurrencyShort(cents / 100, currency);
}

export function PhoneReceiptBankPanel({ businessId }: PhoneReceiptBankPanelProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const { uploadFile, isUploading, progress } = useUpload();

  // Start clean so an accidental save never writes synthetic receipt data into live Postgres.
  const [rawText, setRawText] = useState("");
  const [receiptUrl, setReceiptUrl] = useState<string | null>(null);
  const [uploadedName, setUploadedName] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [paymentMethod, setPaymentMethod] = useState("card");
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [recentExpenses, setRecentExpenses] = useState<Expense[]>([]);
  const [unpaidInvoices, setUnpaidInvoices] = useState<UnpaidInvoiceCandidate[]>([]);
  const [loadingLedger, setLoadingLedger] = useState(false);

  const parsed = useMemo(() => parseReceiptOrBankAlertText(rawText), [rawText]);

  const depositMatch = useMemo(() => {
    if (parsed.kind !== "bank_deposit" || parsed.amountCents <= 0) return null;
    return matchDepositToUnpaidInvoices(parsed.amountCents, unpaidInvoices);
  }, [parsed.kind, parsed.amountCents, unpaidInvoices]);

  const loadLedgerData = useCallback(async (id: string) => {
    const [expRes, invRes] = await Promise.all([
      fetchExpenses(id, { limit: 15 }).catch(() => ({ data: null })),
      fetchInvoices(id).catch(() => ({ data: null })),
    ]);
    const expenses = expRes.data?.data ?? [];
    const allInvoices = Array.isArray(invRes.data) ? invRes.data : [];
    const openCandidates: UnpaidInvoiceCandidate[] = allInvoices
      .filter((inv) => {
        const st = (inv.status ?? "").toUpperCase();
        return st !== "PAID" && st !== "VOID" && st !== "CANCELLED";
      })
      .map((inv) => ({
        id: inv.id,
        invoiceNumber: inv.invoiceNumber,
        clientName: inv.contact?.firstName
          ? `${inv.contact.firstName} ${inv.contact.lastName ?? ""}`.trim()
          : inv.contact?.email ?? "Client",
        remainingCents: Math.round(Number(inv.total ?? 0) * 100),
      }))
      .filter((c) => c.remainingCents > 0);
    return { expenses, openCandidates };
  }, []);

  const refreshLiveLedger = useCallback(async () => {
    if (!businessId) return;
    setLoadingLedger(true);
    try {
      const { expenses, openCandidates } = await loadLedgerData(businessId);
      setRecentExpenses(expenses);
      setUnpaidInvoices(openCandidates);
    } finally {
      setLoadingLedger(false);
    }
  }, [businessId, loadLedgerData]);

  useEffect(() => {
    if (!businessId) return;
    let cancelled = false;
    void loadLedgerData(businessId).then(({ expenses, openCandidates }) => {
      if (cancelled) return;
      setRecentExpenses(expenses);
      setUnpaidInvoices(openCandidates);
    });
    return () => {
      cancelled = true;
    };
  }, [businessId, loadLedgerData]);

  const handleFileChange = async (file: File | undefined) => {
    if (!file) return;
    setUploadError(null);
    const res = await uploadFile(file);
    if (!res) {
      setUploadError("Upload unavailable in offline mode — you can still parse & save the receipt text below.");
      setUploadedName(file.name);
      return;
    }
    setReceiptUrl(res.objectPath);
    setUploadedName(file.name);
  };

  const handleSaveExpense = async () => {
    if (!businessId) {
      setSaveError("Sign in to save real expenses to Postgres.");
      return;
    }
    if (parsed.amountCents <= 0) {
      setSaveError("Enter or paste a receipt with an amount above 0.");
      return;
    }
    setSaving(true);
    setSaveError(null);
    setSaveMessage(null);
    try {
      const res = await createExpense(businessId, {
        description: parsed.summary,
        vendor: parsed.vendor,
        amount: Math.round(parsed.amountCents) / 100,
        currency: parsed.currency,
        date: parsed.dateIso,
        paymentMethod,
        receiptUrl: receiptUrl ?? undefined,
        notes: parsed.taxCents > 0 ? `Tax/VAT: ${formatCents(parsed.taxCents, parsed.currency)} · Snapped via CEO Ops` : "Snapped via CEO Ops",
      });
      if (res.error || !res.data) {
        throw new Error(res.error || "Could not save expense");
      }
      setSaveMessage(
        `Saved ${formatCents(parsed.amountCents, parsed.currency)} (${parsed.vendor}) to Postgres (#${res.data.id.slice(0, 8)}).`,
      );
      await refreshLiveLedger();
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Failed to save expense");
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadCpaCsv = () => {
    const header = ["Date", "Vendor", "Description", "Amount", "Currency", "Payment Method", "Receipt URL"];
    const rows = recentExpenses.map((e) => [
      e.date?.slice(0, 10) ?? "",
      e.vendor ?? "",
      e.description ?? "",
      Number(e.amount ?? 0).toFixed(2),
      e.currency ?? "USD",
      e.paymentMethod ?? "",
      e.receiptUrl ?? "",
    ]);
    const csv = [header, ...rows].map((row) => row.map(sanitizeCsvCell).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `keyflowos-cpa-expenses-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-12">
        {/* Left: 5-Second Phone Camera Snap + Receipt / Bank Alert Parser */}
        <section className="lg:col-span-7 rounded-2xl border border-white/[0.09] bg-[#090d16]/90 p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-orange-300">
                <Receipt className="h-3.5 w-3.5" aria-hidden="true" />
                5-Second Phone Capture · $0 Deterministic
              </span>
              <h2 className="mt-1 text-base sm:text-lg font-semibold text-white">
                Snap a Receipt or Paste a Bank Alert
              </h2>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setRawText(EXAMPLE_RECEIPT_TEMPLATE)}
                className="rounded-full border border-white/[0.1] bg-white/[0.04] px-2.5 py-1 text-[11px] text-white/80 hover:border-orange-400/50 hover:text-white transition-colors"
              >
                Insert Example Receipt
              </button>
              <button
                type="button"
                onClick={() => setRawText(EXAMPLE_BANK_ALERT_TEMPLATE)}
                className="rounded-full border border-white/[0.1] bg-white/[0.04] px-2.5 py-1 text-[11px] text-teal-200 hover:border-teal-400/50 hover:text-white transition-colors"
              >
                Insert Example Alert
              </button>
            </div>
          </div>

          {/* Camera / File Upload via Canonical useUpload() */}
          <div className="rounded-xl border border-dashed border-white/[0.16] bg-black/40 p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-orange-500/15 border border-orange-400/30 text-orange-300">
                <Camera className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-medium text-white truncate">
                  {uploadedName ? `Attached: ${uploadedName}` : "Snap photo or upload PDF receipt"}
                </p>
                <p className="text-[11px] text-white/55">
                  {isUploading
                    ? `Uploading securely (${progress}%)…`
                    : receiptUrl
                      ? "Stored via presigned upload & attached to next expense"
                      : "Uses phone rear camera on mobile or file picker on desktop"}
                </p>
              </div>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,application/pdf"
              capture="environment"
              onChange={(e) => void handleFileChange(e.target.files?.[0])}
              className="sr-only"
              aria-label="Upload receipt photo or PDF"
            />
            <button
              type="button"
              disabled={isUploading}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-orange-400/40 bg-orange-500/15 px-3 py-2 text-xs font-semibold text-orange-200 hover:bg-orange-500/25 disabled:opacity-50"
            >
              {isUploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
              <span>{isUploading ? "Uploading…" : "Snap / Upload"}</span>
            </button>
          </div>
          {uploadError && <p className="text-[11px] text-amber-300">{uploadError}</p>}

          {/* Receipt OCR / Bank SMS Text */}
          <div className="space-y-1.5">
            <label htmlFor="ceo-ops-capture-text" className="text-xs font-medium text-white/75">
              Receipt Text or Forwarded Bank SMS / Email Alert
            </label>
            <textarea
              id="ceo-ops-capture-text"
              rows={4}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder="Paste SMS bank credit alert or receipt text (Vendor, Subtotal, VAT, Total)…"
              className="w-full rounded-xl border border-white/[0.12] bg-black/55 px-3 py-2.5 text-xs sm:text-sm text-white placeholder:text-white/35 focus:border-teal-400/55 focus:outline-none"
            />
          </div>

          {/* Parsed Output Preview */}
          <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-teal-400/35 bg-teal-500/15 px-2.5 py-0.5 text-[10.5px] font-semibold text-teal-200">
                <Sparkles className="h-3 w-3" aria-hidden="true" />
                {parsed.kind === "bank_deposit" ? "Detected: Incoming Bank Deposit" : "Detected: Expense Receipt"}
              </span>
              <span className="font-mono text-[10.5px] text-white/60">
                {parsed.conservationVerified ? "Exact-Cent Math Verified ✓" : "Check Subtotal + Tax"}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
              <div className="rounded-lg bg-black/40 p-2.5 border border-white/[0.06]">
                <div className="text-[10px] text-white/50">Merchant / Sender</div>
                <div className="mt-0.5 font-semibold text-white truncate">{parsed.vendor}</div>
              </div>
              <div className="rounded-lg bg-black/40 p-2.5 border border-white/[0.06]">
                <div className="text-[10px] text-white/50">Amount</div>
                <div className="mt-0.5 font-semibold text-orange-300 tabular-nums">
                  {formatCents(parsed.amountCents, parsed.currency)}
                </div>
              </div>
              <div className="rounded-lg bg-black/40 p-2.5 border border-white/[0.06]">
                <div className="text-[10px] text-white/50">Tax / VAT</div>
                <div className="mt-0.5 font-semibold text-white tabular-nums">
                  {formatCents(parsed.taxCents, parsed.currency)}
                </div>
              </div>
              <div className="rounded-lg bg-black/40 p-2.5 border border-white/[0.06]">
                <div className="text-[10px] text-white/50">Date</div>
                <div className="mt-0.5 font-semibold text-white font-mono">{parsed.dateIso}</div>
              </div>
            </div>

            {parsed.kind === "expense_receipt" ? (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <select
                  aria-label="Payment method"
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value)}
                  className="rounded-xl border border-white/[0.12] bg-black/70 px-3 py-2 text-xs text-white focus:outline-none"
                >
                  <option value="card">Card</option>
                  <option value="cash">Cash</option>
                  <option value="bank_transfer">Bank Transfer</option>
                  <option value="mobile_money">Mobile Money</option>
                  <option value="linx">Linx</option>
                </select>
                <button
                  type="button"
                  disabled={saving || parsed.amountCents <= 0}
                  onClick={() => void handleSaveExpense()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 px-4 py-2 text-xs font-semibold text-[#14110f] shadow-lg hover:brightness-110 disabled:opacity-50"
                >
                  {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                  <span>{saving ? "Saving to Postgres…" : "Approve & Save Real Expense"}</span>
                </button>
              </div>
            ) : (
              <div className="rounded-xl border border-teal-400/25 bg-teal-500/10 p-3 space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-teal-200">
                    Exact-Cent Invoice Matcher (Bounded Subset-Sum k ≤ 5)
                  </span>
                  <span className="font-mono text-[10.5px] text-white/60">
                    {loadingLedger ? "Loading…" : `${unpaidInvoices.length} unpaid in Postgres`}
                  </span>
                </div>
                {depositMatch?.status === "exact_single" || depositMatch?.status === "exact_combo" ? (
                  <div className="space-y-1.5">
                    <p className="text-xs text-teal-100">
                      Unique exact match found ({depositMatch.matchedInvoices.length} invoice
                      {depositMatch.matchedInvoices.length === 1 ? "" : "s"}):
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {depositMatch.matchedInvoices.map((inv) => (
                        <Link
                          key={inv.id}
                          href={`/app/commerce/invoices/${encodeURIComponent(inv.id)}`}
                          className="rounded-lg border border-teal-300/40 bg-black/45 px-2.5 py-1 text-[11px] font-mono text-teal-100 hover:bg-teal-500/20"
                        >
                          {inv.invoiceNumber || inv.id.slice(0, 8)} · {inv.clientName} ·{" "}
                          {formatCents(inv.remainingCents, parsed.currency)}
                        </Link>
                      ))}
                    </div>
                  </div>
                ) : depositMatch?.status === "ambiguous" ? (
                  <p className="flex items-center gap-1.5 text-xs text-amber-200">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    Multiple invoice combinations match this exact deposit — failed closed for human review.
                  </p>
                ) : (
                  <p className="text-xs text-white/70">
                    No open invoice sum equals {formatCents(parsed.amountCents, parsed.currency)} yet.{" "}
                    <Link href="/app/commerce/invoices" className="text-teal-300 underline">
                      Open Invoices
                    </Link>
                  </p>
                )}
              </div>
            )}

            {saveMessage && (
              <p className="rounded-lg border border-teal-400/35 bg-teal-500/15 px-3 py-2 text-xs text-teal-100">
                {saveMessage}
              </p>
            )}
            {saveError && (
              <p className="rounded-lg border border-rose-400/35 bg-rose-500/15 px-3 py-2 text-xs text-rose-200">
                {saveError}
              </p>
            )}
          </div>
        </section>

        {/* Right: Live Expense Ledger + OWASP-Safe CPA CSV Export */}
        <section className="lg:col-span-5 rounded-2xl border border-white/[0.09] bg-[#090d16]/90 p-4 sm:p-5 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <span className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-teal-300">
                  <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
                  Live Books · CPA Ready
                </span>
                <h3 className="mt-0.5 text-sm sm:text-base font-semibold text-white">
                  Recent Expenses ({recentExpenses.length})
                </h3>
              </div>
              <button
                type="button"
                onClick={handleDownloadCpaCsv}
                disabled={recentExpenses.length === 0}
                className="inline-flex items-center gap-1.5 rounded-xl border border-teal-400/35 bg-teal-500/12 px-3 py-1.5 text-[11px] font-semibold text-teal-200 hover:bg-teal-500/20 disabled:opacity-45"
              >
                <Download className="h-3.5 w-3.5" />
                <span>CPA CSV</span>
              </button>
            </div>

            {recentExpenses.length === 0 ? (
              <div className="rounded-xl border border-white/[0.06] bg-black/35 p-4 text-xs text-white/55">
                No expenses recorded yet. Tap <strong>Approve &amp; Save Real Expense</strong> on the left to log your first receipt directly into Postgres.
              </div>
            ) : (
              <ul className="space-y-2 max-h-[320px] overflow-y-auto pr-1">
                {recentExpenses.slice(0, 8).map((exp) => (
                  <li
                    key={exp.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.07] bg-black/40 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-white truncate">{exp.vendor || exp.description}</div>
                      <div className="text-[10.5px] text-white/50 truncate">
                        {exp.date?.slice(0, 10)} · {exp.paymentMethod || "recorded"}
                        {exp.receiptUrl ? " · Receipt attached" : ""}
                      </div>
                    </div>
                    <span className="shrink-0 font-mono font-semibold text-orange-300 tabular-nums">
                      ${Number(exp.amount ?? 0).toFixed(2)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.07] pt-3 text-[11px] text-white/55">
            <span>Formula-injection safe (OWASP CSV guard)</span>
            <Link href="/app/money/expenses" className="text-orange-300 hover:text-orange-200 font-medium">
              Full Expenses Ledger →
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
