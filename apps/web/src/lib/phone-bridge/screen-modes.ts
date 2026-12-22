/**
 * Multi-Device Screen Modes across Phones, Tablets, Laptops/Desktops, and Smart Wall TVs.
 *
 * Allows one KEYFLOWOS account to run seamlessly as:
 *  - `phone_thumb`: 1-thumb mobile command & quick-capture layout
 *  - `tablet_pos`: Countertop POS / Kiosk check-in layout
 *  - `laptop_dual_screen`: Cashier screen paired with a second Customer-Facing Display window
 *  - `tv_kds_queue`: Fullscreen Kitchen Display Screen (KDS) or Waiting-Room Queue TV
 */

export type ScreenModeId =
  | "phone_thumb"
  | "tablet_pos"
  | "laptop_dual_screen"
  | "tv_kds_queue";

export interface ScreenModeSpec {
  readonly id: ScreenModeId;
  readonly label: string;
  readonly targetDevices: readonly string[];
  readonly keepScreenAwake: boolean;
  readonly supportsFullscreen: boolean;
  readonly recommendedMinWidthPx: number;
  readonly primaryPeripherals: readonly string[];
}

export const SCREEN_MODE_SPECS: readonly ScreenModeSpec[] = [
  {
    id: "phone_thumb",
    label: "Phone (1-Thumb Pocket OS)",
    targetDevices: ["iPhone", "Android Phone"],
    keepScreenAwake: false,
    supportsFullscreen: false,
    recommendedMinWidthPx: 320,
    primaryPeripherals: ["Camera OCR/QR", "LiveKit Voice", "Pocket BLE Printer", "NFC Tag", "WhatsApp"],
  },
  {
    id: "tablet_pos",
    label: "Tablet Counter POS / Kiosk",
    targetDevices: ["iPad", "Android Tablet"],
    keepScreenAwake: true,
    supportsFullscreen: true,
    recommendedMinWidthPx: 768,
    primaryPeripherals: ["USB-C / BT Barcode Scanner", "LAN/BLE Thermal Printer", "Cash Drawer", "Signature Pad"],
  },
  {
    id: "laptop_dual_screen",
    label: "Laptop / Desktop Dual-Screen Counter",
    targetDevices: ["MacBook", "Windows Laptop", "Desktop + Second Monitor"],
    keepScreenAwake: true,
    supportsFullscreen: true,
    recommendedMinWidthPx: 1024,
    primaryPeripherals: ["Second Monitor Customer QR Display", "WebUSB Printer", "USB Barcode Scanner", "Passkey/TouchID/Windows Hello"],
  },
  {
    id: "tv_kds_queue",
    label: "Smart Wall TV (Kitchen Display / Queue)",
    targetDevices: ["Smart TV Browser", "Chromecast / Android TV", "Wall Tablet"],
    keepScreenAwake: true,
    supportsFullscreen: true,
    recommendedMinWidthPx: 1280,
    primaryPeripherals: ["Live Order BroadcastChannel / WebSocket", "Audible New-Order Chime", "Auto-WakeLock"],
  },
] as const;

export function recommendScreenMode(viewportWidthPx: number, isTvUserAgent = false): ScreenModeSpec {
  if (isTvUserAgent) return SCREEN_MODE_SPECS[3];
  if (viewportWidthPx < 768) return SCREEN_MODE_SPECS[0];
  if (viewportWidthPx < 1024) return SCREEN_MODE_SPECS[1];
  return SCREEN_MODE_SPECS[2];
}

export async function toggleElementFullscreen(el?: HTMLElement | null): Promise<boolean> {
  if (typeof document === "undefined") return false;
  try {
    if (document.fullscreenElement) {
      await document.exitFullscreen();
      return false;
    }
    const target = el ?? document.documentElement;
    if (typeof target.requestFullscreen === "function") {
      await target.requestFullscreen();
      return true;
    }
  } catch (__nfErr) { console.warn(`[screen-modes] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));
    // Fullscreen denied or unsupported
  }
  return false;
}
