import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

const WEB_SRC = path.resolve(__dirname, "../../..");
const APP_DIR = path.join(WEB_SRC, "app", "app");

function walkProductionTsFiles(dir: string, acc: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "__tests__" || entry.name === "node_modules") continue;
      walkProductionTsFiles(full, acc);
    } else if (
      /\.(tsx|ts)$/.test(entry.name) &&
      !/\.(test|spec)\.(tsx|ts)$/.test(entry.name)
    ) {
      acc.push(full);
    }
  }
  return acc;
}

/**
 * Permanent shrink-only UI Accessibility, Light Mode & Mobile Hygiene CI Ratchet (UI-Wave 6).
 * Ceilings may ONLY decrease over time as remaining UI waves merge — never raise them.
 */
const SHRINK_ONLY_CEILINGS = {
  /** Hardcoded dark slate/zinc backgrounds that break Light Mode contrast. */
  darkHardcodes: 201,
  /** Blocking native window.confirm/alert/prompt calls instead of themed ConfirmDialog/toast. */
  nativeDialogs: 42,
  /** Hover-only actions invisible on touch phones (`opacity-0 group-hover:opacity-100` without `md:` prefix). */
  hoverOnlyTouchHidden: 85,
  /** Legacy `100vh` usages that clip under mobile Safari/Chrome dynamic address bar & soft keyboard. */
  legacy100vh: 22,
  /** Layout-thrashing `transition-all` classes instead of targeted `transition-colors`/`transition-transform`. */
  transitionAll: 724,
} as const;

const REQUIRED_HUB_BOUNDARIES = [
  "bookings",
  "commerce",
  "crm",
  "data-inbox",
  "events",
  "expenses",
  "financial-flow",
  "flows",
  "governance-flow",
  "marketing-flow",
  "onboarding",
  "operations-flow",
  "people-flow",
  "settings",
  "temporal-flow",
] as const;

describe("UI Accessibility, Light Mode & Mobile Hygiene Shrink-Only Ratchet (UI-Wave 6)", () => {
  it("never regresses above shrink-only ceilings for dark hardcodes, native dialogs, touch-hidden actions, 100vh, or transition-all", () => {
    const files = walkProductionTsFiles(WEB_SRC);
    expect(files.length).toBeGreaterThan(500);

    const measured = {
      darkHardcodes: 0,
      nativeDialogs: 0,
      hoverOnlyTouchHidden: 0,
      legacy100vh: 0,
      transitionAll: 0,
    };

    for (const file of files) {
      const src = fs.readFileSync(file, "utf8");
      measured.darkHardcodes += (src.match(/\b(?:bg-slate-900|bg-slate-950|bg-zinc-900|bg-zinc-950)\b/g) ?? []).length;
      measured.nativeDialogs += (src.match(/\bwindow\.(?:confirm|alert|prompt)\(/g) ?? []).length;
      measured.hoverOnlyTouchHidden += (src.match(/(?<!md:)opacity-0 group-hover:opacity-100/g) ?? []).length;
      measured.legacy100vh += (src.match(/100vh/g) ?? []).length;
      measured.transitionAll += (src.match(/\btransition-all\b/g) ?? []).length;
    }

    expect(measured.darkHardcodes).toBeLessThanOrEqual(SHRINK_ONLY_CEILINGS.darkHardcodes);
    expect(measured.nativeDialogs).toBeLessThanOrEqual(SHRINK_ONLY_CEILINGS.nativeDialogs);
    expect(measured.hoverOnlyTouchHidden).toBeLessThanOrEqual(SHRINK_ONLY_CEILINGS.hoverOnlyTouchHidden);
    expect(measured.legacy100vh).toBeLessThanOrEqual(SHRINK_ONLY_CEILINGS.legacy100vh);
    expect(measured.transitionAll).toBeLessThanOrEqual(SHRINK_ONLY_CEILINGS.transitionAll);
  });

  it("enforces route-level loading.tsx and error.tsx boundaries on all core /app/* business hubs", () => {
    const missing: string[] = [];
    for (const hub of REQUIRED_HUB_BOUNDARIES) {
      const dir = path.join(APP_DIR, hub);
      if (!fs.existsSync(path.join(dir, "loading.tsx"))) missing.push(`${hub}/loading.tsx`);
      if (!fs.existsSync(path.join(dir, "error.tsx"))) missing.push(`${hub}/error.tsx`);
    }
    expect(missing).toEqual([]);
  });
});
