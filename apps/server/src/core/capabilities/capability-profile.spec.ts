/**
 * ATLAS-E6 T1 (packet Claude-RSCH-20261217-E6-r2): the shared, pure capability
 * profile engine (packages/shared/src/capabilities/capability-profile.ts) and
 * the pack data it reads (archetype-packs.ts). Covers AC1 (pure half), AC2,
 * AC15 (snapshot rule), AC16 and the pack-text non-PHI scan.
 */
import { describe, it, expect } from 'vitest';
import {
  CAPABILITY_PARTS,
  INDUSTRY_ARCHETYPE_PACKS,
  PACK_DEFAULT_NEEDS,
  PACK_RESERVED_KEYS,
  REUSABLE_CAPABILITY_IDS,
  adjustmentsKeptOnActivation,
  diffProfiles,
  getIndustryArchetypePack,
  getProfileCapabilityOptions,
  isCapabilityOn,
  lintAllPacks,
  lintPack,
  publicComplianceChecklist,
  readStoredCapabilityProfile,
  resolveCapabilityProfile,
  scanForPhiViolation,
  snapshotOfProfile,
  type CapabilityAdjustment,
  type IndustryArchetypePack,
} from '@keyflow/shared';

/** Pilot slugs: they may appear in tests, never in pack data (LC-D57b; AC11 fixture list, OQ1=A). */
const PILOT_SLUGS = [
  'med_domain',
  'caribbean_hearing_solutions',
  'clinic_ops_non_phi',
  'continental_hvac',
  'hair_by_jill',
  'caoh',
  'hardware_store',
  'accounting_finance',
  'insurance_agency',
];

const packs = Object.values(INDUSTRY_ARCHETYPE_PACKS);
const pack = (id: string): IndustryArchetypePack => {
  const p = getIndustryArchetypePack(id);
  if (!p) throw new Error(`no pack ${id}`);
  return p;
};
const adj = (over: Partial<CapabilityAdjustment>): CapabilityAdjustment => ({
  capabilityId: 'CAP-SPLIT-PAYER-AND-DUES',
  on: true,
  packId: 'school_academy',
  byUserId: 'owner_1',
  at: '2026-12-17T00:00:00.000Z',
  ...over,
});

describe('ATLAS-E6 T1: pack data and lintPack (AC2, US6)', () => {
  it('every pack in INDUSTRY_ARCHETYPE_PACKS lints clean', () => {
    expect(lintAllPacks().filter((r) => r.problems.length > 0)).toEqual([]);
    expect(packs.length).toBe(11);
  });

  it('OQ2=A: the capability id list is the five LC-D57d engines; no pack names the serial/warranty id', () => {
    expect([...REUSABLE_CAPABILITY_IDS].sort()).toEqual(
      [
        'CAP-CREDENTIALS-RESOURCES-COMMISSIONS',
        'CAP-LOT-EXPIRY-UOM',
        'CAP-NON-PHI-GUARD',
        'CAP-RECALL-AND-MAINTENANCE-CADENCE',
        'CAP-SPLIT-PAYER-AND-DUES',
      ],
    );
    for (const p of packs) expect(p.enabledCapabilities as readonly string[]).not.toContain('CAP-SERIAL-WARRANTY-DISPATCH');
  });

  it('PACK_DEFAULT_NEEDS is derived from the pack data', () => {
    for (const p of packs) expect(PACK_DEFAULT_NEEDS[p.packId]).toEqual(p.defaultNeeds);
  });

  it('a fixture pack with one defect gets exactly that problem', () => {
    const grocery = pack('grocery_retail');
    const med = pack('medical_distribution');
    const groceryLot = grocery.capabilityOptions['CAP-LOT-EXPIRY-UOM']!.lotExpiry;
    const cases: Array<[string, IndustryArchetypePack]> = [
      ['UNKNOWN_CAPABILITY', { ...grocery, enabledCapabilities: [...grocery.enabledCapabilities, 'CAP-FOO' as never] }],
      [
        'NON_PHI_WITHOUT_GUARD',
        { ...med, enabledCapabilities: med.enabledCapabilities.filter((c) => c !== 'CAP-NON-PHI-GUARD') },
      ],
      ['GUARD_WITHOUT_NON_PHI', { ...grocery, enabledCapabilities: [...grocery.enabledCapabilities, 'CAP-NON-PHI-GUARD'] }],
      ['CAPABILITY_WITHOUT_NEED', { ...grocery, defaultNeeds: grocery.defaultNeeds.filter((n) => n !== 'fefo_lot_inventory') }],
      ['NEED_HIDDEN_ROUTE', { ...grocery, defaultNeeds: [...grocery.defaultNeeds, 'supplier_orders'] }],
      ['DUPLICATE_RULE_ID', { ...med, defaultCadenceRules: [...med.defaultCadenceRules, med.defaultCadenceRules[0]] }],
      [
        'MONEY_NOT_INTEGER',
        {
          ...med,
          capabilityOptions: {
            ...med.capabilityOptions,
            'CAP-CREDENTIALS-RESOURCES-COMMISSIONS': {
              parts: { credentials: true, resources: true, commissions: true },
              commissionPlanTemplate: { flatRateBps: 12.5 },
            },
          },
        },
      ],
      ['PHI_IN_PACK_TEXT', { ...grocery, label: 'Grocery ICD-10: E11.9 aisle' }],
      [
        'LOT_DAYS_INVALID',
        { ...grocery, capabilityOptions: { 'CAP-LOT-EXPIRY-UOM': { lotExpiry: { ...groceryLot, defaultCriticalDays: 10 } } } },
      ],
    ];
    for (const [code, fixture] of cases) {
      expect(lintPack(fixture).map((p) => p.code), code).toEqual([code]);
    }
  });

  it('AC16: lot day options must be non-negative integers with critical <= warning', () => {
    const grocery = pack('grocery_retail');
    const lot = grocery.capabilityOptions['CAP-LOT-EXPIRY-UOM']!.lotExpiry;
    for (const bad of [{ defaultWarningDays: 7.5 }, { minRemainingShelfLifeDays: -1 }, { defaultCriticalDays: 8 }]) {
      const fixture = { ...grocery, capabilityOptions: { 'CAP-LOT-EXPIRY-UOM': { lotExpiry: { ...lot, ...bad } } } };
      expect(lintPack(fixture).map((p) => p.code)).toEqual(['LOT_DAYS_INVALID']);
    }
  });

  it('pack text passes the non-PHI scan and holds no pilot slug (LC-D57c, LC-D57b)', () => {
    for (const p of packs) {
      expect(scanForPhiViolation({ label: p.label, terminology: p.terminology, rules: p.defaultCadenceRules }, 'NON_PHI_PRACTICE').allowed).toBe(true);
      const text = JSON.stringify(p).toLowerCase();
      for (const slug of PILOT_SLUGS) expect(text.includes(slug), `${p.packId} names ${slug}`).toBe(false);
    }
  });
});

describe('ATLAS-E6 T1: resolveCapabilityProfile, isCapabilityOn, snapshot (AC1, AC15, AC16)', () => {
  it('no pack: every engine off, STANDARD, no needs (M1b)', () => {
    const profile = resolveCapabilityProfile(null);
    expect(profile.complianceMode).toBe('STANDARD');
    expect(profile.needs).toEqual([]);
    for (const id of REUSABLE_CAPABILITY_IDS) expect(isCapabilityOn(profile, id)).toBe(false);
  });

  it('AC1 table: the stored snapshot of every pack answers exactly what its resolved profile answers, for every capability and part', () => {
    for (const p of packs) {
      const resolved = resolveCapabilityProfile(p);
      const stored = readStoredCapabilityProfile(snapshotOfProfile(resolved));
      for (const id of REUSABLE_CAPABILITY_IDS) {
        expect(isCapabilityOn(stored, id), `${p.packId} ${id}`).toBe(isCapabilityOn(resolved, id));
        expect(isCapabilityOn(resolved, id)).toBe(p.enabledCapabilities.includes(id));
        for (const part of [...CAPABILITY_PARTS[id], 'not_a_part']) {
          expect(isCapabilityOn(stored, id, part), `${p.packId} ${id}.${part}`).toBe(isCapabilityOn(resolved, id, part));
        }
      }
      expect(stored).toEqual(resolved);
    }
  });

  it('isCapabilityOn: part ignored for engines without parts; unknown part and unknown id are off', () => {
    const grocery = resolveCapabilityProfile(pack('grocery_retail'));
    expect(isCapabilityOn(grocery, 'CAP-LOT-EXPIRY-UOM', 'anything')).toBe(true);
    const assoc = resolveCapabilityProfile(pack('professional_association'));
    expect(isCapabilityOn(assoc, 'CAP-SPLIT-PAYER-AND-DUES', 'membership')).toBe(true);
    expect(isCapabilityOn(assoc, 'CAP-SPLIT-PAYER-AND-DUES', 'payerSplit')).toBe(false);
    expect(isCapabilityOn(assoc, 'CAP-SPLIT-PAYER-AND-DUES', 'bogus')).toBe(false);
    expect(isCapabilityOn(assoc, 'CAP-SERIAL-WARRANTY-DISPATCH')).toBe(false);
    expect(isCapabilityOn(null, 'CAP-LOT-EXPIRY-UOM')).toBe(false);
  });

  it('OQ3=B adjustments: E4 membership on for a school, recorded under that pack; the guard cannot be adjusted', () => {
    const school = pack('school_academy');
    const profile = resolveCapabilityProfile(school, [adj({ parts: { membership: true } })]);
    expect(isCapabilityOn(profile, 'CAP-SPLIT-PAYER-AND-DUES', 'membership')).toBe(true);
    expect(isCapabilityOn(profile, 'CAP-SPLIT-PAYER-AND-DUES', 'payerSplit')).toBe(true);

    const guard = resolveCapabilityProfile(pack('grocery_retail'), [adj({ capabilityId: 'CAP-NON-PHI-GUARD', on: true })]);
    expect(isCapabilityOn(guard, 'CAP-NON-PHI-GUARD')).toBe(false);

    const off = resolveCapabilityProfile(pack('grocery_retail'), [adj({ capabilityId: 'CAP-LOT-EXPIRY-UOM', on: false, packId: 'grocery_retail' })]);
    expect(isCapabilityOn(off, 'CAP-LOT-EXPIRY-UOM')).toBe(false);
    expect(off.needs).not.toContain('fefo_lot_inventory');

    const kept = adjustmentsKeptOnActivation([adj({}), adj({ packId: 'salon_studio' })], 'school_academy');
    expect(kept).toHaveLength(1);
  });

  it('AC15 (OQ7=A): a stored snapshot is not changed by newer pack code until the owner re-applies', () => {
    const grocery = pack('grocery_retail');
    const storedV1 = snapshotOfProfile(resolveCapabilityProfile(grocery));
    const codeV2: IndustryArchetypePack = {
      ...grocery,
      packVersion: grocery.packVersion + 1,
      enabledCapabilities: [...grocery.enabledCapabilities, 'CAP-RECALL-AND-MAINTENANCE-CADENCE'],
      defaultNeeds: [...grocery.defaultNeeds, 'appointments_recalls'],
    };
    const read = readStoredCapabilityProfile(storedV1);
    expect(read.packVersion).toBe(grocery.packVersion);
    expect(isCapabilityOn(read, 'CAP-RECALL-AND-MAINTENANCE-CADENCE')).toBe(false);
    const pending = diffProfiles(read, resolveCapabilityProfile(codeV2));
    expect(pending.turnedOn).toEqual(['CAP-RECALL-AND-MAINTENANCE-CADENCE']);
    expect(pending.needsAdded).toEqual(['appointments_recalls']);
  });

  it('AC16: getProfileCapabilityOptions answers the pack lotExpiry defaults (E5 r2 proposals)', () => {
    expect(getProfileCapabilityOptions(resolveCapabilityProfile(pack('grocery_retail')), 'CAP-LOT-EXPIRY-UOM')).toMatchObject({
      enabled: true,
      defaultWarningDays: 7,
      defaultCriticalDays: 2,
      minRemainingShelfLifeDays: 0,
    });
    expect(getProfileCapabilityOptions(resolveCapabilityProfile(pack('medical_distribution')), 'CAP-LOT-EXPIRY-UOM')).toMatchObject({
      defaultWarningDays: 90,
      defaultCriticalDays: 30,
      traceLotsToCustomers: true,
    });
    expect(getProfileCapabilityOptions(resolveCapabilityProfile(pack('clinic_operations_non_phi')), 'CAP-LOT-EXPIRY-UOM')).toEqual({});
  });

  it('diffProfiles lists engines, parts, mode and needs that change', () => {
    const diff = diffProfiles(
      resolveCapabilityProfile(pack('medical_distribution')),
      resolveCapabilityProfile(pack('salon_studio')),
    );
    expect(diff.turnedOff).toEqual(['CAP-NON-PHI-GUARD', 'CAP-SPLIT-PAYER-AND-DUES']);
    expect(diff.turnedOn).toEqual([]);
    expect(diff.partsChanged).toContainEqual({ capabilityId: 'CAP-SPLIT-PAYER-AND-DUES', part: 'payerSplit', from: true, to: false });
    expect(diff.modeFrom).toBe('NON_PHI_PRACTICE');
    expect(diff.modeTo).toBe('STANDARD');
  });

  it('identity read view: reserved keys removed, boolean checklist keys only', () => {
    const bag: Record<string, unknown> = { consentSigned: true, note: 'x' };
    for (const key of PACK_RESERVED_KEYS) bag[key] = key === 'complianceMode' ? 'STANDARD' : true;
    expect(publicComplianceChecklist(bag)).toEqual({ consentSigned: true });
  });

  it('a pre-E6 row (pack id, no snapshot fields) reads as its pack; stored mode is kept', () => {
    const read = readStoredCapabilityProfile({
      archetypePackId: 'audiology_practice_non_phi',
      complianceMode: 'NON_PHI_PRACTICE',
      enabledCapabilities: ['CAP-NON-PHI-GUARD', 'CAP-SERIAL-WARRANTY-DISPATCH', 'CAP-LOT-EXPIRY-UOM'],
    });
    expect(read.packId).toBe('audiology_practice_non_phi');
    expect(read.packVersion).toBe(1);
    expect(isCapabilityOn(read, 'CAP-LOT-EXPIRY-UOM')).toBe(true);
    expect(isCapabilityOn(read, 'CAP-RECALL-AND-MAINTENANCE-CADENCE')).toBe(false);
    expect(readStoredCapabilityProfile({}, 'salon_studio').packId).toBe('salon_studio');
    expect(readStoredCapabilityProfile({}, 'LOCAL_SERVICE').packId).toBeNull();
  });
});
