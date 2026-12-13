/**
 * NAV-B-HIDE-2 (Step 7, Part 2, D-152) static census:
 *   - Every Part 2 hidden route family has a layout.tsx wearing <DormantFeatureGate flag="...">
 *   - /app/key/page.tsx (Worker page) wears <DormantFeatureGate flag="automationPack" moduleKey="key_extras">
 *   - /app/key/chat remains UNGATED (V1 live chat surface)
 *   - Every single hidden route from packages/shared V1_HIDDEN_MODULES that appears in nav-config.ts
 *     carries a dormantFlag (so production defaults hide 100% of non-legacy deferred screens)
 */
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { v1HiddenModuleForPath } from "@keyflow/shared";
import { hubNav, buildSections, moreNav } from "../nav-config";

const WEB_SRC = path.resolve(__dirname, "../..");
const APP_DIR = path.join(WEB_SRC, "app/app");

const PART_2_GATED_LAYOUTS: ReadonlyArray<string> = [
  "marketing",
  "content-ops",
  "social",
  "marketing-flow",
  "whatsapp",
  "key-inbox",
  "projects",
  "work/projects",
  "plans",
  "change-orders",
  "performance",
  "operations-flow",
  "operations",
  "contracts",
  "legal",
  "evidence",
  "governance-flow",
  "market",
  "goals",
  "intelligence",
  "procurement",
  "assets",
  "portal",
  "capture",
  "data-inbox",
  "flows",
  "automations",
  "key-flows",
  "workflows",
  "people-flow",
  "temporal-flow",
  "key-modes",
  "key/voice-sessions",
  "key/voice-settings",
  "community",
  "learn",
  "marketplace",
];

describe("NAV-B-HIDE-2 Part 2 census", () => {
  it("gates every Part 2 hidden route directory behind DormantFeatureGate in layout.tsx (and communicate/campaigns on its page)", () => {
    const missing: string[] = [];
    for (const route of PART_2_GATED_LAYOUTS) {
      const layoutPath = path.join(APP_DIR, route, "layout.tsx");
      if (!fs.existsSync(layoutPath)) {
        missing.push(`/app/${route}: missing layout.tsx`);
        continue;
      }
      const src = fs.readFileSync(layoutPath, "utf8");
      if (!/<DormantFeatureGate\s[^>]*flag=["']\w+["']/.test(src)) {
        missing.push(`/app/${route}: layout.tsx missing <DormantFeatureGate flag="...">`);
      }
    }
    const campaignsPage = fs.readFileSync(path.join(APP_DIR, "communicate/campaigns/page.tsx"), "utf8");
    if (!/<DormantFeatureGate\s[^>]*flag=["']contentScheduler["']/.test(campaignsPage)) {
      missing.push("/app/communicate/campaigns: page.tsx missing <DormantFeatureGate flag=\"contentScheduler\">");
    }
    expect(missing).toEqual([]);
  });

  it("gates /app/key Worker page behind DormantFeatureGate while keeping /app/key/chat live and ungated", () => {
    const workerSrc = fs.readFileSync(path.join(APP_DIR, "key/page.tsx"), "utf8");
    expect(workerSrc).toMatch(/<DormantFeatureGate[^>]*moduleKey="key_extras"/);
    expect(fs.existsSync(path.join(APP_DIR, "key/layout.tsx"))).toBe(false);
    expect(fs.existsSync(path.join(APP_DIR, "key/chat/layout.tsx"))).toBe(false);
  });

  it("tags EVERY hidden V1_HIDDEN_MODULES route in nav-config.ts with dormantFlag (zero production menu leaks)", () => {
    const allItems = [
      ...hubNav.flatMap((h) => h.items),
      ...buildSections.flatMap((s) => s.items),
      ...moreNav,
    ];
    const leaks = allItems
      .filter((item) => {
        const cleanHref = item.href.split("?")[0];
        const hidden = v1HiddenModuleForPath(cleanHref);
        return Boolean(hidden) && !item.dormantFlag;
      })
      .map((item) => `${item.label} (${item.href})`);
    expect(leaks).toEqual([]);
  });
});
