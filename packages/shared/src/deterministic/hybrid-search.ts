/**
 * Computational Capability Atlas — Engine E07 (CCA-011, MECH:M07/M05, Zero-AI).
 *
 * PostgreSQL Typed Knowledge Graph & Hybrid BM25 + Vector RRF Search Kernel:
 *   1. Strict tenant isolation assertion (INV-SEARCH-01: zero cross-tenant leakage)
 *   2. Exact Okapi BM25 lexical scoring (k1=1.5, b=0.75)
 *   3. Exact cosine similarity vector ranking
 *   4. Reciprocal Rank Fusion (RRF) combining lexical + semantic rankings
 *   5. Tenant-scoped Typed Business Knowledge Graph (multi-hop traversal, SPOF centrality)
 *   6. Parameterized PostgreSQL RLS SQL builders (WITH RECURSIVE CTE + pgvector/tsvector RRF)
 *
 * Zero third-party dependencies. Zero LLM calls.
 */

export class TenantIsolationViolationError extends Error {
  readonly code = 'TENANT_ISOLATION_VIOLATION' as const;
  readonly expectedBusinessId: string;
  readonly offendingBusinessId: string;

  constructor(expectedBusinessId: string, offendingBusinessId: string) {
    super(
      `INV-SEARCH-01: Cross-tenant row rejected (expected=${expectedBusinessId}, got=${offendingBusinessId})`,
    );
    this.name = 'TenantIsolationViolationError';
    this.expectedBusinessId = expectedBusinessId;
    this.offendingBusinessId = offendingBusinessId;
  }
}

export interface TenantScopedDocument {
  readonly id: string;
  readonly businessId: string;
  readonly text: string;
  readonly vector?: readonly number[];
  readonly metadata?: Readonly<Record<string, unknown>>;
}

export interface RankedSearchHit {
  readonly id: string;
  readonly businessId: string;
  readonly score: number;
  readonly rank: number;
}

export interface HybridRrfHit {
  readonly id: string;
  readonly businessId: string;
  readonly rrfScore: number;
  readonly lexicalRank: number | null;
  readonly vectorRank: number | null;
}

export function assertTenantScopedRows<T extends { readonly businessId: string }>(
  expectedBusinessId: string,
  rows: readonly T[],
): void {
  if (!expectedBusinessId || !expectedBusinessId.trim()) {
    throw new Error('Tenant-scoped query requires a non-empty businessId');
  }
  for (const row of rows) {
    if (row.businessId !== expectedBusinessId) {
      throw new TenantIsolationViolationError(expectedBusinessId, row.businessId);
    }
  }
}

export function tokenizeLexical(text: string): string[] {
  const lower = text.toLowerCase();
  const tokens: string[] = [];
  let current = '';
  for (let i = 0; i < lower.length; i++) {
    const ch = lower.charCodeAt(i);
    const isAlnum = (ch >= 97 && ch <= 122) || (ch >= 48 && ch <= 57);
    if (isAlnum) {
      current += lower[i];
    } else if (current.length > 0) {
      tokens.push(current);
      current = '';
    }
  }
  if (current.length > 0) tokens.push(current);
  return tokens;
}

/**
 * Exact Okapi BM25 lexical ranking strictly scoped to `businessId`.
 * Rejects any cross-tenant candidate with TenantIsolationViolationError unless `filterTenant=true`.
 */
export function rankByBm25(params: {
  readonly businessId: string;
  readonly query: string;
  readonly documents: readonly TenantScopedDocument[];
  readonly filterTenant?: boolean;
  readonly k1?: number;
  readonly b?: number;
  readonly limit?: number;
}): RankedSearchHit[] {
  const { businessId, query, filterTenant = false, k1 = 1.5, b = 0.75, limit = 20 } = params;
  const scoped = filterTenant
    ? params.documents.filter((d) => d.businessId === businessId)
    : params.documents;
  assertTenantScopedRows(businessId, scoped);

  const queryTerms = [...new Set(tokenizeLexical(query))];
  if (queryTerms.length === 0 || scoped.length === 0) return [];

  const tokenizedDocs = scoped.map((doc) => {
    const tokens = tokenizeLexical(doc.text);
    const tf = new Map<string, number>();
    for (const t of tokens) tf.set(t, (tf.get(t) ?? 0) + 1);
    return { doc, len: tokens.length, tf };
  });

  const N = tokenizedDocs.length;
  const avgLen = tokenizedDocs.reduce((sum, d) => sum + d.len, 0) / N || 1;
  const df = new Map<string, number>();
  for (const term of queryTerms) {
    let count = 0;
    for (const d of tokenizedDocs) {
      if ((d.tf.get(term) ?? 0) > 0) count += 1;
    }
    df.set(term, count);
  }

  const scored: Array<{ id: string; businessId: string; score: number }> = [];
  for (const d of tokenizedDocs) {
    let score = 0;
    for (const term of queryTerms) {
      const f = d.tf.get(term) ?? 0;
      if (f === 0) continue;
      const nq = df.get(term) ?? 0;
      const idf = Math.log(1 + (N - nq + 0.5) / (nq + 0.5));
      score += idf * ((f * (k1 + 1)) / (f + k1 * (1 - b + (b * d.len) / avgLen)));
    }
    if (score > 0) {
      scored.push({ id: d.doc.id, businessId: d.doc.businessId, score });
    }
  }

  scored.sort((x, y) => y.score - x.score || x.id.localeCompare(y.id));
  return scored.slice(0, limit).map((s, idx) => ({
    id: s.id,
    businessId: s.businessId,
    score: Number(s.score.toFixed(6)),
    rank: idx + 1,
  }));
}

export function cosineSimilarity(a: readonly number[], b: readonly number[]): number {
  if (a.length === 0 || a.length !== b.length) {
    throw new Error('cosineSimilarity requires non-empty vectors of equal dimension');
  }
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

export function rankByVectorSimilarity(params: {
  readonly businessId: string;
  readonly queryVector: readonly number[];
  readonly documents: readonly TenantScopedDocument[];
  readonly filterTenant?: boolean;
  readonly limit?: number;
}): RankedSearchHit[] {
  const { businessId, queryVector, filterTenant = false, limit = 20 } = params;
  const scoped = filterTenant
    ? params.documents.filter((d) => d.businessId === businessId)
    : params.documents;
  assertTenantScopedRows(businessId, scoped);

  const scored: Array<{ id: string; businessId: string; score: number }> = [];
  for (const doc of scoped) {
    if (!doc.vector || doc.vector.length !== queryVector.length) continue;
    const sim = cosineSimilarity(queryVector, doc.vector);
    scored.push({ id: doc.id, businessId: doc.businessId, score: sim });
  }
  scored.sort((x, y) => y.score - x.score || x.id.localeCompare(y.id));
  return scored.slice(0, limit).map((s, idx) => ({
    id: s.id,
    businessId: s.businessId,
    score: Number(s.score.toFixed(6)),
    rank: idx + 1,
  }));
}

/**
 * Reciprocal Rank Fusion (RRF): fuses lexical BM25 and semantic vector rankings deterministically
 * while strictly asserting tenant ownership on every fused document.
 */
export function fuseReciprocalRank(params: {
  readonly businessId: string;
  readonly lexicalHits: readonly RankedSearchHit[];
  readonly vectorHits: readonly RankedSearchHit[];
  readonly k?: number;
  readonly lexicalWeight?: number;
  readonly vectorWeight?: number;
  readonly limit?: number;
}): HybridRrfHit[] {
  const {
    businessId,
    lexicalHits,
    vectorHits,
    k = 60,
    lexicalWeight = 1.0,
    vectorWeight = 1.0,
    limit = 20,
  } = params;
  assertTenantScopedRows(businessId, lexicalHits);
  assertTenantScopedRows(businessId, vectorHits);

  const byId = new Map<
    string,
    { rrfScore: number; lexicalRank: number | null; vectorRank: number | null }
  >();

  for (const hit of lexicalHits) {
    const entry = byId.get(hit.id) ?? { rrfScore: 0, lexicalRank: null, vectorRank: null };
    entry.rrfScore += lexicalWeight / (k + hit.rank);
    entry.lexicalRank = hit.rank;
    byId.set(hit.id, entry);
  }
  for (const hit of vectorHits) {
    const entry = byId.get(hit.id) ?? { rrfScore: 0, lexicalRank: null, vectorRank: null };
    entry.rrfScore += vectorWeight / (k + hit.rank);
    entry.vectorRank = hit.rank;
    byId.set(hit.id, entry);
  }

  return [...byId.entries()]
    .map(([id, v]) => ({
      id,
      businessId,
      rrfScore: Number(v.rrfScore.toFixed(6)),
      lexicalRank: v.lexicalRank,
      vectorRank: v.vectorRank,
    }))
    .sort((a, b) => b.rrfScore - a.rrfScore || a.id.localeCompare(b.id))
    .slice(0, limit);
}

// ============================================================================
// Tenant-Scoped Typed Business Knowledge Graph
// ============================================================================

export type KnowledgeEntityType =
  | 'BUSINESS'
  | 'STAFF'
  | 'CUSTOMER'
  | 'PRODUCT'
  | 'SUPPLIER'
  | 'INVOICE'
  | 'WORKFLOW'
  | 'OCCUPATION'
  | 'RULE';

export interface KnowledgeNode {
  readonly id: string;
  readonly businessId: string;
  readonly type: KnowledgeEntityType;
  readonly label: string;
}

export interface KnowledgeEdge {
  readonly businessId: string;
  readonly fromId: string;
  readonly toId: string;
  readonly relation: string;
}

export class BusinessKnowledgeGraph {
  private readonly nodes = new Map<string, KnowledgeNode>();
  private readonly outgoing = new Map<string, KnowledgeEdge[]>();
  private readonly incoming = new Map<string, KnowledgeEdge[]>();

  constructor(private readonly businessId: string) {
    if (!businessId || !businessId.trim()) {
      throw new Error('BusinessKnowledgeGraph requires a non-empty businessId');
    }
  }

  addNode(node: KnowledgeNode): void {
    if (node.businessId !== this.businessId) {
      throw new TenantIsolationViolationError(this.businessId, node.businessId);
    }
    this.nodes.set(node.id, node);
    if (!this.outgoing.has(node.id)) this.outgoing.set(node.id, []);
    if (!this.incoming.has(node.id)) this.incoming.set(node.id, []);
  }

  addEdge(edge: KnowledgeEdge): void {
    if (edge.businessId !== this.businessId) {
      throw new TenantIsolationViolationError(this.businessId, edge.businessId);
    }
    if (!this.nodes.has(edge.fromId) || !this.nodes.has(edge.toId)) {
      throw new Error(`Edge endpoints must exist in tenant graph (${edge.fromId} -> ${edge.toId})`);
    }
    this.outgoing.get(edge.fromId)!.push(edge);
    this.incoming.get(edge.toId)!.push(edge);
  }

  queryDownstream(
    originId: string,
    maxHops = 4,
    relationFilter?: ReadonlySet<string>,
  ): Array<{ node: KnowledgeNode; depth: number; viaRelation: string }> {
    if (!this.nodes.has(originId)) return [];
    const visited = new Set<string>([originId]);
    const queue: Array<{ id: string; depth: number }> = [{ id: originId, depth: 0 }];
    const results: Array<{ node: KnowledgeNode; depth: number; viaRelation: string }> = [];

    while (queue.length > 0) {
      const cur = queue.shift()!;
      if (cur.depth >= maxHops) continue;
      const edges = [...(this.outgoing.get(cur.id) ?? [])].sort((a, b) =>
        a.toId.localeCompare(b.toId),
      );
      for (const e of edges) {
        if (relationFilter && !relationFilter.has(e.relation)) continue;
        if (visited.has(e.toId)) continue;
        visited.add(e.toId);
        const node = this.nodes.get(e.toId)!;
        results.push({ node, depth: cur.depth + 1, viaRelation: e.relation });
        queue.push({ id: e.toId, depth: cur.depth + 1 });
      }
    }
    return results;
  }

  /**
   * Computes single-point-of-failure dependency centrality (downstream reach count per node).
   */
  rankDependencyCentrality(entityType?: KnowledgeEntityType): Array<{
    readonly node: KnowledgeNode;
    readonly downstreamReach: number;
    readonly inDegree: number;
    readonly outDegree: number;
  }> {
    const candidates = [...this.nodes.values()].filter(
      (n) => !entityType || n.type === entityType,
    );
    return candidates
      .map((node) => ({
        node,
        downstreamReach: this.queryDownstream(node.id, 6).length,
        inDegree: (this.incoming.get(node.id) ?? []).length,
        outDegree: (this.outgoing.get(node.id) ?? []).length,
      }))
      .sort((a, b) => b.downstreamReach - a.downstreamReach || a.node.id.localeCompare(b.node.id));
  }
}

// ============================================================================
// Parameterized PostgreSQL RLS SQL Builders (No Neo4j / No OpenSearch)
// ============================================================================

export function buildPostgresRecursiveGraphSql(): string {
  return [
    'WITH RECURSIVE traversal(node_id, depth, path) AS (',
    '  SELECT id, 0, ARRAY[id]::text[]',
    '  FROM network_nodes',
    "  WHERE id = $1 AND business_id = current_setting('app.current_business_id', true)",
    '  UNION ALL',
    '  SELECT e.to_node_id, t.depth + 1, t.path || e.to_node_id',
    '  FROM network_edges e',
    '  JOIN traversal t ON e.from_node_id = t.node_id',
    "  WHERE e.business_id = current_setting('app.current_business_id', true)",
    '    AND t.depth < $2',
    '    AND NOT (e.to_node_id = ANY(t.path))',
    ')',
    'SELECT DISTINCT node_id, MIN(depth) AS depth',
    'FROM traversal',
    'WHERE depth > 0',
    'GROUP BY node_id',
    'ORDER BY depth ASC, node_id ASC;',
  ].join('\n');
}

export function buildPostgresHybridRrfSql(): string {
  return [
    'WITH lexical AS (',
    '  SELECT id, ROW_NUMBER() OVER (ORDER BY ts_rank_cd(search_tsv, plainto_tsquery($1)) DESC, id ASC) AS rnk',
    '  FROM knowledge_sources',
    "  WHERE business_id = current_setting('app.current_business_id', true)",
    '    AND search_tsv @@ plainto_tsquery($1)',
    '  LIMIT $3',
    '), semantic AS (',
    '  SELECT id, ROW_NUMBER() OVER (ORDER BY embedding <=> $2::vector ASC, id ASC) AS rnk',
    '  FROM knowledge_sources',
    "  WHERE business_id = current_setting('app.current_business_id', true)",
    '  LIMIT $3',
    ')',
    'SELECT COALESCE(l.id, s.id) AS id,',
    '       COALESCE(1.0 / (60 + l.rnk), 0) + COALESCE(1.0 / (60 + s.rnk), 0) AS rrf_score',
    'FROM lexical l FULL OUTER JOIN semantic s ON l.id = s.id',
    'ORDER BY rrf_score DESC, id ASC',
    'LIMIT $4;',
  ].join('\n');
}
