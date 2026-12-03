/**
 * KEY-TOOL-DOMAIN-HIDE (D-399, OQ-RND-I-01 default; review KTDH-correctness F3 and Part C): an inbound,
 * customer-facing conversation promises no human follow-up it cannot make.
 *
 * In v1 `helpdesk_create_ticket`, the memberless hand-off, is in a module v1 hides: a business with no helpdesk rows
 * does not see it, and one with rows sees it read-only, so the write is refused before anything is recorded (on
 * main an inbound hand-off left a pending proposal a human could see). The R&D record's default: the assistant gives
 * the business's own contact route instead of saying a human will follow up. So, for a business whose sight refuses
 * the hand-off, the ConversationalAIService prompt names no tool the sight refuses and says no one is notified; a
 * sentence of the reply that promises a follow-up is removed and the contact route appended, the rest of the reply
 * kept (an honest reply, such as a booking confirmation, is left alone); and a hand-off the model still names is not
 * run. A business that sees the helpdesk module whole (the test seam; no v1 business does) hands off as before.
 *
 * The phone receptionist's half is in phone-voice/phone-voice-stream-auth.spec.ts (through the public stream).
 */
import { describe, it, expect, vi } from 'vitest';
import { ConversationalAIService } from './conversational-ai.service';
import { keyToolSightFrom, keyToolSightOf, type KeyToolSight } from './key-tool-sight';

const BIZ = 'biz_handoff';
const HANDOFF = 'helpdesk_create_ticket';
const ROUTE = { phone: '+1 868 555 0100', email: 'hello@handoff.test', website: null };
const NO_ROUTE = { phone: null, email: null, website: null };
const quiet = { log: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() };

/** The base fallback's promise, and any "the team will get back to you" a model writes. */
const FOLLOW_UP_PROMISE = /get back to you|respond shortly|call (?:you|them) back|be in touch|will contact you/i;

const NO_HELPDESK_SIGHTS: Array<[string, KeyToolSight]> = [
  ['a business with no helpdesk rows', keyToolSightFrom(BIZ, [], {})],
  ['a business that holds helpdesk rows (read-only in v1)', keyToolSightFrom(BIZ, ['helpdesk'], {})],
];
const V1_SIGHT = NO_HELPDESK_SIGHTS[0][1];
const SEES_HELPDESK = keyToolSightOf(BIZ, (m) => (m.key === 'helpdesk' ? 'full' : 'off'));

type ModelAction = { action: string; toolName: string; description: string; payload: Record<string, unknown>; confidence: number; requiresConfirmation: boolean };
const HAND_OFF: ModelAction = { action: 'hand_off', toolName: HANDOFF, description: 'needs a person', payload: { title: 'Needs a person' }, confidence: 0.95, requiresConfirmation: false };

function inboundService(sight: KeyToolSight, route: Record<string, string | null> = ROUTE) {
  const prompts: string[] = [];
  const executeToolDirectly = vi.fn(async () => ({ ok: true }));
  const toolSightFor = vi.fn(async () => sight);
  const svc = Object.assign(Object.create(ConversationalAIService.prototype), {
    logger: quiet,
    MAX_HISTORY: 10,
    prisma: { client: { business: { findUnique: vi.fn(async () => route) }, whatsAppMessage: { findMany: vi.fn(async () => []) } } },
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
      // The model's answer does not parse, so unless a case sets one, the fallback reply is what is sent and stored.
      trackAndComplete: vi.fn(
        async (_b: string, _u: unknown, _k: string, req: { messages: Array<{ role: string; content: string }> }) => {
          prompts.push(req.messages[0].content);
          return { content: 'not json' };
        },
      ),
    },
    resolveContact: vi.fn(async () => ({ id: 'con_1' })),
    buildBusinessContext: vi.fn(async () => 'BUSINESS: Handoff Test'),
    storeMessage: vi.fn(async () => undefined),
  }) as ConversationalAIService;
  return { svc, prompts, executeToolDirectly, toolSightFor };
}

/**
 * The model's answer, as analyzeMessage would hand it back if it parsed (its JSON extraction cannot match an
 * object today): the real analyzeMessage still runs first, so the prompt is the real one.
 */
function withModelAnswer(svc: ConversationalAIService, reply: string, actions: ModelAction[] = []) {
  const real = (ConversationalAIService.prototype as unknown as { analyzeMessage: (...a: unknown[]) => Promise<unknown> }).analyzeMessage;
  Object.assign(svc, {
    analyzeMessage: async function (this: unknown, ...args: unknown[]) {
      await real.apply(this, args);
      return { reply, sentiment: 'neutral', intent: 'general', extractedData: {}, actions };
    },
  });
}

const inbound = { businessId: BIZ, channel: 'whatsapp' as const, from: '+18685550199', messageBody: 'I need a person please', messageId: 'm_1' };

/** Honest replies: no follow-up a person would have to make. Left exactly as the model wrote them. */
const HONEST = [
  'Our team will see you on Tuesday at 3pm.',
  'The staff will have your table ready at 7.',
  'Your booking is confirmed; our team will send a reminder email automatically.',
  'Please follow up with us at 555-1234 if needed.',
  'Feel free to be in touch any time at hello@x.com.',
  // Part D (D3): a contact with someone other than the customer, or from an automated system, is not a promise.
  'Our team will contact the courier for you.',
  'Our staff will contact the supplier and your order ships Friday.',
  "I've passed the date to the calendar.",
  'Expect a reply from our automated system within a minute.',
  "You'll hear from our booking system by SMS confirmation.",
];

/** Promises of a follow-up nobody will be told to make. Removed, the rest of the reply kept, the route appended. */
const PROMISES = [
  'Our team will get back to you shortly.',
  "We'll contact you soon.",
  "We'll reach out tomorrow.",
  "We'll get in touch shortly.",
  "We'll ring you back.",
  'We will respond within one business day.',
  "You'll hear back from us within 24 hours.",
  'Our manager will call you.',
  'A technician will call you.',
  'The owner will reply.',
  "I've passed your message to the team.",
  "I've escalated this to our support staff.",
  'Someone from the team is going to follow up.',
  'Expect a call from us later today.',
  'We’ll contact you soon.',
  // Part D (D3): other contact verbs, progressive forms, any subject, delegation and the passive.
  "We'll text you the details.",
  'We will message you tomorrow.',
  "We'll email you the details.",
  "We'll WhatsApp you.",
  "We'll let you know.",
  "We'll keep you posted.",
  "We'll come back to you.",
  "We'll be reaching out soon.",
  'Our support team will be reaching out.',
  'The clinic will contact you.',
  'Our receptionist will call you.',
  'Jane from our office will call you.',
  'Mike will call you back.',
  'Dr. Smith will call you back.',
  'Mr. Lee will call you back.',
  "I'll have someone call you.",
  'Your request has been forwarded to our team.',
  'The team has been notified.',
  "I've let the team know.",
  "We'll pass your message to the team.",
];

/** What is appended for ROUTE. */
const NEXT = "For anything I can't help with here, please call +1 868 555 0100 or email hello@handoff.test.";

/**
 * Part D (D2): exact outputs. A promise that holds an abbreviation leaves no fragment; the route is its own sentence
 * and goes before a sign-off, never glued after one; a URL, an emoji and a Spanish sentence are kept as written.
 */
const EXACT: Array<[string, string]> = [
  ['Our team will call you at approx. 3 p.m. tomorrow. Thanks!', `Thanks! ${NEXT}`],
  ["We'll call you at 3 p.m. on Tuesday.", `Thank you for your message. ${NEXT}`],
  ['Sure — we\'ll be in touch, e.g. by Friday. Cheers', `Cheers. ${NEXT}`],
  ["Thanks! We'll get back to you soon 🙏\n\nBest,\nSunny Spa Team", `Thanks! ${NEXT}\n\nBest,\nSunny Spa Team`],
  ["Happy to help with prices. We'll call you back.\n\n— Sales Key", `Happy to help with prices. ${NEXT}\n\n— Sales Key`],
  ["Thanks for asking. We'll call you back. — Sales Key", `Thanks for asking. ${NEXT} — Sales Key`],
  ["We'll call you back!!! Thanks", `Thanks. ${NEXT}`],
  [
    "Mira https://example.com/a.b?c=1 para precios. Thanks for writing 😊. We'll call you back. ¡Nos vemos pronto!",
    `Mira https://example.com/a.b?c=1 para precios. Thanks for writing 😊. ¡Nos vemos pronto! ${NEXT}`,
  ],
];

describe('KTDH-HANDOFF (D-399, OQ-RND-I-01): an inbound conversation promises no hand-off the business cannot take', () => {
  for (const [label, sight] of NO_HELPDESK_SIGHTS) {
    it(`RED-BEFORE: for ${label}, the prompt names no tool the sight refuses, says no one is notified and gives the contact route`, async () => {
      const { svc, prompts, toolSightFor } = inboundService(sight);
      await svc.handleInboundMessage({ ...inbound });
      expect(prompts).toHaveLength(1);
      expect(prompts[0]).not.toContain(HANDOFF);
      expect(prompts[0]).not.toMatch(/hand_off/);
      expect(prompts[0]).toContain('crm_create_contact');
      expect(prompts[0]).toMatch(/no one on the team is notified/i);
      expect(prompts[0]).toContain(ROUTE.phone);
      expect(prompts[0]).toContain(ROUTE.email);
      expect(toolSightFor).toHaveBeenCalledWith(BIZ);
    });

    it(`RED-BEFORE: for ${label}, the fallback reply the customer sees promises no follow-up and gives the contact route`, async () => {
      const { svc } = inboundService(sight);
      const out = await svc.handleInboundMessage({ ...inbound });
      expect(out.reply).not.toMatch(FOLLOW_UP_PROMISE);
      expect(out.reply).toContain(ROUTE.phone);
      const replyOnly = inboundService(sight);
      const generated = await replyOnly.svc.generateReply({ ...inbound });
      expect(generated).not.toMatch(FOLLOW_UP_PROMISE);
      expect(generated).toContain(ROUTE.email);
    });

    it(`RED-BEFORE: for ${label}, a hand-off the model still names is not run and is left for a human`, async () => {
      const { svc, executeToolDirectly } = inboundService(sight);
      withModelAnswer(svc, 'Thanks, noted.', [HAND_OFF]);
      const out = await svc.handleInboundMessage({ ...inbound });
      expect(executeToolDirectly).not.toHaveBeenCalled();
      expect(out.actions).toEqual([expect.objectContaining({ toolName: HANDOFF, requiresConfirmation: true })]);
    });
  }

  it('RED-BEFORE: for a business whose row holds no phone, email or website, the prompt and the reply point to its other channels, not to a follow-up', async () => {
    const { svc, prompts } = inboundService(V1_SIGHT, NO_ROUTE);
    const out = await svc.handleInboundMessage({ ...inbound });
    expect(prompts[0]).toMatch(/no one on the team is notified/i);
    expect(prompts[0]).toMatch(/another of the business's channels/i);
    expect(prompts[0]).not.toMatch(/\b(?:call|email|visit) (?:null|undefined)\b/);
    expect(out.reply).not.toMatch(FOLLOW_UP_PROMISE);
    expect(out.reply).toMatch(/another of our channels/i);
    expect(out.reply).not.toMatch(/usual phone/i);
  });

  describe('the reply, sentence by sentence (v1: no business can take the hand-off)', () => {
    for (const sentence of HONEST) {
      it(`CONTROL: an honest reply is left exactly as written: "${sentence}"`, async () => {
        const { svc } = inboundService(V1_SIGHT);
        const reply = `Thanks for your message. ${sentence}`;
        withModelAnswer(svc, reply);
        expect((await svc.handleInboundMessage({ ...inbound })).reply).toBe(reply);
      });
    }

    for (const sentence of PROMISES) {
      it(`RED-BEFORE: the promising sentence is removed, the rest kept and the contact route appended: "${sentence}"`, async () => {
        const { svc } = inboundService(V1_SIGHT);
        withModelAnswer(svc, `Thanks for asking about our prices. ${sentence} Have a great day!`);
        const out = (await svc.handleInboundMessage({ ...inbound })).reply;
        expect(out).not.toContain(sentence);
        expect(out).toContain('Thanks for asking about our prices.');
        expect(out).toContain('Have a great day!');
        expect(out).toContain(ROUTE.phone);
      });
    }

    for (const [reply, expected] of EXACT) {
      it(`Part D: exact output, no fragment and no glued sign-off (all but the URL, emoji and Spanish reply are RED-BEFORE): ${JSON.stringify(reply)}`, async () => {
        const { svc } = inboundService(V1_SIGHT);
        withModelAnswer(svc, reply);
        expect((await svc.handleInboundMessage({ ...inbound })).reply).toBe(expected);
      });
    }

    it('RED-BEFORE: a reply that is nothing but a promise becomes the contact route; with no route, the other channels', async () => {
      const { svc } = inboundService(V1_SIGHT);
      withModelAnswer(svc, "We'll get back to you soon.");
      const out = (await svc.handleInboundMessage({ ...inbound })).reply;
      expect(out).not.toMatch(FOLLOW_UP_PROMISE);
      expect(out).toContain(ROUTE.email);
      const bare = inboundService(V1_SIGHT, NO_ROUTE);
      withModelAnswer(bare.svc, "We'll get back to you soon.");
      const none = (await bare.svc.handleInboundMessage({ ...inbound })).reply;
      expect(none).not.toMatch(FOLLOW_UP_PROMISE);
      expect(none).toMatch(/another of our channels/i);
    });
  });

  it('CONTROL: a business that sees the helpdesk module hands off as before: named in the prompt, run on the inbound surface, its replies unchanged', async () => {
    const plain = inboundService(SEES_HELPDESK);
    const fallback = await plain.svc.handleInboundMessage({ ...inbound });
    expect(plain.prompts[0]).toContain(HANDOFF);
    expect(plain.prompts[0]).toMatch(/hand_off/);
    expect(plain.prompts[0]).not.toMatch(/no one on the team is notified/i);
    expect(fallback.reply).toMatch(/will respond shortly/);

    const { svc, executeToolDirectly } = inboundService(SEES_HELPDESK);
    withModelAnswer(svc, 'Our team will get back to you shortly.', [HAND_OFF]);
    const out = await svc.handleInboundMessage({ ...inbound });
    expect(executeToolDirectly).toHaveBeenCalledTimes(1);
    expect(executeToolDirectly).toHaveBeenCalledWith(
      BIZ,
      HANDOFF,
      { title: 'Needs a person' },
      undefined,
      expect.objectContaining({ surface: 'INBOUND_CONVERSATION' }),
    );
    expect(out.actions[0].requiresConfirmation).toBe(false);
    expect(out.reply).toBe('Our team will get back to you shortly.');
  });

  it('RED-BEFORE (the seam): the hand-off is dispatched with the sight the turn resolved, read once', async () => {
    const { svc, executeToolDirectly, toolSightFor } = inboundService(SEES_HELPDESK);
    withModelAnswer(svc, 'Thanks, noted.', [HAND_OFF]);
    await svc.handleInboundMessage({ ...inbound });
    expect(executeToolDirectly).toHaveBeenCalledWith(
      BIZ,
      HANDOFF,
      { title: 'Needs a person' },
      undefined,
      expect.objectContaining({ surface: 'INBOUND_CONVERSATION', toolSight: SEES_HELPDESK }),
    );
    expect(toolSightFor).toHaveBeenCalledTimes(1);
  });
});
