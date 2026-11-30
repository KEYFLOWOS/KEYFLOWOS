/**
 * FU-SHELL-BOTTOM-PADDING R2 (review A of cbea2996): the two classes the shell's bottom clearance rests on, pinned where
 * every run sees them (the live clearance spec, e2e/sweep-shell-bottom-clearance.spec.ts, runs only with E2E_LIVE=1).
 *
 *   SBP-01  pin         (NIT 3: reverting the wrapper to h-full survived vitest and the mocked Playwright step) the page
 *                       wrapper is min-h-full, not h-full, so the scroll root's padding follows the page's end
 *   SBP-02  RED-BEFORE  (MINOR) the app scroll root's bottom padding below md adds the safe-area inset, as the bottom
 *                       navigation does (mobile-bottom-nav-v2.tsx pads by it): 7rem plus env(safe-area-inset-bottom)
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import fs from "node:fs";
import { join } from "node:path";
import { render, cleanup } from "@testing-library/react";

vi.mock("next/navigation", () => ({ usePathname: () => "/app/settings" }));

import { PageTransition } from "../page-transition";

afterEach(() => cleanup());

describe("the shell's bottom clearance (FU-SHELL-BOTTOM-PADDING R2)", () => {
  it("SBP-01 pin: the page wrapper grows with its page (min-h-full), it is not held to the screen (h-full)", () => {
    const { container } = render(<PageTransition><p>page</p></PageTransition>);
    const classes = (container.firstElementChild as HTMLElement).className.split(/\s+/);
    expect(classes).toContain("min-h-full");
    expect(classes).not.toContain("h-full");
  });

  it("SBP-02 RED-BEFORE: the scroll root pads its bottom by 7rem plus the safe-area inset below md, and md:pb-6 above", () => {
    const source = fs.readFileSync(join(__dirname, "..", "..", "..", "app", "app", "layout.tsx"), "utf8");
    const root = /<div data-scroll-root="app" className="([^"]+)"/.exec(source);
    expect(root, "the app scroll root in app/app/layout.tsx").not.toBeNull();
    const classes = root![1].split(/\s+/);
    // At cbea2996: pb-28 (7rem) alone, so on an iPhone the bar, raised by the inset, covers the page's end.
    expect(classes).toContain("pb-[calc(7rem+env(safe-area-inset-bottom))]");
    expect(classes).not.toContain("pb-28");
    expect(classes).toContain("md:pb-6");
  });
});
