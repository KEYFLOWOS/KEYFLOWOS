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
import { inboundNoHandoffNextStep, promisesHumanFollowUp, withoutFollowUpPromises } from './memberless-handoff';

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
  // Part F (F2): an automated sender's own clause stays honest once only its subject, verb and "you" are set aside.
  'Our system will email you a confirmation shortly.',
  'Our automated system is going to call you back to confirm.',
  'The booking app will text you a reminder the day before.',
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
  // Part E (E3): "app" or "system" in the sentence is not an automated sender unless it is the subject.
  'Our app team will call you.',
  'Someone will call you about the booking app.',
  'The system admin will call you back.',
  // Part F (F2): a person's promise in the same sentence as an automated sender's clause.
  'Our system will send you a confirmation and our team will call you to confirm the time.',
  'Our booking system will email you and our manager will call you.',
  'The booking app will text you a link, then someone will call you.',
  'Our system will log this and a member of staff will get back to you.',
  "The app will notify you, and we'll call you back.",
  'Our system will text you; the team will call you.',
  // Part F (F2): the automated noun must end the noun phrase ("our app support team" is people).
  'Expect a call from our app support team.',
  'Expect a call from the system administrator.',
];

/** What is appended for ROUTE. */
const NEXT = "For anything I can't help with here, please call +1 868 555 0100 or email hello@handoff.test.";

/**
 * Part D (D2): exact outputs. A promise that holds an abbreviation leaves no fragment; the route is its own sentence
 * and goes before a sign-off, never glued after one; a URL, an emoji and a Spanish sentence are kept as written.
 */
/**
 * Part E (E2): the edit is line by line and keeps the layout. Only promise sentences are removed, inside their own
 * line; a line left empty is dropped (with the blank line it leaves doubled); no line is joined to another, no
 * punctuation is added and the route is never put inside the text: it is the reply's last paragraph ("\n\n" +
 * route), after any sign-off. A reply that was nothing but promises is the route alone.
 */
const EXACT: Array<[string, string]> = [
  // Part D's pinned strings, now in the append-at-the-end form.
  ['Our team will call you at approx. 3 p.m. tomorrow. Thanks!', `Thanks!\n\n${NEXT}`],
  ["We'll call you at 3 p.m. on Tuesday.", NEXT],
  ["Sure — we'll be in touch, e.g. by Friday. Cheers", `Cheers\n\n${NEXT}`],
  ["Thanks! We'll get back to you soon 🙏\n\nBest,\nSunny Spa Team", `Thanks!\n\nBest,\nSunny Spa Team\n\n${NEXT}`],
  ["Happy to help with prices. We'll call you back.\n\n— Sales Key", `Happy to help with prices.\n\n— Sales Key\n\n${NEXT}`],
  ["Thanks for asking. We'll call you back. — Sales Key", `Thanks for asking. — Sales Key\n\n${NEXT}`],
  ["We'll call you back!!! Thanks", `Thanks\n\n${NEXT}`],
  [
    "Mira https://example.com/a.b?c=1 para precios. Thanks for writing 😊. We'll call you back. ¡Nos vemos pronto!",
    `Mira https://example.com/a.b?c=1 para precios. Thanks for writing 😊. ¡Nos vemos pronto!\n\n${NEXT}`,
  ],
  // Part E (E2a): a greeting or sign-off with no sentence of its own.
  ["We'll call you back.\n\nBest,\nSunny Spa", `Best,\nSunny Spa\n\n${NEXT}`],
  ["Hi Maria,\n\nWe'll call you back today.\n\nKind regards,\nAna", `Hi Maria,\n\nKind regards,\nAna\n\n${NEXT}`],
  ["Hello,\nWe'll get back to you soon", `Hello,\n\n${NEXT}`],
  ['Our team will call you.\n\nThanks,\nAna\nManager, Sunny Spa', `Thanks,\nAna\nManager, Sunny Spa\n\n${NEXT}`],
  // Part E (E2b): a list or "Key: value" lines are kept whole, the route after them.
  [
    "Here is what we offer:\n- Haircut $20\n- Colour $50\nWe'll call you back with availability.",
    `Here is what we offer:\n- Haircut $20\n- Colour $50\n\n${NEXT}`,
  ],
  ["We'll call you back with availability.\n- Haircut $20\n- Colour $50", `- Haircut $20\n- Colour $50\n\n${NEXT}`],
  ["Price: $20\nDuration: 1 hour\nWe'll call you back", `Price: $20\nDuration: 1 hour\n\n${NEXT}`],
  // Part E (E2c): no sentence break before a lower-case letter or a digit, so the whole promise goes.
  ["On Jan. 5 we'll call you.", NEXT],
  ["Mon. we'll call you back.", NEXT],
  // A listed abbreviation that ends a sentence, before a sentence that starts as a reply's sentences do.
  ["Visit us at No. 12 Main St. We'll call you back.", `Visit us at No. 12 Main St.\n\n${NEXT}`],
  ["We close at 5 p.m. We'll call you back tomorrow.", `We close at 5 p.m.\n\n${NEXT}`],
  ["Prices start at $40.\nWe'll call you back.\nThanks for your patience.", `Prices start at $40.\nThanks for your patience.\n\n${NEXT}`],
  // Part F (F3): a CRLF reply keeps its line ending on the edited line and around the route.
  ["Hi,\r\nThanks! We'll call you back.\r\nAna", `Hi,\r\nThanks!\r\nAna\r\n\r\n${NEXT}`],
  // Part F (F2): the person's promise after an automated sender's clause goes; the reply's other lines stay.
  [
    'Booked for Tuesday at 3pm.\nOur system will send you a confirmation and our team will call you to confirm the time.',
    `Booked for Tuesday at 3pm.\n\n${NEXT}`,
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
      it(`RED-BEFORE (Part E): exact output, line by line, the route last: ${JSON.stringify(reply)}`, async () => {
        const { svc } = inboundService(V1_SIGHT);
        withModelAnswer(svc, reply);
        const out = (await svc.handleInboundMessage({ ...inbound })).reply;
        expect(out).toBe(expected);
        // Regression guards: no punctuation glued to a greeting, sign-off or list header, and every input line that
        // holds no promise is in the reply unchanged (compared without its line ending, "\n" or "\r\n").
        expect(out).not.toMatch(/,\.|:\./);
        const outLines = out.split(/\r?\n/);
        for (const line of reply.split(/\r?\n/)) {
          if (!promisesHumanFollowUp(line)) expect(outLines, `kept as written: ${JSON.stringify(line)}`).toContain(line);
        }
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

describe('KTDH-HANDOFF review S-1, S-2, S-3: the promise detector and the edit stay linear on long runs of whitespace', () => {
  it('RED-BEFORE: a 50k-character whitespace run after an automated sender is read in well under a second', () => {
    const gap = ' '.repeat(50_000);
    const started = performance.now();
    expect(promisesHumanFollowUp(`Our system${gap}x`)).toBe(false);
    expect(promisesHumanFollowUp(`The booking app${gap}\t${gap}x`)).toBe(false);
    const elapsed = performance.now() - started;
    // Linear matching takes milliseconds here; the quadratic form took seconds.
    expect(elapsed, `detector took ${elapsed.toFixed(0)} ms`).toBeLessThan(1000);
  });

  it('RED-BEFORE (S-2): the delegation and "let … know" readers stay linear on a long whitespace run', () => {
    const gap = ' '.repeat(20_000);
    const started = performance.now();
    expect(promisesHumanFollowUp(`I will have${gap}x`)).toBe(false);
    expect(promisesHumanFollowUp(`We've let the${gap}x`)).toBe(false);
    const elapsed = performance.now() - started;
    expect(elapsed, `detector took ${elapsed.toFixed(0)} ms`).toBeLessThan(1000);
  });

  it('CONTROL (S-2): delegation and "let … know" are still read as promises', () => {
    expect(promisesHumanFollowUp("I'll have someone call you back.")).toBe(true);
    expect(promisesHumanFollowUp('I will ask the team to contact you.')).toBe(true);
    expect(promisesHumanFollowUp("I've let the team know.")).toBe(true);
    expect(promisesHumanFollowUp("We've let our front desk staff know.")).toBe(true);
  });

  it('RED-BEFORE (S-3): an edited reply drops a long run of leading blank lines in linear time', () => {
    const reply = `${'\n'.repeat(200_000)}Thanks for your message. We'll call you back.`;
    const started = performance.now();
    const out = withoutFollowUpPromises(reply, null);
    const elapsed = performance.now() - started;
    expect(out).toBe(`Thanks for your message.\n\n${inboundNoHandoffNextStep(null)}`);
    expect(elapsed, `edit took ${elapsed.toFixed(0)} ms`).toBeLessThan(1000);
  });

  it('CONTROL: the automated sender is still excused and a person still promises', () => {
    expect(promisesHumanFollowUp('Our system will email you a confirmation.')).toBe(false);
    expect(promisesHumanFollowUp("Our app'll text you a reminder the day before.")).toBe(false);
    expect(promisesHumanFollowUp('Our system will send you a confirmation and our team will call you.')).toBe(true);
    expect(promisesHumanFollowUp('The system admin will call you.')).toBe(true);
  });
});

describe('FU-KTDH-DETECTOR-RESIDUALS: English phrasings, Spanish/French promises, S-4 bound, and non-string reply guard', () => {
  it.each([
    "We'll give you a call.",
    "We'll give you a ring shortly.",
    "We'll drop you a line.",
    'We will be in contact soon.',
    'Someone will be with you shortly.',
    'A human will take over.',
    'Expect to hear from us soon.',
    "We'll call.",
  ])('detects residual English promise: %s', (sentence) => {
    expect(promisesHumanFollowUp(sentence)).toBe(true);
  });

  it.each([
    'Te contactaremos pronto.',
    'Nos pondremos en contacto contigo mañana.',
    'Te llamaremos en breve.',
    'Alguien de nuestro equipo te llamará pronto.',
    'Nous vous rappellerons bientôt.',
    'Nous vous contacterons sous peu.',
    "Quelqu'un de notre équipe vous contactera.",
  ])('detects non-English (Spanish/French) follow-up promise: %s', (sentence) => {
    expect(promisesHumanFollowUp(sentence)).toBe(true);
  });

  it('control: honest Spanish and French confirmations without a human follow-up promise stay untouched', () => {
    expect(promisesHumanFollowUp('Su cita está confirmada para el martes a las 3pm.')).toBe(false);
    expect(promisesHumanFollowUp('Votre rendez-vous est confirmé pour mardi à 15h.')).toBe(false);
  });

  it('S-4: bounded automated-sender lookahead stays linear on a 50k-character tail after Expect a reply', () => {
    const tail = 'a'.repeat(50_000);
    const started = performance.now();
    expect(promisesHumanFollowUp(`Expect a reply ${tail}`)).toBe(true);
    const elapsed = performance.now() - started;
    expect(elapsed, `S-4 detector took ${elapsed.toFixed(0)} ms`).toBeLessThan(1000);
    expect(promisesHumanFollowUp('Expect a reply from our automated system within a minute.')).toBe(false);
  });

  it('guards withoutFollowUpPromises and honestReply against non-string model output (fails safe)', async () => {
    const fallback = `Thank you for your message. ${inboundNoHandoffNextStep(ROUTE)}`;
    expect(withoutFollowUpPromises(null as unknown as string, ROUTE)).toBe(fallback);
    expect(withoutFollowUpPromises(undefined as unknown as string, ROUTE)).toBe(fallback);
    expect(withoutFollowUpPromises({ bad: true } as unknown as string, ROUTE)).toBe(fallback);

    const { svc } = inboundService(V1_SIGHT, ROUTE);
    withModelAnswer(svc, null as unknown as string);
    const res = await svc.handleInboundMessage(inbound);
    expect(res.reply).toBe(fallback);
  });
});
