import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {
  clearRequestTraces,
  getRequestTrace,
  recordRequestTrace,
} from '../../core/interceptors/request-trace-buffer';
import {
  computeFrictionFingerprint,
  computeFrictionPriority,
  FrictionLedgerService,
  normalizeRoutePath,
  sanitizeTelemetryText,
} from './friction-ledger.service';
import {
  CompoundingIntelligenceService,
  extractAtomicPreference,
  mineRepeatedWorkflows,
} from './compounding-intelligence.service';
import {
  aggregateKAnonymizedPriors,
  CrossTenantPriorsService,
} from './cross-tenant-priors.service';

describe('Compounding Self-Improvement Engine (Server Sensory, Ledger, Proposals & Priors)', () => {
  beforeEach(() => {
    clearRequestTraces();
  });

  afterEach(() => {
    delete process.env.KEYFLOW_FRICTION_INBOX_DIR;
  });

  describe('Request Trace Ring Buffer', () => {
    it('correlates sanitized HTTP traces by x-request-id and redacts secrets', () => {
      recordRequestTrace({
        correlationId: 'req-abc-123',
        method: 'POST',
        route: '/commerce/businesses/:businessId/invoices',
        statusCode: 500,
        durationMs: 1450,
        errorMessage: 'Failed for user alice@example.com with Bearer secret_tok_999',
      });

      const trace = getRequestTrace('req-abc-123');
      expect(trace).not.toBeNull();
      expect(trace?.slow).toBe(true);
      expect(trace?.failed).toBe(true);
      expect(trace?.errorMessage).toContain('[EMAIL]');
      expect(trace?.errorMessage).toContain('Bearer [REDACTED]');
      expect(trace?.errorMessage).not.toContain('alice@example.com');
      expect(trace?.errorMessage).not.toContain('secret_tok_999');
    });
  });

  describe('FrictionLedgerService', () => {
    it('scrubs PII/tokens and normalizes dynamic route IDs into identical fingerprints', () => {
      const cleaned = sanitizeTelemetryText(
        'Token Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abc1234567890 for bob@acme.tt card 4111 1111 1111 1111',
      );
      expect(cleaned).not.toContain('bob@acme.tt');
      expect(cleaned).not.toContain('4111 1111 1111 1111');
      expect(cleaned).toContain('[EMAIL]');
      expect(cleaned).toContain('Bearer [REDACTED]');

      const r1 = normalizeRoutePath('/app/commerce/invoices/550e8400-e29b-41d4-a716-446655440000?tab=items');
      const r2 = normalizeRoutePath('/app/commerce/invoices/11111111-2222-3333-4444-555555555555');
      expect(r1).toBe('/app/commerce/invoices/:uuid');
      expect(r1).toBe(r2);

      const fp1 = computeFrictionFingerprint({ category: 'bug', route: r1, errorSignature: 'tax_null' });
      const fp2 = computeFrictionFingerprint({ category: 'bug', route: r2, errorSignature: 'tax_null' });
      expect(fp1).toBe(fp2);
      expect(fp1).toMatch(/^fp_[a-f0-9]{12}$/);
    });

    it('captures Friction Packet, enriches server trace, mirrors AiQualitySignal, and exports YAML packet', async () => {
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-friction-'));
      process.env.KEYFLOW_FRICTION_INBOX_DIR = tmpDir;

      recordRequestTrace({
        correlationId: 'req-trace-9',
        method: 'POST',
        route: '/key-cortex/query',
        statusCode: 200,
        durationMs: 1820,
      });

      const createdFeedback = vi.fn().mockResolvedValue({
        id: 'fb_001',
        createdAt: new Date('2026-12-13T20:00:00Z'),
      });
      const createdAiSignal = vi.fn().mockResolvedValue({ id: 'sig_001' });
      const emit = vi.fn();

      const prisma = {
        client: {
          userFeedback: { create: createdFeedback },
          aiQualitySignal: { create: createdAiSignal },
        },
      } as any;

      const service = new FrictionLedgerService(prisma, { emit } as any);
      const res = await service.captureFrictionPacket({
        businessId: 'biz_1',
        userId: 'user_1',
        category: 'ai_wrong',
        note: 'KEY quoted USD instead of TTD for local client',
        route: '/app/key/chat',
        correlationId: 'req-trace-9',
        aiContext: {
          sessionId: 'sess_1',
          messageId: 'msg_1',
          query: 'Draft invoice for Marcus',
          actualResponse: 'Total is $500 USD.',
          variantKey: 'standard:v2',
        },
      });

      expect(res.fingerprint).toMatch(/^fp_/);
      expect(res.serverTrace?.durationMs).toBe(1820);
      expect(res.candidateEvalFixture).not.toBeNull();
      expect(res.candidateEvalFixture?.expectedCorrection).toContain('TTD');
      expect(createdAiSignal).toHaveBeenCalledTimes(1);
      expect(emit).toHaveBeenCalledWith('product.friction.captured', expect.objectContaining({ businessId: 'biz_1' }));
      expect(res.inboxFilePath).toBeTruthy();
      expect(fs.existsSync(res.inboxFilePath!)).toBe(true);

      const yamlText = fs.readFileSync(res.inboxFilePath!, 'utf8');
      expect(yamlText).toContain(`fingerprint: "${res.fingerprint}"`);
      expect(yamlText).toContain('candidate_eval_fixture:');

      fs.rmSync(tmpDir, { recursive: true, force: true });
    });

    it('ranks friction clusters by priority and detects post-fix recurrence (repeatFailureRate > 0)', async () => {
      const now = Date.now();
      const shippedAt = new Date(now - 2 * 60 * 60 * 1000);
      const afterShipped = new Date(now - 10 * 60 * 1000);
      const fp = computeFrictionFingerprint({
        category: 'bug',
        route: '/app/commerce',
        errorSignature: 'POST:/commerce/invoices:500',
      });

      const prisma = {
        client: {
          userFeedback: {
            findMany: vi.fn().mockResolvedValue([
              {
                id: 'fb_shipped',
                businessId: 'biz_1',
                module: 'commerce',
                page: '/app/commerce',
                feedbackType: 'bug',
                message: 'Invoice save 500s',
                status: 'SHIPPED',
                createdAt: new Date(now - 5 * 60 * 60 * 1000),
                context: {
                  fingerprint: fp,
                  category: 'bug',
                  severity: 'critical',
                  route: '/app/commerce',
                  resolvedAt: shippedAt.toISOString(),
                },
              },
            ]),
          },
          productEvent: {
            findMany: vi.fn().mockResolvedValue([
              {
                id: 'ev_recur',
                businessId: 'biz_1',
                sessionId: 's1',
                userId: 'u1',
                module: 'commerce',
                eventName: 'api.error_5xx',
                properties: {
                  route: '/app/commerce',
                  signature: 'POST:/commerce/invoices:500',
                },
                occurredAt: afterShipped,
              },
            ]),
          },
          aiQualitySignal: {
            findMany: vi.fn().mockResolvedValue([
              { id: 's1', signalType: 'copy', module: 'key', createdAt: afterShipped, context: {} },
              { id: 's2', signalType: 'copy', module: 'key', createdAt: afterShipped, context: {} },
              { id: 's3', signalType: 'regenerate', module: 'key', createdAt: afterShipped, context: {} },
            ]),
          },
        },
      } as any;

      const service = new FrictionLedgerService(prisma);
      const ledger = await service.getFrictionLedger('biz_1', { windowDays: 7 });

      const shippedCluster = ledger.clusters.find((c) => c.fingerprint === fp);
      expect(shippedCluster).toBeDefined();
      expect(shippedCluster?.recurredAfterFix).toBe(true);
      expect(shippedCluster?.status).toBe('REOPENED');
      expect(ledger.metrics.repeatFailureRate).toBe(1);
      expect(ledger.metrics.zeroEditAcceptanceRate).toBeCloseTo(2 / 3, 2);

      // Verify recency decay makes fresher events score higher than older ones
      const freshScore = computeFrictionPriority(3, 'high', new Date(now - 1000), now);
      const staleScore = computeFrictionPriority(3, 'high', new Date(now - 14 * 24 * 3600 * 1000), now);
      expect(freshScore).toBeGreaterThan(staleScore * 3);
    });
  });

  describe('CompoundingIntelligenceService (Preferences, Workflow Miner & Outcome Attribution)', () => {
    it('extracts atomic preferences deterministically', () => {
      expect(extractAtomicPreference('Always quote in TTD for local clients')?.key).toBe(
        'currency_default:TTD',
      );
      expect(extractAtomicPreference('Please add 12.5% VAT to estimates')?.key).toBe(
        'tax_default:VAT:12.5',
      );
      expect(extractAtomicPreference('Too long, keep it shorter with bullet points')?.key).toBe(
        'style:concise_bullets',
      );
    });

    it('mines repeated 3-step manual workflows while ignoring friction and passive events', () => {
      const base = new Date('2026-12-10T10:00:00Z').getTime();
      const events = [];
      for (let s = 0; s < 4; s++) {
        const offset = s * 60 * 60 * 1000;
        events.push(
          { id: `p${s}`, sessionId: `s${s}`, eventName: 'page.viewed', module: 'commerce', occurredAt: new Date(base + offset) },
          { id: `a${s}`, sessionId: `s${s}`, eventName: 'invoice.overdue_viewed', module: 'commerce', occurredAt: new Date(base + offset + 1000) },
          { id: `b${s}`, sessionId: `s${s}`, eventName: 'contact.opened', module: 'crm', occurredAt: new Date(base + offset + 2000) },
          { id: `c${s}`, sessionId: `s${s}`, eventName: 'whatsapp.reminder_sent', module: 'communications', occurredAt: new Date(base + offset + 3000) },
          { id: `f${s}`, sessionId: `s${s}`, eventName: 'friction.dead_click', module: 'crm', occurredAt: new Date(base + offset + 4000) },
        );
      }

      const mined = mineRepeatedWorkflows(events, 3);
      expect(mined.length).toBe(1);
      expect(mined[0].steps).toEqual([
        'invoice.overdue_viewed',
        'contact.opened',
        'whatsapp.reminder_sent',
      ]);
      expect(mined[0].occurrences).toBe(4);
    });

    it('attributes verified invoice.paid outcomes back to un-observed GenomeRecommendationOutcome rows', async () => {
      const update = vi.fn().mockResolvedValue({});
      const prisma = {
        client: {
          genomeRecommendationOutcome: {
            findMany: vi.fn().mockResolvedValue([
              { id: 'out_1', impactEvidence: ['initial'] },
            ]),
            update,
          },
        },
      } as any;

      const service = new CompoundingIntelligenceService(prisma);
      const res = await service.attributeBusinessOutcome('biz_1', 'finance', 'invoice_paid', 0.95, 'inv_9');
      expect(res.attributedCount).toBe(1);
      expect(update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'out_1' },
          data: expect.objectContaining({ impactScore: 0.95 }),
        }),
      );
    });

    it('Wire 5 & 4: mirrors structural BusinessEvents into ProductEvent and emits shadow-replay sweep requests', async () => {
      const createEvent = vi.fn().mockResolvedValue({ id: 'pe_1' });
      const emit = vi.fn();
      const prisma = { client: { productEvent: { create: createEvent } } } as any;
      const service = new CompoundingIntelligenceService(prisma, { emit } as any);

      await service.onBusinessEventCreated({
        businessId: 'biz_1',
        actorId: 'u_1',
        subjectType: 'invoice',
        subjectId: 'inv_42',
        action: 'create',
        source: 'web',
        metadata: { route: '/commerce/businesses/:businessId/invoices' },
      });
      // Negative controls: unknown.* events and analytics/businesses routes must be skipped
      await service.onBusinessEventCreated({
        businessId: 'biz_1',
        subjectType: 'unknown',
        action: 'create',
      });
      await service.onBusinessEventCreated({
        businessId: 'biz_1',
        subjectType: 'analytics',
        action: 'create',
        metadata: { route: '/analytics/businesses/:businessId/events' },
      });

      expect(createEvent).toHaveBeenCalledTimes(1);
      expect(createEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            businessId: 'biz_1',
            eventName: 'invoice.create',
            entityId: 'inv_42',
          }),
        }),
      );

      const res = service.requestShadowReplaySweep('biz_1');
      expect(res.triggered).toBe(true);
      expect(emit).toHaveBeenCalledWith(
        'compounding.shadow_replay.requested',
        expect.objectContaining({ businessId: 'biz_1' }),
      );
    });
  });

  describe('CrossTenantPriorsService (k-Anonymity Privacy Gate)', () => {
    it('suppresses any cohort with fewer than k=10 distinct businesses (negative control)', () => {
      const nineBusinesses = Array.from({ length: 9 }, (_, i) => ({
        businessId: `biz_${i}`,
        module: 'commerce',
        eventName: 'friction.dead_click',
      }));

      const suppressed = aggregateKAnonymizedPriors(nineBusinesses, 10);
      expect(suppressed.priors).toHaveLength(0);
      expect(suppressed.suppressedBuckets).toBe(1);

      const tenBusinesses = [
        ...nineBusinesses,
        { businessId: 'biz_9', module: 'commerce', eventName: 'friction.dead_click' },
      ];
      const allowed = aggregateKAnonymizedPriors(tenBusinesses, 10);
      expect(allowed.priors).toHaveLength(1);
      expect(allowed.priors[0]).toEqual({
        module: 'commerce',
        eventName: 'friction.dead_click',
        distinctBusinessCount: 10,
        totalEventCount: 10,
        kind: 'friction_hotspot',
      });
    });

    it('never leaks non-enum free text into CrossTenantPriorsService results', async () => {
      const rows = Array.from({ length: 12 }, (_, i) => ({
        businessId: `biz_${i}`,
        module: 'secret_custom_client_name',
        eventName: 'Client Secret Invoice Note With Spaces!',
      }));
      const prisma = {
        client: {
          productEvent: { findMany: vi.fn().mockResolvedValue(rows) },
        },
      } as any;
      const service = new CrossTenantPriorsService(prisma);
      const report = await service.computeStructuralPriors({ windowDays: 30, kThreshold: 10 });
      expect(report.priors).toHaveLength(0);
    });
  });
});
