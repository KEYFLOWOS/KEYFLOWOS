/**
 * ── S2-E8 Relationship CRM Types ───────────────────────────────────────
 * Engine 8 (CHS + Med Domain + Continental HVAC):
 *   1. Household / Caregiver Co-Decision Links (consent-gated clinical
 *      updates under HEALTHCARE_STRICT)
 *   2. Wholesale / B2B Account Tier Profiles & Integer-Cent Pricing
 *   3. Consent-Gated Inter-Entity Referrals (Med Domain <-> CHS) with
 *      atomic HealthcarePrivacyService consent & kill-switch enforcement
 * ───────────────────────────────────────────────────────────────────────
 */

export type CaregiverRelationshipType =
  | 'SPOUSE'
  | 'ADULT_CHILD'
  | 'CAREGIVER'
  | 'LEGAL_GUARDIAN'
  | 'POWER_OF_ATTORNEY'
  | 'BILLING_SPONSOR';

export type CaregiverLinkStatus = 'ACTIVE' | 'REVOKED';

export type B2bAccountTier =
  | 'RETAIL'
  | 'CONTRACTOR'
  | 'WHOLESALE'
  | 'ENTERPRISE'
  | 'VIP_PARTNER';

export type InterEntityReferralStatus =
  | 'REFERRED'
  | 'ACCEPTED'
  | 'DECLINED'
  | 'COMPLETED';

export interface CaregiverLinkRecord {
  id: string;
  businessId: string;
  primaryContactId: string;
  relatedContactId: string;
  relationshipType: CaregiverRelationshipType;
  canCoDecide: boolean;
  canReceiveClinicalUpdates: boolean;
  canPayInvoices: boolean;
  consentVerifiedId: string | null;
  status: CaregiverLinkStatus;
  revocationReason: string | null;
  revokedAt: string | null;
  revokedBy: string | null;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
}

export interface B2bAccountProfileRecord {
  contactId: string;
  businessId: string;
  tier: B2bAccountTier;
  discountPercent: number;
  creditLimitCents: number;
  paymentTermsDays: number;
  taxExemptRef: string | null;
  updatedAt: string;
  updatedBy: string;
}

export interface B2bPricingEvaluation {
  businessId: string;
  contactId: string;
  tier: B2bAccountTier;
  subtotalCents: number;
  discountPercent: number;
  discountCents: number;
  netTotalCents: number;
  creditLimitCents: number;
  paymentTermsDays: number;
  exceedsCreditLimit: boolean;
  requiresApproval: boolean;
  approvalReasons: string[];
}

export interface InterEntityReferralRecord {
  id: string;
  sourceBusinessId: string;
  subjectContactId: string;
  targetBusinessId: string;
  targetBusinessName: string;
  referralReason: string;
  clinicalSummary: string | null;
  consentVerifiedId: string | null;
  status: InterEntityReferralStatus;
  statusNotes: string | null;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy: string;
}

export interface RelationshipCrmStore {
  version: 1;
  caregiverLinks: CaregiverLinkRecord[];
  b2bProfiles: B2bAccountProfileRecord[];
  referrals: InterEntityReferralRecord[];
}

export interface LinkCaregiverInput {
  primaryContactId: string;
  relatedContactId: string;
  relationshipType: CaregiverRelationshipType;
  canCoDecide: boolean;
  canReceiveClinicalUpdates: boolean;
  canPayInvoices: boolean;
}

export interface UpsertB2bAccountProfileInput {
  contactId: string;
  tier: B2bAccountTier;
  discountPercent: number;
  creditLimitCents: number;
  paymentTermsDays: number;
  taxExemptRef?: string | null;
}

export interface CreateInterEntityReferralInput {
  subjectContactId: string;
  targetBusinessId: string;
  targetBusinessName: string;
  referralReason: string;
  clinicalSummary?: string | null;
}
