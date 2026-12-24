import { describe, expect, it, vi } from 'vitest';
import { ConversationalAIService } from './conversational-ai.service';

describe('ConversationalAIService JSON response extraction', () => {
  function buildService(modelContent: string) {
    const executeToolDirectly = vi.fn(async () => ({ ok: true }));
    const svc = Object.assign(Object.create(ConversationalAIService.prototype), {
      logger: { log: vi.fn(), warn: vi.fn(), error: vi.fn() },
      MAX_HISTORY: 10,
      prisma: {
        client: {
          business: { findUnique: vi.fn(async () => ({ name: 'Test Biz', industry: 'retail', timezone: 'UTC', currency: 'TTD' })) },
          service: { findMany: vi.fn(async () => []) },
          contact: { findFirst: vi.fn(async () => ({ id: 'con_1' })) },
        },
      },
      events: { emit: vi.fn() },
      flowOrchestrator: {
        toolSightFor: vi.fn(async () => ({
          refusal: () => null,
          offered: () => true,
          allows: () => true,
        })),
        executeToolDirectly,
      },
      roleEngine: {
        detectRoleFromMessage: vi.fn(async () => undefined),
        getRoleDefinition: vi.fn(() => null),
        isToolAllowed: vi.fn(() => true),
      },
      governance: {
        evaluateAutoApproval: vi.fn(async () => ({ autoApproved: false, tier: 1, reason: 'review' })),
      },
      executionLog: { log: vi.fn(async () => undefined) },
      inbox: {
        recordInboundMessage: vi.fn(async () => ({ threadId: 'th_1' })),
        loadThreadHistory: vi.fn(async () => []),
        assignRole: vi.fn(async () => undefined),
        recordOutboundMessage: vi.fn(async () => undefined),
      },
      calendarIntel: { findAlternativeSlots: vi.fn(async () => []) },
      aiUsage: {
        trackAndComplete: vi.fn(async () => ({ content: modelContent })),
      },
      resolveContact: vi.fn(async () => ({ id: 'con_1' })),
      buildBusinessContext: vi.fn(async () => 'BUSINESS: Test Biz'),
      storeMessage: vi.fn(async () => undefined),
    }) as ConversationalAIService;
    return { svc };
  }

  it('parses valid JSON object returned by the model instead of falling back', async () => {
    const payload = JSON.stringify({
      reply: 'Your consultation is available Tuesday at 2 PM.',
      sentiment: 'positive',
      intent: 'booking_request',
      extractedData: { serviceType: 'consultation' },
      actions: [],
    });
    const { svc } = buildService(`\`\`\`json\n${payload}\n\`\`\``);
    const out = await svc.handleInboundMessage({
      businessId: 'biz_1',
      channel: 'whatsapp',
      from: '+18685550100',
      messageBody: 'Can I book a consultation?',
      messageId: 'msg_1',
    });

    expect(out.reply).toBe('Your consultation is available Tuesday at 2 PM.');
    expect(out.sentiment).toBe('positive');
    expect(out.intent).toBe('booking_request');
    expect(out.extractedData).toEqual({ serviceType: 'consultation' });
    expect(out.actions).toEqual([]);
  });

  it('falls back cleanly when the model returns non-JSON prose', async () => {
    const { svc } = buildService('Sorry, I am unable to format JSON right now.');
    const out = await svc.handleInboundMessage({
      businessId: 'biz_1',
      channel: 'whatsapp',
      from: '+18685550100',
      messageBody: 'Hello',
      messageId: 'msg_2',
    });

    expect(out.intent).toBe('general');
    expect(out.actions[0]?.action).toBe('log_conversation');
  });
});
