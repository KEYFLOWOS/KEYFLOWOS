import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  HealthcareConsentRequiredError,
  McpDisabledInProductionError,
  WebKnowledgeAdmissionError,
  type HealthcareConsentProof,
} from '@keyflow/shared';
import { DeterministicRuntimeService } from './phase-b-runtime.service';
import { UnifiedMemoryWriterService } from '../../modules/key-cortex/unified-memory-writer.service';
import { KnowledgeIngestionService } from '../../modules/key-cortex/knowledge-ingestion.service';

describe('Constitution Wave 3 — Security, Loop-Drift, MCP, PHI Consent & Web-Provenance Gates', () => {
  const runtime = new DeterministicRuntimeService();

  describe('RULE-D-380: Scheduled Loop Approval Settings-Hash Drift Invalidation', () => {
    it('admits loop when settings hash matches and skips cleanly on any settings mutation or revocation', () => {
      const settings = { cadence: 'daily', maxMessages: 25, channel: 'whatsapp' };
      const settingsHash = runtime.computeLoopSettingsHash('biz_tt', 'loop_invoice_chase', settings);
      const approval = {
        businessId: 'biz_tt',
        loopId: 'loop_invoice_chase',
        approvedByUserId: 'owner_1',
        settingsHash,
        approvedAt: '2026-12-14T00:00:00Z',
        revokedAt: null,
      };

      // Valid when settings match (independent of key order)
      const ok = runtime.verifyLoopApproval(approval, {
        businessId: 'biz_tt',
        loopId: 'loop_invoice_chase',
        settings: { channel: 'whatsapp', maxMessages: 25, cadence: 'daily' },
      });
      expect(ok.valid).toBe(true);

      // Invalidated immediately when any setting mutates
      const drifted = runtime.verifyLoopApproval(approval, {
        businessId: 'biz_tt',
        loopId: 'loop_invoice_chase',
        settings: { cadence: 'daily', maxMessages: 100, channel: 'whatsapp' },
      });
      expect(drifted.valid).toBe(false);
      if (!drifted.valid) expect(drifted.code).toBe('APPROVAL_INVALIDATED_SETTINGS_DRIFT');

      // Missing approval skips cleanly
      const missing = runtime.verifyLoopApproval(null, {
        businessId: 'biz_tt',
        loopId: 'loop_invoice_chase',
        settings,
      });
      expect(missing.valid).toBe(false);
      if (!missing.valid) expect(missing.code).toBe('APPROVAL_MISSING');

      // Revoked approval skips cleanly
      const revoked = runtime.verifyLoopApproval(
        { ...approval, revokedAt: '2026-12-14T03:00:00Z' },
        { businessId: 'biz_tt', loopId: 'loop_invoice_chase', settings },
      );
      expect(revoked.valid).toBe(false);
      if (!revoked.valid) expect(revoked.code).toBe('APPROVAL_REVOKED');
    });
  });

  describe('RULE-D-352: Production MCP Hard-Off Gate', () => {
    it('throws McpDisabledInProductionError in production and permits non-production dev/test', () => {
      expect(() => runtime.assertMcpAllowed({ NODE_ENV: 'production' })).toThrow(McpDisabledInProductionError);
      expect(() => runtime.assertMcpAllowed({ RAILWAY_ENVIRONMENT: 'production' })).toThrow(McpDisabledInProductionError);
      expect(() => runtime.assertMcpAllowed({ NODE_ENV: 'development' })).not.toThrow();
    });
  });

  describe('RULE-D-360: Personal Health / Biometric Consent Ledger Hard Gate', () => {
    it('blocks unconsented PHI/biometric writes in UnifiedMemoryWriterService and KnowledgeIngestionService, and admits with valid consent proof', async () => {
      const aiMemory = {
        upsert: vi.fn().mockResolvedValue({
          id: 'mem_1',
          category: 'fact',
          key: 'patient_note',
          value: 'ok',
          confidence: 0.9,
          source: 'user',
          dataClass: 'PERSONAL',
          moduleScope: [],
          createdAt: new Date(),
          updatedAt: new Date(),
        }),
      };
      const writer = new UnifiedMemoryWriterService(aiMemory as never);

      // Negative control 1: unconsented clinical diagnosis rejected BEFORE upsert
      await expect(
        writer.store('biz_med', 'business_fact', 'patient_visit', 'Patient diagnosis ICD-10: E11.9 confirmed'),
      ).rejects.toThrow(HealthcareConsentRequiredError);
      expect(aiMemory.upsert).not.toHaveBeenCalled();

      // Negative control 2: biometric template with wrong scope rejected
      const wrongScopeConsent: HealthcareConsentProof = {
        consentId: 'c_1',
        businessId: 'biz_med',
        subjectId: 'pat_1',
        scope: 'HEALTHCARE_MEMORY',
        grantedAt: '2026-12-01T00:00:00Z',
      };
      await expect(
        writer.store('biz_med', 'business_fact', 'checkin', 'Stored fingerprint template hash for gate', {
          healthcareConsent: wrongScopeConsent,
        }),
      ).rejects.toThrow(HealthcareConsentRequiredError);
      expect(aiMemory.upsert).not.toHaveBeenCalled();

      // Positive path: valid unexpired tenant-scoped healthcare consent admits write
      await writer.store('biz_med', 'business_fact', 'patient_visit', 'Patient diagnosis ICD-10: E11.9 confirmed', {
        healthcareConsent: wrongScopeConsent,
      });
      expect(aiMemory.upsert).toHaveBeenCalledTimes(1);

      // Normal business fact (non-PHI) writes cleanly with zero friction
      await writer.store('biz_med', 'business_fact', 'hours', 'Clinic opens at 8am AST');
      expect(aiMemory.upsert).toHaveBeenCalledTimes(2);
    });
  });

  describe('RULE-D-361: Web-Learned Knowledge Provenance & Confidence Admission Gate', () => {
    it('blocks SSRF/private hosts, bad schemes, and invalid confidence while admitting valid public https sources', async () => {
      const knowledgeSource = { create: vi.fn().mockResolvedValue({ id: 'ks_ok' }) };
      const ingestion = new KnowledgeIngestionService({ client: { knowledgeSource } } as never);

      // Negative controls: SSRF localhost/metadata & javascript: scheme & out-of-range confidence
      await expect(ingestion.ingestUrl('biz_1', 'http://127.0.0.1:8080/admin')).rejects.toThrow(
        WebKnowledgeAdmissionError,
      );
      await expect(ingestion.ingestUrl('biz_1', 'http://169.254.169.254/latest/meta-data')).rejects.toThrow(
        WebKnowledgeAdmissionError,
      );
      await expect(ingestion.ingestUrl('biz_1', 'javascript:alert(1)')).rejects.toThrow(
        WebKnowledgeAdmissionError,
      );
      await expect(
        ingestion.ingestText({
          businessId: 'biz_1',
          title: 'Bad confidence',
          sourceType: 'url',
          sourceUrl: 'https://ird.gov.tt/vat-guide',
          content: 'Official T&T VAT filing guide',
          confidence: 1.5,
        }),
      ).rejects.toThrow(WebKnowledgeAdmissionError);
      expect(knowledgeSource.create).not.toHaveBeenCalled();

      // Positive path: valid public URL + valid confidence
      const id = await ingestion.ingestText({
        businessId: 'biz_1',
        title: 'Official VAT Guide',
        sourceType: 'url',
        sourceUrl: 'https://ird.gov.tt/vat-guide',
        content: 'Official T&T VAT filing guide',
        confidence: 0.92,
      });
      expect(id).toBe('ks_ok');
      expect(knowledgeSource.create).toHaveBeenCalledTimes(1);
    });
  });

  describe('RULE-D-83: Outbound Webhook Log URL Redaction', () => {
    it('retains only host and webhookId and strips path secrets and query tokens', () => {
      const sanitized = runtime.sanitizeWebhookLog({
        webhookId: 'wh_99',
        rawUrl: 'https://hooks.partner.example.com/secret-path/tok_live_abc123?api_key=supersecret',
        statusCode: 200,
        attempt: 1,
        ok: true,
      });
      expect(sanitized.webhookId).toBe('wh_99');
      expect(sanitized.host).toBe('hooks.partner.example.com');
      const serialized = JSON.stringify(sanitized);
      expect(serialized).not.toContain('tok_live_abc123');
      expect(serialized).not.toContain('supersecret');
      expect(serialized).not.toContain('secret-path');
    });
  });

  describe('RULE-D-192 & RULE-D-193: Owner-Only BYOK Keys & Admin/AI-Write Plan Controls', () => {
    it('pins assertBusinessOwnerMember(BYOK_OWNER_ONLY) on AiController.updateAiPreferences and ai:write scope on AgentController plan controls', () => {
      const aiCtrl = readFileSync(
        resolve(process.cwd(), 'src/modules/ai/ai.controller.ts'),
        'utf8',
      );
      expect(aiCtrl).toContain('assertBusinessOwnerMember(this.prisma, businessId, req.user, BYOK_OWNER_ONLY)');

      const agentCtrl = readFileSync(
        resolve(process.cwd(), 'src/modules/ai/agent.controller.ts'),
        'utf8',
      );
      expect(agentCtrl).toContain("RequireModuleScope('ai', 'write')");
      expect(agentCtrl).toContain('pausePlan');
      expect(agentCtrl).toContain('resumePlan');
    });
  });
});
