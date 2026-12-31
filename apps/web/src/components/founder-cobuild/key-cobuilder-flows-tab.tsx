"use client";

import { ArrowRight, Check, Pencil, Sparkles, XCircle } from "lucide-react";
import {
  computeFlowProgress,
  END_TO_END_USER_FLOWS,
  type FlowStepStatus,
  type UserFlowDefinition,
  type UserFlowStep,
} from "@/lib/founder-cobuild/user-flow-registry";

export function KeyCoBuilderFlowsTab({
  currentPathname,
  statuses,
  onSetStatus,
  onNavigate,
  onRefineStep,
}: {
  currentPathname: string;
  statuses: Record<string, FlowStepStatus>;
  onSetStatus: (stepId: string, status: FlowStepStatus) => void;
  onNavigate: (href: string) => void;
  onRefineStep: (flow: UserFlowDefinition, step: UserFlowStep) => void;
}) {
  const progress = computeFlowProgress(statuses);

  return (
    <div className="space-y-3">
      {/* Overall Progress Header */}
      <div className="rounded-2xl border border-white/[0.09] bg-white/[0.03] p-3">
        <div className="flex items-center justify-between gap-2 mb-1.5">
          <span className="text-xs font-semibold text-white">End-to-End User Flow Audit</span>
          <span className="font-mono text-[11px] font-semibold text-teal-300 tabular-nums">
            {progress.passed}/{progress.total} ({progress.percent}%)
          </span>
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
          <div
            className="h-full bg-gradient-to-r from-orange-500 to-teal-400 transition-all duration-300"
            style={{ width: `${progress.percent}%` }}
          />
        </div>
        <div className="mt-2 flex items-center gap-3 text-[10px] text-white/60">
          <span className="text-teal-300">Pass: {progress.passed}</span>
          <span className="text-amber-300">Polish: {progress.polish}</span>
          <span className="text-rose-300">Broken: {progress.broken}</span>
          <span>Untested: {progress.untested}</span>
        </div>
      </div>

      {/* All 7 Real User Flows */}
      <div className="space-y-2.5">
        {END_TO_END_USER_FLOWS.map((flow) => (
          <div
            key={flow.id}
            className="rounded-2xl border border-white/[0.08] bg-black/50 p-2.5 space-y-1.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[11px] font-semibold text-white truncate">
                  Flow {flow.number} · {flow.title}
                </div>
                <div className="text-[10px] text-white/45 truncate">{flow.goal}</div>
              </div>
            </div>

            <div className="space-y-1 pt-1">
              {flow.steps.map((step) => {
                const st = statuses[step.id] ?? "untested";
                const isHere = currentPathname === step.href;
                return (
                  <div
                    key={step.id}
                    className={`rounded-xl border px-2 py-1.5 transition-colors ${
                      isHere
                        ? "border-orange-400/50 bg-orange-500/10"
                        : "border-white/[0.06] bg-white/[0.02]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <button
                        type="button"
                        onClick={() => onNavigate(step.href)}
                        className="min-w-0 flex-1 text-left group"
                      >
                        <div className="flex items-center gap-1 text-[11px] font-medium text-white group-hover:text-teal-300 truncate">
                          <span className="truncate">{step.label}</span>
                          <ArrowRight className="h-2.5 w-2.5 shrink-0 opacity-60" aria-hidden="true" />
                        </div>
                        <div className="text-[9.5px] text-white/45 truncate">{step.verifyHint}</div>
                      </button>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => onSetStatus(step.id, st === "passed" ? "untested" : "passed")}
                          title="Mark Passed"
                          aria-label={`Mark ${step.label} passed`}
                          className={`rounded-md p-1 transition-colors ${
                            st === "passed"
                              ? "bg-teal-500/25 text-teal-200 border border-teal-400/40"
                              : "bg-white/[0.04] text-white/45 hover:text-teal-200"
                          }`}
                        >
                          <Check className="h-3 w-3" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onSetStatus(step.id, st === "polish" ? "untested" : "polish")}
                          title="Needs UI Polish"
                          aria-label={`Mark ${step.label} needs polish`}
                          className={`rounded-md p-1 transition-colors ${
                            st === "polish"
                              ? "bg-amber-500/25 text-amber-200 border border-amber-400/40"
                              : "bg-white/[0.04] text-white/45 hover:text-amber-200"
                          }`}
                        >
                          <Pencil className="h-3 w-3" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onSetStatus(step.id, st === "broken" ? "untested" : "broken")}
                          title="Mark Broken"
                          aria-label={`Mark ${step.label} broken`}
                          className={`rounded-md p-1 transition-colors ${
                            st === "broken"
                              ? "bg-rose-500/25 text-rose-200 border border-rose-400/40"
                              : "bg-white/[0.04] text-white/45 hover:text-rose-200"
                          }`}
                        >
                          <XCircle className="h-3 w-3" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onRefineStep(flow, step)}
                          title="Refine this screen with KEY"
                          aria-label={`Refine ${step.label} with KEY`}
                          className="rounded-md bg-orange-500/15 border border-orange-400/30 p-1 text-orange-200 hover:bg-orange-500/25"
                        >
                          <Sparkles className="h-3 w-3" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
