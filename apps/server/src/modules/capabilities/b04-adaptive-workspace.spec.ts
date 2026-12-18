import { describe, it, expect } from 'vitest';
import {
  listAvailableArchetypeSummaries,
  parseNeedsFromPlainEnglish,
  resolveAdaptiveWorkspace,
} from '@keyflow/shared';

describe('B04: Self-Adapting Needs-to-Workspace Engine (Dormant Capacity Until Needed)', () => {
  it('infers Caribbean Hearing Solutions (audiology_practice_non_phi) + fail-closed NON_PHI from plain English with 0 LLM calls', () => {
    const parsed = parseNeedsFromPlainEnglish(
      'We run a hearing aid practice: book assessments, send quotes, order custom ITE hearing aids from suppliers, split bills with insurance, and remind clients every 6 months for cleaning',
    );
    expect(parsed.recommendedPackId).toBe('audiology_practice_non_phi');
    expect(parsed.complianceMode).toBe('NON_PHI_PRACTICE');
    expect(parsed.inferredNeeds).toContain('appointments_recalls');
    expect(parsed.inferredNeeds).toContain('quotes_invoices');
    expect(parsed.inferredNeeds).toContain('split_payer_billing');
    expect(parsed.inferredNeeds).toContain('supplier_orders');
    expect(parsed.inferredNeeds).toContain('fefo_lot_inventory');

    const plan = resolveAdaptiveWorkspace({ plainEnglishNeeds: 'hearing aid practice with ITE supplier orders' });
    expect(plan.llmCalls).toBe(0);
    expect(plan.complianceMode).toBe('NON_PHI_PRACTICE');
    // Unrelated needs like staff commissions & association dues stay DORMANT (hidden from clutter)
    expect(plan.dormantNeeds.map((d) => d.id)).toContain('staff_commissions');
    expect(plan.dormantNeeds.map((d) => d.id)).toContain('association_dues');
  });

  it('keeps hair salon workspace uncluttered (hides split-payer, association dues, and field dispatch)', () => {
    const plan = resolveAdaptiveWorkspace({ packId: 'salon_studio' });
    expect(plan.complianceMode).toBe('STANDARD');
    const activeIds = plan.activeSteps.map((s) => s.id);
    const dormantIds = plan.dormantNeeds.map((d) => d.id);
    expect(activeIds).toContain('appointments_recalls');
    expect(activeIds).toContain('digital_storefront');
    // ATLAS-E6 (M4, T8): the salon pack enables CAP-LOT-EXPIRY-UOM, so its derived needs include
    // FEFO inventory; staff commissions (/app/payroll, v1-hidden) waits for E3's v1 commissions page.
    expect(activeIds).toContain('fefo_lot_inventory');
    expect(dormantIds).toContain('staff_commissions');
    expect(dormantIds).toContain('split_payer_billing');
    expect(dormantIds).toContain('association_dues');
    expect(dormantIds).toContain('field_dispatch_credentials');
  });

  it('resolves HVAC field service, medical distribution, and CAOH professional association cleanly', () => {
    const hvac = resolveAdaptiveWorkspace({
      plainEnglishNeeds: 'HVAC mechanical service with quarterly compressor PM and certified technicians',
    });
    expect(hvac.pack?.packId).toBe('hvac_field_service');
    expect(hvac.activeSteps.map((s) => s.id)).toContain('field_dispatch_credentials');

    const caoh = resolveAdaptiveWorkspace({
      plainEnglishNeeds: 'Oncology and hematology professional association tracking annual membership dues',
    });
    expect(caoh.pack?.packId).toBe('professional_association');
    expect(caoh.complianceMode).toBe('NON_PHI_PRACTICE');
    expect(caoh.activeSteps.map((s) => s.id)).toContain('association_dues');
  });

  it('exposes all 11 declarative industry archetype summaries', () => {
    expect(listAvailableArchetypeSummaries().length).toBe(11);
  });

  it('ATLAS-E6 AC13: pack detection matches cues on word boundaries only', () => {
    expect(parseNeedsFromPlainEnglish('Year-round landscaping company').recommendedPackId).not.toBe('audiology_practice_non_phi');
    expect(parseNeedsFromPlainEnglish('We write software').recommendedPackId).not.toBe('audiology_practice_non_phi');
    expect(parseNeedsFromPlainEnglish('I clear and learn search engine optimisation').recommendedPackId).not.toBe(
      'audiology_practice_non_phi',
    );
    expect(parseNeedsFromPlainEnglish('We sell medical supplies to hospitals').recommendedPackId).toBe('medical_distribution');
  });
});
