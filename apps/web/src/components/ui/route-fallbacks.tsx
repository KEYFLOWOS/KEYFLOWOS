"use client";

import { useEffect } from "react";
import { AlertTriangle, Home, RefreshCw } from "lucide-react";
import { logError } from "@/lib/logger";

export function RouteErrorFallback({
  section,
  error,
  reset,
  homeHref = "/app",
  homeLabel = "Dashboard",
}: {
  section: string;
  error: Error & { digest?: string };
  reset: () => void;
  homeHref?: string;
  homeLabel?: string;
}) {
  useEffect(() => {
    logError(`${section} route error`, error);
  }, [section, error]);

  return (
    <div
      className="min-h-[60vh] flex items-center justify-center p-6"
      style={{ background: "hsl(var(--kf-background))" }}
    >
      <div className="max-w-md w-full kf-card-glass kf-radius-xl p-8 text-center space-y-6" role="alert">
        <div
          className="mx-auto w-14 h-14 kf-radius-xl flex items-center justify-center"
          style={{ background: "hsl(var(--kf-error) / 0.1)" }}
        >
          <AlertTriangle className="w-7 h-7" style={{ color: "hsl(var(--kf-error))" }} aria-hidden="true" />
        </div>
        <div className="space-y-2">
          <h2 className="kf-text-title font-semibold">{section} encountered an error</h2>
          <p className="kf-text-body" style={{ color: "hsl(var(--kf-muted-foreground))" }}>
            Something unexpected happened while loading this workspace. Try again or return to your dashboard.
          </p>
        </div>
        <div className="flex flex-wrap gap-3 justify-center">
          <button
            type="button"
            onClick={reset}
            className="kf-btn-primary kf-radius-lg kf-text-emphasis font-medium inline-flex items-center gap-2 min-h-[44px] px-4 py-2.5"
          >
            <RefreshCw className="w-4 h-4" aria-hidden="true" />
            Try Again
          </button>
          <a
            href={homeHref}
            className="kf-btn-secondary kf-radius-lg kf-text-emphasis font-medium inline-flex items-center gap-2 min-h-[44px] px-4 py-2.5"
          >
            <Home className="w-4 h-4" aria-hidden="true" />
            {homeLabel}
          </a>
        </div>
      </div>
    </div>
  );
}

export function RouteLoadingFallback({ label = "Loading..." }: { label?: string }) {
  return (
    <div className="min-h-[60vh] flex items-center justify-center bg-background" role="status" aria-live="polite">
      <div className="flex flex-col items-center gap-4">
        <div className="relative w-10 h-10">
          <div className="absolute inset-0 rounded-full border-2 border-orange-500/20" />
          <div className="absolute inset-0 rounded-full border-2 border-transparent border-t-orange-500 animate-spin" />
        </div>
        <p className="text-sm text-muted-foreground animate-pulse">{label}</p>
      </div>
    </div>
  );
}
