"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  FileWarning,
  MessageSquareText,
  Send,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import {
  evaluateContractRisk,
  extractDecisionsAndRuleProposals,
  listCustomOrderSchemas,
  validateCustomOrder,
  type CustomOrderSchema,
} from "@keyflow/shared";
import { createApprovalRequest } from "@/lib/client";
import { getStoredBusinessId } from "@/lib/workspace";
import { showRefusal, answerFromThrown } from "@/lib/failure-kit";

interface GovernanceScreeningPanelProps {
  onApprovalCreated?: () => void;
}

export function GovernanceScreeningPanel({ onApprovalCreated }: GovernanceScreeningPanelProps) {
  const businessId = getStoredBusinessId();
  const schemas = useMemo(() => listCustomOrderSchemas(), []);

  // 1. Contract Risk Screener state
  const [contractTitle, setContractTitle] = useState("Supplier / Vendor Agreement");
  const [contractText, setContractText] = useState("");
  const [submittingContract, setSubmittingContract] = useState(false);

  const contractEvaluation = useMemo(() => {
    const trimmed = contractText.trim();
    if (!trimmed) return null;
    const blocks = trimmed
      .split(/\n{2,}/)
      .map((chunk, idx) => {
        const lines = chunk.split("\n").map((l) => l.trim()).filter(Boolean);
        return {
          title: lines.length > 1 ? lines[0] : `Clause ${idx + 1}`,
          body: lines.length > 1 ? lines.slice(1).join(" ") : lines[0] ?? "",
        };
      })
      .filter((c) => c.body.length > 0);
    return evaluateContractRisk({
      contractId: contractTitle.trim() || "draft_contract",
      clauses: blocks,
    });
  }, [contractTitle, contractText]);

  // 2. Organizational Memory (Chat Digest -> Rule Proposals) state
  const [transcriptText, setTranscriptText] = useState("");
  const [submittingRuleId, setSubmittingRuleId] = useState<string | null>(null);

  const memoryDigest = useMemo(() => {
    const trimmed = transcriptText.trim();
    if (!trimmed) return null;
    const lines = trimmed
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
    const messages = lines.map((line, idx) => {
      const colonIdx = line.indexOf(":");
      const hasSpeaker = colonIdx > 0 && colonIdx < 32 && !/^(policy|rule|approved)$/i.test(line.slice(0, colonIdx).trim());
      return {
        messageId: `msg_${idx + 1}`,
        speakerId: hasSpeaker ? line.slice(0, colonIdx).trim() : "team_member",
        timestampIso: new Date().toISOString(),
        text: hasSpeaker ? line.slice(colonIdx + 1).trim() : line,
      };
    });
    return extractDecisionsAndRuleProposals({
      businessId: businessId ?? "preview",
      threadId: "approvals_digest",
      messages,
    });
  }, [transcriptText, businessId]);

  // 3. Global Custom-Order Completeness & Non-PHI Gate state
  const [selectedSchemaId, setSelectedSchemaId] = useState<string>(schemas[0]?.schemaId ?? "custom_acoustic_device");
  const activeSchema: CustomOrderSchema = useMemo(
    () => schemas.find((s) => s.schemaId === selectedSchemaId) ?? schemas[0],
    [schemas, selectedSchemaId],
  );
  const [orderPayloadJson, setOrderPayloadJson] = useState<string>(
    JSON.stringify(
      {
        orderReference: "ORD-2026-001",
        supplierId: "sup_verified_01",
      },
      null,
      2,
    ),
  );

  const orderValidation = useMemo(() => {
    try {
      const parsed = JSON.parse(orderPayloadJson) as Record<string, unknown>;
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        return { parseError: "Payload must be a JSON object.", result: null };
      }
      return { parseError: null, result: validateCustomOrder(activeSchema, parsed) };
    } catch (__nfErr) { console.warn(`[governance-screening-panel] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));
      return { parseError: "Invalid JSON syntax.", result: null };
    }
  }, [activeSchema, orderPayloadJson]);

  const handleEscalateContract = async () => {
    if (!businessId || !contractEvaluation) {
      toast.error("Select a business and paste contract clauses first.");
      return;
    }
    setSubmittingContract(true);
    try {
      const flagSummary = contractEvaluation.flags
        .map((f) => `[${f.severity}] ${f.code}: ${f.recommendation}`)
        .join("\n");
      const res = await createApprovalRequest(businessId, {
        requestType: "contract_legal_escalation",
        title: `Contract Risk Escalation: ${contractTitle} (${contractEvaluation.riskLevel} · ${contractEvaluation.riskScore}/100)`,
        description: `${contractEvaluation.escalationReason ?? "Contract review submitted."}\n\n${flagSummary}`,
        steps: [{ stepOrder: 0, approverId: "legal_owner_review" }],
      });
      if (showRefusal(res, { what: "submit this contract legal escalation" })) return;
      toast.success("Contract legal escalation submitted to Approvals queue.");
      onApprovalCreated?.();
    } catch (err) {
      console.warn(`[governance-screening-panel] non-fatal error:`, err instanceof Error ? err.message : String(err));
      showRefusal(answerFromThrown(err), { what: "submit this contract legal escalation" });
    } finally {
      setSubmittingContract(false);
    }
  };

  const handleSubmitRuleProposal = async (proposalId: string, category: string, statement: string) => {
    if (!businessId) {
      toast.error("Select a business before submitting a rule proposal.");
      return;
    }
    setSubmittingRuleId(proposalId);
    try {
      const res = await createApprovalRequest(businessId, {
        requestType: "business_rule_proposal",
        title: `Proposed ${category} Rule (${proposalId})`,
        description: `${statement}\n\nGovernance invariant: Extracted deterministically from transcript; never auto-applied until human owner approval.`,
        steps: [{ stepOrder: 0, approverId: "owner_policy_review" }],
      });
      if (showRefusal(res, { what: "submit this rule proposal" })) return;
      toast.success("Rule proposal queued for owner approval.");
      onApprovalCreated?.();
    } catch (err) {
      console.warn(`[governance-screening-panel] non-fatal error:`, err instanceof Error ? err.message : String(err));
      showRefusal(answerFromThrown(err), { what: "submit this rule proposal" });
    } finally {
      setSubmittingRuleId(null);
    }
  };

  return (
    <div className="space-y-6" data-testid="governance-screening-panel">
      {/* 1. Contract Risk Classifier & Legal Escalation Gate */}
      <section className="rounded-xl border bg-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileWarning className="h-5 w-5 text-primary" />
            <div>
              <h2 className="text-base font-semibold">Contract Risk Screener & Legal Escalation Gate</h2>
              <p className="text-xs text-muted-foreground">
                Deterministic zero-LLM clause scanner for unlimited liability, broad IP transfer, unilateral changes, auto-renewal lock-ins, and Non-PHI indemnity boundaries.
              </p>
            </div>
          </div>
          {contractEvaluation && (
            <span
              data-testid="contract-risk-badge"
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
                contractEvaluation.legalEscalationRequired
                  ? "bg-red-500/10 text-red-700 dark:text-red-300 border border-red-500/30"
                  : contractEvaluation.riskLevel === "MEDIUM"
                    ? "bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/30"
                    : "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30"
              }`}
            >
              {contractEvaluation.legalEscalationRequired ? (
                <ShieldAlert className="h-3.5 w-3.5" />
              ) : (
                <ShieldCheck className="h-3.5 w-3.5" />
              )}
              {contractEvaluation.riskLevel} · {contractEvaluation.riskScore}/100
            </span>
          )}
        </div>

        <div className="grid gap-3">
          <input
            type="text"
            aria-label="Contract title"
            value={contractTitle}
            onChange={(e) => setContractTitle(e.target.value)}
            className="rounded-lg border bg-background px-3 py-2 text-sm"
            placeholder="Contract title (e.g. Equipment Supply Agreement)"
          />
          <textarea
            aria-label="Paste contract clauses to screen"
            data-testid="contract-clauses-input"
            rows={4}
            value={contractText}
            onChange={(e) => setContractText(e.target.value)}
            className="rounded-lg border bg-background px-3 py-2 text-sm font-mono"
            placeholder="Paste contract clauses separated by blank lines..."
          />
        </div>

        {contractEvaluation && (
          <div className="space-y-3" data-testid="contract-evaluation-results">
            {contractEvaluation.flags.length === 0 ? (
              <div className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/5 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="h-4 w-4" />
                No high- or medium-risk clause patterns detected.
              </div>
            ) : (
              <div className="space-y-2">
                {contractEvaluation.flags.map((flag, i) => (
                  <div
                    key={`${flag.code}-${i}`}
                    data-testid={`contract-flag-${flag.code}`}
                    className="rounded-lg border bg-muted/30 p-3 text-xs space-y-1"
                  >
                    <div className="flex items-center gap-2 font-semibold">
                      <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                      <span>[{flag.severity}] {flag.code}</span>
                      <span className="text-muted-foreground font-normal">({flag.clauseTitle})</span>
                    </div>
                    <div className="text-muted-foreground">Matched: &ldquo;{flag.matchedExcerpt}&rdquo;</div>
                    <div>Recommendation: {flag.recommendation}</div>
                  </div>
                ))}
              </div>
            )}

            {contractEvaluation.legalEscalationRequired && (
              <button
                type="button"
                data-testid="escalate-contract-btn"
                disabled={submittingContract}
                onClick={() => void handleEscalateContract()}
                className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-xs font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-60"
              >
                <Send className="h-3.5 w-3.5" />
                {submittingContract ? "Submitting..." : "Create Legal Escalation Approval"}
              </button>
            )}
          </div>
        )}
      </section>

      {/* 2. Organizational Memory: Chat Digest -> Proposed Business Rules */}
      <section className="rounded-xl border bg-card p-5 space-y-4">
        <div className="flex items-center gap-2">
          <MessageSquareText className="h-5 w-5 text-primary" />
          <div>
            <h2 className="text-base font-semibold">Organizational Memory: Transcript → Proposed Rules</h2>
            <p className="text-xs text-muted-foreground">
              Extracts explicit decisions &amp; versioned business rule proposals deterministically. Proposed rules are NEVER auto-applied without owner approval.
            </p>
          </div>
        </div>

        <textarea
          aria-label="Paste team or chat transcript"
          data-testid="memory-transcript-input"
          rows={4}
          value={transcriptText}
          onChange={(e) => setTranscriptText(e.target.value)}
          className="w-full rounded-lg border bg-background px-3 py-2 text-sm font-mono"
          placeholder="Example:&#10;Owner: Going forward, always require dual approval on supplier orders over $1,000.&#10;Manager: Decided we will send 6-month recall reminders via WhatsApp after consent."
        />

        {memoryDigest && (
          <div className="space-y-3" data-testid="memory-digest-results">
            <div className="text-xs text-muted-foreground">
              Extracted <strong>{memoryDigest.decisions.length}</strong> decision(s) and{" "}
              <strong>{memoryDigest.ruleProposals.length}</strong> rule proposal(s) (all{" "}
              <code>PROPOSED · autoApplied=false</code>).
            </div>
            {memoryDigest.ruleProposals.map((prop) => (
              <div
                key={prop.proposalId}
                data-testid={`rule-proposal-${prop.proposalId}`}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted/30 p-3 text-xs"
              >
                <div className="space-y-0.5 min-w-0 flex-1">
                  <div className="font-semibold">
                    v{prop.ruleVersion} · {prop.category} · {prop.status}
                  </div>
                  <div className="text-muted-foreground">{prop.ruleStatement}</div>
                </div>
                <button
                  type="button"
                  data-testid={`submit-rule-${prop.proposalId}`}
                  disabled={submittingRuleId === prop.proposalId}
                  onClick={() => void handleSubmitRuleProposal(prop.proposalId, prop.category, prop.ruleStatement)}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-primary/40 bg-primary/10 px-3 py-1.5 text-xs font-medium text-primary hover:bg-primary/20 disabled:opacity-60"
                >
                  <Send className="h-3 w-3" />
                  Submit for Approval
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 3. Declarative Global Custom-Order Completeness & Non-PHI Gate */}
      <section className="rounded-xl border bg-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ClipboardCheck className="h-5 w-5 text-primary" />
            <div>
              <h2 className="text-base font-semibold">Global Custom-Order Gate (Multi-Industry Schema Validator)</h2>
              <p className="text-xs text-muted-foreground">
                Validates required technical specs, dual-role sign-offs, and fail-closed Non-PHI boundaries across any custom-order vertical.
              </p>
            </div>
          </div>
          <select
            aria-label="Select custom order schema"
            data-testid="custom-order-schema-select"
            value={activeSchema.schemaId}
            onChange={(e) => setSelectedSchemaId(e.target.value)}
            className="rounded-lg border bg-background px-3 py-1.5 text-xs font-medium"
          >
            {schemas.map((s) => (
              <option key={s.schemaId} value={s.schemaId}>
                {s.title} ({s.industryLabel})
              </option>
            ))}
          </select>
        </div>

        <textarea
          aria-label="Custom order JSON payload"
          data-testid="custom-order-payload-input"
          rows={5}
          value={orderPayloadJson}
          onChange={(e) => setOrderPayloadJson(e.target.value)}
          className="w-full rounded-lg border bg-background px-3 py-2 text-xs font-mono"
        />

        {orderValidation.parseError ? (
          <div className="text-xs text-red-600">{orderValidation.parseError}</div>
        ) : (
          orderValidation.result && (
            <div className="rounded-lg border bg-muted/30 p-3 text-xs space-y-1.5" data-testid="custom-order-result">
              <div className="font-semibold">
                Status:{" "}
                {orderValidation.result.readyForSubmission
                  ? "READY FOR SUPPLIER / PRODUCTION SUBMISSION"
                  : "BLOCKED — INCOMPLETE OR REQUIRES SIGN-OFF"}
              </div>
              {orderValidation.result.missingFields.length > 0 && (
                <div>Missing fields: {orderValidation.result.missingFields.join(", ")}</div>
              )}
              {orderValidation.result.missingApprovals.length > 0 && (
                <div>Missing sign-offs: {orderValidation.result.missingApprovals.join(", ")}</div>
              )}
              {orderValidation.result.phiViolations.length > 0 && (
                <div className="text-red-600 font-semibold">
                  Non-PHI Violations: {orderValidation.result.phiViolations.join(" | ")}
                </div>
              )}
            </div>
          )
        )}
      </section>
    </div>
  );
}
