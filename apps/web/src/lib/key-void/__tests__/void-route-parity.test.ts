import { describe, it, expect } from "vitest";
import { APP_PAGE_ROUTES } from "@/lib/app-page-routes";
import { VOID_VERIFIED_ROUTES } from "../void-route-catalog";

/**
 * Eliminates the 0.80 hidden temporal coupling between `void-command-engine`
 * and `app-page-routes.ts` surfaced by the Awareness Triad.
 *
 * Guarantees every KEY voice portal deep-link (`VOID_VERIFIED_ROUTES`) resolves
 * to a real Next.js App Router page on disk (zero dead 404 voice portals).
 */
describe("VOID_VERIFIED_ROUTES <-> APP_PAGE_ROUTES parity", () => {
  it("every KEY Void portal route resolves to a real registered /app page in APP_PAGE_ROUTES", () => {
    const validPaths = new Set<string>(APP_PAGE_ROUTES);
    const missing: Array<{ label: string; href: string; basePath: string }> = [];

    for (const route of VOID_VERIFIED_ROUTES) {
      const basePath = route.href.split("?")[0] ?? route.href;
      if (!validPaths.has(basePath)) {
        missing.push({ label: route.label, href: route.href, basePath });
      }
    }

    expect(missing).toEqual([]);
  });
});
