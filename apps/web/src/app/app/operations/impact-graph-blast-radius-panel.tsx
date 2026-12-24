"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, ChevronDown, ChevronRight, GitBranch, Network } from "lucide-react";
import { DeterministicImpactGraph, type DirectedEdge } from "@keyflow/shared";

const DEFAULT_EDGES_TEXT = [
  "SupplierLeadTime -> DeviceInventory : replenishes",
  "DeviceInventory -> CustomOrderFulfillment : allocates_lot",
  "ClinicianAvailability -> FittingAppointment : staffs",
  "CustomOrderFulfillment -> FittingAppointment : delivers_device",
  "FittingAppointment -> InvoiceSettlement : triggers_billing",
  "InvoiceSettlement -> CashRunway : collects_cash",
  "FittingAppointment -> RecallCadence : schedules_6mo",
].join("\n");

interface ParsedGraph {
  edges: DirectedEdge[];
  nodes: string[];
  graph: DeterministicImpactGraph;
}

function parseGraphEdges(raw: string): ParsedGraph {
  const edges: DirectedEdge[] = [];
  const nodeSet = new Set<string>();
  for (const line of raw.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const arrowIdx = trimmed.indexOf("->");
    if (arrowIdx === -1) continue;
    const from = trimmed.slice(0, arrowIdx).trim();
    const rhs = trimmed.slice(arrowIdx + 2).trim();
    const colonIdx = rhs.indexOf(":");
    const to = (colonIdx === -1 ? rhs : rhs.slice(0, colonIdx)).trim();
    const relation = colonIdx === -1 ? undefined : rhs.slice(colonIdx + 1).trim() || undefined;
    if (!from || !to) continue;
    edges.push({ from, to, relation });
    nodeSet.add(from);
    nodeSet.add(to);
  }
  const nodes = [...nodeSet].sort();
  return {
    edges,
    nodes,
    graph: new DeterministicImpactGraph(edges, nodes),
  };
}

export function ImpactGraphBlastRadiusPanel() {
  const [open, setOpen] = useState(false);
  const [edgesText, setEdgesText] = useState(DEFAULT_EDGES_TEXT);
  const [selectedOrigin, setSelectedOrigin] = useState("SupplierLeadTime");
  const [selectedTarget, setSelectedTarget] = useState("CashRunway");
  const [maxDepth, setMaxDepth] = useState("6");

  const parsed = useMemo(() => parseGraphEdges(edgesText), [edgesText]);

  const effectiveOrigin = parsed.nodes.includes(selectedOrigin)
    ? selectedOrigin
    : (parsed.nodes[0] ?? "");
  const effectiveTarget = parsed.nodes.includes(selectedTarget)
    ? selectedTarget
    : (parsed.nodes[parsed.nodes.length - 1] ?? "");

  const analysis = useMemo(() => {
    const depthNum = Math.max(1, Math.min(20, Math.trunc(Number(maxDepth) || 6)));
    const blast = effectiveOrigin
      ? parsed.graph.computeBlastRadius(effectiveOrigin, depthNum)
      : { origin: "", impacted: [], totalImpacted: 0 };
    const path =
      effectiveOrigin && effectiveTarget
        ? parsed.graph.shortestPath(effectiveOrigin, effectiveTarget)
        : null;
    const topo = parsed.graph.topologicalSort();
    return { blast, path, topo };
  }, [parsed, effectiveOrigin, effectiveTarget, maxDepth]);

  return (
    <section
      aria-label="Operational Blast-Radius & Dependency Graph Engine"
      className="border rounded-xl bg-card/40 overflow-hidden"
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-muted/20 transition-colors"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          {open ? (
            <ChevronDown className="w-4 h-4 text-muted-foreground shrink-0" />
          ) : (
            <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />
          )}
          <Network className="w-4 h-4 text-indigo-400 shrink-0" />
          <div className="min-w-0">
            <div className="text-sm font-semibold">
              Operational Blast-Radius &amp; Dependency Graph (Engine E04)
            </div>
            <div className="text-xs text-muted-foreground truncate">
              Deterministic downstream impact propagation, shortest-path trace, and cycle detection (0 LLM calls).
            </div>
          </div>
        </div>
        <span className="text-[11px] font-mono px-2 py-0.5 rounded-full border border-indigo-500/30 bg-indigo-500/10 text-indigo-400 shrink-0">
          Engine E04 · 0 LLM
        </span>
      </button>

      {open && (
        <div className="border-t border-border p-4 grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="space-y-2.5">
            <label htmlFor="e04-edges-input" className="block text-xs font-semibold">
              Operational Dependency Edges (<code className="font-mono">From -&gt; To : relation</code>)
            </label>
            <textarea
              id="e04-edges-input"
              rows={8}
              value={edgesText}
              onChange={(e) => setEdgesText(e.target.value)}
              className="w-full rounded-lg border border-border bg-background p-2.5 font-mono text-xs"
            />
            <div className="grid grid-cols-3 gap-2">
              <label className="space-y-1">
                <span className="text-[11px] text-muted-foreground">Failure Origin</span>
                <select
                  aria-label="Failure origin node"
                  value={effectiveOrigin}
                  onChange={(e) => setSelectedOrigin(e.target.value)}
                  className="w-full rounded border border-border bg-background px-2 py-1 text-xs"
                >
                  {parsed.nodes.map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-muted-foreground">Trace Target</span>
                <select
                  aria-label="Trace target node"
                  value={effectiveTarget}
                  onChange={(e) => setSelectedTarget(e.target.value)}
                  className="w-full rounded border border-border bg-background px-2 py-1 text-xs"
                >
                  {parsed.nodes.map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-muted-foreground">Max Hops</span>
                <input
                  aria-label="Max propagation depth"
                  type="number"
                  min="1"
                  max="20"
                  value={maxDepth}
                  onChange={(e) => setMaxDepth(e.target.value)}
                  className="w-full rounded border border-border bg-background px-2 py-1 font-mono text-xs"
                />
              </label>
            </div>
          </div>

          <div className="space-y-3 text-xs">
            <div className="rounded-xl border border-border bg-muted/10 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold flex items-center gap-1.5">
                  <GitBranch className="w-3.5 h-3.5 text-indigo-400" />
                  Downstream Blast Radius from <code className="font-mono">{effectiveOrigin || "—"}</code>
                </span>
                <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-indigo-500/10 text-indigo-400">
                  {analysis.blast.totalImpacted} impacted
                </span>
              </div>
              {analysis.blast.impacted.length === 0 ? (
                <div className="text-muted-foreground">No downstream nodes impacted.</div>
              ) : (
                <ul className="space-y-1 font-mono text-[11px]">
                  {analysis.blast.impacted.map((item) => (
                    <li
                      key={item.nodeId}
                      className="flex items-center justify-between rounded border border-border/40 px-2 py-1"
                    >
                      <span>{item.nodeId}</span>
                      <span className="text-muted-foreground">
                        hop {item.depth}
                        {item.viaRelation ? ` · ${item.viaRelation}` : ""}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-xl border border-border bg-muted/10 p-3 space-y-1">
              <div className="font-semibold">
                Shortest Path ({effectiveOrigin || "—"} → {effectiveTarget || "—"})
              </div>
              <div className="font-mono text-[11px] text-muted-foreground">
                {analysis.path ? analysis.path.join(" → ") : "No directed path between selected nodes."}
              </div>
            </div>

            {analysis.topo.hasCycle ? (
              <div
                role="alert"
                className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 flex items-start gap-2"
              >
                <AlertTriangle className="w-4 h-4 text-rose-400 mt-0.5 shrink-0" />
                <div>
                  <div className="font-semibold text-rose-400">
                    DEPENDENCY CYCLE DETECTED ({analysis.topo.cycleNodes.length} node(s))
                  </div>
                  <div className="font-mono text-[11px] text-rose-300 mt-0.5">
                    {analysis.topo.cycleNodes.join(", ")}
                  </div>
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3 space-y-1">
                <div className="font-semibold text-emerald-400">
                  ACYCLIC GRAPH ({analysis.topo.order.length} nodes)
                </div>
                <div className="font-mono text-[11px] text-muted-foreground break-words">
                  Order: {analysis.topo.order.join(" → ")}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
