import 'reflect-metadata';
import { describe, it, expect, vi } from 'vitest';
import { MODULE_METADATA, OPTIONAL_DEPS_METADATA } from '@nestjs/common/constants';
import { Test } from '@nestjs/testing';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { AiModule } from './ai.module';
import { AiMessageSenderService } from './ai-message-sender.service';
import { CommerceModule } from '../commerce/commerce.module';
import { GmailService } from '../commerce/gmail.service';
import { WhatsAppModule } from '../whatsapp/whatsapp.module';
import { WhatsAppService } from '../whatsapp/whatsapp.service';
import { PrismaService } from '../../core/prisma/prisma.service';
import { TimelineService } from '../timeline/timeline.service';

function unwrapForwardRef(entry: unknown): unknown {
  if (entry && typeof entry === 'object' && 'forwardRef' in entry && typeof (entry as any).forwardRef === 'function') {
    return (entry as any).forwardRef();
  }
  return entry;
}

describe('P310 FG-KEY-OUTBOUND-DI: AiModule wires GmailService & WhatsAppService without silent @Optional() degradation', () => {
  it('P310-01: AiModule imports CommerceModule (exporting GmailService) and WhatsAppModule (exporting WhatsAppService)', () => {
    const rawImports: unknown[] = Reflect.getMetadata(MODULE_METADATA.IMPORTS, AiModule) ?? [];
    const resolvedImports = rawImports.map(unwrapForwardRef);

    expect(resolvedImports, 'AiModule must import CommerceModule (via forwardRef) so GmailService is injectable').toContain(
      CommerceModule,
    );
    expect(resolvedImports, 'AiModule must import WhatsAppModule (via forwardRef) so WhatsAppService is injectable').toContain(
      WhatsAppModule,
    );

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

  it('P310-03: NestJS DI fails fast when GmailService or WhatsAppService is missing instead of silently injecting undefined', async () => {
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
    ).rejects.toThrow(/GmailService|dependencies/i);

    await expect(
      Test.createTestingModule({
        providers: [...baseProviders, { provide: GmailService, useValue: { sendEmail: vi.fn() } }],
      }).compile(),
    ).rejects.toThrow(/WhatsAppService|dependencies/i);
  });

  it('P310-04: when both services are wired through DI, AiMessageSenderService delivers both email (GmailService) and whatsapp (WhatsAppService)', async () => {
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

    const moduleRef = await Test.createTestingModule({
      providers: [
        AiMessageSenderService,
        { provide: PrismaService, useValue: prisma },
        { provide: EventEmitter2, useValue: events },
        { provide: TimelineService, useValue: timeline },
        { provide: GmailService, useValue: gmail },
        { provide: WhatsAppService, useValue: whatsapp },
      ],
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
    expect(gmail.sendEmail).toHaveBeenCalledTimes(1);

    const waRes = await sender.sendMessage({
      businessId: 'biz_p310',
      contactId: 'c_p310',
      channel: 'whatsapp',
      body: 'WhatsApp body',
    });
    expect(waRes).toEqual({ success: true, channel: 'whatsapp', messageId: 'wa_p310_1' });
    expect(whatsapp.sendMessage).toHaveBeenCalledTimes(1);
  });
});
