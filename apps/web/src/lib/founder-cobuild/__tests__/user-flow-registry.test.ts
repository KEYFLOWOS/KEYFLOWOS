import { describe, it, expect } from "vitest";
import {
  buildRefinementHandoffPrompt,
  computeFlowProgress,
  END_TO_END_USER_FLOWS,
  parseLiveCssTweak,
  resolveRouteSourceFile,
} from "../user-flow-registry";

describe("founder-cobuild user-flow-registry", () => {
  it("defines 7 end-to-end user flows with 28 valid internal checkpoints", () => {
    expect(END_TO_END_USER_FLOWS).toHaveLength(7);
    const allSteps = END_TO_END_USER_FLOWS.flatMap((f) => f.steps);
    expect(allSteps).toHaveLength(28);
    for (const step of allSteps) {
      expect(step.href.startsWith("/")).toBe(true);
      expect(step.verifyHint.length).toBeGreaterThan(10);
    }
  });

  it("maps live browser paths deterministically to Next.js App Router source files", () => {
    expect(resolveRouteSourceFile("/")).toBe("apps/web/src/app/page.tsx");
    expect(resolveRouteSourceFile("/app/key/void")).toBe("apps/web/src/app/app/key/void/page.tsx");
    expect(resolveRouteSourceFile("/app/commerce/invoices/inv_99")).toBe(
      "apps/web/src/app/app/commerce/invoices/[id]/page.tsx",
    );
    expect(resolveRouteSourceFile("/app/crm/contacts/ct_42?tab=notes")).toBe(
      "apps/web/src/app/app/crm/contacts/[contactId]/page.tsx",
    );
  });

  it("computes flow testing progress accurately", () => {
    const progress = computeFlowProgress({
      "f1-home": "passed",
      "f1-signup": "passed",
      "f1-login": "polish",
      "f2-launch": "broken",
    });
    expect(progress.total).toBe(28);
    expect(progress.passed).toBe(2);
    expect(progress.polish).toBe(1);
    expect(progress.broken).toBe(1);
    expect(progress.untested).toBe(24);
    expect(progress.percent).toBe(7);
  });

  it("parses instant <50ms live CSS visual tweaks and reset cleanly", () => {
    const darker = parseLiveCssTweak("Make the cards darker with more teal glow");
    expect(darker).not.toBeNull();
    expect(darker?.cssVars["--kf-card"]).toBeDefined();
    expect(darker?.cssVars["--kf-accent2"]).toBeDefined();

    const reset = parseLiveCssTweak("reset visual tweaks");
    expect(reset?.reset).toBe(true);
  });

  it("compiles a file-pinned multi-LLM handoff packet with element & taste context", () => {
    const md = buildRefinementHandoffPrompt({
      prompt: "Make the header slimmer on mobile",
      brain: "antigravity",
      flowLabel: "Flow 3",
      stepLabel: "Invoices",
      tasteRules: ["Obsidian Void x Aurora", "0px mobile overflow"],
      observation: {
        pathname: "/app/commerce/invoices",
        sourceFile: "apps/web/src/app/app/commerce/invoices/page.tsx",
        viewportWidth: 390,
        viewportHeight: 844,
        horizontalOverflowPx: 0,
        consoleErrors: [],
        selectedElement: {
          tag: "header",
          text: "Invoices",
          selector: "header.page-top",
          width: 390,
          height: 88,
        },
      },
    });
    expect(md).toContain("apps/web/src/app/app/commerce/invoices/page.tsx");
    expect(md).toContain("390x844");
    expect(md).toContain("header.page-top");
    expect(md).toContain("Obsidian Void x Aurora");
  });
});
