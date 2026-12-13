import { describe, it, expect, vi, afterEach } from "vitest";
import {
  bytesToBase64,
  measureWithLidar,
  printThermalBytes,
  updateHomeWidgetPulse,
} from "../native-adapter";
import { recommendScreenMode, SCREEN_MODE_SPECS } from "../screen-modes";

afterEach(() => {
  delete (window as unknown as { Capacitor?: unknown }).Capacitor;
});

describe("Multi-Device Native Adapter & Screen Modes", () => {
  it("falls back cleanly to share_pdf when Capacitor native shell is absent", async () => {
    const sample = new Uint8Array([0x1b, 0x40, 0x4f, 0x4b]);
    expect(bytesToBase64(sample)).toBe("G0BPSw==");

    const bleRes = await printThermalBytes(sample, { kind: "capacitor_ble", deviceId: "printer_1" });
    expect(bleRes).toMatchObject({ ok: false, fallback: "share_pdf" });

    const tcpRes = await printThermalBytes(sample, { kind: "capacitor_tcp", host: "192.168.1.50" });
    expect(tcpRes).toMatchObject({ ok: false, fallback: "share_pdf" });

    expect(await measureWithLidar()).toMatchObject({ supported: false });
    expect(
      await updateHomeWidgetPulse({
        businessName: "Island Glow",
        currency: "TTD",
        collectedToday: 1200,
        nextBookingLabel: "2:00 PM Colour",
        pendingCount: 2,
      }),
    ).toBe(false);
  });

  it("dispatches BLE/TCP thermal printing, LiDAR measurement, and Home Widget updates when Capacitor plugins are present", async () => {
    const writeBle = vi.fn(async () => ({ ok: true }));
    const writeTcp = vi.fn(async () => ({ ok: true }));
    const measureArea = vi.fn(async () => ({ lengthFeet: 14, widthFeet: 12, areaSqFt: 168 }));
    const updatePulse = vi.fn(async () => {});

    (window as unknown as { Capacitor: unknown }).Capacitor = {
      isNativePlatform: () => true,
      Plugins: {
        KeyflowPrinter: { writeBle, writeTcp },
        KeyflowLidar: { measureArea },
        KeyflowWidget: { updatePulse },
      },
    };

    const bytes = new Uint8Array([0x1b, 0x40, 0x54, 0x45, 0x53, 0x54]);
    const ble = await printThermalBytes(bytes, { kind: "capacitor_ble", deviceId: "ble_58mm" });
    expect(ble).toEqual({ ok: true, transportUsed: "capacitor_ble", bytesSent: 6 });
    expect(writeBle).toHaveBeenCalledWith({ deviceId: "ble_58mm", base64: bytesToBase64(bytes) });

    const tcp = await printThermalBytes(bytes, { kind: "capacitor_tcp", host: "192.168.1.88", port: 9100 });
    expect(tcp).toEqual({ ok: true, transportUsed: "capacitor_tcp", bytesSent: 6 });
    expect(writeTcp).toHaveBeenCalledWith({ host: "192.168.1.88", port: 9100, base64: bytesToBase64(bytes) });

    expect(await measureWithLidar()).toEqual({ supported: true, lengthFeet: 14, widthFeet: 12, areaSqFt: 168 });

    expect(
      await updateHomeWidgetPulse({
        businessName: "CoolAir TT",
        currency: "TTD",
        collectedToday: 2400,
        nextBookingLabel: "10:30 AM Chaguanas",
        pendingCount: 1,
      }),
    ).toBe(true);
    expect(updatePulse).toHaveBeenCalledTimes(1);
  });

  it("recommends the right Screen Mode across phone, tablet, laptop/desktop, and smart wall TV", () => {
    expect(SCREEN_MODE_SPECS).toHaveLength(4);
    expect(recommendScreenMode(390).id).toBe("phone_thumb");
    expect(recommendScreenMode(820).id).toBe("tablet_pos");
    expect(recommendScreenMode(1440).id).toBe("laptop_dual_screen");
    expect(recommendScreenMode(1920, true).id).toBe("tv_kds_queue");
  });
});
