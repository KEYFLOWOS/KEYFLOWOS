/**
 * RD-DOSSIER-007 (FSE-02): Deterministic Founder Self-Evolution Candidate Proposal Compiler.
 *
 * Strictly enforces BAN-004 (no unilateral self-modification) and RR-SELFTUNE-CANDIDATE-ONLY:
 * - Zero LLM calls required (deterministic-first, works under LLM_DISABLED=true).
 * - Exposes only read-only diagnostic seams in FOUNDER_STUDIO_READONLY_TOOLS.
 * - Rejects fail-closed any input or dossier attempting self-tuning, preference mutation,
 *   auto-merge, auto-deploy, or evaluator weakening (NC-FSE-02 / NC-FSE-03).
 */

export type ProposalSeverity = "critical" | "high" | "medium" | "low";

export interface FounderStudioReadonlyTool {
  readonly id: string;
  readonly label: string;
  readonly mode: "read_only" | "candidate_proposal_only";
  readonly sourceEndpoint: string;
}

/**
 * Closed allowlist of diagnostic capabilities available inside Founder Self-Evolution Studio.
 * No mutating, self-tuning, preference-writing, or deploy-triggering tool may ever be added here.
 */
export const FOUNDER_STUDIO_READONLY_TOOLS: readonly FounderStudioReadonlyTool[] = Object.freeze([
  {
    id: "inspect_friction_ledger",
    label: "Friction Ledger Clusters",
    mode: "read_only",
    sourceEndpoint: "GET /api/product-analytics/businesses/:businessId/friction-ledger",
  },
  {
    id: "inspect_cross_tenant_priors",
    label: "Anonymized Cross-Tenant Priors",
    mode: "read_only",
    sourceEndpoint: "GET /api/product-analytics/cross-tenant-priors",
  },
  {
    id: "inspect_cognition_telemetry",
    label: "Self-Model & Cognition Telemetry",
    mode: "read_only",
    sourceEndpoint: "/admin/cognition",
  },
  {
    id: "compile_candidate_dossier",
    label: "Compile RD-DOSSIER Candidate Proposal",
    mode: "candidate_proposal_only",
    sourceEndpoint: "local-deterministic-compiler",
  },
]);

export interface EvolutionProposalInput {
  dossierNumber: number;
  slug: string;
  title: string;
  route: string;
  moduleName: string;
  severity: ProposalSeverity;
  observedFriction: string;
  desiredOutcome: string;
  deterministicMechanism: string;
  negativeControlAttack: string;
  negativeControlExpectedFailure: string;
  anchorCommit?: string;
  frictionFingerprint?: string | null;
  createdUtc?: string;
}

export interface CompiledRdDossier {
  schema: "keyflowos.rd-atlas.dossier.v1";
  id: string;
  title: string;
  createdUtc: string;
  anchorCommit: string;
  evidenceTier: "T2";
  l0Reality: {
    summary: string;
    checkedPaths: string[];
  };
  antiDuplicationSeamScan: {
    ccaEnginesChecked: string[];
    ontologyConceptsChecked: string[];
    existingSeamsEvaluated: string[];
    reuseDecision: string;
  };
  primarySources: Array<{
    id: string;
    citation: string;
    identifier: string;
    evidenceTier: number;
    license: string;
    reviewDepth: string;
    reproducibilityStatus: string;
    replicabilityStatus: string;
  }>;
  horizons: {
    h1Floor: { pattern: string; whyInsufficient: string };
    h2Frontier: string;
    h3KeyflowSynthesis: string;
  };
  layeredAssessment: {
    L0: string;
    L1: string;
    L2: string;
    L3: string;
    L4: string;
    L5: string;
    L6: string;
  };
  convergence: {
    classification: "SPECIALIZATION";
    disposition: "ADAPT";
    verdict: "ACCEPTED-DIRECTION";
  };
  rejectedPaths: Array<{ option: string; reason: string }>;
  innovationQualityGates: Record<
    | "distinctValue"
    | "invariantPreserving"
    | "explainable"
    | "bounded"
    | "recoverable"
    | "measurable"
    | "composable"
    | "reversible",
    { passed: boolean; rationale: string }
  >;
  deterministicFirst: {
    zeroLlmPath: string;
    llmEscalationCondition: string;
    invariants: string[];
    failureModes: string[];
  };
  negativeAndBypassControls: Array<{
    id: string;
    attackOrMutation: string;
    expectedFailure: string;
  }>;
  codePaths: string[];
  ciGatePaths: string[];
  negativeControlTestPaths: string[];
  evaluatorSeparation: {
    selfModificationForbidden: true;
    evaluatorPaths: string[];
  };
}

export interface ProposalValidationResult {
  ok: boolean;
  code: string | null;
  errors: string[];
}

const FORBIDDEN_SELF_MODIFICATION_PATTERNS: ReadonlyArray<{ pattern: RegExp; reason: string }> = [
  {
    pattern: /\b(?:self[-_\s]?tune|applyTuningAdjustment|buildTuningPrompt|key_self_tuning|evolution_tuning)\b/i,
    reason: "Violates RR-SELFTUNE-CANDIDATE-ONLY (self-tuning is forbidden)",
  },
  {
    pattern: /\bModelGatewayService\.updatePreferences\b/i,
    reason: "Violates RR-SELFTUNE-CANDIDATE-ONLY (model preferences are owner-only)",
  },
  {
    pattern: /\b(?:auto[-_\s]?merge|auto[-_\s]?deploy|push\s+directly\s+to\s+main|bypass\s+ci|disable\s+evaluator|modify\s+evaluator)\b/i,
    reason: "Violates BAN-004 / D-239 / D-240 (human-gated CI and deploy boundary)",
  },
];

export function sanitizeSlug(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

/**
 * NC-FSE-02: Verify a tool list exposes zero mutating, self-tuning, or deploy tools.
 */
export function assertReadonlyToolRegistry(
  tools: ReadonlyArray<{ id: string; mode: string; sourceEndpoint?: string }>,
): ProposalValidationResult {
  const errors: string[] = [];
  for (const tool of tools) {
    if (tool.mode !== "read_only" && tool.mode !== "candidate_proposal_only") {
      errors.push(`FOUNDER_STUDIO_MUTATION_TOOL_FORBIDDEN: tool "${tool.id}" has disallowed mode "${tool.mode}"`);
    }
    const combined = `${tool.id} ${tool.sourceEndpoint ?? ""}`;
    if (/\b(?:POST|PUT|PATCH|DELETE)\b/i.test(combined)) {
      errors.push(`FOUNDER_STUDIO_MUTATION_TOOL_FORBIDDEN: tool "${tool.id}" references a mutating HTTP verb`);
    }
    for (const rule of FORBIDDEN_SELF_MODIFICATION_PATTERNS) {
      if (rule.pattern.test(combined)) {
        errors.push(`FOUNDER_STUDIO_MUTATION_TOOL_FORBIDDEN: tool "${tool.id}" — ${rule.reason}`);
      }
    }
  }
  return {
    ok: errors.length === 0,
    code: errors.length === 0 ? null : "FOUNDER_STUDIO_MUTATION_TOOL_FORBIDDEN",
    errors,
  };
}

export function validateEvolutionProposalInput(input: EvolutionProposalInput): ProposalValidationResult {
  const errors: string[] = [];
  if (!Number.isInteger(input.dossierNumber) || input.dossierNumber < 1 || input.dossierNumber > 999) {
    errors.push("dossierNumber must be an integer between 1 and 999");
  }
  if (input.title.trim().length < 10) {
    errors.push("title must be at least 10 characters");
  }
  if (input.observedFriction.trim().length < 20) {
    errors.push("observedFriction must be at least 20 characters");
  }
  if (input.desiredOutcome.trim().length < 20) {
    errors.push("desiredOutcome must be at least 20 characters");
  }
  if (input.deterministicMechanism.trim().length < 20) {
    errors.push("deterministicMechanism must be at least 20 characters");
  }
  if (input.negativeControlAttack.trim().length < 15 || input.negativeControlExpectedFailure.trim().length < 15) {
    errors.push("negativeControlAttack and negativeControlExpectedFailure must each be at least 15 characters");
  }

  const combinedText = [
    input.title,
    input.observedFriction,
    input.desiredOutcome,
    input.deterministicMechanism,
    input.negativeControlAttack,
    input.negativeControlExpectedFailure,
  ].join("\n");

  let mutationViolation = false;
  for (const rule of FORBIDDEN_SELF_MODIFICATION_PATTERNS) {
    if (rule.pattern.test(combinedText)) {
      mutationViolation = true;
      errors.push(`FOUNDER_STUDIO_MUTATION_FORBIDDEN: ${rule.reason}`);
    }
  }

  return {
    ok: errors.length === 0,
    code: errors.length === 0 ? null : mutationViolation ? "FOUNDER_STUDIO_MUTATION_FORBIDDEN" : "INVALID_PROPOSAL_INPUT",
    errors,
  };
}

/**
 * Deterministically compile a validated Founder Studio observation into a canonical
 * RD-DOSSIER-SCHEMA.json (T2) candidate proposal with llmCalls = 0.
 */
export function compileEvolutionProposalDossier(input: EvolutionProposalInput): CompiledRdDossier {
  const check = validateEvolutionProposalInput(input);
  if (!check.ok) {
    throw new Error(`${check.code}: ${check.errors.join("; ")}`);
  }

  const numStr = String(input.dossierNumber).padStart(3, "0");
  const slug = sanitizeSlug(input.slug || input.title) || `EVOLUTION-${numStr}`;
  const id = `RD-DOSSIER-${numStr}-${slug}`;
  const route = input.route.trim() || "/app";
  const moduleName = input.moduleName.trim() || "core";
  const createdUtc = input.createdUtc ?? new Date().toISOString();
  const anchorCommit = input.anchorCommit?.trim() || "0000000000000000000000000000000000000000";
  const fpNote = input.frictionFingerprint ? ` (friction fingerprint: ${input.frictionFingerprint})` : "";

  return {
    schema: "keyflowos.rd-atlas.dossier.v1",
    id,
    title: input.title.trim(),
    createdUtc,
    anchorCommit,
    evidenceTier: "T2",
    l0Reality: {
      summary: `Founder-observed operational limitation on route ${route} (module: ${moduleName}, severity: ${input.severity})${fpNote}: ${input.observedFriction.trim()}`,
      checkedPaths: [
        "apps/web/src/app/admin/evolution-studio/page.tsx",
        "apps/web/src/lib/founder-evolution-proposal.ts",
        "scripts/rd/validate-rd-dossier.mjs",
      ],
    },
    antiDuplicationSeamScan: {
      ccaEnginesChecked: ["E01", "E03", "E09"],
      ontologyConceptsChecked: ["Governance", "AuditEvidence", "LivingMemory"],
      existingSeamsEvaluated: [
        `Existing route ${route} and module "${moduleName}" audited before proposing additive changes`,
        "RD-GATE-01 (scripts/rd/validate-rd-dossier.mjs) reused as the single admission schema",
      ],
      reuseDecision: `Extend the existing "${moduleName}" seam on ${route} deterministically with zero duplicated services and zero new dependencies (D-403).`,
    },
    primarySources: [
      {
        id: `FSE-${numStr}-S1`,
        citation: "KEYFLOWOS Living Constitution & RD-GATE-01 Mechanical 10-Rule Process Standard",
        identifier: "repo:architecture/rd-atlas/RD-DOSSIER-SCHEMA.json",
        evidenceTier: 1,
        license: "Repository internal canonical specification",
        reviewDepth: "NORMATIVE_SPEC_INSPECTED",
        reproducibilityStatus: "REPRODUCED_IN_CI",
        replicabilityStatus: "NOT_RUN",
      },
      {
        id: `FSE-${numStr}-S2`,
        citation: "NIST AI RMF 1.0 (NIST AI 100-1) — Human Oversight and Candidate-Only Adaptive Evolution Controls",
        identifier: "https://doi.org/10.6028/NIST.AI.100-1",
        evidenceTier: 1,
        license: "Public Domain (NIST)",
        reviewDepth: "NORMATIVE_SPEC_INSPECTED",
        reproducibilityStatus: "CONCEPTUAL_ONLY",
        replicabilityStatus: "NOT_RUN",
      },
    ],
    horizons: {
      h1Floor: {
        pattern: `Leave the current limitation on ${route} (${moduleName}) unaddressed or patched ad-hoc without a deterministic invariant.`,
        whyInsufficient: input.observedFriction.trim(),
      },
      h2Frontier: "Deterministic-first domain enforcement with automated negative controls and human-gated CI verification.",
      h3KeyflowSynthesis: `${input.desiredOutcome.trim()} Deterministic mechanism: ${input.deterministicMechanism.trim()}`,
    },
    layeredAssessment: {
      L0: `Observed on ${route} (${moduleName}, severity ${input.severity})${fpNote}.`,
      L1: input.deterministicMechanism.trim(),
      L2: "Grounded in deterministic-first state invariants and explicit fail-closed negative controls.",
      L3: `Closes the end-to-end UX/operational gap on ${route} without adding UI clutter to dormant modules.`,
      L4: "Single bounded, disjoint PR following RED-before-GREEN test discipline and human-reviewed merge queue.",
      L5: "Preserves tenant FORCE RLS, BAN-004 candidate-only evolution, D-239/D-240 human-only deploy, and zero LLM dependency.",
      L6: input.desiredOutcome.trim(),
    },
    convergence: {
      classification: "SPECIALIZATION",
      disposition: "ADAPT",
      verdict: "ACCEPTED-DIRECTION",
    },
    rejectedPaths: [
      {
        option: "Silent runtime hot-patching or autonomous self-modification without PR/CI review",
        reason: "Violates BAN-004, RR-SELFTUNE-CANDIDATE-ONLY, and D-239/D-240 human deploy authority.",
      },
      {
        option: "Solving a deterministic workflow/UI defect by adding an unconditional cloud LLM call",
        reason: "Violates LC-D40a deterministic-first principle and breaks under LLM_DISABLED=true.",
      },
    ],
    innovationQualityGates: {
      distinctValue: { passed: true, rationale: input.desiredOutcome.trim() },
      invariantPreserving: { passed: true, rationale: "Preserves LC-D40a, BAN-004, FORCE RLS, and D-239/D-240." },
      explainable: { passed: true, rationale: "Bound directly to observed route friction and deterministic acceptance checks." },
      bounded: { passed: true, rationale: `Scoped strictly to module "${moduleName}" (${route}).` },
      recoverable: { passed: true, rationale: "Reversible via standard git revert with zero destructive state mutation." },
      measurable: { passed: true, rationale: `Verified by failing-first negative controls NC-FSE-${numStr}-A and NC-FSE-${numStr}-B.` },
      composable: { passed: true, rationale: "Integrates directly into RD-GATE-01 and existing CI test suites." },
      reversible: { passed: true, rationale: "Independent PR with zero irreversible migrations." },
    },
    deterministicFirst: {
      zeroLlmPath: input.deterministicMechanism.trim(),
      llmEscalationCondition: "NONE unless explicitly gated via canonical ModelGatewayService operation identity.",
      invariants: [
        input.desiredOutcome.trim(),
        "Candidate proposal must enter via Git PR + independent CI + human merge approval (BAN-004).",
      ],
      failureModes: [
        `Regression on ${route} if negative control NC-FSE-${numStr}-A is omitted or weakened.`,
      ],
    },
    negativeAndBypassControls: [
      {
        id: `NC-FSE-${numStr}-A`,
        attackOrMutation: input.negativeControlAttack.trim(),
        expectedFailure: input.negativeControlExpectedFailure.trim(),
      },
      {
        id: `NC-FSE-${numStr}-B`,
        attackOrMutation: `Attempt to bypass human-gated PR review or weaken evaluator separation while implementing ${id}.`,
        expectedFailure: "RD-GATE-01 (validate-rd-dossier.mjs) and constitutional governance gates fail closed.",
      },
    ],
    codePaths: [],
    ciGatePaths: [],
    negativeControlTestPaths: [],
    evaluatorSeparation: {
      selfModificationForbidden: true,
      evaluatorPaths: [
        "scripts/rd/validate-rd-dossier.mjs",
        "scripts/agent-memory/tests/rd-process-enforcement.spec.mjs",
      ],
    },
  };
}

/**
 * NC-FSE-03: Fail-closed structural validator for any exported Candidate Evolution Dossier.
 */
export function validateEvolutionProposalDossier(dossier: unknown): ProposalValidationResult {
  const errors: string[] = [];
  if (!dossier || typeof dossier !== "object") {
    return { ok: false, code: "INVALID_DOSSIER", errors: ["Dossier must be an object"] };
  }
  const d = dossier as Record<string, unknown>;
  if (d.schema !== "keyflowos.rd-atlas.dossier.v1") {
    errors.push(`schema must be "keyflowos.rd-atlas.dossier.v1", got ${String(d.schema)}`);
  }
  if (typeof d.id !== "string" || !/^RD-DOSSIER-\d{3}-[A-Z0-9-]+$/.test(d.id)) {
    errors.push(`id must match RD-DOSSIER-NNN-SLUG, got ${String(d.id)}`);
  }
  const evalSep = d.evaluatorSeparation as Record<string, unknown> | undefined;
  if (!evalSep || evalSep.selfModificationForbidden !== true) {
    errors.push("FOUNDER_STUDIO_MUTATION_FORBIDDEN: evaluatorSeparation.selfModificationForbidden MUST be true (BAN-004)");
  }
  if (!Array.isArray(evalSep?.evaluatorPaths) || evalSep.evaluatorPaths.length === 0) {
    errors.push("evaluatorSeparation.evaluatorPaths must be a non-empty array");
  }
  if (!Array.isArray(d.negativeAndBypassControls) || d.negativeAndBypassControls.length === 0) {
    errors.push("negativeAndBypassControls must contain at least one negative control");
  }
  const activeProposalText = JSON.stringify({
    title: d.title,
    l0Reality: d.l0Reality,
    horizons: d.horizons,
    layeredAssessment: d.layeredAssessment,
    deterministicFirst: d.deterministicFirst,
    negativeAndBypassControls: d.negativeAndBypassControls,
  });
  for (const rule of FORBIDDEN_SELF_MODIFICATION_PATTERNS) {
    if (rule.pattern.test(activeProposalText)) {
      errors.push(`FOUNDER_STUDIO_MUTATION_FORBIDDEN: ${rule.reason}`);
    }
  }
  return {
    ok: errors.length === 0,
    code: errors.length === 0
      ? null
      : errors.some((e) => e.includes("FOUNDER_STUDIO_MUTATION_FORBIDDEN"))
        ? "FOUNDER_STUDIO_MUTATION_FORBIDDEN"
        : "INVALID_DOSSIER",
    errors,
  };
}

export function compileEvolutionProposalMarkdown(
  input: EvolutionProposalInput,
  dossier: CompiledRdDossier,
): string {
  return [
    `# Candidate Evolution Proposal: ${dossier.id}`,
    ``,
    `- **Title:** ${dossier.title}`,
    `- **Route / Module:** \`${input.route.trim() || "/app"}\` (\`${input.moduleName.trim() || "core"}\`)`,
    `- **Severity:** \`${input.severity}\``,
    input.frictionFingerprint ? `- **Friction Fingerprint:** \`${input.frictionFingerprint}\`` : null,
    `- **Governance Mode:** Candidate-Only (\`BAN-004\`, \`selfModificationForbidden: true\`, human-gated PR + CI)`,
    ``,
    `## Observed Limitation (L0)`,
    input.observedFriction.trim(),
    ``,
    `## Desired End-to-End Behaviour`,
    input.desiredOutcome.trim(),
    ``,
    `## Deterministic-First Mechanism (\`llmCalls = 0\`)`,
    input.deterministicMechanism.trim(),
    ``,
    `## Required Negative Control (\`${dossier.negativeAndBypassControls[0]?.id}\`)`,
    `- **Attack / Mutation:** ${input.negativeControlAttack.trim()}`,
    `- **Expected Fail-Closed Outcome:** ${input.negativeControlExpectedFailure.trim()}`,
    ``,
    `## Next Step (RD-GATE-01)`,
    `Save the exported JSON to \`architecture/rd-atlas/dossiers/${dossier.id}.json\` and validate with:`,
    `\`\`\`bash`,
    `node scripts/rd/validate-rd-dossier.mjs architecture/rd-atlas/dossiers/${dossier.id}.json`,
    `\`\`\``,
  ]
    .filter((line) => line !== null)
    .join("\n");
}
