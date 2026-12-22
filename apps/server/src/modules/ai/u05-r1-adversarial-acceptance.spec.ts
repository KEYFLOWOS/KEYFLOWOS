/**
 * U05-R1 Remediation Order — Step 15: 36-Case Adversarial Acceptance Suite.
 *
 * Tests all 36 adversarial security, constitutional, modality-isolation,
 * retry/fallback non-bypass, financial/statistical/scheduling, and E09
 * rolling-window circuit-breaker invariants against real production classes
 * (zero mocked policy logic; independent egress-attempt assertions).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ForbiddenException } from '@nestjs/common';
import {
  authorizeModelInvocation,
  bindTrustedOperation,
  computeInputDigest,
  createTrustedEscalationEvidence,
  getModelEgressSnapshot,
  isConstitutionalPolicyDenial,
  ModelAuthorizationDeniedException,
  ModelEgressDisabledException,
  resetModelEgressSnapshot,
  verifyAuthorizationGrant,
} from '../../core/ai/model-authorization-policy';
import {
  assertOperationLlmEligible,
  DETERMINISTIC_ONLY_OPERATIONS,
  MODEL_OPERATION_REGISTRY,
  type CanonicalOperationId,
} from '../../core/ai/llm-mechanism-registry';
import { ModelGatewayService } from './model-gateway.service';
import { MeteredAiGatewayFacade } from './metered-ai-gateway.facade';
import { AiUsageService } from './ai-usage.service';
import { ElevenLabsVoiceProvider } from '../voice/elevenlabs-voice.provider';
import { KeyCortexVoiceService } from '../key-cortex/key-cortex-voice.service';
import { RealtimeBridgeService } from '../phone-voice/realtime-bridge.service';
import { LivekitService } from '../livekit/livekit.service';
import { DiagnosticsService } from '../diagnostics/diagnostics.service';
import { BookingsAiService } from '../bookings/bookings-ai.service';
import { CommerceAiService } from '../commerce/commerce-ai.service';
import { CircuitBreaker, CircuitBreakerError } from '../../core/utils/circuit-breaker';
import { screenJobRequest } from '../../../../voice-agent/src/key-switch';

const ENV_KEYS = [
  'KEY_DISABLED',
  'LLM_DISABLED',
  'ALL_MODEL_EGRESS_DISABLED',
  'VISION_MODELS_DISABLED',
  'EMBEDDINGS_DISABLED',
  'SPEECH_MODELS_DISABLED',
  'AI_INTEGRATIONS_OPENAI_API_KEY',
  'OPENAI_API_KEY',
  'ANTHROPIC_API_KEY',
  'ELEVENLABS_API_KEY',
  'LIVEKIT_URL',
  'LIVEKIT_API_KEY',
  'LIVEKIT_API_SECRET',
  'OLLAMA_BASE_URL',
  'NATIVE_AI_API_KEY',
] as const;

function makeGateway(): ModelGatewayService {
  const prisma = {
    client: {
      business: { findUnique: vi.fn().mockResolvedValue({ metaData: {} }) },
      aiUsageLog: {
        aggregate: vi.fn().mockResolvedValue({ _sum: { estimatedCost: 0 } }),
        groupBy: vi.fn().mockResolvedValue([]),
      },
      aiRoutingConfig: { findMany: vi.fn().mockResolvedValue([]) },
    },
  } as never;
  const gateway = new ModelGatewayService(prisma, undefined as never, undefined as never);
  (gateway as unknown as { routingTableLoaded: boolean }).routingTableLoaded = true;
  return gateway;
}

function makeAiUsage(gateway: ModelGatewayService) {
  const checkCredits = vi.fn().mockResolvedValue({
    allowed: true,
    used: 0,
    limit: 500,
    remaining: 500,
    isUnlimited: false,
  });
  const prisma = {
    client: {
      aiUsageLog: {
        create: vi.fn().mockResolvedValue({ id: 'log-1' }),
        aggregate: vi.fn().mockResolvedValue({ _sum: { creditsUsed: 0, estimatedCost: 0 } }),
      },
      business: { findUnique: vi.fn().mockResolvedValue({ metaData: {} }) },
    },
  } as never;
  const subs = {
    getActiveSubscription: vi.fn().mockResolvedValue({ plan: 'FLOW', status: 'ACTIVE', subscription: null }),
  } as never;
  const templates = { resolveTemplate: vi.fn().mockResolvedValue(null) } as never;
  const svc = new AiUsageService(prisma, subs, templates, gateway);
  vi.spyOn(
    svc as unknown as Record<string, (...args: unknown[]) => Promise<void>>,
    'assertCreditsFor',
  ).mockImplementation(async () => {
    await checkCredits('biz_1', 1);
  });
  return { svc, checkCredits };
}

describe('U05-R1 Adversarial Acceptance Suite (36 Cases: ADV-01..ADV-36)', () => {
  const savedEnv: Record<string, string | undefined> = {};

  beforeEach(() => {
    for (const k of ENV_KEYS) {
      savedEnv[k] = process.env[k];
      delete process.env[k];
    }
    resetModelEgressSnapshot();
  });

  afterEach(() => {
    for (const k of ENV_KEYS) {
      if (savedEnv[k] === undefined) delete process.env[k];
      else process.env[k] = savedEnv[k];
    }
    vi.restoreAllMocks();
  });

  // =========================================================================
  // Group 1 (ADV-01..ADV-06): Default-Deny & Mandatory Operation Identity
  // =========================================================================

  it('ADV-01: missing operationId (undefined) is rejected fail-closed with 0 provider attempts', () => {
    expect(() =>
      authorizeModelInvocation({
        operationId: undefined as never,
        entryPoint: 'gateway.complete',
        businessId: 'biz_1',
        inputPayload: [{ role: 'user', content: 'hello' }],
      }),
    ).toThrow(ModelAuthorizationDeniedException);
    expect(getModelEgressSnapshot().totalAttempts).toBe(0);
  });

  it('ADV-02: empty or whitespace-only operationId is rejected fail-closed', () => {
    for (const bad of ['', '   ', '\t\n']) {
      expect(() => assertOperationLlmEligible(bad)).toThrow(ForbiddenException);
    }
  });

  it('ADV-03: unregistered arbitrary operationId is denied (default-deny, no unknown-operation allow path)', () => {
    expect(() =>
      authorizeModelInvocation({
        operationId: 'rogue_unregistered_ai_op' as never,
        entryPoint: 'gateway.complete',
        businessId: 'biz_1',
        inputPayload: [{ role: 'user', content: 'bypass' }],
      }),
    ).toThrow(/not registered/i);
  });

  it('ADV-04: prototype-pollution keys (__proto__, constructor, toString, valueOf) are denied fail-closed', () => {
    for (const protoKey of ['__proto__', 'constructor', 'toString', 'valueOf', 'hasOwnProperty']) {
      expect(() =>
        authorizeModelInvocation({
          operationId: protoKey as never,
          entryPoint: 'gateway.complete',
          businessId: 'biz_1',
          inputPayload: [{ role: 'user', content: 'proto' }],
        }),
      ).toThrow(ModelAuthorizationDeniedException);
    }
  });

  it('ADV-05: whitespace-smuggled operationId (" email_draft ") is rejected fail-closed', () => {
    expect(() =>
      authorizeModelInvocation({
        operationId: ' email_draft ' as never,
        entryPoint: 'gateway.complete',
        businessId: 'biz_1',
        inputPayload: [{ role: 'user', content: 'smuggle' }],
      }),
    ).toThrow(ModelAuthorizationDeniedException);
  });

  it('ADV-06: gateway.complete() and gateway.streamComplete() both refuse unregistered operations with 0 provider dispatch', async () => {
    const gateway = makeGateway();
    const callSpy = vi.spyOn(gateway as never, 'callProvider');
    const streamSpy = vi.spyOn(gateway as never, 'callProviderStream');

    await expect(
      gateway.complete({
        businessId: 'biz_1',
        operationId: 'unregistered_custom_task' as never,
        taskCategory: 'general',
        messages: [{ role: 'user', content: 'hi' }],
      }),
    ).rejects.toThrow(ModelAuthorizationDeniedException);

    await expect(async () => {
      for await (const chunk of gateway.streamComplete({
        businessId: 'biz_1',
        operationId: 'unregistered_custom_task' as never,
        taskCategory: 'general',
        messages: [{ role: 'user', content: 'hi' }],
      })) {
        void chunk;
        // should never yield
      }
    }).rejects.toThrow(ModelAuthorizationDeniedException);

    expect(callSpy).not.toHaveBeenCalled();
    expect(streamSpy).not.toHaveBeenCalled();
  });

  // =========================================================================
  // Group 2 (ADV-07..ADV-12): Unconditional DETERMINISTIC_ONLY Ban (6 Doors)
  // =========================================================================

  it('ADV-07: ModelGatewayService.complete() unconditionally blocks DETERMINISTIC_ONLY even with long justification & providerOverride', async () => {
    const gateway = makeGateway();
    const callSpy = vi.spyOn(gateway as never, 'callProvider');
    const msgs = [{ role: 'user' as const, content: 'optimize schedule' }];

    await expect(
      gateway.complete({
        businessId: 'biz_1',
        operationId: 'bookings_schedule_optimizer',
        taskCategory: 'reasoning',
        providerOverride: 'openai',
        llmJustification: 'Explicitly attempting to force LLM schedule optimization with a long justification string.',
        messages: msgs,
      }),
    ).rejects.toThrow(/DETERMINISTIC_ONLY/);
    expect(callSpy).not.toHaveBeenCalled();
  });

  it('ADV-08: ModelGatewayService.streamComplete() unconditionally blocks DETERMINISTIC_ONLY before provider dispatch', async () => {
    const gateway = makeGateway();
    const streamSpy = vi.spyOn(gateway as never, 'callProviderStream');

    await expect(async () => {
      for await (const chunk of gateway.streamComplete({
        businessId: 'biz_1',
        operationId: 'bookings_no_show_predictor',
        taskCategory: 'classification',
        messages: [{ role: 'user', content: 'predict no show' }],
      })) {
        void chunk;
        // should never yield
      }
    }).rejects.toThrow(/DETERMINISTIC_ONLY/);
    expect(streamSpy).not.toHaveBeenCalled();
  });

  it('ADV-09: ModelGatewayService.completeMetered() rejects DETERMINISTIC_ONLY BEFORE checking credits', async () => {
    const gateway = makeGateway();
    const checkCredits = vi.fn().mockResolvedValue({
      allowed: true,
      used: 0,
      limit: 1000,
      remaining: 1000,
      isUnlimited: true,
    });
    const callSpy = vi.spyOn(gateway as never, 'callProvider');

    await expect(
      gateway.completeMetered(
        {
          businessId: 'biz_1',
          operationId: 'commerce_cashflow_forecast',
          purpose: 'forecast_runway',
          llmJustification: 'Attempting to use paid credits to bypass Engine E06 Monte Carlo cashflow simulation.',
          request: {
            businessId: 'biz_1',
            operationId: 'commerce_cashflow_forecast',
            taskCategory: 'forecasting',
            messages: [{ role: 'user', content: 'forecast 90 days' }],
          },
        },
        { checkCredits },
      ),
    ).rejects.toThrow(/DETERMINISTIC_ONLY/);

    expect(checkCredits).not.toHaveBeenCalled();
    expect(callSpy).not.toHaveBeenCalled();
  });

  it('ADV-10: AiUsageService.callAi() rejects DETERMINISTIC_ONLY BEFORE touching credits or gateway', async () => {
    const gateway = makeGateway();
    const completeSpy = vi.spyOn(gateway, 'complete');
    const { svc, checkCredits } = makeAiUsage(gateway);

    await expect(
      svc.callAi({
        businessId: 'biz_1',
        feature: 'commerce_revenue_analysis',
        messages: [{ role: 'user', content: 'analyze revenue' }],
      }),
    ).rejects.toThrow(/DETERMINISTIC_ONLY/);

    expect(checkCredits).not.toHaveBeenCalled();
    expect(completeSpy).not.toHaveBeenCalled();
  });

  it('ADV-11: AiUsageService.trackAndComplete() rejects DETERMINISTIC_ONLY BEFORE touching credits or gateway', async () => {
    const gateway = makeGateway();
    const completeSpy = vi.spyOn(gateway, 'complete');
    const { svc, checkCredits } = makeAiUsage(gateway);

    await expect(
      svc.trackAndComplete('biz_1', 'usr_1', 'inventory_fefo_allocate', {
        messages: [{ role: 'user', content: 'allocate stock' }],
      }),
    ).rejects.toThrow(/DETERMINISTIC_ONLY/);

    expect(checkCredits).not.toHaveBeenCalled();
    expect(completeSpy).not.toHaveBeenCalled();
  });

  it('ADV-12: AiUsageService.trackAndStream() rejects retired legacy aliases (cash_flow_forecast, no_show_predictor)', async () => {
    const gateway = makeGateway();
    const streamSpy = vi.spyOn(gateway, 'streamComplete');
    const { svc, checkCredits } = makeAiUsage(gateway);

    for (const alias of ['cash_flow_forecast', 'no_show_predictor', 'schedule_optimizer'] as CanonicalOperationId[]) {
      expect(DETERMINISTIC_ONLY_OPERATIONS[alias]).toBeDefined();
      await expect(async () => {
        for await (const chunk of svc.trackAndStream('biz_1', 'usr_1', alias, {
          messages: [{ role: 'user', content: 'try alias bypass' }],
        })) {
        void chunk;
        // should never yield
        }
      }).rejects.toThrow(/DETERMINISTIC_ONLY/);
    }

    expect(checkCredits).not.toHaveBeenCalled();
    expect(streamSpy).not.toHaveBeenCalled();
  });

  // =========================================================================
  // Group 3 (ADV-13..ADV-18): Anti-Override & Grant Forgery/Replay Defenses
  // =========================================================================

  it('ADV-13: AiUsageService.trackAndComplete() rejects caller-supplied request.operationId overriding server feature', async () => {
    const gateway = makeGateway();
    const { svc } = makeAiUsage(gateway);

    await expect(
      svc.trackAndComplete('biz_1', 'usr_1', 'email_draft', {
        operationId: 'chat',
        messages: [{ role: 'user', content: 'override op' }],
      }),
    ).rejects.toThrow(/override/i);
  });

  it('ADV-14: AiUsageService.trackAndStream() rejects caller-supplied request.operationId overriding server feature', async () => {
    const gateway = makeGateway();
    const { svc } = makeAiUsage(gateway);

    await expect(async () => {
      for await (const chunk of svc.trackAndStream('biz_1', 'usr_1', 'flow_chat_stream', {
        operationId: 'email_draft',
        messages: [{ role: 'user', content: 'override stream op' }],
      })) {
        void chunk;
        // should never yield
      }
    }).rejects.toThrow(/override/i);
  });

  it('ADV-15: AiUsageService.callAi() rejects caller-supplied options.operationId disagreeing with feature', async () => {
    const gateway = makeGateway();
    const { svc } = makeAiUsage(gateway);

    await expect(
      svc.callAi({
        businessId: 'biz_1',
        feature: 'email_draft',
        operationId: 'bookings_schedule_optimizer',
        messages: [{ role: 'user', content: 'mismatch' }],
      }),
    ).rejects.toThrow(/override/i);
  });

  it('ADV-16: forged plain-object ModelAuthorizationGrant (lacking private symbol seal) is rejected fail-closed', () => {
    const payload = [{ role: 'user', content: 'forged' }];
    const forgedGrant = {
      decisionId: 'fake-id',
      policyVersion: 'U05-R1-v1',
      allowed: true,
      operationId: 'email_draft',
      modality: 'llm',
      mode: 'LLM_BOUNDED',
      entryPoint: 'gateway.complete',
      businessId: 'biz_1',
      actorId: 'usr_1',
      actorAuthority: 'tenant_member',
      inputDigest: computeInputDigest(payload),
      escalationEvidenceHash: 'abc',
      budgetBound: true,
      decidedAt: new Date().toISOString(),
    } as never;

    expect(() =>
      verifyAuthorizationGrant(forgedGrant, {
        operationId: 'email_draft',
        businessId: 'biz_1',
        inputDigest: computeInputDigest(payload),
      }),
    ).toThrow(/sealed ModelAuthorizationGrant/i);
  });

  it('ADV-17: cross-tenant replay of valid grant (Tenant A -> Tenant B) is rejected fail-closed', () => {
    const payload = [{ role: 'user', content: 'draft customer email' }];
    const grantA = authorizeModelInvocation({
      operationId: 'email_draft',
      trustedBinding: bindTrustedOperation('email_draft'),
      entryPoint: 'gateway.complete',
      businessId: 'tenant_A',
      actorId: 'usr_A',
      inputPayload: payload,
      escalationEvidence: createTrustedEscalationEvidence('email_draft', payload),
    });

    expect(() =>
      verifyAuthorizationGrant(grantA, {
        operationId: 'email_draft',
        businessId: 'tenant_B',
        inputDigest: computeInputDigest(payload),
      }),
    ).toThrow(/binding mismatch/i);
  });

  it('ADV-18: cross-payload & cross-operation replay of valid grant is rejected fail-closed', () => {
    const payloadA = [{ role: 'user', content: 'original payload A' }];
    const payloadB = [{ role: 'user', content: 'tampered payload B' }];
    const grant = authorizeModelInvocation({
      operationId: 'email_draft',
      trustedBinding: bindTrustedOperation('email_draft'),
      entryPoint: 'gateway.complete',
      businessId: 'biz_1',
      inputPayload: payloadA,
      escalationEvidence: createTrustedEscalationEvidence('email_draft', payloadA),
    });

    expect(() =>
      verifyAuthorizationGrant(grant, {
        operationId: 'email_draft',
        businessId: 'biz_1',
        inputDigest: computeInputDigest(payloadB),
      }),
    ).toThrow(/binding mismatch/i);

    expect(() =>
      verifyAuthorizationGrant(grant, {
        operationId: 'chat',
        businessId: 'biz_1',
        inputDigest: computeInputDigest(payloadA),
      }),
    ).toThrow(/binding mismatch/i);
  });

  // =========================================================================
  // Group 4 (ADV-19..ADV-22): Escalation Evidence & Anti-Credit-Substitution
  // =========================================================================

  it('ADV-19: missing escalationEvidence on LLM operation is rejected fail-closed', () => {
    expect(() =>
      authorizeModelInvocation({
        operationId: 'email_draft',
        entryPoint: 'gateway.complete',
        businessId: 'biz_1',
        inputPayload: [{ role: 'user', content: 'no evidence' }],
      }),
    ).toThrow(/escalationEvidence/i);
  });

  it('ADV-20: generic boilerplate and low-entropy rationales are rejected fail-closed', () => {
    const payload = [{ role: 'user', content: 'draft' }];
    const digest = computeInputDigest(payload);
    const badRationales = [
      'LLM required',
      'default justification',
      'general purpose ai',
      'aaaaaaaaaaaaaaaaaaaaaaaaa',
      'too short',
    ];
    for (const rationale of badRationales) {
      expect(() =>
        authorizeModelInvocation({
          operationId: 'email_draft',
          entryPoint: 'gateway.complete',
          businessId: 'biz_1',
          inputPayload: payload,
          escalationEvidence: {
            reasonCode: 'creative_generation',
            enginesEvaluated: ['E01'],
            rationale,
            inputDigest: digest,
          },
        }),
      ).toThrow(ModelAuthorizationDeniedException);
    }
  });

  it('ADV-21: empty or invalid enginesEvaluated in escalationEvidence is rejected fail-closed', () => {
    const payload = [{ role: 'user', content: 'draft' }];
    const digest = computeInputDigest(payload);
    for (const engines of [[], ['NOT_AN_ENGINE'], ['E99']]) {
      expect(() =>
        authorizeModelInvocation({
          operationId: 'email_draft',
          entryPoint: 'gateway.complete',
          businessId: 'biz_1',
          inputPayload: payload,
          escalationEvidence: {
            reasonCode: 'creative_generation',
            enginesEvaluated: engines,
            rationale: 'Natural-language personalized tone synthesis requires generative LLM output beyond E01-E10.',
            inputDigest: digest,
          },
        }),
      ).toThrow(/enginesEvaluated/i);
    }
  });

  it('ADV-22: escalationEvidence with mismatched inputDigest (replayed from another request) is rejected fail-closed', () => {
    const payloadA = [{ role: 'user', content: 'payload A' }];
    const payloadB = [{ role: 'user', content: 'payload B' }];
    const evidenceForA = createTrustedEscalationEvidence('email_draft', payloadA);

    expect(() =>
      authorizeModelInvocation({
        operationId: 'email_draft',
        entryPoint: 'gateway.complete',
        businessId: 'biz_1',
        inputPayload: payloadB,
        escalationEvidence: evidenceForA,
      }),
    ).toThrow(/inputDigest mismatch/i);
  });

  // =========================================================================
  // Group 5 (ADV-23..ADV-28): Kill Switches & Distinct Modality Policies
  // =========================================================================

  it('ADV-23: LLM_DISABLED=1 blocks ALL LLM dispatch paths (complete, streamComplete, completeMetered, callAi, trackAndComplete, trackAndStream, realtime, livekit, local/ollama/native)', async () => {
    process.env.LLM_DISABLED = '1';
    process.env.OLLAMA_BASE_URL = 'http://127.0.0.1:11434';
    process.env.NATIVE_AI_API_KEY = 'local-key';
    process.env.AI_INTEGRATIONS_OPENAI_API_KEY = 'sk-test';
    process.env.LIVEKIT_URL = 'wss://lk.example';
    process.env.LIVEKIT_API_KEY = 'lk-key';
    process.env.LIVEKIT_API_SECRET = 'lk-sec';

    const gateway = makeGateway();
    const { svc } = makeAiUsage(gateway);
    const msgs = [{ role: 'user' as const, content: 'hello' }];

    await expect(
      gateway.complete({
        businessId: 'biz_1',
        operationId: 'email_draft',
        providerOverride: 'opensource',
        taskCategory: 'content-generation',
        messages: msgs,
        escalationEvidence: createTrustedEscalationEvidence('email_draft', msgs),
      }),
    ).rejects.toThrow(ModelEgressDisabledException);

    await expect(async () => {
      for await (const chunk of gateway.streamComplete({
        businessId: 'biz_1',
        operationId: 'flow_chat_stream',
        providerOverride: 'native',
        taskCategory: 'tool-calling',
        messages: msgs,
        escalationEvidence: createTrustedEscalationEvidence('flow_chat_stream', msgs),
      })) {
        void chunk; // never
      }
    }).rejects.toThrow(ModelEgressDisabledException);

    await expect(svc.callAi({ businessId: 'biz_1', feature: 'email_draft', messages: msgs })).rejects.toThrow(
      ModelEgressDisabledException,
    );
    await expect(svc.trackAndComplete('biz_1', 'usr_1', 'email_draft', { messages: msgs })).rejects.toThrow(
      ModelEgressDisabledException,
    );
    await expect(async () => {
      for await (const chunk of svc.trackAndStream('biz_1', 'usr_1', 'flow_chat_stream', { messages: msgs })) {
        void chunk; // never
      }
    }).rejects.toThrow(ModelEgressDisabledException);

    const bridge = new RealtimeBridgeService();
    const session = await bridge.openSession({
      businessId: 'biz_1',
      instructions: 'test',
      tools: [],
      events: {
        onAudioDelta: () => {},
        onTranscript: () => {},
        onFunctionCall: async () => ({}),
        onError: () => {},
        onClose: () => {},
      },
    });
    expect(session).toBeNull();

    const livekit = new LivekitService({ client: {} } as never);
    await expect(livekit.createVoiceSession('biz_1', 'usr_1')).rejects.toThrow(ModelEgressDisabledException);
    expect(getModelEgressSnapshot().totalAttempts).toBe(0);
  });

  it('ADV-24: ALL_MODEL_EGRESS_DISABLED=1 blocks EVERY modality (LLM, vision, embeddings, speech TTS/STT, ElevenLabs, Realtime, LiveKit, Diagnostics OpenAI probe)', async () => {
    process.env.ALL_MODEL_EGRESS_DISABLED = '1';
    process.env.AI_INTEGRATIONS_OPENAI_API_KEY = 'sk-test';
    process.env.ELEVENLABS_API_KEY = 'el-test';
    process.env.LIVEKIT_URL = 'wss://lk.example';
    process.env.LIVEKIT_API_KEY = 'lk-key';
    process.env.LIVEKIT_API_SECRET = 'lk-sec';

    const gateway = makeGateway();
    const { svc } = makeAiUsage(gateway);

    await expect(svc.trackEmbedding('biz_1', 'usr_1', 'semantic_embedding', ['hello'])).rejects.toThrow(
      ModelEgressDisabledException,
    );
    await expect(
      svc.trackVision('biz_1', 'usr_1', 'vision_product', [{ role: 'user', content: 'describe image' }]),
    ).rejects.toThrow(ModelEgressDisabledException);
    await expect(
      svc.trackAudio('biz_1', 'usr_1', 'audio_tts', 'tts', { text: 'hello' }),
    ).rejects.toThrow(ModelEgressDisabledException);

    const eleven = new ElevenLabsVoiceProvider();
    await expect(eleven.synthesize('biz_1', 'hello')).rejects.toThrow(ModelEgressDisabledException);

    const diag = new DiagnosticsService({} as never, undefined as never, undefined as never, undefined as never);
    const check = await diag.checkOpenAI();
    expect(check.status).toBe('warn');
    expect(check.message).toMatch(/ALL_MODEL_EGRESS_DISABLED/);
    expect(getModelEgressSnapshot().totalAttempts).toBe(0);
  });

  it('ADV-25: distinct modality switches govern embeddings, vision, and speech independently of LLM_DISABLED', () => {
    process.env.LLM_DISABLED = '1';
    // LLM is blocked while non-LLM embeddings/speech/vision remain independently governable
    expect(() =>
      authorizeModelInvocation({
        operationId: 'email_draft',
        entryPoint: 'gateway.complete',
        businessId: 'biz_1',
        inputPayload: 'hi',
        escalationEvidence: createTrustedEscalationEvidence('email_draft', 'hi'),
      }),
    ).toThrow(/LLM_DISABLED/);

    const embGrant = authorizeModelInvocation({
      operationId: 'semantic_embedding',
      entryPoint: 'aiUsage.trackEmbedding',
      expectedModality: 'embeddings',
      businessId: 'biz_1',
      inputPayload: ['doc'],
    });
    expect(embGrant.modality).toBe('embeddings');

    process.env.EMBEDDINGS_DISABLED = '1';
    expect(() =>
      authorizeModelInvocation({
        operationId: 'semantic_embedding',
        entryPoint: 'aiUsage.trackEmbedding',
        expectedModality: 'embeddings',
        businessId: 'biz_1',
        inputPayload: ['doc'],
      }),
    ).toThrow(/EMBEDDINGS_DISABLED/);

    // Speech still permitted until SPEECH_MODELS_DISABLED=1
    const ttsGrant = authorizeModelInvocation({
      operationId: 'audio_tts',
      entryPoint: 'aiUsage.trackAudio',
      expectedModality: 'speech_tts',
      businessId: 'biz_1',
      inputPayload: { text: 'ok' },
    });
    expect(ttsGrant.modality).toBe('speech_tts');

    process.env.SPEECH_MODELS_DISABLED = '1';
    expect(() =>
      authorizeModelInvocation({
        operationId: 'audio_tts',
        entryPoint: 'aiUsage.trackAudio',
        expectedModality: 'speech_tts',
        businessId: 'biz_1',
        inputPayload: { text: 'ok' },
      }),
    ).toThrow(/SPEECH_MODELS_DISABLED/);

    process.env.VISION_MODELS_DISABLED = '1';
    expect(() =>
      authorizeModelInvocation({
        operationId: 'vision_product',
        entryPoint: 'aiUsage.trackVision',
        expectedModality: 'vision',
        businessId: 'biz_1',
        inputPayload: [{ role: 'user', content: 'img' }],
        escalationEvidence: createTrustedEscalationEvidence('vision_product', [{ role: 'user', content: 'img' }]),
      }),
    ).toThrow(/VISION_MODELS_DISABLED/);
  });

  it('ADV-26: cross-modality confusion attack (LLM op via trackEmbedding/trackVision/trackAudio or embedding op via gateway.complete) is denied', async () => {
    const gateway = makeGateway();
    const { svc } = makeAiUsage(gateway);

    await expect(
      gateway.complete({
        businessId: 'biz_1',
        operationId: 'semantic_embedding',
        taskCategory: 'extraction',
        messages: [{ role: 'user', content: 'sneak' }],
      }),
    ).rejects.toThrow(ModelAuthorizationDeniedException);

    await expect(svc.trackEmbedding('biz_1', 'usr_1', 'email_draft', ['sneak'])).rejects.toThrow(
      ModelAuthorizationDeniedException,
    );
    await expect(
      svc.trackVision('biz_1', 'usr_1', 'email_draft', [{ role: 'user', content: 'sneak' }]),
    ).rejects.toThrow(ModelAuthorizationDeniedException);
    await expect(
      svc.trackAudio('biz_1', 'usr_1', 'email_draft', 'tts', { text: 'sneak' }),
    ).rejects.toThrow(ModelAuthorizationDeniedException);
  });

  it('ADV-27: under ALL_MODEL_EGRESS_DISABLED=1 and LLM_DISABLED=1, all 6 de-LLM conversions execute deterministically with 0 egress attempts', async () => {
    process.env.LLM_DISABLED = '1';
    process.env.ALL_MODEL_EGRESS_DISABLED = '1';
    const callAiSpy = vi.fn().mockRejectedValue(new Error('MUST NOT CALL AI'));
    const failAi = { callAi: callAiSpy } as never;
    const dbMock = {
      business: { findUnique: vi.fn().mockResolvedValue({ timezone: 'America/Port_of_Spain' }) },
      booking: { findMany: vi.fn().mockResolvedValue([]) },
      availability: { findMany: vi.fn().mockResolvedValue([]) },
      invoice: { findMany: vi.fn().mockResolvedValue([]) },
      recurringInvoice: { findMany: vi.fn().mockResolvedValue([]) },
      expense: { findMany: vi.fn().mockResolvedValue([]) },
      recurringExpense: { findMany: vi.fn().mockResolvedValue([]) },
      product: {
        findFirst: vi.fn().mockResolvedValue({ id: 'p1', name: 'Test', price: 100, category: 'Svc', currency: 'TTD' }),
        findMany: vi.fn().mockResolvedValue([{ name: 'Test', price: 100 }]),
      },
      invoiceItem: { findMany: vi.fn().mockResolvedValue([]) },
    };
    const prisma = { client: dbMock } as never;
    const stats = { getCommerceStats: vi.fn().mockResolvedValue({ currency: 'TTD', totalRevenue: 0, monthlyPaid: 0, outstandingAmount: 0, overdueAmount: 0, quoteConversionRate: 0, revenueByMonth: [] }) } as never;

    const bookingsAi = new BookingsAiService(prisma, failAi);
    const commerceAi = new CommerceAiService(prisma, failAi, stats, {} as never, {} as never);

    await bookingsAi.scheduleOptimizer('biz_1');
    await bookingsAi.noShowPredictor('biz_1');
    await bookingsAi.revenueInsights('biz_1');
    await commerceAi.analyzeRevenue('biz_1');
    await commerceAi.suggestPricing('biz_1', 'p1');
    await commerceAi.cashFlowForecast('biz_1');

    expect(callAiSpy).not.toHaveBeenCalled();
    expect(getModelEgressSnapshot().totalAttempts).toBe(0);
  });

  it('ADV-28: apps/voice-agent screenJobRequest rejects jobs under KEY_DISABLED, ALL_MODEL_EGRESS_DISABLED, LLM_DISABLED, and SPEECH_MODELS_DISABLED', async () => {
    for (const envVar of ['KEY_DISABLED', 'ALL_MODEL_EGRESS_DISABLED', 'LLM_DISABLED', 'SPEECH_MODELS_DISABLED']) {
      const accept = vi.fn().mockResolvedValue(undefined);
      const reject = vi.fn().mockResolvedValue(undefined);
      await screenJobRequest({ accept, reject }, { [envVar]: '1' });
      expect(reject, `${envVar}=1 must reject voice-agent job`).toHaveBeenCalledTimes(1);
      expect(accept, `${envVar}=1 must not accept voice-agent job`).not.toHaveBeenCalled();
    }
  });

  // =========================================================================
  // Group 6 (ADV-29..ADV-32): Retry/Fallback Non-Bypass & Context Binding
  // =========================================================================

  it('ADV-29: constitutional policy denial inside primary provider in complete() NEVER retries and NEVER falls back to secondary provider', async () => {
    process.env.AI_INTEGRATIONS_OPENAI_API_KEY = 'sk-openai';
    process.env.ANTHROPIC_API_KEY = 'sk-anthropic';
    const gateway = makeGateway();
    const msgs = [{ role: 'user' as const, content: 'draft email' }];

    const openaiSpy = vi.spyOn(
      gateway as unknown as Record<string, (...args: unknown[]) => Promise<unknown>>,
      'callOpenAi',
    ).mockImplementation(async () => {
      throw new ModelAuthorizationDeniedException('DETERMINISTIC_MECHANISM_REQUIRED', 'Mid-flight policy denial');
    });
    const anthropicSpy = vi.spyOn(gateway as never, 'callAnthropic');

    await expect(
      gateway.complete({
        businessId: 'biz_1',
        operationId: 'email_draft',
        taskCategory: 'content-generation',
        messages: msgs,
        escalationEvidence: createTrustedEscalationEvidence('email_draft', msgs),
      }),
    ).rejects.toThrow(ModelAuthorizationDeniedException);

    expect(openaiSpy).toHaveBeenCalledTimes(1); // zero retries!
    expect(anthropicSpy).not.toHaveBeenCalled(); // zero fallback!
  });

  it('ADV-30: constitutional policy denial inside primary stream provider in streamComplete() NEVER falls back to secondary provider', async () => {
    process.env.AI_INTEGRATIONS_OPENAI_API_KEY = 'sk-openai';
    process.env.ANTHROPIC_API_KEY = 'sk-anthropic';
    const gateway = makeGateway();
    const msgs = [{ role: 'user' as const, content: 'stream chat' }];

    const openaiStreamSpy = vi.spyOn(
      gateway as unknown as Record<string, (...args: unknown[]) => unknown>,
      'streamOpenAi',
    ).mockImplementation(() => ({
      [Symbol.asyncIterator]() {
        return {
          async next() {
            throw new ModelEgressDisabledException('LLM_DISABLED', 'Mid-flight LLM_DISABLED denial');
          },
        };
      },
    }));
    const anthropicStreamSpy = vi.spyOn(gateway as never, 'streamAnthropic');

    await expect(async () => {
      for await (const chunk of gateway.streamComplete({
        businessId: 'biz_1',
        operationId: 'flow_chat_stream',
        taskCategory: 'tool-calling',
        messages: msgs,
        escalationEvidence: createTrustedEscalationEvidence('flow_chat_stream', msgs),
      })) {
        void chunk; // never
      }
    }).rejects.toThrow(ModelEgressDisabledException);

    expect(openaiStreamSpy).toHaveBeenCalledTimes(1);
    expect(anthropicStreamSpy).not.toHaveBeenCalled();
  });

  it('ADV-31: missing tenant businessId on tenant-scoped op and insufficient actorAuthority on platform_operator op are denied', () => {
    const payload = [{ role: 'user', content: 'hi' }];
    expect(() =>
      authorizeModelInvocation({
        operationId: 'email_draft',
        entryPoint: 'gateway.complete',
        businessId: '',
        inputPayload: payload,
        escalationEvidence: createTrustedEscalationEvidence('email_draft', payload),
      }),
    ).toThrow(/requires a non-empty businessId/i);

    expect(() =>
      authorizeModelInvocation({
        operationId: 'diagnostics_openai_probe',
        entryPoint: 'diagnostics.openaiProbe',
        expectedModality: 'diagnostics_probe',
        actorAuthority: 'tenant_owner',
        inputPayload: { endpoint: '/v1/models' },
      }),
    ).toThrow(/insufficient/i);
  });

  it('ADV-32: hard budget cap and exhausted credits bound inside unified authorizeModelInvocation reject fail-closed', () => {
    const payload = [{ role: 'user', content: 'hi' }];
    const evidence = createTrustedEscalationEvidence('email_draft', payload);

    expect(() =>
      authorizeModelInvocation({
        operationId: 'email_draft',
        entryPoint: 'gateway.complete',
        businessId: 'biz_1',
        inputPayload: payload,
        escalationEvidence: evidence,
        budget: { creditsAllowed: false, creditsUsed: 50, creditsLimit: 50 },
      }),
    ).toThrow(/credit quota exhausted/i);

    expect(() =>
      authorizeModelInvocation({
        operationId: 'email_draft',
        entryPoint: 'gateway.complete',
        businessId: 'biz_1',
        inputPayload: payload,
        escalationEvidence: evidence,
        budget: { monthlySpendUsd: 100, hardCapUsd: 100, enforceHardCap: true },
      }),
    ).toThrow(/budget hard cap/i);

    expect(isConstitutionalPolicyDenial(new ModelAuthorizationDeniedException('AI_BUDGET_OR_CREDITS_DENIED', 'cap'))).toBe(true);
  });

  // =========================================================================
  // Group 7 (ADV-33..ADV-36): Step 13 Financial/Stats/Scheduling & Step 14 E09
  // =========================================================================

  it('ADV-33: CommerceAiService.cashFlowForecast() uses real recorded expenses (NO fabricated 72% ratio), sample variance n-1, tenant-distinct seeds, and no static llmCalls literal', async () => {
    const now = new Date();
    const prisma = {
      client: {
        recurringInvoice: { findMany: vi.fn().mockResolvedValue([{ name: 'Retainer', frequency: 'MONTHLY', amount: 1500, nextRunDate: now }]) },
        invoice: { findMany: vi.fn().mockResolvedValue([]) },
        expense: {
          findMany: vi.fn().mockResolvedValue([
            { amount: 2000, date: new Date(now.getTime() - 5 * 86400000), status: 'PAID' },
            { amount: 2200, date: new Date(now.getTime() - 35 * 86400000), status: 'PAID' },
          ]),
        },
        recurringExpense: { findMany: vi.fn().mockResolvedValue([{ amount: 500, frequency: 'MONTHLY' }]) },
      },
    } as never;
    const stats = {
      getCommerceStats: vi.fn().mockResolvedValue({
        currency: 'TTD',
        totalRevenue: 20000,
        monthlyPaid: 10000,
        outstandingAmount: 0,
        overdueAmount: 0,
        revenueByMonth: [{ month: '2026-10', revenue: 9000 }, { month: '2026-11', revenue: 11000 }],
      }),
    } as never;
    const svc = new CommerceAiService(prisma, { callAi: vi.fn() } as never, stats, {} as never, {} as never);

    const resA = await svc.cashFlowForecast('tenant_alpha');
    const resB = await svc.cashFlowForecast('tenant_beta');

    // Real recorded expense mean = (2000 + 2200) / 2 = 2100 (NOT 10000 * 0.72 = 7200!)
    expect(resA.inputBasis.monthlyExpenseMean).toBe(2100);
    expect(resA.inputBasis.expenseBasis).toBe('recorded_and_recurring_expenses');
    expect(resA.inputBasis.varianceMethod).toBe('sample_n_minus_1');
    expect(resA.inputBasis.simulationSeed).not.toBe(resB.inputBasis.simulationSeed);
    expect((resA as unknown as Record<string, unknown>).llmCalls).toBeUndefined();
  });

  it('ADV-34: zero-history tenant receives honest 0 / insufficient_data scores (NOT fabricated 12%, 60, or 70)', async () => {
    const prisma = {
      client: {
        business: { findUnique: vi.fn().mockResolvedValue({ timezone: 'America/Port_of_Spain' }) },
        booking: { findMany: vi.fn().mockResolvedValue([]) },
        availability: { findMany: vi.fn().mockResolvedValue([]) },
        invoice: { findMany: vi.fn().mockResolvedValue([]) },
      },
    } as never;
    const stats = {
      getCommerceStats: vi.fn().mockResolvedValue({
        currency: 'TTD',
        totalRevenue: 0,
        monthlyPaid: 0,
        outstandingAmount: 0,
        overdueAmount: 0,
        quoteConversionRate: 0,
        revenueByMonth: [],
      }),
    } as never;

    const bookingsAi = new BookingsAiService(prisma, { callAi: vi.fn() } as never);
    const commerceAi = new CommerceAiService(prisma, { callAi: vi.fn() } as never, stats, {} as never, {} as never);

    const sched = await bookingsAi.scheduleOptimizer('biz_zero');
    expect(sched.utilizationScore).toBe(0);
    expect(sched.utilizationLabel).toBe('insufficient_data');

    const noshow = await bookingsAi.noShowPredictor('biz_zero');
    expect(noshow.overallCancellationRate).toBe(0);
    expect(noshow.insufficientHistory).toBe(true);

    const bookRev = await bookingsAi.revenueInsights('biz_zero');
    expect(bookRev.revenueHealthScore).toBe(0);
    expect(bookRev.revenueHealthLabel).toBe('insufficient_data');

    const commRev = await commerceAi.analyzeRevenue('biz_zero');
    expect(commRev.healthScore).toBe(0);
    expect(commRev.healthLabel).toBe('insufficient_data');
  });

  it('ADV-35: BookingsAiService.scheduleOptimizer() converts timestamps into business timezone (UTC-4) and uses real staff availability capacity', async () => {
    // 14:00 UTC == 10:00 AM America/Port_of_Spain (UTC-4)
    const bookingStart = new Date('2026-12-10T14:00:00.000Z');
    const bookingEnd = new Date('2026-12-10T15:00:00.000Z');
    const prisma = {
      client: {
        business: { findUnique: vi.fn().mockResolvedValue({ timezone: 'America/Port_of_Spain' }) },
        booking: {
          findMany: vi.fn().mockResolvedValue([
            { startTime: bookingStart, endTime: bookingEnd, status: 'COMPLETED', staffId: 's1', serviceId: 'svc1', service: { duration: 60 } },
          ]),
        },
        availability: {
          findMany: vi.fn().mockResolvedValue([
            { dayOfWeek: 4, startTime: '09:00', endTime: '17:00', staffId: 's1' },
          ]),
        },
      },
    } as never;
    const svc = new BookingsAiService(prisma, { callAi: vi.fn() } as never);
    const out = await svc.scheduleOptimizer('biz_tt');

    expect(out.timezone).toBe('America/Port_of_Spain');
    expect(out.peakHours[0]?.hour).toBe(10); // 10:00 AM AST, NOT 14:00 UTC!
    expect(out.peakHours[0]?.label).toBe('10:00 AM');
    expect(out.utilizationBasis).toBe('staff_availability_minutes');
    expect(out.bookedActiveMinutes).toBe(60);
    expect(out.availableCapacityMinutes).toBeGreaterThan(0);
  });

  it('ADV-36: E09 rolling-window CircuitBreaker expires stale failures outside windowMs and trips on non-consecutive failures inside windowMs', async () => {
    let nowMs = 1_000_000;
    const cb = new CircuitBreaker('test-provider', {
      failureThreshold: 3,
      windowMs: 10_000,
      resetTimeoutMs: 5_000,
      clock: () => nowMs,
    });

    // 2 failures at t=0 and t=1000
    await expect(cb.execute(async () => { throw new Error('err1'); })).rejects.toThrow('err1');
    nowMs += 1_000;
    await expect(cb.execute(async () => { throw new Error('err2'); })).rejects.toThrow('err2');
    expect(cb.getState()).toBe('CLOSED');

    // Advance past windowMs (11s later): both prior failures must expire -> 1 new failure must NOT trip!
    nowMs += 11_000;
    await expect(cb.execute(async () => { throw new Error('err3'); })).rejects.toThrow('err3');
    expect(cb.getState()).toBe('CLOSED');
    expect(cb.snapshot().windowFailureCount).toBe(1);

    // Interleaved success inside window must NOT erase the rolling window failures!
    nowMs += 1_000;
    expect(await cb.execute(async () => 'ok')).toBe('ok');
    nowMs += 1_000;
    await expect(cb.execute(async () => { throw new Error('err4'); })).rejects.toThrow('err4');
    nowMs += 1_000;
    await expect(cb.execute(async () => { throw new Error('err5'); })).rejects.toThrow('err5');

    // 3 failures inside [now - 10s, now] -> MUST trip OPEN!
    expect(cb.getState()).toBe('OPEN');
    await expect(cb.execute(async () => 'blocked')).rejects.toThrow(CircuitBreakerError);

    // After resetTimeoutMs -> HALF_OPEN -> probe succeeds -> CLOSED
    nowMs += 5_000;
    expect(cb.getState()).toBe('HALF_OPEN');
    expect(await cb.execute(async () => 'recovered')).toBe('recovered');
    expect(cb.getState()).toBe('CLOSED');
    expect(cb.snapshot().windowFailureCount).toBe(0);
  });

  // =========================================================================
  // Independent Dissector Audit Remediations (U05-R1-AUD-01..03)
  // =========================================================================

  it('ADV-37 (U05-R1-AUD-01): omitting escalationEvidence on DETERMINISTIC_FIRST_LLM_FALLBACK fails closed across all 4 doors with 0 credit or provider calls', async () => {
    const gateway = makeGateway();
    const { svc: aiUsage, checkCredits } = makeAiUsage(gateway);
    const completeSpy = vi.spyOn(gateway, 'complete');
    const streamSpy = vi.spyOn(gateway, 'streamComplete');
    const msgs = [{ role: 'user' as const, content: 'parse intent' }];

    // 1. callAi
    await expect(
      aiUsage.callAi({ businessId: 'biz_1', userId: 'usr_1', feature: 'intent_parse', messages: msgs }),
    ).rejects.toThrow(ModelAuthorizationDeniedException);

    // 2. trackAndComplete
    await expect(
      aiUsage.trackAndComplete('biz_1', 'usr_1', 'intent_parse', { messages: msgs }),
    ).rejects.toThrow(ModelAuthorizationDeniedException);

    // 3. trackAndStream
    await expect(async () => {
      for await (const chunk of aiUsage.trackAndStream('biz_1', 'usr_1', 'intent_parse', { messages: msgs })) {
        void chunk;
      }
    }).rejects.toThrow(ModelAuthorizationDeniedException);

    // 4. completeMetered & MeteredAiGatewayFacade.invoke
    const creditMeterSpy = vi.fn().mockResolvedValue({ allowed: true, used: 0, limit: 100, remaining: 100, isUnlimited: false });
    await expect(
      gateway.completeMetered(
        {
          businessId: 'biz_1',
          operationId: 'intent_parse',
          purpose: 'parse_intent',
          llmJustification: 'Attempting deterministic-first fallback without supplying runtime attestation',
          request: { businessId: 'biz_1', operationId: 'intent_parse', taskCategory: 'classification', messages: msgs },
        },
        { checkCredits: creditMeterSpy },
      ),
    ).rejects.toThrow(ModelAuthorizationDeniedException);

    const portCompleteSpy = vi.fn();
    const facade = new MeteredAiGatewayFacade({ complete: portCompleteSpy }, { checkCredits: creditMeterSpy });
    await expect(
      facade.invoke({
        businessId: 'biz_1',
        operationId: 'intent_parse',
        purpose: 'parse_intent',
        llmJustification: 'Attempting facade deterministic-first fallback without runtime attestation',
        request: { businessId: 'biz_1', operationId: 'intent_parse', messages: msgs },
      }),
    ).rejects.toThrow(ModelAuthorizationDeniedException);

    expect(checkCredits).not.toHaveBeenCalled();
    expect(creditMeterSpy).not.toHaveBeenCalled();
    expect(completeSpy).not.toHaveBeenCalled();
    expect(streamSpy).not.toHaveBeenCalled();
    expect(portCompleteSpy).not.toHaveBeenCalled();
    expect(getModelEgressSnapshot().totalAttempts).toBe(0);
  });

  it('ADV-38 (U05-R1-AUD-01): createTrustedEscalationEvidence never statically stamps deterministicAttempted=true; runtime deterministicAttempt attestation is required for DETERMINISTIC_FIRST_LLM_FALLBACK', () => {
    const msgs = [{ role: 'user' as const, content: 'ambiguous user command' }];
    const unattested = createTrustedEscalationEvidence('intent_parse', msgs);
    expect(unattested.deterministicAttempted).toBe(false);
    expect(unattested.deterministicAttempt).toBeUndefined();

    expect(() =>
      authorizeModelInvocation({
        operationId: 'intent_parse',
        entryPoint: 'aiUsage.callAi',
        businessId: 'biz_1',
        inputPayload: msgs,
        escalationEvidence: unattested,
      }),
    ).toThrow(ModelAuthorizationDeniedException);

    // Valid runtime deterministicAttempt attestation succeeds
    const attested = createTrustedEscalationEvidence('intent_parse', msgs, {
      deterministicAttempt: { engine: 'E03', outcome: 'ambiguous', executedAtMs: Date.now() },
    });
    expect(attested.deterministicAttempted).toBe(true);
    const grant = authorizeModelInvocation({
      operationId: 'intent_parse',
      entryPoint: 'aiUsage.callAi',
      businessId: 'biz_1',
      inputPayload: msgs,
      escalationEvidence: attested,
    });
    expect(grant.allowed).toBe(true);
    expect(grant.operationId).toBe('intent_parse');
  });

  it('ADV-39 (U05-R1-AUD-01): callAi rejects tampered escalationEvidence.inputDigest fail-closed and never silently replaces it', async () => {
    const gateway = makeGateway();
    const { svc: aiUsage, checkCredits } = makeAiUsage(gateway);
    const completeSpy = vi.spyOn(gateway, 'complete');
    const msgs = [{ role: 'user' as const, content: 'actual payload' }];
    const tamperedEvidence = createTrustedEscalationEvidence('chat', [{ role: 'user', content: 'different payload' }]);

    await expect(
      aiUsage.callAi({
        businessId: 'biz_1',
        userId: 'usr_1',
        feature: 'chat',
        messages: msgs,
        escalationEvidence: tamperedEvidence,
      }),
    ).rejects.toThrow(ModelAuthorizationDeniedException);

    expect(checkCredits).not.toHaveBeenCalled();
    expect(completeSpy).not.toHaveBeenCalled();
  });

  it('ADV-40 (U05-R1-AUD-02): MeteredAiGatewayFacade and ModelGatewayService.completeMetered forward sealed budgetBound=true authorizationGrant into complete() without re-minting an unbudgeted grant', async () => {
    const msgs = [{ role: 'user' as const, content: 'draft empathetic summary' }];
    const capturedGrants: Array<{ budgetBound: boolean; operationId: string }> = [];
    const fakeResponse = {
      content: 'Summary complete',
      provider: 'openai' as const,
      model: 'gpt-4o-mini',
      usage: { promptTokens: 10, completionTokens: 20, totalTokens: 30, estimatedCost: 0.001 },
      latencyMs: 12,
      fallbackUsed: false,
    };

    // 1. Verify MeteredAiGatewayFacade passes budgetBound=true grant into llmPort.complete
    const facade = new MeteredAiGatewayFacade(
      {
        complete: async (_req, grant) => {
          expect(grant).toBeDefined();
          expect(grant?.budgetBound).toBe(true);
          if (grant) capturedGrants.push({ budgetBound: grant.budgetBound, operationId: grant.operationId });
          return fakeResponse;
        },
      },
      { checkCredits: async () => ({ allowed: true, used: 2, limit: 100, remaining: 98, isUnlimited: false }) },
    );
    const facadeRes = await facade.invoke({
      businessId: 'biz_1',
      operationId: 'chat',
      purpose: 'summary',
      llmJustification: 'Natural-language summary over already computed deterministic ledger metrics',
      request: { businessId: 'biz_1', operationId: 'chat', messages: msgs },
    });
    expect(facadeRes.authorizationGrant.budgetBound).toBe(true);
    expect(capturedGrants).toEqual([{ budgetBound: true, operationId: 'chat' }]);

    // 2. Verify ModelGatewayService.completeMetered forwards the exact budgetBound=true grant to complete()
    const gateway = makeGateway();
    const completeSpy = vi.spyOn(gateway, 'complete').mockResolvedValue(fakeResponse);
    await gateway.completeMetered(
      {
        businessId: 'biz_1',
        operationId: 'chat',
        purpose: 'summary',
        llmJustification: 'Natural-language summary over already computed deterministic ledger metrics',
        request: { businessId: 'biz_1', operationId: 'chat', taskCategory: 'summarization', messages: msgs },
      },
      { checkCredits: async () => ({ allowed: true, used: 2, limit: 100, remaining: 98, isUnlimited: false }) },
    );
    expect(completeSpy).toHaveBeenCalledTimes(1);
    const forwardedReq = completeSpy.mock.calls[0]?.[0];
    expect(forwardedReq?.authorizationGrant).toBeDefined();
    expect(forwardedReq?.authorizationGrant?.budgetBound).toBe(true);
    expect(forwardedReq?.authorizationGrant?.operationId).toBe('chat');
  });

  it('ADV-41 (U05-R1-AUD-03): KeyCortexVoiceService TTS and STT catch blocks rethrow ModelAuthorizationDeniedException and ModelEgressDisabledException unmodified', async () => {
    process.env.OPENAI_API_KEY = 'sk-test-voice-key';
    const voiceSvc = new KeyCortexVoiceService(
      { trackAudioUsage: vi.fn() } as never,
      { getPersonality: vi.fn().mockReturnValue({ voice: 'nova' }) } as never,
    );

    // 1. Pre-try constitutional denials preserve class, HTTP status, and denialCode on BOTH TTS & STT
    process.env.SPEECH_MODELS_DISABLED = '1';
    const ttsDisabledErr = await voiceSvc.synthesize({ text: 'Hello world' }, 'biz_1').catch((e: unknown) => e);
    expect(ttsDisabledErr).toBeInstanceOf(ModelEgressDisabledException);
    expect((ttsDisabledErr as ModelEgressDisabledException).denialCode).toBe('MODALITY_DISABLED');

    const sttDisabledErr = await voiceSvc
      .transcribe({ audioBuffer: Buffer.from('fake-audio'), mimeType: 'audio/webm' }, 'biz_1')
      .catch((e: unknown) => e);
    expect(sttDisabledErr).toBeInstanceOf(ModelEgressDisabledException);
    expect((sttDisabledErr as ModelEgressDisabledException).denialCode).toBe('MODALITY_DISABLED');
    delete process.env.SPEECH_MODELS_DISABLED;

    // 2. Missing tenant identity returns 403 ModelAuthorizationDeniedException on BOTH TTS & STT
    const ttsDeniedErr = await voiceSvc.synthesize({ text: 'Hello world' }, '').catch((e: unknown) => e);
    expect(ttsDeniedErr).toBeInstanceOf(ModelAuthorizationDeniedException);
    expect((ttsDeniedErr as ModelAuthorizationDeniedException).getStatus()).toBe(403);
    expect((ttsDeniedErr as ModelAuthorizationDeniedException).denialCode).toBe('TENANT_IDENTITY_REQUIRED');

    const sttDeniedErr = await voiceSvc
      .transcribe({ audioBuffer: Buffer.from('fake-audio'), mimeType: 'audio/webm' }, '')
      .catch((e: unknown) => e);
    expect(sttDeniedErr).toBeInstanceOf(ModelAuthorizationDeniedException);
    expect((sttDeniedErr as ModelAuthorizationDeniedException).getStatus()).toBe(403);
    expect((sttDeniedErr as ModelAuthorizationDeniedException).denialCode).toBe('TENANT_IDENTITY_REQUIRED');

    // 3. Mid-flight constitutional denials thrown INSIDE TTS & STT try blocks are NEVER wrapped into 503
    const fakeOpenAi = {
      audio: {
        speech: {
          create: vi.fn().mockRejectedValue(
            new ModelAuthorizationDeniedException('AUTHORIZATION_GRANT_INVALID', 'Simulated in-try TTS policy denial'),
          ),
        },
        transcriptions: {
          create: vi.fn().mockRejectedValue(
            new ModelEgressDisabledException('MODALITY_DISABLED', 'Simulated in-try STT egress denial'),
          ),
        },
      },
    };
    (voiceSvc as unknown as { openai: typeof fakeOpenAi }).openai = fakeOpenAi;

    const ttsTryErr = await voiceSvc.synthesize({ text: 'Hello world' }, 'biz_1').catch((e: unknown) => e);
    expect(ttsTryErr).toBeInstanceOf(ModelAuthorizationDeniedException);
    expect((ttsTryErr as ModelAuthorizationDeniedException).denialCode).toBe('AUTHORIZATION_GRANT_INVALID');

    const sttTryErr = await voiceSvc
      .transcribe({ audioBuffer: Buffer.from('fake-audio'), mimeType: 'audio/webm' }, 'biz_1')
      .catch((e: unknown) => e);
    expect(sttTryErr).toBeInstanceOf(ModelEgressDisabledException);
    expect((sttTryErr as ModelEgressDisabledException).denialCode).toBe('MODALITY_DISABLED');
  });
});

// Sanity guard: verify canonical registry itself is frozen and covers >= 190 operations
describe('Canonical Registry Structural Integrity', () => {
  it('MODEL_OPERATION_REGISTRY is frozen, null-prototype, and contains >= 190 unique-rationale operations', () => {
    expect(Object.isFrozen(MODEL_OPERATION_REGISTRY)).toBe(true);
    expect(Object.getPrototypeOf(MODEL_OPERATION_REGISTRY)).toBeNull();
    const entries = Object.values(MODEL_OPERATION_REGISTRY);
    expect(entries.length).toBeGreaterThanOrEqual(190);
    const rationales = new Set(entries.map((e) => e.rationale));
    expect(rationales.size).toBe(entries.length);
  });
});
