/**
 * P421 (same mechanism, found in the P419 review): the invoice preview leaves no timer behind when it unmounts.
 *
 * preview-frame.tsx re-measured the iframe 200 ms and 700 ms after it loaded, with timers its cleanup never cleared,
 * so a preview closed within 700 ms ran setContentHeight after unmount (and, at teardown, against a gone `window`).
 *
 *   PFT-01  RED-BEFORE  load, then unmount: no timer is left pending
 *   PFT-02  pin         while mounted, the late re-measures still run (the height follows the content)
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, cleanup, act } from "@testing-library/react";
import { PreviewFrame } from "../preview-frame";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function loadWithHeight(container: HTMLElement, height: () => number) {
  const iframe = container.querySelector("iframe") as HTMLIFrameElement;
  const doc = iframe.contentDocument as Document;
  Object.defineProperty(doc.documentElement, "scrollHeight", { configurable: true, get: height });
  act(() => { iframe.dispatchEvent(new Event("load")); });
  return iframe;
}

describe("P421: the invoice preview leaves no timer after unmount", () => {
  it("PFT-01 RED-BEFORE: loaded, then unmounted, it leaves no pending timer", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const view = render(<PreviewFrame html="<p>Invoice</p>" width={800} />);
    loadWithHeight(view.container, () => 900);
    view.unmount();
    expect(vi.getTimerCount(), "timers left running after unmount").toBe(0);
  });

  it("PFT-02 pin: while mounted, the 700 ms re-measure still follows the content", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    let h = 900;
    const view = render(<PreviewFrame html="<p>Invoice</p>" width={800} />);
    // jsdom loads the srcdoc on its own schedule: let that load land inside act before driving one by hand.
    await act(async () => { await new Promise((r) => setImmediate(r)); });
    const iframe = loadWithHeight(view.container, () => h);
    expect(iframe.style.height).toBe("900px");
    h = 1300;
    act(() => { vi.advanceTimersByTime(700); });
    expect(iframe.style.height).toBe("1300px");
  });
});
