"use client";

import { useEffect } from "react";
import { useUiPreferences } from "@/lib/ui-preferences/ui-presentation-store";
import {
  KEY_EMBODIMENT_APPLY_EVENT,
  applyMetaphysicalEmbodimentPlan,
  compileKeySelfEmbodimentDirective,
  listEmbodimentSnapshots,
  rollbackEmbodimentSnapshot,
  type EmbodimentActor,
  type MetaphysicalEmbodimentPlan,
} from "@/lib/key-avatar/key-self-embodiment";
import { readKeyAvatarConfig } from "@/lib/key-avatar/key-avatar-config";
import { readUiPreferences } from "@/lib/ui-preferences/ui-presentation-store";
import { useKeyMeshSync } from "@/lib/key-mesh/use-key-mesh-sync";

interface KeyflowEmbodimentRuntimeHandle {
  compile: (directive: string, actor?: EmbodimentActor) => MetaphysicalEmbodimentPlan;
  apply: (directive: string, actor?: EmbodimentActor) => ReturnType<typeof applyMetaphysicalEmbodimentPlan>;
  rollback: (snapshotId: string) => boolean;
  snapshots: () => ReturnType<typeof listEmbodimentSnapshots>;
}

declare global {
  interface Window {
    __KEYFLOW_EMBODIMENT__?: KeyflowEmbodimentRuntimeHandle;
  }
}

/**
 * OS-Wide Live UI Presentation & KEY Self-Embodiment Bridge.
 *
 * Syncs `UiPresentationPreferences` to `<html>` data attributes & CSS tokens
 * globally across KEYFLOWOS, and listens for `kf:key-embodiment-apply` events
 * so KEY (via Chat, Voice, Studio, or Autonomy) can reshape its own 3D avatar
 * and the entire OS UI in real time with constitutional validation & rollback.
 */
export function UiPresentationBridge() {
  const ui = useUiPreferences();
  useKeyMeshSync();

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.kfNavMode = ui.navigationMode;
    root.dataset.kfPresence = ui.avatarPresence;
    root.dataset.kfSymbolic = ui.symbolicStyle;
    root.dataset.kfAtmosphere = ui.surfaceAtmosphere;
    root.dataset.kfDensity = ui.density;
    root.dataset.kfRadius = ui.cornerRadius;
    root.dataset.kfFocus = ui.constellationFocus;

    root.style.setProperty("--kf-ui-accent-primary", ui.accentPrimary);
    root.style.setProperty("--kf-ui-accent-secondary", ui.accentSecondary);
    root.style.setProperty("--kf-ui-glass-blur", `${ui.glassBlur}px`);
  }, [ui]);

  useEffect(() => {
    const handleApplyEvent = (e: Event) => {
      const detail = (
        e as CustomEvent<{
          directive?: string;
          actor?: EmbodimentActor;
          plan?: MetaphysicalEmbodimentPlan;
        }>
      ).detail;
      if (!detail) return;
      const plan =
        detail.plan ??
        (detail.directive
          ? compileKeySelfEmbodimentDirective(
              detail.directive,
              readKeyAvatarConfig(),
              readUiPreferences(),
              detail.actor ?? "key",
            )
          : null);
      if (plan) {
        applyMetaphysicalEmbodimentPlan(plan);
      }
    };

    window.addEventListener(KEY_EMBODIMENT_APPLY_EVENT, handleApplyEvent);
    window.__KEYFLOW_EMBODIMENT__ = {
      compile: (directive, actor = "key") =>
        compileKeySelfEmbodimentDirective(
          directive,
          loadKeyAvatarConfig(),
          readUiPreferences(),
          actor,
        ),
      apply: (directive, actor = "key") => {
        const plan = compileKeySelfEmbodimentDirective(
          directive,
          loadKeyAvatarConfig(),
          readUiPreferences(),
          actor,
        );
        return applyMetaphysicalEmbodimentPlan(plan);
      },
      rollback: rollbackEmbodimentSnapshot,
      snapshots: listEmbodimentSnapshots,
    };

    return () => {
      window.removeEventListener(KEY_EMBODIMENT_APPLY_EVENT, handleApplyEvent);
      delete window.__KEYFLOW_EMBODIMENT__;
    };
  }, []);

  return null;
}
