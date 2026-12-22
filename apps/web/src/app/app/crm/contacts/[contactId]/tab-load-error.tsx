"use client";

import { AlertTriangle } from "lucide-react";
import { readState, type ApiAnswer } from "@/lib/failure-kit";

export interface TabLoadError {
  message: string;
  retry: boolean;
}

/**
 * FU-WEB-CONTACT-TAB-SILENT-ERRORS:
 * Classify a contact tab read response through failure-kit `readState` so a failed
 * or refused read (including an HTTP/2 empty error string) is surfaced loudly
 * instead of rendering an empty tab.
 */
export function tabReadError(res: ApiAnswer, what: string): TabLoadError | null {
  const state = readState(res, { what });
  if (state.kind === "ok") return null;
  return { message: state.message, retry: state.kind === "failed" };
}

export function TabLoadErrorBanner({
  error,
  onRetry,
}: {
  error: TabLoadError;
  onRetry: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center gap-3 rounded-lg border border-destructive/40 bg-destructive/5 p-4 text-sm"
    >
      <AlertTriangle className="h-4 w-4 shrink-0 text-destructive" />
      <span className="min-w-0 flex-1 break-words">{error.message}</span>
      {error.retry && (
        <button
          type="button"
          onClick={onRetry}
          className="min-h-9 rounded-md border px-3 py-1.5 font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Retry
        </button>
      )}
    </div>
  );
}
