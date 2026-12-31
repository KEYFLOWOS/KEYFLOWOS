import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { KeyInboxMessage, KeyInboxThread } from '@prisma/client';
import {
  CONSENT_REVOKED_CODE,
  CONTACT_DO_NOT_CONTACT_CODE,
  DNC_LOOKUP_FAILED_CODE,
  evaluateOutboundContactEligibility,
} from '../../core/communications/outbound-dnc-guard';
import { AiMessageSenderService } from '../ai/ai-message-sender.service';
import { KeyInboxReplySenderService } from '../key-inbox/key-inbox-reply-sender.service';

describe('B02: Universal Fail-Closed Do-Not-Contact (DNC) & Consent Choke Point', () => {
  it('allows non-DNC contact with granted or absent consent record', async () => {
    const db = {
      contact: { findFirst: vi.fn().mockResolvedValue({ id: 'c_ok', doNotContact: false }) },
      consentRecord: { findFirst: vi.fn().mockResolvedValue({ status: 'granted', channel: 'email' }) },
    };
    const res = await evaluateOutboundContactEligibility(db, {
      businessId: 'biz_chs',
      contactId: 'c_ok',
      channel: 'email',
    });
    expect(res).toEqual({ allowed: true });
  });

  it('NEGATIVE CONTROL: blocks contact marked doNotContact=true', async () => {
    const res = await evaluateOutboundContactEligibility(
      {},
      {
        businessId: 'biz_chs',
        contactId: 'c_dnc',
        channel: 'whatsapp',
        contactSnapshot: { doNotContact: true },
      },
    );
    expect(res.allowed).toBe(false);
    if (!res.allowed) {
      expect(res.code).toBe(CONTACT_DO_NOT_CONTACT_CODE);
    }
  });

  it('NEGATIVE CONTROL: blocks contact whose latest ConsentRecord is revoked', async () => {
    const db = {
      consentRecord: {
        findFirst: vi.fn().mockResolvedValue({ status: 'revoked', channel: 'whatsapp', consentType: 'all' }),
      },
    };
    const res = await evaluateOutboundContactEligibility(db, {
      businessId: 'biz_chs',
      contactId: 'c_revoked',
      channel: 'whatsapp',
      contactSnapshot: { doNotContact: false },
    });
    expect(res.allowed).toBe(false);
    if (!res.allowed) {
      expect(res.code).toBe(CONSENT_REVOKED_CODE);
    }
  });

  it('NEGATIVE CONTROL: fails closed on DB lookup error during DNC verification', async () => {
    const db = {
      consentRecord: {
        findFirst: vi.fn().mockRejectedValue(new Error('DB timeout')),
      },
    };
    const res = await evaluateOutboundContactEligibility(db, {
      businessId: 'biz_chs',
      contactId: 'c_err',
      channel: 'email',
      contactSnapshot: { doNotContact: false },
    });
    expect(res.allowed).toBe(false);
    if (!res.allowed) {
      expect(res.code).toBe(DNC_LOOKUP_FAILED_CODE);
    }
  });

  it('AiMessageSenderService blocks DNC contact BEFORE invoking Gmail or WhatsApp providers', async () => {
    const gmailSend = vi.fn();
    const waSend = vi.fn();
    const prismaStub = {
      client: {
        contact: {
          findFirst: vi.fn().mockResolvedValue({
            id: 'c_dnc',
            firstName: 'Test',
            lastName: 'Patient',
            email: 'dnc@example.test',
            phone: '+18685551234',
            whatsappNumber: '+18685551234',
            preferredChannel: 'email',
            doNotContact: true,
          }),
        },
        consentRecord: { findFirst: vi.fn().mockResolvedValue(null) },
      },
    } as unknown as ConstructorParameters<typeof AiMessageSenderService>[0];

    const sender = new AiMessageSenderService(
      prismaStub,
      { emit: vi.fn() } as unknown as ConstructorParameters<typeof AiMessageSenderService>[1],
      { sendEmail: gmailSend } as unknown as ConstructorParameters<typeof AiMessageSenderService>[2],
      { sendMessage: waSend } as unknown as ConstructorParameters<typeof AiMessageSenderService>[3],
      { create: vi.fn() } as unknown as ConstructorParameters<typeof AiMessageSenderService>[4],
    );

    const emailRes = await sender.sendMessage({
      businessId: 'biz_chs',
      contactId: 'c_dnc',
      channel: 'email',
      subject: 'Follow-up',
      body: 'Checking in',
    });
    expect(emailRes.success).toBe(false);
    expect(emailRes.errorCode).toBe(CONTACT_DO_NOT_CONTACT_CODE);
    expect(gmailSend).not.toHaveBeenCalled();

    const waRes = await sender.sendMessage({
      businessId: 'biz_chs',
      contactId: 'c_dnc',
      channel: 'whatsapp',
      body: 'Checking in',
    });
    expect(waRes.success).toBe(false);
    expect(waRes.errorCode).toBe(CONTACT_DO_NOT_CONTACT_CODE);
    expect(waSend).not.toHaveBeenCalled();
  });

  it('KeyInboxReplySenderService blocks DNC contact reply BEFORE dispatching provider call', async () => {
    const moduleRefGet = vi.fn();
    const msgUpdate = vi.fn().mockResolvedValue({});
    const emitEvent = vi.fn().mockResolvedValue({});
    const prismaStub = {
      client: {
        contact: {
          findFirst: vi.fn().mockResolvedValue({ id: 'c_dnc', doNotContact: true }),
        },
        consentRecord: { findFirst: vi.fn().mockResolvedValue(null) },
        keyInboxMessage: {
          findFirst: vi.fn().mockResolvedValue(null),
          update: msgUpdate,
        },
      },
    } as unknown as ConstructorParameters<typeof KeyInboxReplySenderService>[1];

    const replySender = new KeyInboxReplySenderService(
      { get: moduleRefGet } as unknown as ConstructorParameters<typeof KeyInboxReplySenderService>[0],
      prismaStub,
      { emit: emitEvent } as unknown as ConstructorParameters<typeof KeyInboxReplySenderService>[2],
    );

    const thread = {
      id: 'thr_1',
      businessId: 'biz_chs',
      contactId: 'c_dnc',
      channel: 'email',
    } as unknown as KeyInboxThread;
    const message = {
      id: 'msg_1',
      threadId: 'thr_1',
      body: 'Reply text',
    } as unknown as KeyInboxMessage;

    const result = await replySender.sendReply('biz_chs', thread, message, 'user_1');
    expect(result.success).toBe(false);
    expect(result.status).toBe('FAILED');
    expect(result.error).toContain(CONTACT_DO_NOT_CONTACT_CODE);
    expect(moduleRefGet).not.toHaveBeenCalled();
  });

  it('STATIC ANTI-BYPASS: AiMessageSenderService and KeyInboxReplySenderService both enforce evaluateOutboundContactEligibility', () => {
    const aiSenderSrc = readFileSync(join(__dirname, '../ai/ai-message-sender.service.ts'), 'utf8');
    const inboxSenderSrc = readFileSync(
      join(__dirname, '../key-inbox/key-inbox-reply-sender.service.ts'),
      'utf8',
    );
    expect(aiSenderSrc).toContain('evaluateOutboundContactEligibility');
    expect(inboxSenderSrc).toContain('evaluateOutboundContactEligibility');
  });

  it('SCHEMA PARITY: queries ConsentRecord ordered by createdAt (matching Prisma schema, never non-existent recordedAt)', async () => {
    const findFirst = vi.fn().mockResolvedValue({ status: 'granted', channel: 'email' });
    const db = {
      consentRecord: { findFirst },
    };

    const res = await evaluateOutboundContactEligibility(db, {
      businessId: 'biz_schema_check',
      contactId: 'c_schema',
      channel: 'email',
      contactSnapshot: { doNotContact: false },
    });

    expect(res).toEqual({ allowed: true });
    expect(findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        orderBy: { createdAt: 'desc' },
      }),
    );

    const schemaPath = join(__dirname, '../../../../../packages/db/prisma/schema.prisma');
    const schema = readFileSync(schemaPath, 'utf8');
    const modelMatch = schema.match(/model\s+ConsentRecord\s*\{([\s\S]*?)\n\}/);
    expect(modelMatch, 'ConsentRecord model must exist in Prisma schema').not.toBeNull();
    expect(modelMatch![1]).toMatch(/\bcreatedAt\s+DateTime/);
    expect(modelMatch![1]).not.toMatch(/\brecordedAt\b/);
  });
});
