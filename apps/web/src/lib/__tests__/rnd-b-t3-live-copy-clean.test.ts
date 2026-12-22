/**
 * RND-B Packet 3 (F10 / D-161 / D-337):
 * Live web components must not display "copilot" or "autopilot" user-facing
 * claims while KEY uses AI Assistant / Delegations wording.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const WEB_SRC = resolve(__dirname, "../..");

const CLEANED_FILES = [
  "app/app/profile/components/readiness-tab.tsx",
  "components/ai/ai-preferences-panel.tsx",
  "components/blueprint/ai-preferences-panel.tsx",
  "lib/walkthrough-definitions.ts",
  "app/app/crm/pipeline/pipeline-tab-content.tsx",
  "app/app/keyflow-command/components/unified-calendar.tsx",
  "app/app/marketing/studio/components/viral-studio-client.tsx",
];

describe("RND-B Packet 3 (D-161, D-337, F10): cleaned live files carry no copilot/autopilot user copy", () => {
  it.each(CLEANED_FILES)("%s has no user-facing copilot or autopilot claims", (relPath) => {
    const src = readFileSync(resolve(WEB_SRC, relPath), "utf8");
    const forbiddenCopy = [
      /\bfinancial copilot\b/i,
      /\bai copilot\b/i,
      /\btrusted autopilot\b/i,
      /\bbounded autopilot\b/i,
      /label:\s*["']Autopilot["']/,
      /\}\s*autopilot\b/,
    ];
    for (const pattern of forbiddenCopy) {
      expect(src, `${relPath} matched forbidden user copy ${pattern}`).not.toMatch(pattern);
    }
  });
});
