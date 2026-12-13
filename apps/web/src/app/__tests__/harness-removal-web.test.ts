/**
 * HARNESS-REMOVAL (v1 launch track, step 6, web + BUG-119):
 * Proves that exposed developer harness & fake-data pages (/book raw-id page,
 * /public/book fake services, /public/social, /env-check, /app/key/chat/simulator,
 * /studio) and the KF Store drawer (components/keyflowos-store-drawer.tsx) are
 * deleted and unmounted from the app shell, while R0-pinned retired pay pages
 * (/pay/[invoiceId], /widgets/pay/[invoiceId], /public/pay) remain intact.
 */
import * as fs from "fs";
import * as path from "path";
import { describe, expect, it } from "vitest";

const WEB_SRC = path.resolve(__dirname, "../..");

function existsRel(rel: string): boolean {
  return fs.existsSync(path.join(WEB_SRC, rel));
}

function readRel(rel: string): string {
  return fs.readFileSync(path.join(WEB_SRC, rel), "utf8");
}

describe("HARNESS-REMOVAL (web half + BUG-119)", () => {
  it("removes all exposed harness and fake-data pages plus the KF Store drawer component", () => {
    const removed = [
      "app/book/page.tsx",
      "app/public/book/page.tsx",
      "app/public/social/page.tsx",
      "app/env-check/page.tsx",
      "app/app/key/chat/simulator/page.tsx",
      "app/studio/page.tsx",
      "components/keyflowos-store-drawer.tsx",
    ];
    for (const rel of removed) {
      expect(existsRel(rel), `${rel} must be deleted`).toBe(false);
    }
  });

  it("preserves R0-pinned retired pay pages (TG-17 / TG-18a) and real /book/[slug] storefront", () => {
    const preserved = [
      "app/pay/[invoiceId]/page.tsx",
      "app/widgets/pay/[invoiceId]/page.tsx",
      "app/public/pay/page.tsx",
      "app/book/[slug]/page.tsx",
    ];
    for (const rel of preserved) {
      expect(existsRel(rel), `${rel} must remain intact`).toBe(true);
    }
  });

  it("removes all KF Store drawer triggers, imports, and state from the app shell (BUG-119)", () => {
    const shellFiles = [
      "app/app/layout.tsx",
      "components/layout/desktop-sidebar.tsx",
      "components/layout/mobile-drawer.tsx",
      "hooks/use-app-layout.ts",
    ];
    for (const rel of shellFiles) {
      const src = readRel(rel);
      expect(src, `${rel} must not reference KeyflowOSStoreDrawer`).not.toContain("KeyflowOSStoreDrawer");
      expect(src, `${rel} must not reference kfStoreOpen`).not.toContain("kfStoreOpen");
      expect(src, `${rel} must not reference setKfStoreOpen`).not.toContain("setKfStoreOpen");
      expect(src, `${rel} must not expose a KF Store trigger`).not.toContain("KF Store");
    }
  });

  it("removes /app/key/chat/simulator from app-page-routes.ts", () => {
    const routes = readRel("lib/app-page-routes.ts");
    expect(routes).not.toContain("/app/key/chat/simulator");
  });
});
