/**
 * FU-KTDH-CENSUS (KEY-TOOL-DOMAIN-HIDE, D-399, OQ-RND-I-01):
 * Closes the two remaining customer-facing memberless paths surfaced by the KTDH census:
 *   1. FlowOrchestratorService.chat() / streamChat() when run with no member (`!userId && !envelope`).
 *   2. OmnichannelProcessorService's three communications auto-reply templates
 *      (`off_hours_ack`, `missed_call`, `general_ack`) plus `default`, across `auto_reply` and `send_sms`.
 */
import * as fs from 'fs';
import * as path from 'path';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { FlowOrchestratorService } from './flow-orchestrator.service';
import { invalidateKeyToolSight, keyToolSightFrom, keyToolSightOf, type KeyToolSight } from './key-tool-sight';
import { inboundNoHandoffNextStep, promisesHumanFollowUp } from './memberless-handoff';
import { OmnichannelProcessorService } from '../communications/omnichannel-processor.service';
import { LegacyModulesService } from '../../core/identity/legacy-modules.service';

const BIZ = 'biz_ktdh_census';
const ROUTE = { phone: '+1 868 555 0142', email: 'care@census.test', website: null };
const NO_ROUTE = { phone: null, email: null, website: null };

const NO_HELPDESK_SIGHT: KeyToolSight = keyToolSightFrom(BIZ, [], {});
const READONLY_HELPDESK_SIGHT: KeyToolSight = keyToolSightFrom(BIZ, ['helpdesk'], {});
const SEES_HELPDESK_SIGHT: KeyToolSight = keyToolSightOf(BIZ, (m) => (m.key === 'helpdesk' ? 'full' : 'off'));

const quietLogger = { log: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() };

function flowHarness(
  sight: KeyToolSight,
  opts: {
    route?: Record<string, string | null>;
    reply?: string;
    streamChunks?: string[];
  } = {},
) {
  const route = opts.route ?? ROUTE;
  const replyText = opts.reply ?? "Thanks for reaching out! Our team will get back to you shortly.";
  const streamChunks = opts.streamChunks ?? ["Thanks for reaching out! ", "Our team will get back to you shortly."];
  const systemPrompts: string[] = [];
  const savedHistories: Array<Array<{ role: string; content: string }>> = [];

  const orchestrator = Object.assign(Object.create(FlowOrchestratorService.prototype), {
    logger: quietLogger,
    prisma: {
      client: {
        business: { findUnique: vi.fn(async () => route) },
      },
    },
    aiUsage: {
      checkRateLimit: vi.fn(),
      checkCredits: vi.fn(async () => ({ allowed: true, used: 0, limit: 100 })),
      trackAndComplete: vi.fn(async (_b: string, _u: unknown, _k: string, req: { messages: Array<{ role: string; content: string }> }) => {
        systemPrompts.push(String(req.messages[0]?.content ?? ''));
        return {
          content: replyText,
          toolCalls: [],
          usage: { promptTokens: 10, completionTokens: 10, totalTokens: 20 },
        };
      }),
      trackAndStream: vi.fn((_b: string, _u: unknown, _k: string, req: { messages: Array<{ role: string; content: string }> }) => {
        systemPrompts.push(String(req.messages[0]?.content ?? ''));
        return (async function* () {
          for (const chunk of streamChunks) {
            yield { type: 'content_delta' as const, content: chunk };
          }
          yield { type: 'usage' as const, usage: { promptTokens: 10, completionTokens: 10, totalTokens: 20, estimatedCost: 0 } };
        })();
      }),
    },
    businessGraph: {
      getSnapshot: vi.fn(async () => ({ business: { name: 'Census Test Co' } })),
      buildContextString: vi.fn(() => ''),
    },
    memory: {
      buildContextBlock: vi.fn(async () => ({})),
      buildPromptSection: vi.fn(() => ''),
    },
    roleEngine: {
      resolveCrew: vi.fn(async () => ({ primary: 'general', crew: ['general'], scores: {} })),
      crewAllows: vi.fn(() => true),
      getSystemPromptForCrew: vi.fn(() => 'ROLE PROMPT {{CURRENT_DATE}}'),
    },
    triageForViewer: vi.fn(async () => ({ tier: 'standard', score: 0.5, arousal: 0.2, reason: 'test', maxTokens: 500, temperature: 0.7 })),
    buildAttachmentContext: vi.fn(async () => ''),
    buildSemanticMemorySection: vi.fn(async () => ''),
    buildBlueprintSection: vi.fn(async () => ''),
    buildOnboardingDirective: vi.fn(async () => ''),
    buildPerceptionSection: vi.fn(async () => ''),
    resolveToolSight: vi.fn(async () => sight),
    selectToolsForRequest: vi.fn(async () => []),
    shouldDeliberate: vi.fn(() => false),
    saveConversationHistory: vi.fn(async (_b: string, _s: string, msgs: Array<{ role: string; content: string }>) => {
      savedHistories.push(msgs);
    }),
    enforceDoNotSay: vi.fn(async () => undefined),
    getJobRolePolicy: vi.fn(() => ({
      isIssued: vi.fn((env: unknown) => Boolean(env)),
      envelopeForJobRole: vi.fn(() => undefined),
    })),
  }) as FlowOrchestratorService;

  return { orchestrator, systemPrompts, savedHistories };
}

function omnichannelHarness(opts: {
  legacyKeys?: string[] | Error;
  metaData?: Record<string, unknown>;
  route?: Record<string, string | null>;
} = {}) {
  const route = opts.route ?? ROUTE;
  const metaData = opts.metaData ?? {};
  const createdDrafts: Array<{ body: string; purpose: string; channel: string }> = [];

  const legacyModules = {
    getLegacyModules: vi.fn(async () => {
      if (opts.legacyKeys instanceof Error) throw opts.legacyKeys;
      return opts.legacyKeys ?? [];
    }),
  };

  const prisma = {
    client: {
      business: {
        findUnique: vi.fn(async (args?: { select?: Record<string, boolean> }) => {
          if (args?.select && 'metaData' in args.select) return { metaData };
          return route;
        }),
      },
    },
  };

  const drafts = {
    createDraft: vi.fn(async (businessId: string, _by: string, draftOpts: { body: string; purpose: string; channel: string }) => {
      createdDrafts.push({ body: draftOpts.body, purpose: draftOpts.purpose, channel: draftOpts.channel });
      return { id: `draft_${createdDrafts.length}`, businessId };
    }),
    approveDraft: vi.fn(async () => undefined),
    markSent: vi.fn(async () => undefined),
  };

  const moduleRef = {
    get: vi.fn((token: unknown) => (token === LegacyModulesService ? legacyModules : null)),
  };

  const svc = new OmnichannelProcessorService(
    prisma as never,
    { on: vi.fn() } as never,
    {} as never,
    {} as never,
    drafts as never,
    {} as never,
    { create: vi.fn() } as never,
    moduleRef as never,
  );

  return { svc, createdDrafts, drafts, legacyModules };
}

describe('FU-KTDH-CENSUS: FlowOrchestrator memberless path and communications auto-reply templates', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    invalidateKeyToolSight(BIZ);
  });

  describe('FlowOrchestratorService memberless chat() & streamChat()', () => {
    it.each([
      ['no helpdesk rows', NO_HELPDESK_SIGHT],
      ['read-only helpdesk rows', READONLY_HELPDESK_SIGHT],
    ])('[KTDH-CENSUS-01] memberless chat() with %s injects no-handoff rule, strips follow-up promises, and appends contact route', async (_label, sight) => {
      const { orchestrator, systemPrompts, savedHistories } = flowHarness(sight);

      const res = await orchestrator.chat(BIZ, 'Can someone call me back?', []);

      expect(systemPrompts[0]).toContain('No one on the team is notified from this conversation');
      expect(systemPrompts[0]).toContain(ROUTE.phone);
      expect(res.reply).not.toMatch(/get back to you/i);
      expect(res.reply).toContain('Thanks for reaching out!');
      expect(res.reply).toContain(inboundNoHandoffNextStep(ROUTE));
      for (const sentence of res.reply.split(/(?<=[.!?])\s+/)) {
        expect(promisesHumanFollowUp(sentence), sentence).toBe(false);
      }
      expect(savedHistories[0]?.at(-1)?.content).toBe(res.reply);
    });

    it('[KTDH-CENSUS-02] memberless chat() with no business contact route still strips promises and uses the fallback next step', async () => {
      const { orchestrator } = flowHarness(NO_HELPDESK_SIGHT, {
        route: NO_ROUTE,
        reply: "We'll call you back as soon as possible.",
      });

      const res = await orchestrator.chat(BIZ, 'Please call me', []);

      expect(res.reply).not.toMatch(/call you back/i);
      expect(res.reply).toBe(inboundNoHandoffNextStep(NO_ROUTE));
    });

    it('[KTDH-CENSUS-03] memberless streamChat() buffers promise-bearing chunks and emits only promise-free content', async () => {
      const { orchestrator, systemPrompts, savedHistories } = flowHarness(NO_HELPDESK_SIGHT, {
        streamChunks: ['Your booking is confirmed. ', 'Our team will call you back shortly.'],
      });

      const emitted: string[] = [];
      for await (const ev of orchestrator.streamChat(BIZ, 'Confirm my booking', [])) {
        if (ev.type === 'content_delta' && ev.content) emitted.push(ev.content);
      }

      expect(systemPrompts[0]).toContain('No one on the team is notified from this conversation');
      expect(emitted.length).toBeGreaterThan(0);
      for (const delta of emitted) {
        expect(delta).not.toMatch(/call you back/i);
      }
      const finalDelta = emitted.at(-1) ?? '';
      expect(finalDelta).toContain('Your booking is confirmed.');
      expect(finalDelta).toContain(inboundNoHandoffNextStep(ROUTE));
      expect(savedHistories[0]?.at(-1)?.content).toBe(finalDelta);
    });

    it('[KTDH-CENSUS-04] authenticated member turns and staff-bridge turns are NOT rewritten or given the memberless rule', async () => {
      const reply = "I'll get back to you once the team updates the order.";
      const { orchestrator, systemPrompts } = flowHarness(NO_HELPDESK_SIGHT, { reply });

      const memberRes = await orchestrator.chat(BIZ, 'Check orders', [], undefined, undefined, undefined, undefined, 'sess_1', 'user_owner_1');
      expect(memberRes.reply).toBe(reply);
      expect(systemPrompts[0]).not.toContain('No one on the team is notified from this conversation');

      const { orchestrator: staffOrch, systemPrompts: staffPrompts } = flowHarness(NO_HELPDESK_SIGHT, { reply });
      const staffRes = await staffOrch.chat(
        BIZ,
        'Check orders',
        [],
        undefined,
        undefined,
        undefined,
        undefined,
        'sess_2',
        undefined,
        {
          jobRoleEnvelope: {
            positionId: 'pos_1',
            positionName: 'Dispatcher',
            holderUserId: 'u_staff',
            allowedTools: ['crm_list_contacts'],
            blockedTools: [],
            maxRiskTier: 2,
          } as never,
        },
      );
      expect(staffRes.reply).toBe(reply);
      expect(staffPrompts[0]).not.toContain('No one on the team is notified from this conversation');
    });

    it('[KTDH-CENSUS-05] memberless chat() for a business whose sight admits helpdesk keeps the hand-off untouched', async () => {
      const reply = "Thanks! Our team will get back to you shortly.";
      const { orchestrator, systemPrompts } = flowHarness(SEES_HELPDESK_SIGHT, { reply });

      const res = await orchestrator.chat(BIZ, 'Need help', []);

      expect(res.reply).toBe(reply);
      expect(systemPrompts[0]).not.toContain('No one on the team is notified from this conversation');
    });
  });

  describe('OmnichannelProcessorService communications auto-reply templates', () => {
    const ALL_TEMPLATES = ['off_hours_ack', 'missed_call', 'general_ack', 'custom_fallback'] as const;

    it.each(ALL_TEMPLATES)('[KTDH-CENSUS-06] auto_reply template %s strips human follow-up promises and appends contact route in v1', async (template) => {
      const { svc, createdDrafts, drafts } = omnichannelHarness({ legacyKeys: [] });

      await (svc as unknown as {
        executeTriggerAction: (
          businessId: string,
          action: Record<string, unknown>,
          event: Record<string, unknown>,
          thread: { id: string },
          intent: { id: string },
        ) => Promise<void>;
      }).executeTriggerAction(
        BIZ,
        { type: 'auto_reply', template },
        { connectorType: 'whatsapp', businessId: BIZ, channel: 'whatsapp', from: 'Maya', contactId: 'c_1', timestamp: new Date() },
        { id: 'th_1' },
        { id: 'int_1' },
      );

      expect(createdDrafts).toHaveLength(1);
      const body = createdDrafts[0].body;
      expect(body).toContain('Hi Maya');
      expect(body).toContain(inboundNoHandoffNextStep(ROUTE));
      if (template === 'off_hours_ack') {
        expect(body).toContain("We're currently outside business hours.");
      }
      for (const sentence of body.split(/(?<=[.!?])\s+/)) {
        expect(promisesHumanFollowUp(sentence), `${template}: ${sentence}`).toBe(false);
      }
      expect(drafts.approveDraft).toHaveBeenCalledTimes(1);
      expect(drafts.markSent).toHaveBeenCalledTimes(1);
    });

    it('[KTDH-CENSUS-07] send_sms trigger action also honors memberless hand-off sight and fails closed when legacy-list read throws', async () => {
      const { svc, createdDrafts } = omnichannelHarness({
        legacyKeys: new Error('db timeout'),
        route: ROUTE,
      });

      await (svc as unknown as {
        executeTriggerAction: (
          businessId: string,
          action: Record<string, unknown>,
          event: Record<string, unknown>,
          thread: { id: string },
          intent: { id: string },
        ) => Promise<void>;
      }).executeTriggerAction(
        BIZ,
        { type: 'send_sms', template: 'missed_call' },
        { connectorType: 'sms', businessId: BIZ, channel: 'sms', from: 'Devon', contactId: 'c_2', timestamp: new Date() },
        { id: 'th_2' },
        { id: 'int_2' },
      );

      expect(createdDrafts).toHaveLength(1);
      expect(createdDrafts[0].body).not.toMatch(/call you back/i);
      expect(createdDrafts[0].body).toContain('sorry we missed your call');
      expect(createdDrafts[0].body).toContain(inboundNoHandoffNextStep(ROUTE));
    });

    it('[KTDH-CENSUS-08] read-only legacy helpdesk rows still refuse memberless hand-off on auto-reply templates', async () => {
      const { svc, createdDrafts } = omnichannelHarness({ legacyKeys: ['helpdesk'] });

      await (svc as unknown as {
        executeTriggerAction: (
          businessId: string,
          action: Record<string, unknown>,
          event: Record<string, unknown>,
          thread: { id: string },
          intent: { id: string },
        ) => Promise<void>;
      }).executeTriggerAction(
        BIZ,
        { type: 'auto_reply', template: 'general_ack' },
        { connectorType: 'email', businessId: BIZ, channel: 'email', from: 'Priya', contactId: 'c_3', timestamp: new Date() },
        { id: 'th_3' },
        { id: 'int_3' },
      );

      expect(createdDrafts[0].body).not.toMatch(/respond shortly/i);
      expect(createdDrafts[0].body).toContain(inboundNoHandoffNextStep(ROUTE));
    });
  });

  describe('Source census pins', () => {
    it('[KTDH-CENSUS-09] pins FlowOrchestratorService and OmnichannelProcessorService to memberlessHandoffOffered + withoutFollowUpPromises', () => {
      const flowSrc = fs.readFileSync(path.join(__dirname, 'flow-orchestrator.service.ts'), 'utf8');
      const omniSrc = fs.readFileSync(path.join(__dirname, '../communications/omnichannel-processor.service.ts'), 'utf8');

      expect(flowSrc).toContain('resolveMemberlessHandoff(');
      expect(flowSrc).toContain('memberlessHandoffOffered(');
      expect(flowSrc).toContain('withoutFollowUpPromises(');

      expect(omniSrc).toContain('honestAutoReply(');
      expect(omniSrc).toContain('resolveKeyToolSight(');
      expect(omniSrc).toContain('memberlessHandoffOffered(');
      expect(omniSrc).toContain('withoutFollowUpPromises(');
      for (const tpl of ["case 'off_hours_ack':", "case 'missed_call':", "case 'general_ack':"]) {
        expect(omniSrc, tpl).toContain(tpl);
      }
      // Every call to this.resolveTemplate in OmnichannelProcessorService must pass through honestAutoReply.
      const resolveCalls = [...omniSrc.matchAll(/this\.resolveTemplate\([^)]*\)/g)];
      expect(resolveCalls.length).toBeGreaterThanOrEqual(2);
      for (const match of resolveCalls) {
        const lineStart = omniSrc.lastIndexOf('\n', match.index ?? 0) + 1;
        const lineEnd = omniSrc.indexOf('\n', match.index ?? 0);
        const line = omniSrc.slice(lineStart, lineEnd < 0 ? undefined : lineEnd);
        expect(line, `resolveTemplate call without honestAutoReply: ${line.trim()}`).toContain('this.honestAutoReply(');
      }
    });
  });
});
