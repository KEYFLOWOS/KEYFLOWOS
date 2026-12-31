import { Suspense } from "react";
import { CeoOpsShell } from "@/components/ceo-ops/ceo-ops-shell";

export default function CeoOpsPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-[60dvh] flex items-center justify-center text-xs font-mono text-white/50">
          Loading CEO Ops…
        </div>
      }
    >
      <CeoOpsShell />
    </Suspense>
  );
}
