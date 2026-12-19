/**
 * E1 CAP-NON-PHI-GUARD — T1 shared fixture table, AC7 allow-fixtures, AC14 pack consistency
 * and the sanitiser (AC4) as pure unit tests over @keyflow/shared.
 *
 * T1: one row per detectorProbe case of packet Claude-RSCH-20261217-E1-r2 plus the new
 * rule cases. Rows marked `residual` are the plain-language cases the packet accepts as
 * residual risk under Q1=A (R1): the detector is a pattern detector, not a classifier,
 * and these rows pin that they still pass so a future rule change is a visible decision.
 */
import { describe, it, expect } from 'vitest';
import {
  INDUSTRY_ARCHETYPE_PACKS,
  NON_PHI_SURFACES,
  PHI_VIOLATION_KIND_LABELS,
  SANITISED_KEY_TOKEN,
  MAX_SANITISED_VIOLATIONS,
  findNonPhiPackInconsistencies,
  getNonPhiSurface,
  sanitiseViolations,
  scanFieldDefinitionForPhi,
  scanForPhiViolation,
  type PhiViolationKind,
} from '@keyflow/shared';

interface FixtureRow {
  name: string;
  payload: unknown;
  expectedAllowed: boolean;
  expectedKinds: PhiViolationKind[];
  residual?: true;
}

const FIXTURES: FixtureRow[] = [
  // detectorProbe "missed" rows: now refused by the E1 rules.
  { name: 'bare ICD code with cue word', payload: 'Code E11.9 per referral', expectedAllowed: false, expectedKinds: ['ICD10_DIAGNOSIS_CODE'] },
  { name: 'dB reading next to hearing loss', payload: 'Moderate hearing loss in left ear, 55 dB', expectedAllowed: false, expectedKinds: ['CLINICAL_AUDIOGRAM_MEASUREMENT'] },
  { name: 'dosage with a day', payload: 'Metformin 500mg twice a day', expectedAllowed: false, expectedKinds: ['PRESCRIPTION_OR_DOSAGE'] },
  { name: 'key alias dx', payload: { dx: 'type 2' }, expectedAllowed: false, expectedKinds: ['PROHIBITED_FIELD_KEY'] },
  { name: 'key alias current_medications', payload: { current_medications: 'see list' }, expectedAllowed: false, expectedKinds: ['PROHIBITED_FIELD_KEY'] },
  // detectorProbe "missed" rows the packet keeps as residual risk (R1, Q1=A).
  { name: 'plain-language diagnosis', payload: 'Patient diagnosed with type 2 diabetes, follow up in 3 months', expectedAllowed: true, expectedKinds: [], residual: true },
  { name: 'unlabelled chart number', payload: 'Chart #A-12345', expectedAllowed: true, expectedKinds: [], residual: true },
  { name: 'blood pressure reading in text', payload: 'BP 150/95 today', expectedAllowed: true, expectedKinds: [], residual: true },
  // detectorProbe "overBlocked" rows: now allowed.
  { name: 'Rx: operational order', payload: 'Rx: hearing aid order #1234', expectedAllowed: true, expectedKinds: [] },
  { name: 'audiogram on file', payload: 'ITE custom earmold, audiogram on file at ENT', expectedAllowed: true, expectedKinds: [] },
  { name: 'product strength in text', payload: '500mg tablet pack of 30', expectedAllowed: true, expectedKinds: [] },
  // detectorProbe "caught" rows: still refused.
  { name: 'dx: label', payload: 'dx: E11.9', expectedAllowed: false, expectedKinds: ['ICD10_DIAGNOSIS_CODE'] },
  { name: 'dB HL', payload: 'Left 55 dB HL', expectedAllowed: false, expectedKinds: ['CLINICAL_AUDIOGRAM_MEASUREMENT'] },
  { name: 'dosage with route', payload: 'Metformin 500mg PO', expectedAllowed: false, expectedKinds: ['PRESCRIPTION_OR_DOSAGE'] },
  { name: 'labelled MRN', payload: 'MRN: 00012345', expectedAllowed: false, expectedKinds: ['MEDICAL_RECORD_NUMBER'] },
  { name: 'Diagnosis key', payload: { Diagnosis: 'flu' }, expectedAllowed: false, expectedKinds: ['PROHIBITED_FIELD_KEY'] },
  { name: 'ICD-10 code key', payload: { 'ICD-10 code': 'x' }, expectedAllowed: false, expectedKinds: ['PROHIBITED_FIELD_KEY'] },
  // New rule cases, each with its paired allow fixture.
  { name: 'Rx: with drug and strength', payload: 'Rx: Amoxicillin 500mg', expectedAllowed: false, expectedKinds: ['PRESCRIPTION_OR_DOSAGE'] },
  { name: 'dose every N hours', payload: 'Ibuprofen 400 mg every 6 hours', expectedAllowed: false, expectedKinds: ['PRESCRIPTION_OR_DOSAGE'] },
  { name: 'threshold reading', payload: 'threshold 40 dB at 2kHz', expectedAllowed: false, expectedKinds: ['CLINICAL_AUDIOGRAM_MEASUREMENT'] },
  { name: 'device setting with threshold word (allow)', payload: 'Warranty threshold 2 years, 3 dB gain setting', expectedAllowed: true, expectedKinds: [] },
  { name: 'audiogram referral (allow)', payload: 'audiogram referral booked with ENT', expectedAllowed: true, expectedKinds: [] },
  { name: 'diagnosis code reversed', payload: 'H90.3 diagnosis from ENT', expectedAllowed: false, expectedKinds: ['ICD10_DIAGNOSIS_CODE'] },
  { name: 'promo code (allow)', payload: 'Discount code SUMMER10 applied', expectedAllowed: true, expectedKinds: [] },
  { name: 'clinical text in a key', payload: { 'MRN: 00012345': 'x' }, expectedAllowed: false, expectedKinds: ['MEDICAL_RECORD_NUMBER'] },
  // AC7 operational allow-fixtures.
  { name: 'device serial', payload: { deviceSerial: 'HA-2026-99412' }, expectedAllowed: true, expectedKinds: [] },
  { name: 'battery size', payload: 'Battery pack size 312 requested', expectedAllowed: true, expectedKinds: [] },
  { name: 'warranty date', payload: { warrantyExpiresAt: '2028-11-30' }, expectedAllowed: true, expectedKinds: [] },
  { name: 'appointment type', payload: { appointmentType: '6-month device cleaning and fit check' }, expectedAllowed: true, expectedKinds: [] },
];

describe('E1 T1 — Non-PHI detector fixture table (NON_PHI_PRACTICE)', () => {
  for (const row of FIXTURES) {
    it(`${row.expectedAllowed ? 'allows' : 'refuses'}: ${row.name}${row.residual ? ' (residual risk R1)' : ''}`, () => {
      const res = scanForPhiViolation(row.payload, 'NON_PHI_PRACTICE');
      expect(res.allowed).toBe(row.expectedAllowed);
      expect([...new Set(res.violations.map((v) => v.kind))].sort()).toEqual([...row.expectedKinds].sort());
    });
  }

  it('STANDARD mode allows every fixture (AC5 at the engine level)', () => {
    for (const row of FIXTURES) {
      expect(scanForPhiViolation(row.payload, 'STANDARD').allowed).toBe(true);
    }
  });
});

describe('E1 AC7 — product and catalog records are not guarded surfaces', () => {
  it('NON_PHI_SURFACES lists person-linked models only (no Product, catalog or inventory model)', () => {
    const models = NON_PHI_SURFACES.map((s) => s.model);
    for (const banned of ['Product', 'CatalogItem', 'InventoryStock', 'InventoryItem']) {
      expect(models).not.toContain(banned);
    }
    expect(NON_PHI_SURFACES.every((s) => s.personLinked === true)).toBe(true);
  });

  it('registry ids are unique and every surface has a plain label and at least one field', () => {
    const ids = NON_PHI_SURFACES.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const s of NON_PHI_SURFACES) {
      expect(s.label.length).toBeGreaterThan(0);
      expect(s.fields.length).toBeGreaterThan(0);
    }
  });
});

describe('E1 AC14 — pack / capability consistency', () => {
  it('every NON_PHI_PRACTICE pack lists CAP-NON-PHI-GUARD and no STANDARD pack does', () => {
    expect(findNonPhiPackInconsistencies(Object.values(INDUSTRY_ARCHETYPE_PACKS))).toEqual([]);
  });

  it('negative control: the rule names a pack that breaks it either way', () => {
    expect(
      findNonPhiPackInconsistencies([
        { packId: 'np_without_guard', complianceMode: 'NON_PHI_PRACTICE', enabledCapabilities: ['CAP-LOT-EXPIRY-UOM'] },
        { packId: 'std_with_guard', complianceMode: 'STANDARD', enabledCapabilities: ['CAP-NON-PHI-GUARD'] },
        { packId: 'ok', complianceMode: 'NON_PHI_PRACTICE', enabledCapabilities: ['CAP-NON-PHI-GUARD'] },
      ]),
    ).toEqual(['np_without_guard', 'std_with_guard']);
  });
});

describe('E1 AC4 — sanitiseViolations keeps no matched text and no caller key', () => {
  const contactSurface = getNonPhiSurface('crm.contact.create');
  const leadSurface = getNonPhiSurface('leadForms.submit');

  it('replaces caller keys with [key], keeps registry field names and indexes, drops the indicator', () => {
    const raw = scanForPhiViolation(
      {
        notesInternal: 'dx: E11.9',
        custom: { 'MRN: 00012345': 'x', nested: { diagnosis: 'flu' } },
        tags: ['ok', 'Metformin 500mg PO'],
      },
      'NON_PHI_PRACTICE',
    );
    const out = sanitiseViolations(raw, contactSurface);
    expect(out.map((v) => v.path).sort()).toEqual(
      ['custom.[key]', 'custom.[key].[key]', 'notesInternal', 'tags[1]'].sort(),
    );
    const text = JSON.stringify(out);
    // Labels are fixed plain words; nothing typed by the caller (value or key) may appear.
    for (const leak of ['MRN:', '00012345', 'E11.9', 'nested', 'flu', 'Metformin', '500mg']) {
      expect(text).not.toContain(leak);
    }
    for (const v of out) {
      expect(v).not.toHaveProperty('indicator');
      expect(v.label).toBe(PHI_VIOLATION_KIND_LABELS[v.kind]);
    }
  });

  it('a lead-form data key never survives, even nested under an index', () => {
    const raw = scanForPhiViolation({ data: { 'MRN: 00012345': ['a', 'dx: E11.9'] } }, 'NON_PHI_PRACTICE');
    const paths = sanitiseViolations(raw, leadSurface).map((v) => v.path);
    expect(paths).toEqual(['data.[key]', 'data.[key][1]']);
  });

  it('compares segments to the registry list exactly: a normalised look-alike key is still [key]', () => {
    const raw = scanForPhiViolation({ NotesInternal: 'MRN: 00012345', 'notes internal': 'dx: E11.9' }, 'NON_PHI_PRACTICE');
    const paths = sanitiseViolations(raw, contactSurface).map((v) => v.path);
    expect(paths).toEqual([SANITISED_KEY_TOKEN, SANITISED_KEY_TOKEN]);
  });

  it('without a surface every named segment becomes [key]; results are capped', () => {
    const many: Record<string, string> = {};
    for (let i = 0; i < 40; i++) many[`field${i}`] = 'MRN: 00012345';
    const out = sanitiseViolations(scanForPhiViolation(many, 'NON_PHI_PRACTICE'), null);
    expect(out.length).toBeLessThanOrEqual(MAX_SANITISED_VIOLATIONS);
    expect(new Set(out.map((v) => v.path))).toEqual(new Set([SANITISED_KEY_TOKEN]));
  });
});

describe('E1 field-definition check (crm.customField.definition)', () => {
  it('refuses a definition named like a clinical field, or whose options carry a clinical marker', () => {
    expect(scanFieldDefinitionForPhi({ name: 'diagnosis', label: 'Diagnosis' }, 'NON_PHI_PRACTICE').allowed).toBe(false);
    expect(scanFieldDefinitionForPhi({ name: 'meds', label: 'Current medications' }, 'NON_PHI_PRACTICE').allowed).toBe(false);
    expect(
      scanFieldDefinitionForPhi({ name: 'reading', label: 'Reading', options: { choices: ['45 dB HL', '60 dB HL'] } }, 'NON_PHI_PRACTICE')
        .allowed,
    ).toBe(false);
  });

  it('allows operational definitions, and everything in STANDARD', () => {
    expect(
      scanFieldDefinitionForPhi({ name: 'preferred_time', label: 'Preferred time', options: { choices: ['AM', 'PM'] } }, 'NON_PHI_PRACTICE')
        .allowed,
    ).toBe(true);
    expect(scanFieldDefinitionForPhi({ name: 'diagnosis', label: 'Diagnosis' }, 'STANDARD').allowed).toBe(true);
  });
});
