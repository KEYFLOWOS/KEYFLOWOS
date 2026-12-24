"use client";

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Boxes,
  ChevronDown,
  ChevronRight,
  Clock,
  Code2,
  Compass,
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
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  Wrench,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import {
  buildOmnidirectionalConstellationGraph,
  computeSpatialBlastRadius,
  findSpatialFileByPath,
  getConstellationNeighborhood,
  getSpatialFolderTree,
  listSpatialFilesUnderPath,
  project3DConstellationPositions,
  searchSpatialTopology,
  synthesizeSpatialContext,
  type ConstellationNodeLayer,
  type SpatialFileEntry,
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

function FileCodeLayoutDrawer({
  file,
  onClose,
  onFocusModule,
}: {
  file: SpatialFileEntry;
  onClose: () => void;
  onFocusModule?: (moduleName: string) => void;
}) {
  const modMatch = file.path.match(/^apps\/server\/src\/modules\/([^/]+)\//);

  return (
    <section
      aria-label={`Code layout inspector for ${file.name}`}
      className="rounded-2xl border border-primary/40 bg-slate-950/95 p-4 space-y-3 shadow-2xl"
    >
      <div className="flex items-start justify-between gap-2 border-b border-border/50 pb-2.5">
        <div className="min-w-0 space-y-0.5">
          <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-primary">
            <Code2 className="h-3.5 w-3.5" />
            <span>File Code &amp; Symbol Layout</span>
            <span className="rounded bg-slate-800 px-1.5 py-0.5 text-slate-300">{file.role}</span>
            <span className="text-muted-foreground">{file.lines} lines</span>
          </div>
          <h3 className="text-sm font-bold text-foreground break-all">{file.name}</h3>
          <div className="font-mono text-[11px] text-sky-300/90 break-all">{file.path}</div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {modMatch && onFocusModule && (
            <button
              type="button"
              onClick={() => onFocusModule(modMatch[1])}
              className="rounded-lg border border-sky-500/40 bg-sky-500/10 px-2 py-1 text-[11px] text-sky-300 hover:bg-sky-500/20"
            >
              Focus 3D Star
            </button>
          )}
          <button
            type="button"
            aria-label="Close file code inspector"
            onClick={onClose}
            className="rounded-lg border border-border/60 p-1 hover:bg-slate-800"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Constitutional Clauses Bound to This File */}
      {file.constitutionClauses && file.constitutionClauses.length > 0 && (
        <div className="space-y-1">
          <div className="flex items-center gap-1 text-[11px] font-semibold text-emerald-300">
            <ShieldCheck className="h-3.5 w-3.5" />
            Enforced / Proven Constitutional Clauses ({file.constitutionClauses.length})
          </div>
          <div className="flex flex-wrap gap-1">
            {file.constitutionClauses.map((clause) => (
              <span
                key={clause}
                className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[10px] text-emerald-300"
              >
                {clause}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Decorators / Routes */}
      {file.decorators && file.decorators.length > 0 && (
        <div className="space-y-1">
          <div className="text-[11px] font-semibold text-amber-300">Decorators &amp; Guards</div>
          <div className="flex flex-wrap gap-1">
            {file.decorators.map((dec, idx) => (
              <code
                key={`${dec}-${idx}`}
                className="rounded-md border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[10px] text-amber-200"
              >
                {dec}
              </code>
            ))}
          </div>
        </div>
      )}

      {/* Exported Symbols */}
      {file.symbols && file.symbols.length > 0 && (
        <div className="space-y-1">
          <div className="text-[11px] font-semibold text-violet-300">
            Exported Symbols ({file.symbols.length})
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1">
            {file.symbols.map((sym) => (
              <div
                key={`${sym.kind}-${sym.name}-${sym.line}`}
                className="flex items-center justify-between gap-2 rounded-lg border border-border/50 bg-slate-900/70 px-2 py-1 text-[11px]"
              >
                <span className="font-mono truncate">
                  <span className="text-violet-300">{sym.kind}</span>{" "}
                  <span className="text-foreground font-semibold">{sym.name}</span>
                </span>
                <span className="text-[10px] text-muted-foreground tabular-nums">L{sym.line}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Imports */}
      {file.imports && file.imports.length > 0 && (
        <div className="space-y-1">
          <div className="text-[11px] font-semibold text-sky-300">
            Imports ({file.imports.length})
          </div>
          <div className="flex flex-wrap gap-1">
            {file.imports.map((imp) => (
              <code
                key={imp}
                className="rounded bg-slate-900 border border-border/50 px-1.5 py-0.5 text-[10px] text-slate-300"
              >
                {imp}
              </code>
            ))}
          </div>
        </div>
      )}

      {/* Structured Code Layout Preview */}
      <div className="space-y-1">
        <div className="text-[11px] font-semibold text-foreground">Code Structure Layout</div>
        {file.codeLayout ? (
          <pre className="overflow-x-auto rounded-xl border border-border/60 bg-black/70 p-3 font-mono text-[11px] leading-relaxed text-slate-200 max-h-60">
            {file.codeLayout}
          </pre>
        ) : (
          <p className="text-xs text-muted-foreground">
            Compiled metadata entry ({file.ext}, {file.lines} lines). No structural declarations
            extracted.
          </p>
        )}
      </div>
    </section>
  );
}

function FolderTreeBranch({
  node,
  expanded,
  onToggle,
  onSelectModule,
  onSelectFile,
}: {
  node: SpatialTreeNode;
  expanded: Set<string>;
  onToggle: (path: string) => void;
  onSelectModule: (moduleName: string) => void;
  onSelectFile: (file: SpatialFileEntry) => void;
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
              onSelectFile={onSelectFile}
            />
          ))}
          {node.files.map((file) => (
            <button
              key={file.path}
              type="button"
              onClick={() => onSelectFile(file)}
              className="w-full flex items-center justify-between gap-2 pl-6 pr-2 py-1 rounded-md text-left text-[11px] text-muted-foreground hover:text-foreground hover:bg-slate-800/70 transition-colors"
            >
              <span className="inline-flex items-center gap-1.5 font-mono truncate">
                <FileCode2 className="h-3 w-3 shrink-0 text-sky-400/80" />
                <span className="truncate">{file.name}</span>
              </span>
              <span className="inline-flex items-center gap-1.5 shrink-0">
                {file.constitutionClauses && file.constitutionClauses.length > 0 && (
                  <span className="rounded px-1 bg-emerald-500/15 text-[9px] text-emerald-300">
                    {file.constitutionClauses.length} rules
                  </span>
                )}
                <span className="rounded px-1.5 py-0.2 bg-slate-800/80 text-[10px] text-slate-300">
                  {file.role}
                </span>
                {file.lines > 0 && (
                  <span className="text-[10px] tabular-nums">{file.lines}L</span>
                )}
              </span>
            </button>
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

  const [activeTab, setActiveTab] = useState<"constellation" | "files" | "temporal">(
    "constellation",
  );
  const [selectedId, setSelectedId] = useState<string>(defaultCenterId);
  const [selectedFile, setSelectedFile] = useState<SpatialFileEntry | null>(null);
  const [showSynthesis, setShowSynthesis] = useState<boolean>(false);
  const [direction, setDirection] = useState<TraversalDirection>("both");
  const [depth, setDepth] = useState<number>(1);
  const [zoom, setZoom] = useState<number>(1);
  const [yaw, setYaw] = useState<number>(0.35);
  const [pitch, setPitch] = useState<number>(0.22);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [enabledLayers, setEnabledLayers] = useState<Set<ConstellationNodeLayer>>(
    () => new Set(ALL_LAYERS),
  );
  const [expandedFolders, setExpandedFolders] = useState<Set<string>>(
    () => new Set(["apps/server/src", "apps/server/src/modules", "apps/web/src/app"]),
  );

  const dragRef = useRef<{ active: boolean; x: number; y: number }>({
    active: false,
    x: 0,
    y: 0,
  });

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

  // True 3D spherical omnidirectional perspective projection
  const projected3D = useMemo(() => {
    if (!neighborhood) return [];
    return project3DConstellationPositions(
      visibleNodes,
      neighborhood.centerId,
      neighborhood.distances,
      { yaw, pitch, zoom, width: 880, height: 620 },
    );
  }, [neighborhood, visibleNodes, yaw, pitch, zoom]);

  const pointById = useMemo(
    () => new Map(projected3D.map((p) => [p.id, p])),
    [projected3D],
  );

  const selectedNode = selectedId ? graph.nodeById[selectedId] ?? null : null;

  const blastRadius = useMemo(() => {
    if (!selectedNode || selectedNode.layer !== "MODULE") return null;
    try {
      return computeSpatialBlastRadius(manifest, selectedNode.label);
    } catch {
      return null;
    }
  }, [manifest, selectedNode]);

  const selectedModuleFiles = useMemo(() => {
    if (!selectedNode) return [];
    if (selectedNode.layer === "MODULE") {
      return listSpatialFilesUnderPath(manifest, selectedNode.sourcePath, 30);
    }
    const single = findSpatialFileByPath(manifest, selectedNode.sourcePath);
    return single ? [single] : [];
  }, [manifest, selectedNode]);

  const synthesisDossier = useMemo(() => {
    if (!showSynthesis || !selectedNode) return null;
    try {
      return synthesizeSpatialContext(manifest, selectedNode.label);
    } catch {
      return null;
    }
  }, [manifest, selectedNode, showSynthesis]);

  const folderRoots = useMemo(
    () => getSpatialFolderTree(manifest, { maxDepth: 4, includeFiles: true }),
    [manifest],
  );

  const handleSearchPick = (hitKey: string, hitPath: string, hitKind: string) => {
    if (hitKind === "FILE") {
      const f = findSpatialFileByPath(manifest, hitPath);
      if (f) {
        setSelectedFile(f);
        const modMatch = hitPath.match(/apps\/server\/src\/modules\/([^/]+)/);
        if (modMatch && graph.nodeById[`module:${modMatch[1]}`]) {
          setSelectedId(`module:${modMatch[1]}`);
        }
        setSearchQuery("");
        return;
      }
    }
    if (graph.nodeById[hitKey]) {
      setSelectedId(hitKey);
      setActiveTab("constellation");
      setSearchQuery("");
      return;
    }
    const m = hitPath.match(/apps\/server\/src\/modules\/([^/]+)/);
    if (m && graph.nodeById[`module:${m[1]}`]) {
      setSelectedId(`module:${m[1]}`);
      setActiveTab("constellation");
      setSearchQuery("");
      return;
    }
    if (hitKind === "FOLDER") {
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
            <span>KEY-GENESIS-001 · 3D LIVING ATLAS (SPATIAL-02B + SYNTH-01)</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight">
            Omnidirectional System Constellation
          </h1>
          <p className="text-sm text-muted-foreground">
            3D multi-bidirectional map of every folder, file, NestJS module, KEY AI tool,
            connector, specialist engine, UI route, and Prisma model — HEAD{" "}
            <code className="text-xs text-emerald-300">
              {manifest.temporal?.headCommitSha ?? "compiled"}
            </code>{" "}
            · SHA-256{" "}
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
            3D Constellation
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
          <button
            type="button"
            onClick={() => setActiveTab("temporal")}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium border transition-colors ${
              activeTab === "temporal"
                ? "bg-primary text-primary-foreground border-primary"
                : "bg-card/70 text-muted-foreground border-border hover:text-foreground"
            }`}
          >
            <Clock className="h-3.5 w-3.5" />
            Temporal Pulse ({manifest.temporal?.recentCommits.length ?? 0})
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
          placeholder="Search any module, KEY tool, connector (e.g. whatsapp_business, stripe), UI route, Prisma model, or file to inspect code…"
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

      {/* Active Click-to-Code File Layout Inspector */}
      {selectedFile && (
        <FileCodeLayoutDrawer
          file={selectedFile}
          onClose={() => setSelectedFile(null)}
          onFocusModule={(modName) => {
            const id = `module:${modName}`;
            if (graph.nodeById[id]) {
              setSelectedId(id);
              setActiveTab("constellation");
            }
          }}
        />
      )}

      {activeTab === "constellation" ? (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
          {/* Left + Center: 3D Perspective Constellation Canvas */}
          <div className="xl:col-span-8 rounded-2xl border border-border/70 bg-slate-950/80 overflow-hidden flex flex-col">
            {/* Layer Filter & 3D Orbit / Omnidirectional Controls */}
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

              <div className="flex flex-wrap items-center gap-2">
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
                    aria-label="Orbit 3D left"
                    onClick={() => setYaw((v) => Number((v - 0.35).toFixed(2)))}
                    className="rounded-lg border border-border/60 px-1.5 py-1 text-[10px] hover:bg-slate-800 inline-flex items-center gap-0.5"
                  >
                    <Compass className="h-3 w-3" /> 3D ⟲
                  </button>
                  <button
                    type="button"
                    aria-label="Orbit 3D right"
                    onClick={() => setYaw((v) => Number((v + 0.35).toFixed(2)))}
                    className="rounded-lg border border-border/60 px-1.5 py-1 text-[10px] hover:bg-slate-800"
                  >
                    3D ⟳
                  </button>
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
                    aria-label="Reset 3D camera"
                    onClick={() => {
                      setZoom(1);
                      setYaw(0.35);
                      setPitch(0.22);
                    }}
                    className="rounded-lg border border-border/60 p-1 hover:bg-slate-800"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>

            {/* Interactive 3D Drag-to-Orbit SVG Canvas */}
            <div
              className="relative flex-1 min-h-[540px] bg-[radial-gradient(ellipse_at_center,_rgba(56,189,248,0.10)_0%,_rgba(2,6,23,0.99)_74%)] overflow-hidden cursor-grab active:cursor-grabbing"
              onPointerDown={(e) => {
                dragRef.current = { active: true, x: e.clientX, y: e.clientY };
              }}
              onPointerMove={(e) => {
                if (!dragRef.current.active) return;
                const dx = e.clientX - dragRef.current.x;
                const dy = e.clientY - dragRef.current.y;
                dragRef.current = { active: true, x: e.clientX, y: e.clientY };
                setYaw((prev) => prev + dx * 0.008);
                setPitch((prev) => Math.max(-1.25, Math.min(1.25, prev + dy * 0.008)));
              }}
              onPointerUp={() => {
                dragRef.current.active = false;
              }}
              onPointerLeave={() => {
                dragRef.current.active = false;
              }}
            >
              <div className="pointer-events-none absolute top-2.5 left-3.5 z-10 text-[10px] text-muted-foreground bg-slate-950/75 border border-border/50 rounded-full px-2.5 py-0.5">
                Drag to orbit 3D · Yaw {(yaw * 57.3).toFixed(0)}° · Pitch{" "}
                {(pitch * 57.3).toFixed(0)}° · {visibleNodes.length} stars · {visibleEdges.length}{" "}
                edges
              </div>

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

                {/* 3D Equatorial & Meridian Sphere Wireframes */}
                <ellipse
                  cx={440}
                  cy={310}
                  rx={195 * zoom}
                  ry={Math.max(22, Math.abs(Math.sin(pitch)) * 195 * zoom)}
                  fill="none"
                  stroke="rgba(148,163,184,0.14)"
                  strokeDasharray="4 6"
                />
                <circle
                  cx={440}
                  cy={310}
                  r={195 * zoom}
                  fill="none"
                  stroke="rgba(56,189,248,0.12)"
                  strokeDasharray="3 7"
                />
                <circle
                  cx={440}
                  cy={310}
                  r={295 * zoom}
                  fill="none"
                  stroke="rgba(148,163,184,0.08)"
                  strokeDasharray="2 9"
                />

                {/* Multi-Bidirectional Edges */}
                {visibleEdges.map((edge) => {
                  const p1 = pointById.get(edge.from);
                  const p2 = pointById.get(edge.to);
                  if (!p1 || !p2) return null;
                  const isOutgoing = edge.from === selectedId;
                  const isIncoming = edge.to === selectedId;
                  const avgOpacity = Math.min(1, (p1.opacity + p2.opacity) / 2);
                  const stroke = isOutgoing
                    ? "rgba(52,211,153,0.78)"
                    : isIncoming
                      ? "rgba(56,189,248,0.78)"
                      : "rgba(148,163,184,0.22)";
                  return (
                    <line
                      key={edge.id}
                      x1={p1.screenX}
                      y1={p1.screenY}
                      x2={p2.screenX}
                      y2={p2.screenY}
                      stroke={stroke}
                      strokeOpacity={avgOpacity}
                      strokeWidth={isOutgoing || isIncoming ? 1.8 : 1}
                      markerEnd={
                        isOutgoing ? "url(#arrow-out)" : isIncoming ? "url(#arrow-in)" : undefined
                      }
                    />
                  );
                })}

                {/* Depth-Sorted 3D Stars */}
                {projected3D.map((pt) => {
                  const node = graph.nodeById[pt.id];
                  if (!node) return null;
                  const isCenter = node.id === selectedId;
                  const meta = LAYER_META[node.layer];
                  const baseR = isCenter ? 18 : node.layer === "MODULE" ? 10 : 8;
                  const r = Math.max(4, baseR * Math.min(1.35, Math.max(0.65, pt.scale)));
                  return (
                    <g
                      key={node.id}
                      transform={`translate(${pt.screenX.toFixed(1)}, ${pt.screenY.toFixed(1)})`}
                      opacity={pt.opacity}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedId(node.id);
                      }}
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
                        fontSize={isCenter ? 12 : Math.max(8, Math.round(10 * pt.scale))}
                        fontWeight={isCenter ? 700 : 500}
                      >
                        {shortLabel(node.label, isCenter ? 28 : 18)}
                      </text>
                    </g>
                  );
                })}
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
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={() => setShowSynthesis((s) => !s)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-primary/40 bg-primary/10 px-2.5 py-1 text-[11px] font-medium text-primary hover:bg-primary/20"
                    >
                      <ShieldCheck className="h-3.5 w-3.5" />
                      {showSynthesis ? "Hide SYNTH-01 Dossier" : "Run SYNTH-01 Context Synthesis"}
                    </button>
                  </div>
                </div>

                {/* SYNTH-01 Deterministic Synthesis Dossier */}
                {synthesisDossier && (
                  <div className="rounded-xl border border-primary/40 bg-slate-950/80 p-3 space-y-1.5 text-[11px]">
                    <div className="flex items-center justify-between font-semibold text-primary">
                      <span>SYNTH-01 Replicable Context Dossier</span>
                      <code className="text-[10px]">
                        sha256:{synthesisDossier.synthesisHash.slice(0, 10)}
                      </code>
                    </div>
                    <div className="text-muted-foreground">
                      {synthesisDossier.matchingFiles.length} files ·{" "}
                      {synthesisDossier.matchingTools.length} tools ·{" "}
                      {synthesisDossier.matchingConnectors.length} connectors ·{" "}
                      {synthesisDossier.boundConstitutionClauses.length} constitutional clauses
                    </div>
                    <code className="block rounded bg-black/60 px-2 py-1 text-[10px] text-emerald-300 break-all">
                      node scripts/architecture/synthesize-context.mjs {selectedNode.label}
                    </code>
                  </div>
                )}

                {/* Blast Radius Card */}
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

                {/* Clickable Files Inside This Node -> Code Layout Viewer */}
                {selectedModuleFiles.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                      <Code2 className="h-3.5 w-3.5 text-primary" />
                      Click File to Inspect Code ({selectedModuleFiles.length})
                    </div>
                    <div className="max-h-40 overflow-y-auto space-y-1 pr-1">
                      {selectedModuleFiles.map((file) => (
                        <button
                          key={file.path}
                          type="button"
                          onClick={() => setSelectedFile(file)}
                          className="w-full flex items-center justify-between gap-2 rounded-lg border border-border/50 bg-slate-950/60 px-2.5 py-1.5 text-left text-[11px] hover:border-primary/50 hover:bg-slate-900 transition-colors"
                        >
                          <span className="font-mono truncate">{file.name}</span>
                          <span className="text-[10px] text-muted-foreground shrink-0">
                            {file.role} · {file.lines}L
                          </span>
                        </button>
                      ))}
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
                Select any star in the 3D constellation to inspect its omnidirectional relationships.
              </p>
            )}
          </aside>
        </div>
      ) : activeTab === "files" ? (
        /* Interactive Folders & Files Spatial Tree Tab */
        <div className="rounded-2xl border border-border/70 bg-slate-950/80 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/50 pb-3">
            <div>
              <h2 className="text-sm font-semibold">
                Monorepo Spatial Folder &amp; File Tree ({manifest.summary.zoneCount} Zones)
              </h2>
              <p className="text-xs text-muted-foreground">
                Click any file to open its structured Code &amp; Symbol Layout Inspector, or click{" "}
                <strong>Focus Star</strong> on any server module to jump into 3D space.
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
                onSelectFile={(file) => setSelectedFile(file)}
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
      ) : (
        /* Temporal Pulse Tab */
        <div className="rounded-2xl border border-border/70 bg-slate-950/80 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/50 pb-3">
            <div>
              <h2 className="text-sm font-semibold">
                Temporal Commit Pulse &amp; Living Self-Representation Provenance
              </h2>
              <p className="text-xs text-muted-foreground">
                Compiled automatically on every commit &amp; Docker build. Manifest SHA-256:{" "}
                <code>{manifest.contentHash}</code>
              </p>
            </div>
            <Link
              href="/admin/cognition"
              className="rounded-lg border border-border px-2.5 py-1 text-xs text-primary hover:bg-slate-800"
            >
              Open Bitemporal Snapshot Ledger →
            </Link>
          </div>
          {manifest.temporal && manifest.temporal.recentCommits.length > 0 ? (
            <div className="divide-y divide-border/40">
              {manifest.temporal.recentCommits.map((commit) => (
                <div
                  key={`${commit.sha}-${commit.dateIso}`}
                  className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <code className="rounded bg-primary/15 px-1.5 py-0.5 text-primary shrink-0">
                      {commit.sha}
                    </code>
                    <span className="text-foreground truncate">{commit.subject}</span>
                  </div>
                  <span className="text-[11px] text-muted-foreground shrink-0 tabular-nums">
                    {commit.dateIso}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">
              Container runtime build anchored to commit{" "}
              <code>{manifest.temporal?.headCommitSha ?? "unknown"}</code>. Full bitemporal snapshot
              history is available in Cognition Centre.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
