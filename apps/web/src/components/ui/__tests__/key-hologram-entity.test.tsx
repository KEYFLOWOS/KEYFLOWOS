import { describe, expect, it, vi } from "vitest";
import { fireEvent, render } from "@testing-library/react";
import { KeyHologramEntity } from "../key-hologram-entity";
import { MARKUP_ATTRIBUTES } from "@/__tests__/helpers/claim-classes";

describe("KeyHologramEntity", () => {
  it("renders a 4D holographic KEY canvas using strictly markup-safe attributes", () => {
    const { container } = render(
      <KeyHologramEntity size={120} state="idle" mood="amber" interactive />,
    );
    const canvas = container.querySelector("canvas");
    expect(canvas).not.toBeNull();
    expect(canvas?.getAttribute("width")).toBe("120");
    expect(canvas?.getAttribute("height")).toBe("120");

    for (const el of container.querySelectorAll("*")) {
      for (const attr of el.attributes) {
        expect(
          MARKUP_ATTRIBUTES.has(attr.name.toLowerCase()),
          `Unexpected non-markup attribute "${attr.name}" on <${el.tagName.toLowerCase()}>`,
        ).toBe(true);
      }
    }
  });

  it("fires onPulse when tapped without dragging", () => {
    const onPulse = vi.fn();
    const { container } = render(
      <KeyHologramEntity size={96} state="listening" mood="teal" interactive onPulse={onPulse} />,
    );
    const canvas = container.querySelector("canvas")!;
    fireEvent.pointerDown(canvas, { pointerId: 1, clientX: 50, clientY: 50 });
    fireEvent.pointerUp(canvas, { pointerId: 1, clientX: 50, clientY: 50 });
    expect(onPulse).toHaveBeenCalledTimes(1);
  });
});
