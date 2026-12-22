"use client";

import { useEffect, useRef } from "react";

export type DeviceFormFactor = "phone" | "tablet" | "desktop" | "tv_kiosk";

export interface DeviceCapabilityProfile {
  readonly formFactor: DeviceFormFactor;
  readonly capacitorNative: boolean;
  readonly camera: boolean;
  readonly barcodeDetector: boolean;
  readonly wakeLock: boolean;
  readonly webBluetooth: boolean;
  readonly webUsb: boolean;
  readonly webSerial: boolean;
  readonly webNfc: boolean;
  readonly webAuthn: boolean;
  readonly geolocation: boolean;
  readonly nativeShare: boolean;
  readonly broadcastChannel: boolean;
  readonly vibration: boolean;
}

/**
 * Inspects the current browser/device runtime across phones, tablets, laptops/desktops,
 * and smart kiosk/TV screens. Never throws in SSR or restricted browser contexts.
 */
export function detectDeviceProfile(): DeviceCapabilityProfile {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return {
      formFactor: "desktop",
      capacitorNative: false,
      camera: false,
      barcodeDetector: false,
      wakeLock: false,
      webBluetooth: false,
      webUsb: false,
      webSerial: false,
      webNfc: false,
      webAuthn: false,
      geolocation: false,
      nativeShare: false,
      broadcastChannel: false,
      vibration: false,
    };
  }

  const width = window.innerWidth || 1024;
  const ua = navigator.userAgent || "";
  const isTv = /smart-tv|smarttv|googletv|appletv|tizen|web0s|crkey/i.test(ua);
  const formFactor: DeviceFormFactor = isTv
    ? "tv_kiosk"
    : width < 768
      ? "phone"
      : width < 1024
        ? "tablet"
        : "desktop";

  const win = window as unknown as Record<string, unknown>;
  const nav = navigator as unknown as Record<string, unknown>;
  const cap = win.Capacitor as { isNativePlatform?: () => boolean } | undefined;

  return {
    formFactor,
    capacitorNative: Boolean(cap?.isNativePlatform?.()),
    camera: Boolean(navigator.mediaDevices?.getUserMedia),
    barcodeDetector: typeof win.BarcodeDetector === "function",
    wakeLock: Boolean(nav.wakeLock),
    webBluetooth: Boolean(nav.bluetooth),
    webUsb: Boolean(nav.usb),
    webSerial: Boolean(nav.serial),
    webNfc: typeof win.NDEFReader === "function",
    webAuthn: typeof win.PublicKeyCredential === "function",
    geolocation: Boolean(navigator.geolocation),
    nativeShare: typeof navigator.share === "function",
    broadcastChannel: typeof win.BroadcastChannel === "function",
    vibration: typeof navigator.vibrate === "function",
  };
}

/** Tactile confirmation across phones & tablets (safe no-op on desktop/iOS Safari). */
export function triggerHaptic(pattern: "light" | "medium" | "warning" = "light"): void {
  if (typeof navigator === "undefined" || typeof navigator.vibrate !== "function") return;
  try {
    if (pattern === "light") navigator.vibrate(12);
    else if (pattern === "medium") navigator.vibrate(25);
    else navigator.vibrate([30, 40, 30]);
  } catch (__nfErr) { console.warn(`[device-runtime] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));
    // Ignore blocked vibration calls
  }
}

/** Zero-latency POS audio cues via Web Audio API (works across phones, tablets, laptops & kiosk screens). */
export function playPosTone(kind: "scan" | "paid" | "error"): void {
  if (typeof window === "undefined") return;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return;

  try {
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    const now = ctx.currentTime;
    if (kind === "scan") {
      osc.frequency.setValueAtTime(1046, now);
      gain.gain.setValueAtTime(0.08, now);
      osc.start(now);
      osc.stop(now + 0.08);
    } else if (kind === "paid") {
      osc.frequency.setValueAtTime(880, now);
      osc.frequency.setValueAtTime(1318, now + 0.08);
      gain.gain.setValueAtTime(0.09, now);
      osc.start(now);
      osc.stop(now + 0.2);
    } else {
      osc.frequency.setValueAtTime(240, now);
      gain.gain.setValueAtTime(0.1, now);
      osc.start(now);
      osc.stop(now + 0.16);
    }
    osc.onended = () => {
      void ctx.close();
    };
  } catch (__nfErr) { console.warn(`[device-runtime] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));
    // Audio playback blocked before user gesture
  }
}

export interface WakeLockHandle {
  release: () => Promise<void>;
}

/** Keeps the screen awake during bright QR payment display, counter POS, or wall TV KDS. */
export async function requestScreenWakeLock(): Promise<WakeLockHandle | null> {
  if (typeof navigator === "undefined") return null;
  const nav = navigator as unknown as {
    wakeLock?: { request: (type: "screen") => Promise<{ release: () => Promise<void> }> };
  };
  if (!nav.wakeLock) return null;
  try {
    const sentinel = await nav.wakeLock.request("screen");
    return {
      release: async () => {
        try {
          await sentinel.release();
        } catch (__nfErr) { console.warn(`[device-runtime] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));
          // Already released
        }
      },
    };
  } catch (__nfErr) { console.warn(`[device-runtime] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));
    return null;
  }
}

/**
 * Listens for rapid keystroke bursts from wired USB-C or Bluetooth HID barcode scanners
 * across phones, tablets, and laptops without hijacking normal human typing.
 */
export function useHidBarcodeScanner(options: {
  enabled: boolean;
  onScan: (code: string) => void;
  maxInterKeyMs?: number;
  minLength?: number;
}): void {
  const { enabled, onScan, maxInterKeyMs = 55, minLength = 4 } = options;
  const onScanRef = useRef(onScan);
  useEffect(() => {
    onScanRef.current = onScan;
  }, [onScan]);

  useEffect(() => {
    if (!enabled || typeof window === "undefined") return;
    let buffer = "";
    let lastTs = 0;

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      // Never intercept while typing inside text inputs/textareas/selects
      if (tag === "input" || tag === "textarea" || tag === "select" || target?.isContentEditable) {
        return;
      }

      const now = e.timeStamp || Date.now();
      if (now - lastTs > maxInterKeyMs && buffer.length > 0) {
        buffer = "";
      }
      lastTs = now;

      if (e.key === "Enter") {
        const candidate = buffer.trim();
        buffer = "";
        if (candidate.length >= minLength) {
          e.preventDefault();
          onScanRef.current(candidate);
        }
        return;
      }

      if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        buffer += e.key;
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [enabled, maxInterKeyMs, minLength]);
}

// ---------------------------------------------------------------------------
// Dual-Screen / Multi-Tab Sync (Laptop Counter ↔ Customer Display / Kitchen TV)
// ---------------------------------------------------------------------------

export type DualScreenMessage =
  | {
      readonly type: "BASKET_UPDATE";
      readonly businessId: string;
      readonly items: ReadonlyArray<{ name: string; quantity: number; lineTotal: number }>;
      readonly currency: string;
      readonly total: number;
    }
  | {
      readonly type: "PAYMENT_QR";
      readonly businessId: string;
      readonly paymentUrl: string;
      readonly amount: number;
      readonly currency: string;
    }
  | {
      readonly type: "KITCHEN_ORDER";
      readonly businessId: string;
      readonly orderNumber: string;
      readonly items: ReadonlyArray<{ name: string; quantity: number }>;
    }
  | { readonly type: "CLEAR_DISPLAY"; readonly businessId: string };

export interface DualScreenChannel {
  publish: (message: DualScreenMessage) => void;
  subscribe: (handler: (message: DualScreenMessage) => void) => () => void;
  close: () => void;
}

export function createDualScreenChannel(channelName = "keyflowos-dual-screen"): DualScreenChannel {
  if (typeof window === "undefined" || typeof window.BroadcastChannel !== "function") {
    return {
      publish: () => {},
      subscribe: () => () => {},
      close: () => {},
    };
  }

  const channel = new window.BroadcastChannel(channelName);
  return {
    publish: (message) => {
      channel.postMessage(message);
    },
    subscribe: (handler) => {
      const listener = (event: MessageEvent<DualScreenMessage>) => {
        if (event.data && typeof event.data === "object" && "type" in event.data) {
          handler(event.data);
        }
      };
      channel.addEventListener("message", listener);
      return () => channel.removeEventListener("message", listener);
    },
    close: () => {
      channel.close();
    },
  };
}
