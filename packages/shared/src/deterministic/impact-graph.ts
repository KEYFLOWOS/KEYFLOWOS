/**
 * LC-D41 Phase 4 (M05 — Deterministic Graph, Topology & Blast-Radius Engine, Zero-AI).
 *
 * Pure deterministic graph algorithms for:
 *   1. Business Graph / Constitutional Ontology traversal
 *   2. Blast-radius & downstream impact propagation (BFS with bounded depth)
 *   3. Dependency topological ordering & cycle detection (Kahn's algorithm)
 *   4. Shortest path lookup between any two entity/concept nodes
 *
 * Zero third-party dependencies. Zero LLM calls. Reproducible across runs.
 */

export interface DirectedEdge {
  from: string;
  to: string;
  relation?: string;
}

export interface BlastRadiusResult {
  origin: string;
  impacted: Array<{ nodeId: string; depth: number; viaRelation: string | null }>;
  totalImpacted: number;
}

export interface TopologicalOrderResult {
  order: string[];
  hasCycle: boolean;
  cycleNodes: string[];
}

export class DeterministicImpactGraph {
  private readonly nodes = new Set<string>();
  private readonly outgoing = new Map<string, Array<{ to: string; relation: string | null }>>();
  private readonly incoming = new Map<string, Array<{ from: string; relation: string | null }>>();

  constructor(edges: readonly DirectedEdge[] = [], extraNodes: readonly string[] = []) {
    for (const n of extraNodes) {
      this.addNode(n);
    }
    for (const e of edges) {
      this.addEdge(e.from, e.to, e.relation ?? null);
    }
  }

  addNode(id: string): void {
    if (!this.nodes.has(id)) {
      this.nodes.add(id);
      this.outgoing.set(id, []);
      this.incoming.set(id, []);
    }
  }

  addEdge(from: string, to: string, relation: string | null = null): void {
    this.addNode(from);
    this.addNode(to);
    this.outgoing.get(from)!.push({ to, relation });
    this.incoming.get(to)!.push({ from, relation });
  }

  nodeCount(): number {
    return this.nodes.size;
  }

  /**
   * Computes deterministic downstream blast radius from `origin` up to `maxDepth`.
   */
  computeBlastRadius(origin: string, maxDepth = 10): BlastRadiusResult {
    if (!this.nodes.has(origin)) {
      return { origin, impacted: [], totalImpacted: 0 };
    }
    const visited = new Set<string>([origin]);
    const queue: Array<{ id: string; depth: number }> = [{ id: origin, depth: 0 }];
    const impacted: Array<{ nodeId: string; depth: number; viaRelation: string | null }> = [];

    while (queue.length > 0) {
      const current = queue.shift()!;
      if (current.depth >= maxDepth) continue;
      const neighbors = [...(this.outgoing.get(current.id) ?? [])].sort((a, b) =>
        a.to.localeCompare(b.to),
      );
      for (const edge of neighbors) {
        if (visited.has(edge.to)) continue;
        visited.add(edge.to);
        impacted.push({
          nodeId: edge.to,
          depth: current.depth + 1,
          viaRelation: edge.relation,
        });
        queue.push({ id: edge.to, depth: current.depth + 1 });
      }
    }

    return { origin, impacted, totalImpacted: impacted.length };
  }

  /**
   * Deterministic shortest directed path from `start` to `target` (BFS, lexicographic tie-break).
   */
  shortestPath(start: string, target: string): string[] | null {
    if (!this.nodes.has(start) || !this.nodes.has(target)) return null;
    if (start === target) return [start];

    const visited = new Set<string>([start]);
    const parent = new Map<string, string>();
    const queue: string[] = [start];

    while (queue.length > 0) {
      const current = queue.shift()!;
      const neighbors = [...(this.outgoing.get(current) ?? [])].sort((a, b) =>
        a.to.localeCompare(b.to),
      );
      for (const edge of neighbors) {
        if (visited.has(edge.to)) continue;
        visited.add(edge.to);
        parent.set(edge.to, current);
        if (edge.to === target) {
          const path: string[] = [];
          let cur: string | undefined = target;
          while (cur !== undefined) {
            path.push(cur);
            cur = parent.get(cur);
          }
          return path.reverse();
        }
        queue.push(edge.to);
      }
    }
    return null;
  }

  /**
   * Kahn's algorithm with deterministic lexicographic ordering and explicit cycle reporting.
   */
  topologicalSort(): TopologicalOrderResult {
    const inDegree = new Map<string, number>();
    for (const n of this.nodes) {
      inDegree.set(n, (this.incoming.get(n) ?? []).length);
    }

    const ready = [...this.nodes].filter((n) => inDegree.get(n) === 0).sort();
    const order: string[] = [];

    while (ready.length > 0) {
      const current = ready.shift()!;
      order.push(current);
      for (const edge of this.outgoing.get(current) ?? []) {
        const nextDeg = (inDegree.get(edge.to) ?? 1) - 1;
        inDegree.set(edge.to, nextDeg);
        if (nextDeg === 0) {
          ready.push(edge.to);
          ready.sort();
        }
      }
    }

    const orderSet = new Set(order);
    const cycleNodes = [...this.nodes].filter((n) => !orderSet.has(n)).sort();
    return {
      order,
      hasCycle: cycleNodes.length > 0,
      cycleNodes,
    };
  }
}
