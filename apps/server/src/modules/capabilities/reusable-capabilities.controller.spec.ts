import { describe, it, expect, vi } from 'vitest';
import { BadRequestException, ForbiddenException, UnprocessableEntityException } from '@nestjs/common';
import { ReusableCapabilitiesController } from './reusable-capabilities.controller';
import { NonPhiBoundaryService } from '../../core/capabilities/non-phi-boundary.service';
import { CrmTimelineService } from '../crm/crm-timeline.service';

describe('LC-D57 Stage 2B: ReusableCapabilitiesController & live CRM Non-PHI enforcement', () => {
  it('lists and activates D-388 industry archetype packs and locks NON_PHI_PRACTICE mode fail-safe (enforcing D-11 OWNER check)', async () => {
    const updateMock = vi.fn(async () => ({ id: 'biz_1' }));
    const prisma = {
      client: {
        business: {
          findUnique: vi.fn(async () => ({
            archetype: 'audiology_practice_non_phi',
            complianceData: { archetypePackId: 'audiology_practice_non_phi', complianceMode: 'NON_PHI_PRACTICE' },
          })),
          update: updateMock,
        },
        membership: {
          findUnique: vi.fn(async (args: { where: { userId_businessId: { userId: string } } }) =>
            args.where.userId_businessId.userId === 'owner_1' ? { role: 'OWNER' } : { role: 'STAFF' },
          ),
        },
      },
    };
    const nonPhi = new NonPhiBoundaryService();
    const ctrl = new ReusableCapabilitiesController(prisma as never, nonPhi);
    const ownerReq = { user: { id: 'owner_1', role: 'USER' } };
    const staffReq = { user: { id: 'staff_1', role: 'USER' } };

    const listed = await ctrl.listArchetypes('biz_1');
    expect(listed.activeComplianceMode).toBe('NON_PHI_PRACTICE');
    expect(listed.packs.length).toBeGreaterThanOrEqual(11);

    // Negative control (D-11): non-owner staff member must be refused 403 before mutating Business
    await expect(
      ctrl.activateArchetype('biz_1', { packId: 'clinic_operations_non_phi' }, staffReq),
    ).rejects.toThrow(ForbiddenException);
    expect(updateMock).not.toHaveBeenCalled();

    // Attempting to downgrade a NON_PHI_PRACTICE pack to STANDARD must still stay NON_PHI_PRACTICE
    const activated = await ctrl.activateArchetype(
      'biz_1',
      {
        packId: 'clinic_operations_non_phi',
        complianceMode: 'STANDARD',
      },
      ownerReq,
    );
    expect(activated.complianceMode).toBe('NON_PHI_PRACTICE');
    expect(updateMock).toHaveBeenCalledTimes(1);

    await expect(
      ctrl.activateArchetype('biz_1', { packId: 'nonexistent_pack' }, ownerReq),
    ).rejects.toThrow(BadRequestException);
  });

  it('executes FEFO lots, UOM convert, cadence, credential-gated dispatch, commissions, split-payer & association standing via REST controller', async () => {
    const prisma = {
      client: {
        business: {
          findUnique: vi.fn(async () => ({
            archetype: 'audiology_practice_non_phi',
            complianceData: { complianceMode: 'NON_PHI_PRACTICE' },
          })),
        },
      },
    };
    const ctrl = new ReusableCapabilitiesController(prisma as never, new NonPhiBoundaryService());

    const phiCheck = await ctrl.checkNonPhi('biz_1', {
      payload: { note: 'ICD-10: H90.3 audiogram 50 dB HL' },
    });
    expect(phiCheck.allowed).toBe(false);
    expect(phiCheck.code).toBe('NON_PHI_BOUNDARY_VIOLATION');

    const fefo = ctrl.allocateFefo({
      sku: 'BAT-312',
      requestedQty: 5,
      asOfIso: '2026-12-14T00:00:00Z',
      lots: [
        { lotId: 'l1', sku: 'BAT-312', lotNumber: 'EXP', quantityAvailable: 10, unit: 'pack', expiresAt: '2026-12-01T00:00:00Z' },
        { lotId: 'l2', sku: 'BAT-312', lotNumber: 'GOOD', quantityAvailable: 10, unit: 'pack', expiresAt: '2027-01-10T00:00:00Z' },
      ],
    });
    expect(fefo.allocation.fulfilled).toBe(true);
    expect(fefo.allocation.skippedExpiredLotIds).toEqual(['l1']);
    expect(fefo.expiryAlerts.length).toBeGreaterThanOrEqual(2);

    const uom = ctrl.convertUnits({
      quantity: 3,
      fromUnit: 'case',
      toUnit: 'unit',
      rules: [
        { fromUnit: 'case', toUnit: 'box', factor: 10 },
        { fromUnit: 'box', toUnit: 'unit', factor: 12 },
      ],
    });
    expect(uom.convertedQty).toBe(360);

    const cadence = ctrl.evaluateCadence({
      asOfIso: '2026-12-14T00:00:00Z',
      rules: [{ ruleId: 'pm', kind: 'PREVENTIVE_MAINTENANCE', label: 'Quarterly PM', intervalDays: 90, leadNoticeDays: 14 }],
      records: [{ recordId: 'r1', ruleId: 'pm', subjectType: 'unit', subjectId: 'u1', subjectLabel: 'AC-01', lastCompletedAt: '2026-09-01T00:00:00Z' }],
    });
    expect(cadence.count).toBe(1);
    expect(cadence.actions[0].urgency).toBe('OVERDUE');

    const dispatch = ctrl.gateDispatch({
      asOfIso: '2026-12-14T00:00:00Z',
      requiredCodes: ['hvac_refrigerant_cert'],
      credentials: [
        { staffId: 'w1', credentialCode: 'hvac_refrigerant_cert', expiresAt: '2027-05-01T00:00:00Z', verified: true },
        { staffId: 'w2', credentialCode: 'hvac_refrigerant_cert', expiresAt: '2026-05-01T00:00:00Z', verified: true },
      ],
      workers: [
        { id: 'w1', skills: ['hvac'], territories: ['north'], availability: [{ startMinute: 480, endMinute: 960 }], maxJobs: 2 },
        { id: 'w2', skills: ['hvac'], territories: ['north'], availability: [{ startMinute: 480, endMinute: 960 }], maxJobs: 2 },
      ],
      jobs: [{ id: 'j1', requiredSkills: ['hvac'], territory: 'north', window: { startMinute: 540, endMinute: 600 } }],
    });
    expect(dispatch.excludedWorkers).toEqual([{ workerId: 'w2', blockingCodes: ['hvac_refrigerant_cert'] }]);
    expect(dispatch.schedule.assignments[0].workerId).toBe('w1');

    const comm = ctrl.calculateCommission({ grossAmountMinor: 10_000, flatRateBps: 4000 });
    expect(comm.providerPayoutMinor).toBe(4_000);
    expect(comm.houseShareMinor).toBe(6_000);

    const split = ctrl.splitPayer({
      totalMinor: 50_000,
      rule: {
        primaryPayerId: 'ins',
        primaryPayerLabel: 'Insurer',
        secondaryPayerId: 'cli',
        secondaryPayerLabel: 'Co-Pay',
        primaryCoverageBps: 8000,
      },
    });
    expect(split.primaryShareMinor).toBe(40_000);
    expect(split.secondaryShareMinor).toBe(10_000);

    const assoc = await ctrl.associationStanding({
      asOfIso: '2026-12-14T00:00:00Z',
      member: { memberId: 'm1', tierCode: 'ACTIVE', duesPaidThrough: '2027-01-01T00:00:00Z' },
      includeContinuingEd: true,
      cycleStartIso: '2026-01-01T00:00:00Z',
      cycleEndIso: '2026-12-31T23:59:59Z',
      requiredCredits: 10,
      continuingEdRecords: [{ memberId: 'm1', eventId: 'ev1', credits: 12, completedAt: '2026-06-15T00:00:00Z' }],
    });
    expect(assoc.standing.votingEligible).toBe(true);
    expect(assoc.continuingEducation?.compliant).toBe(true);
  });

  it('live CrmTimelineService.addNote refuses clinical PHI with HTTP 422 on NON_PHI_PRACTICE workspaces before writing to DB', async () => {
    const txSpy = vi.fn();
    const prisma = {
      client: {
        contact: {
          findFirst: vi.fn(async () => ({ id: 'ct_1', businessId: 'biz_non_phi' })),
        },
        business: {
          findUnique: vi.fn(async () => ({
            archetype: 'clinic_operations_non_phi',
            complianceData: { complianceMode: 'NON_PHI_PRACTICE' },
          })),
        },
        $transaction: txSpy,
      },
    };
    const timeline = new CrmTimelineService(
      prisma as never,
      { emit: vi.fn() } as never,
      {} as never,
      {} as never,
      {} as never,
    );

    await expect(
      timeline.addNote({
        businessId: 'biz_non_phi',
        contactId: 'ct_1',
        body: 'SOAP Note: ICD-10: E11.9 Rx: Metformin 500mg BID',
      }),
    ).rejects.toThrow(UnprocessableEntityException);

    // Zero database writes occurred because the Non-PHI guard failed closed before $transaction
    expect(txSpy).not.toHaveBeenCalled();
  });
});
