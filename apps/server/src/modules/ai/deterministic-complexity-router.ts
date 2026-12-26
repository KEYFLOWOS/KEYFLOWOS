/**
 * Deterministic Information-Theoretic Complexity & 3-Tier Sovereign Router (LC-D40a)
 *
 * Replaces heuristic or LLM-based meta-routing with pure O(N) information theory:
 *   1. Normalized Shannon Lexical Entropy H_norm in [0, 1]
 *   2. Logistic Token-Length Saturation sigma((tokens - 90) / 60)
 *   3. Structural Complexity Density (code fences, JSON/SQL/AST symbols, multi-step markers)
 *   4. Domain-Risk Prior (ledger/tax/security/RLS/architecture vs greeting/lookup)
 *
 * Routes each turn in < 0.1 ms with ZERO LLM cost across 3 Sovereign Tiers:
 *   - tier0_edge      (C < 0.28): Phone/Edge 1.5B ($0 local) or gpt-4.1-nano
 *   - tier1_local_gpu (0.28 <= C < 0.72): Laptop GPU 8B/14B ($0 local) or gpt-4.1-mini / claude-haiku-4-5
 *   - tier2_frontier  (C >= 0.72): Multi-step architecture/financial frontier (gpt-4.1 / claude-sonnet-4-6 / gemini-2.5-pro)
 */

export type SovereignTier = 'tier0_edge' | 'tier1_local_gpu' | 'tier2_frontier';

export interface SovereignTierBadge {
  tier: 'local-phone' | 'local-gpu' | 'cloud';
  label: string;
  zeroCostLocal: boolean;
}

export interface ComplexityRoutingDecision {
  complexityScore: number;
  shannonEntropy: number;
  estimatedTokens: number;
  structuralDensity: number;
  domainRiskBoost: number;
  tier: SovereignTier;
  recommendedLocalModel: string;
  recommendedCloudModel: { provider: 'openai' | 'anthropic' | 'google'; model: string };
}

const HIGH_RISK_DOMAIN_PATTERNS = [
  /\b(migration|rls|row[- ]level|prisma|schema|cryptograph|encrypt|oauth|jwt|csrf|ssrf|xss|codeql)\b/i,
  /\b(double[- ]entry|reconcil|trial balance|general ledger|vat|tax return|payroll|audit trail)\b/i,
  /\b(architect|refactor|decompose|distributed|deadlock|race condition|invariant|constitution)\b/i,
];

const MULTI_STEP_MARKERS = [
  /\b(first|second|third|then|after that|finally|step \d+|compare|trade[- ]?off|end[- ]to[- ]end|root cause)\b/gi,
  /```[\s\S]*?```/g,
  /(?:apps|packages|scripts)\/[a-z0-9._/-]+/gi,
];

const CODING_INTENT_PATTERN =
  /\b(typescript|nestjs|vitest|prisma|sql|refactor|bug|stack trace|compile|tsc|endpoint|controller|service\.ts|spec\.ts|pull request|git|diff|patch)\b/i;

/**
 * Compute normalized Shannon entropy H / log2(|V|) over whitespace/word tokens.
 * Returns 0 for empty or single-unique-token input, up to 1.0 for maximally diverse vocabulary.
 */
export function computeNormalizedShannonEntropy(text: string): number {
  const tokens = text
    .toLowerCase()
    .split(/[^a-z0-9_]+/)
    .filter((t) => t.length > 1);
  if (tokens.length <= 1) return 0;

  const counts = new Map<string, number>();
  for (const tok of tokens) {
    counts.set(tok, (counts.get(tok) ?? 0) + 1);
  }
  const vocabSize = counts.size;
  if (vocabSize <= 1) return 0;

  let entropy = 0;
  const n = tokens.length;
  for (const count of counts.values()) {
    const p = count / n;
    entropy -= p * Math.log2(p);
  }
  const maxEntropy = Math.log2(vocabSize);
  return maxEntropy > 0 ? Math.min(1, Math.max(0, entropy / maxEntropy)) : 0;
}

/**
 * Deterministically score prompt complexity and select the optimal Sovereign Tier.
 */
export function routeByDeterministicComplexity(
  promptText: string,
  options?: { toolCount?: number; historyLength?: number },
): ComplexityRoutingDecision {
  const clean = (promptText ?? '').trim();
  const estimatedTokens = Math.max(1, Math.ceil(clean.length / 4));
  const shannonEntropy = computeNormalizedShannonEntropy(clean);

  // Smooth logistic curve centered at ~40 tokens (short greetings stay <0.25; multi-entity ops cross into tier1)
  const lengthScore = 1 / (1 + Math.exp(-(estimatedTokens - 40) / 35));

  let markerHits = 0;
  for (const re of MULTI_STEP_MARKERS) {
    const matches = clean.match(re);
    if (matches) markerHits += matches.length;
  }
  const structuralDensity = Math.min(1, markerHits / 4);

  let domainHits = 0;
  for (const re of HIGH_RISK_DOMAIN_PATTERNS) {
    if (re.test(clean)) domainHits++;
  }
  const domainRiskBoost = Math.min(0.35, domainHits * 0.16);

  const historyBoost = Math.min(0.08, Math.max(0, ((options?.historyLength ?? 0) - 6) * 0.01));
  const toolBoost = (options?.toolCount ?? 0) >= 8 ? 0.06 : 0;

  // Weighted convex combination bounded strictly to [0, 1]
  const rawScore =
    0.20 * shannonEntropy +
    0.32 * lengthScore +
    0.26 * structuralDensity +
    domainRiskBoost +
    historyBoost +
    toolBoost;
  const complexityScore = Math.round(Math.min(1, Math.max(0, rawScore)) * 1000) / 1000;

  const isCoding = CODING_INTENT_PATTERN.test(clean);

  let tier: SovereignTier;
  let recommendedLocalModel: string;
  let recommendedCloudModel: { provider: 'openai' | 'anthropic' | 'google'; model: string };

  if (complexityScore < 0.28 && domainHits === 0 && !isCoding) {
    tier = 'tier0_edge';
    recommendedLocalModel = 'qwen2.5-1.5b-q4';
    recommendedCloudModel = { provider: 'openai', model: 'gpt-4.1-nano' };
  } else if (complexityScore < 0.72) {
    tier = 'tier1_local_gpu';
    recommendedLocalModel = isCoding ? 'qwen2.5-coder-14b-q4' : 'qwen3-8b-q4';
    recommendedCloudModel = { provider: 'openai', model: 'gpt-4.1-mini' };
  } else {
    tier = 'tier2_frontier';
    recommendedLocalModel = isCoding ? 'qwen2.5-coder-14b-q4' : 'qwen2.5-14b-q4';
    recommendedCloudModel = isCoding
      ? { provider: 'anthropic', model: 'claude-sonnet-4-6' }
      : { provider: 'openai', model: 'gpt-4.1' };
  }

  return {
    complexityScore,
    shannonEntropy: Math.round(shannonEntropy * 1000) / 1000,
    estimatedTokens,
    structuralDensity: Math.round(structuralDensity * 1000) / 1000,
    domainRiskBoost: Math.round(domainRiskBoost * 1000) / 1000,
    tier,
    recommendedLocalModel,
    recommendedCloudModel,
  };
}

/**
 * Classify an active provider/model/baseUrl tuple into a human-readable Sovereign Tier badge.
 */
export function classifyActiveProviderTier(
  provider: string,
  model: string,
  baseUrl?: string,
): SovereignTierBadge {
  const m = (model ?? '').toLowerCase();
  const p = (provider ?? '').toLowerCase();
  const isLoopback = Boolean(baseUrl && /^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])(?::\d+)?/i.test(baseUrl.trim()));

  if (m.includes('1.5b') || m.includes('phone')) {
    return { tier: 'local-phone', label: 'Phone Edge · $0', zeroCostLocal: true };
  }
  if (p === 'native' || p === 'ollama' || isLoopback || m.includes('qwen') || m.includes('key-mesh')) {
    return { tier: 'local-gpu', label: 'Local GPU · $0', zeroCostLocal: true };
  }
  return { tier: 'cloud', label: `Cloud · ${model || provider}`, zeroCostLocal: false };
}
