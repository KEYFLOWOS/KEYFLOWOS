/**
 * FU-SSF-PREVIEW-CHECKOUT-TOP-LEVEL: verify payment provider redirects open
 * top-level when framed inside the owner's same-origin store preview, and stay
 * in-tab on normal visits or cross-origin frames (fail closed).
 */
import { describe, it, expect, vi } from "vitest";
import {
  isSameOriginPreviewFrame,
  openProviderCheckout,
  type PreviewWindowLike,
} from "../preview-checkout-nav";

const PAY_URL = "https://tt.wipayfinancial.com/payments/checkout?id=tx_123";

function makeWin(overrides: Partial<PreviewWindowLike> = {}): PreviewWindowLike {
  const win: PreviewWindowLike = {
    self: null,
    top: null,
    location: { origin: "https://keyflowos.com", href: "https://keyflowos.com/book/demo" },
    open: vi.fn(),
    ...overrides,
  };
  if (!overrides.self) win.self = win;
  if (overrides.top === undefined) win.top = win as unknown as PreviewWindowLike["top"];
  return win;
}

describe("FU-SSF-PREVIEW-CHECKOUT-TOP-LEVEL: same-origin store preview top-level checkout", () => {
  it("opens top-level with noopener,noreferrer when framed by the owner's same-origin preview", () => {
    const topObj = { location: { origin: "https://keyflowos.com" } };
    const win = makeWin({ top: topObj });

    expect(isSameOriginPreviewFrame(win)).toBe(true);

    openProviderCheckout(PAY_URL, { win });
    expect(win.open).toHaveBeenCalledWith(PAY_URL, "_blank", "noopener,noreferrer");
    expect(win.location.href).toBe("https://keyflowos.com/book/demo");
  });

  it("also opens top-level for single pay-link redirect (window_self mode) inside same-origin preview", () => {
    const topObj = { location: { origin: "https://keyflowos.com" } };
    const win = makeWin({ top: topObj });

    openProviderCheckout(PAY_URL, { sameTabMode: "window_self", win });
    expect(win.open).toHaveBeenCalledWith(PAY_URL, "_blank", "noopener,noreferrer");
  });

  it("navigates in the same tab when not framed (normal storefront visit)", () => {
    const win = makeWin();
    expect(isSameOriginPreviewFrame(win)).toBe(false);

    openProviderCheckout(PAY_URL, { win });
    expect(win.location.href).toBe(PAY_URL);
    expect(win.open).not.toHaveBeenCalled();

    const win2 = makeWin();
    openProviderCheckout(PAY_URL, { sameTabMode: "window_self", win: win2 });
    expect(win2.open).toHaveBeenCalledWith(PAY_URL, "_self");
  });

  it("fails closed to false when framed cross-origin (SecurityError on window.top.location.origin)", () => {
    const crossOriginTop = {
      get location(): { origin: string } {
        throw new DOMException("Blocked a frame with origin", "SecurityError");
      },
    };
    const win = makeWin({ top: crossOriginTop });

    expect(isSameOriginPreviewFrame(win)).toBe(false);

    openProviderCheckout(PAY_URL, { win });
    expect(win.location.href).toBe(PAY_URL);
    expect(win.open).not.toHaveBeenCalled();
  });

  it("fails closed to false when top origin differs from current origin", () => {
    const otherOriginTop = { location: { origin: "https://evil.example" } };
    const win = makeWin({ top: otherOriginTop });

    expect(isSameOriginPreviewFrame(win)).toBe(false);
  });
});
