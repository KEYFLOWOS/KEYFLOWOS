"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Plus,
  Scale,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import { evaluateContractRisk } from "@keyflow/shared";

interface DraftClause {
  readonly id: string;
  readonly title: string;
  readonly body: string;
}

const CLEAN_SAMPLE_CLAUSES: readonly DraftClause[] = [
  {
    id: "clause-1",
    title: "Limitation of Liability",
    body: "Aggregate liability of either party is capped at total fees paid during the preceding 12 months.",
  },
  {
    id: "clause-2",
    title: "Termination & Notice",
    body: "Either party may terminate with 30 days prior written notice. Amendments require bilateral written sign-off.",
  },
];

const HIGH_RISK_SAMPLE_CLAUSES: readonly DraftClause[] = [
  {
    id: "clause-1",
    title: "Indemnity & Liability",
    body: "Vendor accepts unlimited liability and agrees to indemnify against all data breach claims including HIPAA business associate exposure.",
  },
  {
    id: "clause-2",
    title: "Term & Renewal",
    body: "This agreement shall automatically renew on an evergreen term unless cancelled 90 days prior, and Customer may terminate at any time without notice.",
  },
];

export function ContractRiskScreenerPanel() {
  const [expanded, setExpanded] = useState(false);
  const [contractRef, setContractRef] = useState("DRAFT-CONTRACT-001");
  const [clauses, setClauses] = useState<readonly DraftClause[]>(CLEAN_SAMPLE_CLAUSES);

  const evaluation = useMemo(
    () =>
      evaluateContractRisk({
        contractId: contractRef.trim() || "DRAFT-CONTRACT",
        clauses: clauses.map((c) => ({ title: c.title, body: c.body })),
      }),
    [contractRef, clauses],
  );

  const handleUpdateClause = (id: string, field: "title" | "body", value: string) => {
    setClauses((prev) =>
      prev.map((c) => (c.id === id ? { ...c, [field]: value } : c)),
    );
  };

  const handleAddClause = () => {
    setClauses((prev) => [
      ...prev,
      {
        id: `clause-${Date.now()}-${prev.length + 1}`,
        title: `Clause ${prev.length + 1}`,
        body: "",
      },
    ]);
  };

  const handleRemoveClause = (id: string) => {
    setClauses((prev) => (prev.length > 1 ? prev.filter((c) => c.id !== id) : prev));
  };

  const riskBadgeStyle =
    evaluation.overallRisk === "HIGH"
      ? "border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-400"
      : evaluation.overallRisk === "MEDIUM"
        ? "border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400"
        : evaluation.overallRisk === "LOW"
          ? "border-blue-500/30 bg-blue-500/10 text-blue-600 dark:text-blue-400"
          : "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400";

  return (
    <section
      aria-label="Deterministic Contract Risk Screener"
      className="mt-4 rounded-xl border border-border/50 bg-card/50"
    >
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
        className="w-full flex items-center justify-between gap-2 px-4 py-3 text-left hover:bg-muted/20 transition-colors rounded-xl"
      >
        <div className="flex items-center gap-2 min-w-0">
          <Scale className="w-4 h-4 text-indigo-500 shrink-0" />
          <div className="min-w-0">
            <div className="text-xs font-semibold text-foreground truncate">
              Deterministic Contract Risk &amp; Legal Escalation Screener
            </div>
            <div className="text-[11px] text-muted-foreground">
              Screen clauses for liability, IP, auto-renewal, exclusivity &amp; PHI risk · 0 LLM calls
            </div>
          </div>
        </div>
        {expanded ? (
          <ChevronUp className="w-4 h-4 text-muted-foreground shrink-0" />
        ) : (
          <ChevronDown className="w-4 h-4 text-muted-foreground shrink-0" />
        )}
      </button>

      {expanded && (
        <div className="px-4 pb-4 pt-2 border-t border-border/40 space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div className="min-w-[200px] flex-1">
              <label
                htmlFor="contract-screener-ref"
                className="block text-[11px] font-medium text-foreground/80 mb-1"
              >
                Contract Reference
              </label>
              <input
                id="contract-screener-ref"
                type="text"
                value={contractRef}
                onChange={(e) => setContractRef(e.target.value)}
                className="w-full rounded-md border border-border/60 bg-background px-2.5 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-ring"
              />
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setClauses(CLEAN_SAMPLE_CLAUSES)}
                className="h-8 px-2.5 rounded-md border border-border text-[11px] font-medium text-muted-foreground hover:text-foreground hover:bg-muted/30"
              >
                Load Clean Sample
              </button>
              <button
                type="button"
                onClick={() => setClauses(HIGH_RISK_SAMPLE_CLAUSES)}
                className="h-8 px-2.5 rounded-md border border-border text-[11px] font-medium text-muted-foreground hover:text-foreground hover:bg-muted/30"
              >
                Load High-Risk Sample
              </button>
              <button
                type="button"
                onClick={handleAddClause}
                className="inline-flex items-center gap-1 h-8 px-2.5 rounded-md border border-border text-[11px] font-medium text-foreground hover:bg-muted/30"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Clause
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border font-semibold ${riskBadgeStyle}`}
            >
              {evaluation.overallRisk === "CLEAR" ? (
                <CheckCircle2 className="w-3 h-3" />
              ) : (
                <AlertTriangle className="w-3 h-3" />
              )}
              Risk: {evaluation.overallRisk} ({evaluation.riskScore}/100)
            </span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-border/60 bg-muted/30 text-foreground/80">
              Flags: <strong>{evaluation.flags.length}</strong>
            </span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-border/60 bg-muted/30 text-foreground/80">
              LLM calls: <strong>{evaluation.llmCalls}</strong>
            </span>
          </div>

          {evaluation.legalEscalationRequired && (
            <div
              role="alert"
              className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-600 dark:text-red-400 flex items-start gap-2"
            >
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold">Legal Escalation Required</div>
                <div className="text-[11px] mt-0.5">{evaluation.escalationReason}</div>
              </div>
            </div>
          )}

          <div className="space-y-2.5">
            {clauses.map((clause, index) => (
              <div
                key={clause.id}
                className="rounded-lg border border-border/50 bg-background/60 p-3 space-y-2"
              >
                <div className="flex items-center gap-2">
                  <input
                    aria-label={`Clause ${index + 1} title`}
                    type="text"
                    value={clause.title}
                    onChange={(e) => handleUpdateClause(clause.id, "title", e.target.value)}
                    placeholder="Clause heading"
                    className="flex-1 rounded-md border border-border/60 bg-background px-2 py-1 text-xs font-medium focus:outline-none focus:ring-1 focus:ring-ring"
                  />
                  {clauses.length > 1 && (
                    <button
                      type="button"
                      aria-label={`Remove clause ${index + 1}`}
                      onClick={() => handleRemoveClause(clause.id)}
                      className="p-1.5 rounded-md text-muted-foreground hover:text-destructive hover:bg-muted/30"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <textarea
                  aria-label={`Clause ${index + 1} text`}
                  rows={2}
                  value={clause.body}
                  onChange={(e) => handleUpdateClause(clause.id, "body", e.target.value)}
                  placeholder="Paste clause text to screen deterministically..."
                  className="w-full rounded-md border border-border/60 bg-background p-2 text-xs focus:outline-none focus:ring-1 focus:ring-ring resize-y"
                />
              </div>
            ))}
          </div>

          {evaluation.flags.length > 0 && (
            <div className="space-y-2">
              <div className="text-[11px] font-semibold text-foreground/90">
                Detected Risk Flags ({evaluation.flags.length})
              </div>
              <ul className="space-y-2">
                {evaluation.flags.map((flag, i) => (
                  <li
                    key={`${flag.code}-${flag.clauseTitle}-${i}`}
                    className="rounded-lg border border-border/50 bg-background/70 p-2.5 text-xs space-y-1"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-foreground">
                        {flag.code} · {flag.clauseTitle}
                      </span>
                      <span
                        className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                          flag.severity === "HIGH"
                            ? "border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-400"
                            : "border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400"
                        }`}
                      >
                        {flag.severity}
                      </span>
                    </div>
                    <div className="text-[11px] text-muted-foreground">
                      Matched: <code className="text-foreground/90">{flag.matchedExcerpt}</code>
                    </div>
                    <div className="text-[11px] text-foreground/80">
                      Recommendation: {flag.recommendation}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
