/**
 * CAP-ARCHETYPE-PACKS (LC-D57d / D-388 — Declarative Zero-Code Industry Packs).
 *
 * Pure declarative configuration activating reusable horizontal capability engines
 * without tenant hardcoding or vertical code silos. Every business selects or
 * customizes a pack; core services stay 100% generic.
 */
import type { WorkspaceComplianceMode } from './non-phi-guard';
import type { CadenceRule } from './recall-cadence';

export type ReusableCapabilityId =
  | 'CAP-NON-PHI-GUARD'
  | 'CAP-RECALL-AND-MAINTENANCE-CADENCE'
  | 'CAP-CREDENTIALS-RESOURCES-COMMISSIONS'
  | 'CAP-SPLIT-PAYER-AND-DUES'
  | 'CAP-LOT-EXPIRY-UOM'
  | 'CAP-SERIAL-WARRANTY-DISPATCH';

export interface IndustryArchetypePack {
  packId: string;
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
}

export const INDUSTRY_ARCHETYPE_PACKS: Readonly<Record<string, IndustryArchetypePack>> = Object.freeze({
  medical_distribution: {
    packId: 'medical_distribution',
    label: 'Medical Equipment & Supply Distribution',
    complianceMode: 'NON_PHI_PRACTICE',
    enabledCapabilities: [
      'CAP-NON-PHI-GUARD',
      'CAP-LOT-EXPIRY-UOM',
      'CAP-SERIAL-WARRANTY-DISPATCH',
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
    defaultCadenceRules: [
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
    ],
  },

  audiology_practice_non_phi: {
    packId: 'audiology_practice_non_phi',
    label: 'Audiology & Hearing Device Practice (Non-PHI Operations)',
    complianceMode: 'NON_PHI_PRACTICE',
    enabledCapabilities: [
      'CAP-NON-PHI-GUARD',
      'CAP-SERIAL-WARRANTY-DISPATCH',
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
    defaultCadenceRules: [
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
    ],
  },

  clinic_operations_non_phi: {
    packId: 'clinic_operations_non_phi',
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
    defaultCadenceRules: [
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
    ],
  },

  hvac_field_service: {
    packId: 'hvac_field_service',
    label: 'HVAC & Mechanical Field Service',
    complianceMode: 'STANDARD',
    enabledCapabilities: [
      'CAP-SERIAL-WARRANTY-DISPATCH',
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
    defaultCadenceRules: [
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
    ],
  },

  salon_studio: {
    packId: 'salon_studio',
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
    defaultCadenceRules: [
      {
        ruleId: 'salon_rebook_6w',
        kind: 'CLIENT_REBOOKING',
        label: '6-Week Maintenance Rebooking Reminder',
        intervalDays: 42,
        leadNoticeDays: 7,
      },
    ],
  },

  professional_association: {
    packId: 'professional_association',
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
    defaultCadenceRules: [
      {
        ruleId: 'annual_dues_renewal',
        kind: 'MEMBERSHIP_RENEWAL',
        label: 'Annual Membership Dues Renewal',
        intervalDays: 365,
        leadNoticeDays: 45,
      },
    ],
  },

  hardware_retail: {
    packId: 'hardware_retail',
    label: 'Hardware & Building Supply',
    complianceMode: 'STANDARD',
    enabledCapabilities: ['CAP-LOT-EXPIRY-UOM', 'CAP-SERIAL-WARRANTY-DISPATCH', 'CAP-SPLIT-PAYER-AND-DUES'],
    terminology: { contactSingular: 'Customer / Contractor', contactPlural: 'Customers & Contractors', serviceUnit: 'Order / Delivery', resourceUnit: 'Counter / Truck' },
    defaultRequiredCredentials: [],
    defaultCadenceRules: [],
  },

  grocery_retail: {
    packId: 'grocery_retail',
    label: 'Grocery & Perishable Retail',
    complianceMode: 'STANDARD',
    enabledCapabilities: ['CAP-LOT-EXPIRY-UOM'],
    terminology: { contactSingular: 'Shopper', contactPlural: 'Shoppers', serviceUnit: 'Sale / Basket', resourceUnit: 'Register / Lane' },
    defaultRequiredCredentials: [],
    defaultCadenceRules: [],
  },

  school_academy: {
    packId: 'school_academy',
    label: 'School & Training Academy',
    complianceMode: 'STANDARD',
    enabledCapabilities: ['CAP-CREDENTIALS-RESOURCES-COMMISSIONS', 'CAP-SPLIT-PAYER-AND-DUES', 'CAP-RECALL-AND-MAINTENANCE-CADENCE'],
    terminology: { contactSingular: 'Family / Student', contactPlural: 'Families & Students', serviceUnit: 'Term / Class', resourceUnit: 'Instructor / Classroom' },
    defaultRequiredCredentials: ['teaching_clearance'],
    defaultCadenceRules: [
      { ruleId: 'term_tuition_renewal', kind: 'MEMBERSHIP_RENEWAL', label: 'Term Tuition Enrollment', intervalDays: 120, leadNoticeDays: 21 },
    ],
  },

  accounting_practice: {
    packId: 'accounting_practice',
    label: 'Accounting & Advisory Practice',
    complianceMode: 'STANDARD',
    enabledCapabilities: ['CAP-RECALL-AND-MAINTENANCE-CADENCE', 'CAP-SPLIT-PAYER-AND-DUES'],
    terminology: { contactSingular: 'Client Entity', contactPlural: 'Client Entities', serviceUnit: 'Engagement / Filing', resourceUnit: 'Accountant / Partner' },
    defaultRequiredCredentials: ['chartered_accountant_cert'],
    defaultCadenceRules: [
      { ruleId: 'quarterly_filing_cadence', kind: 'RECALL', label: 'Quarterly Tax & Books Review', intervalDays: 90, leadNoticeDays: 14 },
    ],
  },

  insurance_brokerage: {
    packId: 'insurance_brokerage',
    label: 'Insurance Agency & Brokerage',
    complianceMode: 'STANDARD',
    enabledCapabilities: ['CAP-CREDENTIALS-RESOURCES-COMMISSIONS', 'CAP-SPLIT-PAYER-AND-DUES', 'CAP-RECALL-AND-MAINTENANCE-CADENCE'],
    terminology: { contactSingular: 'Policyholder', contactPlural: 'Policyholders', serviceUnit: 'Policy / Claim', resourceUnit: 'Broker / Agent' },
    defaultRequiredCredentials: ['insurance_broker_license'],
    defaultCadenceRules: [
      { ruleId: 'policy_annual_renewal', kind: 'MEMBERSHIP_RENEWAL', label: 'Annual Policy Renewal Review', intervalDays: 365, leadNoticeDays: 45 },
    ],
  },
});

export function getIndustryArchetypePack(packId: string): IndustryArchetypePack | null {
  return INDUSTRY_ARCHETYPE_PACKS[packId] ?? null;
}

export function listIndustryArchetypePacks(): IndustryArchetypePack[] {
  return Object.values(INDUSTRY_ARCHETYPE_PACKS);
}
