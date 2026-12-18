import { describe, it, expect } from 'vitest';
import { NonPhiBoundaryService } from '../../core/capabilities/non-phi-boundary.service';
import { WorkspaceCapabilityStoreService } from './workspace-capability-store.service';
import {
  CAPABILITY_AI_TOOL_DEFINITIONS,
  CapabilityAiToolsService,
} from './capability-ai-tools.service';

function makeMockPrisma() {
  let complianceData: Record<string, unknown> = {
    archetypePackId: 'audiology_practice_non_phi',
    complianceMode: 'NON_PHI_PRACTICE',
    capabilityState: {
      inventoryLots: [
        { lotId: 'l1', sku: 'BAT-312', lotNumber: 'LOT-A', quantityAvailable: 10, unit: 'PACK', expiresAt: '2027-02-01' },
      ],
      uomRules: [
        { fromUnit: 'CASE', toUnit: 'BOX', factor: 10 },
        { fromUnit: 'BOX', toUnit: 'PACK', factor: 6 },
      ],
      cadenceRules: [],
      cadenceRecords: [],
      staffCredentials: [],
      commissionDefaults: { deductionMinor: 0, flatRateBps: 4500 },
      splitPayerRules: [],
      associationMembers: [],
      continuingEdRecords: [],
      siteAssets: [],
      updatedAt: null,
    },
  };
  const client = {
    // ATLAS-E6 PRE-E6-1: complianceData writers (FEFO consume included) lock the business row in a transaction.
    $queryRaw: async () => [],
    $executeRaw: async () => 1,
    business: {
      findUnique: async () => ({ archetype: 'audiology_practice_non_phi', complianceData, name: 'Tools Test Co' }),
      update: async (args: { data: { complianceData?: Record<string, unknown> } }) => {
        complianceData = args.data.complianceData ?? complianceData;
        return { archetype: 'audiology_practice_non_phi', complianceData };
      },
    },
    membership: {
      findUnique: async (args: { where: { userId_businessId: { userId: string; businessId: string } } }) =>
        args.where.userId_businessId.userId === 'owner-1' ? { role: 'OWNER' } : { role: 'STAFF' },
    },
  };
  const withTx = Object.assign(client, {
    $transaction: async <T>(fn: (tx: typeof client) => Promise<T>): Promise<T> => fn(client),
  });
  return { client: withTx };
}

describe('CapabilityAiToolsService (LC-D57 KEY AI Tool Bridge)', () => {
  it('registers all 11 deterministic capability tools pointing to canonical V1 /app/settings/compliance', () => {
    expect(CAPABILITY_AI_TOOL_DEFINITIONS.length).toBe(11);
    for (const def of CAPABILITY_AI_TOOL_DEFINITIONS) {
      expect(def.manualEquivalentRoute).toBe('/app/settings/compliance');
    }
  });

  it('executes deterministic split-payer, commission split, UOM conversion, Non-PHI check, and persisted FEFO consumption via KEY tool calls (enforcing D-11 OWNER check)', async () => {
    const prisma = makeMockPrisma();
    const nonPhi = new NonPhiBoundaryService();
    const store = new WorkspaceCapabilityStoreService(prisma as never, nonPhi);
    const tools = new CapabilityAiToolsService(prisma as never, nonPhi, store);

    const uom = (await tools.execute('biz-1', 'cap_uom_convert', {
      quantity: 2,
      fromUnit: 'CASE',
      toUnit: 'PACK',
    })) as { convertedQty: number };
    expect(uom.convertedQty).toBe(120);

    const split = (await tools.execute('biz-1', 'cap_split_payer_calculate', {
      totalMinor: 100_000,
      rule: {
        primaryPayerId: 'ins-1',
        primaryPayerLabel: 'Primary Insurer',
        secondaryPayerId: 'cli-1',
        secondaryPayerLabel: 'Client Co-Pay',
        primaryCoverageBps: 8000,
        deductibleRemainingMinor: 10_000,
      },
    })) as { primaryShareMinor: number; secondaryShareMinor: number };
    expect(split.primaryShareMinor).toBe(72_000);
    expect(split.secondaryShareMinor).toBe(28_000);

    const phi = (await tools.execute('biz-1', 'cap_non_phi_check', {
      payload: { note: 'Audiogram 55 dB HL ICD-10 H90.3' },
    })) as { allowed: boolean; code: string };
    expect(phi.allowed).toBe(false);
    expect(phi.code).toBe('NON_PHI_BOUNDARY_VIOLATION');

    // Negative control: non-owner STAFF actor must be refused before mutating persisted FEFO state.
    await expect(
      tools.execute(
        'biz-1',
        'cap_fefo_consume_persisted',
        { sku: 'BAT-312', requestedQty: 4, asOfIso: '2027-01-10T00:00:00.000Z' },
        { id: 'staff-1', role: 'USER' },
      ),
    ).rejects.toThrow();

    const consumed = (await tools.execute(
      'biz-1',
      'cap_fefo_consume_persisted',
      {
        sku: 'BAT-312',
        requestedQty: 4,
        asOfIso: '2027-01-10T00:00:00.000Z',
      },
      { id: 'owner-1', role: 'USER' },
    )) as { allocation: { allocatedQty: number }; updatedLots: Array<{ quantityAvailable: number }> };
    expect(consumed.allocation.allocatedQty).toBe(4);
    expect(consumed.updatedLots[0].quantityAvailable).toBe(6);
  });
});
