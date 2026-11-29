/**
 * P263 R8 (reviewer A's and WEDGE's reviews of R7, D-331).
 *   A5/F10  a page's own shortcuts (the legacy groups) are the ones it passed last: a page that passes new actions as it
 *           re-renders (an inline array reading its state) never has an earlier render's action run.
 *   A2/F1   an Escape that ends an IME composition (isComposing, or keyCode 229) is not the app's "go back" shortcut.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, cleanup, fireEvent } from "@testing-library/react";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), forward: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/app/bookings",
  useSearchParams: () => new URLSearchParams(),
}));

import { useKeyboardShortcuts } from "../use-keyboard-shortcuts";

afterEach(() => cleanup());

function Page({ action }: { action: () => void }) {
  useKeyboardShortcuts([{ groupName: "Bookings", shortcuts: [{ key: "b", action, description: "New booking" }] }]);
  return null;
}

describe("A5: a page's own shortcuts are the ones it passed last", () => {
  it("after a re-render with a new action, the shortcut runs the new action, not the first render's", () => {
    const first = vi.fn(), second = vi.fn();
    const view = render(<Page action={first} />);
    fireEvent.keyDown(document.body, { key: "b", metaKey: true });
    expect(first, "control: the shortcut runs").toHaveBeenCalledTimes(1);
    view.rerender(<Page action={second} />);
    fireEvent.keyDown(document.body, { key: "b", metaKey: true });
    expect(first, "the shortcut ran a stale action from an earlier render").toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);
  });
});

describe("A2/F1: an Escape that ends an IME composition is not the app's Escape shortcut", () => {
  for (const [how, init] of [["isComposing", { key: "Escape", isComposing: true }], ["keyCode 229", { key: "Escape", keyCode: 229 }]] as const) {
    it(`${how}: no kf:escape; a plain Escape sends it`, () => {
      const onEscape = vi.fn();
      window.addEventListener("kf:escape", onEscape);
      try {
        render(<Page action={() => {}} />);
        const e = fireEvent.keyDown(document.body, init);
        expect(onEscape, "a composition's Escape was taken as the app's Escape shortcut").not.toHaveBeenCalled();
        expect(e, "the composition's Escape had its default prevented").toBe(true);
        fireEvent.keyDown(document.body, { key: "Escape" });
        expect(onEscape, "control: a plain Escape sends kf:escape").toHaveBeenCalledTimes(1);
      } finally {
        window.removeEventListener("kf:escape", onEscape);
      }
    });
  }
});
