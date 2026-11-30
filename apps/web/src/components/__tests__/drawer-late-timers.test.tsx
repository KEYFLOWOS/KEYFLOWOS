/**
 * P419 FU-STORE-DRAWER-LATE-TIMER (D-331: a flake that turns CI red). The KEYFLOWOS store drawer scheduled a 300 ms
 * reset on close (and on its first mount, closed) and never cleared it: in a full suite run it fired after a test
 * file's environment was torn down ("ReferenceError: window is not defined", an unhandled error), so vitest exited 1
 * with every test passing. The install prompt did the same with its 2 s show timer. Each now clears its timer when it
 * unmounts. While mounted, a close still resets the drawer after 300 ms and the prompt still shows after 2 s, with two
 * intended changes, pinned below: reopening the drawer within 300 ms keeps it where it was (the old timer used to fire
 * while it was open again and jump it back to browsing), and repeated install events keep one show timer, 2 s after
 * the last event (each used to start another).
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
    const onForm = document.body.textContent;
    act(() => { vi.advanceTimersByTime(299); });
    expect(document.body.textContent, "it reset before its 300 ms close animation ended").toBe(onForm);
    act(() => { vi.advanceTimersByTime(1); });
    act(() => { rerender(<KeyflowOSStoreDrawer open onClose={() => {}} />); });
    expect(document.body.textContent, "reopened, it is not back on browsing").toBe(browsing);
  });
  it("reopened within 300 ms of a close, it stays on the form: no reset fires while it is open", () => {
    const { rerender } = render(<KeyflowOSStoreDrawer open onClose={() => {}} />);
    const browsing = document.body.textContent;
    act(() => { fireEvent.click(screen.getByText("Idea Validation & Research").closest("button")!); });
    const onForm = document.body.textContent;
    expect(onForm, "the category did not open the form").not.toBe(browsing);
    act(() => { rerender(<KeyflowOSStoreDrawer open={false} onClose={() => {}} />); });
    act(() => { vi.advanceTimersByTime(150); });
    act(() => { rerender(<KeyflowOSStoreDrawer open onClose={() => {}} />); });
    expect(vi.getTimerCount(), "the close's reset is still pending while the drawer is open").toBe(0);
    act(() => { vi.advanceTimersByTime(1000); });
    expect(document.body.textContent, "the reopened drawer jumped back to browsing").toBe(onForm);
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
  it("repeated install events keep one show timer, which fires 2 s after the last event", () => {
    render(<PWAInstallPrompt />);
    const fire = () => act(() => {
      window.dispatchEvent(Object.assign(new Event("beforeinstallprompt"), { prompt: vi.fn(async () => {}), userChoice: Promise.resolve({ outcome: "dismissed", platform: "web" }) }));
    });
    fire();
    act(() => { vi.advanceTimersByTime(1500); });
    fire();
    expect(vi.getTimerCount(), "a second event left two show timers").toBe(1);
    act(() => { vi.advanceTimersByTime(1999); });
    expect(screen.queryByText("Install KEYFLOWOS"), "it showed before 2 s after the last event").toBeNull();
    act(() => { vi.advanceTimersByTime(1); });
    expect(screen.getByText("Install KEYFLOWOS")).toBeTruthy();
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
