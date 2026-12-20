/**
 * FU-L-074 (CLAIM-COPY-TRUE-ONLY, P1; owner rulings D-161, D-337, D-384, D-387 J5, D-389):
 * User-facing copy on live web surfaces must not claim "on autopilot", unimplemented
 * referral "50 AI credits", or "Autopilot" tab/panel headings (renamed to "AI Assistant").
 */
import fs from "node:fs";
import path from "node:path";
import { describe, it, expect } from "vitest";
import { claimIn, norm } from "./helpers/claim-classes";

const SRC = path.resolve(__dirname, "..");

const SURFACES = [
  { id: "F1/F2", file: "app/app/settings/invite/page.tsx" },
  { id: "F3", file: "app/directory/page.tsx" },
  { id: "F5-automations", file: "app/app/automations/page.tsx" },
  { id: "F5-contacts-actions", file: "components/contacts/autopilot-actions.tsx" },
  { id: "F5-ai-rules", file: "components/ai/autopilot-rules-settings.tsx" },
  { id: "F5-key-page", file: "app/app/key/page.tsx" },
  { id: "F5-reflex-panel", file: "app/app/key-autonomy/components/reflex-panel.tsx" },
] as const;

/** Extract user-facing copy literals (JSX text nodes, label/title/tooltip/aria-label/text/toast strings). */
function extractUserCopy(source: string): string[] {
  const hits: string[] = [];
  for (const m of source.matchAll(/(?:label|title|tooltip|aria-label|text)\s*[:=]\s*"([^"]+)"/g)) {
    hits.push(m[1]);
  }
  for (const m of source.matchAll(/toast\.(?:error|success|info|warning)\(\s*"([^"]+)"/g)) {
    hits.push(m[1]);
  }
  for (const m of source.matchAll(/>([^<>{}\n]+)</g)) {
    const trimmed = m[1].trim();
    if (trimmed) hits.push(trimmed);
  }
  return hits;
}

describe("FU-L-074 (D-161, D-337): no autopilot or unimplemented 50 AI credits claims in live surfaces", () => {
  for (const { id, file } of SURFACES) {
    it(`${id} (${file}) has no user-facing autopilot or 50 AI credits claims`, () => {
      const source = fs.readFileSync(path.join(SRC, file), "utf8");
      const copy = extractUserCopy(source);
      expect(copy.length, `${file} extracted user-facing copy`).toBeGreaterThan(0);

      for (const line of copy) {
        expect(line, `${id}: "${line}" must not use autopilot wording (D-161/D-337)`).not.toMatch(/\bautopilot\b/i);
        expect(line, `${id}: "${line}" must not claim unimplemented 50 AI credits`).not.toMatch(/50\s+AI\s+credits/i);
        expect(claimIn([norm(line)], "autopilot and real-time claims"), `${id}: "${line}" tripped claim-classes`).toBeUndefined();
      }
    });
  }
});
