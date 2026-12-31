"use client";

import { Lock } from "lucide-react";
import { useServedOverHttps } from "@/lib/use-served-over-https";

/**
 * P238 (D-303): renders "SSL Encrypted" strictly when the browser loaded the page over HTTPS.
 */
export function HttpsTrustBadge() {
  const servedOverHttps = useServedOverHttps();
  if (!servedOverHttps) return null;

  return (
    <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border border-white/[0.08] bg-white/[0.025] text-xs sm:text-sm text-[hsl(30_12%_68%)] backdrop-blur-md">
      <Lock className="w-3.5 h-3.5 text-[hsl(24_95%_55%)]" aria-hidden="true" />
      SSL Encrypted
    </div>
  );
}
