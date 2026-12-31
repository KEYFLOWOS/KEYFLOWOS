"use client";

import { Flame, GitMerge } from "lucide-react";
import type { FounderChamberGraph } from "@/lib/founder-chamber/codebase-scanner";
import type {
  OrganismPulseEvent,
  TemporalTimelineReport,
} from "@/lib/founder-chamber/evolution-engine";
import type { CompiledOrganismDnaReport } from "@/lib/founder-chamber/organism-dna-compiler";

interface FounderChamberLiveTabProps {
  sseConnected: boolean;
  livePulses: OrganismPulseEvent[];
  timeline: TemporalTimelineReport | null;
  graph: FounderChamberGraph;
  dnaReport: CompiledOrganismDnaReport | null;
  onInspectHotspot: (relPath: string) => void;
}

export function FounderChamberLiveTab({
  sseConnected,
  livePulses,
  timeline,
  graph,
  dnaReport,
  onInspectHotspot,
}: FounderChamberLiveTabProps) {
  const backbone = dnaReport?.convergenceBackbone;
  return (
    <>
      {/* Live Heartbeat Status */}
      <div className="rounded-3xl border border-white/[0.1] bg-white/[0.03] p-4 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-sm font-semibold text-white">Live Watch Status</span>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${
              sseConnected
                ? "bg-emerald-500/15 text-emerald-300"
                : "bg-amber-500/15 text-amber-200"
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                sseConnected ? "bg-emerald-400 animate-pulse" : "bg-amber-400"
              }`}
            />
            {sseConnected ? "Watching Live" : "Reconnecting…"}
          </span>
        </div>
        <p className="text-xs text-white/65 leading-relaxed">
          Whenever any code or UI changes on your laptop, the affected area ripples in 3D
          automatically.
        </p>
        {livePulses.length > 0 && (
          <div className="pt-1 space-y-1.5">
            {livePulses.slice(0, 4).map((p, i) => (
              <div
                key={i}
                className="rounded-xl border border-amber-400/20 bg-amber-500/10 px-3 py-2 text-xs text-amber-100"
              >
                ⚡ {p.message}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Multi-Stream Conflict-Free Orchestration */}
      {backbone && (
        <div className="rounded-3xl border border-teal-400/20 bg-teal-500/[0.06] p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-teal-100">
              <GitMerge className="h-4 w-4 text-teal-300" />
              Multi-Stream Sync
            </span>
            <span className="rounded-full bg-teal-400/20 px-2.5 py-0.5 text-[11px] font-semibold text-teal-200">
              {backbone.casPct}% Aligned
            </span>
          </div>
          <p className="text-xs text-white/70 leading-relaxed">
            Any number of AI chats, devices, connectors, or PRs can stream changes at once. Each
            stream writes to its own shard and auto-splits into non-overlapping waves so work stays
            in sync without conflicts.
          </p>
          <div className="grid grid-cols-2 gap-2 text-[11px]">
            <div className="rounded-xl border border-white/[0.08] bg-black/25 px-3 py-2">
              <div className="text-white/45">Streams Supported</div>
              <div className="font-semibold text-white mt-0.5">
                Unlimited ({backbone.perStreamSharding ? "Sharded" : "Single"})
              </div>
            </div>
            <div className="rounded-xl border border-white/[0.08] bg-black/25 px-3 py-2">
              <div className="text-white/45">Parallel Wave Cap</div>
              <div className="font-semibold text-white mt-0.5">
                {backbone.maxParallelPerWave}/wave · {backbone.hubFileMagnetsCount} hub locks
              </div>
            </div>
          </div>
          {backbone.epochSha256 && (
            <div className="text-[11px] font-mono text-teal-200/70 truncate">
              Sync Stamp: {backbone.epochSha256.slice(0, 16)} · Freshness {backbone.efiPct}%
            </div>
          )}
        </div>
      )}

      {/* Most-Changed Files (30-Day Hotspots) */}
      <div className="space-y-2.5">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-rose-300">
          <Flame className="h-3.5 w-3.5" />
          <span>Most-Changed Areas (Last 30 Days)</span>
        </div>
        {timeline && timeline.hotspots.length > 0 ? (
          <div className="space-y-2">
            {timeline.hotspots.slice(0, 8).map((h) => (
              <button
                key={h.relPath}
                type="button"
                onClick={() => onInspectHotspot(h.relPath)}
                className="w-full rounded-2xl border border-white/[0.08] bg-white/[0.03] px-4 py-3 text-left hover:border-rose-400/40 hover:bg-white/[0.06] transition-colors"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-white truncate">
                    {h.relPath.split("/").pop()}
                  </span>
                  <span className="shrink-0 rounded-full bg-rose-500/20 px-2.5 py-0.5 text-xs font-semibold text-rose-200">
                    {h.commits30d} edits
                  </span>
                </div>
                <div className="text-[11px] text-white/50 truncate mt-0.5">
                  {h.relPath} · {h.lines.toLocaleString()} lines
                </div>
              </button>
            ))}
          </div>
        ) : (
          <p className="text-xs text-white/55">Loading 30-day change history…</p>
        )}
      </div>

      {/* Connected Systems & Services */}
      <div className="space-y-2">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-white/55">
          Connected Services &amp; Engines
        </h2>
        <div className="grid grid-cols-2 gap-2">
          {graph.connectors.map((c) => (
            <div
              key={c.id}
              className={`flex items-center gap-2 rounded-2xl px-3.5 py-2.5 text-xs font-medium border ${
                c.ready
                  ? "border-emerald-400/30 bg-emerald-500/10 text-emerald-200"
                  : "border-white/[0.08] bg-white/[0.02] text-white/50"
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full shrink-0 ${
                  c.ready ? "bg-emerald-400" : "bg-white/25"
                }`}
              />
              <span className="truncate">{c.label}</span>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
