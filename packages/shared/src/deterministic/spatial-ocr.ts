/**
 * Computational Capability Atlas — Engine E08 (CCA-012, MECH:M01, Zero-AI).
 *
 * Deterministic Linear-Time Document OCR / Bank-Slip Parser & WGS84/PostGIS Spatial Engine:
 *   1. Exact WGS84 Haversine geodesic distance (km)
 *   2. Deterministic Point-in-Polygon geofence containment (ray casting + boundary check)
 *   3. Service-zone matching + integer-cent delivery fee & ETA calculator
 *   4. Parameterized PostGIS RLS SQL builders (ST_DWithin, ST_Contains, SRID 4326)
 *   5. Guaranteed O(n) linear-time Receipt & Bank-Transfer Slip parsers (zero ReDoS backtracking;
 *      returns confidence=0 & needsEscalation=true on unparseable inputs — never guesses amounts)
 *
 * Zero third-party dependencies. Zero LLM calls.
 */

// ============================================================================
// WGS84 Geodesic & Spatial Containment Engine (PostGIS-Compatible)
// ============================================================================

export interface SpatialGeoPoint {
  readonly lat: number;
  readonly lng: number;
}

export interface ServiceZonePolygon {
  readonly id: string;
  readonly name: string;
  readonly baseFeeCents: number;
  readonly perKmCents: number;
  readonly vertices: readonly SpatialGeoPoint[];
}

const EARTH_RADIUS_KM = 6371.0088;

export function assertValidSpatialGeoPoint(p: SpatialGeoPoint): void {
  if (!Number.isFinite(p.lat) || p.lat < -90 || p.lat > 90) {
    throw new Error(`Invalid latitude: ${p.lat} (must be in [-90, 90])`);
  }
  if (!Number.isFinite(p.lng) || p.lng < -180 || p.lng > 180) {
    throw new Error(`Invalid longitude: ${p.lng} (must be in [-180, 180])`);
  }
}

export function spatialHaversineDistanceKm(a: SpatialGeoPoint, b: SpatialGeoPoint): number {
  assertValidSpatialGeoPoint(a);
  assertValidSpatialGeoPoint(b);
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);

  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng;
  const clamped = Math.min(1, Math.max(0, h));
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(clamped));
}

function isOnSegment(p: SpatialGeoPoint, a: SpatialGeoPoint, b: SpatialGeoPoint, eps = 1e-10): boolean {
  const cross = (p.lat - a.lat) * (b.lng - a.lng) - (p.lng - a.lng) * (b.lat - a.lat);
  if (Math.abs(cross) > eps) return false;
  const minLng = Math.min(a.lng, b.lng) - eps;
  const maxLng = Math.max(a.lng, b.lng) + eps;
  const minLat = Math.min(a.lat, b.lat) - eps;
  const maxLat = Math.max(a.lat, b.lat) + eps;
  return p.lng >= minLng && p.lng <= maxLng && p.lat >= minLat && p.lat <= maxLat;
}

/**
 * Deterministic ray-casting Point-in-Polygon check (inclusive of polygon edges).
 */
export function isPointInPolygon(point: SpatialGeoPoint, polygon: readonly SpatialGeoPoint[]): boolean {
  assertValidSpatialGeoPoint(point);
  if (polygon.length < 3) return false;

  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i];
    const b = polygon[j];
    assertValidSpatialGeoPoint(a);
    assertValidSpatialGeoPoint(b);
    if (isOnSegment(point, a, b)) return true;

    const intersect =
      a.lat > point.lat !== b.lat > point.lat &&
      point.lng < ((b.lng - a.lng) * (point.lat - a.lat)) / (b.lat - a.lat) + a.lng;
    if (intersect) inside = !inside;
  }
  return inside;
}

export interface DeliveryQuoteResult {
  readonly serviceable: boolean;
  readonly zoneId: string | null;
  readonly zoneName: string | null;
  readonly distanceKm: number;
  readonly feeCents: number;
  readonly etaMinutes: number;
}

export function quoteDeliveryByZone(params: {
  readonly origin: SpatialGeoPoint;
  readonly destination: SpatialGeoPoint;
  readonly zones: readonly ServiceZonePolygon[];
  readonly averageSpeedKmh?: number;
  readonly prepMinutes?: number;
}): DeliveryQuoteResult {
  const { origin, destination, zones, averageSpeedKmh = 28, prepMinutes = 15 } = params;
  const distanceKm = Number(spatialHaversineDistanceKm(origin, destination).toFixed(3));
  const matched = zones.find((z) => isPointInPolygon(destination, z.vertices)) ?? null;
  if (!matched) {
    return {
      serviceable: false,
      zoneId: null,
      zoneName: null,
      distanceKm,
      feeCents: 0,
      etaMinutes: 0,
    };
  }
  const feeCents = Math.round(matched.baseFeeCents + distanceKm * matched.perKmCents);
  const travelMinutes = Math.ceil((distanceKm / Math.max(5, averageSpeedKmh)) * 60);
  return {
    serviceable: true,
    zoneId: matched.id,
    zoneName: matched.name,
    distanceKm,
    feeCents,
    etaMinutes: prepMinutes + travelMinutes,
  };
}

export function buildPostGisWithinRadiusSql(): string {
  return [
    'SELECT id, name, ST_Distance(location::geography, ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography) AS meters',
    'FROM service_locations',
    "WHERE business_id = current_setting('app.current_business_id', true)",
    '  AND ST_DWithin(location::geography, ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography, $3)',
    'ORDER BY meters ASC, id ASC;',
  ].join('\n');
}

export function buildPostGisContainsZoneSql(): string {
  return [
    'SELECT id, name',
    'FROM delivery_zones',
    "WHERE business_id = current_setting('app.current_business_id', true)",
    '  AND ST_Contains(boundary_geom, ST_SetSRID(ST_MakePoint($1, $2), 4326))',
    'ORDER BY id ASC;',
  ].join('\n');
}

// ============================================================================
// Guaranteed O(n) Linear-Time Receipt & Bank-Transfer Slip Parsers (ReDoS-Proof)
// ============================================================================

export type ParsedCurrency = 'TTD' | 'USD' | 'JMD' | 'BBD' | 'EUR' | 'GBP';

export interface ParsedReceiptDocument {
  readonly currency: ParsedCurrency | null;
  readonly totalCents: number | null;
  readonly taxCents: number | null;
  readonly receiptNumber: string | null;
  readonly dateIso: string | null;
  readonly confidence: number;
  readonly needsEscalation: boolean;
  readonly matchedSignals: string[];
}

export interface ParsedOcrBankTransferSlip {
  readonly currency: ParsedCurrency | null;
  readonly amountCents: number | null;
  readonly referenceNumber: string | null;
  readonly dateIso: string | null;
  readonly confidence: number;
  readonly needsEscalation: boolean;
  readonly matchedSignals: string[];
}

const CURRENCY_MARKERS: ReadonlyArray<{ readonly token: string; readonly currency: ParsedCurrency }> = [
  { token: 'TTD', currency: 'TTD' },
  { token: 'TT$', currency: 'TTD' },
  { token: 'USD', currency: 'USD' },
  { token: 'US$', currency: 'USD' },
  { token: 'JMD', currency: 'JMD' },
  { token: 'BBD', currency: 'BBD' },
  { token: 'EUR', currency: 'EUR' },
  { token: 'GBP', currency: 'GBP' },
];

/**
 * Linear-time O(n) decimal-money scanner — extracts exact integer cents without regex backtracking.
 */
function extractLastMoneyCentsFromLine(line: string): number | null {
  let i = 0;
  let lastCents: number | null = null;
  const n = line.length;

  while (i < n) {
    const ch = line.charCodeAt(i);
    if (ch >= 48 && ch <= 57) {
      let intPart = '';
      let decPart = '';
      let seenDot = false;
      let valid = true;

      while (i < n) {
        const c = line.charCodeAt(i);
        if (c >= 48 && c <= 57) {
          if (seenDot) decPart += line[i];
          else intPart += line[i];
        } else if (c === 44 && !seenDot) {
          // thousands comma separator
        } else if (c === 46 && !seenDot) {
          seenDot = true;
        } else {
          break;
        }
        i += 1;
      }

      if (intPart.length > 0 && intPart.length <= 12) {
        if (seenDot && decPart.length !== 2) {
          valid = false;
        }
        if (valid) {
          const dollars = Number.parseInt(intPart, 10);
          const cents = seenDot ? Number.parseInt(decPart, 10) : 0;
          if (Number.isSafeInteger(dollars) && Number.isSafeInteger(cents)) {
            lastCents = dollars * 100 + cents;
          }
        }
      }
    } else {
      i += 1;
    }
  }
  return lastCents;
}

function detectCurrency(upperText: string): ParsedCurrency | null {
  for (const m of CURRENCY_MARKERS) {
    if (upperText.includes(m.token)) return m.currency;
  }
  return null;
}

/**
 * Linear-time YYYY-MM-DD scanner (single pass, zero backtracking).
 */
function extractIsoDate(text: string): string | null {
  const n = text.length;
  for (let i = 0; i + 9 < n; i++) {
    if (
      text[i + 4] === '-' &&
      text[i + 7] === '-' &&
      isDigits(text, i, 4) &&
      isDigits(text, i + 5, 2) &&
      isDigits(text, i + 8, 2)
    ) {
      const year = Number(text.slice(i, i + 4));
      const month = Number(text.slice(i + 5, i + 7));
      const day = Number(text.slice(i + 8, i + 10));
      if (year >= 2000 && year <= 2100 && month >= 1 && month <= 12 && day >= 1 && day <= 31) {
        return text.slice(i, i + 10);
      }
    }
  }
  return null;
}

function isDigits(s: string, start: number, len: number): boolean {
  for (let k = start; k < start + len; k++) {
    const c = s.charCodeAt(k);
    if (c < 48 || c > 57) return false;
  }
  return true;
}

function extractTokenAfterLabel(line: string, label: string): string | null {
  const upper = line.toUpperCase();
  const idx = upper.indexOf(label);
  if (idx === -1) return null;
  let i = idx + label.length;
  while (i < line.length && (line[i] === ' ' || line[i] === ':' || line[i] === '#' || line[i] === '-')) {
    i += 1;
  }
  let token = '';
  while (i < line.length && token.length < 40) {
    const c = line.charCodeAt(i);
    const ok =
      (c >= 48 && c <= 57) ||
      (c >= 65 && c <= 90) ||
      (c >= 97 && c <= 122) ||
      c === 45 ||
      c === 95;
    if (!ok) break;
    token += line[i];
    i += 1;
  }
  return token.length >= 3 ? token : null;
}

/**
 * Deterministic O(n) Receipt Parser.
 * Never fabricates amounts: unparseable inputs return confidence=0, totalCents=null, needsEscalation=true.
 */
export function parseReceiptDocument(rawText: string): ParsedReceiptDocument {
  if (!rawText || !rawText.trim()) {
    return {
      currency: null,
      totalCents: null,
      taxCents: null,
      receiptNumber: null,
      dateIso: null,
      confidence: 0,
      needsEscalation: true,
      matchedSignals: [],
    };
  }

  const lines = rawText.split(/\r?\n/);
  const upperAll = rawText.toUpperCase();
  const currency = detectCurrency(upperAll);
  const dateIso = extractIsoDate(rawText);

  let totalCents: number | null = null;
  let taxCents: number | null = null;
  let receiptNumber: string | null = null;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    const upper = line.toUpperCase();

    if (
      (upper.includes('GRAND TOTAL') || upper.includes('TOTAL DUE') || upper.startsWith('TOTAL')) &&
      !upper.includes('SUBTOTAL')
    ) {
      const amt = extractLastMoneyCentsFromLine(line);
      if (amt !== null) totalCents = amt;
    }
    if (upper.includes('VAT') || upper.includes('TAX')) {
      const amt = extractLastMoneyCentsFromLine(line);
      if (amt !== null) taxCents = amt;
    }
    if (!receiptNumber) {
      receiptNumber =
        extractTokenAfterLabel(line, 'RECEIPT') ??
        extractTokenAfterLabel(line, 'INVOICE') ??
        extractTokenAfterLabel(line, 'INV');
    }
  }

  const matchedSignals: string[] = [];
  let score = 0;
  if (totalCents !== null) {
    score += 0.5;
    matchedSignals.push('total');
  }
  if (currency !== null) {
    score += 0.2;
    matchedSignals.push('currency');
  }
  if (receiptNumber !== null) {
    score += 0.15;
    matchedSignals.push('receipt_number');
  }
  if (dateIso !== null) {
    score += 0.1;
    matchedSignals.push('date');
  }
  if (taxCents !== null) {
    score += 0.05;
    matchedSignals.push('tax');
  }

  // INV-OCR-02: without an explicit total amount, never declare high confidence
  const confidence = totalCents === null ? 0 : Number(Math.min(1, score).toFixed(2));
  return {
    currency,
    totalCents,
    taxCents,
    receiptNumber,
    dateIso,
    confidence,
    needsEscalation: confidence < 0.6,
    matchedSignals,
  };
}

/**
 * Deterministic O(n) Bank-Transfer Slip Parser (linear-time, ReDoS-proof).
 */
export function parseOcrBankTransferSlip(rawText: string): ParsedOcrBankTransferSlip {
  if (!rawText || !rawText.trim()) {
    return {
      currency: null,
      amountCents: null,
      referenceNumber: null,
      dateIso: null,
      confidence: 0,
      needsEscalation: true,
      matchedSignals: [],
    };
  }

  const lines = rawText.split(/\r?\n/);
  const currency = detectCurrency(rawText.toUpperCase());
  const dateIso = extractIsoDate(rawText);

  let amountCents: number | null = null;
  let referenceNumber: string | null = null;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    const upper = line.toUpperCase();

    if (upper.includes('AMOUNT') || upper.includes('TRANSFER') || upper.includes('PAID')) {
      const amt = extractLastMoneyCentsFromLine(line);
      if (amt !== null) amountCents = amt;
    }
    if (!referenceNumber) {
      referenceNumber =
        extractTokenAfterLabel(line, 'REFERENCE') ??
        extractTokenAfterLabel(line, 'REF') ??
        extractTokenAfterLabel(line, 'CONFIRMATION');
    }
  }

  const matchedSignals: string[] = [];
  let score = 0;
  if (amountCents !== null) {
    score += 0.45;
    matchedSignals.push('amount');
  }
  if (referenceNumber !== null) {
    score += 0.35;
    matchedSignals.push('reference');
  }
  if (currency !== null) {
    score += 0.1;
    matchedSignals.push('currency');
  }
  if (dateIso !== null) {
    score += 0.1;
    matchedSignals.push('date');
  }

  const confidence =
    amountCents === null || referenceNumber === null ? 0 : Number(Math.min(1, score).toFixed(2));
  return {
    currency,
    amountCents,
    referenceNumber,
    dateIso,
    confidence,
    needsEscalation: confidence < 0.7,
    matchedSignals,
  };
}
