import { Logger as __KfNfLogger } from '@nestjs/common';
const __kfNfLogger = new __KfNfLogger('NonFatalError');
import { BasePublisher, PublishResult, RecentPost, type SocialPublisherConnection } from './base-publisher';

interface LinkedInErrorResponse {
  message?: string;
}

function getLinkedInVersion(): string {
  return process.env.LINKEDIN_API_VERSION?.trim() || '202504';
}

export class LinkedInPublisher extends BasePublisher {
  platform = 'LINKEDIN';

  async publish(connection: SocialPublisherConnection, content: string, mediaUrls?: string[]): Promise<PublishResult> {
    try {
      const authorUrn = connection.platformId;
      const accessToken = connection.token;

      if (!authorUrn || !accessToken) {
        return { platform: this.platform, success: false, error: 'Missing LinkedIn URN or access token' };
      }

      const url = 'https://api.linkedin.com/rest/posts';

      const body: Record<string, unknown> = {
        author: authorUrn,
        commentary: content,
        visibility: 'PUBLIC',
        distribution: {
          feedDistribution: 'MAIN_FEED',
          targetEntities: [],
          thirdPartyDistributionChannels: [],
        },
        lifecycleState: 'PUBLISHED',
      };

      if (mediaUrls && mediaUrls.length > 0) {
        body.content = {
          article: {
            source: mediaUrls[0],
            title: content.slice(0, 100),
          },
        };
      }

      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
          'LinkedIn-Version': getLinkedInVersion(),
          'X-Restli-Protocol-Version': '2.0.0',
        },
        body: JSON.stringify(body),
      });

      if (response.status === 201 || response.status === 200) {
        const postUrn = response.headers.get('x-restli-id') || response.headers.get('X-RestLi-Id');
        const externalUrl = postUrn
          ? `https://www.linkedin.com/feed/update/${encodeURIComponent(postUrn)}`
          : undefined;
        return {
          platform: this.platform,
          success: true,
          platformPostId: postUrn || undefined,
          externalUrl,
          publishedAt: new Date().toISOString(),
        };
      }

      const data = (await response.json()) as LinkedInErrorResponse;
      const errorMsg = data?.message || `LinkedIn API error: ${response.status}`;
      return { platform: this.platform, success: false, error: errorMsg };
    } catch (err: unknown) {
      return { platform: this.platform, success: false, error: err instanceof Error ? err.message : String(err) };
    }
  }

  async validateToken(connection: SocialPublisherConnection): Promise<boolean> {
    try {
      const response = await fetch('https://api.linkedin.com/v2/userinfo', {
        headers: { 'Authorization': `Bearer ${connection.token}` },
      });
      return response.ok;
    } catch (__nfErr) { __kfNfLogger.warn(`[linkedin-publisher] non-fatal error: ${__nfErr instanceof Error ? __nfErr.message : String(__nfErr)}`);
      return false;
    }
  }

  async listRecentPosts(connection: SocialPublisherConnection, limit = 25): Promise<RecentPost[]> {
    try {
      const author = connection.platformId;
      if (!author) return [];
      const url = `https://api.linkedin.com/rest/posts?author=${encodeURIComponent(author)}&q=author&count=${Math.min(limit, 50)}`;
      const res = await fetch(url, {
        headers: {
          'Authorization': `Bearer ${connection.token}`,
          'LinkedIn-Version': getLinkedInVersion(),
          'X-Restli-Protocol-Version': '2.0.0',
        },
      });
      if (!res.ok) return [];
      const data = (await res.json()) as { elements?: Array<{ id: string; commentary?: string; createdAt?: number; publishedAt?: number }> };
      return (data.elements ?? []).map((el) => ({
        platform: this.platform,
        platformPostId: el.id,
        content: el.commentary,
        publishedAt: el.publishedAt ? new Date(el.publishedAt).toISOString() : el.createdAt ? new Date(el.createdAt).toISOString() : undefined,
        externalUrl: `https://www.linkedin.com/feed/update/${encodeURIComponent(el.id)}`,
      }));
    } catch (__nfErr) { __kfNfLogger.warn(`[linkedin-publisher] non-fatal error: ${__nfErr instanceof Error ? __nfErr.message : String(__nfErr)}`);
      return [];
    }
  }
}
