import { describe, expect, it, vi } from 'vitest';
import {
  buildOrganizationJsonLd,
  buildUtmUrl,
  classifySearchIntent,
  computeContrastRatio,
  computeOptimalPostingSlots,
  countWeightedSocialChars,
  deriveAccessibleBrandTokens,
  lintEmailSubjectLine,
  lintSeoMeta,
  twoProportionZTest,
  validateSocialPostForPlatform,
  wilsonConfidenceInterval,
} from '@keyflow/shared';
import { MarketingAiService } from '../email-marketing/marketing-ai.service';
import { SeoContentService } from '../seo/seo-content.service';
import { SocialPublishingService } from '../social/social-publishing.service';
import { BrandSiteSetupService } from './brand-site-setup.service';
import {
  formatDeterministicFastPathReply,
  matchDeterministicGrowthFastPath,
} from '../ai/deterministic-growth-fast-path';

describe('Wave 4 — WCAG 2.2 Color Science Compiler (0 AI)', () => {
  it('computes exact WCAG 2.2 contrast ratios and selects accessible foreground tokens', () => {
    expect(computeContrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 1);
    expect(computeContrastRatio('#FFFFFF', '#FFFFFF')).toBeCloseTo(1, 2);

    const deepBlue = deriveAccessibleBrandTokens('#1E40AF');
    expect(deepBlue.onPrimaryText).toBe('#FFFFFF');
    expect(deepBlue.wcagRatingOnPrimary).toBe('AAA');
    expect(deepBlue.contrastOnPrimary).toBeGreaterThanOrEqual(7);

    const brightYellow = deriveAccessibleBrandTokens('#FACC15');
    expect(brightYellow.onPrimaryText).toBe('#0C0A09');
    expect(brightYellow.contrastOnPrimary).toBeGreaterThanOrEqual(10);
  });
});

describe('Wave 4 — Social Platform Spec, UTM & Cadence Compiler (0 AI)', () => {
  it('applies exact X/Twitter t.co 23-char URL weighting and enforces media/hashtag specs', () => {
    const longUrl = 'https://example.com/very/long/landing/page/path/with/many/segments?utm_source=twitter&utm_campaign=launch_2026';
    const post = `Check out our launch ${longUrl}`;
    expect(countWeightedSocialChars(post, 'TWITTER')).toBe('Check out our launch '.length + 23);

    const tooLong = validateSocialPostForPlatform('TWITTER', 'a'.repeat(281));
    expect(tooLong.valid).toBe(false);
    expect(tooLong.issues.some((i) => i.code === 'CHAR_LIMIT_EXCEEDED')).toBe(true);

    const tiktokNoMedia = validateSocialPostForPlatform('TIKTOK', 'Hello world', []);
    expect(tiktokNoMedia.valid).toBe(false);
    expect(tiktokNoMedia.issues.some((i) => i.code === 'MEDIA_REQUIRED')).toBe(true);

    const igNoMedia = validateSocialPostForPlatform('INSTAGRAM', 'Hello IG', []);
    expect(igNoMedia.valid).toBe(false);

    const igOk = validateSocialPostForPlatform('INSTAGRAM', 'Hello IG #brand #launch', ['https://cdn.example.com/hero.jpg']);
    expect(igOk.valid).toBe(true);
    expect(igOk.hashtagCount).toBe(2);

    const utm = buildUtmUrl({
      baseUrl: 'shop.brand.io/book/acme',
      source: 'LinkedIn',
      medium: 'organic social',
      campaign: 'Q1 Launch!',
    });
    expect(utm).toContain('utm_source=linkedin');
    expect(utm).toContain('utm_medium=organic_social');
    expect(utm).toContain('utm_campaign=q1_launch');

    const slots = computeOptimalPostingSlots(['LINKEDIN', 'TWITTER'], 2, new Date('2026-12-27T00:00:00Z'));
    expect(slots).toHaveLength(4);
    expect(slots[0].isoUtc <= slots[3].isoUtc).toBe(true);
  });

  it('SocialPublishingService blocks spec-invalid posts before calling provider HTTP', async () => {
    const prisma = {
      client: {
        socialPost: {
          findFirst: vi.fn().mockResolvedValue({
            id: 'post-1',
            businessId: 'biz-1',
            content: 'Text only post',
            mediaUrls: [],
          }),
          update: vi.fn().mockResolvedValue({}),
        },
      },
    };
    const connectionsService = {
      listConnections: vi.fn().mockResolvedValue([
        { id: 'c1', platform: 'TIKTOK', status: 'CONNECTED', token: 'tok' },
      ]),
    };
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    const svc = new SocialPublishingService(prisma as never, connectionsService as never);
    const results = await svc.publishToChannels('biz-1', 'post-1');
    expect(results).toHaveLength(1);
    expect(results[0].success).toBe(false);
    expect(results[0].error).toMatch(/requires at least one public image or video/i);
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });
});

describe('Wave 4 — Marketing Math Engine & Zero-AI MarketingAiService', () => {
  it('computes exact Wilson 95% CI, two-proportion z-test p-value, and SpamAssassin subject lint', () => {
    const ci = wilsonConfidenceInterval(25, 100);
    expect(ci.rate).toBe(25);
    expect(ci.lower).toBeGreaterThan(16);
    expect(ci.upper).toBeLessThan(35);

    const ab = twoProportionZTest(20, 200, 48, 200);
    expect(ab.statisticallySignificant).toBe(true);
    expect(ab.winner).toBe('B');
    expect(ab.pValue).toBeLessThan(0.001);

    const spammy = lintEmailSubjectLine('FREE!!! ACT NOW GUARANTEED WINNER!!!');
    expect(spammy.spamRisk).toBe('high');
    expect(spammy.spamTriggersFound.length).toBeGreaterThanOrEqual(2);

    const clean = lintEmailSubjectLine('{{firstName}}, your Q1 schedule is ready');
    expect(clean.spamRisk).toBe('low');
    expect(clean.score).toBeGreaterThanOrEqual(90);
  });

  it('executes all 4 MarketingAiService analyzers with ZERO LLM calls', async () => {
    const aiUsage = { callAi: vi.fn() };
    const prisma = {
      client: {
        emailCampaign: {
          findMany: vi.fn().mockResolvedValue([
            { id: 'c1', name: 'Launch', subject: 'Welcome to Nova', sentAt: new Date(), totalRecipients: 100, sentCount: 100, openCount: 32, clickCount: 8 },
            { id: 'c2', name: 'Followup', subject: 'Quick check-in', sentAt: new Date(), totalRecipients: 100, sentCount: 100, openCount: 24, clickCount: 5 },
          ]),
        },
        contact: {
          findMany: vi.fn().mockResolvedValue([
            { id: 'ct1', email: 'a@test.com', status: 'CUSTOMER', tags: ['vip'], source: 'web', createdAt: new Date() },
            { id: 'ct2', email: 'b@test.com', status: 'LEAD', tags: ['vip'], source: 'web', createdAt: new Date() },
          ]),
        },
        leadForm: {
          findMany: vi.fn().mockResolvedValue([
            {
              id: 'lf1',
              name: 'Book a Consult',
              isActive: true,
              fields: [
                { name: 'name', type: 'text', required: true },
                { name: 'email', type: 'email', required: true },
                { name: 'phone', type: 'tel', required: true },
              ],
              _count: { submissions: 18 },
            },
          ]),
        },
        leadFormSubmission: {
          findMany: vi.fn().mockResolvedValue([
            { formId: 'lf1', createdAt: new Date('2026-11-10T00:00:00Z') },
            { formId: 'lf1', createdAt: new Date('2026-12-10T00:00:00Z') },
            { formId: 'lf1', createdAt: new Date('2026-12-15T00:00:00Z') },
          ]),
        },
      },
    };
    const svc = new MarketingAiService(prisma as never, aiUsage as never, {} as never);

    const perf = await svc.campaignPerformanceAnalyzer('biz-1', 'how are campaigns doing?');
    expect(perf.computedDeterministically).toBe(true);
    expect(perf.overallMetrics.averageOpenRate).toBe(28);
    expect(perf.overallMetrics.bestPerformingCampaign).toBe('Launch');

    const segs = await svc.audienceSegmentAdvisor('biz-1', 'segment my contacts');
    expect(segs.computedDeterministically).toBe(true);
    expect(segs.suggestedSegments.length).toBeGreaterThan(0);

    const subj = await svc.subjectLineOptimizer('biz-1', 'Spring promo launch');
    expect(subj.computedDeterministically).toBe(true);
    expect(subj.variations.length).toBeGreaterThanOrEqual(4);

    const forms = await svc.leadFormOptimizer('biz-1', 'analyze forms');
    expect(forms.computedDeterministically).toBe(true);
    expect(forms.formAnalysis[0].issues.some((i) => /Phone/i.test(i.issue))).toBe(true);

    // Proof: 0 AI calls across all 4 analytical endpoints!
    expect(aiUsage.callAi).not.toHaveBeenCalled();
  });
});

describe('Wave 4 — Zero-AI SEO Compiler, DNS Deliverability, 100-Point Audit & Fast-Path', () => {
  it('SeoContentService.generateBrief compiles global briefs deterministically with 0 AI calls by default', async () => {
    expect(classifySearchIntent('book dental cleaning online')).toBe('transactional');
    expect(classifySearchIntent('best crm software comparison')).toBe('commercial');
    expect(lintSeoMeta('Book Online Today | Nova Studio', 'Book appointments and explore services online with transparent pricing and instant confirmation.').score).toBe(100);

    const jsonLd = buildOrganizationJsonLd({
      name: 'Nova Studio',
      url: 'https://novastudio.example',
      sameAs: ['https://instagram.com/novastudio'],
    });
    expect(jsonLd['@type']).toBe('Organization');

    const aiUsage = { callAi: vi.fn() };
    const prisma = {
      client: {
        business: {
          findFirst: vi.fn().mockResolvedValue({ name: 'Nova Studio', industry: 'Design', country: 'Canada', currency: 'CAD' }),
        },
        seoKeyword: {
          findMany: vi.fn().mockResolvedValue([{ keyword: 'brand identity design', currentPosition: 8 }]),
        },
        seoPage: { findUnique: vi.fn().mockResolvedValue(null) },
        contentBrief: {
          create: vi.fn().mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({ id: 'brief-1', ...data })),
        },
      },
    };
    const events = { emit: vi.fn() };

    const seo = new SeoContentService(prisma as never, aiUsage as never, events as never);
    const brief = await seo.generateBrief('biz-1', { targetKeyword: 'book brand strategy workshop' });
    expect(brief.searchIntent).toBe('transactional');
    expect(brief.suggestedMetaDescription).not.toMatch(/Trinidad|TTD/i);
    expect(aiUsage.callAi).not.toHaveBeenCalled();
  });

  it('BrandSiteSetupService.runGrowthPresenceAudit checks live SPF/DMARC/MX DNS and scores 0–100 with 0 AI', async () => {
    const prisma = {
      client: {
        business: {
          findFirst: vi.fn().mockResolvedValue({
            id: 'biz-1',
            name: 'Nova Studio',
            slug: 'nova-studio',
            storeEnabled: true,
            logoUrl: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
            primaryColor: '#1E40AF',
            tagline: 'Modern brand studio',
            description: 'Full-service design studio',
            email: 'hello@novastudio.example',
            phone: '+15550109999',
            website: 'https://novastudio.example',
            instagram: 'https://instagram.com/novastudio',
            facebook: null,
            twitter: null,
            linkedin: 'https://linkedin.com/company/novastudio',
            tiktok: null,
            youtube: null,
            whatsapp: null,
            gmailEmail: 'hello@novastudio.example',
            gmailAccessToken: 'tok-gmail',
            metaData: {
              storefront: {
                customDomain: 'shop.novastudio.example',
                customDomainConfig: { status: 'verified' },
                brandKit: { faviconUrl: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=' },
                seo: { metaTitle: 'Nova Studio', metaDescription: 'Book brand design online' },
                tracking: { ga4MeasurementId: 'G-ABC1234567' },
              },
            },
          }),
        },
        service: { count: vi.fn().mockResolvedValue(3) },
        product: { count: vi.fn().mockResolvedValue(2) },
        socialConnection: { count: vi.fn().mockResolvedValue(2) },
        leadForm: { count: vi.fn().mockResolvedValue(1) },
      },
    };
    const dnsResolver = {
      resolveTxt: vi.fn().mockImplementation(async (host: string) =>
        host.startsWith('_dmarc.')
          ? [['v=DMARC1; p=quarantine; rua=mailto:dmarc@novastudio.example']]
          : [['v=spf1 include:_spf.google.com ~all']],
      ),
      resolveMx: vi.fn().mockResolvedValue([{ exchange: 'aspmx.l.google.com', priority: 1 }]),
    };

    const svc = new BrandSiteSetupService(prisma as never, {} as never, undefined, dnsResolver);
    const audit = await svc.runGrowthPresenceAudit('biz-1');
    expect(audit.computedDeterministically).toBe(true);
    expect(audit.score).toBe(100);
    expect(audit.grade).toBe('A');
    expect(audit.emailDns?.hasSpf).toBe(true);
    expect(audit.emailDns?.hasDmarc).toBe(true);
    expect(audit.emailDns?.hasMx).toBe(true);
    expect(audit.organizationJsonLd['@type']).toBe('Organization');
  });

  it('Deterministic Growth Fast-Path matches exact Pillar 1 & 2 read intents and leaves complex prompts for AI', () => {
    expect(matchDeterministicGrowthFastPath('audit my brand and website')?.toolName).toBe('growth_presence_audit');
    expect(matchDeterministicGrowthFastPath('check my social connections')?.toolName).toBe('social_audit_connections');
    expect(matchDeterministicGrowthFastPath('get social connect links')?.toolName).toBe('social_get_connect_links');
    expect(matchDeterministicGrowthFastPath('generate website embed codes')?.toolName).toBe('website_generate_embeds');
    // Complex multi-part or creative requests must NOT short-circuit
    expect(matchDeterministicGrowthFastPath('write me a witty 3-part launch email sequence for summer')).toBeNull();
    expect(matchDeterministicGrowthFastPath('audit my brand and then rewrite my homepage hero copy in a playful tone')).toBeNull();

    const reply = formatDeterministicFastPathReply('growth_presence_audit', {
      score: 84,
      maxScore: 100,
      grade: 'B',
      publicSiteUrl: 'https://shop.novastudio.example',
      pillars: { brand: { score: 25, maxScore: 25 }, website: { score: 35, maxScore: 35 } },
      nextBestActions: ['[+12 pts] Connect Instagram or LinkedIn'],
    });
    expect(reply).toContain('84/100');
    expect(reply).toContain('0 AI tokens');
  });
});
