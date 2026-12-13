/**
 * Unified PhoneBridge deterministic core for KEYFLOWOS (@keyflow/shared).
 *
 * Covers all 32 smartphone hardware & external-connection capabilities with:
 *  - canonical capability registry (PWA Today vs Capacitor Shell vs Partner Rail)
 *  - deterministic Caribbean bank-transfer slip parser (Republic, FCB, Scotiabank, RBC, JMMB, WiPay)
 *  - deterministic ESC/POS 58mm/80mm thermal receipt & kitchen ticket byte encoder (+ cash drawer kick)
 *  - deterministic field navigation, ETA messaging, Haversine stop sorting, NFC counter stand URLs
 *  - deterministic vCard (.vcf) parser for 2-tap phonebook imports
 *
 * Zero DOM dependencies: safe to import from both apps/web and apps/server.
 */

export type PhoneCapabilityLayer =
  | "hardware"
  | "wifi_lan"
  | "bluetooth_usb_nfc"
  | "cellular_messaging"
  | "os_bridges"
  | "payments_iot_cloud";

export type PhoneRuntimeTier = "pwa_today" | "capacitor_shell" | "partner_rail";

export interface PhoneCapabilitySpec {
  readonly number: number;
  readonly id: string;
  readonly label: string;
  readonly layer: PhoneCapabilityLayer;
  readonly runtimeTier: PhoneRuntimeTier;
  readonly deterministicFirst: boolean;
}

/** Canonical inventory of all 32 smartphone hardware & external connection capabilities. */
export const PHONE_CAPABILITY_SPECS: readonly PhoneCapabilitySpec[] = [
  { number: 1, id: "rear_camera", label: "Rear Multi-Lens Camera", layer: "hardware", runtimeTier: "pwa_today", deterministicFirst: true },
  { number: 2, id: "front_camera", label: "Front Selfie Camera", layer: "hardware", runtimeTier: "pwa_today", deterministicFirst: true },
  { number: 3, id: "camera_torch", label: "Camera Flash / LED Torch", layer: "hardware", runtimeTier: "pwa_today", deterministicFirst: true },
  { number: 4, id: "lidar_depth", label: "LiDAR / AR Depth Sensor", layer: "hardware", runtimeTier: "capacitor_shell", deterministicFirst: true },
  { number: 5, id: "microphone_array", label: "Microphone Array (Voice)", layer: "hardware", runtimeTier: "pwa_today", deterministicFirst: false },
  { number: 6, id: "speakers_audio", label: "Speakers & Web Audio Chimes", layer: "hardware", runtimeTier: "pwa_today", deterministicFirst: true },
  { number: 7, id: "touch_signature", label: "Touchscreen Gestures & Signature", layer: "hardware", runtimeTier: "pwa_today", deterministicFirst: true },
  { number: 8, id: "haptics_motor", label: "Haptic Engine / Vibration", layer: "hardware", runtimeTier: "pwa_today", deterministicFirst: true },
  { number: 9, id: "biometrics_passkey", label: "FaceID / Fingerprint Passkeys", layer: "hardware", runtimeTier: "pwa_today", deterministicFirst: true },
  { number: 10, id: "gps_gnss", label: "GPS / GNSS Location & Mileage", layer: "hardware", runtimeTier: "pwa_today", deterministicFirst: true },
  { number: 11, id: "imu_motion", label: "IMU Accelerometer & Gyroscope", layer: "hardware", runtimeTier: "pwa_today", deterministicFirst: true },
  { number: 12, id: "display_wakelock", label: "Display WakeLock & QR Brightness", layer: "hardware", runtimeTier: "pwa_today", deterministicFirst: true },
  { number: 13, id: "nfc_chip", label: "NFC Tags & Tap-to-Pay", layer: "bluetooth_usb_nfc", runtimeTier: "partner_rail", deterministicFirst: true },
  { number: 14, id: "battery_thermal", label: "Battery & Thermal Guard", layer: "hardware", runtimeTier: "pwa_today", deterministicFirst: true },
  { number: 15, id: "local_storage_outbox", label: "Dexie Offline Outbox Storage", layer: "hardware", runtimeTier: "pwa_today", deterministicFirst: true },
  { number: 16, id: "on_device_wasm_gpu", label: "On-Device WASM / Canvas Compute", layer: "hardware", runtimeTier: "pwa_today", deterministicFirst: true },
  { number: 17, id: "cellular_missed_call", label: "Cellular / SMS / Missed-Call Hook", layer: "cellular_messaging", runtimeTier: "partner_rail", deterministicFirst: true },
  { number: 18, id: "usb_c_otg_hid", label: "USB-C / OTG Wired Peripherals", layer: "bluetooth_usb_nfc", runtimeTier: "pwa_today", deterministicFirst: true },
  { number: 19, id: "wifi_lan_printer", label: "Wi-Fi LAN ESC/POS & Captive Portal", layer: "wifi_lan", runtimeTier: "capacitor_shell", deterministicFirst: true },
  { number: 20, id: "wifi_p2p_uwb", label: "Local Wi-Fi P2P / KDS Sync", layer: "wifi_lan", runtimeTier: "capacitor_shell", deterministicFirst: true },
  { number: 21, id: "bluetooth_ble", label: "Bluetooth / BLE Printers & Sensors", layer: "bluetooth_usb_nfc", runtimeTier: "capacitor_shell", deterministicFirst: true },
  { number: 22, id: "wearables_watch", label: "Smartwatch Actionable Alerts", layer: "os_bridges", runtimeTier: "pwa_today", deterministicFirst: true },
  { number: 23, id: "car_infotainment", label: "CarPlay / Android Auto / BT Audio", layer: "os_bridges", runtimeTier: "capacitor_shell", deterministicFirst: true },
  { number: 24, id: "whatsapp_messaging", label: "WhatsApp Deep Links & Cloud API", layer: "cellular_messaging", runtimeTier: "pwa_today", deterministicFirst: true },
  { number: 25, id: "social_commerce", label: "Instagram / TikTok / Meta Share", layer: "payments_iot_cloud", runtimeTier: "pwa_today", deterministicFirst: true },
  { number: 26, id: "contacts_calendar", label: "Native Contacts & Calendar Sync", layer: "os_bridges", runtimeTier: "capacitor_shell", deterministicFirst: true },
  { number: 27, id: "maps_navigation", label: "Google Maps / Waze Routing", layer: "payments_iot_cloud", runtimeTier: "pwa_today", deterministicFirst: true },
  { number: 28, id: "banking_payments", label: "Caribbean Bank Slips, WiPay & QR", layer: "payments_iot_cloud", runtimeTier: "pwa_today", deterministicFirst: true },
  { number: 29, id: "gallery_files_drive", label: "Gallery, Files & Cloud Drives", layer: "os_bridges", runtimeTier: "pwa_today", deterministicFirst: true },
  { number: 30, id: "email_pdf_excel", label: "Email, PDF & Accountant Packs", layer: "payments_iot_cloud", runtimeTier: "pwa_today", deterministicFirst: true },
  { number: 31, id: "os_shortcuts_widgets", label: "OS Share Sheet, Shortcuts & Widgets", layer: "os_bridges", runtimeTier: "capacitor_shell", deterministicFirst: true },
  { number: 32, id: "shop_iot_locks", label: "Shop IoT, Smart Locks & Drawers", layer: "payments_iot_cloud", runtimeTier: "partner_rail", deterministicFirst: true },
] as const;

export const PHONE_CAPABILITY_IDS = PHONE_CAPABILITY_SPECS.map((c) => c.id);

// ---------------------------------------------------------------------------
// 1. Deterministic Caribbean Bank-Transfer Slip Parser
// ---------------------------------------------------------------------------

export interface ParsedBankTransferSlip {
  readonly bank: string | null;
  readonly amount: number | null;
  readonly currency: string;
  readonly reference: string | null;
  readonly dateText: string | null;
  readonly confidence: "high" | "medium" | "low";
  readonly rawText: string;
}

const BANK_MATCHERS: ReadonlyArray<{ name: string; pattern: RegExp }> = [
  { name: "Republic Bank", pattern: /\brepublic\s*bank\b|\brbl\b|\brepubliconline\b/i },
  { name: "First Citizens (FCB)", pattern: /\bfirst\s*citizens\b|\bfcb\b/i },
  { name: "Scotiabank", pattern: /\bscotia(?:bank)?\b|\bbns\b/i },
  { name: "RBC Royal Bank", pattern: /\brbc\b|\broyal\s*bank\b/i },
  { name: "JMMB Bank", pattern: /\bjmmb\b/i },
  { name: "WiPay", pattern: /\bwipay\b/i },
  { name: "PayPal", pattern: /\bpaypal\b/i },
  { name: "Linx", pattern: /\blinx\b/i },
];

export function parseBankTransferSlip(rawText: string): ParsedBankTransferSlip {
  const cleaned = rawText.trim().slice(0, 4000);
  let bank: string | null = null;
  for (const entry of BANK_MATCHERS) {
    if (entry.pattern.test(cleaned)) {
      bank = entry.name;
      break;
    }
  }

  let currency = "TTD";
  const curMatch = cleaned.match(/\b(TTD|USD|JMD|BBD|XCD|GYD|CAD|GBP|EUR)\b/i);
  if (curMatch) {
    currency = curMatch[1].toUpperCase();
  } else if (/\bUS\$/i.test(cleaned)) {
    currency = "USD";
  } else if (/\bTT\$/i.test(cleaned)) {
    currency = "TTD";
  }

  let amount: number | null = null;
  const amountPatterns: readonly RegExp[] = [
    /\b(?:amount|total|paid|transferred|transfer)\b[:\-\s]{0,6}(?:TTD|USD|TT\$|US\$|\$)?\s{0,3}([0-9]{1,3}(?:,[0-9]{3}){0,4}(?:\.[0-9]{1,2})|[0-9]{1,12}(?:\.[0-9]{1,2})?)/i,
    /(?:TTD|USD|JMD|BBD|TT\$|US\$|\$)\s{0,3}([0-9]{1,3}(?:,[0-9]{3}){0,4}(?:\.[0-9]{1,2})|[0-9]{1,12}(?:\.[0-9]{1,2})?)/i,
  ];
  for (const pattern of amountPatterns) {
    const match = cleaned.match(pattern);
    if (match?.[1]) {
      const parsed = Number(match[1].replace(/,/g, ""));
      if (Number.isFinite(parsed) && parsed > 0) {
        amount = parsed;
        break;
      }
    }
  }

  let reference: string | null = null;
  const refPatterns: readonly RegExp[] = [
    /\b(?:ref(?:erence)?|confirmation|trans(?:action)?|trace|receipt)\b(?:[\s]{1,2}(?:no\.?|number|id))?[:#\-\s]{1,6}(?=[A-Z0-9\-]{0,28}\d)([A-Z0-9][A-Z0-9\-]{3,28})\b/i,
    /\b((?:RBL|FCB|BNS|RBC|JMMB|WP|TXN|REF)[A-Z0-9\-]{0,20}\d[A-Z0-9\-]{2,20})\b/i,
  ];
  for (const pattern of refPatterns) {
    const match = cleaned.match(pattern);
    if (match?.[1]) {
      reference = match[1].toUpperCase();
      break;
    }
  }

  let dateText: string | null = null;
  const dateMatch = cleaned.match(
    /\b(\d{4}-\d{2}-\d{2}|\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2},?\s+\d{4})\b/i,
  );
  if (dateMatch?.[1]) {
    dateText = dateMatch[1];
  }

  const hits = (bank ? 1 : 0) + (amount !== null ? 1 : 0) + (reference ? 1 : 0);
  const confidence: ParsedBankTransferSlip["confidence"] =
    hits === 3 ? "high" : hits === 2 ? "medium" : "low";

  return {
    bank,
    amount,
    currency,
    reference,
    dateText,
    confidence,
    rawText: cleaned,
  };
}

// ---------------------------------------------------------------------------
// 2. Deterministic ESC/POS Thermal Receipt & Kitchen Ticket Byte Encoder
// ---------------------------------------------------------------------------

export interface EscPosReceiptItem {
  readonly name: string;
  readonly quantity: number;
  readonly lineTotal: number;
}

export interface EscPosReceiptDocument {
  readonly businessName: string;
  readonly orderNumber: string;
  readonly dateLabel: string;
  readonly currency: string;
  readonly items: readonly EscPosReceiptItem[];
  readonly subtotal: number;
  readonly tax?: number;
  readonly total: number;
  readonly paymentMethod?: string;
  readonly footerNote?: string;
}

export interface EscPosEncodeOptions {
  /** Paper column width: 32 for 58mm pocket printers, 48 for 80mm counter printers. */
  readonly columns?: 32 | 48;
  /** Append RJ11 cash drawer pulse (ESC p 0 25 250). */
  readonly kickCashDrawer?: boolean;
  /** Append partial paper cut command (GS V 66 0). */
  readonly cutPaper?: boolean;
}

function asciiBytes(text: string): number[] {
  const out: number[] = [];
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    out.push(code >= 32 && code <= 126 ? code : code === 10 ? 10 : 63);
  }
  return out;
}

function padTwoCol(left: string, right: string, width: number): string {
  const maxLeft = Math.max(1, width - right.length - 1);
  const clippedLeft = left.length > maxLeft ? left.slice(0, maxLeft) : left;
  const spaces = Math.max(1, width - clippedLeft.length - right.length);
  return `${clippedLeft}${" ".repeat(spaces)}${right}`;
}

export function encodeEscPosReceipt(
  doc: EscPosReceiptDocument,
  options: EscPosEncodeOptions = {},
): Uint8Array {
  const width = options.columns ?? 32;
  const rule = "-".repeat(width);
  const bytes: number[] = [];

  // ESC @ (Initialize printer)
  bytes.push(0x1b, 0x40);
  // ESC a 1 (Center) + ESC E 1 (Bold on)
  bytes.push(0x1b, 0x61, 0x01, 0x1b, 0x45, 0x01);
  bytes.push(...asciiBytes(`${doc.businessName.slice(0, width)}\n`));
  // Bold off
  bytes.push(0x1b, 0x45, 0x00);
  bytes.push(...asciiBytes(`#${doc.orderNumber}  ${doc.dateLabel}\n`));
  // ESC a 0 (Left align)
  bytes.push(0x1b, 0x61, 0x00);
  bytes.push(...asciiBytes(`${rule}\n`));

  for (const item of doc.items) {
    const label = `${item.quantity}x ${item.name}`;
    const price = `${doc.currency} ${item.lineTotal.toFixed(2)}`;
    bytes.push(...asciiBytes(`${padTwoCol(label, price, width)}\n`));
  }

  bytes.push(...asciiBytes(`${rule}\n`));
  bytes.push(...asciiBytes(`${padTwoCol("Subtotal", `${doc.currency} ${doc.subtotal.toFixed(2)}`, width)}\n`));
  if (doc.tax && doc.tax > 0) {
    bytes.push(...asciiBytes(`${padTwoCol("Tax", `${doc.currency} ${doc.tax.toFixed(2)}`, width)}\n`));
  }
  // Bold total
  bytes.push(0x1b, 0x45, 0x01);
  bytes.push(...asciiBytes(`${padTwoCol("TOTAL", `${doc.currency} ${doc.total.toFixed(2)}`, width)}\n`));
  bytes.push(0x1b, 0x45, 0x00);

  if (doc.paymentMethod) {
    bytes.push(...asciiBytes(`${padTwoCol("Paid via", doc.paymentMethod, width)}\n`));
  }

  bytes.push(...asciiBytes(`${rule}\n`));
  bytes.push(0x1b, 0x61, 0x01);
  bytes.push(...asciiBytes(`${(doc.footerNote ?? "Thank you for your business!").slice(0, width)}\n\n\n`));

  if (options.kickCashDrawer) {
    // ESC p 0 25 250 (open cash drawer pin 2)
    bytes.push(0x1b, 0x70, 0x00, 0x19, 0xfa);
  }
  if (options.cutPaper !== false) {
    // GS V 66 0 (feed and partial cut)
    bytes.push(0x1d, 0x56, 0x42, 0x00);
  }

  return new Uint8Array(bytes);
}

// ---------------------------------------------------------------------------
// 3. Deterministic Field Navigation, Stop Sorting & NFC Tag URLs
// ---------------------------------------------------------------------------

export interface GeoPoint {
  readonly lat: number;
  readonly lng: number;
}

export function buildNavigationUrl(
  destination: string | GeoPoint,
  provider: "google" | "waze" | "apple" = "google",
): string {
  const query =
    typeof destination === "string"
      ? encodeURIComponent(destination.trim())
      : `${destination.lat},${destination.lng}`;

  if (provider === "waze") {
    return typeof destination === "string"
      ? `https://waze.com/ul?q=${query}&navigate=yes`
      : `https://waze.com/ul?ll=${destination.lat},${destination.lng}&navigate=yes`;
  }
  if (provider === "apple") {
    return `https://maps.apple.com/?daddr=${query}`;
  }
  return `https://www.google.com/maps/dir/?api=1&destination=${query}`;
}

export function buildOnMyWayMessage(input: {
  readonly businessName?: string | null;
  readonly customerName?: string | null;
  readonly etaMinutes?: number | null;
  readonly serviceName?: string | null;
}): string {
  const greeting = input.customerName?.trim() ? `Hi ${input.customerName.trim()}, ` : "Hi! ";
  const from = input.businessName?.trim() ? `this is ${input.businessName.trim()}. ` : "";
  const service = input.serviceName?.trim() ? `for your ${input.serviceName.trim()} ` : "";
  const eta =
    input.etaMinutes && input.etaMinutes > 0
      ? `I am on my way ${service}and should arrive in about ${Math.round(input.etaMinutes)} minutes.`
      : `I am on my way ${service}now.`;
  return `${greeting}${from}${eta}`;
}

export function haversineDistanceKm(a: GeoPoint, b: GeoPoint): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

export function sortStopsNearestFirst<T extends { readonly location: GeoPoint }>(
  origin: GeoPoint,
  stops: readonly T[],
): T[] {
  const remaining = [...stops];
  const ordered: T[] = [];
  let cursor = origin;
  while (remaining.length > 0) {
    let bestIdx = 0;
    let bestDist = haversineDistanceKm(cursor, remaining[0].location);
    for (let i = 1; i < remaining.length; i++) {
      const dist = haversineDistanceKm(cursor, remaining[i].location);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    }
    const [next] = remaining.splice(bestIdx, 1);
    ordered.push(next);
    cursor = next.location;
  }
  return ordered;
}

export function buildNfcCounterTagUrl(
  originUrl: string,
  businessSlug: string,
  placement = "counter",
): string {
  let base = originUrl.trim();
  while (base.endsWith("/")) {
    base = base.slice(0, -1);
  }
  const slug = encodeURIComponent(businessSlug.trim());
  const src = encodeURIComponent(`nfc_${placement.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, "_") || "counter"}`);
  return `${base}/book/${slug}?source=${src}`;
}

// ---------------------------------------------------------------------------
// 4. Deterministic vCard (.vcf) Parser for Phonebook Import
// ---------------------------------------------------------------------------

export interface ParsedVCardContact {
  readonly firstName: string;
  readonly lastName: string;
  readonly phone: string | null;
  readonly email: string | null;
  readonly companyName: string | null;
}

export function parseVCard(rawVcf: string): ParsedVCardContact[] {
  const cards = rawVcf.split(/END:VCARD/i);
  const contacts: ParsedVCardContact[] = [];

  for (const card of cards) {
    if (!/BEGIN:VCARD/i.test(card)) continue;
    const lines = card.split(/\r?\n/);
    let firstName = "";
    let lastName = "";
    let fullName = "";
    let phone: string | null = null;
    let email: string | null = null;
    let companyName: string | null = null;

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) continue;
      const sep = line.indexOf(":");
      if (sep <= 0) continue;
      const key = line.slice(0, sep).toUpperCase().split(";")[0];
      const val = line.slice(sep + 1).trim();
      if (!val) continue;

      if (key === "N") {
        const parts = val.split(";");
        lastName = (parts[0] ?? "").trim();
        firstName = (parts[1] ?? "").trim();
      } else if (key === "FN") {
        fullName = val;
      } else if (key === "TEL" && !phone) {
        phone = val;
      } else if (key === "EMAIL" && !email) {
        email = val;
      } else if (key === "ORG" && !companyName) {
        companyName = val.split(";")[0]?.trim() || null;
      }
    }

    if (!firstName && fullName) {
      const parts = fullName.split(/\s+/);
      firstName = parts[0] ?? "";
      lastName = parts.slice(1).join(" ");
    }

    if (firstName || phone || email) {
      contacts.push({
        firstName: firstName || phone || email || "Contact",
        lastName,
        phone,
        email,
        companyName,
      });
    }
  }

  return contacts;
}
