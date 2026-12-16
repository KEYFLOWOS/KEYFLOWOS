/**
 * D02 — Declarative Global Custom-Order Completeness, Multi-Role Approval & Non-PHI Gate
 * (LC-D57 / D-388: Reusable horizontal capability across all industries — zero tenant hardcoding).
 *
 * Generalizes custom-order validation into a declarative schema engine (`llmCalls: 0`):
 *  1. Evaluates typed field rules (`non_empty_string`, `enum`, `number_range`,
 *     `positive_integer_cents`, `boolean_true`) declared on any `CustomOrderSchema`.
 *  2. Enforces multi-role sign-off actor IDs (`requiredApprovals`) before supplier/production release.
 *  3. Runs fail-closed `scanForPhiViolation(payload, schema.complianceMode)` when
 *     `complianceMode === 'NON_PHI_PRACTICE'` so clinical PHI never leaks onto order forms.
 */
import { scanForPhiViolation, type WorkspaceComplianceMode } from './non-phi-guard';

export type CustomOrderFieldRuleType =
  | 'non_empty_string'
  | 'enum'
  | 'number_range'
  | 'positive_integer_cents'
  | 'boolean_true';

export interface CustomOrderFieldSpec {
  readonly key: string;
  readonly label: string;
  readonly type: CustomOrderFieldRuleType;
  readonly allowedValues?: readonly string[];
  readonly min?: number;
  readonly max?: number;
}

export interface CustomOrderApprovalSpec {
  readonly key: string;
  readonly roleLabel: string;
}

export interface CustomOrderSchema {
  readonly schemaId: string;
  readonly title: string;
  readonly industryLabel: string;
  readonly complianceMode: WorkspaceComplianceMode;
  readonly fields: readonly CustomOrderFieldSpec[];
  readonly requiredApprovals: readonly CustomOrderApprovalSpec[];
}

export interface CustomOrderValidationResult {
  readonly schemaId: string;
  readonly complianceMode: WorkspaceComplianceMode;
  readonly complete: boolean;
  readonly readyForSubmission: boolean;
  readonly missingFields: readonly string[];
  readonly missingApprovals: readonly string[];
  readonly phiViolations: readonly string[];
  readonly llmCalls: 0;
}

function freezeSchema(schema: CustomOrderSchema): CustomOrderSchema {
  return Object.freeze({
    ...schema,
    fields: Object.freeze([...schema.fields]),
    requiredApprovals: Object.freeze([...schema.requiredApprovals]),
  });
}

export const CUSTOM_ORDER_SCHEMAS: Readonly<Record<string, CustomOrderSchema>> = Object.freeze({
  custom_acoustic_device: freezeSchema({
    schemaId: 'custom_acoustic_device',
    title: 'Custom Acoustic / ITE Device Supplier Order',
    industryLabel: 'Audiology & Hearing Practices (Non-PHI)',
    complianceMode: 'NON_PHI_PRACTICE',
    fields: [
      { key: 'orderReference', label: 'Order Reference', type: 'non_empty_string' },
      { key: 'supplierId', label: 'Supplier ID', type: 'non_empty_string' },
      { key: 'earSide', label: 'Side', type: 'enum', allowedValues: ['LEFT', 'RIGHT', 'BILATERAL'] },
      { key: 'shellStyle', label: 'Shell Style', type: 'enum', allowedValues: ['ITE', 'ITC', 'CIC', 'IIC'] },
      { key: 'ventSizeMm', label: 'Vent Size (mm)', type: 'number_range', min: 0, max: 5 },
      { key: 'receiverPowerClass', label: 'Receiver Power Class', type: 'non_empty_string' },
      { key: 'colorCode', label: 'Shell Color Code', type: 'non_empty_string' },
      { key: 'impressionScanId', label: '3D Impression Scan ID', type: 'non_empty_string' },
      { key: 'warrantyMonths', label: 'Warranty Months', type: 'number_range', min: 1 },
      { key: 'quotedUnitPriceCents', label: 'Quoted Unit Price (cents)', type: 'positive_integer_cents' },
    ],
    requiredApprovals: [
      { key: 'clinicalSignoffActorId', roleLabel: 'Technical / Clinical Sign-Off' },
      { key: 'commercialSignoffActorId', roleLabel: 'Commercial Sign-Off' },
    ],
  }),

  hvac_fabrication_order: freezeSchema({
    schemaId: 'hvac_fabrication_order',
    title: 'HVAC Custom Ductwork & Mechanical Fabrication Order',
    industryLabel: 'HVAC & Mechanical Field Service',
    complianceMode: 'STANDARD',
    fields: [
      { key: 'orderReference', label: 'Job / Work Order Reference', type: 'non_empty_string' },
      { key: 'supplierId', label: 'Fabricator / Supplier ID', type: 'non_empty_string' },
      { key: 'siteAssetTag', label: 'Site Equipment / Asset Tag', type: 'non_empty_string' },
      { key: 'ductGauge', label: 'Sheet Metal Gauge', type: 'enum', allowedValues: ['16GA', '18GA', '20GA', '22GA', '24GA', '26GA'] },
      { key: 'airflowCfm', label: 'Design Airflow (CFM)', type: 'number_range', min: 50, max: 250000 },
      { key: 'refrigerantClass', label: 'Refrigerant / System Class', type: 'non_empty_string' },
      { key: 'quotedUnitPriceCents', label: 'Quoted Fabrication Cost (cents)', type: 'positive_integer_cents' },
    ],
    requiredApprovals: [
      { key: 'engineeringSignoffActorId', roleLabel: 'Lead Technician / Engineering Sign-Off' },
      { key: 'commercialSignoffActorId', roleLabel: 'Commercial Sign-Off' },
    ],
  }),

  medical_supply_kit: freezeSchema({
    schemaId: 'medical_supply_kit',
    title: 'Medical / Clinical Supply Kit Procurement Order',
    industryLabel: 'Medical Distribution & Clinics (Non-PHI)',
    complianceMode: 'NON_PHI_PRACTICE',
    fields: [
      { key: 'orderReference', label: 'Purchase Order Reference', type: 'non_empty_string' },
      { key: 'supplierId', label: 'Authorized Distributor ID', type: 'non_empty_string' },
      { key: 'kitSkuCode', label: 'Kit SKU / Catalog Code', type: 'non_empty_string' },
      { key: 'quantityUnits', label: 'Order Quantity', type: 'number_range', min: 1, max: 100000 },
      { key: 'minShelfLifeDays', label: 'Minimum Remaining Shelf Life (days)', type: 'number_range', min: 30, max: 3650 },
      { key: 'storageBand', label: 'Storage Temperature Band', type: 'enum', allowedValues: ['AMBIENT', 'REFRIGERATED_2_8C', 'FROZEN'] },
      { key: 'quotedUnitPriceCents', label: 'Unit Price (cents)', type: 'positive_integer_cents' },
    ],
    requiredApprovals: [
      { key: 'qualitySignoffActorId', roleLabel: 'Quality / Regulatory Sign-Off' },
      { key: 'commercialSignoffActorId', roleLabel: 'Procurement Sign-Off' },
    ],
  }),

  bespoke_retail_order: freezeSchema({
    schemaId: 'bespoke_retail_order',
    title: 'Bespoke Fabrication / Custom Retail Order',
    industryLabel: 'Hardware, Furniture & Custom Retail',
    complianceMode: 'STANDARD',
    fields: [
      { key: 'orderReference', label: 'Order Reference', type: 'non_empty_string' },
      { key: 'supplierId', label: 'Workshop / Supplier ID', type: 'non_empty_string' },
      { key: 'materialSpec', label: 'Material Specification', type: 'non_empty_string' },
      { key: 'dimensionsSpec', label: 'Verified Dimensions', type: 'non_empty_string' },
      { key: 'finishCode', label: 'Finish / Color Code', type: 'non_empty_string' },
      { key: 'depositCollected', label: 'Customer Deposit Confirmed', type: 'boolean_true' },
      { key: 'quotedUnitPriceCents', label: 'Quoted Price (cents)', type: 'positive_integer_cents' },
    ],
    requiredApprovals: [
      { key: 'customerSignoffActorId', roleLabel: 'Customer Spec Sign-Off' },
      { key: 'commercialSignoffActorId', roleLabel: 'Manager Sign-Off' },
    ],
  }),

  catering_print_batch: freezeSchema({
    schemaId: 'catering_print_batch',
    title: 'Custom Print Run / Event Catering Production Order',
    industryLabel: 'Events, Catering & Print Production',
    complianceMode: 'STANDARD',
    fields: [
      { key: 'orderReference', label: 'Batch Reference', type: 'non_empty_string' },
      { key: 'supplierId', label: 'Kitchen / Print Vendor ID', type: 'non_empty_string' },
      { key: 'batchQuantity', label: 'Headcount / Print Run Quantity', type: 'number_range', min: 1, max: 1000000 },
      { key: 'deliveryWindowIso', label: 'Delivery Window', type: 'non_empty_string' },
      { key: 'proofApproved', label: 'Final Proof / Menu Confirmed', type: 'boolean_true' },
      { key: 'quotedUnitPriceCents', label: 'Quoted Batch Price (cents)', type: 'positive_integer_cents' },
    ],
    requiredApprovals: [
      { key: 'productionSignoffActorId', roleLabel: 'Production Lead Sign-Off' },
      { key: 'commercialSignoffActorId', roleLabel: 'Client / Commercial Sign-Off' },
    ],
  }),
});

export function listCustomOrderSchemas(): readonly CustomOrderSchema[] {
  return Object.values(CUSTOM_ORDER_SCHEMAS);
}

export function getCustomOrderSchema(schemaId: string): CustomOrderSchema | null {
  return Object.prototype.hasOwnProperty.call(CUSTOM_ORDER_SCHEMAS, schemaId)
    ? CUSTOM_ORDER_SCHEMAS[schemaId]
    : null;
}

function isFieldValid(spec: CustomOrderFieldSpec, value: unknown): boolean {
  switch (spec.type) {
    case 'non_empty_string':
      return typeof value === 'string' && value.trim().length > 0;
    case 'enum':
      return (
        typeof value === 'string' &&
        value.trim().length > 0 &&
        Array.isArray(spec.allowedValues) &&
        spec.allowedValues.includes(value)
      );
    case 'number_range': {
      if (typeof value !== 'number' || !Number.isFinite(value)) return false;
      if (typeof spec.min === 'number' && value < spec.min) return false;
      if (typeof spec.max === 'number' && value > spec.max) return false;
      return true;
    }
    case 'positive_integer_cents':
      return typeof value === 'number' && Number.isInteger(value) && value > 0;
    case 'boolean_true':
      return value === true;
    default:
      return false;
  }
}

export function validateCustomOrder(
  schema: CustomOrderSchema,
  payload: Record<string, unknown>,
): CustomOrderValidationResult {
  const missingFields: string[] = [];
  const missingApprovals: string[] = [];

  for (const field of schema.fields) {
    if (!isFieldValid(field, payload[field.key])) {
      missingFields.push(field.key);
    }
  }

  for (const approval of schema.requiredApprovals) {
    const actor = payload[approval.key];
    if (typeof actor !== 'string' || actor.trim().length === 0) {
      missingApprovals.push(approval.key);
    }
  }

  const phiViolations: string[] =
    schema.complianceMode === 'NON_PHI_PRACTICE'
      ? scanForPhiViolation(payload, 'NON_PHI_PRACTICE').violations.map((v) => `${v.path}:${v.reason}`)
      : [];

  const complete = missingFields.length === 0 && phiViolations.length === 0;
  const readyForSubmission = complete && missingApprovals.length === 0;

  return {
    schemaId: schema.schemaId,
    complianceMode: schema.complianceMode,
    complete,
    readyForSubmission,
    missingFields,
    missingApprovals,
    phiViolations,
    llmCalls: 0,
  };
}
