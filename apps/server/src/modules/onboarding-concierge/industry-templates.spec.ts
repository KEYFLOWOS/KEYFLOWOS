import { describe, it, expect } from 'vitest';
import { GENOME_ARCHETYPE_IDS } from '@keyflow/shared';
import {
  INDUSTRY_TEMPLATES,
  getTemplateById,
  matchIndustryTemplate,
} from './industry-templates';

describe('INDUSTRY_TEMPLATES (12 SMB archetypes)', () => {
  it('defines all 12 SMB archetypes aligned 1:1 with @keyflow/shared GENOME_ARCHETYPE_IDS', () => {
    expect(INDUSTRY_TEMPLATES).toHaveLength(12);
    const ids = INDUSTRY_TEMPLATES.map((t) => t.id);
    expect(new Set(ids).size).toBe(12);
    expect(ids).toEqual([...GENOME_ARCHETYPE_IDS]);
  });

  it('provides non-empty products, 7-day hours, payment recs, and email templates for every archetype', () => {
    for (const template of INDUSTRY_TEMPLATES) {
      expect(template.label.length).toBeGreaterThan(2);
      expect(template.keywords.length).toBeGreaterThanOrEqual(5);
      expect(template.defaultProducts.length).toBeGreaterThanOrEqual(4);
      expect(Object.keys(template.businessHours).sort()).toEqual([
        'fri',
        'mon',
        'sat',
        'sun',
        'thu',
        'tue',
        'wed',
      ]);
      expect(template.paymentRecommendations.length).toBeGreaterThanOrEqual(2);
      expect(template.emailTemplate.subject).toContain('{{businessName}}');
      expect(template.emailTemplate.body).toContain('{{contactName}}');
      expect(getTemplateById(template.id)?.id).toBe(template.id);
    }
  });

  it('matches all 12 archetypes accurately by exact ID and natural-language business descriptions', () => {
    const cases: Array<[string, string]> = [
      ['salon', 'salon'],
      ['Barber and braids studio', 'salon'],
      ['fitness', 'fitness'],
      ['Personal trainer and pilates studio', 'fitness'],
      ['photography', 'photography'],
      ['Wedding videography & portrait media', 'photography'],
      ['consulting', 'consulting'],
      ['Business strategy coach', 'consulting'],
      ['food', 'food'],
      ['Doubles and roti catering kitchen', 'food'],
      ['retail', 'retail'],
      ['Handmade jewelry boutique shop', 'retail'],
      ['trades', 'trades'],
      ['Licensed electrician & AC repair technician', 'trades'],
      ['cleaning', 'cleaning'],
      ['Residential maid cleaning & lawn maintenance', 'cleaning'],
      ['events', 'events'],
      ['Wedding planner, DJ sound and tent rentals', 'events'],
      ['bookkeeping', 'bookkeeping'],
      ['Small business bookkeeping & tax preparation', 'bookkeeping'],
      ['pet_care', 'pet_care'],
      ['Dog grooming and pet boarding kennel', 'pet_care'],
      ['childcare', 'childcare'],
      ['Math tutoring and after school academy', 'childcare'],
    ];

    for (const [input, expectedId] of cases) {
      expect(matchIndustryTemplate(input).id).toBe(expectedId);
    }
  });

  it('falls back to consulting when the description matches no known industry', () => {
    expect(matchIndustryTemplate('Quantum underwater basket telemetry').id).toBe('consulting');
  });
});
