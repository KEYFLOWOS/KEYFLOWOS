"use client";

/**
 * D-237 / D-291 (OPS-CONSOLE-READONLY, web half):
 * Owner-only, strictly read-only engineering console reading
 * GET /api/admin/ops/console. Renders every section's freshness/status
 * honestly (`ok` | `stale` | `unavailable`), never mutates state, and
 * exposes zero approval/execution buttons or credentials.
 */
import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ExternalLink,
  GitCommit,
  GitPullRequest,
  Lock,
  MessageSquare,
  RefreshCw,
  ShieldAlert,
  Terminal,
} from "lucide-react";
import { getApiBase } from "@/lib/api-base";
import { getAuthHeaders } from "@/lib/api";
import { SloBurnRatePanel } from "./slo-burn-rate-panel";

const API_BASE = getApiBase();

export type OpsSectionStatus = "ok" | "stale" | "unavailable";

export interface OpsSection<T> {
  status: OpsSectionStatus;
  source: string;
  fetchedAt: string;
  sourceTimestamp: string | null;
  data: T | null;
  reason?: string;
}

export interface V1ProgressData {
  mainSha: string | null;
  totalPackets: number;
  donePackets: number;
  inProgressPackets: number | null;
  todoPackets: number | null;
  pctByPoints: number | null;
  launchDone: number | null;
  launchTotal: number | null;
  readyCount: number | null;
  readyLaunchCount: number | null;
  stalledCount: number | null;
  uncertainCount: number | null;
}

export interface LatestMainData {
  sha: string;
  shortSha: string;
  subject: string;
  author: string;
  committedAt: string;
  htmlUrl: string;
}

export interface OpenPrItem {
  number: number;
  title: string;
  draft: boolean;
  headRef: string;
  headSha: string;
  updatedAt: string;
  htmlUrl: string;
  ciState: "passing" | "pending" | "failing" | "unknown";
}

export interface OpenPrsData {
  items: OpenPrItem[];
}

export interface ControlRoomComment {
  id: number;
  author: string;
  createdAt: string;
  excerpt: string;
  htmlUrl: string;
}

export interface ControlRoomData {
  issueNumber: number;
  items: ControlRoomComment[];
}

export interface BlockersData {
  items: string[];
}

export interface RuntimePostureData {
  keySafeMode: boolean;
  keyDisabled: boolean;
  keyCronsDisabled: boolean;
  schedulersDisabled: boolean;
  errorTotals: {
    http: number;
    background: number;
    boot: number;
    other: number;
    total: number;
  };
}

export interface OpsConsoleSnapshot {
  readOnly: true;
  generatedAt: string;
  canonicalControlPlane: {
    repository: string | null;
    controlRoomIssue: number;
  };
  v1Progress: OpsSection<V1ProgressData>;
  latestMain: OpsSection<LatestMainData>;
  openPrs: OpsSection<OpenPrsData>;
  controlRoom: OpsSection<ControlRoomData>;
  blockers: OpsSection<BlockersData>;
  runtimePosture?: OpsSection<RuntimePostureData>;
}

function StatusBadge({ status }: { status: OpsSectionStatus }) {
  if (status === "ok") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
        <CheckCircle2 className="w-3 h-3" />
        OK
      </span>
    );
  }
  if (status === "stale") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-300">
        <Clock className="w-3 h-3" />
        Stale
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-red-500/40 bg-red-500/10 px-2 py-0.5 text-[11px] font-medium text-red-300">
      <AlertTriangle className="w-3 h-3" />
      Unavailable
    </span>
  );
}

function CiBadge({ state }: { state: OpenPrItem["ciState"] }) {
  const styles: Record<OpenPrItem["ciState"], string> = {
    passing: "border-emerald-500/40 bg-emerald-500/10 text-emerald-300",
    pending: "border-amber-500/40 bg-amber-500/10 text-amber-300",
    failing: "border-red-500/40 bg-red-500/10 text-red-300",
    unknown: "border-border/70 bg-slate-800/60 text-muted-foreground",
  };
  return (
    <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${styles[state]}`}>
      CI: {state}
    </span>
  );
}

function SectionMeta({ section }: { section: OpsSection<unknown> }) {
  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
      <span>Source: {section.source}</span>
      {section.sourceTimestamp && <span>Updated: {section.sourceTimestamp}</span>}
      {section.reason && <span className="text-amber-300">Note: {section.reason}</span>}
    </div>
  );
}

export default function AdminOpsConsolePage() {
  const [snapshot, setSnapshot] = useState<OpsConsoleSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadSnapshot = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/api/admin/ops/console`, {
        method: "GET",
        cache: "no-store",
        credentials: "include",
        headers: getAuthHeaders(),
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = (await res.json()) as OpsConsoleSnapshot;
      setSnapshot(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load ops console snapshot");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch(`${API_BASE}/api/admin/ops/console`, {
          method: "GET",
          cache: "no-store",
          credentials: "include",
          headers: getAuthHeaders(),
        });
        if (cancelled) return;
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const data = (await res.json()) as OpsConsoleSnapshot;
        if (!cancelled) {
          setSnapshot(data);
          setError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load ops console snapshot");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Terminal className="w-5 h-5 text-primary" />
            <h1 className="text-xl font-semibold">Owner Engineering Ops Console</h1>
            <span className="inline-flex items-center gap-1 rounded-full border border-sky-500/40 bg-sky-500/10 px-2.5 py-0.5 text-[11px] font-medium text-sky-300">
              <Lock className="w-3 h-3" />
              Read-only
            </span>
          </div>
          <p className="text-sm text-muted-foreground mt-1">
            Bounded, read-only engineering telemetry from the canonical control plane. No mutations or approvals are executed from this view.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadSnapshot()}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-xl border border-border/70 bg-card/80 px-3 py-2 text-xs font-medium hover:border-primary/50 disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh snapshot
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-2xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-300"
        >
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>Unable to load ops console snapshot: {error}</span>
        </div>
      )}

      {loading && !snapshot && (
        <div className="rounded-2xl border border-border/70 bg-background/60 p-6 text-sm text-muted-foreground">
          Loading read-only engineering snapshot...
        </div>
      )}

      {snapshot && (
        <>
          <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-border/70 bg-background/60 px-4 py-3 text-xs text-muted-foreground">
            <span>
              Repository: <strong className="text-foreground">{snapshot.canonicalControlPlane.repository ?? "Unconfigured"}</strong>
            </span>
            <span>
              Control-room issue: <strong className="text-foreground">#{snapshot.canonicalControlPlane.controlRoomIssue}</strong>
            </span>
            <span>
              Snapshot generated: <strong className="text-foreground">{snapshot.generatedAt}</strong>
            </span>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            {/* V1 Progress */}
            <section className="rounded-2xl border border-border/70 bg-background/60 p-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold">V1 Programme Progress</h2>
                <StatusBadge status={snapshot.v1Progress.status} />
              </div>
              {snapshot.v1Progress.data ? (
                <div className="mt-4 grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                  <div className="rounded-xl border border-border/60 bg-card/50 p-3">
                    <div className="text-muted-foreground">Packets Done</div>
                    <div className="mt-1 text-lg font-semibold">
                      {snapshot.v1Progress.data.donePackets} / {snapshot.v1Progress.data.totalPackets}
                    </div>
                  </div>
                  <div className="rounded-xl border border-border/60 bg-card/50 p-3">
                    <div className="text-muted-foreground">Launch Track</div>
                    <div className="mt-1 text-lg font-semibold">
                      {snapshot.v1Progress.data.launchDone ?? "—"} / {snapshot.v1Progress.data.launchTotal ?? "—"}
                    </div>
                  </div>
                  <div className="rounded-xl border border-border/60 bg-card/50 p-3">
                    <div className="text-muted-foreground">By Points</div>
                    <div className="mt-1 text-lg font-semibold">
                      {snapshot.v1Progress.data.pctByPoints !== null
                        ? `${snapshot.v1Progress.data.pctByPoints}%`
                        : "—"}
                    </div>
                  </div>
                  <div className="rounded-xl border border-border/60 bg-card/50 p-3">
                    <div className="text-muted-foreground">In Progress</div>
                    <div className="mt-1 text-base font-medium">
                      {snapshot.v1Progress.data.inProgressPackets ?? "—"}
                    </div>
                  </div>
                  <div className="rounded-xl border border-border/60 bg-card/50 p-3">
                    <div className="text-muted-foreground">Ready (Launch)</div>
                    <div className="mt-1 text-base font-medium">
                      {snapshot.v1Progress.data.readyLaunchCount ?? "—"}
                    </div>
                  </div>
                  <div className="rounded-xl border border-border/60 bg-card/50 p-3">
                    <div className="text-muted-foreground">Stalled / Uncertain</div>
                    <div className="mt-1 text-base font-medium">
                      {snapshot.v1Progress.data.stalledCount ?? "—"} / {snapshot.v1Progress.data.uncertainCount ?? "—"}
                    </div>
                  </div>
                </div>
              ) : (
                <p className="mt-3 text-xs text-muted-foreground">No V1 progress data available.</p>
              )}
              <SectionMeta section={snapshot.v1Progress} />
            </section>

            {/* Latest Main */}
            <section className="rounded-2xl border border-border/70 bg-background/60 p-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-sm font-semibold">
                  <GitCommit className="w-4 h-4 text-primary" />
                  Latest Main Commit
                </h2>
                <StatusBadge status={snapshot.latestMain.status} />
              </div>
              {snapshot.latestMain.data ? (
                <div className="mt-4 space-y-2 text-xs">
                  <div className="flex items-center gap-2">
                    <code className="rounded bg-card px-2 py-0.5 font-mono text-primary">
                      {snapshot.latestMain.data.shortSha}
                    </code>
                    <span className="font-medium text-foreground">{snapshot.latestMain.data.subject}</span>
                  </div>
                  <div className="text-muted-foreground">
                    Author: {snapshot.latestMain.data.author} • Committed: {snapshot.latestMain.data.committedAt}
                  </div>
                  {snapshot.latestMain.data.htmlUrl && (
                    <a
                      href={snapshot.latestMain.data.htmlUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-primary hover:underline"
                    >
                      View commit on GitHub
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              ) : (
                <p className="mt-3 text-xs text-muted-foreground">Latest main commit telemetry is unavailable.</p>
              )}
              <SectionMeta section={snapshot.latestMain} />
            </section>
          </div>

          {/* Open Pull Requests */}
          <section className="rounded-2xl border border-border/70 bg-background/60 p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-sm font-semibold">
                <GitPullRequest className="w-4 h-4 text-primary" />
                Open Pull Requests
              </h2>
              <StatusBadge status={snapshot.openPrs.status} />
            </div>
            {snapshot.openPrs.data && snapshot.openPrs.data.items.length > 0 ? (
              <ul className="mt-4 divide-y divide-border/50 text-xs">
                {snapshot.openPrs.data.items.map((pr) => (
                  <li key={pr.number} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="font-mono text-primary mr-2">#{pr.number}</span>
                      <span className="font-medium text-foreground">{pr.title}</span>
                      {pr.draft && (
                        <span className="ml-2 rounded border border-border/60 px-1.5 py-0.5 text-[10px] text-muted-foreground">
                          Draft
                        </span>
                      )}
                      <div className="text-[11px] text-muted-foreground mt-0.5">
                        Branch: {pr.headRef} ({pr.headSha.slice(0, 8)}) • Updated: {pr.updatedAt}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <CiBadge state={pr.ciState} />
                      {pr.htmlUrl && (
                        <a
                          href={pr.htmlUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-primary hover:underline"
                        >
                          GitHub
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-xs text-muted-foreground">
                {snapshot.openPrs.data ? "No open pull requests." : "Open PR telemetry is unavailable."}
              </p>
            )}
            <SectionMeta section={snapshot.openPrs} />
          </section>

          <div className="grid gap-4 lg:grid-cols-2">
            {/* Blockers */}
            <section className="rounded-2xl border border-border/70 bg-background/60 p-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-sm font-semibold">
                  <ShieldAlert className="w-4 h-4 text-amber-400" />
                  Recorded Blockers
                </h2>
                <StatusBadge status={snapshot.blockers.status} />
              </div>
              {snapshot.blockers.data && snapshot.blockers.data.items.length > 0 ? (
                <ul className="mt-4 space-y-2 text-xs">
                  {snapshot.blockers.data.items.map((item, idx) => (
                    <li
                      key={`${idx}-${item.slice(0, 24)}`}
                      className="rounded-xl border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-foreground"
                    >
                      {item}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-3 text-xs text-muted-foreground">
                  {snapshot.blockers.data ? "No active blockers recorded." : "Blocker telemetry is unavailable."}
                </p>
              )}
              <SectionMeta section={snapshot.blockers} />
            </section>

            {/* Control Room */}
            <section className="rounded-2xl border border-border/70 bg-background/60 p-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-sm font-semibold">
                  <MessageSquare className="w-4 h-4 text-primary" />
                  Control Room Activity
                </h2>
                <StatusBadge status={snapshot.controlRoom.status} />
              </div>
              {snapshot.controlRoom.data && snapshot.controlRoom.data.items.length > 0 ? (
                <ul className="mt-4 space-y-2.5 text-xs">
                  {snapshot.controlRoom.data.items.map((c) => (
                    <li
                      key={c.id}
                      className="rounded-xl border border-border/60 bg-card/50 p-3 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                        <span className="font-medium text-foreground">{c.author}</span>
                        <span>{c.createdAt}</span>
                      </div>
                      <p className="text-foreground/90 whitespace-pre-wrap">{c.excerpt}</p>
                      {c.htmlUrl && (
                        <a
                          href={c.htmlUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] text-primary hover:underline"
                        >
                          Open comment
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-3 text-xs text-muted-foreground">
                  {snapshot.controlRoom.data
                    ? "No recent control-room comments."
                    : "Control-room telemetry is unavailable."}
                </p>
              )}
              <SectionMeta section={snapshot.controlRoom} />
            </section>
          </div>

          {snapshot.runtimePosture && (
            <section className="rounded-2xl border border-border/70 bg-background/60 p-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-sm font-semibold">
                  <Lock className="w-4 h-4 text-primary" />
                  Runtime Posture (Proprioception)
                </h2>
                <StatusBadge status={snapshot.runtimePosture.status} />
              </div>
              {snapshot.runtimePosture.data ? (
                <div className="mt-4 grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
                  <div className="rounded-xl border border-border/60 bg-card/50 p-3">
                    <div className="text-[11px] text-muted-foreground">KEY Safe Mode</div>
                    <div className="mt-1 font-semibold">
                      {snapshot.runtimePosture.data.keySafeMode ? "ACTIVE (Tier ≥ 2 held)" : "Normal"}
                    </div>
                  </div>
                  <div className="rounded-xl border border-border/60 bg-card/50 p-3">
                    <div className="text-[11px] text-muted-foreground">KEY Kill Switch</div>
                    <div className="mt-1 font-semibold">
                      {snapshot.runtimePosture.data.keyDisabled ? "DISABLED" : "Enabled"}
                    </div>
                  </div>
                  <div className="rounded-xl border border-border/60 bg-card/50 p-3">
                    <div className="text-[11px] text-muted-foreground">KEY Crons</div>
                    <div className="mt-1 font-semibold">
                      {snapshot.runtimePosture.data.keyCronsDisabled ? "Paused" : "Active"}
                    </div>
                  </div>
                  <div className="rounded-xl border border-border/60 bg-card/50 p-3">
                    <div className="text-[11px] text-muted-foreground">Schedulers</div>
                    <div className="mt-1 font-semibold">
                      {snapshot.runtimePosture.data.schedulersDisabled ? "Paused" : "Active"}
                    </div>
                  </div>
                  <div className="rounded-xl border border-border/60 bg-card/50 p-3">
                    <div className="text-[11px] text-muted-foreground">Runtime Errors</div>
                    <div className="mt-1 font-semibold">
                      {snapshot.runtimePosture.data.errorTotals.total} total (
                      {snapshot.runtimePosture.data.errorTotals.http} http ·{" "}
                      {snapshot.runtimePosture.data.errorTotals.background} bg)
                    </div>
                  </div>
                </div>
              ) : (
                <p className="mt-3 text-xs text-muted-foreground">Runtime posture unavailable.</p>
              )}
              <SectionMeta section={snapshot.runtimePosture} />
            </section>
          )}

          <SloBurnRatePanel
            observedHttpErrors={snapshot.runtimePosture?.data?.errorTotals.http}
          />
        </>
      )}
    </div>
  );
}
