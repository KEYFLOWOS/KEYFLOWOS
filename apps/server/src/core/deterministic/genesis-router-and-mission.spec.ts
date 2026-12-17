import { describe, it, expect, vi } from 'vitest';
import { ForbiddenException } from '@nestjs/common';
import {
  GENESIS_MISSION_STATE_MACHINE,
  decomposeMissionDag,
  evaluateGenesisMechanismGate,
} from '@keyflow/shared';
import { GenesisCognitiveRouterService } from './genesis-cognitive-router.service';

describe('KEY-GENESIS-001 (KG-04 & KG-05): Deterministic-First Router, E01 Machine & DAG Decomposition', () => {
  describe('KG-04: Deterministic-First Cognitive Router (LC-D40a)', () => {
    const router = new GenesisCognitiveRouterService();

    it('resolves deterministically without calling LLM gateway when deterministic pass succeeds', async () => {
      const completeSpy = vi.fn();
      const res = await router.execute({
        operationId: 'genesis_patch_synthesis',
        deterministicSolve: async () => ({ resolved: true, value: { patch: 'deterministic-fix' } }),
        llmFallback: {
          gateway: { complete: completeSpy },
          prompt: 'unused',
          justification: 'Deterministic rules could not resolve patch synthesis after static analysis',
          parseOutput: (raw) => ({ patch: raw }),
          budget: {
            escalationsUsed: 0,
            maxEscalations: 2,
            tokensUsed: 0,
            maxTokens: 10_000,
            spendUsdCentsUsed: 0,
            maxSpendUsdCents: 100,
          },
        },
      });

      expect(res.resolved).toBe(true);
      expect(res.value).toEqual({ patch: 'deterministic-fix' });
      expect(res.receipt.llmEscalated).toBe(false);
      expect(completeSpy).not.toHaveBeenCalled();
    });

    it('negative control: unconditionally refuses LLM escalation for DETERMINISTIC_ONLY genesis operations', async () => {
      const completeSpy = vi.fn();
      await expect(
        router.execute({
          operationId: 'genesis_constitutional_bind',
          deterministicSolve: async () => ({ resolved: false, value: null }),
          llmFallback: {
            gateway: { complete: completeSpy },
            prompt: 'bind clauses',
            justification: 'Very long justification attempting to bypass LC-D40a deterministic-only constitutional binding',
            parseOutput: (raw) => raw,
            budget: {
              escalationsUsed: 0,
              maxEscalations: 2,
              tokensUsed: 0,
              maxTokens: 10_000,
              spendUsdCentsUsed: 0,
              maxSpendUsdCents: 100,
            },
          },
        }),
      ).rejects.toThrow(ForbiddenException);
      expect(completeSpy).not.toHaveBeenCalled();
    });

    it('negative control: halts LLM escalation fail-closed when mission budget ceiling is exhausted', async () => {
      const completeSpy = vi.fn();
      await expect(
        router.execute({
          operationId: 'genesis_root_cause_hypothesis',
          deterministicSolve: async () => ({ resolved: false, value: null }),
          llmFallback: {
            gateway: { complete: completeSpy },
            prompt: 'diagnose',
            justification: 'Deterministic graph traversal found 3 ambiguous root causes requiring semantic disambiguation',
            parseOutput: (raw) => raw,
            budget: {
              escalationsUsed: 2,
              maxEscalations: 2,
              tokensUsed: 9000,
              maxTokens: 10_000,
              spendUsdCentsUsed: 50,
              maxSpendUsdCents: 100,
            },
          },
        }),
      ).rejects.toThrow(ForbiddenException);
      expect(completeSpy).not.toHaveBeenCalled();
    });

    it('escalates through governed gateway port only when deterministic fails, justification is valid, and budget holds', async () => {
      const completeSpy = vi.fn().mockResolvedValue({
        output: 'governed-hypothesis',
        tokensUsed: 420,
        spendUsdCents: 2,
        model: 'gpt-governed',
      });
      const res = await router.execute({
        operationId: 'genesis_root_cause_hypothesis',
        deterministicSolve: async () => ({ resolved: false, value: null }),
        llmFallback: {
          gateway: { complete: completeSpy },
          prompt: 'disambiguate',
          justification: 'Deterministic AST blast-radius returned 3 equal-rank suspects; semantic code reading required',
          parseOutput: (raw) => ({ hypothesis: raw }),
          budget: {
            escalationsUsed: 0,
            maxEscalations: 2,
            tokensUsed: 0,
            maxTokens: 10_000,
            spendUsdCentsUsed: 0,
            maxSpendUsdCents: 100,
          },
        },
      });

      expect(res.resolved).toBe(true);
      expect(res.value).toEqual({ hypothesis: 'governed-hypothesis' });
      expect(res.receipt.llmEscalated).toBe(true);
      expect(res.receipt.chosenMechanism).toBe('MECH:M11_GOVERNED_GATEWAY');
      expect(completeSpy).toHaveBeenCalledTimes(1);
    });

    it('rejects unknown genesis operations fail-closed', () => {
      const res = evaluateGenesisMechanismGate({
        operationId: 'unregistered_op',
        deterministicAttempted: true,
        deterministicResolved: false,
        requestLlmEscalation: false,
      });
      expect(res.allowed).toBe(false);
      expect(res.receipt.deniedCode).toBe('UNKNOWN_GENESIS_OPERATION');
    });
  });

  describe('KG-05: E01 Mission State Machine & Acyclic DAG Decomposition', () => {
    it('blocks illegal state skip (IMPLEMENTING -> MERGED) and blocks READY_TO_MERGE without independent review', () => {
      const skip = GENESIS_MISSION_STATE_MACHINE.transition('IMPLEMENTING', 'RECORD_MERGED', {
        proofPassed: true,
        independentReviewConfirmed: true,
      });
      expect(skip.allowed).toBe(false);
      expect(skip.code).toBe('ILLEGAL_TRANSITION');

      const noReview = GENESIS_MISSION_STATE_MACHINE.transition('PROVING', 'MARK_READY_TO_MERGE', {
        proofPassed: true,
        independentReviewConfirmed: false,
        hasUnresolvedConflicts: false,
      });
      expect(noReview.allowed).toBe(false);
      expect(noReview.code).toBe('GUARD_FAILED');

      const withConflict = GENESIS_MISSION_STATE_MACHINE.transition('PROVING', 'MARK_READY_TO_MERGE', {
        proofPassed: true,
        independentReviewConfirmed: true,
        hasUnresolvedConflicts: true,
      });
      expect(withConflict.allowed).toBe(false);

      const allowed = GENESIS_MISSION_STATE_MACHINE.transition('PROVING', 'MARK_READY_TO_MERGE', {
        proofPassed: true,
        independentReviewConfirmed: true,
        hasUnresolvedConflicts: false,
        touchesForbiddenBoundary: false,
      });
      expect(allowed.allowed).toBe(true);
      expect(allowed.to).toBe('READY_TO_MERGE');
    });

    it('topologically orders valid packet DAGs and rejects dependency cycles', () => {
      const ok = decomposeMissionDag([
        { packetId: 'KG-03', dependsOn: ['KG-02'] },
        { packetId: 'KG-01', dependsOn: [] },
        { packetId: 'KG-02', dependsOn: ['KG-01'] },
      ]);
      expect(ok.valid).toBe(true);
      expect(ok.orderedPacketIds).toEqual(['KG-01', 'KG-02', 'KG-03']);

      const cycle = decomposeMissionDag([
        { packetId: 'A', dependsOn: ['B'] },
        { packetId: 'B', dependsOn: ['A'] },
      ]);
      expect(cycle.valid).toBe(false);
      expect(cycle.errors.some((e) => e.includes('cycle'))).toBe(true);
    });
  });
});
