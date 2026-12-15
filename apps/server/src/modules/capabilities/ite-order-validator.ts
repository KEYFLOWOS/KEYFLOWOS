/**
 * B06 — Deterministic ITE (In-The-Ear) Supplier Order Form Completeness & Non-PHI Gate
 * (Caribbean Hearing Solutions Proving Ground / Benchmark-001 Workflow #5).
 *
 * Pure deterministic validation (`llmCalls: 0`):
 *  1. Verifies all required non-PHI technical/commercial order parameters are present.
 *  2. Verifies both clinical and commercial sign-off actor IDs are recorded before dispatch.
 *  3. Runs `@keyflow/shared` `scanPayloadForPhi` fail-closed so clinical PHI (audiograms,
 *     diagnoses, DOB, national IDs) never leaks onto supplier order forms.
 */
import { scanForPhiViolation } from '@keyflow/shared';

export type IteEarSide = 'LEFT' | 'RIGHT' | 'BILATERAL';
export type IteShellStyle = 'ITE' | 'ITC' | 'CIC' | 'IIC';

export interface IteSupplierOrderForm {
  orderReference: string;
  supplierId: string;
  earSide: IteEarSide;
  shellStyle: IteShellStyle;
  ventSizeMm: number;
  receiverPowerClass: string;
  colorCode: string;
  impressionScanId: string;
  warrantyMonths: number;
  quotedUnitPriceCents: number;
  clinicalSignoffActorId?: string | null;
  commercialSignoffActorId?: string | null;
  notes?: string;
  [extraKey: string]: unknown;
}

export interface IteOrderValidationResult {
  readonly complete: boolean;
  readonly readyForSupplierSubmission: boolean;
  readonly missingFields: readonly string[];
  readonly missingApprovals: readonly string[];
  readonly phiViolations: readonly string[];
  readonly llmCalls: 0;
}

const VALID_EAR_SIDES: ReadonlySet<string> = new Set(['LEFT', 'RIGHT', 'BILATERAL']);
const VALID_SHELL_STYLES: ReadonlySet<string> = new Set(['ITE', 'ITC', 'CIC', 'IIC']);

export function validateIteSupplierOrderForm(
  form: Partial<IteSupplierOrderForm> & Record<string, unknown>,
): IteOrderValidationResult {
  const missingFields: string[] = [];
  const missingApprovals: string[] = [];

  const nonEmpty = (v: unknown): boolean => typeof v === 'string' && v.trim().length > 0;

  if (!nonEmpty(form.orderReference)) missingFields.push('orderReference');
  if (!nonEmpty(form.supplierId)) missingFields.push('supplierId');
  if (!nonEmpty(form.earSide) || !VALID_EAR_SIDES.has(String(form.earSide))) missingFields.push('earSide');
  if (!nonEmpty(form.shellStyle) || !VALID_SHELL_STYLES.has(String(form.shellStyle))) missingFields.push('shellStyle');
  if (typeof form.ventSizeMm !== 'number' || !Number.isFinite(form.ventSizeMm) || form.ventSizeMm < 0 || form.ventSizeMm > 5) {
    missingFields.push('ventSizeMm');
  }
  if (!nonEmpty(form.receiverPowerClass)) missingFields.push('receiverPowerClass');
  if (!nonEmpty(form.colorCode)) missingFields.push('colorCode');
  if (!nonEmpty(form.impressionScanId)) missingFields.push('impressionScanId');
  if (typeof form.warrantyMonths !== 'number' || !Number.isFinite(form.warrantyMonths) || form.warrantyMonths < 1) {
    missingFields.push('warrantyMonths');
  }
  if (
    typeof form.quotedUnitPriceCents !== 'number' ||
    !Number.isInteger(form.quotedUnitPriceCents) ||
    form.quotedUnitPriceCents <= 0
  ) {
    missingFields.push('quotedUnitPriceCents');
  }

  if (!nonEmpty(form.clinicalSignoffActorId)) missingApprovals.push('clinicalSignoffActorId');
  if (!nonEmpty(form.commercialSignoffActorId)) missingApprovals.push('commercialSignoffActorId');

  const phiScan = scanForPhiViolation(form, 'NON_PHI_PRACTICE');
  const phiViolations = phiScan.violations.map((v) => `${v.path}:${v.reason}`);

  const complete = missingFields.length === 0 && phiViolations.length === 0;
  const readyForSupplierSubmission = complete && missingApprovals.length === 0;

  return {
    complete,
    readyForSupplierSubmission,
    missingFields,
    missingApprovals,
    phiViolations,
    llmCalls: 0,
  };
}
