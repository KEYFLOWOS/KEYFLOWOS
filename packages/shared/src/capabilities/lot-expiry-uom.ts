/**
 * CAP-LOT-EXPIRY-UOM (LC-D57d / D-388 — Reusable FEFO Batch/Lot, Expiry & UOM Engine).
 *
 * Pure zero-dependency deterministic inventory intelligence reusable across
 * medical supply distribution, hearing-aid consumables, HVAC parts/refrigerants,
 * salon retail/backbar, hardware stores, and grocery/perishables.
 */

export interface InventoryLotRecord {
  lotId: string;
  sku: string;
  lotNumber: string;
  quantityAvailable: number;
  unit: string;
  /** ISO-8601 date string or Date; null/undefined means non-expiring lot. */
  expiresAt?: string | Date | null;
  receivedAt?: string | Date | null;
}

export interface LotAllocationLine {
  lotId: string;
  lotNumber: string;
  quantityAllocated: number;
  unit: string;
  expiresAt: string | null;
}

export interface FefoAllocationResult {
  sku: string;
  requestedQty: number;
  allocatedQty: number;
  shortfallQty: number;
  fulfilled: boolean;
  allocations: LotAllocationLine[];
  skippedExpiredLotIds: string[];
}

export type LotExpirySeverity = 'EXPIRED' | 'CRITICAL' | 'WARNING';

export interface LotExpiryAlert {
  lotId: string;
  sku: string;
  lotNumber: string;
  quantityAvailable: number;
  unit: string;
  expiresAt: string;
  daysUntilExpiry: number;
  severity: LotExpirySeverity;
}

export interface UomConversionRule {
  fromUnit: string;
  toUnit: string;
  /** Multiply `fromUnit` quantity by `factor` to obtain `toUnit` quantity (must be > 0). */
  factor: number;
}

export interface UomConversionResult {
  fromUnit: string;
  toUnit: string;
  inputQty: number;
  convertedQty: number;
  factor: number;
  path: string[];
}

function toTimestamp(d?: string | Date | null): number | null {
  if (d === null || d === undefined) return null;
  const ms = d instanceof Date ? d.getTime() : Date.parse(d);
  return Number.isFinite(ms) ? ms : null;
}

function toIsoOrNull(d?: string | Date | null): string | null {
  const ms = toTimestamp(d);
  return ms === null ? null : new Date(ms).toISOString();
}

/**
 * Deterministic First-Expired-First-Out (FEFO) lot allocation.
 *
 * - Never allocates from expired lots (`expiresAt <= asOf`).
 * - Allocates expiring lots in ascending `expiresAt` order first, then
 *   non-expiring lots in ascending `receivedAt` (FIFO), with lexicographic
 *   `lotNumber` / `lotId` tie-break for 100% determinism.
 */
export function allocateLotsFefo(
  lots: readonly InventoryLotRecord[],
  sku: string,
  requestedQty: number,
  asOf: Date = new Date(),
): FefoAllocationResult {
  if (!Number.isFinite(requestedQty) || requestedQty < 0) {
    throw new Error('requestedQty must be a finite non-negative number');
  }
  const nowMs = asOf.getTime();
  const skippedExpiredLotIds: string[] = [];
  const eligible: Array<{
    lot: InventoryLotRecord;
    expMs: number | null;
    recMs: number;
  }> = [];

  for (const lot of lots) {
    if (lot.sku !== sku || lot.quantityAvailable <= 0) continue;
    const expMs = toTimestamp(lot.expiresAt);
    if (expMs !== null && expMs <= nowMs) {
      skippedExpiredLotIds.push(lot.lotId);
      continue;
    }
    const recMs = toTimestamp(lot.receivedAt) ?? 0;
    eligible.push({ lot, expMs, recMs });
  }

  eligible.sort((a, b) => {
    // Expiring lots always precede non-expiring lots.
    if (a.expMs !== null && b.expMs === null) return -1;
    if (a.expMs === null && b.expMs !== null) return 1;
    if (a.expMs !== null && b.expMs !== null && a.expMs !== b.expMs) {
      return a.expMs - b.expMs;
    }
    if (a.recMs !== b.recMs) return a.recMs - b.recMs;
    const ln = a.lot.lotNumber.localeCompare(b.lot.lotNumber);
    if (ln !== 0) return ln;
    return a.lot.lotId.localeCompare(b.lot.lotId);
  });

  let remaining = requestedQty;
  const allocations: LotAllocationLine[] = [];

  for (const { lot } of eligible) {
    if (remaining <= 0) break;
    const take = Math.min(lot.quantityAvailable, remaining);
    if (take > 0) {
      allocations.push({
        lotId: lot.lotId,
        lotNumber: lot.lotNumber,
        quantityAllocated: Number(take.toFixed(6)),
        unit: lot.unit,
        expiresAt: toIsoOrNull(lot.expiresAt),
      });
      remaining = Number((remaining - take).toFixed(6));
    }
  }

  const allocatedQty = Number((requestedQty - remaining).toFixed(6));
  const shortfallQty = Math.max(0, Number(remaining.toFixed(6)));
  skippedExpiredLotIds.sort();

  return {
    sku,
    requestedQty,
    allocatedQty,
    shortfallQty,
    fulfilled: shortfallQty === 0,
    allocations,
    skippedExpiredLotIds,
  };
}

/**
 * Scan all in-stock lots and emit deterministic expiry alerts sorted by urgency.
 */
export function scanLotExpiryAlerts(
  lots: readonly InventoryLotRecord[],
  asOf: Date = new Date(),
  options: { warningDays?: number; criticalDays?: number } = {},
): LotExpiryAlert[] {
  const warningDays = options.warningDays ?? 60;
  const criticalDays = options.criticalDays ?? 14;
  const nowMs = asOf.getTime();
  const alerts: LotExpiryAlert[] = [];

  for (const lot of lots) {
    if (lot.quantityAvailable <= 0) continue;
    const expMs = toTimestamp(lot.expiresAt);
    if (expMs === null) continue;
    const daysUntilExpiry = Math.floor((expMs - nowMs) / 86_400_000);
    let severity: LotExpirySeverity | null = null;
    if (daysUntilExpiry <= 0) severity = 'EXPIRED';
    else if (daysUntilExpiry <= criticalDays) severity = 'CRITICAL';
    else if (daysUntilExpiry <= warningDays) severity = 'WARNING';

    if (severity) {
      alerts.push({
        lotId: lot.lotId,
        sku: lot.sku,
        lotNumber: lot.lotNumber,
        quantityAvailable: lot.quantityAvailable,
        unit: lot.unit,
        expiresAt: new Date(expMs).toISOString(),
        daysUntilExpiry,
        severity,
      });
    }
  }

  alerts.sort((a, b) => {
    if (a.daysUntilExpiry !== b.daysUntilExpiry) return a.daysUntilExpiry - b.daysUntilExpiry;
    return a.lotId.localeCompare(b.lotId);
  });

  return alerts;
}

/**
 * Deterministic multi-hop unit-of-measure conversion via BFS over an undirected
 * conversion graph (automatically derives inverse edges `toUnit -> fromUnit`).
 */
export function convertUom(
  quantity: number,
  fromUnit: string,
  toUnit: string,
  rules: readonly UomConversionRule[],
): UomConversionResult {
  if (!Number.isFinite(quantity)) {
    throw new Error('quantity must be a finite number');
  }
  const src = fromUnit.trim().toLowerCase();
  const dst = toUnit.trim().toLowerCase();
  if (!src || !dst) {
    throw new Error('fromUnit and toUnit must be non-empty');
  }
  if (src === dst) {
    return {
      fromUnit: src,
      toUnit: dst,
      inputQty: quantity,
      convertedQty: quantity,
      factor: 1,
      path: [src],
    };
  }

  const adj = new Map<string, Array<{ next: string; factor: number }>>();
  const addEdge = (u: string, v: string, f: number) => {
    if (!adj.has(u)) adj.set(u, []);
    adj.get(u)!.push({ next: v, factor: f });
  };

  for (const r of rules) {
    if (!Number.isFinite(r.factor) || r.factor <= 0) {
      throw new Error(`Invalid UOM conversion factor (${r.factor}) for ${r.fromUnit} -> ${r.toUnit}`);
    }
    const u = r.fromUnit.trim().toLowerCase();
    const v = r.toUnit.trim().toLowerCase();
    addEdge(u, v, r.factor);
    addEdge(v, u, 1 / r.factor);
  }

  for (const list of adj.values()) {
    list.sort((a, b) => a.next.localeCompare(b.next));
  }

  const visited = new Set<string>([src]);
  const queue: Array<{ node: string; factor: number; path: string[] }> = [
    { node: src, factor: 1, path: [src] },
  ];

  while (queue.length > 0) {
    const cur = queue.shift()!;
    const neighbors = adj.get(cur.node) ?? [];
    for (const edge of neighbors) {
      if (visited.has(edge.next)) continue;
      const nextFactor = cur.factor * edge.factor;
      const nextPath = [...cur.path, edge.next];
      if (edge.next === dst) {
        return {
          fromUnit: src,
          toUnit: dst,
          inputQty: quantity,
          convertedQty: Number((quantity * nextFactor).toFixed(6)),
          factor: Number(nextFactor.toFixed(9)),
          path: nextPath,
        };
      }
      visited.add(edge.next);
      queue.push({ node: edge.next, factor: nextFactor, path: nextPath });
    }
  }

  throw new Error(`No UOM conversion path found from "${src}" to "${dst}"`);
}

/* -------------------------------------------------------------------------- */
/* ATLAS-E5 (packet Claude-RSCH-20261217-E5-r2, owner ruling LC-D63d):        */
/* integer, date-exact lot engine for real stock lots (InventoryLot rows).    */
/*                                                                            */
/* Built to the packet's recommended answers: Q1 = A (whole numbers of a      */
/* per-product base unit; every other unit an exact integer multiple),        */
/* Q2 = A (expired stock refused by default; the engine still offers          */
/* expiredPolicy OVERRIDABLE), Q4 = A (a lot with expiresOn D is sellable     */
/* through the end of D in the business time zone, expired from D+1).        */
/*                                                                            */
/* The functions above (allocateLotsFefo, scanLotExpiryAlerts, convertUom)    */
/* still serve the reusable-capabilities routes the packet retires (AC-16);   */
/* they are removed with those routes, not here.                              */
/*                                                                            */
/* No error message here contains caller input (AC-3, AC-11): errors carry a  */
/* code and, where useful, a server field name.                               */
/* -------------------------------------------------------------------------- */

export type LotEngineErrorCode =
  | 'BAD_QUANTITY'
  | 'BAD_DATE'
  | 'BAD_STATUS'
  | 'DUPLICATE_LOT'
  | 'UNIT_MISMATCH'
  | 'UNIT_UNKNOWN'
  | 'UNIT_NOT_WHOLE'
  | 'BAD_UNITS'
  | 'BAD_OPTIONS';

/** Fixed text per code. Never built from input. */
export const LOT_ENGINE_ERROR_TEXT: Readonly<Record<LotEngineErrorCode, string>> = {
  BAD_QUANTITY: 'A quantity must be a whole, non-negative number of base units.',
  BAD_DATE: 'A date must be a valid calendar date written YYYY-MM-DD.',
  BAD_STATUS: 'A lot status is not one of the known statuses.',
  DUPLICATE_LOT: 'The same lot appears more than once.',
  UNIT_MISMATCH: 'The units given do not describe one base unit.',
  UNIT_UNKNOWN: 'The unit is not one of the product units.',
  UNIT_NOT_WHOLE: 'The quantity is not a whole number of that unit.',
  BAD_UNITS: 'The product units are not valid.',
  BAD_OPTIONS: 'The options are not valid.',
};

export class LotEngineError extends Error {
  readonly code: LotEngineErrorCode;
  /** A server-defined field name (never caller text). */
  readonly field?: string;

  constructor(code: LotEngineErrorCode, field?: string) {
    super(LOT_ENGINE_ERROR_TEXT[code]);
    this.name = 'LotEngineError';
    this.code = code;
    if (field !== undefined) this.field = field;
  }
}

export type StockLotStatus = 'AVAILABLE' | 'QUARANTINED' | 'RECALLED' | 'WRITTEN_OFF' | 'DEPLETED';

export const STOCK_LOT_STATUSES: readonly StockLotStatus[] = [
  'AVAILABLE',
  'QUARANTINED',
  'RECALLED',
  'WRITTEN_OFF',
  'DEPLETED',
];

/** Default time zone of a business (packages/db/prisma/schema.prisma Business.timezone @default). */
export const DEFAULT_BUSINESS_TIME_ZONE = 'America/Port_of_Spain';

/** Default expiry windows when neither the product nor the pack sets one (packet spec.dataModel.packOptions). */
export const DEFAULT_EXPIRY_WARNING_DAYS = 60;
export const DEFAULT_EXPIRY_CRITICAL_DAYS = 14;

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MIN_EXPIRY_DAY = Date.UTC(2000, 0, 1) / 86_400_000;
const MAX_EXPIRY_DAY = Date.UTC(2100, 11, 31) / 86_400_000;
const MAX_WINDOW_DAYS = 3650;

/** Whole days since 1970-01-01 of a YYYY-MM-DD calendar date, or null when it is not one. */
function isoDateToDay(value: unknown): number | null {
  if (typeof value !== 'string') return null;
  const m = ISO_DATE_RE.exec(value);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const ms = Date.UTC(y, mo - 1, d);
  const back = new Date(ms);
  if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d) return null;
  return ms / 86_400_000;
}

/** True when `value` is a calendar date YYYY-MM-DD within 2000-01-01..2100-12-31 (spec.validation expiresOn). */
export function isValidExpiryDate(value: unknown): value is string {
  const day = isoDateToDay(value);
  return day !== null && day >= MIN_EXPIRY_DAY && day <= MAX_EXPIRY_DAY;
}

/** Whole days from `fromDate` to `toDate` (both YYYY-MM-DD); negative when `toDate` is earlier. */
export function daysBetweenDates(fromDate: string, toDate: string): number {
  const a = isoDateToDay(fromDate);
  const b = isoDateToDay(toDate);
  if (a === null || b === null) throw new LotEngineError('BAD_DATE');
  return b - a;
}

/**
 * The calendar date (YYYY-MM-DD) that `now` falls on in `timeZone`, by the
 * platform Intl API (no library). An unknown time zone is BAD_OPTIONS.
 */
export function businessLocalDate(now: Date, timeZone: string): string {
  if (!(now instanceof Date) || !Number.isFinite(now.getTime())) throw new LotEngineError('BAD_DATE');
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(now);
  } catch {
    throw new LotEngineError('BAD_OPTIONS', 'timeZone');
  }
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  const out = `${get('year')}-${get('month')}-${get('day')}`;
  if (isoDateToDay(out) === null) throw new LotEngineError('BAD_OPTIONS', 'timeZone');
  return out;
}

/** A stored lot as the engine sees it. Quantities are whole base units. */
export interface StockLot {
  id: string;
  /** Normalised lot number (see normalizeLotNumberKey); used as a tie-break only. */
  lotNumberKey: string;
  /** YYYY-MM-DD, or null for a lot that does not expire. */
  expiresOn: string | null;
  /** When the lot was received (ISO date-time or Date). */
  receivedAt: string | Date;
  quantity: number;
  reserved?: number;
  status: StockLotStatus;
}

export type StockLotSkipReason = 'EXPIRED' | 'SHORT_DATED' | 'NOT_AVAILABLE';

export interface StockFefoOptions {
  /** The business-local date the sale happens on (businessLocalDate). */
  asOfDate: string;
  /** A lot must have at least this many days left to be sellable (default 0). */
  minRemainingShelfLifeDays?: number;
  /** REFUSE (default, Q2 = A): expired lots are skipped. OVERRIDABLE: listed in overridableExpired. */
  expiredPolicy?: 'REFUSE' | 'OVERRIDABLE';
  /** Under OVERRIDABLE only: expired lots the caller (an owner override) may take. */
  allowExpiredLotIds?: readonly string[];
}

export interface StockLotAllocation {
  lotId: string;
  quantity: number;
}

export interface StockFefoResult {
  requested: number;
  allocated: number;
  shortfall: number;
  fulfilled: boolean;
  allocations: StockLotAllocation[];
  skipped: Array<{ lotId: string; reason: StockLotSkipReason }>;
  overridableExpired: string[];
}

function assertWholeQuantity(value: unknown, field: string): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    throw new LotEngineError('BAD_QUANTITY', field);
  }
  return value;
}

function receivedAtMs(value: unknown): number {
  const ms = value instanceof Date ? value.getTime() : typeof value === 'string' ? Date.parse(value) : Number.NaN;
  if (!Number.isFinite(ms)) throw new LotEngineError('BAD_DATE', 'receivedAt');
  return ms;
}

interface CheckedLot {
  lot: StockLot;
  expDay: number | null;
  recMs: number;
  available: number;
}

function checkLots(lots: readonly StockLot[]): CheckedLot[] {
  const seen = new Set<string>();
  const out: CheckedLot[] = [];
  for (const lot of lots) {
    if (!lot || typeof lot.id !== 'string' || lot.id.length === 0) throw new LotEngineError('BAD_OPTIONS', 'id');
    if (seen.has(lot.id)) throw new LotEngineError('DUPLICATE_LOT', 'id');
    seen.add(lot.id);
    const quantity = assertWholeQuantity(lot.quantity, 'quantity');
    const reserved = assertWholeQuantity(lot.reserved ?? 0, 'reserved');
    if (reserved > quantity) throw new LotEngineError('BAD_QUANTITY', 'reserved');
    if (!STOCK_LOT_STATUSES.includes(lot.status)) throw new LotEngineError('BAD_STATUS', 'status');
    let expDay: number | null = null;
    if (lot.expiresOn !== null && lot.expiresOn !== undefined) {
      if (!isValidExpiryDate(lot.expiresOn)) throw new LotEngineError('BAD_DATE', 'expiresOn');
      expDay = isoDateToDay(lot.expiresOn);
    }
    out.push({ lot, expDay, recMs: receivedAtMs(lot.receivedAt), available: quantity - reserved });
  }
  return out;
}

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** FEFO order: expiresOn ascending (non-expiring last), then receivedAt, lotNumberKey, id. */
function compareFefo(a: CheckedLot, b: CheckedLot): number {
  if (a.expDay !== null && b.expDay === null) return -1;
  if (a.expDay === null && b.expDay !== null) return 1;
  if (a.expDay !== null && b.expDay !== null && a.expDay !== b.expDay) return a.expDay - b.expDay;
  if (a.recMs !== b.recMs) return a.recMs - b.recMs;
  const k = compareText(a.lot.lotNumberKey ?? '', b.lot.lotNumberKey ?? '');
  if (k !== 0) return k;
  return compareText(a.lot.id, b.lot.id);
}

/**
 * First-expired-first-out allocation over stored lots, integer arithmetic only.
 *
 * Sellable: status AVAILABLE and (expiresOn null, or expiresOn >= asOfDate +
 * minRemainingShelfLifeDays). A lot whose expiresOn is before asOfDate is
 * EXPIRED; one that is not expired but inside the minimum shelf life is
 * SHORT_DATED; any other status is NOT_AVAILABLE. Lots with nothing available
 * (quantity - reserved = 0) are passed over silently.
 */
export function allocateStockLotsFefo(
  lots: readonly StockLot[],
  requestBase: number,
  options: StockFefoOptions,
): StockFefoResult {
  const requested = assertWholeQuantity(requestBase, 'quantity');
  const asOfDay = isoDateToDay(options?.asOfDate);
  if (asOfDay === null) throw new LotEngineError('BAD_DATE', 'asOfDate');
  const minDays = options.minRemainingShelfLifeDays ?? 0;
  if (!Number.isSafeInteger(minDays) || minDays < 0 || minDays > MAX_WINDOW_DAYS) {
    throw new LotEngineError('BAD_OPTIONS', 'minRemainingShelfLifeDays');
  }
  const policy = options.expiredPolicy ?? 'REFUSE';
  if (policy !== 'REFUSE' && policy !== 'OVERRIDABLE') throw new LotEngineError('BAD_OPTIONS', 'expiredPolicy');
  const allowExpired = new Set(policy === 'OVERRIDABLE' ? options.allowExpiredLotIds ?? [] : []);

  const checked = checkLots(lots);
  const eligible: CheckedLot[] = [];
  const skipped: StockFefoResult['skipped'] = [];
  const overridableExpired: string[] = [];

  for (const c of checked) {
    if (c.lot.status !== 'AVAILABLE') {
      if (c.available > 0) skipped.push({ lotId: c.lot.id, reason: 'NOT_AVAILABLE' });
      continue;
    }
    if (c.available <= 0) continue;
    if (c.expDay !== null && c.expDay < asOfDay) {
      if (policy === 'OVERRIDABLE') {
        overridableExpired.push(c.lot.id);
        if (allowExpired.has(c.lot.id)) eligible.push(c);
        continue;
      }
      skipped.push({ lotId: c.lot.id, reason: 'EXPIRED' });
      continue;
    }
    if (c.expDay !== null && c.expDay < asOfDay + minDays) {
      skipped.push({ lotId: c.lot.id, reason: 'SHORT_DATED' });
      continue;
    }
    eligible.push(c);
  }

  eligible.sort(compareFefo);

  let remaining = requested;
  const allocations: StockLotAllocation[] = [];
  for (const c of eligible) {
    if (remaining === 0) break;
    const take = Math.min(c.available, remaining);
    allocations.push({ lotId: c.lot.id, quantity: take });
    remaining -= take;
  }

  skipped.sort((a, b) => compareText(a.lotId, b.lotId));
  overridableExpired.sort(compareText);
  return {
    requested,
    allocated: requested - remaining,
    shortfall: remaining,
    fulfilled: remaining === 0,
    allocations,
    skipped,
    overridableExpired,
  };
}

export type StockLotSeverity = 'EXPIRED' | 'CRITICAL' | 'WARNING' | 'OK';

function checkWindows(warningDays: unknown, criticalDays: unknown): { warning: number; critical: number } {
  const warning = warningDays ?? DEFAULT_EXPIRY_WARNING_DAYS;
  const critical = criticalDays ?? DEFAULT_EXPIRY_CRITICAL_DAYS;
  if (typeof warning !== 'number' || !Number.isSafeInteger(warning) || warning < 0 || warning > MAX_WINDOW_DAYS) {
    throw new LotEngineError('BAD_OPTIONS', 'warningDays');
  }
  if (typeof critical !== 'number' || !Number.isSafeInteger(critical) || critical < 0 || critical > warning) {
    throw new LotEngineError('BAD_OPTIONS', 'criticalDays');
  }
  return { warning, critical };
}

/**
 * Severity of one expiry date on a business date, by the same rule the
 * allocator uses: daysLeft = expiresOn - asOfDate; EXPIRED below 0, CRITICAL
 * 0..critical, WARNING critical+1..warning, OK beyond. Null for no expiry.
 */
export function stockLotExpirySeverity(
  expiresOn: string | null,
  asOfDate: string,
  windows: { warningDays?: number | null; criticalDays?: number | null } = {},
): { daysLeft: number; severity: StockLotSeverity } | null {
  const { warning, critical } = checkWindows(windows.warningDays, windows.criticalDays);
  if (isoDateToDay(asOfDate) === null) throw new LotEngineError('BAD_DATE', 'asOfDate');
  if (expiresOn === null || expiresOn === undefined) return null;
  if (!isValidExpiryDate(expiresOn)) throw new LotEngineError('BAD_DATE', 'expiresOn');
  const daysLeft = daysBetweenDates(asOfDate, expiresOn);
  const severity: StockLotSeverity =
    daysLeft < 0 ? 'EXPIRED' : daysLeft <= critical ? 'CRITICAL' : daysLeft <= warning ? 'WARNING' : 'OK';
  return { daysLeft, severity };
}

export interface StockLotExpiryAlert {
  lotId: string;
  expiresOn: string;
  daysLeft: number;
  severity: Exclude<StockLotSeverity, 'OK'>;
}

/**
 * Expiry alerts for AVAILABLE lots with stock on hand, sorted by days left
 * then id. Refuses criticalDays > warningDays (BAD_OPTIONS).
 */
export function scanStockLotExpiry(
  lots: readonly StockLot[],
  options: { asOfDate: string; warningDays?: number; criticalDays?: number },
): StockLotExpiryAlert[] {
  checkWindows(options?.warningDays, options?.criticalDays);
  if (isoDateToDay(options.asOfDate) === null) throw new LotEngineError('BAD_DATE', 'asOfDate');
  const alerts: StockLotExpiryAlert[] = [];
  for (const c of checkLots(lots)) {
    if (c.lot.status !== 'AVAILABLE' || c.lot.quantity <= 0 || c.lot.expiresOn === null) continue;
    const s = stockLotExpirySeverity(c.lot.expiresOn, options.asOfDate, options);
    if (!s || s.severity === 'OK') continue;
    alerts.push({ lotId: c.lot.id, expiresOn: c.lot.expiresOn, daysLeft: s.daysLeft, severity: s.severity });
  }
  alerts.sort((a, b) => (a.daysLeft !== b.daysLeft ? a.daysLeft - b.daysLeft : compareText(a.lotId, b.lotId)));
  return alerts;
}

/* ----------------------------- units (Q1 = A) ----------------------------- */

/** Unit codes offered by the server (spec.dataModel.ProductUnit); a business may add codes matching UNIT_CODE_PATTERN. */
export const STANDARD_UNIT_CODES: readonly string[] = [
  'each', 'pair', 'pack', 'box', 'case', 'carton', 'roll', 'drum', 'bag', 'g', 'kg', 'ml', 'l', 'cm', 'm',
];

export const UNIT_CODE_PATTERN = /^[a-z0-9_]{1,16}$/;
export const UNIT_LABEL_PATTERN = /^[A-Za-z0-9 ./()-]{1,32}$/;
export const LOT_NUMBER_PATTERN = /^[A-Za-z0-9./_-]{1,40}$/;

export function isValidUnitCode(value: unknown): value is string {
  return typeof value === 'string' && UNIT_CODE_PATTERN.test(value);
}

export function isValidUnitLabel(value: unknown): value is string {
  return typeof value === 'string' && UNIT_LABEL_PATTERN.test(value) && value.trim().length > 0;
}

export function isValidLotNumber(value: unknown): value is string {
  return typeof value === 'string' && LOT_NUMBER_PATTERN.test(value);
}

/** Upper-cased, trimmed, inner spaces collapsed (spec.dataModel.InventoryLot.lotNumberKey). */
export function normalizeLotNumberKey(lotNumber: string): string {
  return lotNumber.trim().replace(/\s+/g, ' ').toUpperCase();
}

/** One unit of a product: `baseMultiple` base units make one of it. */
export interface ProductUnitDef {
  code: string;
  baseMultiple: number;
}

/**
 * Checks a product's unit list: every code valid and distinct, every multiple
 * a safe whole number >= 1, exactly one unit with multiple 1 and it is the
 * base unit. Throws BAD_UNITS / UNIT_MISMATCH with a server field name.
 */
export function assertProductUnits(baseUnitCode: string, units: readonly ProductUnitDef[]): void {
  if (!isValidUnitCode(baseUnitCode)) throw new LotEngineError('BAD_UNITS', 'baseUnitCode');
  if (!Array.isArray(units) || units.length === 0) throw new LotEngineError('BAD_UNITS', 'units');
  const codes = new Set<string>();
  let baseCount = 0;
  for (const u of units) {
    if (!u || !isValidUnitCode(u.code)) throw new LotEngineError('BAD_UNITS', 'code');
    if (codes.has(u.code)) throw new LotEngineError('BAD_UNITS', 'code');
    codes.add(u.code);
    if (typeof u.baseMultiple !== 'number' || !Number.isSafeInteger(u.baseMultiple) || u.baseMultiple < 1) {
      throw new LotEngineError('BAD_UNITS', 'baseMultiple');
    }
    if (u.baseMultiple === 1) {
      baseCount += 1;
      if (u.code !== baseUnitCode) throw new LotEngineError('UNIT_MISMATCH', 'baseMultiple');
    }
  }
  if (baseCount !== 1 || !codes.has(baseUnitCode)) throw new LotEngineError('UNIT_MISMATCH', 'baseUnitCode');
}

function findUnit(unitCode: unknown, units: readonly ProductUnitDef[]): ProductUnitDef {
  const unit = typeof unitCode === 'string' ? units.find((u) => u.code === unitCode) : undefined;
  if (!unit) throw new LotEngineError('UNIT_UNKNOWN', 'unitCode');
  return unit;
}

/** `qty` of `unitCode` in base units: one exact integer multiplication. */
export function toBaseQuantity(qty: number, unitCode: string, units: readonly ProductUnitDef[]): number {
  const q = assertWholeQuantity(qty, 'quantity');
  const unit = findUnit(unitCode, units);
  const base = q * unit.baseMultiple;
  if (!Number.isSafeInteger(base)) throw new LotEngineError('BAD_QUANTITY', 'quantity');
  return base;
}

export interface UnitSplitPart {
  unitCode: string;
  quantity: number;
}

/**
 * `baseQty` base units expressed in `unitCode`. A non-whole result is
 * UNIT_NOT_WHOLE unless `remainder` is asked for, in which case the answer is
 * the whole units plus the rest in the base unit (300 each -> 1 case + 12 each).
 */
export function fromBaseQuantity(
  baseQty: number,
  unitCode: string,
  units: readonly ProductUnitDef[],
  options: { remainder?: boolean } = {},
): UnitSplitPart[] {
  const q = assertWholeQuantity(baseQty, 'quantity');
  const unit = findUnit(unitCode, units);
  const whole = Math.floor(q / unit.baseMultiple);
  const rest = q - whole * unit.baseMultiple;
  if (rest === 0) return [{ unitCode: unit.code, quantity: whole }];
  if (!options.remainder) throw new LotEngineError('UNIT_NOT_WHOLE', 'quantity');
  const base = units.find((u) => u.baseMultiple === 1);
  if (!base) throw new LotEngineError('UNIT_MISMATCH', 'baseUnitCode');
  return whole > 0
    ? [{ unitCode: unit.code, quantity: whole }, { unitCode: base.code, quantity: rest }]
    : [{ unitCode: base.code, quantity: rest }];
}
