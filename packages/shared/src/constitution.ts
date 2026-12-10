/**
 * Runtime Constitutional Contract exported from the KEYFLOW OS Living Constitution
 * (owner decisions LC-D7c, LC-D11, LC-D40, LC-D41).
 *
 * Zero external dependencies. Mirrors packages/shared/constitution/{ONTOLOGY,MECHANISM-MAP,POLICY-PACK}.json.
 */

export const TRUTH_CLASSES = [
  "IMPLEMENTED",
  "PROVEN",
  "TARGET",
  "HISTORICAL",
  "EXTERNAL",
  "INFERENCE",
  "OPEN",
  "DEPRECATED",
  "LC",
] as const;

export type TruthClass = (typeof TRUTH_CLASSES)[number];

export const COMPUTATIONAL_MECHANISMS = [
  "MECH:M01", // deterministic_code
  "MECH:M02", // rules_engine
  "MECH:M03", // optimization_solver
  "MECH:M04", // durable_workflow
  "MECH:M05", // knowledge_graph_ontology
  "MECH:M06", // classical_statistics
  "MECH:M07", // deterministic_search
  "MECH:M08", // decision_tree_heuristic
  "MECH:M09", // static_analysis_verifier
  "MECH:M10", // deterministic_compiler
  "MECH:M11", // language_model (gated escalation only; requires llmJustification)
  "MECH:M12", // human_judgement (licensed / legal / physical / policy authority)
] as const;

export type ComputationalMechanism = (typeof COMPUTATIONAL_MECHANISMS)[number];

export const ZERO_AI_MECHANISMS: ReadonlySet<ComputationalMechanism> = new Set([
  "MECH:M01",
  "MECH:M02",
  "MECH:M03",
  "MECH:M04",
  "MECH:M05",
  "MECH:M06",
  "MECH:M07",
  "MECH:M08",
  "MECH:M09",
  "MECH:M10",
]);

export const FIVE_WAY_ACCOUNTING = [
  "eliminated",
  "automated",
  "ai_assisted",
  "human_retained",
  "new_work_created",
] as const;

export type FiveWayAccounting = (typeof FIVE_WAY_ACCOUNTING)[number];

/**
 * Six prohibited synonyms banned under LIB-01907 §6 / C11.9 / LC-D41.
 */
export const PROHIBITED_SYNONYMS = [
  "BeliefVersion",
  "FactRevision",
  "TruthRevision",
  "GenomeRevisionRecord",
  "KnowledgeApproval",
  "LearningConfidenceGate",
] as const;

export type ProhibitedSynonym = (typeof PROHIBITED_SYNONYMS)[number];

export const CONSTITUTIONAL_HARD_BANS = [
  { id: "BAN-001", rule: "prisma db push forbidden in production & CI deploy scripts", source: "C09.2 / EG-015" },
  { id: "BAN-002", rule: "No new key-cortex direct execution/approval imports bypassing Flow substrate", source: "ADR-0001 / EG-019" },
  { id: "BAN-003", rule: "No new direct ModelGatewayService callers bypassing centralized AI metering", source: "RND-P / EG-014" },
  { id: "BAN-004", rule: "No KEY auto-applying self/genome evolution proposals without explicit human ruling", source: "D-336 / EG-022" },
  { id: "BAN-005", rule: "No scoping Payment, MarketplaceOrder, or WebhookEvent with tenant WhereUniqueInput", source: "C05.2 / LIB-00280" },
  { id: "BAN-006", rule: "No new inline @Body() object literal types bypassing NestJS ValidationPipe", source: "C05.9 / EG-025" },
  { id: "BAN-007", rule: "No @Cron or setInterval scheduler ignoring DISABLE_SCHEDULERS=1 / NODE_ENV=test", source: "C09 / EG-023" },
] as const;

/**
 * Returns true if the given computational mechanism runs with zero AI/LLM calls (M01-M10).
 */
export function isZeroAiDeterministic(mechanism: ComputationalMechanism): boolean {
  return ZERO_AI_MECHANISMS.has(mechanism);
}

/**
 * Deterministic-First escalation guard (LC-D7c / LC-D40a / C01.10).
 * Throws if an operation requests MECH:M11 (language_model) without an explicit
 * >=20-character justification explaining why M01-M10 cannot perform the task.
 */
export function assertMechanismSelection(
  mechanism: ComputationalMechanism,
  llmJustification?: string | null,
): void {
  if (mechanism === "MECH:M11") {
    if (!llmJustification || llmJustification.trim().length < 20) {
      throw new Error(
        "UNJUSTIFIED_LLM_ESCALATION: LC-D40a requires an explicit llmJustification (>=20 chars) proving why M01-M10 deterministic mechanisms cannot perform this task.",
      );
    }
  }
}

/**
 * Throws if an identifier collides with any LIB-01907 §6 prohibited synonym.
 */
export function assertNoProhibitedSynonym(identifier: string): void {
  const lower = identifier.trim().toLowerCase();
  for (const banned of PROHIBITED_SYNONYMS) {
    if (lower === banned.toLowerCase()) {
      throw new Error(
        `PROHIBITED_SYNONYM: '${identifier}' is forbidden under LIB-01907 §6 / C11.9 / LC-D41.`,
      );
    }
  }
}
