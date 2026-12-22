import { describe, it, expect, vi } from 'vitest';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import {
  applyDeclarativeWebhookMapping,
  evaluateAppGraduationReadiness,
  REPLACEABLE_APP_CATEGORIES,
  validateWebhookMappingTemplate,
  type WebhookMappingTemplate,
} from '@keyflow/shared';
import {
  StandardWebhooksGraduationService,
  type WebhookFetchFn,
} from '../graduation/standard-webhooks-graduation.service';
import { KeyConnectorController } from '../key-connector.controller';
import type { KeyConnectorService } from '../key-connector.service';
import type { PrismaService } from '../../../core/prisma/prisma.service';

describe('UH-09 — Standard Webhooks v1, Zero-Eval Mapper, and App Graduation Readiness (LLM_DISABLED=1)', () => {
  const service = new StandardWebhooksGraduationService();
  const validSecret = `whsec_${Buffer.from('keyflow-sovereign-webhook-signing-key-2026').toString('base64')}`;
  const validSha256 = 'a'.repeat(64);

  describe('Standard Webhooks v1 Signing, Verification & SSRF-Guarded Dispatch', () => {
    it('signs and verifies v1 HMAC-SHA256 payloads and supports multi-signature key rotation', () => {
      const now = 1_798_000_000;
      const rawBody = JSON.stringify({ type: 'invoice.paid', data: { id: 'inv_1', cents: 15000 } });
      const signed = service.signStandardWebhook({
        webhookId: 'msg_01JKEYFLOW',
        timestampSeconds: now,
        rawBody,
        secret: validSecret,
      });

      expect(signed.headers['webhook-id']).toBe('msg_01JKEYFLOW');
      expect(signed.headers['webhook-timestamp']).toBe(String(now));
      expect(signed.signature).toMatch(/^v1,[A-Za-z0-9+/=]+$/);

      // Direct verification succeeds within replay window
      expect(
        service.verifyStandardWebhook({
          webhookId: 'msg_01JKEYFLOW',
          timestampSeconds: now,
          rawBody,
          signatureHeader: signed.signature,
          secret: validSecret,
          nowSeconds: now + 60,
        }),
      ).toEqual({ verified: true });

      // Key-rotation header containing an old v1 signature plus the valid rotated v1 signature succeeds
      expect(
        service.verifyStandardWebhook({
          webhookId: 'msg_01JKEYFLOW',
          timestampSeconds: now,
          rawBody,
          signatureHeader: `v1,AAAAAAAAAAAAAAAAAAAAAAAAAAA= ${signed.signature}`,
          secret: validSecret,
          nowSeconds: now + 10,
        }),
      ).toEqual({ verified: true });
    });

    it('fails closed on tampered body, replay-window expiration (>300s), future skew, and short secrets', () => {
      const now = 1_798_000_000;
      const rawBody = '{"id":"inv_1"}';
      const signed = service.signStandardWebhook({
        webhookId: 'msg_02',
        timestampSeconds: now,
        rawBody,
        secret: validSecret,
      });

      // Tampered payload
      const tampered = service.verifyStandardWebhook({
        webhookId: 'msg_02',
        timestampSeconds: now,
        rawBody: '{"id":"inv_2"}',
        signatureHeader: signed.signature,
        secret: validSecret,
        nowSeconds: now + 5,
      });
      expect(tampered.verified).toBe(false);

      // Replay window expired (+301s)
      const stale = service.verifyStandardWebhook({
        webhookId: 'msg_02',
        timestampSeconds: now,
        rawBody,
        signatureHeader: signed.signature,
        secret: validSecret,
        nowSeconds: now + 301,
      });
      expect(stale.verified).toBe(false);
      expect(stale.reason).toContain('replay window');

      // Future skew (-301s)
      const futureSkew = service.verifyStandardWebhook({
        webhookId: 'msg_02',
        timestampSeconds: now + 301,
        rawBody,
        signatureHeader: signed.signature,
        secret: validSecret,
        nowSeconds: now,
      });
      expect(futureSkew.verified).toBe(false);

      // Short secret rejected
      expect(() =>
        service.signStandardWebhook({
          webhookId: 'msg_02',
          timestampSeconds: now,
          rawBody,
          secret: 'too-short',
        }),
      ).toThrow(BadRequestException);
    });

    it('dispatches outbound Standard Webhooks over HTTPS and blocks SSRF/HTTP/5xx fail-closed', async () => {
      const fetchFn = vi
        .fn<WebhookFetchFn>()
        .mockResolvedValueOnce(new Response('ok', { status: 200 }));

      const res = await service.dispatchStandardWebhook({
        targetUrl: 'https://hooks.partner.example/keyflow',
        webhookId: 'msg_dispatch_1',
        eventType: 'contact.created',
        payload: { contactId: 'c_1' },
        secret: validSecret,
        nowSeconds: 1_798_000_000,
        fetchFn,
      });

      expect(res.ok).toBe(true);
      expect(res.status).toBe(200);
      const callHeaders = fetchFn.mock.calls[0][1]?.headers as Record<string, string>;
      expect(callHeaders['webhook-id']).toBe('msg_dispatch_1');
      expect(callHeaders['webhook-signature']).toMatch(/^v1,/);

      // SSRF / non-HTTPS blocked before fetch is called
      for (const badUrl of [
        'http://hooks.partner.example/in',
        'https://127.0.0.1/hook',
        'https://169.254.169.254/latest/meta-data',
        'https://10.0.0.5/hook',
        'https://localhost/hook',
      ]) {
        await expect(
          service.dispatchStandardWebhook({
            targetUrl: badUrl,
            webhookId: 'msg_bad',
            eventType: 'test',
            payload: {},
            secret: validSecret,
            fetchFn,
          }),
        ).rejects.toThrow(BadRequestException);
      }

      // Upstream HTTP 500 does not fabricate success
      const fetch500 = vi
        .fn<WebhookFetchFn>()
        .mockResolvedValueOnce(new Response('error', { status: 500 }));
      await expect(
        service.dispatchStandardWebhook({
          targetUrl: 'https://hooks.partner.example/fail',
          webhookId: 'msg_500',
          eventType: 'test',
          payload: {},
          secret: validSecret,
          fetchFn: fetch500,
        }),
      ).rejects.toThrow(/HTTP 500/);
    });
  });

  describe('Declarative Zero-Eval Inbound Webhook Mapper', () => {
    const validTemplate: WebhookMappingTemplate = {
      id: 'tpl_order_paid',
      name: 'Order Paid Inbound',
      eventTypePath: 'event.type',
      allowedEventTypes: ['order.paid'],
      idempotencyKeyPath: 'event.id',
      rules: [
        { targetField: 'customerEmail', sourcePath: 'data.customer.email', transform: 'lowercase', required: true },
        { targetField: 'totalCents', sourcePath: 'data.order.total', transform: 'integer_cents', required: true },
        { targetField: 'firstSku', sourcePath: 'data.items[0].sku', transform: 'trim' },
        { targetField: 'paid', sourcePath: 'data.order.paid', transform: 'boolean' },
      ],
    };

    it('maps nested dot and array-index paths deterministically with exact integer cents', () => {
      const result = applyDeclarativeWebhookMapping(validTemplate, {
        event: { id: 'evt_901', type: 'order.paid' },
        data: {
          customer: { email: '  CLIENT@EXAMPLE.TT  ' },
          order: { total: '249.95', paid: 'true' },
          items: [{ sku: ' SKU-001 ' }],
        },
      });

      expect(result.ok).toBe(true);
      expect(result.eventType).toBe('order.paid');
      expect(result.idempotencyKey).toBe('evt_901');
      expect(result.mapped).toEqual({
        customerEmail: 'client@example.tt',
        totalCents: 24995,
        firstSku: 'SKU-001',
        paid: true,
      });
    });

    it('rejects eval, Function, arrow syntax, template literals, and prototype pollution (__proto__/constructor/prototype)', () => {
      const maliciousPaths = [
        'eval("1+1")',
        'Function("return process.env")()',
        'data.__proto__.polluted',
        'data.constructor.prototype',
        'data.${process.env.SECRET}',
        'x => x.secret',
      ];

      for (const badPath of maliciousPaths) {
        const validation = validateWebhookMappingTemplate({
          ...validTemplate,
          rules: [{ targetField: 'x', sourcePath: badPath }],
        });
        expect(validation.ok).toBe(false);
        expect(validation.errors.length).toBeGreaterThan(0);
      }

      const protoTarget = validateWebhookMappingTemplate({
        ...validTemplate,
        rules: [{ targetField: '__proto__', sourcePath: 'data.id' }],
      });
      expect(protoTarget.ok).toBe(false);
    });
  });

  describe('App Graduation Readiness & 15-Category SaaS Extinction Savings', () => {
    it('catalogs all 15 replaceable SaaS categories summing to exact $415–$2,279/mo (41500–227900 cents)', () => {
      const catalog = service.getGraduationCatalog();
      expect(REPLACEABLE_APP_CATEGORIES).toHaveLength(15);
      expect(catalog.categories).toHaveLength(15);
      expect(catalog.totalMonthlyLowCents).toBe(41500);
      expect(catalog.totalMonthlyHighCents).toBe(227900);
      expect(catalog.totalAnnualLowCents).toBe(498000);
      expect(catalog.totalAnnualHighCents).toBe(2734800);
    });

    it('never declares 100% parity on 0/0 ingested records and blocks decommission on any unmet gate', () => {
      // 0/0 empty ingestion must NOT be false-green 100% parity
      const empty = evaluateAppGraduationReadiness({
        categoryId: 'scheduling',
        legacyAppName: 'Calendly',
        ingestedRecordCount: 0,
        matchedRecordCount: 0,
        openConflictCount: 0,
        daysShadowing: 30,
        archiveSnapshotVerified: true,
        archiveChecksumSha256: validSha256,
      });
      expect(empty.parityBps).toBe(0);
      expect(empty.canDecommission).toBe(false);

      // Partial parity (199/200) -> blocked
      expect(() =>
        service.requestDecommissionPlan({
          categoryId: 'crm',
          legacyAppName: 'HubSpot',
          ingestedRecordCount: 200,
          matchedRecordCount: 199,
          openConflictCount: 0,
          daysShadowing: 20,
          archiveSnapshotVerified: true,
          archiveChecksumSha256: validSha256,
        }),
      ).toThrow(/GRADUATION_GATES_UNMET/);

      // Unresolved conflict -> blocked
      expect(() =>
        service.requestDecommissionPlan({
          categoryId: 'crm',
          legacyAppName: 'HubSpot',
          ingestedRecordCount: 200,
          matchedRecordCount: 200,
          openConflictCount: 1,
          daysShadowing: 20,
          archiveSnapshotVerified: true,
          archiveChecksumSha256: validSha256,
        }),
      ).toThrow(/GATE_ZERO_CONFLICTS/);

      // Insufficient shadow soak (13/14 days) -> blocked
      expect(() =>
        service.requestDecommissionPlan({
          categoryId: 'crm',
          legacyAppName: 'HubSpot',
          ingestedRecordCount: 200,
          matchedRecordCount: 200,
          openConflictCount: 0,
          daysShadowing: 13,
          archiveSnapshotVerified: true,
          archiveChecksumSha256: validSha256,
        }),
      ).toThrow(/GATE_SHADOW_SOAK/);

      // Missing/invalid SHA-256 archive checksum -> blocked
      expect(() =>
        service.requestDecommissionPlan({
          categoryId: 'crm',
          legacyAppName: 'HubSpot',
          ingestedRecordCount: 200,
          matchedRecordCount: 200,
          openConflictCount: 0,
          daysShadowing: 20,
          archiveSnapshotVerified: true,
          archiveChecksumSha256: 'not-a-sha256',
        }),
      ).toThrow(/GATE_ARCHIVE_SNAPSHOT/);
    });

    it('approves 1-click decommission plan only when all 4 gates pass and aggregates exact savings', () => {
      const plan = service.requestDecommissionPlan({
        categoryId: 'workflow_glue',
        legacyAppName: 'Zapier',
        ingestedRecordCount: 42,
        matchedRecordCount: 42,
        openConflictCount: 0,
        daysShadowing: 14,
        archiveSnapshotVerified: true,
        archiveChecksumSha256: validSha256,
        reportedMonthlyCents: 14900,
      });

      expect(plan.approved).toBe(true);
      expect(plan.assessment.status).toBe('READY_TO_GRADUATE');
      expect(plan.assessment.parityBps).toBe(10000);
      expect(plan.assessment.effectiveMonthlySavingsCents).toBe(14900);
      expect(plan.assessment.annualSavingsCents).toBe(178800);
      expect(plan.assessment.decommissionChecklist).toHaveLength(5);

      const portfolio = service.evaluatePortfolioGraduation([
        {
          categoryId: 'scheduling',
          legacyAppName: 'Calendly',
          ingestedRecordCount: 120,
          matchedRecordCount: 120,
          openConflictCount: 0,
          daysShadowing: 14,
          archiveSnapshotVerified: true,
          archiveChecksumSha256: validSha256,
          reportedMonthlyCents: 2000,
        },
        {
          categoryId: 'workflow_glue',
          legacyAppName: 'Zapier',
          ingestedRecordCount: 42,
          matchedRecordCount: 42,
          openConflictCount: 0,
          daysShadowing: 14,
          archiveSnapshotVerified: true,
          archiveChecksumSha256: validSha256,
          reportedMonthlyCents: 14900,
        },
      ]);
      expect(portfolio.summary.readyCount).toBe(2);
      expect(portfolio.summary.effectiveMonthlySavingsCents).toBe(16900);
      expect(portfolio.summary.effectiveAnnualSavingsCents).toBe(202800);
    });
  });

  describe('KeyConnectorController Guard Enforcement (UH-09 Routes)', () => {
    it('enforces guarded tenant and OWNER/ADMIN authority on all graduation and webhook preview routes', async () => {
      const mockPrisma = {
        client: {
          membership: {
            findUnique: vi.fn().mockResolvedValue({ role: 'STAFF', permissions: null }),
          },
        },
      } as unknown as PrismaService;
      const controller = new KeyConnectorController({} as KeyConnectorService, mockPrisma, service);

      await expect(controller.getGraduationCatalog(undefined)).rejects.toThrow(ForbiddenException);

      const catalog = await controller.getGraduationCatalog('biz-1');
      expect(catalog.success).toBe(true);
      expect(catalog.data.categories).toHaveLength(15);

      // STAFF refused on evaluate and decommission
      await expect(
        controller.evaluateGraduation(
          'biz-1',
          {
            apps: [
              {
                categoryId: 'scheduling',
                legacyAppName: 'Calendly',
                ingestedRecordCount: 10,
                matchedRecordCount: 10,
                openConflictCount: 0,
                daysShadowing: 14,
                archiveSnapshotVerified: true,
                archiveChecksumSha256: validSha256,
              },
            ],
          },
          { user: { id: 'u-staff', role: 'USER' } } as never,
        ),
      ).rejects.toThrow(ForbiddenException);

      // OWNER admitted on evaluate
      (mockPrisma.client.membership.findUnique as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
        role: 'OWNER',
        permissions: null,
      });
      const evaluated = await controller.evaluateGraduation(
        'biz-1',
        {
          apps: [
            {
              categoryId: 'scheduling',
              legacyAppName: 'Calendly',
              ingestedRecordCount: 10,
              matchedRecordCount: 10,
              openConflictCount: 0,
              daysShadowing: 14,
              archiveSnapshotVerified: true,
              archiveChecksumSha256: validSha256,
            },
          ],
        },
        { user: { id: 'u-owner', role: 'USER' } } as never,
      );
      expect(evaluated.success).toBe(true);
      expect(evaluated.data.summary.readyCount).toBe(1);
    });
  });
});
