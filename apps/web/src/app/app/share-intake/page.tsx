"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  parseBankTransferSlip,
  PWA_SHARE_TARGET_ACCEPT,
  validateMobileShareFile,
  type ValidatedMobileShareFile,
  type RejectedMobileShareFile,
} from "@keyflow/shared";
import {
  Landmark,
  Receipt,
  UserPlus,
  Copy,
  Check,
  Share2,
  ArrowRight,
  Upload,
  FileText,
  AlertTriangle,
  WifiOff,
  Send,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { API_BASE, getAuthHeaders } from "@/lib/api";
import { getStoredBusinessId } from "@/lib/workspace";
import {
  deleteShareCapture,
  filesToStoredShareFiles,
  flushPendingShareCaptures,
  generateCaptureId,
  getShareCapture,
  listShareCaptures,
  putShareCapture,
  readFileBytes,
  storedShareFilesToFiles,
  type QueuedShareCapture,
} from "@/lib/share-intake-queue";

interface AttachedFileState {
  file: File;
  validation: ValidatedMobileShareFile | RejectedMobileShareFile;
}

const CATEGORY_LABELS: Record<ValidatedMobileShareFile["category"], string> = {
  receipt_image: "Receipt / Slip Image",
  pdf_document: "PDF Document",
  bank_statement: "Bank Statement / CSV",
  spreadsheet: "Spreadsheet (.xlsx)",
  vcard: "Contact (.vcf)",
  voice_note: "Voice Note",
  text: "Text Document",
};

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * PWA Web Share Target (/app/share-intake).
 *
 * Receives text, links, and multipart files (receipts, transfer screenshots, PDFs,
 * OFX/QFX/MT940/CSV bank statements, vCards, voice notes) via Android/Desktop PWA
 * Share Sheet (`POST /app/share-intake` -> SW `kf-share-intake` IndexedDB -> 303 redirect),
 * GET query params, or manual paste/upload. Validates magic bytes client-side, parses
 * Caribbean bank-transfer slips deterministically, queues offline captures safely in
 * IndexedDB, and delivers idempotently to `POST /data-inbox/businesses/:businessId/mobile-share`.
 */
function ShareIntakeContent() {
  const router = useRouter();
  const params = useSearchParams();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const initialSharedText = useMemo(() => {
    const parts = [params.get("title"), params.get("text"), params.get("url")]
      .map((s) => s?.trim() ?? "")
      .filter(Boolean);
    return parts.join("\n");
  }, [params]);

  const captureIdParam = params.get("captureId");

  const [rawText, setRawText] = useState(initialSharedText);
  const [sharedTitle, setSharedTitle] = useState(() => params.get("title")?.trim() ?? "");
  const [sharedUrl, setSharedUrl] = useState(() => params.get("url")?.trim() ?? "");
  const [activeCaptureId, setActiveCaptureId] = useState<string | null>(captureIdParam);
  const [attachedFiles, setAttachedFiles] = useState<AttachedFileState[]>([]);
  const [queuedCaptures, setQueuedCaptures] = useState<QueuedShareCapture[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [syncingQueue, setSyncingQueue] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{
    tone: "success" | "offline" | "error";
    text: string;
  } | null>(null);
  const [copiedRef, setCopiedRef] = useState(false);

  const parsed = useMemo(() => parseBankTransferSlip(rawText), [rawText]);

  const validateAndAttachFiles = useCallback(async (incomingFiles: File[]) => {
    const validated: AttachedFileState[] = [];
    for (const file of incomingFiles) {
      const buffer = await readFileBytes(file);
      const validation = validateMobileShareFile({
        name: file.name,
        mimeType: file.type,
        bytes: new Uint8Array(buffer),
      });
      validated.push({ file, validation });
    }
    setAttachedFiles((prev) => [...prev, ...validated]);
  }, []);

  const refreshQueue = useCallback(async () => {
    try {
      const items = await listShareCaptures();
      setQueuedCaptures((prev) => (prev.length === 0 && items.length === 0 ? prev : items));
    } catch {
      // IndexedDB may be unavailable in restricted contexts
    }
  }, []);

  const uploadCaptureToServer = useCallback(
    async (
      capture: QueuedShareCapture,
    ): Promise<{ ok: boolean; error?: string | null; itemId?: string; deduplicated?: boolean }> => {
      const businessId = getStoredBusinessId();
      if (!businessId) {
        return { ok: false, error: "Select a business workspace before sending to Data Inbox." };
      }

      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        return { ok: false, error: "Offline" };
      }

      const formData = new FormData();
      if (capture.title) formData.append("title", capture.title);
      if (capture.text) formData.append("text", capture.text);
      if (capture.url) formData.append("url", capture.url);
      formData.append("clientCaptureId", capture.id);
      formData.append("sourceApp", capture.sourceApp || "pwa_share_target");

      const files = storedShareFilesToFiles(capture.files);
      for (const file of files) {
        formData.append("files", file, file.name);
      }

      try {
        const headers: Record<string, string> = {
          ...getAuthHeaders(),
          "Idempotency-Key": capture.id,
          "X-Keyflow-Source": capture.sourceApp || "pwa_share_target",
        };
        const res = await fetch(
          `${API_BASE}/data-inbox/businesses/${encodeURIComponent(businessId)}/mobile-share`,
          {
            method: "POST",
            headers,
            body: formData,
          },
        );
        const body = (await res.json().catch(() => null)) as
          | { item?: { id?: string }; deduplicated?: boolean; message?: string }
          | null;

        if (!res.ok) {
          return {
            ok: false,
            error: body?.message || `Upload failed (${res.status})`,
          };
        }

        return {
          ok: true,
          itemId: body?.item?.id,
          deduplicated: Boolean(body?.deduplicated),
        };
      } catch (err: unknown) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : "Network error",
        };
      }
    },
    [],
  );

  const handleFlushQueue = useCallback(async () => {
    setSyncingQueue(true);
    try {
      const result = await flushPendingShareCaptures(uploadCaptureToServer);
      await refreshQueue();
      if (result.syncedIds.length > 0) {
        setStatusMessage({
          tone: "success",
          text: `Synced ${result.syncedIds.length} queued capture${result.syncedIds.length > 1 ? "s" : ""} to KEY Data Inbox.`,
        });
      }
    } finally {
      setSyncingQueue(false);
    }
  }, [refreshQueue, uploadCaptureToServer]);

  // Hydrate SW-captured POST multipart/form-data payload from kf-share-intake IndexedDB
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const items = await listShareCaptures();
        if (!cancelled && items.length > 0) {
          setQueuedCaptures(items);
        }
      } catch {
        // IndexedDB may be unavailable in restricted contexts
      }
      if (cancelled || !captureIdParam) return;
      const stored = await getShareCapture(captureIdParam);
      if (cancelled || !stored) return;

      const combinedText = [stored.title, stored.text, stored.url]
        .map((s) => s?.trim() ?? "")
        .filter(Boolean)
        .join("\n");
      if (combinedText) setRawText(combinedText);
      if (stored.title) setSharedTitle(stored.title);
      if (stored.url) setSharedUrl(stored.url);
      setActiveCaptureId(stored.id);

      if (stored.files.length > 0) {
        const files = storedShareFilesToFiles(stored.files);
        await validateAndAttachFiles(files);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [captureIdParam, validateAndAttachFiles]);

  // Automatically replay queued offline captures when connectivity returns
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onOnline = () => {
      void handleFlushQueue();
    };
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [handleFlushQueue]);

  const validFiles = useMemo(
    () => attachedFiles.filter((f) => f.validation.ok),
    [attachedFiles],
  );
  const invalidFiles = useMemo(
    () => attachedFiles.filter((f) => !f.validation.ok),
    [attachedFiles],
  );

  const handleSendToInbox = async () => {
    if (!rawText.trim() && validFiles.length === 0) return;
    setSubmitting(true);
    setStatusMessage(null);

    try {
      const id = activeCaptureId || generateCaptureId();
      const storedFiles = await filesToStoredShareFiles(validFiles.map((v) => v.file));
      const capture: QueuedShareCapture = {
        id,
        title: sharedTitle,
        text: rawText.trim(),
        url: sharedUrl,
        sourceApp: captureIdParam ? "pwa_share_target" : "web_share_intake",
        files: storedFiles,
        createdAt: Date.now(),
        status: "pending",
        lastError: null,
        retryCount: 0,
      };

      // Persist atomically first so an offline drop or browser crash never loses the receipt
      await putShareCapture(capture);

      const result = await uploadCaptureToServer(capture);
      if (result.ok) {
        await deleteShareCapture(id);
        await refreshQueue();
        setAttachedFiles([]);
        setActiveCaptureId(null);
        setStatusMessage({
          tone: "success",
          text: result.deduplicated
            ? "Already received in KEY Data Inbox (idempotent replay verified)."
            : "Captured in KEY Data Inbox and queued for review.",
        });
      } else if (
        result.error === "Offline" ||
        (typeof navigator !== "undefined" && navigator.onLine === false) ||
        /network|fetch/i.test(result.error || "")
      ) {
        await refreshQueue();
        setStatusMessage({
          tone: "offline",
          text: "Saved offline on this device. It will sync automatically when you reconnect.",
        });
      } else {
        await putShareCapture({ ...capture, status: "failed", lastError: result.error || "Upload failed" });
        await refreshQueue();
        setStatusMessage({
          tone: "error",
          text: result.error || "Could not upload capture right now. Saved in local queue.",
        });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const copyReference = async () => {
    if (!parsed.reference || typeof navigator === "undefined" || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(parsed.reference);
      setCopiedRef(true);
      setTimeout(() => setCopiedRef(false), 1800);
    } catch (__nfErr) {
      console.warn(`[page] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));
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
            Share or drop receipts, bank slips, PDFs, OFX/CSV statements, vCards, or voice notes into KEY Data Inbox.
          </p>
        </div>
      </div>

      <div className="rounded-2xl border border-border bg-card p-4 space-y-3">
        <div>
          <label htmlFor="share-intake-input" className="block text-xs font-medium text-muted-foreground mb-1.5">
            Shared text or bank-transfer slip details
          </label>
          <textarea
            id="share-intake-input"
            data-testid="share-intake-textarea"
            rows={4}
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            placeholder="Example: Republic Bank Online Transfer Confirmed — Amount: TTD 650.00, Reference: RBL-884129, Date: 2026-12-13"
            className="kf-input w-full resize-y text-sm"
          />
        </div>

        <div className="pt-1">
          <input
            ref={fileInputRef}
            data-testid="share-intake-file-input"
            type="file"
            multiple
            accept={PWA_SHARE_TARGET_ACCEPT.join(",")}
            className="hidden"
            onChange={(e) => {
              const list = Array.from(e.target.files ?? []);
              if (list.length > 0) void validateAndAttachFiles(list);
              e.target.value = "";
            }}
          />
          <button
            type="button"
            data-testid="share-intake-add-files"
            onClick={() => fileInputRef.current?.click()}
            className="w-full min-h-[44px] rounded-xl border border-dashed border-border hover:border-primary/60 bg-background/50 px-3 py-2.5 text-xs font-medium flex items-center justify-center gap-2 transition-colors"
          >
            <Upload className="w-3.5 h-3.5 text-primary" />
            Attach receipts, PDFs, bank statements, vCards, or voice notes
          </button>
        </div>

        {attachedFiles.length > 0 && (
          <ul data-testid="share-intake-file-list" className="space-y-1.5">
            {attachedFiles.map((item, idx) => (
              <li
                key={`${item.file.name}-${idx}`}
                data-testid={item.validation.ok ? "share-file-valid" : "share-file-rejected"}
                className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
                  item.validation.ok
                    ? "border-border/60 bg-background/70"
                    : "border-destructive/50 bg-destructive/10 text-destructive"
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  {item.validation.ok ? (
                    <FileText className="w-3.5 h-3.5 text-primary shrink-0" />
                  ) : (
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <div className="min-w-0">
                    <div className="font-medium truncate">{item.validation.sanitizedFilename}</div>
                    {item.validation.ok ? (
                      <div className="text-[10px] text-muted-foreground">
                        {CATEGORY_LABELS[item.validation.category]} · {formatBytes(item.validation.sizeBytes)}
                      </div>
                    ) : (
                      <div className="text-[10px] font-medium">{item.validation.message}</div>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  aria-label={`Remove ${item.validation.sanitizedFilename}`}
                  onClick={() => setAttachedFiles((prev) => prev.filter((_, i) => i !== idx))}
                  className="p-1 rounded-md hover:bg-muted/60 shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <button
            type="button"
            data-testid="share-intake-send-inbox"
            disabled={submitting || (!rawText.trim() && validFiles.length === 0) || invalidFiles.length > 0}
            onClick={() => void handleSendToInbox()}
            className="min-h-[44px] flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-primary text-primary-foreground px-4 py-2 text-xs font-semibold hover:opacity-90 disabled:opacity-50 transition-opacity"
          >
            <Send className="w-3.5 h-3.5" />
            {submitting ? "Sending to KEY Data Inbox..." : "Send to KEY Data Inbox"}
          </button>
        </div>

        {statusMessage && (
          <div
            data-testid="share-intake-status"
            className={`rounded-xl px-3 py-2 text-xs flex items-center gap-2 ${
              statusMessage.tone === "success"
                ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                : statusMessage.tone === "offline"
                  ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                  : "bg-destructive/15 text-destructive"
            }`}
          >
            {statusMessage.tone === "offline" && <WifiOff className="w-3.5 h-3.5 shrink-0" />}
            <span>{statusMessage.text}</span>
          </div>
        )}
      </div>

      {queuedCaptures.length > 0 && (
        <div
          data-testid="share-intake-offline-queue"
          className="rounded-2xl border border-amber-500/40 bg-amber-500/5 p-3.5 flex items-center justify-between gap-3 text-xs"
        >
          <div className="flex items-center gap-2">
            <WifiOff className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <div>
              <div className="font-semibold">
                {queuedCaptures.length} pending capture{queuedCaptures.length > 1 ? "s" : ""} saved offline
              </div>
              <div className="text-[11px] text-muted-foreground">
                Idempotent replay guarantees zero duplicates when synced.
              </div>
            </div>
          </div>
          <button
            type="button"
            data-testid="share-intake-sync-queue"
            disabled={syncingQueue}
            onClick={() => void handleFlushQueue()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs font-semibold hover:bg-muted/60 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncingQueue ? "animate-spin" : ""}`} />
            Sync Now
          </button>
        </div>
      )}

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
