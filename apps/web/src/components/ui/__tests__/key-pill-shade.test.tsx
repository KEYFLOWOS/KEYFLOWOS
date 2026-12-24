import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { KeyPillShade } from "../key-pill-shade";
import { MARKUP_ATTRIBUTES } from "@/__tests__/helpers/claim-classes";

describe("KeyPillShade", () => {
  it("renders compact pill with markup-safe attributes and toggles shade on Shift+K", () => {
    const { container } = render(<KeyPillShade />);
    expect(screen.getByText("KEY Control")).toBeTruthy();

    for (const el of container.querySelectorAll("*")) {
      for (const attr of el.attributes) {
        expect(
          MARKUP_ATTRIBUTES.has(attr.name.toLowerCase()),
          `Unexpected non-markup attribute "${attr.name}" on <${el.tagName.toLowerCase()}>`,
        ).toBe(true);
      }
    }

    fireEvent.keyDown(window, { key: "K", shiftKey: true });
    expect(screen.getByText("Start Free")).toBeTruthy();
    expect(screen.getByText("Log in")).toBeTruthy();
  });
});
