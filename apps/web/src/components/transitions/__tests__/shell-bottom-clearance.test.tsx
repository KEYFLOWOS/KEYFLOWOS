/**
 * FU-SHELL-BOTTOM-PADDING R2 (review A of cbea2996): the two classes the shell's bottom clearance rests on, pinned where
 * every run sees them (the live clearance spec, e2e/sweep-shell-bottom-clearance.spec.ts, runs only with E2E_LIVE=1).
 *
 *   SBP-01  pin         (NIT 3: reverting the wrapper to h-full survived vitest and the mocked Playwright step) the page
 *                       wrapper is min-h-full, not h-full, so the scroll root's padding follows the page's end
 *   SBP-02  RED-BEFORE  (MINOR) the app scroll root's bottom padding below md adds the safe-area inset, as the bottom
 *                       navigation does (mobile-bottom-nav-v2.tsx pads by it): 7rem plus env(safe-area-inset-bottom)
 *
 * V1-FU-WEB-SHELL-ROOT-SCROLL (FU-S2-03, docs/reconstruction/rnd/RND-SETTINGS-ROOT-SCROLL.md): the shell root never
 * scrolls, and the page scrolls in data-scroll-root, which is also the containing block for page content. An empty
 * sr-only status line in Settings > Business profile was positioned against the shell, outside the scroll root, and grew
 * the shell root's scrollable area, so a scrollIntoView({ block: "center" }) slid the whole shell up.
 *
 *   SRS-01  RED-BEFORE  the scroll root is a containing block (relative), so absolutely positioned page content is laid
 *                       out, and clipped, inside it
 *   SRS-02  RED-BEFORE  the shell root keeps overflow-hidden (the fallback) and is overflow-clip where the engine has it,
 *                       so nothing can scroll it, not even a script
 *
 * Their behaviour, with the real classes and the built stylesheet, is e2e/shell-root-scroll.spec.ts (@harness).
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import fs from "node:fs";
import { join } from "node:path";
import { render, cleanup } from "@testing-library/react";

vi.mock("next/navigation", () => ({ usePathname: () => "/app/settings" }));

import { PageTransition } from "../page-transition";

afterEach(() => cleanup());

const layoutSource = () => fs.readFileSync(join(__dirname, "..", "..", "..", "app", "app", "layout.tsx"), "utf8");

/** The scroll root's classes: the className of the tag that carries data-scroll-root="app", wherever it sits in the tag. */
function scrollRootClasses(source: string): string[] | null {
  const tag = /<div\b[^>]*\bdata-scroll-root="app"[^>]*>/.exec(source);
  const cls = tag && /\bclassName="([^"]+)"/.exec(tag[0]);
  return cls ? cls[1].split(/\s+/) : null;
}

/** The shell root's classes: the first className after <MobileGestureProvider> that holds h-dvh and overflow-hidden. */
function shellRootClasses(source: string): string[] | null {
  const from = source.indexOf("<MobileGestureProvider>");
  if (from < 0) return null;
  for (const m of source.slice(from).matchAll(/\bclassName="([^"]+)"/g)) {
    const classes = m[1].split(/\s+/);
    if (classes.includes("h-dvh") && classes.includes("overflow-hidden")) return classes;
  }
  return null;
}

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

  it("SRS-01 RED-BEFORE: the scroll root is relative, the containing block for absolutely positioned page content", () => {
    const classes = scrollRootClasses(layoutSource());
    expect(classes, "the app scroll root in app/app/layout.tsx").not.toBeNull();
    expect(classes).toContain("overflow-y-auto");
    // At 16d4a9927: no position, so an sr-only line with no positioned parent was laid out against the shell.
    expect(classes).toContain("relative");
  });

  it("SRS-02 RED-BEFORE: the shell root is overflow-hidden, and overflow-clip where supported, so it never scrolls", () => {
    const classes = shellRootClasses(layoutSource());
    expect(classes, "the shell root in app/app/layout.tsx (after <MobileGestureProvider>)").not.toBeNull();
    // hidden stays: engines without overflow: clip (Safari before 16) ignore the supports-[] rule.
    expect(classes).toContain("overflow-hidden");
    // At 16d4a9927: overflow-hidden alone, a scroll container that scrollIntoView still scrolls.
    expect(classes).toContain("supports-[overflow:clip]:overflow-clip");
  });
});
