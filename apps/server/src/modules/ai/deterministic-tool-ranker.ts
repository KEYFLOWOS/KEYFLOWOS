/**
 * Deterministic Okapi BM25 + IDF Tool Ranker & Local-AI Tool Budget Resolver
 *
 * Enforces LC-D40a (deterministic-first, zero-LLM routing) on KEY's hot chat path:
 *  - Ranks candidate OpenAI tool definitions mathematically using Okapi BM25 (k1=1.5, b=0.75)
 *    across weighted fields: function name (3.0x), description (1.0x), parameter keys (0.5x).
 *  - Dynamically caps tool menus for local/native 8B-14B models (default 16 vs 128 cloud)
 *    so local context windows are never overwhelmed by ~25K tokens of unused tool schemas.
 *  - Preserves tenant-bound MCP bridged tools (`mcp__*`) in pinned slots so builder/workspace
 *    MCP tools remain reachable even under tight local budgets.
 *  - Pure O(N * |Q|) arithmetic; zero network calls, zero LLM calls, 100% deterministic.
 */

export interface OpenAiToolDefLike {
  type: 'function';
  function: {
    name: string;
    description?: string;
    parameters?: {
      type?: string;
      properties?: Record<string, unknown>;
      required?: string[];
      [key: string]: unknown;
    };
  };
}

const DEFAULT_CLOUD_MAX_TOOLS = 128;
const DEFAULT_LOCAL_MAX_TOOLS = 16;
const MIN_TOOL_BUDGET = 8;
const MAX_TOOL_BUDGET = 128;

const BM25_K1 = 1.5;
const BM25_B = 0.75;

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'have', 'will', 'your',
  'into', 'about', 'what', 'when', 'where', 'which', 'would', 'could', 'should',
  'please', 'want', 'need', 'just', 'make', 'show', 'give', 'tell', 'using',
]);

export function tokenizeDeterministic(text: string): string[] {
  if (!text) return [];
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 2 && !STOP_WORDS.has(w));
}

function isLoopbackUrl(raw: string | undefined): boolean {
  if (!raw) return false;
  try {
    const u = new URL(raw.trim());
    const h = u.hostname.toLowerCase();
    return h === '127.0.0.1' || h === 'localhost' || h === '::1';
  } catch {
    return false;
  }
}

/**
 * Determine the maximum number of tools to advertise on a KEY chat turn.
 * - Explicit `KEYFLOW_LOCAL_MAX_TOOLS` (clamped 8..128) always wins.
 * - Local/native routing (`KEYFLOW_NATIVE_AI_FIRST=true` or loopback `AI_INTEGRATIONS_OPENAI_BASE_URL`)
 *   defaults to 16 tools (~2K tokens instead of ~25K tokens).
 * - Standard cloud routing preserves the 128-tool cap.
 */
export function resolveToolMenuBudget(env: NodeJS.ProcessEnv = process.env): number {
  const explicit = env.KEYFLOW_LOCAL_MAX_TOOLS?.trim();
  if (explicit && /^\d+$/.test(explicit)) {
    const parsed = Number.parseInt(explicit, 10);
    return Math.max(MIN_TOOL_BUDGET, Math.min(MAX_TOOL_BUDGET, parsed));
  }
  const nativeFirst = (env.KEYFLOW_NATIVE_AI_FIRST ?? '').trim().toLowerCase() === 'true';
  if (nativeFirst || isLoopbackUrl(env.AI_INTEGRATIONS_OPENAI_BASE_URL)) {
    return DEFAULT_LOCAL_MAX_TOOLS;
  }
  return DEFAULT_CLOUD_MAX_TOOLS;
}

interface IndexedDoc<T extends OpenAiToolDefLike> {
  tool: T;
  index: number;
  isMcp: boolean;
  tf: Map<string, number>;
  length: number;
}

function indexTool<T extends OpenAiToolDefLike>(tool: T, index: number): IndexedDoc<T> {
  const tf = new Map<string, number>();
  let length = 0;

  const addWeighted = (tokens: string[], weight: number) => {
    for (const tok of tokens) {
      tf.set(tok, (tf.get(tok) ?? 0) + weight);
      length += weight;
    }
  };

  const name = tool.function?.name ?? '';
  const desc = tool.function?.description ?? '';
  const propKeys = tool.function?.parameters?.properties
    ? Object.keys(tool.function.parameters.properties).join(' ')
    : '';

  addWeighted(tokenizeDeterministic(name), 3.0);
  addWeighted(tokenizeDeterministic(desc), 1.0);
  addWeighted(tokenizeDeterministic(propKeys), 0.5);

  return {
    tool,
    index,
    isMcp: name.startsWith('mcp__'),
    tf,
    length: Math.max(1, length),
  };
}

/**
 * Deterministically select up to `maxTools` tools using Okapi BM25 + IDF.
 * Tenant-bound MCP tools (`mcp__*`) are pinned (up to `max(4, maxTools - 4)` slots)
 * and scored among themselves when they exceed the pin cap.
 */
export function selectTopKToolsDeterministic<T extends OpenAiToolDefLike>(
  candidates: readonly T[],
  contextText: string,
  maxTools: number = DEFAULT_CLOUD_MAX_TOOLS,
): T[] {
  const cap = Math.max(1, maxTools);
  if (candidates.length <= cap) return [...candidates];

  const queryTerms = Array.from(new Set(tokenizeDeterministic(contextText)));
  const docs = candidates.map((tool, index) => indexTool(tool, index));

  const nDocs = docs.length;
  const avgLen = docs.reduce((sum, d) => sum + d.length, 0) / Math.max(1, nDocs);

  // Document frequency across candidate corpus for each query term
  const df = new Map<string, number>();
  for (const term of queryTerms) {
    let count = 0;
    for (const doc of docs) {
      if (doc.tf.has(term)) count++;
    }
    df.set(term, count);
  }

  const scoreDoc = (doc: IndexedDoc<T>): number => {
    if (queryTerms.length === 0) return 0;
    let score = 0;
    for (const term of queryTerms) {
      const freq = doc.tf.get(term) ?? 0;
      if (freq <= 0) continue;
      const docFreq = df.get(term) ?? 0;
      const idf = Math.log(1 + (nDocs - docFreq + 0.5) / (docFreq + 0.5));
      const denom = freq + BM25_K1 * (1 - BM25_B + BM25_B * (doc.length / avgLen));
      score += idf * ((freq * (BM25_K1 + 1)) / denom);
    }
    return score;
  };

  const mcpScored: Array<{ doc: IndexedDoc<T>; score: number }> = [];
  const nativeScored: Array<{ doc: IndexedDoc<T>; score: number }> = [];

  for (const doc of docs) {
    const entry = { doc, score: scoreDoc(doc) };
    if (doc.isMcp) mcpScored.push(entry);
    else nativeScored.push(entry);
  }

  const byScoreThenOrder = (
    a: { doc: IndexedDoc<T>; score: number },
    b: { doc: IndexedDoc<T>; score: number },
  ) => (b.score - a.score) || (a.doc.index - b.doc.index);

  mcpScored.sort(byScoreThenOrder);
  nativeScored.sort(byScoreThenOrder);

  const maxPinnedMcp = Math.min(mcpScored.length, Math.max(4, cap - 4));
  const keptMcp = mcpScored.slice(0, maxPinnedMcp);
  const remainingSlots = Math.max(0, cap - keptMcp.length);
  const keptNative = nativeScored.slice(0, remainingSlots);

  // Preserve original relative ordering for prefix-cache stability across turns
  return [...keptMcp, ...keptNative]
    .sort((a, b) => a.doc.index - b.doc.index)
    .map((x) => x.doc.tool);
}
