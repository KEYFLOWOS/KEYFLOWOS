import { describe, it, expect, vi, beforeEach } from 'vitest';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { synthesizeBrandKit, validateTrackingPixels } from '@keyflow/shared';
import { BrandSiteSetupService, slugifyBusinessName } from './brand-site-setup.service';

describe('Wave 1 — BrandSiteSetupService & Deterministic Logo Synthesizer', () => {
  const mockBusiness = {
    id: 'biz-1',
    name: 'Northstar Dental Studio',
    industry: 'Healthcare & Dental',
    tagline: 'Brighter smiles daily',
    slug: null as string | null,
    storeEnabled: false,
    currency: 'USD',
    primaryColor: '#0EA5E9',
    secondaryColor: '#10B981',
    metaData: {},
  };

  let prisma: any;
  let siteService: any;
  let service: BrandSiteSetupService;

  beforeEach(() => {
    prisma = {
      client: {
        business: {
          findFirst: vi.fn().mockResolvedValue({ ...mockBusiness }),
          update: vi.fn().mockImplementation(async ({ data }: any) => ({
            ...mockBusiness,
            ...data,
          })),
        },
        service: {
          create: vi.fn().mockImplementation(async ({ data }: any) => ({
            id: 'svc-1',
            ...data,
          })),
        },
        $transaction: vi.fn().mockImplementation(async (fn: any) => {
          const tx = {
            $queryRaw: vi.fn().mockResolvedValue([{ id: 'biz-1', metaData: {} }]),
            business: {
              findUnique: vi.fn().mockResolvedValue({ id: 'biz-1', metaData: {} }),
              findFirst: vi.fn().mockResolvedValue({ id: 'biz-1', metaData: {} }),
              update: vi.fn().mockImplementation(async ({ data }: any) => ({
                ...mockBusiness,
                ...data,
              })),
            },
          };
          return fn(tx);
        }),
      },
    };
    siteService = {
      updateStorefrontConfig: vi.fn().mockResolvedValue({}),
    };
    const catalogService = {
      createService: vi.fn().mockImplementation(async (data: any) => ({
        id: 'svc-1',
        ...data,
      })),
    };
    service = new BrandSiteSetupService(prisma, siteService, catalogService as any);
  });

  it('synthesizes XSS-escaped deterministic SVG logo, favicon, and industry palette', () => {
    const kit = synthesizeBrandKit({
      businessName: 'Apex <script>alert(1)</script> Clinic',
      industry: 'Dental Health',
      style: 'wordmark',
      tagline: 'Care & Precision',
    });
    expect(kit.initials).toBe('AS');
    expect(kit.primaryColor).toBe('#0EA5E9');
    expect(kit.logoSvg).not.toContain('<script>');
    expect(kit.logoSvg).toContain('&lt;script&gt;');
    expect(kit.logoDataUri.startsWith('data:image/svg+xml;base64,')).toBe(true);
    expect(kit.faviconDataUri.startsWith('data:image/svg+xml;base64,')).toBe(true);
  });

  it('validates Meta Pixel, GA4, and TikTok Pixel IDs strictly and rejects XSS payloads', () => {
    expect(
      validateTrackingPixels({
        metaPixelId: '123456789012',
        ga4MeasurementId: 'g-ab12cd34ef',
        tiktokPixelId: 'C123456789AB',
      }),
    ).toEqual({
      metaPixelId: '123456789012',
      ga4MeasurementId: 'G-AB12CD34EF',
      tiktokPixelId: 'C123456789AB',
    });

    expect(() => validateTrackingPixels({ metaPixelId: "123');alert(1)//" })).toThrow();
    expect(() => validateTrackingPixels({ ga4MeasurementId: 'UA-12345' })).toThrow();
    expect(() => validateTrackingPixels({ tiktokPixelId: 'bad;script' })).toThrow();
  });

  it('configures and publishes a website with auto-generated slug when none exists', async () => {
    prisma.client.business.findFirst
      .mockResolvedValueOnce({ ...mockBusiness, slug: null })
      .mockResolvedValueOnce(null); // no slug collision

    const res = await service.configureAndPublishWebsite('biz-1', {
      themeModel: 'editorial',
      heroTitle: 'Welcome to Northstar',
      seo: { metaTitle: 'Northstar Dental' },
      publish: true,
    });

    expect(res.slug).toBe('northstar-dental-studio');
    expect(res.published).toBe(true);
    expect(res.publicPath).toBe('/book/northstar-dental-studio');
    expect(siteService.updateStorefrontConfig).toHaveBeenCalledTimes(1);
  });

  it('rejects taken slugs and malformed slugs', async () => {
    await expect(
      service.configureAndPublishWebsite('biz-1', { slug: 'BAD SLUG!!' }),
    ).rejects.toThrow(BadRequestException);

    prisma.client.business.findFirst
      .mockResolvedValueOnce({ ...mockBusiness })
      .mockResolvedValueOnce({ id: 'other-biz' }); // collision!

    await expect(
      service.configureAndPublishWebsite('biz-1', { slug: 'taken-shop' }),
    ).rejects.toThrow(BadRequestException);
  });

  it('creates a bookable service using workspace currency and validates negative prices', async () => {
    const svc = await service.createBookableService('biz-1', {
      name: 'Strategy Consultation',
      durationMins: 45,
      price: 150,
    });
    expect(svc.name).toBe('Strategy Consultation');
    expect(svc.currency).toBe('USD');
    expect(svc.duration).toBe(45);

    await expect(
      service.createBookableService('biz-1', { name: 'Invalid', price: -5 }),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects javascript: URLs in setupBrandKit and throws NotFound on missing business', async () => {
    await expect(
      service.setupBrandKit('biz-1', { logoUrl: 'javascript:alert(1)' }),
    ).rejects.toThrow(BadRequestException);

    prisma.client.business.findFirst.mockResolvedValueOnce(null);
    await expect(service.generateLogo('missing', {})).rejects.toThrow(NotFoundException);
    expect(slugifyBusinessName('  My Studio & Co!  ')).toBe('my-studio-co');
  });
});
