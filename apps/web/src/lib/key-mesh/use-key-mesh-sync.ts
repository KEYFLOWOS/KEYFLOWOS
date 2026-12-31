"use client";

import { useEffect, useRef } from "react";
import {
  mergeKeyAvatarConfig,
  readKeyAvatarConfig,
  saveKeyAvatarConfig,
  type KeyAvatarConfig,
} from "@/lib/key-avatar/key-avatar-config";
import {
  normalizeUiPreferences,
  readUiPreferences,
  saveUiPreferences,
  type UiPresentationPreferences,
} from "@/lib/ui-preferences/ui-presentation-store";
import type { MeshBusEvent, MeshDeviceKind } from "./server-mesh-bus";

const DEVICE_ID_KEY = "kf.mesh-device-id.v1";

export function getOrCreateMeshDeviceId(): string {
  if (typeof window === "undefined") return "ssr";
  try {
    const existing = window.localStorage.getItem(DEVICE_ID_KEY);
    if (existing) return existing;
    const isMobile = window.innerWidth < 768 || /Android|iPhone|iPad/i.test(navigator.userAgent);
    const id = `${isMobile ? "phone" : "laptop"}-${Math.random().toString(36).slice(2, 8)}`;
    window.localStorage.setItem(DEVICE_ID_KEY, id);
    return id;
  } catch {
    return `dev-${Math.random().toString(36).slice(2, 8)}`;
  }
}

function detectDeviceMeta(): { name: string; kind: MeshDeviceKind; sensors: string[]; viewport: string } {
  if (typeof window === "undefined") {
    return { name: "Server", kind: "cloud", sensors: [], viewport: "0x0" };
  }
  const ua = navigator.userAgent;
  const isPhone = /Android.*Mobile|iPhone/i.test(ua) || window.innerWidth < 640;
  const isTablet = /iPad|Android(?!.*Mobile)/i.test(ua);
  const kind: MeshDeviceKind = isPhone ? "phone" : isTablet ? "tablet" : "laptop";
  const name = isPhone
    ? /Samsung|SM-/i.test(ua)
      ? "Samsung Phone"
      : /iPhone/i.test(ua)
        ? "iPhone"
        : "Mobile Phone"
    : isTablet
      ? "Tablet"
      : "Desktop / Laptop";

  const sensors: string[] = [];
  if ("ontouchstart" in window || navigator.maxTouchPoints > 0) sensors.push("touch");
  if ("vibrate" in navigator) sensors.push("haptics");
  if (navigator.mediaDevices) sensors.push("voice");
  sensors.push("webgl");

  return {
    name,
    kind,
    sensors,
    viewport: `${window.innerWidth}x${window.innerHeight}`,
  };
}

/**
 * Bidirectional Phone <-> Laptop Real-Time Mesh Sync Hook.
 * Mounted once in `UiPresentationBridge` so every connected device registers,
 * receives live SSE updates from other devices, and broadcasts local edits echo-safely.
 */
export function useKeyMeshSync() {
  const applyingRemoteRef = useRef(false);

  useEffect(() => {
    if (typeof window === "undefined" || typeof EventSource === "undefined") return;
    const pathname = window.location.pathname || "";
    const isSpatialMeshSurface =
      pathname.startsWith("/key-studio") ||
      pathname.startsWith("/key-constellation") ||
      pathname.startsWith("/founder-chamber");
    if (!isSpatialMeshSurface) return;
    const deviceId = getOrCreateMeshDeviceId();
    const meta = detectDeviceMeta();

    const registerHeartbeat = () => {
      void fetch("/api/key-mesh/devices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deviceId, ...meta }),
      }).catch(() => {
        // Offline-tolerant
      });
    };

    registerHeartbeat();
    const hbTimer = window.setInterval(registerHeartbeat, 45_000);

    const es = new EventSource("/api/key-mesh/stream");
    es.addEventListener("mesh", (e) => {
      try {
        const evt = JSON.parse((e as MessageEvent).data) as MeshBusEvent;
        if (!evt || evt.sourceDeviceId === deviceId) return;

        if (evt.type === "avatar-sync" && evt.payload?.avatar) {
          applyingRemoteRef.current = true;
          saveKeyAvatarConfig(
            mergeKeyAvatarConfig(evt.payload.avatar as Partial<KeyAvatarConfig>),
          );
          window.setTimeout(() => {
            applyingRemoteRef.current = false;
          }, 50);
        } else if (evt.type === "ui-sync" && evt.payload?.ui) {
          applyingRemoteRef.current = true;
          saveUiPreferences(
            normalizeUiPreferences(evt.payload.ui as Partial<UiPresentationPreferences>),
          );
          window.setTimeout(() => {
            applyingRemoteRef.current = false;
          }, 50);
        }
      } catch {
        // Ignore malformed SSE payload
      }
    });

    const pushLocalAvatar = () => {
      if (applyingRemoteRef.current) return;
      void fetch("/api/key-mesh/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceDeviceId: deviceId,
          avatar: readKeyAvatarConfig(),
        }),
      }).catch(() => {});
    };

    const pushLocalUi = () => {
      if (applyingRemoteRef.current) return;
      void fetch("/api/key-mesh/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceDeviceId: deviceId,
          ui: readUiPreferences(),
        }),
      }).catch(() => {});
    };

    window.addEventListener("kf:key-avatar-config", pushLocalAvatar);
    window.addEventListener("kf:ui-presentation-change", pushLocalUi);

    return () => {
      window.clearInterval(hbTimer);
      es.close();
      window.removeEventListener("kf:key-avatar-config", pushLocalAvatar);
      window.removeEventListener("kf:ui-presentation-change", pushLocalUi);
    };
  }, []);
}
