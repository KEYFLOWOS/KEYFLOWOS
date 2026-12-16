/**
 * B06 / D02 — Deterministic ITE (In-The-Ear) Supplier Order Form Completeness & Non-PHI Gate.
 *
 * Delegates directly to `@keyflow/shared`'s declarative global `validateCustomOrder` engine
 * (`CUSTOM_ORDER_SCHEMAS.custom_acoustic_device`) so there is a single source of truth across
 * all custom-order verticals (`llmCalls: 0`).
 */
import {
  CUSTOM_ORDER_SCHEMAS,
  validateCustomOrder,
} from '@keyflow/shared';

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

export function validateIteSupplierOrderForm(
  form: Partial<IteSupplierOrderForm> & Record<string, unknown>,
): IteOrderValidationResult {
  const result = validateCustomOrder(CUSTOM_ORDER_SCHEMAS.custom_acoustic_device, form);
  return {
    complete: result.complete,
    readyForSupplierSubmission: result.readyForSubmission,
    missingFields: result.missingFields,
    missingApprovals: result.missingApprovals,
    phiViolations: result.phiViolations,
    llmCalls: 0,
  };
}
