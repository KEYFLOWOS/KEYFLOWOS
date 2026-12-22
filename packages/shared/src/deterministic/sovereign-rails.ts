/**
 * UH-08 — 4 Sovereign Rail Canonical Ports & Deterministic Protocol Adapters.
 *
 * Pure, zero-dependency, browser- and Node-isomorphic module (no `node:*` imports).
 *
 * Canonical Ports:
 *   1. `identity_calendar_comms` — Microsoft 365 Graph (`m365_graph`), Apple iCloud CalDAV/CardDAV (`icloud_dav`)
 *   2. `tabular_sheets`          — Google Sheets 2-Way (`google_sheets`)
 *   3. `commerce_pos`            — WooCommerce (`woocommerce`), Square POS (`square_pos`), Loyverse POS (`loyverse_pos`)
 *   4. `treasury_payout`         — Wise Business (`wise_business`), First Atlantic Commerce PowerTranz (`fac_powertranz`)
 *
 * Invariants (zero paper green):
 *   - All monetary fields are exact integer cents (`*Cents`) — zero IEEE 754 float drift.
 *   - All outbound spreadsheet writes neutralize Excel/Sheets formula injection (`=`, `+`, `-`, `@`, `\t`, `\r`).
 *   - Delta parsers preserve `@removed` / WebDAV `404` tombstones and opaque cursors (`@odata.deltaLink`, `sync-token`).
 */

export type SovereignRailPort =
  | 'identity_calendar_comms'
  | 'tabular_sheets'
  | 'commerce_pos'
  | 'treasury_payout';

export type SovereignRailAdapterKey =
  | 'm365_graph'
  | 'icloud_dav'
  | 'google_sheets'
  | 'woocommerce'
  | 'square_pos'
  | 'loyverse_pos'
  | 'wise_business'
  | 'fac_powertranz';

export interface SovereignRailAdapterDescriptor {
  readonly key: SovereignRailAdapterKey;
  readonly name: string;
  readonly port: SovereignRailPort;
  readonly authType: 'oauth2' | 'app_password_basic' | 'api_key' | 'hmac_merchant_keys';
  readonly supportsRead: boolean;
  readonly supportsWrite: boolean;
  readonly supportsDeltaSync: boolean;
  readonly supportsSignedWebhooks: boolean;
  readonly caribbeanPriority: boolean;
  readonly description: string;
  readonly requiredConfigFields: readonly string[];
}

export const SOVEREIGN_RAIL_ADAPTER_MANIFEST: readonly SovereignRailAdapterDescriptor[] = [
  {
    key: 'm365_graph',
    name: 'Microsoft 365 Graph (Mail, Calendar & Contacts)',
    port: 'identity_calendar_comms',
    authType: 'oauth2',
    supportsRead: true,
    supportsWrite: true,
    supportsDeltaSync: true,
    supportsSignedWebhooks: true,
    caribbeanPriority: true,
    description: 'Delta-cursor sync for Outlook Mail, Calendar events, and Contacts via Microsoft Graph v1.0 with @removed tombstone handling.',
    requiredConfigFields: ['accessToken'],
  },
  {
    key: 'icloud_dav',
    name: 'Apple iCloud CalDAV & CardDAV',
    port: 'identity_calendar_comms',
    authType: 'app_password_basic',
    supportsRead: true,
    supportsWrite: true,
    supportsDeltaSync: true,
    supportsSignedWebhooks: false,
    caribbeanPriority: true,
    description: 'RFC 4791 CalDAV + RFC 6352 CardDAV sync using Apple app-specific password, RFC 6578 sync-token, and ETag optimistic locking.',
    requiredConfigFields: ['appleId', 'appSpecificPassword', 'davUrl'],
  },
  {
    key: 'google_sheets',
    name: 'Google Sheets 2-Way Live Sync',
    port: 'tabular_sheets',
    authType: 'oauth2',
    supportsRead: true,
    supportsWrite: true,
    supportsDeltaSync: true,
    supportsSignedWebhooks: false,
    caribbeanPriority: true,
    description: 'Row-level 2-way sync with _keyflow_id/_keyflow_rev provenance columns, formula-injection sanitization, and minimal A1 batch patches.',
    requiredConfigFields: ['accessToken', 'spreadsheetId', 'sheetName'],
  },
  {
    key: 'woocommerce',
    name: 'WooCommerce Store',
    port: 'commerce_pos',
    authType: 'api_key',
    supportsRead: true,
    supportsWrite: false,
    supportsDeltaSync: true,
    supportsSignedWebhooks: true,
    caribbeanPriority: true,
    description: 'REST v3 order, customer, and catalog sync with HMAC-SHA256 X-WC-Webhook-Signature verification.',
    requiredConfigFields: ['storeUrl', 'consumerKey', 'consumerSecret'],
  },
  {
    key: 'square_pos',
    name: 'Square POS & Payments',
    port: 'commerce_pos',
    authType: 'oauth2',
    supportsRead: true,
    supportsWrite: false,
    supportsDeltaSync: true,
    supportsSignedWebhooks: true,
    caribbeanPriority: false,
    description: 'Integer-cent POS orders, payments, and catalog sync with x-square-hmacsha256-signature verification.',
    requiredConfigFields: ['accessToken'],
  },
  {
    key: 'loyverse_pos',
    name: 'Loyverse POS (Caribbean Retail & F&B)',
    port: 'commerce_pos',
    authType: 'api_key',
    supportsRead: true,
    supportsWrite: false,
    supportsDeltaSync: true,
    supportsSignedWebhooks: true,
    caribbeanPriority: true,
    description: 'Cursor-paginated POS receipts, items, and customer sync built for Caribbean retail, cafes, and salons.',
    requiredConfigFields: ['accessToken'],
  },
  {
    key: 'wise_business',
    name: 'Wise Business Multi-Currency',
    port: 'treasury_payout',
    authType: 'api_key',
    supportsRead: true,
    supportsWrite: false,
    supportsDeltaSync: true,
    supportsSignedWebhooks: true,
    caribbeanPriority: true,
    description: 'Multi-currency treasury transfers, balances, and FX settlement ingestion in exact integer cents.',
    requiredConfigFields: ['apiToken', 'profileId'],
  },
  {
    key: 'fac_powertranz',
    name: 'First Atlantic Commerce (PowerTranz 3DS2)',
    port: 'treasury_payout',
    authType: 'hmac_merchant_keys',
    supportsRead: true,
    supportsWrite: false,
    supportsDeltaSync: true,
    supportsSignedWebhooks: true,
    caribbeanPriority: true,
    description: 'Caribbean card-acquiring settlement & PowerTranz 3DS2 response normalization (ISO codes, integer cents, merchant reconciliation).',
    requiredConfigFields: ['powerTranzId', 'powerTranzPassword'],
  },
] as const;

/* ---------- Exact Integer-Cent Money Parser (Zero Float Drift) ---------- */

export function parseDecimalToExactCents(raw: string | number | null | undefined): number {
  if (raw === null || raw === undefined) return 0;
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) return 0;
    return Math.round(raw * 100);
  }
  const cleaned = raw.trim().replace(/,/g, '');
  if (!cleaned) return 0;
  const match = cleaned.match(/^(-?)(\d+)(?:\.(\d+))?$/);
  if (!match) return 0;
  const sign = match[1] === '-' ? -1 : 1;
  const whole = Number.parseInt(match[2], 10);
  const fracRaw = (match[3] ?? '').slice(0, 2).padEnd(2, '0');
  const frac = Number.parseInt(fracRaw || '0', 10);
  const cents = sign * (whole * 100 + frac);
  return Object.is(cents, -0) ? 0 : cents;
}

/* ---------- Canonical Record Envelope ---------- */

export interface CanonicalRailRecord {
  readonly adapterKey: SovereignRailAdapterKey;
  readonly port: SovereignRailPort;
  readonly entityType: 'contact' | 'event' | 'message' | 'sheet_row' | 'order' | 'payment' | 'transfer';
  readonly externalId: string;
  readonly etag?: string | null;
  readonly deleted: boolean;
  readonly updatedAtIso: string | null;
  readonly data: Record<string, unknown>;
}

/* ---------- Rail 1A: Microsoft 365 Graph Delta Parser ---------- */

export interface M365GraphDeltaResult {
  readonly records: readonly CanonicalRailRecord[];
  readonly nextLink: string | null;
  readonly deltaLink: string | null;
}

export function parseM365GraphDeltaPage(
  resourceType: 'contacts' | 'events' | 'messages',
  rawPayload: unknown,
): M365GraphDeltaResult {
  const payload = (rawPayload ?? {}) as Record<string, unknown>;
  const items = Array.isArray(payload.value) ? payload.value : [];
  const nextLink = typeof payload['@odata.nextLink'] === 'string' ? payload['@odata.nextLink'] : null;
  const deltaLink = typeof payload['@odata.deltaLink'] === 'string' ? payload['@odata.deltaLink'] : null;

  const entityType =
    resourceType === 'contacts' ? 'contact' : resourceType === 'events' ? 'event' : 'message';

  const records: CanonicalRailRecord[] = [];

  for (const item of items) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const id = typeof obj.id === 'string' ? obj.id : null;
    if (!id) continue;

    const deleted = Boolean(obj['@removed']);
    const etag = typeof obj['@odata.etag'] === 'string' ? obj['@odata.etag'] : null;
    const updatedAtIso =
      typeof obj.lastModifiedDateTime === 'string'
        ? obj.lastModifiedDateTime
        : typeof obj.receivedDateTime === 'string'
          ? obj.receivedDateTime
          : null;

    if (deleted) {
      records.push({
        adapterKey: 'm365_graph',
        port: 'identity_calendar_comms',
        entityType,
        externalId: id,
        etag,
        deleted: true,
        updatedAtIso,
        data: { removedReason: (obj['@removed'] as Record<string, unknown>)?.reason ?? 'deleted' },
      });
      continue;
    }

    if (resourceType === 'contacts') {
      const emailAddresses = Array.isArray(obj.emailAddresses) ? obj.emailAddresses : [];
      const firstEmail =
        emailAddresses[0] && typeof (emailAddresses[0] as Record<string, unknown>).address === 'string'
          ? String((emailAddresses[0] as Record<string, unknown>).address)
          : null;
      const businessPhones = Array.isArray(obj.businessPhones) ? obj.businessPhones : [];
      const phone =
        typeof obj.mobilePhone === 'string' && obj.mobilePhone.trim()
          ? obj.mobilePhone.trim()
          : typeof businessPhones[0] === 'string'
            ? businessPhones[0]
            : null;
      records.push({
        adapterKey: 'm365_graph',
        port: 'identity_calendar_comms',
        entityType: 'contact',
        externalId: id,
        etag,
        deleted: false,
        updatedAtIso,
        data: {
          firstName: typeof obj.givenName === 'string' ? obj.givenName : null,
          lastName: typeof obj.surname === 'string' ? obj.surname : null,
          displayName: typeof obj.displayName === 'string' ? obj.displayName : null,
          email: firstEmail,
          phone,
          companyName: typeof obj.companyName === 'string' ? obj.companyName : null,
        },
      });
    } else if (resourceType === 'events') {
      const start = (obj.start as Record<string, unknown> | undefined)?.dateTime ?? null;
      const end = (obj.end as Record<string, unknown> | undefined)?.dateTime ?? null;
      const location = (obj.location as Record<string, unknown> | undefined)?.displayName ?? null;
      records.push({
        adapterKey: 'm365_graph',
        port: 'identity_calendar_comms',
        entityType: 'event',
        externalId: id,
        etag,
        deleted: false,
        updatedAtIso,
        data: {
          title: typeof obj.subject === 'string' ? obj.subject : 'Untitled Event',
          startIso: typeof start === 'string' ? start : null,
          endIso: typeof end === 'string' ? end : null,
          location: typeof location === 'string' ? location : null,
          isCancelled: Boolean(obj.isCancelled),
        },
      });
    } else {
      const fromEmail =
        ((obj.from as Record<string, unknown> | undefined)?.emailAddress as Record<string, unknown> | undefined)
          ?.address ?? null;
      records.push({
        adapterKey: 'm365_graph',
        port: 'identity_calendar_comms',
        entityType: 'message',
        externalId: id,
        etag,
        deleted: false,
        updatedAtIso,
        data: {
          subject: typeof obj.subject === 'string' ? obj.subject : '',
          from: typeof fromEmail === 'string' ? fromEmail : null,
          bodyPreview: typeof obj.bodyPreview === 'string' ? obj.bodyPreview : '',
          isRead: Boolean(obj.isRead),
        },
      });
    }
  }

  return { records, nextLink, deltaLink };
}

/* ---------- Rail 1B: Apple iCloud CalDAV / CardDAV Parsers (RFC 4791 / 5545 / 6578) ---------- */

export interface ICalendarEvent {
  readonly uid: string;
  readonly summary: string;
  readonly dtStart: string | null;
  readonly dtEnd: string | null;
  readonly status: string | null;
  readonly location: string | null;
  readonly description: string | null;
}

export function parseICalendarEvents(icsText: string): readonly ICalendarEvent[] {
  // RFC 5545 line unfolding (CRLF/LF followed by single space or tab)
  const unfolded = icsText.replace(/\r\n[ \t]/g, '').replace(/\n[ \t]/g, '');
  const lines = unfolded.split(/\r?\n/);
  const events: ICalendarEvent[] = [];

  let inEvent = false;
  let current: Record<string, string> = {};

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (line === 'BEGIN:VEVENT') {
      inEvent = true;
      current = {};
      continue;
    }
    if (line === 'END:VEVENT') {
      if (inEvent && current.UID) {
        events.push({
          uid: current.UID,
          summary: current.SUMMARY ?? 'Untitled Event',
          dtStart: current.DTSTART ?? null,
          dtEnd: current.DTEND ?? null,
          status: current.STATUS ?? null,
          location: current.LOCATION ?? null,
          description: current.DESCRIPTION ?? null,
        });
      }
      inEvent = false;
      current = {};
      continue;
    }
    if (!inEvent) continue;
    const colon = line.indexOf(':');
    if (colon <= 0) continue;
    const keyPart = line.slice(0, colon).split(';')[0].toUpperCase();
    const valPart = line.slice(colon + 1).replace(/\\n/g, '\n').replace(/\\,/g, ',');
    current[keyPart] = valPart;
  }

  return events;
}

export function serializeICalendarEvent(evt: ICalendarEvent): string {
  const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/,/g, '\\,').replace(/\n/g, '\\n');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//KEYFLOWOS//CalDAV Sync//EN',
    'BEGIN:VEVENT',
    `UID:${evt.uid}`,
    `SUMMARY:${esc(evt.summary)}`,
  ];
  if (evt.dtStart) lines.push(`DTSTART:${evt.dtStart}`);
  if (evt.dtEnd) lines.push(`DTEND:${evt.dtEnd}`);
  if (evt.status) lines.push(`STATUS:${evt.status}`);
  if (evt.location) lines.push(`LOCATION:${esc(evt.location)}`);
  if (evt.description) lines.push(`DESCRIPTION:${esc(evt.description)}`);
  lines.push('END:VEVENT', 'END:VCALENDAR');
  return `${lines.join('\r\n')}\r\n`;
}

export interface WebDavSyncEntry {
  readonly href: string;
  readonly etag: string | null;
  readonly deleted: boolean;
  readonly calendarData: string | null;
  readonly addressData: string | null;
}

export interface WebDavSyncReport {
  readonly syncToken: string | null;
  readonly entries: readonly WebDavSyncEntry[];
}

function extractXmlTagInner(xml: string, localTag: string, startFrom = 0): { inner: string; nextIndex: number } | null {
  const lower = xml.toLowerCase();
  const tagLower = localTag.toLowerCase();
  let pos = startFrom;

  while (pos < lower.length) {
    const open = lower.indexOf('<', pos);
    if (open < 0) return null;
    const gt = lower.indexOf('>', open + 1);
    if (gt < 0) return null;

    const header = lower.slice(open + 1, gt).trim();
    if (!header.startsWith('/') && !header.startsWith('?') && !header.startsWith('!')) {
      const spaceIdx = header.search(/[\s/]/);
      const rawName = spaceIdx >= 0 ? header.slice(0, spaceIdx) : header;
      const colonIdx = rawName.indexOf(':');
      const localName = colonIdx >= 0 ? rawName.slice(colonIdx + 1) : rawName;

      if (localName === tagLower) {
        // Find matching closing tag </...:localTag> or </localTag>
        let scan = gt + 1;
        while (scan < lower.length) {
          const closeOpen = lower.indexOf('</', scan);
          if (closeOpen < 0) return null;
          const closeGt = lower.indexOf('>', closeOpen + 2);
          if (closeGt < 0) return null;
          const closeName = lower.slice(closeOpen + 2, closeGt).trim();
          const closeColon = closeName.indexOf(':');
          const closeLocal = closeColon >= 0 ? closeName.slice(closeColon + 1) : closeName;
          if (closeLocal === tagLower) {
            return { inner: xml.slice(gt + 1, closeOpen), nextIndex: closeGt + 1 };
          }
          scan = closeGt + 1;
        }
        return null;
      }
    }
    pos = gt + 1;
  }
  return null;
}

export function parseWebDavSyncXml(xmlText: string): WebDavSyncReport {
  const tokenRes = extractXmlTagInner(xmlText, 'sync-token');
  const syncToken = tokenRes ? tokenRes.inner.trim() : null;

  const entries: WebDavSyncEntry[] = [];
  let cursor = 0;

  while (cursor < xmlText.length) {
    const resp = extractXmlTagInner(xmlText, 'response', cursor);
    if (!resp) break;
    cursor = resp.nextIndex;
    const block = resp.inner;

    const hrefRes = extractXmlTagInner(block, 'href');
    if (!hrefRes || !hrefRes.inner.trim()) continue;
    const href = hrefRes.inner.trim();

    const etagRes = extractXmlTagInner(block, 'getetag');
    let etag: string | null = null;
    if (etagRes) {
      let cleaned = etagRes.inner.trim();
      if (cleaned.startsWith('&quot;')) cleaned = cleaned.slice(6);
      if (cleaned.endsWith('&quot;')) cleaned = cleaned.slice(0, -6);
      if (cleaned.startsWith('"')) cleaned = cleaned.slice(1);
      if (cleaned.endsWith('"')) cleaned = cleaned.slice(0, -1);
      etag = cleaned || null;
    }

    const statusRes = extractXmlTagInner(block, 'status');
    const deleted = Boolean(statusRes && /\b404\b/.test(statusRes.inner));
    const calRes = extractXmlTagInner(block, 'calendar-data');
    const cardRes = extractXmlTagInner(block, 'address-data');

    entries.push({
      href,
      etag,
      deleted,
      calendarData: calRes ? calRes.inner.trim() : null,
      addressData: cardRes ? cardRes.inner.trim() : null,
    });
  }

  return { syncToken, entries };
}

/* ---------- Rail 2: Google Sheets 2-Way Sync & Formula-Injection Sanitizer ---------- */

/**
 * Neutralizes spreadsheet formula injection (OWASP CSV/Excel Injection):
 * any cell starting with `=`, `+`, `-`, `@`, `\t`, or `\r` is prefixed with `'`.
 */
export function sanitizeSpreadsheetCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

export interface SheetRowRecord {
  readonly rowNumber: number; // 1-indexed spreadsheet row (row 1 = header)
  readonly keyflowId: string;
  readonly revision: number;
  readonly fields: Record<string, string>;
}

export function mapSheetRowsToRecords(
  rows: readonly (readonly unknown[])[],
  idColumnName = '_keyflow_id',
): readonly SheetRowRecord[] {
  if (rows.length < 2) return [];
  const headers = rows[0].map((h) => String(h ?? '').trim());
  const idIdx = headers.indexOf(idColumnName);
  const revIdx = headers.indexOf('_keyflow_rev');

  const out: SheetRowRecord[] = [];
  for (let i = 1; i < rows.length; i += 1) {
    const row = rows[i];
    if (!row || row.every((cell) => String(cell ?? '').trim() === '')) continue;
    const fields: Record<string, string> = {};
    for (let c = 0; c < headers.length; c += 1) {
      const col = headers[c];
      if (!col) continue;
      fields[col] = String(row[c] ?? '').trim();
    }
    const keyflowId = (idIdx >= 0 ? String(row[idIdx] ?? '').trim() : '') || `sheet_row_${i + 1}`;
    const revision = revIdx >= 0 ? Number.parseInt(String(row[revIdx] ?? '0'), 10) || 0 : 0;
    out.push({
      rowNumber: i + 1,
      keyflowId,
      revision,
      fields,
    });
  }
  return out;
}

export interface SheetsA1Patch {
  readonly range: string;
  readonly values: readonly (readonly string[])[];
}

function columnIndexToA1(indexZeroBased: number): string {
  let n = indexZeroBased + 1;
  let col = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    col = String.fromCharCode(65 + rem) + col;
    n = Math.floor((n - 1) / 26);
  }
  return col;
}

/**
 * Computes minimal A1 row patches for Google Sheets `values.batchUpdate`,
 * preserving untouched rows and neutralizing formula injection on every cell.
 */
export function buildSheetsBatchDiff(params: {
  readonly sheetName: string;
  readonly headers: readonly string[];
  readonly existingRows: readonly SheetRowRecord[];
  readonly incomingRecords: ReadonlyArray<{ readonly keyflowId: string; readonly revision: number; readonly fields: Record<string, unknown> }>;
}): readonly SheetsA1Patch[] {
  const safeSheet = params.sheetName.replace(/'/g, "''");
  const lastCol = columnIndexToA1(Math.max(params.headers.length - 1, 0));
  const byId = new Map(params.existingRows.map((r) => [r.keyflowId, r]));
  let nextAppendRow = Math.max(2, ...params.existingRows.map((r) => r.rowNumber + 1));

  const patches: SheetsA1Patch[] = [];

  for (const incoming of params.incomingRecords) {
    const existing = byId.get(incoming.keyflowId);
    const serializedRow = params.headers.map((col) => {
      if (col === '_keyflow_id') return sanitizeSpreadsheetCell(incoming.keyflowId);
      if (col === '_keyflow_rev') return String(incoming.revision);
      return sanitizeSpreadsheetCell(incoming.fields[col]);
    });

    if (existing) {
      const existingSerialized = params.headers.map((col) => sanitizeSpreadsheetCell(existing.fields[col]));
      const changed = serializedRow.some((cell, idx) => cell !== existingSerialized[idx]);
      if (changed) {
        patches.push({
          range: `'${safeSheet}'!A${existing.rowNumber}:${lastCol}${existing.rowNumber}`,
          values: [serializedRow],
        });
      }
    } else {
      patches.push({
        range: `'${safeSheet}'!A${nextAppendRow}:${lastCol}${nextAppendRow}`,
        values: [serializedRow],
      });
      nextAppendRow += 1;
    }
  }

  return patches;
}

/* ---------- Rail 3: Commerce & POS Normalizers (WooCommerce, Square, Loyverse) ---------- */

export interface CanonicalCommerceOrder {
  readonly adapterKey: 'woocommerce' | 'square_pos' | 'loyverse_pos';
  readonly externalId: string;
  readonly orderNumber: string;
  readonly status: string;
  readonly currency: string;
  readonly totalCents: number;
  readonly taxCents: number;
  readonly discountCents: number;
  readonly customerEmail: string | null;
  readonly customerPhone: string | null;
  readonly customerName: string | null;
  readonly createdAtIso: string | null;
  readonly lineItemCount: number;
}

export function normalizeWooCommerceOrder(raw: Record<string, unknown>): CanonicalCommerceOrder {
  const billing = (raw.billing ?? {}) as Record<string, unknown>;
  const first = typeof billing.first_name === 'string' ? billing.first_name.trim() : '';
  const last = typeof billing.last_name === 'string' ? billing.last_name.trim() : '';
  const lineItems = Array.isArray(raw.line_items) ? raw.line_items : [];
  return {
    adapterKey: 'woocommerce',
    externalId: String(raw.id ?? ''),
    orderNumber: String(raw.number ?? raw.id ?? ''),
    status: String(raw.status ?? 'unknown').toLowerCase(),
    currency: String(raw.currency ?? 'USD').toUpperCase(),
    totalCents: parseDecimalToExactCents(raw.total as string | number | undefined),
    taxCents: parseDecimalToExactCents(raw.total_tax as string | number | undefined),
    discountCents: parseDecimalToExactCents(raw.discount_total as string | number | undefined),
    customerEmail: typeof billing.email === 'string' && billing.email.trim() ? billing.email.trim().toLowerCase() : null,
    customerPhone: typeof billing.phone === 'string' && billing.phone.trim() ? billing.phone.trim() : null,
    customerName: `${first} ${last}`.trim() || null,
    createdAtIso: typeof raw.date_created_gmt === 'string' ? `${raw.date_created_gmt}Z` : typeof raw.date_created === 'string' ? raw.date_created : null,
    lineItemCount: lineItems.length,
  };
}

export function normalizeSquarePayment(raw: Record<string, unknown>): CanonicalCommerceOrder {
  const amountMoney = (raw.amount_money ?? {}) as Record<string, unknown>;
  const tipMoney = (raw.tip_money ?? {}) as Record<string, unknown>;
  const totalAmount = typeof amountMoney.amount === 'number' ? Math.trunc(amountMoney.amount) : 0;
  const tipAmount = typeof tipMoney.amount === 'number' ? Math.trunc(tipMoney.amount) : 0;
  return {
    adapterKey: 'square_pos',
    externalId: String(raw.id ?? ''),
    orderNumber: String(raw.order_id ?? raw.receipt_number ?? raw.id ?? ''),
    status: String(raw.status ?? 'unknown').toLowerCase(),
    currency: String(amountMoney.currency ?? 'USD').toUpperCase(),
    totalCents: totalAmount + tipAmount,
    taxCents: 0,
    discountCents: 0,
    customerEmail: typeof raw.buyer_email_address === 'string' ? raw.buyer_email_address.trim().toLowerCase() : null,
    customerPhone: null,
    customerName: null,
    createdAtIso: typeof raw.created_at === 'string' ? raw.created_at : null,
    lineItemCount: 1,
  };
}

export function normalizeLoyverseReceipt(raw: Record<string, unknown>): CanonicalCommerceOrder {
  const lineItems = Array.isArray(raw.line_items) ? raw.line_items : [];
  return {
    adapterKey: 'loyverse_pos',
    externalId: String(raw.receipt_number ?? raw.id ?? ''),
    orderNumber: String(raw.receipt_number ?? raw.id ?? ''),
    status: String(raw.receipt_type ?? 'SALE').toLowerCase() === 'refund' ? 'refunded' : 'completed',
    currency: String(raw.currency ?? 'TTD').toUpperCase(),
    totalCents: parseDecimalToExactCents(raw.total_money as string | number | undefined),
    taxCents: parseDecimalToExactCents(raw.total_tax as string | number | undefined),
    discountCents: parseDecimalToExactCents(raw.total_discount as string | number | undefined),
    customerEmail: null,
    customerPhone: null,
    customerName: typeof raw.customer_id === 'string' ? raw.customer_id : null,
    createdAtIso: typeof raw.created_at === 'string' ? raw.created_at : null,
    lineItemCount: lineItems.length,
  };
}

/* ---------- Rail 4: Treasury & Caribbean Acquiring Normalizers (Wise & FAC PowerTranz) ---------- */

export interface CanonicalTreasuryTransaction {
  readonly adapterKey: 'wise_business' | 'fac_powertranz';
  readonly externalId: string;
  readonly direction: 'CREDIT' | 'DEBIT';
  readonly status: 'settled' | 'pending' | 'challenge_3ds' | 'declined' | 'cancelled';
  readonly currency: string;
  readonly amountCents: number;
  readonly feeCents: number;
  readonly fxRate: number | null;
  readonly isoResponseCode: string | null;
  readonly reference: string | null;
  readonly occurredAtIso: string | null;
}

export function normalizeWiseTransfer(raw: Record<string, unknown>): CanonicalTreasuryTransaction {
  const statusRaw = String(raw.status ?? '').toLowerCase();
  const status: CanonicalTreasuryTransaction['status'] =
    statusRaw === 'outgoing_payment_sent' || statusRaw === 'funds_converted'
      ? 'settled'
      : statusRaw === 'cancelled' || statusRaw === 'bounced_back'
        ? 'cancelled'
        : 'pending';
  const details = (raw.details ?? {}) as Record<string, unknown>;
  return {
    adapterKey: 'wise_business',
    externalId: String(raw.id ?? ''),
    direction: String(raw.type ?? 'DEBIT').toUpperCase() === 'CREDIT' ? 'CREDIT' : 'DEBIT',
    status,
    currency: String(raw.targetCurrency ?? raw.sourceCurrency ?? 'USD').toUpperCase(),
    amountCents: parseDecimalToExactCents((raw.targetValue ?? raw.sourceValue) as string | number | undefined),
    feeCents: parseDecimalToExactCents(raw.fee as string | number | undefined),
    fxRate: typeof raw.rate === 'number' && Number.isFinite(raw.rate) ? raw.rate : null,
    isoResponseCode: null,
    reference: typeof details.reference === 'string' ? details.reference : null,
    occurredAtIso: typeof raw.created === 'string' ? raw.created : null,
  };
}

/**
 * First Atlantic Commerce (PowerTranz 3DS2) deterministic transaction normalizer.
 * ISO codes: `00` = Approved/Settled, `3D0` / `3D1` = 3DS2 Challenge required,
 * all other non-empty codes = Declined (fail-closed).
 */
export function normalizeFacPowerTranzResponse(raw: Record<string, unknown>): CanonicalTreasuryTransaction {
  const isoCode = String(raw.IsoResponseCode ?? raw.isoResponseCode ?? '').trim().toUpperCase();
  const approvedFlag = raw.Approved === true || raw.approved === true;

  let status: CanonicalTreasuryTransaction['status'] = 'declined';
  if (isoCode === '00' && approvedFlag) {
    status = 'settled';
  } else if (isoCode === '3D0' || isoCode === '3D1') {
    status = 'challenge_3ds';
  }

  const currencyCode = String(raw.CurrencyCode ?? raw.currencyCode ?? '780');
  const currencyMap: Record<string, string> = {
    '780': 'TTD',
    '840': 'USD',
    '388': 'JMD',
    '052': 'BBD',
    '951': 'XCD',
    '826': 'GBP',
    '978': 'EUR',
  };
  const currency = currencyMap[currencyCode] ?? (currencyCode.length === 3 ? currencyCode.toUpperCase() : 'TTD');

  return {
    adapterKey: 'fac_powertranz',
    externalId: String(raw.TransactionIdentifier ?? raw.transactionIdentifier ?? raw.OrderIdentifier ?? ''),
    direction: 'CREDIT',
    status,
    currency,
    amountCents: parseDecimalToExactCents((raw.TotalAmount ?? raw.totalAmount) as string | number | undefined),
    feeCents: 0,
    fxRate: null,
    isoResponseCode: isoCode || null,
    reference: typeof raw.OrderIdentifier === 'string' ? raw.OrderIdentifier : typeof raw.RRN === 'string' ? raw.RRN : null,
    occurredAtIso: typeof raw.TransactionDateTime === 'string' ? raw.TransactionDateTime : null,
  };
}
