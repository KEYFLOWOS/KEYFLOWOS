/**
 * KEY-TOOL-DOMAIN-HIDE (D-399, OQ-RND-I-01 default; review KTDH-correctness F3): a memberless, customer-facing turn
 * promises no human follow-up it cannot make.
 *
 * In v1 `helpdesk_create_ticket`, the memberless hand-off, is in a module v1 hides: a business with no helpdesk rows
 * does not see it, and one with rows sees it read-only, so the write is refused before anything is recorded (on
 * main an inbound hand-off left a pending proposal a human could see). The R&D record's default: where a memberless
 * surface's instructions promise a hand-off the business cannot take, the assistant gives the business's own contact
 * route instead of saying a human will follow up. So, for a business whose sight refuses the hand-off:
 *   - the inbound conversation (ConversationalAIService) prompt names no tool the sight refuses and says no one is
 *     notified, the customer-facing reply carries no follow-up promise and gives the contact route, and a hand-off
 *     the model still names is not run;
 *   - the phone receptionist's menu and instructions are built from the same sight: no helpdesk tool, no
 *     "take a message as a support ticket", no "the team will call back", and the contact route instead.
 * A business that sees the helpdesk module whole (the test seam; no v1 business does) hands off as before.
 */
import { describe, it, expect, vi } from 'vitest';
import { ConversationalAIService } from './conversational-ai.service';
import { keyToolSightFrom, keyToolSightOf, type KeyToolSight } from './key-tool-sight';
import { PhoneVoiceService } from '../phone-voice/phone-voice.service';

const BIZ = 'biz_handoff';
const HANDOFF = 'helpdesk_create_ticket';
const ROUTE = { phone: '+1 868 555 0100', email: 'hello@handoff.test', website: null };
const quiet = { log: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() };

/** A follow-up a human would have to make: what a turn with no hand-off must not say. */
const FOLLOW_UP_PROMISE = /get back to you|respond shortly|call (?:you|them) back|follow(?:\s|-)?up with|be in touch|will contact you/i;

const NO_HELPDESK_SIGHTS: Array<[string, KeyToolSight]> = [
  ['a business with no helpdesk rows', keyToolSightFrom(BIZ, [], {})],
  ['a business that holds helpdesk rows (read-only in v1)', keyToolSightFrom(BIZ, ['helpdesk'], {})],
];
const SEES_HELPDESK = keyToolSightOf(BIZ, (m) => (m.key === 'helpdesk' ? 'full' : 'off'));

function inboundService(sight: KeyToolSight, modelContent: string) {
  const prompts: string[] = [];
  const executeToolDirectly = vi.fn(async () => ({ ok: true }));
  const toolSightFor = vi.fn(async () => sight);
  const findUnique = vi.fn(async () => ROUTE);
  const svc = Object.assign(Object.create(ConversationalAIService.prototype), {
    logger: quiet,
    MAX_HISTORY: 10,
    prisma: { client: { business: { findUnique }, whatsAppMessage: { findMany: vi.fn(async () => []) } } },
    events: { emit: vi.fn() },
    flowOrchestrator: { toolSightFor, executeToolDirectly },
    roleEngine: {
      detectRoleFromMessage: vi.fn(async () => undefined),
      getRoleDefinition: vi.fn(() => null),
      isToolAllowed: vi.fn(() => true),
    },
    governance: { evaluateAutoApproval: vi.fn(async () => ({ autoApproved: true, tier: 1, reason: 'test' })) },
    executionLog: { log: vi.fn(async () => undefined) },
    inbox: {
      recordInboundMessage: vi.fn(async () => ({ threadId: 'th_1' })),
      loadThreadHistory: vi.fn(async () => []),
      assignRole: vi.fn(async () => undefined),
      recordOutboundMessage: vi.fn(async () => undefined),
    },
    calendarIntel: { findAlternativeSlots: vi.fn(async () => []) },
    aiUsage: {
      trackAndComplete: vi.fn(
        async (_b: string, _u: unknown, _k: string, req: { messages: Array<{ role: string; content: string }> }) => {
          prompts.push(req.messages[0].content);
          return { content: modelContent };
        },
      ),
    },
    resolveContact: vi.fn(async () => ({ id: 'con_1' })),
    buildBusinessContext: vi.fn(async () => 'BUSINESS: Handoff Test'),
    storeMessage: vi.fn(async () => undefined),
  }) as ConversationalAIService;
  return { svc, prompts, executeToolDirectly, toolSightFor };
}

const inbound = { businessId: BIZ, channel: 'whatsapp' as const, from: '+18685550199', messageBody: 'I need a person please', messageId: 'm_1' };

/** The model names the hand-off and promises a follow-up; what analyzeMessage would hand back if it parsed that. */
function withModelHandOff(svc: ConversationalAIService) {
  const real = (ConversationalAIService.prototype as unknown as { analyzeMessage: (...a: unknown[]) => Promise<unknown> }).analyzeMessage;
  Object.assign(svc, {
    analyzeMessage: async function (this: unknown, ...args: unknown[]) {
      await real.apply(this, args);
      return {
        reply: 'Our team will get back to you shortly.',
        sentiment: 'neutral',
        intent: 'general',
        extractedData: {},
        actions: [{ action: 'hand_off', toolName: HANDOFF, description: 'needs a person', payload: { title: 'Needs a person' }, confidence: 0.95, requiresConfirmation: false }],
      };
    },
  });
}

describe('KTDH-HANDOFF (D-399, OQ-RND-I-01): an inbound conversation promises no hand-off the business cannot take', () => {
  for (const [label, sight] of NO_HELPDESK_SIGHTS) {
    it(`RED-BEFORE: for ${label}, the prompt names no tool the sight refuses, says no one is notified and gives the contact route`, async () => {
      const { svc, prompts, toolSightFor } = inboundService(sight, 'not json');
      await svc.handleInboundMessage({ ...inbound });
      expect(toolSightFor).toHaveBeenCalledWith(BIZ);
      expect(prompts).toHaveLength(1);
      expect(prompts[0]).not.toContain(HANDOFF);
      expect(prompts[0]).not.toMatch(/hand_off/);
      expect(prompts[0]).toContain('crm_create_contact');
      expect(prompts[0]).toMatch(/no one on the team is notified/i);
      expect(prompts[0]).toContain(ROUTE.phone);
      expect(prompts[0]).toContain(ROUTE.email);
    });

    it(`RED-BEFORE: for ${label}, the reply the customer sees promises no follow-up and gives the contact route`, async () => {
      // The model's answer does not parse, so the fallback reply is what is sent and stored.
      const { svc } = inboundService(sight, 'not json');
      const out = await svc.handleInboundMessage({ ...inbound });
      expect(out.reply).not.toMatch(FOLLOW_UP_PROMISE);
      expect(out.reply).toContain(ROUTE.phone);
      // And a parsed reply that promises one is replaced, as is generateReply's.
      const parsed = inboundService(sight, 'not json');
      withModelHandOff(parsed.svc);
      const promised = await parsed.svc.handleInboundMessage({ ...inbound });
      expect(promised.reply).not.toMatch(FOLLOW_UP_PROMISE);
      expect(promised.reply).toContain(ROUTE.email);
      const replyOnly = inboundService(sight, 'not json');
      expect(await replyOnly.svc.generateReply({ ...inbound })).not.toMatch(FOLLOW_UP_PROMISE);
    });

    it(`RED-BEFORE: for ${label}, a hand-off the model still names is not run and is left for a human`, async () => {
      const { svc, executeToolDirectly } = inboundService(sight, 'not json');
      withModelHandOff(svc);
      const out = await svc.handleInboundMessage({ ...inbound });
      expect(executeToolDirectly).not.toHaveBeenCalled();
      expect(out.actions).toEqual([expect.objectContaining({ toolName: HANDOFF, requiresConfirmation: true })]);
    });
  }

  it('CONTROL: a business that sees the helpdesk module hands off as before: named in the prompt, run on the inbound surface, its reply unchanged', async () => {
    const plain = inboundService(SEES_HELPDESK, 'not json');
    const fallback = await plain.svc.handleInboundMessage({ ...inbound });
    expect(plain.prompts[0]).toContain(HANDOFF);
    expect(plain.prompts[0]).toMatch(/hand_off/);
    expect(plain.prompts[0]).not.toMatch(/no one on the team is notified/i);
    expect(fallback.reply).toMatch(/will respond shortly/);

    const { svc, executeToolDirectly } = inboundService(SEES_HELPDESK, 'not json');
    withModelHandOff(svc);
    const out = await svc.handleInboundMessage({ ...inbound });
    expect(executeToolDirectly).toHaveBeenCalledTimes(1);
    expect(executeToolDirectly).toHaveBeenCalledWith(
      BIZ,
      HANDOFF,
      { title: 'Needs a person' },
      undefined,
      expect.objectContaining({ surface: 'INBOUND_CONVERSATION', toolSight: SEES_HELPDESK }),
    );
    expect(out.actions[0].requiresConfirmation).toBe(false);
    expect(out.reply).toBe('Our team will get back to you shortly.');
  });
});

type ReceptionistSession = { instructions: string; tools: Array<{ name: string }> };
type VoiceGate = (b: string, n: string, a: Record<string, unknown>, c: unknown) => Promise<unknown>;

function phoneService(sight: KeyToolSight) {
  const toolSightFor = vi.fn(async () => sight);
  const executeToolByName = vi.fn(async () => ({ ok: true }));
  const svc = Object.assign(Object.create(PhoneVoiceService.prototype), {
    logger: quiet,
    flow: { toolSightFor, executeToolByName },
    prisma: {
      client: {
        businessBlueprint: { findUnique: vi.fn(async () => ({ identity: { name: 'Handoff Dental' }, operatingModel: {} })) },
        business: { findUnique: vi.fn(async () => ROUTE) },
      },
    },
  }) as PhoneVoiceService;
  const session = () =>
    (svc as unknown as { receptionistSession: (b: string) => Promise<ReceptionistSession & { ctx: Record<string, unknown> }> }).receptionistSession(BIZ);
  return { svc, session, toolSightFor, executeToolByName };
}

describe('KTDH-HANDOFF (D-399, OQ-RND-I-01): the phone receptionist offers and promises only what the sight admits', () => {
  for (const [label, sight] of NO_HELPDESK_SIGHTS) {
    it(`RED-BEFORE: for ${label}, the menu and the instructions name no hand-off and promise no call-back; they give the contact route`, async () => {
      const { session, toolSightFor } = phoneService(sight);
      const s = await session();
      expect(toolSightFor).toHaveBeenCalledWith(BIZ);
      expect(s.tools.map((t) => t.name)).toEqual(['calendar_check_conflicts', 'bookings_create_booking']);
      expect(s.instructions).not.toContain(HANDOFF);
      expect(s.instructions).not.toMatch(/support ticket|take a detailed message/i);
      expect(s.instructions).not.toMatch(/will have the team call back/i);
      expect(s.instructions).toContain(ROUTE.phone);
      expect(s.instructions).toMatch(/Handoff Dental/);
    });

    it(`RED-BEFORE: for ${label}, a refused booking tells the model to give the contact route, not a call-back`, async () => {
      const { svc, session, executeToolByName } = phoneService(sight);
      const s = await session();
      const out = (await (svc as unknown as { dispatchVoiceTool: VoiceGate }).dispatchVoiceTool(
        BIZ,
        'bookings_create_booking',
        { contactName: 'Ada', start: '2026-03-01T10:00:00Z' },
        { callSid: 'CA_1', ...s.ctx },
      )) as { error?: string };
      expect(executeToolByName).not.toHaveBeenCalled();
      expect(out.error).toMatch(/nothing was done/i);
      expect(out.error).not.toMatch(FOLLOW_UP_PROMISE);
      expect(out.error).toContain(ROUTE.phone);
    });
  }

  it('CONTROL: a business that sees the helpdesk module keeps the hand-off on the menu and the instructions as before', async () => {
    const { svc, session } = phoneService(SEES_HELPDESK);
    const s = await session();
    expect(s.tools.map((t) => t.name)).toEqual(['calendar_check_conflicts', 'bookings_create_booking', HANDOFF]);
    expect(s.instructions).toMatch(/take a detailed message as a support ticket/);
    expect(s.instructions).toMatch(/If you cannot help with something, say you will have the team call back\./);
    const out = (await (svc as unknown as { dispatchVoiceTool: VoiceGate }).dispatchVoiceTool(
      BIZ,
      'bookings_create_booking',
      { contactName: 'Ada', start: '2026-03-01T10:00:00Z' },
      { callSid: 'CA_1', ...s.ctx },
    )) as { error?: string };
    expect(out.error).toMatch(/Tell the caller the team will call them back to arrange a time\./);
  });
});
