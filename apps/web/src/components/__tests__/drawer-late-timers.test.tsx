/**
 * P419 FU-STORE-DRAWER-LATE-TIMER (D-331: a flake that turns CI red). The KEYFLOWOS store drawer scheduled a 300 ms
 * reset on close (and on its first mount, closed) and never cleared it: in a full suite run it fired after a test
 * file's environment was torn down ("ReferenceError: window is not defined", an unhandled error), so vitest exited 1
 * with every test passing. The install prompt did the same with its 2 s show timer. Each now clears its timer when it
 * unmounts; what the timer does while the component stays mounted is unchanged.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, act, fireEvent } from "@testing-library/react";
import { KeyflowOSStoreDrawer } from "../keyflowos-store-drawer";
import { PWAInstallPrompt } from "../pwa-install-prompt";

beforeEach(() => {
  vi.useFakeTimers();
  try { window.localStorage.clear(); } catch { /* storage unavailable */ }
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("P419: the store drawer leaves no timer behind", () => {
  it("unmounted during its close animation, it leaves no timer pending", () => {
    const { rerender, unmount } = render(<KeyflowOSStoreDrawer open onClose={() => {}} />);
    act(() => { rerender(<KeyflowOSStoreDrawer open={false} onClose={() => {}} />); });
    unmount();
    expect(vi.getTimerCount(), "a timer outlives the drawer").toBe(0);
  });
  it("mounted closed and unmounted at once, it leaves no timer pending", () => {
    const { unmount } = render(<KeyflowOSStoreDrawer open={false} onClose={() => {}} />);
    unmount();
    expect(vi.getTimerCount(), "a timer outlives the drawer").toBe(0);
  });
  it("control: while it stays mounted, a close still resets it from the form to browsing after 300 ms", () => {
    const { rerender } = render(<KeyflowOSStoreDrawer open onClose={() => {}} />);
    const browsing = document.body.textContent;
    act(() => { fireEvent.click(screen.getByText("Idea Validation & Research").closest("button")!); });
    expect(document.body.textContent, "the category did not open the form").not.toBe(browsing);
    act(() => { rerender(<KeyflowOSStoreDrawer open={false} onClose={() => {}} />); });
    act(() => { vi.advanceTimersByTime(300); });
    act(() => { rerender(<KeyflowOSStoreDrawer open onClose={() => {}} />); });
    expect(document.body.textContent, "reopened, it is not back on browsing").toBe(browsing);
  });
});

describe("P419: the install prompt leaves no timer behind", () => {
  it("unmounted before its 2 s show timer fires, it leaves no timer pending", () => {
    const { unmount } = render(<PWAInstallPrompt />);
    act(() => {
      window.dispatchEvent(Object.assign(new Event("beforeinstallprompt"), { prompt: vi.fn(async () => {}), userChoice: Promise.resolve({ outcome: "dismissed", platform: "web" }) }));
    });
    expect(vi.getTimerCount(), "the prompt did not start its show timer").toBe(1);
    unmount();
    expect(vi.getTimerCount(), "a timer outlives the install prompt").toBe(0);
  });
  it("control: while it stays mounted, it shows after 2 s", () => {
    render(<PWAInstallPrompt />);
    act(() => {
      window.dispatchEvent(Object.assign(new Event("beforeinstallprompt"), { prompt: vi.fn(async () => {}), userChoice: Promise.resolve({ outcome: "dismissed", platform: "web" }) }));
    });
    expect(screen.queryByText("Install KEYFLOWOS")).toBeNull();
    act(() => { vi.advanceTimersByTime(2000); });
    expect(screen.getByText("Install KEYFLOWOS")).toBeTruthy();
  });
});
