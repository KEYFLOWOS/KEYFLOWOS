/**
 * P263 R7 (WEDGE review of R6, NIT 1): isTopmostLayer is true only for an open, registered layer. An element that was
 * never registered, or whose layer has closed, is never the topmost layer (it would otherwise take an Escape, and
 * BillPayDialog's own listener asks this before keeping an Escape from the window).
 */
import { describe, it, expect, afterEach } from "vitest";
import { useRef } from "react";
import { render, screen, cleanup } from "@testing-library/react";

import { isTopmostLayer, hasOpenLayers, useOverlayLayer } from "../overlay-stack";

afterEach(() => cleanup());

function Layer({ open = true }: { open?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useOverlayLayer(open, ref, () => {});
  return <div ref={ref} data-testid="layer" />;
}

describe("isTopmostLayer", () => {
  it("is false for an element that was never registered, also while another layer is open", () => {
    const stray = document.createElement("div");
    document.body.append(stray);
    try {
      expect(isTopmostLayer(stray), "an unregistered element counted as topmost with no layer open").toBe(false);
      render(<Layer />);
      expect(hasOpenLayers()).toBe(true);
      expect(isTopmostLayer(stray), "an unregistered element counted as topmost beside an open layer").toBe(false);
      expect(isTopmostLayer(null)).toBe(false);
    } finally {
      stray.remove();
    }
  });
  it("is true for the open layer, and false once its layer has closed", () => {
    const view = render(<Layer />);
    const el = screen.getByTestId("layer");
    expect(isTopmostLayer(el)).toBe(true);
    view.rerender(<Layer open={false} />);
    expect(hasOpenLayers()).toBe(false);
    expect(isTopmostLayer(el), "a closed layer counted as topmost").toBe(false);
  });
});
