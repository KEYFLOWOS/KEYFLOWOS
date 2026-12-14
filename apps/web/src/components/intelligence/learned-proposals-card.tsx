"use client";

import { useCallback, useEffect, useState } from "react";
import { Sparkles, Workflow, Check, X, RefreshCw } from "lucide-react";
import {
  approveCompoundingProposal,
  dismissCompoundingProposal,
  fetchCompoundingProposals,
  type CompoundingProposal,
} from "@/lib/api/product-analytics";
import { getStoredBusinessId } from "@/lib/workspace";

interface LearnedProposalsCardProps {
  businessId?: string;
  windowDays?: number;
  className?: string;
}

/**
 * Visible Tenant Compounding Card (Loop 3 / Phase 2).
 *
 * Surfaces recurring edit-diff preferences and N-gram mined manual workflows
 * for explicit 1-click user approval or dismissal.
 */
export function LearnedProposalsCard({
  businessId: propBusinessId,
  windowDays = 30,
  className = "",
}: LearnedProposalsCardProps) {
  const businessId = propBusinessId ?? getStoredBusinessId() ?? "";
  const [proposals, setProposals] = useState<CompoundingProposal[]>([]);
  const [loading, setLoading] = useState<boolean>(() => Boolean(businessId));
  const [busyId, setBusyId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!businessId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    const res = await fetchCompoundingProposals(businessId, windowDays);
    if (res.data) setProposals(res.data);
    setLoading(false);
  }, [businessId, windowDays]);

  useEffect(() => {
    if (!businessId) return;
    let cancelled = false;
    void fetchCompoundingProposals(businessId, windowDays).then((res) => {
      if (cancelled) return;
      if (res.data) setProposals(res.data);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [businessId, windowDays]);

  const handleApprove = async (proposal: CompoundingProposal) => {
    if (!businessId || busyId) return;
    setBusyId(proposal.id);
    setStatusMessage(null);
    const res = await approveCompoundingProposal(businessId, proposal.id, {
      editedRule: proposal.proposedRule,
    });
    setBusyId(null);
    if (!res.error) {
      setProposals((prev) => prev.filter((p) => p.id !== proposal.id));
      setStatusMessage(`Saved "${proposal.title}" to your Business Genome defaults.`);
    }
  };

  const handleDismiss = async (proposal: CompoundingProposal) => {
    if (!businessId || busyId) return;
    setBusyId(proposal.id);
    setStatusMessage(null);
    const res = await dismissCompoundingProposal(businessId, proposal.id);
    setBusyId(null);
    if (!res.error) {
      setProposals((prev) => prev.filter((p) => p.id !== proposal.id));
    }
  };

  return (
    <div className={`rounded-2xl border border-border/70 bg-card/80 p-5 space-y-4 ${className}`}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="h-8 w-8 rounded-xl bg-primary/15 flex items-center justify-center">
            <Sparkles className="w-4 h-4 text-primary" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-foreground">KEY Learned Proposals</h3>
            <p className="text-xs text-muted-foreground">
              Recurring preferences & repeated manual flows ready for 1-click graduation
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          disabled={loading}
          className="inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1 text-xs text-muted-foreground hover:text-foreground"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      {statusMessage && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-400">
          {statusMessage}
        </div>
      )}

      {loading ? (
        <div className="text-xs text-muted-foreground py-6 text-center">
          Scanning recent edits, corrections, and workflow patterns...
        </div>
      ) : proposals.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border/70 p-4 text-xs text-muted-foreground text-center">
          No pending proposals yet. As you edit drafts, correct KEY, or repeat multi-step workflows
          3+ times, KEY will propose permanent rules here.
        </div>
      ) : (
        <div className="space-y-3">
          {proposals.map((p) => {
            const isWorkflow = p.kind === "workflow_automation";
            const busy = busyId === p.id;
            return (
              <div
                key={p.id}
                className="rounded-xl border border-border/70 bg-background/60 p-3.5 space-y-2"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      {isWorkflow ? (
                        <Workflow className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5 text-violet-400 shrink-0" />
                      )}
                      <span className="text-xs font-semibold text-foreground">{p.title}</span>
                      <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary">
                        {p.evidenceCount}× observed · {Math.round(p.confidence * 100)}% conf
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground">{p.description}</p>
                    <p className="text-[11px] font-mono text-foreground/85 bg-muted/40 rounded-lg px-2.5 py-1.5">
                      {p.proposedRule}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleDismiss(p)}
                    className="inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1 text-xs text-muted-foreground hover:text-foreground disabled:opacity-50"
                  >
                    <X className="w-3 h-3" />
                    Dismiss
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleApprove(p)}
                    className="inline-flex items-center gap-1 rounded-lg bg-primary px-3 py-1 text-xs font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                  >
                    <Check className="w-3 h-3" />
                    {busy ? "Saving..." : "Approve Rule"}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
