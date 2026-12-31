import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { KeyFloatingOrbWidget } from "../key-floating-orb-widget";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/app",
}));

describe("KeyFloatingOrbWidget", () => {
  it("opens the 3D KEY control panel on tap and toggles exploded & pinned states", () => {
    render(<KeyFloatingOrbWidget />);

    const orbBtn = screen.getByRole("button", { name: /key spirit orb/i });
    fireEvent.pointerDown(orbBtn, { pointerId: 1, clientX: 40, clientY: 100 });
    fireEvent.pointerUp(orbBtn, { pointerId: 1, clientX: 40, clientY: 100 });

    expect(screen.getByText(/360° Sphere/i)).toBeTruthy();
    expect(screen.getByText(/Chat & Voice/i)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /explode key view/i }));
    expect(screen.getByText(/KEY · Exploded/i)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /pin key orb/i }));
    expect(screen.getByRole("button", { name: /unpin key orb/i })).toBeTruthy();
  });
});
