import { db } from '@keyflow/db';
import type { SyncFieldMap } from '@keyflow/shared';
import {
  SyncProviderHttpError,
  type DurableSyncAdapter,
  type SyncInboundRecord,
  type SyncPageResult,
} from '../sync-engine.service';
import {
  ExternalObjectMapRepository,
  computeMappingDataHash,
} from '../external-object-map.repository';

export type ProviderFetchFn = (
  url: string,
  init?: RequestInit,
) => Promise<{
  ok: boolean;
  status: number;
  headers: { get(name: string): string | null };
  json(): Promise<unknown>;
  text(): Promise<string>;
}>;

const SHOPIFY_SHOP_RE = /^[a-z0-9][a-z0-9-]{0,61}\.myshopify\.com$/i;
const PROTECTED_FINANCIAL_FIELDS = ['totalCents', 'invoiceStatus', 'paidAmount', 'balanceDue'] as const;

export function parseRetryAfterMs(headerVal: string | null): number | null {
  if (!headerVal) return null;
  const trimmed = headerVal.trim();
  if (/^\d+$/.test(trimmed)) {
    return Number(trimmed) * 1000;
  }
  const ts = Date.parse(trimmed);
  if (Number.isFinite(ts)) {
    return Math.max(0, ts - Date.now());
  }
  return null;
}

function readCredential(
  authData: Record<string, unknown> | null,
  keys: readonly string[],
  providerLabel: string,
): string {
  if (authData) {
    for (const k of keys) {
      const val = authData[k];
      if (typeof val === 'string' && val.trim().length > 0) {
        return val.trim();
      }
    }
  }
  throw new SyncProviderHttpError(
    `${providerLabel}: missing required credentials in connection authData`,
    401,
    null,
  );
}

async function fetchProviderJson(
  fetchImpl: ProviderFetchFn,
  url: string,
  headers: Record<string, string>,
  providerLabel: string,
): Promise<{ data: Record<string, unknown>; headers: { get(name: string): string | null } }> {
  const res = await fetchImpl(url, { method: 'GET', headers });
  if (!res.ok) {
    const retryAfterMs = parseRetryAfterMs(res.headers.get('retry-after'));
    const bodySnippet = (await res.text().catch(() => '')).slice(0, 200);
    throw new SyncProviderHttpError(
      `${providerLabel} HTTP ${res.status}: ${bodySnippet || 'provider error'}`,
      res.status,
      retryAfterMs,
    );
  }
  const parsed = (await res.json()) as Record<string, unknown>;
  return { data: parsed, headers: res.headers };
}

function toFieldMap(
  fields: Readonly<Record<string, unknown>>,
  updatedAtMs: number,
  origin: 'keyflow' | 'external',
): SyncFieldMap {
  const out: Record<string, { value: unknown; updatedAtMs: number; origin: 'keyflow' | 'external'; version: number }> = {};
  for (const [k, v] of Object.entries(fields)) {
    out[k] = { value: v, updatedAtMs, origin, version: 1 };
  }
  return out;
}

function parseTimestampMs(raw: unknown, fallbackMs: number): number {
  if (typeof raw === 'string' && raw.trim()) {
    const parsed = Date.parse(raw);
    if (Number.isFinite(parsed)) return parsed;
  }
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return raw < 1e12 ? raw * 1000 : raw;
  }
  return fallbackMs;
}

function splitFullName(fullName: string | null | undefined): { firstName: string; lastName: string } {
  const clean = (fullName ?? '').trim();
  if (!clean) return { firstName: 'Unknown', lastName: '' };
  const idx = clean.indexOf(' ');
  if (idx === -1) return { firstName: clean, lastName: '' };
  return { firstName: clean.slice(0, idx), lastName: clean.slice(idx + 1).trim() };
}

/**
 * Shared local-contact persistence bridge backed by `ExternalObjectMapRepository`
 * + `db.contact`. Used by Google Contacts, Stripe, and Shopify adapters so every
 * synced external customer/contact carries a durable tenant-scoped mapping row.
 */
async function loadMappedContactState(
  mapRepo: ExternalObjectMapRepository,
  providerKey: string,
  externalType: string,
  businessId: string,
  externalId: string,
): Promise<{
  exists: boolean;
  baseValues: Readonly<Record<string, unknown>>;
  keyflowFields: SyncFieldMap;
}> {
  const mapping = await mapRepo.findByExternalId({
    businessId,
    providerKey,
    externalType,
    externalId,
  });
  if (!mapping) {
    return { exists: false, baseValues: {}, keyflowFields: {} };
  }
  const contact = await db.contact.findFirst({
    where: { id: mapping.internalId, businessId, deletedAt: null },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      email: true,
      phone: true,
      companyName: true,
      updatedAt: true,
    },
  });
  if (!contact) {
    return { exists: false, baseValues: {}, keyflowFields: {} };
  }
  const baseValues: Record<string, unknown> = {
    firstName: contact.firstName ?? '',
    lastName: contact.lastName ?? '',
    email: contact.email ?? '',
    phone: contact.phone ?? '',
    companyName: contact.companyName ?? '',
  };
  return {
    exists: true,
    baseValues,
    keyflowFields: toFieldMap(baseValues, contact.updatedAt.getTime(), 'keyflow'),
  };
}

async function applyMappedContactInbound(
  mapRepo: ExternalObjectMapRepository,
  providerKey: string,
  externalType: string,
  businessId: string,
  externalId: string,
  mergedValues: Readonly<Record<string, unknown>>,
): Promise<void> {
  const mapping = await mapRepo.findByExternalId({
    businessId,
    providerKey,
    externalType,
    externalId,
  });
  const firstName = typeof mergedValues.firstName === 'string' && mergedValues.firstName.trim()
    ? mergedValues.firstName.trim()
    : 'Synced';
  const lastName = typeof mergedValues.lastName === 'string' ? mergedValues.lastName.trim() : '';
  const email = typeof mergedValues.email === 'string' && mergedValues.email.trim()
    ? mergedValues.email.trim().toLowerCase()
    : null;
  const phone = typeof mergedValues.phone === 'string' && mergedValues.phone.trim()
    ? mergedValues.phone.trim()
    : null;
  const companyName = typeof mergedValues.companyName === 'string' && mergedValues.companyName.trim()
    ? mergedValues.companyName.trim()
    : null;

  let internalId = mapping?.internalId ?? null;
  if (internalId) {
    const existing = await db.contact.findFirst({
      where: { id: internalId, businessId, deletedAt: null },
      select: { id: true },
    });
    if (existing) {
      await db.contact.update({
        where: { id: existing.id },
        data: { firstName, lastName, email, phone, companyName },
      });
    } else {
      internalId = null;
    }
  }
  if (!internalId && email) {
    const byEmail = await db.contact.findFirst({
      where: { businessId, email, deletedAt: null },
      select: { id: true },
    });
    if (byEmail) {
      internalId = byEmail.id;
      await db.contact.update({
        where: { id: byEmail.id },
        data: { firstName, lastName, phone: phone ?? undefined, companyName: companyName ?? undefined },
      });
    }
  }
  if (!internalId) {
    const created = await db.contact.create({
      data: {
        businessId,
        firstName,
        lastName,
        email,
        phone,
        companyName,
        source: `sync:${providerKey}`,
        status: 'LEAD',
      },
      select: { id: true },
    });
    internalId = created.id;
  }

  await mapRepo.upsertMapping({
    businessId,
    providerKey,
    externalType,
    externalId,
    internalType: 'Contact',
    internalId,
    dataHash: computeMappingDataHash(mergedValues),
  });
}

// ═══════════════════════════════════════════════════════════════════════════
// 1. Google Calendar v3 Pull/Push Adapter (`google_calendar`)
// ═══════════════════════════════════════════════════════════════════════════

export class GoogleCalendarSyncAdapter implements DurableSyncAdapter {
  readonly resourceType = 'calendar_event';
  readonly conflictPolicy = 'NEWEST_TIMESTAMP_TIEBREAK' as const;
  readonly protectedFinancialFields = PROTECTED_FINANCIAL_FIELDS;

  constructor(
    private readonly mapRepo: ExternalObjectMapRepository,
    private readonly fetchImpl: ProviderFetchFn = (url, init) => fetch(url, init),
  ) {}

  async fetchPage(ctx: {
    readonly businessId: string;
    readonly connectionId: string;
    readonly cursorToken: string | null;
    readonly direction: 'inbound' | 'outbound' | 'bidirectional';
    readonly authData: Record<string, unknown> | null;
  }): Promise<SyncPageResult> {
    const token = readCredential(ctx.authData, ['accessToken', 'access_token'], 'Google Calendar');
    const calendarId = encodeURIComponent(
      typeof ctx.authData?.calendarId === 'string' && ctx.authData.calendarId.trim()
        ? ctx.authData.calendarId.trim()
        : 'primary',
    );
    const params = new URLSearchParams({ singleEvents: 'true', maxResults: '100' });
    if (ctx.cursorToken) {
      if (ctx.cursorToken.startsWith('sync:')) {
        params.set('syncToken', ctx.cursorToken.slice(5));
      } else {
        params.set('pageToken', ctx.cursorToken);
      }
    }
    const url = `https://www.googleapis.com/calendar/v3/calendars/${calendarId}/events?${params.toString()}`;
    const { data } = await fetchProviderJson(
      this.fetchImpl,
      url,
      { Authorization: `Bearer ${token}`, Accept: 'application/json' },
      'Google Calendar',
    );

    const items = Array.isArray(data.items) ? (data.items as Array<Record<string, unknown>>) : [];
    const records: SyncInboundRecord[] = [];
    for (const item of items) {
      const extId = typeof item.id === 'string' ? item.id.trim() : '';
      if (!extId) continue;
      const startObj = (item.start as Record<string, unknown> | undefined) ?? {};
      const endObj = (item.end as Record<string, unknown> | undefined) ?? {};
      const startAt = String(startObj.dateTime ?? startObj.date ?? '');
      const endAt = String(endObj.dateTime ?? endObj.date ?? startAt);
      const projected: Record<string, unknown> = {
        title: typeof item.summary === 'string' ? item.summary : '(Untitled event)',
        description: typeof item.description === 'string' ? item.description : '',
        startAt,
        endAt,
        status: typeof item.status === 'string' ? item.status : 'confirmed',
      };
      const updatedAtMs = parseTimestampMs(item.updated, Date.now());
      const extProps = ((item.extendedProperties as Record<string, unknown> | undefined)?.private ??
        {}) as Record<string, unknown>;
      records.push({
        externalId: extId,
        projectedFields: projected,
        externalFields: toFieldMap(projected, updatedAtMs, 'external'),
        originTrace: typeof extProps.keyflowOriginTrace === 'string' ? extProps.keyflowOriginTrace : null,
      });
    }

    const nextPageToken = typeof data.nextPageToken === 'string' && data.nextPageToken ? data.nextPageToken : null;
    const nextSyncToken = typeof data.nextSyncToken === 'string' && data.nextSyncToken ? `sync:${data.nextSyncToken}` : null;
    return {
      records,
      nextCursorToken: nextPageToken ?? nextSyncToken,
      hasMore: nextPageToken !== null,
    };
  }

  async loadLocalState(ctx: {
    readonly businessId: string;
    readonly connectionId: string;
    readonly resourceType: string;
    readonly externalId: string;
  }) {
    const mapping = await this.mapRepo.findByExternalId({
      businessId: ctx.businessId,
      providerKey: 'google_calendar',
      externalType: this.resourceType,
      externalId: ctx.externalId,
    });
    if (!mapping) return { exists: false, baseValues: {}, keyflowFields: {} };
    const event = await db.calendarEvent.findFirst({
      where: { id: mapping.internalId, businessId: ctx.businessId },
      select: { id: true, title: true, description: true, startAt: true, endAt: true, status: true, updatedAt: true },
    });
    if (!event) return { exists: false, baseValues: {}, keyflowFields: {} };
    const baseValues: Record<string, unknown> = {
      title: event.title,
      description: event.description ?? '',
      startAt: event.startAt.toISOString(),
      endAt: event.endAt ? event.endAt.toISOString() : event.startAt.toISOString(),
      status: event.status,
    };
    return {
      exists: true,
      baseValues,
      keyflowFields: toFieldMap(baseValues, event.updatedAt.getTime(), 'keyflow'),
    };
  }

  async applyInbound(ctx: {
    readonly businessId: string;
    readonly connectionId: string;
    readonly resourceType: string;
    readonly externalId: string;
    readonly delta: Readonly<Record<string, unknown>>;
    readonly mergedValues: Readonly<Record<string, unknown>>;
  }): Promise<void> {
    const mapping = await this.mapRepo.findByExternalId({
      businessId: ctx.businessId,
      providerKey: 'google_calendar',
      externalType: this.resourceType,
      externalId: ctx.externalId,
    });
    const startDate = new Date(String(ctx.mergedValues.startAt || new Date().toISOString()));
    const endDate = new Date(String(ctx.mergedValues.endAt || startDate.toISOString()));
    if (Number.isNaN(startDate.getTime())) {
      throw new Error(`Invalid Google Calendar startAt for event ${ctx.externalId}`);
    }
    const title = String(ctx.mergedValues.title || '(Untitled event)');
    const description = typeof ctx.mergedValues.description === 'string' ? ctx.mergedValues.description : null;
    const status = String(ctx.mergedValues.status || 'CONFIRMED').toUpperCase();

    let internalId = mapping?.internalId ?? null;
    if (internalId) {
      const exists = await db.calendarEvent.findFirst({
        where: { id: internalId, businessId: ctx.businessId },
        select: { id: true },
      });
      if (exists) {
        await db.calendarEvent.update({
          where: { id: exists.id },
          data: { title, description, startAt: startDate, endAt: Number.isNaN(endDate.getTime()) ? startDate : endDate, status },
        });
      } else {
        internalId = null;
      }
    }
    if (!internalId) {
      const created = await db.calendarEvent.create({
        data: {
          businessId: ctx.businessId,
          title,
          description,
          type: 'EXTERNAL_SYNC',
          module: 'calendar',
          sourceType: 'google_calendar',
          sourceId: ctx.externalId,
          startAt: startDate,
          endAt: Number.isNaN(endDate.getTime()) ? startDate : endDate,
          status,
        },
        select: { id: true },
      });
      internalId = created.id;
    }

    await this.mapRepo.upsertMapping({
      businessId: ctx.businessId,
      providerKey: 'google_calendar',
      externalType: this.resourceType,
      externalId: ctx.externalId,
      internalType: 'CalendarEvent',
      internalId,
      dataHash: computeMappingDataHash(ctx.mergedValues),
    });
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// 2. Google Contacts (People API v1) Pull Adapter (`google_contacts`)
// ═══════════════════════════════════════════════════════════════════════════

export class GoogleContactsSyncAdapter implements DurableSyncAdapter {
  readonly resourceType = 'contact';
  readonly conflictPolicy = 'NEWEST_TIMESTAMP_TIEBREAK' as const;
  readonly protectedFinancialFields = PROTECTED_FINANCIAL_FIELDS;

  constructor(
    private readonly mapRepo: ExternalObjectMapRepository,
    private readonly fetchImpl: ProviderFetchFn = (url, init) => fetch(url, init),
  ) {}

  async fetchPage(ctx: {
    readonly businessId: string;
    readonly connectionId: string;
    readonly cursorToken: string | null;
    readonly direction: 'inbound' | 'outbound' | 'bidirectional';
    readonly authData: Record<string, unknown> | null;
  }): Promise<SyncPageResult> {
    const token = readCredential(ctx.authData, ['accessToken', 'access_token'], 'Google Contacts');
    const params = new URLSearchParams({
      personFields: 'names,emailAddresses,phoneNumbers,organizations,metadata',
      pageSize: '100',
    });
    if (ctx.cursorToken) {
      if (ctx.cursorToken.startsWith('sync:')) {
        params.set('syncToken', ctx.cursorToken.slice(5));
      } else {
        params.set('pageToken', ctx.cursorToken);
      }
    }
    const url = `https://people.googleapis.com/v1/people/me/connections?${params.toString()}`;
    const { data } = await fetchProviderJson(
      this.fetchImpl,
      url,
      { Authorization: `Bearer ${token}`, Accept: 'application/json' },
      'Google Contacts',
    );

    const people = Array.isArray(data.connections) ? (data.connections as Array<Record<string, unknown>>) : [];
    const records: SyncInboundRecord[] = [];
    for (const p of people) {
      const extId = typeof p.resourceName === 'string' ? p.resourceName.trim() : '';
      if (!extId) continue;
      const names = Array.isArray(p.names) ? (p.names as Array<Record<string, unknown>>) : [];
      const emails = Array.isArray(p.emailAddresses) ? (p.emailAddresses as Array<Record<string, unknown>>) : [];
      const phones = Array.isArray(p.phoneNumbers) ? (p.phoneNumbers as Array<Record<string, unknown>>) : [];
      const orgs = Array.isArray(p.organizations) ? (p.organizations as Array<Record<string, unknown>>) : [];
      const sources = Array.isArray((p.metadata as Record<string, unknown> | undefined)?.sources)
        ? ((p.metadata as Record<string, unknown>).sources as Array<Record<string, unknown>>)
        : [];
      const projected: Record<string, unknown> = {
        firstName: String(names[0]?.givenName ?? splitFullName(String(names[0]?.displayName ?? '')).firstName),
        lastName: String(names[0]?.familyName ?? splitFullName(String(names[0]?.displayName ?? '')).lastName),
        email: String(emails[0]?.value ?? ''),
        phone: String(phones[0]?.value ?? ''),
        companyName: String(orgs[0]?.name ?? ''),
      };
      const updatedAtMs = parseTimestampMs(sources[0]?.updateTime, Date.now());
      records.push({
        externalId: extId,
        projectedFields: projected,
        externalFields: toFieldMap(projected, updatedAtMs, 'external'),
      });
    }

    const nextPageToken = typeof data.nextPageToken === 'string' && data.nextPageToken ? data.nextPageToken : null;
    const nextSyncToken = typeof data.nextSyncToken === 'string' && data.nextSyncToken ? `sync:${data.nextSyncToken}` : null;
    return {
      records,
      nextCursorToken: nextPageToken ?? nextSyncToken,
      hasMore: nextPageToken !== null,
    };
  }

  loadLocalState(ctx: { readonly businessId: string; readonly externalId: string }) {
    return loadMappedContactState(this.mapRepo, 'google_contacts', this.resourceType, ctx.businessId, ctx.externalId);
  }

  applyInbound(ctx: { readonly businessId: string; readonly externalId: string; readonly mergedValues: Readonly<Record<string, unknown>> }) {
    return applyMappedContactInbound(
      this.mapRepo,
      'google_contacts',
      this.resourceType,
      ctx.businessId,
      ctx.externalId,
      ctx.mergedValues,
    );
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// 3. Stripe Customers v1 Pull Adapter (`stripe`)
// ═══════════════════════════════════════════════════════════════════════════

export class StripeSyncAdapter implements DurableSyncAdapter {
  readonly resourceType = 'customer';
  readonly conflictPolicy = 'NEWEST_TIMESTAMP_TIEBREAK' as const;
  readonly protectedFinancialFields = PROTECTED_FINANCIAL_FIELDS;

  constructor(
    private readonly mapRepo: ExternalObjectMapRepository,
    private readonly fetchImpl: ProviderFetchFn = (url, init) => fetch(url, init),
  ) {}

  async fetchPage(ctx: {
    readonly businessId: string;
    readonly connectionId: string;
    readonly cursorToken: string | null;
    readonly direction: 'inbound' | 'outbound' | 'bidirectional';
    readonly authData: Record<string, unknown> | null;
  }): Promise<SyncPageResult> {
    const apiKey = readCredential(ctx.authData, ['secretKey', 'apiKey', 'accessToken'], 'Stripe');
    const params = new URLSearchParams({ limit: '100' });
    if (ctx.cursorToken) params.set('starting_after', ctx.cursorToken);
    const url = `https://api.stripe.com/v1/customers?${params.toString()}`;
    const { data } = await fetchProviderJson(
      this.fetchImpl,
      url,
      { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
      'Stripe',
    );

    const rows = Array.isArray(data.data) ? (data.data as Array<Record<string, unknown>>) : [];
    const records: SyncInboundRecord[] = [];
    let lastId: string | null = null;
    for (const row of rows) {
      const extId = typeof row.id === 'string' ? row.id.trim() : '';
      if (!extId) continue;
      lastId = extId;
      const { firstName, lastName } = splitFullName(typeof row.name === 'string' ? row.name : '');
      const projected: Record<string, unknown> = {
        firstName,
        lastName,
        email: typeof row.email === 'string' ? row.email : '',
        phone: typeof row.phone === 'string' ? row.phone : '',
        companyName: '',
      };
      const updatedAtMs = parseTimestampMs(row.created, Date.now());
      const meta = (row.metadata as Record<string, unknown> | undefined) ?? {};
      records.push({
        externalId: extId,
        projectedFields: projected,
        externalFields: toFieldMap(projected, updatedAtMs, 'external'),
        originTrace: typeof meta.keyflowOriginTrace === 'string' ? meta.keyflowOriginTrace : null,
      });
    }

    const hasMore = data.has_more === true && lastId !== null;
    return {
      records,
      nextCursorToken: hasMore ? lastId : null,
      hasMore,
    };
  }

  loadLocalState(ctx: { readonly businessId: string; readonly externalId: string }) {
    return loadMappedContactState(this.mapRepo, 'stripe', this.resourceType, ctx.businessId, ctx.externalId);
  }

  applyInbound(ctx: { readonly businessId: string; readonly externalId: string; readonly mergedValues: Readonly<Record<string, unknown>> }) {
    return applyMappedContactInbound(
      this.mapRepo,
      'stripe',
      this.resourceType,
      ctx.businessId,
      ctx.externalId,
      ctx.mergedValues,
    );
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// 4. Shopify Customers Admin REST Pull Adapter (`shopify`)
// ═══════════════════════════════════════════════════════════════════════════

function extractShopifyNextPageInfo(linkHeader: string | null): string | null {
  if (!linkHeader) return null;
  for (const part of linkHeader.split(',')) {
    if (!/rel="next"/i.test(part)) continue;
    const match = /<([^>]+)>/.exec(part);
    if (!match) continue;
    try {
      const parsed = new URL(match[1]);
      const pageInfo = parsed.searchParams.get('page_info');
      if (pageInfo) return pageInfo;
    } catch {
      continue;
    }
  }
  return null;
}

export class ShopifySyncAdapter implements DurableSyncAdapter {
  readonly resourceType = 'customer';
  readonly conflictPolicy = 'NEWEST_TIMESTAMP_TIEBREAK' as const;
  readonly protectedFinancialFields = PROTECTED_FINANCIAL_FIELDS;

  constructor(
    private readonly mapRepo: ExternalObjectMapRepository,
    private readonly fetchImpl: ProviderFetchFn = (url, init) => fetch(url, init),
  ) {}

  async fetchPage(ctx: {
    readonly businessId: string;
    readonly connectionId: string;
    readonly cursorToken: string | null;
    readonly direction: 'inbound' | 'outbound' | 'bidirectional';
    readonly authData: Record<string, unknown> | null;
  }): Promise<SyncPageResult> {
    const accessToken = readCredential(ctx.authData, ['accessToken', 'adminAccessToken', 'apiToken'], 'Shopify');
    const rawDomain = typeof ctx.authData?.shopDomain === 'string' ? ctx.authData.shopDomain.trim().toLowerCase() : '';
    if (!SHOPIFY_SHOP_RE.test(rawDomain)) {
      throw new SyncProviderHttpError(
        'Shopify: invalid or missing shopDomain (must match <shop>.myshopify.com)',
        400,
        null,
      );
    }
    const params = new URLSearchParams({ limit: '100' });
    if (ctx.cursorToken) params.set('page_info', ctx.cursorToken);
    const url = `https://${rawDomain}/admin/api/2025-01/customers.json?${params.toString()}`;
    const { data, headers } = await fetchProviderJson(
      this.fetchImpl,
      url,
      { 'X-Shopify-Access-Token': accessToken, Accept: 'application/json' },
      'Shopify',
    );

    const customers = Array.isArray(data.customers) ? (data.customers as Array<Record<string, unknown>>) : [];
    const records: SyncInboundRecord[] = [];
    for (const c of customers) {
      const extId = c.id !== undefined && c.id !== null ? String(c.id).trim() : '';
      if (!extId) continue;
      const defaultAddr = (c.default_address as Record<string, unknown> | undefined) ?? {};
      const projected: Record<string, unknown> = {
        firstName: typeof c.first_name === 'string' ? c.first_name : '',
        lastName: typeof c.last_name === 'string' ? c.last_name : '',
        email: typeof c.email === 'string' ? c.email : '',
        phone: typeof c.phone === 'string' ? c.phone : '',
        companyName: typeof defaultAddr.company === 'string' ? defaultAddr.company : '',
      };
      const updatedAtMs = parseTimestampMs(c.updated_at ?? c.created_at, Date.now());
      records.push({
        externalId: extId,
        projectedFields: projected,
        externalFields: toFieldMap(projected, updatedAtMs, 'external'),
      });
    }

    const nextPageInfo = extractShopifyNextPageInfo(headers.get('link'));
    return {
      records,
      nextCursorToken: nextPageInfo,
      hasMore: nextPageInfo !== null,
    };
  }

  loadLocalState(ctx: { readonly businessId: string; readonly externalId: string }) {
    return loadMappedContactState(this.mapRepo, 'shopify', this.resourceType, ctx.businessId, ctx.externalId);
  }

  applyInbound(ctx: { readonly businessId: string; readonly externalId: string; readonly mergedValues: Readonly<Record<string, unknown>> }) {
    return applyMappedContactInbound(
      this.mapRepo,
      'shopify',
      this.resourceType,
      ctx.businessId,
      ctx.externalId,
      ctx.mergedValues,
    );
  }
}
