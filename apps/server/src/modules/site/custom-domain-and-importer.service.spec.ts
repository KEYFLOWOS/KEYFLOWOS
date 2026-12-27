import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { CustomDomainService, normalizeCustomDomain, type DnsResolverLike } from './custom-domain.service';
import { ExternalWebsiteImporterService, isPrivateOrReservedIp } from './external-website-importer.service';

function makePrismaMock() {
  const tx = {
    $queryRaw: vi.fn().mockResolvedValue([{ id: 'biz-1' }]),
    business: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      update: vi.fn(),
    },
  };
  return {
    tx,
    client: {
      ...tx,
      $transaction: vi.fn(async (cb: (t: typeof tx) => Promise<unknown>) => cb(tx)),
    },
  };
}

describe('CustomDomainService', () => {
  let prisma: ReturnType<typeof makePrismaMock>;
  let dnsMock: DnsResolverLike;
  let service: CustomDomainService;

  beforeEach(() => {
    prisma = makePrismaMock();
    dnsMock = {
      resolveTxt: vi.fn().mockResolvedValue([]),
      resolveCname: vi.fn().mockResolvedValue([]),
    };
    service = new CustomDomainService(prisma as never, dnsMock);
  });

  it('normalizes apex and subdomain FQDNs and rejects reserved/invalid hosts', () => {
    expect(normalizeCustomDomain('HTTPS://Shop.Example.COM/path')).toBe('shop.example.com');
    expect(normalizeCustomDomain('example.co.uk.')).toBe('example.co.uk');
    expect(() => normalizeCustomDomain('localhost')).toThrow(BadRequestException);
    expect(() => normalizeCustomDomain('192.168.1.10')).toThrow(BadRequestException);
    expect(() => normalizeCustomDomain('shop.keyflowos.com')).toThrow(BadRequestException);
    expect(() => normalizeCustomDomain('node.ts.net')).toThrow(BadRequestException);
    expect(() => normalizeCustomDomain('not a domain')).toThrow(BadRequestException);
  });

  it('connects a custom domain and rejects cross-tenant duplicates', async () => {
    prisma.client.business.findMany.mockResolvedValueOnce([
      { id: 'biz-2', metaData: { storefront: { customDomain: 'taken.example.com' } } },
    ]);

    await expect(service.connectDomain('biz-1', 'taken.example.com')).rejects.toThrow(ConflictException);

    prisma.client.business.findMany.mockResolvedValueOnce([]);
    prisma.tx.business.findFirst.mockResolvedValueOnce({ id: 'biz-1', metaData: {} });
    prisma.tx.business.update.mockResolvedValueOnce({});

    const rec = await service.connectDomain('biz-1', 'shop.brand.io');
    expect(rec.domain).toBe('shop.brand.io');
    expect(rec.status).toBe('pending');
    expect(rec.txtRecordName).toBe('_keyflow-verify.shop.brand.io');
    expect(rec.txtRecordValue).toMatch(/^keyflow-verify=/);
    expect(rec.cnameTarget).toBe('custom.keyflowos.com');
  });

  it('verifies DNS TXT and CNAME records live and marks verified only when ownership/routing matches', async () => {
    const meta = {
      storefront: {
        customDomain: 'shop.brand.io',
        customDomainConfig: {
          domain: 'shop.brand.io',
          verificationToken: 'tok123456',
          txtRecordName: '_keyflow-verify.shop.brand.io',
          txtRecordValue: 'keyflow-verify=tok123456',
          cnameName: 'shop',
          cnameTarget: 'custom.keyflowos.com',
          status: 'pending',
        },
      },
    };
    // First call: neither TXT nor CNAME matches -> stays pending with actionable error
    prisma.client.business.findFirst.mockResolvedValueOnce({ id: 'biz-1', metaData: meta });
    prisma.tx.business.findFirst.mockResolvedValueOnce({ id: 'biz-1', metaData: meta });
    prisma.tx.business.update.mockResolvedValueOnce({});
    (dnsMock.resolveTxt as ReturnType<typeof vi.fn>).mockResolvedValueOnce([]);
    (dnsMock.resolveCname as ReturnType<typeof vi.fn>).mockResolvedValueOnce([]);

    const pending = await service.verifyDomain('biz-1');
    expect(pending.status).toBe('pending');
    expect(pending.lastError).toMatch(/TXT|CNAME/i);

    // Second call: TXT ownership + CNAME match -> verified
    prisma.client.business.findFirst.mockResolvedValueOnce({ id: 'biz-1', metaData: meta });
    prisma.tx.business.findFirst.mockResolvedValueOnce({ id: 'biz-1', metaData: meta });
    prisma.tx.business.update.mockResolvedValueOnce({});
    (dnsMock.resolveTxt as ReturnType<typeof vi.fn>).mockResolvedValueOnce([['keyflow-verify=tok123456']]);
    (dnsMock.resolveCname as ReturnType<typeof vi.fn>).mockResolvedValueOnce(['custom.keyflowos.com']);

    const verified = await service.verifyDomain('biz-1');
    expect(verified.status).toBe('verified');
    expect(verified.verifiedAt).toBeTruthy();
  });

  it('resolves only verified, published hosts via resolveVerifiedHost', async () => {
    prisma.client.business.findMany.mockResolvedValueOnce([
      {
        id: 'biz-unverified',
        slug: 'unverified-shop',
        storeEnabled: true,
        metaData: {
          storefront: {
            customDomain: 'draft.brand.io',
            customDomainConfig: { domain: 'draft.brand.io', status: 'pending' },
          },
        },
      },
      {
        id: 'biz-live',
        slug: 'live-shop',
        storeEnabled: true,
        metaData: {
          storefront: {
            customDomain: 'shop.brand.io',
            customDomainConfig: { domain: 'shop.brand.io', status: 'verified' },
          },
        },
      },
    ]);

    expect(await service.resolveVerifiedHost('shop.brand.io')).toEqual({
      businessId: 'biz-live',
      slug: 'live-shop',
      domain: 'shop.brand.io',
    });

    prisma.client.business.findMany.mockResolvedValueOnce([]);
    expect(await service.resolveVerifiedHost('localhost')).toBeNull();
  });

  it('throws NotFound when verifying without a connected business', async () => {
    prisma.client.business.findFirst.mockResolvedValueOnce(null);
    await expect(service.verifyDomain('missing')).rejects.toThrow(NotFoundException);
  });
});

describe('ExternalWebsiteImporterService', () => {
  it('blocks private, loopback, link-local, metadata, CGNAT, and IPv6 ULA addresses (SSRF protection)', () => {
    expect(isPrivateOrReservedIp('127.0.0.1')).toBe(true);
    expect(isPrivateOrReservedIp('10.0.0.5')).toBe(true);
    expect(isPrivateOrReservedIp('172.16.4.2')).toBe(true);
    expect(isPrivateOrReservedIp('192.168.1.1')).toBe(true);
    expect(isPrivateOrReservedIp('169.254.169.254')).toBe(true);
    expect(isPrivateOrReservedIp('100.64.0.1')).toBe(true);
    expect(isPrivateOrReservedIp('::1')).toBe(true);
    expect(isPrivateOrReservedIp('fc00::1')).toBe(true);
    expect(isPrivateOrReservedIp('fe80::1')).toBe(true);
    expect(isPrivateOrReservedIp('93.184.216.34')).toBe(false);
    expect(isPrivateOrReservedIp('1.1.1.1')).toBe(false);
  });

  it('extracts brand metadata and social links from public HTML and applies to brand kit', async () => {
    const brandSetup = {
      setupBrandKit: vi.fn().mockResolvedValue({ id: 'biz-1', primaryColor: '#1E40AF' }),
    };
    const html = `<!doctype html>
      <html>
        <head>
          <title>Nova Studio — Creative Agency</title>
          <meta name="description" content="Brand design and photography." />
          <meta name="theme-color" content="#1e40af" />
          <meta property="og:image" content="/assets/logo.png" />
          <link rel="icon" href="/favicon.ico" />
        </head>
        <body>
          <a href="https://instagram.com/novastudio">IG</a>
          <a href="https://linkedin.com/company/novastudio">LI</a>
          <a href="https://x.com/novastudio">X</a>
        </body>
      </html>`;

    const fetchMock = vi.fn().mockResolvedValue({
      status: 200,
      ok: true,
      headers: new Headers({ 'content-type': 'text/html; charset=utf-8' }),
      text: async () => html,
    });
    const lookupMock = vi.fn().mockResolvedValue([{ address: '93.184.216.34', family: 4 }]);

    const importer = new ExternalWebsiteImporterService(brandSetup as never, {
      fetchImpl: fetchMock as unknown as typeof fetch,
      dnsLookup: lookupMock,
    });

    const result = await importer.importWebsite('biz-1', 'https://novastudio.example', { persist: true });
    expect(result.persisted).toBe(true);
    expect(result.title).toBe('Nova Studio — Creative Agency');
    expect(result.themeColor).toBe('#1E40AF');
    expect(result.ogImage).toBe('https://novastudio.example/assets/logo.png');
    expect(result.faviconUrl).toBe('https://novastudio.example/favicon.ico');
    expect(result.socialLinks.instagram).toBe('https://instagram.com/novastudio');
    expect(result.socialLinks.linkedin).toBe('https://linkedin.com/company/novastudio');
    expect(result.socialLinks.twitter).toBe('https://x.com/novastudio');
    expect(brandSetup.setupBrandKit).toHaveBeenCalledTimes(1);
  });

  it('rejects private IP DNS resolutions before sending any HTTP request', async () => {
    const brandSetup = { setupBrandKit: vi.fn() };
    const fetchMock = vi.fn();
    const lookupMock = vi.fn().mockResolvedValue([{ address: '169.254.169.254', family: 4 }]);

    const importer = new ExternalWebsiteImporterService(brandSetup as never, {
      fetchImpl: fetchMock as unknown as typeof fetch,
      dnsLookup: lookupMock,
    });

    await expect(importer.importWebsite('biz-1', 'https://metadata.evil.test', { persist: false })).rejects.toThrow(
      BadRequestException,
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
