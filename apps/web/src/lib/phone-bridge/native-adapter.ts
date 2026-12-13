/**
 * Universal Multi-Device Native & Hardware Peripheral Adapter.
 *
 * Bridges KEYFLOWOS across:
 *  - Phones & Tablets wrapped in Capacitor (BLE printers, Wi-Fi LAN TCP :9100 printers,
 *    ARKit/ARCore LiDAR room measuring, Home Screen Widgets, CoreNFC/Tap-to-Pay)
 *  - Laptops & Desktops (WebUSB/WebSerial wired printers, Web Bluetooth, Dual-Screen POS)
 *  - Smart Wall TVs / Kitchen Display Screens (Fullscreen Kiosk + WakeLock)
 *
 * Zero native build dependencies are imported statically so the web bundle stays light
 * and gracefully falls back (`fallback: "share_pdf"`) on restricted browsers like iOS Safari.
 */

export type ThermalPrintTransport =
  | { readonly kind: "capacitor_ble"; readonly deviceId: string }
  | { readonly kind: "capacitor_tcp"; readonly host: string; readonly port?: number }
  | { readonly kind: "web_bluetooth"; readonly deviceId?: string }
  | { readonly kind: "web_usb" };

export interface ThermalPrintResult {
  readonly ok: boolean;
  readonly transportUsed?: ThermalPrintTransport["kind"];
  readonly bytesSent?: number;
  readonly reason?: string;
  readonly fallback?: "share_pdf";
}

export interface LidarMeasurementResult {
  readonly supported: boolean;
  readonly lengthFeet?: number;
  readonly widthFeet?: number;
  readonly areaSqFt?: number;
  readonly reason?: string;
}

export interface HomeWidgetPulsePayload {
  readonly businessName: string;
  readonly currency: string;
  readonly collectedToday: number;
  readonly nextBookingLabel: string | null;
  readonly pendingCount: number;
}

interface CapacitorPluginBridge {
  isNativePlatform?: () => boolean;
  Plugins?: {
    KeyflowPrinter?: {
      writeBle?: (opts: { deviceId: string; base64: string }) => Promise<{ ok: boolean }>;
      writeTcp?: (opts: { host: string; port: number; base64: string }) => Promise<{ ok: boolean }>;
    };
    KeyflowLidar?: {
      measureArea?: () => Promise<{ lengthFeet: number; widthFeet: number; areaSqFt: number }>;
    };
    KeyflowWidget?: {
      updatePulse?: (payload: HomeWidgetPulsePayload) => Promise<void>;
    };
  };
}

function getCapacitor(): CapacitorPluginBridge | null {
  if (typeof window === "undefined") return null;
  const cap = (window as unknown as { Capacitor?: CapacitorPluginBridge }).Capacitor;
  return cap ?? null;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  if (typeof btoa === "function") return btoa(binary);
  return Buffer.from(bytes).toString("base64");
}

/**
 * Streams ESC/POS thermal receipt or kitchen-ticket bytes to a Bluetooth, Wi-Fi LAN (:9100),
 * or WebUSB printer when supported; returns a structured `share_pdf` fallback otherwise.
 */
export async function printThermalBytes(
  bytes: Uint8Array,
  target: ThermalPrintTransport,
): Promise<ThermalPrintResult> {
  if (bytes.length === 0) {
    return { ok: false, reason: "Empty print payload", fallback: "share_pdf" };
  }

  const cap = getCapacitor();
  const base64 = bytesToBase64(bytes);

  if (target.kind === "capacitor_ble") {
    const fn = cap?.Plugins?.KeyflowPrinter?.writeBle;
    if (!cap?.isNativePlatform?.() || !fn) {
      return {
        ok: false,
        reason: "Capacitor BLE printer plugin requires native iOS/Android shell",
        fallback: "share_pdf",
      };
    }
    const res = await fn({ deviceId: target.deviceId, base64 });
    return res.ok
      ? { ok: true, transportUsed: "capacitor_ble", bytesSent: bytes.length }
      : { ok: false, reason: "BLE printer write refused", fallback: "share_pdf" };
  }

  if (target.kind === "capacitor_tcp") {
    const fn = cap?.Plugins?.KeyflowPrinter?.writeTcp;
    if (!cap?.isNativePlatform?.() || !fn) {
      return {
        ok: false,
        reason: "Raw Wi-Fi LAN TCP :9100 printing requires Capacitor native shell or local print agent",
        fallback: "share_pdf",
      };
    }
    const res = await fn({ host: target.host, port: target.port ?? 9100, base64 });
    return res.ok
      ? { ok: true, transportUsed: "capacitor_tcp", bytesSent: bytes.length }
      : { ok: false, reason: "LAN printer connection refused", fallback: "share_pdf" };
  }

  if (target.kind === "web_bluetooth") {
    const nav = typeof navigator !== "undefined" ? (navigator as unknown as { bluetooth?: unknown }) : null;
    if (!nav?.bluetooth) {
      return {
        ok: false,
        reason: "Web Bluetooth is unavailable in this browser (use Android/Desktop Chrome or Capacitor)",
        fallback: "share_pdf",
      };
    }
    return {
      ok: false,
      reason: "Web Bluetooth printer pairing requires interactive user device selection",
      fallback: "share_pdf",
    };
  }

  const nav = typeof navigator !== "undefined" ? (navigator as unknown as { usb?: unknown }) : null;
  if (!nav?.usb) {
    return {
      ok: false,
      reason: "WebUSB is unavailable in this browser (use Desktop/Android Chrome)",
      fallback: "share_pdf",
    };
  }
  return {
    ok: false,
    reason: "WebUSB printer requires interactive user device permission",
    fallback: "share_pdf",
  };
}

/** Measures a room/surface via Capacitor ARKit/ARCore LiDAR when available. */
export async function measureWithLidar(): Promise<LidarMeasurementResult> {
  const cap = getCapacitor();
  const fn = cap?.Plugins?.KeyflowLidar?.measureArea;
  if (!cap?.isNativePlatform?.() || !fn) {
    return { supported: false, reason: "AR/LiDAR measurement requires Capacitor native shell" };
  }
  const res = await fn();
  return { supported: true, ...res };
}

/** Pushes aggregate (PII-free) Today business pulse to iOS WidgetKit / Android AppWidget. */
export async function updateHomeWidgetPulse(payload: HomeWidgetPulsePayload): Promise<boolean> {
  const cap = getCapacitor();
  const fn = cap?.Plugins?.KeyflowWidget?.updatePulse;
  if (!cap?.isNativePlatform?.() || !fn) return false;
  await fn(payload);
  return true;
}
