import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createHmac } from 'node:crypto';
import { ForbiddenException } from '@nestjs/common';
import {
  buildAllTenantEmailDropAddresses,
  buildTenantEmailDropAddress,
  classifyEmailAuthentication,
  hmacSha256Hex,
  parseBankAlertEmail,
  validateEmailDropAttachments,
  verifyTenantEmailDropAddress,
} from '@keyflow/shared';
import { InboundCommunicationsService } from '../inbound-communications.service';
import { InboundCommunicationsController } from '../inbound-communications.controller';
import { IngestionOrchestrator } from '../../ingestion/ingestion-orchestrator.service';
import { DataInboxService } from '../../ingestion/data-inbox.service';
import { getCurrentBusinessId } from '../../../core/tenant/tenant-context';
import type { PrismaService } from '../../../core/prisma/prisma.service';
import type { EventEmitter2 } from '@nestjs/event-emitter';

const TEST_SECRET = 'uh05-test-hmac-secret-9f2a4c7e1b3d';
const VALID_PDF_B64 = Buffer.from('%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\n').toString('base64');
const VALID_OFX_B64 = Buffer.from(
  'OFXHEADER:100\n<OFX><STMTTRN><TRNAMT>1250.50</TRNAMT><FITID>RBL991</FITID></STMTTRN></OFX>',
).toString('base64');
const VALID_CAMT_B64 = Buffer.from(
  '<?xml version="1.0"?><Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.02"><BkToCstmrStmt></BkToCstmrStmt></Document>',
).toString('base64');
const MALICIOUS_PE_B64 = Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00]).toString('base64');
const MALICIOUS_HTML_B64 = Buffer.from('<!DOCTYPE html><html><script>alert(1)</script></html>').toString('base64');
const VALID_PNG_B64 = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]).toString('base64');

describe('UH-05 — Inbound Tenant Email Drop (HMAC Routing, DKIM/SPF Provenance, Attachments & Bank Alerts)', () => {
  const prevDropSecret = process.env.EMAIL_DROP_HMAC_SECRET;
  const prevWebhookSecret = process.env.INBOUND_WEBHOOK_SECRET;
  const prevDomain = process.env.EMAIL_DROP_DOMAIN;

  beforeEach(() => {
    process.env.EMAIL_DROP_HMAC_SECRET = TEST_SECRET;
    process.env.INBOUND_WEBHOOK_SECRET = TEST_SECRET;
    delete process.env.EMAIL_DROP_DOMAIN;
  });

  afterEach(() => {
    if (prevDropSecret === undefined) delete process.env.EMAIL_DROP_HMAC_SECRET;
    else process.env.EMAIL_DROP_HMAC_SECRET = prevDropSecret;
    if (prevWebhookSecret === undefined) delete process.env.INBOUND_WEBHOOK_SECRET;
    else process.env.INBOUND_WEBHOOK_SECRET = prevWebhookSecret;
    if (prevDomain === undefined) delete process.env.EMAIL_DROP_DOMAIN;
    else process.env.EMAIL_DROP_DOMAIN = prevDomain;
  });

  it('pure browser-isomorphic hmacSha256Hex matches Node crypto.createHmac bit-for-bit across 250 trials', () => {
    for (let i = 0; i < 250; i += 1) {
      const secret = `secret-key-${i}-${'x'.repeat(i % 80)}`;
      const msg = `kf-email-drop:v1:statements:biz_${i}_${'m'.repeat(i % 90)}`;
      const expected = createHmac('sha256', secret).update(msg).digest('hex');
      expect(hmacSha256Hex(secret, msg)).toBe(expected);
    }
  });

  it('NC-UH05-01: verifies legitimate HMAC drop addresses and fails closed on any tampered tenant, purpose, tag, or domain', () => {
    const minted = buildTenantEmailDropAddress({
      purpose: 'statements',
      businessId: 'biz_alpha_01',
      secret: TEST_SECRET,
    });

    const ok = verifyTenantEmailDropAddress({
      rawTo: `"Keyflow Statements" <${minted.address}>`,
      secret: TEST_SECRET,
    });
    expect(ok).toEqual({
      ok: true,
      purpose: 'statements',
      businessId: 'biz_alpha_01',
      domain: 'in.keyflowos.com',
      matchedAddress: minted.address,
    });

    // Tampered 1 character in tag
    const flipped = minted.address.replace(/([0-9a-f])@/, (_, ch: string) => `${ch === 'a' ? 'b' : 'a'}@`);
    const badTag = verifyTenantEmailDropAddress({ rawTo: flipped, secret: TEST_SECRET });
    expect(badTag.ok).toBe(false);
    if (!badTag.ok) expect(badTag.reasonCode).toBe('INVALID_TAG_SIGNATURE');

    // Cross-tenant swap (reuse biz_alpha_01 tag on biz_victim_02)
    const swappedTenant = minted.address.replace('biz_alpha_01', 'biz_victim_02');
    const badTenant = verifyTenantEmailDropAddress({ rawTo: swappedTenant, secret: TEST_SECRET });
    expect(badTenant.ok).toBe(false);
    if (!badTenant.ok) expect(badTenant.reasonCode).toBe('INVALID_TAG_SIGNATURE');

    // Purpose swap (reuse statements tag on receipts)
    const swappedPurpose = minted.address.replace('statements+', 'receipts+');
    const badPurpose = verifyTenantEmailDropAddress({ rawTo: swappedPurpose, secret: TEST_SECRET });
    expect(badPurpose.ok).toBe(false);
    if (!badPurpose.ok) expect(badPurpose.reasonCode).toBe('INVALID_TAG_SIGNATURE');

    // Wrong domain
    const wrongDomain = minted.address.replace('@in.keyflowos.com', '@evil.example');
    const badDomain = verifyTenantEmailDropAddress({ rawTo: wrongDomain, secret: TEST_SECRET });
    expect(badDomain.ok).toBe(false);
    if (!badDomain.ok) expect(badDomain.reasonCode).toBe('INVALID_DOMAIN');

    // Missing secret
    const noSecret = verifyTenantEmailDropAddress({ rawTo: minted.address, secret: '' });
    expect(noSecret.ok).toBe(false);
    if (!noSecret.ok) expect(noSecret.reasonCode).toBe('MISSING_SECRET');
  });

  it('NC-UH05-02: classifies DKIM/SPF/DMARC provenance accurately and quarantines unverified/spoofed mail', () => {
    const verified = classifyEmailAuthentication({
      authenticationResults: 'mx.keyflowos.com; dkim=pass header.i=@republictt.com; spf=pass; dmarc=pass',
    });
    expect(verified.tier).toBe('VERIFIED_AUTHENTICATED');
    expect(verified.spoofWarning).toBe(false);
    expect(verified.allowAutoImport).toBe(true);

    const partial = classifyEmailAuthentication({ dkim: 'pass', spf: 'neutral', dmarc: 'none' });
    expect(partial.tier).toBe('PARTIALLY_AUTHENTICATED');
    expect(partial.spoofWarning).toBe(false);
    expect(partial.allowAutoImport).toBe(false);

    const dmarcFail = classifyEmailAuthentication({
      authenticationResults: 'mx.test; dkim=pass; spf=pass; dmarc=fail',
    });
    expect(dmarcFail.tier).toBe('UNVERIFIED_OR_SPOOFED');
    expect(dmarcFail.spoofWarning).toBe(true);
    expect(dmarcFail.allowAutoImport).toBe(false);

    const missing = classifyEmailAuthentication({});
    expect(missing.tier).toBe('UNVERIFIED_OR_SPOOFED');
    expect(missing.spoofWarning).toBe(true);
    expect(missing.allowAutoImport).toBe(false);
  });

  it('parses Caribbean & global bank-alert emails into exact integer cents with zero float drift', () => {
    const rbl = parseBankAlertEmail({
      from: 'alerts@republictt.com',
      subject: 'Republic Bank Online Transfer Confirmed',
      body: 'Your account ending in 4821 has been credited with TTD 1,250.50. Reference: RBL-884129 on 2026-12-22.',
    });
    expect(rbl).toMatchObject({
      isBankAlert: true,
      institution: 'Republic Bank',
      direction: 'CREDIT',
      currency: 'TTD',
      amountCents: 125050,
      reference: 'RBL-884129',
      accountLast4: '4821',
      dateIso: '2026-12-22',
      confidence: 'high',
    });

    const fcb = parseBankAlertEmail({
      from: 'noreply@firstcitizenstt.com',
      subject: 'First Citizens Card Transaction Alert',
      body: 'POS Transaction debited US$89.99 from card ending in 9012. Ref #FCB77120.',
    });
    expect(fcb).toMatchObject({
      isBankAlert: true,
      institution: 'First Citizens (FCB)',
      direction: 'DEBIT',
      currency: 'USD',
      amountCents: 8999,
      reference: 'FCB77120',
      accountLast4: '9012',
      confidence: 'high',
    });

    const stripe = parseBankAlertEmail({
      from: 'notifications@stripe.com',
      subject: 'Stripe payout sent',
      body: 'Your payout of USD 3,410.25 is on the way. Reference: PO-992104.',
    });
    expect(stripe).toMatchObject({
      isBankAlert: true,
      institution: 'Stripe',
      direction: 'CREDIT',
      currency: 'USD',
      amountCents: 341025,
      reference: 'PO-992104',
      confidence: 'high',
    });
  });

  it('NC-UH05-03: validates bounded attachments fail-closed against executables, HTML/XSS, MIME spoofing, and bad base64', () => {
    const valid = validateEmailDropAttachments([
      { filename: 'receipt.pdf', mimeType: 'application/pdf', contentBase64: VALID_PDF_B64 },
      { filename: 'march.ofx', mimeType: 'application/octet-stream', contentBase64: VALID_OFX_B64 },
      { filename: 'statement-camt053.xml', mimeType: 'application/xml', contentBase64: VALID_CAMT_B64 },
    ]);
    expect(valid.ok).toBe(true);
    expect(valid.accepted).toHaveLength(3);
    expect(valid.accepted.filter((a) => a.isBankStatement)).toHaveLength(2);

    const exe = validateEmailDropAttachments([
      { filename: 'statement.pdf', mimeType: 'application/pdf', contentBase64: MALICIOUS_PE_B64 },
    ]);
    expect(exe.ok).toBe(false);
    expect(exe.reasonCode).toBe('DISALLOWED_EXECUTABLE');

    const xss = validateEmailDropAttachments([
      { filename: 'statement.csv', mimeType: 'text/csv', contentBase64: MALICIOUS_HTML_B64 },
    ]);
    expect(xss.ok).toBe(false);
    expect(xss.reasonCode).toBe('DISALLOWED_ACTIVE_CONTENT');

    const spoof = validateEmailDropAttachments([
      { filename: 'invoice.pdf', mimeType: 'application/pdf', contentBase64: VALID_PNG_B64 },
    ]);
    expect(spoof.ok).toBe(false);
    expect(spoof.reasonCode).toBe('MIME_SPOOF_DETECTED');

    const badB64 = validateEmailDropAttachments([
      { filename: 'note.txt', mimeType: 'text/plain', contentBase64: '!!!not-base64!!!' },
    ]);
    expect(badB64.ok).toBe(false);
    expect(badB64.reasonCode).toBe('INVALID_BASE64');
  });

  describe('Live InboundCommunicationsService + Controller + Orchestrator Integration', () => {
    let emittedEvents: Array<{ name: string; payload: Record<string, unknown>; tenantInAls: string | undefined }> = [];
    let service: InboundCommunicationsService;
    let controller: InboundCommunicationsController;

    const prismaMock = {
      client: {
        business: {
          findUnique: vi.fn(async () => ({ messageIntakeEnabled: false })),
        },
        channelDestination: {
          findFirst: vi.fn(async () => null),
        },
      },
    } as unknown as PrismaService;

    beforeEach(() => {
      emittedEvents = [];
      const eventsMock = {
        emit: vi.fn((name: string, payload: Record<string, unknown>) => {
          emittedEvents.push({ name, payload, tenantInAls: getCurrentBusinessId() });
          return true;
        }),
      } as unknown as EventEmitter2;

      service = new InboundCommunicationsService(
        prismaMock,
        eventsMock,
        { findContactIdByMatch: vi.fn(async () => null) } as never,
        { routeInboundMessage: vi.fn(async () => ({ handled: false })) } as never,
        { sendMessage: vi.fn(async () => undefined) } as never,
      );
      controller = new InboundCommunicationsController(service);
    });

    it('NC-UH05-04: pins verified HMAC tenant inside runForTenant and ignores forged body.businessId', async () => {
      const drop = buildTenantEmailDropAddress({
        purpose: 'statements',
        businessId: 'biz_tenant_a',
        secret: TEST_SECRET,
      });

      const result = await service.receiveEmail({
        businessId: 'biz_attacker_override',
        from: 'alerts@republictt.com',
        to: drop.address,
        subject: 'Republic Bank Deposit Confirmed',
        body: 'Account ending in 1234 credited TTD 500.00 Ref RBL-55412 2026-12-22',
        messageId: '<msg-rbl-55412@republictt.com>',
        authenticationResults: 'mx.keyflowos.com; dkim=pass; spf=pass; dmarc=pass',
        attachments: [{ filename: 'march.ofx', mimeType: 'application/x-ofx', contentBase64: VALID_OFX_B64 }],
      });

      expect(result.ok).toBe(true);
      expect(result.businessId).toBe('biz_tenant_a');
      expect(result.matchedOn).toBe('email_drop_hmac');
      expect(result.reason).toBe('email_drop_queued');
      expect(result.dropPurpose).toBe('statements');
      expect(result.filesAccepted).toBe(1);
      expect(result.bankAlert?.amountCents).toBe(50000);

      expect(emittedEvents).toHaveLength(2);
      expect(emittedEvents[0].name).toBe('ingestion.item.received');
      expect(emittedEvents[0].tenantInAls).toBe('biz_tenant_a');
      expect(emittedEvents[0].payload.businessId).toBe('biz_tenant_a');
      expect(emittedEvents[1].name).toBe('email.drop.received');
      expect(emittedEvents[1].tenantInAls).toBe('biz_tenant_a');
    });

    it('rejects forged drop HMAC tag fail-closed with zero emitted events', async () => {
      const result = await service.receiveEmail({
        businessId: 'biz_tenant_a',
        from: 'attacker@evil.test',
        to: 'statements+biz_tenant_a.000000000000000000000000@in.keyflowos.com',
        subject: 'Fake credit',
        body: 'Credited TTD 999999.00',
      });

      expect(result.ok).toBe(false);
      expect(result.reason).toBe('INVALID_TAG_SIGNATURE');
      expect(emittedEvents).toHaveLength(0);
    });

    it('rejects disguised executable email attachment fail-closed with zero emitted events', async () => {
      const drop = buildTenantEmailDropAddress({
        purpose: 'receipts',
        businessId: 'biz_tenant_a',
        secret: TEST_SECRET,
      });
      const result = await service.receiveEmail({
        from: 'supplier@vendor.test',
        to: drop.address,
        subject: 'Invoice attached',
        authenticationResults: 'dkim=pass; spf=pass; dmarc=pass',
        attachments: [{ filename: 'invoice.pdf', mimeType: 'application/pdf', contentBase64: MALICIOUS_PE_B64 }],
      });

      expect(result.ok).toBe(false);
      expect(result.reason).toBe('DISALLOWED_EXECUTABLE');
      expect(emittedEvents).toHaveLength(0);
    });

    it('controller verifies raw-body x-keyflow-signature before dispatching drop email', async () => {
      const drop = buildTenantEmailDropAddress({
        purpose: 'receipts',
        businessId: 'biz_signed_01',
        secret: TEST_SECRET,
      });
      const bodyObj = {
        from: 'billing@supplier.test',
        to: drop.address,
        subject: 'Supplier Receipt',
        body: 'Paid USD 120.00',
        dkim: 'pass',
        spf: 'pass',
      };
      const rawBody = Buffer.from(JSON.stringify(bodyObj));
      const sig = createHmac('sha256', TEST_SECRET).update(rawBody).digest('hex');

      const res = await controller.email(
        { headers: { 'x-keyflow-signature': `sha256=${sig}` }, rawBody } as never,
        bodyObj,
      );
      expect(res.ok).toBe(true);
      expect(res.businessId).toBe('biz_signed_01');

      await expect(
        controller.email(
          { headers: { 'x-keyflow-signature': 'sha256=deadbeef' }, rawBody } as never,
          bodyObj,
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('IngestionOrchestrator hard-blocks auto-execute when spoofWarning=true even if autoApproveThreshold is 0.1', async () => {
      const stored = new Map<string, Record<string, unknown>>();
      const orchPrisma = {
        client: {
          ingestionItem: {
            findUnique: vi.fn(async ({ where }: { where: Record<string, unknown> }) => {
              if (typeof where.id === 'string') return stored.get(where.id) ?? null;
              return null;
            }),
            create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
              const row = { id: 'ing_spoof_1', confidence: 0.99, ...data };
              stored.set('ing_spoof_1', row);
              return row;
            }),
            update: vi.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
              const cur = stored.get(where.id) ?? { id: where.id };
              const next = { ...cur, ...data };
              stored.set(where.id, next);
              return next;
            }),
          },
          connectorStatus: {
            findUnique: vi.fn(async () => ({ intakeEnabled: true, autoApproveThreshold: 0.1 })),
          },
          keyInboxMessage: {
            findUnique: vi.fn(async () => ({
              id: 'm_1',
              aiConfidence: 0.99,
              aiAnalysis: { intent: 'payment_confirmation' },
              extractedEntities: {},
              suggestedActions: [{ id: 'a1', type: 'mark_paid', title: 'Mark Paid', payload: {} }],
            })),
          },
        },
      } as unknown as PrismaService;

      const orchestrator = new IngestionOrchestrator(
        orchPrisma,
        { resolveContact: vi.fn(async () => ({ contactId: 'c_1', created: false })) } as never,
        { createApprovalItem: vi.fn(async () => ({ id: 'gov_1' })) } as never,
        {} as never,
        {
          upsertThread: vi.fn(async () => ({ id: 'th_1' })),
          addMessage: vi.fn(async () => ({ message: { id: 'm_1' } })),
          analyzeMessage: vi.fn(async () => undefined),
          analyzeThread: vi.fn(async () => ({
            aiSummary: 'Spoofed payment claim',
            aiIntent: 'payment_confirmation',
            aiUrgency: 'HIGH',
          })),
        } as never,
        { execute: vi.fn() } as never,
      );

      const executeSpy = vi.spyOn(orchestrator, 'execute');

      const item = await orchestrator.receive(
        {
          sourceType: 'email',
          sourceConnectorType: 'email_drop',
          externalId: 'email_drop:statements:spoof-1',
          from: { email: 'alerts@republictt.com' },
          subject: 'Spoofed transfer',
          body: 'Credited TTD 50,000.00',
          rawPayload: { spoofWarning: true, allowAutoImport: false },
        },
        'biz_tenant_a',
      );

      expect(item.status).toBe('reviewing');
      expect(executeSpy).not.toHaveBeenCalled();
    });

    it('NC-UH05-05: DataInboxService.getEmailDropAddresses mints 3 signed addresses when configured and fails closed when secret is unset', () => {
      const inbox = new DataInboxService(prismaMock, {} as never);
      const configured = inbox.getEmailDropAddresses('biz_tt_01');
      expect(configured.configured).toBe(true);
      expect(configured.addresses).toHaveLength(3);
      expect(configured.addresses.map((a) => a.purpose)).toEqual(['inbox', 'receipts', 'statements']);

      const expectedAll = buildAllTenantEmailDropAddresses({ businessId: 'biz_tt_01', secret: TEST_SECRET });
      expect(configured.addresses.map((a) => a.address)).toEqual(expectedAll.map((a) => a.address));

      delete process.env.EMAIL_DROP_HMAC_SECRET;
      delete process.env.INBOUND_WEBHOOK_SECRET;
      const unconfigured = inbox.getEmailDropAddresses('biz_tt_01');
      expect(unconfigured.configured).toBe(false);
      expect(unconfigured.addresses).toEqual([]);
    });
  });
});
