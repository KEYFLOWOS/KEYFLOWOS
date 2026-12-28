"use client";

import dynamic from "next/dynamic";
import { Safe3DBoundary } from "@/components/ui/safe-3d-boundary";
import type { KeyCapacityConstellation3DProps } from "@/components/key/key-capacity-constellation-3d";

const DynamicConstellation = dynamic(
  () =>
    import("@/components/key/key-capacity-constellation-3d").then(
      (mod) => mod.KeyCapacityConstellation3D,
    ),
  {
    ssr: false,
    loading: () => (
      <div className="fixed inset-0 z-[var(--kf-z-tour)] flex items-center justify-center bg-[hsl(20_14%_3%/0.96)] text-xs font-mono text-[hsl(24_95%_66%)]">
        Initializing KEY 360° Star-Sphere...
      </div>
    ),
  },
);

export function KeyCapacityConstellationLazy(props: KeyCapacityConstellation3DProps) {
  return (
    <Safe3DBoundary
      fallback={
        <div className="fixed inset-0 z-[var(--kf-z-tour)] flex flex-col items-center justify-center gap-3 bg-[hsl(20_14%_3%/0.96)] p-6 text-center text-xs text-white">
          <p className="font-mono text-[hsl(24_95%_66%)]">3D WebGL context unavailable — switched safely.</p>
          {props.onClose && (
            <button
              type="button"
              onClick={props.onClose}
              className="rounded-xl border border-white/15 bg-white/10 px-4 py-2 text-xs font-semibold text-white"
            >
              Return to Workspace
            </button>
          )}
        </div>
      }
    >
      <DynamicConstellation {...props} />
    </Safe3DBoundary>
  );
}
