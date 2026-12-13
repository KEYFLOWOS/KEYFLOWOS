# Multi-Device & Capacitor Native Shell Runbook

This runbook documents how KEYFLOWOS runs one unified TypeScript/React codebase across **Phones (PWA + Capacitor iOS/Android)**, **Tablets (POS & Kiosk)**, **Laptops/Desktops (Dual-Screen Counter + WebUSB)**, and **Smart Wall TVs (KDS & Queue Boards)**.

## 1. Architecture Layers (Already Implemented)

| Wave | Module | Capabilities Covered |
|---|---|---|
| Wave 1 (`@keyflow/shared`) | `packages/shared/src/phone-bridge.ts` | 32-capability registry, Caribbean bank-transfer slip parser, ESC/POS 58mm/80mm thermal byte encoder (+ cash drawer kick `0x1B 0x70`), Maps/Waze/ETA URLs, Haversine stop sorting, NFC counter stand URLs, `.vcf` vCard parser |
| Wave 1 (PWA OS) | `apps/web/src/app/manifest.ts`, `apps/web/src/app/app/share-intake/page.tsx` | Home-screen long-press `shortcuts[]` + Android Web Share Target (`/app/share-intake`) |
| Wave 2 (Runtime & Offline) | `apps/web/src/lib/phone-bridge/device-runtime.ts`, `offline-outbox.ts`, `barcode-scanner-modal.tsx` | Form-factor/capability detector, USB/BT HID barcode scanner hook, live camera `BarcodeDetector` + torch, Web Audio POS chimes, Screen Wake Lock, BroadcastChannel dual-screen sync, idempotent `OfflineOutbox` |
| Wave 3 (Field Pro & Biometrics) | `signature-pad.tsx`, `field-dispatch-bar.tsx`, `biometric-guard.ts` | Finger/Stylus/Mouse `<SignaturePad />`, 1-tap Google Maps/Waze + WhatsApp ETA `<FieldDispatchBar />`, WebAuthn platform biometric check (FaceID / TouchID / Windows Hello), photo compression scaler |
| Wave 4 (Native & Screens) | `native-adapter.ts`, `screen-modes.ts` | Dynamic `window.Capacitor.Plugins` bridge for BLE & Wi-Fi LAN TCP `:9100` printers, ARKit/ARCore LiDAR, Home Widgets, and Phone/Tablet/Laptop/TV screen modes |

## 2. Wrapping `apps/web` in Capacitor (When Ready for App Store & Google Play)

> **Prerequisites (Owner-controlled):** Apple Developer Account ($99/yr), Google Play Developer Account ($25 one-time), and Step 7/8 production readiness (`D-239`/`D-240`).

```bash
# 1. Install Capacitor CLI & core in apps/web (or dedicated apps/mobile wrapper)
pnpm --filter web add @capacitor/core
pnpm --filter web add -D @capacitor/cli @capacitor/ios @capacitor/android

# 2. Initialize Capacitor pointing at the deployed/staged HTTPS URL or static export
npx cap init KEYFLOWOS com.keyflowos.app

# 3. Add native platforms
npx cap add ios
npx cap add android

# 4. Register native plugins consumed by apps/web/src/lib/phone-bridge/native-adapter.ts:
#    - KeyflowPrinter (BLE GATT ESC/POS + Wi-Fi LAN TCP :9100 socket)
#    - KeyflowLidar (ARKit / ARCore area measurement)
#    - KeyflowWidget (iOS WidgetKit / Android AppWidget aggregate Today pulse)
#    - Share Extension (iOS Share Sheet -> /app/share-intake)
#    - Background Geolocation & Push Action Buttons
```

## 3. Laptop Dual-Screen & Smart Wall TV Setup (Zero App Store Required)

- **Laptop Dual-Screen Counter POS:** Open `/app/commerce/quick-sale` on the cashier screen and a second browser window on the customer-facing monitor; `createDualScreenChannel()` syncs basket totals and payment QR URLs instantaneously via `BroadcastChannel` with zero extra API calls.
- **USB-C / Bluetooth HID Scanners:** Plug any standard HID barcode scanner into a laptop, tablet, or Android phone — `useHidBarcodeScanner()` captures rapid scanner bursts without interfering with normal form fields.
- **Smart Wall TV / Kitchen Display:** Open the display view fullscreen via `toggleElementFullscreen()` + `requestScreenWakeLock()` so the screen never sleeps during service hours.

## 4. Constitutional Guardrails
- **Deterministic first (`M01–M10` before `M11`):** Barcodes, ESC/POS bytes, bank-transfer slip regex, route sorting, and offline idempotency keys never depend on an LLM.
- **No silent mutations:** Bank-slip reconciliation, refunds (biometric step-up), and outbound WhatsApp/SMS messages always preserve explicit user confirmation.
- **Zero PII on Lock Screen Widgets:** `HomeWidgetPulsePayload` contains only aggregate totals and slot labels.
