import 'reflect-metadata';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NotFoundException } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import {
  MarketingStrategyService,
  MAX_STORED_MARKETING_BRIEFS,
  type StoredMarketingBrief,
} from './marketing-strategy.service';
import { MarketingAiController } from './marketing-ai.controller';
import { AuthGuard } from '../../core/auth/auth.guard';
import { BusinessGuard } from '../../core/auth/business.guard';
import { ModuleScopeGuard, MODULE_SCOPE_KEY } from '../../core/auth/module-scope.guard';
import type { PrismaService } from '../../core/prisma/prisma.service';
import type { AiUsagePort } from '../../core/ports/ai-usage.port';

const sendEmailMock = vi.fn();

vi.mock('../commerce/gmail.service', () => ({
  GmailService: class MockGmailService {
    sendEmail = sendEmailMock;
  },
}));

type BusinessRow = {
  id: string;
  name: string;
  tagline?: string | null;
  industry?: string | null;
  archetype?: string | null;
  revenueModel?: string | null;
  city?: string | null;
  country?: string | null;
  website?: string | null;
  currency?: string | null;
  instagram?: string | null;
  facebook?: string | null;
  tiktok?: string | null;
  twitter?: string | null;
  linkedin?: string | null;
  youtube?: string | null;
  gmailEmail?: string | null;
  gmailAccessToken?: string | null;
  gmailRefreshToken?: string | null;
  metaData?: Record<string, unknown> | null;
};

function makeHarness(initial: Record<string, BusinessRow>) {
  const store = new Map<string, BusinessRow>(
    Object.entries(initial).map(([k, v]) => [k, structuredClone(v)]),
  );

  const client = {
    $queryRaw: vi.fn(async () => [{ id: 'locked' }]),
    business: {
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => {
        const row = store.get(where.id);
        return row ? structuredClone(row) : null;
      }),
      findFirst: vi.fn(async ({ where }: { where: { id: string } }) => {
        const row = store.get(where.id);
        return row ? structuredClone(row) : null;
      }),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: { metaData?: Record<string, unknown> } }) => {
        const row = store.get(where.id);
        if (!row) throw new Error(`Missing business ${where.id}`);
        if (data.metaData !== undefined) {
          row.metaData = structuredClone(data.metaData);
        }
        return structuredClone(row);
      }),
    },
    contact: { count: vi.fn(async () => 12) },
    product: { count: vi.fn(async () => 4) },
    invoice: { aggregate: vi.fn(async () => ({ _sum: { total: 2500 }, _count: 3 })) },
    booking: { count: vi.fn(async () => 7) },
    emailCampaign: { count: vi.fn(async () => 2) },
    service: { count: vi.fn(async () => 5) },
    $transaction: vi.fn(async <T>(fn: (tx: typeof client) => Promise<T>): Promise<T> => fn(client)),
  };

  const prisma = { client } as unknown as PrismaService;
  const aiUsage = {} as unknown as AiUsagePort;
  const service = new MarketingStrategyService(prisma, aiUsage);
  return { service, store, client };
}

describe('MarketingStrategyService — marketing brief persistence (FU-MKT-BRIEF-NOT-STORED)', () => {
  beforeEach(() => {
    sendEmailMock.mockReset();
  });

  it('stores the brief durably and marks deliveryStatus=emailed when Gmail succeeds', async () => {
    sendEmailMock.mockResolvedValueOnce({ id: 'msg-1' });
    const { service } = makeHarness({
      biz_a: {
        id: 'biz_a',
        name: 'Caribbean Hearing Solutions',
        currency: 'TTD',
        gmailAccessToken: 'tok-live',
        metaData: { unrelatedKey: 'preserve-me' },
      },
    });

    const res = await service.submitMarketingBrief('biz_a', {
      businessName: 'Caribbean Hearing Solutions',
      targetAudience: 'Adults 50+ in Trinidad & Tobago',
      deliverables: ['Social posts', 'Email sequence'],
      emptyField: '',
    });

    expect(res.success).toBe(true);
    expect(res.stored).toBe(true);
    expect(res.method).toBe('gmail');
    expect(typeof res.briefId).toBe('string');
    expect(sendEmailMock).toHaveBeenCalledTimes(1);

    const readBack = await service.getMarketingBrief('biz_a');
    expect(readBack.latest).not.toBeNull();
    expect(readBack.latest?.id).toBe(res.briefId);
    expect(readBack.latest?.deliveryStatus).toBe('emailed');
    expect(readBack.latest?.deliveryMethod).toBe('gmail');
    expect(readBack.latest?.brief).toEqual({
      businessName: 'Caribbean Hearing Solutions',
      targetAudience: 'Adults 50+ in Trinidad & Tobago',
      deliverables: ['Social posts', 'Email sequence'],
    });
    expect(readBack.history).toHaveLength(1);
  });

  it('persists the brief and preserves unrelated Business.metaData keys when Gmail is not connected', async () => {
    const { service, store } = makeHarness({
      biz_b: {
        id: 'biz_b',
        name: 'Hair by Jill',
        currency: 'TTD',
        gmailAccessToken: null,
        metaData: { existingSetting: { enabled: true } },
      },
    });

    const res = await service.submitMarketingBrief('biz_b', {
      targetAudience: 'Local salon clients',
      deliverables: ['Instagram reels'],
    });

    expect(res.success).toBe(false);
    expect(res.stored).toBe(true);
    expect(res.method).toBe('pending');
    expect(sendEmailMock).not.toHaveBeenCalled();

    const readBack = await service.getMarketingBrief('biz_b');
    expect(readBack.latest?.id).toBe(res.briefId);
    expect(readBack.latest?.deliveryStatus).toBe('stored_only');
    expect(readBack.latest?.deliveryMethod).toBe('stored');
    expect(store.get('biz_b')?.metaData?.existingSetting).toEqual({ enabled: true });
  });

  it('keeps the stored brief and records email_failed when Gmail throws', async () => {
    sendEmailMock.mockRejectedValueOnce(new Error('Gmail quota exceeded'));
    const { service } = makeHarness({
      biz_c: {
        id: 'biz_c',
        name: 'Continental HVAC',
        gmailAccessToken: 'tok-expired',
        metaData: {},
      },
    });

    const res = await service.submitMarketingBrief('biz_c', {
      targetAudience: 'Commercial property managers',
      deliverables: ['Brochure'],
    });

    expect(res.success).toBe(false);
    expect(res.stored).toBe(true);
    expect(res.method).toBe('pending');

    const readBack = await service.getMarketingBrief('biz_c');
    expect(readBack.latest?.id).toBe(res.briefId);
    expect(readBack.latest?.deliveryStatus).toBe('email_failed');
    expect(readBack.latest?.emailError).toContain('Gmail quota exceeded');
  });

  it('caps stored history at MAX_STORED_MARKETING_BRIEFS and strips prototype-pollution keys', async () => {
    const priorHistory: StoredMarketingBrief[] = Array.from({ length: MAX_STORED_MARKETING_BRIEFS }, (_, idx) => ({
      id: `prior-${idx}`,
      submittedAt: new Date(2026, 0, idx + 1).toISOString(),
      brief: { targetAudience: `Audience ${idx}` },
      snapshot: {},
      deliveryStatus: 'stored_only',
      deliveryMethod: 'stored',
    }));

    const { service } = makeHarness({
      biz_cap: {
        id: 'biz_cap',
        name: 'Cap Test Co',
        gmailAccessToken: null,
        metaData: {
          marketingBrief: priorHistory[0],
          marketingBriefHistory: priorHistory,
        },
      },
    });

    const payload: Record<string, unknown> = { targetAudience: 'Newest Audience' };
    Object.defineProperty(payload, 'constructor', { value: 'bad', enumerable: true });
    Object.defineProperty(payload, 'prototype', { value: 'bad', enumerable: true });

    const res = await service.submitMarketingBrief('biz_cap', payload);
    const readBack = await service.getMarketingBrief('biz_cap');

    expect(readBack.history).toHaveLength(MAX_STORED_MARKETING_BRIEFS);
    expect(readBack.latest?.id).toBe(res.briefId);
    expect(readBack.history[0].id).toBe(res.briefId);
    expect(Object.prototype.hasOwnProperty.call(readBack.latest?.brief ?? {}, 'constructor')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(readBack.latest?.brief ?? {}, 'prototype')).toBe(false);
  });

  it('isolates stored briefs per tenant and throws NotFoundException for unknown business', async () => {
    const { service } = makeHarness({
      biz_1: { id: 'biz_1', name: 'Tenant 1', gmailAccessToken: null, metaData: {} },
      biz_2: { id: 'biz_2', name: 'Tenant 2', gmailAccessToken: null, metaData: {} },
    });

    await service.submitMarketingBrief('biz_1', { targetAudience: 'Tenant 1 Only' });

    const r1 = await service.getMarketingBrief('biz_1');
    const r2 = await service.getMarketingBrief('biz_2');
    expect(r1.latest?.brief).toEqual({ targetAudience: 'Tenant 1 Only' });
    expect(r2.latest).toBeNull();
    expect(r2.history).toEqual([]);

    await expect(service.getMarketingBrief('biz_missing')).rejects.toThrow(NotFoundException);
    await expect(service.submitMarketingBrief('biz_missing', { targetAudience: 'X' })).rejects.toThrow(NotFoundException);
  });

  it('guards GET businesses/:businessId/marketing/brief with AuthGuard, BusinessGuard, and content:read scope', () => {
    const fn = MarketingAiController.prototype.getMarketingBrief;
    const guards: unknown[] = Reflect.getMetadata(GUARDS_METADATA, fn) ?? [];
    expect(guards).toContain(AuthGuard);
    expect(guards).toContain(BusinessGuard);
    expect(guards).toContain(ModuleScopeGuard);
    expect(Reflect.getMetadata(MODULE_SCOPE_KEY, fn)).toEqual({ module: 'content', minLevel: 'read' });
  });
});
