"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Boxes,
  ChevronDown,
  ChevronRight,
  Cpu,
  Database,
  FileCode2,
  Folder,
  FolderOpen,
  GitBranch,
  Globe,
  Layers,
  Network,
  Plug,
  Search,
  Sparkles,
  Wrench,
  ZoomIn,
  ZoomOut,
  RotateCcw,
} from "lucide-react";
import {
  buildOmnidirectionalConstellationGraph,
  computeSpatialBlastRadius,
  getConstellationNeighborhood,
  getSpatialFolderTree,
  searchSpatialTopology,
  type ConstellationNode,
  type ConstellationNodeLayer,
  type SpatialTopologyManifest,
  type SpatialTreeNode,
  type TraversalDirection,
} from "@keyflow/shared";

interface SystemConstellationExplorerProps {
  manifest: SpatialTopologyManifest;
}

const ALL_LAYERS: readonly ConstellationNodeLayer[] = [
  "MODULE",
  "TOOL",
  "CONNECTOR",
  "ENGINE",
  "WEB_ROUTE",
  "PRISMA_MODEL",
];

const LAYER_META: Record<
  ConstellationNodeLayer,
  { label: string; color: string; stroke: string; badgeClass: string }
> = {
  MODULE: {
    label: "NestJS Modules",
    color: "#38bdf8",
    stroke: "#0ea5e9",
    badgeClass: "bg-sky-500/15 text-sky-300 border-sky-500/30",
  },
  TOOL: {
    label: "KEY AI Tools",
    color: "#a78bfa",
    stroke: "#8b5cf6",
    badgeClass: "bg-violet-500/15 text-violet-300 border-violet-500/30",
  },
  CONNECTOR: {
    label: "Connectors",
    color: "#34d399",
    stroke: "#10b981",
    badgeClass: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  },
  ENGINE: {
    label: "Engines E01–E10",
    color: "#fbbf24",
    stroke: "#f59e0b",
    badgeClass: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  },
  WEB_ROUTE: {
    label: "UI & API Routes",
    color: "#f472b6",
    stroke: "#ec4899",
    badgeClass: "bg-pink-500/15 text-pink-300 border-pink-500/30",
  },
  PRISMA_MODEL: {
    label: "Prisma Models",
    color: "#fb923c",
    stroke: "#f97316",
    badgeClass: "bg-orange-500/15 text-orange-300 border-orange-500/30",
  },
};

function shortLabel(text: string, maxLen = 22): string {
  return text.length <= maxLen ? text : `${text.slice(0, maxLen - 1)}…`;
}

function FolderTreeBranch({
  node,
  expanded,
  onToggle,
  onSelectModule,
}: {
  node: SpatialTreeNode;
  expanded: Set<string>;
  onToggle: (path: string) => void;
  onSelectModule: (moduleName: string) => void;
}) {
  const isOpen = expanded.has(node.path);
  const modMatch = node.path.match(/^apps\/server\/src\/modules\/([^/]+)$/);

  return (
    <div className="pl-3 border-l border-border/40">
      <div className="flex items-center gap-1.5 py-1 text-xs group">
        <button
          type="button"
          onClick={() => onToggle(node.path)}
          className="inline-flex items-center gap-1.5 text-left hover:text-primary transition-colors min-w-0 flex-1"
        >
          {isOpen ? (
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          )}
          {isOpen ? (
            <FolderOpen className="h-3.5 w-3.5 shrink-0 text-sky-400" />
          ) : (
            <Folder className="h-3.5 w-3.5 shrink-0 text-sky-400/80" />
          )}
          <span className="font-mono truncate">{node.name}</span>
          <span className="text-[10px] text-muted-foreground shrink-0">
            ({node.totalFileCount} files · {node.totalLines.toLocaleString()} LOC)
          </span>
        </button>
        {modMatch && (
          <button
            type="button"
            onClick={() => onSelectModule(modMatch[1])}
            className="text-[10px] px-1.5 py-0.5 rounded border border-sky-500/40 bg-sky-500/10 text-sky-300 hover:bg-sky-500/20 shrink-0"
          >
            Focus Star
          </button>
        )}
      </div>
      {isOpen && (
        <div className="space-y-0.5">
          {node.children.map((child) => (
            <FolderTreeBranch
              key={child.path}
              node={child}
              expanded={expanded}
              onToggle={onToggle}
              onSelectModule={onSelectModule}
            />
          ))}
          {node.files.map((file) => (
            <div
              key={file.path}
              className="flex items-center justify-between gap-2 pl-6 py-0.5 text-[11px] text-muted-foreground hover:text-foreground"
            >
              <span className="inline-flex items-center gap-1.5 font-mono truncate">
                <FileCode2 className="h-3 w-3 shrink-0 text-slate-400" />
                <span className="truncate">{file.name}</span>
              </span>
              <span className="inline-flex items-center gap-1.5 shrink-0">
                <span className="rounded px-1.5 py-0.2 bg-slate-800/80 text-[10px] text-slate-300">
                  {file.role}
                </span>
                {file.lines > 0 && (
                  <span className="text-[10px] tabular-nums">{file.lines}L</span>
                )}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function SystemConstellationExplorer({ manifest }: SystemConstellationExplorerProps) {
  const graph = useMemo(() => buildOmnidirectionalConstellationGraph(manifest), [manifest]);

  const defaultCenterId = useMemo(() => {
    if (graph.nodeById["module:key-cortex"]) return "module:key-cortex";
    if (graph.nodeById["module:crm"]) return "module:crm";
    return graph.nodes[0]?.id ?? "";
  }, [graph]);

  const [activeTab, setActiveTab] = useState<"constellation" | "files">("constellation");
  const [selectedId, setSelectedId] = useState<string>(defaultCenterId);
  const [direction, setDirection] = useState<TraversalDirection>("both");
  const [depth, setDepth] = useState<number>(1);
  const [zoom, setZoom] = useState<number>(1);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [enabledLayers, setEnabledLayers] = useState<Set<ConstellationNodeLayer>>(
    () => new Set(ALL_LAYERS),
  );
  const [expandedFolders, setExpandedFolders] = useState<Set<string>>(
    () => new Set(["apps/server/src", "apps/server/src/modules", "apps/web/src/app"]),
  );

  const toggleLayer = (layer: ConstellationNodeLayer) => {
    setEnabledLayers((prev) => {
      const next = new Set(prev);
      if (next.has(layer) && next.size > 1) {
        next.delete(layer);
      } else {
        next.add(layer);
      }
      return next;
    });
  };

  const toggleFolder = (path: string) => {
    setExpandedFolders((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  const searchHits = useMemo(() => {
    if (!searchQuery.trim()) return [];
    return searchSpatialTopology(manifest, searchQuery, { limit: 18 });
  }, [manifest, searchQuery]);

  const neighborhood = useMemo(() => {
    if (!selectedId || !graph.nodeById[selectedId]) return null;
    return getConstellationNeighborhood(graph, selectedId, {
      depth,
      direction,
      maxNodes: 64,
    });
  }, [graph, selectedId, depth, direction]);

  const visibleNodes = useMemo(() => {
    if (!neighborhood) return [];
    return neighborhood.nodes.filter(
      (n) => n.id === neighborhood.centerId || enabledLayers.has(n.layer),
    );
  }, [neighborhood, enabledLayers]);

  const visibleNodeSet = useMemo(() => new Set(visibleNodes.map((n) => n.id)), [visibleNodes]);

  const visibleEdges = useMemo(() => {
    if (!neighborhood) return [];
    return neighborhood.edges.filter(
      (e) => visibleNodeSet.has(e.from) && visibleNodeSet.has(e.to),
    );
  }, [neighborhood, visibleNodeSet]);

  // Deterministic omnidirectional radial layout:
  // Center star at (440, 310), hop-1 nodes on orbital rings grouped by layer, hop-2/3 on outer ring.
  const layout = useMemo(() => {
    const cx = 440;
    const cy = 310;
    const positions = new Map<string, { x: number; y: number }>();
    if (!neighborhood) return { cx, cy, positions };

    positions.set(neighborhood.centerId, { x: cx, y: cy });

    const ring1 = visibleNodes.filter(
      (n) => n.id !== neighborhood.centerId && (neighborhood.distances[n.id] ?? 1) === 1,
    );
    const ring2 = visibleNodes.filter(
      (n) => n.id !== neighborhood.centerId && (neighborhood.distances[n.id] ?? 2) >= 2,
    );

    const placeRing = (items: ConstellationNode[], radius: number, angleOffset: number) => {
      const sorted = [...items].sort(
        (a, b) => a.layer.localeCompare(b.layer) || b.degree - a.degree || a.id.localeCompare(b.id),
      );
      const count = sorted.length;
      if (count === 0) return;
      for (let i = 0; i < count; i++) {
        const angle = angleOffset + (2 * Math.PI * i) / count;
        positions.set(sorted[i].id, {
          x: cx + Math.cos(angle) * radius,
          y: cy + Math.sin(angle) * radius,
        });
      }
    };

    placeRing(ring1, 175, -Math.PI / 2);
    placeRing(ring2, 265, -Math.PI / 2 + 0.25);

    return { cx, cy, positions };
  }, [neighborhood, visibleNodes]);

  const selectedNode = selectedId ? graph.nodeById[selectedId] ?? null : null;

  const blastRadius = useMemo(() => {
    if (!selectedNode || selectedNode.layer !== "MODULE") return null;
    try {
      return computeSpatialBlastRadius(manifest, selectedNode.label);
    } catch {
      return null;
    }
  }, [manifest, selectedNode]);

  const folderRoots = useMemo(
    () => getSpatialFolderTree(manifest, { maxDepth: 4, includeFiles: true }),
    [manifest],
  );

  const handleSearchPick = (hitKey: string, hitPath: string, hitKind: string) => {
    if (graph.nodeById[hitKey]) {
      setSelectedId(hitKey);
      setActiveTab("constellation");
      setSearchQuery("");
      return;
    }
    // Map a file/folder inside apps/server/src/modules/<mod> directly to its module star!
    const m = hitPath.match(/apps\/server\/src\/modules\/([^/]+)/);
    if (m && graph.nodeById[`module:${m[1]}`]) {
      setSelectedId(`module:${m[1]}`);
      setActiveTab("constellation");
      setSearchQuery("");
      return;
    }
    if (hitKind === "FOLDER" || hitKind === "FILE") {
      const parts = hitPath.split("/");
      const nextExpanded = new Set(expandedFolders);
      let acc = "";
      for (const p of parts) {
        acc = acc ? `${acc}/${p}` : p;
        nextExpanded.add(acc);
      }
      setExpandedFolders(nextExpanded);
      setActiveTab("files");
    }
  };

  return (
    <div className="space-y-5 p-4 md:p-6">
      {/* Header */}
      <header className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between border-b border-border/60 pb-4">
        <div>
          <div className="flex items-center gap-2 text-xs uppercase tracking-widest text-primary">
            <Network className="h-4 w-4" />
            <span>KEY-GENESIS-001 · SPATIAL-01 / SPATIAL-02</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight">
            Omnidirectional System Constellation
          </h1>
          <p className="text-sm text-muted-foreground">
            Live deterministic map of every folder, file, NestJS module, KEY AI tool, external &amp;
            internal connector, specialist engine, UI route, and Prisma model — SHA-256{" "}
            <code className="text-xs text-primary">{manifest.contentHash.slice(0, 12)}</code>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab("constellation")}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium border transition-colors ${
              activeTab === "constellation"
                ? "bg-primary text-primary-foreground border-primary"
                : "bg-card/70 text-muted-foreground border-border hover:text-foreground"
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            Constellation Graph
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("files")}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium border transition-colors ${
              activeTab === "files"
                ? "bg-primary text-primary-foreground border-primary"
                : "bg-card/70 text-muted-foreground border-border hover:text-foreground"
            }`}
          >
            <FolderOpen className="h-3.5 w-3.5" />
            Folders &amp; Files ({manifest.summary.fileCount.toLocaleString()})
          </button>
          <Link
            href="/admin/evolution-studio"
            className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card/70 px-3 py-2 text-xs font-medium hover:bg-slate-800"
          >
            <Wrench className="h-3.5 w-3.5" />
            Evolution Studio
          </Link>
        </div>
      </header>

      {/* Top Metrics Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
        <div className="rounded-xl border border-border/60 bg-card/50 p-3">
          <div className="text-[10px] uppercase tracking-wider text-muted-foreground flex items-center gap-1">
            <Folder className="h-3 w-3 text-sky-400" /> Files / Folders
          </div>
          <div className="text-base font-bold mt-0.5">
            {manifest.summary.fileCount.toLocaleString()}
            <span className="text-xs font-normal text-muted-foreground">
              {" "}
              / {manifest.summary.folderCount.toLocaleString()}
            </span>
          </div>
        </div>
        <div className="rounded-xl border border-border/60 bg-card/50 p-3">
          <div className="text-[10px] uppercase tracking-wider text-muted-foreground flex items-center gap-1">
            <Boxes className="h-3 w-3 text-sky-400" /> NestJS Modules
          </div>
          <div className="text-base font-bold mt-0.5">
            {manifest.summary.moduleCount}
            <span className="text-xs font-normal text-muted-foreground">
              {" "}
              ({manifest.summary.moduleEdgeCount} edges)
            </span>
          </div>
        </div>
        <div className="rounded-xl border border-border/60 bg-card/50 p-3">
          <div className="text-[10px] uppercase tracking-wider text-muted-foreground flex items-center gap-1">
            <Wrench className="h-3 w-3 text-violet-400" /> KEY AI Tools
          </div>
          <div className="text-base font-bold mt-0.5">{manifest.summary.keyToolCount}</div>
        </div>
        <div className="rounded-xl border border-border/60 bg-card/50 p-3">
          <div className="text-[10px] uppercase tracking-wider text-muted-foreground flex items-center gap-1">
            <Plug className="h-3 w-3 text-emerald-400" /> Connectors
          </div>
          <div className="text-base font-bold mt-0.5">{manifest.summary.connectorCount}</div>
        </div>
        <div className="rounded-xl border border-border/60 bg-card/50 p-3">
          <div className="text-[10px] uppercase tracking-wider text-muted-foreground flex items-center gap-1">
            <Cpu className="h-3 w-3 text-amber-400" /> Engines E01–E10
          </div>
          <div className="text-base font-bold mt-0.5">{manifest.summary.engineCount}</div>
        </div>
        <div className="rounded-xl border border-border/60 bg-card/50 p-3">
          <div className="text-[10px] uppercase tracking-wider text-muted-foreground flex items-center gap-1">
            <Globe className="h-3 w-3 text-pink-400" /> UI &amp; API Routes
          </div>
          <div className="text-base font-bold mt-0.5">{manifest.summary.webRouteCount}</div>
        </div>
        <div className="rounded-xl border border-border/60 bg-card/50 p-3">
          <div className="text-[10px] uppercase tracking-wider text-muted-foreground flex items-center gap-1">
            <Database className="h-3 w-3 text-orange-400" /> Prisma Models
          </div>
          <div className="text-base font-bold mt-0.5">{manifest.summary.prismaModelCount}</div>
        </div>
      </div>

      {/* Omnidirectional Search Bar */}
      <div className="relative">
        <Search className="h-4 w-4 text-muted-foreground absolute left-3.5 top-3" />
        <input
          type="search"
          aria-label="Search constellation nodes, tools, connectors, files, and models"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search any module, KEY tool, connector (e.g. whatsapp_business, stripe), UI route, Prisma model, or file…"
          className="w-full rounded-xl border border-border bg-slate-950/70 pl-10 pr-4 py-2.5 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/50"
        />
        {searchHits.length > 0 && (
          <div
            role="listbox"
            aria-label="Constellation search results"
            className="absolute z-30 mt-1.5 w-full max-h-80 overflow-y-auto rounded-xl border border-border bg-slate-950/95 shadow-2xl divide-y divide-border/40"
          >
            {searchHits.map((hit) => (
              <button
                key={hit.key}
                type="button"
                onClick={() => handleSearchPick(hit.key, hit.path, hit.kind)}
                className="w-full flex items-center justify-between gap-3 px-3.5 py-2 text-left text-xs hover:bg-slate-800/80 transition-colors"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-foreground truncate">{hit.label}</div>
                  <div className="font-mono text-[11px] text-muted-foreground truncate">
                    {hit.path}
                  </div>
                </div>
                <span className="rounded-md border border-border/60 bg-slate-900 px-2 py-0.5 text-[10px] uppercase tracking-wider text-primary shrink-0">
                  {hit.kind}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      {activeTab === "constellation" ? (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
          {/* Left + Center: Constellation Canvas */}
          <div className="xl:col-span-8 rounded-2xl border border-border/70 bg-slate-950/80 overflow-hidden flex flex-col">
            {/* Layer Filter & Omnidirectional Controls */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 px-4 py-3 bg-slate-900/50">
              <div className="flex flex-wrap items-center gap-1.5">
                {ALL_LAYERS.map((layer) => {
                  const active = enabledLayers.has(layer);
                  const meta = LAYER_META[layer];
                  return (
                    <button
                      key={layer}
                      type="button"
                      aria-pressed={active}
                      onClick={() => toggleLayer(layer)}
                      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium border transition-opacity ${
                        active ? meta.badgeClass : "border-border/50 text-muted-foreground opacity-45"
                      }`}
                    >
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: meta.color }}
                      />
                      {meta.label} ({graph.layerCounts[layer]})
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-2">
                <div
                  role="group"
                  aria-label="Traversal direction"
                  className="inline-flex rounded-lg border border-border/70 bg-slate-950 p-0.5 text-[11px]"
                >
                  {(["both", "in", "out"] as const).map((dir) => (
                    <button
                      key={dir}
                      type="button"
                      onClick={() => setDirection(dir)}
                      className={`px-2 py-1 rounded-md capitalize transition-colors ${
                        direction === dir
                          ? "bg-primary text-primary-foreground font-semibold"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {dir === "both" ? "Omnidirectional" : dir === "in" ? "Incoming" : "Outgoing"}
                    </button>
                  ))}
                </div>

                <label className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                  <Layers className="h-3.5 w-3.5" />
                  <span>Hops</span>
                  <select
                    aria-label="Constellation hop depth"
                    value={depth}
                    onChange={(e) => setDepth(Number(e.target.value))}
                    className="rounded-md border border-border bg-slate-950 px-1.5 py-1 text-xs text-foreground"
                  >
                    <option value={1}>1</option>
                    <option value={2}>2</option>
                    <option value={3}>3</option>
                  </select>
                </label>

                <div className="inline-flex items-center gap-1">
                  <button
                    type="button"
                    aria-label="Zoom in"
                    onClick={() => setZoom((z) => Math.min(1.6, Number((z + 0.15).toFixed(2))))}
                    className="rounded-lg border border-border/60 p-1 hover:bg-slate-800"
                  >
                    <ZoomIn className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Zoom out"
                    onClick={() => setZoom((z) => Math.max(0.65, Number((z - 0.15).toFixed(2))))}
                    className="rounded-lg border border-border/60 p-1 hover:bg-slate-800"
                  >
                    <ZoomOut className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Reset zoom"
                    onClick={() => setZoom(1)}
                    className="rounded-lg border border-border/60 p-1 hover:bg-slate-800"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>

            {/* Interactive SVG Constellation Canvas */}
            <div className="relative flex-1 min-h-[540px] bg-[radial-gradient(ellipse_at_center,_rgba(56,189,248,0.08)_0%,_rgba(2,6,23,0.98)_72%)] overflow-auto">
              <svg
                role="img"
                aria-label={`Omnidirectional constellation centered on ${selectedNode?.label ?? "system"}`}
                viewBox="0 0 880 620"
                className="w-full h-[560px] select-none"
              >
                <defs>
                  <marker
                    id="arrow-out"
                    viewBox="0 0 10 10"
                    refX="18"
                    refY="5"
                    markerWidth="5"
                    markerHeight="5"
                    orient="auto-start-reverse"
                  >
                    <path d="M 0 1 L 10 5 L 0 9 z" fill="#34d399" />
                  </marker>
                  <marker
                    id="arrow-in"
                    viewBox="0 0 10 10"
                    refX="18"
                    refY="5"
                    markerWidth="5"
                    markerHeight="5"
                    orient="auto-start-reverse"
                  >
                    <path d="M 0 1 L 10 5 L 0 9 z" fill="#38bdf8" />
                  </marker>
                </defs>

                <g
                  transform={`translate(${layout.cx}, ${layout.cy}) scale(${zoom}) translate(${-layout.cx}, ${-layout.cy})`}
                >
                  {/* Orbital guide rings */}
                  <circle
                    cx={layout.cx}
                    cy={layout.cy}
                    r={175}
                    fill="none"
                    stroke="rgba(148,163,184,0.14)"
                    strokeDasharray="4 6"
                  />
                  <circle
                    cx={layout.cx}
                    cy={layout.cy}
                    r={265}
                    fill="none"
                    stroke="rgba(148,163,184,0.09)"
                    strokeDasharray="3 8"
                  />

                  {/* Edges */}
                  {visibleEdges.map((edge) => {
                    const p1 = layout.positions.get(edge.from);
                    const p2 = layout.positions.get(edge.to);
                    if (!p1 || !p2) return null;
                    const isOutgoing = edge.from === selectedId;
                    const isIncoming = edge.to === selectedId;
                    const stroke = isOutgoing
                      ? "rgba(52,211,153,0.72)"
                      : isIncoming
                        ? "rgba(56,189,248,0.72)"
                        : "rgba(148,163,184,0.22)";
                    return (
                      <line
                        key={edge.id}
                        x1={p1.x}
                        y1={p1.y}
                        x2={p2.x}
                        y2={p2.y}
                        stroke={stroke}
                        strokeWidth={isOutgoing || isIncoming ? 1.8 : 1}
                        markerEnd={
                          isOutgoing ? "url(#arrow-out)" : isIncoming ? "url(#arrow-in)" : undefined
                        }
                      />
                    );
                  })}

                  {/* Nodes */}
                  {visibleNodes.map((node) => {
                    const pos = layout.positions.get(node.id);
                    if (!pos) return null;
                    const isCenter = node.id === selectedId;
                    const meta = LAYER_META[node.layer];
                    const r = isCenter ? 18 : node.layer === "MODULE" ? 10 : 8;
                    return (
                      <g
                        key={node.id}
                        transform={`translate(${pos.x}, ${pos.y})`}
                        onClick={() => setSelectedId(node.id)}
                        className="cursor-pointer"
                      >
                        {node.highlight === "cycle" && (
                          <circle
                            r={r + 5}
                            fill="none"
                            stroke="#f59e0b"
                            strokeWidth={1.5}
                            strokeDasharray="3 2"
                          />
                        )}
                        {isCenter && (
                          <circle
                            r={r + 8}
                            fill="none"
                            stroke={meta.color}
                            strokeOpacity={0.35}
                            strokeWidth={3}
                          />
                        )}
                        <circle
                          r={r}
                          fill={meta.color}
                          stroke={isCenter ? "#ffffff" : meta.stroke}
                          strokeWidth={isCenter ? 2.5 : 1.5}
                        />
                        <text
                          y={r + 13}
                          textAnchor="middle"
                          fill={isCenter ? "#f8fafc" : "#cbd5e1"}
                          fontSize={isCenter ? 12 : 10}
                          fontWeight={isCenter ? 700 : 500}
                        >
                          {shortLabel(node.label, isCenter ? 28 : 18)}
                        </text>
                      </g>
                    );
                  })}
                </g>
              </svg>

              {/* Quick Hub Switcher */}
              <div className="border-t border-border/50 px-4 py-2.5 bg-slate-950/90 flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="text-muted-foreground mr-1">Jump to core hubs:</span>
                {[
                  "module:key-cortex",
                  "module:key-connector",
                  "module:crm",
                  "module:commerce",
                  "module:bookings",
                  "module:finance",
                  "connector:whatsapp_business",
                  "connector:stripe",
                ]
                  .filter((id) => Boolean(graph.nodeById[id]))
                  .map((id) => {
                    const n = graph.nodeById[id];
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setSelectedId(id)}
                        className={`rounded-full px-2.5 py-0.5 border transition-colors ${
                          selectedId === id
                            ? "border-primary bg-primary/20 text-primary font-semibold"
                            : "border-border/60 text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        {n.label}
                      </button>
                    );
                  })}
              </div>
            </div>
          </div>

          {/* Right Inspector Drawer */}
          <aside
            aria-label="Selected constellation node inspector"
            className="xl:col-span-4 rounded-2xl border border-border/70 bg-card/60 p-4 space-y-4 max-h-[680px] overflow-y-auto"
          >
            {selectedNode && neighborhood ? (
              <>
                <div className="space-y-1.5 border-b border-border/50 pb-3">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${LAYER_META[selectedNode.layer].badgeClass}`}
                    >
                      {LAYER_META[selectedNode.layer].label}
                    </span>
                    {selectedNode.highlight === "cycle" && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                        <AlertTriangle className="h-3 w-3" /> In SCC Cycle
                      </span>
                    )}
                  </div>
                  <h2 className="text-lg font-bold break-all">{selectedNode.label}</h2>
                  <p className="text-xs text-muted-foreground">{selectedNode.subtitle}</p>
                  <div className="font-mono text-[11px] text-sky-300/90 break-all">
                    {selectedNode.sourcePath}
                  </div>
                </div>

                {/* Blast Radius Card (for NestJS modules) */}
                {blastRadius && (
                  <div className="rounded-xl border border-border/60 bg-slate-950/60 p-3 space-y-2">
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span className="inline-flex items-center gap-1.5">
                        <GitBranch className="h-3.5 w-3.5 text-amber-400" />
                        O(V+E) Blast Radius
                      </span>
                      <span className="text-amber-300">
                        {blastRadius.transitiveDependentCount} transitive dependents
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-center text-[11px]">
                      <div className="rounded-lg bg-slate-900/80 p-1.5">
                        <div className="text-muted-foreground">Tools</div>
                        <div className="font-bold text-violet-300">
                          {blastRadius.relatedTools.length}
                        </div>
                      </div>
                      <div className="rounded-lg bg-slate-900/80 p-1.5">
                        <div className="text-muted-foreground">Connectors</div>
                        <div className="font-bold text-emerald-300">
                          {blastRadius.relatedConnectors.length}
                        </div>
                      </div>
                      <div className="rounded-lg bg-slate-900/80 p-1.5">
                        <div className="text-muted-foreground">forwardRef</div>
                        <div className="font-bold text-amber-300">{blastRadius.forwardRefs}</div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Incoming (Upstream Callers / Consumers) */}
                <div className="space-y-1.5">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-sky-300">
                    <ArrowDownLeft className="h-3.5 w-3.5" />
                    Incoming Callers / Consumers ({neighborhood.incomingIds.length})
                  </div>
                  {neighborhood.incomingIds.length === 0 ? (
                    <p className="text-xs text-muted-foreground">No incoming edges in this view.</p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {neighborhood.incomingIds.slice(0, 24).map((id) => {
                        const n = graph.nodeById[id];
                        if (!n) return null;
                        return (
                          <button
                            key={id}
                            type="button"
                            onClick={() => setSelectedId(id)}
                            className={`rounded-lg border px-2 py-1 text-[11px] hover:opacity-90 transition-opacity ${LAYER_META[n.layer].badgeClass}`}
                          >
                            {n.label}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Outgoing (Downstream Dependencies / Targets) */}
                <div className="space-y-1.5">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
                    <ArrowUpRight className="h-3.5 w-3.5" />
                    Outgoing Dependencies / Targets ({neighborhood.outgoingIds.length})
                  </div>
                  {neighborhood.outgoingIds.length === 0 ? (
                    <p className="text-xs text-muted-foreground">No outgoing edges in this view.</p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {neighborhood.outgoingIds.slice(0, 24).map((id) => {
                        const n = graph.nodeById[id];
                        if (!n) return null;
                        return (
                          <button
                            key={id}
                            type="button"
                            onClick={() => setSelectedId(id)}
                            className={`rounded-lg border px-2 py-1 text-[11px] hover:opacity-90 transition-opacity ${LAYER_META[n.layer].badgeClass}`}
                          >
                            {n.label}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* System Graph Telemetry */}
                <div className="rounded-xl border border-border/50 bg-slate-950/40 p-3 text-[11px] text-muted-foreground space-y-1">
                  <div className="font-semibold text-foreground">Whole-System Graph Metrics</div>
                  <div>
                    Tarjan SCC cycles: <strong>{manifest.graphMetrics.cyclicSccCount}</strong> (max
                    size {manifest.graphMetrics.maxSccSize}) · Circularity:{" "}
                    <strong>{(manifest.graphMetrics.circularityIndex * 100).toFixed(1)}%</strong>
                  </div>
                  <div>
                    Lakos NCCD: <strong>{manifest.graphMetrics.lakosNccd}</strong> · Total{" "}
                    <code>forwardRef</code>: <strong>{manifest.graphMetrics.forwardRefCount}</strong>
                  </div>
                </div>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">
                Select any star in the constellation to inspect its omnidirectional relationships.
              </p>
            )}
          </aside>
        </div>
      ) : (
        /* Interactive Folders & Files Spatial Tree Tab */
        <div className="rounded-2xl border border-border/70 bg-slate-950/80 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/50 pb-3">
            <div>
              <h2 className="text-sm font-semibold">
                Monorepo Spatial Folder &amp; File Tree ({manifest.summary.zoneCount} Zones)
              </h2>
              <p className="text-xs text-muted-foreground">
                Every folder, file, line count, and architectural role compiled directly from the
                codebase. Click <strong>Focus Star</strong> on any server module to jump into its
                omnidirectional constellation.
              </p>
            </div>
            <div className="text-xs text-muted-foreground">
              Total LOC:{" "}
              <strong className="text-foreground">
                {manifest.summary.totalLines.toLocaleString()}
              </strong>
            </div>
          </div>

          <div className="space-y-1 max-h-[600px] overflow-y-auto pr-2">
            {folderRoots.map((root) => (
              <FolderTreeBranch
                key={root.path}
                node={root}
                expanded={expandedFolders}
                onToggle={toggleFolder}
                onSelectModule={(modName) => {
                  const id = `module:${modName}`;
                  if (graph.nodeById[id]) {
                    setSelectedId(id);
                    setActiveTab("constellation");
                  }
                }}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
