import { describe, it, expect } from 'vitest';
import { UnprocessableEntityException } from '@nestjs/common';
import {
  scanForPhiViolation,
  assertNonPhiSafe,
  NonPhiBoundaryError,
  allocateLotsFefo,
  scanLotExpiryAlerts,
  convertUom,
  evaluateCadenceSchedule,
  evaluateStaffCredentials,
  filterCredentialedWorkers,
  computeCommissionSplit,
  computeSplitPayerAllocation,
  evaluateMembershipStanding,
  summarizeContinuingEducation,
  getIndustryArchetypePack,
  listIndustryArchetypePacks,
  solveDispatchSchedule,
} from '@keyflow/shared';
import { NonPhiBoundaryService } from './non-phi-boundary.service';

describe('LC-D57 Reusable Horizontal Capability Engines (E1-E6, D-388 Zero-Silo)', () => {
  const AS_OF = new Date('2026-12-14T00:00:00Z');

  describe('E1: CAP-NON-PHI-GUARD (Strict Non-PHI Boundary)', () => {
    it('allows operational contact, appointment, device serial, and invoice payloads in NON_PHI_PRACTICE mode', () => {
      const operationalPayload = {
        clientName: 'Marcus Alleyne',
        phone: '+1-868-555-0192',
        appointmentType: '6-month device cleaning and fit check',
        deviceSerial: 'HA-2026-99412',
        warrantyExpiresAt: '2028-11-30',
        notes: 'Prefers morning appointments; battery pack size 312 requested.',
      };
      const res = scanForPhiViolation(operationalPayload, 'NON_PHI_PRACTICE');
      expect(res.allowed).toBe(true);
      expect(res.violations).toEqual([]);
      expect(() => assertNonPhiSafe(operationalPayload, 'NON_PHI_PRACTICE')).not.toThrow();
    });

    it('blocks clinical PHI field keys, ICD-10 codes, audiograms, prescriptions, MRNs, and SOAP notes in NON_PHI_PRACTICE mode', () => {
      const phiPayload = {
        clientName: 'Jane Doe',
        diagnosis: 'Bilateral sensorineural loss',
        notes: 'ICD-10: H90.3; audiogram 55 dB HL right ear; Rx: Prednisone 20mg daily; MRN: MRN-88412; SOAP Note: follow-up',
      };
      const res = scanForPhiViolation(phiPayload, 'NON_PHI_PRACTICE');
      expect(res.allowed).toBe(false);
      expect(res.code).toBe('NON_PHI_BOUNDARY_VIOLATION');
      const kinds = new Set(res.violations.map((v) => v.kind));
      expect(kinds.has('PROHIBITED_FIELD_KEY')).toBe(true);
      expect(kinds.has('ICD10_DIAGNOSIS_CODE')).toBe(true);
      expect(kinds.has('CLINICAL_AUDIOGRAM_MEASUREMENT')).toBe(true);
      expect(kinds.has('PRESCRIPTION_OR_DOSAGE')).toBe(true);
      expect(kinds.has('MEDICAL_RECORD_NUMBER')).toBe(true);
      expect(kinds.has('CLINICAL_NOTE_MARKER')).toBe(true);

      expect(() => assertNonPhiSafe(phiPayload, 'NON_PHI_PRACTICE')).toThrow(NonPhiBoundaryError);

      const svc = new NonPhiBoundaryService();
      expect(svc.resolveComplianceMode('audiology_practice_non_phi')).toBe('NON_PHI_PRACTICE');
      expect(() =>
        svc.assertPayloadAllowed(phiPayload, 'NON_PHI_PRACTICE', { businessId: 'biz_1', surface: 'crm.note' }),
      ).toThrow(UnprocessableEntityException);
    });
  });

  describe('E2: CAP-LOT-EXPIRY-UOM (FEFO Lot Allocator, Expiry Alerts & UOM Graph)', () => {
    it('allocates strictly FEFO, skips expired lots, and raises sorted expiry alerts', () => {
      const lots = [
        { lotId: 'lot-exp', sku: 'BAT-312', lotNumber: 'L01', quantityAvailable: 50, unit: 'pack', expiresAt: '2026-12-01T00:00:00Z' },
        { lotId: 'lot-soon', sku: 'BAT-312', lotNumber: 'L02', quantityAvailable: 10, unit: 'pack', expiresAt: '2026-12-22T00:00:00Z' },
        { lotId: 'lot-later', sku: 'BAT-312', lotNumber: 'L03', quantityAvailable: 30, unit: 'pack', expiresAt: '2027-01-20T00:00:00Z' },
        { lotId: 'lot-nonexp', sku: 'BAT-312', lotNumber: 'L04', quantityAvailable: 20, unit: 'pack', expiresAt: null },
      ];

      const alloc = allocateLotsFefo(lots, 'BAT-312', 25, AS_OF);
      expect(alloc.fulfilled).toBe(true);
      expect(alloc.skippedExpiredLotIds).toEqual(['lot-exp']);
      expect(alloc.allocations.map((a) => [a.lotId, a.quantityAllocated])).toEqual([
        ['lot-soon', 10],
        ['lot-later', 15],
      ]);

      const alerts = scanLotExpiryAlerts(lots, AS_OF, { warningDays: 60, criticalDays: 14 });
      expect(alerts.map((a) => [a.lotId, a.severity])).toEqual([
        ['lot-exp', 'EXPIRED'],
        ['lot-soon', 'CRITICAL'],
        ['lot-later', 'WARNING'],
      ]);
    });

    it('converts multi-hop UOM units deterministically in both directions', () => {
      const rules = [
        { fromUnit: 'case', toUnit: 'box', factor: 12 },
        { fromUnit: 'box', toUnit: 'unit', factor: 24 },
      ];
      const fwd = convertUom(2, 'case', 'unit', rules);
      expect(fwd.convertedQty).toBe(576);
      expect(fwd.path).toEqual(['case', 'box', 'unit']);

      const rev = convertUom(288, 'unit', 'case', rules);
      expect(rev.convertedQty).toBe(1);
    });
  });

  describe('E3: CAP-RECALL-AND-MAINTENANCE-CADENCE (Multi-Vertical Cadence Engine)', () => {
    it('evaluates recall, PM, calibration, warranty, rebooking, and dues renewal sorted by urgency', () => {
      const rules = [
        { ruleId: 'hvac_pm', kind: 'PREVENTIVE_MAINTENANCE' as const, label: 'Quarterly PM', intervalDays: 90, leadNoticeDays: 14 },
        { ruleId: 'hearing_6m', kind: 'RECALL' as const, label: '6-Month Device Check', intervalDays: 180, leadNoticeDays: 21 },
        { ruleId: 'salon_6w', kind: 'CLIENT_REBOOKING' as const, label: '6-Week Rebook', intervalDays: 42, leadNoticeDays: 7 },
      ];
      const records = [
        { recordId: 'rec-upcoming', ruleId: 'hearing_6m', subjectType: 'contact', subjectId: 'c1', subjectLabel: 'Client A', lastCompletedAt: '2026-06-25T00:00:00Z' },
        { recordId: 'rec-overdue', ruleId: 'hvac_pm', subjectType: 'equipment', subjectId: 'ac-1', subjectLabel: 'Chiller #1', lastCompletedAt: '2026-09-01T00:00:00Z' },
        { recordId: 'rec-due', ruleId: 'salon_6w', subjectType: 'contact', subjectId: 'c2', subjectLabel: 'Guest B', lastCompletedAt: '2026-11-02T00:00:00Z' },
        { recordId: 'rec-paused', ruleId: 'hvac_pm', subjectType: 'equipment', subjectId: 'ac-2', subjectLabel: 'Paused', lastCompletedAt: '2026-01-01T00:00:00Z', paused: true },
      ];
      const items = evaluateCadenceSchedule(records, rules, AS_OF);
      expect(items.map((i) => [i.recordId, i.urgency])).toEqual([
        ['rec-overdue', 'OVERDUE'],
        ['rec-due', 'DUE'],
        ['rec-upcoming', 'UPCOMING'],
      ]);
    });
  });

  describe('E4: CAP-CREDENTIALS-RESOURCES-COMMISSIONS (License Gate + Constraint Dispatch + Exact Splits)', () => {
    it('gates expired staff credentials before constraint scheduling and computes exact minor-unit commissions', () => {
      const workers = [
        { id: 'staff-valid', skills: ['hvac'], territories: ['north'], availability: [{ startMinute: 480, endMinute: 960 }], maxJobs: 3 },
        { id: 'staff-expired', skills: ['hvac'], territories: ['north'], availability: [{ startMinute: 480, endMinute: 960 }], maxJobs: 3 },
      ];
      const creds = [
        { staffId: 'staff-valid', credentialCode: 'hvac_refrigerant_cert', expiresAt: '2027-06-01T00:00:00Z', verified: true },
        { staffId: 'staff-expired', credentialCode: 'hvac_refrigerant_cert', expiresAt: '2026-11-01T00:00:00Z', verified: true },
      ];

      expect(evaluateStaffCredentials('staff-expired', creds, ['hvac_refrigerant_cert'], AS_OF).eligible).toBe(false);
      const filtered = filterCredentialedWorkers(workers, creds, ['hvac_refrigerant_cert'], AS_OF);
      expect(filtered.eligibleWorkers.map((w) => w.id)).toEqual(['staff-valid']);
      expect(filtered.excluded).toEqual([{ workerId: 'staff-expired', blockingCodes: ['hvac_refrigerant_cert'] }]);

      const sched = solveDispatchSchedule(filtered.eligibleWorkers, [
        { id: 'job-1', requiredSkills: ['hvac'], territory: 'north', window: { startMinute: 540, endMinute: 600 } },
      ]);
      expect(sched.assignments[0].workerId).toBe('staff-valid');

      // Salon stylist progressive split with $15.00 backbar deduction (exact integer cents)
      const split = computeCommissionSplit({
        grossAmountMinor: 25_000, // $250.00
        deductionMinor: 1_500, // $15.00 backbar
        tiers: [
          { fromMinor: 0, rateBps: 4500 },
          { fromMinor: 20_000, rateBps: 5500 },
        ],
      });
      expect(split.commissionableMinor).toBe(23_500);
      expect(split.providerPayoutMinor + split.houseShareMinor).toBe(23_500);
      expect(split.providerPayoutMinor).toBe(9_000 + 1_925); // 45% of 20000 + 55% of 3500
    });
  });

  describe('E5: CAP-SPLIT-PAYER-AND-DUES (Split-Payer Billing + Association Dues/CME)', () => {
    it('splits insurer + co-pay with deductible & cap to the exact cent, and evaluates association standing & CE credits', () => {
      const alloc = computeSplitPayerAllocation(100_000, {
        primaryPayerId: 'ins-1',
        primaryPayerLabel: 'Corporate Health Plan',
        secondaryPayerId: 'cli-1',
        secondaryPayerLabel: 'Client Co-Pay',
        primaryCoverageBps: 8000,
        deductibleRemainingMinor: 10_000,
        primaryCapMinor: 65_000,
      });
      expect(alloc.deductibleAppliedMinor).toBe(10_000);
      // 80% of 90,000 = 72,000, capped at 65,000 -> secondary pays 35,000
      expect(alloc.primaryShareMinor).toBe(65_000);
      expect(alloc.secondaryShareMinor).toBe(35_000);
      expect(alloc.primaryShareMinor + alloc.secondaryShareMinor).toBe(100_000);

      const standing = evaluateMembershipStanding(
        { memberId: 'mem-1', tierCode: 'FELLOW', duesPaidThrough: '2026-12-01T00:00:00Z' },
        AS_OF,
        30,
      );
      expect(standing.standing).toBe('GRACE_PERIOD');
      expect(standing.votingEligible).toBe(false);

      const cme = summarizeContinuingEducation(
        'mem-1',
        [
          { memberId: 'mem-1', eventId: 'symp-2026', credits: 12.5, completedAt: '2026-05-10T00:00:00Z' },
          { memberId: 'mem-1', eventId: 'symp-2026', credits: 12.5, completedAt: '2026-05-10T00:00:00Z' }, // deduped
          { memberId: 'mem-1', eventId: 'workshop-2026', credits: 7.5, completedAt: '2026-10-02T00:00:00Z' },
        ],
        new Date('2026-01-01T00:00:00Z'),
        new Date('2026-12-31T23:59:59Z'),
        20,
      );
      expect(cme.earnedCredits).toBe(20);
      expect(cme.eventsCounted).toBe(2);
      expect(cme.compliant).toBe(true);
    });
  });

  describe('E6: CAP-ARCHETYPE-PACKS (Declarative D-388 Industry Packs)', () => {
    it('provides declarative packs for all pilot waves with strict NON_PHI_PRACTICE on health-adjacent packs', () => {
      const packs = listIndustryArchetypePacks();
      expect(packs.length).toBeGreaterThanOrEqual(11);
      for (const id of [
        'medical_distribution',
        'audiology_practice_non_phi',
        'clinic_operations_non_phi',
        'professional_association',
      ]) {
        const pack = getIndustryArchetypePack(id);
        expect(pack).not.toBeNull();
        expect(pack?.complianceMode).toBe('NON_PHI_PRACTICE');
        expect(pack?.enabledCapabilities).toContain('CAP-NON-PHI-GUARD');
      }
      // ATLAS-E6 OQ2=A: serial & warranty tracking is folded into E2 (cadence) and dispatch into E3;
      // CAP-SERIAL-WARRANTY-DISPATCH is no longer a capability id.
      const hvac = getIndustryArchetypePack('hvac_field_service');
      expect(hvac?.enabledCapabilities as readonly string[]).not.toContain('CAP-SERIAL-WARRANTY-DISPATCH');
      expect(hvac?.enabledCapabilities).toContain('CAP-RECALL-AND-MAINTENANCE-CADENCE');
      expect(hvac?.enabledCapabilities).toContain('CAP-CREDENTIALS-RESOURCES-COMMISSIONS');
      expect(getIndustryArchetypePack('salon_studio')?.enabledCapabilities).toContain(
        'CAP-CREDENTIALS-RESOURCES-COMMISSIONS',
      );
    });
  });
});
