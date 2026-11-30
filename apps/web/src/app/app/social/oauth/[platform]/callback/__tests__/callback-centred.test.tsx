/**
 * FU-SHELL-BOTTOM-PADDING R1 (review A, NIT): the social OAuth callback page centres its message on the screen.
 *
 * The app's page wrapper (components/transitions/page-transition.tsx) became min-h-full, so a percentage height inside
 * it no longer resolves: this page's root was h-full (then only as tall as its message), and its message sat at the
 * top of the screen instead of in the middle. Its root now has a height of its own, relative to the viewport, and
 * centres the message in it. (In this app the page sits behind the dormant Content Scheduler gate, social/layout.tsx,
 * so a browser never reaches it; the live clearance spec says so.)
 *
 *   OCB-01  the page's root is at least 60% of the viewport's height (min-h-[60dvh]), not h-full, and centres its
 *           content (flex, items-center, justify-center)
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";

// The page reads useRouter since main's callback-page change (a redirect fallback); a stable router, as Next gives one.
const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), forward: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => router,
  useParams: () => ({ platform: "facebook" }),
  useSearchParams: () => new URLSearchParams("error=access_denied"),
}));
vi.mock("@/lib/api", () => ({ apiPostSimple: vi.fn() }));
vi.mock("@/lib/workspace", () => ({ getStoredBusinessId: () => "biz_ocb" }));

import SocialOAuthCallbackPage from "../page";

afterEach(() => cleanup());

describe("the social OAuth callback centres its message (FU-SHELL-BOTTOM-PADDING R1)", () => {
  it("OCB-01: its root has a viewport-relative height and centres the message, so the min-h-full wrapper cannot leave it at the top", async () => {
    const { container } = render(<SocialOAuthCallbackPage />);
    expect(await screen.findByRole("heading", { name: "Connection Failed" })).toBeInTheDocument();
    const root = container.firstElementChild as HTMLElement;
    const classes = root.className.split(/\s+/);
    // At 5594fa20: "h-full flex items-center justify-center ...", which resolves to the message's own height.
    expect(classes, "a height of its own, relative to the viewport").toContain("min-h-[60dvh]");
    expect(classes, "no percentage height, which the min-h-full wrapper does not resolve").not.toContain("h-full");
    for (const c of ["flex", "items-center", "justify-center"]) expect(classes).toContain(c);
  });
});
