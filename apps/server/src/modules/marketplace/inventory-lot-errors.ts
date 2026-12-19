import { HttpException, HttpStatus } from '@nestjs/common';
import { LotEngineError, type LotEngineErrorCode } from '@keyflow/shared';

/**
 * ATLAS-E5 (CAP-LOT-EXPIRY-UOM, packet Claude-RSCH-20261217-E5-r2, AC-11): every refusal of the
 * lot and unit routes is a server-defined code, an optional server field name and the fixed text
 * below. No message interpolates a request value (lot number, unit, note, date or id).
 */
export type InventoryLotErrorCode =
  | 'CAPABILITY_NOT_ENABLED'
  | 'CAPABILITY_OFF'
  | 'LOT_NOT_FOUND'
  | 'PRODUCT_NOT_FOUND'
  | 'WAREHOUSE_NOT_FOUND'
  | 'FILTER_INVALID'
  | 'LOT_NUMBER_INVALID'
  | 'UNIT_CODE_INVALID'
  | 'UNIT_LABEL_INVALID'
  | 'UNITS_INVALID'
  | 'UNIT_UNKNOWN'
  | 'UNIT_NOT_WHOLE'
  | 'QUANTITY_INVALID'
  | 'EXPIRY_DATE_INVALID'
  | 'EXPIRY_WINDOWS_INVALID'
  | 'TRACKING_INVALID'
  | 'INVALID_REASON'
  | 'NOTE_INVALID'
  | 'STATUS_INVALID'
  | 'LOT_STATUS_LOCKED'
  | 'INSUFFICIENT_LOT_STOCK'
  | 'LOT_INVARIANT_VIOLATION'
  | 'BASE_UNIT_LOCKED'
  | 'UNIT_IN_USE'
  | 'LOT_TRACKING_LOCKED'
  | 'NON_PHI_BOUNDARY_VIOLATION';

export const INVENTORY_LOT_ERRORS: Readonly<Record<InventoryLotErrorCode, { status: number; message: string }>> = {
  CAPABILITY_NOT_ENABLED: { status: HttpStatus.NOT_FOUND, message: 'Not found.' },
  CAPABILITY_OFF: {
    status: HttpStatus.CONFLICT,
    message: 'Lot and expiry tracking is not switched on for this business.',
  },
  LOT_NOT_FOUND: { status: HttpStatus.NOT_FOUND, message: 'Not found.' },
  PRODUCT_NOT_FOUND: { status: HttpStatus.NOT_FOUND, message: 'Not found.' },
  WAREHOUSE_NOT_FOUND: { status: HttpStatus.NOT_FOUND, message: 'Not found.' },
  FILTER_INVALID: { status: HttpStatus.BAD_REQUEST, message: 'A filter value is not valid.' },
  LOT_NUMBER_INVALID: {
    status: HttpStatus.BAD_REQUEST,
    message: 'A lot number is 1 to 40 letters, digits, dots, slashes, underscores or dashes.',
  },
  UNIT_CODE_INVALID: {
    status: HttpStatus.BAD_REQUEST,
    message: 'A unit code is 1 to 16 lower-case letters, digits or underscores.',
  },
  UNIT_LABEL_INVALID: {
    status: HttpStatus.BAD_REQUEST,
    message: 'A unit label is 1 to 32 letters, digits, spaces, dots, slashes, dashes or brackets.',
  },
  UNITS_INVALID: {
    status: HttpStatus.BAD_REQUEST,
    message: 'Units need distinct codes, whole multiples of at least 1, and exactly one base unit with multiple 1.',
  },
  UNIT_UNKNOWN: { status: HttpStatus.BAD_REQUEST, message: 'The unit is not one of the product units.' },
  UNIT_NOT_WHOLE: { status: HttpStatus.BAD_REQUEST, message: 'The quantity is not a whole number of that unit.' },
  QUANTITY_INVALID: { status: HttpStatus.BAD_REQUEST, message: 'The quantity must be a positive whole number.' },
  EXPIRY_DATE_INVALID: {
    status: HttpStatus.BAD_REQUEST,
    message: 'An expiry date is a calendar date written YYYY-MM-DD between 2000 and 2100.',
  },
  EXPIRY_WINDOWS_INVALID: {
    status: HttpStatus.BAD_REQUEST,
    message: 'Expiry warning and critical days are whole numbers from 0 to 3650, critical not above warning.',
  },
  TRACKING_INVALID: { status: HttpStatus.BAD_REQUEST, message: 'Expiry tracking needs lot tracking.' },
  INVALID_REASON: { status: HttpStatus.BAD_REQUEST, message: 'The reason is not one of the allowed reasons.' },
  NOTE_INVALID: { status: HttpStatus.BAD_REQUEST, message: 'A note is text of at most 500 characters.' },
  STATUS_INVALID: { status: HttpStatus.BAD_REQUEST, message: 'The status is not one that can be set.' },
  LOT_STATUS_LOCKED: { status: HttpStatus.CONFLICT, message: 'The lot status cannot be changed that way.' },
  INSUFFICIENT_LOT_STOCK: { status: HttpStatus.CONFLICT, message: 'The lot does not hold that much free stock.' },
  LOT_INVARIANT_VIOLATION: {
    status: HttpStatus.CONFLICT,
    message: 'The lots and the stock total disagree; nothing was changed.',
  },
  BASE_UNIT_LOCKED: {
    status: HttpStatus.CONFLICT,
    message: 'The base unit cannot change once the product has stock or document lines.',
  },
  UNIT_IN_USE: { status: HttpStatus.CONFLICT, message: 'A unit already used on stock or lines cannot be removed.' },
  LOT_TRACKING_LOCKED: {
    status: HttpStatus.CONFLICT,
    message: 'Lot tracking cannot be switched off while the product has lots with stock.',
  },
  NON_PHI_BOUNDARY_VIOLATION: {
    status: HttpStatus.UNPROCESSABLE_ENTITY,
    message: 'This workspace operates in Non-PHI mode and cannot store clinical content.',
  },
};

export interface InventoryLotErrorBody {
  statusCode: number;
  code: InventoryLotErrorCode;
  message: string;
  field?: string;
  kinds?: string[];
  fields?: string[];
}

export class InventoryLotError extends HttpException {
  readonly code: InventoryLotErrorCode;

  constructor(code: InventoryLotErrorCode, field?: string, extra?: { kinds?: string[]; fields?: string[] }) {
    const spec = INVENTORY_LOT_ERRORS[code];
    const body: InventoryLotErrorBody = {
      statusCode: spec.status,
      code,
      message: spec.message,
      ...(field ? { field } : {}),
      ...(extra?.kinds ? { kinds: extra.kinds } : {}),
      ...(extra?.fields ? { fields: extra.fields } : {}),
    };
    super(body, spec.status);
    this.code = code;
  }
}

const ENGINE_TO_ROUTE: Readonly<Record<LotEngineErrorCode, InventoryLotErrorCode>> = {
  BAD_QUANTITY: 'QUANTITY_INVALID',
  BAD_DATE: 'EXPIRY_DATE_INVALID',
  BAD_STATUS: 'STATUS_INVALID',
  DUPLICATE_LOT: 'LOT_INVARIANT_VIOLATION',
  UNIT_MISMATCH: 'UNITS_INVALID',
  UNIT_UNKNOWN: 'UNIT_UNKNOWN',
  UNIT_NOT_WHOLE: 'UNIT_NOT_WHOLE',
  BAD_UNITS: 'UNITS_INVALID',
  BAD_OPTIONS: 'EXPIRY_WINDOWS_INVALID',
};

/** Re-throws a LotEngineError as its route error (code and server field name only); anything else as is. */
export function rethrowLotEngineError(err: unknown): never {
  if (err instanceof LotEngineError) {
    throw new InventoryLotError(ENGINE_TO_ROUTE[err.code], err.field);
  }
  throw err;
}
