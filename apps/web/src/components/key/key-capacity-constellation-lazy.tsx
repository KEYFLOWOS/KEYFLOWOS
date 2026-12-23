"use client";

import dynamic from "next/dynamic";
import type { KeyCapacityConstellation3DProps } from "@/components/key/key-capacity-constellation-3d";

const DynamicConstellation = dynamic(
  () =>
    import("@/components/key/key-capacity-constellation-3d").then(
      (mod) => mod.KeyCapacityConstellation3D,
    ),
  {
    ssr: false,
    loading: () => (
      <div className="fixed inset-0 z-[90] flex items-center justify-center bg-[hsl(20_14%_3%/0.96)] text-xs font-mono text-[hsl(24_95%_66%)]">
        Initializing KEY 360° Star-Sphere...
      </div>
    ),
  },
);

export function KeyCapacityConstellationLazy(props: KeyCapacityConstellation3DProps) {
  return <DynamicConstellation {...props} />;
}
