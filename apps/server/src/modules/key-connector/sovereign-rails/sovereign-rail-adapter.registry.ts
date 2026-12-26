import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'node:crypto';
import {
  buildSheetsBatchDiff,
  mapSheetRowsToRecords,
  normalizeFacPowerTranzResponse,
  normalizeLoyverseReceipt,
  normalizeSquarePayment,
  normalizeWiseTransfer,
  normalizeWooCommerceOrder,
  parseICalendarEvents,
  parseM365GraphDeltaPage,
  parseWebDavSyncXml,
  serializeICalendarEvent,
  SOVEREIGN_RAIL_ADAPTER_MANIFEST,
  type CanonicalRailRecord,
  type ICalendarEvent,
  type SovereignRailAdapterDescriptor,
  type SovereignRailAdapterKey,
} from '@keyflow/shared';

export type RailFetchFn = typeof globalThis.fetch;

export interface SovereignRailPullContext {
  readonly businessId: string;
  readonly authData: Record<string, unknown>;
  readonly settings?: Record<string, unknown>;
  readonly cursor?: string | null;
  readonly resource?: 'contacts' | 'events' | 'messages';
  readonly fetchFn?: RailFetchFn;
}

export interface SovereignRailPullResult {
  readonly adapterKey: SovereignRailAdapterKey;
  readonly records: readonly CanonicalRailRecord[];
  readonly nextCursor: string | null;
  readonly hasMore: boolean;
}

export interface SovereignRailPushContext {
  readonly businessId: string;
  readonly authData: Record<string, unknown>;
  readonly settings?: Record<string, unknown>;
  readonly records: readonly Record<string, unknown>[];
  readonly fetchFn?: RailFetchFn;
}

export interface SovereignRailPushResult {
  readonly adapterKey: SovereignRailAdapterKey;
  readonly writtenCount: number;
  readonly patchCount: number;
}

export interface RailConfigValidationResult {
  readonly ok: boolean;
  readonly missingFields: readonly string[];
  readonly error?: string;
}

const REQUEST_TIMEOUT_MS = 15_000;

function assertSafeHttpsUrl(rawUrl: string, fieldName: string): string {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new BadRequestException(`${fieldName} must be a valid HTTPS URL`);
  }
  if (parsed.protocol !== 'https:') {
    throw new BadRequestException(`${fieldName} must use HTTPS`);
  }
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === '::1' ||
    /^(127\.|10\.|192\.168\.|169\.254\.|0\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host)
  ) {
    throw new BadRequestException(`${fieldName} host "${host}" is blocked by SSRF policy`);
  }
  let end = parsed.href.length;
  while (end > 0 && parsed.href[end - 1] === '/') {
    end -= 1;
  }
  return parsed.href.slice(0, end);
}

function getStringField(
  authData: Record<string, unknown>,
  settings: Record<string, unknown> | undefined,
  key: string,
): string {
  const fromAuth = authData[key];
  if (typeof fromAuth === 'string' && fromAuth.trim()) return fromAuth.trim();
  const fromSettings = settings?.[key];
  if (typeof fromSettings === 'string' && fromSettings.trim()) return fromSettings.trim();
  return '';
}

async function fetchWithTimeout(
  fetchFn: RailFetchFn,
  url: string,
  init: RequestInit,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetchFn(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * UH-08 — Live Executable Sovereign Rail Adapter Registry.
 *
 * Implements all 8 adapters across KEYFLOW OS's 4 Sovereign Rail Canonical Ports:
 *   1. Identity, Calendar & Comms: `m365_graph`, `icloud_dav`
 *   2. Tabular Sheets:             `google_sheets`
 *   3. Commerce & POS:             `woocommerce`, `square_pos`, `loyverse_pos`
 *   4. Treasury & Caribbean Cards: `wise_business`, `fac_powertranz`
 *
 * Never fabricates success: missing credentials, unsafe SSRF URLs, or upstream
 * 429/5xx HTTP errors fail closed with explicit errors.
 */
@Injectable()
export class SovereignRailAdapterRegistry {
  private readonly logger = new Logger(SovereignRailAdapterRegistry.name);

  listAdapters(): readonly SovereignRailAdapterDescriptor[] {
    return SOVEREIGN_RAIL_ADAPTER_MANIFEST;
  }

  getAdapterDescriptor(key: string): SovereignRailAdapterDescriptor | undefined {
    return SOVEREIGN_RAIL_ADAPTER_MANIFEST.find((a) => a.key === key);
  }

  validateConfig(
    adapterKey: SovereignRailAdapterKey,
    authData: Record<string, unknown>,
    settings?: Record<string, unknown>,
  ): RailConfigValidationResult {
    const desc = this.getAdapterDescriptor(adapterKey);
    if (!desc) {
      return { ok: false, missingFields: [], error: `Unknown sovereign rail adapter: ${adapterKey}` };
    }
    const missingFields = desc.requiredConfigFields.filter(
      (f) => !getStringField(authData, settings, f),
    );
    if (missingFields.length > 0) {
      return {
        ok: false,
        missingFields,
        error: `Missing required configuration fields for ${desc.name}: ${missingFields.join(', ')}`,
      };
    }

    try {
      if (adapterKey === 'icloud_dav') {
        assertSafeHttpsUrl(getStringField(authData, settings, 'davUrl'), 'davUrl');
      } else if (adapterKey === 'woocommerce') {
        assertSafeHttpsUrl(getStringField(authData, settings, 'storeUrl'), 'storeUrl');
      } else if (adapterKey === 'fac_powertranz') {
        const baseUrl = getStringField(authData, settings, 'baseUrl');
        if (baseUrl) assertSafeHttpsUrl(baseUrl, 'baseUrl');
      }
    } catch (err: unknown) {
      return {
        ok: false,
        missingFields: [],
        error: err instanceof Error ? err.message : String(err),
      };
    }

    return { ok: true, missingFields: [] };
  }

  async pullDelta(
    adapterKey: SovereignRailAdapterKey,
    ctx: SovereignRailPullContext,
  ): Promise<SovereignRailPullResult> {
    const check = this.validateConfig(adapterKey, ctx.authData, ctx.settings);
    if (!check.ok) {
      throw new BadRequestException(check.error ?? 'Invalid adapter configuration');
    }

    const fetchFn = ctx.fetchFn ?? globalThis.fetch;

    switch (adapterKey) {
      case 'm365_graph':
        return this.pullM365Graph(ctx, fetchFn);
      case 'icloud_dav':
        return this.pullICloudDav(ctx, fetchFn);
      case 'google_sheets':
        return this.pullGoogleSheets(ctx, fetchFn);
      case 'woocommerce':
        return this.pullWooCommerce(ctx, fetchFn);
      case 'square_pos':
        return this.pullSquarePos(ctx, fetchFn);
      case 'loyverse_pos':
        return this.pullLoyversePos(ctx, fetchFn);
      case 'wise_business':
        return this.pullWiseBusiness(ctx, fetchFn);
      case 'fac_powertranz':
        return this.pullFacPowerTranz(ctx, fetchFn);
    }
  }

  async pushDelta(
    adapterKey: SovereignRailAdapterKey,
    ctx: SovereignRailPushContext,
  ): Promise<SovereignRailPushResult> {
    const desc = this.getAdapterDescriptor(adapterKey);
    if (!desc || !desc.supportsWrite) {
      throw new BadRequestException(`READ_ONLY_RAIL: Adapter "${adapterKey}" does not permit outbound writes`);
    }
    const check = this.validateConfig(adapterKey, ctx.authData, ctx.settings);
    if (!check.ok) {
      throw new BadRequestException(check.error ?? 'Invalid adapter configuration');
    }

    const fetchFn = ctx.fetchFn ?? globalThis.fetch;
    if (adapterKey === 'google_sheets') {
      return this.pushGoogleSheets(ctx, fetchFn);
    }
    if (adapterKey === 'icloud_dav') {
      return this.pushICloudCalDav(ctx, fetchFn);
    }
    if (adapterKey === 'm365_graph') {
      return this.pushM365GraphContacts(ctx, fetchFn);
    }

    throw new BadRequestException(`Outbound push unsupported for adapter "${adapterKey}"`);
  }

  /** Constant-time webhook signature verification for WooCommerce & Square. */
  verifyWebhookSignature(params: {
    readonly adapterKey: 'woocommerce' | 'square_pos';
    readonly rawBody: Buffer | string;
    readonly signatureHeader: string | undefined;
    readonly secret: string;
    readonly notificationUrl?: string;
  }): boolean {
    if (!params.secret || !params.signatureHeader) return false;
    const rawStr = Buffer.isBuffer(params.rawBody) ? params.rawBody.toString('utf8') : params.rawBody;

    const payloadToSign =
      params.adapterKey === 'square_pos'
        ? `${params.notificationUrl ?? ''}${rawStr}`
        : rawStr;

    const expectedB64 = createHmac('sha256', params.secret).update(payloadToSign, 'utf8').digest('base64');
    const expectedBuf = Buffer.from(expectedB64, 'utf8');
    const providedBuf = Buffer.from(params.signatureHeader.trim(), 'utf8');
    if (expectedBuf.length !== providedBuf.length) return false;
    return timingSafeEqual(expectedBuf, providedBuf);
  }

  /* ---------- Concrete Adapter Implementations ---------- */

  private async pullM365Graph(ctx: SovereignRailPullContext, fetchFn: RailFetchFn): Promise<SovereignRailPullResult> {
    const token = getStringField(ctx.authData, ctx.settings, 'accessToken');
    const resource = ctx.resource ?? 'contacts';
    const url = ctx.cursor
      ? assertSafeHttpsUrl(ctx.cursor, 'cursor')
      : `https://graph.microsoft.com/v1.0/me/${resource}/delta`;

    const res = await fetchWithTimeout(fetchFn, url, {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
    });
    if (!res.ok) {
      throw new Error(`Microsoft Graph HTTP ${res.status}`);
    }
    const json: unknown = await res.json();
    const parsed = parseM365GraphDeltaPage(resource, json);
    return {
      adapterKey: 'm365_graph',
      records: parsed.records,
      nextCursor: parsed.nextLink ?? parsed.deltaLink,
      hasMore: Boolean(parsed.nextLink),
    };
  }

  private async pushM365GraphContacts(
    ctx: SovereignRailPushContext,
    fetchFn: RailFetchFn,
  ): Promise<SovereignRailPushResult> {
    const token = getStringField(ctx.authData, ctx.settings, 'accessToken');
    let written = 0;
    for (const rec of ctx.records) {
      const res = await fetchWithTimeout(fetchFn, 'https://graph.microsoft.com/v1.0/me/contacts', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(rec),
      });
      if (!res.ok) throw new Error(`Microsoft Graph write HTTP ${res.status}`);
      written += 1;
    }
    return { adapterKey: 'm365_graph', writtenCount: written, patchCount: written };
  }

  private async pullICloudDav(ctx: SovereignRailPullContext, fetchFn: RailFetchFn): Promise<SovereignRailPullResult> {
    const appleId = getStringField(ctx.authData, ctx.settings, 'appleId');
    const appPassword = getStringField(ctx.authData, ctx.settings, 'appSpecificPassword');
    const davUrl = assertSafeHttpsUrl(getStringField(ctx.authData, ctx.settings, 'davUrl'), 'davUrl');
    const basic = Buffer.from(`${appleId}:${appPassword}`, 'utf8').toString('base64');

    const syncXml = [
      '<?xml version="1.0" encoding="utf-8"?>',
      '<D:sync-collection xmlns:D="DAV:" xmlns:C="urn:ietf:params:xml:ns:caldav">',
      `  <D:sync-token>${ctx.cursor ?? ''}</D:sync-token>`,
      '  <D:sync-level>1</D:sync-level>',
      '  <D:prop><D:getetag/><C:calendar-data/></D:prop>',
      '</D:sync-collection>',
    ].join('\n');

    const res = await fetchWithTimeout(fetchFn, davUrl, {
      method: 'REPORT',
      headers: {
        Authorization: `Basic ${basic}`,
        'Content-Type': 'application/xml; charset=utf-8',
        Depth: '1',
      },
      body: syncXml,
    });
    if (!res.ok && res.status !== 207) {
      throw new Error(`iCloud CalDAV/CardDAV HTTP ${res.status}`);
    }

    const xmlText = await res.text();
    const report = parseWebDavSyncXml(xmlText);
    const records: CanonicalRailRecord[] = [];

    for (const entry of report.entries) {
      if (entry.deleted) {
        records.push({
          adapterKey: 'icloud_dav',
          port: 'identity_calendar_comms',
          entityType: 'event',
          externalId: entry.href,
          etag: entry.etag,
          deleted: true,
          updatedAtIso: null,
          data: { href: entry.href },
        });
        continue;
      }

      if (entry.calendarData) {
        for (const evt of parseICalendarEvents(entry.calendarData)) {
          records.push({
            adapterKey: 'icloud_dav',
            port: 'identity_calendar_comms',
            entityType: 'event',
            externalId: evt.uid,
            etag: entry.etag,
            deleted: false,
            updatedAtIso: evt.dtStart,
            data: { ...evt, href: entry.href },
          });
        }
      }
    }

    return {
      adapterKey: 'icloud_dav',
      records,
      nextCursor: report.syncToken,
      hasMore: false,
    };
  }

  private async pushICloudCalDav(
    ctx: SovereignRailPushContext,
    fetchFn: RailFetchFn,
  ): Promise<SovereignRailPushResult> {
    const appleId = getStringField(ctx.authData, ctx.settings, 'appleId');
    const appPassword = getStringField(ctx.authData, ctx.settings, 'appSpecificPassword');
    const davUrl = assertSafeHttpsUrl(getStringField(ctx.authData, ctx.settings, 'davUrl'), 'davUrl');
    const basic = Buffer.from(`${appleId}:${appPassword}`, 'utf8').toString('base64');

    let written = 0;
    for (const raw of ctx.records) {
      const uid = String(raw.uid ?? '');
      if (!uid) throw new BadRequestException('iCloud CalDAV push requires a non-empty uid');
      const evt: ICalendarEvent = {
        uid,
        summary: String(raw.summary ?? 'KEYFLOWOS Event'),
        dtStart: typeof raw.dtStart === 'string' ? raw.dtStart : null,
        dtEnd: typeof raw.dtEnd === 'string' ? raw.dtEnd : null,
        status: typeof raw.status === 'string' ? raw.status : 'CONFIRMED',
        location: typeof raw.location === 'string' ? raw.location : null,
        description: typeof raw.description === 'string' ? raw.description : null,
      };
      const headers: Record<string, string> = {
        Authorization: `Basic ${basic}`,
        'Content-Type': 'text/calendar; charset=utf-8',
      };
      if (typeof raw.etag === 'string' && raw.etag.trim()) {
        headers['If-Match'] = `"${raw.etag.replace(/"/g, '')}"`;
      }
      const res = await fetchWithTimeout(fetchFn, `${davUrl}/${encodeURIComponent(uid)}.ics`, {
        method: 'PUT',
        headers,
        body: serializeICalendarEvent(evt),
      });
      if (!res.ok) throw new Error(`iCloud CalDAV PUT HTTP ${res.status}`);
      written += 1;
    }
    return { adapterKey: 'icloud_dav', writtenCount: written, patchCount: written };
  }

  private async pullGoogleSheets(
    ctx: SovereignRailPullContext,
    fetchFn: RailFetchFn,
  ): Promise<SovereignRailPullResult> {
    const token = getStringField(ctx.authData, ctx.settings, 'accessToken');
    const spreadsheetId = getStringField(ctx.authData, ctx.settings, 'spreadsheetId');
    const sheetName = getStringField(ctx.authData, ctx.settings, 'sheetName');

    const range = encodeURIComponent(`'${sheetName.replace(/'/g, "''")}'!A1:ZZ5000`);
    const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${range}`;

    const res = await fetchWithTimeout(fetchFn, url, {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
    });
    if (!res.ok) throw new Error(`Google Sheets HTTP ${res.status}`);

    const json = (await res.json()) as { values?: unknown[][] };
    const rows = Array.isArray(json.values) ? json.values : [];
    const mapped = mapSheetRowsToRecords(rows);

    return {
      adapterKey: 'google_sheets',
      records: mapped.map((r) => ({
        adapterKey: 'google_sheets',
        port: 'tabular_sheets',
        entityType: 'sheet_row',
        externalId: r.keyflowId,
        etag: String(r.revision),
        deleted: false,
        updatedAtIso: r.fields._keyflow_updated_at ?? null,
        data: { rowNumber: r.rowNumber, revision: r.revision, fields: r.fields },
      })),
      nextCursor: `rows:${rows.length}`,
      hasMore: false,
    };
  }

  private async pushGoogleSheets(
    ctx: SovereignRailPushContext,
    fetchFn: RailFetchFn,
  ): Promise<SovereignRailPushResult> {
    const token = getStringField(ctx.authData, ctx.settings, 'accessToken');
    const spreadsheetId = getStringField(ctx.authData, ctx.settings, 'spreadsheetId');
    const sheetName = getStringField(ctx.authData, ctx.settings, 'sheetName');

    const range = encodeURIComponent(`'${sheetName.replace(/'/g, "''")}'!A1:ZZ5000`);
    const readRes = await fetchWithTimeout(
      fetchFn,
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${range}`,
      {
        method: 'GET',
        headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
      },
    );
    if (!readRes.ok) throw new Error(`Google Sheets read-before-write HTTP ${readRes.status}`);
    const existingJson = (await readRes.json()) as { values?: unknown[][] };
    const rawRows = Array.isArray(existingJson.values) ? existingJson.values : [];
    const headers =
      rawRows.length > 0
        ? rawRows[0].map((h) => String(h ?? '').trim()).filter(Boolean)
        : ['_keyflow_id', '_keyflow_rev', ...Object.keys(ctx.records[0] ?? {})];

    const existingRows = mapSheetRowsToRecords(rawRows);
    const incomingRecords = ctx.records.map((rec, idx) => ({
      keyflowId: String(rec._keyflow_id ?? rec.keyflowId ?? rec.id ?? `rec_${idx}`),
      revision: Number(rec._keyflow_rev ?? rec.revision ?? 1) || 1,
      fields: rec,
    }));

    const patches = buildSheetsBatchDiff({
      sheetName,
      headers,
      existingRows,
      incomingRecords,
    });

    if (patches.length === 0) {
      return { adapterKey: 'google_sheets', writtenCount: 0, patchCount: 0 };
    }

    const writeRes = await fetchWithTimeout(
      fetchFn,
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          valueInputOption: 'RAW', // RAW prevents Sheets from evaluating any residual formula
          data: patches,
        }),
      },
    );
    if (!writeRes.ok) throw new Error(`Google Sheets batchUpdate HTTP ${writeRes.status}`);

    return {
      adapterKey: 'google_sheets',
      writtenCount: incomingRecords.length,
      patchCount: patches.length,
    };
  }

  private async pullWooCommerce(
    ctx: SovereignRailPullContext,
    fetchFn: RailFetchFn,
  ): Promise<SovereignRailPullResult> {
    const storeUrl = assertSafeHttpsUrl(getStringField(ctx.authData, ctx.settings, 'storeUrl'), 'storeUrl');
    const consumerKey = getStringField(ctx.authData, ctx.settings, 'consumerKey');
    const consumerSecret = getStringField(ctx.authData, ctx.settings, 'consumerSecret');
    const basic = Buffer.from(`${consumerKey}:${consumerSecret}`, 'utf8').toString('base64');
    const page = Math.max(1, Number.parseInt(ctx.cursor ?? '1', 10) || 1);

    const res = await fetchWithTimeout(
      fetchFn,
      `${storeUrl}/wp-json/wc/v3/orders?per_page=50&page=${page}`,
      {
        method: 'GET',
        headers: { Authorization: `Basic ${basic}`, Accept: 'application/json' },
      },
    );
    if (!res.ok) throw new Error(`WooCommerce HTTP ${res.status}`);

    const items = (await res.json()) as Record<string, unknown>[];
    const list = Array.isArray(items) ? items : [];
    const totalPages = Number.parseInt(res.headers.get('x-wp-totalpages') ?? '1', 10) || 1;
    const hasMore = page < totalPages;

    return {
      adapterKey: 'woocommerce',
      records: list.map((raw) => {
        const order = normalizeWooCommerceOrder(raw);
        return {
          adapterKey: 'woocommerce',
          port: 'commerce_pos',
          entityType: 'order',
          externalId: order.externalId,
          deleted: order.status === 'trash',
          updatedAtIso: order.createdAtIso,
          data: { ...order },
        };
      }),
      nextCursor: hasMore ? String(page + 1) : null,
      hasMore,
    };
  }

  private async pullSquarePos(
    ctx: SovereignRailPullContext,
    fetchFn: RailFetchFn,
  ): Promise<SovereignRailPullResult> {
    const token = getStringField(ctx.authData, ctx.settings, 'accessToken');
    const qs = ctx.cursor ? `?cursor=${encodeURIComponent(ctx.cursor)}` : '';
    const res = await fetchWithTimeout(fetchFn, `https://connect.squareup.com/v2/payments${qs}`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        'Square-Version': '2025-10-16',
        Accept: 'application/json',
      },
    });
    if (!res.ok) throw new Error(`Square POS HTTP ${res.status}`);

    const json = (await res.json()) as { payments?: Record<string, unknown>[]; cursor?: string };
    const payments = Array.isArray(json.payments) ? json.payments : [];
    return {
      adapterKey: 'square_pos',
      records: payments.map((raw) => {
        const payment = normalizeSquarePayment(raw);
        return {
          adapterKey: 'square_pos',
          port: 'commerce_pos',
          entityType: 'payment',
          externalId: payment.externalId,
          deleted: false,
          updatedAtIso: payment.createdAtIso,
          data: { ...payment },
        };
      }),
      nextCursor: json.cursor ?? null,
      hasMore: Boolean(json.cursor),
    };
  }

  private async pullLoyversePos(
    ctx: SovereignRailPullContext,
    fetchFn: RailFetchFn,
  ): Promise<SovereignRailPullResult> {
    const token = getStringField(ctx.authData, ctx.settings, 'accessToken');
    const qs = ctx.cursor ? `?cursor=${encodeURIComponent(ctx.cursor)}&limit=50` : '?limit=50';
    const res = await fetchWithTimeout(fetchFn, `https://api.loyverse.com/v1.0/receipts${qs}`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
    });
    if (!res.ok) throw new Error(`Loyverse POS HTTP ${res.status}`);

    const json = (await res.json()) as { receipts?: Record<string, unknown>[]; cursor?: string };
    const receipts = Array.isArray(json.receipts) ? json.receipts : [];
    return {
      adapterKey: 'loyverse_pos',
      records: receipts.map((raw) => {
        const receipt = normalizeLoyverseReceipt(raw);
        return {
          adapterKey: 'loyverse_pos',
          port: 'commerce_pos',
          entityType: 'order',
          externalId: receipt.externalId,
          deleted: false,
          updatedAtIso: receipt.createdAtIso,
          data: { ...receipt },
        };
      }),
      nextCursor: json.cursor ?? null,
      hasMore: Boolean(json.cursor),
    };
  }

  private async pullWiseBusiness(
    ctx: SovereignRailPullContext,
    fetchFn: RailFetchFn,
  ): Promise<SovereignRailPullResult> {
    const token = getStringField(ctx.authData, ctx.settings, 'apiToken');
    const profileId = getStringField(ctx.authData, ctx.settings, 'profileId');
    const offset = Math.max(0, Number.parseInt(ctx.cursor ?? '0', 10) || 0);
    const res = await fetchWithTimeout(
      fetchFn,
      `https://api.wise.com/v1/transfers?profile=${encodeURIComponent(profileId)}&limit=50&offset=${offset}`,
      {
        method: 'GET',
        headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
      },
    );
    if (!res.ok) throw new Error(`Wise Business HTTP ${res.status}`);

    const items = (await res.json()) as Record<string, unknown>[];
    const transfers = Array.isArray(items) ? items : [];
    const hasMore = transfers.length === 50;
    return {
      adapterKey: 'wise_business',
      records: transfers.map((raw) => {
        const tx = normalizeWiseTransfer(raw);
        return {
          adapterKey: 'wise_business',
          port: 'treasury_payout',
          entityType: 'transfer',
          externalId: tx.externalId,
          deleted: false,
          updatedAtIso: tx.occurredAtIso,
          data: { ...tx },
        };
      }),
      nextCursor: hasMore ? String(offset + transfers.length) : null,
      hasMore,
    };
  }

  private async pullFacPowerTranz(
    ctx: SovereignRailPullContext,
    fetchFn: RailFetchFn,
  ): Promise<SovereignRailPullResult> {
    const powerTranzId = getStringField(ctx.authData, ctx.settings, 'powerTranzId');
    const powerTranzPassword = getStringField(ctx.authData, ctx.settings, 'powerTranzPassword');
    const rawBase = getStringField(ctx.authData, ctx.settings, 'baseUrl') || 'https://gateway.ptranz.com/api';
    const baseUrl = assertSafeHttpsUrl(rawBase, 'baseUrl');
    const qs = ctx.cursor ? `?from=${encodeURIComponent(ctx.cursor)}` : '';

    const res = await fetchWithTimeout(fetchFn, `${baseUrl}/spi/transactions${qs}`, {
      method: 'GET',
      headers: {
        'PowerTranz-PowerTranzId': powerTranzId,
        'PowerTranz-PowerTranzPassword': powerTranzPassword,
        Accept: 'application/json',
      },
    });
    if (!res.ok) {
      this.logger.warn(`FAC PowerTranz settlement fetch returned HTTP ${res.status}`);
      throw new Error(`FAC PowerTranz HTTP ${res.status}`);
    }

    const json = (await res.json()) as { transactions?: Record<string, unknown>[]; nextCursor?: string } | Record<string, unknown>[];
    const items = Array.isArray(json) ? json : Array.isArray(json.transactions) ? json.transactions : [];
    const nextCursor = !Array.isArray(json) && typeof json.nextCursor === 'string' ? json.nextCursor : null;

    return {
      adapterKey: 'fac_powertranz',
      records: items.map((raw) => {
        const tx = normalizeFacPowerTranzResponse(raw);
        return {
          adapterKey: 'fac_powertranz',
          port: 'treasury_payout',
          entityType: 'payment',
          externalId: tx.externalId,
          deleted: false,
          updatedAtIso: tx.occurredAtIso,
          data: { ...tx },
        };
      }),
      nextCursor,
      hasMore: Boolean(nextCursor),
    };
  }
}
