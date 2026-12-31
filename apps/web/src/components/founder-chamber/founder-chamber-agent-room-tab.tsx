"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Loader2,
  MessagesSquare,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  Users,
} from "lucide-react";
import type { AgentRoomApiState, FounderDecisionItem } from "./founder-chamber-agent-room-types";
import { FounderDecisionCard } from "./founder-chamber-decision-card";

interface FounderChamberAgentRoomTabProps {
  getAuthHeaders: () => Record<string, string>;
}

const DISPATCH_TARGETS = [
  "@coordinator",
  "@server-builder",
  "@web-builder",
  "@reviewer",
  "@ops-verifier",
] as const;

export function FounderChamberAgentRoomTab({
  getAuthHeaders,
}: FounderChamberAgentRoomTabProps) {
  const [room, setRoom] = useState<AgentRoomApiState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedChoices, setSelectedChoices] = useState<Record<string, string>>({});
  const [decisionNotes, setDecisionNotes] = useState<Record<string, string>>({});
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [decisionFilter, setDecisionFilter] = useState<"room" | "work-ledger" | "all">("room");

  const [dispatchTo, setDispatchTo] = useState<string>("@server-builder");
  const [dispatchThread, setDispatchThread] = useState<string>("founder:direct-order");
  const [dispatchSummary, setDispatchSummary] = useState<string>("");
  const [dispatching, setDispatching] = useState(false);

  const applyRoomState = useCallback((nextRoom: AgentRoomApiState) => {
    setRoom(nextRoom);
    setSelectedChoices((prev) => {
      const next = { ...prev };
      for (const d of nextRoom.decisions) {
        if (!next[d.id]) {
          next[d.id] = d.recommendedOptionId || d.options[0]?.id || "";
        }
      }
      return next;
    });
  }, []);

  const fetchRoomState = useCallback(async (): Promise<AgentRoomApiState> => {
    const res = await fetch("/api/founder-chamber/agent-room", {
      headers: getAuthHeaders(),
      cache: "no-store",
    });
    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(body.error || `HTTP ${res.status}`);
    }
    const data = (await res.json()) as { ok: boolean; room?: AgentRoomApiState };
    if (!data.ok || !data.room) throw new Error("Empty Agent Room response");
    return data.room;
  }, [getAuthHeaders]);

  const handleRefresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      applyRoomState(await fetchRoomState());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load Agent Room");
    } finally {
      setLoading(false);
    }
  }, [applyRoomState, fetchRoomState]);

  useEffect(() => {
    let cancelled = false;
    fetchRoomState()
      .then((nextRoom) => {
        if (cancelled) return;
        applyRoomState(nextRoom);
        setError(null);
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : "Unable to load Agent Room");
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [applyRoomState, fetchRoomState]);

  const handleRecordDecision = async (decision: FounderDecisionItem) => {
    const choiceId = selectedChoices[decision.id] || decision.recommendedOptionId;
    if (!choiceId) return;
    setSubmittingId(decision.id);
    setError(null);
    setBanner(null);
    try {
      const res = await fetch("/api/founder-chamber/agent-room", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...getAuthHeaders() },
        body: JSON.stringify({
          action: "decide",
          decisionId: decision.id,
          choiceId,
          note: decisionNotes[decision.id] ?? "",
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        room?: AgentRoomApiState;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.room) {
        throw new Error(data.error || `HTTP ${res.status}`);
      }
      applyRoomState(data.room);
      setBanner(`Signed ruling recorded for ${decision.title} — agents notified automatically.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to record decision");
    } finally {
      setSubmittingId(null);
    }
  };

  const handleDispatch = async (e: FormEvent) => {
    e.preventDefault();
    if (!dispatchSummary.trim()) return;
    setDispatching(true);
    setError(null);
    setBanner(null);
    try {
      const res = await fetch("/api/founder-chamber/agent-room", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...getAuthHeaders() },
        body: JSON.stringify({
          action: "dispatch",
          to: [dispatchTo],
          threadId: dispatchThread.trim() || "founder:direct-order",
          summary: dispatchSummary.trim(),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        room?: AgentRoomApiState;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.room) {
        throw new Error(data.error || `HTTP ${res.status}`);
      }
      applyRoomState(data.room);
      setDispatchSummary("");
      setBanner(`Directive posted directly to ${dispatchTo} (signed @founder).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to dispatch directive");
    } finally {
      setDispatching(false);
    }
  };

  const allPendingDecisions = room?.decisions.filter((d) => d.status === "pending") ?? [];
  const pendingRoomDecisions = allPendingDecisions.filter((d) => (d.origin ?? "agent-room") === "agent-room");
  const pendingLedgerDecisions = allPendingDecisions.filter((d) => d.origin === "work-ledger");
  const visiblePendingDecisions =
    decisionFilter === "room"
      ? pendingRoomDecisions
      : decisionFilter === "work-ledger"
        ? pendingLedgerDecisions
        : allPendingDecisions;
  const resolvedDecisions = room?.decisions.filter((d) => d.status === "resolved") ?? [];

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-white/[0.1] bg-gradient-to-br from-[#120e0c] via-[#0c0a09] to-[#081211] p-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-teal-300">
              <MessagesSquare className="h-3.5 w-3.5" />
              <span>Sovereign Agent Room · A2A + CaMeL</span>
            </div>
            <h2 className="mt-1 text-base font-semibold text-white">
              Decisions Inbox & Live Team Room
            </h2>
            <p className="mt-0.5 text-xs text-white/60">
              You are the authority, never the courier. Tap once to unblock waiting agents.
            </p>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={() => void handleRefresh()}
            aria-label="Refresh Agent Room"
            className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-xl border border-white/[0.12] bg-white/[0.04] text-white/80 hover:bg-white/[0.1] hover:text-white transition-colors"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
          </button>
        </div>

        {room && (
          <div className="mt-3 grid grid-cols-3 gap-2">
            <div className="rounded-xl border border-amber-400/25 bg-amber-500/10 p-2.5 text-center">
              <div className="text-lg font-bold text-amber-300">{room.counts.pendingDecisions}</div>
              <div className="text-[10px] uppercase tracking-wide text-amber-200/80">Needs You</div>
            </div>
            <div className="rounded-xl border border-teal-400/25 bg-teal-500/10 p-2.5 text-center">
              <div className="text-lg font-bold text-teal-300">{room.counts.agents}</div>
              <div className="text-[10px] uppercase tracking-wide text-teal-200/80">A2A Roles</div>
            </div>
            <div className="rounded-xl border border-white/[0.1] bg-white/[0.04] p-2.5 text-center">
              <div className="text-lg font-bold text-emerald-300">{room.counts.deadLetters}</div>
              <div className="text-[10px] uppercase tracking-wide text-white/65">SLA Alerts</div>
            </div>
          </div>
        )}
      </div>

      {banner && (
        <div className="rounded-xl border border-emerald-400/35 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-300" />
          <span>{banner}</span>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-400/35 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0 text-rose-300" />
          <span>{error}</span>
        </div>
      )}

      {loading && !room && (
        <div className="rounded-2xl border border-white/[0.08] bg-white/[0.02] p-6 flex items-center justify-center gap-2 text-xs text-white/65">
          <Loader2 className="h-4 w-4 animate-spin text-amber-400" />
          <span>Compiling Sovereign Agent Room…</span>
        </div>
      )}

      {room && (
        <>
          <section className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5" />
                <span>1-Tap Founder Decisions ({allPendingDecisions.length})</span>
              </h3>
              <span className="text-[10px] font-mono text-white/45">CaMeL · 4→1 Unified</span>
            </div>

            {room.unifiedSources && (
              <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono">
                {(
                  [
                    { id: "room", label: `Room (${pendingRoomDecisions.length})` },
                    { id: "work-ledger", label: `WORK-LEDGER (${pendingLedgerDecisions.length})` },
                    { id: "all", label: `All (${allPendingDecisions.length})` },
                  ] as const
                ).map((pill) => (
                  <button
                    key={pill.id}
                    type="button"
                    onClick={() => setDecisionFilter(pill.id)}
                    className={`rounded-full border px-2.5 py-1 transition-colors ${
                      decisionFilter === pill.id
                        ? "border-amber-400/60 bg-amber-500/20 text-amber-200"
                        : "border-white/[0.1] bg-white/[0.03] text-white/60 hover:text-white"
                    }`}
                  >
                    {pill.label}
                  </button>
                ))}
                <span className="ml-auto text-white/40">
                  #{room.unifiedSources.publicControlRoomIssue} · OS:{room.unifiedSources.osCyclesStatus}
                </span>
              </div>
            )}

            {visiblePendingDecisions.length === 0 ? (
              <div className="rounded-2xl border border-emerald-400/20 bg-emerald-500/[0.06] p-4 text-xs text-emerald-200 flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-emerald-300 shrink-0" />
                <span>All clear — zero decisions waiting in this filter.</span>
              </div>
            ) : (
              visiblePendingDecisions.slice(0, 12).map((decision) => (
                <FounderDecisionCard
                  key={decision.id}
                  decision={decision}
                  selectedChoiceId={selectedChoices[decision.id] || decision.recommendedOptionId}
                  note={decisionNotes[decision.id] ?? ""}
                  submitting={submittingId === decision.id}
                  onSelectChoice={(choiceId) =>
                    setSelectedChoices((prev) => ({ ...prev, [decision.id]: choiceId }))
                  }
                  onNoteChange={(note) =>
                    setDecisionNotes((prev) => ({ ...prev, [decision.id]: note }))
                  }
                  onSubmit={() => void handleRecordDecision(decision)}
                />
              ))
            )}

            {resolvedDecisions.length > 0 && (
              <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-3 space-y-1.5">
                <div className="text-[11px] font-semibold text-emerald-300">
                  Signed Rulings ({resolvedDecisions.length})
                </div>
                {resolvedDecisions.map((d) => (
                  <div
                    key={d.id}
                    className="flex items-center justify-between gap-2 text-[11px] text-white/70"
                  >
                    <span className="truncate">{d.title}</span>
                    <span className="shrink-0 font-mono text-emerald-300">
                      {d.resolution?.choiceLabel}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-teal-300 flex items-center gap-1.5">
              <Users className="h-3.5 w-3.5" />
              <span>A2A Team Roster & MemGPT Core Memory</span>
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {room.agents.map((agent) => {
                const unread = room.roleInboxes[agent.id]?.length ?? 0;
                const mem = room.coreMemoryByRole[agent.id] ?? { bytes: 0, budgetBytes: 2048 };
                const pct = Math.min(100, Math.round((mem.bytes / Math.max(1, mem.budgetBytes)) * 100));
                return (
                  <div
                    key={agent.id}
                    className="rounded-xl border border-white/[0.08] bg-white/[0.025] p-3 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-white font-mono">{agent.id}</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                          unread > 0
                            ? "bg-amber-500/20 text-amber-300 border border-amber-400/30"
                            : "bg-white/[0.06] text-white/55"
                        }`}
                      >
                        {unread > 0 ? `Wake (${unread})` : "Sleep ($0)"}
                      </span>
                    </div>
                    <p className="text-[11px] text-white/55 line-clamp-2">{agent.role}</p>
                    <div className="space-y-1 pt-0.5">
                      <div className="flex items-center justify-between text-[10px] text-white/45 font-mono">
                        <span>Core RAM</span>
                        <span>
                          {mem.bytes}/{mem.budgetBytes}B
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-white/[0.08] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-teal-400 to-amber-400"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="rounded-2xl border border-white/[0.08] bg-white/[0.02] p-3.5 space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-white/80 flex items-center gap-1.5">
              <Send className="h-3.5 w-3.5 text-amber-400" />
              <span>Direct Founder Dispatch</span>
            </h3>
            <form onSubmit={(e) => void handleDispatch(e)} className="space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <select
                  aria-label="Target agent role"
                  value={dispatchTo}
                  onChange={(e) => setDispatchTo(e.target.value)}
                  className="min-h-[38px] rounded-xl border border-white/[0.1] bg-black/60 px-2.5 text-xs text-white focus:outline-none focus:border-teal-400/60"
                >
                  {DISPATCH_TARGETS.map((role) => (
                    <option key={role} value={role}>
                      {role}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={dispatchThread}
                  onChange={(e) => setDispatchThread(e.target.value)}
                  placeholder="threadId"
                  className="min-h-[38px] rounded-xl border border-white/[0.1] bg-black/60 px-2.5 text-xs font-mono text-white placeholder:text-white/35 focus:outline-none focus:border-teal-400/60"
                />
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={dispatchSummary}
                  onChange={(e) => setDispatchSummary(e.target.value)}
                  placeholder="Address a signed @founder directive to this lane…"
                  className="flex-1 min-h-[38px] rounded-xl border border-white/[0.1] bg-black/60 px-3 text-xs text-white placeholder:text-white/35 focus:outline-none focus:border-amber-400/60"
                />
                <button
                  type="submit"
                  disabled={dispatching || !dispatchSummary.trim()}
                  className="min-h-[38px] inline-flex items-center justify-center gap-1 rounded-xl border border-teal-400/40 bg-teal-500/20 px-3 text-xs font-semibold text-teal-200 hover:bg-teal-500/30 disabled:opacity-45 transition-colors"
                >
                  {dispatching ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                  <span>Post</span>
                </button>
              </div>
            </form>
          </section>

          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-white/75 flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5 text-white/55" />
                <span>Addressed Room Log ({room.recentMessages.length})</span>
              </h3>
              <span className="text-[10px] font-mono text-white/40 truncate max-w-[160px]">
                {room.hlc}
              </span>
            </div>
            <div className="space-y-1.5">
              {room.recentMessages.slice(0, 8).map((msg) => (
                <div
                  key={msg.id}
                  className="rounded-xl border border-white/[0.07] bg-black/40 p-2.5 space-y-1"
                >
                  <div className="flex items-center justify-between gap-2 text-[10px] font-mono">
                    <span className="text-teal-300 truncate">
                      {msg.from} → {msg.to.join(", ")}
                    </span>
                    <span
                      className={`shrink-0 rounded px-1.5 py-0.5 ${
                        msg.quarantined
                          ? "bg-rose-500/20 text-rose-300"
                          : msg.trustCapability === "founder-ruling"
                            ? "bg-amber-500/20 text-amber-300"
                            : "bg-emerald-500/15 text-emerald-300"
                      }`}
                    >
                      {msg.quarantined ? "QUARANTINED" : msg.trustCapability}
                    </span>
                  </div>
                  <p className="text-xs text-white/80 leading-snug">{msg.summary}</p>
                  <div className="flex items-center justify-between text-[10px] text-white/40 font-mono">
                    <span className="truncate">{msg.threadId}</span>
                    <span>{msg.state}</span>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
