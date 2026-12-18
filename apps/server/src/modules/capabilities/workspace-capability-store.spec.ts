import { describe, it, expect } from 'vitest';
import { UnprocessableEntityException } from '@nestjs/common';
import { filterIntakeFieldsForComplianceMode, listIndustryArchetypePacks } from '@keyflow/shared';
import { NonPhiBoundaryService } from '../../core/capabilities/non-phi-boundary.service';
import { WorkspaceCapabilityStoreService } from './workspace-capability-store.service';
import { ReusableCapabilitiesController } from './reusable-capabilities.controller';

function makeStatefulPrisma(initialArchetype: string, initialMode: 'STANDARD' | 'NON_PHI_PRACTICE') {
  let row: { archetype: string; complianceData: Record<string, unknown> } = {
    archetype: initialArchetype,
    complianceData: {
      archetypePackId: initialArchetype,
      complianceMode: initialMode,
    },
  };
  const client = {
    // ATLAS-E6 PRE-E6-1: complianceData writers lock the business row inside a transaction.
    $queryRaw: async () => [],
    $executeRaw: async () => 1,
    business: {
      findUnique: async () => ({ ...row, name: 'Store Test Co' }),
      update: async (args: { data: { archetype?: string; complianceData?: Record<string, unknown> } }) => {
        row = {
          archetype: args.data.archetype ?? row.archetype,
          complianceData: args.data.complianceData ?? row.complianceData,
        };
        return { ...row };
      },
    },
  };
  const withTx = Object.assign(client, {
    $transaction: async <T>(fn: (tx: typeof client) => Promise<T>): Promise<T> => fn(client),
  });
  return {
    client: withTx,
    getRaw: () => row,
  };
}

describe('LC-D57 Stage 2D — Persistent Workspace Capability Store & Non-PHI Intake', () => {
  it('persists FEFO lots, quarantines expired lots, and atomically decrements remaining quantities on consumeLotsFefo', async () => {
    const prisma = makeStatefulPrisma('medical_distribution', 'NON_PHI_PRACTICE');
    const store = new WorkspaceCapabilityStoreService(prisma as never, new NonPhiBoundaryService());
    const asOf = new Date('2027-01-15T00:00:00.000Z');

    await store.patchState(
      'biz-dist-1',
      {
        inventoryLots: [
          { lotId: 'l-exp', sku: 'SKU-1', lotNumber: 'EXP-01', quantityAvailable: 5, unit: 'BOX', expiresAt: '2027-01-01' },
          { lotId: 'l-soon', sku: 'SKU-1', lotNumber: 'SOON-02', quantityAvailable: 8, unit: 'BOX', expiresAt: '2027-01-25' },
          { lotId: 'l-fresh', sku: 'SKU-1', lotNumber: 'FRESH-03', quantityAvailable: 20, unit: 'BOX', expiresAt: '2027-08-01' },
        ],
      },
      'test.seed_lots',
    );

    const consumed = await store.consumeLotsFefo('biz-dist-1', 'SKU-1', 12, asOf);
    expect(consumed.allocation.fulfilled).toBe(true);
    expect(consumed.allocation.skippedExpiredLotIds).toEqual(['l-exp']);
    expect(consumed.allocation.allocations.map((a) => [a.lotId, a.quantityAllocated])).toEqual([
      ['l-soon', 8],
      ['l-fresh', 4],
    ]);

    const reloaded = await store.getState('biz-dist-1');
    const byId = Object.fromEntries(reloaded.state.inventoryLots.map((l) => [l.lotId, l.quantityAvailable]));
    expect(byId['l-exp']).toBe(5);
    expect(byId['l-soon']).toBe(0);
    expect(byId['l-fresh']).toBe(16);
  });

  it('refuses clinical/PHI payloads when saving persisted assets or cadence records on NON_PHI_PRACTICE workspaces', async () => {
    const prisma = makeStatefulPrisma('audiology_practice_non_phi', 'NON_PHI_PRACTICE');
    const store = new WorkspaceCapabilityStoreService(prisma as never, new NonPhiBoundaryService());

    await expect(
      store.patchState(
        'biz-aud-1',
        {
          siteAssets: [
            {
              assetId: 'a-bad',
              label: 'Patient audiogram 65 dB HL ICD-10 H90.3',
              serialNumber: 'SN-100',
            },
          ],
        },
        'reusable_capabilities.save_site_assets',
      ),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
  });

  it('PR 700 review: patchState takes the business row lock before it resolves the mode and checks the PHI payload', async () => {
    const prisma = makeStatefulPrisma('audiology_practice_non_phi', 'NON_PHI_PRACTICE');
    const order: string[] = [];
    const lock = prisma.client.$queryRaw;
    const read = prisma.client.business.findUnique;
    prisma.client.$queryRaw = async () => {
      order.push('lock');
      return lock();
    };
    prisma.client.business.findUnique = async () => {
      order.push('read');
      return read();
    };
    const nonPhi = new NonPhiBoundaryService();
    const assertPayloadAllowed = nonPhi.assertPayloadAllowed.bind(nonPhi);
    nonPhi.assertPayloadAllowed = (...args) => {
      order.push('check');
      return assertPayloadAllowed(...args);
    };
    const store = new WorkspaceCapabilityStoreService(prisma as never, nonPhi);

    await expect(
      store.patchState(
        'biz-aud-2',
        { siteAssets: [{ assetId: 'a-bad', label: 'Patient audiogram 65 dB HL ICD-10 H90.3', serialNumber: 'SN-101' }] },
        'reusable_capabilities.save_site_assets',
      ),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
    expect(order[0]).toBe('lock');
    expect(order.indexOf('check')).toBeGreaterThan(order.indexOf('lock'));
    expect(order.filter((o) => o === 'read').length).toBeGreaterThanOrEqual(2);
    expect(prisma.getRaw().complianceData.capabilityState).toBeUndefined();
  });

  it('synthesizes persisted multi-site asset warranty, calibration, and PM dates into prioritized live dashboard cadence actions', async () => {
    const prisma = makeStatefulPrisma('hvac_field_service', 'STANDARD');
    const store = new WorkspaceCapabilityStoreService(prisma as never, new NonPhiBoundaryService());
    const asOf = new Date('2027-03-01T00:00:00.000Z');

    await store.patchState(
      'biz-hvac-1',
      {
        siteAssets: [
          {
            assetId: 'unit-north-1',
            label: 'Chiller Rooftop Unit 5-Ton',
            model: 'RTU-500',
            serialNumber: 'SN-RTU-991',
            siteLocation: 'North Commercial Plaza',
            warrantyExpiresAt: '2027-03-20',
            nextPmAt: '2027-02-20',
          },
        ],
      },
      'reusable_capabilities.save_site_assets',
    );

    const dash = await store.getDashboardSummary('biz-hvac-1', asOf);
    expect(dash.summary.trackedAssetsCount).toBe(1);
    expect(dash.summary.cadenceActions.length).toBe(2);
    expect(dash.summary.cadenceActions[0].urgency).toBe('OVERDUE');
    expect(dash.summary.cadenceActions[0].kind).toBe('PREVENTIVE_MAINTENANCE');
    expect(dash.summary.cadenceActions[1].urgency).toBe('UPCOMING');
    expect(dash.summary.cadenceActions[1].kind).toBe('WARRANTY_EXPIRY');
  });

  it('auto-hides clinical/PHI intake fields in NON_PHI_PRACTICE mode while keeping operational fields', async () => {
    const prisma = makeStatefulPrisma('clinic_operations_non_phi', 'NON_PHI_PRACTICE');
    const ctrl = new ReusableCapabilitiesController(prisma as never, new NonPhiBoundaryService());

    const res = await ctrl.filterIntakeFields('biz-clinic-1', {
      fields: [
        { key: 'fullName', label: 'Full Name' },
        { key: 'phone', label: 'WhatsApp / Phone' },
        { key: 'preferredTime', label: 'Preferred Appointment Time' },
        { key: 'diagnosis', label: 'Diagnosis' },
        { key: 'audiogram', label: 'Audiogram Results' },
        { key: 'medications', label: 'Current Medications' },
        { key: 'deviceSerial', label: 'Device Serial Number' },
      ],
    });

    expect(res.mode).toBe('NON_PHI_PRACTICE');
    expect(res.allowedFields.map((f) => f.key)).toEqual([
      'fullName',
      'phone',
      'preferredTime',
      'deviceSerial',
    ]);
    expect(res.hiddenFields.map((f) => f.key)).toEqual([
      'diagnosis',
      'audiogram',
      'medications',
    ]);

    const standard = filterIntakeFieldsForComplianceMode(
      [{ key: 'fullName' }, { key: 'diagnosis' }],
      'STANDARD',
    );
    expect(standard.hiddenFields).toEqual([]);
  });

  it('supports Priority 5 verticals (hardware, grocery, school, accounting, insurance) using the same zero-silo D-388 packs and store', async () => {
    const packs = listIndustryArchetypePacks().map((p) => p.packId);
    for (const expected of [
      'hardware_retail',
      'grocery_retail',
      'school_academy',
      'accounting_practice',
      'insurance_brokerage',
    ]) {
      expect(packs).toContain(expected);
    }
  });
});
