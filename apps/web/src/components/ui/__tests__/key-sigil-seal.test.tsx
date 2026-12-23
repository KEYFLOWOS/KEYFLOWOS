import { describe, expect, it, vi } from "vitest";
import { fireEvent, render } from "@testing-library/react";
import { KeySigilSeal } from "../key-sigil-seal";
import { MARKUP_ATTRIBUTES } from "@/__tests__/helpers/claim-classes";

describe("KeySigilSeal", () => {
  it("renders sacred geometry and orbital rune locks using only markup-safe attributes", () => {
    const { container } = render(
      <KeySigilSeal size={48} mood="amber" unlockedCount={2} totalLocks={4} />,
    );

    const svg = container.querySelector("svg");
    expect(svg).not.toBeNull();
    // 2 concentric rings + 6 Seed of Life petals + 1 core circle + 4 orbital rune locks = 13 circles
    expect(container.querySelectorAll("circle").length).toBe(13);

    // Every attribute across the entire rendered tree must belong to MARKUP_ATTRIBUTES
    for (const el of container.querySelectorAll("*")) {
      for (const attr of el.attributes) {
        expect(
          MARKUP_ATTRIBUTES.has(attr.name.toLowerCase()),
          `Unexpected non-markup attribute "${attr.name}" on <${el.tagName.toLowerCase()}>`,
        ).toBe(true);
      }
    }
  });

  it("triggers onPulse callback when interactive sigil is clicked", () => {
    const onPulse = vi.fn();
    const { container } = render(
      <KeySigilSeal size={40} mood="emerald" unlockedCount={4} totalLocks={4} onPulse={onPulse} />,
    );

    const wrapper = container.firstElementChild as HTMLElement;
    expect(wrapper).not.toBeNull();
    fireEvent.click(wrapper);
    expect(onPulse).toHaveBeenCalledTimes(1);
  });
});
