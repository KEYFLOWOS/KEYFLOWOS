import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import {
  createDualScreenChannel,
  detectDeviceProfile,
  useHidBarcodeScanner,
  type DualScreenMessage,
} from "../device-runtime";
import { OfflineOutbox } from "../offline-outbox";
import { BarcodeScannerModal } from "@/components/mobile/barcode-scanner-modal";

function HidScannerHarness({ onScan }: { onScan: (code: string) => void }) {
  useHidBarcodeScanner({ enabled: true, onScan, maxInterKeyMs: 55, minLength: 4 });
  return <input aria-label="Normal input" />;
}

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  cleanup();
});

describe("Multi-Device PhoneBridge Runtime & Offline Outbox", () => {
  it("detects device form factor and capability profile safely without throwing", () => {
    const profile = detectDeviceProfile();
    expect(["phone", "tablet", "desktop", "tv_kiosk"]).toContain(profile.formFactor);
    expect(typeof profile.capacitorNative).toBe("boolean");
    expect(typeof profile.webBluetooth).toBe("boolean");
    expect(typeof profile.webUsb).toBe("boolean");
    expect(typeof profile.webAuthn).toBe("boolean");
  });

  it("captures rapid USB-C/Bluetooth HID barcode scans while ignoring normal input typing", () => {
    const scanned: string[] = [];
    render(<HidScannerHarness onScan={(code) => scanned.push(code)} />);

    // Rapid scanner burst on document body
    for (const key of ["8", "6", "8", "0", "0", "1", "2", "Enter"]) {
      fireEvent.keyDown(document.body, { key });
    }
    expect(scanned).toEqual(["8680012"]);

    // Typing inside a normal form input must NEVER be hijacked
    const input = screen.getByLabelText("Normal input");
    for (const key of ["9", "9", "9", "9", "Enter"]) {
      fireEvent.keyDown(input, { key });
    }
    expect(scanned).toEqual(["8680012"]);
  });

  it("syncs dual-screen cashier and customer display messages over BroadcastChannel", async () => {
    const received: DualScreenMessage[] = [];
    const cashier = createDualScreenChannel("kf-test-dual-screen");
    const display = createDualScreenChannel("kf-test-dual-screen");

    const unsub = display.subscribe((msg) => received.push(msg));
    cashier.publish({
      type: "PAYMENT_QR",
      businessId: "biz_1",
      paymentUrl: "https://keyflowos.com/pay/inv_1",
      amount: 450,
      currency: "TTD",
    });

    if (typeof window.BroadcastChannel === "function") {
      await waitFor(() => expect(received).toHaveLength(1));
      expect(received[0]).toMatchObject({ type: "PAYMENT_QR", amount: 450, currency: "TTD" });
    }

    unsub();
    cashier.close();
    display.close();
  });

  it("queues offline mutations with immutable clientMutationId, deduplicates, replays FIFO, and preserves failed retries", async () => {
    const outbox = new OfflineOutbox("kf_test_outbox");
    const m1 = outbox.enqueue({
      businessId: "biz_1",
      kind: "quick_sale",
      payload: { total: 150 },
      clientMutationId: "qs_fixed_1",
    });
    // Duplicate enqueue with same clientMutationId is idempotent
    const m1Dup = outbox.enqueue({
      businessId: "biz_1",
      kind: "quick_sale",
      payload: { total: 150 },
      clientMutationId: "qs_fixed_1",
    });
    expect(m1Dup.clientMutationId).toBe(m1.clientMutationId);

    const m2 = outbox.enqueue({
      businessId: "biz_1",
      kind: "expense",
      payload: { amount: 85 },
    });
    expect(outbox.list("biz_1")).toHaveLength(2);

    const seenOrder: string[] = [];
    const firstPass = await outbox.flush(async (item) => {
      seenOrder.push(item.clientMutationId);
      if (item.clientMutationId === m1.clientMutationId) return { ok: true };
      return { ok: false, error: "Temporary 503" };
    });

    expect(seenOrder).toEqual([m1.clientMutationId, m2.clientMutationId]);
    expect(firstPass).toEqual({ synced: 1, failed: 1, remaining: 1 });
    expect(outbox.list("biz_1")[0]).toMatchObject({
      clientMutationId: m2.clientMutationId,
      attempts: 1,
      lastError: "Temporary 503",
    });

    const secondPass = await outbox.flush(async () => ({ ok: true }));
    expect(secondPass).toEqual({ synced: 1, failed: 0, remaining: 0 });
    expect(outbox.list("biz_1")).toEqual([]);
  });

  it("renders BarcodeScannerModal gracefully when camera is unavailable and submits manual SKU codes", () => {
    const onDetected = vi.fn();
    const onClose = vi.fn();
    render(<BarcodeScannerModal open={true} onClose={onClose} onDetected={onDetected} />);

    expect(screen.getByTestId("barcode-scanner-modal")).toBeInTheDocument();
    fireEvent.change(screen.getByTestId("barcode-manual-input"), { target: { value: "SKU-4402" } });
    fireEvent.click(screen.getByTestId("barcode-manual-submit"));

    expect(onDetected).toHaveBeenCalledWith("SKU-4402");
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
