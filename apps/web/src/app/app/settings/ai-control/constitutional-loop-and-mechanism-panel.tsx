"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cpu,
  KeyRound,
  Lock,
} from "lucide-react";
import {
  GENESIS_COGNITIVE_OPERATIONS,
  computeLoopSettingsHash,
  evaluateGenesisMechanismGate,
  verifyScheduledLoopApproval,
  type ScheduledLoopApprovalEnvelope,
} from "@keyflow/shared";

interface ConstitutionalLoopAndMechanismPanelProps {
  businessId?: string | null;
}

const FIXED_TIMESTAMP_ISO = "2026-12-23T12:00:00Z";
const GENESIS_OP_IDS = Object.keys(GENESIS_COGNITIVE_OPERATIONS);

export function ConstitutionalLoopAndMechanismPanel({
  businessId,
}: ConstitutionalLoopAndMechanismPanelProps) {
  const [expanded, setExpanded] = useState(false);

  // RULE-D-380 Scheduled Loop Settings-Hash Verifier
  const [loopId, setLoopId] = useState("evening-sweep-loop");
  const [cadenceMinutes, setCadenceMinutes] = useState("60");
  const [maxAmountMinor, setMaxAmountMinor] = useState("25000");
  const [revoked, setRevoked] = useState(false);
  const [capturedEnvelope, setCapturedEnvelope] =
    useState<ScheduledLoopApprovalEnvelope | null>(null);

  // KG-04 / LC-D40a Genesis Mechanism Gate Simulator
  const [operationId, setOperationId] = useState<string>(
    GENESIS_OP_IDS[0] ?? "genesis_verify_gate",
  );
  const [deterministicAttempted, setDeterministicAttempted] = useState(true);
  const [deterministicResolved, setDeterministicResolved] = useState(true);
  const [requestLlmEscalation, setRequestLlmEscalation] = useState(false);
  const [llmJustification, setLlmJustification] = useState("");

  const activeBizId = businessId?.trim() || "workspace";

  const currentSettings = useMemo(
    () => ({
      cadenceMinutes: Number.isFinite(Number(cadenceMinutes)) ? Number(cadenceMinutes) : 60,
      maxAmountMinor: Number.isFinite(Number(maxAmountMinor)) ? Number(maxAmountMinor) : 0,
    }),
    [cadenceMinutes, maxAmountMinor],
  );

  const currentSettingsHash = useMemo(
    () => computeLoopSettingsHash(activeBizId, loopId.trim() || "loop", currentSettings),
    [activeBizId, loopId, currentSettings],
  );

  const effectiveEnvelope = useMemo<ScheduledLoopApprovalEnvelope | null>(() => {
    if (!capturedEnvelope) return null;
    return {
      ...capturedEnvelope,
      revokedAt: revoked ? FIXED_TIMESTAMP_ISO : null,
    };
  }, [capturedEnvelope, revoked]);

  const loopVerdict = useMemo(
    () =>
      verifyScheduledLoopApproval(effectiveEnvelope, {
        businessId: activeBizId,
        loopId: loopId.trim() || "loop",
        settings: currentSettings,
      }),
    [effectiveEnvelope, activeBizId, loopId, currentSettings],
  );

  const handleCaptureApproval = () => {
    setRevoked(false);
    setCapturedEnvelope({
      businessId: activeBizId,
      loopId: loopId.trim() || "loop",
      approvedByUserId: "owner_operator",
      settingsHash: currentSettingsHash,
      approvedAt: FIXED_TIMESTAMP_ISO,
      revokedAt: null,
      approverStillMember: true,
    });
  };

  const mechanismVerdict = useMemo(
    () =>
      evaluateGenesisMechanismGate({
        operationId,
        deterministicAttempted,
        deterministicResolved,
        requestLlmEscalation,
        llmJustification: llmJustification.trim() || undefined,
        nowIso: FIXED_TIMESTAMP_ISO,
      }),
    [
      operationId,
      deterministicAttempted,
      deterministicResolved,
      requestLlmEscalation,
      llmJustification,
    ],
  );

  return (
    <section
      aria-label="Constitutional Loop Hash and Genesis Mechanism Gate"
      className="rounded-xl border border-border/40 bg-card/40"
    >
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
        className="w-full flex items-center justify-between gap-2 px-4 py-3 text-left hover:bg-muted/20 transition-colors rounded-xl"
      >
        <div className="flex items-center gap-2 min-w-0">
          <Lock className="w-4 h-4 text-emerald-500 shrink-0" />
          <div className="min-w-0">
            <div className="text-xs font-semibold text-foreground truncate">
              Constitutional Loop Hash Verifier (D-380) &amp; Deterministic Mechanism Gate (LC-D40a)
            </div>
            <div className="text-[11px] text-muted-foreground">
              Detect settings-hash drift on scheduled loops &amp; verify fail-closed LLM escalation receipts · 0 LLM calls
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
        <div className="px-4 pb-4 pt-3 border-t border-border/30 space-y-5">
          {/* Part 1: RULE-D-380 Scheduled Loop Settings-Hash Verifier */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                <KeyRound className="w-3.5 h-3.5 text-amber-500" />
                Scheduled Loop Approval Settings-Hash Guard (RULE-D-380)
              </div>
              <button
                type="button"
                onClick={handleCaptureApproval}
                className="h-7 px-2.5 rounded-md bg-primary text-primary-foreground text-[11px] font-medium hover:bg-primary/90"
              >
                Capture Approval Envelope
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div className="space-y-1">
                <label htmlFor="guard-loop-id" className="block text-[11px] text-muted-foreground">
                  Loop ID
                </label>
                <input
                  id="guard-loop-id"
                  type="text"
                  value={loopId}
                  onChange={(e) => setLoopId(e.target.value)}
                  className="w-full rounded-md border border-border/50 bg-background px-2 py-1 text-xs"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="guard-cadence" className="block text-[11px] text-muted-foreground">
                  Cadence (minutes)
                </label>
                <input
                  id="guard-cadence"
                  type="number"
                  min={1}
                  value={cadenceMinutes}
                  onChange={(e) => setCadenceMinutes(e.target.value)}
                  className="w-full rounded-md border border-border/50 bg-background px-2 py-1 text-xs"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="guard-max-amount" className="block text-[11px] text-muted-foreground">
                  Max Autonomous Amount (minor)
                </label>
                <input
                  id="guard-max-amount"
                  type="number"
                  min={0}
                  value={maxAmountMinor}
                  onChange={(e) => setMaxAmountMinor(e.target.value)}
                  className="w-full rounded-md border border-border/50 bg-background px-2 py-1 text-xs"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span className="font-mono text-muted-foreground">
                Current Hash: {currentSettingsHash.slice(0, 16)}…
              </span>
              {capturedEnvelope && (
                <label className="inline-flex items-center gap-1.5 cursor-pointer text-foreground/80">
                  <input
                    type="checkbox"
                    checked={revoked}
                    onChange={(e) => setRevoked(e.target.checked)}
                  />
                  <span>Revoke Approval Envelope</span>
                </label>
              )}
            </div>

            {loopVerdict.valid ? (
              <div className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-600 dark:text-emerald-400 font-medium flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                LOOP_APPROVAL_VALID · Hash matched ({loopVerdict.settingsHash.slice(0, 12)}…)
              </div>
            ) : (
              <div
                role="alert"
                className="rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-600 dark:text-amber-400 space-y-0.5"
              >
                <div className="font-semibold flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  {loopVerdict.code}
                </div>
                <div className="text-[11px]">{loopVerdict.reason}</div>
              </div>
            )}
          </div>

          {/* Part 2: KG-04 / LC-D40a Genesis Mechanism Gate Simulator */}
          <div className="rounded-lg border border-border/40 bg-background/50 p-3 space-y-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
              <Cpu className="w-3.5 h-3.5 text-cyan-500" />
              Deterministic-First Mechanism Gate (KG-04 / LC-D40a)
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div className="space-y-1">
                <label htmlFor="genesis-op" className="block text-[11px] text-muted-foreground">
                  Registered Operation
                </label>
                <select
                  id="genesis-op"
                  value={operationId}
                  onChange={(e) => setOperationId(e.target.value)}
                  className="w-full rounded-md border border-border/50 bg-background px-2 py-1 text-xs"
                >
                  {GENESIS_OP_IDS.map((id) => (
                    <option key={id} value={id}>
                      {id} ({GENESIS_COGNITIVE_OPERATIONS[id].mode})
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label htmlFor="genesis-justification" className="block text-[11px] text-muted-foreground">
                  LLM Escalation Justification (if escalating)
                </label>
                <input
                  id="genesis-justification"
                  type="text"
                  value={llmJustification}
                  onChange={(e) => setLlmJustification(e.target.value)}
                  placeholder="Required only if fallback is eligible"
                  className="w-full rounded-md border border-border/50 bg-background px-2 py-1 text-xs"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={deterministicAttempted}
                  onChange={(e) => setDeterministicAttempted(e.target.checked)}
                />
                <span>Deterministic Attempted</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={deterministicResolved}
                  onChange={(e) => setDeterministicResolved(e.target.checked)}
                />
                <span>Deterministic Resolved</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={requestLlmEscalation}
                  onChange={(e) => setRequestLlmEscalation(e.target.checked)}
                />
                <span>Request LLM Escalation</span>
              </label>
            </div>

            <div className="rounded-md border border-border/40 bg-muted/20 px-3 py-2 text-xs space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  Verdict:{" "}
                  <strong
                    className={
                      mechanismVerdict.allowed
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-red-600 dark:text-red-400"
                    }
                  >
                    {mechanismVerdict.allowed
                      ? `ALLOWED (${mechanismVerdict.receipt.chosenMechanism})`
                      : `DENIED (${mechanismVerdict.receipt.deniedCode})`}
                  </strong>
                </span>
                <span className="text-[11px] font-mono text-muted-foreground">
                  Receipt: {mechanismVerdict.receipt.receiptHash.slice(0, 12)}… · 0 LLM calls
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
