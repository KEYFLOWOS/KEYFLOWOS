import { Suspense } from "react";
import { LaunchOsShell } from "@/components/launch-os/launch-os-shell";

export default function LaunchOsPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-[60dvh] flex items-center justify-center text-xs font-mono text-white/50">
          Loading Launch OS…
        </div>
      }
    >
      <LaunchOsShell />
    </Suspense>
  );
}
