"use client";

import { useMemo, useState } from "react";
import { ChevronDown, ChevronUp, Scale, ShieldCheck } from "lucide-react";
import {
  DISCOUNT_AND_REFUND_POLICY,
  LLM_ESCALATION_POLICY,
  evaluatePolicy,
  type PolicyDecision,
} from "@keyflow/shared";

const DECISION_STYLE: Record<PolicyDecision, string> = {
  allow: "border-emerald-500/30 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  escalate: "border-amber-500/30 bg-amber-500/15 text-amber-700 dark:text-amber-300",
  deny: "border-red-500/30 bg-red-500/15 text-red-700 dark:text-red-300",
};

export function PolicyGuardrailSimulator() {
  const [expanded, setExpanded] = useState(false);
  const [packKey, setPackKey] = useState<"commerce" | "llm">("commerce");

  // Commerce discount/refund facts
  const [actorRole, setActorRole] = useState<"OWNER" | "ADMIN" | "STAFF">("STAFF");
  const [action, setAction] = useState<"discount" | "refund">("refund");
  const [amount, setAmount] = useState("750");
  const [discountPct, setDiscountPct] = useState("25");

  // LC-D40a LLM escalation facts
  const [mechanism, setMechanism] = useState("MECH:M11");
  const [llmJustification, setLlmJustification] = useState("");

  const evaluation = useMemo(() => {
    if (packKey === "commerce") {
      const fact: Record<string, unknown> =
        action === "refund"
          ? { action: "refund", actorRole, amount: Number(amount) }
          : { action: "discount", actorRole, discountPct: Number(discountPct) };
      return evaluatePolicy(DISCOUNT_AND_REFUND_POLICY, fact);
    }
    return evaluatePolicy(LLM_ESCALATION_POLICY, {
      mechanism,
      llmJustification,
    });
  }, [packKey, actorRole, action, amount, discountPct, mechanism, llmJustification]);

  return (
    <section
      aria-label="Deterministic policy and guardrail simulator"
      className="rounded-xl border border-border bg-card shadow-xs"
    >
      <button
        type="button"
        data-testid="policy-simulator-toggle"
        aria-expanded={expanded}
        onClick={() => setExpanded((prev) => !prev)}
        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-muted/40 transition-colors min-h-[44px]"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <Scale className="h-4 w-4 shrink-0 text-primary" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold">
                Deterministic Policy &amp; Guardrail Simulator
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                <ShieldCheck className="h-3 w-3" />
                Engine E03 · Fail-Closed · 0 LLM calls
              </span>
            </div>
            <p className="text-xs text-muted-foreground truncate">
              Dry-run refund/discount authority limits and LC-D40a deterministic-first escalation rules.
            </p>
          </div>
        </div>
        {expanded ? (
          <ChevronUp className="h-4 w-4 shrink-0 text-muted-foreground" />
        ) : (
          <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
        )}
      </button>

      {expanded && (
        <div className="border-t border-border p-4 space-y-4" data-testid="policy-simulator-body">
          <div role="tablist" aria-label="Policy packs" className="inline-flex rounded-lg border border-border bg-muted/40 p-1 gap-1">
            <button
              type="button"
              role="tab"
              aria-selected={packKey === "commerce"}
              onClick={() => setPackKey("commerce")}
              className={`rounded-md px-3 py-1.5 text-xs font-medium min-h-[32px] ${
                packKey === "commerce" ? "bg-card text-foreground shadow-xs" : "text-muted-foreground"
              }`}
            >
              Discount &amp; Refund Policy
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={packKey === "llm"}
              onClick={() => setPackKey("llm")}
              className={`rounded-md px-3 py-1.5 text-xs font-medium min-h-[32px] ${
                packKey === "llm" ? "bg-card text-foreground shadow-xs" : "text-muted-foreground"
              }`}
            >
              LC-D40a LLM Escalation Gate
            </button>
          </div>

          {packKey === "commerce" ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <label className="space-y-1 text-xs">
                <span className="text-muted-foreground">Actor Role</span>
                <select
                  aria-label="Actor role"
                  value={actorRole}
                  onChange={(e) => setActorRole(e.target.value as "OWNER" | "ADMIN" | "STAFF")}
                  className="w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs"
                >
                  <option value="STAFF">Staff</option>
                  <option value="ADMIN">Admin</option>
                  <option value="OWNER">Owner</option>
                </select>
              </label>

              <label className="space-y-1 text-xs">
                <span className="text-muted-foreground">Operation</span>
                <select
                  aria-label="Commerce operation"
                  value={action}
                  onChange={(e) => setAction(e.target.value as "discount" | "refund")}
                  className="w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs"
                >
                  <option value="refund">Refund</option>
                  <option value="discount">Discount (%)</option>
                </select>
              </label>

              {action === "refund" ? (
                <label className="space-y-1 text-xs">
                  <span className="text-muted-foreground">Refund amount</span>
                  <input
                    type="number"
                    aria-label="Refund amount"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    className="w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs"
                  />
                </label>
              ) : (
                <label className="space-y-1 text-xs">
                  <span className="text-muted-foreground">Discount percentage (%)</span>
                  <input
                    type="number"
                    aria-label="Discount percentage"
                    value={discountPct}
                    onChange={(e) => setDiscountPct(e.target.value)}
                    className="w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs"
                  />
                </label>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-xs">
                <span className="text-muted-foreground">Computational Mechanism</span>
                <select
                  aria-label="Computational mechanism"
                  value={mechanism}
                  onChange={(e) => setMechanism(e.target.value)}
                  className="w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs"
                >
                  <option value="MECH:M03">MECH:M03 (Deterministic Constraint Solver)</option>
                  <option value="MECH:M06">MECH:M06 (Deterministic Statistics/Forecast)</option>
                  <option value="MECH:M11">MECH:M11 (LLM Language / Discovery Escalation)</option>
                  <option value="MECH:UNKNOWN">MECH:UNKNOWN (Unregistered — fail closed)</option>
                </select>
              </label>

              <label className="space-y-1 text-xs">
                <span className="text-muted-foreground">Machine-verifiable justification</span>
                <input
                  type="text"
                  aria-label="LLM escalation justification"
                  placeholder="Required for MECH:M11 (min 20 chars)"
                  value={llmJustification}
                  onChange={(e) => setLlmJustification(e.target.value)}
                  className="w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs"
                />
              </label>
            </div>
          )}

          <div
            className="rounded-lg border border-border bg-muted/20 p-3 space-y-2 text-xs"
            data-testid="policy-verdict-box"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span
                  className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold uppercase ${DECISION_STYLE[evaluation.decision]}`}
                >
                  {evaluation.decision}
                </span>
                <span className="font-mono text-[11px] text-muted-foreground">
                  {evaluation.matchedRuleId ?? "DEFAULT_FAIL_CLOSED"}
                </span>
              </div>
              {evaluation.escalationTier !== null && (
                <span className="text-[11px] font-medium text-amber-700 dark:text-amber-300">
                  Escalation Tier {evaluation.escalationTier}
                </span>
              )}
            </div>
            <p className="text-foreground">{evaluation.reason}</p>
            <div className="text-[11px] text-muted-foreground">
              Pack: <span className="font-mono">{evaluation.packId}</span> v{evaluation.packVersion} ·{" "}
              Evaluated {evaluation.trace.length} rule(s) deterministically.
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
