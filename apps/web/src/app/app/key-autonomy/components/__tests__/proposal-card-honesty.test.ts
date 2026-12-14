import { describe, it, expect } from "vitest";
import { resolveBlockedProposalMessage } from "../proposal-card";

describe("BG-4 (LC-D56 Lens 3): Honest Norman UX signifiers for BLOCKED proposals", () => {
  it("prefers explicit boundaryExplanation over fallback text", () => {
    expect(
      resolveBlockedProposalMessage({
        boundaryExplanation: "KEY_SAFE_MODE is active; Tier 2 writes are held.",
        denialReason: "policy denied",
        failureReason: "failed",
        blockedBy: "Genome",
        denialCode: "SAFE_MODE_ACTIVE",
      }),
    ).toBe("KEY_SAFE_MODE is active; Tier 2 writes are held.");
  });

  it("falls back to denialReason, then failureReason, then blockedBy, then denialCode without falsely blaming KEY Genome readiness", () => {
    expect(
      resolveBlockedProposalMessage({
        denialReason: "Missing approval from business owner.",
      }),
    ).toBe("Missing approval from business owner.");

    expect(
      resolveBlockedProposalMessage({
        failureReason: "Ethical boundary refused external send.",
      }),
    ).toBe("Ethical boundary refused external send.");

    expect(
      resolveBlockedProposalMessage({
        denialCode: "ETHICS_GATE_REFUSED",
      }),
    ).toBe("Execution was blocked by action boundary (ETHICS_GATE_REFUSED).");

    expect(resolveBlockedProposalMessage({})).not.toContain("KEY Genome readiness");
  });
});
