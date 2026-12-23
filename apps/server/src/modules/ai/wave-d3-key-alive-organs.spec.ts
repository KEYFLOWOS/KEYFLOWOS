import { describe, it, expect, vi } from 'vitest';
import { ForbiddenException } from '@nestjs/common';
import {
  formatSkillsVaultSummary,
  loadSkillsVault,
  matchSkillsForQuery,
  resetSkillsVaultCacheForTests,
} from '../../core/ai/skills-vault.loader';
import { authorizeModelInvocation } from '../../core/ai/model-authorization-policy';
import {
  loadKeyOperationalPulseBlock,
  loadLearnedPreferencesBlock,
} from '../key-cortex/learned-preferences-prompt';
import { IntentParserService } from './intent-parser.service';
import { PlannerService, topologicallyOrderPlanSteps, type PlanStep } from './planner.service';
import { KeyCortexOperationalSelfModelService } from '../key-cortex/key-cortex-operational-self-model.service';
import { GenomeRecommendationOutcomeService } from '../business-genome/key-genome/genome-recommendation-outcome.service';

describe('Wave D3 — Bringing KEY to Life: Skills Vault, Operational Pulse, E01/E08 Agentic Planning & Outcome Learning', () => {
  describe('1. Runtime .agents/skills Vault Loader & Deterministic Matcher', () => {
    it('loads real repository skills from .agents/skills and matches relevant skills deterministically at 0 LLM cost', () => {
      resetSkillsVaultCacheForTests();
      const vault = loadSkillsVault();
      expect(vault.length).toBeGreaterThanOrEqual(10);
      expect(vault.some((s) => s.name === 'codebase-architect')).toBe(true);

      const matched = matchSkillsForQuery('review postgres schema and database query performance', 3);
      expect(matched.length).toBeGreaterThanOrEqual(1);
      expect(matched.some((s) => s.name === 'supabase-postgres-best-practices')).toBe(true);

      const summary = formatSkillsVaultSummary();
      expect(summary).toContain(`Installed skills vault (${vault.length}):`);
    });

    it('gracefully returns empty array when override directory does not exist', () => {
      resetSkillsVaultCacheForTests();
      expect(loadSkillsVault('/nonexistent/path/that/does/not/exist')).toEqual([]);
      expect(matchSkillsForQuery('postgres', 3, '/nonexistent/path/that/does/not/exist')).toEqual([]);
    });
  });

  describe('2. Live KEY Operational Pulse (Goals + Pending Approvals Count + Skills Vault)', () => {
    it('renders active goals, pending approval count, and skills vault in loadLearnedPreferencesBlock without leaking financial details', async () => {
      const prismaMock = {
        valueConstraint: {
          findMany: vi.fn().mockResolvedValue([
            {
              valueKey: 'currency_default:TTD',
              weight: 0.9,
              evidenceCount: 3,
              source: 'compounding_approved',
              examples: ['Always quote in TTD.'],
            },
          ]),
        },
        aiGoal: {
          findMany: vi.fn().mockResolvedValue([
            { title: 'Grow recurring retainers to 20 clients', priority: 10 },
            { title: 'Cut invoice collection time under 7 days', priority: 8 },
          ]),
        },
        keyActionProposal: {
          count: vi.fn().mockResolvedValue(3),
        },
      };

      const full = await loadLearnedPreferencesBlock(prismaMock, 'biz_d3');
      expect(full).toContain('Always quote in TTD.');
      expect(full).toContain('=== KEY LIVE OPERATIONAL PULSE ===');
      expect(full).toContain('Grow recurring retainers to 20 clients');
      expect(full).toContain('Pending action approvals awaiting review: 3');
      expect(full).toContain('Installed skills vault (');

      // Direct pulse helper returns empty on missing businessId
      expect(await loadKeyOperationalPulseBlock(prismaMock, null)).toBe('');
    });
  });

  describe('3. IntentParserService — E01 Deterministic Fast-Path & Real LC-D40a EscalationEvidence', () => {
    function makeIntentParser() {
      const trackAndComplete = vi.fn().mockResolvedValue({
        toolCalls: [
          {
            function: {
              name: 'parse_intent',
              arguments: JSON.stringify({
                objective: 'Send invoice to Maria for TTD 500',
                urgency: 'normal',
                scope: ['commerce'],
                modules: ['commerce'],
                missingInfo: [],
                actionCandidates: [
                  { toolName: 'commerce_create_invoice', description: 'Create invoice', confidence: 0.95, riskTier: 2 },
                ],
                clarificationNeeded: false,
              }),
            },
          },
        ],
      });
      const svc = new IntentParserService(
        {
          getSnapshot: vi.fn().mockResolvedValue({ business: { name: 'KeyFlow Studio' } }),
          buildContextString: vi.fn().mockReturnValue('Business: KeyFlow Studio'),
        } as any,
        {
          buildContextBlock: vi.fn().mockResolvedValue({}),
          buildPromptSection: vi.fn().mockReturnValue(''),
        } as any,
        { trackAndComplete } as any,
      );
      return { svc, trackAndComplete };
    }

    it('resolves unambiguous zero-arg read-only intents deterministically via E01 with 0 LLM calls', async () => {
      const { svc, trackAndComplete } = makeIntentParser();
      const parsed = await svc.parse('biz_d3', 'Show my business summary');

      expect(trackAndComplete).not.toHaveBeenCalled();
      expect(parsed.actionCandidates).toHaveLength(1);
      expect(parsed.actionCandidates[0].toolName).toBe('fetch_business_summary');
      expect(parsed.clarificationNeeded).toBe(false);
    });

    it('passes valid SHA-256 inputDigest-bound EscalationEvidence to live authorizeModelInvocation on parameterized NLU requests', async () => {
      const { svc, trackAndComplete } = makeIntentParser();
      await svc.parse('biz_d3', 'Send an invoice to Maria for TTD 500');

      expect(trackAndComplete).toHaveBeenCalledTimes(1);
      const reqArg = trackAndComplete.mock.calls[0]?.[3];
      expect(reqArg?.escalationEvidence?.deterministicAttempted).toBe(true);
      expect(reqArg?.escalationEvidence?.deterministicAttempt?.engine).toBe('E01');

      const grant = authorizeModelInvocation({
        operationId: 'intent_parse',
        entryPoint: 'aiUsage.trackAndComplete',
        businessId: 'biz_d3',
        inputPayload: reqArg.messages,
        escalationEvidence: reqArg.escalationEvidence,
      });
      expect(grant.allowed).toBe(true);
      expect(grant.mode).toBe('DETERMINISTIC_FIRST_LLM_FALLBACK');

      // NEGATIVE CONTROL: omitting escalationEvidence for intent_parse MUST fail closed (HTTP 403)
      expect(() =>
        authorizeModelInvocation({
          operationId: 'intent_parse',
          entryPoint: 'aiUsage.trackAndComplete',
          businessId: 'biz_d3',
          inputPayload: reqArg.messages,
        }),
      ).toThrow(ForbiddenException);
    });
  });

  describe('4. PlannerService — E08 Kahn Topological DAG Safety, 0-LLM Plan Fast-Path & Replan Event Listener', () => {
    it('topologicallyOrderPlanSteps orders prerequisites first and safely breaks circular dependencies', () => {
      const steps: PlanStep[] = [
        { order: 2, toolName: 'crm_add_note', module: 'crm', action: 'Note', description: '', riskTier: 1, requiresApproval: false, dependsOnOrders: [1], inputPayload: null, expectedBenefit: null },
        { order: 1, toolName: 'crm_list_contacts', module: 'crm', action: 'List', description: '', riskTier: 1, requiresApproval: false, dependsOnOrders: [], inputPayload: null, expectedBenefit: null },
      ];
      const clean = topologicallyOrderPlanSteps(steps);
      expect(clean.cycleDetected).toBe(false);
      expect(clean.ordered.map((s) => s.order)).toEqual([1, 2]);

      // Cycle negative case: 1 -> 2 -> 1 must not hang and must emit acyclic deps
      const cyclic: PlanStep[] = [
        { order: 1, toolName: 'crm_list_contacts', module: 'crm', action: 'A', description: '', riskTier: 1, requiresApproval: false, dependsOnOrders: [2], inputPayload: null, expectedBenefit: null },
        { order: 2, toolName: 'crm_add_note', module: 'crm', action: 'B', description: '', riskTier: 1, requiresApproval: false, dependsOnOrders: [1], inputPayload: null, expectedBenefit: null },
      ];
      const broken = topologicallyOrderPlanSteps(cyclic);
      expect(broken.cycleDetected).toBe(true);
      expect(broken.ordered).toHaveLength(2);
      // First step placed cannot depend on later steps
      expect(broken.ordered[0].dependsOnOrders).toEqual([]);
    });

    it('createPlan assembles verified high-confidence candidates deterministically at 0 LLM calls and handles plan.replan_required durably', async () => {
      const callAi = vi.fn();
      const memoryUpsert = vi.fn().mockResolvedValue({ id: 'mem_replan' });
      const createdPlanHolder: { value: any } = { value: null };
      const aiPlanCreate = vi.fn().mockImplementation(async (args: any) => {
        createdPlanHolder.value = {
          id: 'plan_d3',
          ...args.data,
          startedAt: null,
          completedAt: null,
          createdAt: new Date(),
          steps: args.data.steps.create.map((s: any, i: number) => ({
            id: `step_${i + 1}`,
            ...s,
          })),
        };
        return createdPlanHolder.value;
      });
      const aiPlanFindUnique = vi.fn().mockImplementation(async () => createdPlanHolder.value);
      const aiPlanStepUpdate = vi.fn().mockResolvedValue({});

      const svc = new PlannerService(
        { client: { aiPlan: { create: aiPlanCreate, findUnique: aiPlanFindUnique }, aiPlanStep: { update: aiPlanStepUpdate } } } as any,
        { callAi } as any,
        { getSnapshot: vi.fn(), buildContextString: vi.fn() } as any,
        { getToolTier: vi.fn().mockReturnValue(1) } as any,
        { buildContextBlock: vi.fn(), buildPromptSection: vi.fn(), upsert: memoryUpsert } as any,
        { getBlueprintContext: vi.fn() } as any,
      );

      const plan = await svc.createPlan('biz_d3', {
        objective: 'Check business summary and due obligations',
        urgency: 'normal',
        scope: ['command'],
        modules: ['command'],
        missingInfo: [],
        actionCandidates: [
          { toolName: 'fetch_business_summary', description: 'Get summary', confidence: 0.96, riskTier: 1 },
          { toolName: 'command_list_due_obligations', description: 'List due obligations', confidence: 0.92, riskTier: 1 },
        ],
        clarificationNeeded: false,
        rawInput: 'Check business summary and due obligations',
      });

      expect(callAi).not.toHaveBeenCalled();
      expect(plan.steps).toHaveLength(2);
      expect(plan.steps.map((s) => s.toolName)).toEqual([
        'fetch_business_summary',
        'command_list_due_obligations',
      ]);

      // Test @OnEvent('plan.replan_required') handler
      await svc.handlePlanReplanRequired({
        planId: 'plan_d3',
        businessId: 'biz_d3',
        reason: 'Missing target contact id on step 2',
      });
      expect(memoryUpsert).toHaveBeenCalledWith(
        'biz_d3',
        expect.objectContaining({
          category: 'patterns',
          key: 'replan:plan_d3',
          source: 'feedback_loop',
        }),
      );
    });
  });

  describe('5. KeyCortexOperationalSelfModelService.renderCompactSummary & GenomeRecommendationOutcomeService.closeDueObservationWindows', () => {
    it('renderCompactSummary includes capability count, goals, metacognition, and matched skills', async () => {
      const svc = new KeyCortexOperationalSelfModelService(
        {
          client: {
            aiGoal: {
              findMany: vi.fn().mockResolvedValue([
                { id: 'g1', title: 'Automate follow-ups', status: 'ACTIVE', priority: 5, targetDate: null },
              ]),
            },
            keyActionProposal: { findMany: vi.fn().mockResolvedValue([]) },
          },
        } as any,
        {
          list: vi.fn().mockReturnValue([
            { name: 'crm_list_contacts', ownerModule: 'crm', family: 'READ', riskTier: 1 },
          ]),
          stats: vi.fn().mockReturnValue({ total: 42, byOwner: {}, byFamily: {}, byRiskTier: {} }),
        } as any,
        {
          buildSelfModel: vi.fn().mockResolvedValue({
            recommendationAccuracy: 0.85,
            actionSuccessRate: 0.94,
            userApprovalRate: 0.88,
            predictionAccuracy: 0.8,
            knowledgeGaps: [],
            dataGaps: [],
          }),
        } as any,
      );

      const summary = await svc.renderCompactSummary('biz_d3', 'user_1', 'optimize postgres query');
      expect(summary).toContain('KEY Self-Model: 42 registered capabilities');
      expect(summary).toContain('Automate follow-ups');
      expect(summary).toContain('actionSuccess=94%');
      expect(summary).toContain('supabase-postgres-best-practices');
    });

    it('closeDueObservationWindows closes mature accepted/applied outcomes and counts partial failures safely', async () => {
      const findMany = vi.fn().mockResolvedValue([{ id: 'out_1' }, { id: 'out_2' }]);
      const svc = new GenomeRecommendationOutcomeService(
        { client: { genomeRecommendationOutcome: { findMany } } } as any,
        {} as any,
        {} as any,
      );
      const closeSpy = vi
        .spyOn(svc, 'closeObservationWindow')
        .mockResolvedValueOnce({ id: 'out_1' } as any)
        .mockRejectedValueOnce(new Error('snapshot unavailable'));

      const res = await svc.closeDueObservationWindows('biz_d3', 7, 10);
      expect(closeSpy).toHaveBeenCalledTimes(2);
      expect(res).toEqual({ checked: 2, closed: 1, failed: 1 });
    });
  });
});
