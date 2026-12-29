import { BadRequestException } from '@nestjs/common';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { LinkedInPublisher } from './publishers/linkedin-publisher';
import { TikTokPublisher } from './publishers/tiktok-publisher';
import { SocialTokenRefreshService } from './social-token-refresh.service';
import { EmailMarketingService } from '../email-marketing/email-marketing.service';

describe('Wave 3 Social Publishers (LinkedIn & TikTok)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('LinkedInPublisher sends configurable current LinkedIn-Version header instead of sunset 202401', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      status: 201,
      ok: true,
      headers: new Headers({ 'x-restli-id': 'urn:li:share:123' }),
      json: async () => ({}),
    } as unknown as Response);

    const publisher = new LinkedInPublisher();
    const res = await publisher.publish(
      { platformId: 'urn:li:person:abc', token: 'tok-li' },
      'Launching our new website today!',
    );
    expect(res.success).toBe(true);
    const callInit = fetchSpy.mock.calls[0][1] as { headers: Record<string, string> };
    expect(callInit.headers['LinkedIn-Version']).toBe('202504');
    expect(callInit.headers['LinkedIn-Version']).not.toBe('202401');
  });

  it('TikTokPublisher refuses text-only posts honestly and detects HTTP-200 API error bodies', async () => {
    const publisher = new TikTokPublisher();
    const noMedia = await publisher.publish({ token: 'tok-tt' }, 'Hello TikTok without media', []);
    expect(noMedia.success).toBe(false);
    expect(noMedia.error).toMatch(/video|photo/i);

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      status: 200,
      ok: true,
      json: async () => ({
        error: { code: 'access_token_invalid', message: 'The access token is invalid or has expired' },
      }),
    } as unknown as Response);

    const apiErrorOn200 = await publisher.publish(
      { token: 'tok-expired' },
      'Launch clip',
      ['https://cdn.example.com/clip.mp4'],
    );
    expect(apiErrorOn200.success).toBe(false);
    expect(apiErrorOn200.error).toMatch(/invalid or has expired/i);
  });
});

describe('Wave 3 SocialTokenRefreshService', () => {
  it('refreshes expiring X/Twitter OAuth2 tokens and marks revoked tokens EXPIRED', async () => {
    const prisma = {
      client: {
        socialConnection: {
          findFirst: vi.fn(),
          findMany: vi.fn(),
          update: vi.fn().mockResolvedValue({}),
        },
      },
    };
    const connections = {
      listConnections: vi.fn().mockResolvedValue([
        {
          id: 'conn-tw',
          platform: 'TWITTER',
          status: 'CONNECTED',
          accountName: '@brand',
          refreshToken: 'ref-1',
          expiresAt: new Date(Date.now() + 60 * 60 * 1000),
        },
      ]),
      getPlatformCredentials: vi.fn().mockResolvedValue({ clientId: 'cid', clientSecret: 'csec' }),
    };

    const fetchMock = vi.fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ access_token: 'new-tw-tok', refresh_token: 'new-ref', expires_in: 7200 }),
      })
      .mockResolvedValueOnce({
        ok: false,
        status: 400,
        json: async () => ({ error: 'invalid_grant', error_description: 'Token revoked' }),
      });

    const svc = new SocialTokenRefreshService(prisma as never, connections as never, fetchMock as unknown as typeof fetch);

    const readiness = await svc.getConnectionReadiness('biz-1');
    expect(readiness.connectedCount).toBe(1);
    expect(readiness.expiringSoonCount).toBe(1);
    const tw = readiness.platforms.find((p) => p.platform === 'TWITTER')!;
    expect(tw.canAutoRefresh).toBe(true);
    expect(tw.connectEndpoint).toContain('/twitter/oauth/start');

    prisma.client.socialConnection.findFirst.mockResolvedValueOnce({
      id: 'conn-tw',
      businessId: 'biz-1',
      platform: 'TWITTER',
      token: 'old-tok',
      refreshToken: 'ref-1',
      status: 'CONNECTED',
    });
    const refreshed = await svc.refreshConnectionToken('biz-1', 'conn-tw');
    expect(refreshed.refreshed).toBe(true);
    expect(refreshed.status).toBe('CONNECTED');
    expect(prisma.client.socialConnection.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'conn-tw' },
        data: expect.objectContaining({ token: 'new-tw-tok', refreshToken: 'new-ref', status: 'CONNECTED' }),
      }),
    );

    prisma.client.socialConnection.findFirst.mockResolvedValueOnce({
      id: 'conn-tw',
      businessId: 'biz-1',
      platform: 'TWITTER',
      token: 'old-tok',
      refreshToken: 'ref-revoked',
      status: 'CONNECTED',
    });
    const expired = await svc.refreshConnectionToken('biz-1', 'conn-tw');
    expect(expired.refreshed).toBe(false);
    expect(expired.status).toBe('EXPIRED');
    expect(expired.error).toMatch(/Token revoked/);
  });
});

describe('Wave 3 EmailMarketingService honest sendCampaign (no fake-SENT)', () => {
  it('refuses cleanly and reverts campaign to DRAFT instead of faking SENT when Gmail is not connected', async () => {
    const prisma = {
      client: {
        emailCampaign: {
          findFirst: vi.fn().mockResolvedValue({
            id: 'camp-1',
            businessId: 'biz-1',
            status: 'DRAFT',
            subject: 'Welcome',
            body: '<p>Hello</p>',
            segmentFilter: null,
          }),
          updateMany: vi.fn().mockResolvedValue({ count: 1 }),
          update: vi.fn(),
        },
        contact: {
          findMany: vi.fn().mockResolvedValue([
            { id: 'c-1', email: 'alice@example.com', doNotContact: false, unsubscribedAt: null },
          ]),
        },
        business: {
          findUnique: vi.fn().mockResolvedValue({ gmailEmail: null, gmailAccessToken: null }),
        },
        emailCampaignContact: {
          createMany: vi.fn(),
          updateMany: vi.fn(),
        },
      },
    };
    const events = { emit: vi.fn() };
    const gmail = { sendEmail: vi.fn() };

    const svc = new EmailMarketingService(prisma as never, events as never, gmail as never);

    await expect(svc.sendCampaign('biz-1', 'camp-1')).rejects.toThrow(BadRequestException);
    expect(prisma.client.emailCampaignContact.createMany).not.toHaveBeenCalled();
    expect(prisma.client.emailCampaign.update).not.toHaveBeenCalled();
    expect(events.emit).not.toHaveBeenCalled();
  });
});
