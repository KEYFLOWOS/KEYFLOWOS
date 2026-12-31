"use client";

import dynamic from "next/dynamic";
import { KeyHologramEntity } from "@/components/ui/key-hologram-entity";
import { Safe3DBoundary } from "@/components/ui/safe-3d-boundary";
import type { KeyHologram3DProps } from "@/components/ui/key-hologram-3d";

/**
 * Lazy-loaded Game-Engine 3D/4D KEY Spirit Orb (`ssr: false`).
 *
 * Renders our zero-dep 4D Canvas `KeyHologramEntity` immediately for instant
 * first paint (zero LCP hit, jsdom/SSR safe), then seamlessly upgrades to the
 * full Three.js + React Three Fiber + HDR Bloom interactive 3D/4D Spirit Orb.
 */
const DynamicKeyHologram3D = dynamic(
  () => import("@/components/ui/key-hologram-3d").then((m) => m.KeyHologram3D),
  {
    ssr: false,
    loading: () => <KeyHologramEntity size={180} state="idle" mood="amber" interactive={false} />,
  },
);

export function KeyHologram3DLazy(props: KeyHologram3DProps) {
  const fallback = (
    <KeyHologramEntity
      size={props.size ?? 180}
      state={props.state ?? "idle"}
      mood={props.mood ?? "amber"}
      interactive={false}
      className={props.className}
    />
  );

  if (typeof navigator !== "undefined" && /jsdom/i.test(navigator.userAgent)) {
    return fallback;
  }
  return (
    <Safe3DBoundary fallback={fallback}>
      <DynamicKeyHologram3D {...props} />
    </Safe3DBoundary>
  );
}
