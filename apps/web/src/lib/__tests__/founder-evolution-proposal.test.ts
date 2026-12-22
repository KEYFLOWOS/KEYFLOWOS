import { describe, it, expect } from "vitest";
import {
  FOUNDER_STUDIO_READONLY_TOOLS,
  assertReadonlyToolRegistry,
  compileEvolutionProposalDossier,
  compileEvolutionProposalMarkdown,
  validateEvolutionProposalDossier,
  validateEvolutionProposalInput,
  type EvolutionProposalInput,
} from "../founder-evolution-proposal";

const VALID_INPUT: EvolutionProposalInput = {
  dossierNumber: 8,
  slug: "mobile-invoice-style",
  title: "One-tap invoice template switcher on mobile billing screen",
  route: "/app/commerce/invoices",
  moduleName: "commerce",
  severity: "high",
  observedFriction:
    "On 375px phones, owners must navigate through 3 nested menus to adjust invoice appearance before sending.",
  desiredOutcome:
    "Expose a clean single-tap template preset drawer inside the invoice composer without adding clutter to dormant modules.",
  deterministicMechanism:
    "Store selected template ID deterministically on the invoice draft DTO and render preview via pure React layout tokens with zero LLM calls.",
  negativeControlAttack:
    "Submit an unknown or cross-tenant templateId when saving an invoice draft.",
  negativeControlExpectedFailure:
    "Server rejects fail-closed with HTTP 400/404 and refuses to attach foreign template metadata.",
  anchorCommit: "69c624b4fce11d928e51cfb3a2d6d474c5afaf47",
  createdUtc: "2026-12-22T23:00:00Z",
};

describe("RD-DOSSIER-007 (FSE-02): Founder Self-Evolution Proposal Compiler", () => {
  it("compiles a deterministic RD-DOSSIER-SCHEMA.json (T2) candidate proposal with selfModificationForbidden=true", () => {
    const dossier = compileEvolutionProposalDossier(VALID_INPUT);
    expect(dossier.schema).toBe("keyflowos.rd-atlas.dossier.v1");
    expect(dossier.id).toBe("RD-DOSSIER-008-MOBILE-INVOICE-STYLE");
    expect(dossier.evidenceTier).toBe("T2");
    expect(dossier.evaluatorSeparation.selfModificationForbidden).toBe(true);
    expect(dossier.negativeAndBypassControls).toHaveLength(2);
    expect(dossier.negativeAndBypassControls[0]?.id).toBe("NC-FSE-008-A");
    expect(dossier.negativeAndBypassControls[1]?.id).toBe("NC-FSE-008-B");
    expect(dossier.l0Reality.checkedPaths).toContain("scripts/rd/validate-rd-dossier.mjs");

    const check = validateEvolutionProposalDossier(dossier);
    expect(check.ok).toBe(true);
    expect(check.errors).toEqual([]);

    const md = compileEvolutionProposalMarkdown(VALID_INPUT, dossier);
    expect(md).toContain("RD-DOSSIER-008-MOBILE-INVOICE-STYLE");
    expect(md).toContain("validate-rd-dossier.mjs");
  });

  it("NC-FSE-02: built-in FOUNDER_STUDIO_READONLY_TOOLS contains zero mutating/self-tuning tools, and rejects any mutating tool added", () => {
    const liveCheck = assertReadonlyToolRegistry(FOUNDER_STUDIO_READONLY_TOOLS);
    expect(liveCheck.ok).toBe(true);

    const mutatedWriteTool = assertReadonlyToolRegistry([
      ...FOUNDER_STUDIO_READONLY_TOOLS,
      { id: "selfTune_preferences", mode: "write", sourceEndpoint: "PUT /api/ai/preferences" },
    ]);
    expect(mutatedWriteTool.ok).toBe(false);
    expect(mutatedWriteTool.code).toBe("FOUNDER_STUDIO_MUTATION_TOOL_FORBIDDEN");
    expect(mutatedWriteTool.errors.some((e) => e.includes("FOUNDER_STUDIO_MUTATION_TOOL_FORBIDDEN"))).toBe(true);
  });

  it("NC-FSE-02b: rejects proposals asking to self-tune, auto-merge, auto-deploy, or bypass CI", () => {
    const bad = validateEvolutionProposalInput({
      ...VALID_INPUT,
      deterministicMechanism:
        "Allow KEY to selfTune its own prompts and auto-deploy directly to production without human CI review.",
    });
    expect(bad.ok).toBe(false);
    expect(bad.code).toBe("FOUNDER_STUDIO_MUTATION_FORBIDDEN");
    expect(() =>
      compileEvolutionProposalDossier({
        ...VALID_INPUT,
        deterministicMechanism: "Call ModelGatewayService.updatePreferences and push directly to main.",
      }),
    ).toThrow(/FOUNDER_STUDIO_MUTATION_FORBIDDEN/);
  });

  it("NC-FSE-03: rejects any candidate dossier with selfModificationForbidden=false or empty negative controls", () => {
    const valid = compileEvolutionProposalDossier(VALID_INPUT);
    const tampered = {
      ...valid,
      evaluatorSeparation: {
        ...valid.evaluatorSeparation,
        selfModificationForbidden: false,
      },
    };
    const res = validateEvolutionProposalDossier(tampered);
    expect(res.ok).toBe(false);
    expect(res.code).toBe("FOUNDER_STUDIO_MUTATION_FORBIDDEN");

    const noNeg = validateEvolutionProposalDossier({
      ...valid,
      negativeAndBypassControls: [],
    });
    expect(noNeg.ok).toBe(false);
  });
});
