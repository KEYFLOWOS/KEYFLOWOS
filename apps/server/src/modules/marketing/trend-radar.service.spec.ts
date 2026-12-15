import { describe, expect, it, vi } from 'vitest';
import {
  getLocalCalendarSignals,
  sanitizeCustomerVoiceSnippet,
  TrendRadarService,
} from './trend-radar.service';
import { GrowthBanditService } from './growth-bandit.service';

function createRadarMockPrisma() {
  const kvStore = new Map<string, Record<string, unknown>>();
  const businesses: Record<string, Record<string, unknown>> = {
    biz_hvac_tt: {
      id: 'biz_hvac_tt',
      name: 'Island Cool HVAC',
      industry: 'HVAC air conditioning repair',
      archetype: 'LOCAL_SERVICE',
      city: 'Port of Spain',
      country: 'Trinidad & Tobago',
      tagline: 'Fast AC repair & drain line cleaning',
      description: 'Same-day residential and commercial AC servicing across Trinidad',
    },
    biz_other: {
      id: 'biz_other',
      name: 'Other Bakery',
      industry: 'artisan bakery sourdough',
      archetype: 'LOCAL_SERVICE',
      city: 'San Fernando',
      country: 'Trinidad & Tobago',
      tagline: 'Fresh cakes',
      description: 'Bakery',
    },
  };

  const services: Record<string, Array<{ name: string; price: number }>> = {
    biz_hvac_tt: [
      { name: 'AC Drain Line Flush', price: 450 },
      { name: 'Full Split Unit Service', price: 650 },
    ],
    biz_other: [{ name: 'Custom Birthday Cake', price: 500 }],
  };

  const inboxMessages: Array<{
    businessId: string;
    direction: string;
    contentText: string;
    receivedAt: Date;
  }> = [
    {
      businessId: 'biz_hvac_tt',
      direction: 'INBOUND',
      contentText: 'Hi my leaking indoor unit dripping water call 868-555-0199 or john@test.com',
      receivedAt: new Date(Date.now() - 2 * 60 * 60 * 1000),
    },
    {
      businessId: 'biz_hvac_tt',
      direction: 'INBOUND',
      contentText: 'Why is my unit leaking dripping water inside the bedroom?',
      receivedAt: new Date(Date.now() - 5 * 60 * 60 * 1000),
    },
    {
      businessId: 'biz_hvac_tt',
      direction: 'INBOUND',
      contentText: 'Another indoor unit leaking dripping water badly',
      receivedAt: new Date(Date.now() - 10 * 60 * 60 * 1000),
    },
    // RULE-D-360 PHI message — MUST be dropped completely before aggregation
    {
      businessId: 'biz_hvac_tt',
      direction: 'INBOUND',
      contentText: 'Patient diagnosis ICD-10:J45 asthma prescription dosage=20mg',
      receivedAt: new Date(Date.now() - 1 * 60 * 60 * 1000),
    },
    // Cross-tenant message belonging to biz_other — MUST NEVER appear in biz_hvac_tt radar
    {
      businessId: 'biz_other',
      direction: 'INBOUND',
      contentText: 'Secret bakery wedding fondant tier pricing question',
      receivedAt: new Date(Date.now() - 1 * 60 * 60 * 1000),
    },
    {
      businessId: 'biz_other',
      direction: 'INBOUND',
      contentText: 'Secret bakery wedding fondant tier quote please',
      receivedAt: new Date(Date.now() - 2 * 60 * 60 * 1000),
    },
  ];

  const seoKeywords = [
    {
      id: 'kw_1',
      businessId: 'biz_hvac_tt',
      keyword: 'ac leaking water port of spain',
      impressions: 920,
      clicks: 12,
      ctr: 0.013,
    },
    {
      id: 'kw_other',
      businessId: 'biz_other',
      keyword: 'wedding cakes san fernando',
      impressions: 1200,
      clicks: 10,
      ctr: 0.008,
    },
  ];

  interface IdemWhereArgs {
    where: { businessId_idempotencyKey: { businessId: string; idempotencyKey: string } };
  }
  interface IdemUpsertArgs extends IdemWhereArgs {
    create: Record<string, unknown>;
    update: Record<string, unknown>;
  }

  return {
    client: {
      business: {
        findFirst: vi.fn(async ({ where }: { where: { id: string } }) => businesses[where.id] ?? null),
      },
      service: {
        findMany: vi.fn(async ({ where }: { where: { businessId: string } }) => services[where.businessId] ?? []),
      },
      keyInboxMessage: {
        findMany: vi.fn(async ({ where }: { where: { businessId: string; direction: string } }) =>
          inboxMessages.filter(
            (m) =>
              m.businessId === where.businessId &&
              m.direction === where.direction,
          ),
        ),
      },
      seoKeyword: {
        findMany: vi.fn(async ({ where }: { where: { businessId: string } }) =>
          seoKeywords.filter((k) => k.businessId === where.businessId),
        ),
      },
      idempotencyKey: {
        findUnique: vi.fn(async ({ where }: IdemWhereArgs) => {
          const key = `${where.businessId_idempotencyKey.businessId}::${where.businessId_idempotencyKey.idempotencyKey}`;
          return kvStore.get(key) ?? null;
        }),
        upsert: vi.fn(async ({ where, create, update }: IdemUpsertArgs) => {
          const key = `${where.businessId_idempotencyKey.businessId}::${where.businessId_idempotencyKey.idempotencyKey}`;
          const next = kvStore.has(key) ? { ...kvStore.get(key), ...update } : { ...create };
          kvStore.set(key, next);
          return next;
        }),
      },
    },
  };
}

describe('M-Wave 3 — TrendRadarService & Daily 3-Prompt Phone Generator', () => {
  it('enforces RULE-D-360 PHI drop and PII scrubbing on customer voice messages', () => {
    expect(
      sanitizeCustomerVoiceSnippet('Patient diagnosis ICD-10:E11 HbA1c=8.2%'),
    ).toBeNull();

    const clean = sanitizeCustomerVoiceSnippet(
      'My AC is dripping water call 868-555-9911 or email test@example.com @john_tt',
    );
    expect(clean).not.toBeNull();
    expect(clean).not.toContain('868-555-9911');
    expect(clean).not.toContain('test@example.com');
    expect(clean).not.toContain('@john_tt');
  });

  it('ingests tenant WhatsApp FAQs + SEO GSC + T&T payday signals with zero cross-tenant leakage and rejects off-brand noise', async () => {
    const prisma = createRadarMockPrisma();
    const bandit = new GrowthBanditService(prisma as never);
    const radar = new TrendRadarService(prisma as never, bandit);

    const res = await radar.scanTrendRadar('biz_hvac_tt', {
      now: new Date('2026-12-15T14:00:00Z'), // T&T Payday + Christmas window
      externalSignals: [
        {
          topicId: 'ext_crypto',
          topicLabel: 'Crypto meme coin 100x leverage',
          source: 'SOCIAL_VELOCITY',
          baselineSeries: [5, 5, 6, 5, 5, 6],
          currentVolume: 120,
          trendTerms: ['crypto', 'blockchain', 'meme'],
          embeddingSimilarity: 0.12,
        },
      ],
    });

    const acceptedLabels = res.acceptedOpportunities.map((o) => o.topicLabel.toLowerCase());
    // Must include tenant FAQ + SEO + local payday/Christmas
    expect(res.acceptedOpportunities.some((o) => o.source === 'WHATSAPP_FAQ')).toBe(true);
    expect(res.acceptedOpportunities.some((o) => o.source === 'SEO_GSC')).toBe(true);
    expect(res.acceptedOpportunities.some((o) => o.source === 'LOCAL_CALENDAR')).toBe(true);

    // Zero cross-tenant leakage (INV-SEARCH-01)
    expect(acceptedLabels.some((l) => l.includes('bakery') || l.includes('wedding') || l.includes('fondant'))).toBe(false);
    // Zero PHI leakage (RULE-D-360)
    expect(acceptedLabels.some((l) => l.includes('icd-10') || l.includes('asthma') || l.includes('dosage'))).toBe(false);
    // Off-brand crypto trend strictly rejected
    expect(
      res.rejectedSignals.some(
        (r) =>
          r.topicId === 'ext_crypto' &&
          r.rejectionReason === 'OFF_BRAND_LOW_GENOME_SIMILARITY',
      ),
    ).toBe(true);
  });

  it('generates 3 deterministic daily phone capture prompts anchored to verified TTD catalog pricing', async () => {
    const prisma = createRadarMockPrisma();
    const bandit = new GrowthBanditService(prisma as never);
    const radar = new TrendRadarService(prisma as never, bandit);

    const run1 = await radar.generateDailyPhonePrompts('biz_hvac_tt', {
      now: new Date('2026-12-15T14:00:00Z'),
      seed: '2026-12-15',
    });
    const run2 = await radar.generateDailyPhonePrompts('biz_hvac_tt', {
      now: new Date('2026-12-15T14:00:00Z'),
      seed: '2026-12-15',
    });

    expect(run1.prompts).toHaveLength(3);
    expect(run1.prompts).toEqual(run2.prompts); // Deterministic reproducibility
    expect(run1.prompts[0].verifiedOfferNote).toBe('Verified rate: TT$450');
    expect(run1.prompts[0].spokenHook3Sec.length).toBeGreaterThan(10);

    // Also verify T&T Carnival calendar signal activates in February
    const carnival = getLocalCalendarSignals(
      {
        businessId: 'biz_1',
        industry: 'salon',
        location: 'Port of Spain',
        services: ['braids'],
        targetAudienceTerms: ['trinidad'],
      },
      new Date('2026-02-15T12:00:00Z'),
    );
    expect(carnival.some((s) => s.topicId.includes('carnival'))).toBe(true);
    expect(carnival.some((s) => s.topicId.includes('payday'))).toBe(true);
  });
});
