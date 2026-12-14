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
