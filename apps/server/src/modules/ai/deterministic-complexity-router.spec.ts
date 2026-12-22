import { describe, expect, it } from 'vitest';
import {
  classifyActiveProviderTier,
  computeNormalizedShannonEntropy,
  routeByDeterministicComplexity,
} from './deterministic-complexity-router';

describe('deterministic-complexity-router (Shannon Entropy + 3-Tier Sovereign Cascade)', () => {
  it('computes normalized Shannon entropy accurately across degenerate and diverse prompts', () => {
    expect(computeNormalizedShannonEntropy('')).toBe(0);
    expect(computeNormalizedShannonEntropy('hello hello hello')).toBe(0);
    const diverse = computeNormalizedShannonEntropy('reconcile invoices ledger taxes payments contacts bookings');
    expect(diverse).toBeGreaterThan(0.95);
    expect(diverse).toBeLessThanOrEqual(1);
  });

  it('routes short greetings/lookups to tier0_edge ($0 phone 1.5B / gpt-4.1-nano)', () => {
    const decision = routeByDeterministicComplexity('hi');
    expect(decision.tier).toBe('tier0_edge');
    expect(decision.recommendedLocalModel).toBe('qwen2.5-1.5b-q4');
    expect(decision.recommendedCloudModel.model).toBe('gpt-4.1-nano');
  });

  it('routes standard coding/ops requests to tier1_local_gpu (qwen2.5-coder-14b-q4 / qwen3-8b-q4)', () => {
    const coding = routeByDeterministicComplexity('Fix the TypeScript bug in controller.ts and run vitest');
    expect(coding.tier).toBe('tier1_local_gpu');
    expect(coding.recommendedLocalModel).toBe('qwen2.5-coder-14b-q4');

    const ops = routeByDeterministicComplexity('Summarize today unpaid invoices and list the top 5 pending bookings for our team review');
    expect(ops.tier).toBe('tier1_local_gpu');
    expect(ops.recommendedLocalModel).toBe('qwen3-8b-q4');
  });

  it('escalates high-risk multi-step architecture/financial tasks to tier2_frontier', () => {
    const heavy = routeByDeterministicComplexity(
      `First, audit the double-entry general ledger reconciliation and Prisma row-level security migration in apps/server/src/modules/finance/posting.service.ts and packages/db/prisma/schema.prisma.
Second, compare distributed deadlock trade-offs across tax return payroll audit trail invariants and produce a root cause patch:
\`\`\`ts
export async function reconcileLedger() { /* ... */ }
\`\`\`
Finally verify every Constitution invariant end-to-end.`,
      { toolCount: 16, historyLength: 12 },
    );
    expect(heavy.tier).toBe('tier2_frontier');
    expect(heavy.complexityScore).toBeGreaterThanOrEqual(0.72);
    expect(heavy.recommendedCloudModel.model).toBe('claude-sonnet-4-6');
  });

  it('classifyActiveProviderTier identifies Phone Edge, Local GPU, and Cloud Frontier accurately', () => {
    expect(classifyActiveProviderTier('openai', 'qwen2.5-1.5b-q4', 'http://127.0.0.1:4747/v1')).toEqual({
      tier: 'local-phone',
      label: 'Phone Edge · $0',
      zeroCostLocal: true,
    });
    expect(classifyActiveProviderTier('openai', 'qwen3-8b-q4', 'http://127.0.0.1:4747/v1')).toEqual({
      tier: 'local-gpu',
      label: 'Local GPU · $0',
      zeroCostLocal: true,
    });
    expect(classifyActiveProviderTier('openai', 'gpt-4.1', 'https://api.openai.com/v1')).toEqual({
      tier: 'cloud',
      label: 'Cloud · gpt-4.1',
      zeroCostLocal: false,
    });
  });
});
