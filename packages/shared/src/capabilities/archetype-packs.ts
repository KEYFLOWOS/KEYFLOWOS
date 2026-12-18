/**
 * CAP-ARCHETYPE-PACKS (LC-D57d / D-388 — Declarative Zero-Code Industry Packs).
 *
 * Pure declarative configuration activating reusable horizontal capability engines
 * without tenant hardcoding or vertical code silos. Every business selects or
 * customizes a pack; core services stay 100% generic.
 *
 * ATLAS-E6 (packet Claude-RSCH-20261217-E6-r2, owner ruling LC-D63d): this file
 * is the only pack source. A pack also carries its version, the per-engine parts
 * and declarative seeds (capabilityOptions), the operational needs My Workspace
 * starts from (defaultNeeds; PACK_DEFAULT_NEEDS is derived from it) and the
 * plain-English detection cues. Adding a pack is a data change that must pass
 * lintPack (capability-profile.ts); engines never test a pack id.
 */
import type { WorkspaceComplianceMode } from './non-phi-guard';
import type { CadenceRule } from './recall-cadence';
import type { OperationalNeedId } from './adaptive-workspace';

/**
 * The reusable engines a pack can switch on (LC-D57d E1-E5). CAP-ARCHETYPE-PACKS
 * is the activator, not an id. OQ2=A: the former CAP-SERIAL-WARRANTY-DISPATCH is
 * folded into E2 (equipment, serial and warranty cadence) and E3 (dispatch), so
 * it is no longer an id.
 */
export const REUSABLE_CAPABILITY_IDS = [
  'CAP-NON-PHI-GUARD',
  'CAP-RECALL-AND-MAINTENANCE-CADENCE',
  'CAP-CREDENTIALS-RESOURCES-COMMISSIONS',
  'CAP-SPLIT-PAYER-AND-DUES',
  'CAP-LOT-EXPIRY-UOM',
] as const;

export type ReusableCapabilityId = (typeof REUSABLE_CAPABILITY_IDS)[number];

export function isReusableCapabilityId(value: unknown): value is ReusableCapabilityId {
  return typeof value === 'string' && (REUSABLE_CAPABILITY_IDS as readonly string[]).includes(value);
}

/** E5 r2 spec.dataModel.packOptions: per-business lot and expiry options (integers and booleans only). */
export interface LotExpiryPackOptions {
  enabled: boolean;
  defaultWarningDays: number;
  defaultCriticalDays: number;
  minRemainingShelfLifeDays: number;
  traceLotsToCustomers: boolean;
  invoiceStockOut: boolean;
}

/** E3 commission plan seed: basis points (0-10000) and minor-unit thresholds, integers only. */
export interface CommissionPlanTemplateSeed {
  flatRateBps?: number;
  tiers?: ReadonlyArray<{ fromMinor: number; rateBps: number }>;
}

/** E4 membership plan seed: a generic example the business edits (amount in minor units). */
export interface MembershipPlanSeed {
  planCode: string;
  label: string;
  amountMinor: number;
  intervalDays: number;
}

/** E4 split-payer agreement seed: coverage in basis points, no real payer names. */
export interface AgreementTemplateSeed {
  coverageBps: number;
  remainderTo: 'CLIENT' | 'SPONSOR';
}

/** Per-engine parts and declarative seeds a pack proposes (packet spec.sharedEngineChanges.capabilityOptions). */
export interface PackCapabilityOptions {
  'CAP-NON-PHI-GUARD'?: Record<string, never>;
  'CAP-RECALL-AND-MAINTENANCE-CADENCE'?: { cadenceRules: readonly CadenceRule[] };
  'CAP-CREDENTIALS-RESOURCES-COMMISSIONS'?: {
    parts: { credentials: boolean; resources: boolean; commissions: boolean };
    resourceKinds?: readonly string[];
    suggestedCredentialCodes?: readonly string[];
    commissionPlanTemplate?: CommissionPlanTemplateSeed;
  };
  'CAP-SPLIT-PAYER-AND-DUES'?: {
    parts: { payerSplit: boolean; membership: boolean };
    defaultPlans?: readonly MembershipPlanSeed[];
    defaultAgreementTemplate?: AgreementTemplateSeed;
  };
  'CAP-LOT-EXPIRY-UOM'?: { lotExpiry: LotExpiryPackOptions };
}

export interface IndustryArchetypePack {
  packId: string;
  /** Integer, bumped on any change to the pack (snapshot rule, OQ7=A). */
  packVersion: number;
  label: string;
  complianceMode: WorkspaceComplianceMode;
  enabledCapabilities: readonly ReusableCapabilityId[];
  terminology: {
    contactSingular: string;
    contactPlural: string;
    serviceUnit: string;
    resourceUnit: string;
  };
  defaultRequiredCredentials: readonly string[];
  defaultCadenceRules: readonly CadenceRule[];
  capabilityOptions: PackCapabilityOptions;
  /** The operational needs My Workspace starts from; every href must be a v1 route (lintPack). */
  defaultNeeds: readonly OperationalNeedId[];
  /** Plain-English detection cues, matched on word boundaries; they only recommend a pack. */
  detectionCues: readonly string[];
}

/** E5 r2 packOptions defaults (warning 60, critical 14, shelf life 0); day values are E5 proposals (UNVERIFIED). */
function lotExpiry(overrides: Partial<LotExpiryPackOptions> = {}): { lotExpiry: LotExpiryPackOptions } {
  return {
    lotExpiry: {
      enabled: true,
      defaultWarningDays: 60,
      defaultCriticalDays: 14,
      minRemainingShelfLifeDays: 0,
      traceLotsToCustomers: false,
      invoiceStockOut: false,
      ...overrides,
    },
  };
}

const ALL_E3_PARTS = { credentials: true, resources: true, commissions: true } as const;
/** E4 r2 spec.packActivation.proposedDefaults (E4 Q4=A): the part each pack needs. */
const PAYER_SPLIT_ONLY = { payerSplit: true, membership: false } as const;
const MEMBERSHIP_ONLY = { payerSplit: false, membership: true } as const;

const MEDICAL_DISTRIBUTION_CADENCE: readonly CadenceRule[] = [
  {
    ruleId: 'biomed_calibration_annual',
    kind: 'CALIBRATION',
    label: 'Annual Biomedical Calibration',
    intervalDays: 365,
    leadNoticeDays: 30,
  },
  {
    ruleId: 'equipment_warranty_expiry',
    kind: 'WARRANTY_EXPIRY',
    label: 'Equipment Warranty Renewal Window',
    intervalDays: 0,
    leadNoticeDays: 45,
  },
];

const AUDIOLOGY_CADENCE: readonly CadenceRule[] = [
  {
    ruleId: 'device_checkup_6m',
    kind: 'RECALL',
    label: '6-Month Device Cleaning & Fit Check',
    intervalDays: 180,
    leadNoticeDays: 21,
  },
  {
    ruleId: 'device_warranty_expiry',
    kind: 'WARRANTY_EXPIRY',
    label: 'Hearing Device Warranty Expiration Check',
    intervalDays: 0,
    leadNoticeDays: 45,
  },
];

const CLINIC_CADENCE: readonly CadenceRule[] = [
  {
    ruleId: 'routine_recall_6m',
    kind: 'RECALL',
    label: '6-Month Follow-Up Appointment Recall',
    intervalDays: 180,
    leadNoticeDays: 14,
  },
  {
    ruleId: 'provider_license_renewal',
    kind: 'CREDENTIAL_RENEWAL',
    label: 'Practitioner License Renewal',
    intervalDays: 0,
    leadNoticeDays: 60,
  },
];

const HVAC_CADENCE: readonly CadenceRule[] = [
  {
    ruleId: 'hvac_pm_quarterly',
    kind: 'PREVENTIVE_MAINTENANCE',
    label: 'Quarterly Preventive Maintenance Service',
    intervalDays: 90,
    leadNoticeDays: 14,
  },
  {
    ruleId: 'hvac_pm_semiannual',
    kind: 'PREVENTIVE_MAINTENANCE',
    label: 'Semi-Annual Coil & Compressor Inspection',
    intervalDays: 180,
    leadNoticeDays: 21,
  },
];

const SALON_CADENCE: readonly CadenceRule[] = [
  {
    ruleId: 'salon_rebook_6w',
    kind: 'CLIENT_REBOOKING',
    label: '6-Week Maintenance Rebooking Reminder',
    intervalDays: 42,
    leadNoticeDays: 7,
  },
];

const ASSOCIATION_CADENCE: readonly CadenceRule[] = [
  {
    ruleId: 'annual_dues_renewal',
    kind: 'MEMBERSHIP_RENEWAL',
    label: 'Annual Membership Dues Renewal',
    intervalDays: 365,
    leadNoticeDays: 45,
  },
];

const SCHOOL_CADENCE: readonly CadenceRule[] = [
  { ruleId: 'term_tuition_renewal', kind: 'MEMBERSHIP_RENEWAL', label: 'Term Tuition Enrollment', intervalDays: 120, leadNoticeDays: 21 },
];

const ACCOUNTING_CADENCE: readonly CadenceRule[] = [
  { ruleId: 'quarterly_filing_cadence', kind: 'RECALL', label: 'Quarterly Tax & Books Review', intervalDays: 90, leadNoticeDays: 14 },
];

const INSURANCE_CADENCE: readonly CadenceRule[] = [
  { ruleId: 'policy_annual_renewal', kind: 'MEMBERSHIP_RENEWAL', label: 'Annual Policy Renewal Review', intervalDays: 365, leadNoticeDays: 45 },
];

export const INDUSTRY_ARCHETYPE_PACKS: Readonly<Record<string, IndustryArchetypePack>> = Object.freeze({
  medical_distribution: {
    packId: 'medical_distribution',
    packVersion: 1,
    label: 'Medical Equipment & Supply Distribution',
    complianceMode: 'NON_PHI_PRACTICE',
    enabledCapabilities: [
      'CAP-NON-PHI-GUARD',
      'CAP-LOT-EXPIRY-UOM',
      'CAP-RECALL-AND-MAINTENANCE-CADENCE',
      'CAP-CREDENTIALS-RESOURCES-COMMISSIONS',
      'CAP-SPLIT-PAYER-AND-DUES',
    ],
    terminology: {
      contactSingular: 'Account / Facility',
      contactPlural: 'Accounts & Facilities',
      serviceUnit: 'Order / Calibration',
      resourceUnit: 'Biomedical Tech / Bay',
    },
    defaultRequiredCredentials: ['biomedical_service_cert'],
    defaultCadenceRules: MEDICAL_DISTRIBUTION_CADENCE,
    capabilityOptions: {
      'CAP-NON-PHI-GUARD': {},
      'CAP-RECALL-AND-MAINTENANCE-CADENCE': { cadenceRules: MEDICAL_DISTRIBUTION_CADENCE },
      'CAP-CREDENTIALS-RESOURCES-COMMISSIONS': {
        parts: ALL_E3_PARTS,
        resourceKinds: ['bay'],
        suggestedCredentialCodes: ['biomedical_service_cert'],
      },
      'CAP-SPLIT-PAYER-AND-DUES': { parts: PAYER_SPLIT_ONLY },
      'CAP-LOT-EXPIRY-UOM': lotExpiry({ defaultWarningDays: 90, defaultCriticalDays: 30, traceLotsToCustomers: true }),
    },
    defaultNeeds: ['appointments_recalls', 'quotes_invoices', 'fefo_lot_inventory', 'double_entry_accounting', 'daily_brief_sweep'],
    detectionCues: ['medical supply', 'medical supplies', 'medical equipment', 'biomedical', 'hospital supply', 'hospital supplies', 'medical distributor'],
  },

  audiology_practice_non_phi: {
    packId: 'audiology_practice_non_phi',
    packVersion: 1,
    label: 'Audiology & Hearing Device Practice (Non-PHI Operations)',
    complianceMode: 'NON_PHI_PRACTICE',
    enabledCapabilities: [
      'CAP-NON-PHI-GUARD',
      'CAP-LOT-EXPIRY-UOM',
      'CAP-RECALL-AND-MAINTENANCE-CADENCE',
      'CAP-CREDENTIALS-RESOURCES-COMMISSIONS',
      'CAP-SPLIT-PAYER-AND-DUES',
    ],
    terminology: {
      contactSingular: 'Client',
      contactPlural: 'Clients',
      serviceUnit: 'Fitting / Checkup Appointment',
      resourceUnit: 'Audiologist / Booth',
    },
    defaultRequiredCredentials: ['audiology_license'],
    defaultCadenceRules: AUDIOLOGY_CADENCE,
    capabilityOptions: {
      'CAP-NON-PHI-GUARD': {},
      'CAP-RECALL-AND-MAINTENANCE-CADENCE': { cadenceRules: AUDIOLOGY_CADENCE },
      'CAP-CREDENTIALS-RESOURCES-COMMISSIONS': {
        parts: ALL_E3_PARTS,
        resourceKinds: ['booth'],
        suggestedCredentialCodes: ['audiology_license'],
      },
      'CAP-SPLIT-PAYER-AND-DUES': { parts: PAYER_SPLIT_ONLY },
      'CAP-LOT-EXPIRY-UOM': lotExpiry({ traceLotsToCustomers: true }),
    },
    defaultNeeds: [
      'appointments_recalls',
      'quotes_invoices',
      'split_payer_billing',
      'fefo_lot_inventory',
      'double_entry_accounting',
      'daily_brief_sweep',
    ],
    detectionCues: ['hearing', 'audiology', 'audiologist', 'ite', 'hearing aid', 'ear'],
  },

  clinic_operations_non_phi: {
    packId: 'clinic_operations_non_phi',
    packVersion: 1,
    label: 'Clinic & Practice Operations (Non-PHI Front Office)',
    complianceMode: 'NON_PHI_PRACTICE',
    enabledCapabilities: [
      'CAP-NON-PHI-GUARD',
      'CAP-RECALL-AND-MAINTENANCE-CADENCE',
      'CAP-CREDENTIALS-RESOURCES-COMMISSIONS',
      'CAP-SPLIT-PAYER-AND-DUES',
    ],
    terminology: {
      contactSingular: 'Client',
      contactPlural: 'Clients',
      serviceUnit: 'Appointment',
      resourceUnit: 'Provider / Room',
    },
    defaultRequiredCredentials: ['practitioner_license'],
    defaultCadenceRules: CLINIC_CADENCE,
    capabilityOptions: {
      'CAP-NON-PHI-GUARD': {},
      'CAP-RECALL-AND-MAINTENANCE-CADENCE': { cadenceRules: CLINIC_CADENCE },
      'CAP-CREDENTIALS-RESOURCES-COMMISSIONS': {
        parts: ALL_E3_PARTS,
        resourceKinds: ['room'],
        suggestedCredentialCodes: ['practitioner_license'],
      },
      'CAP-SPLIT-PAYER-AND-DUES': { parts: PAYER_SPLIT_ONLY },
    },
    defaultNeeds: ['appointments_recalls', 'quotes_invoices', 'split_payer_billing', 'double_entry_accounting', 'daily_brief_sweep'],
    detectionCues: ['clinic', 'doctor', 'physician', 'dental', 'practice', 'patient', 'front desk'],
  },

  hvac_field_service: {
    packId: 'hvac_field_service',
    packVersion: 1,
    label: 'HVAC & Mechanical Field Service',
    complianceMode: 'STANDARD',
    enabledCapabilities: [
      'CAP-RECALL-AND-MAINTENANCE-CADENCE',
      'CAP-CREDENTIALS-RESOURCES-COMMISSIONS',
      'CAP-LOT-EXPIRY-UOM',
      'CAP-SPLIT-PAYER-AND-DUES',
    ],
    terminology: {
      contactSingular: 'Property / Account',
      contactPlural: 'Properties & Accounts',
      serviceUnit: 'Work Order / Dispatch Job',
      resourceUnit: 'Technician / Service Van',
    },
    defaultRequiredCredentials: ['hvac_refrigerant_cert'],
    defaultCadenceRules: HVAC_CADENCE,
    capabilityOptions: {
      'CAP-RECALL-AND-MAINTENANCE-CADENCE': { cadenceRules: HVAC_CADENCE },
      'CAP-CREDENTIALS-RESOURCES-COMMISSIONS': {
        parts: ALL_E3_PARTS,
        resourceKinds: ['service_van'],
        suggestedCredentialCodes: ['hvac_refrigerant_cert'],
      },
      'CAP-SPLIT-PAYER-AND-DUES': { parts: PAYER_SPLIT_ONLY },
      'CAP-LOT-EXPIRY-UOM': lotExpiry({ invoiceStockOut: true }),
    },
    defaultNeeds: ['appointments_recalls', 'quotes_invoices', 'fefo_lot_inventory', 'double_entry_accounting', 'daily_brief_sweep'],
    detectionCues: ['hvac', 'air condition', 'chiller', 'compressor', 'coil', 'mechanical', 'refrigeration'],
  },

  salon_studio: {
    packId: 'salon_studio',
    packVersion: 1,
    label: 'Hair Salon & Beauty Studio',
    complianceMode: 'STANDARD',
    enabledCapabilities: [
      'CAP-CREDENTIALS-RESOURCES-COMMISSIONS',
      'CAP-RECALL-AND-MAINTENANCE-CADENCE',
      'CAP-LOT-EXPIRY-UOM',
    ],
    terminology: {
      contactSingular: 'Guest',
      contactPlural: 'Guests',
      serviceUnit: 'Appointment',
      resourceUnit: 'Stylist / Chair',
    },
    defaultRequiredCredentials: [],
    defaultCadenceRules: SALON_CADENCE,
    capabilityOptions: {
      'CAP-CREDENTIALS-RESOURCES-COMMISSIONS': {
        parts: ALL_E3_PARTS,
        resourceKinds: ['chair'],
        suggestedCredentialCodes: [],
      },
      'CAP-RECALL-AND-MAINTENANCE-CADENCE': { cadenceRules: SALON_CADENCE },
      'CAP-LOT-EXPIRY-UOM': lotExpiry({ invoiceStockOut: true }),
    },
    defaultNeeds: ['digital_storefront', 'appointments_recalls', 'quotes_invoices', 'fefo_lot_inventory', 'daily_brief_sweep'],
    detectionCues: ['salon', 'hair', 'stylist', 'beauty', 'barber', 'spa', 'nails'],
  },

  professional_association: {
    packId: 'professional_association',
    packVersion: 1,
    label: 'Professional & Medical Association (Non-PHI)',
    complianceMode: 'NON_PHI_PRACTICE',
    enabledCapabilities: [
      'CAP-NON-PHI-GUARD',
      'CAP-SPLIT-PAYER-AND-DUES',
      'CAP-RECALL-AND-MAINTENANCE-CADENCE',
      'CAP-CREDENTIALS-RESOURCES-COMMISSIONS',
    ],
    terminology: {
      contactSingular: 'Member',
      contactPlural: 'Members',
      serviceUnit: 'Conference / CME Event',
      resourceUnit: 'Chapter / Committee',
    },
    defaultRequiredCredentials: [],
    defaultCadenceRules: ASSOCIATION_CADENCE,
    capabilityOptions: {
      'CAP-NON-PHI-GUARD': {},
      'CAP-SPLIT-PAYER-AND-DUES': { parts: MEMBERSHIP_ONLY },
      'CAP-RECALL-AND-MAINTENANCE-CADENCE': { cadenceRules: ASSOCIATION_CADENCE },
      'CAP-CREDENTIALS-RESOURCES-COMMISSIONS': {
        parts: ALL_E3_PARTS,
        resourceKinds: ['committee'],
        suggestedCredentialCodes: [],
      },
    },
    defaultNeeds: ['appointments_recalls', 'quotes_invoices', 'double_entry_accounting', 'daily_brief_sweep'],
    detectionCues: ['association', 'oncology', 'hematology', 'society', 'membership dues', 'medical society'],
  },

  hardware_retail: {
    packId: 'hardware_retail',
    packVersion: 1,
    label: 'Hardware & Building Supply',
    complianceMode: 'STANDARD',
    enabledCapabilities: ['CAP-LOT-EXPIRY-UOM', 'CAP-SPLIT-PAYER-AND-DUES'],
    terminology: { contactSingular: 'Customer / Contractor', contactPlural: 'Customers & Contractors', serviceUnit: 'Order / Delivery', resourceUnit: 'Counter / Truck' },
    defaultRequiredCredentials: [],
    defaultCadenceRules: [],
    capabilityOptions: {
      'CAP-LOT-EXPIRY-UOM': lotExpiry(),
      'CAP-SPLIT-PAYER-AND-DUES': { parts: PAYER_SPLIT_ONLY },
    },
    defaultNeeds: ['digital_storefront', 'quotes_invoices', 'fefo_lot_inventory', 'double_entry_accounting', 'daily_brief_sweep'],
    detectionCues: ['hardware', 'lumber', 'building supply', 'plumbing supply', 'tools store'],
  },

  grocery_retail: {
    packId: 'grocery_retail',
    packVersion: 1,
    label: 'Grocery & Perishable Retail',
    complianceMode: 'STANDARD',
    enabledCapabilities: ['CAP-LOT-EXPIRY-UOM'],
    terminology: { contactSingular: 'Shopper', contactPlural: 'Shoppers', serviceUnit: 'Sale / Basket', resourceUnit: 'Register / Lane' },
    defaultRequiredCredentials: [],
    defaultCadenceRules: [],
    capabilityOptions: {
      'CAP-LOT-EXPIRY-UOM': lotExpiry({ defaultWarningDays: 7, defaultCriticalDays: 2 }),
    },
    defaultNeeds: ['digital_storefront', 'quotes_invoices', 'fefo_lot_inventory', 'double_entry_accounting', 'daily_brief_sweep'],
    detectionCues: ['grocery', 'supermarket', 'perishable', 'produce', 'food store'],
  },

  school_academy: {
    packId: 'school_academy',
    packVersion: 1,
    label: 'School & Training Academy',
    complianceMode: 'STANDARD',
    enabledCapabilities: ['CAP-CREDENTIALS-RESOURCES-COMMISSIONS', 'CAP-SPLIT-PAYER-AND-DUES', 'CAP-RECALL-AND-MAINTENANCE-CADENCE'],
    terminology: { contactSingular: 'Family / Student', contactPlural: 'Families & Students', serviceUnit: 'Term / Class', resourceUnit: 'Instructor / Classroom' },
    defaultRequiredCredentials: ['teaching_clearance'],
    defaultCadenceRules: SCHOOL_CADENCE,
    capabilityOptions: {
      'CAP-CREDENTIALS-RESOURCES-COMMISSIONS': {
        parts: ALL_E3_PARTS,
        resourceKinds: ['classroom'],
        suggestedCredentialCodes: ['teaching_clearance'],
      },
      'CAP-SPLIT-PAYER-AND-DUES': { parts: PAYER_SPLIT_ONLY },
      'CAP-RECALL-AND-MAINTENANCE-CADENCE': { cadenceRules: SCHOOL_CADENCE },
    },
    defaultNeeds: ['appointments_recalls', 'quotes_invoices', 'double_entry_accounting', 'daily_brief_sweep'],
    detectionCues: ['school', 'academy', 'tuition', 'students', 'training institute'],
  },

  accounting_practice: {
    packId: 'accounting_practice',
    packVersion: 1,
    label: 'Accounting & Advisory Practice',
    complianceMode: 'STANDARD',
    enabledCapabilities: ['CAP-RECALL-AND-MAINTENANCE-CADENCE', 'CAP-SPLIT-PAYER-AND-DUES'],
    terminology: { contactSingular: 'Client Entity', contactPlural: 'Client Entities', serviceUnit: 'Engagement / Filing', resourceUnit: 'Accountant / Partner' },
    defaultRequiredCredentials: ['chartered_accountant_cert'],
    defaultCadenceRules: ACCOUNTING_CADENCE,
    capabilityOptions: {
      'CAP-RECALL-AND-MAINTENANCE-CADENCE': { cadenceRules: ACCOUNTING_CADENCE },
      'CAP-SPLIT-PAYER-AND-DUES': { parts: PAYER_SPLIT_ONLY },
    },
    defaultNeeds: ['appointments_recalls', 'quotes_invoices', 'double_entry_accounting', 'daily_brief_sweep'],
    detectionCues: ['accounting firm', 'bookkeeping', 'cpa', 'tax advisory', 'audit practice'],
  },

  insurance_brokerage: {
    packId: 'insurance_brokerage',
    packVersion: 1,
    label: 'Insurance Agency & Brokerage',
    complianceMode: 'STANDARD',
    enabledCapabilities: ['CAP-CREDENTIALS-RESOURCES-COMMISSIONS', 'CAP-SPLIT-PAYER-AND-DUES', 'CAP-RECALL-AND-MAINTENANCE-CADENCE'],
    terminology: { contactSingular: 'Policyholder', contactPlural: 'Policyholders', serviceUnit: 'Policy / Claim', resourceUnit: 'Broker / Agent' },
    defaultRequiredCredentials: ['insurance_broker_license'],
    defaultCadenceRules: INSURANCE_CADENCE,
    capabilityOptions: {
      'CAP-CREDENTIALS-RESOURCES-COMMISSIONS': {
        parts: ALL_E3_PARTS,
        resourceKinds: [],
        suggestedCredentialCodes: ['insurance_broker_license'],
      },
      'CAP-SPLIT-PAYER-AND-DUES': { parts: PAYER_SPLIT_ONLY },
      'CAP-RECALL-AND-MAINTENANCE-CADENCE': { cadenceRules: INSURANCE_CADENCE },
    },
    defaultNeeds: ['appointments_recalls', 'quotes_invoices', 'split_payer_billing', 'double_entry_accounting', 'daily_brief_sweep'],
    detectionCues: ['insurance', 'brokerage', 'policyholder', 'underwriting'],
  },
});

export function getIndustryArchetypePack(packId: string): IndustryArchetypePack | null {
  return INDUSTRY_ARCHETYPE_PACKS[packId] ?? null;
}

export function listIndustryArchetypePacks(): IndustryArchetypePack[] {
  return Object.values(INDUSTRY_ARCHETYPE_PACKS);
}
