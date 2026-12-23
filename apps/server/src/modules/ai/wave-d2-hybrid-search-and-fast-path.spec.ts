import { describe, it, expect, vi } from 'vitest';
import {
  matchPreInferenceFastPath,
  type PreInferenceSnapshotView,
} from '../../core/ai/pre-inference-router.helper';
import { FlowOrchestratorService } from './flow-orchestrator.service';

const FULL_SNAPSHOT: PreInferenceSnapshotView = {
  business: { name: 'KeyFlow Studio', currency: 'TTD' },
  contacts: { total: 142, recentCount: 8, staleLeadCount: 3 },
  revenue: {
    outstandingAmount: 18500,
    outstandingCount: 4,
    overdueCount: 2,
    overdueAmount: 7200,
    monthlyRevenue: 45000,
  },
  bookings: { upcomingCount: 6, completedThisMonth: 19, cancelledThisMonth: 1 },
  projects: { activeCount: 5, overdueTaskCount: 2, completionRate: 0.78 },
  automations: { activeCount: 9, disabledCount: 1, totalRuns: 340 },
};

describe('Wave D2 — Live Hybrid Search Query Wiring, Turn N Recall & Pre-Inference Fast-Path', () => {
  describe('1. buildPerceptionSection passes current user query to UnifiedMemoryRetrievalService (Engine E07)', () => {
    function makePerceptionHarness(retrieveImpl: ReturnType<typeof vi.fn>) {
      const memory = { retrieveContextWithStatus: retrieveImpl };
      const prisma = {
        client: {
          membership: {
            findUnique: vi.fn(async () => ({ role: 'OWNER', permissionScopes: null })),
          },
          business: {
            findFirst: vi.fn(async () => ({ id: 'biz_d2' })),
          },
          cognitionMemory: { findMany: vi.fn(async () => []) },
          keyActionProposal: { findMany: vi.fn(async () => []) },
        },
      };
      return {
        logger: { warn: vi.fn(), debug: vi.fn() },
        getUnifiedMemory: () => memory,
        prisma,
        getJobRolePolicy: () => ({ isIssued: () => false, perceptionOf: () => null }),
      };
    }

    it('forwards trimmed user query into retrieveContextWithStatus so Engine E07 BM25 + RRF activates', async () => {
      const retrieveContextWithStatus = vi.fn(async () => ({
        fragments: [],
        channels: [],
        degradedChannels: [],
      }));
      const harness = makePerceptionHarness(retrieveContextWithStatus);
      const impl = (FlowOrchestratorService.prototype as any).buildPerceptionSection;

      await impl.call(harness, 'biz_d2', '  What is our VAT refund policy?  ', 'standard', 'user_owner');

      expect(retrieveContextWithStatus).toHaveBeenCalledTimes(1);
      const opts = (retrieveContextWithStatus.mock.calls[0] as any)[1];
      expect(opts.query).toBe('What is our VAT refund policy?');
      expect(opts.userId).toBe('user_owner');
    });

    it('omits query when input is whitespace-only while still respecting reflex skip', async () => {
      const retrieveContextWithStatus = vi.fn(async () => ({
        fragments: [],
        channels: [],
        degradedChannels: [],
      }));
      const harness = makePerceptionHarness(retrieveContextWithStatus);
      const impl = (FlowOrchestratorService.prototype as any).buildPerceptionSection;

      await impl.call(harness, 'biz_d2', '   ', 'standard', 'user_owner');
      expect(retrieveContextWithStatus).toHaveBeenCalledTimes(1);
      expect((retrieveContextWithStatus.mock.calls[0] as any)[1].query).toBeUndefined();

      // Reflex tier must still skip perception completely
      const reflexRes = await impl.call(harness, 'biz_d2', 'hi', 'reflex', 'user_owner');
      expect(reflexRes).toBe('');
      expect(retrieveContextWithStatus).toHaveBeenCalledTimes(1);
    });
  });

  describe('2. Pre-Inference Deterministic Fast-Path (`arXiv:2609.35833`) & Security Negative Controls', () => {
    it('resolves all 5 unambiguous read-only telemetry intents at 0 LLM credits', () => {
      const contacts = matchPreInferenceFastPath({
        message: 'How many contacts do I have?',
        userId: 'user_owner',
        snapshot: FULL_SNAPSHOT,
      });
      expect(contacts.matched).toBe(true);
      if (contacts.matched) {
        expect(contacts.intent).toBe('CONTACT_COUNT');
        expect(contacts.creditsUsed).toBe(0);
        expect(contacts.reply).toContain('142 total contacts');
      }

      const overdue = matchPreInferenceFastPath({
        message: 'How many overdue invoices do I have?',
        userId: 'user_owner',
        snapshot: FULL_SNAPSHOT,
      });
      expect(overdue.matched).toBe(true);
      if (overdue.matched) {
        expect(overdue.intent).toBe('OVERDUE_INVOICES_SUMMARY');
        expect(overdue.reply).toContain('2 overdue invoice(s)');
        expect(overdue.reply).toContain('TTD 7,200.00');
      }

      const bookings = matchPreInferenceFastPath({
        message: 'How many upcoming bookings do we have?',
        userId: 'user_owner',
        snapshot: FULL_SNAPSHOT,
      });
      expect(bookings.matched).toBe(true);
      if (bookings.matched) {
        expect(bookings.intent).toBe('UPCOMING_BOOKINGS_COUNT');
        expect(bookings.reply).toContain('6 upcoming booking(s)');
      }

      const projects = matchPreInferenceFastPath({
        message: 'How many active projects do I have?',
        userId: 'user_owner',
        snapshot: FULL_SNAPSHOT,
      });
      expect(projects.matched).toBe(true);
      if (projects.matched) {
        expect(projects.intent).toBe('ACTIVE_PROJECTS_SUMMARY');
        expect(projects.reply).toContain('5 active project(s)');
      }

      const automations = matchPreInferenceFastPath({
        message: 'Active automations count',
        userId: 'user_owner',
        snapshot: FULL_SNAPSHOT,
      });
      expect(automations.matched).toBe(true);
      if (automations.matched) {
        expect(automations.intent).toBe('AUTOMATIONS_SUMMARY');
        expect(automations.reply).toContain('9 active automation(s)');
      }
    });

    it('NEGATIVE CONTROL (SEC-P195KG-2): fails closed when viewer snapshot omits revenue section', () => {
      const blindSnapshot: PreInferenceSnapshotView = {
        ...FULL_SNAPSHOT,
        revenue: undefined,
      };
      const res = matchPreInferenceFastPath({
        message: 'How many overdue invoices do I have?',
        userId: 'staff_no_revenue',
        snapshot: blindSnapshot,
      });
      expect(res.matched).toBe(false);
    });

    it('NEGATIVE CONTROL (D-203 & Safety): never intercepts memberless turns, attachments, confirmations, or mutations/analysis', () => {
      // Support desk / memberless
      expect(
        matchPreInferenceFastPath({
          message: 'How many contacts do I have?',
          userId: undefined,
          snapshot: FULL_SNAPSHOT,
        }).matched,
      ).toBe(false);

      // Attachment present
      expect(
        matchPreInferenceFastPath({
          message: 'How many contacts do I have?',
          userId: 'user_owner',
          hasAttachments: true,
          snapshot: FULL_SNAPSHOT,
        }).matched,
      ).toBe(false);

      // Pending confirmation present
      expect(
        matchPreInferenceFastPath({
          message: 'How many contacts do I have?',
          userId: 'user_owner',
          hasPendingConfirmation: true,
          snapshot: FULL_SNAPSHOT,
        }).matched,
      ).toBe(false);

      // Multi-clause / mutation / list / analytical requests must go to full LLM/tool path
      for (const complex of [
        'How many overdue invoices do I have and send reminders to them',
        'List my overdue invoices with customer names',
        'Why do I have 2 overdue invoices?',
        'Create a new contact and tell me total contacts',
      ]) {
        expect(
          matchPreInferenceFastPath({
            message: complex,
            userId: 'user_owner',
            snapshot: FULL_SNAPSHOT,
          }).matched,
        ).toBe(false);
      }
    });
  });

  describe('3. Non-streaming chat() current-message semantic search & 0-LLM fast-path integration', () => {
    function buildChatHarness() {
      const trackAndComplete = vi.fn().mockResolvedValue({
        content: 'LLM reply',
        usage: { promptTokens: 50, completionTokens: 20, totalTokens: 70 },
      });
      const buildSemanticMemorySection = vi.fn().mockResolvedValue('');
      const saveConversationHistory = vi.fn().mockResolvedValue(undefined);

      const instance: any = {
        logger: { warn: vi.fn(), debug: vi.fn(), error: vi.fn(), log: vi.fn() },
        aiUsage: {
          checkRateLimit: vi.fn(),
          checkCredits: vi.fn().mockResolvedValue({ allowed: true, used: 0, limit: 100 }),
          trackAndComplete,
        },
        businessGraph: {
          getSnapshot: vi.fn().mockResolvedValue(FULL_SNAPSHOT),
          buildContextString: vi.fn().mockReturnValue(''),
        },
        memory: {
          buildContextBlock: vi.fn().mockResolvedValue({}),
          buildPromptSection: vi.fn().mockReturnValue(''),
        },
        roleEngine: {
          getSystemPromptForCrew: vi.fn().mockReturnValue('SYSTEM'),
        },
        prisma: {
          client: {
            membership: { findUnique: vi.fn().mockResolvedValue({ role: 'OWNER', permissionScopes: null }) },
            business: { findFirst: vi.fn().mockResolvedValue({ id: 'biz_d2', name: 'KeyFlow Studio' }) },
            aiMemory: { findMany: vi.fn().mockResolvedValue([]) },
            promptVariant: { findFirst: vi.fn().mockResolvedValue(null) },
          },
        },
        serverEnvelope: () => undefined,
        buildAttachmentContext: vi.fn().mockResolvedValue(''),
        resolveTurnAuthority: vi.fn().mockResolvedValue({ primary: 'general', crew: ['general'], scores: {} }),
        triageForViewer: vi.fn().mockResolvedValue({ tier: 'standard', maxTokens: 800, temperature: 0.4 }),
        buildSemanticMemorySection,
        buildBlueprintSection: vi.fn().mockResolvedValue(''),
        buildOnboardingDirective: vi.fn().mockResolvedValue(''),
        resolveToolSight: vi.fn().mockResolvedValue({ hiddenModules: new Set() }),
        resolveMemberlessHandoff: vi.fn().mockResolvedValue({ handoff: true, contactRoute: null }),
        selectToolsForRequest: vi.fn().mockResolvedValue([]),
        buildPerceptionSection: vi.fn().mockResolvedValue(''),
        getJobRolePolicy: () => ({ isIssued: () => false, perceptionOf: () => null }),
        saveConversationHistory,
        extractGenomeFactsInBackground: vi.fn(),
        replayUserHistoryMessages: () => [],
      };
      Object.setPrototypeOf(instance, FlowOrchestratorService.prototype);
      return { instance, trackAndComplete, buildSemanticMemorySection };
    }

    it('chat() resolves unambiguous contact count via pre-inference fast-path with 0 LLM calls', async () => {
      const { instance, trackAndComplete } = buildChatHarness();
      const res = await instance.chat(
        'biz_d2',
        'How many contacts do I have?',
        [],
        undefined,
        undefined,
        undefined,
        undefined,
        'sess_fast',
        'user_owner',
      );

      expect(trackAndComplete).not.toHaveBeenCalled();
      expect(res.reply).toContain('142 total contacts');
      expect(res.usage?.totalTokens).toBe(0);
      expect(res.usage?.creditsUsed).toBe(0);
    });

    it('chat() queries semantic memory using the CURRENT message (Turn N), not Turn N-1 from conversationHistory', async () => {
      const { instance, buildSemanticMemorySection } = buildChatHarness();
      await instance.chat(
        'biz_d2',
        'What is our refund policy for annual consulting retainers?',
        [{ role: 'user', content: 'Old unrelated question about parking passes' }],
        undefined,
        undefined,
        undefined,
        undefined,
        'sess_turn_n',
        'user_owner',
      );

      expect(buildSemanticMemorySection).toHaveBeenCalledTimes(1);
      expect(buildSemanticMemorySection).toHaveBeenCalledWith(
        'biz_d2',
        'What is our refund policy for annual consulting retainers?',
        'user_owner',
        undefined,
      );
    });
  });
});
