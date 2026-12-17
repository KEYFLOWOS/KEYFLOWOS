import { describe, expect, it, vi } from 'vitest';
import { GenomeDepartmentService } from '../business-genome/key-genome/genome-department.service';
import { QuickSaleService } from '../marketplace/quick-sale.service';
import { ReusableCapabilitiesController } from './reusable-capabilities.controller';

describe('Runtime defects & T3->T4 live wiring proof', () => {
  describe('1. GenomeDepartmentService concurrent P2002 race immunity', () => {
    it('uses atomic upsert when available and recovers from a concurrent P2002 without duplicating rows', async () => {
      const store = new Map<string, Record<string, unknown>>();
      let firstUpsertThrew = false;

      const makeRow = (businessId: string, code: string, extra: Record<string, unknown>) => ({
        id: `dept_${code}`,
        businessId,
        code,
        name: String(extra.name ?? code),
        description: (extra.description as string | null) ?? null,
        primarySections: extra.primarySections ?? [],
        supportingSections: extra.supportingSections ?? [],
        impactedModules: extra.impactedModules ?? [],
        coreCapabilities: extra.coreCapabilities ?? [],
        maturityScore: Number(extra.maturityScore ?? 0),
        readinessScore: Number(extra.readinessScore ?? 0),
        confidenceScore: Number(extra.confidenceScore ?? 0),
        riskLevel: String(extra.riskLevel ?? 'MEDIUM'),
        automationAllowed: Boolean(extra.automationAllowed ?? false),
        autonomySensitive: Boolean(extra.autonomySensitive ?? false),
        gapSummary: extra.gapSummary ?? [],
        recommendedActions: extra.recommendedActions ?? [],
        lastComputedAt: (extra.lastComputedAt as Date | null) ?? null,
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const prisma = {
        client: {
          genomeDepartment: {
            upsert: vi.fn().mockImplementation(
              ({
                where,
                create,
                update,
              }: {
                where: { businessId_code: { businessId: string; code: string } };
                create: Record<string, unknown>;
                update: Record<string, unknown>;
              }) => {
                const key = `${where.businessId_code.businessId}:${where.businessId_code.code}`;
                if (!firstUpsertThrew) {
                  firstUpsertThrew = true;
                  store.set(key, makeRow(where.businessId_code.businessId, where.businessId_code.code, create));
                  return Promise.reject({ code: 'P2002' });
                }
                const existing = store.get(key);
                const next = existing
                  ? { ...existing, ...update, updatedAt: new Date() }
                  : makeRow(where.businessId_code.businessId, where.businessId_code.code, create);
                store.set(key, next);
                return Promise.resolve(next);
              },
            ),
            update: vi.fn().mockImplementation(
              ({
                where,
                data,
              }: {
                where: { businessId_code: { businessId: string; code: string } };
                data: Record<string, unknown>;
              }) => {
                const key = `${where.businessId_code.businessId}:${where.businessId_code.code}`;
                const existing = store.get(key) ?? makeRow(where.businessId_code.businessId, where.businessId_code.code, {});
                const next = { ...existing, ...data, updatedAt: new Date() };
                store.set(key, next);
                return Promise.resolve(next);
              },
            ),
          },
        },
      };

      const svc = new GenomeDepartmentService(prisma as never);
      const seeded = await svc.seedDepartments('biz_race');
      expect(seeded.length).toBeGreaterThan(0);
      expect(firstUpsertThrew).toBe(true);
      expect(prisma.client.genomeDepartment.update).toHaveBeenCalledTimes(1);
    });

    it('propagates non-P2002 database errors fail-closed (negative control)', async () => {
      const prisma = {
        client: {
          genomeDepartment: {
            upsert: vi.fn().mockRejectedValue(new Error('DB_CONNECTION_LOST')),
          },
        },
      };
      const svc = new GenomeDepartmentService(prisma as never);
      await expect(svc.seedDepartments('biz_err')).rejects.toThrow('DB_CONNECTION_LOST');
    });
  });

  describe('2. QuickSaleService L3 order.invoiceId backfill on replay', () => {
    it('backfills order.invoiceId from saved.invoice.id on idempotent replay', async () => {
      const prisma = {
        client: {
          idempotencyKey: {
            findUnique: vi.fn().mockResolvedValue({
              requestHash: 'ignored_below',
              response: {
                order: { id: 'ord_1', orderNumber: 'QS-1' },
                invoice: {
                  id: 'inv_99',
                  invoiceNumber: 'INV-QS-1',
                  status: 'PAID',
                  subtotal: 45,
                  taxAmount: 0,
                  total: 45,
                  currency: 'TTD',
                  contactId: 'c_1',
                },
                payment: {
                  id: 'pay_1',
                  amount: 45,
                  currency: 'TTD',
                  method: 'cash',
                  status: 'SUCCESSFUL',
                  providerPaymentId: 'ref_1',
                },
                receiptToken: 'tok_1',
                receiptPath: '/commerce/public/invoice-link/tok_1/receipt',
              },
            }),
          },
        },
      };

      const storeOrdersMock = {
        assertMemberMayRecordPayments: vi.fn().mockResolvedValue(undefined),
      };
      const moduleRef = {
        get: vi.fn().mockReturnValue(storeOrdersMock),
      };

      const svc = new QuickSaleService(prisma as never, moduleRef as never);
      const spyFind = prisma.client.idempotencyKey.findUnique;
      const replayFn = (
        svc as unknown as {
          readReplay: (
            businessId: string,
            slot: string,
            requestHash: string,
          ) => Promise<{ order: { id: string; invoiceId?: string }; replayed: boolean } | null>;
        }
      ).readReplay.bind(svc);
      spyFind.mockResolvedValueOnce({
        requestHash: 'hash_match',
        response: {
          order: { id: 'ord_1', orderNumber: 'QS-1' },
          invoice: {
            id: 'inv_99',
            invoiceNumber: 'INV-QS-1',
            status: 'PAID',
            subtotal: 45,
            taxAmount: 0,
            total: 45,
            currency: 'TTD',
            contactId: 'c_1',
          },
          payment: {
            id: 'pay_1',
            amount: 45,
            currency: 'TTD',
            method: 'cash',
            status: 'SUCCESSFUL',
            providerPaymentId: 'ref_1',
          },
          receiptToken: 'tok_1',
          receiptPath: '/commerce/public/invoice-link/tok_1/receipt',
        },
      });

      const replayed = await replayFn('biz_1', 'quick_sale:slot', 'hash_match');
      expect(replayed).not.toBeNull();
      expect(replayed?.replayed).toBe(true);
      expect(replayed?.order.invoiceId).toBe('inv_99');
    });
  });

  describe('3. B06/B07 live wiring on ReusableCapabilitiesController', () => {
    const controller = new ReusableCapabilitiesController({} as never, {} as never, {} as never);

    it('delegates custom_acoustic_device orders through validateIteSupplierOrderForm and blocks PHI fail-closed', () => {
      const blocked = controller.validateCustomOrder({
        schemaId: 'custom_acoustic_device',
        payload: {
          orderReference: 'ITE-100',
          supplierId: 'sup_1',
          earSide: 'LEFT',
          shellStyle: 'CIC',
          ventSizeMm: 1.2,
          receiverPowerClass: 'P',
          colorCode: 'TAN',
          impressionScanId: 'scan_1',
          warrantyMonths: 24,
          quotedUnitPriceCents: 65000,
          clinicalSignoffActorId: 'clin_1',
          commercialSignoffActorId: 'mgr_1',
          diagnosisCode: 'ICD10-H90.3',
        },
      });
      expect(blocked.complete).toBe(false);
      expect(blocked.readyForSubmission).toBe(false);
      expect(blocked.phiViolations.length).toBeGreaterThan(0);
      expect(blocked.llmCalls).toBe(0);
    });

    it('extracts decisions & rule proposals deterministically with businessId bound from route param', () => {
      const result = controller.extractGovernanceDecisions('biz_gov', {
        threadId: 'thread_ops_1',
        messages: [
          {
            messageId: 'm1',
            speakerId: 'user_founder',
            speakerRole: 'OWNER',
            timestampIso: '2026-12-16T10:00:00Z',
            text: 'Policy: from now on always require owner approval for all refunds over $200.',
          },
        ],
      });
      expect(result.businessId).toBe('biz_gov');
      expect(result.llmCalls).toBe(0);
      expect(result.decisions.length).toBe(1);
      expect(result.ruleProposals.length).toBe(1);
      expect(result.ruleProposals[0].requiresHumanApproval).toBe(true);
    });

    it('evaluates contract risk deterministically and flags high-risk terms', () => {
      const result = controller.evaluateGovernanceContractRisk({
        contractId: 'ctr_001',
        clauses: [
          {
            title: 'Liability & Renewal',
            body: 'Client accepts unlimited liability and will automatically renew for 36 months.',
          },
        ],
      });
      expect(result.contractId).toBe('ctr_001');
      expect(result.llmCalls).toBe(0);
      expect(result.flags.length).toBeGreaterThan(0);
      expect(result.legalEscalationRequired).toBe(true);
    });
  });
});
