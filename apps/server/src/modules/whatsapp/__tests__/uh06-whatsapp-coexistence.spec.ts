import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createHmac } from 'node:crypto';
import { ForbiddenException } from '@nestjs/common';
import {
  evaluateVoiceNoteTranscriptionPolicy,
  evaluateWhatsAppOutboundLock,
  parseMetaCoexistenceWebhook,
  WHATSAPP_VOICE_MAX_BYTES,
  WHATSAPP_VOICE_MAX_DURATION_SEC,
} from '@keyflow/shared';
import { WhatsAppService } from '../whatsapp.service';
import { WhatsAppController } from '../whatsapp.controller';
import { getCurrentBusinessId } from '../../../core/tenant/tenant-context';
import type { PrismaService } from '../../../core/prisma/prisma.service';
import type { EventEmitter2 } from '@nestjs/event-emitter';

const META_SECRET = 'uh06-meta-app-secret-8f3c2a1b';
const PHONE_NUMBER_ID = '991122334455';

function signMeta(raw: Buffer): string {
  return `sha256=${createHmac('sha256', META_SECRET).update(raw).digest('hex')}`;
}

describe('UH-06 — WhatsApp Business Cloud API Coexistence, Voice-Note Cost Policy & D-384 Outbound Lock', () => {
  const prevSecret = process.env.WHATSAPP_APP_SECRET;
  const prevLock = process.env.WHATSAPP_OUTBOUND_LOCKED;

  beforeEach(() => {
    process.env.WHATSAPP_APP_SECRET = META_SECRET;
    delete process.env.WHATSAPP_OUTBOUND_LOCKED;
  });

  afterEach(() => {
    if (prevSecret === undefined) delete process.env.WHATSAPP_APP_SECRET;
    else process.env.WHATSAPP_APP_SECRET = prevSecret;
    if (prevLock === undefined) delete process.env.WHATSAPP_OUTBOUND_LOCKED;
    else process.env.WHATSAPP_OUTBOUND_LOCKED = prevLock;
    vi.restoreAllMocks();
  });

  describe('Shared Deterministic Parser, Voice Cost Policy & D-384 Evaluator', () => {
    it('parses smb_message_echoes, voice notes, receipt images, PDFs, and shared contacts accurately', () => {
      const echoPayload = {
        object: 'whatsapp_business_account',
        entry: [
          {
            changes: [
              {
                field: 'smb_message_echoes',
                value: {
                  metadata: {
                    phone_number_id: PHONE_NUMBER_ID,
                    display_phone_number: '+18685550100',
                  },
                  message_echoes: [
                    {
                      id: 'wamid.echo.1',
                      from: '18685550100',
                      to: '18685550142',
                      timestamp: '1734900000',
                      type: 'text',
                      text: { body: 'Yes, we can confirm 2pm tomorrow!' },
                    },
                  ],
                },
              },
            ],
          },
        ],
      };

      const echoes = parseMetaCoexistenceWebhook(echoPayload);
      expect(echoes).toHaveLength(1);
      expect(echoes[0]).toMatchObject({
        kind: 'smb_phone_echo',
        phoneNumberId: PHONE_NUMBER_ID,
        customerPhone: '18685550142',
        externalId: 'wamid.echo.1',
        messageType: 'text',
        body: 'Yes, we can confirm 2pm tomorrow!',
      });

      const mediaPayload = {
        object: 'whatsapp_business_account',
        entry: [
          {
            changes: [
              {
                field: 'messages',
                value: {
                  metadata: { phone_number_id: PHONE_NUMBER_ID },
                  contacts: [{ wa_id: '18685550142', profile: { name: 'Tessa Ali' } }],
                  messages: [
                    {
                      id: 'wamid.voice.1',
                      from: '18685550142',
                      timestamp: '1734900010',
                      type: 'audio',
                      audio: { id: 'media_ogg_1', mime_type: 'audio/ogg; codecs=opus', voice: true, duration: 45 },
                    },
                    {
                      id: 'wamid.img.1',
                      from: '18685550142',
                      timestamp: '1734900020',
                      type: 'image',
                      image: { id: 'media_img_1', mime_type: 'image/jpeg', caption: 'RBL transfer slip TTD 650' },
                    },
                    {
                      id: 'wamid.doc.1',
                      from: '18685550142',
                      timestamp: '1734900030',
                      type: 'document',
                      document: { id: 'media_doc_1', mime_type: 'application/pdf', filename: 'invoice-88.pdf' },
                    },
                    {
                      id: 'wamid.vcf.1',
                      from: '18685550142',
                      timestamp: '1734900040',
                      type: 'contacts',
                      contacts: [{ name: { formatted_name: 'Marcus Reid' } }],
                    },
                  ],
                },
              },
            ],
          },
        ],
      };

      const mediaEvents = parseMetaCoexistenceWebhook(mediaPayload);
      expect(mediaEvents).toHaveLength(4);
      expect(mediaEvents[0]).toMatchObject({
        kind: 'customer_inbound',
        messageType: 'audio',
        body: '[Voice note (45s): audio/ogg; codecs=opus]',
      });
      expect(mediaEvents[0].media?.isVoiceNote).toBe(true);
      expect(mediaEvents[1].body).toBe('[Image: RBL transfer slip TTD 650]');
      expect(mediaEvents[2].body).toBe('[Document: invoice-88.pdf]');
      expect(mediaEvents[3].body).toBe('[Shared contact: Marcus Reid]');
    });

    it('NC-UH06-05: voice-note policy enforces exact micro-USD cost, LLM_DISABLED, MIME, duration, size, and monthly budget', () => {
      const ok = evaluateVoiceNoteTranscriptionPolicy({
        mimeType: 'audio/ogg; codecs=opus',
        durationSec: 45,
        sizeBytes: 120_000,
        llmDisabled: false,
        monthlySpentMicroUsd: 10_000,
        monthlyBudgetMicroUsd: 50_000,
      });
      expect(ok).toEqual({
        allowed: true,
        reasonCode: 'ALLOWED',
        estimatedCostMicroUsd: 4500,
        billedDurationSec: 45,
        remainingBudgetMicroUsd: 35_500,
      });

      expect(
        evaluateVoiceNoteTranscriptionPolicy({ mimeType: 'audio/ogg', durationSec: 20, llmDisabled: true }).reasonCode,
      ).toBe('LLM_DISABLED');

      expect(
        evaluateVoiceNoteTranscriptionPolicy({ mimeType: 'application/x-msdownload', durationSec: 10 }).reasonCode,
      ).toBe('UNSUPPORTED_AUDIO_MIME');

      expect(
        evaluateVoiceNoteTranscriptionPolicy({
          mimeType: 'audio/ogg',
          durationSec: WHATSAPP_VOICE_MAX_DURATION_SEC + 1,
        }).reasonCode,
      ).toBe('DURATION_EXCEEDED');

      expect(
        evaluateVoiceNoteTranscriptionPolicy({
          mimeType: 'audio/ogg',
          durationSec: 10,
          sizeBytes: WHATSAPP_VOICE_MAX_BYTES + 1,
        }).reasonCode,
      ).toBe('SIZE_EXCEEDED');

      expect(
        evaluateVoiceNoteTranscriptionPolicy({
          mimeType: 'audio/ogg',
          durationSec: 60,
          monthlySpentMicroUsd: 49_000,
          monthlyBudgetMicroUsd: 50_000,
        }).reasonCode,
      ).toBe('MONTHLY_BUDGET_EXCEEDED');
    });

    it('NC-UH06-06: D-384 outbound lock blocks meta/twilio when env or tenant lock is set, while permitting mock', () => {
      expect(
        evaluateWhatsAppOutboundLock({ provider: 'meta', envOutboundLocked: 'true' }),
      ).toMatchObject({ blocked: true, code: 'WHATSAPP_OUTBOUND_LOCKED_ENV' });

      expect(
        evaluateWhatsAppOutboundLock({ provider: 'twilio', tenantOutboundLocked: true }),
      ).toMatchObject({ blocked: true, code: 'WHATSAPP_OUTBOUND_LOCKED_TENANT' });

      expect(
        evaluateWhatsAppOutboundLock({ provider: 'mock', envOutboundLocked: 'true', tenantOutboundLocked: true }),
      ).toMatchObject({ blocked: false, code: 'ALLOWED' });
    });
  });

  describe('Live WhatsAppController + WhatsAppService Coexistence & Security Proofs', () => {
    const waMessages = new Map<string, Record<string, unknown>>();
    const inboxMessages = new Map<string, Record<string, unknown>>();
    let emittedEvents: Array<{ name: string; payload: Record<string, unknown>; alsTenant: string | undefined }> = [];
    let tenantConfig: Record<string, unknown> = {
      provider: 'meta',
      phoneNumberId: PHONE_NUMBER_ID,
      accessToken: 'plain-test-token',
      fromNumber: '+18685550100',
    };

    const staffChatMock = { routeInboundMessage: vi.fn(async () => ({ handled: false })) };
    const webhookLoggerMock = { log: vi.fn(async () => undefined) };
    const keyInboxMock = {
      upsertThread: vi.fn(async () => ({ id: 'th_wa_1' })),
      addMessage: vi.fn(async (input: Record<string, unknown>) => {
        if (typeof input.externalMessageId === 'string') {
          inboxMessages.set(input.externalMessageId, input);
        }
        return { message: { id: 'msg_in_1' } };
      }),
    };

    let service: WhatsAppService;
    let controller: WhatsAppController;

    beforeEach(() => {
      waMessages.clear();
      inboxMessages.clear();
      emittedEvents = [];
      tenantConfig = {
        provider: 'meta',
        phoneNumberId: PHONE_NUMBER_ID,
        accessToken: 'plain-test-token',
        fromNumber: '+18685550100',
      };
      vi.clearAllMocks();

      const prismaMock = {
        client: {
          business: {
            findFirst: vi.fn(async ({ where }: { where: Record<string, unknown> }) => {
              const idMatch = where.id ? where.id === 'biz_tt_01' : true;
              const metaWhere = where.metaData as { equals?: string } | undefined;
              const phoneMatch = metaWhere?.equals ? metaWhere.equals === PHONE_NUMBER_ID : true;
              return idMatch && phoneMatch ? { id: 'biz_tt_01' } : null;
            }),
            findUnique: vi.fn(async () => ({
              id: 'biz_tt_01',
              messageIntakeEnabled: false,
              metaData: { whatsapp: tenantConfig },
            })),
          },
          whatsAppContact: {
            upsert: vi.fn(async ({ create }: { create: Record<string, unknown> }) => ({
              id: 'wa_contact_1',
              ...create,
            })),
          },
          whatsAppMessage: {
            findFirst: vi.fn(async ({ where }: { where: { wamid?: string } }) => {
              return where.wamid ? waMessages.get(where.wamid) ?? null : null;
            }),
            create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
              const id = `wa_msg_${waMessages.size + 1}`;
              const row = { id, ...data };
              if (typeof data.wamid === 'string') waMessages.set(data.wamid, row);
              return row;
            }),
          },
          keyInboxMessage: {
            findFirst: vi.fn(async ({ where }: { where: { externalMessageId?: string } }) => {
              return where.externalMessageId ? inboxMessages.get(where.externalMessageId) ?? null : null;
            }),
          },
        },
      } as unknown as PrismaService;

      const eventsMock = {
        emit: vi.fn((name: string, payload: Record<string, unknown>) => {
          emittedEvents.push({ name, payload, alsTenant: getCurrentBusinessId() });
          return true;
        }),
      } as unknown as EventEmitter2;

      service = new WhatsAppService(
        prismaMock,
        eventsMock,
        {
          resolveContact: vi.fn(async () => ({
            contactId: 'contact_tessa',
            matchedOn: 'phone',
            isNew: false,
            merged: false,
          })),
        } as never,
        keyInboxMock as never,
        staffChatMock as never,
      );

      controller = new WhatsAppController(service, webhookLoggerMock as never, prismaMock);
    });

    it('NC-UH06-01 & NC-UH06-02: rejects unsigned/forged smb_message_echoes and cross-tenant phone_number_id swaps', async () => {
      const payload = {
        object: 'whatsapp_business_account',
        entry: [
          {
            changes: [
              {
                field: 'smb_message_echoes',
                value: {
                  metadata: { phone_number_id: PHONE_NUMBER_ID },
                  message_echoes: [
                    { id: 'wamid.forged.1', from: '18685550100', to: '18685550142', type: 'text', text: { body: 'hi' } },
                  ],
                },
              },
            ],
          },
        ],
      };
      const rawBody = Buffer.from(JSON.stringify(payload));

      // Forged signature on shared webhook
      await expect(
        controller.sharedWebhook(
          payload as never,
          undefined,
          undefined,
          undefined,
          { headers: { 'x-hub-signature-256': `sha256=${'0'.repeat(64)}` }, rawBody } as never,
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);

      // Valid signature but wrong businessId on tenant webhook (cross-tenant swap)
      await expect(
        controller.webhook(
          'biz_other_victim',
          payload as never,
          undefined,
          undefined,
          undefined,
          { headers: { 'x-hub-signature-256': signMeta(rawBody) }, rawBody } as never,
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('NC-UH06-03 & NC-UH06-04: captures signed smb_message_echoes inside runForTenant without loops, and deduplicates repeat wamid', async () => {
      const payload = {
        object: 'whatsapp_business_account',
        entry: [
          {
            changes: [
              {
                field: 'smb_message_echoes',
                value: {
                  metadata: { phone_number_id: PHONE_NUMBER_ID, display_phone_number: '+18685550100' },
                  message_echoes: [
                    {
                      id: 'wamid.phone.reply.1',
                      from: '18685550100',
                      to: '18685550142',
                      timestamp: '1734900100',
                      type: 'text',
                      text: { body: 'See you at 3pm!' },
                    },
                  ],
                },
              },
            ],
          },
        ],
      };
      const rawBody = Buffer.from(JSON.stringify(payload));
      const req = { headers: { 'x-hub-signature-256': signMeta(rawBody) }, rawBody } as never;

      const first = await controller.sharedWebhook(payload as never, undefined, undefined, undefined, req);
      expect(first).toEqual({
        success: true,
        routed: true,
        kind: 'smb_phone_echo',
        echoedCount: 1,
        deduplicatedCount: 0,
      });

      // Captured inside runForTenant, zero staffChat calls, zero outbound echo loops
      expect(staffChatMock.routeInboundMessage).not.toHaveBeenCalled();
      expect(keyInboxMock.addMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          direction: 'OUTBOUND',
          skipAnalysis: true,
          externalMessageId: 'wamid.phone.reply.1',
          contentText: 'See you at 3pm!',
        }),
      );
      const echoEvt = emittedEvents.find((e) => e.name === 'whatsapp.coexistence.echo_captured');
      expect(echoEvt?.alsTenant).toBe('biz_tt_01');

      // Replay exact same webhook -> deduplicated cleanly with zero duplicate rows
      const replay = await controller.sharedWebhook(payload as never, undefined, undefined, undefined, req);
      expect(replay).toEqual({
        success: true,
        routed: true,
        kind: 'smb_phone_echo',
        echoedCount: 0,
        deduplicatedCount: 1,
      });
      expect(waMessages.size).toBe(1);
    });

    it('captures inbound WhatsApp voice notes with cost-tracked transcription policy event', async () => {
      const prevLlmDisabled = process.env.LLM_DISABLED;
      process.env.LLM_DISABLED = '1';
      try {
        const voicePayload = {
          object: 'whatsapp_business_account',
          entry: [
            {
              changes: [
                {
                  field: 'messages',
                  value: {
                    metadata: { phone_number_id: PHONE_NUMBER_ID },
                    contacts: [{ wa_id: '18685550142', profile: { name: 'Tessa Ali' } }],
                    messages: [
                      {
                        id: 'wamid.voice.99',
                        from: '18685550142',
                        timestamp: '1734900200',
                        type: 'audio',
                        audio: { id: 'media_voice_99', mime_type: 'audio/ogg; codecs=opus', voice: true, duration: 30 },
                      },
                    ],
                  },
                },
              ],
            },
          ],
        };
        const rawBody = Buffer.from(JSON.stringify(voicePayload));
        const res = await controller.sharedWebhook(
          voicePayload as never,
          undefined,
          undefined,
          undefined,
          { headers: { 'x-hub-signature-256': signMeta(rawBody) }, rawBody } as never,
        );

        expect(res).toMatchObject({ success: true, routed: true, contactId: 'contact_tessa' });
        const voiceEvt = emittedEvents.find((e) => e.name === 'whatsapp.voice_note.received');
        expect(voiceEvt).toBeTruthy();
        expect(voiceEvt?.payload.transcriptionDecision).toMatchObject({
          allowed: false,
          reasonCode: 'LLM_DISABLED',
          estimatedCostMicroUsd: 3000,
        });
      } finally {
        if (prevLlmDisabled === undefined) {
          delete process.env.LLM_DISABLED;
        } else {
          process.env.LLM_DISABLED = prevLlmDisabled;
        }
      }
    });

    it('D-384 outbound lock blocks Meta API fetch fail-closed and exposes locked status on getStatus()', async () => {
      process.env.WHATSAPP_OUTBOUND_LOCKED = 'true';
      const fetchSpy = vi.spyOn(globalThis, 'fetch');

      const sendRes = await service.sendMessage('biz_tt_01', {
        to: '+18685550142',
        body: 'Should never leave while D-384 lock is on',
      });
      expect(sendRes.success).toBe(false);
      expect(sendRes.error).toContain('WHATSAPP_OUTBOUND_LOCKED_ENV');
      expect(fetchSpy).not.toHaveBeenCalled();

      const status = await service.getStatus('biz_tt_01', { writer: true });
      expect(status.connected).toBe(true);
      expect(status.coexistence.outboundLocked).toBe(true);
      expect(status.coexistence.lockCode).toBe('WHATSAPP_OUTBOUND_LOCKED_ENV');
      expect(status.coexistence.smbEchoesSupported).toBe(true);
      expect(status.coexistence.voiceNotesSupported).toBe(true);

      const masked = await service.getStatus('biz_tt_01', { writer: false });
      expect(masked).toEqual({
        connected: true,
        destination: {
          id: 'biz_tt_01:whatsapp',
          platformId: '+18685550100',
          displayName: '+18685550100',
        },
      });
      expect('coexistence' in masked).toBe(false);
    });
  });
});
