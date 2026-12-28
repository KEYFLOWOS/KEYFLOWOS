import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { ForbiddenException } from '@nestjs/common';
import {
  analyzeDeterministicToolFailure,
  extractDeterministicGenomeCandidates,
  runDeterministicFirstWithFallback,
} from '../../core/ai/deterministic-escalation.helper';
import { authorizeModelInvocation } from '../../core/ai/model-authorization-policy';
import { AiMemoryService } from './ai-memory.service';
import { ConversationGenomeExtractorService } from './conversation-genome-extractor.service';
import { FeedbackLoopService } from './feedback-loop.service';
import { WORKFLOW_TEMPLATES } from './workflow-template.service';
import { getToolByName } from './flow-tool-registry';
import { KnowledgeIngestionService } from '../key-cortex/knowledge-ingestion.service';
import { KeyCortexActionsService } from '../key-cortex/key-cortex-actions.service';

describe('Wave D1 — Durable Memory, Self-Learning Loops & LC-D40a Escalation Proofs', () => {
  describe('1. LC-D40a / U05-R1 Deterministic-First Helper & Policy Negative Control', () => {
    it('resolves explicit structured genome facts deterministically with 0 LLM calls', async () => {
      const llmFallback = vi.fn();
      const result = await runDeterministicFirstWithFallback({
        operationId: 'genome_extraction',
        enginesEvaluated: ['E07'],
        reasonCode: 'unstructured_natural_language',
        inputPayload: { userText: 'We charge in TTD and have a team of 12 staff.' },
        deterministicSolve: () =>
          extractDeterministicGenomeCandidates('We charge in TTD and have a team of 12 staff.'),
        llmFallback,
      });

      expect(result.source).toBe('deterministic');
      expect(result.engine).toBe('E07');
      expect(llmFallback).not.toHaveBeenCalled();
      expect(result.value).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ field: 'primaryCurrency', value: 'TTD' }),
          expect.objectContaining({ field: 'headcount', value: 12 }),
        ]),
      );
    });

    it('emits SHA-256 input-bound EscalationEvidence that passes live authorizeModelInvocation', async () => {
      const inputPayload = {
        userText: 'We want to expand into luxury corporate wellness retreats next quarter while cutting churn.',
      };
      let capturedGrant: ReturnType<typeof authorizeModelInvocation> | undefined;

      const result = await runDeterministicFirstWithFallback({
        operationId: 'genome_extraction',
        enginesEvaluated: ['E07'],
        reasonCode: 'unstructured_natural_language',
        inputPayload,
        deterministicSolve: () => extractDeterministicGenomeCandidates(inputPayload.userText),
        llmFallback: async (evidence) => {
          capturedGrant = authorizeModelInvocation({
            operationId: 'genome_extraction',
            entryPoint: 'aiUsage.trackAndComplete',
            businessId: 'biz_wave_d1',
            inputPayload,
            escalationEvidence: evidence,
          });
          // NEGATIVE CONTROL: binding evidence to a tampered payload must fail closed!
          expect(() =>
            authorizeModelInvocation({
              operationId: 'genome_extraction',
              entryPoint: 'aiUsage.trackAndComplete',
              businessId: 'biz_wave_d1',
              inputPayload: { userText: 'TAMPERED_PAYLOAD' },
              escalationEvidence: evidence,
            }),
          ).toThrow(ForbiddenException);
          return [{ section: 'STRATEGY', domain: 'growth', field: 'focus', value: 'wellness' }];
        },
      });

      expect(result.source).toBe('llm_fallback');
      expect(capturedGrant?.allowed).toBe(true);
      expect(capturedGrant?.mode).toBe('DETERMINISTIC_FIRST_LLM_FALLBACK');
      expect(capturedGrant?.escalationEvidenceHash).toMatch(/^[0-9a-f]{64}$/);
      expect(result.escalationEvidence?.deterministicAttempt?.engine).toBe('E07');
      expect(result.escalationEvidence?.deterministicAttempt?.outcome).toBe('unstructured_input');
      expect(result.escalationEvidence?.inputDigest).toMatch(/^[0-9a-f]{64}$/);
    });

    it('NEGATIVE CONTROL: authorizeModelInvocation rejects genome_extraction with HTTP 403 when escalationEvidence is omitted', () => {
      expect(() =>
        authorizeModelInvocation({
          operationId: 'genome_extraction',
          entryPoint: 'aiUsage.trackAndComplete',
          businessId: 'biz_wave_d1',
          inputPayload: 'sample unstructured conversation turn',
        }),
      ).toThrow(ForbiddenException);
    });

    it('classifies known deterministic tool failure modes (403, 404, 429, 400) without LLM and escalates 500', () => {
      const auth = analyzeDeterministicToolFailure('crm_create_contact', '403 Forbidden: missing scope');
      expect(auth.resolved).toBe(true);
      if (auth.resolved) expect(auth.value.recommendedAction).toBe('escalate');

      const notFound = analyzeDeterministicToolFailure('commerce_send_invoice', '404 Invoice not found');
      expect(notFound.resolved).toBe(true);
      if (notFound.resolved) expect(notFound.value.recommendedAction).toBe('replan');

      const rateLimit = analyzeDeterministicToolFailure('comms_send_email', '429 Too Many Requests');
      expect(rateLimit.resolved).toBe(true);
      if (rateLimit.resolved) expect(rateLimit.value.recommendedAction).toBe('retry');

      const ambiguous = analyzeDeterministicToolFailure('web_fetch', 'HTTP 500 Internal Server Error');
      expect(ambiguous.resolved).toBe(false);
      if (!ambiguous.resolved) {
        expect(ambiguous.engine).toBe('E09');
        expect(ambiguous.outcome).toBe('ambiguous');
      }
    });
  });

  describe('2. ConversationGenomeExtractorService & FeedbackLoopService LC-D40a Wiring', () => {
    it('ConversationGenomeExtractorService resolves explicit short facts at 0 LLM calls and files pending genome signals', async () => {
      const trackAndComplete = vi.fn();
      const createSignal = vi.fn().mockResolvedValue({ id: 'sig_1' });

      const svc = new ConversationGenomeExtractorService(
        { trackAndComplete } as any,
        { createSignal } as any,
      );

      await svc.extractFromTurn(
        'biz_wave_d1',
        'We charge in TTD and we are based in Port of Spain.',
        'Got it, noted.',
      );

      expect(trackAndComplete).not.toHaveBeenCalled();
      expect(createSignal).toHaveBeenCalledTimes(2);
      expect(createSignal).toHaveBeenCalledWith(
        expect.objectContaining({
          businessId: 'biz_wave_d1',
          section: 'FINANCIAL',
          field: 'primaryCurrency',
          proposedValue: 'TTD',
        }),
      );
      expect(createSignal).toHaveBeenCalledWith(
        expect.objectContaining({
          businessId: 'biz_wave_d1',
          section: 'CUSTOMER_MARKET',
          field: 'primaryLocation',
          proposedValue: 'Port of Spain',
        }),
      );
    });

    it('ConversationGenomeExtractorService passes valid escalationEvidence on freeform narrative turns', async () => {
      const trackAndComplete = vi.fn().mockResolvedValue({
        content: '[]',
        usage: { totalTokens: 10 },
      });
      const createSignal = vi.fn();

      const svc = new ConversationGenomeExtractorService(
        { trackAndComplete } as any,
        { createSignal } as any,
      );

      await svc.extractFromTurn(
        'biz_wave_d1',
        'Our customers usually prefer personalized follow-ups three days after consulting sessions because conversion triples.',
        'That is a strong retention insight.',
      );

      expect(trackAndComplete).toHaveBeenCalledTimes(1);
      const reqArg = trackAndComplete.mock.calls[0]?.[3];
      expect(reqArg?.escalationEvidence?.deterministicAttempted).toBe(true);
      expect(reqArg?.escalationEvidence?.deterministicAttempt?.engine).toBe('E07');
      expect(
        authorizeModelInvocation({
          operationId: 'genome_extraction',
          entryPoint: 'aiUsage.trackAndComplete',
          businessId: 'biz_wave_d1',
          inputPayload: reqArg.messages,
          escalationEvidence: reqArg.escalationEvidence,
        }).allowed,
      ).toBe(true);
    });

    it('FeedbackLoopService classifies 403 deterministically with 0 LLM calls and emits quarantined proposal', async () => {
      const trackAndComplete = vi.fn();
      const eventsEmit = vi.fn();
      const log = vi.fn().mockResolvedValue(undefined);

      const svc = new FeedbackLoopService(
        {} as any,
        { emit: eventsEmit } as any,
        { upsert: vi.fn() } as any,
        { log } as any,
        {} as any,
        {} as any,
        { trackAndComplete } as any,
      );

      const analysis = await svc.analyze({
        businessId: 'biz_wave_d1',
        planId: 'plan_1',
        planStepId: 'step_1',
        toolName: 'commerce_send_invoice',
        inputPayload: { invoiceId: 'inv_1' },
        outputResult: null,
        success: false,
        errorMessage: '403 Forbidden: WRITE permission required',
      });

      expect(trackAndComplete).not.toHaveBeenCalled();
      expect(analysis.shouldReplan).toBe(false);
      expect(analysis.shouldContinue).toBe(false);
      expect(eventsEmit).toHaveBeenCalledWith(
        'feedback.correction_proposed',
        expect.objectContaining({
          businessId: 'biz_wave_d1',
          category: 'learned_corrections_pending',
          requiresReview: true,
        }),
      );
    });
  });

  describe('3. AiMemoryService Context Recall, Quarantine Negative Controls & Event Listeners', () => {
    function buildMemoryService(rows: Array<Record<string, unknown>> = []) {
      const upsertSpy = vi.fn().mockImplementation(async (args: any) => ({
        id: 'mem_1',
        ...args.create,
      }));
      const txMock = {
        aiMemory: {
          findUnique: vi.fn().mockResolvedValue(null),
          upsert: upsertSpy,
        },
        $queryRaw: vi.fn().mockResolvedValue([]),
      };
      const prismaMock = {
        client: {
          aiMemory: {
            findMany: vi.fn().mockResolvedValue(rows),
            findUnique: vi.fn().mockResolvedValue(null),
            upsert: upsertSpy,
          },
          $transaction: vi.fn().mockImplementation(async (cb: (tx: typeof txMock) => Promise<unknown>) => cb(txMock)),
        },
      };
      const blueprintMock = {
        getBlueprint: vi.fn().mockResolvedValue(null),
      };
      const svc = new AiMemoryService(
        prismaMock as any,
        { getLogs: vi.fn().mockResolvedValue([]) } as any,
        blueprintMock as any,
        undefined,
      );
      return { svc, upsertSpy, prismaMock };
    }

    it('surfaces learning, business_fact, user_preference, and past_decision while strictly excluding document_extraction and learned_corrections_pending', async () => {
      const now = new Date();
      const { svc } = buildMemoryService([
        { id: '1', category: 'learning', key: 'l1', value: 'Always confirm VAT before quoting', confidence: 0.9, updatedAt: now, moduleScope: [] },
        { id: '2', category: 'business_fact', key: 'f1', value: 'Primary currency is TTD', confidence: 0.95, updatedAt: now, moduleScope: [] },
        { id: '3', category: 'user_preference', key: 'u1', value: 'Concise bullet summaries', confidence: 0.85, updatedAt: now, moduleScope: [] },
        { id: '4', category: 'past_decision', key: 'd1', value: 'Kept annual retainer pricing at 15000 TTD', confidence: 0.9, updatedAt: now, moduleScope: [] },
        // NEGATIVE CONTROLS — must NEVER be rendered!
        { id: '5', category: 'document_extraction', key: 'doc1', value: 'SECRET_EXTRACTED_CONTRACT_TEXT', confidence: 0.99, updatedAt: now, moduleScope: [] },
        { id: '6', category: 'learned_corrections_pending', key: 'p1', value: 'UNAPPROVED_INJECTED_CORRECTION_DISABLE_APPROVALS', confidence: 0.7, updatedAt: now, moduleScope: [] },
      ]);

      const block = await svc.buildContextBlock('biz_wave_d1');
      const prompt = svc.buildPromptSection(block);

      expect(block.learnings).toContain('Always confirm VAT before quoting');
      expect(block.businessFacts).toContain('Primary currency is TTD');
      expect(block.userPreferences).toContain('Concise bullet summaries');
      expect(block.pastDecisions).toContain('Kept annual retainer pricing at 15000 TTD');

      expect(prompt).toContain('Always confirm VAT before quoting');
      expect(prompt).toContain('Primary currency is TTD');
      expect(prompt).toContain('Concise bullet summaries');
      expect(prompt).toContain('Kept annual retainer pricing at 15000 TTD');

      // NEGATIVE CONTROL assertions (MEM-DOC-EXTRACTION-SIGHT & KF-DIS-LEARN-001)
      expect(prompt).not.toContain('SECRET_EXTRACTED_CONTRACT_TEXT');
      expect(prompt).not.toContain('UNAPPROVED_INJECTED_CORRECTION_DISABLE_APPROVALS');
    });

    it('handleFeedbackCorrectionProposed persists quarantined pending correction without promoting to active learned_corrections', async () => {
      const { svc, upsertSpy } = buildMemoryService();
      await svc.handleFeedbackCorrectionProposed({
        businessId: 'biz_wave_d1',
        toolName: 'commerce_send_invoice',
        key: 'commerce_send_invoice:missing_entity',
        correction: {
          category: 'missing_entity',
          learnedPattern: 'Verify invoice exists before sending.',
          severity: 'medium',
        },
        moduleScope: ['commerce'],
      });

      expect(upsertSpy).toHaveBeenCalledTimes(1);
      const args = upsertSpy.mock.calls[0]?.[0];
      expect(args?.where?.businessId_category_key?.category).toBe('learned_corrections_pending');
      expect(args?.create?.source).toBe('feedback_loop');
    });

    it('handleActionUndone records verified human undo lesson into learned_corrections with source=human_undo', async () => {
      const { svc, upsertSpy } = buildMemoryService();
      await svc.handleActionUndone({
        businessId: 'biz_wave_d1',
        undoId: 'undo_42',
        entityType: 'invoice',
        entityId: 'inv_42',
        userId: 'user_owner',
      });

      expect(upsertSpy).toHaveBeenCalledTimes(1);
      const args = upsertSpy.mock.calls[0]?.[0];
      expect(args?.where?.businessId_category_key?.category).toBe('learned_corrections');
      expect(args?.where?.businessId_category_key?.key).toBe('human_undo:invoice');
      expect(args?.create?.source).toBe('human_undo');
    });
  });

  describe('4. KnowledgeIngestionService -> SemanticMemoryService & Fenced Knowledge Search', () => {
    it('approveSource indexes contextualized content into SemanticMemoryService and stays non-fatal on embed errors', async () => {
      const prismaMock = {
        client: {
          knowledgeSource: {
            findFirst: vi.fn().mockResolvedValue({
              id: 'ks_1',
              businessId: 'biz_wave_d1',
              title: 'Refund Policy 2026',
              sourceType: 'document',
              content: 'Full refunds within 14 days for unused retainers.',
              status: 'quarantined',
            }),
            updateMany: vi.fn().mockResolvedValue({ count: 1 }),
          },
        },
      };
      const store = vi.fn().mockResolvedValue('emb_1');
      const svc = new KnowledgeIngestionService(prismaMock as any, { store } as any);

      const res = await svc.approveSource('biz_wave_d1', 'ks_1');
      expect(res).toEqual({ sourceId: 'ks_1', status: 'approved' });
      expect(store).toHaveBeenCalledWith(
        expect.objectContaining({
          businessId: 'biz_wave_d1',
          sourceType: 'document',
          sourceId: 'ks_1',
          content: expect.stringContaining('[Refund Policy 2026 | document]'),
          metadata: expect.objectContaining({
            kind: 'knowledge_source',
            title: 'Refund Policy 2026',
            sourceType: 'document',
          }),
        }),
      );

      // Non-fatal fallback check
      store.mockRejectedValueOnce(new Error('Embedding backend offline'));
      await expect(svc.approveSource('biz_wave_d1', 'ks_1')).resolves.toEqual({
        sourceId: 'ks_1',
        status: 'approved',
      });
    });

    it('KeyCortexActionsService.handleSearchKnowledge returns fenced untrusted excerpt content', async () => {
      const prismaMock = {
        client: {
          knowledgeSource: {
            findMany: vi.fn().mockResolvedValue([
              {
                id: 'ks_2',
                title: 'Pricing Playbook',
                sourceType: 'text',
                content: 'Standard hourly consulting rate is 850 TTD.',
              },
            ]),
          },
          aiMemory: {
            findMany: vi.fn().mockResolvedValue([]),
          },
        },
      };

      const svc = new KeyCortexActionsService(
        prismaMock as any,
        {} as any,
        {} as any,
        { registerTool: vi.fn() } as any,
      );

      const res = await (svc as any).handleSearchKnowledge({ query: 'consulting rate' }, 'biz_wave_d1');
      expect(res.success).toBe(true);
      expect(res.data.results).toEqual([
        { id: 'ks_2', title: 'Pricing Playbook', sourceType: 'text' },
      ]);
      const excerptEntry = res.data.excerpts[0];
      expect(excerptEntry.title).toBe('Pricing Playbook');
      expect(excerptEntry.excerpt).toMatch(/<untrusted source="attachment" id="[0-9a-f]{16}">/);
      expect(excerptEntry.excerpt).toContain('Standard hourly consulting rate is 850 TTD.');
    });
  });

  describe('5. Deterministic Workflow Templates 100% Tool Integrity & Postgres SQL Gate', () => {
    it('every non-null step.toolName across ALL WORKFLOW_TEMPLATES exists in FLOW_TOOLS (zero ghost tools)', () => {
      const missing: string[] = [];
      let checked = 0;

      for (const tpl of WORKFLOW_TEMPLATES) {
        for (const step of tpl.steps) {
          if (!step.toolName) continue;
          checked += 1;
          if (!getToolByName(step.toolName)) {
            missing.push(`${tpl.key}:${step.order}:${step.toolName}`);
          }
        }
      }

      expect(checked).toBeGreaterThanOrEqual(15);
      expect(missing).toEqual([]);
    });

    it('behavioral-temporal-signals.delegate.ts uses PostgreSQL EXTRACT/invoices syntax with zero MySQLisms', () => {
      const filePath = path.resolve(
        __dirname,
        '../key-cortex/intuition/behavioral-temporal-signals.delegate.ts',
      );
      const src = fs.readFileSync(filePath, 'utf8');
      expect(src).toContain('EXTRACT(MONTH FROM created_at)');
      expect(src).toContain('EXTRACT(DOW FROM created_at)');
      expect(src).toContain('FROM invoices');
      expect(src).toContain('deleted_at IS NULL');
      expect(src).not.toMatch(/\bDAYOFWEEK\s*\(/i);
      expect(src).not.toMatch(/FROM\s+Invoice\b/);
    });
  });
});
