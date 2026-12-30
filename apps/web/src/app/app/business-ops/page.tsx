import { Suspense } from "react";
import { BusinessOpsShell } from "@/components/business-ops/business-ops-shell";

export default function BusinessOpsPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-[60dvh] flex items-center justify-center text-xs font-mono text-white/50">
          Loading Business Ops…
        </div>
      }
    >
      <BusinessOpsShell />
    </Suspense>
  );
}
