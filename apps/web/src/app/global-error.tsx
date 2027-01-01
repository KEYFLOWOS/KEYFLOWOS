"use client";

import { useEffect } from "react";
import { logError } from "@/lib/logger";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    logError("Global root layout error", error);
  }, [error]);

  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-6 font-sans antialiased">
        <div
          role="alert"
          className="max-w-md w-full rounded-2xl border border-slate-800 bg-slate-900/90 p-8 text-center space-y-5 shadow-xl"
        >
          <h1 className="text-lg font-semibold">Application Error</h1>
          <p className="text-sm text-slate-400">
            KEYFLOWOS hit an unexpected error at the application shell. You can retry or reload the page.
          </p>
          <div className="flex flex-wrap gap-3 justify-center">
            <button
              type="button"
              onClick={reset}
              className="rounded-lg bg-orange-500 hover:bg-orange-600 text-white text-sm font-medium px-4 py-2.5 min-h-[44px] transition-colors"
            >
              Try Again
            </button>
            <button
              type="button"
              onClick={() => {
                window.location.assign(new URL("/", window.location.origin).href);
              }}
              className="rounded-lg border border-slate-700 hover:bg-slate-800 text-slate-200 text-sm font-medium px-4 py-2.5 min-h-[44px] inline-flex items-center transition-colors"
            >
              Return Home
            </button>
          </div>
        </div>
      </body>
    </html>
  );
}
