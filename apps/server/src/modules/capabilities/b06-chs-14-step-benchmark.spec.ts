import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  DISCOUNT_AND_REFUND_POLICY,
  allocateLotsFefo,
  computeSplitPayerAllocation,
  evaluateCadenceSchedule,
  evaluatePolicy,
  getIndustryArchetypePack,
  scanForPhiViolation,
} from '@keyflow/shared';
import {
  assertBookingStatusTransition,
} from '../bookings/booking-lifecycle-machine';
import { validateIteSupplierOrderForm } from './ite-order-validator';

describe('B06: Caribbean Hearing Solutions 14-Step End-to-End Proving Ground & BENCHMARK-001 Gate', () => {
  it('executes the complete 14-step CHS hearing-aid journey deterministically with 0 LLM calls', () => {
    const pack = getIndustryArchetypePack('audiology_practice_non_phi');
    expect(pack).not.toBeNull();
    expect(pack?.complianceMode).toBe('NON_PHI_PRACTICE');

    // Step 1-2: Receive Non-PHI customer enquiry & verify zero PHI leakage
    const enquiryPayload = {
      contactName: 'Ramesh S.',
      channel: 'whatsapp',
      interest: 'Custom ITE hearing aid consultation',
      preferredWindow: 'Tuesday morning',
    };
    expect(scanForPhiViolation(enquiryPayload, 'NON_PHI_PRACTICE').allowed).toBe(true);

    // Step 3: Coordinate hearing assessment via Engine E01 booking state machine
    const confirmAssessment = assertBookingStatusTransition('PENDING', 'CONFIRMED');
    expect('allowed' in confirmAssessment && confirmAssessment.allowed).toBe(true);
    const completeAssessment = assertBookingStatusTransition('CONFIRMED', 'COMPLETED');
    expect('allowed' in completeAssessment && completeAssessment.allowed).toBe(true);

    // Step 4: Generate verified quotation & verify discount policy (Engine E03)
    const quotedTotalCents = 850_000; // TTD 8,500.00
    const discountPolicy = evaluatePolicy(DISCOUNT_AND_REFUND_POLICY, {
      action: 'discount',
      actorRole: 'STAFF',
      discountPct: 10,
      amount: 850,
    });
    expect(discountPolicy.decision).toBe('allow');

    // Step 5: Split-payer allocation (80% insurer / 20% client co-pay, penny-exact conservation)
    const split = computeSplitPayerAllocation(quotedTotalCents, {
      primaryPayerId: 'ins_tatil',
      primaryPayerLabel: 'Corporate Health Plan',
      secondaryPayerId: 'client_1',
      secondaryPayerLabel: 'Client Co-Pay',
      primaryCoverageBps: 8000,
      deductibleRemainingMinor: 50_000,
    });
    expect(split.primaryShareMinor + split.secondaryShareMinor).toBe(quotedTotalCents);
    expect(split.primaryShareMinor).toBe(640_000);
    expect(split.secondaryShareMinor).toBe(210_000);

    // Step 6-9: Prepare ITE supplier order, validate completeness & dual clinical/commercial approvals
    const iteOrder = validateIteSupplierOrderForm({
      orderReference: 'CHS-ITE-2026-0042',
      supplierId: 'sup_phonak_tt',
      earSide: 'BILATERAL',
      shellStyle: 'ITE',
      ventSizeMm: 1.4,
      receiverPowerClass: 'M-Receiver',
      colorCode: 'BEIGE-02',
      impressionScanId: 'SCAN-3D-99182',
      warrantyMonths: 24,
      quotedUnitPriceCents: 425_000,
      clinicalSignoffActorId: 'usr_audiologist_1',
      commercialSignoffActorId: 'usr_owner_1',
    });
    expect(iteOrder.llmCalls).toBe(0);
    expect(iteOrder.complete).toBe(true);
    expect(iteOrder.readyForSupplierSubmission).toBe(true);
    expect(iteOrder.phiViolations).toEqual([]);

    // Step 10: Track delivery & allocate accessories/batteries in strict FEFO order
    const asOf = new Date('2026-12-15T12:00:00Z');
    const fefo = allocateLotsFefo(
      [
        {
          lotId: 'lot_old',
          lotNumber: 'LOT-2026-A',
          sku: 'BAT-312-PACK',
          unit: 'pack',
          quantityAvailable: 2,
          expiresAt: '2027-02-01T00:00:00Z',
        },
        {
          lotId: 'lot_new',
          lotNumber: 'LOT-2026-B',
          sku: 'BAT-312-PACK',
          unit: 'pack',
          quantityAvailable: 10,
          expiresAt: '2027-09-01T00:00:00Z',
        },
      ],
      'BAT-312-PACK',
      4,
      asOf,
    );
    expect(fefo.allocatedQty).toBe(4);
    expect(fefo.allocations[0].lotId).toBe('lot_old');
    expect(fefo.allocations[0].quantityAllocated).toBe(2);
    expect(fefo.allocations[1].lotId).toBe('lot_new');
    expect(fefo.allocations[1].quantityAllocated).toBe(2);

    // Step 11: Coordinate & complete fitting appointment via E01
    const fittingComplete = assertBookingStatusTransition('CONFIRMED', 'COMPLETED');
    expect('allowed' in fittingComplete && fittingComplete.allowed).toBe(true);

    // Step 12: Verify exact integer-cent financial conservation across split payer
    expect(split.lines.reduce((acc, l) => acc + l.amountMinor, 0)).toBe(quotedTotalCents);

    // Step 13-14: Schedule 6-month cleaning & warranty recall cadence and verify due escalation
    const sixMonthsLater = new Date('2027-06-14T12:00:00Z');
    const cadenceActions = evaluateCadenceSchedule(
      [
        {
          recordId: 'fit_42',
          ruleId: pack!.defaultCadenceRules[0].ruleId,
          subjectType: 'device_fitting',
          subjectId: 'CHS-ITE-2026-0042',
          subjectLabel: 'Bilateral ITE Fitting #0042',
          lastCompletedAt: asOf.toISOString(),
        },
      ],
      pack!.defaultCadenceRules,
      sixMonthsLater,
    );
    expect(cadenceActions.length).toBeGreaterThan(0);
    expect(['UPCOMING', 'DUE', 'OVERDUE']).toContain(cadenceActions[0].urgency);
  });

  it('NEGATIVE CONTROLS: ITE order validator blocks incomplete specs, missing approvals, and PHI leakage fail-closed', () => {
    const missingApproval = validateIteSupplierOrderForm({
      orderReference: 'CHS-ITE-0043',
      supplierId: 'sup_phonak_tt',
      earSide: 'LEFT',
      shellStyle: 'CIC',
      ventSizeMm: 1.0,
      receiverPowerClass: 'S-Receiver',
      colorCode: 'TAN',
      impressionScanId: 'SCAN-3D-1',
      warrantyMonths: 12,
      quotedUnitPriceCents: 300_000,
    });
    expect(missingApproval.complete).toBe(true);
    expect(missingApproval.readyForSupplierSubmission).toBe(false);
    expect(missingApproval.missingApprovals).toEqual([
      'clinicalSignoffActorId',
      'commercialSignoffActorId',
    ]);

    const phiLeak = validateIteSupplierOrderForm({
      orderReference: 'CHS-ITE-0044',
      supplierId: 'sup_phonak_tt',
      earSide: 'RIGHT',
      shellStyle: 'ITE',
      ventSizeMm: 1.2,
      receiverPowerClass: 'M-Receiver',
      colorCode: 'BEIGE',
      impressionScanId: 'SCAN-3D-2',
      warrantyMonths: 24,
      quotedUnitPriceCents: 350_000,
      clinicalSignoffActorId: 'usr_1',
      commercialSignoffActorId: 'usr_2',
      diagnosis: 'Sensorineural hearing loss ICD-10 H90.3',
    });
    expect(phiLeak.complete).toBe(false);
    expect(phiLeak.readyForSupplierSubmission).toBe(false);
    expect(phiLeak.phiViolations.length).toBeGreaterThan(0);
  });

  it('BENCHMARK-001 registry integrity: tracks all 13 workflows with honest maturity levels (no synthetic L7 claims)', () => {
    const registryPath = join(process.cwd(), '../../architecture/benchmark-001/BENCHMARK-001.json');
    const reg = JSON.parse(readFileSync(registryPath, 'utf8')) as {
      benchmarkId: string;
      workflows: Array<{ id: string; name: string; currentMaturity: string; executableProof: string }>;
    };
    expect(reg.benchmarkId).toBe('BENCHMARK-001');
    expect(reg.workflows.length).toBe(13);
    const validLevels = new Set(['L0', 'L1', 'L2', 'L3', 'L4', 'L5', 'L6']);
    for (const wf of reg.workflows) {
      expect(validLevels.has(wf.currentMaturity)).toBe(true);
      expect(wf.executableProof.length).toBeGreaterThan(0);
    }
  });
});
