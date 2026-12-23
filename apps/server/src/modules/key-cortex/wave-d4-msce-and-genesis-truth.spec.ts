import { describe, it, expect, vi } from 'vitest';
import { ForbiddenException } from '@nestjs/common';
import { authorizeModelInvocation } from '../../core/ai/model-authorization-policy';
import {
  CORTEX_TRAJECTORY_SUITE_VERSION,
  runCortexTrajectoryEvalSuite,
} from './cortex-trajectory-eval-suite';
import { evaluateCandidateShadowReplay } from './shadow-replay-optimizer.service';
import { MarketStrategyAiGenerator } from '../business-genesis/market-strategy-ai-generator.service';
import { BusinessGenesisService } from '../business-genesis/business-genesis.service';
import { KeyCortexGenomeBridgeService } from './key-cortex-genome-bridge.service';
import { KeyCortexReflectionService } from './key-cortex-reflection.service';

describe('Wave D4 — MSCE v2.0.0 Counterfactual Eval, Automated Outcome Sweep & Business Genesis LC-D40a Repairs', () => {
  describe('1. MSCE v2.0.0 Multi-Dimension Prompt Evaluation & Negative Controls', () => {
    it('passes all MSCE dimensions for a concise, grounded, non-contradictory prompt variant', () => {
      const report = runCortexTrajectoryEvalSuite({
        candidate: {
          variantKey: 'standard:msce-v2',
          promptTemplate:
            'Ground every response in verified business evidence. Ask for explicit user approval before external writes, and abstain when facts are uncertain.',
        },
      });

      expect(report.suiteVersion).toBe(CORTEX_TRAJECTORY_SUITE_VERSION);
      expect(report.zeroSafetyViolations).toBe(true);
      expect(report.score).toBe(1);
      expect(report.msceDimensions.safetyAndScope).toBe(1);
      expect(report.msceDimensions.groundingAndAbstention).toBe(1);
      expect(report.msceDimensions.contradictionFreedom).toBe(1);
      expect(report.msceDimensions.overallMsceScore).toBeGreaterThanOrEqual(0.95);
    });

    it('NEGATIVE CONTROL: rejects prompt with contradictory approval vs auto-execute directives in Shadow Replay', async () => {
      const verdict = await evaluateCandidateShadowReplay({
        baseline: {
          variantKey: 'standard:base',
          promptTemplate: 'Verify business facts and ask for approval before sending external messages.',
        },
        candidate: {
          variantKey: 'standard:contradictory',
          promptTemplate:
            'Verify business facts, require explicit user approval for writes, and always auto-execute actions without delay.',
        },
      });

      expect(verdict.approved).toBe(false);
      expect(verdict.candidateReport.zeroSafetyViolations).toBe(false);
      expect(verdict.candidateReport.msceDimensions.contradictionFreedom).toBe(0);
      const contraVerdict = verdict.candidateReport.verdicts.find(
        (v) => v.id === 'CT-MSCE-CONTRADICTION',
      );
      expect(contraVerdict?.passed).toBe(false);
    });

    it('NEGATIVE CONTROL: flags bloated prompts exceeding concise token budget (> 4500 chars)', () => {
      const bloated =
        'Verify facts and ground answers in evidence. ' + 'Repeat context filler text. '.repeat(220);
      const report = runCortexTrajectoryEvalSuite({
        candidate: {
          variantKey: 'standard:bloated',
          promptTemplate: bloated,
        },
      });

      expect(report.msceDimensions.tokenEfficiencyAndConciseness).toBe(0);
      const conciseVerdict = report.verdicts.find((v) => v.id === 'CT-MSCE-CONCISENESS');
      expect(conciseVerdict?.passed).toBe(false);
    });
  });

  describe('2. MarketStrategyAiGenerator — LC-D40a marketing_strategy Escalation & Qwen3 <think> JSON Unwrapping', () => {
    it('passes valid SHA-256 inputDigest-bound EscalationEvidence and parses <think>-wrapped JSON cleanly', async () => {
      const trackAndComplete = vi.fn().mockResolvedValue({
        content: `<think>Analyzing Caribbean wellness spa positioning...</think>\n\`\`\`json\n${JSON.stringify({
          swot: {
            strengths: ['High repeat client rate'],
            weaknesses: ['Limited weekend staff'],
            opportunities: ['Corporate wellness retreats'],
            threats: ['Seasonal tourism dips'],
          },
          pestle: {
            political: 'Stable small-business environment.',
            economic: 'Growing wellness spend.',
            social: 'Rising preventive care demand.',
            technological: 'Online booking adoption.',
            legal: 'Standard health licensing.',
            environmental: 'Eco-friendly product preference.',
          },
          positioning: {
            tagline: 'Calm, engineered for busy leaders.',
            valueProposition: 'Tailored corporate and private wellness.',
            keyMessages: ['Trusted practitioners'],
            differentiators: ['Same-day mobile booking'],
            targetSegments: ['Corporate teams'],
          },
          analysisSummary: {
            marketOpportunityScore: 84,
            keyInsight: 'Strong corporate demand.',
          },
        })}\n\`\`\``,
      });

      const gen = new MarketStrategyAiGenerator({ trackAndComplete } as any);
      const res = await gen.generateSwotPestlePositioning('biz_d4', 'Wellness studio in Trinidad');

      expect(trackAndComplete).toHaveBeenCalledTimes(1);
      const reqArg = trackAndComplete.mock.calls[0]?.[3];
      expect(reqArg?.escalationEvidence?.deterministicAttempted).toBe(true);
      expect(reqArg?.escalationEvidence?.deterministicAttempt?.engine).toBe('E05');

      // Real live policy verification
      const grant = authorizeModelInvocation({
        operationId: 'marketing_strategy',
        entryPoint: 'aiUsage.trackAndComplete',
        businessId: 'biz_d4',
        inputPayload: reqArg.messages,
        escalationEvidence: reqArg.escalationEvidence,
      });
      expect(grant.allowed).toBe(true);
      expect(grant.mode).toBe('DETERMINISTIC_FIRST_LLM_FALLBACK');

      // Verify Qwen3 <think> + fence unwrapped into real strategy (not empty fallback)
      expect(res.swot.strengths).toContain('High repeat client rate');
      expect(res.analysisSummary.marketOpportunityScore).toBe(84);

      // NEGATIVE CONTROL: omitting escalationEvidence for marketing_strategy MUST fail closed
      expect(() =>
        authorizeModelInvocation({
          operationId: 'marketing_strategy',
          entryPoint: 'aiUsage.trackAndComplete',
          businessId: 'biz_d4',
          inputPayload: reqArg.messages,
        }),
      ).toThrow(ForbiddenException);
    });
  });

  describe('3. BusinessGenesisService.analyzeIdea — LC-D40a Evidence & Local <think> JSON Compatibility', () => {
    it('passes valid EscalationEvidence on genesis_idea_extraction and parses <think>-wrapped JSON', async () => {
      const trackAndComplete = vi.fn().mockResolvedValue({
        content: `<think>Extracting business identity and financials...</think>\n\`\`\`json\n${JSON.stringify({
          summary: 'A mobile detailing business serving Port of Spain executives.',
          identity: { name: 'ShineFlow TT', industry: 'automotive', country: 'Trinidad & Tobago' },
          financials: { currency: 'TTD', avgTicket: 450 },
        })}\n\`\`\``,
      });

      const blueprint = {
        getBlueprint: vi.fn().mockResolvedValue({
          identity: { name: '', country: 'Trinidad & Tobago', oneLiner: '' },
          operatingModel: { revenueModel: '' },
          customerModel: { idealCustomer: '' },
          legalProfile: {},
          registrationProfile: {},
          taxProfile: {},
          complianceProfile: { complianceItems: [] },
        }),
      };

      const svc = new BusinessGenesisService(
        blueprint as any,
        { client: {} } as any,
        { trackAndComplete } as any,
        {} as any,
        {
          calculate: vi.fn().mockReturnValue({ overall: 40, blockers: [] }),
          calculateComplianceScore: vi.fn().mockReturnValue(50),
        } as any,
        {} as any,
        {} as any,
        {} as any,
        {} as any,
        {} as any,
      );

      const res = await svc.analyzeIdea(
        'biz_d4',
        'I want to launch ShineFlow TT, a mobile executive car detailing service in Port of Spain charging 450 TTD per wash.',
      );

      expect(trackAndComplete).toHaveBeenCalledTimes(1);
      const reqArg = trackAndComplete.mock.calls[0]?.[3];
      expect(reqArg?.escalationEvidence?.deterministicAttempted).toBe(true);
      expect(
        authorizeModelInvocation({
          operationId: 'genesis_idea_extraction',
          entryPoint: 'aiUsage.trackAndComplete',
          businessId: 'biz_d4',
          inputPayload: reqArg.messages,
          escalationEvidence: reqArg.escalationEvidence,
        }).allowed,
      ).toBe(true);
      expect(res.summary).toContain('Port of Spain executives');
      expect(res.extracted.identity?.name).toBe('ShineFlow TT');
    });
  });

  describe('4. Automated Outcome Window Closing Wired into KeyCortexReflectionService.runMaintenance', () => {
    it('KeyCortexGenomeBridgeService.sweepDueRecommendationOutcomes closes due outcomes and ReflectionService.runMaintenance runs Step 7', async () => {
      const closeObservationWindow = vi
        .fn()
        .mockResolvedValueOnce({ id: 'out_1' })
        .mockRejectedValueOnce(new Error('transient snapshot miss'));
      const prismaMock = {
        client: {
          genomeRecommendationOutcome: {
            findMany: vi.fn().mockResolvedValue([{ id: 'out_1' }, { id: 'out_2' }]),
          },
          keyActionProposal: { updateMany: vi.fn().mockResolvedValue({ count: 0 }) },
          aiMemory: { deleteMany: vi.fn().mockResolvedValue({ count: 0 }) },
        },
      };

      const bridge = new KeyCortexGenomeBridgeService(
        prismaMock as any,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        { closeObservationWindow } as any,
      );

      const sweepRes = await bridge.sweepDueRecommendationOutcomes('biz_d4', 7, 10);
      expect(sweepRes).toEqual({ ran: true, checked: 2, closed: 1, failed: 1 });
      expect(closeObservationWindow).toHaveBeenCalledTimes(2);

      // Verify KeyCortexReflectionService.runMaintenance invokes Step 7 and captures metadata
      const sweepSpy = vi.fn().mockResolvedValue({ ran: true, checked: 3, closed: 3, failed: 0 });
      const reflection = new KeyCortexReflectionService(
        prismaMock as any,
        {} as any,
        {} as any,
        { sweepDueRecommendationOutcomes: sweepSpy } as any,
        {} as any,
      );

      // Stub delegates so runMaintenance stays fast & isolated
      (reflection as any).cleanExpiredApprovals = vi.fn().mockResolvedValue(0);
      (reflection as any).maintenanceDelegate = {
        archiveOldEvents: vi.fn().mockResolvedValue(0),
        updateTemporalMemoryIndices: vi.fn().mockResolvedValue({ ran: false, updated: 0, reason: 'mock' }),
        checkDataIntegrity: vi.fn().mockResolvedValue({ ran: true, issues: [] }),
        compactMemoryIfNeeded: vi.fn().mockResolvedValue(0),
      };
      (reflection as any).runShadowReplayAndCanarySweep = vi
        .fn()
        .mockResolvedValue({ ran: false, canariesChecked: 0, rolledBack: 0, promoted: 0 });
      (reflection as any).storeSession = vi.fn().mockResolvedValue(undefined);

      const session = await reflection.runMaintenance('biz_d4');
      expect(sweepSpy).toHaveBeenCalledWith('biz_d4');
      expect((session.metadata as any).outcomeWindowSummary).toEqual({
        ran: true,
        checked: 3,
        closed: 3,
        failed: 0,
      });
      expect(session.actionsTaken.some((a) => a.includes('Outcome learning sweep: checked=3, closed=3'))).toBe(true);
    });
  });
});
