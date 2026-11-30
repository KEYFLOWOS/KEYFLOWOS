import 'reflect-metadata';
import { describe, it, expect, vi } from 'vitest';
import { Module, forwardRef } from '@nestjs/common';
import { MODULE_METADATA, OPTIONAL_DEPS_METADATA } from '@nestjs/common/constants';
import { Test } from '@nestjs/testing';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { AiModule } from './ai.module';
import { AiMessageSenderService } from './ai-message-sender.service';
import { CommerceModule } from '../commerce/commerce.module';
import { GmailService } from '../commerce/gmail.service';
import { WhatsAppModule } from '../whatsapp/whatsapp.module';
import { WhatsAppService } from '../whatsapp/whatsapp.service';
import { KeyInboxModule } from '../key-inbox/key-inbox.module';
import { PrismaService } from '../../core/prisma/prisma.service';
import { TimelineService } from '../timeline/timeline.service';

function isForwardRef(entry: unknown): entry is { forwardRef: () => unknown } {
  return Boolean(
    entry && typeof entry === 'object' && 'forwardRef' in entry && typeof (entry as { forwardRef?: unknown }).forwardRef === 'function',
  );
}

describe('P310 FG-KEY-OUTBOUND-DI: AiModule wires GmailService & WhatsAppService without silent @Optional() degradation', () => {
  it('P310-01: AiModule imports CommerceModule and WhatsAppModule via forwardRef, and WhatsAppModule wraps KeyInboxModule via forwardRef', () => {
    const aiRawImports: unknown[] = Reflect.getMetadata(MODULE_METADATA.IMPORTS, AiModule) ?? [];
    const commerceEntry = aiRawImports.find((e) => isForwardRef(e) && e.forwardRef() === CommerceModule);
    const whatsappEntry = aiRawImports.find((e) => isForwardRef(e) && e.forwardRef() === WhatsAppModule);

    expect(
      commerceEntry,
      'AiModule must import CommerceModule via forwardRef(() => CommerceModule) so GmailService is injectable',
    ).toBeDefined();
    expect(
      whatsappEntry,
      'AiModule must import WhatsAppModule via forwardRef(() => WhatsAppModule) so WhatsAppService is injectable',
    ).toBeDefined();

    const whatsappRawImports: unknown[] = Reflect.getMetadata(MODULE_METADATA.IMPORTS, WhatsAppModule) ?? [];
    const keyInboxEntry = whatsappRawImports.find((e) => isForwardRef(e) && e.forwardRef() === KeyInboxModule);
    expect(
      keyInboxEntry,
      'WhatsAppModule must import KeyInboxModule via forwardRef(() => KeyInboxModule) to avoid circular TDZ',
    ).toBeDefined();

    const commerceExports: unknown[] = Reflect.getMetadata(MODULE_METADATA.EXPORTS, CommerceModule) ?? [];
    const whatsappExports: unknown[] = Reflect.getMetadata(MODULE_METADATA.EXPORTS, WhatsAppModule) ?? [];
    expect(commerceExports).toContain(GmailService);
    expect(whatsappExports).toContain(WhatsAppService);
  });

  it('P310-02: AiMessageSenderService requires GmailService and WhatsAppService (zero silent @Optional() masking)', () => {
    const optionalParams: number[] = Reflect.getMetadata(OPTIONAL_DEPS_METADATA, AiMessageSenderService) ?? [];
    expect(optionalParams).not.toContain(2); // GmailService
    expect(optionalParams).not.toContain(3); // WhatsAppService
  });

  it('P310-03: NestJS DI fails fast on exact parameter indices [2] (GmailService) and [3] (WhatsAppService) when missing', async () => {
    const baseProviders = [
      AiMessageSenderService,
      { provide: PrismaService, useValue: { client: {} } },
      { provide: EventEmitter2, useValue: { emit: vi.fn() } },
      { provide: TimelineService, useValue: { recordContactEvent: vi.fn() } },
    ];

    await expect(
      Test.createTestingModule({
        providers: [...baseProviders, { provide: WhatsAppService, useValue: { sendMessage: vi.fn() } }],
      }).compile(),
    ).rejects.toThrow(/AiMessageSenderService.*index \[2\]/s);

    await expect(
      Test.createTestingModule({
        providers: [...baseProviders, { provide: GmailService, useValue: { sendEmail: vi.fn() } }],
      }).compile(),
    ).rejects.toThrow(/AiMessageSenderService.*index \[3\]/s);
  });

  it('P310-04: resolves GmailService and WhatsAppService across cyclic forwardRef module boundaries and enforces tenant businessId scoping', async () => {
    const gmail = { sendEmail: vi.fn(async () => ({ messageId: 'gmail_p310_1' })) };
    const whatsapp = { sendMessage: vi.fn(async () => ({ success: true, messageId: 'wa_p310_1' })) };
    const timeline = { recordContactEvent: vi.fn(async () => undefined) };
    const events = { emit: vi.fn() };
    const prisma = {
      client: {
        contact: {
          findFirst: vi.fn(async () => ({
            id: 'c_p310',
            firstName: 'Ada',
            lastName: 'Lovelace',
            email: 'ada@example.test',
            phone: '+18685550100',
            whatsappNumber: '+18685550100',
            preferredChannel: 'whatsapp',
          })),
        },
      },
    };

    // Mirrors real circular module topology:
    // ConsumerAiModule -> forwardRef(ExportedCommerceModule) -> forwardRef(ConsumerAiModule)
    // ConsumerAiModule -> forwardRef(ExportedWhatsAppModule) -> forwardRef(ConsumerAiModule)
    @Module({
      imports: [forwardRef(() => ConsumerAiModule)],
      providers: [{ provide: GmailService, useValue: gmail }],
      exports: [GmailService],
    })
    class ExportedCommerceModule {}

    @Module({
      imports: [forwardRef(() => ConsumerAiModule)],
      providers: [{ provide: WhatsAppService, useValue: whatsapp }],
      exports: [WhatsAppService],
    })
    class ExportedWhatsAppModule {}

    @Module({
      imports: [forwardRef(() => ExportedCommerceModule), forwardRef(() => ExportedWhatsAppModule)],
      providers: [
        AiMessageSenderService,
        { provide: PrismaService, useValue: prisma },
        { provide: EventEmitter2, useValue: events },
        { provide: TimelineService, useValue: timeline },
      ],
      exports: [AiMessageSenderService],
    })
    class ConsumerAiModule {}

    const moduleRef = await Test.createTestingModule({
      imports: [ConsumerAiModule],
    }).compile();

    const sender = moduleRef.get(AiMessageSenderService);

    const emailRes = await sender.sendMessage({
      businessId: 'biz_p310',
      contactId: 'c_p310',
      channel: 'email',
      subject: 'Hello',
      body: 'Email body',
    });
    expect(emailRes).toEqual({ success: true, channel: 'email', messageId: 'gmail_p310_1' });
    expect(prisma.client.contact.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'c_p310', businessId: 'biz_p310', deletedAt: null },
      }),
    );
    expect(gmail.sendEmail).toHaveBeenCalledTimes(1);
    expect(gmail.sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        businessId: 'biz_p310',
        to: 'ada@example.test',
        subject: 'Hello',
      }),
    );

    const waRes = await sender.sendMessage({
      businessId: 'biz_p310',
      contactId: 'c_p310',
      channel: 'whatsapp',
      body: 'WhatsApp body',
    });
    expect(waRes).toEqual({ success: true, channel: 'whatsapp', messageId: 'wa_p310_1' });
    expect(whatsapp.sendMessage).toHaveBeenCalledTimes(1);
    expect(whatsapp.sendMessage).toHaveBeenCalledWith('biz_p310', {
      to: '+18685550100',
      body: 'WhatsApp body',
    });
  });

  it('P310-05: neutralizes CRLF header injection in subject and HTML-escapes body and fromName (SEC-P310-1, SEC-P310-2)', async () => {
    const gmail = {
      sendEmail: vi.fn(
        async (_msg: { businessId: string; to: string; subject: string; htmlBody: string; textBody: string }) => ({
          messageId: 'gmail_p310_sec',
        }),
      ),
    };
    const whatsapp = { sendMessage: vi.fn(async () => ({ success: true, messageId: 'wa_p310_sec' })) };
    const timeline = { recordContactEvent: vi.fn(async () => undefined) };
    const events = { emit: vi.fn() };
    const prisma = {
      client: {
        contact: {
          findFirst: vi.fn(async () => ({
            id: 'c_sec',
            firstName: 'Ada',
            lastName: 'Lovelace',
            email: 'ada@example.test',
            phone: null,
            whatsappNumber: null,
            preferredChannel: 'email',
          })),
        },
      },
    };

    const sender = new AiMessageSenderService(
      prisma as never,
      events as never,
      gmail as never,
      whatsapp as never,
      timeline as never,
    );

    await sender.sendMessage({
      businessId: 'biz_sec',
      contactId: 'c_sec',
      channel: 'email',
      subject: 'Invoice Ready\r\nBcc: attacker@evil.test\nX-Injected: 1',
      body: 'Click <a href="https://evil.test">here</a> & \'confirm\'\nLine 2',
      fromName: '<img src=x onerror="alert(1)">\r\nTeam & \'Ops\'',
    });

    expect(gmail.sendEmail).toHaveBeenCalledTimes(1);
    const sent = gmail.sendEmail.mock.calls[0][0];
    expect(sent.subject).toBe('Invoice Ready Bcc: attacker@evil.test X-Injected: 1');
    expect(sent.subject).not.toMatch(/[\r\n]/);
    expect(sent.htmlBody).toContain('Click &lt;a href=&quot;https://evil.test&quot;&gt;here&lt;/a&gt; &amp; &#39;confirm&#39;<br>Line 2');
    expect(sent.htmlBody).toContain('— &lt;img src=x onerror=&quot;alert(1)&quot;&gt; Team &amp; &#39;Ops&#39;');
    expect(sent.htmlBody).not.toContain('<img ');
    expect(sent.htmlBody).not.toContain('<a href=');
    expect(timeline.recordContactEvent).toHaveBeenCalledWith(
      'biz_sec',
      'c_sec',
      'message.out',
      expect.objectContaining({
        channel: 'email',
        to: 'ada@example.test',
        subject: 'Invoice Ready Bcc: attacker@evil.test X-Injected: 1',
      }),
    );
    expect(events.emit).toHaveBeenCalledWith(
      'message.sent',
      expect.objectContaining({
        businessId: 'biz_sec',
        contactId: 'c_sec',
        channel: 'email',
        meta: expect.objectContaining({
          to: 'ada@example.test',
          subject: 'Invoice Ready Bcc: attacker@evil.test X-Injected: 1',
        }),
      }),
    );

    // Blank / CRLF-only subject falls back cleanly to default subject.
    await sender.sendMessage({
      businessId: 'biz_sec',
      contactId: 'c_sec',
      channel: 'email',
      subject: '  \r\n\t  ',
      body: 'Plain message',
    });
    expect(gmail.sendEmail.mock.calls[1][0].subject).toBe('Message from your business');

    // SEC-P310-3: CR/LF/control characters or whitespace-only contact.email must fail closed before Gmail or logging.
    for (const badEmail of [
      'victim@example.test\r\nBcc: attacker@evil.test',
      'victim@example.test\nCc: attacker@evil.test',
      'victim@example.test\x00evil',
      '   ',
    ]) {
      gmail.sendEmail.mockClear();
      timeline.recordContactEvent.mockClear();
      events.emit.mockClear();
      prisma.client.contact.findFirst.mockResolvedValueOnce({
        id: 'c_bad_email',
        firstName: 'Bad',
        lastName: 'Email',
        email: badEmail,
        phone: null,
        whatsappNumber: null,
        preferredChannel: 'email',
      });

      const rejected = await sender.sendMessage({
        businessId: 'biz_sec',
        contactId: 'c_bad_email',
        channel: 'email',
        subject: 'Normal',
        body: 'Hello',
      });
      expect(rejected).toEqual({
        success: false,
        channel: 'email',
        error: 'Contact has an invalid email address',
      });
      expect(gmail.sendEmail).not.toHaveBeenCalled();
      expect(timeline.recordContactEvent).not.toHaveBeenCalled();
      expect(events.emit).not.toHaveBeenCalled();
    }
  });
});
