import { describe, it, expect } from 'vitest';
import { GenesisReadinessScorer } from './readiness-scorer.service';
import type { BlueprintData } from '../../core/blueprint/blueprint.types';

describe('W03 GenesisReadinessScorer', () => {
  const scorer = new GenesisReadinessScorer();

  it('scores an empty blueprint at 0 across all pillars and flags blockers', () => {
    const result = scorer.calculate({} as BlueprintData);
    expect(result.overall).toBe(0);
    expect(result.legal).toBe(0);
    expect(result.finance).toBe(0);
    expect(result.market).toBe(0);
    expect(result.operations).toBe(0);
    expect(result.compliance).toBe(0);
    expect(result.blockers.length).toBeGreaterThan(0);
  });

  it('rejects UNKNOWN legal entity type and awards partial registration credit', () => {
    const result = scorer.calculate({
      legalProfile: { recommendedEntityType: 'UNKNOWN' },
      registrationProfile: {
        businessNameStatus: 'COMPLETED',
        birStatus: 'DONE',
      },
    } as unknown as BlueprintData);

    expect(result.legal).toBe(10); // 2/6 of 30 = 10; 0 for UNKNOWN entity
  });

  it('computes 100/100 overall score with zero blockers for a complete blueprint', () => {
    const complete: BlueprintData = {
      legalProfile: {
        recommendedEntityType: 'LLC',
        disclaimerAcceptedAt: '2026-12-24T00:00:00.000Z',
      },
      registrationProfile: {
        businessNameStatus: 'DONE',
        companiesRegistryStatus: 'DONE',
        birStatus: 'DONE',
        nisEmployerStatus: 'DONE',
        vatStatus: 'NOT_APPLICABLE',
        businessBankStatus: 'DONE',
      },
      projectionProfile: {
        startupCapital: 25000,
        monthlyFixedCosts: 3500,
        breakEvenRevenue: 5000,
        runwayMonths: 14,
      },
      customerModel: { idealCustomer: 'Local hospitality owners' },
      offerArchitecture: { coreOffer: { name: 'Managed Operations Suite' } },
      marketingSystem: { channels: ['Instagram', 'WhatsApp'] },
      marketProfile: {
        marketOpportunityScore: 90,
        marketStrategyGeneratedAt: '2026-12-24T00:00:00.000Z',
        competitorCount: 3,
      },
      operationsSystem: { coreWorkflows: ['Intake', 'Fulfillment'] },
      workflowModel: { primaryWorkflow: 'Quote-to-Cash' },
      aiPreferences: { autonomyLevel: 2 },
      complianceProfile: {
        complianceItems: [
          { id: 'c1', title: 'Tax ID', status: 'DONE' },
          { id: 'c2', title: 'VAT', status: 'NOT_APPLICABLE' },
        ],
      },
    } as unknown as BlueprintData;

    const result = scorer.calculate(complete);
    expect(result.legal).toBe(100);
    expect(result.finance).toBe(100);
    expect(result.market).toBe(100);
    expect(result.operations).toBe(100);
    expect(result.compliance).toBe(100);
    expect(result.overall).toBe(100);
    expect(result.blockers).toEqual([]);
  });

  it('calculates compliance score safely on empty and mixed-status lists', () => {
    expect(scorer.calculateComplianceScore(undefined)).toBe(0);
    expect(scorer.calculateComplianceScore([])).toBe(0);
    expect(
      scorer.calculateComplianceScore([
        { status: 'DONE' },
        { status: 'NOT_APPLICABLE' },
        { status: 'PENDING' },
        { status: 'BLOCKED' },
      ] as never),
    ).toBe(50);
  });
});
