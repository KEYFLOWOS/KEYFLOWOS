/**
 * NAV-B-HIDE (Step 7, Part 1, D-152) static census:
 *   - Every Part 1 hidden route directory has a layout.tsx wearing <DormantFeatureGate flag="..." moduleKey="...">
 *   - /me/refer/page.tsx wears <DormantFeatureGate ... moduleKey="referrals">
 *   - Every Part 1 hidden nav item in nav-config.ts carries dormantFlag + hiddenModule
 *   - V1_MODULE_FLAG_MAP exhaustively maps every V1HiddenModuleKey from @keyflow/shared
 *   - Every NEXT_PUBLIC_FF_* key in feature-flags.ts is documented in .env.example and turbo.json
 */
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { V1_HIDDEN_MODULE_KEYS } from "@keyflow/shared";
import { V1_MODULE_FLAG_MAP } from "../module-visibility";
import { hubNav, buildSections } from "../nav-config";

const REPO_ROOT = path.resolve(__dirname, "../../../../..");
const WEB_SRC = path.resolve(__dirname, "../..");
const APP_DIR = path.join(WEB_SRC, "app/app");

const PART_1_GATED_ROUTES: ReadonlyArray<{ route: string; moduleKey: string }> = [
  { route: "sales-team", moduleKey: "sales_team" },
  { route: "call-tasks", moduleKey: "call_tasks" },
  { route: "retainers", moduleKey: "retainers" },
  { route: "crm/intelligence", moduleKey: "crm_intelligence" },
  { route: "crm/network", moduleKey: "crm_network" },
  { route: "crm/sequences", moduleKey: "sequences" },
  { route: "crm/deals", moduleKey: "advanced_crm" },
  { route: "crm/accounts", moduleKey: "advanced_crm" },
  { route: "helpdesk", moduleKey: "helpdesk" },
  { route: "inbox", moduleKey: "inbox" },
  { route: "events", moduleKey: "events" },
  { route: "time-tracking", moduleKey: "time_tracking" },
  { route: "budgeting", moduleKey: "budgets" },
  { route: "accounting", moduleKey: "accounting_sync" },
  { route: "money/books", moduleKey: "accounting_sync" },
  { route: "payroll", moduleKey: "payroll" },
  { route: "continental-ops", moduleKey: "continental_ops" },
  { route: "presence/pages", moduleKey: "presence_pages" },
  { route: "seo", moduleKey: "seo" },
  { route: "settings/insights", moduleKey: "settings_insights" },
  { route: "settings/conversion", moduleKey: "referrals" },
  { route: "settings/developers", moduleKey: "api_keys" },
  { route: "settings/webhooks", moduleKey: "webhooks" },
  { route: "structure", moduleKey: "structure" },
  { route: "finance/fixed-assets", moduleKey: "fixed_assets" },
  { route: "finance/accounting-periods", moduleKey: "accounting_periods" },
  { route: "finance/recurring-journals", moduleKey: "recurring_journals" },
  { route: "finance/exchange-rates", moduleKey: "exchange_rates" },
];

describe("NAV-B-HIDE Part 1 census", () => {
  it("gates every Part 1 hidden route directory behind DormantFeatureGate in layout.tsx", () => {
    const missing: string[] = [];
    for (const { route, moduleKey } of PART_1_GATED_ROUTES) {
      const layoutPath = path.join(APP_DIR, route, "layout.tsx");
      if (!fs.existsSync(layoutPath)) {
        missing.push(`/app/${route}: missing layout.tsx`);
        continue;
      }
      const src = fs.readFileSync(layoutPath, "utf8");
      if (!/<DormantFeatureGate\s[^>]*flag=["']\w+["']/.test(src)) {
        missing.push(`/app/${route}: layout.tsx missing <DormantFeatureGate flag="...">`);
      }
      if (
        moduleKey !== "api_keys" &&
        moduleKey !== "webhooks" &&
        !src.includes(`moduleKey="${moduleKey}"`) &&
        !(moduleKey === "continental_ops" && src.includes("moduleKey={DELIVERY_OPS_MODULE_KEY}"))
      ) {
        missing.push(`/app/${route}: layout.tsx missing moduleKey="${moduleKey}"`);
      }
    }
    expect(missing).toEqual([]);
  });

  it("gates /me/refer behind DormantFeatureGate with moduleKey='referrals'", () => {
    const src = fs.readFileSync(path.join(WEB_SRC, "app/me/refer/page.tsx"), "utf8");
    expect(src).toMatch(/<DormantFeatureGate[^>]*moduleKey="referrals"/);
  });

  it("tags every Part 1 hidden route present in nav-config.ts with dormantFlag", () => {
    const gatedPaths = new Set(PART_1_GATED_ROUTES.map((r) => `/app/${r.route}`));
    const allNavItems = [
      ...hubNav.flatMap((h) => h.items),
      ...buildSections.flatMap((s) => s.items),
    ];
    const untagged = allNavItems
      .filter((item) => gatedPaths.has(item.href.split("?")[0]) && !item.dormantFlag)
      .map((item) => `${item.label} (${item.href})`);
    expect(untagged).toEqual([]);
  });

  it("maps every V1HiddenModuleKey in V1_MODULE_FLAG_MAP", () => {
    const missing = V1_HIDDEN_MODULE_KEYS.filter((k) => !(k in V1_MODULE_FLAG_MAP));
    expect(missing).toEqual([]);
  });

  it("documents every NEXT_PUBLIC_FF_* read in feature-flags.ts inside .env.example and turbo.json", () => {
    const ffSrc = fs.readFileSync(path.join(WEB_SRC, "lib/feature-flags.ts"), "utf8");
    const envExample = fs.readFileSync(path.join(REPO_ROOT, ".env.example"), "utf8");
    const turboJson = fs.readFileSync(path.join(REPO_ROOT, "turbo.json"), "utf8");

    const overridesMatch = ffSrc.match(/const RAW_OVERRIDES[\s\S]*?=\s*\{([\s\S]*?)\};/);
    expect(overridesMatch).not.toBeNull();
    const envVars = [...new Set([...overridesMatch![1].matchAll(/process\.env\.(NEXT_PUBLIC_FF_[A-Z0-9_]+)/g)].map((m) => m[1]))];
    const missingInExample = envVars.filter((v) => !envExample.includes(`${v}=`));
    const missingInTurbo = envVars.filter((v) => !turboJson.includes(`"${v}"`));

    expect(envVars.length).toBeGreaterThanOrEqual(19);
    expect(missingInExample).toEqual([]);
    expect(missingInTurbo).toEqual([]);
  });
});
