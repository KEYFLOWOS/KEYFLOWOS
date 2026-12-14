import { describe, it, expect, vi } from 'vitest';
import { UnprocessableEntityException } from '@nestjs/common';
import { AiMemoryService } from './ai-memory.service';
import { SemanticMemoryService } from './semantic-memory.service';

function makeNonPhiPrisma(archetype = 'audiology_practice_non_phi') {
  const aiMemoryUpsert = vi.fn().mockResolvedValue({
    id: 'mem-1',
    businessId: 'biz-non-phi',
    category: 'business_fact',
    key: 'recall_window',
    value: '6-month hearing aid cleaning check-in',
    confidence: 0.9,
    source: 'user',
    expiresAt: null,
    dataClass: 'GENERAL',
    moduleScope: [],
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  const tx = {
    aiMemory: {
      findUnique: vi.fn().mockResolvedValue(null),
      upsert: aiMemoryUpsert,
    },
    $queryRaw: vi.fn().mockResolvedValue([]),
  };
  return {
    client: {
      business: {
        findUnique: vi.fn().mockResolvedValue({
          archetype,
          complianceData: {
            archetypePackId: archetype,
            complianceMode: 'NON_PHI_PRACTICE',
          },
        }),
      },
      $transaction: vi.fn(async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx)),
      $queryRaw: vi.fn().mockResolvedValue([{ settings: false, present: true }]),
    },
    aiMemoryUpsert,
  };
}

describe('LC-D57 KEY AI Non-PHI Memory Enforcement', () => {
  it('blocks clinical PHI (ICD-10 / audiogram / MRN) from being persisted in AiMemoryService.upsert on NON_PHI_PRACTICE workspaces', async () => {
    const mock = makeNonPhiPrisma('audiology_practice_non_phi');
    const svc = new AiMemoryService(
      mock as never,
      {} as never,
      {} as never,
    );

    await expect(
      svc.upsert('biz-non-phi', {
        category: 'business_fact',
        key: 'client_note',
        value: 'Patient diagnosed with ICD-10 H90.3 sensorineural hearing loss, audiogram 55 dB HL bilateral',
      }),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);

    expect(mock.aiMemoryUpsert).not.toHaveBeenCalled();
  });

  it('allows non-PHI operational scheduling & device warranty facts in AiMemoryService.upsert on NON_PHI_PRACTICE workspaces', async () => {
    const mock = makeNonPhiPrisma('clinic_operations_non_phi');
    const svc = new AiMemoryService(
      mock as never,
      {} as never,
      {} as never,
    );

    const row = await svc.upsert('biz-non-phi', {
      category: 'business_fact',
      key: 'recall_window',
      value: '6-month appointment reminder and device battery warranty check',
    });

    expect(row.id).toBe('mem-1');
    expect(mock.aiMemoryUpsert).toHaveBeenCalledTimes(1);
  });

  it('allows standard workspaces to store general facts without NON_PHI_PRACTICE rejection', async () => {
    const mock = makeNonPhiPrisma('hvac_field_service');
    mock.client.business.findUnique.mockResolvedValue({
      archetype: 'hvac_field_service',
      complianceData: {
        archetypePackId: 'hvac_field_service',
        complianceMode: 'STANDARD',
      },
    });
    const svc = new AiMemoryService(
      mock as never,
      {} as never,
      {} as never,
    );

    const row = await svc.upsert('biz-std', {
      category: 'business_fact',
      key: 'service_note',
      value: 'Seasonal preventive maintenance inspection completed for condenser unit',
    });
    expect(row.id).toBe('mem-1');
  });

  it('blocks clinical PHI in SemanticMemoryService.store BEFORE invoking embedding provider or DB on NON_PHI_PRACTICE workspaces', async () => {
    const mock = makeNonPhiPrisma('medical_distribution');
    const trackEmbedding = vi.fn();
    const semantic = new SemanticMemoryService(
      mock as never,
      { emit: vi.fn() } as never,
      { trackEmbedding } as never,
    );

    await expect(
      semantic.store({
        businessId: 'biz-non-phi',
        sourceType: 'conversation',
        sourceId: 'conv-1',
        content: 'MRN: 482910 — Rx: Metformin 500mg BID, diagnosis: E11.9',
      }),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);

    expect(trackEmbedding).not.toHaveBeenCalled();
    expect(mock.client.$queryRaw).not.toHaveBeenCalled();
  });
});
