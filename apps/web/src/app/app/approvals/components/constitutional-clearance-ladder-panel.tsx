"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  GitBranch,
  Scale,
} from "lucide-react";
import {
  APPROVAL_STATE_MACHINE,
  CONTROL_OUTCOMES,
  CONTROL_OUTCOME_RANK,
  composeControlOutcomes,
  type ApprovalLifecycleEvent,
  type ApprovalLifecycleState,
  type CanonicalControlOutcome,
} from "@keyflow/shared";

const APPROVAL_STATES: readonly ApprovalLifecycleState[] = [
  "PENDING",
  "APPROVED",
  "REJECTED",
  "EXPIRED",
  "EXECUTED",
];

const APPROVAL_EVENTS: readonly ApprovalLifecycleEvent[] = [
  "APPROVE",
  "REJECT",
  "EXPIRE",
  "EXECUTE",
];

export function ConstitutionalClearanceLadderPanel() {
  const [expanded, setExpanded] = useState(false);

  // 8-outcome monotonic control ladder inputs
  const [policyOutcome, setPolicyOutcome] = useState<CanonicalControlOutcome>("AUTO");
  const [financeOutcome, setFinanceOutcome] =
    useState<CanonicalControlOutcome>("FORMAL_APPROVAL");
  const [complianceOutcome, setComplianceOutcome] =
    useState<CanonicalControlOutcome>("QUICK_CONFIRM");

  // APPROVAL_STATE_MACHINE transition inputs
  const [currentState, setCurrentState] = useState<ApprovalLifecycleState>("PENDING");
  const [event, setEvent] = useState<ApprovalLifecycleEvent>("APPROVE");
  const [requesterId, setRequesterId] = useState("requester_1");
  const [actorId, setActorId] = useState("reviewer_1");
  const [actorAuthorized, setActorAuthorized] = useState(true);
  const [expired, setExpired] = useState(false);

  const composedOutcome = useMemo(
    () => composeControlOutcomes(policyOutcome, financeOutcome, complianceOutcome),
    [policyOutcome, financeOutcome, complianceOutcome],
  );

  const composedRank = CONTROL_OUTCOME_RANK[composedOutcome];

  const transitionResult = useMemo(
    () =>
      APPROVAL_STATE_MACHINE.transition(currentState, event, {
        requesterId,
        actorId,
        actorAuthorized,
        expired,
      }),
    [currentState, event, requesterId, actorId, actorAuthorized, expired],
  );

  return (
    <section
      aria-label="Constitutional Control Ladder and Approval State Machine"
      className="rounded-xl border border-border/60 bg-card/50"
    >
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
        className="w-full flex items-center justify-between gap-2 px-4 py-3 text-left hover:bg-muted/30 transition-colors rounded-xl"
      >
        <div className="flex items-center gap-2 min-w-0">
          <Scale className="w-4 h-4 text-indigo-500 shrink-0" />
          <div className="min-w-0">
            <div className="text-xs font-semibold text-foreground truncate">
              Constitutional Control Ladder &amp; Approval Lifecycle Verifier (E01 / LC-021)
            </div>
            <div className="text-[11px] text-muted-foreground">
              Monotonic 8-outcome authority supremum &amp; fail-closed approval state transitions · 0 LLM calls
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
        <div className="px-4 pb-4 pt-3 border-t border-border/50 space-y-5">
          {/* Part 1: Canonical 8-Outcome Control Ladder */}
          <div className="space-y-3">
            <div className="text-xs font-semibold text-foreground">
              Canonical 8-Outcome Control Ladder (RULE-C01-LC-021)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div className="space-y-1">
                <label htmlFor="ladder-policy" className="block text-[11px] text-muted-foreground">
                  Policy Engine Outcome
                </label>
                <select
                  id="ladder-policy"
                  value={policyOutcome}
                  onChange={(e) => setPolicyOutcome(e.target.value as CanonicalControlOutcome)}
                  className="w-full rounded-md border border-border/60 bg-background px-2 py-1.5 text-xs"
                >
                  {CONTROL_OUTCOMES.map((o) => (
                    <option key={o} value={o}>
                      {o} (rank {CONTROL_OUTCOME_RANK[o]})
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label htmlFor="ladder-finance" className="block text-[11px] text-muted-foreground">
                  Finance Threshold Outcome
                </label>
                <select
                  id="ladder-finance"
                  value={financeOutcome}
                  onChange={(e) => setFinanceOutcome(e.target.value as CanonicalControlOutcome)}
                  className="w-full rounded-md border border-border/60 bg-background px-2 py-1.5 text-xs"
                >
                  {CONTROL_OUTCOMES.map((o) => (
                    <option key={o} value={o}>
                      {o} (rank {CONTROL_OUTCOME_RANK[o]})
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label htmlFor="ladder-compliance" className="block text-[11px] text-muted-foreground">
                  Compliance Gate Outcome
                </label>
                <select
                  id="ladder-compliance"
                  value={complianceOutcome}
                  onChange={(e) => setComplianceOutcome(e.target.value as CanonicalControlOutcome)}
                  className="w-full rounded-md border border-border/60 bg-background px-2 py-1.5 text-xs"
                >
                  {CONTROL_OUTCOMES.map((o) => (
                    <option key={o} value={o}>
                      {o} (rank {CONTROL_OUTCOME_RANK[o]})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-indigo-500/30 bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 font-semibold">
                Composed Control Outcome: {composedOutcome} (Rank {composedRank}/7)
              </span>
              <span className="inline-flex items-center px-2 py-0.5 rounded-full border border-border/60 bg-muted/40 text-[11px] text-muted-foreground">
                0 LLM calls · Monotonic Supremum
              </span>
            </div>
          </div>

          {/* Part 2: E01 Approval Lifecycle State Machine */}
          <div className="rounded-lg border border-border/50 bg-background/60 p-3 space-y-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
              <GitBranch className="w-3.5 h-3.5 text-emerald-500" />
              Approval Lifecycle State Machine Verifier (E01)
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
              <div className="space-y-1">
                <label htmlFor="sm-state" className="block text-[11px] text-muted-foreground">
                  Current State
                </label>
                <select
                  id="sm-state"
                  value={currentState}
                  onChange={(e) => setCurrentState(e.target.value as ApprovalLifecycleState)}
                  className="w-full rounded-md border border-border/60 bg-background px-2 py-1 text-xs"
                >
                  {APPROVAL_STATES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label htmlFor="sm-event" className="block text-[11px] text-muted-foreground">
                  Transition Event
                </label>
                <select
                  id="sm-event"
                  value={event}
                  onChange={(e) => setEvent(e.target.value as ApprovalLifecycleEvent)}
                  className="w-full rounded-md border border-border/60 bg-background px-2 py-1 text-xs"
                >
                  {APPROVAL_EVENTS.map((ev) => (
                    <option key={ev} value={ev}>
                      {ev}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label htmlFor="sm-requester-id" className="block text-[11px] text-muted-foreground">
                  Requester ID
                </label>
                <input
                  id="sm-requester-id"
                  type="text"
                  value={requesterId}
                  onChange={(e) => setRequesterId(e.target.value)}
                  className="w-full rounded-md border border-border/60 bg-background px-2 py-1 text-xs"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="sm-actor-id" className="block text-[11px] text-muted-foreground">
                  Actor ID
                </label>
                <input
                  id="sm-actor-id"
                  type="text"
                  value={actorId}
                  onChange={(e) => setActorId(e.target.value)}
                  className="w-full rounded-md border border-border/60 bg-background px-2 py-1 text-xs"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={actorAuthorized}
                  onChange={(e) => setActorAuthorized(e.target.checked)}
                />
                <span>Actor Authorized</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={expired}
                  onChange={(e) => setExpired(e.target.checked)}
                />
                <span>Approval Expired</span>
              </label>
            </div>

            {transitionResult.allowed ? (
              <div className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-400 space-y-1">
                <div className="flex items-center gap-1.5 font-semibold">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  ALLOWED: {transitionResult.from} → {transitionResult.to}
                </div>
                {transitionResult.sideEffects.length > 0 && (
                  <div className="text-[11px] font-mono">
                    Side effects: {transitionResult.sideEffects.join(", ")}
                  </div>
                )}
              </div>
            ) : (
              <div
                role="alert"
                className="rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-400 space-y-1"
              >
                <div className="flex items-center gap-1.5 font-semibold">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  DENIED ({transitionResult.code})
                </div>
                <div className="text-[11px]">{transitionResult.reason}</div>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
