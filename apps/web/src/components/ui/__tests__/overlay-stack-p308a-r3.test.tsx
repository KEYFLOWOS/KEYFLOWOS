// @vitest-environment jsdom
/**
 * P308a R3 (CI catch: CPO-03): Escape events dispatched directly on `window`
 * (e.g. `window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }))`)
 * must close ONLY the topmost overlay-stack layer without double-firing for
 * events that bubble from `document` to `window`.
 */
import React, { useRef, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { useOverlayLayer } from "../overlay-stack";

afterEach(() => {
  cleanup();
});

function TwoLayerStack({
  onBottomClose,
  onTopClose,
}: {
  onBottomClose: () => void;
  onTopClose: () => void;
}) {
  const [bottomOpen, setBottomOpen] = useState(true);
  const [topOpen, setTopOpen] = useState(true);
  const bottomRef = useRef<HTMLDivElement>(null);
  const topRef = useRef<HTMLDivElement>(null);

  useOverlayLayer(bottomOpen, bottomRef, () => {
    onBottomClose();
    setBottomOpen(false);
  });
  useOverlayLayer(topOpen, topRef, () => {
    onTopClose();
    setTopOpen(false);
  });

  return (
    <>
      {bottomOpen && (
        <div ref={bottomRef} role="dialog" aria-modal="true" aria-label="Bottom layer">
          Bottom
        </div>
      )}
      {topOpen && (
        <div ref={topRef} role="dialog" aria-modal="true" aria-label="Top layer">
          Top
        </div>
      )}
    </>
  );
}

describe("P308a R3: window-targeted Escape closes topmost overlay-stack layer without double-fire", () => {
  it("Escape dispatched directly on window closes ONLY the topmost layer, then the next on second Escape", () => {
    const onBottomClose = vi.fn();
    const onTopClose = vi.fn();

    render(<TwoLayerStack onBottomClose={onBottomClose} onTopClose={onTopClose} />);

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onTopClose).toHaveBeenCalledTimes(1);
    expect(onBottomClose).not.toHaveBeenCalled();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onBottomClose).toHaveBeenCalledTimes(1);
  });

  it("Escape dispatched on document bubbles to window without double-closing the next layer", () => {
    const onBottomClose = vi.fn();
    const onTopClose = vi.fn();

    render(<TwoLayerStack onBottomClose={onBottomClose} onTopClose={onTopClose} />);

    fireEvent.keyDown(document, { key: "Escape" });
    expect(onTopClose).toHaveBeenCalledTimes(1);
    expect(onBottomClose).not.toHaveBeenCalled();
  });
});
