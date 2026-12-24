"use client";

import { useMemo, useState } from "react";
import { ChevronDown, ChevronUp, GitBranch, ShieldCheck } from "lucide-react";
import { decomposeMissionDag, type MissionPacketNode } from "@keyflow/shared";

const DEFAULT_DAG_SPEC = [
  "intake",
  "assessment: intake",
  "quote: assessment",
  "supplier_order: quote",
  "fitting: supplier_order",
  "follow_up: fitting",
].join("\n");

function parseDagLines(raw: string): MissionPacketNode[] {
  return raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith("#"))
    .map((line) => {
      const colonIdx = line.indexOf(":");
      if (colonIdx === -1) {
        return { packetId: line, dependsOn: [] };
      }
      const packetId = line.slice(0, colonIdx).trim();
      const dependsOn = line
        .slice(colonIdx + 1)
        .split(",")
        .map((d) => d.trim())
        .filter(Boolean);
      return { packetId, dependsOn };
    });
}

function evaluateDagSpec(raw: string) {
  const nodes = parseDagLines(raw);
  if (nodes.length === 0) {
    return {
      nodes,
      result: { valid: false, orderedPacketIds: [] as string[], errors: ["Add at least one task node."] },
    };
  }
  return {
    nodes,
    result: decomposeMissionDag(nodes),
  };
}

export function DependencyDagValidator() {
  const [expanded, setExpanded] = useState(false);
  const [dagText, setDagText] = useState(DEFAULT_DAG_SPEC);

  const { nodes, result } = useMemo(() => evaluateDagSpec(dagText), [dagText]);

  return (
    <section
      aria-label="Deterministic project dependency DAG validator"
      className="rounded-xl border border-border bg-card shadow-xs"
    >
      <button
        type="button"
        data-testid="project-dag-toggle"
        aria-expanded={expanded}
        onClick={() => setExpanded((prev) => !prev)}
        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-muted/40 transition-colors min-h-[44px]"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <GitBranch className="h-4 w-4 shrink-0 text-primary" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold">
                Dependency DAG &amp; Execution Order Validator
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                <ShieldCheck className="h-3 w-3" />
                Kahn Topo Sort · 0 LLM calls
              </span>
            </div>
            <p className="text-xs text-muted-foreground truncate">
              Detect circular task deadlocks, missing prerequisites, and compute deterministic execution order.
            </p>
          </div>
        </div>
        {expanded ? (
          <ChevronUp className="h-4 w-4 shrink-0 text-muted-foreground" />
        ) : (
          <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
        )}
      </button>

      {expanded && (
        <div className="border-t border-border p-4 space-y-3" data-testid="project-dag-body">
          <label className="block space-y-1 text-xs">
            <span className="font-medium text-muted-foreground">
              Task dependencies (one per line: <code className="font-mono">task_id: dep1, dep2</code>)
            </span>
            <textarea
              rows={6}
              aria-label="Task dependency graph specification"
              value={dagText}
              onChange={(e) => setDagText(e.target.value)}
              className="w-full rounded-md border border-border bg-background p-2.5 text-xs font-mono"
            />
          </label>

          {result.valid ? (
            <div
              className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3 space-y-2 text-xs"
              data-testid="project-dag-valid"
            >
              <div className="font-semibold text-emerald-700 dark:text-emerald-300">
                Valid Acyclic DAG ({nodes.length} steps) — Deterministic Execution Order:
              </div>
              <ol className="flex flex-wrap items-center gap-1.5">
                {result.orderedPacketIds.map((id, idx) => (
                  <li
                    key={id}
                    className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-0.5 font-mono text-[11px]"
                  >
                    <span className="text-muted-foreground">{idx + 1}.</span>
                    <span>{id}</span>
                  </li>
                ))}
              </ol>
            </div>
          ) : (
            <div
              role="alert"
              data-testid="project-dag-errors"
              className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 space-y-1 text-xs text-red-700 dark:text-red-300"
            >
              <div className="font-semibold">Invalid Dependency Graph (Fail-Closed):</div>
              <ul className="list-disc pl-4 space-y-0.5">
                {result.errors.map((err, i) => (
                  <li key={i}>{err}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
